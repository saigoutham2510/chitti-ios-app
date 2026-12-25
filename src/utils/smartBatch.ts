import type { Member, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCalendarMonthLabel,
  getChitLifetimeSummary,
  getChitMonthState,
  getCurrentYearMonth,
  getMonthPayout,
} from './chitMath';

export const TARGET_REGULAR_LAKH_UNITS = 20;
export const TARGET_FIXED_SLOTS = 25;

export type SmartBatchScope = 'by_month' | 'all_active';

export interface SmartBatchSlot {
  chit: PersonChit;
  member?: Member;
  units: number; // ₹1 Lakh = 1 unit (e.g., ₹5L = 5, ₹10L = 10, ₹1.5L = 1.5)
  dueThisMonth: number;
  isLate: boolean;
  isLifted: boolean;
}

export interface SmartBatchCompositionItem {
  chitValue: number;
  label: string; // e.g., "₹5L"
  count: number;
  unitsEach: number;
  totalUnits: number;
}

export interface SmartBatchGroup {
  id: string;
  batchIndex: number;
  title: string;
  scopeLabel: string; // e.g., "Jan 2027" or "All Active Combined"
  startMonths: string[];
  targetUnits: number;
  filledUnits: number;
  remainingUnits: number;
  isFull: boolean;
  isCrossMatched: boolean;
  distinctValuesCount: number;
  composition: SmartBatchCompositionItem[];
  mergeSummary: string;
  fillHint: string | null;
  payoutWatch: {
    severity: 'info' | 'warn';
    largestSlotValue: number;
    largestSlotUnits: number;
    largestUnliftedPayout: number;
    monthlyBaseCollection: number;
    multipleOfMonthlyInflow: number;
    message: string;
  } | null;
  monthlyBaseCollection: number;
  liftedUnits: number;
  unliftedUnits: number;
  paidSlotCount: number;
  pendingSlotCount: number;
  pendingTotal: number;
  slots: SmartBatchSlot[];
}

export interface FixedBatchSummary {
  startMonth: string;
  startLabel: string;
  slotCount: number;
  targetSlots: number;
  remainingSlots: number;
  liftedCount: number;
  pendingTotal: number;
  slots: SmartBatchSlot[];
}

export interface SmartBatchResult {
  regularBatches: SmartBatchGroup[];
  fixedBatches: FixedBatchSummary[];
  totalRegularChits: number;
  totalRegularUnits: number;
  fullBatchCount: number;
  partialBatchCount: number;
  crossMatchedBatchCount: number;
  totalLiftedUnits: number;
  totalUnliftedUnits: number;
}

export function getChitLakhUnits(chitValue: number): number {
  if (chitValue <= 0) return 0;
  return Math.round((chitValue / 100000) * 100) / 100;
}

export function formatUnits(units: number): string {
  const clean = Math.round(units * 100) / 100;
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(1).replace(/\.0$/, '');
}

function isFixed25Chit(c: PersonChit): boolean {
  return c.durationMonths === 25 && (c.postLiftExtra <= 0 || c.chitValue === 300000);
}

