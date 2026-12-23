import { formatINR } from './chitMath';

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
  return [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Received *${formatINR(params.amountJustPaid)}* (${params.mode}) on ${params.date}.`,
    `Thank you!`,
  ].join('\n');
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
  const lastMonthNetGain = lastPayout - fullBaseTotal;
  const sampleLiftMonth = Math.min(4, Math.max(1, lastMonth - 1));
  const sampleLiftPayout = getPayout(sampleLiftMonth);

  const scheduleLines: string[] = [];
  for (let m = 1; m <= lastMonth; m++) {
    const num = String(m).padStart(2, '0');
    scheduleLines.push(`Month ${num}: *${formatINR(getPayout(m))}*`);
  }

  const lines = [
    `*${formatINR(plan.chitValue)} Personal Chit Plan — Complete Details*`,
    ``,
    `*1. Plan Overview*`,
    `• Chit Value: *${formatINR(plan.chitValue)}*`,
    `• Duration: *${lastMonth} Months* (${lastMonth} Slots)`,
    `• Monthly Payment (Before Lift): *${formatINR(plan.baseInstallment)} / month*`,
    `• Extra After Lift: *+${formatINR(plan.postLiftExtra)} / month* (Total *${formatINR(postLiftMonthly)} / month*)`,
    `• Payout Range: *${formatINR(getPayout(1))}* (Month 1) → *${formatINR(lastPayout)}* (Month ${lastMonth})`,
    ``,
    `*2. How the Process Works*`,
    `1) *Monthly Contribution:* Every member pays *${formatINR(plan.baseInstallment)}* every month on time.`,
    `2) *Fixed Monthly Payout (No Auction Hassle):* Every month, one member lifts the chit and receives the fixed payout shown in the chart below. The payout increases by *+${formatINR(plan.monthlyIncrement)}* every month.`,
    `3) *Post-Lift Payment Rule:* Once you lift the chit, you pay the regular *${formatINR(plan.baseInstallment)}* in your lift month. Starting from the *next month onwards*, you pay *${formatINR(postLiftMonthly)} / month* (${formatINR(plan.baseInstallment)} + ${formatINR(plan.postLiftExtra)}) for the remaining months.`,
    `   _Example: If you lift in Month ${sampleLiftMonth}, you get *${formatINR(sampleLiftPayout)}*, pay ${formatINR(plan.baseInstallment)} in Month ${sampleLiftMonth}, and pay ${formatINR(postLiftMonthly)}/mo from Month ${sampleLiftMonth + 1} to Month ${lastMonth}._`,
    `4) *Waiting Benefit (Savings):* Members who lift in later months receive a higher payout and pay fewer extra months. If you take it in Month ${lastMonth}, you pay *${formatINR(fullBaseTotal)}* total and receive *${formatINR(lastPayout)}* (${lastMonthNetGain >= 0 ? `*+${formatINR(lastMonthNetGain)} net gain*` : `${formatINR(lastMonthNetGain)}`}).`,
    `5) *Commitment:* Each slot can be lifted once during the ${lastMonth}-month cycle, and monthly installments must be paid regularly until Month ${lastMonth}.`,
    ``,
    `*3. Month-by-Month Payout Chart*`,
    ...scheduleLines,
    ``,
    `_Note: When you lift the chit, from the next month onwards you pay an extra ${formatINR(plan.postLiftExtra)}/month (total ${formatINR(postLiftMonthly)}/month)._`,
  ];

  return lines.join('\n');
}

