import type { AppData, PaymentEntry, PaymentMode, PersonChit, PresetPlan } from '../types';

export function formatPaymentMode(
  mode: PaymentMode,
  bankAccount?: string,
  compact = false
): string {
  if (mode === 'Bank' && bankAccount?.trim()) {
    const clean = bankAccount.trim();
    return compact ? clean : `Bank • ${clean}`;
  }
  return mode;
}

/**
 * Exact fixed-chart presets from Chitti.xlsx:
 * - 20 months, Base = 5% of Chit Value
 * - Month 1 Payout = 95% of Chit Value, rising +1% each month to 114% in Month 20
 * - Post-lift extra = +1% per month starting from the month AFTER lifting
 */
export const PRESET_PLANS: PresetPlan[] = [
  {
    key: '1L',
    label: '₹1 Lakh Chit',
    shortLabel: '₹1L',
    chitValue: 100000,
    durationMonths: 20,
    baseInstallment: 5000,
    postLiftExtra: 1000,
    month1Payout: 95000,
    monthlyIncrement: 1000,
  },
  {
    key: '2L',
    label: '₹2 Lakh Chit',
    shortLabel: '₹2L',
    chitValue: 200000,
    durationMonths: 20,
    baseInstallment: 10000,
    postLiftExtra: 2000,
    month1Payout: 190000,
    monthlyIncrement: 2000,
  },
  {
    key: '5L',
    label: '₹5 Lakh Chit',
    shortLabel: '₹5L',
    chitValue: 500000,
    durationMonths: 20,
    baseInstallment: 25000,
    postLiftExtra: 5000,
    month1Payout: 475000,
    monthlyIncrement: 5000,
  },
  {
    key: '10L',
    label: '₹10 Lakh Chit',
    shortLabel: '₹10L',
    chitValue: 1000000,
    durationMonths: 20,
    baseInstallment: 50000,
    postLiftExtra: 10000,
    month1Payout: 950000,
    monthlyIncrement: 10000,
  },
];

export const FIXED_25_DURATION = 25;

/**
 * Official ₹3,00,000 Fixed (25-Month, ₹15,750/mo) Payout Chart:
 * M1–M5: ₹3,00,000 | M6: ₹3,10,000 | M7–M14: +₹5,000/mo up to ₹3,50,000 |
 * M15–M21: +₹10,000/mo up to ₹4,20,000 | M22–M25: +₹15,000/mo up to ₹4,80,000.
 */
export const FIXED_3L_25M_PAYOUTS: Record<number, number> = {
  1: 300000,
  2: 300000,
  3: 300000,
  4: 300000,
  5: 300000,
  6: 310000,
  7: 315000,
  8: 320000,
  9: 325000,
  10: 330000,
  11: 335000,
  12: 340000,
  13: 345000,
  14: 350000,
  15: 360000,
  16: 370000,
  17: 380000,
  18: 390000,
  19: 400000,
  20: 410000,
  21: 420000,
  22: 435000,
  23: 450000,
  24: 465000,
  25: 480000,
};

/**
 * Official ₹6,00,000 Fixed (25-Month, ₹32,000/mo default) Payout Chart (exact 2× of ₹3L Fixed):
 * M1–M5: ₹6,00,000 | M6: ₹6,20,000 | M7–M14: +₹10,000/mo up to ₹7,00,000 |
 * M15–M21: +₹20,000/mo up to ₹8,40,000 | M22–M25: +₹30,000/mo up to ₹9,60,000.
 */
export const FIXED_6L_25M_PAYOUTS: Record<number, number> = {
  1: 600000,
  2: 600000,
  3: 600000,
  4: 600000,
  5: 600000,
  6: 620000,
  7: 630000,
  8: 640000,
  9: 650000,
  10: 660000,
  11: 670000,
  12: 680000,
  13: 690000,
  14: 700000,
  15: 720000,
  16: 740000,
  17: 760000,
  18: 780000,
  19: 800000,
  20: 820000,
  21: 840000,
  22: 870000,
  23: 900000,
  24: 930000,
  25: 960000,
};

export interface FixedPlanOption {
  chitValue: number;
  shortLabel: string;
  label: string;
  defaultMonthly: number;
  payouts: Record<number, number>;
}

export const FIXED_25_PLAN_OPTIONS: FixedPlanOption[] = [
  {
    chitValue: 300000,
    shortLabel: '₹3L',
    label: '₹3 Lakhs Fixed',
    defaultMonthly: 15750,
    payouts: FIXED_3L_25M_PAYOUTS,
  },
  {
    chitValue: 600000,
    shortLabel: '₹6L',
    label: '₹6 Lakhs Fixed',
    defaultMonthly: 32000,
    payouts: FIXED_6L_25M_PAYOUTS,
  },
];

export function isFixedChitValue(chitValue: number): boolean {
  const v = Math.round(Number(chitValue) || 0);
  return v === 300000 || v === 600000;
}

