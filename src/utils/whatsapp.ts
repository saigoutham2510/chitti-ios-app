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
  const lines = [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Friendly reminder for your *${params.groupName}* (Slot #${params.slotNumber}):`,
    `• Month ${params.month} (${params.monthLabel})`,
    `• Installment Due: *${formatINR(params.due)}*${params.isPostLiftRate ? ' (includes post-lift extra)' : ''}`,
  ];

  if (params.paid > 0) {
    lines.push(`• Already Paid: ${formatINR(params.paid)}`);
    lines.push(`• Balance Pending: *${formatINR(params.remaining)}*`);
  }

  lines.push(`• Due Date: ${params.dueDay}th of the month`);

  if (params.organizerUpi) {
    lines.push(``);
    lines.push(`UPI ID: ${params.organizerUpi}`);
  }

  lines.push(``);
  lines.push(`Please share screenshot once paid. Thank you!`);
  if (params.organizerName) {
    lines.push(`— ${params.organizerName}`);
  }
  return lines.join('\n');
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
  const remaining = Math.max(0, params.dueForMonth - params.totalPaidForMonth);
  const statusLine =
    remaining === 0
      ? `Status: *PAID IN FULL*`
      : `Status: Partial (${formatINR(remaining)} remaining)`;

  const lines = [
    `*Payment Receipt — ${params.groupName}*`,
    `Member: ${params.memberName} (Slot #${params.slotNumber})`,
    `Month ${params.month} (${params.monthLabel})`,
    ``,
    `• Received: *${formatINR(params.amountJustPaid)}* via ${params.mode}`,
    `• Date: ${params.date}`,
    `• ${statusLine}`,
    ``,
    `Thank you!`,
  ];
  if (params.organizerName) lines.push(`— ${params.organizerName}`);
  return lines.join('\n');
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
    `*Chit Lift Confirmation — ${params.groupName}*`,
    `Congratulations ${params.memberName} garu!`,
    ``,
    `• Slot #${params.slotNumber} lifted in *Month ${params.liftMonth}* (${params.monthLabel})`,
    `• Payout Amount: *${formatINR(params.payoutAmount)}*`,
  ];

  if (params.nextMonth > 0) {
    lines.push(
      `• From Month ${params.nextMonth} onwards, your monthly payment will be *${formatINR(params.newMonthlyDue)}*`
    );
  }

  lines.push(``);
  lines.push(`Thank you!`);
  if (params.organizerName) lines.push(`— ${params.organizerName}`);
  return lines.join('\n');
}

export function composeMemberPortalShareMessage(params: {
  memberName: string;
  portalUrl: string;
  organizerName: string;
}): string {
  const lines = [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Here is your personal Chitti passbook link to check your monthly schedule, paid receipts, and lift details anytime on your phone:`,
    params.portalUrl,
  ];
  if (params.organizerName) {
    lines.push(``);
    lines.push(`— ${params.organizerName}`);
  }
  return lines.join('\n');
}

export function composeCombinedMemberReminderMessage(params: {
  memberName: string;
  items: Array<{
    groupName: string;
    slotNumber: number;
    month: number;
    monthLabel: string;
    remaining: number;
  }>;
  totalDue: number;
  organizerName: string;
  organizerUpi?: string;
}): string {
  const lines = [
    `Namaste ${params.memberName} garu,`,
    ``,
    `Here is your combined Chitti pending summary across all batches:`,
  ];
  for (const item of params.items) {
    lines.push(
      `• ${item.groupName} (Slot #${item.slotNumber}, M${item.month} ${item.monthLabel}): *${formatINR(item.remaining)}*`
    );
  }
  lines.push(``);
  lines.push(`*Total Payable: ${formatINR(params.totalDue)}*`);
  if (params.organizerUpi) {
    lines.push(`UPI ID: ${params.organizerUpi}`);
  }
  lines.push(``);
  lines.push(`Please share screenshot once paid. Thank you!`);
  if (params.organizerName) {
    lines.push(`— ${params.organizerName}`);
  }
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
  const lines = [
    `Namaste ${params.borrowerName} garu,`,
    ``,
    `Interest account summary (since ${params.startDate}):`,
    `• Principal Balance: *${formatINR(params.principalRemaining)}*`,
    `• Interest Rate: ${params.monthlyRatePercent.toFixed(2).replace(/\.00$/, '')}% / month (${formatINR(params.monthlyInterest)}/mo)`,
    `• Pending Interest: *${formatINR(params.interestBalanceDue)}*`,
    `• Total Balance (Principal + Interest): *${formatINR(params.totalBalanceDue)}*`,
  ];
  if (params.organizerUpi) {
    lines.push(``);
    lines.push(`UPI ID: ${params.organizerUpi}`);
  }
  lines.push(``);
  lines.push(`Thank you!`);
  if (params.organizerName) {
    lines.push(`— ${params.organizerName}`);
  }
  return lines.join('\n');
}

