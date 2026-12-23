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
