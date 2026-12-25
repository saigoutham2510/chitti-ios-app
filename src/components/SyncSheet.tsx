import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderSync,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Unlink,
  Upload,
} from 'lucide-react';
import type { AppData } from '../types';
import { BottomSheet } from './BottomSheet';
import {
  clearVaultSyncConfig,
  decodeVaultPairCode,
  encodeVaultPairCode,
  fetchVaultHistory,
  fetchVaultSnapshotAtCommit,
  isVaultSyncConfigured,
  saveVaultSyncConfig,
  testGithubVaultConnection,
  type VaultBackupRevision,
  type VaultSyncConfig,
} from '../utils/githubSync';
import {
  decryptVault,
  encryptVault,
  isEncryptedVaultEnvelope,
} from '../utils/vaultCrypto';
import { formatMergeSummary, smartMergeAppData } from '../utils/smartMerge';
import {
  exportEncryptedVaultFile,
  exportJsonBackup,
  normalizeToV2,
} from '../utils/storage';

interface SyncSheetProps {
  open: boolean;
  onClose: () => void;
  data: AppData;
  syncConfig: VaultSyncConfig;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'dirty' | 'error';
  syncError: string | null;
  onUpdateSyncConfig: (cfg: VaultSyncConfig) => void;
  onTriggerSync: (mode: 'smart' | 'push' | 'pull', overrideCfg?: VaultSyncConfig) => Promise<void>;
  onApplyMergedData: (next: AppData, toastMsg: string) => void;
  onRestoreCloudBackup: (restored: AppData, toastMsg: string) => Promise<void>;
  onMarkBackupSaved: () => void;
  onShowToast: (msg: string) => void;
}

