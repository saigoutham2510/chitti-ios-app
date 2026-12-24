import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { InterestRateUnit, Member, MoneyLoan } from '../types';
import { formatINR, generateId, todayISO } from '../utils/chitMath';
import { formatShortDate } from '../utils/interestMath';
import { BottomSheet } from './BottomSheet';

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

  useEffect(() => {
    if (!open) return;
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
  }, [open, defaultMemberId, members]);

  const handleSelectLinkedMember = (memberId: string) => {
    setLinkedMemberId(memberId);
    const m = members.find((item) => item.id === memberId);
    if (m) {
      setBorrowerName(m.name);
      setBorrowerPhone(m.phone);
    }
  };

  const principalNum = Math.max(0, Number(principal) || 0);
  const rateNum = Math.max(0, Number(ratePercent) || 0);
  const monthlyRate = rateUnit === 'monthly' ? rateNum : rateNum / 12;
  const estMonthlyInterest = Math.round((principalNum * monthlyRate) / 100);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowerName.trim() || principalNum <= 0) return;

    const loan: MoneyLoan = {
      id: generateId('loan'),
      borrowerName: borrowerName.trim(),
      borrowerPhone: borrowerPhone.trim(),
      memberId: linkedMemberId || undefined,
      principal: Math.round(principalNum),
      ratePercent: rateNum,
      rateUnit,
      calcType: 'simple',
      startDate: startDate || todayISO(),
      dueDate: dueDate || undefined,
      status: 'active',
      suretyNote: suretyNote.trim() || undefined,
      notes: loanNotes.trim() || undefined,
      payments: [],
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
            <label className="field-label" htmlFor="al-rate">Interest %</label>
            <input
              id="al-rate"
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

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="al-start">Date Taken</label>
            <input
              id="al-start"
              type="date"
              className="field-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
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

        <div
          className="card"
          style={{
            background: 'var(--brand-gold-soft)',
            borderColor: 'rgba(184, 134, 45, 0.28)',
            padding: '10px 12px',
          }}
        >
          <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', fontWeight: 600 }}>
            Monthly Interest: <strong>{formatINR(estMonthlyInterest)}/mo</strong> • Cycles run
            month-to-month from <strong>{formatShortDate(startDate)}</strong> (principal only).
          </p>
        </div>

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
