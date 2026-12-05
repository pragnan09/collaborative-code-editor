import * as Y from 'yjs';
import { detectLanguageFromFilename, type SupportedLanguage } from '../lib/languages';

export interface WorkspaceFileMeta {
  id: string;
  name: string;
  language: SupportedLanguage;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: number;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
}

export const STARTER_FILES: Array<{
  id: string;
  name: string;
  language: SupportedLanguage;
  content: string;
}> = [
  {
    id: 'starter-app-js',
    name: 'app.js',
    language: 'javascript',
    content: `// SyncCode — collaborative P2P editor (React + WebRTC + Yjs)
function fibonacci(n) {
  const seq = [0, 1];
  for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
  return seq.slice(0, n);
}

console.log('Fibonacci(10):', fibonacci(10).join(', '));
`,
  },
  {
    id: 'starter-index-html',
    name: 'index.html',
    language: 'html',
    content: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Live Collaborative Preview</title>
  </head>
  <body>
    <main class="card">
      <h1>Hello from WebRTC + Yjs!</h1>
      <p>Edit this HTML or <code>styles.css</code> and click <strong>Run</strong>.</p>
      <button id="ping-btn">Click me</button>
      <p id="status"></p>
    </main>
    <script>
      document.getElementById('ping-btn').addEventListener('click', () => {
        document.getElementById('status').textContent =
          'Clicked at ' + new Date().toLocaleTimeString();
      });
    </script>
  </body>
</html>
`,
  },
  {
    id: 'starter-styles-css',
    name: 'styles.css',
    language: 'css',
    content: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, sans-serif;
  background: radial-gradient(circle at top, #172554, #090d16);
  color: #e2e8f0;
}
.card {
  max-width: 440px;
  padding: 2rem;
  border-radius: 16px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.2);
}
button {
  padding: 0.6rem 1.1rem;
  border: none;
  border-radius: 8px;
  background: #38bdf8;
  color: #082f49;
  font-weight: 600;
  cursor: pointer;
}
`,
  },
];

export const getFilesMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('files');
export const getMetaMap = (doc: Y.Doc) => doc.getMap<unknown>('meta');
export const getChatArray = (doc: Y.Doc) => doc.getArray<ChatMessage>('chat');

function generateId(prefix = 'file'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function listWorkspaceFiles(doc: Y.Doc): WorkspaceFileMeta[] {
  const result: WorkspaceFileMeta[] = [];
  getFilesMap(doc).forEach((entry, key) => {
    if (!(entry instanceof Y.Map)) return;
    const name = String(entry.get('name') ?? 'untitled.txt');
    result.push({
      id: String(entry.get('id') ?? key),
      name,
      language:
        (entry.get('language') as SupportedLanguage | undefined) ??
        detectLanguageFromFilename(name),
      createdAt: Number(entry.get('createdAt') ?? 0),
    });
  });
  return result.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
}

export function getFileText(doc: Y.Doc, fileId: string): Y.Text | null {
  const entry = getFilesMap(doc).get(fileId);
  const content = entry instanceof Y.Map ? entry.get('content') : null;
  return content instanceof Y.Text ? content : null;
}

export function createWorkspaceFile(
  doc: Y.Doc,
  name: string,
  initialContent = '',
  explicitLanguage?: SupportedLanguage,
  explicitId?: string,
): string {
  const trimmed = name.trim() || 'untitled.txt';
  const id = explicitId ?? generateId('file');
  const language = explicitLanguage ?? detectLanguageFromFilename(trimmed);

  doc.transact(() => {
    const filesMap = getFilesMap(doc);
    if (filesMap.has(id)) return;
    const entry = new Y.Map<unknown>();
    const yText = new Y.Text();
    if (initialContent) yText.insert(0, initialContent);
    entry.set('id', id);
    entry.set('name', trimmed);
    entry.set('language', language);
    entry.set('content', yText);
    entry.set('createdAt', Date.now());
    filesMap.set(id, entry);
  });

  return id;
}

export function renameWorkspaceFile(doc: Y.Doc, fileId: string, newName: string): void {
  const trimmed = newName.trim();
  const entry = getFilesMap(doc).get(fileId);
  if (!trimmed || !(entry instanceof Y.Map)) return;
  doc.transact(() => {
    entry.set('name', trimmed);
    entry.set('language', detectLanguageFromFilename(trimmed));
  });
}

export function setWorkspaceFileLanguage(
  doc: Y.Doc,
  fileId: string,
  language: SupportedLanguage,
): void {
  const entry = getFilesMap(doc).get(fileId);
  if (!(entry instanceof Y.Map)) return;
  doc.transact(() => entry.set('language', language));
}

export function deleteWorkspaceFile(doc: Y.Doc, fileId: string): void {
  const filesMap = getFilesMap(doc);
  if (!filesMap.has(fileId)) return;
  doc.transact(() => filesMap.delete(fileId));
}

export function seedStarterWorkspaceIfEmpty(doc: Y.Doc): boolean {
  const filesMap = getFilesMap(doc);
  const metaMap = getMetaMap(doc);
  if (filesMap.size > 0 || metaMap.get('seeded') === true) return false;

  doc.transact(() => {
    if (filesMap.size > 0 || metaMap.get('seeded') === true) return;
    metaMap.set('seeded', true);
    STARTER_FILES.forEach((spec, idx) => {
      const entry = new Y.Map<unknown>();
      const yText = new Y.Text();
      yText.insert(0, spec.content);
      entry.set('id', spec.id);
      entry.set('name', spec.name);
      entry.set('language', spec.language);
      entry.set('content', yText);
      entry.set('createdAt', 1000 + idx);
      filesMap.set(spec.id, entry);
    });
  });

  return true;
}

export function appendChatMessage(
  doc: Y.Doc,
  msg: Omit<ChatMessage, 'id' | 'timestamp'>,
): void {
  doc.transact(() => {
    getChatArray(doc).push([{ ...msg, id: generateId('msg'), timestamp: Date.now() }]);
  });
}

