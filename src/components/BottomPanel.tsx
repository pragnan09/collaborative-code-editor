import { useState, type FormEvent } from 'react';
import { Loader2, MessageSquare, Play, Send, Terminal, Trash2, X } from 'lucide-react';
import type { SupportedLanguage } from '../lib/languages';
import {
  isServerExecutedLanguage,
  type ConsoleEntry,
  type PreviewDocument,
} from '../lib/runner';
import type { ChatMessage } from '../sync/workspace';

export interface ExecutionSummary {
  ok: boolean;
  stage: 'validate' | 'compile' | 'run';
  exitCode: number;
  durationMs: number;
}

interface BottomPanelProps {
  activeTab: 'output' | 'chat';
  activeLanguage: SupportedLanguage | null;
  preview: PreviewDocument | null;
  runNonce: number;
  consoleEntries: ConsoleEntry[];
  isRunning: boolean;
  executionSummary: ExecutionSummary | null;
  stdinValue: string;
  chatMessages: ChatMessage[];
  onTabChange: (tab: 'output' | 'chat') => void;
  onStdinChange: (value: string) => void;
  onClearConsole: () => void;
  onRunCode: () => void;
  onClose: () => void;
  onSendChat: (text: string) => void;
}

export function BottomPanel({
  activeTab,
  activeLanguage,
  preview,
  runNonce,
  consoleEntries,
  isRunning,
  executionSummary,
  stdinValue,
  chatMessages,
  onTabChange,
  onStdinChange,
  onClearConsole,
  onRunCode,
  onClose,
  onSendChat,
}: BottomPanelProps) {
  const [chatInput, setChatInput] = useState('');
  const usesServerRunner = activeLanguage ? isServerExecutedLanguage(activeLanguage) : false;

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  return (
    <section className="bottom-panel" aria-label="Output and Chat Panel">
      <div className="panel-header">
        <div className="panel-tabs">
          <button
            type="button"
            className={`panel-tab ${activeTab === 'output' ? 'active' : ''}`}
            onClick={() => onTabChange('output')}
          >
            <Terminal size={14} /> Output & Preview
          </button>
          <button
            type="button"
            className={`panel-tab ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => onTabChange('chat')}
          >
            <MessageSquare size={14} /> Room Chat
            {chatMessages.length > 0 && <span className="count-pill">{chatMessages.length}</span>}
          </button>
        </div>
        <div className="panel-actions">
          {activeTab === 'output' && executionSummary && (
            <span className={`exec-pill ${executionSummary.ok ? 'ok' : 'err'}`}>
              {executionSummary.stage === 'compile' && !executionSummary.ok
                ? 'Compile Error'
                : `Exit ${executionSummary.exitCode}`}{' '}
              · {executionSummary.durationMs}ms
            </span>
          )}
          {activeTab === 'output' && (
            <>
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={onRunCode}
                disabled={isRunning}
              >
                {isRunning ? <Loader2 size={12} className="spin" /> : <Play size={12} />}
                {isRunning ? 'Running...' : 'Run'}
              </button>
              <button type="button" className="icon-btn" title="Clear output" onClick={onClearConsole}>
                <Trash2 size={14} />
              </button>
            </>
          )}
          <button type="button" className="icon-btn" title="Close panel" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
      </div>

      {activeTab === 'output' ? (
        <div className="runner-body">
          <div className="console-pane">
            {isRunning && consoleEntries.length === 0 ? (
              <div className="empty-hint">Compiling and running...</div>
            ) : consoleEntries.length === 0 ? (
              <div className="empty-hint">
                Click <strong>Run</strong> to execute JavaScript, HTML, Python, C, or C++.
              </div>
            ) : (
              consoleEntries.map((entry) => (
                <div key={entry.id} className={`console-line level-${entry.level}`}>
                  <span className="console-level">[{entry.level}]</span>
                  <span className="console-text">{entry.args.join(' ')}</span>
                </div>
              ))
            )}
          </div>
          <div className="preview-pane">
            {usesServerRunner ? (
              <div className="stdin-pane">
                <label className="stdin-label" htmlFor="runner-stdin">
                  Standard Input (stdin) for Python / C / C++
                </label>
                <textarea
                  id="runner-stdin"
                  className="stdin-textarea"
                  placeholder="Optional input passed to stdin..."
                  value={stdinValue}
                  onChange={(e) => onStdinChange(e.target.value)}
                />
              </div>
            ) : preview?.kind === 'unsupported' ? (
              <div className="empty-hint">{preview.message}</div>
            ) : preview?.srcDoc ? (
              <iframe
                key={runNonce}
                title="Sandboxed Preview"
                className="preview-iframe"
                sandbox="allow-scripts"
                srcDoc={preview.srcDoc}
              />
            ) : (
              <div className="empty-hint">No active run yet.</div>
            )}
          </div>
        </div>
      ) : (
        <div className="chat-body">
          <div className="chat-messages">
            {chatMessages.length === 0 ? (
              <div className="empty-hint">Messages sync peer-to-peer over WebRTC via Yjs.</div>
            ) : (
              chatMessages.map((msg) => (
                <div key={msg.id} className="chat-msg">
                  <span className="chat-author" style={{ color: msg.senderColor }}>
                    {msg.senderName}
                  </span>
                  <span className="chat-time">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <p className="chat-text">{msg.text}</p>
                </div>
              ))
            )}
          </div>
          <form className="chat-form" onSubmit={handleChatSubmit}>
            <input
              className="chat-input"
              placeholder="Message collaborators..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Send size={13} /> Send
            </button>
          </form>
        </div>
      )}
    </section>
  );
}

