import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, MessageCircle, Trash2 } from 'lucide-react';
import type { Member, PaymentEntry, PaymentMode, PersonChit } from '../types';
import {
  computeMultiMonthSplit,
  formatINR,
  formatPaymentMode,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitMonthState,
  getChitPaymentsForMonth,
  todayISO,
} from '../utils/chitMath';
import { composeSimpleReceiptMessage, openWhatsApp } from '../utils/whatsapp';
import { BankAccountPicker, getEffectiveBankAccounts } from './BankAccountPicker';
import { BottomSheet } from './BottomSheet';

interface PaymentSheetProps {
  open: boolean;
  chit: PersonChit | null;
  member: Member | null;
  month: number;
  organizerName: string;
  bankAccounts?: string[];
  onAddBankAccount: (bankName: string) => void;
  onClose: () => void;
  onAddMultiMonthPayment: (
    chitId: string,
    splits: Array<{ month: number; amount: number }>,
    meta: { date: string; mode: PaymentMode; bankAccount?: string; note?: string }
  ) => void;
  onDeletePayment: (chitId: string, month: number, entryId: string) => void;
  onUpdatePaymentMode?: (
    chitId: string,
    month: number,
    entryId: string,
    mode: PaymentMode,
    bankAccount?: string
  ) => void;
}