export function isFixedChit(chit: { chitValue: number; durationMonths: number }): boolean {
  return (
    Math.round(Number(chit.durationMonths) || 0) === FIXED_25_DURATION &&
    isFixedChitValue(chit.chitValue)
  );
}

export function getFixedDefaultMonthly(chitValue: number): number {
  const v = Math.round(Number(chitValue) || 0);
  if (v === 600000) return 32000;
  return 15750;
}

export function getFixedOfficialPayouts(chitValue: number): Record<number, number> | undefined {
  const v = Math.round(Number(chitValue) || 0);
  if (v === 300000) return FIXED_3L_25M_PAYOUTS;
  if (v === 600000) return FIXED_6L_25M_PAYOUTS;
  return undefined;
}

export function getChitDisplayName(chit: Pick<PersonChit, 'chitValue' | 'label'>): string {
  const base = `${formatCompactINR(chit.chitValue)} Chit`;
  return chit.label ? `${base} (${chit.label})` : base;
}

export function getMonthPayout(
  plan: Pick<PersonChit, 'month1Payout' | 'monthlyIncrement' | 'customPayouts'> &
    Partial<Pick<PersonChit, 'chitValue' | 'durationMonths'>>,
  month: number
): number {
  if (plan.customPayouts && typeof plan.customPayouts[month] === 'number') {
    return plan.customPayouts[month];
  }
  if (Math.round(Number(plan.durationMonths) || 0) === FIXED_25_DURATION) {
    const official = getFixedOfficialPayouts(plan.chitValue ?? 0);
    if (official && typeof official[month] === 'number') {
      return official[month];
    }
  }
  return plan.month1Payout + (month - 1) * plan.monthlyIncrement;
}

/**
 * Post-lift installment rule:
 * If lifted in Month L, the extra post-lift amount starts from Month L + 1.
 * Example (1L): Lift in Month 4 -> Month 1..4 pay ₹5,000; Month 5..20 pay ₹6,000.
 */
export function getChitDueForMonth(
  plan: Pick<PersonChit, 'baseInstallment' | 'postLiftExtra'>,
  liftMonth: number | null | undefined,
  month: number
): number {
  if (liftMonth != null && month > liftMonth) {
    return plan.baseInstallment + plan.postLiftExtra;
  }
  return plan.baseInstallment;
}

export function getChitPaymentsForMonth(chit: PersonChit, month: number): PaymentEntry[] {
  return chit.payments[month] ?? [];
}

export function getChitPaidForMonth(chit: PersonChit, month: number): number {
  return getChitPaymentsForMonth(chit, month).reduce((sum, p) => sum + p.amount, 0);
}

export type ChitPaymentStatus = 'paid' | 'partial' | 'pending' | 'upcoming';

export interface ChitMonthState {
  due: number;
  paid: number;
  remaining: number;
  status: ChitPaymentStatus;
  isPostLiftRate: boolean;
  dueDay: number;
  dueDateISO: string;
  isLate: boolean;
  wasPaidLate: boolean;
  lateDays: number;
  lastPaymentDate: string | null;
}

export function getChitMonthDueDateISO(
  chit: Pick<PersonChit, 'startMonth' | 'dueDay'>,
  month: number
): string {
  const ym = getCalendarYearMonth(chit.startMonth, month);
  const safeDay = Math.max(1, Math.min(28, Math.round(chit.dueDay) || 10));
  return `${ym}-${String(safeDay).padStart(2, '0')}`;
}

export function getChitMonthState(
  chit: PersonChit,
  month: number,
  _asOfDate = todayISO()
): ChitMonthState {
  const due = getChitDueForMonth(chit, chit.liftMonth, month);
  const entries = getChitPaymentsForMonth(chit, month);
  const paid = entries.reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, due - paid);
  const isPostLiftRate =
    chit.liftMonth != null && month > chit.liftMonth && chit.postLiftExtra > 0;
  const dueDay = Math.max(1, Math.min(28, Math.round(chit.dueDay) || 10));
  const dueDateISO = getChitMonthDueDateISO(chit, month);

  let lastPaymentDate: string | null = null;
  for (const p of entries) {
    if (p.date && (!lastPaymentDate || p.date > lastPaymentDate)) {
      lastPaymentDate = p.date;
    }
  }

  let status: ChitPaymentStatus;
  if (paid >= due) {
    status = 'paid';
  } else if (paid > 0) {
    status = 'partial';
  } else if (month > chit.currentMonth) {
    status = 'upcoming';
  } else {
    status = 'pending';
  }

  // No within-month "Late" status — unpaid installments are simply Due (and carry over when the month changes).
  const isLate = false;
  const wasPaidLate = false;
  const lateDays = 0;

  return {
    due,
    paid,
    remaining,
    status,
    isPostLiftRate,
    dueDay,
    dueDateISO,
    isLate,
    wasPaidLate,
    lateDays,
    lastPaymentDate,
  };
}