function buildSmartBatchGroup(
  slots: SmartBatchSlot[],
  batchIndex: number,
  scopeLabel: string,
  idPrefix: string
): SmartBatchGroup {
  const filledUnits = Math.round(slots.reduce((acc, s) => acc + s.units, 0) * 100) / 100;
  const targetUnits =
    filledUnits > TARGET_REGULAR_LAKH_UNITS
      ? Math.ceil(filledUnits / TARGET_REGULAR_LAKH_UNITS) * TARGET_REGULAR_LAKH_UNITS
      : TARGET_REGULAR_LAKH_UNITS;
  const remainingUnits = Math.max(0, Math.round((targetUnits - filledUnits) * 100) / 100);
  const isFull = remainingUnits <= 0.001;

  // Group composition by chitValue (largest first)
  const compMap = new Map<number, { count: number; unitsEach: number; totalUnits: number }>();
  for (const s of slots) {
    const cur = compMap.get(s.chit.chitValue);
    if (cur) {
      cur.count += 1;
      cur.totalUnits = Math.round((cur.totalUnits + s.units) * 100) / 100;
    } else {
      compMap.set(s.chit.chitValue, {
        count: 1,
        unitsEach: s.units,
        totalUnits: s.units,
      });
    }
  }

  const composition: SmartBatchCompositionItem[] = Array.from(compMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([chitValue, info]) => ({
      chitValue,
      label: formatCompactINR(chitValue),
      count: info.count,
      unitsEach: info.unitsEach,
      totalUnits: info.totalUnits,
    }));

  const isCrossMatched = composition.length > 1;
  const compPhrase = composition
    .map((item) => `${item.count} × ${item.label} (${formatUnits(item.totalUnits)}u)`)
    .join(' + ');

  const mergeSummary = isCrossMatched
    ? `Cross-matched ${compPhrase} = ${formatUnits(filledUnits)} / ${targetUnits} Lakh-Units.`
    : `Grouped ${compPhrase} = ${formatUnits(filledUnits)} / ${targetUnits} Lakh-Units.`;

  let fillHint: string | null = null;
  if (!isFull) {
    const remStr = formatUnits(remainingUnits);
    if (remainingUnits >= 5 && remainingUnits % 5 === 0) {
      const fives = remainingUnits / 5;
      fillHint = `Needs ${remStr} more ₹1L units (e.g. ${remStr} × ₹1L, or ${fives} × ₹5L) to complete a full ${targetUnits}-unit batch.`;
    } else if (remainingUnits > 5) {
      const fives = Math.floor(remainingUnits / 5);
      const ones = Math.round((remainingUnits - fives * 5) * 100) / 100;
      fillHint = `Needs ${remStr} more ₹1L units (e.g. ${remStr} × ₹1L, or ${fives} × ₹5L + ${formatUnits(ones)} × ₹1L) to complete a full batch.`;
    } else {
      fillHint = `Needs ${remStr} more ₹1L ${remainingUnits === 1 ? 'unit' : 'units'} to complete a full ${targetUnits}-unit batch.`;
    }
  }

  const monthlyBaseCollection = slots.reduce((acc, s) => acc + s.chit.baseInstallment, 0);
  const liftedUnits =
    Math.round(slots.filter((s) => s.isLifted).reduce((acc, s) => acc + s.units, 0) * 100) / 100;
  const unliftedUnits = Math.max(0, Math.round((filledUnits - liftedUnits) * 100) / 100);
  const paidSlotCount = slots.filter((s) => s.dueThisMonth <= 0).length;
  const pendingSlotCount = slots.length - paidSlotCount;
  const pendingTotal = slots.reduce((acc, s) => acc + s.dueThisMonth, 0);

  const startMonths = Array.from(new Set(slots.map((s) => s.chit.startMonth))).sort();

  // Payout watch: warn whenever a large slot (> ₹1L) requires multiple months of this batch's collection
  const sortedByValDesc = [...slots].sort((a, b) => b.chit.chitValue - a.chit.chitValue);
  const largestSlot = sortedByValDesc[0];
  const largestUnlifted = sortedByValDesc.find((s) => !s.isLifted) ?? largestSlot;
  let payoutWatch: SmartBatchGroup['payoutWatch'] = null;

  if (largestSlot && largestSlot.units > 1) {
    const estPayout = getMonthPayout(largestUnlifted.chit, largestUnlifted.chit.currentMonth);
    const multiple =
      monthlyBaseCollection > 0
        ? Math.round((estPayout / monthlyBaseCollection) * 10) / 10
        : largestUnlifted.units;
    const isHighSpread = isCrossMatched && multiple >= 1.5;

    payoutWatch = {
      severity: isHighSpread ? 'warn' : 'info',
      largestSlotValue: largestUnlifted.chit.chitValue,
      largestSlotUnits: largestUnlifted.units,
      largestUnliftedPayout: estPayout,
      monthlyBaseCollection,
      multipleOfMonthlyInflow: multiple,
      message: isCrossMatched
        ? `Cross-match payout note: Largest ${largestUnlifted.isLifted ? '' : 'remaining '}slot is ${formatCompactINR(largestUnlifted.chit.chitValue)} (${formatUnits(largestUnlifted.units)} units ≈ ${formatINR(estPayout)} payout). That equals ~${multiple}× this batch's ${formatINR(monthlyBaseCollection)}/mo base collection — plan cash buffer or pair with another batch when they lift.`
        : `Each ${formatCompactINR(largestSlot.chit.chitValue)} slot equals ${formatUnits(largestSlot.units)} ₹1L-units (est. payout ${formatINR(estPayout)} vs ${formatINR(monthlyBaseCollection)}/mo batch inflow).`,
    };
  }

  const sortedSlots = [...slots].sort((a, b) => {
    const byStart = a.chit.startMonth.localeCompare(b.chit.startMonth);
    if (byStart !== 0) return byStart;
    if (b.units !== a.units) return b.units - a.units;
    return (a.member?.name ?? '').localeCompare(b.member?.name ?? '');
  });

  const title = isCrossMatched
    ? `Smart Batch #${batchIndex} • Cross-Match`
    : `Smart Batch #${batchIndex} • ${composition[0]?.label ?? '₹1L'}`;

  return {
    id: `${idPrefix}-${batchIndex}`,
    batchIndex,
    title,
    scopeLabel,
    startMonths,
    targetUnits,
    filledUnits,
    remainingUnits,
    isFull,
    isCrossMatched,
    distinctValuesCount: composition.length,
    composition,
    mergeSummary,
    fillHint,
    payoutWatch,
    monthlyBaseCollection,
    liftedUnits,
    unliftedUnits,
    paidSlotCount,
    pendingSlotCount,
    pendingTotal,
    slots: sortedSlots,
  };
}

