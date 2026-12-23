import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { ChitGroup, ChitSlot, Member } from '../types';
import { PRESET_PLANS, formatINR, generateId, getMonthPayout } from '../utils/chitMath';
import { BottomSheet } from './BottomSheet';

interface NewGroupSheetProps {
  open: boolean;
  members: Member[];
  onClose: () => void;
  onCreateGroup: (group: ChitGroup, newMembers: Member[]) => void;
}

export const NewGroupSheet: React.FC<NewGroupSheetProps> = ({
  open,
  members,
  onClose,
  onCreateGroup,
}) => {
  const [presetKey, setPresetKey] = useState<'1L' | '2L' | '5L' | '10L' | 'custom'>('1L');
  const [name, setName] = useState('₹1L Chit — New Batch');
  const [chitValue, setChitValue] = useState(100000);
  const [durationMonths, setDurationMonths] = useState(20);
  const [baseInstallment, setBaseInstallment] = useState(5000);
  const [postLiftExtra, setPostLiftExtra] = useState(1000);
  const [month1Payout, setMonth1Payout] = useState(95000);
  const [monthlyIncrement, setMonthlyIncrement] = useState(1000);
  const [startMonth, setStartMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [dueDay, setDueDay] = useState(10);
  const [notes, setNotes] = useState('');
  const [autoFillSlots, setAutoFillSlots] = useState(false);

  const selectPreset = (key: '1L' | '2L' | '5L' | '10L' | 'custom') => {
    setPresetKey(key);
    if (key === 'custom') {
      setName('Custom Chit Batch');
      return;
    }
    const p = PRESET_PLANS.find((item) => item.key === key);
    if (!p) return;
    setName(`${p.label} — Batch`);
    setChitValue(p.chitValue);
    setDurationMonths(p.durationMonths);
    setBaseInstallment(p.baseInstallment);
    setPostLiftExtra(p.postLiftExtra);
    setMonth1Payout(p.month1Payout);
    setMonthlyIncrement(p.monthlyIncrement);
  };

  const handleChitValueChange = (val: number) => {
    setChitValue(val);
    if (presetKey === 'custom' && val > 0 && durationMonths > 0) {
      const base = Math.round(val / durationMonths);
      const extra = Math.round(val * 0.01);
      setBaseInstallment(base);
      setPostLiftExtra(extra);
      setMonth1Payout(Math.round(val * 0.95));
      setMonthlyIncrement(extra);
    }
  };

  const handleDurationChange = (months: number) => {
    const safe = Math.max(2, Math.min(60, months));
    setDurationMonths(safe);
    if (presetKey === 'custom' && chitValue > 0) {
      setBaseInstallment(Math.round(chitValue / safe));
    }
  };

  const previewLastPayout = useMemo(
    () => getMonthPayout({ month1Payout, monthlyIncrement }, durationMonths),
    [month1Payout, monthlyIncrement, durationMonths]
  );

  const foremanMonthlyCut = durationMonths * baseInstallment - month1Payout;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || chitValue <= 0 || durationMonths < 2) return;

    const slots: ChitSlot[] = [];
    const createdMembers: Member[] = [];

    if (autoFillSlots && members.length > 0) {
      for (let i = 1; i <= durationMonths; i++) {
        slots.push({
          id: generateId('slot'),
          slotNumber: i,
          memberId: members[(i - 1) % members.length].id,
          liftMonth: null,
          payoutDisbursed: false,
        });
      }
    }

    const group: ChitGroup = {
      id: generateId('grp'),
      name: name.trim(),
      presetKey,
      chitValue: Math.round(chitValue),
      durationMonths,
      baseInstallment: Math.round(baseInstallment),
      postLiftExtra: Math.round(postLiftExtra),
      month1Payout: Math.round(month1Payout),
      monthlyIncrement: Math.round(monthlyIncrement),
      startMonth,
      dueDay: Math.max(1, Math.min(28, dueDay)),
      currentMonth: 1,
      status: 'active',
      slots,
      payments: {},
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onCreateGroup(group, createdMembers);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="New Chit Group">
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 14 }}>
        <div className="field-group">
          <span className="field-label">Choose Plan (from Chitti.xlsx or Custom)</span>
          <div className="preset-grid">
            {PRESET_PLANS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`preset-tile ${presetKey === p.key ? 'active' : ''}`}
                onClick={() => selectPreset(p.key)}
              >
                <p className="preset-tile-title num">{p.label}</p>
                <p className="preset-tile-sub num">
                  {formatINR(p.baseInstallment)}/mo • +{formatINR(p.postLiftExtra)} post-lift
                </p>
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`preset-tile ${presetKey === 'custom' ? 'active' : ''}`}
            style={{ width: '100%' }}
            onClick={() => selectPreset('custom')}
          >
            <p className="preset-tile-title">Custom Chit Plan</p>
            <p className="preset-tile-sub">Any amount, duration (10/12/25/30 months), and custom payout chart</p>
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="grp-name">
            Group Name
          </label>
          <input
            id="grp-name"
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., ₹2L Chit — Jan 2027 Batch"
            required
          />
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="grp-start">
              Start Month
            </label>
            <input
              id="grp-start"
              type="month"
              className="field-input"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="grp-due-day">
              Monthly Due Day
            </label>
            <input
              id="grp-due-day"
              type="number"
              min={1}
              max={28}
              className="field-input num"
              value={dueDay}
              onChange={(e) => setDueDay(Number(e.target.value))}
              required
            />
          </div>
        </div>

        {presetKey === 'custom' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="field-label" style={{ margin: 0 }}>Custom Scheme Rules</p>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="c-val">Chit Value (₹)</label>
                <input
                  id="c-val"
                  type="number"
                  className="field-input num"
                  value={chitValue}
                  onChange={(e) => handleChitValueChange(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="c-dur">Months / Slots</label>
                <input
                  id="c-dur"
                  type="number"
                  min={2}
                  max={60}
                  className="field-input num"
                  value={durationMonths}
                  onChange={(e) => handleDurationChange(Number(e.target.value))}
                  required
                />
              </div>
            </div>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="c-base">Base Monthly (₹)</label>
                <input
                  id="c-base"
                  type="number"
                  className="field-input num"
                  value={baseInstallment}
                  onChange={(e) => setBaseInstallment(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="c-extra">Extra After Lift (₹)</label>
                <input
                  id="c-extra"
                  type="number"
                  className="field-input num"
                  value={postLiftExtra}
                  onChange={(e) => setPostLiftExtra(Number(e.target.value))}
                  required
                />
              </div>
            </div>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="c-m1">Month 1 Payout (₹)</label>
                <input
                  id="c-m1"
                  type="number"
                  className="field-input num"
                  value={month1Payout}
                  onChange={(e) => setMonth1Payout(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="c-inc">Payout Step/Mo (₹)</label>
                <input
                  id="c-inc"
                  type="number"
                  className="field-input num"
                  value={monthlyIncrement}
                  onChange={(e) => setMonthlyIncrement(Number(e.target.value))}
                  required
                />
              </div>
            </div>
          </div>
        )}

        {/* Live Formula Summary */}
        <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.16)' }}>
          <p className="field-label" style={{ color: 'var(--brand-primary)', marginBottom: 6 }}>
            Payout & Cash-Flow Summary
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <div>
              <span className="helper-text">Month 1 → M{durationMonths} Payout</span>
              <p className="num" style={{ margin: '2px 0 0', fontWeight: 700 }}>
                {formatINR(month1Payout)} → {formatINR(previewLastPayout)}
              </p>
            </div>
            <div>
              <span className="helper-text">Post-Lift Monthly</span>
              <p className="num" style={{ margin: '2px 0 0', fontWeight: 700 }}>
                {formatINR(baseInstallment + postLiftExtra)} (next mo)
              </p>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <span className="helper-text">Foreman Expected Cut / Month: </span>
              <strong className="num" style={{ color: 'var(--brand-primary)' }}>
                {formatINR(foremanMonthlyCut)}
              </strong>
            </div>
          </div>
        </div>

        {members.length > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoFillSlots}
              onChange={(e) => setAutoFillSlots(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: 'var(--brand-primary)' }}
            />
            Auto-populate {durationMonths} slots from existing members (editable later)
          </label>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="grp-notes">
            Notes (Optional)
          </label>
          <input
            id="grp-notes"
            className="field-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Collection rules, payout day..."
          />
        </div>

        <button type="submit" className="btn btn-primary btn-full">
          <Check size={18} />
          Create Chit Group
        </button>
      </form>
    </BottomSheet>
  );
};