export const PaymentSheet: React.FC<PaymentSheetProps> = ({
  open,
  chit,
  member,
  month,
  bankAccounts,
  onAddBankAccount,
  onClose,
  onAddMultiMonthPayment,
  onDeletePayment,
  onUpdatePaymentMode,
}) => {
  const effectiveBanks = useMemo(() => getEffectiveBankAccounts(bankAccounts), [bankAccounts]);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [bankAccount, setBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [autoSplit, setAutoSplit] = useState(true);
  const [editingBankEntryId, setEditingBankEntryId] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<{
    totalAmount: number;
    mode: PaymentMode;
    bankAccount?: string;
    date: string;
    monthsCount: number;
  } | null>(null);

  const state = chit ? getChitMonthState(chit, month) : null;
  const entries = chit ? getChitPaymentsForMonth(chit, month) : [];

  useEffect(() => {
    if (open && state) {
      setAmount(state.remaining > 0 ? String(state.remaining) : '');
      setDate(todayISO());
      setNote('');
      setAutoSplit(true);
      setLastSaved(null);
      setEditingBankEntryId(null);
      if (!bankAccount && effectiveBanks[0]) {
        setBankAccount(effectiveBanks[0]);
      }
    }
  }, [open, chit?.id, month]);

  const numericAmount = Math.max(0, Math.round(Number(amount.replace(/,/g, '')) || 0));

  const splitPreview = useMemo(() => {
    if (!chit || !state || numericAmount <= 0) return [];
    if (!autoSplit || numericAmount <= state.remaining || month >= chit.durationMonths) {
      return [
        {
          month,
          monthLabel: getCalendarMonthLabel(chit.startMonth, month),
          amount: numericAmount,
          due: state.due,
          remainingBefore: state.remaining,
        },
      ];
    }
    return computeMultiMonthSplit(chit, month, numericAmount);
  }, [chit, state, month, numericAmount, autoSplit]);

  // Quick 2-month and 3-month advance amounts
  const multiMonthPresets = useMemo(() => {
    if (!chit || !state || state.remaining <= 0) return [];
    const presets: Array<{ label: string; total: number }> = [];
    let running = state.remaining;
    for (let count = 2; count <= 3; count++) {
      const m = month + count - 1;
      if (m > chit.durationMonths) break;
      const nextSt = getChitMonthState(chit, m);
      if (nextSt.remaining <= 0) break;
      running += nextSt.remaining;
      presets.push({ label: `${count} Mos`, total: running });
    }
    return presets;
  }, [chit, state, month]);

  if (!chit || !state) return null;

  const monthLabel = getCalendarMonthLabel(chit.startMonth, month);
  const chitName = getChitDisplayName(chit);
  const canAutoSplit = numericAmount > state.remaining && month < chit.durationMonths;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) return;

    const chosenBank = mode === 'Bank' ? bankAccount || effectiveBanks[0] : undefined;
    const finalSplits =
      autoSplit && canAutoSplit
        ? splitPreview.map((s) => ({ month: s.month, amount: s.amount }))
        : [{ month, amount: numericAmount }];

    onAddMultiMonthPayment(chit.id, finalSplits, {
      date,
      mode,
      bankAccount: chosenBank,
      note: note.trim() || undefined,
    });

    setLastSaved({
      totalAmount: numericAmount,
      mode,
      bankAccount: chosenBank,
      date,
      monthsCount: finalSplits.length,
    });

    const appliedToCurrent = finalSplits.find((s) => s.month === month)?.amount ?? 0;
    const nextRemaining = Math.max(0, state.remaining - appliedToCurrent);
    setAmount(nextRemaining > 0 ? String(nextRemaining) : '');
    setNote('');
  };

  const handleSendSimpleReceipt = (
    amt: number,
    payMode: PaymentMode,
    payDate: string,
    payBank?: string
  ) => {
    const msg = composeSimpleReceiptMessage({
      memberName: member?.name ?? 'Member',
      amount: amt,
      mode: formatPaymentMode(payMode, payBank),
      date: payDate,
    });
    openWhatsApp(member?.phone ?? '', msg);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Collect — Month ${month}`}
    >
      <div className="card" style={{ padding: 14, background: 'var(--bg-surface)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <p className="row-title" style={{ fontSize: 16 }}>
              {member?.name ?? 'Person'}
            </p>
            <p className="row-meta">
              {chitName} • Month {month} ({monthLabel})
            </p>
          </div>
          <span className={`badge badge-${state.status}`}>
            {state.status === 'paid'
              ? state.wasPaidLate
                ? `Paid Late (+${state.lateDays}d)`
                : 'Paid'
              : state.isLate
              ? `Late (${state.lateDays}d)`
              : state.status === 'partial'
              ? 'Partial'
              : 'Pending'}
          </span>
        </div>
        <p className="helper-text num" style={{ marginTop: 6 }}>
          Payment window: <strong>1st–{state.dueDay}th</strong> of month (after {state.dueDay}th = Late Payment)
        </p>

        <div className="divider" style={{ margin: '10px 0 12px' }} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div>
            <p className="kpi-label">Due</p>
            <p className="num" style={{ fontWeight: 700, margin: 0 }}>
              {formatINR(state.due)}
            </p>
            {state.isPostLiftRate && (
              <p style={{ fontSize: 10.5, color: 'var(--brand-gold)', margin: '2px 0 0', fontWeight: 600 }}>
                Includes +{formatINR(chit.postLiftExtra)}
              </p>
            )}
          </div>
          <div>
            <p className="kpi-label">Paid</p>
            <p className="num" style={{ fontWeight: 700, margin: 0, color: 'var(--status-paid)' }}>
              {formatINR(state.paid)}
            </p>
          </div>
          <div>
            <p className="kpi-label">Balance</p>
            <p
              className="num"
              style={{
                fontWeight: 700,
                margin: 0,
                color: state.remaining > 0 ? 'var(--status-pending)' : 'var(--ink-muted)',
              }}
            >
              {formatINR(state.remaining)}
            </p>
          </div>
        </div>
      </div>

      {lastSaved && (
        <div
          className="card"
          style={{
            background: 'var(--status-paid-bg)',
            borderColor: 'rgba(21, 115, 71, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: 12,
          }}
        >
          <div>
            <p style={{ margin: 0, fontWeight: 700, color: 'var(--status-paid)', fontSize: 13.5 }}>
              Saved {formatINR(lastSaved.totalAmount)} ({formatPaymentMode(lastSaved.mode, lastSaved.bankAccount)})
              {lastSaved.monthsCount > 1 ? ` • ${lastSaved.monthsCount} mos` : ''}
            </p>
            <p className="helper-text">Tap to send WhatsApp receipt</p>
          </div>
          <button
            type="button"
            className="btn btn-whatsapp btn-sm"
            onClick={() =>
              handleSendSimpleReceipt(
                lastSaved.totalAmount,
                lastSaved.mode,
                lastSaved.date,
                lastSaved.bankAccount
              )
            }
          >
            <MessageCircle size={15} />
            Receipt
          </button>
        </div>
      )}

      {state.remaining > 0 && (
        <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="pay-amount">
              Amount Received (₹)
            </label>
            <input
              id="pay-amount"
              type="text"
              inputMode="numeric"
              className="field-input num"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9,]/g, ''))}
              placeholder={`Balance ${state.remaining} (or enter multi-month total)`}
              required
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAmount(String(state.remaining))}
              >
                Full ({formatINR(state.remaining)})
              </button>
              {state.remaining >= 2000 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAmount(String(Math.round(state.remaining / 2)))}
                >
                  Half ({formatINR(Math.round(state.remaining / 2))})
                </button>
              )}
              {multiMonthPresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{
                    background: 'var(--brand-primary-soft)',
                    color: 'var(--brand-primary-text)',
                  }}
                  onClick={() => {
                    setAmount(String(p.total));
                    setAutoSplit(true);
                  }}
                >
                  {p.label} ({formatINR(p.total)})
                </button>
              ))}
            </div>
          </div>

          {/* Multi-Month Auto-Split Live Preview */}
          {canAutoSplit && (
            <div
              className="card list-stack"
              style={{
                background: 'var(--brand-primary-soft)',
                borderColor: 'rgba(14, 77, 58, 0.22)',
                padding: '10px 12px',
                gap: 8,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--brand-primary-text)',
                  }}
                >
                  <Layers size={14} />
                  Auto-split across {splitPreview.length} months
                </span>
                <input
                  type="checkbox"
                  checked={autoSplit}
                  onChange={(e) => setAutoSplit(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: 'var(--brand-primary)' }}
                />
              </label>

              {autoSplit && splitPreview.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {splitPreview.map((s) => (
                    <span
                      key={s.month}
                      className="badge num"
                      style={{ background: 'var(--bg-surface)', color: 'var(--brand-primary-text)', fontWeight: 700 }}
                    >
                      M{s.month} ({s.monthLabel.replace(' 20', ' ')}): {formatINR(s.amount)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Payment Mode</span>
            <div className="segmented">
              {(['UPI', 'Cash', 'Bank'] as PaymentMode[]).map((m) => (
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
              label="Received in Bank Account"
            />
          )}

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="pay-date">
                Date
              </label>
              <input
                id="pay-date"
                type="date"
                className="field-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="pay-note">
                Note (Optional)
              </label>
              <input
                id="pay-note"
                type="text"
                className="field-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ref, advance..."
              />
            </div>
          </div>

          {date > state.dueDateISO && (
            <p className="helper-text num" style={{ color: 'var(--status-partial)', fontWeight: 600, marginTop: -4 }}>
              Date is after the {state.dueDay}th — this entry will be tagged as Late Payment.
            </p>
          )}

          <button type="submit" className="btn btn-primary btn-full">
            <Check size={18} />
            {autoSplit && splitPreview.length > 1
              ? `Record Across ${splitPreview.length} Months`
              : 'Record Payment'}
          </button>
        </form>
      )}

      {entries.length > 0 && (
        <div>
          <p className="field-label" style={{ marginBottom: 8 }}>
            Recorded Entries ({entries.length})
          </p>
          <div className="list-card">
            {entries.map((entry: PaymentEntry) => {
              const isEntryLate = Boolean(entry.date && entry.date > state.dueDateISO);
              const showBankEdit =
                editingBankEntryId === entry.id || (entry.mode === 'Bank' && !entry.bankAccount);
              return (
                <div
                  key={entry.id}
                  className="list-row"
                  style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div className="row-main">
                      <p className="row-title num">
                        {formatINR(entry.amount)}
                        <span className="badge badge-brand">
                          {formatPaymentMode(entry.mode, entry.bankAccount)}
                        </span>
                        {isEntryLate && <span className="badge badge-partial">Late</span>}
                      </p>
                      <p className="row-meta">
                        {entry.date}
                        {entry.note ? ` • ${entry.note}` : ''}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-whatsapp btn-sm"
                        title="Send WhatsApp Receipt"
                        onClick={() =>
                          handleSendSimpleReceipt(
                            entry.amount,
                            entry.mode,
                            entry.date,
                            entry.bankAccount
                          )
                        }
                      >
                        <MessageCircle size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        title="Delete entry"
                        onClick={() => onDeletePayment(chit.id, month, entry.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {onUpdatePaymentMode && (
                    <div className="list-stack" style={{ gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-muted)', marginRight: 2 }}>
                          Mode:
                        </span>
                        {(['UPI', 'Cash', 'Bank'] as PaymentMode[]).map((mKey) => (
                          <button
                            key={mKey}
                            type="button"
                            className={`btn btn-sm ${entry.mode === mKey ? 'btn-primary' : 'btn-outline'}`}
                            style={{
                              minHeight: 26,
                              padding: '0 9px',
                              fontSize: 11.2,
                              background: entry.mode === mKey ? undefined : 'var(--bg-surface)',
                            }}
                            onClick={() => {
                              if (mKey === 'Bank') {
                                setEditingBankEntryId((cur) =>
                                  cur === entry.id && entry.mode === 'Bank' ? null : entry.id
                                );
                                if (entry.mode !== 'Bank') {
                                  onUpdatePaymentMode(
                                    chit.id,
                                    month,
                                    entry.id,
                                    'Bank',
                                    entry.bankAccount || effectiveBanks[0]
                                  );
                                }
                              } else {
                                setEditingBankEntryId(null);
                                if (entry.mode !== mKey) {
                                  onUpdatePaymentMode(chit.id, month, entry.id, mKey, undefined);
                                }
                              }
                            }}
                          >
                            {mKey === 'Bank' && entry.mode === 'Bank' && entry.bankAccount
                              ? `Bank (${entry.bankAccount})`
                              : mKey}
                          </button>
                        ))}
                      </div>

                      {entry.mode === 'Bank' && showBankEdit && (
                        <BankAccountPicker
                          bankAccounts={effectiveBanks}
                          selected={entry.bankAccount}
                          onSelect={(acc) => {
                            onUpdatePaymentMode(chit.id, month, entry.id, 'Bank', acc);
                            setEditingBankEntryId(null);
                          }}
                          onAddBankAccount={onAddBankAccount}
                          label="Bank Account"
                          compact
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
