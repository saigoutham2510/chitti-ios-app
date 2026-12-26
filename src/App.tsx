import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Award,
  Banknote,
  Building2,
  Calculator,
  Eye,
  EyeOff,
  Home,
  Layers,
  Lock,
  MessageCircle,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Smartphone,
  Users,
} from 'lucide-react';
import type {
  AppData,
  AppSettings,
  LoanPayment,
  Member,
  MoneyLoan,
  PaymentEntry,
  PaymentMode,
  PersonChit,
} from './types';
import {
  formatINR,
  formatPaymentMode,
  generateId,
  getCalendarMonthLabel,
  getChitAdvanceStatus,
  getChitDisplayName,
  getChitMonthState,
  getRealtimeCurrentMonth,
  todayISO,
} from './utils/chitMath';
import { formatShortDate, getLoanLiveSummary } from './utils/interestMath';
import {
  createEmptyData,
  exportJsonBackup,
  loadAppData,
  normalizeChitRecord,
  saveAppData,
} from './utils/storage';
import {
  isVaultSyncConfigured,
  loadVaultSyncConfig,
  runVaultSync,
  type VaultSyncConfig,
} from './utils/githubSync';
import { composeSimpleReceiptMessage, openWhatsApp } from './utils/whatsapp';
import { HomeView } from './components/HomeView';
import { PasscodeLock } from './components/PasscodeLock';
import { BottomSheet } from './components/BottomSheet';
import { BankAccountPicker, getEffectiveBankAccounts } from './components/BankAccountPicker';
import type { PayoutSubmission } from './components/AddPayoutSheet';
import type { MergePeoplePayload } from './components/MergePeopleSheet';
import { decodeImportFromHash } from './utils/importLink';
import appIcon from './assets/app-icon.png';

