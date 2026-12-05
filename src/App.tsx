import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Lock,
  MessageSquare,
  PanelBottom,
  PanelLeft,
  Play,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { BottomPanel, type ExecutionSummary } from './components/BottomPanel';
import { CodeEditor, type CursorStats } from './components/CodeEditor';
import { RoomModal } from './components/RoomModal';
import { Sidebar } from './components/Sidebar';
import {
  buildInviteUrl,
  getInitialRoomId,
  loadSignalingUrl,
  loadUserProfile,
  saveSignalingUrl,
  saveUserProfile,
  setRoomInUrl,
  type UserProfile,
} from './lib/identity';
import { LANGUAGE_OPTIONS, type SupportedLanguage } from './lib/languages';
import {
  buildPreviewDocument,
  executeServerCode,
  isServerExecutedLanguage,
  type ConsoleEntry,
  type PreviewDocument,
} from './lib/runner';
import { useRoom } from './sync/useRoom';

export function App() {
  const [roomId, setRoomId] = useState<string>(() => getInitialRoomId());
  const [signalingUrl, setSignalingUrl] = useState<string>(() => loadSignalingUrl());
  const [password, setPassword] = useState<string>('');
  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<'output' | 'chat'>('output');
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [fontSize, setFontSize] = useState(14);
  const [cursorStats, setCursorStats] = useState<CursorStats>({
    line: 1,
    column: 1,
    selectionLength: 0,
    totalLines: 1,
  });

  const [preview, setPreview] = useState<PreviewDocument | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [stdinValue, setStdinValue] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [executionSummary, setExecutionSummary] = useState<ExecutionSummary | null>(null);

  const room = useRoom({ roomId, signalingUrl, password, profile });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        source?: string;
        level?: ConsoleEntry['level'];
        args?: string[];
        timestamp?: number;
      } | null;
      if (!data || data.source !== 'synccode-runner') return;
      setConsoleEntries((prev) => [
        ...prev.slice(-199),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          level: data.level ?? 'log',
          args: Array.isArray(data.args) ? data.args : [],
          timestamp: data.timestamp ?? Date.now(),
        },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleUpdateProfile = useCallback((next: UserProfile) => {
    setProfile(next);
    saveUserProfile(next);
  }, []);

  const handleCopyInvite = useCallback(async () => {
    const url = buildInviteUrl(roomId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      window.prompt('Copy invite URL:', url);
    }
  }, [roomId]);

  const handleDownloadActiveFile = useCallback(() => {
    if (!room.activeFile || !room.activeYText) return;
    const blob = new Blob([room.activeYText.toString()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = room.activeFile.name;
    link.click();
    URL.revokeObjectURL(url);
  }, [room.activeFile, room.activeYText]);

  const handleRunCode = useCallback(async () => {
    if (!room.activeFile || !room.activeYText) return;
    setPanelOpen(true);
    setPanelTab('output');
    setConsoleEntries([]);
    setExecutionSummary(null);

    const code = room.activeYText.toString();
    if (isServerExecutedLanguage(room.activeFile.language)) {
      setIsRunning(true);
      setPreview({
        kind: 'server',
        srcDoc: '',
        message: `Running ${room.activeFile.language}...`,
      });
      try {
        const res = await executeServerCode({
          language: room.activeFile.language,
          code,
          stdin: stdinValue,
          signalingUrl,
        });
        const entries: ConsoleEntry[] = [];
        if (res.stdout) {
          entries.push({
            id: `out-${Date.now()}`,
            level: 'log',
            args: [res.stdout.replace(/\r?\n$/, '')],
            timestamp: Date.now(),
          });
        }
        if (res.stderr) {
          entries.push({
            id: `err-${Date.now()}`,
            level: 'error',
            args: [res.stderr.replace(/\r?\n$/, '')],
            timestamp: Date.now(),
          });
        }
        if (!res.stdout && !res.stderr) {
          entries.push({
            id: `info-${Date.now()}`,
            level: 'info',
            args: [`(Exited with code ${res.exitCode} and no output)`],
            timestamp: Date.now(),
          });
        }
        setConsoleEntries(entries);
        setExecutionSummary({
          ok: res.ok,
          stage: res.stage,
          exitCode: res.exitCode,
          durationMs: res.durationMs,
        });
      } finally {
        setIsRunning(false);
      }
      return;
    }

    const cssFile = room.files.find((f) => f.language === 'css');
    const companionCss = cssFile ? room.getFileContent(cssFile.id) : '';
    setPreview(buildPreviewDocument(room.activeFile.language, code, companionCss));
    setRunNonce((n) => n + 1);
  }, [room, stdinValue, signalingUrl]);

  const handleApplyRoomSettings = useCallback(
    (next: { roomId: string; signalingUrl: string; password: string }) => {
      setRoomInUrl(next.roomId);
      saveSignalingUrl(next.signalingUrl);
      setRoomId(next.roomId);
      setSignalingUrl(next.signalingUrl);
      setPassword(next.password);
      setRoomModalOpen(false);
    },
    [],
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn"
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            onClick={() => setSidebarOpen((v) => !v)}
          >
            <PanelLeft size={16} />
          </button>
          <div className="brand">
            <Code2 size={18} className="brand-icon" />
            <span className="brand-name">SyncCode</span>
            <span className="brand-tag">WebRTC + Yjs</span>
          </div>
          <button type="button" className="room-pill" onClick={() => setRoomModalOpen(true)}>
            <span
              className={`status-dot ${room.snapshot.signalingConnected ? 'online' : 'connecting'}`}
            />
            {room.snapshot.hasPassword && <Lock size={12} />}
            <span>{roomId}</span>
            <Settings2 size={13} className="muted-icon" />
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopyInvite}>
            {copiedInvite ? <Check size={13} className="ok" /> : <Copy size={13} />}
            {copiedInvite ? 'Copied Link' : 'Share Link'}
          </button>
        </div>

        <div className="topbar-right">
          <div className="avatar-stack">
            {room.snapshot.peers.slice(0, 5).map((peer) => (
              <span
                key={peer.clientId}
                className="avatar-chip"
                style={{ backgroundColor: peer.color }}
                title={peer.isLocal ? `${peer.name} (you)` : peer.name}
              >
                {peer.name.slice(0, 2).toUpperCase()}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-accent"
            onClick={handleRunCode}
            disabled={!room.activeFile || isRunning}
          >
            <Play size={13} />
            Run
          </button>
          <button
            type="button"
            className={`btn btn-sm ${panelOpen && panelTab === 'chat' ? 'btn-active' : ''}`}
            onClick={() => {
              if (panelOpen && panelTab === 'chat') {
                setPanelOpen(false);
              } else {
                setPanelOpen(true);
                setPanelTab('chat');
              }
            }}
          >
            <MessageSquare size={13} />
            Chat
            {room.chatMessages.length > 0 && (
              <span className="count-pill">{room.chatMessages.length}</span>
            )}
          </button>
          <button
            type="button"
            className="icon-btn"
            title={panelOpen ? 'Hide panel' : 'Show panel'}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <PanelBottom size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Download active file"
            onClick={handleDownloadActiveFile}
            disabled={!room.activeFile}
          >
            <Download size={16} />
          </button>
        </div>
      </header>

      <div className="workspace-layout">
        {sidebarOpen && (
          <Sidebar
            files={room.files}
            activeFileId={room.activeFile?.id ?? null}
            peers={room.snapshot.peers}
            profile={profile}
            signalingConnected={room.snapshot.signalingConnected}
            remotePeerCount={room.snapshot.remotePeerCount}
            idbSynced={room.snapshot.idbSynced}
            onSelectFile={room.selectFile}
            onCreateFile={room.createFile}
            onRenameFile={room.renameFile}
            onDeleteFile={room.deleteFile}
            onUpdateProfile={handleUpdateProfile}
          />
        )}

        <main className="editor-area">
          <div className="tabs-bar">
            <div className="tabs-scroll">
              {room.openTabs.map((tab) => (
                <div
                  key={tab.id}
                  className={`editor-tab ${tab.id === room.activeFile?.id ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="tab-label"
                    onClick={() => room.selectFile(tab.id)}
                  >
                    {tab.name}
                  </button>
                  <button
                    type="button"
                    className="tab-close"
                    aria-label={`Close ${tab.name}`}
                    onClick={() => room.closeTab(tab.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {room.activeFile && (
              <div className="editor-controls">
                <select
                  aria-label="Language"
                  className="lang-select"
                  value={room.activeFile.language}
                  onChange={(e) =>
                    room.setFileLanguage(room.activeFile!.id, e.target.value as SupportedLanguage)
                  }
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="font-controls">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setFontSize((s) => Math.max(11, s - 1))}
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setFontSize((s) => Math.min(22, s + 1))}
                  >
                    A+
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="editor-container">
            {room.activeFile &&
            room.activeYText &&
            room.activeUndoManager &&
            room.snapshot.ready &&
            room.session?.provider ? (
              <CodeEditor
                fileId={room.activeFile.id}
                yText={room.activeYText}
                language={room.activeFile.language}
                awareness={room.session.provider.awareness}
                undoManager={room.activeUndoManager}
                fontSize={fontSize}
                onCursorChange={setCursorStats}
              />
            ) : (
              <div className="empty-editor">
                <Sparkles size={28} className="brand-icon" />
                <h3>No file selected</h3>
                <p>Select a file, create a new file, or load the starter workspace.</p>
                <div className="empty-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => room.createFile('untitled.js')}
                  >
                    New File
                  </button>
                  {room.files.length === 0 && room.session && (
                    <button type="button" className="btn" onClick={room.seedStarterFiles}>
                      Load Starter Files
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {panelOpen && (
            <BottomPanel
              activeTab={panelTab}
              activeLanguage={room.activeFile?.language ?? null}
              preview={preview}
              runNonce={runNonce}
              consoleEntries={consoleEntries}
              isRunning={isRunning}
              executionSummary={executionSummary}
              stdinValue={stdinValue}
              chatMessages={room.chatMessages}
              onTabChange={setPanelTab}
              onStdinChange={setStdinValue}
              onClearConsole={() => {
                setConsoleEntries([]);
                setExecutionSummary(null);
              }}
              onRunCode={handleRunCode}
              onClose={() => setPanelOpen(false)}
              onSendChat={room.sendChat}
            />
          )}
        </main>
      </div>

      <footer className="statusbar">
        <div className="statusbar-left">
          <span>
            Ln {cursorStats.line}, Col {cursorStats.column}
          </span>
          {cursorStats.selectionLength > 0 && <span>({cursorStats.selectionLength} selected)</span>}
          <span>{cursorStats.totalLines} lines</span>
        </div>
        <div className="statusbar-right">
          <span>{room.activeFile ? room.activeFile.language : 'no file'}</span>
          <span>
            {room.snapshot.remotePeerCount > 0
              ? `${room.snapshot.remotePeerCount} remote peer(s)`
              : 'solo session'}
          </span>
          <span>{room.snapshot.idbSynced ? 'Synced' : 'Syncing...'}</span>
        </div>
      </footer>

      {roomModalOpen && (
        <RoomModal
          currentRoomId={roomId}
          currentSignalingUrl={signalingUrl}
          currentPassword={password}
          onApply={handleApplyRoomSettings}
          onClose={() => setRoomModalOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
