import type { MemberPendingInterest, MoneyLoan, PersonChit } from '../types';
import {
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitMonthState,
  todayISO,
} from './chitMath';
import { getLoanLiveSummary } from './interestMath';

export interface AgingInterestRow {
  ym: string;
  label: string;
  shortLabel: string;
  amount: number;
  months: number;
  interest: number;
  total: number;
}

export interface PendingInterestSummary {
  rows: AgingInterestRow[];
  chitPending: number;
  loanInterestDue: number;
  totalPending: number;
  agingInterest: number;
  interest: number;
  grandTotal: number;
  effectiveTillYM: string;
  tillLabel: string;
  shortTill: string;
}

/**
 * Count overdue months using the 10th of each month as the payment cutoff:
 * - If calculating for the current month and today is <= 10th, current month is 0m.
 * - Once past the 10th (e.g. Dec 11–31) or for any other selected target month,
 *   the target month itself counts as 1 month overdue (e.g. Dec = 1m, Nov = 2m, ..., Jun = 7m).
 */
export function getOverdueInterestMonths(
  fromYM: string,
  tillYM: string,
  todayStr: string = todayISO()
): number {
  const [fy, fm] = fromYM.split('-').map(Number);
  const [ty, tm] = tillYM.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  const rawDiff = (ty - fy) * 12 + (tm - fm);
  if (rawDiff < 0) return 0;
  const curYM = todayStr.slice(0, 7);
  const todayDay = Number(todayStr.slice(8, 10)) || 1;
  const pastTenth = tillYM !== curYM || todayDay > 10;
  return pastTenth ? rawDiff + 1 : rawDiff;
}

export function calculateMemberPendingInterest(params: {
  chits: PersonChit[];
  loans: MoneyLoan[];
  mode: 'pct' | 'flat';
  value: number;
  tillYM?: string;
  todayStr?: string;
}): PendingInterestSummary {
  const todayStr = params.todayStr || todayISO();
  const curYM = todayStr.slice(0, 7);
  const effectiveTillYM = params.tillYM || curYM;
  const tillLabel = getCalendarMonthLabel(effectiveTillYM, 1);
  const shortTill = tillLabel.replace(' 20', ' ');
  const safeVal = Number.isFinite(params.value) && params.value > 0 ? params.value : 0;

  const byYM = new Map<string, number>();
  let chitPending = 0;

  for (const c of params.chits) {
    if (c.status !== 'active') continue;
    for (let m = 1; m <= c.currentMonth; m++) {
      const st = getChitMonthState(c, m);
      if (st.remaining > 0) {
        const ym = getCalendarYearMonth(c.startMonth, m);
        byYM.set(ym, (byYM.get(ym) ?? 0) + st.remaining);
        chitPending += st.remaining;
      }
    }
  }

  let loanInterestDue = 0;
  for (const l of params.loans) {
    if (l.status !== 'active') continue;
    const sum = getLoanLiveSummary(l);
    if (sum.interestBalanceDue > 0) loanInterestDue += sum.interestBalanceDue;
  }

  const totalPending = chitPending + loanInterestDue;

  const rows: AgingInterestRow[] = Array.from(byYM.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ym, amount]) => {
      const months = getOverdueInterestMonths(ym, effectiveTillYM, todayStr);
      const interest =
        params.mode === 'pct' && safeVal > 0
          ? Math.round((amount * safeVal * months) / 100)
          : 0;
      const label = getCalendarMonthLabel(ym, 1);
      return {
        ym,
        label,
        shortLabel: label.replace(' 20', ' '),
        amount,
        months,
        interest,
        total: amount + interest,
      };
    });

  const agingInterest = rows.reduce((sum, r) => sum + r.interest, 0);
  const interest =
    totalPending > 0 && safeVal > 0
      ? params.mode === 'flat'
        ? Math.round(safeVal)
        : rows.length > 0
        ? agingInterest
        : Math.round((totalPending * safeVal) / 100)
      : 0;

  return {
    rows,
    chitPending,
    loanInterestDue,
    totalPending,
    agingInterest,
    interest,
    grandTotal: totalPending + interest,
    effectiveTillYM,
    tillLabel,
    shortTill,
  };
}

export function calculateSavedPendingInterest(
  saved: MemberPendingInterest | undefined,
  chits: PersonChit[],
  loans: MoneyLoan[],
  todayStr?: string
): PendingInterestSummary | null {
  if (!saved || !(saved.value > 0)) return null;
  return calculateMemberPendingInterest({
    chits,
    loans,
    mode: saved.mode,
    value: saved.value,
    tillYM: saved.tillMonth,
    todayStr,
  });
}
