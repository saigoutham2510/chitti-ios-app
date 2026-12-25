import type { AppData } from '../types';
import {
  computeLedgerHash,
  decryptVault,
  encryptVault,
  isEncryptedVaultEnvelope,
  type EncryptedVaultEnvelope,
} from './vaultCrypto';
import {
  applyDeviceLocalSettings,
  formatMergeSummary,
  smartMergeAppData,
} from './smartMerge';

const VAULT_SYNC_CONFIG_KEY = 'jade_vault_sync_v1';

export interface VaultSyncConfig {
  owner: string;
  repo: string;
  path: string;
  token: string;
  passphrase: string;
  autoSync: boolean;
  deviceName: string;
  lastSyncedAt?: string;
  lastSyncedSha?: string;
  lastSyncedHash?: string;
}

export interface VaultSyncResult {
  action: 'pushed' | 'pulled' | 'merged' | 'up_to_date';
  data?: AppData;
  config: VaultSyncConfig;
  message: string;
}

function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Device';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  return 'Device';
}

export function getDefaultVaultSyncConfig(): VaultSyncConfig {
  return {
    owner: 'saigoutham2510',
    repo: 'jade-vault',
    path: 'vault.enc',
    token: '',
    passphrase: '',
    autoSync: true,
    deviceName: detectDeviceName(),
  };
}