export function getCalendarYearMonth(startMonth: string, monthIndex: number): string {
  const [yStr, mStr] = startMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const startM = (Number(mStr) || 1) - 1;
  const d = new Date(year, startM + (monthIndex - 1), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getCalendarMonthLabel(startMonth: string, monthIndex: number): string {
  const [yStr, mStr] = startMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const startM = (Number(mStr) || 1) - 1;
  const d = new Date(year, startM + (monthIndex - 1), 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function getChitPayoutMonthLabel(
  chit: Pick<PersonChit, 'startMonth' | 'liftMonth' | 'payoutDisbursed' | 'payoutDate'>
): string | null {
  if (chit.payoutDate && /^\d{4}-\d{2}/.test(chit.payoutDate)) {
    return getCalendarMonthLabel(chit.payoutDate.slice(0, 7), 1);
  }
  if (chit.liftMonth != null) {
    return getCalendarMonthLabel(chit.startMonth, chit.liftMonth);
  }
  return null;
}

export function getEndMonthLabel(startMonth: string, durationMonths: number): string {
  return getCalendarMonthLabel(startMonth, durationMonths);
}

export function getRealtimeCurrentMonth(startMonth: string, durationMonths: number): number {
  const [yStr, mStr] = startMonth.split('-');
  const year = Number(yStr);
  const startM = Number(mStr);
  if (!year || !startM) return 1;
  const now = new Date();
  const diff = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - startM) + 1;
  return Math.max(1, Math.min(durationMonths, diff));
}

export interface ChitLifetimeSummary {
  totalPayableFullTerm: number;
  totalDueTillCurrent: number;
  totalPaid: number;
  overdueTillCurrent: number;
  firstPendingMonth: number | null;
  liftPayout: number | null;
  monthsPaidCount: number;
}

export function getChitLifetimeSummary(chit: PersonChit): ChitLifetimeSummary {
  let totalPayableFullTerm = 0;
  let totalDueTillCurrent = 0;
  let totalPaid = 0;
  let monthsPaidCount = 0;
  let firstPendingMonth: number | null = null;

  for (let m = 1; m <= chit.durationMonths; m++) {
    const due = getChitDueForMonth(chit, chit.liftMonth, m);
    const paid = getChitPaidForMonth(chit, m);
    totalPayableFullTerm += due;
    if (m <= chit.currentMonth) {
      totalDueTillCurrent += due;
      if (paid < due && firstPendingMonth === null) {
        firstPendingMonth = m;
      }
    }
    totalPaid += paid;
    if (paid >= due) monthsPaidCount += 1;
  }

  return {
    totalPayableFullTerm,
    totalDueTillCurrent,
    totalPaid,
    overdueTillCurrent: Math.max(0, totalDueTillCurrent - totalPaid),
    firstPendingMonth,
    liftPayout: chit.liftMonth ? getMonthPayout(chit, chit.liftMonth) : null,
    monthsPaidCount,
  };
}

/** Tracks how many upcoming months after currentMonth are already paid, and the next unpaid future month */
export function getChitAdvanceStatus(chit: PersonChit): {
  nextAdvanceMonth: number | null;
  advancePaidMonths: number;
  paidThroughMonth: number | null;
} {
  if (chit.status !== 'active') {
    return { nextAdvanceMonth: null, advancePaidMonths: 0, paidThroughMonth: null };
  }
  let advancePaidMonths = 0;
  let paidThroughMonth: number | null = null;
  let nextAdvanceMonth: number | null = null;

  for (let m = chit.currentMonth + 1; m <= chit.durationMonths; m++) {
    const st = getChitMonthState(chit, m);
    if (st.remaining <= 0) {
      if (nextAdvanceMonth === null) {
        advancePaidMonths += 1;
        paidThroughMonth = m;
      }
    } else if (nextAdvanceMonth === null) {
      nextAdvanceMonth = m;
    }
  }

  return { nextAdvanceMonth, advancePaidMonths, paidThroughMonth };
}

/** What-if simulator for lifting in a specific month */
export function simulateLift(
  plan: Pick<
    PersonChit,
    'durationMonths' | 'baseInstallment' | 'postLiftExtra' | 'month1Payout' | 'monthlyIncrement' | 'customPayouts'
  > &
    Partial<Pick<PersonChit, 'chitValue'>>,
  liftMonth: number
) {
  const payout = getMonthPayout(plan, liftMonth);
  const monthsAtBase = liftMonth;
  const monthsAtExtra = Math.max(0, plan.durationMonths - liftMonth);
  const totalPaid =
    monthsAtBase * plan.baseInstallment +
    monthsAtExtra * (plan.baseInstallment + plan.postLiftExtra);
  return {
    liftMonth,
    payout,
    monthsAtBase,
    monthsAtExtra,
    baseInstallment: plan.baseInstallment,
    postLiftInstallment: plan.baseInstallment + plan.postLiftExtra,
    totalPaid,
    netDifference: payout - totalPaid,
  };
}

export interface PersonPendingDue {
  memberId: string;
  memberName: string;
  memberPhone: string;
  totalDue: number;
  pendingChitsCount: number;
  pendingMonthsCount: number;
  dueMonthsCount: number;
  pastDueMonthsCount: number;
  hasCurrentMonthDue: boolean;
  dueSinceLabel: string;
  hasPastMonthOverdue: boolean;
  isLatePayment: boolean;
  maxLateDays: number;
  firstPending: {
    chitId: string;
    chitName: string;
    month: number;
    monthLabel: string;
    remaining: number;
  };
}

export interface OwnerDashboardMetrics {
  peopleCount: number;
  activeChitsCount: number;
  currentMonthExpected: number;
  currentMonthCollected: number;
  currentMonthPending: number;
  allTimeCollected: number;
  allTimeDisbursed: number;
  allTimePendingTillCurrent: number;
  pendingByPerson: PersonPendingDue[];
}

export function getOwnerDashboard(data: AppData): OwnerDashboardMetrics {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  let activeChitsCount = 0;
  let currentMonthExpected = 0;
  let currentMonthCollected = 0;
  let allTimeCollected = 0;
  let allTimeDisbursed = 0;
  let allTimePendingTillCurrent = 0;

  const byPerson = new Map<
    string,
    {
      totalDue: number;
      chitIds: Set<string>;
      pendingMonthsCount: number;
      pendingCalendarMonths: Set<string>;
      pastCalendarMonths: Set<string>;
      hasCurrentMonthDue: boolean;
      earliestPendingYM: string | null;
      hasPastMonthOverdue: boolean;
      isLatePayment: boolean;
      maxLateDays: number;
      firstPending: PersonPendingDue['firstPending'] | null;
    }
  >();

  for (const chit of data.chits) {
    if (chit.status === 'active') {
      activeChitsCount += 1;
      const cur = getChitMonthState(chit, chit.currentMonth);
      currentMonthExpected += cur.due;
      currentMonthCollected += Math.min(cur.paid, cur.due);
    }

    if (chit.liftMonth && chit.payoutDisbursed) {
      allTimeDisbursed += getMonthPayout(chit, chit.liftMonth);
    }

    for (let m = 1; m <= chit.durationMonths; m++) {
      const paid = getChitPaidForMonth(chit, m);
      allTimeCollected += paid;

      if (m <= chit.currentMonth) {
        const st = getChitMonthState(chit, m);
        if (st.remaining > 0) {
          allTimePendingTillCurrent += st.remaining;
          let bucket = byPerson.get(chit.memberId);
          if (!bucket) {
            bucket = {
              totalDue: 0,
              chitIds: new Set(),
              pendingMonthsCount: 0,
              pendingCalendarMonths: new Set(),
              pastCalendarMonths: new Set(),
              hasCurrentMonthDue: false,
              earliestPendingYM: null,
              hasPastMonthOverdue: false,
              isLatePayment: false,
              maxLateDays: 0,
              firstPending: null,
            };
            byPerson.set(chit.memberId, bucket);
          }
          const ym = getCalendarYearMonth(chit.startMonth, m);
          bucket.totalDue += st.remaining;
          bucket.chitIds.add(chit.id);
          bucket.pendingMonthsCount += 1;
          bucket.pendingCalendarMonths.add(ym);
          if (!bucket.earliestPendingYM || ym < bucket.earliestPendingYM) {
            bucket.earliestPendingYM = ym;
          }
          if (m < chit.currentMonth) {
            bucket.hasPastMonthOverdue = true;
            bucket.pastCalendarMonths.add(ym);
          } else {
            bucket.hasCurrentMonthDue = true;
          }
          if (!bucket.firstPending || m < bucket.firstPending.month) {
            bucket.firstPending = {
              chitId: chit.id,
              chitName: getChitDisplayName(chit),
              month: m,
              monthLabel: getCalendarMonthLabel(chit.startMonth, m),
              remaining: st.remaining,
            };
          }
        }
      }
    }
  }

  for (const mp of data.extraPayouts ?? []) {
    if (mp.status !== 'pending') {
      allTimeDisbursed += mp.amount;
    }
  }

  const pendingByPerson: PersonPendingDue[] = [];
  for (const [memberId, bucket] of byPerson.entries()) {
    if (!bucket.firstPending) continue;
    const mem = memberMap.get(memberId);
    const dueMonthsCount = Math.max(1, bucket.pendingCalendarMonths.size);
    const pastDueMonthsCount = bucket.pastCalendarMonths.size;
    const dueSinceLabel = bucket.earliestPendingYM
      ? getCalendarMonthLabel(bucket.earliestPendingYM, 1)
      : bucket.firstPending.monthLabel;
    pendingByPerson.push({
      memberId,
      memberName: mem?.name ?? 'Unknown',
      memberPhone: mem?.phone ?? '',
      totalDue: bucket.totalDue,
      pendingChitsCount: bucket.chitIds.size,
      pendingMonthsCount: bucket.pendingMonthsCount,
      dueMonthsCount,
      pastDueMonthsCount,
      hasCurrentMonthDue: bucket.hasCurrentMonthDue,
      dueSinceLabel,
      hasPastMonthOverdue: bucket.hasPastMonthOverdue,
      isLatePayment: false,
      maxLateDays: 0,
      firstPending: bucket.firstPending,
    });
  }

  pendingByPerson.sort((a, b) => {
    if (a.dueMonthsCount !== b.dueMonthsCount) return b.dueMonthsCount - a.dueMonthsCount;
    return b.totalDue - a.totalDue;
  });

  return {
    peopleCount: data.members.length,
    activeChitsCount,
    currentMonthExpected,
    currentMonthCollected,
    currentMonthPending: Math.max(0, currentMonthExpected - currentMonthCollected),
    allTimeCollected,
    allTimeDisbursed,
    allTimePendingTillCurrent,
    pendingByPerson,
  };
}

export interface ScheduledPayoutItem {
  chitId: string;
  memberId: string;
  memberName: string;
  ledgerNo?: string;
  chitName: string;
  chitValue: number;
  scheduledMonth: string; // YYYY-MM
  scheduledLabel: string;
  estimatedPayout: number;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getUpcomingPayouts(data: AppData): {
  items: ScheduledPayoutItem[];
  thisMonthTotal: number;
  upcomingTotal: number;
} {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const curYM = getCurrentYearMonth();
  const items: ScheduledPayoutItem[] = [];
  let thisMonthTotal = 0;
  let upcomingTotal = 0;

  for (const chit of data.chits) {
    if (chit.status !== 'active' || chit.payoutDisbursed || !chit.scheduledPayoutMonth) {
      continue;
    }
    const sched = chit.scheduledPayoutMonth;
    const [sy, sm] = chit.startMonth.split('-').map(Number);
    const [py, pm] = sched.split('-').map(Number);
    const payoutMonthIdx =
      sy && sm && py && pm
        ? Math.max(1, Math.min(chit.durationMonths, (py - sy) * 12 + (pm - sm) + 1))
        : chit.currentMonth;
    const estimatedPayout = getMonthPayout(chit, payoutMonthIdx);
    const isCurrentMonth = sched === curYM;
    const isPastMonth = sched < curYM;

    if (isCurrentMonth) thisMonthTotal += estimatedPayout;
    if (sched >= curYM) upcomingTotal += estimatedPayout;

    items.push({
      chitId: chit.id,
      memberId: chit.memberId,
      memberName: memberMap.get(chit.memberId)?.name ?? 'Unknown',
      ledgerNo: chit.ledgerNo,
      chitName: getChitDisplayName(chit),
      chitValue: chit.chitValue,
      scheduledMonth: sched,
      scheduledLabel: getCalendarMonthLabel(sched, 1),
      estimatedPayout,
      isCurrentMonth,
      isPastMonth,
    });
  }

  items.sort((a, b) => a.scheduledMonth.localeCompare(b.scheduledMonth));
  return { items, thisMonthTotal, upcomingTotal };
}

export function getOutOfSyncChitsCount(chits: PersonChit[]): number {
  let count = 0;
  for (const c of chits) {
    if (c.status !== 'active') continue;
    const realMonth = getRealtimeCurrentMonth(c.startMonth, c.durationMonths);
    if (c.currentMonth !== realMonth) count += 1;
  }
  return count;
}

export function parseLedgerNumber(ledgerNo?: string): number {
  if (!ledgerNo) return Number.MAX_SAFE_INTEGER;
  const digits = ledgerNo.replace(/\D/g, '');
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
}

export interface FinishingChitItem {
  chitId: string;
  memberId: string;
  memberName: string;
  chitName: string;
  chitValue: number;
  startMonth: string;
  endLabel: string;
  currentMonth: number;
  durationMonths: number;
  remainingDue: number;
  isFullyPaid: boolean;
}

export function getFinishingSoonChits(data: AppData): FinishingChitItem[] {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const items: FinishingChitItem[] = [];

  for (const chit of data.chits) {
    if (chit.status !== 'active') continue;
    if (chit.currentMonth < chit.durationMonths) continue;
    const life = getChitLifetimeSummary(chit);
    items.push({
      chitId: chit.id,
      memberId: chit.memberId,
      memberName: memberMap.get(chit.memberId)?.name ?? 'Unknown',
      chitName: getChitDisplayName(chit),
      chitValue: chit.chitValue,
      startMonth: chit.startMonth,
      endLabel: getEndMonthLabel(chit.startMonth, chit.durationMonths),
      currentMonth: chit.currentMonth,
      durationMonths: chit.durationMonths,
      remainingDue: life.overdueTillCurrent,
      isFullyPaid: life.overdueTillCurrent <= 0,
    });
  }

  // Fully paid first (ready to close in 1 tap), then by name
  items.sort((a, b) => {
    if (a.isFullyPaid !== b.isFullyPaid) return a.isFullyPaid ? -1 : 1;
    return a.memberName.localeCompare(b.memberName);
  });
  return items;
}

export interface ChitDeleteReadiness {
  isPeriodCompleted: boolean;
  isGoodForDelete: boolean;
  allMonthsPaid: boolean;
  payoutDone: boolean;
  isPastEndMonth: boolean;
  remainingDue: number;
  monthsPaidCount: number;
  durationMonths: number;
  endLabel: string;
  totalPaid: number;
}

/**
 * Checks whether a chit's full period is completed and safe to delete.
 * Period is considered completed when:
 * - all durationMonths are paid in full (no remaining dues), OR
 * - chit is marked settled ('completed'), OR
 * - today's calendar month is strictly past the chit's final end month.
 * It is marked "Good for Delete" when period is completed, ₹0 due remains,
 * and payout is disbursed (or chit was manually marked settled).
 */
export function getChitDeleteReadiness(chit: PersonChit): ChitDeleteReadiness {
  const life = getChitLifetimeSummary(chit);
  const endYM = getCalendarYearMonth(chit.startMonth, chit.durationMonths);
  const endLabel = getEndMonthLabel(chit.startMonth, chit.durationMonths);
  const isPastEndMonth = getCurrentYearMonth() > endYM;
  const allMonthsPaid =
    life.monthsPaidCount >= chit.durationMonths && life.overdueTillCurrent <= 0;
  const payoutDone = Boolean(chit.payoutDisbursed);
  const isPeriodCompleted =
    chit.status === 'completed' || allMonthsPaid || isPastEndMonth;
  const isGoodForDelete =
    isPeriodCompleted &&
    life.overdueTillCurrent <= 0 &&
    (payoutDone || chit.status === 'completed');

  return {
    isPeriodCompleted,
    isGoodForDelete,
    allMonthsPaid,
    payoutDone,
    isPastEndMonth,
    remainingDue: life.overdueTillCurrent,
    monthsPaidCount: life.monthsPaidCount,
    durationMonths: chit.durationMonths,
    endLabel,
    totalPaid: life.totalPaid,
  };
}

export interface CompletedChitDeleteItem {
  chitId: string;
  memberId: string;
  memberName: string;
  chitName: string;
  readiness: ChitDeleteReadiness;
}

export function getCompletedChitsForDelete(data: AppData): CompletedChitDeleteItem[] {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const items: CompletedChitDeleteItem[] = [];

  for (const chit of data.chits) {
    const readiness = getChitDeleteReadiness(chit);
    if (!readiness.isPeriodCompleted) continue;
    items.push({
      chitId: chit.id,
      memberId: chit.memberId,
      memberName: memberMap.get(chit.memberId)?.name ?? 'Unknown',
      chitName: getChitDisplayName(chit),
      readiness,
    });
  }

  items.sort((a, b) => {
    if (a.readiness.isGoodForDelete !== b.readiness.isGoodForDelete) {
      return a.readiness.isGoodForDelete ? -1 : 1;
    }
    return a.memberName.localeCompare(b.memberName);
  });
  return items;
}

export interface MonthlyModeBreakdown {
  UPI: number;
  Cash: number;
  Bank: number;
}

export interface MonthlyReportTransaction {
  id: string;
  date: string;
  personName: string;
  title: string;
  amount: number;
  mode: 'UPI' | 'Cash' | 'Bank';
  kind: 'chit_in' | 'interest_in' | 'principal_in' | 'payout_out';
}

export interface MonthlyCashFlowReport {
  yearMonth: string;
  label: string;
  chitCollected: number;
  interestCollected: number;
  principalReturned: number;
  totalInflow: number;
  payoutsDisbursed: number;
  payoutsCount: number;
  netCashFlow: number;
  inflowByMode: MonthlyModeBreakdown;
  payoutByMode: MonthlyModeBreakdown;
  transactions: MonthlyReportTransaction[];
}

export function getMonthlyCashFlowReport(
  data: AppData,
  yearMonth: string
): MonthlyCashFlowReport {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  let chitCollected = 0;
  let interestCollected = 0;
  let principalReturned = 0;
  let payoutsDisbursed = 0;
  let payoutsCount = 0;

  const inflowByMode: MonthlyModeBreakdown = { UPI: 0, Cash: 0, Bank: 0 };
  const payoutByMode: MonthlyModeBreakdown = { UPI: 0, Cash: 0, Bank: 0 };
  const transactions: MonthlyReportTransaction[] = [];

  for (const chit of data.chits) {
    const personName = memberMap.get(chit.memberId)?.name ?? 'Unknown';
    const chitName = getChitDisplayName(chit);

    for (const [mKey, entries] of Object.entries(chit.payments)) {
      if (!Array.isArray(entries)) continue;
      for (const p of entries) {
        if (p.date?.startsWith(yearMonth)) {
          chitCollected += p.amount;
          inflowByMode[p.mode] = (inflowByMode[p.mode] ?? 0) + p.amount;
          transactions.push({
            id: p.id,
            date: p.date,
            personName,
            title: `${chitName} • M${mKey}`,
            amount: p.amount,
            mode: p.mode,
            kind: 'chit_in',
          });
        }
      }
    }

    if (chit.liftMonth && chit.payoutDisbursed) {
      const pYM =
        chit.payoutDate && /^\d{4}-\d{2}/.test(chit.payoutDate)
          ? chit.payoutDate.slice(0, 7)
          : getCalendarYearMonth(chit.startMonth, chit.liftMonth);
      if (pYM === yearMonth) {
        const payout = getMonthPayout(chit, chit.liftMonth);
        const pMode = chit.payoutMode ?? 'Bank';
        payoutsDisbursed += payout;
        payoutsCount += 1;
        payoutByMode[pMode] = (payoutByMode[pMode] ?? 0) + payout;
        transactions.push({
          id: `payout_${chit.id}`,
          date: chit.payoutDate || `${pYM}-15`,
          personName,
          title: `Payout • ${chitName} (M${chit.liftMonth})`,
          amount: payout,
          mode: pMode,
          kind: 'payout_out',
        });
      }
    }
  }

  for (const loan of data.loans) {
    for (const lp of loan.payments) {
      if (lp.date?.startsWith(yearMonth)) {
        if (lp.kind === 'topup') {
          payoutsDisbursed += lp.amount;
          payoutsCount += 1;
          payoutByMode[lp.mode] = (payoutByMode[lp.mode] ?? 0) + lp.amount;
          transactions.push({
            id: lp.id,
            date: lp.date,
            personName: loan.borrowerName,
            title: 'Principal Top-Up (Given)',
            amount: lp.amount,
            mode: lp.mode,
            kind: 'payout_out',
          });
          continue;
        }
        if (lp.kind === 'interest') {
          interestCollected += lp.amount;
        } else {
          principalReturned += lp.amount;
        }
        inflowByMode[lp.mode] = (inflowByMode[lp.mode] ?? 0) + lp.amount;
        transactions.push({
          id: lp.id,
          date: lp.date,
          personName: loan.borrowerName,
          title: lp.kind === 'interest' ? 'Interest Payment' : 'Principal Returned',
          amount: lp.amount,
          mode: lp.mode,
          kind: lp.kind === 'interest' ? 'interest_in' : 'principal_in',
        });
      }
    }
  }

  for (const mp of data.extraPayouts ?? []) {
    if (mp.status === 'pending') continue;
    const matchYM = mp.payoutDate?.startsWith(yearMonth) || mp.payoutMonth === yearMonth;
    if (matchYM) {
      payoutsDisbursed += mp.amount;
      payoutsCount += 1;
      payoutByMode[mp.mode] = (payoutByMode[mp.mode] ?? 0) + mp.amount;
      transactions.push({
        id: mp.id,
        date: mp.payoutDate || `${mp.payoutMonth}-15`,
        personName: mp.personName,
        title: mp.chitLabel || 'Payout',
        amount: mp.amount,
        mode: mp.mode,
        kind: 'payout_out',
      });
    }
  }

  transactions.sort((a, b) => b.date.localeCompare(a.date));

  const totalInflow = chitCollected + interestCollected + principalReturned;
  return {
    yearMonth,
    label: getCalendarMonthLabel(yearMonth, 1),
    chitCollected,
    interestCollected,
    principalReturned,
    totalInflow,
    payoutsDisbursed,
    payoutsCount,
    netCashFlow: totalInflow - payoutsDisbursed,
    inflowByMode,
    payoutByMode,
    transactions,
  };
}

export interface MultiMonthSplitItem {
  month: number;
  monthLabel: string;
  amount: number;
  due: number;
  remainingBefore: number;
}

/**
 * Auto-splits a larger payment across `startMonth`, `startMonth + 1`, ... up to `durationMonths`.
 * Example: Paying ₹20,000 on a ₹10,000/mo chit in M7 splits cleanly into M7 (₹10,000) + M8 (₹10,000).
 */
export function computeMultiMonthSplit(
  chit: PersonChit,
  startMonth: number,
  totalAmount: number
): MultiMonthSplitItem[] {
  const splits: MultiMonthSplitItem[] = [];
  let left = Math.round(totalAmount);
  if (left <= 0) return splits;

  for (let m = startMonth; m <= chit.durationMonths && left > 0; m++) {
    const st = getChitMonthState(chit, m);
    if (st.remaining <= 0 && m > startMonth) continue;
    const alloc = m === chit.durationMonths ? left : Math.min(left, Math.max(st.remaining, 0));
    if (alloc > 0) {
      splits.push({
        month: m,
        monthLabel: getCalendarMonthLabel(chit.startMonth, m),
        amount: alloc,
        due: st.due,
        remainingBefore: st.remaining,
      });
      left -= alloc;
    }
  }

  // Fallback if startMonth was already fully paid
  if (splits.length === 0 && totalAmount > 0) {
    const st = getChitMonthState(chit, startMonth);
    splits.push({
      month: startMonth,
      monthLabel: getCalendarMonthLabel(chit.startMonth, startMonth),
      amount: Math.round(totalAmount),
      due: st.due,
      remainingBefore: st.remaining,
    });
  }

  return splits;
}

export function formatINR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}

export function formatCompactINR(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, '')}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2).replace(/\.00$/, '')}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface MonthCashflowProjection {
  yearMonth: string;
  label: string;
  expectedChitInflow: number;
  expectedInterestInflow: number;
  totalReceiving: number;
  existingPayouts: number;
  totalPaying: number;
  net: number; // totalReceiving - totalPaying
  isShortfall: boolean; // totalPaying > totalReceiving
  shortfallAmount: number; // Math.max(0, totalPaying - totalReceiving)
}

