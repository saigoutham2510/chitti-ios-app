import React, { useEffect, useState } from 'react';
import { AlertCircle, Award, CheckCircle2, Clock, Plus, Trash2, Users } from 'lucide-react';
import type { AppData, ManualPayout, Member, PaymentMode, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getChitDisplayName,
  getCurrentYearMonth,
  getMonthCashflowProjection,
  getMonthPayout,
  todayISO,
} from '../utils/chitMath';
import { BankAccountPicker, getEffectiveBankAccounts } from './BankAccountPicker';
import { BottomSheet } from './BottomSheet';
import { PersonAutocomplete } from './PersonAutocomplete';

export interface PayoutSubmission {
  status: 'pending' | 'paid';
  chitUpdates: PersonChit[];
  manualPayouts: ManualPayout[];
}

interface AddPayoutSheetProps {
  open: boolean;
  onClose: () => void;
  appData: AppData;
  members: Member[];
  chits: PersonChit[];
  preselectedMemberId?: string | null;
  bankAccounts?: string[];
  onAddBankAccount: (bankName: string) => void;
  onSubmit: (result: PayoutSubmission) => void;
}

interface RecipientDraft {
  rowKey: string;
  memberId: string; // '' means custom name
  customName: string;
  chitId: string; // '' means standalone / split payout (no chit linked)
  liftMonth: string;
  amount: string;
  note: string;
}

function makeEmptyRecipient(memberId = ''): RecipientDraft {
  return {
    rowKey: generateId('row'),
    memberId,
    customName: '',
    chitId: '',
    liftMonth: '',
    amount: '',
    note: '',
  };
}

function getMonthIndexForYM(chit: PersonChit, ym: string): number {
  const [sy, sm] = chit.startMonth.split('-').map(Number);
  const [py, pm] = ym.split('-').map(Number);
  if (sy && sm && py && pm) {
    return Math.max(1, Math.min(chit.durationMonths, (py - sy) * 12 + (pm - sm) + 1));
  }
  return chit.currentMonth;
}

