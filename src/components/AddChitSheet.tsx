import React, { useMemo, useState } from 'react';
import { Check, UserPlus } from 'lucide-react';
import type { Member, PersonChit } from '../types';
import { PRESET_PLANS, formatINR, generateId, getMonthPayout } from '../utils/chitMath';
import { BottomSheet } from './BottomSheet';

interface AddChitSheetProps {
  open: boolean;
  members: Member[];
  defaultMemberId?: string | null;
  onClose: () => void;
  onCreateChits: (chits: PersonChit[], newMember?: Member) => void;
}

export const AddChitSheet: React.FC<AddChitSheetProps> = ({
  open,
  members,
  defaultMemberId,
  onClose,
  onCreateChits,
}) => {
  const [creatingNewPerson, setCreatingNewPerson] = useState(members.length === 0);
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    defaultMemberId || members[0]?.id || ''
  );
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const [presetKey, setPresetKey] = useState<'1L' | '2L' | '5L' | '10L' | 'custom'>('1L');
  const [chitValue, setChitValue] = useState(100000);
  const [durationMonths, setDurationMonths] = useState(20);
  const [baseInstallment, setBaseInstallment] = useState(5000);
  const [postLiftExtra, setPostLiftExtra] = useState(1000);
  const [month1Payout, setMonth1Payout] = useState(95000);
  const [monthlyIncrement, setMonthlyIncrement] = useState(1000);
  const [startMonth, setStartMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [currentMonth, setCurrentMonth] = useState(1);
  const [dueDay, setDueDay] = useState(10);
  const [quantity, setQuantity] = useState(1);
  const [label, setLabel] = useState('');

  // Keep selected person synced when opened from a specific person's page
  React.useEffect(() => {
    if (open) {
      if (defaultMemberId) {
        setSelectedMemberId(defaultMemberId);
        setCreatingNewPerson(false);
      } else if (members.length > 0 && !selectedMemberId) {
        setSelectedMemberId(members[0].id);
        setCreatingNewPerson(false);
      } else if (members.length === 0) {
        setCreatingNewPerson(true);
      }
      setQuantity(1);
      setLabel('');
      setCurrentMonth(1);
    }
  }, [open, defaultMemberId, members.length]);

  const selectPreset = (key: '1L' | '2L' | '5L' | '10L' | 'custom') => {
    setPresetKey(key);
    if (key === 'custom') return;
    const p = PRESET_PLANS.find((item) => item.key === key);
    if (!p) return;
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

  const lastPayout = useMemo(
    () => getMonthPayout({ month1Payout, monthlyIncrement }, durationMonths),
    [month1Payout, monthlyIncrement, durationMonths]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (chitValue <= 0 || durationMonths < 2) return;

    let memberId = selectedMemberId;
    let createdMember: Member | undefined;

    if (creatingNewPerson) {
      if (!newName.trim()) return;
      createdMember = {
        id: generateId('mem'),
        name: newName.trim(),
        phone: newPhone.trim(),
        createdAt: new Date().toISOString(),
      };
      memberId = createdMember.id;
    } else if (!memberId) {
      return;
    }

    const qty = Math.max(1, Math.min(10, quantity));
    const now = new Date().toISOString();
    const created: PersonChit[] = [];

    for (let i = 0; i < qty; i++) {
      const autoLabel =
        qty > 1
          ? label.trim()
            ? `${label.trim()} #${i + 1}`
            : `Chit #${i + 1}`
          : label.trim() || undefined;

      created.push({
        id: generateId('chit'),
        memberId,
        label: autoLabel,
        presetKey,
        chitValue: Math.round(chitValue),
        durationMonths,
        baseInstallment: Math.round(baseInstallment),
        postLiftExtra: Math.round(postLiftExtra),
        month1Payout: Math.round(month1Payout),
        monthlyIncrement: Math.round(monthlyIncrement),
        startMonth,
        dueDay: Math.max(1, Math.min(28, dueDay)),
        currentMonth: Math.max(1, Math.min(durationMonths, currentMonth)),
        liftMonth: null,
        payoutDisbursed: false,
        status: 'active',
        payments: {},
        createdAt: now,
      });
    }

    onCreateChits(created, createdMember);
    setNewName('');
    setNewPhone('');
    onClose();
  };

  const lockedPerson = defaultMemberId ? members.find((m) => m.id === defaultMemberId) : null;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={lockedPerson ? `Add Chit for ${lockedPerson.name}` : 'Add New Chit'}
    >
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 13 }}>
        {/* Person Selection (unless opened directly from a person's page) */}
        {!lockedPerson && (
          <div className="card list-stack" style={{ gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="field-label">Person</span>
              {members.length > 0 && (
                <button
                  type="button"
                  className="section-action"
                  onClick={() => setCreatingNewPerson((v) => !v)}
                >
                  <UserPlus size={14} />
                  {creatingNewPerson ? 'Pick Existing' : 'New Person'}
                </button>
              )}
            </div>

            {creatingNewPerson ? (
              <div className="field-row-2">
                <input
                  className="field-input"
                  placeholder="Person name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
                <input
                  className="field-input"
                  type="tel"
                  placeholder="WhatsApp phone"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
            ) : (
              <select
                className="field-select"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                required
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.phone ? `(${m.phone})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Preset Amount Selector */}
        <div className="field-group">
          <span className="field-label">Chit Amount</span>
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
                  {formatINR(p.baseInstallment)}/mo • +{formatINR(p.postLiftExtra)} after lift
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
            <p className="preset-tile-title">Custom Amount / Duration</p>
            <p className="preset-tile-sub">Set any chit value, months, monthly base & post-lift extra</p>
          </button>
        </div>

        {presetKey === 'custom' && (
          <div className="card list-stack" style={{ gap: 10 }}>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label">Chit Value (₹)</label>
                <input
                  type="number"
                  className="field-input num"
                  value={chitValue}
                  onChange={(e) => handleChitValueChange(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label">Months</label>
                <input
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
                <label className="field-label">Base / Month (₹)</label>
                <input
                  type="number"
                  className="field-input num"
                  value={baseInstallment}
                  onChange={(e) => setBaseInstallment(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label">Extra After Lift (₹)</label>
                <input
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
                <label className="field-label">Month 1 Payout (₹)</label>
                <input
                  type="number"
                  className="field-input num"
                  value={month1Payout}
                  onChange={(e) => setMonth1Payout(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label">Payout Step / Mo (₹)</label>
                <input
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

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ac-start">Start Month</label>
            <input
              id="ac-start"
              type="month"
              className="field-input"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ac-cur">Current Month (1–{durationMonths})</label>
            <input
              id="ac-cur"
              type="number"
              min={1}
              max={durationMonths}
              className="field-input num"
              value={currentMonth}
              onChange={(e) => setCurrentMonth(Number(e.target.value))}
              required
            />
          </div>
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ac-qty">How Many Chits?</label>
            <input
              id="ac-qty"
              type="number"
              min={1}
              max={10}
              className="field-input num"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ac-due">Due Day</label>
            <input
              id="ac-due"
              type="number"
              min={1}
              max={28}
              className="field-input num"
              value={dueDay}
              onChange={(e) => setDueDay(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="ac-label">Optional Label (e.g., 2nd Chit, Jan Start)</label>
          <input
            id="ac-label"
            className="field-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Leave blank for default"
          />
        </div>

        <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.16)', padding: 12 }}>
          <p className="helper-text num" style={{ color: 'var(--brand-primary)', fontWeight: 600 }}>
            Payout: {formatINR(month1Payout)} (M1) → {formatINR(lastPayout)} (M{durationMonths}) •{' '}
            Monthly: {formatINR(baseInstallment)} → {formatINR(baseInstallment + postLiftExtra)} after lift
          </p>
        </div>

        <button type="submit" className="btn btn-primary btn-full">
          <Check size={17} />
          Add {quantity > 1 ? `${quantity} Chits` : 'Chit'}
        </button>
      </form>
    </BottomSheet>
  );
};
