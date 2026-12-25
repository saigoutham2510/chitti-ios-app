import type {
  AppData,
  LoanPayment,
  ManualPayout,
  Member,
  MoneyLoan,
  PaymentEntry,
  PersonChit,
} from '../types';
import { normalizeChitRecord } from './storage';

export interface MergeSummary {
  addedPeople: number;
  addedChits: number;
  addedChitPayments: number;
  addedLoans: number;
  addedLoanPayments: number;
  addedPayouts: number;
  replacedSampleData: boolean;
}

function mergeMember(local: Member, incoming: Member): Member {
  let pendingInterest = local.pendingInterest;
  if (incoming.pendingInterest && local.pendingInterest) {
    pendingInterest =
      incoming.pendingInterest.updatedAt >= local.pendingInterest.updatedAt
        ? incoming.pendingInterest
        : local.pendingInterest;
  } else if (incoming.pendingInterest) {
    pendingInterest = incoming.pendingInterest;
  }
  return {
    ...local,
    name: incoming.name || local.name,
    phone: incoming.phone || local.phone,
    referredBy: incoming.referredBy || local.referredBy,
    notes: incoming.notes || local.notes,
    pendingInterest,
  };
}

function mergePaymentEntries(
  localList: PaymentEntry[],
  incomingList: PaymentEntry[]
): { merged: PaymentEntry[]; addedCount: number } {
  const byId = new Map<string, PaymentEntry>();
  for (const e of localList) byId.set(e.id, e);
  let addedCount = 0;
  for (const e of incomingList) {
    if (!byId.has(e.id)) {
      byId.set(e.id, e);
      addedCount += 1;
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date));
  return { merged, addedCount };
}

function mergeChit(
  local: PersonChit,
  incoming: PersonChit
): { merged: PersonChit; addedPayments: number } {
  const maxDur = Math.max(local.durationMonths, incoming.durationMonths);
  const mergedPayments: Record<number, PaymentEntry[]> = {};
  let addedPayments = 0;

  for (let m = 1; m <= maxDur; m++) {
    const lList = local.payments[m] ?? [];
    const rList = incoming.payments[m] ?? [];
    if (lList.length === 0 && rList.length === 0) continue;
    const { merged, addedCount } = mergePaymentEntries(lList, rList);
    mergedPayments[m] = merged;
    addedPayments += addedCount;
  }

  const customPayouts =
    local.customPayouts || incoming.customPayouts
      ? { ...(local.customPayouts ?? {}), ...(incoming.customPayouts ?? {}) }
      : undefined;

  const merged: PersonChit = normalizeChitRecord({
    ...local,
    ...incoming,
    // Keep progression / payout states if either phone recorded them
    currentMonth: Math.max(local.currentMonth, incoming.currentMonth),
    liftMonth: incoming.liftMonth ?? local.liftMonth ?? null,
    scheduledPayoutMonth: incoming.scheduledPayoutMonth ?? local.scheduledPayoutMonth,
    payoutDisbursed: Boolean(local.payoutDisbursed || incoming.payoutDisbursed),
    payoutDate: incoming.payoutDate || local.payoutDate,
    payoutMode: incoming.payoutMode || local.payoutMode,
    suretyNote: incoming.suretyNote || local.suretyNote,
    notes: incoming.notes || local.notes,
    status:
      local.status === 'completed' || incoming.status === 'completed' ? 'completed' : 'active',
    customPayouts,
    payments: mergedPayments,
  });

  return { merged, addedPayments };
}

function mergeLoanPayments(
  localList: LoanPayment[],
  incomingList: LoanPayment[]
): { merged: LoanPayment[]; addedCount: number } {
  const byId = new Map<string, LoanPayment>();
  for (const p of localList) byId.set(p.id, p);
  let addedCount = 0;
  for (const p of incomingList) {
    if (!byId.has(p.id)) {
      byId.set(p.id, p);
      addedCount += 1;
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date));
  return { merged, addedCount };
}

function mergeLoan(
  local: MoneyLoan,
  incoming: MoneyLoan
): { merged: MoneyLoan; addedPayments: number } {
  const { merged: payments, addedCount } = mergeLoanPayments(local.payments, incoming.payments);
  return {
    merged: {
      ...local,
      ...incoming,
      memberId: incoming.memberId || local.memberId,
      borrowerPhone: incoming.borrowerPhone || local.borrowerPhone,
      suretyNote: incoming.suretyNote || local.suretyNote,
      status:
        local.status === 'closed' || incoming.status === 'closed' ? 'closed' : 'active',
      payments,
    },
    addedPayments: addedCount,
  };
}

function mergeManualPayout(local: ManualPayout, incoming: ManualPayout): ManualPayout {
  const isPaid = local.status === 'paid' || incoming.status === 'paid';
  return {
    ...local,
    ...incoming,
    status: isPaid ? 'paid' : 'pending',
    payoutDate: isPaid ? incoming.payoutDate || local.payoutDate : incoming.payoutDate || local.payoutDate,
    note: incoming.note || local.note,
  };
}

/**
 * Keeps device-local lock / appearance settings intact while applying incoming shared settings.
 */
