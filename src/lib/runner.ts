import type { SupportedLanguage } from './languages';

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  args: string[];
  timestamp: number;
}

export interface PreviewDocument {
  kind: 'html' | 'js' | 'server' | 'unsupported';
  srcDoc: string;
  message?: string;
}

export interface ServerExecutionResult {
  ok: boolean;
  stage: 'validate' | 'compile' | 'run';
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  durationMs: number;
}

export function isServerExecutedLanguage(language: SupportedLanguage): boolean {
  return language === 'python' || language === 'c' || language === 'cpp';
}

export function deriveRunnerEndpoint(signalingUrl: string): string {
  const trimmed = signalingUrl.trim();
  if (trimmed.startsWith('ws://')) {
    return `${trimmed.replace(/^ws:\/\//, 'http://').replace(/\/+$/, '')}/api/execute`;
  }
  if (trimmed.startsWith('wss://')) {
    return `${trimmed.replace(/^wss:\/\//, 'https://').replace(/\/+$/, '')}/api/execute`;
  }
  return '/api/execute';
}

export async function executeServerCode(params: {
  language: SupportedLanguage;
  code: string;
  stdin: string;
  signalingUrl: string;
}): Promise<ServerExecutionResult> {
  const body = JSON.stringify({
    language: params.language,
    code: params.code,
    stdin: params.stdin,
  });

  const endpoints = ['/api/execute'];
  const fallback = deriveRunnerEndpoint(params.signalingUrl);
  if (fallback !== '/api/execute') {
    endpoints.push(fallback);
  }

  let lastError = 'network error';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (!res.ok && res.status === 404) {
        lastError = `Endpoint ${url} returned 404`;
        continue;
      }
      return (await res.json()) as ServerExecutionResult;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    stage: 'run',
    stdout: '',
    stderr: `Could not reach code runner server (${lastError}). Start it with npm.cmd run dev.`,
    exitCode: 1,
    timedOut: false,
    durationMs: 0,
  };
}

const CONSOLE_BRIDGE_SCRIPT = `<script>
(function () {
  function formatArg(val) {
    if (typeof val === 'string') return val;
    if (val instanceof Error) return val.stack || val.message || String(val);
    try {
      return JSON.stringify(val, null, 2);
    } catch {
      return String(val);
    }
  }

  function emit(level, args) {
    try {
      window.parent.postMessage(
        {
          source: 'synccode-runner',
          level: level,
          args: Array.prototype.slice.call(args).map(formatArg),
          timestamp: Date.now()
        },
        '*'
      );
    } catch {
      // Ignore postMessage errors inside sandbox
    }
  }

  ['log', 'info', 'warn', 'error'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      emit(level, arguments);
      if (original) original.apply(console, arguments);
    };
  });

  window.addEventListener('error', function (event) {
    emit('error', [event.message + (event.lineno ? ' (line ' + event.lineno + ')' : '')]);
  });

  window.addEventListener('unhandledrejection', function (event) {
    emit('error', ['Unhandled Promise Rejection:', event.reason]);
  });
})();
</script>`;

export function buildPreviewDocument(
  language: SupportedLanguage,
  code: string,
  companionCss = '',
): PreviewDocument {
  if (language === 'html') {
    const cssTag = companionCss.trim() ? `<style>\n${companionCss}\n</style>` : '';
    const htmlOut = /<head[^>]*>/i.test(code)
      ? code.replace(/<head[^>]*>/i, (match) => `${match}\n${CONSOLE_BRIDGE_SCRIPT}\n${cssTag}`)
      : `${CONSOLE_BRIDGE_SCRIPT}\n${cssTag}\n${code}`;
    return { kind: 'html', srcDoc: htmlOut };
  }

  if (language === 'javascript') {
    const safeCode = code.replace(/<\/script>/gi, '<\\/script>');
    const srcDoc = `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  ${CONSOLE_BRIDGE_SCRIPT}
</head>
<body style="margin:0;background:#0d1117;color:#c9d1d9;font-family:monospace;padding:12px;">
  <div style="font-size:12px;opacity:.65;">JavaScript sandbox execution complete.</div>
  <script>
    try {
${safeCode}
    } catch (err) {
      console.error(err);
    }
  </script>
</body>
</html>`;
    return { kind: 'js', srcDoc };
  }

  if (isServerExecutedLanguage(language)) {
    return { kind: 'server', srcDoc: '', message: `Executed ${language.toUpperCase()} via runner.` };
  }

  return {
    kind: 'unsupported',
    srcDoc: '',
    message: `Runner supports JavaScript, HTML, Python, C, and C++ (current: ${language}).`,
  };
}

