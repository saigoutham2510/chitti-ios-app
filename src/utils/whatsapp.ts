import type { PersonChit } from '../types';
import {
  formatINR,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  getChitPayoutMonthLabel,
  getEndMonthLabel,
  getMonthPayout,
} from './chitMath';

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const clean = normalizeIndianPhone(phone);
  const encoded = encodeURIComponent(text);
  return clean ? `https://wa.me/${clean}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function openWhatsApp(phone: string, text: string): void {
  const url = buildWhatsAppUrl(phone, text);
  window.open(url, '_blank', 'noopener,noreferrer');
}

function buildGenericPaymentReminder(params: {
  memberName: string;
  amountDue: number;
}): string {
  return [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Just a reminder: Your pending payment is *${formatINR(params.amountDue)}*.`,
    ``,
    `Thank you!`,
  ].join('\n');
}

export function composeReminderMessage(params: {
  memberName: string;
  groupName: string;
  slotNumber: number;
  month: number;
  monthLabel: string;
  due: number;
  paid: number;
  remaining: number;
  isPostLiftRate: boolean;
  dueDay: number;
  organizerName: string;
  organizerUpi?: string;
}): string {
  return buildGenericPaymentReminder({
    memberName: params.memberName,
    amountDue: params.remaining,
  });
}

export function composeCombinedMemberReminderMessage(params: {
  memberName: string;
  totalDue: number;
  organizerName: string;
  organizerUpi?: string;
}): string {
  return buildGenericPaymentReminder({
    memberName: params.memberName,
    amountDue: params.totalDue,
  });
}

export function composeSimpleReceiptMessage(params: {
  memberName: string;
  amount: number;
  mode?: string;
  date: string;
}): string {
  const modePart = params.mode ? ` (${params.mode})` : '';
  return [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Received *${formatINR(params.amount)}*${modePart} on ${params.date}.`,
    ``,
    `Thank you!`,
  ].join('\n');
}

export function composeReceiptMessage(params: {
  memberName: string;
  groupName: string;
  slotNumber: number;
  month: number;
  monthLabel: string;
  amountJustPaid: number;
  mode: string;
  date: string;
  totalPaidForMonth: number;
  dueForMonth: number;
  organizerName: string;
}): string {
  return composeSimpleReceiptMessage({
    memberName: params.memberName,
    amount: params.amountJustPaid,
    mode: params.mode,
    date: params.date,
  });
}

export function composeLiftMessage(params: {
  memberName: string;
  groupName: string;
  slotNumber: number;
  liftMonth: number;
  monthLabel: string;
  payoutAmount: number;
  newMonthlyDue: number;
  nextMonth: number;
  organizerName: string;
}): string {
  const lines = [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Payout amount of *${formatINR(params.payoutAmount)}* is confirmed.`,
  ];
  if (params.nextMonth > 0) {
    lines.push(`Your updated monthly payment from next month is *${formatINR(params.newMonthlyDue)}*.`);
  }
  lines.push(``);
  lines.push(`Thank you!`);
  return lines.join('\n');
}

export function composeLoanReminderMessage(params: {
  borrowerName: string;
  principalRemaining: number;
  monthlyRatePercent: number;
  monthlyInterest: number;
  interestBalanceDue: number;
  totalBalanceDue: number;
  startDate: string;
  organizerName: string;
  organizerUpi?: string;
}): string {
  const amount =
    params.interestBalanceDue > 0 ? params.interestBalanceDue : params.totalBalanceDue;
  return buildGenericPaymentReminder({
    memberName: params.borrowerName,
    amountDue: amount,
  });
}

