import { formatBytes } from './compression';
import { computeSha256Hex } from './crypto';
import {
  buildPublicUrls,
  createGitHubRepository,
  createOrUpdateTextFile,
  createRepoBranch,
  deleteFileFromGitHub,
  deleteRepoBranch,
  fetchDetailedRepositories,
  fetchGitHubFileBytes,
  fetchRepoBranches,
  fetchRepoContents,
  verifyGitHubConnection,
} from './github';
import {
  configureGitHubPages,
  disableGitHubPages,
  fetchGitHubPagesStatus,
  type PagesSourcePath,
} from './pagesDeployer';
import type {
  GitHubConfig,
  QueuedUploadItem,
  ThemeMode,
  UploadHistoryItem,
  WorkspaceTab,
} from '../types';

export interface TerminalOutputBlock {
  kind: 'info' | 'success' | 'error' | 'muted' | 'code';
  text: string;
}

export interface TerminalContext {
  config: GitHubConfig;
  isOnline: boolean;
  theme: ThemeMode;
  manualOffline: boolean;
  cwd: string;
  history: UploadHistoryItem[];
  queue: QueuedUploadItem[];
  onUpdateConfig: (patch: Partial<GitHubConfig>) => void;
  onSetCwd: (nextCwd: string) => void;
  onSetTheme: (mode: ThemeMode) => void;
  onSetManualOffline: (offline: boolean) => void;
  onSyncQueue: () => Promise<void>;
  onNavigateTab: (tab: WorkspaceTab) => void;
  onClear: () => void;
}

export const CLI_COMMANDS = [
  'help',
  'clear',
  'whoami',
  'status',
  'config',
  'repos',
  'use',
  'repo-create',
  'branches',
  'branch-create',
  'branch-delete',
  'pwd',
  'cd',
  'ls',
  'cat',
  'touch',
  'rm',
  'raw',
  'cdn',
  'pages',
  'history',
  'queue',
  'sync',
  'hash',
  'base64',
  'theme',
  'offline',
  'open',
] as const;

const HELP_DETAILS: Record<string, string> = {
  whoami: 'whoami\n  Memeriksa akun GitHub yang terhubung dengan token aktif.',
  status: 'status\n  Menampilkan status koneksi, repositori aktif, branch, folder, tema, dan jumlah riwayat/antrean.',
  config: 'config\n  Menampilkan konfigurasi GitHub aktif (token disensor demi keamanan).',
  repos: 'repos [--public|--private|--pages]\n  Menampilkan daftar repositori GitHub milik Anda.',
  use: 'use <owner/repo> [branch]\n  Mengganti repositori (dan opsional branch) aktif di GitDrop.',
  'repo-create':
    'repo-create <nama> [--private] [--readme] [--desc "deskripsi"]\n  Membuat repositori GitHub baru langsung dari console.',
  branches: 'branches\n  Menampilkan daftar branch pada repositori aktif.',
  'branch-create':
    'branch-create <nama-baru> [branch-asal]\n  Membuat branch baru dari branch asal (default: branch aktif).',
  'branch-delete': 'branch-delete <nama> --yes\n  Menghapus branch non-default pada repositori aktif.',
  pwd: 'pwd\n  Menampilkan folder kerja virtual saat ini di dalam repositori aktif.',
  cd: 'cd <folder | .. | />\n  Berpindah folder kerja virtual untuk perintah ls, cat, touch, rm, raw, dan cdn.',
  ls: 'ls [folder]\n  Menampilkan isi direktori di repositori aktif.',
  cat: 'cat <path>\n  Membaca isi file teks dari repositori aktif.',
  touch: 'touch <path> [isi teks]\n  Membuat atau menimpa file teks di repositori aktif.',
  rm: 'rm <path> --yes\n  Menghapus file di repositori aktif (gunakan --yes untuk konfirmasi).',
  raw: 'raw <path>\n  Menampilkan tautan publik raw.githubusercontent.com untuk file.',
  cdn: 'cdn <path>\n  Menampilkan tautan publik cdn.jsdelivr.net untuk file.',
  pages:
    'pages <status|enable|disable> [branch] [/|/docs]\n  Mengecek status, mengaktifkan/mengatur, atau menonaktifkan GitHub Pages.',
  history: 'history [jumlah]\n  Menampilkan riwayat unggahan lokal (default 10 terbaru).',
  queue: 'queue\n  Menampilkan daftar file di antrean offline (IndexedDB).',
  sync: 'sync\n  Menjalankan sinkronisasi antrean offline ke GitHub.',
  hash: 'hash <teks>\n  Menghitung digest SHA-256 secara lokal menggunakan Web Crypto API.',
  base64: 'base64 <encode|decode> <teks>\n  Mengonversi teks ke/dari Base64 secara lokal.',
  theme: 'theme <light|dark|toggle>\n  Mengubah tema tampilan aplikasi.',
  offline: 'offline <on|off|toggle>\n  Mengaktifkan atau mematikan Mode Offline manual.',
  open: 'open <upload|repos|zip-deploy|pages-deploy|history|queue|settings|about|privacy|guide>\n  Berpindah ke menu aplikasi tertentu.',
};

