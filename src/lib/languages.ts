import type { Extension } from '@codemirror/state';
import { cpp } from '@codemirror/lang-cpp';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';

export type SupportedLanguage =
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'c'
  | 'cpp'
  | 'html'
  | 'css'
  | 'json'
  | 'markdown'
  | 'plaintext';

export interface LanguageOption {
  id: SupportedLanguage;
  label: string;
  badge: string;
  extensions: string[];
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'javascript', label: 'JavaScript', badge: 'JS', extensions: ['js', 'mjs', 'cjs', 'jsx'] },
  { id: 'typescript', label: 'TypeScript', badge: 'TS', extensions: ['ts', 'tsx'] },
  { id: 'python', label: 'Python', badge: 'PY', extensions: ['py'] },
  { id: 'c', label: 'C', badge: 'C', extensions: ['c', 'h'] },
  { id: 'cpp', label: 'C++', badge: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx'] },
  { id: 'html', label: 'HTML', badge: 'HTML', extensions: ['html', 'htm'] },
  { id: 'css', label: 'CSS', badge: 'CSS', extensions: ['css'] },
  { id: 'json', label: 'JSON', badge: 'JSON', extensions: ['json'] },
  { id: 'markdown', label: 'Markdown', badge: 'MD', extensions: ['md', 'mdx'] },
  { id: 'plaintext', label: 'Plain Text', badge: 'TXT', extensions: ['txt'] },
];

export function detectLanguageFromFilename(filename: string): SupportedLanguage {
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return 'plaintext';
  const ext = lower.slice(dotIdx + 1);
  return LANGUAGE_OPTIONS.find((opt) => opt.extensions.includes(ext))?.id ?? 'plaintext';
}

export function getLanguageBadge(language: SupportedLanguage): string {
  return LANGUAGE_OPTIONS.find((opt) => opt.id === language)?.badge ?? 'TXT';
}

export function getStarterSnippetForLanguage(language: SupportedLanguage): string {
  switch (language) {
    case 'python':
      return `def main():\n    print("Hello from Python!")\n\nif __name__ == "__main__":\n    main()\n`;
    case 'c':
      return `#include <stdio.h>\n\nint main(void) {\n    printf("Hello from C!\\n");\n    return 0;\n}\n`;
    case 'cpp':
      return `#include <iostream>\n\nint main() {\n    std::cout << "Hello from C++!" << std::endl;\n    return 0;\n}\n`;
    default:
      return '';
  }
}

export function getCodeMirrorLanguageExtension(language: SupportedLanguage): Extension[] {
  switch (language) {
    case 'javascript':
      return [javascript({ jsx: true })];
    case 'typescript':
      return [javascript({ jsx: true, typescript: true })];
    case 'python':
      return [python()];
    case 'c':
    case 'cpp':
      return [cpp()];
    case 'html':
      return [html()];
    case 'css':
      return [css()];
    case 'json':
      return [json()];
    case 'markdown':
      return [markdown()];
    default:
      return [];
  }
}