/**
 * Best-Fit Decreasing bin-packing into 20-unit (₹1 Lakh = 1 unit) Smart Batches.
 * Prioritizes exact 20/20 completions first, then tightest fit, so e.g.
 * 2×₹5L (10u) + 10×₹1L (10u) pack cleanly into one 20/20 Smart Batch.
 */
function packRegularSlotsIntoSmartBatches(
  slots: SmartBatchSlot[],
  scopeLabel: string,
  idPrefix: string
): SmartBatchGroup[] {
  const ordered = [...slots].sort((a, b) => {
    if (b.units !== a.units) return b.units - a.units;
    return (a.member?.name ?? '').localeCompare(b.member?.name ?? '');
  });

  const bins: Array<{ filled: number; slots: SmartBatchSlot[] }> = [];

  for (const slot of ordered) {
    let chosenIdx = -1;
    let bestRemainder = Infinity;

    for (let i = 0; i < bins.length; i++) {
      const rem = TARGET_REGULAR_LAKH_UNITS - (bins[i].filled + slot.units);
      if (rem >= -0.001) {
        // Exact fill wins immediately
        if (Math.abs(rem) <= 0.001) {
          chosenIdx = i;
          break;
        }
        if (rem < bestRemainder) {
          bestRemainder = rem;
          chosenIdx = i;
        }
      }
    }

    if (chosenIdx >= 0) {
      bins[chosenIdx].slots.push(slot);
      bins[chosenIdx].filled =
        Math.round((bins[chosenIdx].filled + slot.units) * 100) / 100;
    } else {
      bins.push({ filled: slot.units, slots: [slot] });
    }
  }

  return bins.map((bin, idx) =>
    buildSmartBatchGroup(bin.slots, idx + 1, scopeLabel, idPrefix)
  );
}

export function computeSmartBatches(
  chits: PersonChit[],
  members: Member[],
  scope: SmartBatchScope = 'by_month'
): SmartBatchResult {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const activeChits = chits.filter((c) => c.status === 'active');

  const regularSlots: SmartBatchSlot[] = [];
  const fixedSlotsByMonth = new Map<string, SmartBatchSlot[]>();

  for (const c of activeChits) {
    const life = getChitLifetimeSummary(c);
    const curSt = getChitMonthState(c, c.currentMonth);
    const slot: SmartBatchSlot = {
      chit: c,
      member: memberMap.get(c.memberId),
      units: getChitLakhUnits(c.chitValue),
      dueThisMonth: life.overdueTillCurrent,
      isLate: curSt.isLate,
      isLifted: Boolean(c.liftMonth !== null || c.payoutDisbursed),
    };

    if (isFixed25Chit(c)) {
      const list = fixedSlotsByMonth.get(c.startMonth) ?? [];
      list.push(slot);
      fixedSlotsByMonth.set(c.startMonth, list);
    } else {
      regularSlots.push(slot);
    }
  }

  let regularBatches: SmartBatchGroup[] = [];

  if (scope === 'all_active') {
    if (regularSlots.length > 0) {
      regularBatches = packRegularSlotsIntoSmartBatches(
        regularSlots,
        'All Active Combined',
        'smart-all'
      );
    }
  } else {
    const byMonth = new Map<string, SmartBatchSlot[]>();
    for (const s of regularSlots) {
      const list = byMonth.get(s.chit.startMonth) ?? [];
      list.push(s);
      byMonth.set(s.chit.startMonth, list);
    }

    const sortedMonths = Array.from(byMonth.keys()).sort((a, b) => a.localeCompare(b));
    let runningIndex = 1;
    for (const ym of sortedMonths) {
      const monthLabel = getCalendarMonthLabel(ym, 1);
      const packed = packRegularSlotsIntoSmartBatches(
        byMonth.get(ym)!,
        monthLabel,
        `smart-${ym}`
      );
      for (const b of packed) {
        regularBatches.push({
          ...b,
          batchIndex: runningIndex,
          title: b.isCrossMatched
            ? `Smart Batch #${runningIndex} • ${monthLabel}`
            : `Batch #${runningIndex} • ${monthLabel}`,
        });
        runningIndex += 1;
      }
    }
  }

  const fixedBatches: FixedBatchSummary[] = Array.from(fixedSlotsByMonth.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ym, slots]) => ({
      startMonth: ym,
      startLabel: getCalendarMonthLabel(ym, 1),
      slotCount: slots.length,
      targetSlots: TARGET_FIXED_SLOTS,
      remainingSlots: Math.max(0, TARGET_FIXED_SLOTS - slots.length),
      liftedCount: slots.filter((s) => s.isLifted).length,
      pendingTotal: slots.reduce((acc, s) => acc + s.dueThisMonth, 0),
      slots,
    }));

  const totalRegularUnits =
    Math.round(regularSlots.reduce((acc, s) => acc + s.units, 0) * 100) / 100;
  const totalLiftedUnits =
    Math.round(regularSlots.filter((s) => s.isLifted).reduce((acc, s) => acc + s.units, 0) * 100) /
    100;
  const totalUnliftedUnits = Math.max(
    0,
    Math.round((totalRegularUnits - totalLiftedUnits) * 100) / 100
  );

  return {
    regularBatches,
    fixedBatches,
    totalRegularChits: regularSlots.length,
    totalRegularUnits,
    fullBatchCount: regularBatches.filter((b) => b.isFull).length,
    partialBatchCount: regularBatches.filter((b) => !b.isFull).length,
    crossMatchedBatchCount: regularBatches.filter((b) => b.isCrossMatched).length,
    totalLiftedUnits,
    totalUnliftedUnits,
  };
}

