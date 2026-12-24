import React, { useMemo, useRef, useState } from 'react';
import { Check, Contact, Search, UserPlus } from 'lucide-react';
import type { Member, PaymentEntry, PersonChit } from '../types';
import {
  PRESET_PLANS,
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getCurrentYearMonth,
  getMonthPayout,
  getRealtimeCurrentMonth,
} from '../utils/chitMath';
import {
  loadSavedContacts,
  parseVCardText,
  saveImportedContacts,
  type ImportedPhoneContact,
} from '../utils/contacts';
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
  const [savedContacts, setSavedContacts] = useState<ImportedPhoneContact[]>(() => loadSavedContacts());
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const vcfInputRef = useRef<HTMLInputElement>(null);

  const [chitType, setChitType] = useState<'standard' | 'fixed'>('standard');
  const [presetKey, setPresetKey] = useState<'1L' | '2L' | '5L' | '10L' | 'custom'>('1L');
  const [chitValue, setChitValue] = useState(100000);
  const [durationMonths, setDurationMonths] = useState(20);
  const [baseInstallment, setBaseInstallment] = useState(5000);
  const [postLiftExtra, setPostLiftExtra] = useState(1000);
  const [month1Payout, setMonth1Payout] = useState(95000);
  const [monthlyIncrement, setMonthlyIncrement] = useState(1000);
  const [startMonth, setStartMonth] = useState(() => getCurrentYearMonth());
  const [currentMonth, setCurrentMonth] = useState(1);
  const [markPriorPaid, setMarkPriorPaid] = useState(true);
  const [dueDay, setDueDay] = useState(10);
  const [quantity, setQuantity] = useState(1);
  const [label, setLabel] = useState('');

  // Keep selected person synced when opened from a specific person's page
  React.useEffect(() => {
    if (open) {
      setSavedContacts(loadSavedContacts());
      setShowContactPicker(false);
      setContactSearch('');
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
      const todayYM = getCurrentYearMonth();
      setStartMonth(todayYM);
      setCurrentMonth(1);
      setMarkPriorPaid(true);
    }
  }, [open, defaultMemberId, members.length]);

  const handleStartMonthChange = (nextStart: string) => {
    setStartMonth(nextStart);
    if (/^\d{4}-\d{2}$/.test(nextStart)) {
      setCurrentMonth(getRealtimeCurrentMonth(nextStart, durationMonths));
    }
  };

  const FIXED_25_DEFAULT_MONTHLY = 15750;

  const handleSelectChitType = (mode: 'standard' | 'fixed') => {
    setChitType(mode);
    if (mode === 'fixed') {
      const nextMonths = durationMonths === 20 ? 25 : durationMonths;
      setDurationMonths(nextMonths);
      if (/^\d{4}-\d{2}$/.test(startMonth)) {
        setCurrentMonth(getRealtimeCurrentMonth(startMonth, nextMonths));
      }
      setPostLiftExtra(0);
      if (nextMonths === 25) {
        if (presetKey === '1L' && chitValue === 100000) {
          setPresetKey('custom');
          setChitValue(300000);
          setMonth1Payout(285000);
          setMonthlyIncrement(3000);
        }
        setBaseInstallment(FIXED_25_DEFAULT_MONTHLY);
      } else if (chitValue > 0) {
        setBaseInstallment(Math.round(chitValue / nextMonths));
      }
    } else {
      setDurationMonths(20);
      if (/^\d{4}-\d{2}$/.test(startMonth)) {
        setCurrentMonth(getRealtimeCurrentMonth(startMonth, 20));
      }
      if (chitValue > 0) {
        setBaseInstallment(Math.round(chitValue / 20));
        setPostLiftExtra(Math.round(chitValue * 0.01));
      }
    }
  };

  const selectPreset = (key: '1L' | '2L' | '5L' | '10L' | 'custom') => {
    setPresetKey(key);
    if (key === 'custom') return;
    const p = PRESET_PLANS.find((item) => item.key === key);
    if (!p) return;
    setChitValue(p.chitValue);
    if (chitType === 'fixed') {
      setBaseInstallment(
        durationMonths === 25 ? FIXED_25_DEFAULT_MONTHLY : Math.round(p.chitValue / durationMonths)
      );
      setPostLiftExtra(0);
    } else {
      setDurationMonths(p.durationMonths);
      if (/^\d{4}-\d{2}$/.test(startMonth)) {
        setCurrentMonth(getRealtimeCurrentMonth(startMonth, p.durationMonths));
      }
      setBaseInstallment(p.baseInstallment);
      setPostLiftExtra(p.postLiftExtra);
    }
    setMonth1Payout(p.month1Payout);
    setMonthlyIncrement(p.monthlyIncrement);
  };

  const handleChitValueChange = (val: number) => {
    setChitValue(val);
    if (val > 0 && durationMonths > 0) {
      const base =
        chitType === 'fixed' && durationMonths === 25
          ? FIXED_25_DEFAULT_MONTHLY
          : Math.round(val / durationMonths);
      const extra = chitType === 'fixed' ? 0 : Math.round(val * 0.01);
      setBaseInstallment(base);
      setPostLiftExtra(extra);
      setMonth1Payout(Math.round(val * 0.95));
      setMonthlyIncrement(Math.round(val * 0.01));
    }
  };

  const handleDurationChange = (months: number) => {
    const safe = Math.max(2, Math.min(60, Math.round(months) || 20));
    setDurationMonths(safe);
    if (/^\d{4}-\d{2}$/.test(startMonth)) {
      setCurrentMonth(getRealtimeCurrentMonth(startMonth, safe));
    } else if (currentMonth > safe) {
      setCurrentMonth(safe);
    }
    if (safe === 25) {
      setChitType('fixed');
      setPostLiftExtra(0);
      setBaseInstallment(FIXED_25_DEFAULT_MONTHLY);
    } else if (chitValue > 0) {
      setBaseInstallment(Math.round(chitValue / safe));
      if (chitType === 'fixed') {
        setPostLiftExtra(0);
      }
    }
  };

  const isFixedMonthly = chitType === 'fixed' || postLiftExtra === 0;

  const lastPayout = useMemo(
    () => getMonthPayout({ month1Payout, monthlyIncrement }, durationMonths),
    [month1Payout, monthlyIncrement, durationMonths]
  );

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return savedContacts.slice(0, 25);
    return savedContacts
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 25);
  }, [savedContacts, contactSearch]);

  const handleQuickVcfImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseVCardText(String(reader.result ?? ''));
      if (parsed.length > 0) {
        saveImportedContacts(parsed);
        setSavedContacts(parsed);
        setShowContactPicker(true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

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
    const safeCur = Math.max(1, Math.min(durationMonths, currentMonth));
    const safeDueDay = Math.max(1, Math.min(28, dueDay));
    const safeBase = Math.round(baseInstallment);
    const created: PersonChit[] = [];

    for (let i = 0; i < qty; i++) {
      const autoLabel =
        qty > 1
          ? label.trim()
            ? `${label.trim()} #${i + 1}`
            : `Chit #${i + 1}`
          : label.trim() || undefined;

      const initialPayments: Record<number, PaymentEntry[]> = {};
      if (markPriorPaid && safeCur > 1 && safeBase > 0) {
        const dayStr = String(safeDueDay).padStart(2, '0');
        for (let m = 1; m < safeCur; m++) {
          const ym = getCalendarYearMonth(startMonth, m);
          initialPayments[m] = [
            {
              id: generateId('pay'),
              amount: safeBase,
              date: `${ym}-${dayStr}`,
              mode: 'UPI',
              note: 'Prior month paid',
            },
          ];
        }
      }

      created.push({
        id: generateId('chit'),
        memberId,
        label: autoLabel,
        presetKey: chitType === 'fixed' ? 'custom' : presetKey,
        chitValue: Math.round(chitValue),
        durationMonths,
        baseInstallment: safeBase,
        postLiftExtra: chitType === 'fixed' ? 0 : Math.round(postLiftExtra),
        month1Payout: Math.round(month1Payout),
        monthlyIncrement: Math.round(monthlyIncrement),
        startMonth,
        dueDay: safeDueDay,
        currentMonth: safeCur,
        liftMonth: null,
        payoutDisbursed: false,
        status: 'active',
        payments: initialPayments,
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span className="field-label">Person</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {creatingNewPerson && (
                  <button
                    type="button"
                    className="section-action"
                    onClick={() => {
                      if (savedContacts.length > 0) {
                        setShowContactPicker((v) => !v);
                      } else {
                        vcfInputRef.current?.click();
                      }
                    }}
                  >
                    <Contact size={14} />
                    {savedContacts.length > 0 ? 'Pick Contact' : 'Import .vcf'}
                  </button>
                )}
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
              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard,text/x-vcard"
                style={{ display: 'none' }}
                onChange={handleQuickVcfImport}
              />
            </div>

            {creatingNewPerson ? (
              <>
                {showContactPicker && savedContacts.length > 0 && (
                  <div
                    className="list-stack"
                    style={{
                      gap: 6,
                      background: 'var(--bg-subtle)',
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <div className="search-box" style={{ background: 'var(--bg-surface)' }}>
                      <Search size={14} />
                      <input
                        type="search"
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                        placeholder={`Search ${savedContacts.length} phone contacts...`}
                      />
                    </div>
                    <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gap: 4 }}>
                      {filteredContacts.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{
                            justifyContent: 'space-between',
                            background: 'var(--bg-surface)',
                            padding: '6px 10px',
                            minHeight: 34,
                          }}
                          onClick={() => {
                            setNewName(c.name);
                            setNewPhone(c.phone);
                            setShowContactPicker(false);
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                          <span className="num" style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                            {c.phone}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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
              </>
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

        {/* Chit Type Switcher: Standard vs Fixed Chit */}
        <div className="field-group">
          <span className="field-label">Chit Type</span>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${chitType === 'standard' ? 'active' : ''}`}
              onClick={() => handleSelectChitType('standard')}
            >
              Standard Chit
            </button>
            <button
              type="button"
              className={`segmented-btn ${chitType === 'fixed' ? 'active' : ''}`}
              onClick={() => handleSelectChitType('fixed')}
            >
              Fixed Chit (Same Amt)
            </button>
          </div>
        </div>

        {/* Preset Amount Selector */}
        <div className="field-group">
          <span className="field-label">Chit Amount</span>
          <div className="preset-grid">
            {PRESET_PLANS.map((p) => {
              const tileMonthly =
                chitType === 'fixed'
                  ? durationMonths === 25
                    ? FIXED_25_DEFAULT_MONTHLY
                    : Math.round(p.chitValue / durationMonths)
                  : p.baseInstallment;
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`preset-tile ${presetKey === p.key ? 'active' : ''}`}
                  onClick={() => selectPreset(p.key)}
                >
                  <p className="preset-tile-title num">{p.label}</p>
                  <p className="preset-tile-sub num">
                    {chitType === 'fixed'
                      ? `${formatINR(tileMonthly)}/mo fixed • ${durationMonths} mos`
                      : `${formatINR(p.baseInstallment)}/mo • +${formatINR(p.postLiftExtra)} after lift`}
                  </p>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`preset-tile ${presetKey === 'custom' ? 'active' : ''}`}
            style={{ width: '100%' }}
            onClick={() => selectPreset('custom')}
          >
            <p className="preset-tile-title">Custom Amount / Duration</p>
            <p className="preset-tile-sub">
              {chitType === 'fixed'
                ? 'Set any chit value, months & fixed monthly amount'
                : 'Set any chit value, months, monthly base & post-lift extra'}
            </p>
          </button>
        </div>

        {/* Always-Editable Chit Terms (Pre-filled by preset, 100% editable!) */}
        <div className="card list-stack" style={{ gap: 10 }}>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="ac-val">Chit Value (₹)</label>
              <input
                id="ac-val"
                type="number"
                inputMode="numeric"
                className="field-input num"
                value={chitValue}
                onChange={(e) => handleChitValueChange(Number(e.target.value))}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ac-dur">Total Months</label>
              <input
                id="ac-dur"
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

          {/* Quick 20 / 25 Month Switcher + Fixed Monthly Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 5 }}>
              {[20, 25].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${durationMonths === m ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => handleDurationChange(m)}
                >
                  {m} Mos{m === 25 ? ' (Fixed)' : ''}
                </button>
              ))}
            </div>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.2,
                fontWeight: 600,
                color: 'var(--brand-primary-text)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={isFixedMonthly}
                onChange={(e) => {
                  if (e.target.checked) {
                    setChitType('fixed');
                    setPostLiftExtra(0);
                  } else {
                    setChitType('standard');
                    setPostLiftExtra(Math.round(chitValue * 0.01));
                  }
                }}
                style={{ width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
              />
              Fixed even after lift
            </label>
          </div>

          {chitType === 'fixed' ? (
            <div className="field-group">
              <label className="field-label" htmlFor="ac-base">
                Fixed Monthly Amount (₹) — Stays same even after lift
              </label>
              <input
                id="ac-base"
                type="number"
                inputMode="numeric"
                className="field-input num"
                value={baseInstallment}
                onChange={(e) => setBaseInstallment(Number(e.target.value))}
                required
              />
            </div>
          ) : (
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="ac-base">
                  {isFixedMonthly ? 'Fixed Monthly (₹)' : 'Base / Month (₹)'}
                </label>
                <input
                  id="ac-base"
                  type="number"
                  inputMode="numeric"
                  className="field-input num"
                  value={baseInstallment}
                  onChange={(e) => setBaseInstallment(Number(e.target.value))}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="ac-extra">Extra After Lift (₹)</label>
                <input
                  id="ac-extra"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  className="field-input num"
                  value={postLiftExtra}
                  onChange={(e) => setPostLiftExtra(Math.max(0, Number(e.target.value)))}
                  required
                />
              </div>
            </div>
          )}

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="ac-m1">Month 1 Payout (₹)</label>
              <input
                id="ac-m1"
                type="number"
                inputMode="numeric"
                className="field-input num"
                value={month1Payout}
                onChange={(e) => setMonth1Payout(Number(e.target.value))}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ac-step">Payout Step / Mo (₹)</label>
              <input
                id="ac-step"
                type="number"
                inputMode="numeric"
                min={0}
                className="field-input num"
                value={monthlyIncrement}
                onChange={(e) => setMonthlyIncrement(Math.max(0, Number(e.target.value)))}
                required
              />
            </div>
          </div>
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ac-start">Start Month</label>
            <input
              id="ac-start"
              type="month"
              className="field-input"
              value={startMonth}
              onChange={(e) => handleStartMonthChange(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ac-cur">
              Current Month
              {/^\d{4}-\d{2}$/.test(startMonth)
                ? ` • ${getCalendarMonthLabel(startMonth, Math.max(1, Math.min(durationMonths, currentMonth)))}`
                : ` (1–${durationMonths})`}
            </label>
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

        {currentMonth > 1 && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              padding: '9px 12px',
              borderRadius: 11,
              background: markPriorPaid ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
              color: markPriorPaid ? 'var(--status-paid)' : 'var(--ink-secondary)',
              fontSize: 12.8,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={markPriorPaid}
              onChange={(e) => setMarkPriorPaid(e.target.checked)}
              style={{ width: 17, height: 17, accentColor: 'var(--brand-primary)' }}
            />
            <span>
              Mark prior months (M1–M{Math.min(durationMonths, currentMonth) - 1}) as already Paid
            </span>
          </label>
        )}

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
          <p className="helper-text num" style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>
            Payout: {formatINR(month1Payout)} (M1) → {formatINR(lastPayout)} (M{durationMonths}) •{' '}
            {isFixedMonthly
              ? `Monthly: ${formatINR(baseInstallment)} fixed (same even after lift)`
              : `Monthly: ${formatINR(baseInstallment)} → ${formatINR(baseInstallment + postLiftExtra)} after lift`}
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