export function composeChitPlanExplanationMessage(plan: {
  label?: string;
  chitValue: number;
  durationMonths: number;
  baseInstallment: number;
  postLiftExtra: number;
  month1Payout: number;
  monthlyIncrement: number;
  customPayouts?: Record<number, number>;
}): string {
  const getPayout = (m: number) =>
    plan.customPayouts && typeof plan.customPayouts[m] === 'number'
      ? plan.customPayouts[m]
      : plan.month1Payout + (m - 1) * plan.monthlyIncrement;

  const postLiftMonthly = plan.baseInstallment + plan.postLiftExtra;
  const lastMonth = plan.durationMonths;
  const lastPayout = getPayout(lastMonth);
  const fullBaseTotal = plan.baseInstallment * lastMonth;
  const waitingBonus = lastPayout - fullBaseTotal;
  const sampleLiftMonth = Math.min(4, Math.max(1, lastMonth - 1));
  const sampleLiftPayout = getPayout(sampleLiftMonth);

  const scheduleLines: string[] = [];
  for (let m = 1; m <= lastMonth; m++) {
    const num = String(m).padStart(2, '0');
    scheduleLines.push(`Month ${num}  →  *${formatINR(getPayout(m))}*`);
  }

  const isFixed = plan.postLiftExtra === 0;
  const lines = [
    `*${formatINR(plan.chitValue)} Chit Plan — Full Details & Process*`,
    ``,
    `*Quick Summary*`,
    `• Chit Value: *${formatINR(plan.chitValue)}*`,
    `• Duration: *${lastMonth} Months* (${lastMonth} Members)`,
    isFixed
      ? `• Fixed Monthly Payment: *${formatINR(plan.baseInstallment)} / month* (stays fixed even after lifting)`
      : `• Regular Monthly Payment: *${formatINR(plan.baseInstallment)} / month*`,
    ...(isFixed
      ? []
      : [
          `• After Lifting (from next month): *${formatINR(postLiftMonthly)} / month* (+${formatINR(plan.postLiftExtra)} extra)`,
        ]),
    `• Payout Starts at *${formatINR(getPayout(1))}* (Month 1) and grows *+${formatINR(plan.monthlyIncrement)}/month* up to *${formatINR(lastPayout)}* (Month ${lastMonth})`,
    ``,
    `*How It Works (Step-by-Step)*`,
    `1) *Monthly Saving:* All ${lastMonth} members pay *${formatINR(plan.baseInstallment)}* every month on time.`,
    `2) *Fixed Monthly Payout (No Bidding):* Each month, one member lifts the chit and receives the exact fixed amount from the table below—no auction or guessing.`,
    ...(isFixed
      ? [
          `3) *Same Fixed Amount After You Lift:* Your monthly payment stays fixed at *${formatINR(plan.baseInstallment)} / month* for all ${lastMonth} months — no extra increase after lifting.`,
        ]
      : [
          `3) *Payment Rule After You Lift:*`,
          `   • Before lifting: pay *${formatINR(plan.baseInstallment)} / month*`,
          `   • In your lift month: pay regular *${formatINR(plan.baseInstallment)}*`,
          `   • From the *very next month onwards*: pay *${formatINR(postLiftMonthly)} / month* until Month ${lastMonth}`,
        ]),
    `4) *Fair Rules:* Each slot can be lifted once in the ${lastMonth}-month cycle, and monthly payments continue regularly until all ${lastMonth} months complete.`,
    ``,
    `*Two Simple Examples*`,
    isFixed
      ? `• *If you need money early (Month ${sampleLiftMonth}):* You get *${formatINR(sampleLiftPayout)}*. You continue paying the same fixed ${formatINR(plan.baseInstallment)}/mo until Month ${lastMonth}.`
      : `• *If you need money early (Month ${sampleLiftMonth}):* You get *${formatINR(sampleLiftPayout)}*. You pay ${formatINR(plan.baseInstallment)}/mo for Months 1–${sampleLiftMonth}, then ${formatINR(postLiftMonthly)}/mo from Month ${sampleLiftMonth + 1} to Month ${lastMonth}.`,
    `• *If you save till the end (Month ${lastMonth}):* You pay ${formatINR(plan.baseInstallment)}/mo for all ${lastMonth} months (*${formatINR(fullBaseTotal)}* total) and receive *${formatINR(lastPayout)}*${waitingBonus > 0 ? ` — an extra *${formatINR(waitingBonus)}* bonus for waiting!` : `.`}`,
    ``,
    `*Month-by-Month Payout Chart*`,
    ...scheduleLines,
    ``,
    isFixed
      ? `_Note: Monthly payment stays fixed at ${formatINR(plan.baseInstallment)}/month for all ${lastMonth} months even after lifting._`
      : `_Note: Once you lift the chit, from the next month onwards you pay an extra ${formatINR(plan.postLiftExtra)}/month (total ${formatINR(postLiftMonthly)}/month)._`,
  ];

  return lines.join('\n');
}

