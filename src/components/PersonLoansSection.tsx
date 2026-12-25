import React, { useState } from 'react';
import {
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Edit3,
  MessageCircle,
  Percent,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  InterestRateUnit,
  LoanPayment,
  Member,
  MoneyLoan,
  PaymentMode,
} from '../types';
import {
  formatCompactINR,
  formatINR,
  formatPaymentMode,
  generateId,
  todayISO,
} from '../utils/chitMath';
import {
  addCalendarMonthsISO,
  formatOrdinalDay,
  formatShortDate,
  getLoanLiveSummary,
  getNextInterestDueDate,
} from '../utils/interestMath';
import {
  composeLoanReminderMessage,
  composeSimpleReceiptMessage,
  openWhatsApp,
} from '../utils/whatsapp';
import { BankAccountPicker, getEffectiveBankAccounts } from './BankAccountPicker';
import { BottomSheet } from './BottomSheet';

function parseNum(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

interface PersonLoansSectionProps {
  loans: MoneyLoan[];
  member: Member;
  organizerName: string;
  defaultPayMode: PaymentMode;
  bankAccounts?: string[];
  onAddBankAccount: (bankName: string) => void;
  onAddInterestForPerson: () => void;
  onUpdateLoan: (loan: MoneyLoan) => void;
  onDeleteLoan: (loanId: string) => void;
  onQuickPayLoanInterest: (loanId: string) => void;
  onShowToast: (msg: string) => void;
}

export const PersonLoansSection: React.FC<PersonLoansSectionProps> = ({
  loans,
  member,
  organizerName,
  defaultPayMode,
  bankAccounts,
  onAddBankAccount,
  onAddInterestForPerson,
  onUpdateLoan,
  onDeleteLoan,
  onQuickPayLoanInterest,
  onShowToast,
}) => {
  const effectiveBanks = getEffectiveBankAccounts(bankAccounts);
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);

  // Record Transaction Modal state
  const [txLoanId, setTxLoanId] = useState<string | null>(null);
  const [payKind, setPayKind] = useState<'interest' | 'principal' | 'topup'>('interest');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>(defaultPayMode);
  const [payBankAccount, setPayBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState('');

  // Edit Loan Modal state
  const [editLoanId, setEditLoanId] = useState<string | null>(null);
  const [ePrincipal, setEPrincipal] = useState('');
  const [eRate, setERate] = useState('');
  const [eUnit, setEUnit] = useState<InterestRateUnit>('monthly');
  const [eStartDate, setEStartDate] = useState('');
  const [eDueDate, setEDueDate] = useState('');
  const [eSurety, setESurety] = useState('');
  const [eNotes, setENotes] = useState('');

  if (loans.length === 0) return null;

  const txLoan = txLoanId ? loans.find((l) => l.id === txLoanId) ?? null : null;
  const txLoanSummary = txLoan ? getLoanLiveSummary(txLoan) : null;
  const editLoan = editLoanId ? loans.find((l) => l.id === editLoanId) ?? null : null;

  const openTxModal = (loan: MoneyLoan, kind: 'interest' | 'principal' | 'topup' = 'interest') => {
    const sum = getLoanLiveSummary(loan);
    setTxLoanId(loan.id);
    setPayKind(kind);
    setPayAmount(
      kind === 'topup'
        ? ''
        : kind === 'principal'
        ? String(sum.principalRemaining)
        : sum.monthlyInterestOnRemaining > 0
        ? String(sum.monthlyInterestOnRemaining)
        : sum.interestBalanceDue > 0
        ? String(sum.interestBalanceDue)
        : ''
    );
    setPayMode(defaultPayMode);
    setPayBankAccount(effectiveBanks[0] ?? 'Axis');
    setPayDate(todayISO());
    setPayNote('');
  };

  const handleSaveTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txLoan) return;
    const amt = parseNum(payAmount);
    if (!amt || amt <= 0) return;

    const entry: LoanPayment = {
      id: generateId('lpay'),
      amount: Math.round(amt),
      date: payDate || todayISO(),
      kind: payKind,
      mode: payMode,
      bankAccount: payMode === 'Bank' ? payBankAccount || effectiveBanks[0] : undefined,
      note: payNote.trim() || undefined,
    };

    onUpdateLoan({
      ...txLoan,
      payments: [...txLoan.payments, entry],
    });
    setTxLoanId(null);
    onShowToast(
      payKind === 'topup'
        ? `Added +${formatINR(entry.amount)} principal (Give More) ✓`
        : `Recorded ${formatINR(entry.amount)} (${payKind === 'interest' ? 'Interest' : 'Principal Back'}) via ${formatPaymentMode(entry.mode, entry.bankAccount)} ✓`
    );
  };

  const openEditModal = (loan: MoneyLoan) => {
    setEditLoanId(loan.id);
    setEPrincipal(String(loan.principal));
    setERate(String(loan.ratePercent));
    setEUnit(loan.rateUnit);
    setEStartDate(loan.startDate);
    setEDueDate(loan.dueDate ?? '');
    setESurety(loan.suretyNote ?? '');
    setENotes(loan.notes ?? '');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLoan) return;
    const pVal = parseNum(ePrincipal);
    const rVal = parseNum(eRate);
    if (!pVal || pVal <= 0 || rVal < 0) return;

    onUpdateLoan({
      ...editLoan,
      principal: Math.round(pVal),
      ratePercent: rVal,
      rateUnit: eUnit,
      calcType: 'simple',
      startDate: eStartDate || editLoan.startDate,
      dueDate: eDueDate || undefined,
      suretyNote: eSurety.trim() || undefined,
      notes: eNotes.trim() || undefined,
    });
    setEditLoanId(null);
    onShowToast('Interest entry updated ✓');
  };

  const buildCyclesForLoan = (loan: MoneyLoan) => {
    const sum = getLoanLiveSummary(loan);
    const completedCycles = sum.elapsed.months;
    const totalCycles = Math.max(3, completedCycles + 2, sum.nextDueCycle + 1);
    const taggedPayments = new Map<number, LoanPayment>();
    let untaggedInterestTotal = 0;

    for (const p of loan.payments) {
      if (p.kind !== 'interest') continue;
      if (typeof p.cycleMonth === 'number') {
        taggedPayments.set(p.cycleMonth, p);
      } else {
        untaggedInterestTotal += p.amount;
      }
    }

    const monthlyAmt = sum.monthlyInterestOnRemaining;
    let remainingUntagged = untaggedInterestTotal;

    const list: Array<{
      cycle: number;
      date: string;
      isNext: boolean;
      isPast: boolean;
      isPaid: boolean;
      taggedPaymentId: string | null;
      paymentMode?: PaymentMode;
      paymentBankAccount?: string;
    }> = [];

    for (let c = 1; c <= totalCycles; c++) {
      const iso = addCalendarMonthsISO(loan.startDate, c);
      const tagged = taggedPayments.get(c) ?? null;
      let coveredByUntagged = false;
      if (!tagged && monthlyAmt > 0 && remainingUntagged >= monthlyAmt) {
        coveredByUntagged = true;
        remainingUntagged -= monthlyAmt;
      }
      list.push({
        cycle: c,
        date: iso,
        isNext: iso === sum.nextDueDate,
        isPast: c <= completedCycles,
        isPaid: Boolean(tagged) || coveredByUntagged,
        taggedPaymentId: tagged?.id ?? null,
        paymentMode: tagged?.mode,
        paymentBankAccount: tagged?.bankAccount,
      });
    }
    return list;
  };

  const [pendingCycleAction, setPendingCycleAction] = useState<
    | { kind: 'single'; loan: MoneyLoan; cycle: number; date: string; amount: number }
    | { kind: 'past'; loan: MoneyLoan; cycles: Array<{ cycle: number; date: string }>; amount: number }
    | null
  >(null);
  const [cycleBankStep, setCycleBankStep] = useState(false);

  const handleConfirmCycleMode = (mode: PaymentMode, bankAccount?: string) => {
    if (!pendingCycleAction) return;
    const action = pendingCycleAction;
    setPendingCycleAction(null);
    setCycleBankStep(false);

    const chosenBank = mode === 'Bank' ? bankAccount : undefined;
    const modeLabel = formatPaymentMode(mode, chosenBank);

    if (action.kind === 'single') {
      const entry: LoanPayment = {
        id: generateId('lpay'),
        amount: action.amount,
        date: action.date,
        kind: 'interest',
        mode,
        bankAccount: chosenBank,
        note: `M${action.cycle} interest`,
        cycleMonth: action.cycle,
      };
      onUpdateLoan({
        ...action.loan,
        payments: [...action.loan.payments, entry],
      });
      onShowToast(`Marked M${action.cycle} (${formatINR(action.amount)}) paid via ${modeLabel} ✓`);
      return;
    }

    const perCycle = Math.round(action.amount / action.cycles.length);
    const entries: LoanPayment[] = action.cycles.map((c) => ({
      id: generateId('lpay'),
      amount: perCycle,
      date: c.date,
      kind: 'interest',
      mode,
      bankAccount: chosenBank,
      note: `M${c.cycle} interest (past paid)`,
      cycleMonth: c.cycle,
    }));
    onUpdateLoan({
      ...action.loan,
      payments: [...action.loan.payments, ...entries],
    });
    onShowToast(
      `Marked ${entries.length} past month${entries.length > 1 ? 's' : ''} paid via ${modeLabel} (${formatINR(
        entries.length * perCycle
      )}) ✓`
    );
  };

  const handleToggleCycle = (
    loan: MoneyLoan,
    item: { cycle: number; date: string; isPaid: boolean; taggedPaymentId: string | null }
  ) => {
    const sum = getLoanLiveSummary(loan);
    if (item.taggedPaymentId) {
      onUpdateLoan({
        ...loan,
        payments: loan.payments.filter((p) => p.id !== item.taggedPaymentId),
      });
      onShowToast(`Unmarked M${item.cycle} (${formatShortDate(item.date)})`);
      return;
    }
    if (item.isPaid) {
      onShowToast(`M${item.cycle} is covered by an earlier payment — delete it in History below.`);
      return;
    }
    const amt = sum.monthlyInterestOnRemaining;
    if (amt <= 0) return;

    setPendingCycleAction({
      kind: 'single',
      loan,
      cycle: item.cycle,
      date: item.date,
      amount: amt,
    });
  };

  const handleMarkPastCyclesPaid = (
    loan: MoneyLoan,
    unpaidCycles: Array<{ cycle: number; date: string }>
  ) => {
    const sum = getLoanLiveSummary(loan);
    const amt = sum.monthlyInterestOnRemaining;
    if (amt <= 0 || unpaidCycles.length === 0) return;

    setPendingCycleAction({
      kind: 'past',
      loan,
      cycles: unpaidCycles,
      amount: amt * unpaidCycles.length,
    });
  };

  const editPrincipalNum = Math.max(0, parseNum(ePrincipal));
  const editRateNum = Math.max(0, parseNum(eRate));
  const editMonthlyRate = eUnit === 'monthly' ? editRateNum : editRateNum / 12;
  const editEstMonthly = Math.round((editPrincipalNum * editMonthlyRate) / 100);
  const editEstYearly = Math.round((editPrincipalNum * editMonthlyRate * 12) / 100);
  const editCompletedCycles = eStartDate ? getNextInterestDueDate(eStartDate).completedCycles : 0;

  return (
    <section className="list-stack" style={{ gap: 10 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <h2 className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Percent size={15} color="var(--brand-gold-ink-strong)" />
          Money Interest ({loans.length})
        </h2>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{
            background: 'var(--brand-gold-soft)',
            borderColor: 'rgba(184, 134, 45, 0.35)',
            color: 'var(--brand-gold-ink-strong)',
          }}
          onClick={onAddInterestForPerson}
        >
          <Plus size={14} />
          Add Interest
        </button>
      </div>

      {loans.map((loan) => {
        const s = getLoanLiveSummary(loan);
        const isExpanded = expandedLoanId === loan.id;
        const rateLabel =
          loan.rateUnit === 'monthly'
            ? `${loan.ratePercent}%/mo (₹${loan.ratePercent})`
            : `${loan.ratePercent}%/yr`;
        const cycles = isExpanded ? buildCyclesForLoan(loan) : [];
        const unpaidPast = cycles.filter((c) => c.isPast && !c.isPaid);

        return (
          <div
            key={loan.id}
            className="card list-stack"
            style={{
              gap: 11,
              borderColor:
                loan.status === 'active' && s.isOverdue
                  ? 'rgba(220, 38, 38, 0.32)'
                  : 'rgba(184, 134, 45, 0.28)',
            }}
          >
            {/* Card Header (mirrors Chit card header) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className="row-title num" style={{ fontSize: 16 }}>
                  {formatCompactINR(s.principalRemaining)} Interest
                  {loan.status === 'closed' && <span className="badge badge-paid">Closed</span>}
                </p>
                <p
                  className="row-meta num"
                  style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}
                >
                  <Calendar size={12} />
                  <span>
                    Taken {formatShortDate(loan.startDate)} ({s.elapsed.months} mo
                    {s.elapsed.months === 1 ? '' : 's'})
                  </span>
                  <span>•</span>
                  <strong style={{ color: 'var(--brand-gold-ink-strong)' }}>
                    {formatINR(s.monthlyInterestOnRemaining)}/mo
                  </strong>
                </p>
                {loan.status === 'active' &&
                  (s.isOverdue && s.overdueSinceDate ? (
                    <p
                      className="row-meta num"
                      style={{ color: 'var(--status-pending)', fontWeight: 700, marginTop: 2 }}
                    >
                      Overdue since {formatShortDate(s.overdueSinceDate)}
                      {s.overdueDays > 0 ? ` (${s.overdueDays}d late)` : ''} • Due every{' '}
                      {formatOrdinalDay(s.dueDay)}
                    </p>
                  ) : (
                    <p
                      className="row-meta"
                      style={{ color: 'var(--brand-primary-text)', fontWeight: 600, marginTop: 2 }}
                    >
                      Due every {formatOrdinalDay(s.dueDay)}
                      {s.advancePaidMonths > 0
                        ? ` • Paid ${s.advancePaidMonths} mo${s.advancePaidMonths > 1 ? 's' : ''} ahead`
                        : ''}
                      {' • Next: '}
                      {formatShortDate(s.nextDueDate)}
                    </p>
                  ))}
                {loan.suretyNote && <p className="row-meta">Surety: {loan.suretyNote}</p>}
                {loan.notes && <p className="row-meta">{loan.notes}</p>}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                <span className="badge badge-gold num">{rateLabel}</span>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    type="button"
                    className="btn btn-whatsapp btn-sm"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                    title="Send WhatsApp reminder"
                    onClick={() => {
                      const msg = composeLoanReminderMessage({
                        borrowerName: loan.borrowerName || member.name,
                        principalRemaining: s.principalRemaining,
                        monthlyRatePercent: s.monthlyRatePercent,
                        monthlyInterest: s.monthlyInterestOnRemaining,
                        interestBalanceDue: s.interestBalanceDue,
                        totalBalanceDue: s.totalBalanceDue,
                        startDate: loan.startDate,
                        organizerName,
                      });
                      openWhatsApp(loan.borrowerPhone || member.phone, msg);
                    }}
                  >
                    <MessageCircle size={12} />
                    Remind
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                    onClick={() => openEditModal(loan)}
                  >
                    <Edit3 size={12} />
                    Edit
                  </button>
                </div>
              </div>
            </div>

            {/* KPI Strip + Action Bar (mirrors Chit card active month box) */}
            <div
              style={{
                background: 'var(--bg-subtle)',
                borderRadius: 14,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div>
                  <p className="kpi-label">Principal Left</p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 14.5 }}>
                    {formatINR(s.principalRemaining)}
                  </p>
                </div>
                <div>
                  <p className="kpi-label">Monthly Int.</p>
                  <p
                    className="num"
                    style={{
                      margin: 0,
                      fontWeight: 800,
                      fontSize: 14.5,
                      color: 'var(--brand-primary-text)',
                    }}
                  >
                    {formatINR(s.monthlyInterestOnRemaining)}
                  </p>
                </div>
                <div>
                  <p className="kpi-label">Int. Pending</p>
                  <p
                    className="num"
                    style={{
                      margin: 0,
                      fontWeight: 800,
                      fontSize: 14.5,
                      color: s.interestBalanceDue > 0 ? 'var(--status-pending)' : 'var(--status-paid)',
                    }}
                  >
                    {s.interestBalanceDue > 0 ? formatINR(s.interestBalanceDue) : 'Paid'}
                  </p>
                </div>
              </div>

              {loan.status === 'active' && (
                <div style={{ display: 'flex', gap: 7 }}>
                  {(s.interestBalanceDue > 0 || s.monthlyInterestOnRemaining > 0) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'var(--status-paid-bg)',
                        color: 'var(--status-paid)',
                        border: '1px solid rgba(21, 115, 71, 0.25)',
                        padding: '0 11px',
                        fontWeight: 700,
                      }}
                      title={
                        s.interestBalanceDue > 0
                          ? `Mark ${formatINR(s.interestBalanceDue)} interest paid`
                          : `Pay M${s.nextDueCycle} (${formatShortDate(s.nextDueDate)}) in advance`
                      }
                      onClick={() => onQuickPayLoanInterest(loan.id)}
                    >
                      <Check size={14} />
                      {s.interestBalanceDue > 0
                        ? `Pay ${formatCompactINR(s.interestBalanceDue)}`
                        : `M${s.nextDueCycle}`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => openTxModal(loan, 'interest')}
                  >
                    Record Payment
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ padding: '0 10px' }}
                    onClick={() => openTxModal(loan, 'topup')}
                  >
                    + Give
                  </button>
                </div>
              )}
            </div>

            {/* Footer Toggle Row (exact same pattern as Chit card) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="section-action"
                style={{ fontSize: 12.5 }}
                onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
              >
                {isExpanded
                  ? 'Hide Cycles & History'
                  : `Show Cycles & History (${loan.payments.length})`}
              </button>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}
                  onClick={() => {
                    const nextStatus = loan.status === 'active' ? 'closed' : 'active';
                    onUpdateLoan({ ...loan, status: nextStatus });
                    onShowToast(nextStatus === 'closed' ? 'Marked loan Closed ✓' : 'Reopened loan');
                  }}
                >
                  {loan.status === 'active' ? 'Mark Closed' : 'Reopen'}
                </button>
                <button
                  type="button"
                  style={{ fontSize: 12, fontWeight: 600, color: 'var(--status-pending)' }}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete ${formatINR(loan.principal)} interest entry for ${loan.borrowerName || member.name}?`
                      )
                    ) {
                      onDeleteLoan(loan.id);
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </div>

            {/* Expandable Monthly Cycles & Transaction History */}
            {isExpanded && (
              <div
                className="list-stack"
                style={{ gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <p className="helper-text">Tap any month to mark Paid / Unpaid:</p>
                  {loan.status === 'active' && unpaidPast.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'var(--status-paid-bg)',
                        color: 'var(--status-paid)',
                        minHeight: 28,
                        padding: '0 9px',
                        fontSize: 11.5,
                        fontWeight: 700,
                      }}
                      onClick={() => handleMarkPastCyclesPaid(loan, unpaidPast)}
                    >
                      <CheckCheck size={13} />
                      Mark Past {unpaidPast.length} Paid
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {cycles.map((item) => {
                    const badgeCls = item.isPaid
                      ? 'badge-paid'
                      : item.isPast
                      ? 'badge-pending'
                      : item.isNext
                      ? 'badge-gold'
                      : 'badge-upcoming';
                    return (
                      <button
                        key={item.cycle}
                        type="button"
                        className={`badge num ${badgeCls}`}
                        style={{
                          fontSize: 11.5,
                          padding: '5px 9px',
                          border: item.isPaid
                            ? '1px solid rgba(34, 197, 94, 0.35)'
                            : item.isPast
                            ? '1px solid rgba(239, 68, 68, 0.32)'
                            : '1px solid transparent',
                        }}
                        onClick={() => handleToggleCycle(loan, item)}
                      >
                        {item.isPaid && <Check size={11} />}
                        M{item.cycle}: {formatShortDate(item.date).replace(/ \d{4}$/, '')}
                        {item.isPaid && item.paymentMode
                          ? ` • ${formatPaymentMode(item.paymentMode, item.paymentBankAccount, true)}`
                          : ''}
                      </button>
                    );
                  })}
                </div>

                {loan.payments.length > 0 && (
                  <div className="list-card">
                    {[...loan.payments]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((p) => (
                        <div key={p.id} className="list-row" style={{ padding: '9px 11px' }}>
                          <div className="row-main">
                            <p className="row-title num" style={{ fontSize: 13.5 }}>
                              {p.kind === 'topup' ? `+${formatINR(p.amount)}` : formatINR(p.amount)}
                              <span
                                className={`badge ${
                                  p.kind === 'topup'
                                    ? 'badge-partial'
                                    : p.kind === 'principal'
                                    ? 'badge-gold'
                                    : 'badge-paid'
                                }`}
                              >
                                {p.kind === 'topup'
                                  ? 'Given (+Principal)'
                                  : p.kind === 'principal'
                                  ? 'Principal Back'
                                  : 'Interest'}
                              </span>
                              <span className="badge badge-upcoming">
                                {formatPaymentMode(p.mode, p.bankAccount)}
                              </span>
                            </p>
                            <p className="row-meta">
                              {formatShortDate(p.date)}
                              {p.note ? ` • ${p.note}` : ''}
                            </p>
                          </div>
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button
                              type="button"
                              className="btn btn-whatsapp btn-sm"
                              style={{ width: 30, height: 30, minHeight: 30, padding: 0 }}
                              title="Send WhatsApp Receipt"
                              onClick={() => {
                                const msg = composeSimpleReceiptMessage({
                                  memberName: loan.borrowerName || member.name,
                                  amount: p.amount,
                                  mode: formatPaymentMode(p.mode, p.bankAccount),
                                  date: p.date,
                                });
                                openWhatsApp(loan.borrowerPhone || member.phone, msg);
                              }}
                            >
                              <MessageCircle size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              style={{ width: 30, height: 30, minHeight: 30, padding: 0 }}
                              aria-label="Delete payment"
                              onClick={() => {
                                onUpdateLoan({
                                  ...loan,
                                  payments: loan.payments.filter((x) => x.id !== p.id),
                                });
                                onShowToast('Transaction removed');
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Record Transaction Bottom Sheet */}
      <BottomSheet
        open={Boolean(txLoan)}
        onClose={() => setTxLoanId(null)}
        title={txLoan ? `Interest Transaction — ${member.name}` : 'Record Transaction'}
      >
        {txLoan && txLoanSummary && (
          <form onSubmit={handleSaveTx} className="list-stack" style={{ gap: 11 }}>
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${payKind === 'interest' ? 'active' : ''}`}
                style={{ fontSize: 12 }}
                onClick={() => {
                  setPayKind('interest');
                  if (txLoanSummary.monthlyInterestOnRemaining > 0) {
                    setPayAmount(String(txLoanSummary.monthlyInterestOnRemaining));
                  }
                }}
              >
                Interest
              </button>
              <button
                type="button"
                className={`segmented-btn ${payKind === 'principal' ? 'active' : ''}`}
                style={{ fontSize: 12 }}
                onClick={() => {
                  setPayKind('principal');
                  setPayAmount(String(txLoanSummary.principalRemaining));
                }}
              >
                Principal Back
              </button>
              <button
                type="button"
                className={`segmented-btn ${payKind === 'topup' ? 'active' : ''}`}
                style={{ fontSize: 12 }}
                onClick={() => {
                  setPayKind('topup');
                  setPayAmount('');
                }}
              >
                + Give More
              </button>
            </div>

            {payKind === 'topup' && (
              <p className="helper-text" style={{ color: 'var(--brand-gold-ink-strong)' }}>
                Adds extra principal from the transaction date — monthly interest updates automatically.
              </p>
            )}

            {payKind === 'interest' && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {txLoanSummary.monthlyInterestOnRemaining > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setPayAmount(String(txLoanSummary.monthlyInterestOnRemaining))
                    }
                  >
                    1 Month ({formatINR(txLoanSummary.monthlyInterestOnRemaining)})
                  </button>
                )}
                {txLoanSummary.interestBalanceDue > 0 &&
                  txLoanSummary.interestBalanceDue !==
                    txLoanSummary.monthlyInterestOnRemaining && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPayAmount(String(txLoanSummary.interestBalanceDue))}
                    >
                      All Pending ({formatINR(txLoanSummary.interestBalanceDue)})
                    </button>
                  )}
              </div>
            )}

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="pl-amt">
                  {payKind === 'topup' ? 'Extra Principal Given (₹)' : 'Amount (₹)'}
                </label>
                <input
                  id="pl-amt"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="Enter amount"
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="pl-date">Date</label>
                <input
                  id="pl-date"
                  type="date"
                  className="field-input"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="pl-mode">Mode</label>
                <select
                  id="pl-mode"
                  className="field-select"
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank">Bank</option>
                </select>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="pl-note">Note</label>
                <input
                  id="pl-note"
                  className="field-input"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder={payKind === 'topup' ? 'Reason / ref' : 'Month / ref'}
                />
              </div>
            </div>

            {payMode === 'Bank' && (
              <BankAccountPicker
                bankAccounts={effectiveBanks}
                selected={payBankAccount}
                onSelect={setPayBankAccount}
                onAddBankAccount={onAddBankAccount}
                label={payKind === 'topup' ? 'Paid from Bank Account' : 'Received in Bank Account'}
              />
            )}

            <button type="submit" className="btn btn-primary btn-full">
              <CheckCircle2 size={16} />
              {payKind === 'topup'
                ? 'Add Extra Principal (Give More)'
                : `Save ${payKind === 'interest' ? 'Interest' : 'Principal Back'} Transaction`}
            </button>
          </form>
        )}
      </BottomSheet>

      {/* Edit Interest Entry Bottom Sheet */}
      <BottomSheet
        open={Boolean(editLoan)}
        onClose={() => setEditLoanId(null)}
        title="Edit Money Interest Entry"
      >
        {editLoan && (
          <form onSubmit={handleSaveEdit} className="list-stack" style={{ gap: 12 }}>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="el-principal">Principal (₹)</label>
                <input
                  id="el-principal"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={ePrincipal}
                  onChange={(e) => setEPrincipal(e.target.value.replace(/[^0-9.,]/g, ''))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="el-rate">Interest %</label>
                <input
                  id="el-rate"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={eRate}
                  onChange={(e) => setERate(e.target.value.replace(/[^0-9.]/g, ''))}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">Rate Unit (Principal Only)</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${eUnit === 'monthly' ? 'active' : ''}`}
                  onClick={() => setEUnit('monthly')}
                >
                  % / Month
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${eUnit === 'yearly' ? 'active' : ''}`}
                  onClick={() => setEUnit('yearly')}
                >
                  % / Year
                </button>
              </div>
            </div>

            <div
              className="card"
              style={{
                background: 'var(--brand-gold-soft)',
                borderColor: 'rgba(184, 134, 45, 0.34)',
                padding: '10px 12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span className="field-label" style={{ color: 'var(--brand-gold-ink)', margin: 0 }}>
                  Interest You Will Get
                </span>
                <span className="num" style={{ fontSize: 16, fontWeight: 800, color: 'var(--brand-gold-ink-strong)' }}>
                  {formatINR(editEstMonthly)} / mo
                </span>
              </div>
              <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', marginTop: 4 }}>
                Yearly: <strong>{formatINR(editEstYearly)}/yr</strong>
                {editCompletedCycles > 0 && (
                  <>
                    {' '}• Accrued ({editCompletedCycles} mo{editCompletedCycles > 1 ? 's' : ''}):{' '}
                    <strong>{formatINR(editCompletedCycles * editEstMonthly)}</strong>
                  </>
                )}
              </p>
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="el-start">Date Taken</label>
                <input
                  id="el-start"
                  type="date"
                  className="field-input"
                  value={eStartDate}
                  onChange={(e) => setEStartDate(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="el-due">Return Date (Opt.)</label>
                <input
                  id="el-due"
                  type="date"
                  className="field-input"
                  value={eDueDate}
                  onChange={(e) => setEDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="el-surety">Pro-Note / Surety</label>
              <input
                id="el-surety"
                className="field-input"
                value={eSurety}
                onChange={(e) => setESurety(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="el-notes">Notes</label>
              <input
                id="el-notes"
                className="field-input"
                value={eNotes}
                onChange={(e) => setENotes(e.target.value)}
                placeholder="Optional"
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full">
              <Check size={16} />
              Save Interest Changes
            </button>
          </form>
        )}
      </BottomSheet>

      {/* Payment Mode Picker when marking interest cycle(s) paid */}
      <BottomSheet
        open={Boolean(pendingCycleAction)}
        onClose={() => {
          setPendingCycleAction(null);
          setCycleBankStep(false);
        }}
        title="How was this paid?"
      >
        {pendingCycleAction && (
          <div className="list-stack" style={{ gap: 12 }}>
            <div
              className="card"
              style={{
                background: 'var(--bg-subtle)',
                padding: '10px 13px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <p className="row-title" style={{ fontSize: 14 }}>
                  {pendingCycleAction.loan.borrowerName || member.name}
                </p>
                <p className="row-meta">
                  {pendingCycleAction.kind === 'single'
                    ? `Interest M${pendingCycleAction.cycle} (${formatShortDate(pendingCycleAction.date)})`
                    : `${pendingCycleAction.cycles.length} Past Interest Months`}
                </p>
              </div>
              <span className="num" style={{ fontSize: 17, fontWeight: 800, color: 'var(--brand-primary-text)' }}>
                {formatINR(pendingCycleAction.amount)}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {(['UPI', 'Cash', 'Bank'] as PaymentMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn ${m === 'Bank' && cycleBankStep ? 'btn-primary' : 'btn-outline'}`}
                  style={{
                    minHeight: 50,
                    fontSize: 15,
                    fontWeight: 700,
                    background: m === 'Bank' && cycleBankStep ? undefined : 'var(--bg-surface)',
                  }}
                  onClick={() => {
                    if (m === 'Bank') {
                      setCycleBankStep(true);
                    } else {
                      handleConfirmCycleMode(m);
                    }
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            {cycleBankStep && (
              <BankAccountPicker
                bankAccounts={effectiveBanks}
                onSelect={(acc) => handleConfirmCycleMode('Bank', acc)}
                onAddBankAccount={onAddBankAccount}
                label="Which Bank Account?"
                instantAction
              />
            )}
          </div>
        )}
      </BottomSheet>
    </section>
  );
};
