import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  CornerDownLeft,
  Loader2,
  Trash2,
} from 'lucide-react';
import { redactSecrets } from '../lib/security';
import {
  CLI_COMMANDS,
  executeTerminalCommand,
  type TerminalOutputBlock,
} from '../lib/terminalRunner';
import type {
  GitHubConfig,
  QueuedUploadItem,
  ThemeMode,
  UploadHistoryItem,
  WorkspaceTab,
} from '../types';

interface TerminalPanelProps {
  config: GitHubConfig;
  isOnline: boolean;
  theme: ThemeMode;
  manualOffline: boolean;
  history: UploadHistoryItem[];
  queue: QueuedUploadItem[];
  onUpdateConfig: (patch: Partial<GitHubConfig>) => void;
  onSetTheme: (mode: ThemeMode) => void;
  onSetManualOffline: (offline: boolean) => void;
  onSyncQueue: () => Promise<void>;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

interface LogEntry {
  id: number;
  command?: string;
  cwd?: string;
  outputs: TerminalOutputBlock[];
}

const QUICK_COMMANDS = [
  'help',
  'status',
  'whoami',
  'repos',
  'branches',
  'ls',
  'pages status',
  'history',
  'queue',
  'sync',
];

const WELCOME_ENTRIES: LogEntry[] = [
  {
    id: 0,
    outputs: [
      {
        kind: 'info',
        text: 'GitDrop Command Console siap digunakan.',
      },
      {
        kind: 'muted',
        text: 'Ketik "help" untuk daftar perintah GitHub API & utilitas lokal. Gunakan panah Atas/Bawah untuk riwayat dan Tab untuk autocomplete.',
      },
    ],
  },
];

export const TerminalPanel: React.FC<TerminalPanelProps> = ({
  config,
  isOnline,
  theme,
  manualOffline,
  history,
  queue,
  onUpdateConfig,
  onSetTheme,
  onSetManualOffline,
  onSyncQueue,
  onNavigateTab,
}) => {
  const [entries, setEntries] = useState<LogEntry[]>(WELCOME_ENTRIES);
  const [input, setInput] = useState('');
  const [cwd, setCwd] = useState('');
  const [running, setRunning] = useState(false);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [copiedLog, setCopiedLog] = useState(false);

  const nextIdRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reset virtual folder path when active repo/branch changes
  useEffect(() => {
    setCwd('');
  }, [config.owner, config.repo, config.branch]);

  // Auto-scroll to latest output
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries, running]);

  const handleClear = () => {
    setEntries([]);
    inputRef.current?.focus();
  };

  const runCommand = async (rawCommand: string) => {
    const command = rawCommand.trim();
    if (!command || running) return;

    setInput('');
    setHistoryIndex(-1);
    setCmdHistory((prev) => {
      const deduped = prev[prev.length - 1] === command ? prev : [...prev, command];
      return deduped.slice(-50);
    });

    if (command.toLowerCase() === 'clear' || command.toLowerCase() === 'cls') {
      handleClear();
      return;
    }

    const entryId = nextIdRef.current++;
    setRunning(true);

    try {
      const outputs = await executeTerminalCommand(command, {
        config,
        isOnline,
        theme,
        manualOffline,
        cwd,
        history,
        queue,
        onUpdateConfig,
        onSetCwd: setCwd,
        onSetTheme,
        onSetManualOffline,
        onSyncQueue,
        onNavigateTab,
        onClear: handleClear,
      });

      setEntries((prev) => [
        ...prev,
        {
          id: entryId,
          command,
          cwd,
          outputs,
        },
      ]);
    } finally {
      setRunning(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const nextIdx =
        historyIndex === -1 ? cmdHistory.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIdx);
      setInput(cmdHistory[nextIdx]);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex === -1) return;
      const nextIdx = historyIndex + 1;
      if (nextIdx >= cmdHistory.length) {
        setHistoryIndex(-1);
        setInput('');
      } else {
        setHistoryIndex(nextIdx);
        setInput(cmdHistory[nextIdx]);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const trimmed = input.trimStart();
      if (!trimmed || trimmed.includes(' ')) return;
      const match = CLI_COMMANDS.find((c) => c.startsWith(trimmed.toLowerCase()));
      if (match) {
        setInput(`${match} `);
      }
    }
  };

  const handleCopyAllLog = async () => {
    const plain = entries
      .map((entry) => {
        const header = entry.command ? `$ ${entry.command}\n` : '';
        const body = entry.outputs.map((o) => o.text).join('\n');
        return `${header}${body}`.trim();
      })
      .filter(Boolean)
      .join('\n\n');
    if (!plain) return;
    await navigator.clipboard.writeText(redactSecrets(plain));
    setCopiedLog(true);
    setTimeout(() => setCopiedLog(false), 1800);
  };

  const repoPrompt =
    config.owner && config.repo
      ? `${config.repo}:${config.branch || 'main'}`
      : 'gitdrop';

  const colorForKind = (kind: TerminalOutputBlock['kind']) => {
    switch (kind) {
      case 'success':
        return 'text-emerald-400';
      case 'error':
        return 'text-red-400';
      case 'muted':
        return 'text-slate-400';
      case 'info':
        return 'text-blue-300';
      case 'code':
      default:
        return 'text-slate-200';
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Terminal / CLI
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Console perintah cepat berbasis GitHub API dan utilitas lokal browser — bukan shell sistem operasi (tidak menjalankan <code className="font-mono text-xs">npm install</code> / <code className="font-mono text-xs">python</code>).
        </p>
      </div>

      {/* Quick Command Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {QUICK_COMMANDS.map((quick) => (
          <button
            key={quick}
            type="button"
            disabled={running}
            onClick={() => void runCommand(quick)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {quick}
          </button>
        ))}
      </div>

      {/* Console Surface */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0B0F17] text-slate-100 dark:border-slate-800">
        {/* Console Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#111827] px-4 py-2.5">
          <div className="flex items-center gap-2 font-mono text-xs text-slate-300 min-w-0 truncate">
            <span className="truncate">
              {config.owner && config.repo
                ? `${config.owner}/${config.repo}`
                : 'Belum ada repositori aktif'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400 shrink-0">{config.branch || 'main'}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400 truncate">/{cwd}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyAllLog()}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {copiedLog ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedLog ? 'Tersalin' : 'Salin Log'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan
            </button>
          </div>
        </div>

        {/* Scrollable Output */}
        <div
          ref={scrollRef}
          onClick={() => inputRef.current?.focus()}
          className="h-[420px] overflow-y-auto px-4 py-4 font-mono text-xs leading-relaxed space-y-4 sm:h-[460px]"
        >
          {entries.length === 0 && (
            <p className="text-slate-500">
              Layar dibersihkan. Ketik &quot;help&quot; untuk melihat daftar perintah.
            </p>
          )}

          {entries.map((entry) => (
            <div key={entry.id} className="space-y-1.5">
              {entry.command && (
                <div className="flex items-start gap-2 text-slate-100">
                  <span className="text-blue-400 select-none shrink-0">
                    {repoPrompt}/{entry.cwd || ''} $
                  </span>
                  <span className="break-all">{entry.command}</span>
                </div>
              )}

              {entry.outputs.map((out, idx) => (
                <pre
                  key={idx}
                  className={`whitespace-pre-wrap break-words font-mono text-xs leading-relaxed ${colorForKind(
                    out.kind
                  )}`}
                >
                  {redactSecrets(out.text)}
                </pre>
              ))}
            </div>
          ))}

          {running && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
              <span>Menjalankan perintah...</span>
            </div>
          )}
        </div>

        {/* Prompt Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCommand(input);
          }}
          className="flex items-center gap-2 border-t border-slate-800 bg-[#111827] px-4 py-3"
        >
          <span className="hidden font-mono text-xs text-blue-400 select-none sm:inline shrink-0">
            {repoPrompt}/{cwd} $
          </span>
          <span className="font-mono text-xs text-blue-400 select-none sm:hidden shrink-0">
            $
          </span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={running}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            placeholder='Ketik perintah (mis. help, ls, repos, pages status)...'
            className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={running || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
            Jalankan
          </button>
        </form>
      </div>
    </div>
  );
};
