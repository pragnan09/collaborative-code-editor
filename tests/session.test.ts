import { describe, expect, it } from 'vitest';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { sanitizeRoomId } from '../src/lib/identity';
import { readAwarenessPeers, snapshotsEqual, type CollaborationSnapshot } from '../src/sync/session';

describe('identity and collaboration session helpers', () => {
  it('sanitizes room IDs safely', () => {
    expect(sanitizeRoomId(' My Room! 2026 ')).toBe('my-room-2026');
    expect(sanitizeRoomId('___')).toBe('___');
    expect(sanitizeRoomId('   ').length).toBeGreaterThan(0);
  });

  it('reads and sorts awareness peers with local peer first', () => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);

    awareness.setLocalStateField('user', {
      name: 'Zelda',
      color: '#38bdf8',
      activeFileId: 'f1',
      activeFileName: 'app.js',
    });

    const peers = readAwarenessPeers(awareness, doc.clientID);
    expect(peers).toHaveLength(1);
    expect(peers[0]).toMatchObject({
      clientId: doc.clientID,
      name: 'Zelda',
      color: '#38bdf8',
      activeFileId: 'f1',
      activeFileName: 'app.js',
      isLocal: true,
    });

    awareness.destroy();
    doc.destroy();
  });

  it('compares collaboration snapshots accurately to avoid redundant re-renders', () => {
    const base: CollaborationSnapshot = {
      ready: true,
      roomId: 'room-1',
      signalingConnected: true,
      remotePeerCount: 1,
      idbSynced: true,
      hasPassword: false,
      peers: [
        {
          clientId: 1,
          name: 'Alice',
          color: '#38bdf8',
          activeFileId: 'f1',
          activeFileName: 'app.js',
          isLocal: true,
        },
      ],
    };

    const same = {
      ...base,
      peers: [{ ...base.peers[0] }],
    };
    const changed = {
      ...base,
      peers: [{ ...base.peers[0], activeFileName: 'main.py' }],
    };

    expect(snapshotsEqual(base, same)).toBe(true);
    expect(snapshotsEqual(base, changed)).toBe(false);
  });
});

