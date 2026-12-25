import type { PersonChit } from '../types';
import {
  formatINR,
  getCalendarYearMonth,
  getChitLifetimeSummary,
  getChitMonthState,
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
  const isFixed = plan.postLiftExtra === 0;

  const getTotalPaid = (liftMonth: number) =>
    liftMonth * plan.baseInstallment + Math.max(0, lastMonth - liftMonth) * postLiftMonthly;

  const month1Payout = getPayout(1);
  const month1Paid = getTotalPaid(1);
  const month1Net = month1Payout - month1Paid;

  const lastPayout = getPayout(lastMonth);
  const lastPaid = getTotalPaid(lastMonth);
  const lastNet = lastPayout - lastPaid;

  let breakEvenMonth: number | null = null;
  for (let m = 1; m <= lastMonth; m++) {
    if (getPayout(m) - getTotalPaid(m) >= 0) {
      breakEvenMonth = m;
      break;
    }
  }

  const fmtNet = (net: number): string => {
    if (net === 0) return '₹0 (Even)';
    return `${net > 0 ? '+' : '-'}${formatINR(Math.abs(net))}`;
  };

  // Build narrow ASCII monospace table (zero broken glyphs, aligns on every iPhone/Android)
  const payoutStrs: string[] = [];
  const netStrs: string[] = [];
  for (let m = 1; m <= lastMonth; m++) {
    const p = getPayout(m);
    const net = p - getTotalPaid(m);
    payoutStrs.push(formatINR(p));
    netStrs.push(fmtNet(net));
  }
  const colPayoutW = Math.max(6, ...payoutStrs.map((s) => s.length));
  const colNetW = Math.max(11, ...netStrs.map((s) => s.length));

  const tableLines: string[] = [
    `Mo | ${'Payout'.padEnd(colPayoutW)} | ${'Profit/Cost'.padEnd(colNetW)}`,
    `---+-${'-'.repeat(colPayoutW)}-+-${'-'.repeat(colNetW)}`,
  ];
  for (let m = 1; m <= lastMonth; m++) {
    const num = String(m).padStart(2, '0');
    const pStr = payoutStrs[m - 1].padEnd(colPayoutW);
    const nStr = netStrs[m - 1];
    tableLines.push(`${num} | ${pStr} | ${nStr}`);
  }

  const exampleLines: string[] = [
    `- *Early Lift (Month 1):* Get *${formatINR(month1Payout)}* now. Total paid over ${lastMonth} mos: ${formatINR(month1Paid)} (${formatINR(Math.abs(month1Net))} early-cash cost).`,
  ];
  if (breakEvenMonth && breakEvenMonth > 1 && breakEvenMonth < lastMonth) {
    const bePayout = getPayout(breakEvenMonth);
    const bePaid = getTotalPaid(breakEvenMonth);
    const beNet = bePayout - bePaid;
    exampleLines.push(
      `- *Break-Even (Month ${breakEvenMonth}):* Get *${formatINR(bePayout)}*. Total paid: ${formatINR(bePaid)} (${beNet === 0 ? '₹0 difference' : `+${formatINR(beNet)} profit`}).`
    );
  }
  exampleLines.push(
    `- *Wait till End (Month ${lastMonth}):* Get *${formatINR(lastPayout)}*. Total paid: ${formatINR(lastPaid)} (${lastNet > 0 ? `+${formatINR(lastNet)} profit bonus` : fmtNet(lastNet)}).`
  );

  const lines = [
    `*${formatINR(plan.chitValue)} CHIT PLAN (${lastMonth} Months${isFixed ? ' - Fixed' : ''})*`,
    `-------------------------`,
    ``,
    `*PLAN SUMMARY*`,
    `- Chit Value  : *${formatINR(plan.chitValue)}*`,
    `- Duration    : *${lastMonth} Months* (${lastMonth} Members)`,
    ...(isFixed
      ? [`- Monthly Pay : *${formatINR(plan.baseInstallment)}/mo* (Fixed even after lift)`]
      : [
          `- Before Lift : *${formatINR(plan.baseInstallment)}/mo*`,
          `- After Lift  : *${formatINR(postLiftMonthly)}/mo* (+${formatINR(plan.postLiftExtra)}/mo)`,
        ]),
    `- Due Window  : *1st to 10th* of every month`,
    `- Pay Via     : *UPI / Bank / Cash*`,
    ``,
    `*HOW IT WORKS (3 STEPS)*`,
    `1. Pay *${formatINR(plan.baseInstallment)}* every month (1st-10th).`,
    `2. Lift in any month you need cash - fixed payout, *no bidding*.`,
    isFixed
      ? `3. Even after lifting, your payment stays *${formatINR(plan.baseInstallment)}/mo* till Month ${lastMonth}.`
      : `3. From the *next month after lifting*, pay *${formatINR(postLiftMonthly)}/mo* till Month ${lastMonth}.`,
    ``,
    `*SIMPLE EXAMPLES*`,
    ...exampleLines,
    ``,
    `*MONTH-BY-MONTH PAYOUT*`,
    `_(- = early cash cost, + = profit bonus)_`,
    '```',
    ...tableLines,
    '```',
    ``,
    `_Payout grows +${formatINR(plan.monthlyIncrement)} every month. Reply to confirm your slot!_`,
  ];

  return lines.join('\n');
}

