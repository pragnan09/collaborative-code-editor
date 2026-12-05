# SyncCode — Real-Time Collaborative Code Editor

A peer-to-peer collaborative code editor built with **React 19**, **TypeScript**, **CodeMirror 6**, **Yjs**, **WebRTC (`y-webrtc`)**, **IndexedDB (`y-indexeddb`)**, and a lightweight **Node.js (`ws`)** signaling & execution server.

## Features

- **Conflict-Free Multi-File Editing**: Concurrent edits across multiple files converge automatically using Yjs CRDTs (`Y.Map` + per-file `Y.Text`), with per-peer `Y.UndoManager` isolation so undo only reverts your own changes.
- **Live Peer Presence & Cursors**: Displays remote cursor carets, selections, active file indicators, and a **Follow** button via Yjs `Awareness`.
- **Room Management & Optional E2EE**: Shareable `?room=...` URLs, customizable display name/color, synced Room Chat (`Y.Array`), and optional AES-GCM room passphrase encryption via `y-webrtc`.
- **Offline-First Persistence**: Saves workspace state locally in IndexedDB (`y-indexeddb`) and merges changes on reconnect.
- **In-Browser & Native Code Runner**:
  - **JavaScript & HTML/CSS**: Runs safely client-side inside a sandboxed `<iframe sandbox="allow-scripts">` with captured console output.
  - **Python, C (`gcc`), & C++20 (`g++`)**: Compiles and executes with optional `stdin` through `POST /api/execute`.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["Browser Client (React + CodeMirror 6)"]
    UI["App + Sidebar + BottomPanel"]
    CM["CodeEditor (yCollab)"]
    YDOC["Y.Doc (files Y.Map, chat Y.Array)"]
    IDB["IndexeddbPersistence"]
    UI --> CM --> YDOC
    YDOC <--> IDB
  end

  subgraph Mesh["Peer-to-Peer Sync"]
    RTC["WebRTC DataChannels & BroadcastChannel"]
  end

  subgraph Server["Node.js Server (server/)"]
    HTTP["index.js (/health, /api/execute, dist/)"]
    SIG["signaling.js (WebSocket Relay)"]
    EXEC["executor.js (python / gcc / g++)"]
    HTTP --> EXEC
    HTTP --- SIG
  end

  YDOC <-->|"CRDT & Awareness deltas"| RTC
  Client <-->|"SDP / ICE Signaling (ws://)"| SIG
  UI -->|"POST /api/execute"| HTTP
```

### Folder Structure

- `server/`
  - `index.js`: HTTP server (`/health`, `/api/execute`, static `dist/`) and `--dev` Vite launcher.
  - `signaling.js`: `y-webrtc` WebSocket room relay (`subscribe`, `unsubscribe`, `publish`, `ping`/`pong`).
  - `executor.js`: Isolated temp-directory runner for Python, C, and C++20 with payload and timeout limits.
- `src/sync/`
  - `workspace.ts`: Pure Yjs CRDT helpers for files, starter seeding, and room chat.
  - `session.ts`: `CollaborationSession` managing `WebrtcProvider`, `IndexeddbPersistence`, and `Awareness`.
  - `useRoom.ts`: React hook unifying session lifecycle, open tabs, and per-file `Y.UndoManager`s.
- `src/lib/`
  - `languages.ts`, `identity.ts`, `runner.ts`: Language modes, room URL/profile persistence, and runner bridges.
- `src/components/`: `CodeEditor.tsx`, `Sidebar.tsx`, `BottomPanel.tsx`, `RoomModal.tsx`.
- `tests/`: Vitest unit and integration tests (`workspace.test.ts`, `session.test.ts`, `signaling.test.ts`, `executor.test.ts`).

---

## Local Setup

### Prerequisites
- **Node.js** `20+`
- Optional (only needed to run `.py`, `.c`, or `.cpp` files): `python` (or `python3`), `gcc`, and `g++` on your `PATH`.

### Commands

```powershell
# 1. Install dependencies
npm.cmd install

# 2. Start dev server (signaling/runner on :4444 + Vite HMR on :5173)
npm.cmd run dev

# 3. Build production bundle (also emits file://-compatible dist/index.html)
npm.cmd run build

# 4. Serve production build + signaling + runner on http://localhost:4444
npm.cmd start

# 5. Run unit & integration test suite
npm.cmd test
```

Open two browser tabs to the same `?room=...` URL (via **Share Link**) to test concurrent editing, live cursors, and Room Chat.

---

## Key Technical Trade-Offs

1. **Yjs CRDTs vs. Centralized Operational Transformation (OT)**:
   - *Choice*: Yjs CRDTs (`Y.Doc`, `Y.Text`, `Y.Map`).
   - *Why*: CRDTs allow peers to merge edits deterministically without a central transformation server, making P2P WebRTC sync and offline IndexedDB persistence straightforward.
   - *Trade-off*: Deleted characters remain as CRDT tombstones in memory over very long sessions, increasing state size compared to server-compacted OT logs.
2. **WebRTC P2P + WebSocket Signaling vs. WebSocket-Only Relay**:
   - *Choice*: `y-webrtc` data channels paired with a minimal WebSocket signaling server.
   - *Why*: Once peers exchange SDP/ICE messages, document updates flow peer-to-peer rather than through the backend, keeping server bandwidth minimal; same-origin tabs also sync directly over `BroadcastChannel`.
   - *Trade-off*: A WebSocket signaling server is still required for peer discovery, and direct P2P connections can fail across restrictive NATs without a TURN server.
3. **CodeMirror 6 vs. `<textarea>` or Monaco**:
   - *Choice*: CodeMirror 6 with `y-codemirror.next`.
   - *Why*: Much smaller bundle footprint and modular language packages than Monaco, while providing native remote cursor decorations and `Y.UndoManager` bindings that a plain `<textarea>` cannot easily replicate.
4. **Client-Side Sandbox vs. Backend Execution**:
   - *Choice*: Sandboxed `<iframe sandbox="allow-scripts">` for JavaScript/HTML; Node subprocess runner for Python/C/C++.
   - *Why*: Keeps browser code isolated client-side with zero server load while still enabling real `gcc`/`g++`/`python` compilation and `stdin` execution locally.

---

## Known Limitations

- **No TURN Relay**: WebRTC uses default STUN/direct ICE without a configured TURN server; peers behind symmetric/corporate firewalls may fail to connect directly.
- **Single-Node Signaling**: Room subscriptions live in an in-memory `Map` in `server/signaling.js`, so horizontal scaling across multiple Node processes would require a shared pub/sub layer (e.g., Redis).
- **Local Compiler Trust Boundary**: `server/executor.js` isolates runs using temporary directories, `256 KB` payload limits, `128 KB` output caps, and `5s` run / `15s` compile timeouts—not OS containers/cgroups—so it is intended for local development and trusted demos rather than untrusted multi-tenant hosting.

