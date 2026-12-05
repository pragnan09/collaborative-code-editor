import { IndexeddbPersistence } from 'y-indexeddb';
import { WebrtcProvider } from 'y-webrtc';
import * as Y from 'yjs';
import type { UserProfile } from '../lib/identity';
import { getFilesMap, getMetaMap, seedStarterWorkspaceIfEmpty } from './workspace';

export type Awareness = WebrtcProvider['awareness'];

export interface PeerPresence {
  clientId: number;
  name: string;
  color: string;
  activeFileId: string | null;
  activeFileName: string | null;
  isLocal: boolean;
}

export interface CollaborationSnapshot {
  ready: boolean;
  roomId: string;
  signalingConnected: boolean;
  remotePeerCount: number;
  idbSynced: boolean;
  peers: PeerPresence[];
  hasPassword: boolean;
}

function hexToRgba(hex: string, alpha = 0.24): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 'rgba(56, 189, 248, 0.24)';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function snapshotsEqual(a: CollaborationSnapshot, b: CollaborationSnapshot): boolean {
  if (
    a.ready !== b.ready ||
    a.roomId !== b.roomId ||
    a.signalingConnected !== b.signalingConnected ||
    a.remotePeerCount !== b.remotePeerCount ||
    a.idbSynced !== b.idbSynced ||
    a.hasPassword !== b.hasPassword ||
    a.peers.length !== b.peers.length
  ) {
    return false;
  }
  for (let i = 0; i < a.peers.length; i++) {
    const p1 = a.peers[i];
    const p2 = b.peers[i];
    if (
      p1.clientId !== p2.clientId ||
      p1.name !== p2.name ||
      p1.color !== p2.color ||
      p1.activeFileId !== p2.activeFileId ||
      p1.activeFileName !== p2.activeFileName ||
      p1.isLocal !== p2.isLocal
    ) {
      return false;
    }
  }
  return true;
}

export function readAwarenessPeers(awareness: Awareness, localClientId: number): PeerPresence[] {
  const peers: PeerPresence[] = [];
  awareness.getStates().forEach((state, clientId) => {
    const user = (state as { user?: Record<string, unknown> })?.user;
    if (!user) return;
    peers.push({
      clientId,
      name: String(user.name ?? `Peer ${clientId}`),
      color: String(user.color ?? '#38bdf8'),
      activeFileId: typeof user.activeFileId === 'string' ? user.activeFileId : null,
      activeFileName: typeof user.activeFileName === 'string' ? user.activeFileName : null,
      isLocal: clientId === localClientId,
    });
  });

  return peers.sort((a, b) =>
    a.isLocal !== b.isLocal ? (a.isLocal ? -1 : 1) : a.name.localeCompare(b.name),
  );
}

/**
 * Manages the Y.Doc, WebrtcProvider, optional IndexedDB persistence, and Awareness state
 * for a single collaborative editing room.
 */
export class CollaborationSession {
  public readonly doc = new Y.Doc();
  public readonly roomId: string;
  public readonly signalingUrl: string;
  public provider: WebrtcProvider | null = null;

  private idb: IndexeddbPersistence | null = null;
  private disposed = false;
  private idbSynced = false;
  private webrtcPeers: string[] = [];
  private bcPeers: string[] = [];
  private activeFileId: string | null = null;
  private activeFileName: string | null = null;
  private profile: UserProfile;
  private readonly password: string;
  private readonly onSnapshot: (snapshot: CollaborationSnapshot) => void;
  private lastSnapshot: CollaborationSnapshot | null = null;
  private statusPollTimer: number | null = null;
  private seedTimer: number | null = null;
  private idbFallbackTimer: number | null = null;

  constructor(opts: {
    roomId: string;
    signalingUrl: string;
    password?: string;
    profile: UserProfile;
    onSnapshot: (snapshot: CollaborationSnapshot) => void;
  }) {
    this.roomId = opts.roomId;
    this.signalingUrl = opts.signalingUrl;
    this.password = opts.password?.trim() ?? '';
    this.profile = opts.profile;
    this.onSnapshot = opts.onSnapshot;
    void this.init();
  }

