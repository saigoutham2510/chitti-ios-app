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

