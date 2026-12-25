import type { AppData, Member, MoneyLoan, PaymentEntry, PersonChit } from '../types';
import {
  FIXED_25_DURATION,
  getChitDisplayName,
  getChitDueForMonth,
  getChitPaidForMonth,
  getChitPayoutMonthLabel,
  getFixedDefaultMonthly,
  getMonthPayout,
  isFixedChit,
  isFixedChitValue,
} from './chitMath';

const STORAGE_KEY = 'chitti_ios_app_data_v2';
const LEGACY_STORAGE_KEY = 'chitti_ios_app_data_v1';

export function createEmptyData(): AppData {
  return {
    version: 2,
    isSampleData: false,
    members: [],
    chits: [],
    loans: [],
    settings: {
      organizerName: 'Jade',
      organizerPhone: '',
      organizerUpi: '',
      passcodeEnabled: false,
      passcode: '1234',
    },
  };
}

function buildPaidMonths(
  upToMonth: number,
  liftMonth: number | null,
  base: number,
  extra: number,
  startYear: number,
  startMonthNum: number,
  mode: 'UPI' | 'Cash' | 'Bank' = 'UPI'
): Record<number, PaymentEntry[]> {
  const payments: Record<number, PaymentEntry[]> = {};
  for (let m = 1; m <= upToMonth; m++) {
    const due = liftMonth != null && m > liftMonth ? base + extra : base;
    const d = new Date(startYear, startMonthNum - 1 + (m - 1), 6);
    const iso = d.toISOString().slice(0, 10);
    payments[m] = [
      {
        id: `p_${m}_${Math.random().toString(36).slice(2, 6)}`,
        amount: due,
        date: iso,
        mode,
      },
    ];
  }
  return payments;
}

