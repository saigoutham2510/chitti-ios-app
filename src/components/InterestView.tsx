import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  CheckCircle2,
  MessageCircle,
  Percent,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  InterestCalcType,
  InterestRateUnit,
  LoanPayment,
  Member,
  MoneyLoan,
  PaymentMode,
} from '../types';
import { formatCompactINR, formatINR, generateId, todayISO } from '../utils/chitMath';
import {
  calculateDuration,
  calculateInterest,
  getInterestPortfolio,
  getLoanLiveSummary,
} from '../utils/interestMath';
import { composeLoanReminderMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface InterestViewProps {
  loans: MoneyLoan[];
  members: Member[];
  organizerName: string;
  organizerUpi: string;
  onAddLoan: (loan: MoneyLoan) => void;
  onUpdateLoan: (loan: MoneyLoan) => void;
  onDeleteLoan: (loanId: string) => void;
  onShowToast: (msg: string) => void;
}

export const InterestView: React.FC<InterestViewProps> = ({
  loans,
  members,
  organizerName,
  organizerUpi,
  onAddLoan,
  onUpdateLoan,
  onDeleteLoan,
  onShowToast,
}) => {
  const [subTab, setSubTab] = useState<'loans' | 'calculator'>('loans');
  const [statusFilter, setStatusFilter] = useState<'active' | 'closed'>('active');

  // Add Loan Sheet state
  const [showAddLoan, setShowAddLoan] = useState(false);
  const [linkedMemberId, setLinkedMemberId] = useState<string>('');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [principal, setPrincipal] = useState('100000');
  const [ratePercent, setRatePercent] = useState('2');
  const [rateUnit, setRateUnit] = useState<InterestRateUnit>('monthly');
  const [calcType, setCalcType] = useState<InterestCalcType>('simple');
  const [startDate, setStartDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [suretyNote, setSuretyNote] = useState('');
  const [loanNotes, setLoanNotes] = useState('');

  // Selected Loan Detail / Payment Sheet
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [payKind, setPayKind] = useState<'interest' | 'principal'>('interest');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState('');

  // Quick Calculator state
  const [calcPrincipal, setCalcPrincipal] = useState('100000');
  const [calcRate, setCalcRate] = useState('2');
  const [calcUnit, setCalcUnit] = useState<InterestRateUnit>('monthly');
  const [calcMethod, setCalcMethod] = useState<InterestCalcType>('simple');
  const [durationMode, setDurationMode] = useState<'manual' | 'dates'>('manual');
  const [calcMonths, setCalcMonths] = useState('6');
  const [calcDays, setCalcDays] = useState('0');
  const [calcStart, setCalcStart] = useState(todayISO());
  const [calcEnd, setCalcEnd] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });

  const portfolio = useMemo(() => getInterestPortfolio(loans), [loans]);
  const filteredLoans = loans.filter((l) => l.status === statusFilter);
  const selectedLoan = loans.find((l) => l.id === selectedLoanId) ?? null;
  const selectedLoanSummary = selectedLoan ? getLoanLiveSummary(selectedLoan) : null;

  const calcResult = useMemo(() => {
    let m = Number(calcMonths) || 0;
    let d = Number(calcDays) || 0;
    if (durationMode === 'dates') {
      const dur = calculateDuration(calcStart, calcEnd);
      m = dur.months;
      d = dur.days;
    }
    return calculateInterest({
      principal: Number(calcPrincipal) || 0,
      ratePercent: Number(calcRate) || 0,
      rateUnit: calcUnit,
      calcType: calcMethod,
      months: m,
      days: d,
    });
  }, [calcPrincipal, calcRate, calcUnit, calcMethod, durationMode, calcMonths, calcDays, calcStart, calcEnd]);

  const openNewLoanModal = (prefill?: {
    principal?: number;
    rate?: number;
    unit?: InterestRateUnit;
    method?: InterestCalcType;
    start?: string;
  }) => {
    setLinkedMemberId('');
    setBorrowerName('');
    setBorrowerPhone('');
    setPrincipal(String(prefill?.principal ?? 100000));
    setRatePercent(String(prefill?.rate ?? 2));
    setRateUnit(prefill?.unit ?? 'monthly');
    setCalcType(prefill?.method ?? 'simple');
    setStartDate(prefill?.start ?? todayISO());
    setDueDate('');
    setSuretyNote('');
    setLoanNotes('');
    setShowAddLoan(true);
  };

  const handleSelectLinkedMember = (mId: string) => {
    setLinkedMemberId(mId);
    const found = members.find((m) => m.id === mId);
    if (found) {
      setBorrowerName(found.name);
      setBorrowerPhone(found.phone);
    }
  };

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const pVal = Number(principal);
    const rVal = Number(ratePercent);
    if (!borrowerName.trim() || !pVal || pVal <= 0 || rVal < 0) return;

    const newLoan: MoneyLoan = {
      id: generateId('loan'),
      borrowerName: borrowerName.trim(),
      borrowerPhone: borrowerPhone.trim(),
      memberId: linkedMemberId || undefined,
      principal: Math.round(pVal),
      ratePercent: rVal,
      rateUnit,
      calcType,
      startDate,
      dueDate: dueDate || undefined,
      status: 'active',
      suretyNote: suretyNote.trim() || undefined,
      notes: loanNotes.trim() || undefined,
      payments: [],
      createdAt: new Date().toISOString(),
    };
    onAddLoan(newLoan);
    setShowAddLoan(false);
    setSubTab('loans');
    setStatusFilter('active');
    onShowToast(`Added ${formatINR(newLoan.principal)} interest entry for ${newLoan.borrowerName}`);
  };

  const openLoanDetail = (loan: MoneyLoan) => {
    const sum = getLoanLiveSummary(loan);
    setSelectedLoanId(loan.id);
    setPayKind('interest');
    setPayAmount(
      sum.interestBalanceDue > 0
        ? String(sum.interestBalanceDue)
        : sum.monthlyInterestOnRemaining > 0
        ? String(sum.monthlyInterestOnRemaining)
        : ''
    );
    setPayMode('UPI');
    setPayDate(todayISO());
    setPayNote('');
  };

  const handleRecordLoanPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;

    const entry: LoanPayment = {
      id: generateId('lpay'),
      amount: Math.round(amt),
      date: payDate,
      kind: payKind,
      mode: payMode,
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
      `Recorded ${formatINR(entry.amount)} (${payKind === 'interest' ? 'Interest' : 'Principal'})`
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

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Hero Interest Summary Card */}
      <section className="hero-card" aria-label="Money interest portfolio">
        <p className="hero-eyebrow">Admin Money Interest Ledger</p>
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

          {filteredLoans.length === 0 ? (
            <div className="empty-state">
              <Percent size={28} color="var(--brand-primary)" />
              <h3>No {statusFilter} interest entries</h3>
              <p>Track money lent at monthly % (₹1, ₹1.5, ₹2 vaddi) or annual % with auto interest calculation.</p>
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
                      <div>
                        <p className="row-title" style={{ fontSize: 15.5 }}>
                          {loan.borrowerName}
                          {loan.memberId && <span className="badge badge-brand">Chitti Member</span>}
                        </p>
                        <p className="row-meta">
                          Since {loan.startDate} ({s.elapsed.months}m {s.elapsed.days}d) •{' '}
                          {loan.calcType === 'simple' ? 'Simple' : 'Compound'}
                        </p>
                      </div>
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
                        <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--brand-primary)' }}>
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
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-whatsapp btn-sm"
                          aria-label={`Send WhatsApp statement to ${loan.borrowerName}`}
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

      {/* SUB-TAB 2: QUICK INTEREST CALCULATOR */}
      {subTab === 'calculator' && (
        <div className="list-stack" style={{ gap: 12 }}>
          <div className="card list-stack" style={{ gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calculator size={18} color="var(--brand-primary)" />
              <p className="row-title">Money Interest Calculator (Vaddi / %)</p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="calc-principal">Principal Amount (₹)</label>
              <input
                id="calc-principal"
                type="number"
                inputMode="numeric"
                className="field-input num"
                value={calcPrincipal}
                onChange={(e) => setCalcPrincipal(e.target.value)}
              />
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="calc-rate">Interest Rate (%)</label>
                <input
                  id="calc-rate"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  className="field-input num"
                  value={calcRate}
                  onChange={(e) => setCalcRate(e.target.value)}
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

            <div className="field-row-2">
              <div className="field-group">
                <span className="field-label">Type</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${calcMethod === 'simple' ? 'active' : ''}`}
                    onClick={() => setCalcMethod('simple')}
                  >
                    Simple
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${calcMethod === 'compound' ? 'active' : ''}`}
                    onClick={() => setCalcMethod('compound')}
                  >
                    Compound
                  </button>
                </div>
              </div>
              <div className="field-group">
                <span className="field-label">Duration Input</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${durationMode === 'manual' ? 'active' : ''}`}
                    onClick={() => setDurationMode('manual')}
                  >
                    Months
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${durationMode === 'dates' ? 'active' : ''}`}
                    onClick={() => setDurationMode('dates')}
                  >
                    Dates
                  </button>
                </div>
              </div>
            </div>

            {durationMode === 'manual' ? (
              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="calc-m">Months</label>
                  <input
                    id="calc-m"
                    type="number"
                    min={0}
                    className="field-input num"
                    value={calcMonths}
                    onChange={(e) => setCalcMonths(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="calc-d">Extra Days</label>
                  <input
                    id="calc-d"
                    type="number"
                    min={0}
                    max={29}
                    className="field-input num"
                    value={calcDays}
                    onChange={(e) => setCalcDays(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="calc-start">Start Date</label>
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
              <span className="field-label" style={{ color: 'var(--brand-primary)' }}>
                Calculated Breakdown ({calcResult.durationMonths}m {calcResult.durationDays}d)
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
                <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16, color: 'var(--brand-primary)' }}>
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
                  principal: Number(calcPrincipal) || 100000,
                  rate: Number(calcRate) || 2,
                  unit: calcUnit,
                  method: calcMethod,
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

      {/* ADD LOAN BOTTOM SHEET */}
      <BottomSheet open={showAddLoan} onClose={() => setShowAddLoan(false)} title="Add Money on Interest">
        <form onSubmit={handleCreateLoan} className="list-stack" style={{ gap: 12 }}>
          {members.length > 0 && (
            <div className="field-group">
              <label className="field-label" htmlFor="loan-link-member">
                Link Existing Chitti Member (Optional)
              </label>
              <select
                id="loan-link-member"
                className="field-select"
                value={linkedMemberId}
                onChange={(e) => handleSelectLinkedMember(e.target.value)}
              >
                <option value="">— External borrower / Enter manually —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.phone ? `(${m.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="loan-bname">Borrower Name</label>
              <input
                id="loan-bname"
                className="field-input"
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder="Full name"
                required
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
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="loan-principal">Principal (₹)</label>
              <input
                id="loan-principal"
                type="number"
                inputMode="numeric"
                min={1}
                className="field-input num"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="loan-rate">Interest %</label>
              <input
                id="loan-rate"
                type="number"
                step="0.1"
                inputMode="decimal"
                min={0}
                className="field-input num"
                value={ratePercent}
                onChange={(e) => setRatePercent(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <span className="field-label">Rate Unit</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${rateUnit === 'monthly' ? 'active' : ''}`}
                  onClick={() => setRateUnit('monthly')}
                >
                  % / Mo
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${rateUnit === 'yearly' ? 'active' : ''}`}
                  onClick={() => setRateUnit('yearly')}
                >
                  % / Yr
                </button>
              </div>
            </div>
            <div className="field-group">
              <span className="field-label">Calculation</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${calcType === 'simple' ? 'active' : ''}`}
                  onClick={() => setCalcType('simple')}
                >
                  Simple
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${calcType === 'compound' ? 'active' : ''}`}
                  onClick={() => setCalcType('compound')}
                >
                  Compound
                </button>
              </div>
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="loan-start">Lent Date</label>
              <input
                id="loan-start"
                type="date"
                className="field-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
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
            Save Money Interest Entry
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
            <div className="card list-stack" style={{ gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="badge badge-gold num">
                  {selectedLoanSummary.monthlyRatePercent.toFixed(2).replace(/\.00$/, '')}% / mo (
                  {selectedLoanSummary.yearlyRatePercent.toFixed(1).replace(/\.0$/, '')}% p.a.)
                </span>
                <span className={`badge ${selectedLoan.status === 'active' ? 'badge-brand' : 'badge-paid'}`}>
                  {selectedLoan.status === 'active' ? 'Active' : 'Closed'}
                </span>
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
                  <p className="kpi-label">Accrued Interest ({selectedLoanSummary.elapsed.months}m {selectedLoanSummary.elapsed.days}d)</p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16, color: 'var(--brand-primary)' }}>
                    {formatINR(selectedLoanSummary.accruedInterest)}
                  </p>
                  <p className="helper-text num">Paid: {formatINR(selectedLoanSummary.interestPaid)}</p>
                </div>
                <div>
                  <p className="kpi-label">Pending Interest</p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 16, color: 'var(--status-pending)' }}>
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

              {selectedLoan.suretyNote && (
                <p className="helper-text">Surety: {selectedLoan.suretyNote}</p>
              )}
              <button
                type="button"
                className="btn btn-whatsapp btn-sm btn-full"
                onClick={() => handleSendWhatsApp(selectedLoan)}
              >
                <MessageCircle size={15} />
                Send WhatsApp Interest Statement
              </button>
            </div>

            {selectedLoan.status === 'active' && (
              <form onSubmit={handleRecordLoanPayment} className="card list-stack" style={{ gap: 10 }}>
                <p className="row-title" style={{ fontSize: 14.5 }}>Record Receipt</p>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${payKind === 'interest' ? 'active' : ''}`}
                    onClick={() => {
                      setPayKind('interest');
                      if (selectedLoanSummary.interestBalanceDue > 0) {
                        setPayAmount(String(selectedLoanSummary.interestBalanceDue));
                      }
                    }}
                  >
                    Interest Paid
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${payKind === 'principal' ? 'active' : ''}`}
                    onClick={() => {
                      setPayKind('principal');
                      setPayAmount(String(selectedLoanSummary.principalRemaining));
                    }}
                  >
                    Principal Return
                  </button>
                </div>

                <div className="field-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="lp-amt">Amount (₹)</label>
                    <input
                      id="lp-amt"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      className="field-input num"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="lp-date">Date</label>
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
                      placeholder="Month / ref"
                    />
                  </div>
                </div>

                <button type="submit" className="btn btn-primary btn-full">
                  <CheckCircle2 size={16} />
                  Save {payKind === 'interest' ? 'Interest' : 'Principal'} Payment
                </button>
              </form>
            )}

            {selectedLoan.payments.length > 0 && (
              <div>
                <p className="field-label" style={{ marginBottom: 6 }}>
                  Payment History ({selectedLoan.payments.length})
                </p>
                <div className="list-card">
                  {[...selectedLoan.payments]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((p) => (
                      <div key={p.id} className="list-row">
                        <div className="row-main">
                          <p className="row-title num">
                            {formatINR(p.amount)}
                            <span className={`badge ${p.kind === 'principal' ? 'badge-gold' : 'badge-paid'}`}>
                              {p.kind === 'principal' ? 'Principal' : 'Interest'}
                            </span>
                            <span className="badge badge-upcoming">{p.mode}</span>
                          </p>
                          <p className="row-meta">
                            {p.date}
                            {p.note ? ` • ${p.note}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteLoanPayment(p.id)}
                        >
                          <Trash2 size={14} />
                        </button>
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