export const AddPayoutSheet: React.FC<AddPayoutSheetProps> = ({
  open,
  onClose,
  appData,
  members,
  chits,
  preselectedMemberId,
  bankAccounts,
  onAddBankAccount,
  onSubmit,
}) => {
  const effectiveBanks = getEffectiveBankAccounts(bankAccounts ?? appData.settings.bankAccounts);
  const [payoutStatus, setPayoutStatus] = useState<'pending' | 'paid'>('pending');
  const [payoutMonth, setPayoutMonth] = useState(getCurrentYearMonth());
  const [payoutDate, setPayoutDate] = useState(todayISO());
  const [mode, setMode] = useState<PaymentMode>('Bank');
  const [bankAccount, setBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');
  const [recipients, setRecipients] = useState<RecipientDraft[]>([makeEmptyRecipient()]);

  const getUnpaidChitsForMember = (mId: string) =>
    mId
      ? chits.filter((c) => c.memberId === mId && c.status === 'active' && !c.payoutDisbursed)
      : [];

  useEffect(() => {
    if (!open) return;
    const today = todayISO();
    const ym = today.slice(0, 7);
    setPayoutStatus('pending');
    setPayoutMonth(ym);
    setPayoutDate(today);
    setMode('Bank');
    setBankAccount(effectiveBanks[0] ?? 'Axis');

    const initialMemberId = preselectedMemberId ?? '';
    const unpaid = getUnpaidChitsForMember(initialMemberId);
    if (initialMemberId && unpaid.length === 1) {
      const c = unpaid[0];
      const m = c.liftMonth ?? getMonthIndexForYM(c, ym);
      setRecipients([
        {
          rowKey: generateId('row'),
          memberId: initialMemberId,
          customName: '',
          chitId: c.id,
          liftMonth: String(m),
          amount: String(getMonthPayout(c, m)),
          note: '',
        },
      ]);
    } else {
      setRecipients([makeEmptyRecipient(initialMemberId)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preselectedMemberId]);

  const updateRow = (rowKey: string, updater: (prev: RecipientDraft) => RecipientDraft) => {
    setRecipients((list) => list.map((r) => (r.rowKey === rowKey ? updater(r) : r)));
  };

  const handleSelectMember = (rowKey: string, newMemberId: string) => {
    const unpaid = getUnpaidChitsForMember(newMemberId);
    if (newMemberId && unpaid.length === 1) {
      const c = unpaid[0];
      const m = c.liftMonth ?? getMonthIndexForYM(c, payoutMonth);
      updateRow(rowKey, (prev) => ({
        ...prev,
        memberId: newMemberId,
        customName: '',
        chitId: c.id,
        liftMonth: String(m),
        amount: String(getMonthPayout(c, m)),
      }));
    } else {
      updateRow(rowKey, (prev) => ({
        ...prev,
        memberId: newMemberId,
        customName: newMemberId ? '' : prev.customName,
        chitId: '',
        liftMonth: '',
      }));
    }
  };

  const handleSelectChit = (rowKey: string, chitId: string) => {
    if (!chitId) {
      updateRow(rowKey, (prev) => ({ ...prev, chitId: '', liftMonth: '' }));
      return;
    }
    const c = chits.find((x) => x.id === chitId);
    if (!c) return;
    const m = c.liftMonth ?? getMonthIndexForYM(c, payoutMonth);
    updateRow(rowKey, (prev) => ({
      ...prev,
      chitId,
      liftMonth: String(m),
      amount: String(getMonthPayout(c, m)),
    }));
  };

  const handleSelectLiftMonth = (rowKey: string, chitId: string, mStr: string) => {
    const c = chits.find((x) => x.id === chitId);
    const mNum = Number(mStr);
    updateRow(rowKey, (prev) => ({
      ...prev,
      liftMonth: mStr,
      amount: c && mNum >= 1 ? String(getMonthPayout(c, mNum)) : prev.amount,
    }));
  };

  const handleMonthChange = (ym: string) => {
    setPayoutMonth(ym);
    if (ym) {
      const day = payoutDate.slice(8, 10) || '15';
      setPayoutDate(`${ym}-${day}`);
      // Auto-adjust linked chits' estimated month & amount when changing target month
      setRecipients((list) =>
        list.map((r) => {
          if (!r.chitId) return r;
          const c = chits.find((x) => x.id === r.chitId);
          if (!c || c.liftMonth != null) return r;
          const m = getMonthIndexForYM(c, ym);
          return {
            ...r,
            liftMonth: String(m),
            amount: String(getMonthPayout(c, m)),
          };
        })
      );
    }
  };

  const handleAddAnotherPerson = () => {
    setRecipients((list) => [...list, makeEmptyRecipient('')]);
  };

  const handleRemovePerson = (rowKey: string) => {
    setRecipients((list) => (list.length > 1 ? list.filter((r) => r.rowKey !== rowKey) : list));
  };

  const totalCombined = recipients.reduce(
    (sum, r) => sum + Math.max(0, Math.round(Number(r.amount) || 0)),
    0
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chitUpdatesMap = new Map<string, PersonChit>();
    const manualPayouts: ManualPayout[] = [];
    const now = new Date().toISOString();
    const finalYM = payoutMonth || payoutDate.slice(0, 7) || getCurrentYearMonth();
    const finalDate = payoutDate || `${finalYM}-15`;
    const isMulti = recipients.length > 1;

    for (let idx = 0; idx < recipients.length; idx++) {
      const d = recipients[idx];
      const mem = d.memberId ? members.find((m) => m.id === d.memberId) : undefined;
      const personName = (mem?.name ?? d.customName).trim();
      const amt = Math.max(0, Math.round(Number(d.amount.replace(/,/g, '')) || 0));
      if (!personName || amt <= 0) return;

      const linkedChit = d.chitId ? chits.find((c) => c.id === d.chitId) : undefined;
      if (linkedChit && !chitUpdatesMap.has(linkedChit.id)) {
        const mNum = Math.max(
          1,
          Math.min(
            linkedChit.durationMonths,
            Number(d.liftMonth) || linkedChit.liftMonth || getMonthIndexForYM(linkedChit, finalYM)
          )
        );
        const updatedCustomPayouts = { ...(linkedChit.customPayouts ?? {}) };
        if (amt !== getMonthPayout({ ...linkedChit, customPayouts: undefined }, mNum)) {
          updatedCustomPayouts[mNum] = amt;
        }
        const extraNote = d.note.trim() || linkedChit.suretyNote;

        if (payoutStatus === 'paid') {
          chitUpdatesMap.set(linkedChit.id, {
            ...linkedChit,
            liftMonth: mNum,
            customPayouts:
              Object.keys(updatedCustomPayouts).length > 0 ? updatedCustomPayouts : undefined,
            payoutDisbursed: true,
            payoutDate: finalDate,
            payoutMode: mode,
            payoutBankAccount: mode === 'Bank' ? bankAccount || effectiveBanks[0] : undefined,
            scheduledPayoutMonth: finalYM,
            suretyNote: extraNote || undefined,
          });
        } else {
          // Need to Pay — add to payout schedule for that month without marking paid out yet
          chitUpdatesMap.set(linkedChit.id, {
            ...linkedChit,
            customPayouts:
              Object.keys(updatedCustomPayouts).length > 0 ? updatedCustomPayouts : undefined,
            scheduledPayoutMonth: finalYM,
            suretyNote: extraNote || undefined,
          });
        }
      } else {
        manualPayouts.push({
          id: generateId('mpay'),
          memberId: mem?.id,
          personName,
          chitId: linkedChit?.id,
          chitLabel: linkedChit
            ? `${getChitDisplayName(linkedChit)}${isMulti ? ` (${idx + 1}/${recipients.length})` : ''}`
            : isMulti
            ? `Payout (${idx + 1}/${recipients.length})`
            : 'Payout',
          amount: amt,
          payoutMonth: finalYM,
          payoutDate: payoutStatus === 'paid' ? finalDate : '',
          mode,
          bankAccount:
            payoutStatus === 'paid' && mode === 'Bank'
              ? bankAccount || effectiveBanks[0]
              : undefined,
          status: payoutStatus,
          note: d.note.trim() || undefined,
          createdAt: now,
        });
      }
    }

    onSubmit({
      status: payoutStatus,
      chitUpdates: Array.from(chitUpdatesMap.values()),
      manualPayouts,
    });
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Add to Payout List">
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 12 }}>
        {/* Need to Pay vs Already Paid */}
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${payoutStatus === 'pending' ? 'active' : ''}`}
            onClick={() => setPayoutStatus('pending')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Clock size={14} /> Need to Pay
            </span>
          </button>
          <button
            type="button"
            className={`segmented-btn ${payoutStatus === 'paid' ? 'active' : ''}`}
            onClick={() => setPayoutStatus('paid')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Award size={14} /> Paid
            </span>
          </button>
        </div>

        {/* Payout Month (& Paid Date when Paid) */}
        <div className={payoutStatus === 'paid' ? 'field-row-2' : undefined}>
          <div className="field-group">
            <label className="field-label" htmlFor="ap-month">
              Payout Month
            </label>
            <input
              id="ap-month"
              type="month"
              className="field-input"
              value={payoutMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              required
            />
          </div>
          {payoutStatus === 'paid' && (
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
          )}
        </div>

        {payoutStatus === 'paid' && (
          <div className="list-stack" style={{ gap: 8 }}>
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
            {mode === 'Bank' && (
              <BankAccountPicker
                bankAccounts={effectiveBanks}
                selected={bankAccount}
                onSelect={setBankAccount}
                onAddBankAccount={onAddBankAccount}
                label="Bank Account"
              />
            )}
          </div>
        )}

        {/* Dynamic list of 1..N people */}
        <div className="list-stack" style={{ gap: 10 }}>
          {recipients.map((draft, idx) => {
            const unpaidChits = getUnpaidChitsForMember(draft.memberId);
            const selectedChit = draft.chitId
              ? chits.find((c) => c.id === draft.chitId)
              : undefined;
            const idPrefix = `ap-${idx}`;

            return (
              <div
                key={draft.rowKey}
                className="card list-stack"
                style={{ padding: 13, gap: 10, background: 'var(--bg-subtle)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <p className="row-title" style={{ fontSize: 13.5, color: 'var(--brand-primary-text)' }}>
                    <Users size={14} /> Person {idx + 1}
                  </p>
                  {recipients.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28, color: 'var(--status-pending)' }}
                      aria-label={`Remove person ${idx + 1}`}
                      onClick={() => handleRemovePerson(draft.rowKey)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor={`${idPrefix}-person`}>
                    Person
                  </label>
                  <PersonAutocomplete
                    id={`${idPrefix}-person`}
                    members={members}
                    value={
                      draft.memberId
                        ? members.find((m) => m.id === draft.memberId)?.name ?? draft.customName
                        : draft.customName
                    }
                    selectedMemberId={draft.memberId}
                    placeholder="Type name to pick person or enter new..."
                    required
                    allowCreateNew
                    newPersonHint="Standalone payout recipient"
                    onChangeText={(txt) => {
                      updateRow(draft.rowKey, (prev) => ({
                        ...prev,
                        memberId: '',
                        customName: txt,
                        chitId: '',
                        liftMonth: '',
                      }));
                    }}
                    onSelectMember={(m) => handleSelectMember(draft.rowKey, m.id)}
                    onClear={() => {
                      updateRow(draft.rowKey, (prev) => ({
                        ...prev,
                        memberId: '',
                        customName: '',
                        chitId: '',
                        liftMonth: '',
                      }));
                    }}
                  />
                </div>

                {draft.memberId && unpaidChits.length > 0 && (
                  <div className="field-group">
                    <label className="field-label" htmlFor={`${idPrefix}-chit`}>
                      {payoutStatus === 'paid'
                        ? 'Link to Chit (marks Lift & Paid Out)'
                        : 'Link to Chit (adds to Payout Schedule)'}
                    </label>
                    <select
                      id={`${idPrefix}-chit`}
                      className="field-select"
                      value={draft.chitId}
                      onChange={(e) => handleSelectChit(draft.rowKey, e.target.value)}
                    >
                      <option value="">Standalone / Extra Payout (no chit linked)</option>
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
                        Chit Month
                      </label>
                      <select
                        id={`${idPrefix}-m`}
                        className="field-select"
                        value={draft.liftMonth}
                        onChange={(e) =>
                          handleSelectLiftMonth(draft.rowKey, selectedChit.id, e.target.value)
                        }
                      >
                        {Array.from({ length: selectedChit.durationMonths }, (_, i) => i + 1).map(
                          (m) => (
                            <option key={m} value={m}>
                              M{m} ({getCalendarMonthLabel(selectedChit.startMonth, m)})
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  )}

                  <div className="field-group">
                    <label className="field-label" htmlFor={`${idPrefix}-amt`}>
                      Payout Amount (₹)
                    </label>
                    <input
                      id={`${idPrefix}-amt`}
                      type="text"
                      inputMode="numeric"
                      className="field-input num"
                      value={draft.amount}
                      onChange={(e) =>
                        updateRow(draft.rowKey, (prev) => ({
                          ...prev,
                          amount: e.target.value.replace(/[^0-9,]/g, ''),
                        }))
                      }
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
                    onChange={(e) =>
                      updateRow(draft.rowKey, (prev) => ({ ...prev, note: e.target.value }))
                    }
                    placeholder="e.g., Needs cash by 10th / cheque #"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="btn btn-outline btn-full btn-sm"
          onClick={handleAddAnotherPerson}
        >
          <Plus size={15} />
          Add Another Person for {getCalendarMonthLabel(payoutMonth || getCurrentYearMonth(), 1)}
        </button>

        {recipients.length > 1 && totalCombined > 0 && (
          <div
            style={{
              background:
                payoutStatus === 'pending'
                  ? 'var(--status-partial-bg)'
                  : 'var(--brand-gold-soft)',
              border: '1px solid rgba(184, 134, 45, 0.28)',
              borderRadius: 12,
              padding: '10px 13px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Total ({recipients.length} people • {payoutStatus === 'pending' ? 'Need to Pay' : 'Paid'})
            </span>
            <strong
              className="num"
              style={{ fontSize: 16, fontWeight: 800, color: 'var(--brand-gold-ink-strong)' }}
            >
              {formatINR(totalCombined)}
            </strong>
          </div>
        )}

        {payoutMonth && (() => {
          const linkedIds = recipients.map((r) => r.chitId).filter(Boolean);
          const proj = getMonthCashflowProjection(appData, payoutMonth, {
            excludeChitIds: linkedIds,
            additionalPayout: totalCombined,
          });
          return (
            <div
              className="num"
              style={{
                background: proj.isShortfall
                  ? 'var(--status-pending-bg)'
                  : 'var(--status-paid-bg)',
                border: proj.isShortfall
                  ? '1px solid rgba(220, 38, 38, 0.34)'
                  : '1px solid rgba(21, 115, 71, 0.25)',
                borderRadius: 12,
                padding: '10px 12px',
                fontSize: 12.2,
                color: proj.isShortfall ? 'var(--status-pending)' : 'var(--status-paid)',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                {proj.isShortfall ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
                {proj.isShortfall
                  ? `${proj.label}: Paying ${formatINR(proj.shortfallAmount)} more than receiving`
                  : `${proj.label}: Covered (+${formatINR(proj.net)} left)`}
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.9 }}>
                Receiving {formatCompactINR(proj.totalReceiving)} (Chits{' '}
                {formatCompactINR(proj.expectedChitInflow)} + Int{' '}
                {formatCompactINR(proj.expectedInterestInflow)}) vs Paying{' '}
                {formatCompactINR(proj.totalPaying)}
              </div>
            </div>
          );
        })()}

        <button type="submit" className="btn btn-primary btn-full">
          {payoutStatus === 'pending' ? <Clock size={16} /> : <Award size={16} />}
          {payoutStatus === 'pending'
            ? `Add ${recipients.length > 1 ? `${recipients.length} People` : ''} to Need to Pay${
                totalCombined > 0 ? ` (${formatINR(totalCombined)})` : ''
              }`
            : `Save ${recipients.length > 1 ? `${recipients.length} Paid Payouts` : 'Paid Payout'}${
                totalCombined > 0 ? ` (${formatINR(totalCombined)})` : ''
              }`}
        </button>
      </form>
    </BottomSheet>
  );
};