export function createSampleData(): AppData {
  const now = new Date().toISOString();
  const members: Member[] = [
    { id: 'm_1', name: 'Suresh Babu', phone: '9848033445', notes: 'Has 2 chits + interest loan', createdAt: now },
    { id: 'm_2', name: 'Ramesh Reddy', phone: '9848011223', createdAt: now },
    { id: 'm_3', name: 'Lakshmi Devi', phone: '9848022334', createdAt: now },
    { id: 'm_4', name: 'Kiran Kumar', phone: '9848055667', createdAt: now },
    { id: 'm_5', name: 'Padma Rao', phone: '9848044556', createdAt: now },
    { id: 'm_6', name: 'Venkat Naidu', phone: '9848066778', createdAt: now },
  ];

  // Person-centric chits — no batches!
  const chits: PersonChit[] = [
    // Suresh Babu: 2 chits (₹1L lifted in M3 + ₹5L active in M2)
    {
      id: 'c_1',
      memberId: 'm_1',
      presetKey: '1L',
      chitValue: 100000,
      durationMonths: 20,
      baseInstallment: 5000,
      postLiftExtra: 1000,
      month1Payout: 95000,
      monthlyIncrement: 1000,
      startMonth: '2026-08',
      dueDay: 10,
      currentMonth: 5,
      liftMonth: 3,
      payoutDisbursed: true,
      payoutDate: '2026-10-12',
      payoutMode: 'Bank',
      suretyNote: 'Signed cheque + pro-note',
      status: 'active',
      payments: buildPaidMonths(4, 3, 5000, 1000, 2026, 8, 'UPI'), // Month 5 (₹6,000) pending!
      createdAt: now,
    },
    {
      id: 'c_2',
      memberId: 'm_1',
      presetKey: '5L',
      chitValue: 500000,
      durationMonths: 20,
      baseInstallment: 25000,
      postLiftExtra: 5000,
      month1Payout: 475000,
      monthlyIncrement: 5000,
      startMonth: '2026-11',
      dueDay: 10,
      currentMonth: 2,
      liftMonth: null,
      payoutDisbursed: false,
      status: 'active',
      payments: buildPaidMonths(1, null, 25000, 5000, 2026, 11, 'Bank'), // Month 2 (₹25,000) pending!
      createdAt: now,
    },
    // Ramesh Reddy: ₹1L chit lifted M1, fully paid up to M5
    {
      id: 'c_3',
      memberId: 'm_2',
      presetKey: '1L',
      chitValue: 100000,
      durationMonths: 20,
      baseInstallment: 5000,
      postLiftExtra: 1000,
      month1Payout: 95000,
      monthlyIncrement: 1000,
      startMonth: '2026-08',
      dueDay: 10,
      currentMonth: 5,
      liftMonth: 1,
      payoutDisbursed: true,
      payoutDate: '2026-08-12',
      payoutMode: 'Bank',
      suretyNote: 'Signed PDC #44102',
      status: 'active',
      payments: buildPaidMonths(5, 1, 5000, 1000, 2026, 8, 'UPI'),
      createdAt: now,
    },
    // Lakshmi Devi: ₹2L chit, M4 active, paid up
    {
      id: 'c_4',
      memberId: 'm_3',
      presetKey: '2L',
      chitValue: 200000,
      durationMonths: 20,
      baseInstallment: 10000,
      postLiftExtra: 2000,
      month1Payout: 190000,
      monthlyIncrement: 2000,
      startMonth: '2026-09',
      dueDay: 10,
      currentMonth: 4,
      liftMonth: null,
      payoutDisbursed: false,
      status: 'active',
      payments: buildPaidMonths(4, null, 10000, 2000, 2026, 9, 'Cash'),
      createdAt: now,
    },
    // Kiran Kumar: ₹1L chit, M5 partial (₹2,500 paid of ₹5,000)
    {
      id: 'c_5',
      memberId: 'm_4',
      presetKey: '1L',
      chitValue: 100000,
      durationMonths: 20,
      baseInstallment: 5000,
      postLiftExtra: 1000,
      month1Payout: 95000,
      monthlyIncrement: 1000,
      startMonth: '2026-08',
      dueDay: 10,
      currentMonth: 5,
      liftMonth: null,
      payoutDisbursed: false,
      status: 'active',
      payments: {
        ...buildPaidMonths(4, null, 5000, 1000, 2026, 8, 'UPI'),
        5: [{ id: 'pk_5', amount: 2500, date: '2026-12-09', mode: 'UPI', note: 'First half paid' }],
      },
      createdAt: now,
    },
    // Padma Rao: ₹2L chit lifted in M2, M4 overdue + M5 due
    {
      id: 'c_6',
      memberId: 'm_5',
      presetKey: '2L',
      chitValue: 200000,
      durationMonths: 20,
      baseInstallment: 10000,
      postLiftExtra: 2000,
      month1Payout: 190000,
      monthlyIncrement: 2000,
      startMonth: '2026-08',
      dueDay: 10,
      currentMonth: 5,
      liftMonth: 2,
      payoutDisbursed: true,
      payoutDate: '2026-09-12',
      payoutMode: 'Bank',
      suretyNote: 'Pro-note collected',
      status: 'active',
      payments: buildPaidMonths(3, 2, 10000, 2000, 2026, 8, 'Cash'), // M4 & M5 (₹12k each) pending
      createdAt: now,
    },
    // Venkat Naidu: ₹10L chit, M2 active, paid up
    {
      id: 'c_7',
      memberId: 'm_6',
      presetKey: '10L',
      chitValue: 1000000,
      durationMonths: 20,
      baseInstallment: 50000,
      postLiftExtra: 10000,
      month1Payout: 950000,
      monthlyIncrement: 10000,
      startMonth: '2026-11',
      dueDay: 10,
      currentMonth: 2,
      liftMonth: null,
      payoutDisbursed: false,
      status: 'active',
      payments: buildPaidMonths(2, null, 50000, 10000, 2026, 11, 'Bank'),
      createdAt: now,
    },
  ];

  const loans: MoneyLoan[] = [
    {
      id: 'loan_1',
      borrowerName: 'Suresh Babu',
      borrowerPhone: '9848033445',
      memberId: 'm_1',
      principal: 100000,
      ratePercent: 2,
      rateUnit: 'monthly',
      calcType: 'simple',
      startDate: '2026-08-23',
      dueDate: '2027-02-23',
      status: 'active',
      suretyNote: 'Pro-note signed (₹1L @ ₹2 interest)',
      payments: [
        { id: 'lp_1', amount: 2000, date: '2026-09-23', kind: 'interest', mode: 'UPI', note: 'Month 1' },
        { id: 'lp_2', amount: 2000, date: '2026-10-23', kind: 'interest', mode: 'UPI', note: 'Month 2' },
        { id: 'lp_3', amount: 2000, date: '2026-11-23', kind: 'interest', mode: 'Cash', note: 'Month 3' },
      ],
      createdAt: now,
    },
    {
      id: 'loan_2',
      borrowerName: 'Nagaraju Garu',
      borrowerPhone: '9849123456',
      principal: 250000,
      ratePercent: 1.5,
      rateUnit: 'monthly',
      calcType: 'simple',
      startDate: '2026-09-23',
      status: 'active',
      suretyNote: 'Signed cheque + witness',
      payments: [
        { id: 'lp_4', amount: 50000, date: '2026-11-23', kind: 'principal', mode: 'Bank', note: 'Part principal returned' },
        { id: 'lp_5', amount: 7500, date: '2026-11-23', kind: 'interest', mode: 'UPI', note: '2 months interest' },
      ],
      createdAt: now,
    },
  ];

  return {
    version: 2,
    isSampleData: true,
    members,
    chits,
    loans,
    settings: {
      organizerName: 'Jade',
      organizerPhone: '',
      organizerUpi: '',
      passcodeEnabled: false,
      passcode: '1234',
    },
  };
}

