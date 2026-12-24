import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { InterestRateUnit, LoanPayment, Member, MoneyLoan } from '../types';
import { formatINR, generateId, todayISO } from '../utils/chitMath';
import {
  addCalendarMonthsISO,
  formatShortDate,
  getNextInterestDueDate,
} from '../utils/interestMath';
import { BottomSheet } from './BottomSheet';

function parseNum(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

interface AddLoanSheetProps {
  open: boolean;
  members: Member[];
  defaultMemberId?: string | null;
  onClose: () => void;
  onCreateLoan: (loan: MoneyLoan) => void;
}

export const AddLoanSheet: React.FC<AddLoanSheetProps> = ({
  open,
  members,
  defaultMemberId,
  onClose,
  onCreateLoan,
}) => {
  const [linkedMemberId, setLinkedMemberId] = useState<string>('');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [principal, setPrincipal] = useState('100000');
  const [ratePercent, setRatePercent] = useState('2');
  const [rateUnit, setRateUnit] = useState<InterestRateUnit>('monthly');
  const [startDate, setStartDate] = useState(() => todayISO());
  const [dueDate, setDueDate] = useState('');
  const [suretyNote, setSuretyNote] = useState('');
  const [loanNotes, setLoanNotes] = useState('');
  const [markPastPaid, setMarkPastPaid] = useState(true);
  const [pastMonthsStr, setPastMonthsStr] = useState('0');
  const wasOpenRef = useRef(false);

  // Only reset fields when sheet opens (never mid-typing if members/sync updates!)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (defaultMemberId) {
        const m = members.find((item) => item.id === defaultMemberId);
        setLinkedMemberId(m ? m.id : '');
        setBorrowerName(m ? m.name : '');
        setBorrowerPhone(m ? m.phone : '');
      } else {
        setLinkedMemberId('');
        setBorrowerName('');
        setBorrowerPhone('');
      }
      setPrincipal('100000');
      setRatePercent('2');
      setRateUnit('monthly');
      setStartDate(todayISO());
      setDueDate('');
      setSuretyNote('');
      setLoanNotes('');
      setMarkPastPaid(true);
      setPastMonthsStr('0');
    }
    wasOpenRef.current = open;
  }, [open, defaultMemberId, members]);

  const completedCycles = startDate ? getNextInterestDueDate(startDate).completedCycles : 0;

  const handleStartDateChange = (nextDate: string) => {
    setStartDate(nextDate);
    const cycles = nextDate ? getNextInterestDueDate(nextDate).completedCycles : 0;
    setPastMonthsStr(String(cycles));
    if (cycles > 0) setMarkPastPaid(true);
  };

  const handleSelectLinkedMember = (memberId: string) => {
    setLinkedMemberId(memberId);
    const m = members.find((item) => item.id === memberId);
    if (m) {
      setBorrowerName(m.name);
      setBorrowerPhone(m.phone);
    }
  };

  const principalNum = Math.max(0, parseNum(principal));
  const rateNum = Math.max(0, parseNum(ratePercent));
  const monthlyRate = rateUnit === 'monthly' ? rateNum : rateNum / 12;
  const estMonthlyInterest = Math.round((principalNum * monthlyRate) / 100);
  const estYearlyInterest = Math.round((principalNum * monthlyRate * 12) / 100);
  const safePastCount = Math.max(0, Math.min(completedCycles, Math.floor(parseNum(pastMonthsStr))));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowerName.trim() || principalNum <= 0) return;

    const effectiveStart = startDate || todayISO();
    const initialPayments: LoanPayment[] = [];
    if (markPastPaid && safePastCount > 0 && estMonthlyInterest > 0) {
      for (let c = 1; c <= safePastCount; c++) {
        initialPayments.push({
          id: generateId('lpay'),
          amount: estMonthlyInterest,
          date: addCalendarMonthsISO(effectiveStart, c),
          kind: 'interest',
          mode: 'UPI',
          note: `M${c} interest (prior paid)`,
          cycleMonth: c,
        });
      }
    }

    const loan: MoneyLoan = {
      id: generateId('loan'),
      borrowerName: borrowerName.trim(),
      borrowerPhone: borrowerPhone.trim(),
      memberId: linkedMemberId || undefined,
      principal: Math.round(principalNum),
      ratePercent: rateNum,
      rateUnit,
      calcType: 'simple',
      startDate: effectiveStart,
      dueDate: dueDate || undefined,
      status: 'active',
      suretyNote: suretyNote.trim() || undefined,
      notes: loanNotes.trim() || undefined,
      payments: initialPayments,
      createdAt: new Date().toISOString(),
    };

    onCreateLoan(loan);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Add Money on Interest">
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 12 }}>
        {members.length > 0 && (
          <div className="field-group">
            <label className="field-label" htmlFor="al-link-member">
              Link Existing Person (Optional)
            </label>
            <select
              id="al-link-member"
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
            <label className="field-label" htmlFor="al-bname">Borrower Name</label>
            <input
              id="al-bname"
              className="field-input"
              value={borrowerName}
              onChange={(e) => setBorrowerName(e.target.value)}
              placeholder="Full name"
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="al-bphone">WhatsApp Phone</label>
            <input
              id="al-bphone"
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
            <label className="field-label" htmlFor="al-principal">Principal (₹)</label>
            <input
              id="al-principal"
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
            <label className="field-label" htmlFor="al-rate">Interest %</label>
            <input
              id="al-rate"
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
              {formatINR(estMonthlyInterest)} / mo
            </span>
          </div>
          <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', marginTop: 4 }}>
            Yearly: <strong>{formatINR(estYearlyInterest)}/yr</strong>
            {completedCycles > 0 ? (
              <> • Accrued so far ({completedCycles} mo{completedCycles > 1 ? 's' : ''}): <strong>{formatINR(completedCycles * estMonthlyInterest)}</strong></>
            ) : (
              <> • Cycles run from <strong>{formatShortDate(startDate)}</strong></>
            )}
          </p>
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="al-start">Date Taken</label>
            <input
              id="al-start"
              type="date"
              className="field-input"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="al-due">Return Date (Opt.)</label>
            <input
              id="al-due"
              type="date"
              className="field-input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>

        {completedCycles > 0 && estMonthlyInterest > 0 && (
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
                  of {completedCycles} past mo{completedCycles > 1 ? 's' : ''} (M1–M{safePastCount} •{' '}
                  <strong>{formatINR(safePastCount * estMonthlyInterest)}</strong>)
                </span>
              </div>
            )}
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="al-surety">Pro-Note / Cheque / Surety</label>
          <input
            id="al-surety"
            className="field-input"
            value={suretyNote}
            onChange={(e) => setSuretyNote(e.target.value)}
            placeholder="e.g., Signed pro-note + blank cheque"
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="al-notes">Notes (Optional)</label>
          <input
            id="al-notes"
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
  );
};