const PeopleView = lazy(() =>
  import('./components/PeopleView').then((m) => ({ default: m.PeopleView }))
);
const BatchesView = lazy(() =>
  import('./components/BatchesView').then((m) => ({ default: m.BatchesView }))
);
const PayoutsView = lazy(() =>
  import('./components/PayoutsView').then((m) => ({ default: m.PayoutsView }))
);
const PersonDetailView = lazy(() =>
  import('./components/PersonDetailView').then((m) => ({ default: m.PersonDetailView }))
);
const InterestView = lazy(() =>
  import('./components/InterestView').then((m) => ({ default: m.InterestView }))
);
const ChartsView = lazy(() =>
  import('./components/ChartsView').then((m) => ({ default: m.ChartsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AddChitSheet = lazy(() =>
  import('./components/AddChitSheet').then((m) => ({ default: m.AddChitSheet }))
);
const AddLoanSheet = lazy(() =>
  import('./components/AddLoanSheet').then((m) => ({ default: m.AddLoanSheet }))
);
const AddPayoutSheet = lazy(() =>
  import('./components/AddPayoutSheet').then((m) => ({ default: m.AddPayoutSheet }))
);
const PaymentSheet = lazy(() =>
  import('./components/PaymentSheet').then((m) => ({ default: m.PaymentSheet }))
);
const MergePeopleSheet = lazy(() =>
  import('./components/MergePeopleSheet').then((m) => ({ default: m.MergePeopleSheet }))
);
const SyncSheet = lazy(() =>
  import('./components/SyncSheet').then((m) => ({ default: m.SyncSheet }))
);

type MainTab = 'home' | 'people' | 'batches' | 'payouts' | 'interest' | 'charts' | 'settings';

interface ToastState {
  id: number;
  message: string;
  durationMs: number;
  undoAction?: () => void;
  receiptAction?: () => void;
}

export const App: React.FC = () => {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [peopleInitialFilter, setPeopleInitialFilter] = useState<'all' | 'due'>('all');
  const [interestInitialDueFilter, setInterestInitialDueFilter] = useState<'all' | 'due'>('all');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<AppData | null>(null);
  const [showAddChoice, setShowAddChoice] = useState(false);
  const [addChitModal, setAddChitModal] = useState<{
    open: boolean;
    memberId?: string | null;
    mode?: 'single' | 'batch';
    template?: import('./components/AddChitSheet').BatchPrefillTemplate | null;
  }>({
    open: false,
  });
  const [addLoanModal, setAddLoanModal] = useState<{ open: boolean; memberId?: string | null }>({
    open: false,
  });
  const [addPayoutModal, setAddPayoutModal] = useState<{
    open: boolean;
    memberId?: string | null;
  }>({ open: false });
  const [mergeModal, setMergeModal] = useState<{
    open: boolean;
    preselectedMemberId?: string | null;
  }>({ open: false });

  // Payment sheet state
  const [collectTarget, setCollectTarget] = useState<{
    chitId: string;
    month: number;
  } | null>(null);

  // Quick-Pay mode picker state (asks UPI / Cash / Bank whenever user clicks Paid)
  const [pendingQuickPay, setPendingQuickPay] = useState<
    | { kind: 'chit'; chitId: string; month: number; title: string; subtitle: string; amount: number }
    | { kind: 'chit_months'; chitId: string; months: number[]; title: string; subtitle: string; amount: number }
    | { kind: 'loan'; loanId: string; title: string; subtitle: string; amount: number }
    | { kind: 'person'; memberId: string; includeInterest: boolean; title: string; subtitle: string; amount: number }
    | null
  >(null);
  const [quickPayBankStep, setQuickPayBankStep] = useState(false);

  // Local PIN lock state
  const [unlocked, setUnlocked] = useState<boolean>(() => !loadAppData().settings.passcodeEnabled);
  // Privacy blur toggle (1-tap hide all rupee amounts in public)
  const [privacyBlur, setPrivacyBlur] = useState<boolean>(false);

  // Encrypted Private GitHub Vault Sync state
  const [syncConfig, setSyncConfig] = useState<VaultSyncConfig>(() => loadVaultSyncConfig());
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'dirty' | 'error'>(
    () => (isVaultSyncConfigured(loadVaultSyncConfig()) ? 'synced' : 'idle')
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showSyncSheet, setShowSyncSheet] = useState(false);

  const dataRef = useRef(data);
  dataRef.current = data;
  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;
  const syncInFlightRef = useRef(false);
  const skipNextAutoPushRef = useRef(true);
  const didInitialAutoSyncRef = useRef(false);

  // Sync privacy blur attribute on root element
  useEffect(() => {
    document.documentElement.setAttribute('data-privacy', privacyBlur ? 'blur' : 'off');
  }, [privacyBlur]);

  // Interactive Toast feedback (supports 5-second Undo & 1-tap WhatsApp Receipt)
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (
    message: string,
    options?: {
      durationMs?: number;
      undoAction?: () => void;
      receiptAction?: () => void;
    }
  ) => {
    setToast({
      id: Date.now(),
      message,
      durationMs: options?.durationMs ?? (options?.undoAction || options?.receiptAction ? 5500 : 2600),
      undoAction: options?.undoAction,
      receiptAction: options?.receiptAction,
    });
  };

  const triggerVaultSync = async (
    mode: 'smart' | 'push' | 'pull' = 'smart',
    overrideCfg?: VaultSyncConfig,
    silent = false
  ) => {
    const cfg = overrideCfg ?? syncConfigRef.current;
    if (!isVaultSyncConfigured(cfg) || syncInFlightRef.current) return;

    syncInFlightRef.current = true;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const result = await runVaultSync(cfg, dataRef.current, mode);
      setSyncConfig(result.config);
      syncConfigRef.current = result.config;
      if (result.data) {
        skipNextAutoPushRef.current = true;
        setData(result.data);
        dataRef.current = result.data;
      }
      setSyncStatus('synced');
      if (!silent || result.action === 'pulled' || result.action === 'merged') {
        showToast(result.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed';
      setSyncError(msg);
      setSyncStatus('error');
      if (!silent) {
        showToast(msg);
      }
    } finally {
      syncInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.durationMs);
    return () => clearTimeout(t);
  }, [toast]);

  // Detect 1-tap private data import link (#importgz=... or #import=...)
  useEffect(() => {
    const checkHash = async () => {
      if (!window.location.hash.includes('import')) return;
      const decoded = await decodeImportFromHash(window.location.hash);
      if (decoded) {
        setPendingImport(decoded);
      }
    };
    void checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Persist every data change automatically + debounced background auto-sync
  useEffect(() => {
    saveAppData(data);

    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }

    const cfg = syncConfigRef.current;
    if (!isVaultSyncConfigured(cfg)) return;

    setSyncStatus((prev) => (prev === 'syncing' ? prev : 'dirty'));
    if (!cfg.autoSync || data.isSampleData) return;

    const timer = window.setTimeout(() => {
      if (navigator.onLine === false) return;
      void triggerVaultSync('smart', undefined, true);
    }, 2600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Auto-pull latest encrypted vault when opening Jade (once unlocked)
  useEffect(() => {
    if (!unlocked || didInitialAutoSyncRef.current) return;
    const cfg = syncConfigRef.current;
    if (!isVaultSyncConfigured(cfg) || !cfg.autoSync) return;
    didInitialAutoSyncRef.current = true;
    if (navigator.onLine === false) return;
    void triggerVaultSync('smart', cfg, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  // Apply Appearance theme ('system' follows iPhone Dark/Light live, or 'light' / 'dark')
  useEffect(() => {
    const mode = data.settings.themeMode ?? 'system';
    try {
      localStorage.setItem('chitti_theme_mode', mode);
    } catch {
      // ignore storage errors
    }

    const mq =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const isDark = mode === 'dark' || (mode === 'system' && Boolean(mq?.matches));
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      const meta = document.getElementById('meta-theme-color');
      if (meta) {
        meta.setAttribute('content', isDark ? '#0b120f' : '#f4f3ee');
      }
    };

    applyTheme();
    if (!mq) return;

    const onChange = () => {
      if (mode === 'system') applyTheme();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [data.settings.themeMode]);

  // Auto-lock (>30s background) + auto-pull encrypted vault on returning to Jade (>15s background)
  const hiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const awayMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        if (data.settings.passcodeEnabled && awayMs >= 30_000) {
          setUnlocked(false);
        } else if (awayMs >= 15_000 && navigator.onLine !== false) {
          const cfg = syncConfigRef.current;
          if (isVaultSyncConfigured(cfg) && cfg.autoSync) {
            void triggerVaultSync('smart', cfg, true);
          }
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings.passcodeEnabled]);

  if (data.settings.passcodeEnabled && !unlocked) {
    return (
      <PasscodeLock
        expectedPin={data.settings.passcode}
        organizerName={data.settings.organizerName}
        biometricEnabled={data.settings.biometricEnabled}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  const updateData = (updater: (prev: AppData) => AppData) => {
    setData((prev) => updater(prev));
  };

  const removePaymentBatch = (added: Array<{ chitId: string; month: number; entryId: string }>) => {
    const idSet = new Set(added.map((a) => a.entryId));
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        const touchesChit = added.some((a) => a.chitId === c.id);
        if (!touchesChit) return c;
        const nextPayments: Record<number, PaymentEntry[]> = { ...c.payments };
        for (const a of added) {
          if (a.chitId !== c.id) continue;
          const existing = nextPayments[a.month] ?? [];
          nextPayments[a.month] = existing.filter((e) => !idSet.has(e.id));
        }
        return { ...c, payments: nextPayments };
      }),
    }));
  };

  const handleCreateChits = (createdChits: PersonChit[], newMembers?: Member[]) => {
    const cleanChits = createdChits.map(normalizeChitRecord);
    const addedMembers = newMembers ?? [];
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      members: addedMembers.length > 0 ? [...prev.members, ...addedMembers] : prev.members,
      chits: [...cleanChits, ...prev.chits],
    }));

    const distinctMemberIds = Array.from(new Set(createdChits.map((c) => c.memberId)));
    const createdChitIds = new Set(createdChits.map((c) => c.id));
    const createdMemberIds = new Set(addedMembers.map((m) => m.id));

    if (distinctMemberIds.length > 1) {
      if (activeTab !== 'batches') {
        setActiveTab('batches');
      }
      setSelectedPersonId(null);
      showToast(
        `Batch created: ${createdChits.length} chits for ${distinctMemberIds.length} people ✓`,
        {
          undoAction: () => {
            updateData((prev) => {
              const nextChits = prev.chits.filter((c) => !createdChitIds.has(c.id));
              const nextMembers =
                createdMemberIds.size > 0
                  ? prev.members.filter(
                      (m) =>
                        !createdMemberIds.has(m.id) ||
                        nextChits.some((c) => c.memberId === m.id) ||
                        prev.loans.some((l) => l.memberId === m.id) ||
                        (prev.extraPayouts ?? []).some((p) => p.memberId === m.id)
                    )
                  : prev.members;
              return { ...prev, chits: nextChits, members: nextMembers };
            });
            showToast('Undid batch creation');
          },
        }
      );
      return;
    }

    const targetMemberId = addedMembers[0]?.id ?? distinctMemberIds[0];
    if (targetMemberId) {
      setActiveTab('people');
      setSelectedPersonId(targetMemberId);
    }
    showToast(createdChits.length > 1 ? `Added ${createdChits.length} chits ✓` : 'Chit added ✓', {
      undoAction: () => {
        updateData((prev) => {
          const nextChits = prev.chits.filter((c) => !createdChitIds.has(c.id));
          const nextMembers =
            createdMemberIds.size > 0
              ? prev.members.filter(
                  (m) =>
                    !createdMemberIds.has(m.id) ||
                    nextChits.some((c) => c.memberId === m.id) ||
                    prev.loans.some((l) => l.memberId === m.id) ||
                    (prev.extraPayouts ?? []).some((p) => p.memberId === m.id)
                )
              : prev.members;
          return { ...prev, chits: nextChits, members: nextMembers };
        });
        showToast('Undid chit creation');
      },
    });
  };

  const handleUpdateChit = (updated: PersonChit) => {
    const clean = normalizeChitRecord(updated);
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => (c.id === clean.id ? clean : c)),
    }));
  };

  const handleMarkChitSettled = (chitId: string) => {
    const target = data.chits.find((c) => c.id === chitId);
    if (!target || target.status === 'completed') return;
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => (c.id === chitId ? { ...c, status: 'completed' } : c)),
    }));
    showToast('Marked chit settled ✓', {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          chits: prev.chits.map((c) => (c.id === chitId ? { ...c, status: 'active' } : c)),
        }));
        showToast('Reopened chit');
      },
    });
  };

  const handleDeleteChit = (chitId: string) => {
    const deletedIndex = data.chits.findIndex((c) => c.id === chitId);
    const deletedChit = deletedIndex >= 0 ? data.chits[deletedIndex] : null;
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.filter((c) => c.id !== chitId),
    }));
    showToast('Chit deleted', {
      undoAction: deletedChit
        ? () => {
            updateData((prev) => {
              if (prev.chits.some((c) => c.id === deletedChit.id)) return prev;
              const next = [...prev.chits];
              next.splice(Math.min(deletedIndex, next.length), 0, deletedChit);
              return { ...prev, chits: next };
            });
            showToast('Chit restored');
          }
        : undefined,
    });
  };

  const handleAddMember = (member: Member) => {
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      members: [...prev.members, member],
    }));
  };

  const handleUpdateMember = (member: Member) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === member.id ? member : m)),
    }));
  };

  const handleBulkUpdatePhones = (phoneMap: Record<string, string>) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id in phoneMap ? { ...m, phone: phoneMap[m.id].trim() } : m
      ),
    }));
  };

  const handleDeleteMember = (memberId: string) => {
    const memberObj = data.members.find((m) => m.id === memberId);
    const snapshotMembers = data.members;
    const snapshotChits = data.chits;
    const snapshotLoans = data.loans;
    const snapshotExtraPayouts = data.extraPayouts ?? [];

    updateData((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== memberId),
      chits: prev.chits.filter((c) => c.memberId !== memberId),
      loans: prev.loans.filter((l) => l.memberId !== memberId),
      extraPayouts: (prev.extraPayouts ?? []).filter((mp) => mp.memberId !== memberId),
    }));
    setSelectedPersonId(null);
    showToast(`Deleted ${memberObj?.name ?? 'person'}`, {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          members: snapshotMembers,
          chits: snapshotChits,
          loans: snapshotLoans,
          extraPayouts: snapshotExtraPayouts,
        }));
        setSelectedPersonId(memberId);
        showToast(`Restored ${memberObj?.name ?? 'person'}`);
      },
    });
  };

  const handleMergePeople = (payload: MergePeoplePayload) => {
    const secondaryIds = payload.mergeMemberIds.filter((id) => id !== payload.primaryMemberId);
    if (secondaryIds.length === 0) return;

    const secondarySet = new Set(secondaryIds);
    const snapshotMembers = data.members;
    const snapshotChits = data.chits;
    const snapshotLoans = data.loans;
    const oldNamesById = new Map(data.members.map((m) => [m.id, m.name]));

    const combinedNotes = payload.mergeMemberIds
      .map((id) => data.members.find((m) => m.id === id)?.notes?.trim() ?? '')
      .filter(Boolean)
      .filter((n, i, arr) => arr.indexOf(n) === i)
      .join(' • ');

    updateData((prev) => ({
      ...prev,
      members: prev.members
        .filter((m) => !secondarySet.has(m.id))
        .map((m) =>
          m.id === payload.primaryMemberId
            ? {
                ...m,
                name: payload.primaryName,
                phone: payload.primaryPhone,
                notes: combinedNotes || m.notes,
              }
            : m
        ),
      chits: prev.chits.map((c) => {
        if (!secondarySet.has(c.memberId)) return c;
        const oldName = oldNamesById.get(c.memberId);
        const nextLabel =
          payload.keepOldNameAsLabel && oldName
            ? c.label
              ? `${oldName} — ${c.label}`
              : oldName
            : c.label;
        return {
          ...c,
          memberId: payload.primaryMemberId,
          label: nextLabel,
        };
      }),
      loans: prev.loans.map((l) => {
        if (l.memberId && secondarySet.has(l.memberId)) {
          return {
            ...l,
            memberId: payload.primaryMemberId,
            borrowerName: payload.primaryName,
            borrowerPhone: payload.primaryPhone || l.borrowerPhone,
          };
        }
        if (l.memberId === payload.primaryMemberId) {
          return {
            ...l,
            borrowerName: payload.primaryName,
            borrowerPhone: payload.primaryPhone || l.borrowerPhone,
          };
        }
        return l;
      }),
      extraPayouts: (prev.extraPayouts ?? []).map((ep) => {
        if (ep.memberId && secondarySet.has(ep.memberId)) {
          return { ...ep, memberId: payload.primaryMemberId, personName: payload.primaryName };
        }
        if (ep.memberId === payload.primaryMemberId) {
          return { ...ep, personName: payload.primaryName };
        }
        return ep;
      }),
    }));

    setActiveTab('people');
    setSelectedPersonId(payload.primaryMemberId);

    showToast(`Merged ${payload.mergeMemberIds.length} entries into ${payload.primaryName} ✓`, {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          members: snapshotMembers,
          chits: snapshotChits,
          loans: snapshotLoans,
        }));
        showToast('Merge undone');
      },
    });
  };

  const handleSavePayouts = (result: PayoutSubmission) => {
    const updatedMap = new Map(result.chitUpdates.map((c) => [c.id, c]));
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      chits:
        updatedMap.size > 0
          ? prev.chits.map((c) => updatedMap.get(c.id) ?? c)
          : prev.chits,
      extraPayouts:
        result.manualPayouts.length > 0
          ? [...result.manualPayouts, ...(prev.extraPayouts ?? [])]
          : prev.extraPayouts ?? [],
    }));
    const totalCount = result.chitUpdates.length + result.manualPayouts.length;
    if (result.status === 'pending') {
      showToast(
        totalCount > 1
          ? `Added ${totalCount} people to Need to Pay ✓`
          : 'Added to Need to Pay ✓'
      );
    } else {
      showToast(
        totalCount > 1 ? `Recorded ${totalCount} paid payouts ✓` : 'Payout marked Paid ✓'
      );
    }
  };

  const handleMarkChitPayoutPaid = (chitId: string, monthIndex: number | null) => {
    const existing = data.chits.find((c) => c.id === chitId);
    if (!existing) return;
    const member = data.members.find((m) => m.id === existing.memberId);
    const payDate = todayISO();
    const liftM = existing.liftMonth ?? monthIndex ?? existing.currentMonth;
    const updated: PersonChit = {
      ...existing,
      liftMonth: liftM,
      payoutDisbursed: true,
      payoutDate: payDate,
      payoutMode: existing.payoutMode ?? 'Bank',
    };

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => (c.id === chitId ? updated : c)),
    }));

    showToast(`Marked payout Paid for ${member?.name ?? 'person'} ✓`, {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          chits: prev.chits.map((c) => (c.id === chitId ? existing : c)),
        }));
        showToast('Reverted to Need to Pay');
      },
    });
  };

  const handleMarkManualPayoutPaid = (id: string) => {
    const existing = (data.extraPayouts ?? []).find((p) => p.id === id);
    if (!existing) return;
    const payDate = todayISO();

    updateData((prev) => ({
      ...prev,
      extraPayouts: (prev.extraPayouts ?? []).map((p) =>
        p.id === id ? { ...p, status: 'paid' as const, payoutDate: payDate } : p
      ),
    }));

    showToast(`Marked ${formatINR(existing.amount)} Paid to ${existing.personName} ✓`, {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          extraPayouts: (prev.extraPayouts ?? []).map((p) => (p.id === id ? existing : p)),
        }));
        showToast('Reverted to Need to Pay');
      },
    });
  };

  const handleDeleteManualPayout = (id: string) => {
    const existing = (data.extraPayouts ?? []).find((p) => p.id === id);
    updateData((prev) => ({
      ...prev,
      extraPayouts: (prev.extraPayouts ?? []).filter((p) => p.id !== id),
    }));
    showToast('Payout deleted', {
      undoAction: existing
        ? () => {
            updateData((prev) => ({
              ...prev,
              extraPayouts: [existing, ...(prev.extraPayouts ?? [])],
            }));
            showToast('Payout restored');
          }
        : undefined,
    });
  };

  const handleAddLoan = (loan: MoneyLoan) => {
    updateData((prev) => {
      const nameKey = loan.borrowerName.trim().toLowerCase();
      let resolvedMemberId =
        loan.memberId && prev.members.some((m) => m.id === loan.memberId)
          ? loan.memberId
          : undefined;
      let nextMembers = prev.members;

      if (!resolvedMemberId && nameKey) {
        const matched = prev.members.find((m) => m.name.trim().toLowerCase() === nameKey);
        if (matched) {
          resolvedMemberId = matched.id;
          if (!matched.phone && loan.borrowerPhone.trim()) {
            nextMembers = prev.members.map((m) =>
              m.id === matched.id ? { ...m, phone: loan.borrowerPhone.trim() } : m
            );
          }
        } else {
          const newMember: Member = {
            id: generateId('mem'),
            name: loan.borrowerName.trim(),
            phone: loan.borrowerPhone.trim(),
            createdAt: new Date().toISOString(),
          };
          resolvedMemberId = newMember.id;
          nextMembers = [...prev.members, newMember];
        }
      }

      const linkedLoan: MoneyLoan = resolvedMemberId
        ? { ...loan, memberId: resolvedMemberId }
        : loan;

      // Also auto-link any prior unlinked loans sharing this exact borrower name
      const nextLoans = prev.loans.map((l) =>
        !l.memberId && resolvedMemberId && l.borrowerName.trim().toLowerCase() === nameKey
          ? { ...l, memberId: resolvedMemberId }
          : l
      );

      return {
        ...prev,
        isSampleData: false,
        members: nextMembers,
        loans: [linkedLoan, ...nextLoans],
      };
    });
  };

  const handleUpdateLoan = (updated: MoneyLoan) => {
    updateData((prev) => ({
      ...prev,
      loans: prev.loans.map((l) => (l.id === updated.id ? updated : l)),
    }));
  };

  const handleDeleteLoan = (loanId: string) => {
    const deletedIndex = data.loans.findIndex((l) => l.id === loanId);
    const deletedLoan = deletedIndex >= 0 ? data.loans[deletedIndex] : null;
    updateData((prev) => ({
      ...prev,
      loans: prev.loans.filter((l) => l.id !== loanId),
    }));
    showToast(
      deletedLoan ? `Deleted interest for ${deletedLoan.borrowerName}` : 'Interest entry deleted',
      deletedLoan
        ? {
            undoAction: () => {
              updateData((prev) => {
                if (prev.loans.some((l) => l.id === deletedLoan.id)) return prev;
                const next = [...prev.loans];
                const idx = Math.min(deletedIndex, next.length);
                next.splice(idx, 0, deletedLoan);
                return { ...prev, loans: next };
              });
              showToast('Restored interest entry');
            },
          }
        : undefined
    );
  };

  const handleOpenPersonForLoan = (loan: MoneyLoan) => {
    if (loan.memberId && data.members.some((m) => m.id === loan.memberId)) {
      setSelectedPersonId(loan.memberId);
      return;
    }

    const nameKey = loan.borrowerName.trim().toLowerCase();
    const matched = data.members.find((m) => m.name.trim().toLowerCase() === nameKey);
    if (matched) {
      updateData((prev) => ({
        ...prev,
        loans: prev.loans.map((l) =>
          l.id === loan.id || (!l.memberId && l.borrowerName.trim().toLowerCase() === nameKey)
            ? { ...l, memberId: matched.id }
            : l
        ),
      }));
      setSelectedPersonId(matched.id);
      return;
    }

    const newMember: Member = {
      id: generateId('mem'),
      name: loan.borrowerName.trim() || 'Person',
      phone: loan.borrowerPhone.trim(),
      createdAt: new Date().toISOString(),
    };
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      members: [...prev.members, newMember],
      loans: prev.loans.map((l) =>
        l.id === loan.id || (!l.memberId && l.borrowerName.trim().toLowerCase() === nameKey)
          ? { ...l, memberId: newMember.id }
          : l
      ),
    }));
    setSelectedPersonId(newMember.id);
  };

  const handleAddMultiMonthPayment = (
    chitId: string,
    splits: Array<{ month: number; amount: number }>,
    meta: { date: string; mode: PaymentMode; bankAccount?: string; note?: string }
  ) => {
    if (splits.length === 0) return;
    const target = data.chits.find((c) => c.id === chitId);
    const member = target ? data.members.find((m) => m.id === target.memberId) : null;
    const chosenBank = meta.mode === 'Bank' ? meta.bankAccount : undefined;
    const modeLabel = formatPaymentMode(meta.mode, chosenBank);

    const added: Array<{ chitId: string; month: number; entryId: string }> = [];
    const entriesByMonth = new Map<number, PaymentEntry>();
    let totalAmount = 0;

    for (const s of splits) {
      if (s.amount <= 0) continue;
      const entryId = generateId('pay');
      totalAmount += s.amount;
      added.push({ chitId, month: s.month, entryId });
      entriesByMonth.set(s.month, {
        id: entryId,
        amount: Math.round(s.amount),
        date: meta.date,
        mode: meta.mode,
        bankAccount: chosenBank,
        note:
          meta.note ||
          (splits.length > 1 ? `Multi-month payment (${splits.length} mos)` : undefined),
      });
    }

    if (added.length === 0) return;

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const nextPayments = { ...c.payments };
        for (const [m, entry] of entriesByMonth.entries()) {
          const existing = nextPayments[m] ?? [];
          nextPayments[m] = [...existing, entry];
        }
        return { ...c, payments: nextPayments };
      }),
    }));

    showToast(
      splits.length > 1
        ? `Recorded ${formatINR(totalAmount)} (${modeLabel}) across ${splits.length} months ✓`
        : `Recorded ${formatINR(totalAmount)} (${modeLabel}) ✓`,
      {
        undoAction: () => {
          removePaymentBatch(added);
          showToast('Payment undone');
        },
        receiptAction: member
          ? () => {
              const msg = composeSimpleReceiptMessage({
                memberName: member.name,
                amount: totalAmount,
                mode: modeLabel,
                date: meta.date,
              });
              openWhatsApp(member.phone, msg);
            }
          : undefined,
      }
    );
  };

  const executeQuickPayFull = (
    chitId: string,
    month: number,
    mode: PaymentMode,
    bankAccount?: string
  ) => {
    const target = data.chits.find((c) => c.id === chitId);
    if (!target) return;
    const st = getChitMonthState(target, month);
    if (st.remaining <= 0) return;

    const member = data.members.find((m) => m.id === target.memberId);
    const entryId = generateId('pay');
    const payDate = todayISO();
    const isAdvance = month > target.currentMonth;
    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const modeLabel = formatPaymentMode(mode, chosenBank);
    const entry: PaymentEntry = {
      id: entryId,
      amount: st.remaining,
      date: payDate,
      mode,
      bankAccount: chosenBank,
      note: isAdvance ? 'Advance Paid' : 'Quick Paid',
    };

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const existing = c.payments[month] ?? [];
        return {
          ...c,
          payments: {
            ...c.payments,
            [month]: [...existing, entry],
          },
        };
      }),
    }));

    const toastMsg = isAdvance
      ? `Paid M${month} advance (${getCalendarMonthLabel(target.startMonth, month)}) — ${formatINR(st.remaining)} via ${modeLabel} ✓`
      : `Paid ${formatINR(st.remaining)} via ${modeLabel} ✓`;

    showToast(toastMsg, {
      undoAction: () => {
        removePaymentBatch([{ chitId, month, entryId }]);
        showToast('Payment undone');
      },
      receiptAction: member
        ? () => {
            const msg = composeSimpleReceiptMessage({
              memberName: member.name,
              amount: st.remaining,
              mode: modeLabel,
              date: payDate,
            });
            openWhatsApp(member.phone, msg);
          }
        : undefined,
    });
  };

  const handleQuickPayFull = (chitId: string, month: number) => {
    const target = data.chits.find((c) => c.id === chitId);
    if (!target) return;
    const st = getChitMonthState(target, month);
    if (st.remaining <= 0) return;

    const member = data.members.find((m) => m.id === target.memberId);
    const isAdvance = month > target.currentMonth;
    setQuickPayBankStep(false);
    setPendingQuickPay({
      kind: 'chit',
      chitId,
      month,
      title: member ? member.name : getChitDisplayName(target),
      subtitle: `${getChitDisplayName(target)} • M${month} (${getCalendarMonthLabel(target.startMonth, month)})${isAdvance ? ' — Advance' : ''}`,
      amount: st.remaining,
    });
  };

  const executeMarkMonthsPaid = (
    chitId: string,
    months: number[],
    mode: PaymentMode,
    bankAccount?: string
  ) => {
    const target = data.chits.find((c) => c.id === chitId);
    if (!target || months.length === 0) return;

    const member = data.members.find((m) => m.id === target.memberId);
    const payDate = todayISO();
    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const modeLabel = formatPaymentMode(mode, chosenBank);
    const sorted = Array.from(new Set(months)).sort((a, b) => a - b);
    const added: Array<{ chitId: string; month: number; entryId: string }> = [];
    const entriesByMonth = new Map<number, PaymentEntry>();
    let totalAmount = 0;

    for (const m of sorted) {
      if (m < 1 || m > target.durationMonths) continue;
      const st = getChitMonthState(target, m);
      if (st.remaining <= 0) continue;
      const entryId = generateId('pay');
      totalAmount += st.remaining;
      added.push({ chitId, month: m, entryId });
      entriesByMonth.set(m, {
        id: entryId,
        amount: st.remaining,
        date: payDate,
        mode,
        bankAccount: chosenBank,
        note: `Bulk paid (${sorted.length} mos)`,
      });
    }

    if (added.length === 0) {
      showToast('Selected months are already paid.');
      return;
    }

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const nextPayments = { ...c.payments };
        for (const [m, entry] of entriesByMonth.entries()) {
          const existing = nextPayments[m] ?? [];
          nextPayments[m] = [...existing, entry];
        }
        return { ...c, payments: nextPayments };
      }),
    }));

    showToast(
      `Marked ${added.length} month${added.length > 1 ? 's' : ''} paid (${formatINR(totalAmount)}) via ${modeLabel} ✓`,
      {
        undoAction: () => {
          removePaymentBatch(added);
          showToast('Bulk payment undone');
        },
        receiptAction: member
          ? () => {
              const msg = composeSimpleReceiptMessage({
                memberName: member.name,
                amount: totalAmount,
                mode: modeLabel,
                date: payDate,
              });
              openWhatsApp(member.phone, msg);
            }
          : undefined,
      }
    );
  };

  const handleMarkMonthsPaid = (
    chitId: string,
    months: number[],
    mode?: PaymentMode,
    bankAccount?: string
  ) => {
    if (mode) {
      executeMarkMonthsPaid(chitId, months, mode, bankAccount);
      return;
    }
    const target = data.chits.find((c) => c.id === chitId);
    if (!target || months.length === 0) return;

    const sorted = Array.from(new Set(months)).sort((a, b) => a - b);
    const dueMonths: number[] = [];
    let totalAmount = 0;
    for (const m of sorted) {
      if (m < 1 || m > target.durationMonths) continue;
      const st = getChitMonthState(target, m);
      if (st.remaining > 0) {
        dueMonths.push(m);
        totalAmount += st.remaining;
      }
    }
    if (dueMonths.length === 0) {
      showToast('Selected months are already paid.');
      return;
    }

    const member = data.members.find((m) => m.id === target.memberId);
    setQuickPayBankStep(false);
    setPendingQuickPay({
      kind: 'chit_months',
      chitId,
      months: dueMonths,
      title: member ? member.name : getChitDisplayName(target),
      subtitle: `${getChitDisplayName(target)} • ${dueMonths.length} due month${dueMonths.length > 1 ? 's' : ''}`,
      amount: totalAmount,
    });
  };

  const handleMarkMonthsUnpaid = (chitId: string, months: number[]) => {
    const target = data.chits.find((c) => c.id === chitId);
    if (!target || months.length === 0) return;

    const sorted = Array.from(new Set(months)).sort((a, b) => a - b);
    const removedByMonth = new Map<number, PaymentEntry[]>();
    let totalCleared = 0;

    for (const m of sorted) {
      const entries = target.payments[m] ?? [];
      if (entries.length > 0) {
        removedByMonth.set(m, entries);
        totalCleared += entries.reduce((sum, e) => sum + e.amount, 0);
      }
    }

    if (removedByMonth.size === 0) {
      showToast('Selected months have no recorded payments.');
      return;
    }

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const nextPayments = { ...c.payments };
        for (const m of removedByMonth.keys()) {
          delete nextPayments[m];
        }
        return { ...c, payments: nextPayments };
      }),
    }));

    showToast(
      `Marked ${removedByMonth.size} month${removedByMonth.size > 1 ? 's' : ''} unpaid (${formatINR(totalCleared)} cleared)`,
      {
        undoAction: () => {
          updateData((prev) => ({
            ...prev,
            chits: prev.chits.map((c) => {
              if (c.id !== chitId) return c;
              const nextPayments = { ...c.payments };
              for (const [m, entries] of removedByMonth.entries()) {
                const cur = nextPayments[m] ?? [];
                const existingIds = new Set(cur.map((e) => e.id));
                nextPayments[m] = [...cur, ...entries.filter((e) => !existingIds.has(e.id))];
              }
              return { ...c, payments: nextPayments };
            }),
          }));
          showToast('Restored cleared payments ✓');
        },
      }
    );
  };

  const buildPendingInterestPayments = (
    loan: MoneyLoan,
    payDate: string,
    mode: PaymentMode,
    bankAccount?: string
  ): { entries: LoanPayment[]; total: number } => {
    const sum = getLoanLiveSummary(loan);
    if (sum.interestBalanceDue <= 0) return { entries: [], total: 0 };

    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const taggedCycles = new Set<number>();
    let untaggedInterestTotal = 0;
    for (const p of loan.payments) {
      if (p.kind !== 'interest') continue;
      if (typeof p.cycleMonth === 'number') {
        taggedCycles.add(p.cycleMonth);
      } else {
        untaggedInterestTotal += p.amount;
      }
    }

    const monthlyAmt = sum.monthlyInterestOnRemaining;
    let remainingUntagged = untaggedInterestTotal;
    let remainingDue = sum.interestBalanceDue;
    const entries: LoanPayment[] = [];
    let total = 0;

    for (let c = 1; c <= sum.elapsed.months && remainingDue > 0; c++) {
      if (taggedCycles.has(c)) continue;
      if (monthlyAmt > 0 && remainingUntagged >= monthlyAmt - 1) {
        remainingUntagged -= monthlyAmt;
        continue;
      }
      const amt = monthlyAmt > 0 ? Math.min(remainingDue, monthlyAmt) : remainingDue;
      entries.push({
        id: generateId('lpay'),
        amount: amt,
        date: payDate,
        kind: 'interest',
        mode,
        bankAccount: chosenBank,
        note: `M${c} interest (Quick Paid)`,
        cycleMonth: c,
      });
      total += amt;
      remainingDue -= amt;
    }

    if (remainingDue > 0) {
      entries.push({
        id: generateId('lpay'),
        amount: remainingDue,
        date: payDate,
        kind: 'interest',
        mode,
        bankAccount: chosenBank,
        note: 'Interest (Quick Paid)',
      });
      total += remainingDue;
    }

    return { entries, total };
  };

  const executeQuickPayLoanInterest = (
    loanId: string,
    mode: PaymentMode,
    bankAccount?: string
  ) => {
    const loan = data.loans.find((l) => l.id === loanId);
    if (!loan || loan.status !== 'active') return;
    const payDate = todayISO();
    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const modeLabel = formatPaymentMode(mode, chosenBank);
    const sum = getLoanLiveSummary(loan);
    let { entries, total } = buildPendingInterestPayments(loan, payDate, mode, chosenBank);
    let isAdvance = false;

    if (entries.length === 0) {
      // Current interest is already paid — pay the next upcoming month in advance
      if (sum.monthlyInterestOnRemaining <= 0) {
        showToast('No monthly interest to record for this entry.');
        return;
      }
      isAdvance = true;
      total = sum.monthlyInterestOnRemaining;
      entries = [
        {
          id: generateId('lpay'),
          amount: total,
          date: payDate,
          kind: 'interest',
          mode,
          bankAccount: chosenBank,
          note: `M${sum.nextDueCycle} interest (Advance Paid)`,
          cycleMonth: sum.nextDueCycle,
        },
      ];
    }

    const addedIds = new Set(entries.map((e) => e.id));
    updateData((prev) => ({
      ...prev,
      loans: prev.loans.map((l) =>
        l.id === loanId ? { ...l, payments: [...l.payments, ...entries] } : l
      ),
    }));

    const toastMsg = isAdvance
      ? `Paid M${sum.nextDueCycle} advance (${formatShortDate(sum.nextDueDate)}) — ${formatINR(total)} via ${modeLabel} ✓`
      : `Paid ${formatINR(total)} interest via ${modeLabel} ✓`;

    showToast(toastMsg, {
      undoAction: () => {
        updateData((prev) => ({
          ...prev,
          loans: prev.loans.map((l) =>
            l.id === loanId ? { ...l, payments: l.payments.filter((p) => !addedIds.has(p.id)) } : l
          ),
        }));
        showToast('Undid interest payment');
      },
      receiptAction: () => {
        const msg = composeSimpleReceiptMessage({
          memberName: loan.borrowerName,
          amount: total,
          mode: modeLabel,
          date: payDate,
        });
        openWhatsApp(loan.borrowerPhone, msg);
      },
    });
  };

  const handleQuickPayLoanInterest = (loanId: string) => {
    const loan = data.loans.find((l) => l.id === loanId);
    if (!loan || loan.status !== 'active') return;
    const sum = getLoanLiveSummary(loan);
    setQuickPayBankStep(false);

    if (sum.interestBalanceDue > 0) {
      setPendingQuickPay({
        kind: 'loan',
        loanId,
        title: loan.borrowerName,
        subtitle: 'Money Interest Due',
        amount: sum.interestBalanceDue,
      });
      return;
    }

    if (sum.monthlyInterestOnRemaining <= 0) {
      showToast('No monthly interest to record for this entry.');
      return;
    }

    setPendingQuickPay({
      kind: 'loan',
      loanId,
      title: loan.borrowerName,
      subtitle: `M${sum.nextDueCycle} Interest (${formatShortDate(sum.nextDueDate)}) — Advance`,
      amount: sum.monthlyInterestOnRemaining,
    });
  };

  const executeQuickPayAllForPerson = (
    memberId: string,
    includeInterest: boolean,
    mode: PaymentMode,
    bankAccount?: string
  ) => {
    const member = data.members.find((m) => m.id === memberId);
    const payDate = todayISO();
    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const modeLabel = formatPaymentMode(mode, chosenBank);
    const added: Array<{ chitId: string; month: number; entryId: string }> = [];
    const additionsByChit = new Map<string, Map<number, PaymentEntry>>();
    const addedLoanPayments: Array<{ loanId: string; paymentId: string }> = [];
    const additionsByLoan = new Map<string, LoanPayment[]>();
    let totalPaidNow = 0;

    for (const c of data.chits) {
      if (c.memberId !== memberId) continue;
      for (let m = 1; m <= c.currentMonth; m++) {
        const st = getChitMonthState(c, m);
        if (st.remaining > 0) {
          const entryId = generateId('pay');
          totalPaidNow += st.remaining;
          added.push({ chitId: c.id, month: m, entryId });
          if (!additionsByChit.has(c.id)) additionsByChit.set(c.id, new Map());
          additionsByChit.get(c.id)!.set(m, {
            id: entryId,
            amount: st.remaining,
            date: payDate,
            mode,
            bankAccount: chosenBank,
            note: 'Quick Paid All',
          });
        }
      }
    }

    if (includeInterest) {
      for (const l of data.loans) {
        if (l.memberId !== memberId || l.status !== 'active') continue;
        const { entries, total } = buildPendingInterestPayments(l, payDate, mode, chosenBank);
        if (entries.length > 0) {
          additionsByLoan.set(l.id, entries);
          for (const e of entries) {
            addedLoanPayments.push({ loanId: l.id, paymentId: e.id });
          }
          totalPaidNow += total;
        }
      }
    }

    let isAdvance = false;
    if (added.length === 0 && addedLoanPayments.length === 0) {
      // Already clear for current month — pay the next upcoming month in advance
      for (const c of data.chits) {
        if (c.memberId !== memberId || c.status !== 'active') continue;
        const { nextAdvanceMonth } = getChitAdvanceStatus(c);
        if (nextAdvanceMonth === null) continue;
        const st = getChitMonthState(c, nextAdvanceMonth);
        if (st.remaining > 0) {
          const entryId = generateId('pay');
          totalPaidNow += st.remaining;
          added.push({ chitId: c.id, month: nextAdvanceMonth, entryId });
          if (!additionsByChit.has(c.id)) additionsByChit.set(c.id, new Map());
          additionsByChit.get(c.id)!.set(nextAdvanceMonth, {
            id: entryId,
            amount: st.remaining,
            date: payDate,
            mode,
            bankAccount: chosenBank,
            note: 'Advance Paid',
          });
        }
      }

      if (includeInterest) {
        for (const l of data.loans) {
          if (l.memberId !== memberId || l.status !== 'active') continue;
          const sum = getLoanLiveSummary(l);
          if (sum.monthlyInterestOnRemaining <= 0) continue;
          const paymentId = generateId('lpay');
          const entry: LoanPayment = {
            id: paymentId,
            amount: sum.monthlyInterestOnRemaining,
            date: payDate,
            kind: 'interest',
            mode,
            bankAccount: chosenBank,
            note: `M${sum.nextDueCycle} interest (Advance Paid)`,
            cycleMonth: sum.nextDueCycle,
          };
          additionsByLoan.set(l.id, [entry]);
          addedLoanPayments.push({ loanId: l.id, paymentId });
          totalPaidNow += sum.monthlyInterestOnRemaining;
        }
      }

      if (added.length === 0 && addedLoanPayments.length === 0) {
        showToast('All months are already paid for this person.');
        return;
      }
      isAdvance = true;
    }

    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        const monthMap = additionsByChit.get(c.id);
        if (!monthMap) return c;
        const nextPayments = { ...c.payments };
        for (const [m, entry] of monthMap.entries()) {
          const existing = nextPayments[m] ?? [];
          nextPayments[m] = [...existing, entry];
        }
        return { ...c, payments: nextPayments };
      }),
      loans:
        additionsByLoan.size > 0
          ? prev.loans.map((l) => {
              const entries = additionsByLoan.get(l.id);
              if (!entries) return l;
              return { ...l, payments: [...l.payments, ...entries] };
            })
          : prev.loans,
    }));

    showToast(
      isAdvance
        ? `Paid next month in advance (${formatINR(totalPaidNow)}) via ${modeLabel} ✓`
        : `Paid ${formatINR(totalPaidNow)} via ${modeLabel} ✓`,
      {
        undoAction: () => {
          if (added.length > 0) {
            removePaymentBatch(added);
          }
          if (addedLoanPayments.length > 0) {
            const idsByLoan = new Map<string, Set<string>>();
            for (const item of addedLoanPayments) {
              if (!idsByLoan.has(item.loanId)) idsByLoan.set(item.loanId, new Set());
              idsByLoan.get(item.loanId)!.add(item.paymentId);
            }
            updateData((prev) => ({
              ...prev,
              loans: prev.loans.map((l) => {
                const removeIds = idsByLoan.get(l.id);
                if (!removeIds) return l;
                return { ...l, payments: l.payments.filter((p) => !removeIds.has(p.id)) };
              }),
            }));
          }
          showToast('Undid payment');
        },
        receiptAction: member
          ? () => {
              const msg = composeSimpleReceiptMessage({
                memberName: member.name,
                amount: totalPaidNow,
                mode: modeLabel,
                date: payDate,
              });
              openWhatsApp(member.phone, msg);
            }
          : undefined,
      }
    );
  };

  const handleQuickPayAllForPerson = (memberId: string, includeInterest = false) => {
    const member = data.members.find((m) => m.id === memberId);
    setQuickPayBankStep(false);
    let chitDue = 0;
    let chitDueMonths = 0;
    for (const c of data.chits) {
      if (c.memberId !== memberId) continue;
      for (let m = 1; m <= c.currentMonth; m++) {
        const st = getChitMonthState(c, m);
        if (st.remaining > 0) {
          chitDue += st.remaining;
          chitDueMonths += 1;
        }
      }
    }

    let loanDue = 0;
    if (includeInterest) {
      for (const l of data.loans) {
        if (l.memberId !== memberId || l.status !== 'active') continue;
        const sum = getLoanLiveSummary(l);
        if (sum.interestBalanceDue > 0) loanDue += sum.interestBalanceDue;
      }
    }

    const totalDue = chitDue + loanDue;
    if (totalDue > 0) {
      const parts: string[] = [];
      if (chitDue > 0) parts.push(`${chitDueMonths} chit month${chitDueMonths > 1 ? 's' : ''}`);
      if (loanDue > 0) parts.push('interest due');
      setPendingQuickPay({
        kind: 'person',
        memberId,
        includeInterest,
        title: member?.name ?? 'Member',
        subtitle: `Pay all due (${parts.join(' + ')})`,
        amount: totalDue,
      });
      return;
    }

    // Check advance payment amount
    let advTotal = 0;
    for (const c of data.chits) {
      if (c.memberId !== memberId || c.status !== 'active') continue;
      const { nextAdvanceMonth } = getChitAdvanceStatus(c);
      if (nextAdvanceMonth === null) continue;
      const st = getChitMonthState(c, nextAdvanceMonth);
      if (st.remaining > 0) advTotal += st.remaining;
    }
    if (includeInterest) {
      for (const l of data.loans) {
        if (l.memberId !== memberId || l.status !== 'active') continue;
        const sum = getLoanLiveSummary(l);
        if (sum.monthlyInterestOnRemaining > 0) advTotal += sum.monthlyInterestOnRemaining;
      }
    }

    if (advTotal <= 0) {
      showToast('All months are already paid for this person.');
      return;
    }

    setPendingQuickPay({
      kind: 'person',
      memberId,
      includeInterest,
      title: member?.name ?? 'Member',
      subtitle: 'Next Month in Advance',
      amount: advTotal,
    });
  };

  const handleConfirmQuickPayMode = (mode: PaymentMode, bankAccount?: string) => {
    const req = pendingQuickPay;
    if (!req) return;
    setPendingQuickPay(null);
    setQuickPayBankStep(false);
    if (req.kind === 'chit') {
      executeQuickPayFull(req.chitId, req.month, mode, bankAccount);
    } else if (req.kind === 'chit_months') {
      executeMarkMonthsPaid(req.chitId, req.months, mode, bankAccount);
    } else if (req.kind === 'loan') {
      executeQuickPayLoanInterest(req.loanId, mode, bankAccount);
    } else if (req.kind === 'person') {
      executeQuickPayAllForPerson(req.memberId, req.includeInterest, mode, bankAccount);
    }
  };

  const handleSettlePersonDuesFromPayout = (
    memberId: string,
    date: string,
    mode: PaymentMode,
    bankAccount?: string
  ) => {
    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.memberId !== memberId || c.status !== 'active') return c;
        const nextPayments = { ...c.payments };
        for (let m = 1; m <= c.currentMonth; m++) {
          const st = getChitMonthState(c, m);
          if (st.remaining > 0) {
            const existing = nextPayments[m] ?? [];
            nextPayments[m] = [
              ...existing,
              {
                id: generateId('pay'),
                amount: st.remaining,
                date,
                mode,
                bankAccount: chosenBank,
                note: 'Deducted from payout settlement',
              },
            ];
          }
        }
        return { ...c, payments: nextPayments };
      }),
    }));
  };

  const handleSyncAllMonths = () => {
    let updatedCount = 0;
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.status !== 'active') return c;
        const realM = getRealtimeCurrentMonth(c.startMonth, c.durationMonths);
        if (c.currentMonth !== realM) {
          updatedCount += 1;
          return { ...c, currentMonth: realM };
        }
        return c;
      }),
    }));
    showToast(
      updatedCount > 0
        ? `Synced ${updatedCount} active chit${updatedCount > 1 ? 's' : ''} to current month!`
        : 'All active chits are already up to date.'
    );
  };

  const handleQuickBackup = async () => {
    const res = await exportJsonBackup(data);
    if (res === 'cancelled') return;
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lastBackupAt: new Date().toISOString(),
      },
    }));
    showToast(
      res === 'overwritten'
        ? 'Updated Jade-Backup.json in place ✓'
        : res === 'shared'
        ? 'Backup saved to iCloud / Files ✓'
        : 'Jade-Backup.json downloaded ✓'
    );
  };

  const handleDeletePayment = (chitId: string, month: number, entryId: string) => {
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const existing = c.payments[month] ?? [];
        return {
          ...c,
          payments: {
            ...c.payments,
            [month]: existing.filter((e) => e.id !== entryId),
          },
        };
      }),
    }));
    showToast('Payment entry removed');
  };

  const handleUpdatePaymentMode = (
    chitId: string,
    month: number,
    entryId: string,
    nextMode: PaymentMode,
    bankAccount?: string
  ) => {
    const chosenBank = nextMode === 'Bank' ? bankAccount : undefined;
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const existing = c.payments[month] ?? [];
        return {
          ...c,
          payments: {
            ...c.payments,
            [month]: existing.map((e) =>
              e.id === entryId ? { ...e, mode: nextMode, bankAccount: chosenBank } : e
            ),
          },
        };
      }),
    }));
    showToast(`Updated payment mode to ${formatPaymentMode(nextMode, chosenBank)} ✓`);
  };

  const handleAddBankAccount = (bankName: string) => {
    const clean = bankName.trim();
    if (!clean) return;
    updateData((prev) => {
      const current = getEffectiveBankAccounts(prev.settings.bankAccounts);
      if (current.some((b) => b.toLowerCase() === clean.toLowerCase())) return prev;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          bankAccounts: [...current, clean],
        },
      };
    });
    showToast(`Added bank account "${clean}" ✓`);
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    updateData((prev) => ({ ...prev, settings }));
  };

  const handleClearSampleData = () => {
    if (window.confirm('Clear demo records and start fresh with your own people and chits?')) {
      setData({
        ...createEmptyData(),
        settings: data.settings,
      });
      setSelectedPersonId(null);
      showToast('Started fresh — tap + to add your first person & chit!');
    }
  };

  const selectedPerson = selectedPersonId
    ? data.members.find((m) => m.id === selectedPersonId) ?? null
    : null;
  const selectedPersonChits = selectedPerson
    ? data.chits.filter((c) => c.memberId === selectedPerson.id)
    : [];
  const selectedPersonLoans = selectedPerson
    ? data.loans.filter((l) => l.memberId === selectedPerson.id)
    : [];

  const collectChit = collectTarget
    ? data.chits.find((c) => c.id === collectTarget.chitId) ?? null
    : null;
  const collectMember = collectChit
    ? data.members.find((m) => m.id === collectChit.memberId) ?? null
    : null;

  return (
    <div className="app-shell">
      {toast && (
        <div key={toast.id} className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.receiptAction && (
            <button
              type="button"
              className="toast-btn toast-btn-wa"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => {
                toast.receiptAction?.();
                setToast(null);
              }}
            >
              <MessageCircle size={12} />
              Receipt
            </button>
          )}
          {toast.undoAction && (
            <button
              type="button"
              className="toast-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => {
                toast.undoAction?.();
              }}
            >
              <RotateCcw size={12} />
              Undo
            </button>
          )}
        </div>
      )}

      {/* Top Sticky Bar */}
      <header className="top-bar">
        <button
          type="button"
          className="top-bar-brand"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          aria-label="Go to Home tab"
          onClick={() => {
            setSelectedPersonId(null);
            setActiveTab('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <img src={appIcon} alt="Jade icon" className="top-bar-logo" />
          <div style={{ minWidth: 0 }}>
            <p className="top-bar-title">{data.settings.organizerName || 'Jade'}</p>
          </div>
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            style={{ position: 'relative' }}
            aria-label="Sync across devices"
            title={
              isVaultSyncConfigured(syncConfig)
                ? syncStatus === 'syncing'
                  ? 'Syncing encrypted vault…'
                  : syncStatus === 'dirty'
                  ? 'Unsynced changes — tap to sync'
                  : syncStatus === 'error'
                  ? 'Sync error — tap to view'
                  : 'Encrypted vault synced'
                : 'Sync across devices'
            }
            onClick={() => setShowSyncSheet(true)}
          >
            <RefreshCw
              size={16}
              className={syncStatus === 'syncing' ? 'spin-icon' : ''}
              style={{
                color:
                  isVaultSyncConfigured(syncConfig) && syncStatus === 'error'
                    ? 'var(--status-overdue)'
                    : isVaultSyncConfigured(syncConfig) && syncStatus === 'dirty'
                    ? 'var(--accent-gold)'
                    : undefined,
              }}
            />
          </button>
          <button
            type="button"
            className={`icon-btn ${privacyBlur ? 'primary' : ''}`}
            aria-label={privacyBlur ? 'Show amounts' : 'Hide amounts'}
            title={privacyBlur ? 'Show amounts' : 'Hide amounts'}
            onClick={() => setPrivacyBlur((v) => !v)}
          >
            {privacyBlur ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          {data.settings.passcodeEnabled && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Lock Jade now"
              title="Lock Jade"
              onClick={() => setUnlocked(false)}
            >
              <Lock size={16} />
            </button>
          )}
          {!isVaultSyncConfigured(syncConfig) && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Save backup file"
              title="Save backup"
              onClick={() => {
                void handleQuickBackup();
              }}
            >
              <Save size={17} />
            </button>
          )}
          <button
            type="button"
            className={`icon-btn ${activeTab === 'settings' && !selectedPerson ? 'primary' : ''}`}
            aria-label="Settings and Backup"
            title="Settings"
            onClick={() => {
              setSelectedPersonId(null);
              setActiveTab(activeTab === 'settings' ? 'home' : 'settings');
            }}
          >
            <Settings size={18} />
          </button>
          <button
            type="button"
            className="icon-btn primary"
            aria-label="Add new chit, interest, or payout entry"
            onClick={() => setShowAddChoice(true)}
          >
            <Plus size={20} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="main-content">
        <Suspense
          fallback={
            <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--ink-muted)' }}>
              Loading…
            </div>
          }
        >
        {selectedPerson ? (
          <PersonDetailView
            appData={data}
            member={selectedPerson}
            chits={selectedPersonChits}
            loans={selectedPersonLoans}
            organizerName={data.settings.organizerName}
            onAddBankAccount={handleAddBankAccount}
            backLabel={
              activeTab === 'home'
                ? 'Home'
                : activeTab === 'batches'
                ? 'Batches'
                : activeTab === 'payouts'
                ? 'Payouts'
                : activeTab === 'interest'
                ? 'Interest'
                : activeTab === 'charts'
                ? 'Charts'
                : activeTab === 'settings'
                ? 'Settings'
                : 'People'
            }
            onBack={() => setSelectedPersonId(null)}
            onUpdateMember={handleUpdateMember}
            onDeleteMember={handleDeleteMember}
            onAddChitForPerson={() => setAddChitModal({ open: true, memberId: selectedPerson.id })}
            onAddInterestForPerson={() => setAddLoanModal({ open: true, memberId: selectedPerson.id })}
            onOpenMerge={() => setMergeModal({ open: true, preselectedMemberId: selectedPerson.id })}
            onUpdateChit={handleUpdateChit}
            onAddChits={(newChits) => {
              if (newChits.length === 0) return;
              const addedIds = new Set(newChits.map((c) => c.id));
              updateData((prev) => ({
                ...prev,
                isSampleData: false,
                chits: [...newChits, ...prev.chits],
              }));
              showToast(
                `Updated chit & added ${newChits.length} more chit${newChits.length > 1 ? 's' : ''} ✓`,
                {
                  undoAction: () => {
                    updateData((prev) => ({
                      ...prev,
                      chits: prev.chits.filter((c) => !addedIds.has(c.id)),
                    }));
                    showToast('Removed added chits');
                  },
                }
              );
            }}
            onDeleteChit={handleDeleteChit}
            onUpdateLoan={handleUpdateLoan}
            onDeleteLoan={handleDeleteLoan}
            onQuickPayLoanInterest={handleQuickPayLoanInterest}
            onOpenCollect={(chitId, month) => setCollectTarget({ chitId, month })}
            onQuickPayFull={handleQuickPayFull}
            onMarkMonthsPaid={handleMarkMonthsPaid}
            onMarkMonthsUnpaid={handleMarkMonthsUnpaid}
            onQuickPayAllForPerson={(id) => handleQuickPayAllForPerson(id, true)}
            onSettlePersonDuesFromPayout={handleSettlePersonDuesFromPayout}
            onOpenInterestTab={() => {
              setSelectedPersonId(null);
              setActiveTab('interest');
            }}
            onShowToast={showToast}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            data={data}
            onOpenPerson={(id) => setSelectedPersonId(id)}
            onOpenPeopleTab={() => {
              setPeopleInitialFilter('all');
              setActiveTab('people');
            }}
            onOpenPendingPeople={() => {
              setPeopleInitialFilter('due');
              setSelectedPersonId(null);
              setActiveTab('people');
            }}
            onOpenPendingInterest={() => {
              setInterestInitialDueFilter('due');
              setSelectedPersonId(null);
              setActiveTab('interest');
            }}
            onOpenPayouts={() => setActiveTab('payouts')}
            onOpenAddChit={() => setAddChitModal({ open: true, memberId: null })}
            onOpenInterest={() => {
              setInterestInitialDueFilter('all');
              setActiveTab('interest');
            }}
            onQuickCollect={(chitId, month) => setCollectTarget({ chitId, month })}
            onQuickPayFull={handleQuickPayFull}
            onQuickPayAllForPerson={handleQuickPayAllForPerson}
            onQuickPayLoanInterest={handleQuickPayLoanInterest}
            onMarkChitSettled={handleMarkChitSettled}
            onDeleteChit={handleDeleteChit}
            onSyncAllMonths={handleSyncAllMonths}
            onQuickBackup={handleQuickBackup}
            onClearSampleData={handleClearSampleData}
            onShowToast={showToast}
          />
        ) : activeTab === 'people' ? (
          <PeopleView
            data={data}
            initialFilter={peopleInitialFilter}
            onOpenPerson={(id) => setSelectedPersonId(id)}
            onAddPerson={handleAddMember}
            onUpdateMember={handleUpdateMember}
            onBulkUpdatePhones={handleBulkUpdatePhones}
            onQuickPayFull={handleQuickPayFull}
            onQuickPayAllForPerson={(id) => handleQuickPayAllForPerson(id, true)}
            onOpenMerge={() => setMergeModal({ open: true, preselectedMemberId: null })}
            onShowToast={showToast}
          />
        ) : activeTab === 'batches' ? (
          <BatchesView
            data={data}
            onOpenPerson={(id) => setSelectedPersonId(id)}
            onQuickPayFull={handleQuickPayFull}
            onStartNewBatch={(template, mode = 'batch') =>
              setAddChitModal({
                open: true,
                memberId: null,
                mode,
                template: template ?? null,
              })
            }
          />
        ) : activeTab === 'payouts' ? (
          <PayoutsView
            data={data}
            onOpenPerson={(id) => setSelectedPersonId(id)}
            onOpenAddPayout={() => setAddPayoutModal({ open: true, memberId: null })}
            onMarkChitPayoutPaid={handleMarkChitPayoutPaid}
            onMarkManualPayoutPaid={handleMarkManualPayoutPaid}
            onDeleteManualPayout={handleDeleteManualPayout}
          />
        ) : activeTab === 'interest' ? (
          <InterestView
            loans={data.loans}
            members={data.members}
            initialDueFilter={interestInitialDueFilter}
            organizerName={data.settings.organizerName}
            organizerUpi={data.settings.organizerUpi}
            bankAccounts={data.settings.bankAccounts}
            onAddBankAccount={handleAddBankAccount}
            onOpenPersonForLoan={handleOpenPersonForLoan}
            onAddLoan={handleAddLoan}
            onUpdateLoan={handleUpdateLoan}
            onDeleteLoan={handleDeleteLoan}
            onQuickPayLoanInterest={handleQuickPayLoanInterest}
            onShowToast={showToast}
          />
        ) : activeTab === 'charts' ? (
          <ChartsView chits={data.chits} members={data.members} onShowToast={showToast} />
        ) : (
          <SettingsView
            data={data}
            syncConfigured={isVaultSyncConfigured(syncConfig)}
            syncStatus={syncStatus}
            lastVaultSyncAt={syncConfig.lastSyncedAt}
            onOpenSyncSheet={() => setShowSyncSheet(true)}
            onUpdateSettings={handleUpdateSettings}
            onBulkUpdatePhones={handleBulkUpdatePhones}
            onAddPerson={handleAddMember}
            onReplaceAllData={(next) => {
              setData(next);
              setSelectedPersonId(null);
            }}
            onLockNow={() => setUnlocked(false)}
            onShowToast={showToast}
          />
        )}
        </Suspense>
      </main>

      {/* Bottom 6-Tab iOS Navigation Bar */}
      <nav className="tab-bar" aria-label="Main navigation">
        {(
          [
            ['home', 'Home', Home],
            ['people', 'People', Users],
            ['batches', 'Batches', Layers],
            ['payouts', 'Payouts', Award],
            ['interest', 'Interest', Percent],
            ['charts', 'Charts', Calculator],
          ] as Array<[MainTab, string, React.FC<{ size?: number }>]>
        ).map(([key, label, Icon]) => {
          const isActive = activeTab === key && !selectedPerson;
          const isPeopleActive = key === 'people' && Boolean(selectedPerson);
          return (
            <button
              key={key}
              type="button"
              className={`tab-item ${isActive || isPeopleActive ? 'active' : ''}`}
              onClick={() => {
                if (key === 'people') setPeopleInitialFilter('all');
                if (key === 'interest') setInterestInitialDueFilter('all');
                setSelectedPersonId(null);
                setActiveTab(key);
              }}
            >
              <span className="tab-icon-wrap">
                <Icon size={19} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Modals */}
      <Suspense fallback={null}>
        {showSyncSheet && (
          <SyncSheet
            open={showSyncSheet}
            onClose={() => setShowSyncSheet(false)}
            data={data}
            syncConfig={syncConfig}
            syncStatus={syncStatus}
            syncError={syncError}
            onUpdateSyncConfig={(nextCfg) => {
              setSyncConfig(nextCfg);
              syncConfigRef.current = nextCfg;
              if (!isVaultSyncConfigured(nextCfg)) {
                setSyncStatus('idle');
                setSyncError(null);
              }
            }}
            onTriggerSync={(mode, overrideCfg) => triggerVaultSync(mode, overrideCfg, false)}
            onApplyMergedData={(next, toastMsg) => {
              setData(next);
              setSelectedPersonId(null);
              showToast(toastMsg);
            }}
            onRestoreCloudBackup={async (restored, toastMsg) => {
              skipNextAutoPushRef.current = true;
              dataRef.current = restored;
              setData(restored);
              setSelectedPersonId(null);
              if (isVaultSyncConfigured(syncConfigRef.current)) {
                await triggerVaultSync('push', syncConfigRef.current, true);
              }
              showToast(toastMsg);
            }}
            onMarkBackupSaved={() => {
              updateData((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  lastBackupAt: new Date().toISOString(),
                },
              }));
            }}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      <BottomSheet
        open={showAddChoice}
        onClose={() => setShowAddChoice(false)}
        title={selectedPerson ? `Add for ${selectedPerson.name}` : 'Add New'}
      >
        <div className="list-stack" style={{ gap: 10 }}>
          <button
            type="button"
            className="card card-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              textAlign: 'left',
              padding: '15px 16px',
            }}
            onClick={() => {
              setShowAddChoice(false);
              setAddChitModal({ open: true, memberId: selectedPerson?.id ?? null, mode: 'single' });
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'var(--brand-primary-soft)',
                  color: 'var(--brand-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Users size={20} />
              </span>
              <div>
                <p className="row-title" style={{ fontSize: 15 }}>
                  Add New Chit
                </p>
                <p className="row-meta">
                  ₹1L–₹15L Standard (20 mos) or ₹3L / ₹6L Fixed (25 mos)
                </p>
              </div>
            </div>
            <Plus size={18} color="var(--brand-primary-text)" style={{ flexShrink: 0 }} />
          </button>

          {!selectedPerson && (
            <button
              type="button"
              className="card card-interactive"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                textAlign: 'left',
                padding: '15px 16px',
              }}
              onClick={() => {
                setShowAddChoice(false);
                setAddChitModal({ open: true, memberId: null, mode: 'batch' });
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'var(--brand-primary-soft)',
                    color: 'var(--brand-primary-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Layers size={20} />
                </span>
                <div>
                  <p className="row-title" style={{ fontSize: 15 }}>
                    Start New Batch (Multiple People)
                  </p>
                  <p className="row-meta">
                    Add multiple people at once to the same chit; track payouts individually
                  </p>
                </div>
              </div>
              <Plus size={18} color="var(--brand-primary-text)" style={{ flexShrink: 0 }} />
            </button>
          )}

          <button
            type="button"
            className="card card-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              textAlign: 'left',
              padding: '15px 16px',
              background: 'var(--brand-gold-soft)',
              borderColor: 'rgba(184, 134, 45, 0.28)',
            }}
            onClick={() => {
              setShowAddChoice(false);
              setAddLoanModal({ open: true, memberId: selectedPerson?.id ?? null });
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'rgba(184, 134, 45, 0.18)',
                  color: 'var(--brand-gold-ink-strong)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Percent size={20} />
              </span>
              <div>
                <p className="row-title" style={{ fontSize: 15, color: 'var(--brand-gold-ink)' }}>
                  Add Money on Interest
                </p>
                <p className="row-meta" style={{ color: 'var(--brand-gold-ink)' }}>
                  Principal, monthly/yearly %, exact date taken
                </p>
              </div>
            </div>
            <Plus size={18} color="var(--brand-gold-ink-strong)" style={{ flexShrink: 0 }} />
          </button>

          <button
            type="button"
            className="card card-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              textAlign: 'left',
              padding: '15px 16px',
            }}
            onClick={() => {
              setShowAddChoice(false);
              setAddPayoutModal({ open: true, memberId: selectedPerson?.id ?? null });
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'var(--status-paid-bg)',
                  color: 'var(--status-paid)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Award size={20} />
              </span>
              <div>
                <p className="row-title" style={{ fontSize: 15 }}>
                  Add to Payout List
                </p>
                <p className="row-meta">
                  Add multiple people by month as Need to Pay or Paid
                </p>
              </div>
            </div>
            <Plus size={18} color="var(--status-paid)" style={{ flexShrink: 0 }} />
          </button>
        </div>
      </BottomSheet>

      <Suspense fallback={null}>
        {addChitModal.open && (
          <AddChitSheet
            open={addChitModal.open}
            members={data.members}
            defaultMemberId={addChitModal.memberId}
            initialMode={addChitModal.mode ?? 'single'}
            prefillTemplate={addChitModal.template ?? null}
            bankAccounts={data.settings.bankAccounts}
            onAddBankAccount={handleAddBankAccount}
            onClose={() => setAddChitModal({ open: false })}
            onCreateChits={handleCreateChits}
          />
        )}

        {addLoanModal.open && (
          <AddLoanSheet
            open={addLoanModal.open}
            members={data.members}
            defaultMemberId={addLoanModal.memberId}
            onClose={() => setAddLoanModal({ open: false })}
            onCreateLoan={(loan) => {
              handleAddLoan(loan);
              showToast(`Added ${formatINR(loan.principal)} interest entry for ${loan.borrowerName} ✓`);
            }}
          />
        )}

        {addPayoutModal.open && (
          <AddPayoutSheet
            open={addPayoutModal.open}
            appData={data}
            members={data.members}
            chits={data.chits}
            preselectedMemberId={addPayoutModal.memberId}
            bankAccounts={data.settings.bankAccounts}
            onAddBankAccount={handleAddBankAccount}
            onClose={() => setAddPayoutModal({ open: false })}
            onSubmit={handleSavePayouts}
          />
        )}

        {mergeModal.open && (
          <MergePeopleSheet
            open={mergeModal.open}
            members={data.members}
            chits={data.chits}
            loans={data.loans}
            preselectedMemberId={mergeModal.preselectedMemberId}
            onClose={() => setMergeModal({ open: false })}
            onConfirmMerge={handleMergePeople}
          />
        )}

        {Boolean(collectTarget) && (
          <PaymentSheet
            open={Boolean(collectTarget)}
            chit={collectChit}
            member={collectMember}
            month={collectTarget?.month ?? 1}
            organizerName={data.settings.organizerName}
            bankAccounts={data.settings.bankAccounts}
            onAddBankAccount={handleAddBankAccount}
            onClose={() => setCollectTarget(null)}
            onAddMultiMonthPayment={handleAddMultiMonthPayment}
            onDeletePayment={handleDeletePayment}
            onUpdatePaymentMode={handleUpdatePaymentMode}
          />
        )}
      </Suspense>

      {/* Instant 1-Tap Payment Mode Picker (UPI / Cash / Bank + Bank Account) whenever clicking Paid */}
      <BottomSheet
        open={Boolean(pendingQuickPay)}
        onClose={() => {
          setPendingQuickPay(null);
          setQuickPayBankStep(false);
        }}
        title="How was this paid?"
      >
        {pendingQuickPay && (
          <div className="list-stack" style={{ gap: 13 }}>
            <div
              className="card"
              style={{
                background: 'var(--bg-subtle)',
                padding: '11px 13px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <p className="row-title" style={{ fontSize: 15 }}>
                  {pendingQuickPay.title}
                </p>
                <p className="row-meta">{pendingQuickPay.subtitle}</p>
              </div>
              <span
                className="num"
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: 'var(--brand-primary-text)',
                  flexShrink: 0,
                }}
              >
                {formatINR(pendingQuickPay.amount)}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 9 }}>
              {(
                [
                  ['UPI', 'GPay / PhonePe', Smartphone],
                  ['Cash', 'In hand', Banknote],
                  ['Bank', 'Pick account', Building2],
                ] as Array<[PaymentMode, string, React.FC<{ size?: number }>]>
              ).map(([modeKey, sub, Icon]) => {
                const isBankActive = modeKey === 'Bank' && quickPayBankStep;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    className="card card-interactive"
                    style={{
                      padding: '14px 8px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      textAlign: 'center',
                      borderColor: isBankActive ? 'var(--brand-primary)' : 'var(--border-strong)',
                      background: isBankActive ? 'var(--brand-primary-soft)' : undefined,
                    }}
                    onClick={() => {
                      if (modeKey === 'Bank') {
                        setQuickPayBankStep(true);
                      } else {
                        handleConfirmQuickPayMode(modeKey);
                      }
                    }}
                  >
                    <span
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        background: isBankActive ? 'var(--brand-primary)' : 'var(--brand-primary-soft)',
                        color: isBankActive ? '#ffffff' : 'var(--brand-primary-text)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon size={20} />
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-primary)' }}>
                      {modeKey}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{sub}</span>
                  </button>
                );
              })}
            </div>

            {quickPayBankStep && (
              <BankAccountPicker
                bankAccounts={data.settings.bankAccounts}
                onSelect={(acc) => handleConfirmQuickPayMode('Bank', acc)}
                onAddBankAccount={handleAddBankAccount}
                label="Received in Which Bank Account?"
                instantAction
              />
            )}
          </div>
        )}
      </BottomSheet>

      {/* 1-Tap Private Data Import Confirmation Sheet */}
      <BottomSheet
        open={Boolean(pendingImport)}
        onClose={() => {
          setPendingImport(null);
          window.history.replaceState(null, '', window.location.pathname);
        }}
        title="Load Your Real Ledger"
      >
        {pendingImport && (
          <div className="list-stack" style={{ gap: 14 }}>
            <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.18)' }}>
              <p className="row-title" style={{ color: 'var(--brand-primary)', marginBottom: 6 }}>
                Ready to Import Private Data
              </p>
              <p className="row-meta num" style={{ color: 'var(--ink-primary)' }}>
                • <strong>{pendingImport.members.length}</strong> People<br />
                • <strong>{pendingImport.chits.length}</strong> Chits (with Start Dates & Paid Out flags)<br />
                • <strong>{pendingImport.loans.length}</strong> Money Interest entries
              </p>
              <p className="helper-text" style={{ marginTop: 8 }}>
                This saves privately on your iPhone only (never stored publicly on GitHub) and clears the link from your address bar.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() => {
                setData({
                  ...pendingImport,
                  settings: {
                    ...data.settings,
                    ...pendingImport.settings,
                    gistToken: data.settings.gistToken,
                  },
                });
                setPendingImport(null);
                setSelectedPersonId(null);
                setActiveTab('people');
                window.history.replaceState(null, '', window.location.pathname);
                showToast(
                  `Loaded ${pendingImport.members.length} people & ${pendingImport.chits.length} chits!`
                );
              }}
            >
              Load Into My iPhone Now
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};

export default App;
