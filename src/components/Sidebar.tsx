import { useState, type FormEvent } from 'react';
import {
  Check,
  FileCode2,
  FilePlus2,
  HardDrive,
  Pencil,
  Radio,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CURSOR_COLORS, type UserProfile } from '../lib/identity';
import { getLanguageBadge } from '../lib/languages';
import type { PeerPresence } from '../sync/session';
import type { WorkspaceFileMeta } from '../sync/workspace';

interface SidebarProps {
  files: WorkspaceFileMeta[];
  activeFileId: string | null;
  peers: PeerPresence[];
  profile: UserProfile;
  signalingConnected: boolean;
  remotePeerCount: number;
  idbSynced: boolean;
  onSelectFile: (fileId: string) => void;
  onCreateFile: (name: string) => void;
  onRenameFile: (fileId: string, newName: string) => void;
  onDeleteFile: (fileId: string) => void;
  onUpdateProfile: (profile: UserProfile) => void;
}

export function Sidebar({
  files,
  activeFileId,
  peers,
  profile,
  signalingConnected,
  remotePeerCount,
  idbSynced,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onUpdateProfile,
}: SidebarProps) {
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftColor, setDraftColor] = useState(profile.color);

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newFileName.trim();
    if (!trimmed) return;
    onCreateFile(trimmed);
    setNewFileName('');
    setCreatingFile(false);
  };

  const handleRenameSubmit = (e: FormEvent, fileId: string) => {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (trimmed) onRenameFile(fileId, trimmed);
    setRenamingId(null);
  };

  const handleProfileSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) return;
    onUpdateProfile({ name: trimmed, color: draftColor });
    setEditingProfile(false);
  };

  return (
    <aside className="sidebar" aria-label="Workspace Sidebar">
      <section className="sidebar-section files-section">
        <div className="sidebar-header">
          <span className="sidebar-title">
            <FileCode2 size={14} /> Workspace Files
          </span>
          <button
            type="button"
            className="icon-btn"
            title="New File"
            onClick={() => {
              setCreatingFile(true);
              setNewFileName('');
            }}
          >
            <FilePlus2 size={15} />
          </button>
        </div>

        {creatingFile && (
          <form className="inline-form" onSubmit={handleCreateSubmit}>
            <input
              autoFocus
              className="inline-input"
              placeholder="e.g. main.py, app.c, solve.cpp"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setCreatingFile(false)}
            />
            <button type="submit" className="icon-btn accent" title="Create">
              <Check size={14} />
            </button>
            <button type="button" className="icon-btn" onClick={() => setCreatingFile(false)}>
              <X size={14} />
            </button>
          </form>
        )}

        <ul className="file-list">
          {files.map((file) => {
            const viewers = peers.filter((p) => !p.isLocal && p.activeFileId === file.id);
            if (renamingId === file.id) {
              return (
                <li key={file.id} className="file-item">
                  <form className="inline-form" onSubmit={(e) => handleRenameSubmit(e, file.id)}>
                    <input
                      autoFocus
                      className="inline-input"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => e.key === 'Escape' && setRenamingId(null)}
                    />
                    <button type="submit" className="icon-btn accent" title="Save name">
                      <Check size={14} />
                    </button>
                  </form>
                </li>
              );
            }

            return (
              <li
                key={file.id}
                className={`file-item ${file.id === activeFileId ? 'active' : ''}`}
              >
                <button
                  type="button"
                  className="file-select-btn"
                  onClick={() => onSelectFile(file.id)}
                >
                  <span className={`lang-badge lang-${file.language}`}>
                    {getLanguageBadge(file.language)}
                  </span>
                  <span className="file-name">{file.name}</span>
                  {viewers.length > 0 && (
                    <span className="file-viewers">
                      {viewers.slice(0, 3).map((viewer) => (
                        <span
                          key={viewer.clientId}
                          className="viewer-dot"
                          style={{ backgroundColor: viewer.color }}
                        />
                      ))}
                    </span>
                  )}
                </button>
                <div className="file-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Rename"
                    onClick={() => {
                      setRenamingId(file.id);
                      setRenameValue(file.name);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete"
                    onClick={() => onDeleteFile(file.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="sidebar-section peers-section">
        <div className="sidebar-header">
          <span className="sidebar-title">
            <Users size={14} /> Collaborators ({peers.length})
          </span>
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              setDraftName(profile.name);
              setDraftColor(profile.color);
              setEditingProfile((v) => !v);
            }}
          >
            {editingProfile ? 'Close' : 'Edit Me'}
          </button>
        </div>

        {editingProfile && (
          <form className="profile-editor" onSubmit={handleProfileSave}>
            <input
              className="inline-input"
              value={draftName}
              maxLength={28}
              onChange={(e) => setDraftName(e.target.value)}
            />
            <div className="color-picker">
              {CURSOR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-swatch ${draftColor === color ? 'selected' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setDraftColor(color)}
                />
              ))}
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Save Identity
            </button>
          </form>
        )}

        <ul className="peer-list">
          {peers.map((peer) => (
            <li key={peer.clientId} className="peer-item">
              <span className="peer-dot" style={{ backgroundColor: peer.color }} />
              <div className="peer-info">
                <span className="peer-name">
                  {peer.name}
                  {peer.isLocal && <span className="you-tag">you</span>}
                </span>
                {peer.activeFileName && <span className="peer-file">{peer.activeFileName}</span>}
              </div>
              {!peer.isLocal && peer.activeFileId && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => onSelectFile(peer.activeFileId!)}
                >
                  Follow
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="sidebar-section status-section">
        <div className="status-row">
          <span className="status-key">
            {signalingConnected ? (
              <Wifi size={13} className="ok" />
            ) : (
              <WifiOff size={13} className="warn" />
            )}
            Signaling
          </span>
          <span className={signalingConnected ? 'ok' : 'warn'}>
            {signalingConnected ? 'Connected' : 'Reconnecting'}
          </span>
        </div>
        <div className="status-row">
          <span className="status-key">
            <Radio size={13} className={remotePeerCount > 0 ? 'ok' : 'muted'} />
            P2P Mesh
          </span>
          <span>{remotePeerCount > 0 ? `${remotePeerCount} peer(s)` : 'Waiting'}</span>
        </div>
        <div className="status-row">
          <span className="status-key">
            <HardDrive size={13} className={idbSynced ? 'ok' : 'muted'} />
            Storage
          </span>
          <span>{idbSynced ? 'Ready' : 'Loading'}</span>
        </div>
      </section>
    </aside>
  );
}