export function loadVaultSyncConfig(): VaultSyncConfig {
  const defaults = getDefaultVaultSyncConfig();
  try {
    const raw = localStorage.getItem(VAULT_SYNC_CONFIG_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<VaultSyncConfig>;
    return {
      ...defaults,
      ...parsed,
      owner: (parsed.owner || defaults.owner).trim(),
      repo: (parsed.repo || defaults.repo).trim(),
      path: (parsed.path || defaults.path).trim() || 'vault.enc',
      autoSync: parsed.autoSync !== false,
      deviceName: (parsed.deviceName || defaults.deviceName).trim() || defaults.deviceName,
    };
  } catch {
    return defaults;
  }
}

export function saveVaultSyncConfig(cfg: VaultSyncConfig): void {
  try {
    localStorage.setItem(VAULT_SYNC_CONFIG_KEY, JSON.stringify(cfg));
  } catch (err) {
    console.error('Failed saving vault sync config:', err);
  }
}

export function clearVaultSyncConfig(): VaultSyncConfig {
  const defaults = getDefaultVaultSyncConfig();
  try {
    localStorage.removeItem(VAULT_SYNC_CONFIG_KEY);
  } catch {
    // ignore
  }
  return defaults;
}

export function isVaultSyncConfigured(cfg: VaultSyncConfig): boolean {
  return Boolean(
    cfg.owner.trim() && cfg.repo.trim() && cfg.token.trim() && cfg.passphrase.trim().length >= 4
  );
}

/**
 * Generates a compact pairing string so the user can set up a 2nd phone in 1 paste
 * without manually typing the GitHub token & passphrase again.
 */
export function encodeVaultPairCode(cfg: VaultSyncConfig): string {
  const payload = {
    o: cfg.owner.trim(),
    r: cfg.repo.trim(),
    f: cfg.path.trim() || 'vault.enc',
    t: cfg.token.trim(),
    p: cfg.passphrase.trim(),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  // URL-safe base64 (no +, /, or = so WhatsApp, iMessage, Email & Notes never mangle it)
  const b64Url = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `JADE-SYNC:${b64Url}`;
}

function tryDecodeBase64Pair(
  raw: string
): Pick<VaultSyncConfig, 'owner' | 'repo' | 'path' | 'token' | 'passphrase'> | null {
  try {
    let rawPayload = raw.replace(/\s+/g, '').replace(/[^A-Za-z0-9+/=_\-%]+$/g, '');
    if (!rawPayload) return null;
    if (rawPayload.includes('%')) {
      try {
        rawPayload = decodeURIComponent(rawPayload);
      } catch {
        // ignore invalid percent sequences
      }
    }
    let stdB64 = rawPayload.replace(/-/g, '+').replace(/_/g, '/');
    const mod = stdB64.length % 4;
    if (mod === 2) stdB64 += '==';
    else if (mod === 3) stdB64 += '=';
    else if (mod === 1) return null;

    const bin = atob(stdB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      o?: string;
      r?: string;
      f?: string;
      t?: string;
      p?: string;
    };
    if (!parsed.o || !parsed.r || !parsed.t || !parsed.p) return null;
    return {
      owner: parsed.o.trim(),
      repo: parsed.r.trim(),
      path: (parsed.f || 'vault.enc').trim(),
      token: parsed.t.trim(),
      passphrase: parsed.p.trim(),
    };
  } catch {
    return null;
  }
}

export function decodeVaultPairCode(
  code: string
): Pick<VaultSyncConfig, 'owner' | 'repo' | 'path' | 'token' | 'passphrase'> | null {
  // Strip zero-width & soft-hyphen characters often injected by chat/notes apps
  const cleaned = code.replace(/[\u200B-\u200F\u2028\u2029\uFEFF\u00AD]/g, '').trim();
  if (!cleaned) return null;

  const candidates: string[] = [];
  // 1. Single continuous token right after JADE-SYNC: (ignores trailing notes/text)
  const singleMatch = cleaned.match(/JADE\s*[-–—]\s*SYNC\s*:\s*([A-Za-z0-9+/=_\-%]+)/i);
  if (singleMatch) candidates.push(singleMatch[1]);

  // 2. Multiline wrapped token after JADE-SYNC: (handles email line-wrapping)
  const multiMatch = cleaned.match(/JADE\s*[-–—]\s*SYNC\s*:\s*([A-Za-z0-9+/=_\-%\s]+)/i);
  if (multiMatch) candidates.push(multiMatch[1]);

  // 3. Raw base64 without prefix
  candidates.push(cleaned);

  for (const cand of candidates) {
    const decoded = tryDecodeBase64Pair(cand);
    if (decoded) return decoded;
  }
  return null;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function contentsUrl(cfg: VaultSyncConfig): string {
  const owner = encodeURIComponent(cfg.owner.trim());
  const repo = encodeURIComponent(cfg.repo.trim());
  const path = cfg.path
    .trim()
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  return `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
}

export async function testGithubVaultConnection(
  cfg: VaultSyncConfig
): Promise<{ isPrivate: boolean; hasVaultFile: boolean; fullName: string }> {
  const owner = encodeURIComponent(cfg.owner.trim());
  const repo = encodeURIComponent(cfg.repo.trim());
  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: githubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (repoRes.status === 401) {
    throw new Error('GitHub token is invalid or expired. Check your token and try again.');
  }
  if (repoRes.status === 404) {
    throw new Error(
      `Repo "${cfg.owner}/${cfg.repo}" not found or token lacks access to it.`
    );
  }
  if (!repoRes.ok) {
    throw new Error(`GitHub connection failed (${repoRes.status}).`);
  }

  const repoJson = (await repoRes.json()) as { private?: boolean; full_name?: string };

  const fileRes = await fetch(contentsUrl(cfg), {
    headers: githubHeaders(cfg.token),
    cache: 'no-store',
  });

  return {
    isPrivate: Boolean(repoJson.private),
    hasVaultFile: fileRes.ok,
    fullName: repoJson.full_name || `${cfg.owner}/${cfg.repo}`,
  };
}

interface RemoteVaultFile {
  sha: string;
  envelope: EncryptedVaultEnvelope;
}

async function fetchRemoteVault(cfg: VaultSyncConfig): Promise<RemoteVaultFile | null> {
  const res = await fetch(contentsUrl(cfg), {
    headers: githubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 404) return null;
  if (res.status === 401) {
    throw new Error('GitHub token expired or unauthorized.');
  }
  if (!res.ok) {
    throw new Error(`Failed reading private vault (${res.status}).`);
  }

  const json = (await res.json()) as { sha?: string; content?: string; download_url?: string };
  if (!json.sha) {
    throw new Error('Unexpected GitHub response (missing file SHA).');
  }

  let rawText = '';
  if (json.content) {
    rawText = base64ToUtf8(json.content);
  } else if (json.download_url) {
    const dlRes = await fetch(json.download_url, {
      headers: githubHeaders(cfg.token),
      cache: 'no-store',
    });
    if (!dlRes.ok) throw new Error('Could not download vault payload.');
    rawText = await dlRes.text();
  }

  const parsed = JSON.parse(rawText);
  if (!isEncryptedVaultEnvelope(parsed)) {
    throw new Error('Remote vault.enc is not a valid encrypted Jade vault.');
  }

  return { sha: json.sha, envelope: parsed };
}

async function pushRemoteVault(
  cfg: VaultSyncConfig,
  data: AppData,
  existingSha?: string
): Promise<{ sha: string; hash: string; syncedAt: string }> {
  const envelope = await encryptVault(data, cfg.passphrase, cfg.deviceName);
  const contentB64 = utf8ToBase64(JSON.stringify(envelope, null, 2));

  const body: Record<string, string> = {
    message: 'sync',
    content: contentB64,
  };
  if (existingSha) {
    body.sha = existingSha;
  }

  const res = await fetch(contentsUrl(cfg), {
    method: 'PUT',
    headers: {
      ...githubHeaders(cfg.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 409) {
    const err = new Error('CONFLICT');
    err.name = 'VaultConflictError';
    throw err;
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      'Token lacks write access to this repo. Grant Contents: Read and Write permission.'
    );
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Vault push failed (${res.status}): ${text.slice(0, 120)}`);
  }

  const json = (await res.json()) as { content?: { sha?: string } };
  const newSha = json.content?.sha || existingSha || '';
  return { sha: newSha, hash: envelope.hash, syncedAt: envelope.updatedAt };
}

/**
 * Performs encrypted two-way smart sync, pull, or push against private GitHub repo.
 * Uses SHA-256 content hash + GitHub blob SHA to avoid unnecessary commits and prevent data loss.
 */
export async function runVaultSync(
  cfg: VaultSyncConfig,
  localData: AppData,
  mode: 'smart' | 'push' | 'pull' = 'smart',
  attempt = 0
): Promise<VaultSyncResult> {
  if (!isVaultSyncConfigured(cfg)) {
    throw new Error('Configure your GitHub token and encryption passphrase first.');
  }

  const localHash = await computeLedgerHash(localData);
  const remote = await fetchRemoteVault(cfg);

  // Explicit Pull
  if (mode === 'pull') {
    if (!remote) {
      throw new Error('No encrypted vault found on GitHub yet. Push from your first phone first.');
    }
    const { data: remoteData, hash: remoteHash } = await decryptVault(
      remote.envelope,
      cfg.passphrase
    );
    const updatedData = applyDeviceLocalSettings(localData, remoteData);
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: new Date().toISOString(),
      lastSyncedSha: remote.sha,
      lastSyncedHash: remoteHash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'pulled',
      data: updatedData,
      config: nextCfg,
      message: 'Pulled latest encrypted vault ✓',
    };
  }

  // Explicit Push
  if (mode === 'push') {
    if (localData.isSampleData && remote) {
      throw new Error('This device only has demo data. Use Pull or Smart Sync instead.');
    }
    try {
      const pushed = await pushRemoteVault(cfg, localData, remote?.sha);
      const nextCfg: VaultSyncConfig = {
        ...cfg,
        lastSyncedAt: pushed.syncedAt,
        lastSyncedSha: pushed.sha,
        lastSyncedHash: pushed.hash,
      };
      saveVaultSyncConfig(nextCfg);
      return {
        action: 'pushed',
        config: nextCfg,
        message: 'Encrypted & pushed to private GitHub vault ✓',
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'VaultConflictError' && attempt < 1) {
        return runVaultSync(cfg, localData, 'push', attempt + 1);
      }
      throw err;
    }
  }

  // SMART TWO-WAY SYNC
  // Case 1: Nothing on GitHub yet -> initialize vault with local data
  if (!remote) {
    if (localData.isSampleData && localData.members.length > 0) {
      throw new Error('Demo data is loaded. Clear demo data or load your real ledger before first push.');
    }
    const pushed = await pushRemoteVault(cfg, localData);
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: pushed.syncedAt,
      lastSyncedSha: pushed.sha,
      lastSyncedHash: pushed.hash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'pushed',
      config: nextCfg,
      message: 'Created encrypted private vault on GitHub ✓',
    };
  }

  // Case 2: Remote hash matches local hash -> already 100% in sync!
  if (remote.envelope.hash === localHash) {
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: new Date().toISOString(),
      lastSyncedSha: remote.sha,
      lastSyncedHash: localHash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'up_to_date',
      config: nextCfg,
      message: 'Already up to date ✓',
    };
  }

  const remoteChanged = !cfg.lastSyncedSha || remote.sha !== cfg.lastSyncedSha;
  const localChanged = !cfg.lastSyncedHash || localHash !== cfg.lastSyncedHash;

  // Case 3: Local is still demo data -> pull real cloud vault cleanly
  if (localData.isSampleData) {
    const { data: remoteData, hash: remoteHash } = await decryptVault(
      remote.envelope,
      cfg.passphrase
    );
    const updatedData = applyDeviceLocalSettings(localData, remoteData);
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: new Date().toISOString(),
      lastSyncedSha: remote.sha,
      lastSyncedHash: remoteHash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'pulled',
      data: updatedData,
      config: nextCfg,
      message: `Synced from ${remote.envelope.device || 'cloud vault'} ✓`,
    };
  }

  // Case 4: Only local changed -> push local
  if (localChanged && !remoteChanged) {
    try {
      const pushed = await pushRemoteVault(cfg, localData, remote.sha);
      const nextCfg: VaultSyncConfig = {
        ...cfg,
        lastSyncedAt: pushed.syncedAt,
        lastSyncedSha: pushed.sha,
        lastSyncedHash: pushed.hash,
      };
      saveVaultSyncConfig(nextCfg);
      return {
        action: 'pushed',
        config: nextCfg,
        message: 'Synced local changes to private vault ✓',
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'VaultConflictError' && attempt < 1) {
        return runVaultSync(cfg, localData, 'smart', attempt + 1);
      }
      throw err;
    }
  }

  // Case 5: Only remote changed -> pull remote cleanly
  if (remoteChanged && !localChanged) {
    const { data: remoteData, hash: remoteHash } = await decryptVault(
      remote.envelope,
      cfg.passphrase
    );
    const updatedData = applyDeviceLocalSettings(localData, remoteData);
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: new Date().toISOString(),
      lastSyncedSha: remote.sha,
      lastSyncedHash: remoteHash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'pulled',
      data: updatedData,
      config: nextCfg,
      message: `Updated from ${remote.envelope.device || 'other device'} ✓`,
    };
  }

  // Case 6: Both phones changed (or first sync on a second phone with local data) -> Smart Merge!
  const { data: remoteData } = await decryptVault(remote.envelope, cfg.passphrase);
  const { merged, summary } = smartMergeAppData(localData, remoteData);
  const mergedHash = await computeLedgerHash(merged);

  // If merged equals remote, no need to push
  if (mergedHash === remote.envelope.hash) {
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: new Date().toISOString(),
      lastSyncedSha: remote.sha,
      lastSyncedHash: mergedHash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'pulled',
      data: merged,
      config: nextCfg,
      message: `Synced (${formatMergeSummary(summary)}) ✓`,
    };
  }

  try {
    const pushed = await pushRemoteVault(cfg, merged, remote.sha);
    const nextCfg: VaultSyncConfig = {
      ...cfg,
      lastSyncedAt: pushed.syncedAt,
      lastSyncedSha: pushed.sha,
      lastSyncedHash: pushed.hash,
    };
    saveVaultSyncConfig(nextCfg);
    return {
      action: 'merged',
      data: merged,
      config: nextCfg,
      message: `Merged & synced (${formatMergeSummary(summary)}) ✓`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'VaultConflictError' && attempt < 1) {
      return runVaultSync(cfg, merged, 'smart', attempt + 1);
    }
    throw err;
  }
}

