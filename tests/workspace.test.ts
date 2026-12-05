import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  detectLanguageFromFilename,
  getLanguageBadge,
  getStarterSnippetForLanguage,
} from '../src/lib/languages';
import {
  buildPreviewDocument,
  deriveRunnerEndpoint,
  isServerExecutedLanguage,
} from '../src/lib/runner';
import {
  appendChatMessage,
  createWorkspaceFile,
  deleteWorkspaceFile,
  getChatArray,
  getFileText,
  listWorkspaceFiles,
  renameWorkspaceFile,
  seedStarterWorkspaceIfEmpty,
  setWorkspaceFileLanguage,
} from '../src/sync/workspace';

function syncDocs(docA: Y.Doc, docB: Y.Doc): void {
  const stateA = Y.encodeStateAsUpdate(docA);
  const stateB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docA, stateB);
  Y.applyUpdate(docB, stateA);
}

describe('languages and runner helpers', () => {
  it('detects languages, badges, and starter snippets', () => {
    expect(detectLanguageFromFilename('app.js')).toBe('javascript');
    expect(detectLanguageFromFilename('main.tsx')).toBe('typescript');
    expect(detectLanguageFromFilename('main.py')).toBe('python');
    expect(detectLanguageFromFilename('main.c')).toBe('c');
    expect(detectLanguageFromFilename('solve.cpp')).toBe('cpp');
    expect(detectLanguageFromFilename('index.html')).toBe('html');
    expect(detectLanguageFromFilename('styles.css')).toBe('css');
    expect(detectLanguageFromFilename('README.md')).toBe('markdown');
    expect(detectLanguageFromFilename('unknown')).toBe('plaintext');

    expect(getLanguageBadge('cpp')).toBe('C++');
    expect(getStarterSnippetForLanguage('python')).toContain('print');
    expect(getStarterSnippetForLanguage('c')).toContain('#include <stdio.h>');
    expect(getStarterSnippetForLanguage('cpp')).toContain('#include <iostream>');
  });

  it('builds sandboxed previews and derives runner endpoints', () => {
    expect(isServerExecutedLanguage('python')).toBe(true);
    expect(isServerExecutedLanguage('c')).toBe(true);
    expect(isServerExecutedLanguage('cpp')).toBe(true);
    expect(isServerExecutedLanguage('javascript')).toBe(false);

    expect(deriveRunnerEndpoint('ws://localhost:4444')).toBe('http://localhost:4444/api/execute');
    expect(deriveRunnerEndpoint('wss://sync.example.com/')).toBe(
      'https://sync.example.com/api/execute',
    );

    const jsDoc = buildPreviewDocument('javascript', 'console.log("</script>");');
    expect(jsDoc.kind).toBe('js');
    expect(jsDoc.srcDoc).toContain('<\\/script>');

    const htmlDoc = buildPreviewDocument('html', '<head></head><body>Hi</body>', 'body{margin:0}');
    expect(htmlDoc.kind).toBe('html');
    expect(htmlDoc.srcDoc).toContain('body{margin:0}');
  });
});

describe('Yjs CRDT workspace', () => {
  it('converges multi-file edits, renames, language overrides, chat, and deletions', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    expect(seedStarterWorkspaceIfEmpty(docA)).toBe(true);
    expect(seedStarterWorkspaceIfEmpty(docA)).toBe(false);

    const fileId = createWorkspaceFile(docA, 'collab.js', 'hello');
    syncDocs(docA, docB);

    const textA = getFileText(docA, fileId)!;
    const textB = getFileText(docB, fileId)!;
    textA.insert(0, 'say ');
    textB.insert(textB.length, '!');
    renameWorkspaceFile(docB, fileId, 'collab.cpp');
    appendChatMessage(docA, {
      senderId: docA.clientID,
      senderName: 'Alice',
      senderColor: '#38bdf8',
      text: 'hi',
    });

    syncDocs(docA, docB);
    expect(textA.toString()).toBe('say hello!');
    expect(textB.toString()).toBe('say hello!');
    expect(listWorkspaceFiles(docA).find((f) => f.id === fileId)?.language).toBe('cpp');
    expect(getChatArray(docB).toArray()[0].text).toBe('hi');

    setWorkspaceFileLanguage(docA, fileId, 'c');
    syncDocs(docA, docB);
    expect(listWorkspaceFiles(docB).find((f) => f.id === fileId)?.language).toBe('c');

    deleteWorkspaceFile(docA, fileId);
    syncDocs(docA, docB);
    expect(listWorkspaceFiles(docB).some((f) => f.id === fileId)).toBe(false);
  });

  it('isolates UndoManager per peer', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const fileId = createWorkspaceFile(docA, 'shared.js', 'base\n');
    syncDocs(docA, docB);

    const textA = getFileText(docA, fileId)!;
    const textB = getFileText(docB, fileId)!;
    const originA = { peer: 'A' };
    const originB = { peer: 'B' };
    const undoA = new Y.UndoManager(textA, { trackedOrigins: new Set([originA]) });

    docA.transact(() => textA.insert(textA.length, 'lineA\n'), originA);
    docB.transact(() => textB.insert(textB.length, 'lineB\n'), originB);
    syncDocs(docA, docB);

    undoA.undo();
    syncDocs(docA, docB);

    expect(textB.toString()).not.toContain('lineA');
    expect(textB.toString()).toContain('lineB');
    undoA.destroy();
  });
});

