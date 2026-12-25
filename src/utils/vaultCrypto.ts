import type { AppData } from '../types';
import { normalizeToV2 } from './storage';

export interface EncryptedVaultEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
  hash: string;
  updatedAt: string;
  device?: string;
}

const PBKDF2_ITERATIONS = 250_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Strip device-local secrets/timestamps so identical ledger state produces the
 * exact same SHA-256 hash on every phone.
 */
export function buildSyncPayload(data: AppData): AppData {
  return {
    version: 2,
    isSampleData: Boolean(data.isSampleData),
    members: data.members,
    chits: data.chits,
    loans: data.loans,
    extraPayouts: data.extraPayouts ?? [],
    settings: {
      organizerName: data.settings.organizerName || 'Jade',
      organizerPhone: data.settings.organizerPhone || '',
      organizerUpi: '',
      passcodeEnabled: false,
      passcode: '1234',
      defaultPaymentMode: data.settings.defaultPaymentMode ?? 'UPI',
      bankAccounts: data.settings.bankAccounts,
    },
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function computeLedgerHash(data: AppData): Promise<string> {
  const canonical = JSON.stringify(buildSyncPayload(data));
  return sha256Hex(canonical);
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedVaultEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.v === 1 &&
    obj.alg === 'AES-256-GCM' &&
    obj.kdf === 'PBKDF2-SHA256' &&
    typeof obj.iter === 'number' &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.ct === 'string' &&
    typeof obj.hash === 'string'
  );
}

/**
 * Encrypts the ledger with AES-256-GCM (PBKDF2-SHA256 key derivation).
 * The resulting envelope contains zero names, amounts, or readable metadata.
 */
export async function encryptVault(
  data: AppData,
  passphrase: string,
  device?: string
): Promise<EncryptedVaultEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }

  const payload = buildSyncPayload(data);
  const plaintext = JSON.stringify(payload);
  const hash = await sha256Hex(plaintext);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    new TextEncoder().encode(plaintext)
  );

  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
    hash,
    updatedAt: new Date().toISOString(),
    device: device || undefined,
  };
}

/**
 * Decrypts an AES-256-GCM vault envelope and verifies its SHA-256 integrity hash.
 */
export async function decryptVault(
  envelope: EncryptedVaultEnvelope,
  passphrase: string
): Promise<{ data: AppData; hash: string }> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Enter your encryption passphrase to decrypt.');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const iter = Math.max(10_000, Math.min(1_000_000, envelope.iter || PBKDF2_ITERATIONS));

  let plaintext: string;
  try {
    const key = await deriveAesKey(cleanPass, salt, iter);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ct as unknown as BufferSource
    );
    plaintext = new TextDecoder().decode(decrypted);
  } catch {
    throw new Error('Wrong encryption passphrase — could not decrypt vault.');
  }

  const actualHash = await sha256Hex(plaintext);
  if (envelope.hash && actualHash !== envelope.hash) {
    throw new Error('Vault integrity check failed (hash mismatch).');
  }

  const parsed = JSON.parse(plaintext);
  const normalized = normalizeToV2(parsed);
  if (!normalized) {
    throw new Error('Decrypted vault format is invalid.');
  }

  return { data: normalized, hash: actualHash };
}
