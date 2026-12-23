import type { InterestCalcType, InterestRateUnit, MoneyLoan } from '../types';
import { todayISO } from './chitMath';

export interface DurationBreakdown {
  totalDays: number;
  months: number;
  days: number;
  fractionalMonths: number;
}

function parseYMD(iso: string): { y: number; m: number; d: number } | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  return { y: parts[0], m: parts[1], d: parts[2] };
}

function daysInCalendarMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function makeDate(y: number, m1To12: number, d: number): Date {
  const clamped = Math.min(d, daysInCalendarMonth(y, m1To12));
  return new Date(y, m1To12 - 1, clamped);
}

export function formatShortDate(iso: string): string {
  const p = parseYMD(iso);
  if (!p) return iso;
  const dt = new Date(p.y, p.m - 1, p.d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** Add `monthsToAdd` calendar months to `startDate` preserving the original day of month */
export function addCalendarMonthsISO(startDate: string, monthsToAdd: number): string {
  const p = parseYMD(startDate);
  if (!p) return startDate;
  const totalM = p.y * 12 + (p.m - 1) + monthsToAdd;
  const ny = Math.floor(totalM / 12);
  const nm = (totalM % 12) + 1;
  const nd = Math.min(p.d, daysInCalendarMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/**
 * Computes exact calendar month-to-month elapsed duration from the day the loan was taken
 * (e.g., 14 Jul -> 14 Aug = 1 full month, NOT fixed to the 1st of the month).
 */
export function calculateDuration(startDate: string, endDate: string): DurationBreakdown {
  const sp = parseYMD(startDate);
  const ep = parseYMD(endDate);
  if (!sp || !ep) {
    return { totalDays: 0, months: 0, days: 0, fractionalMonths: 0 };
  }
  const s = makeDate(sp.y, sp.m, sp.d);
  const e = makeDate(ep.y, ep.m, ep.d);
  if (e <= s) {
    return { totalDays: 0, months: 0, days: 0, fractionalMonths: 0 };
  }

  const totalDays = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));

  // Find exact completed calendar months anchored on sp.d
  let months = (ep.y - sp.y) * 12 + (ep.m - sp.m);
  let anchor = makeDate(sp.y, sp.m + months, sp.d);
  if (anchor > e) {
    months -= 1;
    anchor = makeDate(sp.y, sp.m + months, sp.d);
  }
  months = Math.max(0, months);

  const nextAnchor = makeDate(sp.y, sp.m + months + 1, sp.d);
  const days = Math.max(0, Math.round((e.getTime() - anchor.getTime()) / (1000 * 60 * 60 * 24)));
  const cycleLengthDays = Math.max(
    28,
    Math.round((nextAnchor.getTime() - anchor.getTime()) / (1000 * 60 * 60 * 24))
  );

  return {
    totalDays,
    months,
    days,
    fractionalMonths: months + days / cycleLengthDays,
  };
}

export function getNextInterestDueDate(startDate: string, asOfDate = todayISO()): {
  nextDueDate: string;
  dueDay: number;
  completedCycles: number;
} {
  const sp = parseYMD(startDate);
  if (!sp) {
    return { nextDueDate: startDate, dueDay: 1, completedCycles: 0 };
  }
  const elapsed = calculateDuration(startDate, asOfDate);
  const nextCycle = elapsed.months + 1;
  return {
    nextDueDate: addCalendarMonthsISO(startDate, nextCycle),
    dueDay: sp.d,
    completedCycles: elapsed.months,
  };
}

export function toMonthlyRate(ratePercent: number, unit: InterestRateUnit): number {
  return unit === 'monthly' ? ratePercent : ratePercent / 12;
}

export function toYearlyRate(ratePercent: number, unit: InterestRateUnit): number {
  return unit === 'monthly' ? ratePercent * 12 : ratePercent;
}

export interface InterestCalculationResult {
  principal: number;
  monthlyRatePercent: number;
  yearlyRatePercent: number;
  monthlyInterest: number;
  totalInterest: number;
  totalPayable: number;
  durationMonths: number;
  durationDays: number;
}

/**
 * Strictly Simple Interest on Principal Amount alone (never compound / never interest-on-interest).
 */
export function calculateInterest(params: {
  principal: number;
  ratePercent: number;
  rateUnit: InterestRateUnit;
  calcType?: InterestCalcType;
  months: number;
  days?: number;
  fractionalMonths?: number;
}): InterestCalculationResult {
  const principal = Math.max(0, params.principal);
  const monthlyRatePercent = Math.max(0, toMonthlyRate(params.ratePercent, params.rateUnit));
  const yearlyRatePercent = monthlyRatePercent * 12;
  const rMonth = monthlyRatePercent / 100;

  const totalMonths =
    typeof params.fractionalMonths === 'number'
      ? Math.max(0, params.fractionalMonths)
      : Math.max(0, params.months) + Math.max(0, params.days ?? 0) / 30;

  const monthlyInterest = Math.round(principal * rMonth);
  const totalInterest = principal * rMonth * totalMonths;
  const roundedInterest = Math.round(totalInterest);

  return {
    principal,
    monthlyRatePercent,
    yearlyRatePercent,
    monthlyInterest,
    totalInterest: roundedInterest,
    totalPayable: Math.round(principal + roundedInterest),
    durationMonths: Math.max(0, params.months),
    durationDays: Math.max(0, params.days ?? 0),
  };
}

export interface LoanLiveSummary {
  principalOriginal: number;
  principalRepaid: number;
  principalRemaining: number;
  interestPaid: number;
  accruedInterest: number;
  interestBalanceDue: number;
  totalBalanceDue: number;
  monthlyInterestOnRemaining: number;
  monthlyRatePercent: number;
  yearlyRatePercent: number;
  elapsed: DurationBreakdown;
  dueDay: number;
  nextDueDate: string;
}

/**
 * Calculates live simple interest on Principal alone up to `asOfDate` (defaults to today),
 * using exact calendar month cycles anchored on `loan.startDate` (date they took the money).
 * Adjusts automatically if partial principal is returned on any specific transaction date.
 */
export function getLoanLiveSummary(loan: MoneyLoan, asOfDate = todayISO()): LoanLiveSummary {
  const monthlyRatePercent = Math.max(0, toMonthlyRate(loan.ratePercent, loan.rateUnit));
  const yearlyRatePercent = monthlyRatePercent * 12;
  const rMonth = monthlyRatePercent / 100;

  const sortedPayments = [...loan.payments].sort((a, b) => a.date.localeCompare(b.date));
  const principalPayments = sortedPayments.filter((p) => p.kind === 'principal');
  const interestPaid = sortedPayments
    .filter((p) => p.kind === 'interest')
    .reduce((sum, p) => sum + p.amount, 0);

  const principalRepaid = principalPayments.reduce((sum, p) => sum + p.amount, 0);
  const principalRemaining = Math.max(0, loan.principal - principalRepaid);

  const effectiveEndDate =
    loan.status === 'closed' && sortedPayments.length > 0
      ? sortedPayments[sortedPayments.length - 1].date
      : asOfDate;

  // Segment simple interest on remaining principal across chronological principal return dates
  let runningPrincipal = loan.principal;
  let cursorDate = loan.startDate;
  let accruedInterest = 0;

  for (const p of principalPayments) {
    if (p.date > effectiveEndDate) break;
    if (p.date > cursorDate && runningPrincipal > 0) {
      const seg = calculateDuration(cursorDate, p.date);
      const segCalc = calculateInterest({
        principal: runningPrincipal,
        ratePercent: monthlyRatePercent,
        rateUnit: 'monthly',
        months: seg.months,
        days: seg.days,
        fractionalMonths: seg.fractionalMonths,
      });
      accruedInterest += segCalc.totalInterest;
      cursorDate = p.date;
    }
    runningPrincipal = Math.max(0, runningPrincipal - p.amount);
  }

  if (effectiveEndDate > cursorDate && runningPrincipal > 0) {
    const tail = calculateDuration(cursorDate, effectiveEndDate);
    const tailCalc = calculateInterest({
      principal: runningPrincipal,
      ratePercent: monthlyRatePercent,
      rateUnit: 'monthly',
      months: tail.months,
      days: tail.days,
      fractionalMonths: tail.fractionalMonths,
    });
    accruedInterest += tailCalc.totalInterest;
  }

  const roundedAccrued = Math.round(accruedInterest);
  const interestBalanceDue = Math.max(0, roundedAccrued - interestPaid);
  const totalBalanceDue = loan.status === 'closed' ? 0 : principalRemaining + interestBalanceDue;
  const monthlyInterestOnRemaining = Math.round(principalRemaining * rMonth);
  const schedule = getNextInterestDueDate(loan.startDate, effectiveEndDate);

  return {
    principalOriginal: loan.principal,
    principalRepaid,
    principalRemaining,
    interestPaid,
    accruedInterest: roundedAccrued,
    interestBalanceDue,
    totalBalanceDue,
    monthlyInterestOnRemaining,
    monthlyRatePercent,
    yearlyRatePercent,
    elapsed: calculateDuration(loan.startDate, effectiveEndDate),
    dueDay: schedule.dueDay,
    nextDueDate: schedule.nextDueDate,
  };
}

export interface InterestPortfolioMetrics {
  activeLoansCount: number;
  totalPrincipalOut: number;
  monthlyInterestIncome: number;
  totalUnpaidInterest: number;
  totalInterestCollected: number;
  totalReceivableNow: number;
}

export function getInterestPortfolio(loans: MoneyLoan[], asOfDate = todayISO()): InterestPortfolioMetrics {
  let activeLoansCount = 0;
  let totalPrincipalOut = 0;
  let monthlyInterestIncome = 0;
  let totalUnpaidInterest = 0;
  let totalInterestCollected = 0;
  let totalReceivableNow = 0;

  for (const loan of loans) {
    const s = getLoanLiveSummary(loan, asOfDate);
    totalInterestCollected += s.interestPaid;
    if (loan.status === 'active') {
      activeLoansCount += 1;
      totalPrincipalOut += s.principalRemaining;
      monthlyInterestIncome += s.monthlyInterestOnRemaining;
      totalUnpaidInterest += s.interestBalanceDue;
      totalReceivableNow += s.totalBalanceDue;
    }
  }

  return {
    activeLoansCount,
    totalPrincipalOut,
    monthlyInterestIncome,
    totalUnpaidInterest,
    totalInterestCollected,
    totalReceivableNow,
  };
}