export const FIXED_ONLY_CHIT_VALUE = 300000;
export const FIXED_ONLY_DURATION = FIXED_25_DURATION;

/** Fixed (25 months) is valid for ₹3,00,000 (₹15,750/mo) and ₹6,00,000 (₹32,000/mo) chits */
export function isFixedThreeLakhChit(chit: { chitValue: number; durationMonths: number }): boolean {
  return isFixedChit(chit);
}

/**
 * Enforces the domain rule: 25-month Fixed is exclusively for ₹3,00,000 and ₹6,00,000 chits.
 * Any other chit saved with 25 months is automatically converted to 20-month Regular
 * with standard base (chitValue / 20) and post-lift extra (1% of chitValue).
 */
export function normalizeChitRecord(c: PersonChit): PersonChit {
  const rawVal = Math.max(0, Math.round(Number(c.chitValue) || 0));
  const rawDur = Math.max(2, Math.min(60, Math.round(Number(c.durationMonths) || 20)));
  const isValidFixed = rawDur === FIXED_ONLY_DURATION && isFixedChitValue(rawVal);
  const wasInvalidFixed = rawDur === FIXED_ONLY_DURATION && !isValidFixed;
  const dur = wasInvalidFixed ? 20 : rawDur;
  const cur = Math.max(1, Math.min(dur, c.currentMonth || 1));
  const lift = c.liftMonth != null ? Math.min(dur, c.liftMonth) : null;

  const cleanPayments: Record<number, PaymentEntry[]> = {};
  if (c.payments && typeof c.payments === 'object') {
    for (const [k, v] of Object.entries(c.payments)) {
      const mNum = Number(k);
      if (mNum >= 1 && mNum <= dur && Array.isArray(v)) {
        cleanPayments[mNum] = v;
      }
    }
  }

  const rawBase = Math.max(0, Math.round(Number(c.baseInstallment) || 0));
  const baseInstallment = wasInvalidFixed
    ? rawVal > 0
      ? Math.round(rawVal / 20)
      : rawBase
    : isValidFixed && rawBase <= 0
    ? getFixedDefaultMonthly(rawVal)
    : rawBase;

  const normalizedExtra = isValidFixed
    ? 0
    : wasInvalidFixed || (dur === 20 && (!c.postLiftExtra || c.postLiftExtra <= 0))
    ? Math.round(rawVal * 0.01)
    : Math.max(0, Math.round(Number(c.postLiftExtra) || 0));

  const month1Payout =
    c.month1Payout > 0
      ? Math.round(c.month1Payout)
      : isValidFixed
      ? rawVal
      : Math.round(rawVal * 0.95);
  const monthlyIncrement =
    c.monthlyIncrement > 0 ? Math.round(c.monthlyIncrement) : Math.round(rawVal * 0.01);

  return {
    ...c,
    chitValue: rawVal,
    durationMonths: dur,
    currentMonth: cur,
    liftMonth: lift,
    baseInstallment,
    postLiftExtra: normalizedExtra,
    month1Payout,
    monthlyIncrement,
    payments: cleanPayments,
  };
}

