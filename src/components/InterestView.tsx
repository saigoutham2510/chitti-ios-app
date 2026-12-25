import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Edit3,
  MessageCircle,
  Percent,
  Plus,
  Search,
  Trash2,
  User,
  X,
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
  getCurrentYearMonth,
  todayISO,
} from '../utils/chitMath';
import {
  addCalendarMonthsISO,
  calculateDuration,
  calculateInterest,
  formatOrdinalDay,
  formatShortDate,
  getInterestPortfolio,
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
import { PersonAutocomplete } from './PersonAutocomplete';

interface InterestViewProps {
  loans: MoneyLoan[];
  members: Member[];
  initialDueFilter?: 'all' | 'due' | 'past_due' | 'paid';
  organizerName: string;
  organizerUpi: string;
  bankAccounts?: string[];
  onAddBankAccount: (bankName: string) => void;
  onOpenPersonForLoan: (loan: MoneyLoan) => void;
  onAddLoan: (loan: MoneyLoan) => void;
  onUpdateLoan: (loan: MoneyLoan) => void;
  onDeleteLoan: (loanId: string) => void;
  onQuickPayLoanInterest: (loanId: string) => void;
  onShowToast: (msg: string) => void;
}

function parseNum(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export const InterestView: React.FC<InterestViewProps> = ({
  loans,
  members,
  initialDueFilter = 'all',
  organizerName,
  organizerUpi,
  bankAccounts,
  onAddBankAccount,
  onOpenPersonForLoan,
  onAddLoan,
  onUpdateLoan,
  onDeleteLoan,
  onQuickPayLoanInterest,
  onShowToast,
}) => {
  const effectiveBanks = useMemo(() => getEffectiveBankAccounts(bankAccounts), [bankAccounts]);
  const [subTab, setSubTab] = useState<'loans' | 'calculator'>('loans');
  const [statusFilter, setStatusFilter] = useState<'active' | 'closed'>('active');
  const [dueFilter, setDueFilter] = useState<'all' | 'due' | 'past_due' | 'paid'>(initialDueFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Add / Edit Loan Sheet state
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [linkedMemberId, setLinkedMemberId] = useState<string>('');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [principal, setPrincipal] = useState('100000');
  const [ratePercent, setRatePercent] = useState('2');
  const [rateUnit, setRateUnit] = useState<InterestRateUnit>('monthly');
  const [startDate, setStartDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [suretyNote, setSuretyNote] = useState('');
  const [loanNotes, setLoanNotes] = useState('');
  const [markPastPaid, setMarkPastPaid] = useState(true);
  const [pastMonthsStr, setPastMonthsStr] = useState('0');

  // Selected Loan Detail / Payment Sheet
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [payKind, setPayKind] = useState<'interest' | 'principal' | 'topup'>('interest');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payBankAccount, setPayBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState('');

  // Quick Calculator state (Principal-only Simple Interest)
  const [calcPrincipal, setCalcPrincipal] = useState('100000');
  const [calcRate, setCalcRate] = useState('2');
  const [calcUnit, setCalcUnit] = useState<InterestRateUnit>('monthly');
  const [durationMode, setDurationMode] = useState<'dates' | 'manual'>('dates');
  const [calcMonths, setCalcMonths] = useState('6');
  const [calcStart, setCalcStart] = useState(todayISO());
  const [calcEnd, setCalcEnd] = useState(() => addCalendarMonthsISO(todayISO(), 6));

  const currentYM = getCurrentYearMonth();
  const portfolio = useMemo(() => getInterestPortfolio(loans), [loans]);
  const loansInStatus = useMemo(
    () => loans.filter((l) => l.status === statusFilter).map((loan) => ({ loan, summary: getLoanLiveSummary(loan) })),
    [loans, statusFilter]
  );
  const isLoanPastMonthDue = (summary: ReturnType<typeof getLoanLiveSummary>) =>
    summary.interestBalanceDue > 0 &&
    Boolean(summary.overdueSinceDate && summary.overdueSinceDate.slice(0, 7) < currentYM);

  const dueLoansCount = useMemo(
    () => loansInStatus.filter((r) => r.summary.isOverdue || r.summary.interestBalanceDue > 0).length,
    [loansInStatus]
  );
  const pastDueLoansCount = useMemo(
    () => loansInStatus.filter((r) => isLoanPastMonthDue(r.summary)).length,
    [loansInStatus, currentYM]
  );
  const paidLoansCount = useMemo(
    () => loansInStatus.filter((r) => r.summary.interestBalanceDue === 0 && !r.summary.isOverdue).length,
    [loansInStatus]
  );
  const filteredLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loansInStatus
      .filter(({ loan, summary }) => {
        if (statusFilter === 'active') {
          if (dueFilter === 'due' && !(summary.isOverdue || summary.interestBalanceDue > 0)) return false;
          if (dueFilter === 'past_due' && !isLoanPastMonthDue(summary)) return false;
          if (dueFilter === 'paid' && (summary.interestBalanceDue > 0 || summary.isOverdue)) return false;
        }
        if (!q) return true;
        return (
          loan.borrowerName.toLowerCase().includes(q) ||
          loan.borrowerPhone.includes(q) ||
          (loan.notes?.toLowerCase().includes(q) ?? false)
        );
      })
      .map((r) => r.loan);
  }, [loansInStatus, statusFilter, dueFilter, searchQuery, currentYM]);
  const selectedLoan = loans.find((l) => l.id === selectedLoanId) ?? null;
  const selectedLoanSummary = selectedLoan ? getLoanLiveSummary(selectedLoan) : null;

  const calcResult = useMemo(() => {
    if (durationMode === 'dates') {
      const dur = calculateDuration(calcStart, calcEnd);
      return calculateInterest({
        principal: Math.max(0, parseNum(calcPrincipal)),
        ratePercent: Math.max(0, parseNum(calcRate)),
        rateUnit: calcUnit,
        months: dur.months,
        days: 0,
        fractionalMonths: dur.months,
      });
    }
    return calculateInterest({
      principal: Math.max(0, parseNum(calcPrincipal)),
      ratePercent: Math.max(0, parseNum(calcRate)),
      rateUnit: calcUnit,
      months: Math.max(0, Math.floor(parseNum(calcMonths))),
      days: 0,
    });
  }, [calcPrincipal, calcRate, calcUnit, durationMode, calcMonths, calcStart, calcEnd]);

  const formCompletedCycles = startDate ? getNextInterestDueDate(startDate).completedCycles : 0;
  const formPrincipalNum = Math.max(0, parseNum(principal));
  const formRateNum = Math.max(0, parseNum(ratePercent));
  const formMonthlyRate = rateUnit === 'monthly' ? formRateNum : formRateNum / 12;
  const formEstMonthlyInt = Math.round((formPrincipalNum * formMonthlyRate) / 100);
  const formEstYearlyInt = Math.round((formPrincipalNum * formMonthlyRate * 12) / 100);
  const safeFormPastCount = Math.max(
    0,
    Math.min(formCompletedCycles, Math.floor(parseNum(pastMonthsStr)))
  );

  const openNewLoanModal = (prefill?: {
    principal?: number;
    rate?: number;
    unit?: InterestRateUnit;
    start?: string;
  }) => {
    const initStart = prefill?.start ?? todayISO();
    const initCycles = initStart ? getNextInterestDueDate(initStart).completedCycles : 0;
    setEditingLoanId(null);
    setLinkedMemberId('');
    setBorrowerName('');
    setBorrowerPhone('');
    setPrincipal(String(prefill?.principal ?? 100000));
    setRatePercent(String(prefill?.rate ?? 2));
    setRateUnit(prefill?.unit ?? 'monthly');
    setStartDate(initStart);
    setDueDate('');
    setSuretyNote('');
    setLoanNotes('');
    setMarkPastPaid(true);
    setPastMonthsStr(String(initCycles));
    setShowLoanForm(true);
  };

  const openEditLoanModal = (loan: MoneyLoan) => {
    setEditingLoanId(loan.id);
    setLinkedMemberId(loan.memberId ?? '');
    setBorrowerName(loan.borrowerName);
    setBorrowerPhone(loan.borrowerPhone);
    setPrincipal(String(loan.principal));
    setRatePercent(String(loan.ratePercent));
    setRateUnit(loan.rateUnit);
    setStartDate(loan.startDate);
    setDueDate(loan.dueDate ?? '');
    setSuretyNote(loan.suretyNote ?? '');
    setLoanNotes(loan.notes ?? '');
    setShowLoanForm(true);
  };

  const handleSaveLoanForm = (e: React.FormEvent) => {
    e.preventDefault();
    const pVal = parseNum(principal);
    const rVal = parseNum(ratePercent);
    if (!borrowerName.trim() || !pVal || pVal <= 0 || rVal < 0) return;

    if (editingLoanId) {
      const existing = loans.find((l) => l.id === editingLoanId);
      if (!existing) return;
      onUpdateLoan({
        ...existing,
        borrowerName: borrowerName.trim(),
        borrowerPhone: borrowerPhone.trim(),
        memberId: linkedMemberId || undefined,
        principal: Math.round(pVal),
        ratePercent: rVal,
        rateUnit,
        calcType: 'simple',
        startDate,
        dueDate: dueDate || undefined,
        suretyNote: suretyNote.trim() || undefined,
        notes: loanNotes.trim() || undefined,
      });
      setShowLoanForm(false);
      setEditingLoanId(null);
      onShowToast('Updated loan & start date ✓');
      return;
    }

    const initialPayments: LoanPayment[] = [];
    if (markPastPaid && safeFormPastCount > 0 && formEstMonthlyInt > 0) {
      for (let c = 1; c <= safeFormPastCount; c++) {
        initialPayments.push({
          id: generateId('lpay'),
          amount: formEstMonthlyInt,
          date: addCalendarMonthsISO(startDate, c),
          kind: 'interest',
          mode: 'UPI',
          note: `M${c} interest (prior paid)`,
          cycleMonth: c,
        });
      }
    }

    const newLoan: MoneyLoan = {
      id: generateId('loan'),
      borrowerName: borrowerName.trim(),
      borrowerPhone: borrowerPhone.trim(),
      memberId: linkedMemberId || undefined,
      principal: Math.round(pVal),
      ratePercent: rVal,
      rateUnit,
      calcType: 'simple',
      startDate,
      dueDate: dueDate || undefined,
      status: 'active',
      suretyNote: suretyNote.trim() || undefined,
      notes: loanNotes.trim() || undefined,
      payments: initialPayments,
      createdAt: new Date().toISOString(),
    };
    onAddLoan(newLoan);
    setShowLoanForm(false);
    setSubTab('loans');
    setStatusFilter('active');
    onShowToast(
      initialPayments.length > 0
        ? `Added ${formatINR(newLoan.principal)} (${initialPayments.length} past mos marked paid ✓)`
        : `Added ${formatINR(newLoan.principal)} interest entry for ${newLoan.borrowerName}`
    );
  };

  const openLoanDetail = (loan: MoneyLoan) => {
    const sum = getLoanLiveSummary(loan);
    setSelectedLoanId(loan.id);
    setPayKind('interest');
    setPayAmount(
      sum.monthlyInterestOnRemaining > 0
        ? String(sum.monthlyInterestOnRemaining)
        : sum.interestBalanceDue > 0
        ? String(sum.interestBalanceDue)
        : ''
    );
    setPayMode('UPI');
    setPayDate(todayISO());
    setPayNote('');
  };

  const handleRecordLoanPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    const amt = parseNum(payAmount);
    if (!amt || amt <= 0) return;

    const entry: LoanPayment = {
      id: generateId('lpay'),
      amount: Math.round(amt),
      date: payDate,
      kind: payKind,
      mode: payMode,
      bankAccount: payMode === 'Bank' ? payBankAccount || effectiveBanks[0] : undefined,
      note: payNote.trim() || undefined,
    };
    const updated: MoneyLoan = {
      ...selectedLoan,
      payments: [...selectedLoan.payments, entry],
    };
    onUpdateLoan(updated);
    setPayAmount('');
    setPayNote('');
    onShowToast(
      payKind === 'topup'
        ? `Added +${formatINR(entry.amount)} principal (Give More) on ${formatShortDate(entry.date)} ✓`
        : `Recorded ${formatINR(entry.amount)} (${payKind === 'interest' ? 'Interest' : 'Principal Back'}) on ${formatShortDate(entry.date)}`
    );
  };

  const handleDeleteLoanPayment = (entryId: string) => {
    if (!selectedLoan) return;
    onUpdateLoan({
      ...selectedLoan,
      payments: selectedLoan.payments.filter((p) => p.id !== entryId),
    });
    onShowToast('Payment entry removed');
  };

  const handleToggleLoanStatus = () => {
    if (!selectedLoan) return;
    const next = selectedLoan.status === 'active' ? 'closed' : 'active';
    onUpdateLoan({ ...selectedLoan, status: next });
    onShowToast(next === 'closed' ? 'Marked loan as Closed' : 'Reopened loan as Active');
  };

  const handleSendWhatsApp = (loan: MoneyLoan) => {
    const s = getLoanLiveSummary(loan);
    const msg = composeLoanReminderMessage({
      borrowerName: loan.borrowerName,
      principalRemaining: s.principalRemaining,
      monthlyRatePercent: s.monthlyRatePercent,
      monthlyInterest: s.monthlyInterestOnRemaining,
      interestBalanceDue: s.interestBalanceDue,
      totalBalanceDue: s.totalBalanceDue,
      startDate: loan.startDate,
      organizerName,
      organizerUpi,
    });
    openWhatsApp(loan.borrowerPhone, msg);
  };

  // Interactive monthly cycles from M1 anchored on the selected loan's exact Date Taken
  const loanDueDatesPreview = useMemo(() => {
    if (!selectedLoan || !selectedLoanSummary) return [];
    const completedCycles = selectedLoanSummary.elapsed.months;
    const totalCycles = Math.max(3, completedCycles + 2, selectedLoanSummary.nextDueCycle + 1);
    const taggedPayments = new Map<number, LoanPayment>();
    let untaggedInterestTotal = 0;

    for (const p of selectedLoan.payments) {
      if (p.kind !== 'interest') continue;
      if (typeof p.cycleMonth === 'number') {
        taggedPayments.set(p.cycleMonth, p);
      } else {
        untaggedInterestTotal += p.amount;
      }
    }

    const monthlyAmt = selectedLoanSummary.monthlyInterestOnRemaining;
    let remainingUntagged = untaggedInterestTotal;

    const list: Array<{
      cycle: number;
      date: string;
      isNext: boolean;
      isPast: boolean;
      isPaid: boolean;
      taggedPaymentId: string | null;
    }> = [];

    for (let c = 1; c <= totalCycles; c++) {
      const iso = addCalendarMonthsISO(selectedLoan.startDate, c);
      const tagged = taggedPayments.get(c) ?? null;
      let coveredByUntagged = false;
      if (!tagged && monthlyAmt > 0 && remainingUntagged >= monthlyAmt) {
        coveredByUntagged = true;
        remainingUntagged -= monthlyAmt;
      }
      list.push({
        cycle: c,
        date: iso,
        isNext: iso === selectedLoanSummary.nextDueDate,
        isPast: c <= completedCycles,
        isPaid: Boolean(tagged) || coveredByUntagged,
        taggedPaymentId: tagged?.id ?? null,
      });
    }
    return list;
  }, [selectedLoan, selectedLoanSummary]);

  const unpaidPastCycles = useMemo(
    () => loanDueDatesPreview.filter((item) => item.isPast && !item.isPaid),
    [loanDueDatesPreview]
  );

  const handleToggleCycleMonth = (item: {
    cycle: number;
    date: string;
    isPaid: boolean;
    taggedPaymentId: string | null;
  }) => {
    if (!selectedLoan || !selectedLoanSummary) return;

    if (item.taggedPaymentId) {
      onUpdateLoan({
        ...selectedLoan,
        payments: selectedLoan.payments.filter((p) => p.id !== item.taggedPaymentId),
      });
      onShowToast(`Unmarked M${item.cycle} (${formatShortDate(item.date)})`);
      return;
    }

    if (item.isPaid) {
      onShowToast(`M${item.cycle} is covered by an earlier manual payment — delete it in History below.`);
      return;
    }

    const amt = selectedLoanSummary.monthlyInterestOnRemaining;
    if (amt <= 0) return;

    const entry: LoanPayment = {
      id: generateId('lpay'),
      amount: amt,
      date: item.date,
      kind: 'interest',
      mode: 'UPI',
      note: `M${item.cycle} interest`,
      cycleMonth: item.cycle,
    };
    onUpdateLoan({
      ...selectedLoan,
      payments: [...selectedLoan.payments, entry],
    });
    onShowToast(`Marked M${item.cycle} (${formatINR(amt)}) paid ✓`);
  };

  const handleMarkAllPastCyclesPaid = () => {
    if (!selectedLoan || !selectedLoanSummary || unpaidPastCycles.length === 0) return;
    const amt = selectedLoanSummary.monthlyInterestOnRemaining;
    if (amt <= 0) return;

    const newEntries: LoanPayment[] = unpaidPastCycles.map((item) => ({
      id: generateId('lpay'),
      amount: amt,
      date: item.date,
      kind: 'interest',
      mode: 'UPI',
      note: `M${item.cycle} interest (past paid)`,
      cycleMonth: item.cycle,
    }));

    onUpdateLoan({
      ...selectedLoan,
      payments: [...selectedLoan.payments, ...newEntries],
    });
    onShowToast(
      `Marked ${newEntries.length} past month${newEntries.length > 1 ? 's' : ''} paid (${formatINR(
        newEntries.length * amt
      )}) ✓`
    );
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Hero Interest Summary Card */}
      <section className="hero-card" aria-label="Money interest portfolio">
        <p className="hero-eyebrow">Money Interest • Principal Only</p>
        <div className="hero-amount-row">
          <h1 className="hero-amount num">{formatINR(portfolio.totalPrincipalOut)}</h1>
          <span className="hero-of">Principal Out</span>
        </div>
        <div className="hero-metrics" style={{ marginTop: 14 }}>
          <div>
            <p className="hero-metric-label">Monthly Interest</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatCompactINR(portfolio.monthlyInterestIncome)}/mo
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Interest Pending</p>
            <p className="hero-metric-val num" style={{ color: portfolio.totalUnpaidInterest > 0 ? '#fca5a5' : '#86efac' }}>
              {formatCompactINR(portfolio.totalUnpaidInterest)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Collected</p>
            <p className="hero-metric-val num">
              {formatCompactINR(portfolio.totalInterestCollected)}
            </p>
          </div>
        </div>
      </section>

      {/* Main Sub-Tab Switcher */}
      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${subTab === 'loans' ? 'active' : ''}`}
          onClick={() => setSubTab('loans')}
        >
          Money Lent ({portfolio.activeLoansCount})
        </button>
        <button
          type="button"
          className={`segmented-btn ${subTab === 'calculator' ? 'active' : ''}`}
          onClick={() => setSubTab('calculator')}
        >
          Interest Calculator
        </button>
      </div>

      {/* SUB-TAB 1: ACTIVE / CLOSED MONEY LENT LEDGER */}
      {subTab === 'loans' && (
        <div className="list-stack" style={{ gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${statusFilter === 'active' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setStatusFilter('active')}
              >
                Active ({loans.filter((l) => l.status === 'active').length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${statusFilter === 'closed' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setStatusFilter('closed')}
              >
                Closed ({loans.filter((l) => l.status === 'closed').length})
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openNewLoanModal()}
            >
              <Plus size={15} />
              Add Loan
            </button>
          </div>

          {/* Search Borrower + Instant Suggestions */}
          {loans.length > 0 && (
            <div className="list-stack" style={{ gap: 6 }}>
              <div className="search-box">
                <Search size={16} />
                <input
                  ref={searchInputRef}
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={searchQuery}
                  style={{ paddingRight: searchQuery ? 36 : 14 }}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search borrower name or phone..."
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="person-ac-clear"
                    aria-label="Clear search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {searchFocused &&
                (() => {
                  const q = searchQuery.trim().toLowerCase();
                  const uniqueBorrowers = Array.from(
                    new Map(
                      loansInStatus.map(({ loan, summary }) => [
                        loan.borrowerName.trim().toLowerCase(),
                        { loan, summary },
                      ])
                    ).values()
                  )
                    .filter(
                      ({ loan }) =>
                        !q ||
                        loan.borrowerName.toLowerCase().includes(q) ||
                        loan.borrowerPhone.includes(q)
                    )
                    .sort((a, b) => {
                      if (q) {
                        const aStarts = a.loan.borrowerName.toLowerCase().startsWith(q) ? 0 : 1;
                        const bStarts = b.loan.borrowerName.toLowerCase().startsWith(q) ? 0 : 1;
                        if (aStarts !== bStarts) return aStarts - bStarts;
                      }
                      return a.loan.borrowerName.localeCompare(b.loan.borrowerName);
                    });
                  if (uniqueBorrowers.length === 0) return null;
                  return (
                    <div className="person-ac-list" role="listbox" aria-label="Borrower suggestions">
                      <div className="person-ac-header">
                        <span>
                          {q
                            ? `${uniqueBorrowers.length} matching`
                            : `Borrowers (${uniqueBorrowers.length})`}
                        </span>
                        <span>Tap to open person</span>
                      </div>
                      {uniqueBorrowers.slice(0, 30).map(({ loan, summary }) => {
                        const idx = q ? loan.borrowerName.toLowerCase().indexOf(q) : -1;
                        return (
                          <button
                            key={loan.id}
                            type="button"
                            className="person-ac-item"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchFocused(false);
                              searchInputRef.current?.blur();
                              onOpenPersonForLoan(loan);
                            }}
                          >
                            <span className="person-ac-avatar">
                              {loan.borrowerName.trim().slice(0, 2).toUpperCase()}
                            </span>
                            <span className="person-ac-meta">
                              <span className="person-ac-name">
                                {idx >= 0 ? (
                                  <>
                                    {loan.borrowerName.slice(0, idx)}
                                    <mark className="person-ac-mark">
                                      {loan.borrowerName.slice(idx, idx + q.length)}
                                    </mark>
                                    {loan.borrowerName.slice(idx + q.length)}
                                  </>
                                ) : (
                                  loan.borrowerName
                                )}
                              </span>
                              <span className="person-ac-phone num">
                                {formatCompactINR(summary.principalRemaining)} •{' '}
                                {formatINR(summary.monthlyInterestOnRemaining)}/mo
                              </span>
                            </span>
                            {summary.interestBalanceDue > 0 ? (
                              <span
                                className="num"
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: 'var(--status-pending)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {formatCompactINR(summary.interestBalanceDue)} due
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: 'var(--status-paid)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                Paid ✓
                              </span>
                            )}
                            <ChevronRight size={15} color="var(--ink-muted)" />
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
            </div>
          )}

          {statusFilter === 'active' && loansInStatus.length > 0 && (
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${dueFilter === 'all' ? 'active' : ''}`}
                onClick={() => setDueFilter('all')}
              >
                All ({loansInStatus.length})
              </button>
              <button
                type="button"
                className={`segmented-btn ${dueFilter === 'due' ? 'active' : ''}`}
                onClick={() => setDueFilter('due')}
              >
                Due ({dueLoansCount})
              </button>
              <button
                type="button"
                className={`segmented-btn ${dueFilter === 'past_due' ? 'active' : ''}`}
                onClick={() => setDueFilter('past_due')}
              >
                Past Mos ({pastDueLoansCount})
              </button>
              <button
                type="button"
                className={`segmented-btn ${dueFilter === 'paid' ? 'active' : ''}`}
                onClick={() => setDueFilter('paid')}
              >
                Paid ({paidLoansCount})
              </button>
            </div>
          )}

          {filteredLoans.length === 0 ? (
            <div className="empty-state">
              <Percent size={28} color="var(--brand-primary-text)" />
              <h3>No {statusFilter} interest entries</h3>
              <p>Track money lent at simple monthly % (on principal alone), billed month-to-month from the exact date taken.</p>
              {statusFilter === 'active' && (
                <button type="button" className="btn btn-primary" onClick={() => openNewLoanModal()}>
                  <Plus size={16} />
                  Add Money on Interest
                </button>
              )}
            </div>
          ) : (
            <div className="list-stack">
              {filteredLoans.map((loan) => {
                const s = getLoanLiveSummary(loan);
                const rateBadge =
                  loan.rateUnit === 'monthly'
                    ? `${loan.ratePercent}% / mo (₹${loan.ratePercent})`
                    : `${loan.ratePercent}% / yr`;
                return (
                  <div key={loan.id} className="card list-stack" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <button
                        type="button"
                        style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                        aria-label={`Open ${loan.borrowerName}'s person page`}
                        onClick={() => onOpenPersonForLoan(loan)}
                      >
                        <p className="row-title" style={{ fontSize: 15.5 }}>
                          <span>{loan.borrowerName}</span>
                          {loan.status === 'active' && s.isOverdue && (
                            <span className="badge badge-pending num">
                              <AlertCircle size={11} />
                              Due • {s.overdueMonths} mo{s.overdueMonths > 1 ? 's' : ''}
                            </span>
                          )}
                          <span className="badge badge-brand" style={{ gap: 2 }}>
                            <User size={11} />
                            Person
                            <ChevronRight size={11} />
                          </span>
                        </p>
                        <p className="row-meta">
                          Taken {formatShortDate(loan.startDate)} ({s.elapsed.months} mo{s.elapsed.months === 1 ? '' : 's'})
                        </p>
                        {loan.status === 'active' && (
                          s.isOverdue && s.overdueSinceDate ? (
                            <p className="row-meta num" style={{ color: 'var(--status-pending)', fontWeight: 700 }}>
                              Due {s.overdueMonths} mo{s.overdueMonths > 1 ? 's' : ''} (since {formatShortDate(s.overdueSinceDate)}) • Due every {formatOrdinalDay(s.dueDay)}
                            </p>
                          ) : (
                            <p className="row-meta" style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>
                              Due every {formatOrdinalDay(s.dueDay)}
                              {s.advancePaidMonths > 0
                                ? ` • Paid ${s.advancePaidMonths} mo${s.advancePaidMonths > 1 ? 's' : ''} ahead`
                                : ''}
                              {' • Next: '}
                              {formatShortDate(s.nextDueDate)}
                            </p>
                          )
                        )}
                      </button>
                      <span className="badge badge-gold num">{rateBadge}</span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 8,
                        background: 'var(--bg-subtle)',
                        borderRadius: 12,
                        padding: '10px 11px',
                      }}
                    >
                      <div>
                        <p className="kpi-label">Principal Left</p>
                        <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
                          {formatINR(s.principalRemaining)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Monthly Int.</p>
                        <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--brand-primary-text)' }}>
                          {formatINR(s.monthlyInterestOnRemaining)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Int. Pending</p>
                        <p
                          className="num"
                          style={{
                            margin: 0,
                            fontWeight: 700,
                            fontSize: 14,
                            color: s.interestBalanceDue > 0 ? 'var(--status-pending)' : 'var(--status-paid)',
                          }}
                        >
                          {formatINR(s.interestBalanceDue)}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="helper-text num">
                        Total Due: <strong style={{ color: 'var(--ink-primary)' }}>{formatINR(s.totalBalanceDue)}</strong>
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {loan.status === 'active' &&
                          (s.interestBalanceDue > 0 || s.monthlyInterestOnRemaining > 0) && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{
                                background: 'var(--status-paid-bg)',
                                color: 'var(--status-paid)',
                                width: 32,
                                height: 32,
                                minHeight: 32,
                                padding: 0,
                              }}
                              title={
                                s.interestBalanceDue > 0
                                  ? `Mark ${formatINR(s.interestBalanceDue)} interest paid`
                                  : `Pay next month (${formatShortDate(s.nextDueDate)}) in advance`
                              }
                              aria-label={
                                s.interestBalanceDue > 0
                                  ? `Mark ${loan.borrowerName} interest paid`
                                  : `Pay next month in advance for ${loan.borrowerName}`
                              }
                              onClick={() => onQuickPayLoanInterest(loan.id)}
                            >
                              <Check size={15} />
                            </button>
                          )}
                        <button
                          type="button"
                          className="btn btn-whatsapp btn-sm"
                          style={{
                            width: 32,
                            height: 32,
                            minHeight: 32,
                            padding: 0,
                          }}
                          aria-label={`Send WhatsApp reminder to ${loan.borrowerName}`}
                          onClick={() => handleSendWhatsApp(loan)}
                        >
                          <MessageCircle size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openLoanDetail(loan)}
                        >
                          Manage / Pay
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: QUICK INTEREST CALCULATOR (PRINCIPAL ONLY) */}
      {subTab === 'calculator' && (
        <div className="list-stack" style={{ gap: 12 }}>
          <div className="card list-stack" style={{ gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calculator size={18} color="var(--brand-primary-text)" />
              <p className="row-title">Interest Calculator (Principal Only)</p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="calc-principal">Principal Amount (₹)</label>
              <input
                id="calc-principal"
                type="text"
                inputMode="decimal"
                className="field-input num"
                value={calcPrincipal}
                onChange={(e) => setCalcPrincipal(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="e.g. 100000"
              />
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="calc-rate">Interest Rate (%)</label>
                <input
                  id="calc-rate"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={calcRate}
                  onChange={(e) => setCalcRate(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="e.g. 1.5 or 2"
                />
              </div>
              <div className="field-group">
                <span className="field-label">Rate Basis</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${calcUnit === 'monthly' ? 'active' : ''}`}
                    onClick={() => setCalcUnit('monthly')}
                  >
                    / Month
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${calcUnit === 'yearly' ? 'active' : ''}`}
                    onClick={() => setCalcUnit('yearly')}
                  >
                    / Year
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Indian Vaddi Rate Chips */}
            {calcUnit === 'monthly' && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['1', '1.5', '2', '2.5', '3'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`btn btn-sm ${calcRate === r ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCalcRate(r)}
                  >
                    ₹{r} ({r}%/mo)
                  </button>
                ))}
              </div>
            )}

            <div className="field-group">
              <span className="field-label">Duration Basis (Exact Calendar Months)</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${durationMode === 'dates' ? 'active' : ''}`}
                  onClick={() => setDurationMode('dates')}
                >
                  Exact Dates
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${durationMode === 'manual' ? 'active' : ''}`}
                  onClick={() => setDurationMode('manual')}
                >
                  Manual Months
                </button>
              </div>
            </div>

            {durationMode === 'manual' ? (
              <div className="field-group">
                <label className="field-label" htmlFor="calc-m">Months</label>
                <input
                  id="calc-m"
                  type="text"
                  inputMode="numeric"
                  className="field-input num"
                  value={calcMonths}
                  onChange={(e) => setCalcMonths(e.target.value.replace(/[^0-9]/g, ''))}
                />
              </div>
            ) : (
              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="calc-start">Date Taken</label>
                  <input
                    id="calc-start"
                    type="date"
                    className="field-input"
                    value={calcStart}
                    onChange={(e) => setCalcStart(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="calc-end">End Date</label>
                  <input
                    id="calc-end"
                    type="date"
                    className="field-input"
                    value={calcEnd}
                    onChange={(e) => setCalcEnd(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Live Calculated Result Card */}
          <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.18)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span className="field-label" style={{ color: 'var(--brand-primary-text)' }}>
                Principal-Only ({calcResult.durationMonths} mo{calcResult.durationMonths === 1 ? '' : 's'})
              </span>
              <span className="badge badge-brand num">
                {calcResult.monthlyRatePercent.toFixed(2).replace(/\.00$/, '')}%/mo ={' '}
                {calcResult.yearlyRatePercent.toFixed(1).replace(/\.0$/, '')}% p.a.
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
              <div>
                <p className="kpi-label">Monthly Int.</p>
                <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16 }}>
                  {formatINR(calcResult.monthlyInterest)}
                </p>
              </div>
              <div>
                <p className="kpi-label">Total Interest</p>
                <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16, color: 'var(--brand-primary-text)' }}>
                  {formatINR(calcResult.totalInterest)}
                </p>
              </div>
              <div>
                <p className="kpi-label">Total Payable</p>
                <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16 }}>
                  {formatINR(calcResult.totalPayable)}
                </p>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() =>
                openNewLoanModal({
                  principal: parseNum(calcPrincipal) || 100000,
                  rate: parseNum(calcRate) || 2,
                  unit: calcUnit,
                  start: durationMode === 'dates' ? calcStart : todayISO(),
                })
              }
            >
              <Plus size={16} />
              Save This as Active Loan
            </button>
          </div>
        </div>
      )}

      {/* ADD / EDIT LOAN BOTTOM SHEET */}
      <BottomSheet
        open={showLoanForm}
        onClose={() => {
          setShowLoanForm(false);
          setEditingLoanId(null);
        }}
        title={editingLoanId ? 'Edit Money Interest Loan' : 'Add Money on Interest'}
      >
        <form onSubmit={handleSaveLoanForm} className="list-stack" style={{ gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="loan-bname">
              Borrower Name
            </label>
            <PersonAutocomplete
              id="loan-bname"
              members={members}
              value={borrowerName}
              selectedMemberId={linkedMemberId}
              placeholder={
                members.length > 0
                  ? 'Type name to select saved person or add new...'
                  : 'Full name'
              }
              required
              allowCreateNew
              newPersonHint="External / new borrower"
              onChangeText={(txt) => {
                setBorrowerName(txt);
                if (linkedMemberId) setLinkedMemberId('');
              }}
              onSelectMember={(m) => {
                setLinkedMemberId(m.id);
                setBorrowerName(m.name);
                setBorrowerPhone(m.phone);
              }}
              onClear={() => {
                setLinkedMemberId('');
                setBorrowerName('');
                setBorrowerPhone('');
              }}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="loan-bphone">WhatsApp Phone</label>
            <input
              id="loan-bphone"
              type="tel"
              className="field-input"
              value={borrowerPhone}
              onChange={(e) => setBorrowerPhone(e.target.value)}
              placeholder="10 digits"
            />
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="loan-principal">Principal (₹)</label>
              <input
                id="loan-principal"
                type="text"
                inputMode="decimal"
                className="field-input num"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="e.g. 100000"
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="loan-rate">Interest %</label>
              <input
                id="loan-rate"
                type="text"
                inputMode="decimal"
                className="field-input num"
                value={ratePercent}
                onChange={(e) => setRatePercent(e.target.value.replace(/[^0-9.]/g, ''))}
                placeholder="e.g. 1.5 or 2"
                required
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Rate Unit (Simple Interest on Principal Only)</span>
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${rateUnit === 'monthly' ? 'active' : ''}`}
                onClick={() => setRateUnit('monthly')}
              >
                % / Month
              </button>
              <button
                type="button"
                className={`segmented-btn ${rateUnit === 'yearly' ? 'active' : ''}`}
                onClick={() => setRateUnit('yearly')}
              >
                % / Year
              </button>
            </div>
          </div>

          {/* Live Interest You Will Get Preview */}
          <div
            className="card"
            style={{
              background: 'var(--brand-gold-soft)',
              borderColor: 'rgba(184, 134, 45, 0.34)',
              padding: '10px 12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <span className="field-label" style={{ color: 'var(--brand-gold-ink)', margin: 0 }}>
                Interest You Will Get
              </span>
              <span className="num" style={{ fontSize: 16, fontWeight: 800, color: 'var(--brand-gold-ink-strong)' }}>
                {formatINR(formEstMonthlyInt)} / mo
              </span>
            </div>
            <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', marginTop: 4 }}>
              Yearly: <strong>{formatINR(formEstYearlyInt)}/yr</strong>
              {formCompletedCycles > 0 ? (
                <> • Accrued so far ({formCompletedCycles} mo{formCompletedCycles > 1 ? 's' : ''}): <strong>{formatINR(formCompletedCycles * formEstMonthlyInt)}</strong></>
              ) : (
                <> • Cycles run from <strong>{formatShortDate(startDate)}</strong></>
              )}
            </p>
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="loan-start">Date Taken</label>
              <input
                id="loan-start"
                type="date"
                className="field-input"
                value={startDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setStartDate(nextDate);
                  if (!editingLoanId) {
                    const cycles = nextDate ? getNextInterestDueDate(nextDate).completedCycles : 0;
                    setPastMonthsStr(String(cycles));
                    if (cycles > 0) setMarkPastPaid(true);
                  }
                }}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="loan-due">Return Date (Opt.)</label>
              <input
                id="loan-due"
                type="date"
                className="field-input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          {!editingLoanId && formCompletedCycles > 0 && formEstMonthlyInt > 0 && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: markPastPaid ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
                border: `1px solid ${
                  markPastPaid ? 'rgba(21, 115, 71, 0.28)' : 'var(--border-subtle)'
                }`,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  fontSize: 13,
                  fontWeight: 700,
                  color: markPastPaid ? 'var(--status-paid)' : 'var(--ink-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={markPastPaid}
                  onChange={(e) => setMarkPastPaid(e.target.checked)}
                  style={{ width: 17, height: 17, accentColor: 'var(--brand-primary)' }}
                />
                <span>Mark past interest months as already Paid</span>
              </label>
              {markPastPaid && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pastMonthsStr}
                    onChange={(e) => setPastMonthsStr(e.target.value.replace(/[^0-9]/g, ''))}
                    className="field-input num"
                    style={{ width: 68, minHeight: 34, padding: '4px 8px', fontSize: 13.5 }}
                  />
                  <span className="helper-text num" style={{ color: 'var(--status-paid-ink)' }}>
                    of {formCompletedCycles} past mo{formCompletedCycles > 1 ? 's' : ''} (M1–M{safeFormPastCount} •{' '}
                    <strong>{formatINR(safeFormPastCount * formEstMonthlyInt)}</strong>)
                  </span>
                </div>
              )}
            </div>
          )}

          <p className="helper-text" style={{ marginTop: -4 }}>
            Monthly interest dates run month-to-month from <strong>{formatShortDate(startDate)}</strong> (not fixed to the 1st).
          </p>

          <div className="field-group">
            <label className="field-label" htmlFor="loan-surety">Pro-Note / Cheque / Surety</label>
            <input
              id="loan-surety"
              className="field-input"
              value={suretyNote}
              onChange={(e) => setSuretyNote(e.target.value)}
              placeholder="e.g., Signed pro-note + blank cheque"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="loan-notes">Notes (Optional)</label>
            <input
              id="loan-notes"
              className="field-input"
              value={loanNotes}
              onChange={(e) => setLoanNotes(e.target.value)}
              placeholder="Any extra terms"
            />
          </div>

          <button type="submit" className="btn btn-primary btn-full">
            <Check size={17} />
            {editingLoanId ? 'Save Changes' : 'Save Money Interest Entry'}
          </button>
        </form>
      </BottomSheet>

      {/* LOAN DETAIL & RECORD PAYMENT SHEET */}
      <BottomSheet
        open={Boolean(selectedLoan)}
        onClose={() => setSelectedLoanId(null)}
        title={selectedLoan ? `${selectedLoan.borrowerName} — Interest` : 'Loan'}
      >
        {selectedLoan && selectedLoanSummary && (
          <div className="list-stack" style={{ gap: 13 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm btn-full"
              style={{ justifyContent: 'space-between', padding: '0 13px', minHeight: 38 }}
              onClick={() => {
                const target = selectedLoan;
                setSelectedLoanId(null);
                onOpenPersonForLoan(target);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <User size={14} color="var(--brand-primary-text)" />
                Open {selectedLoan.borrowerName}&apos;s Person Page (Chits + Principal)
              </span>
              <ChevronRight size={15} color="var(--ink-muted)" />
            </button>

            <div className="card list-stack" style={{ gap: 9 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="badge badge-gold num">
                  {selectedLoanSummary.monthlyRatePercent.toFixed(2).replace(/\.00$/, '')}% / mo (Principal only)
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                    onClick={() => openEditLoanModal(selectedLoan)}
                  >
                    <Edit3 size={12} />
                    Edit
                  </button>
                  {selectedLoan.status === 'active' && selectedLoanSummary.isOverdue ? (
                    <span className="badge badge-pending">
                      <AlertCircle size={11} />
                      Overdue
                    </span>
                  ) : (
                    <span className={`badge ${selectedLoan.status === 'active' ? 'badge-brand' : 'badge-paid'}`}>
                      {selectedLoan.status === 'active' ? 'Active' : 'Closed'}
                    </span>
                  )}
                </div>
              </div>

              <div
                style={{
                  background:
                    selectedLoan.status === 'active' && selectedLoanSummary.isOverdue
                      ? 'var(--status-pending-bg)'
                      : 'var(--brand-primary-soft)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  fontSize: 12.2,
                  color:
                    selectedLoan.status === 'active' && selectedLoanSummary.isOverdue
                      ? 'var(--status-pending)'
                      : 'var(--brand-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                {selectedLoan.status === 'active' &&
                selectedLoanSummary.isOverdue &&
                selectedLoanSummary.overdueSinceDate ? (
                  <>
                    <AlertCircle size={14} style={{ flexShrink: 0 }} />
                    <span className="num">
                      Taken <strong>{formatShortDate(selectedLoan.startDate)}</strong> •{' '}
                      <strong>
                        Due {selectedLoanSummary.overdueMonths} mo{selectedLoanSummary.overdueMonths > 1 ? 's' : ''} (since {formatShortDate(selectedLoanSummary.overdueSinceDate)})
                      </strong>
                    </span>
                  </>
                ) : (
                  <>
                    <Calendar size={14} style={{ flexShrink: 0 }} />
                    <span>
                      Taken <strong>{formatShortDate(selectedLoan.startDate)}</strong> • Due every{' '}
                      <strong>{formatOrdinalDay(selectedLoanSummary.dueDay)}</strong> • Next:{' '}
                      <strong>{formatShortDate(selectedLoanSummary.nextDueDate)}</strong>
                    </span>
                  </>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                <div>
                  <p className="kpi-label">Principal Remaining</p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16 }}>
                    {formatINR(selectedLoanSummary.principalRemaining)}
                  </p>
                  <p className="helper-text num">of {formatINR(selectedLoanSummary.principalOriginal)}</p>
                </div>
                <div>
                  <p className="kpi-label">
                    Accrued ({selectedLoanSummary.elapsed.months} mo
                    {selectedLoanSummary.elapsed.months === 1 ? '' : 's'})
                  </p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16, color: 'var(--brand-primary-text)' }}>
                    {formatINR(selectedLoanSummary.accruedInterest)}
                  </p>
                  <p className="helper-text num">Paid: {formatINR(selectedLoanSummary.interestPaid)}</p>
                </div>
                <div>
                  <p className="kpi-label">Pending Interest</p>
                  <p
                    className="num"
                    style={{
                      margin: 0,
                      fontWeight: 800,
                      fontSize: 16,
                      color:
                        selectedLoanSummary.interestBalanceDue > 0
                          ? 'var(--status-pending)'
                          : 'var(--status-paid)',
                    }}
                  >
                    {formatINR(selectedLoanSummary.interestBalanceDue)}
                  </p>
                </div>
                <div>
                  <p className="kpi-label">Total Balance Due</p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16 }}>
                    {formatINR(selectedLoanSummary.totalBalanceDue)}
                  </p>
                </div>
              </div>

              {/* Interactive Monthly Interest Cycles (tap any month to mark Paid / Unpaid) */}
              {loanDueDatesPreview.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <p className="helper-text">
                      Tap any month to mark Paid / Unpaid:
                    </p>
                    {selectedLoan.status === 'active' && unpaidPastCycles.length > 0 && (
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
                        onClick={handleMarkAllPastCyclesPaid}
                      >
                        <CheckCheck size={13} />
                        Mark Past {unpaidPastCycles.length} Paid
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {loanDueDatesPreview.map((item) => {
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
                          title={
                            item.isPaid
                              ? `M${item.cycle} paid — tap to undo`
                              : `Tap to mark M${item.cycle} (${formatShortDate(item.date)}) paid`
                          }
                          onClick={() => handleToggleCycleMonth(item)}
                        >
                          {item.isPaid && <Check size={11} />}
                          M{item.cycle}: {formatShortDate(item.date).replace(/ \d{4}$/, '')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedLoan.suretyNote && (
                <p className="helper-text">Surety: {selectedLoan.suretyNote}</p>
              )}
              <button
                type="button"
                className="btn btn-whatsapp btn-sm btn-full"
                onClick={() => handleSendWhatsApp(selectedLoan)}
              >
                <MessageCircle size={15} />
                Send WhatsApp Reminder
              </button>
            </div>

            {selectedLoan.status === 'active' && (
              <form onSubmit={handleRecordLoanPayment} className="card list-stack" style={{ gap: 10 }}>
                <p className="row-title" style={{ fontSize: 14.5 }}>Record Transaction</p>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${payKind === 'interest' ? 'active' : ''}`}
                    style={{ fontSize: 12 }}
                    onClick={() => {
                      setPayKind('interest');
                      if (selectedLoanSummary.monthlyInterestOnRemaining > 0) {
                        setPayAmount(String(selectedLoanSummary.monthlyInterestOnRemaining));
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
                      setPayAmount(String(selectedLoanSummary.principalRemaining));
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
                    Adds extra principal to this loan from the transaction date — monthly interest updates automatically.
                  </p>
                )}

                {payKind === 'interest' && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {selectedLoanSummary.monthlyInterestOnRemaining > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          setPayAmount(String(selectedLoanSummary.monthlyInterestOnRemaining))
                        }
                      >
                        1 Month ({formatINR(selectedLoanSummary.monthlyInterestOnRemaining)})
                      </button>
                    )}
                    {selectedLoanSummary.interestBalanceDue > 0 &&
                      selectedLoanSummary.interestBalanceDue !==
                        selectedLoanSummary.monthlyInterestOnRemaining && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setPayAmount(String(selectedLoanSummary.interestBalanceDue))
                          }
                        >
                          All Pending ({formatINR(selectedLoanSummary.interestBalanceDue)})
                        </button>
                      )}
                  </div>
                )}

                <div className="field-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="lp-amt">
                      {payKind === 'topup' ? 'Extra Principal Given (₹)' : 'Amount (₹)'}
                    </label>
                    <input
                      id="lp-amt"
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
                    <label className="field-label" htmlFor="lp-date">Transaction Date</label>
                    <input
                      id="lp-date"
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
                    <label className="field-label" htmlFor="lp-mode">Mode</label>
                    <select
                      id="lp-mode"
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
                    <label className="field-label" htmlFor="lp-note">Note</label>
                    <input
                      id="lp-note"
                      className="field-input"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder={payKind === 'topup' ? 'Reason / top-up ref' : 'Month / ref'}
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

            {selectedLoan.payments.length > 0 && (
              <div>
                <p className="field-label" style={{ marginBottom: 6 }}>
                  Transaction History ({selectedLoan.payments.length})
                </p>
                <div className="list-card">
                  {[...selectedLoan.payments]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((p) => (
                      <div key={p.id} className="list-row">
                        <div className="row-main">
                          <p className="row-title num">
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
                            title="Send WhatsApp Receipt"
                            onClick={() => {
                              const msg = composeSimpleReceiptMessage({
                                memberName: selectedLoan.borrowerName,
                                amount: p.amount,
                                mode: formatPaymentMode(p.mode, p.bankAccount),
                                date: p.date,
                              });
                              openWhatsApp(selectedLoan.borrowerPhone, msg);
                            }}
                          >
                            <MessageCircle size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteLoanPayment(p.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={handleToggleLoanStatus}
              >
                {selectedLoan.status === 'active' ? 'Mark Loan Closed' : 'Reopen Loan'}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  if (window.confirm(`Delete interest record for ${selectedLoan.borrowerName}?`)) {
                    onDeleteLoan(selectedLoan.id);
                    setSelectedLoanId(null);
                  }
                }}
              >
                <Trash2 size={15} />
                Delete
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
