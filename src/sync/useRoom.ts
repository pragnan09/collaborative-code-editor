import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';
import type { UserProfile } from '../lib/identity';
import { detectLanguageFromFilename, getStarterSnippetForLanguage, type SupportedLanguage } from '../lib/languages';
import { CollaborationSession, type CollaborationSnapshot } from './session';
import {
  appendChatMessage,
  createWorkspaceFile,
  deleteWorkspaceFile,
  getChatArray,
  getFileText,
  getFilesMap,
  listWorkspaceFiles,
  renameWorkspaceFile,
  seedStarterWorkspaceIfEmpty,
  setWorkspaceFileLanguage,
  type ChatMessage,
  type WorkspaceFileMeta,
} from './workspace';

export function useRoom({
  roomId,
  signalingUrl,
  password,
  profile,
}: {
  roomId: string;
  signalingUrl: string;
  password: string;
  profile: UserProfile;
}) {
  const [session, setSession] = useState<CollaborationSession | null>(null);
  const [snapshot, setSnapshot] = useState<CollaborationSnapshot>({
    ready: false,
    roomId,
    signalingConnected: false,
    remotePeerCount: 0,
    idbSynced: false,
    peers: [],
    hasPassword: false,
  });
  const [files, setFiles] = useState<WorkspaceFileMeta[]>([]);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const undoManagersRef = useRef<Map<string, Y.UndoManager>>(new Map());
  const initialProfileRef = useRef(profile);

  useEffect(() => {
    undoManagersRef.current.forEach((um) => um.destroy());
    undoManagersRef.current.clear();

    const nextSession = new CollaborationSession({
      roomId,
      signalingUrl,
      password,
      profile: initialProfileRef.current,
      onSnapshot: setSnapshot,
    });
    setSession(nextSession);

    const filesMap = getFilesMap(nextSession.doc);
    const chatArray = getChatArray(nextSession.doc);

    const syncFiles = () => {
      const nextFiles = listWorkspaceFiles(nextSession.doc);
      setFiles(nextFiles);
      setOpenTabIds((prev) => {
        const validIds = new Set(nextFiles.map((f) => f.id));
        const kept = prev.filter((id) => validIds.has(id));
        return kept.length === 0 && nextFiles.length > 0 ? [nextFiles[0].id] : kept;
      });
      setActiveFileId((prev) =>
        prev && nextFiles.some((f) => f.id === prev) ? prev : (nextFiles[0]?.id ?? null),
      );
    };

    const syncChat = () => setChatMessages(chatArray.toArray());

    syncFiles();
    syncChat();
    filesMap.observeDeep(syncFiles);
    chatArray.observe(syncChat);

    return () => {
      filesMap.unobserveDeep(syncFiles);
      chatArray.unobserve(syncChat);
      undoManagersRef.current.forEach((um) => um.destroy());
      undoManagersRef.current.clear();
      nextSession.destroy();
    };
  }, [roomId, signalingUrl, password]);

  useEffect(() => {
    session?.updateProfile(profile);
  }, [session, profile]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? null,
    [files, activeFileId],
  );

  useEffect(() => {
    session?.setActiveFile(activeFile?.id ?? null, activeFile?.name ?? null);
  }, [session, activeFile?.id, activeFile?.name]);

  const activeYText = useMemo(
    () => (session && activeFile ? getFileText(session.doc, activeFile.id) : null),
    [session, activeFile],
  );

  const activeUndoManager = useMemo(() => {
    if (!activeFile || !activeYText) return null;
    const existing = undoManagersRef.current.get(activeFile.id);
    if (existing) return existing;
    const created = new Y.UndoManager(activeYText);
    undoManagersRef.current.set(activeFile.id, created);
    return created;
  }, [activeFile, activeYText]);

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => files.find((f) => f.id === id))
        .filter((f): f is WorkspaceFileMeta => Boolean(f)),
    [openTabIds, files],
  );

  const selectFile = useCallback((fileId: string) => {
    setActiveFileId(fileId);
    setOpenTabIds((prev) => (prev.includes(fileId) ? prev : [...prev, fileId]));
  }, []);

  const closeTab = useCallback(
    (fileId: string) => {
      setOpenTabIds((prev) => {
        const next = prev.filter((id) => id !== fileId);
        if (activeFileId === fileId) {
          setActiveFileId(next[next.length - 1] ?? null);
        }
        return next;
      });
    },
    [activeFileId],
  );

  const createFile = useCallback(
    (name: string) => {
      if (!session) return;
      const lang = detectLanguageFromFilename(name);
      const id = createWorkspaceFile(session.doc, name, getStarterSnippetForLanguage(lang), lang);
      selectFile(id);
    },
    [session, selectFile],
  );

  const renameFile = useCallback(
    (fileId: string, newName: string) => {
      if (session) renameWorkspaceFile(session.doc, fileId, newName);
    },
    [session],
  );

  const deleteFile = useCallback(
    (fileId: string) => {
      if (!session) return;
      undoManagersRef.current.get(fileId)?.destroy();
      undoManagersRef.current.delete(fileId);
      deleteWorkspaceFile(session.doc, fileId);
    },
    [session],
  );

  const setFileLanguage = useCallback(
    (fileId: string, language: SupportedLanguage) => {
      if (session) setWorkspaceFileLanguage(session.doc, fileId, language);
    },
    [session],
  );

  const sendChat = useCallback(
    (text: string) => {
      if (!session || !text.trim()) return;
      appendChatMessage(session.doc, {
        senderId: session.doc.clientID,
        senderName: profile.name,
        senderColor: profile.color,
        text: text.trim(),
      });
    },
    [session, profile.name, profile.color],
  );

  const seedStarterFiles = useCallback(() => {
    if (session) seedStarterWorkspaceIfEmpty(session.doc);
  }, [session]);

  const getFileContent = useCallback(
    (fileId: string) => (session ? getFileText(session.doc, fileId)?.toString() ?? '' : ''),
    [session],
  );

  return {
    session,
    snapshot,
    files,
    openTabs,
    activeFile,
    activeYText,
    activeUndoManager,
    chatMessages,
    selectFile,
    closeTab,
    createFile,
    renameFile,
    deleteFile,
    setFileLanguage,
    sendChat,
    seedStarterFiles,
    getFileContent,
  };
}