export function applyDeviceLocalSettings(local: AppData, target: AppData): AppData {
  const bankSet = new Set<string>();
  const mergedBanks: string[] = [];
  for (const name of [
    ...(target.settings.bankAccounts ?? []),
    ...(local.settings.bankAccounts ?? []),
  ]) {
    const clean = name.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!bankSet.has(key)) {
      bankSet.add(key);
      mergedBanks.push(clean);
    }
  }

  return {
    ...target,
    settings: {
      ...target.settings,
      passcodeEnabled: local.settings.passcodeEnabled,
      passcode: local.settings.passcode,
      biometricEnabled: local.settings.biometricEnabled,
      themeMode: local.settings.themeMode ?? target.settings.themeMode,
      defaultPaymentMode:
        local.settings.defaultPaymentMode ?? target.settings.defaultPaymentMode,
      bankAccounts: mergedBanks.length > 0 ? mergedBanks : target.settings.bankAccounts,
      gistToken: local.settings.gistToken,
      gistId: local.settings.gistId,
      lastBackupAt: local.settings.lastBackupAt ?? target.settings.lastBackupAt,
      lastSyncedAt: new Date().toISOString(),
    },
  };
}

/**
 * Conflict-safe two-way merge between local ledger and incoming ledger (GitHub or iCloud file).
 * Preserves concurrent payments logged on different phones without overwriting either side.
 */
export function smartMergeAppData(
  local: AppData,
  incoming: AppData
): { merged: AppData; summary: MergeSummary } {
  // If local is still demo data and incoming is real, adopt incoming cleanly
  if (local.isSampleData && !incoming.isSampleData) {
    return {
      merged: applyDeviceLocalSettings(local, incoming),
      summary: {
        addedPeople: incoming.members.length,
        addedChits: incoming.chits.length,
        addedChitPayments: 0,
        addedLoans: incoming.loans.length,
        addedLoanPayments: 0,
        addedPayouts: (incoming.extraPayouts ?? []).length,
        replacedSampleData: true,
      },
    };
  }

  // If incoming is demo data and local is real, keep local untouched
  if (!local.isSampleData && incoming.isSampleData) {
    return {
      merged: local,
      summary: {
        addedPeople: 0,
        addedChits: 0,
        addedChitPayments: 0,
        addedLoans: 0,
        addedLoanPayments: 0,
        addedPayouts: 0,
        replacedSampleData: false,
      },
    };
  }

  const summary: MergeSummary = {
    addedPeople: 0,
    addedChits: 0,
    addedChitPayments: 0,
    addedLoans: 0,
    addedLoanPayments: 0,
    addedPayouts: 0,
    replacedSampleData: false,
  };

  // 1) Members
  const memberMap = new Map<string, Member>();
  for (const m of local.members) memberMap.set(m.id, m);
  for (const m of incoming.members) {
    const existing = memberMap.get(m.id);
    if (!existing) {
      memberMap.set(m.id, m);
      summary.addedPeople += 1;
    } else {
      memberMap.set(m.id, mergeMember(existing, m));
    }
  }

  // 2) Chits
  const chitMap = new Map<string, PersonChit>();
  for (const c of local.chits) chitMap.set(c.id, normalizeChitRecord(c));
  for (const c of incoming.chits) {
    const cleanIncoming = normalizeChitRecord(c);
    const existing = chitMap.get(cleanIncoming.id);
    if (!existing) {
      chitMap.set(cleanIncoming.id, cleanIncoming);
      summary.addedChits += 1;
    } else {
      const { merged, addedPayments } = mergeChit(existing, cleanIncoming);
      chitMap.set(cleanIncoming.id, merged);
      summary.addedChitPayments += addedPayments;
    }
  }

  // 3) Loans
  const loanMap = new Map<string, MoneyLoan>();
  for (const l of local.loans) loanMap.set(l.id, l);
  for (const l of incoming.loans) {
    const existing = loanMap.get(l.id);
    if (!existing) {
      loanMap.set(l.id, l);
      summary.addedLoans += 1;
    } else {
      const { merged, addedPayments } = mergeLoan(existing, l);
      loanMap.set(l.id, merged);
      summary.addedLoanPayments += addedPayments;
    }
  }

  // 4) Extra / Manual Payouts
  const payoutMap = new Map<string, ManualPayout>();
  for (const p of local.extraPayouts ?? []) payoutMap.set(p.id, p);
  for (const p of incoming.extraPayouts ?? []) {
    const existing = payoutMap.get(p.id);
    if (!existing) {
      payoutMap.set(p.id, p);
      summary.addedPayouts += 1;
    } else {
      payoutMap.set(p.id, mergeManualPayout(existing, p));
    }
  }

  const merged: AppData = applyDeviceLocalSettings(local, {
    version: 2,
    isSampleData: false,
    members: Array.from(memberMap.values()),
    chits: Array.from(chitMap.values()),
    loans: Array.from(loanMap.values()),
    extraPayouts: Array.from(payoutMap.values()),
    settings: incoming.settings,
  });

  return { merged, summary };
}

export function formatMergeSummary(summary: MergeSummary): string {
  if (summary.replacedSampleData) {
    return `Loaded ${summary.addedPeople} people & ${summary.addedChits} chits`;
  }
  const parts: string[] = [];
  if (summary.addedPeople > 0) parts.push(`+${summary.addedPeople} people`);
  if (summary.addedChits > 0) parts.push(`+${summary.addedChits} chits`);
  if (summary.addedChitPayments > 0) parts.push(`+${summary.addedChitPayments} chit pmts`);
  if (summary.addedLoans > 0) parts.push(`+${summary.addedLoans} interest`);
  if (summary.addedLoanPayments > 0) parts.push(`+${summary.addedLoanPayments} int pmts`);
  if (summary.addedPayouts > 0) parts.push(`+${summary.addedPayouts} payouts`);
  return parts.length > 0 ? parts.join(', ') : 'Merged changes';
}