const FULL_HELP_TEXT = [
  'GitDrop Command Console (GitHub API & utilitas lokal browser)',
  'Bukan shell OS — tidak menjalankan npm install, node, python, atau bash.',
  '',
  'Umum:',
  '  help [perintah]            Tampilkan panduan perintah',
  '  clear                      Bersihkan layar console',
  '  whoami                     Cek akun GitHub dari token aktif',
  '  status                     Ringkasan koneksi, repo, tema & antrean',
  '  config                     Lihat konfigurasi repo (token disensor)',
  '',
  'Repositori & Branch:',
  '  repos [--public|--private|--pages]',
  '  use <owner/repo> [branch]  Pilih repositori aktif',
  '  repo-create <nama> [--private] [--readme] [--desc "teks"]',
  '  branches                   Daftar branch repo aktif',
  '  branch-create <nama> [asal]',
  '  branch-delete <nama> --yes',
  '',
  'File Repositori:',
  '  pwd                        Tampilkan folder kerja aktif',
  '  cd <folder|..|/>           Pindah folder kerja',
  '  ls [folder]                Daftar file & folder',
  '  cat <path>                 Baca isi file teks',
  '  touch <path> [isi]         Buat/perbarui file teks',
  '  rm <path> --yes            Hapus file di repo',
  '  raw <path> / cdn <path>    Tampilkan URL Raw / jsDelivr CDN',
  '',
  'GitHub Pages:',
  '  pages status               Cek status & URL GitHub Pages',
  '  pages enable [branch] [/|/docs]',
  '  pages disable              Nonaktifkan GitHub Pages',
  '',
  'Lokal GitDrop:',
  '  history [jumlah]           Riwayat unggahan lokal',
  '  queue                      Antrean offline IndexedDB',
  '  sync                       Sinkronkan antrean offline sekarang',
  '  hash <teks>                Hitung SHA-256 lokal',
  '  base64 <encode|decode> <teks>',
  '  theme <light|dark|toggle>  Ubah tema terang/gelap',
  '  offline <on|off|toggle>    Atur Mode Offline manual',
  '  open <menu>                Pindah tab aplikasi',
].join('\n');

const VALID_TABS: WorkspaceTab[] = [
  'upload',
  'repos',
  'zip-deploy',
  'pages-deploy',
  'history',
  'queue',
  'terminal',
  'settings',
  'about',
  'privacy',
  'guide',
];