function formatPlainINR(amount: number): string {
  return formatINR(Math.round(amount)).replace(/^₹/, '');
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatMonthHeader(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const mIdx = (Number(mStr) || 1) - 1;
  const mon = SHORT_MONTHS[Math.max(0, Math.min(11, mIdx))] ?? 'Jan';
  return `${mon} - ${year}`;
}

/**
 * Keeps custom short labels intact (e.g. "str", "Mom") while trimming redundant
 * primary member name repeats created when merging accounts
 * (e.g. "Suresh Rao (Aunty)" -> "Aunty", "Ravi (Suresh R.)" -> "Ravi").
 */
function compactChitLabel(rawLabel: string | undefined, memberName: string): string {
  const label = rawLabel?.trim() || '';
  if (!label) return '';

  const lowerLabel = label.toLowerCase();
  const lowerMember = memberName.trim().toLowerCase();

  // Case 1: "<MemberName> (<SubLabel>)" -> "<SubLabel>"
  if (lowerMember && lowerLabel.startsWith(lowerMember)) {
    const rest = label.slice(memberName.trim().length).trim();
    const m = rest.match(/^\(([^)]+)\)$/);
    if (m && m[1].trim()) return m[1].trim();
  }

  // Case 2: "<OtherName> (<Reference to MemberName>)" -> "<OtherName>"
  const parenMatch = label.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (parenMatch) {
    const before = parenMatch[1].trim();
    const inside = parenMatch[2].trim().toLowerCase();
    const memberFirstWord = lowerMember.split(/\s+/)[0] || '';
    const stem = memberFirstWord.slice(0, Math.min(5, memberFirstWord.length));
    if (before && stem.length >= 4 && inside.includes(stem)) {
      return before;
    }
  }

  return label;
}

/**
 * Ultra-simple notebook-style WhatsApp summary for a person's chits:
 *
 * ```
 * Dec - 2026
 *
 *   38,500 - 7th month
 *   37,500 - 6th month
 *   37,500 - 6th month
 *   36,500 - 5th month
 *   10,000 - str 3rd month
 * --------
 * 1,60,000
 * ```
 */
export function composePersonChitSummaryMessage(params: {
  memberName: string;
  chits: PersonChit[];
  interestLines?: Array<{ label: string; amount: number }>;
}): string {
  const activeChits = params.chits.filter((c) => c.status === 'active');
  const targetChits = activeChits.length > 0 ? activeChits : params.chits;
  const extraInterest = (params.interestLines ?? []).filter((l) => l.amount > 0);

  let grandPending = 0;
  let grandMonthly = 0;
  let latestYM = '';

  const rowData = targetChits.map((chit) => {
    const curState = getChitMonthState(chit, chit.currentMonth);
    const life = getChitLifetimeSummary(chit);
    const ym = getCalendarYearMonth(chit.startMonth, chit.currentMonth);
    if (ym > latestYM) latestYM = ym;

    grandPending += life.overdueTillCurrent;
    grandMonthly += curState.due;

    let pendingMonths = 0;
    for (let m = 1; m <= chit.currentMonth; m++) {
      if (getChitMonthState(chit, m).remaining > 0) pendingMonths += 1;
    }

    const shortLabel = compactChitLabel(chit.label, params.memberName);
    const ordinal = formatOrdinal(chit.currentMonth);
    const monthText = `${shortLabel ? `${shortLabel} ` : ''}${ordinal} month`;

    return {
      monthText,
      overdue: life.overdueTillCurrent,
      monthlyDue: curState.due,
      pendingMonths,
    };
  });

  if (!latestYM) {
    const now = new Date();
    latestYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  const interestTotal = extraInterest.reduce((sum, l) => sum + l.amount, 0);
  const hasPending = grandPending > 0;
  const totalAmount = (hasPending ? grandPending : grandMonthly) + interestTotal;
  const totalStr = formatPlainINR(totalAmount);

  const formattedRows = [
    ...rowData.map((r) => {
      const amtCol = hasPending
        ? r.overdue > 0
          ? formatPlainINR(r.overdue)
          : 'Paid'
        : formatPlainINR(r.monthlyDue);
      const extraMos = hasPending && r.pendingMonths > 1 ? ` (${r.pendingMonths} mos)` : '';
      return {
        amtCol,
        desc: `${r.monthText}${extraMos}`,
      };
    }),
    ...extraInterest.map((l) => ({
      amtCol: formatPlainINR(l.amount),
      desc: l.label,
    })),
  ];

  const amtW = Math.max(totalStr.length, ...formattedRows.map((r) => r.amtCol.length));
  const divider = '-'.repeat(amtW);

  const blockLines = [
    formatMonthHeader(latestYM),
    ``,
    ...formattedRows.map((r) => `${r.amtCol.padStart(amtW)} - ${r.desc}`),
    divider,
    totalStr.padStart(amtW),
  ];

  return ['```', ...blockLines, '```'].join('\n');
}

