import type { CompressionFormat } from '../types';

const MAGIC = new Uint8Array([0x47, 0x44, 0x45, 0x31]); // "GDE1"
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 250_000;

export interface EncryptedMetadata {
  name: string;
  mimeType: string;
  compressionFormat: CompressionFormat;
}

async function deriveAes256Key(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isGitDropEncrypted(bytes: Uint8Array): boolean {
  if (bytes.byteLength < MAGIC.length + SALT_LENGTH + IV_LENGTH + 16) {
    return false;
  }
  return (
    bytes[0] === MAGIC[0] &&
    bytes[1] === MAGIC[1] &&
    bytes[2] === MAGIC[2] &&
    bytes[3] === MAGIC[3]
  );
}

export async function encryptDataAes256(
  data: Uint8Array,
  passphrase: string,
  meta: EncryptedMetadata
): Promise<Uint8Array> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Kata sandi enkripsi minimal 4 karakter.');
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveAes256Key(passphrase, salt);

  // Pack metadata + raw bytes inside authenticated plaintext so filename & MIME stay private
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const plaintext = new Uint8Array(4 + metaBytes.byteLength + data.byteLength);
  const view = new DataView(plaintext.buffer);
  view.setUint32(0, metaBytes.byteLength, false);
  plaintext.set(metaBytes, 4);
  plaintext.set(data, 4 + metaBytes.byteLength);

  const cipherBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: MAGIC as BufferSource,
    },
    key,
    plaintext as BufferSource
  );

  const cipherBytes = new Uint8Array(cipherBuffer);
  const output = new Uint8Array(MAGIC.length + SALT_LENGTH + IV_LENGTH + cipherBytes.byteLength);
  output.set(MAGIC, 0);
  output.set(salt, MAGIC.length);
  output.set(iv, MAGIC.length + SALT_LENGTH);
  output.set(cipherBytes, MAGIC.length + SALT_LENGTH + IV_LENGTH);

  return output;
}

export async function decryptDataAes256(
  encryptedBytes: Uint8Array,
  passphrase: string
): Promise<{ data: Uint8Array; meta: EncryptedMetadata }> {
  if (!isGitDropEncrypted(encryptedBytes)) {
    throw new Error('Format file terenkripsi AES-256 tidak dikenali (header GDE1 tidak ditemukan).');
  }
  if (!passphrase) {
    throw new Error('Kata sandi dekripsi diperlukan.');
  }

  const saltOffset = MAGIC.length;
  const ivOffset = saltOffset + SALT_LENGTH;
  const cipherOffset = ivOffset + IV_LENGTH;

  const salt = encryptedBytes.slice(saltOffset, ivOffset);
  const iv = encryptedBytes.slice(ivOffset, cipherOffset);
  const cipherBytes = encryptedBytes.slice(cipherOffset);

  const key = await deriveAes256Key(passphrase, salt);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: MAGIC as BufferSource,
      },
      key,
      cipherBytes as BufferSource
    );
  } catch {
    throw new Error('Dekripsi gagal: kata sandi salah atau file telah dimodifikasi.');
  }

  const plaintext = new Uint8Array(decryptedBuffer);
  if (plaintext.byteLength < 4) {
    throw new Error('Data hasil dekripsi tidak valid.');
  }

  const view = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
  const metaLength = view.getUint32(0, false);
  if (4 + metaLength > plaintext.byteLength) {
    throw new Error('Metadata dekripsi rusak.');
  }

  const metaJson = new TextDecoder().decode(plaintext.slice(4, 4 + metaLength));
  const meta = JSON.parse(metaJson) as EncryptedMetadata;
  const data = plaintext.slice(4 + metaLength);

  return { data, meta };
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await window.crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
