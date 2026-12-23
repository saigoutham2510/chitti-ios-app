import type { AppData, ChitGroup, ChitSlot, PaymentEntry, PresetPlan } from '../types';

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

export function paymentKey(slotId: string, month: number): string {
  return `${slotId}:${month}`;
}

export function getMonthPayout(
  plan: Pick<ChitGroup, 'month1Payout' | 'monthlyIncrement' | 'customPayouts'>,
  month: number
): number {
  if (plan.customPayouts && typeof plan.customPayouts[month] === 'number') {
    return plan.customPayouts[month];
  }
  return plan.month1Payout + (month - 1) * plan.monthlyIncrement;
}

/**
 * Rule confirmed by organizer:
 * If a slot lifts in Month L, the extra post-lift amount starts from Month L + 1.
 * Example (1L): Lift in Month 4 -> Month 1..4 pay ₹5,000; Month 5..20 pay ₹6,000.
 */
export function getSlotDueForMonth(
  plan: Pick<ChitGroup, 'baseInstallment' | 'postLiftExtra'>,
  liftMonth: number | null | undefined,
  month: number
): number {
  if (liftMonth != null && month > liftMonth) {
    return plan.baseInstallment + plan.postLiftExtra;
  }
  return plan.baseInstallment;
}

export function getSlotPaymentsForMonth(
  group: ChitGroup,
  slotId: string,
  month: number
): PaymentEntry[] {
  return group.payments[paymentKey(slotId, month)] ?? [];
}

export function getSlotPaidForMonth(group: ChitGroup, slotId: string, month: number): number {
  return getSlotPaymentsForMonth(group, slotId, month).reduce((sum, p) => sum + p.amount, 0);
}

export type SlotPaymentStatus = 'paid' | 'partial' | 'pending' | 'upcoming';

export interface SlotMonthState {
  due: number;
  paid: number;
  remaining: number;
  status: SlotPaymentStatus;
  isPostLiftRate: boolean;
}

export function getSlotMonthState(
  group: ChitGroup,
  slot: ChitSlot,
  month: number
): SlotMonthState {
  const due = getSlotDueForMonth(group, slot.liftMonth, month);
  const paid = getSlotPaidForMonth(group, slot.id, month);
  const remaining = Math.max(0, due - paid);
  const isPostLiftRate = slot.liftMonth != null && month > slot.liftMonth;

  let status: SlotPaymentStatus;
  if (paid >= due) {
    status = 'paid';
  } else if (paid > 0) {
    status = 'partial';
  } else if (month > group.currentMonth) {
    status = 'upcoming';
  } else {
    status = 'pending';
  }

  return { due, paid, remaining, status, isPostLiftRate };
}

export interface GroupMonthSummary {
  month: number;
  monthLabel: string;
  payoutAmount: number;
  liftedSlot: ChitSlot | null;
  expectedCollection: number;
  theoreticalExpectedCollection: number;
  actualCollected: number;
  pendingAmount: number;
  foremanExpectedCut: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  totalSlots: number;
}