/**
 * Generates an in-memory sandbox sample matching the user's exact cross-match scenario:
 * - Current month: 2 × ₹5L (10u) + 10 × ₹1L (10u) = 20 / 20 Lakh-Units (1 Full Cross-Matched Batch!)
 * - Previous month: 1 × ₹10L (10u) + 1 × ₹5L (5u) + 3 × ₹1L (3u) = 18 / 20 Lakh-Units (Needs 2u more)
 * Never saved to localStorage or synced to cloud.
 */
export function createSampleCrossMatchPreview(): { chits: PersonChit[]; members: Member[] } {
  const now = new Date().toISOString();
  const ym1 = getCurrentYearMonth();
  const [yr, mo] = ym1.split('-').map(Number);
  const prevDate = new Date(yr, (mo || 1) - 2, 1);
  const ym2 = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const members: Member[] = [];
  const chits: PersonChit[] = [];

  const addSlot = (
    name: string,
    chitValue: number,
    startMonth: string,
    currentMonth: number,
    lifted: boolean,
    paid: boolean
  ) => {
    const mid = `sample-m-${members.length + 1}`;
    members.push({ id: mid, name, phone: '', createdAt: now });
    const base = Math.round(chitValue / 20);
    const extra = Math.round(chitValue * 0.01);
    const payments: PersonChit['payments'] = {};
    if (paid) {
      for (let m = 1; m <= currentMonth; m++) {
        payments[m] = [
          {
            id: `sp-${chits.length}-${m}`,
            amount: base,
            date: `${startMonth}-05`,
            mode: m % 2 === 0 ? 'Cash' : 'UPI',
          },
        ];
      }
    }
    chits.push({
      id: `sample-c-${chits.length + 1}`,
      memberId: mid,
      presetKey: chitValue === 100000 ? '1L' : chitValue === 500000 ? '5L' : chitValue === 1000000 ? '10L' : 'custom',
      chitValue,
      durationMonths: 20,
      baseInstallment: base,
      postLiftExtra: extra,
      month1Payout: Math.round(chitValue * 0.95),
      monthlyIncrement: Math.round(chitValue * 0.01),
      startMonth,
      dueDay: 10,
      currentMonth,
      liftMonth: lifted ? 1 : null,
      payoutDisbursed: lifted,
      status: 'active',
      payments,
      createdAt: now,
    });
  };

  // Batch 1 (exact user example: 2 × ₹5L + 10 × ₹1L = 20 units)
  addSlot('Sample Person A (5L)', 500000, ym1, 1, false, true);
  addSlot('Sample Person B (5L)', 500000, ym1, 1, false, true);
  for (let i = 1; i <= 10; i++) {
    addSlot(`Sample Member ${i} (1L)`, 100000, ym1, 1, i === 1, i <= 8);
  }

  // Batch 2 (1 × ₹10L + 1 × ₹5L + 3 × ₹1L = 18/20 units — shows partial batch & 2u needed)
  addSlot('Sample Big Slot (10L)', 1000000, ym2, 2, false, true);
  addSlot('Sample Mid Slot (5L)', 500000, ym2, 2, true, true);
  addSlot('Sample Small 1 (1L)', 100000, ym2, 2, false, true);
  addSlot('Sample Small 2 (1L)', 100000, ym2, 2, false, false);
  addSlot('Sample Small 3 (1L)', 100000, ym2, 2, false, true);

  return { chits, members };
}