/** Migrate legacy v1 (batch/groups) backup to v2 (by-person chits) seamlessly */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeToV2(parsed: any): AppData | null {
  if (!parsed || !Array.isArray(parsed.members)) return null;

  const rawName = parsed.settings?.organizerName;
  const cleanName =
    !rawName || rawName === 'Goutham Chits' || rawName === 'Chitti'
      ? 'Jade'
      : rawName;

  const rawTheme = parsed.settings?.themeMode;
  const themeMode =
    rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system'
      ? rawTheme
      : 'system';

  const rawPayMode = parsed.settings?.defaultPaymentMode;
  const defaultPaymentMode =
    rawPayMode === 'Cash' || rawPayMode === 'Bank' || rawPayMode === 'UPI'
      ? rawPayMode
      : 'UPI';

  const rawBanks = Array.isArray(parsed.settings?.bankAccounts)
    ? parsed.settings.bankAccounts
        .filter((b: unknown): b is string => typeof b === 'string' && b.trim().length > 0)
        .map((b: string) => b.trim())
    : [];
  const mergedBanks: string[] = [];
  const seenBanks = new Set<string>();
  for (const name of [
    ...(rawBanks.length > 0 ? rawBanks : ['Axis', 'ICICI', 'SBI', 'SBI Joint Account', 'IDBI Dolly']),
  ]) {
    const key = name.toLowerCase();
    if (!seenBanks.has(key)) {
      seenBanks.add(key);
      mergedBanks.push(name);
    }
  }

  const baseSettings = {
    organizerName: cleanName,
    organizerPhone: parsed.settings?.organizerPhone ?? '',
    organizerUpi: '',
    passcodeEnabled: Boolean(parsed.settings?.passcodeEnabled),
    passcode: parsed.settings?.passcode || '1234',
    biometricEnabled: Boolean(parsed.settings?.biometricEnabled),
    defaultPaymentMode,
    bankAccounts: mergedBanks,
    themeMode,
    gistToken: parsed.settings?.gistToken,
    gistId: parsed.settings?.gistId,
    lastSyncedAt: parsed.settings?.lastSyncedAt,
    lastBackupAt: parsed.settings?.lastBackupAt,
  };

  // Already v2 — enforce ₹3L-only Fixed (25m) rule and normalize any non-₹3L 25m chit to 20m Regular
  if (Array.isArray(parsed.chits)) {
    const normalizedChits: PersonChit[] = parsed.chits.map((c: PersonChit) =>
      normalizeChitRecord(c)
    );
    return {
      version: 2,
      isSampleData: Boolean(parsed.isSampleData),
      members: parsed.members,
      chits: normalizedChits,
      loans: Array.isArray(parsed.loans) ? parsed.loans : [],
      extraPayouts: Array.isArray(parsed.extraPayouts) ? parsed.extraPayouts : [],
      settings: baseSettings,
    };
  }

  // Legacy v1 with groups -> convert each slot into a PersonChit
  if (Array.isArray(parsed.groups)) {
    if (parsed.isSampleData) {
      return createSampleData();
    }
    const chits: PersonChit[] = [];
    for (const g of parsed.groups) {
      if (!Array.isArray(g.slots)) continue;
      for (const s of g.slots) {
        const dur = Math.max(2, Math.min(60, Math.round(Number(g.durationMonths) || 20)));
        const payments: Record<number, PaymentEntry[]> = {};
        for (let m = 1; m <= dur; m++) {
          const list = g.payments?.[`${s.id}:${m}`];
          if (Array.isArray(list) && list.length > 0) {
            payments[m] = list;
          }
        }
        chits.push(
          normalizeChitRecord({
            id: `${g.id}_${s.id}`,
            memberId: s.memberId,
            label: g.name,
            presetKey: g.presetKey || 'custom',
            chitValue: g.chitValue,
            durationMonths: dur,
            baseInstallment: g.baseInstallment,
            postLiftExtra: g.postLiftExtra,
            month1Payout: g.month1Payout,
            monthlyIncrement: g.monthlyIncrement,
            customPayouts: g.customPayouts,
            startMonth: g.startMonth,
            dueDay: g.dueDay || 10,
            currentMonth: Math.max(1, Math.min(dur, g.currentMonth || 1)),
            liftMonth: s.liftMonth != null ? Math.min(dur, s.liftMonth) : null,
            payoutDisbursed: Boolean(s.payoutDisbursed),
            payoutDate: s.payoutDate,
            payoutMode: s.payoutMode,
            suretyNote: s.suretyNote,
            status: g.status === 'completed' ? 'completed' : 'active',
            payments,
            notes: g.notes,
            createdAt: g.createdAt || new Date().toISOString(),
          })
        );
      }
    }
    return {
      version: 2,
      isSampleData: false,
      members: parsed.members,
      chits,
      loans: Array.isArray(parsed.loans) ? parsed.loans : [],
      settings: baseSettings,
    };
  }

  return null;
}

