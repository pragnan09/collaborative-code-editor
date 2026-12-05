import { useEffect, useRef } from 'react';
import * as Y from 'yjs';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { oneDark } from '@codemirror/theme-one-dark';
import { getCodeMirrorLanguageExtension, type SupportedLanguage } from '../lib/languages';
import type { Awareness } from '../sync/session';

export interface CursorStats {
  line: number;
  column: number;
  selectionLength: number;
  totalLines: number;
}

interface CodeEditorProps {
  fileId: string;
  yText: Y.Text;
  language: SupportedLanguage;
  awareness: Awareness;
  undoManager: Y.UndoManager;
  fontSize: number;
  onCursorChange: (stats: CursorStats) => void;
}

function buildEditorTheme(fontSize: number) {
  return EditorView.theme({
    '&': { height: '100%', fontSize: `${fontSize}px`, backgroundColor: '#0d1117' },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily:
        "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      lineHeight: '1.6',
    },
    '.cm-gutters': {
      backgroundColor: '#0d1117',
      borderRight: '1px solid #1e293b',
      color: '#475569',
    },
    '.cm-activeLineGutter': { backgroundColor: '#161b22', color: '#94a3b8' },
    '.cm-activeLine': { backgroundColor: 'rgba(56, 189, 248, 0.05)' },
    '.cm-content': { padding: '12px 0', caretColor: '#38bdf8' },
  });
}

function readCursorStats(state: EditorState): CursorStats {
  const main = state.selection.main;
  const line = state.doc.lineAt(main.head);
  return {
    line: line.number,
    column: main.head - line.from + 1,
    selectionLength: Math.abs(main.to - main.from),
    totalLines: state.doc.lines,
  };
}

export function CodeEditor({
  fileId,
  yText,
  language,
  awareness,
  undoManager,
  fontSize,
  onCursorChange,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartment = useRef(new Compartment());
  const themeCompartment = useRef(new Compartment());

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: yText.toString(),
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          foldGutter(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          indentOnInput(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          keymap.of([
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...yUndoManagerKeymap,
            indentWithTab,
          ]),
          oneDark,
          themeCompartment.current.of(buildEditorTheme(fontSize)),
          languageCompartment.current.of(getCodeMirrorLanguageExtension(language)),
          yCollab(yText, awareness, { undoManager }),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet || update.docChanged) {
              onCursorChange(readCursorStats(update.state));
            }
          }),
        ],
      }),
      parent: container,
    });

    viewRef.current = view;
    onCursorChange(readCursorStats(view.state));

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [fileId, yText, awareness, undoManager, onCursorChange]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: languageCompartment.current.reconfigure(getCodeMirrorLanguageExtension(language)),
    });
  }, [language]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeCompartment.current.reconfigure(buildEditorTheme(fontSize)),
    });
  }, [fontSize]);

  return <div ref={containerRef} className="editor-mount" data-testid="code-editor" />;
}

