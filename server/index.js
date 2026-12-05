import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { executeCode } from './executor.js';
import { attachSignalingServer } from './signaling.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const MAX_HTTP_BODY_BYTES = 512 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_HTTP_BODY_BYTES) {
        rejectBody(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolveBody(text ? JSON.parse(text) : {});
      } catch {
        rejectBody(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...CORS_HEADERS });
  res.end(JSON.stringify(data));
}

/**
 * Create the HTTP + WebSocket server for signaling, /health, /api/execute, and static dist/.
 */
export function createServer({
  port = 4444,
  host = '127.0.0.1',
  pingIntervalMs = 30_000,
} = {}) {
  const distDir = resolve(rootDir, 'dist');
  let signaling;

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    const reqPath = (req.url ?? '/').split('?')[0];

    if (reqPath === '/health') {
      sendJson(res, 200, {
        status: 'ok',
        topics: signaling.topics.size,
        clients: signaling.wss.clients.size,
      });
      return;
    }

    if (reqPath === '/api/execute' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = await executeCode({
          language: body?.language,
          code: body?.code,
          stdin: typeof body?.stdin === 'string' ? body.stdin : '',
        });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          stage: 'validate',
          stdout: '',
          stderr: err instanceof Error ? err.message : 'Bad request',
          exitCode: 1,
          timedOut: false,
          durationMs: 0,
        });
      }
      return;
    }

    if (req.method === 'GET' && existsSync(distDir)) {
      const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const candidate = resolve(distDir, rel);
      if (candidate.startsWith(distDir) && existsSync(candidate)) {
        try {
          const data = await readFile(candidate);
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[extname(candidate)] ?? 'application/octet-stream',
            ...CORS_HEADERS,
          });
          res.end(data);
          return;
        } catch {
          // Fall through to plain response
        }
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/plain', ...CORS_HEADERS });
    res.end('SyncCode signaling & runner server');
  });

  signaling = attachSignalingServer(server, { pingIntervalMs });

  return {
    server,
    wss: signaling.wss,
    start: () =>
      new Promise((resolveStart, rejectStart) => {
        server.once('error', rejectStart);
        server.listen(port, host, () => {
          server.off('error', rejectStart);
          const addr = server.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          resolveStart({ host, port: actualPort, url: `ws://${host}:${actualPort}` });
        });
      }),
    close: async () => {
      await signaling.close();
      await new Promise((resolveClose) => server.close(resolveClose));
    },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const port = Number.parseInt(process.env.SIGNALING_PORT ?? '4444', 10);
  const host = process.env.SIGNALING_HOST ?? '0.0.0.0';
  const srv = createServer({ port, host });
  srv.start().then(({ url }) => {
    console.log(`[server] Signaling & runner listening on ${url}`);
  });

  if (process.argv.includes('--dev')) {
    const vite = spawn(process.execPath, [resolve(rootDir, 'node_modules/vite/bin/vite.js')], {
      cwd: rootDir,
      stdio: 'inherit',
      env: process.env,
    });
    const shutdown = () => {
      vite.kill();
      srv.close().then(() => process.exit(0));
    };
    vite.on('exit', (code) => {
      srv.close().then(() => process.exit(code ?? 0));
    });
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
}