export function getCalendarMonthLabel(startMonth: string, monthIndex: number): string {
  const [yStr, mStr] = startMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const startM = (Number(mStr) || 1) - 1;
  const d = new Date(year, startM + (monthIndex - 1), 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function getGroupMonthSummary(group: ChitGroup, month: number): GroupMonthSummary {
  const payoutAmount = getMonthPayout(group, month);
  const liftedSlot = group.slots.find((s) => s.liftMonth === month) ?? null;

  let expectedCollection = 0;
  let actualCollected = 0;
  let paidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;

  for (const slot of group.slots) {
    const st = getSlotMonthState(group, slot, month);
    expectedCollection += st.due;
    actualCollected += Math.min(st.paid, st.due);
    if (st.status === 'paid') paidCount += 1;
    else if (st.status === 'partial') partialCount += 1;
    else pendingCount += 1;
  }

  // Theoretical full-group collection assuming (month - 1) prior lifters
  const theoreticalExpectedCollection =
    group.durationMonths * group.baseInstallment + Math.max(0, month - 1) * group.postLiftExtra;

  const foremanExpectedCut = theoreticalExpectedCollection - payoutAmount;

  return {
    month,
    monthLabel: getCalendarMonthLabel(group.startMonth, month),
    payoutAmount,
    liftedSlot,
    expectedCollection,
    theoreticalExpectedCollection,
    actualCollected,
    pendingAmount: Math.max(0, expectedCollection - actualCollected),
    foremanExpectedCut,
    paidCount,
    partialCount,
    pendingCount,
    totalSlots: group.slots.length,
  };
}

export interface SlotLifetimeSummary {
  totalPayableFullTerm: number;
  totalDueTillCurrent: number;
  totalPaid: number;
  overdueTillCurrent: number;
  liftPayout: number | null;
  netGainOrCost: number | null;
  monthsPaidCount: number;
}

export function getSlotLifetimeSummary(group: ChitGroup, slot: ChitSlot): SlotLifetimeSummary {
  let totalPayableFullTerm = 0;
  let totalDueTillCurrent = 0;
  let totalPaid = 0;
  let monthsPaidCount = 0;

  for (let m = 1; m <= group.durationMonths; m++) {
    const due = getSlotDueForMonth(group, slot.liftMonth, m);
    const paid = getSlotPaidForMonth(group, slot.id, m);
    totalPayableFullTerm += due;
    if (m <= group.currentMonth) {
      totalDueTillCurrent += due;
    }
    totalPaid += paid;
    if (paid >= due) monthsPaidCount += 1;
  }

  const overdueTillCurrent = Math.max(0, totalDueTillCurrent - totalPaid);
  const liftPayout = slot.liftMonth ? getMonthPayout(group, slot.liftMonth) : null;
  const netGainOrCost = liftPayout != null ? liftPayout - totalPayableFullTerm : null;

  return {
    totalPayableFullTerm,
    totalDueTillCurrent,
    totalPaid,
    overdueTillCurrent,
    liftPayout,
    netGainOrCost,
    monthsPaidCount,
  };
}

/** What-if simulator for lifting in a specific month */
export function simulateLift(
  plan: Pick<ChitGroup, 'durationMonths' | 'baseInstallment' | 'postLiftExtra' | 'month1Payout' | 'monthlyIncrement' | 'customPayouts'>,
  liftMonth: number
) {
  const payout = getMonthPayout(plan, liftMonth);
  const monthsAtBase = liftMonth; // Months 1..liftMonth pay base
  const monthsAtExtra = Math.max(0, plan.durationMonths - liftMonth); // Months liftMonth+1..N pay base + extra
  const totalPaid =
    monthsAtBase * plan.baseInstallment +
    monthsAtExtra * (plan.baseInstallment + plan.postLiftExtra);
  const netDifference = payout - totalPaid; // positive = profit, negative = borrowing cost
  return {
    liftMonth,
    payout,
    monthsAtBase,
    monthsAtExtra,
    baseInstallment: plan.baseInstallment,
    postLiftInstallment: plan.baseInstallment + plan.postLiftExtra,
    totalPaid,
    netDifference,
  };
}

export interface PendingItem {
  groupId: string;
  groupName: string;
  slotId: string;
  slotNumber: number;
  memberId: string;
  memberName: string;
  memberPhone: string;
  month: number;
  monthLabel: string;
  due: number;
  paid: number;
  remaining: number;
  isPostLiftRate: boolean;
  isPastMonth: boolean;
}

export interface ForemanDashboardMetrics {
  activeGroupsCount: number;
  totalSlotsCount: number;
  currentMonthExpected: number;
  currentMonthCollected: number;
  currentMonthPending: number;
  currentMonthForemanCut: number;
  allTimeCollected: number;
  allTimeDisbursed: number;
  allTimePendingTillCurrent: number;
  allTimeForemanEarned: number;
  pendingItems: PendingItem[];
}

export function getForemanDashboard(data: AppData): ForemanDashboardMetrics {
  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  let activeGroupsCount = 0;
  let totalSlotsCount = 0;
  let currentMonthExpected = 0;
  let currentMonthCollected = 0;
  let currentMonthForemanCut = 0;
  let allTimeCollected = 0;
  let allTimeDisbursed = 0;
  let allTimePendingTillCurrent = 0;
  let allTimeForemanEarned = 0;
  const pendingItems: PendingItem[] = [];

  for (const group of data.groups) {
    if (group.status === 'active') {
      activeGroupsCount += 1;
      totalSlotsCount += group.slots.length;
      const cur = getGroupMonthSummary(group, group.currentMonth);
      currentMonthExpected += cur.expectedCollection;
      currentMonthCollected += cur.actualCollected;
      currentMonthForemanCut += cur.foremanExpectedCut;
    }

    for (let m = 1; m <= group.durationMonths; m++) {
      const mLabel = getCalendarMonthLabel(group.startMonth, m);
      for (const slot of group.slots) {
        const paid = getSlotPaidForMonth(group, slot.id, m);
        allTimeCollected += paid;
        if (m <= group.currentMonth) {
          const st = getSlotMonthState(group, slot, m);
          if (st.remaining > 0) {
            allTimePendingTillCurrent += st.remaining;
            const mem = memberMap.get(slot.memberId);
            pendingItems.push({
              groupId: group.id,
              groupName: group.name,
              slotId: slot.id,
              slotNumber: slot.slotNumber,
              memberId: slot.memberId,
              memberName: mem?.name ?? 'Unknown',
              memberPhone: mem?.phone ?? '',
              month: m,
              monthLabel: mLabel,
              due: st.due,
              paid: st.paid,
              remaining: st.remaining,
              isPostLiftRate: st.isPostLiftRate,
              isPastMonth: m < group.currentMonth,
            });
          }
        }
      }

      const lifted = group.slots.find((s) => s.liftMonth === m);
      if (lifted && lifted.payoutDisbursed) {
        const payout = getMonthPayout(group, m);
        allTimeDisbursed += payout;
        const theoretical =
          group.durationMonths * group.baseInstallment + (m - 1) * group.postLiftExtra;
        allTimeForemanEarned += theoretical - payout;
      }
    }
  }

  // Sort pending items: overdue past months first, then largest remaining amount
  pendingItems.sort((a, b) => {
    if (a.isPastMonth !== b.isPastMonth) return a.isPastMonth ? -1 : 1;
    return b.remaining - a.remaining;
  });

  return {
    activeGroupsCount,
    totalSlotsCount,
    currentMonthExpected,
    currentMonthCollected,
    currentMonthPending: Math.max(0, currentMonthExpected - currentMonthCollected),
    currentMonthForemanCut,
    allTimeCollected,
    allTimeDisbursed,
    allTimePendingTillCurrent,
    allTimeForemanEarned,
    pendingItems,
  };
}

export interface MemberPendingSummary {
  totalDue: number;
  groupsCount: number;
  pendingSlotsCount: number;
  pendingItemsCount: number;
  totalGroupsEnrolled: number;
}

export function getMemberPendingSummary(groups: ChitGroup[], memberId: string): MemberPendingSummary {
  let totalDue = 0;
  let pendingItemsCount = 0;
  const pendingGroupIds = new Set<string>();
  const pendingSlotIds = new Set<string>();
  const enrolledGroupIds = new Set<string>();

  for (const g of groups) {
    for (const slot of g.slots) {
      if (slot.memberId !== memberId) continue;
      enrolledGroupIds.add(g.id);
      for (let m = 1; m <= g.currentMonth; m++) {
        const st = getSlotMonthState(g, slot, m);
        if (st.remaining > 0) {
          totalDue += st.remaining;
          pendingItemsCount += 1;
          pendingGroupIds.add(g.id);
          pendingSlotIds.add(slot.id);
        }
      }
    }
  }

  return {
    totalDue,
    groupsCount: pendingGroupIds.size,
    pendingSlotsCount: pendingSlotIds.size,
    pendingItemsCount,
    totalGroupsEnrolled: enrolledGroupIds.size,
  };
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