export const SyncSheet: React.FC<SyncSheetProps> = ({
  open,
  onClose,
  data,
  syncConfig,
  syncStatus,
  syncError,
  onUpdateSyncConfig,
  onTriggerSync,
  onApplyMergedData,
  onRestoreCloudBackup,
  onMarkBackupSaved,
  onShowToast,
}) => {
  const configured = isVaultSyncConfigured(syncConfig);
  const [editingSetup, setEditingSetup] = useState(!configured);
  const [owner, setOwner] = useState(syncConfig.owner);
  const [repo, setRepo] = useState(syncConfig.repo);
  const [token, setToken] = useState(syncConfig.token);
  const [passphrase, setPassphrase] = useState(syncConfig.passphrase);
  const [deviceName, setDeviceName] = useState(syncConfig.deviceName);
  const [showToken, setShowToken] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [showTokenGuide, setShowTokenGuide] = useState(false);
  const [showPairPaste, setShowPairPaste] = useState(false);
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [revealedPairCode, setRevealedPairCode] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [fileBusy, setFileBusy] = useState(false);

  // Recent Cloud Backups (auto-versioned GitHub commits)
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<VaultBackupRevision[]>([]);
  const [previewLoadingSha, setPreviewLoadingSha] = useState<string | null>(null);
  const [previewBackup, setPreviewBackup] = useState<{
    commitSha: string;
    shortSha: string;
    dateLabel: string;
    data: AppData;
    device?: string;
  } | null>(null);
  const [restoringSha, setRestoringSha] = useState<string | null>(null);

  const mergeFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setOwner(syncConfig.owner);
    setRepo(syncConfig.repo);
    setToken(syncConfig.token);
    setPassphrase(syncConfig.passphrase);
    setDeviceName(syncConfig.deviceName);
    setEditingSetup(!isVaultSyncConfigured(syncConfig));
    setLocalError(null);
    setShowPairPaste(false);
    setPairCodeInput('');
    setRevealedPairCode(null);
    setShowHistory(false);
    setHistoryError(null);
    setPreviewBackup(null);
    setPreviewLoadingSha(null);
    setRestoringSha(null);
  }, [open, syncConfig]);

  const isBusy = syncStatus === 'syncing' || testing || Boolean(restoringSha);

  const loadBackupHistory = async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const list = await fetchVaultHistory(syncConfig, 15);
      setRevisions(list);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not load cloud backups.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleToggleHistory = () => {
    const nextOpen = !showHistory;
    setShowHistory(nextOpen);
    setPreviewBackup(null);
    if (nextOpen && revisions.length === 0 && !historyLoading) {
      void loadBackupHistory();
    }
  };

  const formatRevisionDate = (iso: string): string => {
    if (!iso) return 'Unknown time';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const handlePreviewRevision = async (rev: VaultBackupRevision) => {
    if (previewBackup?.commitSha === rev.commitSha) {
      setPreviewBackup(null);
      return;
    }
    setPreviewLoadingSha(rev.commitSha);
    setHistoryError(null);
    try {
      const snap = await fetchVaultSnapshotAtCommit(syncConfig, rev.commitSha, data);
      setPreviewBackup({
        commitSha: rev.commitSha,
        shortSha: rev.shortSha,
        dateLabel: formatRevisionDate(snap.updatedAt || rev.date),
        data: snap.data,
        device: snap.device,
      });
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Could not decrypt this backup snapshot.'
      );
    } finally {
      setPreviewLoadingSha(null);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!previewBackup) return;
    setRestoringSha(previewBackup.commitSha);
    setHistoryError(null);
    try {
      await onRestoreCloudBackup(
        previewBackup.data,
        `Restored backup from ${previewBackup.dateLabel} ✓`
      );
      setPreviewBackup(null);
      void loadBackupHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoringSha(null);
    }
  };

  const handleApplyPairCode = () => {
    const raw = pairCodeInput.trim();
    // If user pasted their GitHub token instead of the JADE-SYNC setup key, move it cleanly into GitHub Token
    if (/^(github_pat_|ghp_|gho_)/i.test(raw)) {
      setToken(raw);
      setShowPairPaste(false);
      setPairCodeInput('');
      setLocalError(null);
      onShowToast('Moved GitHub token into GitHub Token below — enter your passphrase & tap Save ✓');
      return;
    }

    const decoded = decodeVaultPairCode(raw);
    if (!decoded) {
      setLocalError(
        'Could not read Setup Key. Tap "Copy Key for 2nd Phone" on your connected device and paste the full JADE-SYNC:... text (or paste your github_pat_ token directly in GitHub Token below).'
      );
      return;
    }
    setOwner(decoded.owner);
    setRepo(decoded.repo);
    setToken(decoded.token);
    setPassphrase(decoded.passphrase);
    setShowPairPaste(false);
    setPairCodeInput('');
    setLocalError(null);
    onShowToast('Setup key applied — tap Save & Connect Vault below ✓');
  };

  const handleCopyPairCode = async () => {
    const code = encodeVaultPairCode(syncConfig);
    setRevealedPairCode(code);
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    onShowToast(
      copied
        ? 'Copied 2nd-phone setup key! Paste it in Jade on your other device.'
        : 'Key shown below — tap inside the box to select & copy it.'
    );
  };

  const handleConnectAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanOwner = owner.trim();
    const cleanRepo = repo.trim();
    const cleanToken = token.trim();
    const cleanPass = passphrase.trim();
    const cleanDevice = deviceName.trim() || syncConfig.deviceName || 'Device';

    if (!cleanOwner || !cleanRepo) {
      setLocalError('Enter your GitHub username and private vault repo name.');
      return;
    }
    if (!cleanToken) {
      setLocalError('Paste your fine-grained GitHub token.');
      return;
    }
    if (cleanPass.length < 4) {
      setLocalError('Choose an encryption passphrase (at least 4 characters).');
      return;
    }

    const nextCfg: VaultSyncConfig = {
      ...syncConfig,
      owner: cleanOwner,
      repo: cleanRepo,
      path: syncConfig.path || 'vault.enc',
      token: cleanToken,
      passphrase: cleanPass,
      deviceName: cleanDevice,
      autoSync: syncConfig.autoSync,
    };

    setTesting(true);
    try {
      const check = await testGithubVaultConnection(nextCfg);
      if (!check.isPrivate) {
        const proceed = window.confirm(
          `Warning: ${check.fullName} is currently PUBLIC. Your data is still AES-256 encrypted, but a private repo is strongly recommended. Continue anyway?`
        );
        if (!proceed) {
          setTesting(false);
          return;
        }
      }

      saveVaultSyncConfig(nextCfg);
      onUpdateSyncConfig(nextCfg);
      setEditingSetup(false);
      setTesting(false);

      // Immediately perform Smart Sync
      await onTriggerSync('smart', nextCfg);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not connect to GitHub vault.');
      setTesting(false);
    }
  };

  const handleToggleAutoSync = (enabled: boolean) => {
    const nextCfg: VaultSyncConfig = { ...syncConfig, autoSync: enabled };
    saveVaultSyncConfig(nextCfg);
    onUpdateSyncConfig(nextCfg);
    onShowToast(enabled ? 'Auto-sync enabled ✓' : 'Auto-sync paused (manual sync still works)');
  };

  const handleDisconnect = () => {
    if (
      !window.confirm(
        'Disconnect GitHub Vault Sync on this device? Your local ledger and private GitHub file will NOT be deleted.'
      )
    ) {
      return;
    }
    const cleared = clearVaultSyncConfig();
    onUpdateSyncConfig(cleared);
    setEditingSetup(true);
    onShowToast('Disconnected cloud sync on this device');
  };

  const handleMergeFromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileBusy(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        let incoming: AppData | null = null;

        if (isEncryptedVaultEnvelope(parsed)) {
          let pass = syncConfig.passphrase.trim();
          if (!pass) {
            pass = window.prompt('Enter your Jade encryption passphrase to unlock this file:') || '';
          }
          if (!pass.trim()) {
            setFileBusy(false);
            return;
          }
          try {
            const dec = await decryptVault(parsed, pass);
            incoming = dec.data;
          } catch {
            const retryPass = window.prompt(
              'Passphrase did not match. Enter the passphrase used to encrypt this file:'
            );
            if (!retryPass) {
              setFileBusy(false);
              return;
            }
            const dec = await decryptVault(parsed, retryPass);
            incoming = dec.data;
          }
        } else {
          incoming = normalizeToV2(parsed);
        }

        if (!incoming) {
          throw new Error('File is not a valid Jade backup or encrypted vault.');
        }

        const { merged, summary } = smartMergeAppData(data, incoming);
        onApplyMergedData(merged, `iCloud/Files synced (${formatMergeSummary(summary)}) ✓`);
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Could not read selected file.');
      } finally {
        setFileBusy(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportEncryptedFile = async () => {
    let pass = syncConfig.passphrase.trim();
    if (pass.length < 4) {
      pass =
        window.prompt('Choose a passphrase (min 4 chars) to encrypt this iCloud/Files backup:') || '';
    }
    if (pass.trim().length < 4) {
      if (pass) onShowToast('Passphrase must be at least 4 characters.');
      return;
    }
    setFileBusy(true);
    try {
      const envelope = await encryptVault(data, pass, syncConfig.deviceName);
      const res = await exportEncryptedVaultFile(JSON.stringify(envelope, null, 2));
      if (res === 'cancelled') return;
      onMarkBackupSaved();
      onShowToast(
        res === 'shared'
          ? 'Saved encrypted Jade-Vault.enc.json to iCloud / Files ✓'
          : 'Downloaded encrypted Jade-Vault.enc.json ✓'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Encryption failed');
    } finally {
      setFileBusy(false);
    }
  };

  const lastSyncedLabel = syncConfig.lastSyncedAt
    ? new Date(syncConfig.lastSyncedAt).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  return (
    <BottomSheet open={open} onClose={onClose} title="Sync Across Devices">
      <div className="list-stack" style={{ gap: 14 }}>
        {/* SECTION 1: Encrypted Private GitHub Vault */}
        <section
          className="card list-stack"
          style={{
            gap: 11,
            borderColor: configured
              ? 'rgba(14, 77, 58, 0.28)'
              : 'var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'var(--brand-primary-soft)',
                  color: 'var(--brand-primary-text)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={18} />
              </span>
              <div>
                <p className="row-title" style={{ fontSize: 14.5 }}>
                  Private Encrypted Cloud Vault
                </p>
                <p className="row-meta" style={{ fontSize: 11.5 }}>
                  AES-256 encrypted • SHA-256 verified
                </p>
              </div>
            </div>
            <span
              className={`badge ${
                configured
                  ? syncStatus === 'error'
                    ? 'badge-pending'
                    : syncStatus === 'dirty'
                    ? 'badge-partial'
                    : 'badge-paid'
                  : 'badge-upcoming'
              }`}
            >
              {configured
                ? syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'dirty'
                  ? 'Pending'
                  : syncStatus === 'error'
                  ? 'Error'
                  : 'Connected'
                : 'Not Set Up'}
            </span>
          </div>

          {(localError || syncError) && (
            <div
              className="card"
              style={{
                background: 'var(--status-pending-bg)',
                borderColor: 'rgba(220, 38, 38, 0.3)',
                padding: '9px 11px',
                fontSize: 12.5,
                color: 'var(--status-pending)',
              }}
            >
              {localError || syncError}
            </div>
          )}

          {configured && !editingSetup ? (
            <>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 10,
                  padding: '9px 11px',
                  fontSize: 12,
                  color: 'var(--ink-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={13} color="var(--brand-primary-text)" />
                  <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {syncConfig.owner}/{syncConfig.repo}
                  </span>
                  <span>• {syncConfig.path}</span>
                </div>
                <div className="num">
                  {lastSyncedLabel ? `Last synced: ${lastSyncedLabel}` : 'Not synced yet'}
                  {syncConfig.lastSyncedHash
                    ? ` • #${syncConfig.lastSyncedHash.slice(0, 7)}`
                    : ''}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={isBusy}
                onClick={() => {
                  setLocalError(null);
                  void onTriggerSync('smart');
                }}
              >
                <RefreshCw size={16} className={syncStatus === 'syncing' ? 'spin-icon' : ''} />
                {syncStatus === 'syncing' ? 'Syncing Encrypted Vault…' : 'Sync Now (Smart Merge)'}
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={isBusy}
                  onClick={() => {
                    setLocalError(null);
                    void onTriggerSync('pull');
                  }}
                >
                  <CloudDownload size={14} />
                  Pull from Cloud
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={isBusy}
                  onClick={() => {
                    setLocalError(null);
                    void onTriggerSync('push');
                  }}
                >
                  <CloudUpload size={14} />
                  Push to Cloud
                </button>
              </div>

              {/* Auto-Sync Toggle */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingTop: 4,
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <p className="row-title" style={{ fontSize: 13.5 }}>
                    Auto-Sync in Background
                  </p>
                  <p className="row-meta" style={{ fontSize: 11.5 }}>
                    Pulls on open &amp; pushes changes automatically
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={syncConfig.autoSync}
                  className={`btn btn-sm ${syncConfig.autoSync ? 'btn-primary' : 'btn-outline'}`}
                  style={{ minWidth: 58 }}
                  onClick={() => handleToggleAutoSync(!syncConfig.autoSync)}
                >
                  {syncConfig.autoSync ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Pair Second Phone */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingTop: 6,
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleCopyPairCode()}
                >
                  <Copy size={14} />
                  Copy Key for 2nd Phone
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setEditingSetup(true)}
                >
                  <KeyRound size={14} />
                  Edit
                </button>
              </div>

              {revealedPairCode && (
                <div
                  className="list-stack"
                  style={{
                    gap: 6,
                    padding: 10,
                    borderRadius: 11,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="field-label" style={{ margin: 0 }}>
                      Your Private 2nd-Phone Setup Key
                    </span>
                    <button
                      type="button"
                      className="section-action"
                      style={{ fontSize: 11.5 }}
                      onClick={() => setRevealedPairCode(null)}
                    >
                      Hide
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={3}
                    className="field-input"
                    value={revealedPairCode}
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                    style={{
                      fontSize: 11.5,
                      fontFamily: 'monospace',
                      wordBreak: 'break-all',
                    }}
                  />
                  <p className="helper-text" style={{ margin: 0 }}>
                    Keep this private. Send the full text above to your phone and paste it under “Paste Setup Key”.
                  </p>
                </div>
              )}

              {/* Recent Cloud Backups (Auto-saved GitHub Version History) */}
              <div
                style={{
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  onClick={handleToggleHistory}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    width: '100%',
                    padding: '6px 2px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <History size={16} color="var(--brand-primary-text)" style={{ flexShrink: 0 }} />
                    <div>
                      <p className="row-title" style={{ fontSize: 13.5 }}>
                        Recent Cloud Backups
                      </p>
                      <p className="row-meta" style={{ fontSize: 11.5 }}>
                        Auto-saved on every sync • Restore any past version
                      </p>
                    </div>
                  </div>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--brand-primary-text)',
                      flexShrink: 0,
                    }}
                  >
                    {showHistory ? 'Hide' : 'View'}
                    {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </button>

                {showHistory && (
                  <div
                    className="list-stack"
                    style={{
                      gap: 7,
                      background: 'var(--bg-subtle)',
                      borderRadius: 12,
                      padding: 9,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                        {historyLoading
                          ? 'Loading cloud backups…'
                          : `${revisions.length} recent encrypted snapshot${revisions.length === 1 ? '' : 's'}`}
                      </span>
                      <button
                        type="button"
                        className="section-action"
                        style={{ fontSize: 11.5 }}
                        disabled={historyLoading}
                        onClick={() => void loadBackupHistory()}
                      >
                        <RefreshCw size={12} className={historyLoading ? 'spin-icon' : ''} />
                        Refresh
                      </button>
                    </div>

                    {historyError && (
                      <p style={{ fontSize: 12, color: 'var(--status-pending)', margin: 0 }}>
                        {historyError}
                      </p>
                    )}

                    {!historyLoading && revisions.length === 0 && !historyError && (
                      <p className="helper-text" style={{ margin: 0 }}>
                        No cloud backup history yet. Tap Sync Now to create your first snapshot.
                      </p>
                    )}

                    {revisions.length > 0 && (
                      <div
                        className="list-stack"
                        style={{ gap: 6, maxHeight: 240, overflowY: 'auto' }}
                      >
                        {revisions.map((rev, idx) => {
                          const isCurrent = idx === 0;
                          const isPreviewOpen = previewBackup?.commitSha === rev.commitSha;
                          const isLoadingThis = previewLoadingSha === rev.commitSha;
                          const isRestoringThis = restoringSha === rev.commitSha;
                          return (
                            <div
                              key={rev.commitSha}
                              style={{
                                background: 'var(--bg-surface)',
                                borderRadius: 10,
                                border: isPreviewOpen
                                  ? '1px solid var(--brand-primary)'
                                  : '1px solid var(--border-subtle)',
                                padding: '8px 10px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 7,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <span
                                      className="num"
                                      style={{
                                        fontSize: 12.8,
                                        fontWeight: 700,
                                        color: 'var(--ink-primary)',
                                      }}
                                    >
                                      {formatRevisionDate(rev.date)}
                                    </span>
                                    {isCurrent && (
                                      <span
                                        className="badge badge-paid"
                                        style={{ fontSize: 10, padding: '1px 6px' }}
                                      >
                                        Latest
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className="num"
                                    style={{ fontSize: 11, color: 'var(--ink-muted)' }}
                                  >
                                    #{rev.shortSha}
                                  </span>
                                </div>

                                {!isCurrent && (
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${isPreviewOpen ? 'btn-secondary' : 'btn-outline'}`}
                                    style={{ minHeight: 28, padding: '0 10px', fontSize: 11.8 }}
                                    disabled={isBusy || isLoadingThis}
                                    onClick={() => void handlePreviewRevision(rev)}
                                  >
                                    <RotateCcw size={12} />
                                    {isLoadingThis
                                      ? 'Reading…'
                                      : isPreviewOpen
                                      ? 'Cancel'
                                      : 'Restore'}
                                  </button>
                                )}
                              </div>

                              {isPreviewOpen && previewBackup && (
                                <div
                                  style={{
                                    background: 'var(--brand-primary-soft)',
                                    borderRadius: 9,
                                    padding: '8px 10px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 7,
                                  }}
                                >
                                  <p
                                    className="num"
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 600,
                                      color: 'var(--brand-primary-text)',
                                      margin: 0,
                                    }}
                                  >
                                    {previewBackup.data.members.length} people •{' '}
                                    {previewBackup.data.chits.length} chits •{' '}
                                    {previewBackup.data.loans.length} interest
                                    {previewBackup.device ? ` • via ${previewBackup.device}` : ''}
                                  </p>
                                  <p className="helper-text" style={{ margin: 0, fontSize: 11.2 }}>
                                    Restoring replaces your current ledger with this snapshot and syncs it to your other devices. Your current version stays saved in this list too.
                                  </p>
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      style={{ flex: 1, minHeight: 32, fontSize: 12 }}
                                      disabled={isRestoringThis}
                                      onClick={() => void handleConfirmRestoreBackup()}
                                    >
                                      <RotateCcw size={13} />
                                      {isRestoringThis ? 'Restoring…' : 'Confirm Restore'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-sm"
                                      style={{ minHeight: 32, fontSize: 12, background: 'var(--bg-surface)' }}
                                      disabled={isRestoringThis}
                                      onClick={() => setPreviewBackup(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleConnectAndSync} className="list-stack" style={{ gap: 10 }}>
              <p className="helper-text">
                Your data is <strong>AES-256 encrypted on this phone</strong> before uploading as a scrambled <code>vault.enc</code> file to your private GitHub repo — zero names or ₹ amounts are ever readable on GitHub.
              </p>

              {/* Quick 2nd Phone Paste Toggle */}
              {!showPairPaste ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-full"
                  onClick={() => setShowPairPaste(true)}
                >
                  <Smartphone size={14} />
                  Setting up a 2nd phone? Paste Setup Key
                </button>
              ) : (
                <div
                  className="list-stack"
                  style={{
                    gap: 8,
                    padding: 10,
                    borderRadius: 12,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <label className="field-label" htmlFor="pair-code-input">
                    Paste Setup Key from your 1st phone
                  </label>
                  <textarea
                    id="pair-code-input"
                    className="field-input"
                    rows={2}
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value)}
                    placeholder="JADE-SYNC:..."
                    style={{ fontSize: 12, fontFamily: 'monospace' }}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={handleApplyPairCode}
                    >
                      <ClipboardPaste size={14} />
                      Apply Key
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setShowPairPaste(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Token Creation Guide */}
              <div
                style={{
                  borderRadius: 10,
                  background: 'var(--brand-primary-soft)',
                  padding: '9px 11px',
                  fontSize: 12,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    className="section-action"
                    style={{ fontSize: 12, fontWeight: 700 }}
                    onClick={() => setShowTokenGuide((v) => !v)}
                  >
                    {showTokenGuide ? 'Hide token steps' : 'How to get a 1-repo GitHub token (30 sec)'}
                  </button>
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--brand-primary-text)',
                      textDecoration: 'none',
                    }}
                  >
                    Open GitHub <ExternalLink size={12} />
                  </a>
                </div>
                {showTokenGuide && (
                  <ol
                    style={{
                      margin: '8px 0 0',
                      paddingLeft: 18,
                      color: 'var(--ink-primary)',
                      lineHeight: 1.5,
                    }}
                  >
                    <li>
                      Tap <strong>Open GitHub</strong> above and sign in.
                    </li>
                    <li>
                      Set <strong>Repository access → Only select repositories → {repo || 'jade-vault'}</strong>.
                    </li>
                    <li>
                      Under <strong>Permissions → Repository permissions → Contents</strong>, pick <strong>Read and write</strong>, then click <strong>Generate token</strong> and paste below.
                    </li>
                  </ol>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="vault-owner">
                    GitHub Owner
                  </label>
                  <input
                    id="vault-owner"
                    className="field-input"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="saigoutham2510"
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="vault-repo">
                    Private Repo
                  </label>
                  <input
                    id="vault-repo"
                    className="field-input"
                    value={repo}
                    onChange={(e) => setRepo(e.target.value)}
                    placeholder="jade-vault"
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="vault-token">
                  GitHub Token (stays only on your phone)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="vault-token"
                    type={showToken ? 'text' : 'password'}
                    className="field-input"
                    style={{ paddingRight: 40 }}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="github_pat_..."
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                  <button
                    type="button"
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    onClick={() => setShowToken((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--ink-muted)',
                      padding: 4,
                      cursor: 'pointer',
                    }}
                  >
                    {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="vault-passphrase">
                  Secret Encryption Passphrase (use same on all phones)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="vault-passphrase"
                    type={showPass ? 'text' : 'password'}
                    className="field-input"
                    style={{ paddingRight: 40 }}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Choose a secret passphrase"
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                    onClick={() => setShowPass((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--ink-muted)',
                      padding: 4,
                      cursor: 'pointer',
                    }}
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="vault-device">
                  This Device Name
                </label>
                <input
                  id="vault-device"
                  className="field-input"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="My iPhone"
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={isBusy}
                >
                  <Cloud size={16} />
                  {testing
                    ? 'Verifying…'
                    : syncStatus === 'syncing'
                    ? 'Syncing…'
                    : 'Connect & Sync'}
                </button>
                {configured && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setEditingSetup(false)}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {configured && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm btn-full"
                  onClick={handleDisconnect}
                >
                  <Unlink size={14} />
                  Disconnect Cloud Sync on This Device
                </button>
              )}
            </form>
          )}
        </section>

        {/* SECTION 2: One-Tap iCloud Drive / Files Smart Sync */}
        <section className="card list-stack" style={{ gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--brand-gold-soft)',
                color: 'var(--brand-gold-ink-strong)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FolderSync size={18} />
            </span>
            <div>
              <p className="row-title" style={{ fontSize: 14.5 }}>
                iCloud Drive / Files Smart Sync
              </p>
              <p className="row-meta" style={{ fontSize: 11.5 }}>
                Save or smart-merge without losing local edits
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={fileBusy}
              onClick={async () => {
                setFileBusy(true);
                try {
                  const res = await exportJsonBackup(data);
                  if (res === 'cancelled') return;
                  onMarkBackupSaved();
                  onShowToast(
                    res === 'overwritten'
                      ? 'Updated Jade-Backup.json in place ✓'
                      : res === 'shared'
                      ? 'Saved to iCloud / Files ✓'
                      : 'Jade-Backup.json downloaded ✓'
                  );
                } finally {
                  setFileBusy(false);
                }
              }}
            >
              <Download size={14} />
              Save to iCloud
            </button>

            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={fileBusy}
              onClick={() => mergeFileRef.current?.click()}
            >
              <Upload size={14} />
              Merge from File
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm btn-full"
            disabled={fileBusy}
            onClick={() => void handleExportEncryptedFile()}
          >
            <Lock size={14} />
            Save Discrete Encrypted File (.enc.json)
          </button>

          <p className="helper-text" style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <CheckCircle2 size={14} color="var(--brand-primary-text)" style={{ marginTop: 2, flexShrink: 0 }} />
            <span>
              <strong>Merge from File</strong> reads either <code>Jade-Backup.json</code> or encrypted{' '}
              <code>Jade-Vault.enc.json</code> from iCloud Drive and safely combines payments from both devices.
            </span>
          </p>

          <input
            ref={mergeFileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleMergeFromFile}
          />
        </section>
      </div>
    </BottomSheet>
  );
};
