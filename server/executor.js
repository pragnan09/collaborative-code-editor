import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const MAX_CODE_BYTES = 256 * 1024;
const MAX_OUTPUT_BYTES = 128 * 1024;
const COMPILE_TIMEOUT_MS = 15_000;
const RUN_TIMEOUT_MS = 5_000;
const isWindows = process.platform === 'win32';

function appendCapped(current, chunk) {
  const currentBytes = Buffer.byteLength(current, 'utf8');
  if (currentBytes >= MAX_OUTPUT_BYTES) return current;
  const text = chunk.toString('utf8');
  const next = current + text.slice(0, MAX_OUTPUT_BYTES - currentBytes);
  return Buffer.byteLength(next, 'utf8') >= MAX_OUTPUT_BYTES
    ? `${next}\n...[output truncated]`
    : next;
}

function runProcess(command, args, { cwd, stdin = '', timeoutMs }) {
  return new Promise((resolveRun) => {
    const start = Date.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore if process already exited
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdout = appendCapped(stdout, chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = appendCapped(stderr, chunk);
    });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveRun({ ...result, timedOut, durationMs: Date.now() - start });
    };

    child.on('error', (err) => {
      finish({ exitCode: 1, stdout, stderr: stderr || err.message, spawnError: err });
    });

    child.on('close', (code) => {
      finish({ exitCode: code ?? (timedOut ? 124 : 1), stdout, stderr, spawnError: null });
    });

    try {
      if (stdin) child.stdin?.write(stdin);
      child.stdin?.end();
    } catch {
      // Ignore broken pipe when process exits early
    }
  });
}

async function runPython(workDir, code, stdin) {
  await writeFile(join(workDir, 'main.py'), code, 'utf8');
  let result = await runProcess('python', ['-u', 'main.py'], {
    cwd: workDir,
    stdin,
    timeoutMs: RUN_TIMEOUT_MS,
  });
  if (result.spawnError?.code === 'ENOENT') {
    result = await runProcess('python3', ['-u', 'main.py'], {
      cwd: workDir,
      stdin,
      timeoutMs: RUN_TIMEOUT_MS,
    });
  }
  return {
    ok: result.exitCode === 0 && !result.timedOut && !result.spawnError,
    stage: 'run',
    stdout: result.stdout,
    stderr: result.timedOut
      ? `${result.stderr}\nExecution timed out after ${RUN_TIMEOUT_MS / 1000}s.`.trim()
      : result.stderr,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    durationMs: result.durationMs,
  };
}

async function runCompiled(workDir, language, code, stdin) {
  const isCpp = language === 'cpp';
  const srcName = isCpp ? 'main.cpp' : 'main.c';
  const compiler = isCpp ? 'g++' : 'gcc';
  const exeName = isWindows ? 'program.exe' : 'program';
  const compileArgs = isCpp
    ? [srcName, '-std=c++20', '-O0', '-Wall', '-Wextra', '-o', exeName]
    : [srcName, '-O0', '-Wall', '-Wextra', '-o', exeName];

  await writeFile(join(workDir, srcName), code, 'utf8');
  const compile = await runProcess(compiler, compileArgs, {
    cwd: workDir,
    timeoutMs: COMPILE_TIMEOUT_MS,
  });

  if (compile.exitCode !== 0 || compile.timedOut || compile.spawnError) {
    return {
      ok: false,
      stage: 'compile',
      stdout: compile.stdout,
      stderr: compile.timedOut
        ? `${compile.stderr}\nCompilation timed out.`.trim()
        : compile.stderr || `Compilation failed (${compiler}).`,
      exitCode: compile.exitCode,
      timedOut: compile.timedOut,
      durationMs: compile.durationMs,
    };
  }

  const run = await runProcess(join(workDir, exeName), [], {
    cwd: workDir,
    stdin,
    timeoutMs: RUN_TIMEOUT_MS,
  });
  const stderr = [compile.stderr.trim(), run.stderr.trim()].filter(Boolean).join('\n');

  return {
    ok: run.exitCode === 0 && !run.timedOut && !run.spawnError,
    stage: 'run',
    stdout: run.stdout,
    stderr: run.timedOut
      ? `${stderr}\nExecution timed out after ${RUN_TIMEOUT_MS / 1000}s.`.trim()
      : stderr,
    exitCode: run.exitCode,
    timedOut: run.timedOut,
    durationMs: compile.durationMs + run.durationMs,
  };
}

/**
 * Compile (for C/C++) and execute Python, C, or C++ code inside an isolated temporary directory.
 */
export async function executeCode({ language, code, stdin = '' }) {
  if (!['python', 'c', 'cpp'].includes(language)) {
    return {
      ok: false,
      stage: 'validate',
      stdout: '',
      stderr: `Unsupported server execution language: ${language}`,
      exitCode: 1,
      timedOut: false,
      durationMs: 0,
    };
  }

  if (typeof code !== 'string' || Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    return {
      ok: false,
      stage: 'validate',
      stdout: '',
      stderr: 'Code payload is invalid or exceeds 256 KB.',
      exitCode: 1,
      timedOut: false,
      durationMs: 0,
    };
  }

  const workDir = await mkdtemp(join(tmpdir(), 'synccode-run-'));
  try {
    return language === 'python'
      ? await runPython(workDir, code, stdin)
      : await runCompiled(workDir, language, code, stdin);
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

