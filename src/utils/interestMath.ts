import type { InterestCalcType, InterestRateUnit, MoneyLoan } from '../types';
import { todayISO } from './chitMath';

export interface DurationBreakdown {
  totalDays: number;
  months: number;
  days: number;
  fractionalMonths: number;
}

/**
 * Computes elapsed duration between two YYYY-MM-DD dates using
 * standard 30-day Indian personal interest (vaddi) months for clarity.
 */
export function calculateDuration(startDate: string, endDate: string): DurationBreakdown {
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
    return { totalDays: 0, months: 0, days: 0, fractionalMonths: 0 };
  }
  const diffMs = e.getTime() - s.getTime();
  const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const months = Math.floor(totalDays / 30);
  const days = totalDays % 30;
  return {
    totalDays,
    months,
    days,
    fractionalMonths: totalDays / 30,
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

export function calculateInterest(params: {
  principal: number;
  ratePercent: number;
  rateUnit: InterestRateUnit;
  calcType: InterestCalcType;
  months: number;
  days?: number;
}): InterestCalculationResult {
  const principal = Math.max(0, params.principal);
  const monthlyRatePercent = Math.max(0, toMonthlyRate(params.ratePercent, params.rateUnit));
  const yearlyRatePercent = monthlyRatePercent * 12;
  const rMonth = monthlyRatePercent / 100;
  const totalMonths = Math.max(0, params.months) + Math.max(0, params.days ?? 0) / 30;

  const monthlyInterest = Math.round(principal * rMonth);
  let totalInterest = 0;

  if (params.calcType === 'simple') {
    totalInterest = principal * rMonth * totalMonths;
  } else {
    // Monthly compounding for completed months + pro-rata simple interest for remaining days
    const wholeMonths = Math.floor(totalMonths);
    const remFrac = totalMonths - wholeMonths;
    const afterWhole = principal * Math.pow(1 + rMonth, wholeMonths);
    const finalAmount = afterWhole * (1 + rMonth * remFrac);
    totalInterest = finalAmount - principal;
  }

  const roundedInterest = Math.round(totalInterest);
  return {
    principal,
    monthlyRatePercent,
    yearlyRatePercent,
    monthlyInterest,
    totalInterest: roundedInterest,
    totalPayable: Math.round(principal + roundedInterest),
    durationMonths: Math.floor(totalMonths),
    durationDays: Math.round((totalMonths - Math.floor(totalMonths)) * 30),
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
}

/**
 * Calculates live accrued interest for a loan up to `asOfDate` (defaults to today).
 * Accounts for partial principal repayments chronologically so interest adjusts
 * automatically after each principal repayment.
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

  // Determine end date: if closed, use latest payment date (or startDate); otherwise asOfDate
  const effectiveEndDate =
    loan.status === 'closed' && sortedPayments.length > 0
      ? sortedPayments[sortedPayments.length - 1].date
      : asOfDate;

  // Segment interest accrual across chronological principal repayments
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
        calcType: loan.calcType,
        months: seg.months,
        days: seg.days,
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
      calcType: loan.calcType,
      months: tail.months,
      days: tail.days,
    });
    accruedInterest += tailCalc.totalInterest;
  }

  const roundedAccrued = Math.round(accruedInterest);
  const interestBalanceDue = Math.max(0, roundedAccrued - interestPaid);
  const totalBalanceDue = loan.status === 'closed' ? 0 : principalRemaining + interestBalanceDue;
  const monthlyInterestOnRemaining = Math.round(principalRemaining * rMonth);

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
