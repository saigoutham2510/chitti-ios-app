import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Lock,
  Moon,
  RotateCcw,
  ScanFace,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppData, AppSettings, ThemeMode } from '../types';
import {
  clearBiometricCredential,
  hasRegisteredBiometric,
  isBiometricSupported,
  registerBiometricUnlock,
} from '../utils/biometrics';
import {
  createEmptyData,
  createSampleData,
  exportJsonBackup,
  getLinkedBackupFileName,
  normalizeToV2,
  pullDataFromGist,
  pushDataToGist,
  supportsDirectFileOverwrite,
} from '../utils/storage';

interface SettingsViewProps {
  data: AppData;
  onUpdateSettings: (settings: AppSettings) => void;
  onReplaceAllData: (next: AppData) => void;
  onLockNow: () => void;
  onShowToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateSettings,
  onReplaceAllData,
  onLockNow,
  onShowToast,
}) => {
  const [orgName, setOrgName] = useState(data.settings.organizerName);
  const [orgPhone, setOrgPhone] = useState(data.settings.organizerPhone);

  const [pinEnabled, setPinEnabled] = useState(data.settings.passcodeEnabled);
  const [pinCode, setPinCode] = useState(data.settings.passcode || '1234');
  const [bioSupported, setBioSupported] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(() => hasRegisteredBiometric());
  const [bioBusy, setBioBusy] = useState(false);

  const [gistToken, setGistToken] = useState(data.settings.gistToken ?? '');
  const [gistId, setGistId] = useState(data.settings.gistId ?? '');
  const [syncing, setSyncing] = useState(false);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const directOverwriteSupported = supportsDirectFileOverwrite();

  useEffect(() => {
    if (!directOverwriteSupported) return;
    void getLinkedBackupFileName().then(setLinkedFileName);
  }, [directOverwriteSupported]);

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((ok) => {
      if (active) setBioSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const themeMode: ThemeMode = data.settings.themeMode ?? 'system';

  const handleSelectTheme = (nextMode: ThemeMode) => {
    onUpdateSettings({
      ...data.settings,
      themeMode: nextMode,
    });
    const label =
      nextMode === 'system'
        ? 'Auto (follows iPhone)'
        : nextMode === 'dark'
        ? 'Dark mode'
        : 'Light mode';
    onShowToast(`Theme: ${label}`);
  };

  const handleToggleLock = (enabled: boolean) => {
    setPinEnabled(enabled);
    const validPin = /^\d{4}$/.test(pinCode) ? pinCode : '1234';
    if (!enabled) {
      clearBiometricCredential();
      setBioRegistered(false);
    }
    onUpdateSettings({
      ...data.settings,
      passcodeEnabled: enabled,
      passcode: validPin,
      biometricEnabled: enabled ? Boolean(data.settings.biometricEnabled && bioRegistered) : false,
    });
    onShowToast(enabled ? `App Lock enabled (PIN ${validPin}) ✓` : 'App Lock disabled');
  };

  const handleSavePinOnly = () => {
    if (!/^\d{4}$/.test(pinCode)) {
      onShowToast('Enter a 4-digit numeric PIN');
      return;
    }
    onUpdateSettings({
      ...data.settings,
      passcodeEnabled: true,
      passcode: pinCode,
    });
    setPinEnabled(true);
    onShowToast('4-digit PIN saved ✓');
  };

  const handleEnableFaceId = async () => {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      const ok = await registerBiometricUnlock(orgName.trim() || 'Jade');
      if (!ok) {
        onShowToast('Face ID setup cancelled.');
        return;
      }
      const validPin = /^\d{4}$/.test(pinCode) ? pinCode : '1234';
      setPinEnabled(true);
      setBioRegistered(true);
      onUpdateSettings({
        ...data.settings,
        passcodeEnabled: true,
        passcode: validPin,
        biometricEnabled: true,
      });
      onShowToast('Face ID / Touch ID enabled ✓');
    } catch (err) {
      onShowToast(
        err instanceof Error && err.message
          ? err.message
          : 'Face ID setup cancelled or unsupported on this device.'
      );
    } finally {
      setBioBusy(false);
    }
  };

  const handleDisableFaceId = () => {
    clearBiometricCredential();
    setBioRegistered(false);
    onUpdateSettings({
      ...data.settings,
      biometricEnabled: false,
    });
    onShowToast('Face ID disabled (PIN still active)');
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...data.settings,
      organizerName: orgName.trim() || 'Jade',
      organizerPhone: orgPhone.trim(),
      organizerUpi: '',
      passcodeEnabled: pinEnabled,
      passcode: /^\d{4}$/.test(pinCode) ? pinCode : '1234',
      gistToken: gistToken.trim() || undefined,
      gistId: gistId.trim() || undefined,
    });
    onShowToast('Settings saved');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const normalized = normalizeToV2(JSON.parse(String(reader.result)));
        if (!normalized) {
          throw new Error('Invalid backup');
        }
        onReplaceAllData({
          ...normalized,
          settings: {
            ...data.settings,
            ...normalized.settings,
            gistToken: data.settings.gistToken,
          },
        });
        onShowToast('Backup restored successfully!');
      } catch {
        onShowToast('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePushCloud = async () => {
    if (!gistToken.trim()) {
      onShowToast('Paste a GitHub Personal Access Token (gist scope) first.');
      return;
    }
    setSyncing(true);
    try {
      const res = await pushDataToGist(data, gistToken, gistId.trim() || undefined);
      setGistId(res.gistId);
      onUpdateSettings({
        ...data.settings,
        gistToken: gistToken.trim(),
        gistId: res.gistId,
        lastSyncedAt: res.syncedAt,
        lastBackupAt: res.syncedAt,
      });
      onShowToast('Backed up to your private GitHub Cloud Gist!');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Cloud backup failed');
    } finally {
      setSyncing(false);
    }
  };

  const handlePullCloud = async () => {
    if (!gistToken.trim() || !gistId.trim()) {
      onShowToast('Enter both GitHub Token and Gist ID to restore.');
      return;
    }
    setSyncing(true);
    try {
      const restored = await pullDataFromGist(gistToken, gistId);
      onReplaceAllData({
        ...restored,
        settings: {
          ...restored.settings,
          gistToken: gistToken.trim(),
          gistId: gistId.trim(),
          lastSyncedAt: new Date().toISOString(),
        },
      });
      onShowToast('Restored latest data from GitHub Cloud!');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Cloud restore failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="list-stack" style={{ gap: 16 }}>
      <h1 className="section-title" style={{ fontSize: 19 }}>
        Settings & Backup
      </h1>

      {/* App Lock (Face ID & 4-Digit PIN) */}
      <section className="card list-stack" style={{ gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: pinEnabled ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
                color: pinEnabled ? 'var(--status-paid)' : 'var(--ink-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Lock size={17} />
            </span>
            <div>
              <p className="row-title" style={{ fontSize: 15 }}>
                App Lock (Face ID & PIN)
              </p>
              <p className="helper-text">
                Keep Jade private — locks automatically when you leave
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="Enable App Lock"
            checked={pinEnabled}
            onChange={(e) => handleToggleLock(e.target.checked)}
            style={{ width: 22, height: 22, accentColor: 'var(--brand-primary)', flexShrink: 0 }}
          />
        </div>

        {/* Face ID / Touch ID Setup — always visible for 1-tap setup */}
        <div
          style={{
            background: 'var(--bg-subtle)',
            borderRadius: 12,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
            <ScanFace size={18} color="var(--brand-primary-text)" style={{ flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <p className="row-title" style={{ fontSize: 13.5 }}>
                Face ID / Touch ID
                {data.settings.biometricEnabled && bioRegistered && (
                  <span className="badge badge-paid">
                    <CheckCircle2 size={11} /> Active
                  </span>
                )}
              </p>
              <p className="helper-text">
                {data.settings.biometricEnabled && bioRegistered
                  ? 'Tap Face ID on lock screen to unlock instantly'
                  : bioSupported
                  ? 'Tap Enable to unlock Jade with your iPhone Face ID'
                  : 'Tap to register Face ID (iPhone Safari / Home Screen)'}
              </p>
            </div>
          </div>
          {data.settings.biometricEnabled && bioRegistered ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleDisableFaceId}
            >
              Turn Off
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={bioBusy}
              onClick={() => {
                void handleEnableFaceId();
              }}
            >
              <ScanFace size={14} />
              {bioBusy ? 'Setting up...' : 'Enable Face ID'}
            </button>
          )}
        </div>

        {/* 4-Digit PIN Setup */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div className="field-group" style={{ flex: 1 }}>
            <label className="field-label" htmlFor="set-pin">
              4-Digit PIN {pinEnabled ? '(Active)' : '(Optional Backup)'}
            </label>
            <input
              id="set-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              className="field-input num"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="4 digits"
            />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ minHeight: 42, padding: '0 14px' }}
            onClick={handleSavePinOnly}
          >
            Save PIN
          </button>
        </div>

        {pinEnabled && (
          <button
            type="button"
            className="btn btn-outline btn-full btn-sm"
            onClick={onLockNow}
          >
            <Lock size={14} />
            Lock Jade Now (Test Unlock)
          </button>
        )}
      </section>

      {/* Appearance (Auto / Light / Dark) */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <div>
          <p className="row-title">Appearance</p>
          <p className="helper-text">
            Automatically matches your iPhone&apos;s Dark or Light mode, or pick one manually.
          </p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="App theme">
          {(
            [
              ['system', 'Auto', Smartphone],
              ['light', 'Light', Sun],
              ['dark', 'Dark', Moon],
            ] as const
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={themeMode === mode}
              className={`segmented-btn ${themeMode === mode ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              onClick={() => handleSelectTheme(mode)}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Default Quick-Pay Mode (UPI / Cash / Bank) */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <div>
          <p className="row-title">Default Quick-Pay Mode</p>
          <p className="helper-text">
            Payment mode saved when you tap the 1-tap ✓ Paid shortcut.
          </p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Default quick-pay mode">
          {(['UPI', 'Cash', 'Bank'] as const).map((m) => {
            const current = data.settings.defaultPaymentMode ?? 'UPI';
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={current === m}
                className={`segmented-btn ${current === m ? 'active' : ''}`}
                onClick={() => {
                  onUpdateSettings({
                    ...data.settings,
                    defaultPaymentMode: m,
                  });
                  onShowToast(`Quick-pay default set to ${m} ✓`);
                }}
              >
                {m}
              </button>
            );
          })}
        </div>
      </section>

      {/* Install on iPhone Guide */}
      <section className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(45, 185, 132, 0.24)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          <Smartphone size={18} color="var(--brand-primary-text)" />
          <p className="row-title" style={{ color: 'var(--brand-primary-text)' }}>
            Install on your iPhone Home Screen
          </p>
        </div>
        <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-secondary)', display: 'grid', gap: 4 }}>
          <li>Open this page in <strong>Safari</strong> on your iPhone.</li>
          <li>Tap the <strong>Share</strong> icon (square with arrow) at the bottom.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
        </ol>
      </section>

      {/* Organizer Profile */}
      <form onSubmit={handleSaveProfile} className="card list-stack" style={{ gap: 12 }}>
        <p className="row-title">App Profile</p>
        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="set-name">App Header Name</label>
            <input
              id="set-name"
              className="field-input"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g., Jade"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-phone">Your Phone</label>
            <input
              id="set-phone"
              type="tel"
              className="field-input"
              value={orgPhone}
              onChange={(e) => setOrgPhone(e.target.value)}
              placeholder="10-digit mobile"
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-full">
          Save Profile
        </button>
      </form>

      {/* Local iCloud / Files Backup */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <p className="row-title">iCloud Drive / Files Backup</p>
        <p className="helper-text">
          {directOverwriteSupported ? (
            <>
              Pick <code>Jade-Backup.json</code> once — every save after that updates the{' '}
              <strong>exact same file in place</strong> with no duplicates.
            </>
          ) : (
            <>
              Tap <strong>Save to iCloud</strong> → choose <strong>Save to Files → Replace</strong> to keep one up-to-date <code>Jade-Backup.json</code> file on your iPhone &amp; iCloud Drive.
            </>
          )}
        </p>
        {data.settings.lastBackupAt && (
          <p className="helper-text">
            Last backed up: {new Date(data.settings.lastBackupAt).toLocaleString('en-IN')}
          </p>
        )}
        {directOverwriteSupported && linkedFileName && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p className="helper-text" style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>
              Linked file: <code>{linkedFileName}</code>
            </p>
            <button
              type="button"
              className="section-action"
              style={{ fontSize: 12 }}
              onClick={async () => {
                const res = await exportJsonBackup(data, { forcePicker: true });
                if (res === 'cancelled') return;
                const name = await getLinkedBackupFileName();
                setLinkedFileName(name);
                onUpdateSettings({
                  ...data.settings,
                  lastBackupAt: new Date().toISOString(),
                });
                onShowToast(
                  res === 'overwritten'
                    ? `Saved to ${name || 'Jade-Backup.json'} ✓`
                    : 'Jade-Backup.json downloaded ✓'
                );
              }}
            >
              Change file
            </button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={async () => {
              const res = await exportJsonBackup(data);
              if (res === 'cancelled') return;
              let savedName = linkedFileName;
              if (res === 'overwritten') {
                savedName = await getLinkedBackupFileName();
                setLinkedFileName(savedName);
              }
              onUpdateSettings({
                ...data.settings,
                lastBackupAt: new Date().toISOString(),
              });
              onShowToast(
                res === 'overwritten'
                  ? `Updated ${savedName || 'Jade-Backup.json'} in place ✓`
                  : res === 'shared'
                  ? 'Saved to iCloud / Files ✓'
                  : 'Jade-Backup.json downloaded ✓'
              );
            }}
          >
            <Download size={16} />
            {directOverwriteSupported
              ? linkedFileName
                ? 'Update Backup'
                : 'Save Backup File'
              : 'Save to iCloud'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ flex: 1 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            Restore File
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
        </div>
      </section>

      {/* Private GitHub Gist Cloud Sync */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cloud size={18} color="var(--brand-primary-text)" />
          <p className="row-title">Cloud Sync Across Devices (Private GitHub Gist)</p>
        </div>
        <p className="helper-text">
          Sync your books across iPhone, iPad, and laptop using a private GitHub Gist. Create a fine-grained or classic GitHub token with <code>gist</code> scope.
        </p>
        <div className="field-group">
          <label className="field-label" htmlFor="gist-token">GitHub Personal Access Token</label>
          <input
            id="gist-token"
            type="password"
            className="field-input"
            value={gistToken}
            onChange={(e) => setGistToken(e.target.value)}
            placeholder="ghp_..."
          />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="gist-id">Backup Gist ID (Auto-filled on first push)</label>
          <input
            id="gist-id"
            className="field-input"
            value={gistId}
            onChange={(e) => setGistId(e.target.value)}
            placeholder="Leave blank on first backup"
          />
        </div>
        {data.settings.lastSyncedAt && (
          <p className="helper-text">
            Last synced: {new Date(data.settings.lastSyncedAt).toLocaleString('en-IN')}
          </p>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={syncing}
            onClick={handlePushCloud}
          >
            <CloudUpload size={16} />
            {syncing ? 'Syncing...' : 'Backup Now'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ flex: 1 }}
            disabled={syncing}
            onClick={handlePullCloud}
          >
            <CloudDownload size={16} />
            Pull Latest
          </button>
        </div>
      </section>

      {/* Data Reset */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <p className="row-title">Data Management</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={() => {
              if (window.confirm('Load demo people, chits & interest entries? This replaces current data.')) {
                onReplaceAllData(createSampleData());
                onShowToast('Demo data loaded');
              }
            }}
          >
            <RotateCcw size={15} />
            Load Demo
          </button>
          <button
            type="button"
            className="btn btn-danger"
            style={{ flex: 1 }}
            onClick={() => {
              if (window.confirm('Clear all people, chits, and interest entries to start fresh?')) {
                onReplaceAllData({
                  ...createEmptyData(),
                  settings: data.settings,
                });
                onShowToast('Cleared all data — ready to start fresh!');
              }
            }}
          >
            <Trash2 size={15} />
            Start Fresh
          </button>
        </div>
      </section>
    </div>
  );
};