/**
 * Detailed, friendly WhatsApp status message explaining a person's chit(s):
 * chit amount, start date, current month, whether paid out (with payout month & post-lift rule),
 * monthly amount, and current pending/paid status.
 */
export function composePersonChitSummaryMessage(params: {
  memberName: string;
  chits: PersonChit[];
}): string {
  const activeChits = params.chits.filter((c) => c.status === 'active');
  const targetChits = activeChits.length > 0 ? activeChits : params.chits;

  const lines: string[] = [
    `Namaste ${params.memberName} garu,`,
    ``,
    targetChits.length === 1
      ? `Here are your chit details:`
      : `Here is a summary of your *${targetChits.length} chits*:`,
    ``,
  ];

  let grandPending = 0;

  targetChits.forEach((chit, idx) => {
    const startLabel = getCalendarMonthLabel(chit.startMonth, 1);
    const endLabel = getEndMonthLabel(chit.startMonth, chit.durationMonths);
    const curLabel = getCalendarMonthLabel(chit.startMonth, chit.currentMonth);
    const curState = getChitMonthState(chit, chit.currentMonth);
    const life = getChitLifetimeSummary(chit);
    const payoutMo = getChitPayoutMonthLabel(chit);
    const payoutAmt = chit.liftMonth ? getMonthPayout(chit, chit.liftMonth) : null;

    grandPending += life.overdueTillCurrent;

    const prefix = targetChits.length > 1 ? `${idx + 1}) ` : '';
    lines.push(`${prefix}*${getChitDisplayName(chit)}*`);
    lines.push(`• Chit Amount: *${formatINR(chit.chitValue)}* (${chit.durationMonths} Months)`);
    lines.push(`• Started: *${startLabel}* (Ends ${endLabel})`);
    lines.push(`• Current Month: *Month ${chit.currentMonth} of ${chit.durationMonths}* (${curLabel})`);

    if (chit.payoutDisbursed) {
      const monthPart = payoutMo
        ? `${payoutMo}${chit.liftMonth ? ` (Month ${chit.liftMonth})` : ''}`
        : chit.liftMonth
        ? `Month ${chit.liftMonth}`
        : '';
      const amtPart = payoutAmt ? ` — Payout *${formatINR(payoutAmt)}*` : '';
      lines.push(`• Payout Status: *Paid Out*${monthPart ? ` in *${monthPart}*` : ''}${amtPart}`);
      if (chit.postLiftExtra > 0) {
        lines.push(
          `• Monthly Payment: *${formatINR(curState.due)}/month* (${formatINR(chit.baseInstallment)} base + ${formatINR(chit.postLiftExtra)} after payout)`
        );
      } else {
        lines.push(`• Monthly Payment: *${formatINR(curState.due)}/month* (Fixed even after payout)`);
      }
    } else if (chit.liftMonth) {
      const monthPart = payoutMo ? `${payoutMo} (Month ${chit.liftMonth})` : `Month ${chit.liftMonth}`;
      const amtPart = payoutAmt ? ` — *${formatINR(payoutAmt)}*` : '';
      lines.push(`• Payout Status: Lifted in *${monthPart}*${amtPart} (Payout pending)`);
      lines.push(`• Monthly Payment: *${formatINR(curState.due)}/month*`);
    } else {
      const schedPart = chit.scheduledPayoutMonth
        ? ` (Scheduled: *${getCalendarMonthLabel(chit.scheduledPayoutMonth, 1)}*)`
        : '';
      lines.push(`• Payout Status: *Not Paid Out yet*${schedPart}`);
      lines.push(`• Monthly Payment: *${formatINR(chit.baseInstallment)}/month*`);
    }

    if (chit.status === 'completed') {
      lines.push(`• Account Status: *Settled / Completed*`);
    } else if (life.overdueTillCurrent > 0) {
      lines.push(`• Pending Due: *${formatINR(life.overdueTillCurrent)}*`);
    } else {
      lines.push(`• Payment Status: *Paid up to Month ${chit.currentMonth}*`);
    }

    lines.push(``);
  });

  if (targetChits.length > 1 && grandPending > 0) {
    lines.push(`*Total Pending Across All Chits: ${formatINR(grandPending)}*`);
    lines.push(``);
  }

  lines.push(`Thank you!`);
  return lines.join('\n');
}

