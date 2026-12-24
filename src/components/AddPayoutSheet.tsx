import React, { useEffect, useState } from 'react';
import { Award, Users } from 'lucide-react';
import type { ManualPayout, Member, PaymentMode, PersonChit } from '../types';
import {
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getChitDisplayName,
  getCurrentYearMonth,
  getMonthPayout,
  todayISO,
} from '../utils/chitMath';
import { BottomSheet } from './BottomSheet';

export interface PayoutSubmission {
  chitUpdates: PersonChit[];
  manualPayouts: ManualPayout[];
}

interface AddPayoutSheetProps {
  open: boolean;
  onClose: () => void;
  members: Member[];
  chits: PersonChit[];
  preselectedMemberId?: string | null;
  onSubmit: (result: PayoutSubmission) => void;
}

interface RecipientDraft {
  memberId: string; // '' means custom name
  customName: string;
  chitId: string; // '' means standalone / split payout (no chit linked)
  liftMonth: string;
  amount: string;
  note: string;
}

function makeEmptyRecipient(memberId = ''): RecipientDraft {
  return {
    memberId,
    customName: '',
    chitId: '',
    liftMonth: '',
    amount: '',
    note: '',
  };
}

export const AddPayoutSheet: React.FC<AddPayoutSheetProps> = ({
  open,
  onClose,
  members,
  chits,
  preselectedMemberId,
  onSubmit,
}) => {
  const [splitMode, setSplitMode] = useState<'one' | 'two'>('one');
  const [payoutMonth, setPayoutMonth] = useState(getCurrentYearMonth());
  const [payoutDate, setPayoutDate] = useState(todayISO());
  const [mode, setMode] = useState<PaymentMode>('Bank');
  const [p1, setP1] = useState<RecipientDraft>(() => makeEmptyRecipient());
  const [p2, setP2] = useState<RecipientDraft>(() => makeEmptyRecipient());

  const getUnpaidChitsForMember = (mId: string) =>
    mId
      ? chits.filter((c) => c.memberId === mId && c.status === 'active' && !c.payoutDisbursed)
      : [];

  useEffect(() => {
    if (!open) return;
    const today = todayISO();
    setSplitMode('one');
    setPayoutMonth(today.slice(0, 7));
    setPayoutDate(today);
    setMode('Bank');

    const initialMemberId = preselectedMemberId ?? '';
    const unpaid = getUnpaidChitsForMember(initialMemberId);
    if (initialMemberId && unpaid.length === 1) {
      const c = unpaid[0];
      const m = c.liftMonth ?? c.currentMonth;
      setP1({
        memberId: initialMemberId,
        customName: '',
        chitId: c.id,
        liftMonth: String(m),
        amount: String(getMonthPayout(c, m)),
        note: '',
      });
    } else {
      setP1(makeEmptyRecipient(initialMemberId));
    }
    setP2(makeEmptyRecipient(''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preselectedMemberId]);

  const updateRecipientMember = (
    setter: React.Dispatch<React.SetStateAction<RecipientDraft>>,
    newMemberId: string
  ) => {
    const unpaid = getUnpaidChitsForMember(newMemberId);
    if (newMemberId && unpaid.length === 1) {
      const c = unpaid[0];
      const m = c.liftMonth ?? c.currentMonth;
      setter({
        memberId: newMemberId,
        customName: '',
        chitId: c.id,
        liftMonth: String(m),
        amount: String(getMonthPayout(c, m)),
        note: '',
      });
    } else {
      setter((prev) => ({
        ...prev,
        memberId: newMemberId,
        customName: newMemberId ? '' : prev.customName,
        chitId: '',
        liftMonth: '',
      }));
    }
  };

  const updateRecipientChit = (
    setter: React.Dispatch<React.SetStateAction<RecipientDraft>>,
    chitId: string
  ) => {
    if (!chitId) {
      setter((prev) => ({ ...prev, chitId: '', liftMonth: '' }));
      return;
    }
    const c = chits.find((x) => x.id === chitId);
    if (!c) return;
    const m = c.liftMonth ?? c.currentMonth;
    setter((prev) => ({
      ...prev,
      chitId,
      liftMonth: String(m),
      amount: String(getMonthPayout(c, m)),
    }));
  };

  const updateRecipientLiftMonth = (
    setter: React.Dispatch<React.SetStateAction<RecipientDraft>>,
    chitId: string,
    mStr: string
  ) => {
    const c = chits.find((x) => x.id === chitId);
    const mNum = Number(mStr);
    setter((prev) => ({
      ...prev,
      liftMonth: mStr,
      amount: c && mNum >= 1 ? String(getMonthPayout(c, mNum)) : prev.amount,
    }));
  };

  const totalCombined =
    Math.max(0, Math.round(Number(p1.amount) || 0)) +
    (splitMode === 'two' ? Math.max(0, Math.round(Number(p2.amount) || 0)) : 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const drafts = splitMode === 'two' ? [p1, p2] : [p1];
    const chitUpdatesMap = new Map<string, PersonChit>();
    const manualPayouts: ManualPayout[] = [];
    const now = new Date().toISOString();
    const finalYM = payoutMonth || payoutDate.slice(0, 7) || getCurrentYearMonth();
    const finalDate = payoutDate || `${finalYM}-15`;

    for (let idx = 0; idx < drafts.length; idx++) {
      const d = drafts[idx];
      const mem = d.memberId ? members.find((m) => m.id === d.memberId) : undefined;
      const personName = (mem?.name ?? d.customName).trim();
      const amt = Math.max(0, Math.round(Number(d.amount) || 0));
      if (!personName || amt <= 0) return;

      const linkedChit = d.chitId ? chits.find((c) => c.id === d.chitId) : undefined;
      // If two recipients accidentally pick the same chit, link the 1st and store 2nd as split ManualPayout
      if (linkedChit && !chitUpdatesMap.has(linkedChit.id)) {
        const mNum = Math.max(
          1,
          Math.min(
            linkedChit.durationMonths,
            Number(d.liftMonth) || linkedChit.liftMonth || linkedChit.currentMonth
          )
        );
        const updatedCustomPayouts = { ...(linkedChit.customPayouts ?? {}) };
        if (amt !== getMonthPayout({ ...linkedChit, customPayouts: undefined }, mNum)) {
          updatedCustomPayouts[mNum] = amt;
        }
        const extraNote =
          splitMode === 'two'
            ? [d.note.trim(), `Split payout (${idx + 1}/2)`].filter(Boolean).join(' • ')
            : d.note.trim() || linkedChit.suretyNote;

        chitUpdatesMap.set(linkedChit.id, {
          ...linkedChit,
          liftMonth: mNum,
          customPayouts:
            Object.keys(updatedCustomPayouts).length > 0 ? updatedCustomPayouts : undefined,
          payoutDisbursed: true,
          payoutDate: finalDate,
          payoutMode: mode,
          suretyNote: extraNote || undefined,
        });
      } else {
        manualPayouts.push({
          id: generateId('mpay'),
          memberId: mem?.id,
          personName,
          chitId: linkedChit?.id,
          chitLabel: linkedChit
            ? `${getChitDisplayName(linkedChit)}${splitMode === 'two' ? ` (Split ${idx + 1}/2)` : ''}`
            : splitMode === 'two'
            ? `Split Payout (${idx + 1}/2)`
            : 'Payout',
          amount: amt,
          payoutMonth: finalYM,
          payoutDate: finalDate,
          mode,
          note: d.note.trim() || undefined,
          createdAt: now,
        });
      }
    }

    onSubmit({
      chitUpdates: Array.from(chitUpdatesMap.values()),
      manualPayouts,
    });
    onClose();
  };

  const renderRecipientCard = (
    title: string,
    draft: RecipientDraft,
    setter: React.Dispatch<React.SetStateAction<RecipientDraft>>,
    idPrefix: string
  ) => {
    const unpaidChits = getUnpaidChitsForMember(draft.memberId);
    const selectedChit = draft.chitId ? chits.find((c) => c.id === draft.chitId) : undefined;

    return (
      <div
        className="card list-stack"
        style={{ padding: 13, gap: 10, background: 'var(--bg-subtle)' }}
      >
        <p className="row-title" style={{ fontSize: 13.5, color: 'var(--brand-primary-text)' }}>
          <Award size={14} /> {title}
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor={`${idPrefix}-person`}>
            Person
          </label>
          <select
            id={`${idPrefix}-person`}
            className="field-select"
            value={draft.memberId}
            onChange={(e) => updateRecipientMember(setter, e.target.value)}
          >
            <option value="">— Type Name (Other / New) —</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {!draft.memberId && (
          <div className="field-group">
            <label className="field-label" htmlFor={`${idPrefix}-cname`}>
              Person Name
            </label>
            <input
              id={`${idPrefix}-cname`}
              className="field-input"
              value={draft.customName}
              onChange={(e) => setter((prev) => ({ ...prev, customName: e.target.value }))}
              placeholder="e.g., Padma Garu"
              required
            />
          </div>
        )}

        {draft.memberId && unpaidChits.length > 0 && (
          <div className="field-group">
            <label className="field-label" htmlFor={`${idPrefix}-chit`}>
              Link to Chit (marks Lift & Paid Out)
            </label>
            <select
              id={`${idPrefix}-chit`}
              className="field-select"
              value={draft.chitId}
              onChange={(e) => updateRecipientChit(setter, e.target.value)}
            >
              <option value="">Standalone / Split Payout (no chit linked)</option>
              {unpaidChits.map((c) => (
                <option key={c.id} value={c.id}>
                  {getChitDisplayName(c)} • M{c.currentMonth}/{c.durationMonths} (Start{' '}
                  {getCalendarMonthLabel(c.startMonth, 1)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={selectedChit ? 'field-row-2' : undefined}>
          {selectedChit && (
            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-m`}>
                Lift Month
              </label>
              <select
                id={`${idPrefix}-m`}
                className="field-select"
                value={draft.liftMonth}
                onChange={(e) => updateRecipientLiftMonth(setter, selectedChit.id, e.target.value)}
              >
                {Array.from({ length: selectedChit.durationMonths }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    M{m} ({getCalendarMonthLabel(selectedChit.startMonth, m)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor={`${idPrefix}-amt`}>
              Payout Amount (₹)
            </label>
            <input
              id={`${idPrefix}-amt`}
              type="number"
              inputMode="numeric"
              min={1}
              className="field-input num"
              value={draft.amount}
              onChange={(e) => setter((prev) => ({ ...prev, amount: e.target.value }))}
              placeholder="e.g., 95000"
              required
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor={`${idPrefix}-note`}>
            Note / Surety (Optional)
          </label>
          <input
            id={`${idPrefix}-note`}
            className="field-input"
            value={draft.note}
            onChange={(e) => setter((prev) => ({ ...prev, note: e.target.value }))}
            placeholder="e.g., Split payout / cheque # / Bank transfer"
          />
        </div>
      </div>
    );
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Add Payout">
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 12 }}>
        {/* 1 Person vs 2 People Split */}
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${splitMode === 'one' ? 'active' : ''}`}
            onClick={() => setSplitMode('one')}
          >
            1 Person
          </button>
          <button
            type="button"
            className={`segmented-btn ${splitMode === 'two' ? 'active' : ''}`}
            onClick={() => setSplitMode('two')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Users size={14} /> 2 People
            </span>
          </button>
        </div>

        {/* Payout Month & Paid Date */}
        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ap-month">
              Payout Month
            </label>
            <input
              id="ap-month"
              type="month"
              className="field-input"
              value={payoutMonth}
              onChange={(e) => {
                const ym = e.target.value;
                setPayoutMonth(ym);
                if (ym) {
                  const day = payoutDate.slice(8, 10) || '15';
                  setPayoutDate(`${ym}-${day}`);
                }
              }}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ap-date">
              Paid Date
            </label>
            <input
              id="ap-date"
              type="date"
              className="field-input"
              value={payoutDate}
              onChange={(e) => {
                const d = e.target.value;
                setPayoutDate(d);
                if (d.length >= 7) setPayoutMonth(d.slice(0, 7));
              }}
              required
            />
          </div>
        </div>

        {/* Payment Mode */}
        <div className="field-group">
          <span className="field-label">Payment Mode</span>
          <div className="segmented">
            {(['Bank', 'UPI', 'Cash'] as PaymentMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`segmented-btn ${mode === m ? 'active' : ''}`}
                onClick={() => setMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {renderRecipientCard(
          splitMode === 'two' ? 'Person 1' : 'Payout Recipient',
          p1,
          setP1,
          'ap1'
        )}

        {splitMode === 'two' && renderRecipientCard('Person 2', p2, setP2, 'ap2')}

        {splitMode === 'two' && totalCombined > 0 && (
          <div
            style={{
              background: 'var(--brand-gold-soft)',
              border: '1px solid rgba(184, 134, 45, 0.28)',
              borderRadius: 12,
              padding: '10px 13px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--brand-gold-ink)' }}>
              Total Payout (2 People)
            </span>
            <strong
              className="num"
              style={{ fontSize: 16, fontWeight: 800, color: 'var(--brand-gold-ink-strong)' }}
            >
              {formatINR(totalCombined)}
            </strong>
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-full">
          <Award size={16} />
          {splitMode === 'two'
            ? `Save 2 Payouts${totalCombined > 0 ? ` (${formatINR(totalCombined)})` : ''}`
            : `Save Payout${totalCombined > 0 ? ` (${formatINR(totalCombined)})` : ''}`}
        </button>
      </form>
    </BottomSheet>
  );
};
