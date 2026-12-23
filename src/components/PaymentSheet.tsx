import React, { useEffect, useState } from 'react';
import { Check, MessageCircle, Trash2 } from 'lucide-react';
import type { ChitGroup, ChitSlot, Member, PaymentEntry, PaymentMode } from '../types';
import {
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getSlotMonthState,
  getSlotPaymentsForMonth,
  todayISO,
} from '../utils/chitMath';
import { composeReceiptMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface PaymentSheetProps {
  open: boolean;
  group: ChitGroup | null;
  slot: ChitSlot | null;
  member: Member | null;
  month: number;
  organizerName: string;
  onClose: () => void;
  onAddPayment: (groupId: string, slotId: string, month: number, entry: PaymentEntry) => void;
  onDeletePayment: (groupId: string, slotId: string, month: number, entryId: string) => void;
}

export const PaymentSheet: React.FC<PaymentSheetProps> = ({
  open,
  group,
  slot,
  member,
  month,
  organizerName,
  onClose,
  onAddPayment,
  onDeletePayment,
}) => {
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [lastSaved, setLastSaved] = useState<PaymentEntry | null>(null);

  const state = group && slot ? getSlotMonthState(group, slot, month) : null;
  const entries = group && slot ? getSlotPaymentsForMonth(group, slot.id, month) : [];

  useEffect(() => {
    if (open && state) {
      setAmount(state.remaining > 0 ? String(state.remaining) : '');
      setDate(todayISO());
      setNote('');
      setLastSaved(null);
    }
  }, [open, group?.id, slot?.id, month]);

  if (!group || !slot || !state) return null;

  const monthLabel = getCalendarMonthLabel(group.startMonth, month);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!numeric || numeric <= 0) return;

    const entry: PaymentEntry = {
      id: generateId('pay'),
      amount: Math.round(numeric),
      date,
      mode,
      note: note.trim() || undefined,
    };
    onAddPayment(group.id, slot.id, month, entry);
    setLastSaved(entry);
    const nextRemaining = Math.max(0, state.remaining - entry.amount);
    setAmount(nextRemaining > 0 ? String(nextRemaining) : '');
    setNote('');
  };

  const handleSendReceipt = (entry: PaymentEntry) => {
    const msg = composeReceiptMessage({
      memberName: member?.name ?? 'Member',
      groupName: group.name,
      slotNumber: slot.slotNumber,
      month,
      monthLabel,
      amountJustPaid: entry.amount,
      mode: entry.mode,
      date: entry.date,
      totalPaidForMonth: state.paid,
      dueForMonth: state.due,
      organizerName,
    });
    openWhatsApp(member?.phone ?? '', msg);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Collect — Slot #${slot.slotNumber}`}
    >
      <div className="card" style={{ padding: 14, background: 'var(--bg-surface)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <p className="row-title" style={{ fontSize: 16 }}>
              {member?.name ?? 'Unassigned'}
            </p>
            <p className="row-meta">
              {group.name} • Month {month} ({monthLabel})
            </p>
          </div>
          <span className={`badge badge-${state.status}`}>
            {state.status === 'paid'
              ? 'Paid'
              : state.status === 'partial'
              ? 'Partial'
              : 'Pending'}
          </span>
        </div>

        <div className="divider" style={{ margin: '12px 0' }} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div>
            <p className="kpi-label">Due</p>
            <p className="num" style={{ fontWeight: 700, margin: 0 }}>
              {formatINR(state.due)}
            </p>
            {state.isPostLiftRate && (
              <p style={{ fontSize: 10.5, color: 'var(--brand-gold)', margin: '2px 0 0', fontWeight: 600 }}>
                Includes +{formatINR(group.postLiftExtra)}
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
              Saved {formatINR(lastSaved.amount)} ({lastSaved.mode})
            </p>
            <p className="helper-text">Tap to send instant WhatsApp receipt</p>
          </div>
          <button
            type="button"
            className="btn btn-whatsapp btn-sm"
            onClick={() => handleSendReceipt(lastSaved)}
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
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              className="field-input num"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Up to ${state.remaining}`}
              required
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAmount(String(state.remaining))}
              >
                Full Balance ({formatINR(state.remaining)})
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
            </div>
          </div>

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
                placeholder="GPay ref, cash..."
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full">
            <Check size={18} />
            Record Payment
          </button>
        </form>
      )}

      {entries.length > 0 && (
        <div>
          <p className="field-label" style={{ marginBottom: 8 }}>
            Recorded Entries ({entries.length})
          </p>
          <div className="list-card">
            {entries.map((entry) => (
              <div key={entry.id} className="list-row">
                <div className="row-main">
                  <p className="row-title num">
                    {formatINR(entry.amount)}
                    <span className="badge badge-brand">{entry.mode}</span>
                  </p>
                  <p className="row-meta">
                    {entry.date}
                    {entry.note ? ` • ${entry.note}` : ''}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-whatsapp btn-sm"
                    title="Send WhatsApp Receipt"
                    onClick={() => handleSendReceipt(entry)}
                  >
                    <MessageCircle size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    title="Delete entry"
                    onClick={() => onDeletePayment(group.id, slot.id, month, entry.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