export interface VaultBackupRevision {
  commitSha: string;
  shortSha: string;
  date: string;
  message: string;
}

/**
 * Fetches recent commit history for the encrypted vault file in the private GitHub repo.
 * Every automatic sync creates a commit, so GitHub automatically acts as versioned cloud backups.
 */
export async function fetchVaultHistory(
  cfg: VaultSyncConfig,
  limit = 15
): Promise<VaultBackupRevision[]> {
  if (!isVaultSyncConfigured(cfg)) {
    throw new Error('Connect Cloud Sync first to view backup history.');
  }
  const owner = encodeURIComponent(cfg.owner.trim());
  const repo = encodeURIComponent(cfg.repo.trim());
  const filePath = encodeURIComponent(cfg.path.trim() || 'vault.enc');
  const url = `https://api.github.com/repos/${owner}/${repo}/commits?path=${filePath}&per_page=${Math.max(1, Math.min(30, limit))}`;

  const res = await fetch(url, {
    headers: githubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 401) {
    throw new Error('GitHub token expired or unauthorized.');
  }
  if (res.status === 404 || res.status === 409) {
    return [];
  }
  if (!res.ok) {
    throw new Error(`Could not load backup history (${res.status}).`);
  }

  const commits = (await res.json()) as Array<{
    sha?: string;
    commit?: {
      message?: string;
      author?: { date?: string };
      committer?: { date?: string };
    };
  }>;

  return commits
    .filter((c): c is typeof c & { sha: string } => Boolean(c.sha))
    .map((c) => ({
      commitSha: c.sha,
      shortSha: c.sha.slice(0, 7),
      date: c.commit?.committer?.date || c.commit?.author?.date || '',
      message: (c.commit?.message || 'sync').split('\n')[0],
    }));
}

/**
 * Downloads and decrypts a historical encrypted vault snapshot at a specific GitHub commit SHA.
 */
export async function fetchVaultSnapshotAtCommit(
  cfg: VaultSyncConfig,
  commitSha: string,
  localData: AppData
): Promise<{ data: AppData; device?: string; updatedAt?: string }> {
  if (!isVaultSyncConfigured(cfg)) {
    throw new Error('Cloud Sync is not configured.');
  }
  const url = `${contentsUrl(cfg)}?ref=${encodeURIComponent(commitSha)}`;
  const res = await fetch(url, {
    headers: githubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 401) {
    throw new Error('GitHub token expired or unauthorized.');
  }
  if (!res.ok) {
    throw new Error(`Could not load backup snapshot (${res.status}).`);
  }

  const json = (await res.json()) as { content?: string; download_url?: string };
  let rawText = '';
  if (json.content) {
    rawText = base64ToUtf8(json.content);
  } else if (json.download_url) {
    const dlRes = await fetch(json.download_url, {
      headers: githubHeaders(cfg.token),
      cache: 'no-store',
    });
    if (!dlRes.ok) throw new Error('Could not download backup snapshot.');
    rawText = await dlRes.text();
  }

  const parsed = JSON.parse(rawText);
  if (!isEncryptedVaultEnvelope(parsed)) {
    throw new Error('This snapshot is not a valid encrypted Jade vault.');
  }

  const { data: remoteData } = await decryptVault(parsed, cfg.passphrase);
  const restoredData = applyDeviceLocalSettings(localData, remoteData);
  return {
    data: restoredData,
    device: parsed.device,
    updatedAt: parsed.updatedAt,
  };
}