export function loadAppData(): AppData {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const hadInvalidFixed =
        Array.isArray(parsed?.chits) &&
        parsed.chits.some(
          (c: PersonChit) =>
            Math.round(Number(c?.durationMonths) || 0) === FIXED_ONLY_DURATION &&
            Math.round(Number(c?.chitValue) || 0) !== FIXED_ONLY_CHIT_VALUE
        );
      const normalized = normalizeToV2(parsed);
      if (normalized) {
        if (hadInvalidFixed) {
          saveAppData(normalized);
        }
        return normalized;
      }
    }

    // Check legacy v1 storage (preserve any real data user entered)
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const normalized = normalizeToV2(JSON.parse(rawV1));
      if (normalized) {
        saveAppData(normalized);
        return normalized;
      }
    }

    const empty = createEmptyData();
    saveAppData(empty);
    return empty;
  } catch {
    return createEmptyData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed saving app data:', err);
  }
}

interface BackupFileHandle {
  name: string;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    id?: string;
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<BackupFileHandle>;
}

const HANDLE_DB_NAME = 'chitti_backup_handles_v1';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'backupFile';

let cachedBackupHandle: BackupFileHandle | null = null;

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HANDLE_STORE)) {
          db.createObjectStore(HANDLE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadSavedBackupHandle(): Promise<BackupFileHandle | null> {
  if (cachedBackupHandle) return cachedBackupHandle;
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(HANDLE_KEY);
      req.onsuccess = () => {
        const handle = (req.result as BackupFileHandle | undefined) ?? null;
        cachedBackupHandle = handle;
        resolve(handle);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveBackupHandle(handle: BackupFileHandle): Promise<void> {
  cachedBackupHandle = handle;
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function supportsDirectFileOverwrite(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as SavePickerWindow).showSaveFilePicker === 'function'
  );
}

export async function getLinkedBackupFileName(): Promise<string | null> {
  if (!supportsDirectFileOverwrite()) return null;
  const handle = await loadSavedBackupHandle();
  return handle?.name ?? null;
}

async function writeToHandle(handle: BackupFileHandle, content: string): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && handle.requestPermission) {
        perm = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') return false;
    }
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function exportJsonBackup(
  data: AppData,
  options?: { forcePicker?: boolean }
): Promise<'overwritten' | 'shared' | 'downloaded' | 'cancelled'> {
  const safeCopy: AppData = {
    ...data,
    settings: { ...data.settings, gistToken: undefined },
  };
  const jsonText = JSON.stringify(safeCopy, null, 2);
  const fileName = 'Jade-Backup.json';

  // 1) Desktop Chrome / Edge / Brave: Overwrite the same file in place via File System Access API
  if (supportsDirectFileOverwrite()) {
    const pickerWin = window as SavePickerWindow;

    // Try silently reusing the previously linked file handle first
    if (!options?.forcePicker) {
      const existing = await loadSavedBackupHandle();
      if (existing) {
        const ok = await writeToHandle(existing, jsonText);
        if (ok) return 'overwritten';
      }
    }

    // First time (or "Change file"): open native Save dialog so user picks/replaces Jade-Backup.json
    try {
      const picked = await pickerWin.showSaveFilePicker!({
        id: 'jade-backup',
        suggestedName: fileName,
        types: [
          {
            description: 'Jade Backup JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const ok = await writeToHandle(picked, jsonText);
      if (ok) {
        await saveBackupHandle(picked);
        return 'overwritten';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through if browser blocked picker (e.g. iframe/sandbox)
    }
  }

  // 2) iPhone / iPad: Native iOS Share Sheet so user can tap "Save to Files -> Replace" in iCloud Drive
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([jsonText], fileName, { type: 'application/json' });
      const nav = navigator as Navigator & {
        canShare?: (shareData?: ShareData) => boolean;
      };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Jade Backup',
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard file download on unsupported browsers
    }
  }

  // 3) Fallback (desktop Firefox / Safari)
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export async function exportEncryptedVaultFile(
  encryptedJsonText: string,
  fileName = 'Jade-Vault.enc.json'
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([encryptedJsonText], fileName, { type: 'application/json' });
      const nav = navigator as Navigator & {
        canShare?: (shareData?: ShareData) => boolean;
      };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Jade Encrypted Vault',
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const blob = new Blob([encryptedJsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export function exportAllChitsCsv(data: AppData): void {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const maxMonths = Math.max(20, ...data.chits.map((c) => c.durationMonths));
  const headers = [
    'Person',
    'Phone',
    'Chit',
    'Value',
    'Start Month',
    'Current Month',
    'Lift Month',
    'Payout Month',
    'Payout',
    ...Array.from({ length: maxMonths }, (_, i) => `M${i + 1}`),
    'Total Paid',
  ];

  const rows = data.chits.map((chit) => {
    const m = memberMap.get(chit.memberId);
    let totalPaid = 0;
    const monthCells = Array.from({ length: maxMonths }, (_, idx) => {
      const month = idx + 1;
      if (month > chit.durationMonths) return '';
      const paid = getChitPaidForMonth(chit, month);
      const due = getChitDueForMonth(chit, chit.liftMonth, month);
      totalPaid += paid;
      return `${paid}/${due}`;
    });
    const payoutMo = chit.payoutDisbursed ? getChitPayoutMonthLabel(chit) ?? '-' : '-';
    return [
      `"${(m?.name ?? 'Unknown').replace(/"/g, '""')}"`,
      m?.phone ?? '',
      `"${getChitDisplayName(chit).replace(/"/g, '""')}"`,
      chit.chitValue,
      chit.startMonth,
      chit.currentMonth,
      chit.liftMonth ?? '-',
      `"${payoutMo}"`,
      chit.liftMonth ? getMonthPayout(chit, chit.liftMonth) : '-',
      ...monthCells,
      totalPaid,
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jade-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Optional Private GitHub Gist Cloud Sync */
export async function pushDataToGist(
  data: AppData,
  token: string,
  existingGistId?: string
): Promise<{ gistId: string; syncedAt: string }> {
  const safePayload: AppData = {
    ...data,
    settings: { ...data.settings, gistToken: undefined },
  };
  const body = {
    description: 'Jade — Private Cloud Backup',
    public: false,
    files: {
      'jade-backup.json': {
        content: JSON.stringify(safePayload, null, 2),
      },
    },
  };

  const url = existingGistId
    ? `https://api.github.com/gists/${existingGistId}`
    : 'https://api.github.com/gists';

  const res = await fetch(url, {
    method: existingGistId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub Gist sync failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const json = (await res.json()) as { id: string };
  return { gistId: json.id, syncedAt: new Date().toISOString() };
}

export async function pullDataFromGist(token: string, gistId: string): Promise<AppData> {
  const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) {
    throw new Error(`Unable to fetch cloud backup (${res.status}). Check Token and Gist ID.`);
  }
  const json = (await res.json()) as { files?: Record<string, { content?: string }> };
  const file = json.files?.['jade-backup.json'] ?? json.files?.['chitti-backup.json'];
  if (!file?.content) {
    throw new Error('Backup file jade-backup.json not found in this Gist.');
  }
  const normalized = normalizeToV2(JSON.parse(file.content));
  if (!normalized) {
    throw new Error('Cloud backup format is invalid.');
  }
  return normalized;
}