  private async init(): Promise<void> {
    // Wait one microtask so React StrictMode synchronous unmount/remount cancels cleanly
    // before registering the room in y-webrtc's module-level room map.
    await Promise.resolve();
    if (this.disposed) return;

    const canUseIndexedDb =
      typeof window !== 'undefined' &&
      window.location.protocol !== 'file:' &&
      'indexedDB' in window;

    if (canUseIndexedDb) {
      try {
        this.idb = new IndexeddbPersistence(`synccode-room:${this.roomId}`, this.doc);
      } catch {
        this.idb = null;
      }
    }

    const provider = new WebrtcProvider(this.roomId, this.doc, {
      signaling: this.signalingUrl ? [this.signalingUrl] : [],
      password: this.password || undefined,
      filterBcConns: true,
    });
    this.provider = provider;
    this.pushLocalAwareness();

    const emitIfChanged = () => {
      if (this.disposed) return;
      const next = this.getSnapshot();
      if (!this.lastSnapshot || !snapshotsEqual(this.lastSnapshot, next)) {
        this.lastSnapshot = next;
        this.onSnapshot(next);
      }
    };

    provider.awareness.on('change', emitIfChanged);
    provider.on('peers', (event) => {
      this.webrtcPeers = [...event.webrtcPeers];
      this.bcPeers = [...event.bcPeers];
      emitIfChanged();
    });
    provider.on('status', emitIfChanged);
    this.statusPollTimer = window.setInterval(emitIfChanged, 1000);

    let seeded = false;
    const scheduleSeed = () => {
      if (this.disposed || seeded) return;
      seeded = true;
      if (this.idbFallbackTimer !== null) {
        clearTimeout(this.idbFallbackTimer);
        this.idbFallbackTimer = null;
      }
      this.idbSynced = true;
      emitIfChanged();

      if (getFilesMap(this.doc).size === 0 && getMetaMap(this.doc).get('seeded') !== true) {
        const delay = this.webrtcPeers.length > 0 || this.bcPeers.length > 0 ? 500 : 180;
        this.seedTimer = window.setTimeout(() => {
          if (this.disposed) return;
          seedStarterWorkspaceIfEmpty(this.doc);
          emitIfChanged();
        }, delay);
      }
    };

    if (this.idb) {
      this.idb.whenSynced.then(scheduleSeed, scheduleSeed);
      this.idbFallbackTimer = window.setTimeout(scheduleSeed, 800);
    } else {
      scheduleSeed();
    }

    emitIfChanged();
  }

  public updateProfile(profile: UserProfile): void {
    this.profile = profile;
    this.pushLocalAwareness();
  }

  public setActiveFile(fileId: string | null, fileName: string | null): void {
    this.activeFileId = fileId;
    this.activeFileName = fileName;
    this.pushLocalAwareness();
  }

  private pushLocalAwareness(): void {
    if (!this.provider || this.disposed) return;
    this.provider.awareness.setLocalStateField('user', {
      name: this.profile.name,
      color: this.profile.color,
      colorLight: hexToRgba(this.profile.color, 0.24),
      activeFileId: this.activeFileId,
      activeFileName: this.activeFileName,
    });
  }

  public getSnapshot(): CollaborationSnapshot {
    const signalingConnected =
      this.provider?.signalingConns.some((conn) => Boolean(conn.connected)) ?? false;
    const peers = this.provider
      ? readAwarenessPeers(this.provider.awareness, this.doc.clientID)
      : [];
    const remotePeerCount = Math.max(
      peers.filter((p) => !p.isLocal).length,
      this.webrtcPeers.length + this.bcPeers.length,
    );

    return {
      ready: this.provider !== null && !this.disposed,
      roomId: this.roomId,
      signalingConnected,
      remotePeerCount,
      idbSynced: this.idbSynced,
      peers,
      hasPassword: this.password.length > 0,
    };
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.statusPollTimer !== null) clearInterval(this.statusPollTimer);
    if (this.seedTimer !== null) clearTimeout(this.seedTimer);
    if (this.idbFallbackTimer !== null) clearTimeout(this.idbFallbackTimer);

    try {
      this.provider?.disconnect();
    } catch {
      // Ignore provider disconnect errors during teardown
    }
    try {
      this.provider?.destroy();
    } catch {
      // Ignore provider destroy errors during teardown
    }
    try {
      void this.idb?.destroy();
    } catch {
      // Ignore IndexedDB destroy errors
    }
    try {
      this.doc.destroy();
    } catch {
      // Ignore doc destroy errors
    }

    this.provider = null;
    this.idb = null;
  }
}