export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function normalizeRepoPath(cwd: string, target: string): string {
  const raw = target.trim();
  const combined = raw.startsWith('/') ? raw : cwd ? `${cwd}/${raw}` : raw;
  const segments: string[] = [];
  for (const part of combined.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return segments.join('/');
}

function ensureToken(config: GitHubConfig): string | null {
  if (!config.token.trim()) {
    return 'Token GitHub belum diisi. Buka menu Pengaturan Token (ketik: open settings).';
  }
  return null;
}

function ensureActiveRepo(config: GitHubConfig): string | null {
  const tokenErr = ensureToken(config);
  if (tokenErr) return tokenErr;
  if (!config.owner.trim() || !config.repo.trim()) {
    return 'Repositori aktif belum dipilih. Gunakan perintah: use <owner/repo> atau open repos.';
  }
  return null;
}

function maskToken(token: string): string {
  const t = token.trim();
  if (!t) return '(kosong)';
  if (t.length <= 10) return '••••••••';
  return `${t.slice(0, 6)}••••••${t.slice(-4)}`;
}

export async function executeTerminalCommand(
  rawInput: string,
  ctx: TerminalContext
): Promise<TerminalOutputBlock[]> {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  const tokens = tokenizeCommand(trimmed);
  const cmd = (tokens[0] || '').toLowerCase();
  const args = tokens.slice(1);

  if (cmd === 'clear' || cmd === 'cls') {
    ctx.onClear();
    return [];
  }

  if (cmd === 'help' || cmd === '?') {
    const topic = args[0]?.toLowerCase();
    if (topic && HELP_DETAILS[topic]) {
      return [{ kind: 'code', text: HELP_DETAILS[topic] }];
    }
    if (topic) {
      return [{ kind: 'error', text: `Perintah "${topic}" tidak dikenal. Ketik "help" untuk daftar lengkap.` }];
    }
    return [{ kind: 'code', text: FULL_HELP_TEXT }];
  }

  if (cmd === 'status') {
    const repoLabel =
      ctx.config.owner && ctx.config.repo
        ? `${ctx.config.owner}/${ctx.config.repo} (${ctx.config.branch || 'main'})`
        : '(belum dipilih)';
    return [
      {
        kind: 'code',
        text: [
          `Koneksi    : ${ctx.isOnline ? 'Online' : ctx.manualOffline ? 'Mode Offline (manual)' : 'Offline'}`,
          `Token      : ${maskToken(ctx.config.token)}`,
          `Repositori : ${repoLabel}`,
          `Folder CWD : /${ctx.cwd}`,
          `Tema       : ${ctx.theme === 'dark' ? 'Gelap' : 'Terang'}`,
          `Riwayat    : ${ctx.history.length} unggahan`,
          `Antrean    : ${ctx.queue.length} file menunggu sinkronisasi`,
        ].join('\n'),
      },
    ];
  }

  if (cmd === 'config') {
    return [
      {
        kind: 'code',
        text: [
          `token             = ${maskToken(ctx.config.token)}`,
          `owner             = ${ctx.config.owner || '(kosong)'}`,
          `repo              = ${ctx.config.repo || '(kosong)'}`,
          `branch            = ${ctx.config.branch || 'main'}`,
          `basePath          = ${ctx.config.basePath || '(root)'}`,
          `overwriteExisting = ${ctx.config.overwriteExisting ? 'true' : 'false'}`,
          `commitTemplate    = ${ctx.config.commitTemplate}`,
        ].join('\n'),
      },
    ];
  }

  if (cmd === 'pwd') {
    return [{ kind: 'info', text: `/${ctx.cwd}` }];
  }

  if (cmd === 'theme') {
    const mode = args[0]?.toLowerCase() || 'toggle';
    if (mode === 'light' || mode === 'dark') {
      ctx.onSetTheme(mode);
      return [{ kind: 'success', text: `Tema diubah ke mode ${mode === 'dark' ? 'Gelap' : 'Terang'}.` }];
    }
    if (mode === 'toggle') {
      const next: ThemeMode = ctx.theme === 'dark' ? 'light' : 'dark';
      ctx.onSetTheme(next);
      return [{ kind: 'success', text: `Tema diubah ke mode ${next === 'dark' ? 'Gelap' : 'Terang'}.` }];
    }
    return [{ kind: 'error', text: 'Gunakan: theme <light|dark|toggle>' }];
  }

  if (cmd === 'offline') {
    const mode = args[0]?.toLowerCase() || 'toggle';
    if (mode === 'on' || mode === 'true') {
      ctx.onSetManualOffline(true);
      return [{ kind: 'success', text: 'Mode Offline manual diaktifkan.' }];
    }
    if (mode === 'off' || mode === 'false') {
      ctx.onSetManualOffline(false);
      return [{ kind: 'success', text: 'Mode Offline manual dimatikan.' }];
    }
    if (mode === 'toggle') {
      const next = !ctx.manualOffline;
      ctx.onSetManualOffline(next);
      return [{ kind: 'success', text: `Mode Offline manual ${next ? 'diaktifkan' : 'dimatikan'}.` }];
    }
    return [{ kind: 'error', text: 'Gunakan: offline <on|off|toggle>' }];
  }

  if (cmd === 'open') {
    const target = args[0]?.toLowerCase() as WorkspaceTab | undefined;
    if (!target || !VALID_TABS.includes(target)) {
      return [
        {
          kind: 'error',
          text: `Menu tidak valid. Pilihan: ${VALID_TABS.join(', ')}`,
        },
      ];
    }
    ctx.onNavigateTab(target);
    return [{ kind: 'success', text: `Membuka menu "${target}".` }];
  }

  if (cmd === 'hash') {
    const text = args.join(' ');
    if (!text) return [{ kind: 'error', text: 'Gunakan: hash <teks>' }];
    const digest = await computeSha256Hex(new TextEncoder().encode(text));
    return [{ kind: 'code', text: `SHA-256: ${digest}` }];
  }

  if (cmd === 'base64') {
    const sub = args[0]?.toLowerCase();
    const payload = args.slice(1).join(' ');
    if (!sub || !payload) {
      return [{ kind: 'error', text: 'Gunakan: base64 <encode|decode> <teks>' }];
    }
    try {
      if (sub === 'encode') {
        const bytes = new TextEncoder().encode(payload);
        let bin = '';
        bytes.forEach((b) => {
          bin += String.fromCharCode(b);
        });
        return [{ kind: 'code', text: btoa(bin) }];
      }
      if (sub === 'decode') {
        const bin = atob(payload.replace(/\s+/g, ''));
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        return [{ kind: 'code', text: new TextDecoder().decode(bytes) }];
      }
      return [{ kind: 'error', text: 'Sub-perintah harus "encode" atau "decode".' }];
    } catch {
      return [{ kind: 'error', text: 'Gagal mengonversi Base64 (periksa format input).' }];
    }
  }

  if (cmd === 'history') {
    const limit = Math.max(1, Math.min(50, Number.parseInt(args[0] || '10', 10) || 10));
    if (ctx.history.length === 0) {
      return [{ kind: 'muted', text: 'Riwayat unggahan masih kosong.' }];
    }
    const rows = ctx.history.slice(0, limit).map((item, i) => {
      const idx = String(i + 1).padStart(2, '0');
      return `${idx}. ${item.owner}/${item.repo}/${item.repoPath}  (${formatBytes(item.finalSize)})`;
    });
    return [{ kind: 'code', text: rows.join('\n') }];
  }

  if (cmd === 'queue') {
    if (ctx.queue.length === 0) {
      return [{ kind: 'muted', text: 'Antrean offline kosong.' }];
    }
    const rows = ctx.queue.map((q, i) => {
      const idx = String(i + 1).padStart(2, '0');
      return `${idx}. [${q.status}] ${q.targetName}  (${formatBytes(q.finalSize)}) -> ${q.owner}/${q.repo}`;
    });
    return [{ kind: 'code', text: rows.join('\n') }];
  }

  if (cmd === 'sync') {
    if (!ctx.isOnline) {
      return [{ kind: 'error', text: 'Tidak bisa sinkron saat Mode Offline atau tidak ada internet.' }];
    }
    if (ctx.queue.length === 0) {
      return [{ kind: 'muted', text: 'Tidak ada file di antrean offline untuk disinkronkan.' }];
    }
    await ctx.onSyncQueue();
    return [{ kind: 'success', text: 'Proses sinkronisasi antrean offline selesai dijalankan.' }];
  }

  if (cmd === 'raw' || cmd === 'cdn') {
    const repoErr = ensureActiveRepo(ctx.config);
    if (repoErr) return [{ kind: 'error', text: repoErr }];
    if (!args[0]) return [{ kind: 'error', text: `Gunakan: ${cmd} <path>` }];
    const fullPath = normalizeRepoPath(ctx.cwd, args[0]);
    const urls = buildPublicUrls(
      ctx.config.owner,
      ctx.config.repo,
      ctx.config.branch || 'main',
      fullPath
    );
    return [{ kind: 'code', text: cmd === 'raw' ? urls.rawUrl : urls.cdnUrl }];
  }

  if (cmd === 'use') {
    const target = args[0];
    if (!target || !target.includes('/')) {
      return [{ kind: 'error', text: 'Gunakan: use <owner/repo> [branch]' }];
    }
    const [owner, repo] = target.split('/').map((s) => s.trim());
    if (!owner || !repo) {
      return [{ kind: 'error', text: 'Format harus owner/repo (contoh: username/my-repo).' }];
    }
    const branch = args[1]?.trim() || ctx.config.branch || 'main';
    ctx.onUpdateConfig({ owner, repo, branch });
    ctx.onSetCwd('');
    return [
      { kind: 'success', text: `Repositori aktif diubah ke ${owner}/${repo} (branch: ${branch}).` },
    ];
  }

  // Commands below require internet connectivity
  if (!ctx.isOnline) {
    return [
      {
        kind: 'error',
        text: `Perintah "${cmd}" memerlukan koneksi internet aktif. Gunakan "offline off" jika Mode Offline manual sedang aktif.`,
      },
    ];
  }

  try {
    if (cmd === 'whoami') {
      const err = ensureToken(ctx.config);
      if (err) return [{ kind: 'error', text: err }];
      const res = await verifyGitHubConnection(ctx.config.token, ctx.config.owner, ctx.config.repo);
      const lines = [
        `Akun GitHub : @${res.user.login}${res.user.name ? ` (${res.user.name})` : ''}`,
      ];
      if (res.repoInfo) {
        lines.push(`Repositori  : ${res.repoInfo.full_name} (${res.repoInfo.private ? 'Privat' : 'Publik'})`);
        lines.push(`Izin Push   : ${res.repoInfo.permissions?.push ? 'Aktif' : 'Tidak tersedia'}`);
      }
      return [{ kind: 'success', text: lines.join('\n') }];
    }

    if (cmd === 'repos') {
      const err = ensureToken(ctx.config);
      if (err) return [{ kind: 'error', text: err }];
      const list = await fetchDetailedRepositories(ctx.config.token);
      const wantPublic = args.includes('--public');
      const wantPrivate = args.includes('--private');
      const wantPages = args.includes('--pages');
      const filtered = list.filter((r) => {
        if (wantPublic && r.private) return false;
        if (wantPrivate && !r.private) return false;
        if (wantPages && !r.has_pages) return false;
        return true;
      });
      if (filtered.length === 0) {
        return [{ kind: 'muted', text: 'Tidak ada repositori yang cocok.' }];
      }
      const lines = filtered.slice(0, 40).map((r) => {
        const vis = r.private ? 'priv' : 'pub ';
        const pgs = r.has_pages ? ' [pages]' : '';
        return `${vis}  ${r.full_name.padEnd(32)} (${r.default_branch})${pgs}`;
      });
      if (filtered.length > 40) {
        lines.push(`... dan ${filtered.length - 40} repositori lainnya.`);
      }
      return [{ kind: 'code', text: lines.join('\n') }];
    }

    if (cmd === 'repo-create') {
      const err = ensureToken(ctx.config);
      if (err) return [{ kind: 'error', text: err }];
      const name = args[0];
      if (!name || name.startsWith('--')) {
        return [
          {
            kind: 'error',
            text: 'Gunakan: repo-create <nama> [--private] [--readme] [--desc "deskripsi"]',
          },
        ];
      }
      const isPrivate = args.includes('--private');
      const autoInit = args.includes('--readme');
      const descIdx = args.indexOf('--desc');
      const description = descIdx >= 0 ? args[descIdx + 1] : undefined;
      const created = await createGitHubRepository(ctx.config.token, {
        name,
        description,
        isPrivate,
        autoInit,
      });
      ctx.onUpdateConfig({
        owner: created.owner,
        repo: created.name,
        branch: created.default_branch || 'main',
      });
      ctx.onSetCwd('');
      return [
        {
          kind: 'success',
          text: `Repositori "${created.full_name}" berhasil dibuat (${created.private ? 'Privat' : 'Publik'}) dan dijadikan aktif.\nURL: ${created.html_url}`,
        },
      ];
    }

    // Repo-scoped commands
    const repoErr = ensureActiveRepo(ctx.config);
    if (
      repoErr &&
      ['branches', 'branch-create', 'branch-delete', 'cd', 'ls', 'cat', 'touch', 'rm', 'pages'].includes(cmd)
    ) {
      return [{ kind: 'error', text: repoErr }];
    }

    const branch = ctx.config.branch || 'main';

    if (cmd === 'branches') {
      const list = await fetchRepoBranches(ctx.config.token, ctx.config.owner, ctx.config.repo);
      if (list.length === 0) {
        return [{ kind: 'muted', text: 'Repositori belum memiliki branch (masih kosong).' }];
      }
      const lines = list.map((b) => {
        const mark = b.name === branch ? '*' : ' ';
        const prot = b.protected ? ' [protected]' : '';
        return `${mark} ${b.name.padEnd(20)} ${b.sha.slice(0, 7)}${prot}`;
      });
      return [{ kind: 'code', text: lines.join('\n') }];
    }

    if (cmd === 'branch-create') {
      const newName = args[0];
      if (!newName) return [{ kind: 'error', text: 'Gunakan: branch-create <nama-baru> [branch-asal]' }];
      const fromName = args[1] || branch;
      const list = await fetchRepoBranches(ctx.config.token, ctx.config.owner, ctx.config.repo);
      const source = list.find((b) => b.name === fromName) || list[0];
      if (!source) {
        return [{ kind: 'error', text: 'Repositori belum memiliki commit awal untuk membuat branch.' }];
      }
      await createRepoBranch(ctx.config.token, ctx.config.owner, ctx.config.repo, newName, source.sha);
      return [
        {
          kind: 'success',
          text: `Branch "${newName}" dibuat dari "${source.name}" (${source.sha.slice(0, 7)}).`,
        },
      ];
    }

    if (cmd === 'branch-delete') {
      const target = args[0];
      if (!target) return [{ kind: 'error', text: 'Gunakan: branch-delete <nama> --yes' }];
      if (!args.includes('--yes')) {
        return [
          {
            kind: 'muted',
            text: `Konfirmasi diperlukan. Jalankan ulang: branch-delete ${target} --yes`,
          },
        ];
      }
      await deleteRepoBranch(ctx.config.token, ctx.config.owner, ctx.config.repo, target);
      return [{ kind: 'success', text: `Branch "${target}" berhasil dihapus.` }];
    }

    if (cmd === 'cd') {
      const dest = args[0] || '';
      if (!dest || dest === '/') {
        ctx.onSetCwd('');
        return [{ kind: 'info', text: '/' }];
      }
      const next = normalizeRepoPath(ctx.cwd, dest);
      if (next) {
        const check = await fetchRepoContents(
          ctx.config.token,
          ctx.config.owner,
          ctx.config.repo,
          next,
          branch
        );
        if (check.length === 0) {
          return [{ kind: 'error', text: `Folder "/${next}" tidak ditemukan pada branch "${branch}".` }];
        }
      }
      ctx.onSetCwd(next);
      return [{ kind: 'info', text: `/${next}` }];
    }

    if (cmd === 'ls' || cmd === 'dir') {
      const target = args[0] ? normalizeRepoPath(ctx.cwd, args[0]) : ctx.cwd;
      const items = await fetchRepoContents(
        ctx.config.token,
        ctx.config.owner,
        ctx.config.repo,
        target,
        branch
      );
      if (items.length === 0) {
        return [{ kind: 'muted', text: `/${target} kosong atau tidak ditemukan pada branch "${branch}".` }];
      }
      const lines = items.map((it) => {
        if (it.type === 'dir') return `dir   ${it.name}/`;
        return `file  ${it.name.padEnd(28)} ${formatBytes(it.size)}`;
      });
      return [{ kind: 'code', text: lines.join('\n') }];
    }

    if (cmd === 'cat') {
      if (!args[0]) return [{ kind: 'error', text: 'Gunakan: cat <path>' }];
      const fullPath = normalizeRepoPath(ctx.cwd, args[0]);
      const urls = buildPublicUrls(ctx.config.owner, ctx.config.repo, branch, fullPath);
      const bytes = await fetchGitHubFileBytes({
        rawUrl: urls.rawUrl,
        token: ctx.config.token,
        owner: ctx.config.owner,
        repo: ctx.config.repo,
        branch,
        repoPath: fullPath,
      });
      const text = new TextDecoder().decode(bytes);
      const truncated =
        text.length > 8000 ? `${text.slice(0, 8000)}\n\n... (dipotong, tampil 8.000 karakter pertama)` : text;
      return [{ kind: 'code', text: truncated }];
    }

    if (cmd === 'touch') {
      if (!args[0]) return [{ kind: 'error', text: 'Gunakan: touch <path> [isi teks]' }];
      const fullPath = normalizeRepoPath(ctx.cwd, args[0]);
      const content = args.slice(1).join(' ');
      await createOrUpdateTextFile({
        token: ctx.config.token,
        owner: ctx.config.owner,
        repo: ctx.config.repo,
        branch,
        path: fullPath,
        content,
        message: `chore: write ${fullPath} via GitDrop CLI`,
      });
      return [
        {
          kind: 'success',
          text: `File "${fullPath}" berhasil disimpan ke ${ctx.config.owner}/${ctx.config.repo} (${branch}).`,
        },
      ];
    }

    if (cmd === 'rm') {
      if (!args[0]) return [{ kind: 'error', text: 'Gunakan: rm <path> --yes' }];
      const fullPath = normalizeRepoPath(ctx.cwd, args[0]);
      if (!args.includes('--yes')) {
        return [
          {
            kind: 'muted',
            text: `Konfirmasi diperlukan untuk menghapus "${fullPath}". Jalankan ulang:\nrm ${args[0]} --yes`,
          },
        ];
      }
      await deleteFileFromGitHub({
        token: ctx.config.token,
        owner: ctx.config.owner,
        repo: ctx.config.repo,
        branch,
        repoPath: fullPath,
      });
      return [
        {
          kind: 'success',
          text: `File "${fullPath}" berhasil dihapus dari ${ctx.config.owner}/${ctx.config.repo} (${branch}).`,
        },
      ];
    }

    if (cmd === 'pages') {
      const sub = (args[0] || 'status').toLowerCase();
      if (sub === 'status') {
        const info = await fetchGitHubPagesStatus(ctx.config);
        if (!info.enabled) {
          return [
            {
              kind: 'muted',
              text: `GitHub Pages belum aktif untuk ${ctx.config.owner}/${ctx.config.repo}.\nTarget default: ${info.htmlUrl}`,
            },
          ];
        }
        return [
          {
            kind: 'code',
            text: [
              `Status : ${info.latestBuildStatus || info.status || 'aktif'}`,
              `URL    : ${info.htmlUrl}`,
              `Sumber : ${info.sourceBranch} (${info.sourcePath})`,
              `CNAME  : ${info.cname || '(tidak ada)'}`,
            ].join('\n'),
          },
        ];
      }

      if (sub === 'enable') {
        const targetBranch = args[1] || 'gh-pages';
        const targetPath: PagesSourcePath = args[2] === '/docs' ? '/docs' : '/';
        const info = await configureGitHubPages({
          config: ctx.config,
          branch: targetBranch,
          path: targetPath,
        });
        return [
          {
            kind: 'success',
            text: `GitHub Pages aktif pada ${info.sourceBranch} (${info.sourcePath}).\nURL: ${info.htmlUrl}`,
          },
        ];
      }

      if (sub === 'disable') {
        await disableGitHubPages(ctx.config);
        return [{ kind: 'success', text: `GitHub Pages dinonaktifkan untuk ${ctx.config.owner}/${ctx.config.repo}.` }];
      }

      return [{ kind: 'error', text: 'Gunakan: pages <status|enable|disable> [branch] [/|/docs]' }];
    }

    if (cmd === 'npm' || cmd === 'node' || cmd === 'python' || cmd === 'pip' || cmd === 'git' || cmd === 'ssh' || cmd === 'apt') {
      return [
        {
          kind: 'error',
          text: `"${cmd}" adalah perintah sistem operasi dan tidak didukung di console browser statis ini. Untuk npm install / build otomatis, gunakan GitHub Actions atau ketik "help" untuk perintah GitDrop API.`,
        },
      ];
    }

    return [
      {
        kind: 'error',
        text: `Perintah "${cmd}" tidak dikenali. Ketik "help" untuk melihat daftar perintah yang tersedia.`,
      },
    ];
  } catch (err) {
    return [
      {
        kind: 'error',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menjalankan perintah.',
      },
    ];
  }
}
