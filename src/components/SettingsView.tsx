import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Lock,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppData, AppSettings } from '../types';
import {
  createEmptyData,
  createSampleData,
  exportJsonBackup,
  pullDataFromGist,
  pushDataToGist,
} from '../utils/storage';

interface SettingsViewProps {
  data: AppData;
  onUpdateSettings: (settings: AppSettings) => void;
  onReplaceAllData: (next: AppData) => void;
  onShowToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateSettings,
  onReplaceAllData,
  onShowToast,
}) => {
  const [orgName, setOrgName] = useState(data.settings.organizerName);
  const [orgPhone, setOrgPhone] = useState(data.settings.organizerPhone);
  const [orgUpi, setOrgUpi] = useState(data.settings.organizerUpi);

  const [pinEnabled, setPinEnabled] = useState(data.settings.passcodeEnabled);
  const [pinCode, setPinCode] = useState(data.settings.passcode || '1234');

  const [gistToken, setGistToken] = useState(data.settings.gistToken ?? '');
  const [gistId, setGistId] = useState(data.settings.gistId ?? '');
  const [syncing, setSyncing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...data.settings,
      organizerName: orgName.trim() || 'My Chitti',
      organizerPhone: orgPhone.trim(),
      organizerUpi: orgUpi.trim(),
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
        const parsed = JSON.parse(String(reader.result)) as AppData;
        if (!Array.isArray(parsed.members) || !Array.isArray(parsed.groups)) {
          throw new Error('Invalid backup');
        }
        onReplaceAllData({
          ...parsed,
          loans: Array.isArray(parsed.loans) ? parsed.loans : [],
          settings: {
            ...data.settings,
            ...parsed.settings,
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

      {/* Install on iPhone Guide */}
      <section className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.16)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          <Smartphone size={18} color="var(--brand-primary)" />
          <p className="row-title" style={{ color: 'var(--brand-primary)' }}>
            Install on your iPhone Home Screen
          </p>
        </div>
        <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ink-secondary)', display: 'grid', gap: 4 }}>
          <li>Open this page in <strong>Safari</strong> on your iPhone.</li>
          <li>Tap the <strong>Share</strong> icon (square with arrow) at the bottom.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
        </ol>
      </section>

      {/* Organizer Profile & Passcode */}
      <form onSubmit={handleSaveProfile} className="card list-stack" style={{ gap: 12 }}>
        <p className="row-title">Organizer Profile (Used in WhatsApp Messages)</p>
        <div className="field-group">
          <label className="field-label" htmlFor="set-name">Organizer / Chit Name</label>
          <input
            id="set-name"
            className="field-input"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="e.g., Goutham Chits"
          />
        </div>
        <div className="field-row-2">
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
          <div className="field-group">
            <label className="field-label" htmlFor="set-upi">Your UPI ID</label>
            <input
              id="set-upi"
              className="field-input"
              value={orgUpi}
              onChange={(e) => setOrgUpi(e.target.value)}
              placeholder="yourname@okaxis"
            />
          </div>
        </div>

        <div className="divider" />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={16} color="var(--brand-primary)" />
            <div>
              <p className="row-title" style={{ fontSize: 14 }}>4-Digit iPhone App Lock</p>
              <p className="helper-text">Require PIN when opening Organizer mode</p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={pinEnabled}
            onChange={(e) => setPinEnabled(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: 'var(--brand-primary)' }}
          />
        </div>

        {pinEnabled && (
          <div className="field-group">
            <label className="field-label" htmlFor="set-pin">4-Digit Passcode</label>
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
        )}

        <button type="submit" className="btn btn-primary btn-full">
          Save Profile & Security
        </button>
      </form>

      {/* Local iCloud / Files Backup */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <p className="row-title">iCloud Drive / Device Backup</p>
        <p className="helper-text">
          Export a full JSON snapshot to your iPhone Files / iCloud Drive, or restore it on a new phone anytime.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ flex: 1 }}
            onClick={() => {
              exportJsonBackup(data);
              onShowToast('Backup JSON downloaded');
            }}
          >
            <Download size={16} />
            Export Backup
          </button>
          <button
            type="button"
            className="btn btn-secondary"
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
          <Cloud size={18} color="var(--brand-primary)" />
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
              if (window.confirm('Load demo ₹1L & ₹5L chit batches? This replaces current data.')) {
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
              if (window.confirm('Clear all chit groups and members to start fresh?')) {
                onReplaceAllData({
                  ...createEmptyData(),
                  settings: data.settings,
                });
                onShowToast('Cleared all data — ready for your chits!');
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