/**
 * Projects expected incoming money (active chits + active interest loans) vs
 * outgoing payouts (paid, lifted-pending, scheduled, and manual payouts) for any YYYY-MM month.
 */
export function getMonthCashflowProjection(
  data: AppData,
  yearMonth: string,
  options?: {
    excludeChitIds?: string[];
    additionalPayout?: number;
  }
): MonthCashflowProjection {
  const [ty, tm] = yearMonth.split('-').map(Number);
  const excludeSet = new Set(options?.excludeChitIds ?? []);
  let expectedChitInflow = 0;
  let expectedInterestInflow = 0;
  let existingPayouts = 0;

  if (ty && tm) {
    for (const chit of data.chits) {
      const [sy, sm] = chit.startMonth.split('-').map(Number);
      if (chit.status === 'active' && sy && sm) {
        const idx = (ty - sy) * 12 + (tm - sm) + 1;
        if (idx >= 1 && idx <= chit.durationMonths) {
          expectedChitInflow += getChitDueForMonth(chit, chit.liftMonth, idx);
        }
      }

      if (excludeSet.has(chit.id)) continue;

      if (chit.payoutDisbursed) {
        const pYM =
          chit.payoutDate && /^\d{4}-\d{2}/.test(chit.payoutDate)
            ? chit.payoutDate.slice(0, 7)
            : chit.liftMonth != null
            ? getCalendarYearMonth(chit.startMonth, chit.liftMonth)
            : chit.scheduledPayoutMonth ?? chit.startMonth;
        if (pYM === yearMonth) {
          existingPayouts +=
            chit.liftMonth != null ? getMonthPayout(chit, chit.liftMonth) : chit.month1Payout;
        }
      } else if (chit.liftMonth != null) {
        const pYM = getCalendarYearMonth(chit.startMonth, chit.liftMonth);
        if (pYM === yearMonth) {
          existingPayouts += getMonthPayout(chit, chit.liftMonth);
        }
      } else if (chit.scheduledPayoutMonth === yearMonth && chit.status === 'active') {
        const idx =
          sy && sm
            ? Math.max(1, Math.min(chit.durationMonths, (ty - sy) * 12 + (tm - sm) + 1))
            : chit.currentMonth;
        existingPayouts += getMonthPayout(chit, idx);
      }
    }

    for (const loan of data.loans) {
      if (loan.status !== 'active') continue;
      // Loan generates monthly interest once at least 1 cycle falls in or before yearMonth
      if (loan.startDate && loan.startDate.slice(0, 7) < yearMonth) {
        const added = loan.payments
          .filter((p) => p.kind === 'topup')
          .reduce((sum, p) => sum + p.amount, 0);
        const repaid = loan.payments
          .filter((p) => p.kind === 'principal')
          .reduce((sum, p) => sum + p.amount, 0);
        const remaining = Math.max(0, loan.principal + added - repaid);
        const monthlyRate = loan.rateUnit === 'monthly' ? loan.ratePercent : loan.ratePercent / 12;
        expectedInterestInflow += Math.round(remaining * (monthlyRate / 100));
      }
    }

    for (const mp of data.extraPayouts ?? []) {
      const pYM =
        mp.payoutMonth && /^\d{4}-\d{2}$/.test(mp.payoutMonth)
          ? mp.payoutMonth
          : mp.payoutDate.slice(0, 7);
      if (pYM === yearMonth) {
        existingPayouts += mp.amount;
      }
    }
  }

  const totalReceiving = expectedChitInflow + expectedInterestInflow;
  const totalPaying = existingPayouts + Math.max(0, Math.round(options?.additionalPayout ?? 0));
  const net = totalReceiving - totalPaying;

  return {
    yearMonth,
    label: getCalendarMonthLabel(yearMonth, 1),
    expectedChitInflow,
    expectedInterestInflow,
    totalReceiving,
    existingPayouts,
    totalPaying,
    net,
    isShortfall: totalPaying > totalReceiving,
    shortfallAmount: Math.max(0, totalPaying - totalReceiving),
  };
}

