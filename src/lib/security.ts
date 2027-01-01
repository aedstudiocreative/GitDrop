import type { SecuritySettings } from '../types';

const SECURITY_KEY = 'gitdrop_security_v1';
const PIN_ITERATIONS = 250_000;

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  blockCopyCut: true,
  blockPasteText: false,
  blockContextMenu: true,
  blockDragAssets: true,
  blockInspectShortcuts: true,
  blockPrint: true,
  blurOnWindowLeave: false,
  scanSecretsBeforeUpload: true,
  sessionOnlyToken: false,
  pinEnabled: false,
  pinHash: '',
  pinSalt: '',
  autoLockMinutes: 5,
};

export function loadSecuritySettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (!raw) return { ...DEFAULT_SECURITY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SecuritySettings>;
    return {
      blockCopyCut:
        typeof parsed.blockCopyCut === 'boolean'
          ? parsed.blockCopyCut
          : DEFAULT_SECURITY_SETTINGS.blockCopyCut,
      blockPasteText:
        typeof parsed.blockPasteText === 'boolean'
          ? parsed.blockPasteText
          : DEFAULT_SECURITY_SETTINGS.blockPasteText,
      blockContextMenu:
        typeof parsed.blockContextMenu === 'boolean'
          ? parsed.blockContextMenu
          : DEFAULT_SECURITY_SETTINGS.blockContextMenu,
      blockDragAssets:
        typeof parsed.blockDragAssets === 'boolean'
          ? parsed.blockDragAssets
          : DEFAULT_SECURITY_SETTINGS.blockDragAssets,
      blockInspectShortcuts:
        typeof parsed.blockInspectShortcuts === 'boolean'
          ? parsed.blockInspectShortcuts
          : DEFAULT_SECURITY_SETTINGS.blockInspectShortcuts,
      blockPrint:
        typeof parsed.blockPrint === 'boolean'
          ? parsed.blockPrint
          : DEFAULT_SECURITY_SETTINGS.blockPrint,
      blurOnWindowLeave:
        typeof parsed.blurOnWindowLeave === 'boolean'
          ? parsed.blurOnWindowLeave
          : DEFAULT_SECURITY_SETTINGS.blurOnWindowLeave,
      scanSecretsBeforeUpload:
        typeof parsed.scanSecretsBeforeUpload === 'boolean'
          ? parsed.scanSecretsBeforeUpload
          : DEFAULT_SECURITY_SETTINGS.scanSecretsBeforeUpload,
      sessionOnlyToken:
        typeof parsed.sessionOnlyToken === 'boolean'
          ? parsed.sessionOnlyToken
          : DEFAULT_SECURITY_SETTINGS.sessionOnlyToken,
      pinEnabled:
        typeof parsed.pinEnabled === 'boolean' &&
        typeof parsed.pinHash === 'string' &&
        parsed.pinHash.length > 0 &&
        typeof parsed.pinSalt === 'string' &&
        parsed.pinSalt.length > 0
          ? parsed.pinEnabled
          : false,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
      pinSalt: typeof parsed.pinSalt === 'string' ? parsed.pinSalt : '',
      autoLockMinutes:
        typeof parsed.autoLockMinutes === 'number' &&
        [0, 1, 5, 15, 30].includes(parsed.autoLockMinutes)
          ? parsed.autoLockMinutes
          : DEFAULT_SECURITY_SETTINGS.autoLockMinutes,
    };
  } catch {
    return { ...DEFAULT_SECURITY_SETTINGS };
  }
}

export function saveSecuritySettings(settings: SecuritySettings): void {
  localStorage.setItem(SECURITY_KEY, JSON.stringify(settings));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPin(pin: string): Promise<{ hash: string; salt: string }> {
  const cleanPin = pin.trim();
  if (!/^\d{4,8}$/.test(cleanPin)) {
    throw new Error('PIN harus terdiri dari 4 hingga 8 digit angka.');
  }
  const saltBytes = window.crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(cleanPin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PIN_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    hash: bytesToHex(new Uint8Array(derived)),
    salt: bytesToHex(saltBytes),
  };
}

export async function verifyPin(pin: string, expectedHash: string, saltHex: string): Promise<boolean> {
  if (!expectedHash || !saltHex || !pin.trim()) return false;
  const saltBytes = hexToBytes(saltHex);
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PIN_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const actualHash = bytesToHex(new Uint8Array(derived));
  return constantTimeEqualHex(actualHash, expectedHash);
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function stripControlChars(value: string, maxLength = 256): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export interface SecretFinding {
  label: string;
  fileName: string;
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'GitHub Personal Access Token', regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { label: 'GitHub Fine-Grained Token', regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { label: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { label: 'Google API Key', regex: /\bAIza[0-9A-Za-z\-_]{30,}\b/g },
  { label: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { label: 'Secret API Key (sk-...)', regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_\-]{24,}\b/g },
  { label: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/g },
];

const SENSITIVE_FILENAMES = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /\.keystore$/i,
  /^id_rsa$/i,
  /^id_ed25519$/i,
  /credentials\.json$/i,
  /service[-_]?account.*\.json$/i,
];

export function redactSecrets(text: string): string {
  if (!text) return text;
  let result = text;
  for (const rule of SECRET_PATTERNS) {
    result = result.replace(rule.regex, (match) => {
      if (match.startsWith('-----BEGIN')) {
        return '[PRIVATE KEY DISENSOR]';
      }
      if (match.length <= 10) return '••••••••';
      return `${match.slice(0, 6)}••••••${match.slice(-4)}`;
    });
  }
  return result;
}

export function detectSensitiveSecrets(text: string, fileName: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const seen = new Set<string>();

  for (const rule of SECRET_PATTERNS) {
    rule.regex.lastIndex = 0;
    if (rule.regex.test(text)) {
      if (!seen.has(rule.label)) {
        seen.add(rule.label);
        findings.push({ label: rule.label, fileName });
      }
    }
  }

  return findings;
}

const SCANNABLE_EXTENSIONS = new Set([
  'env', 'txt', 'md', 'json', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'rb', 'php', 'go', 'rs',
  'java', 'kt', 'swift', 'sh', 'bash', 'zsh', 'xml', 'html', 'htm', 'css',
  'sql', 'properties', 'gradle', 'pem', 'key', 'csv',
]);

export async function scanFileForSecrets(file: File): Promise<SecretFinding[]> {
  const baseName = file.name.split('/').pop() || file.name;
  const findings: SecretFinding[] = [];

  if (SENSITIVE_FILENAMES.some((rx) => rx.test(baseName))) {
    findings.push({
      label: 'Nama file sensitif (kredensial/kunci)',
      fileName: baseName,
    });
  }

  // Skip large or non-text binary files for smooth browser performance
  const ext = baseName.includes('.') ? baseName.split('.').pop()?.toLowerCase() || '' : '';
  const isTextLike =
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript' ||
    baseName.startsWith('.env') ||
    SCANNABLE_EXTENSIONS.has(ext);

  if (!isTextLike || file.size > 1.5 * 1024 * 1024) {
    return findings;
  }

  try {
    const text = await file.text();
    const contentFindings = detectSensitiveSecrets(text, baseName);
    const seen = new Set(findings.map((f) => f.label));
    for (const f of contentFindings) {
      if (!seen.has(f.label)) {
        seen.add(f.label);
        findings.push(f);
      }
    }
  } catch {
    // Ignore unreadable file errors
  }

  return findings;
}
