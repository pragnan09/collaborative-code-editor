import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function nextJson(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    ws.once('message', (raw) => resolve(JSON.parse(raw.toString()) as Record<string, unknown>));
  });
}

describe('WebSocket signaling & HTTP server', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) await closers.pop()!();
  });

  it('serves /health and handles ping, subscribe, publish, unsubscribe, and CORS', async () => {
    const srv = createServer({ port: 0, host: '127.0.0.1' });
    const info = await srv.start();
    closers.push(() => srv.close());

    const healthRes = await fetch(`http://127.0.0.1:${info.port}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: 'ok', topics: 0, clients: 0 });

    const preflight = await fetch(`http://127.0.0.1:${info.port}/api/execute`, {
      method: 'OPTIONS',
    });
    expect(preflight.status).toBe(204);

    const c1 = await connectWs(info.url);
    const c2 = await connectWs(info.url);
    const outsider = await connectWs(info.url);

    try {
      const pongPromise = nextJson(c1);
      c1.send(JSON.stringify({ type: 'ping' }));
      expect(await pongPromise).toEqual({ type: 'pong' });

      c1.send(JSON.stringify({ type: 'subscribe', topics: ['room-alpha'] }));
      c2.send(JSON.stringify({ type: 'subscribe', topics: ['room-alpha'] }));
      outsider.send(JSON.stringify({ type: 'subscribe', topics: ['room-beta'] }));
      await new Promise((r) => setTimeout(r, 30));

      let outsiderGotMessage = false;
      outsider.once('message', () => {
        outsiderGotMessage = true;
      });

      const msgPromise = nextJson(c2);
      c1.send(JSON.stringify({ type: 'publish', topic: 'room-alpha', data: { from: 'c1' } }));
      const forwarded = await msgPromise;
      expect(forwarded.clients).toBe(2);
      expect(forwarded.data).toEqual({ from: 'c1' });

      await new Promise((r) => setTimeout(r, 30));
      expect(outsiderGotMessage).toBe(false);

      c1.send(JSON.stringify({ type: 'unsubscribe', topics: ['room-alpha'] }));
      await new Promise((r) => setTimeout(r, 30));

      const afterUnsubHealth = await (await fetch(`http://127.0.0.1:${info.port}/health`)).json();
      expect(afterUnsubHealth.topics).toBe(2);
    } finally {
      c1.close();
      c2.close();
      outsider.close();
    }
  });
});

