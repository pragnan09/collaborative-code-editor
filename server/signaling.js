import { WebSocket, WebSocketServer } from 'ws';

function sendJson(conn, payload, onError) {
  if (conn.readyState !== WebSocket.OPEN) {
    return;
  }
  try {
    conn.send(JSON.stringify(payload));
  } catch {
    onError();
  }
}

/**
 * Attach a y-webrtc compatible WebSocket signaling relay to an HTTP server.
 * Supports subscribe, unsubscribe, publish, and ping/pong with a heartbeat interval.
 */
export function attachSignalingServer(httpServer, { pingIntervalMs = 30_000 } = {}) {
  const topics = new Map();
  const wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (conn) => {
    const subscribed = new Set();
    let closed = false;
    let pongReceived = true;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      subscribed.forEach((topic) => {
        const subs = topics.get(topic);
        if (!subs) return;
        subs.delete(conn);
        if (subs.size === 0) topics.delete(topic);
      });
      subscribed.clear();
      clearInterval(pingTimer);
    };

    const pingTimer = setInterval(() => {
      if (!pongReceived) {
        conn.terminate();
        cleanup();
        return;
      }
      pongReceived = false;
      try {
        conn.ping();
      } catch {
        cleanup();
      }
    }, pingIntervalMs);

    conn.on('pong', () => {
      pongReceived = true;
    });
    conn.on('close', cleanup);
    conn.on('error', cleanup);

    conn.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string' || closed) return;

      if (msg.type === 'subscribe') {
        for (const topic of Array.isArray(msg.topics) ? msg.topics : []) {
          if (typeof topic !== 'string' || !topic) continue;
          let subs = topics.get(topic);
          if (!subs) {
            subs = new Set();
            topics.set(topic, subs);
          }
          subs.add(conn);
          subscribed.add(topic);
        }
      } else if (msg.type === 'unsubscribe') {
        for (const topic of Array.isArray(msg.topics) ? msg.topics : []) {
          const subs = topics.get(topic);
          if (subs) {
            subs.delete(conn);
            if (subs.size === 0) topics.delete(topic);
          }
          subscribed.delete(topic);
        }
      } else if (msg.type === 'publish' && typeof msg.topic === 'string' && msg.topic) {
        const receivers = topics.get(msg.topic);
        if (!receivers) return;
        const outbound = { ...msg, clients: receivers.size };
        receivers.forEach((receiver) => {
          sendJson(receiver, outbound, () => {
            if (receiver === conn) cleanup();
          });
        });
      } else if (msg.type === 'ping') {
        sendJson(conn, { type: 'pong' }, cleanup);
      }
    });
  });

  const close = () =>
    new Promise((resolveClose) => {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore already-closed sockets
        }
      }
      wss.close(resolveClose);
    });

  return { wss, topics, close };
}

