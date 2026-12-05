import { afterEach, describe, expect, it } from 'vitest';
import { MAX_CODE_BYTES, executeCode } from '../server/executor.js';
import { createServer } from '../server/index.js';

describe('code execution runner & /api/execute', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) await closers.pop()!();
  });

  it('validates unsupported languages and oversized payloads', async () => {
    const badLang = await executeCode({ language: 'ruby', code: 'puts 1' });
    expect(badLang.ok).toBe(false);
    expect(badLang.stage).toBe('validate');

    const huge = await executeCode({
      language: 'python',
      code: 'x'.repeat(MAX_CODE_BYTES + 1),
    });
    expect(huge.ok).toBe(false);
    expect(huge.stage).toBe('validate');
  });

  it('executes Python with stdin and exposes POST /api/execute', async () => {
    const srv = createServer({ port: 0, host: '127.0.0.1' });
    const info = await srv.start();
    closers.push(() => srv.close());

    const res = await fetch(`http://127.0.0.1:${info.port}/api/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'python',
        code: 'name = input().strip()\nprint(f"hi {name}")\n',
        stdin: 'STEP\n',
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; stdout: string };
    expect(json.ok).toBe(true);
    expect(json.stdout.trim()).toBe('hi STEP');

    const badJson = await fetch(`http://127.0.0.1:${info.port}/api/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJson.status).toBe(400);
  });

  it('compiles and runs C and C++20 code and reports compile errors', async () => {
    const cRes = await executeCode({
      language: 'c',
      code: '#include <stdio.h>\nint main(void){int a,b; if(scanf("%d %d",&a,&b)==2) printf("%d\\n",a+b); return 0;}\n',
      stdin: '10 32\n',
    });
    expect(cRes.ok).toBe(true);
    expect(cRes.stdout.trim()).toBe('42');

    const cppRes = await executeCode({
      language: 'cpp',
      code: '#include <iostream>\nint main(){ std::cout << "cpp-ok\\n"; return 0; }\n',
    });
    expect(cppRes.ok).toBe(true);
    expect(cppRes.stdout.trim()).toBe('cpp-ok');

    const errRes = await executeCode({
      language: 'cpp',
      code: 'int main(){ missing_var = 1; return 0; }\n',
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.stage).toBe('compile');
  }, 20_000);
});

