import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  MessageCircle,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { ChitGroup, ChitSlot, Member, PaymentMode } from '../types';
import {
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getGroupMonthSummary,
  getMemberPendingSummary,
  getMonthPayout,
  getSlotMonthState,
  todayISO,
} from '../utils/chitMath';
import { exportGroupCsv } from '../utils/storage';
import {
  composeChitPlanExplanationMessage,
  composeCombinedMemberReminderMessage,
  composeLiftMessage,
  composeReminderMessage,
  openWhatsApp,
} from '../utils/whatsapp';

interface GroupDetailViewProps {
  group: ChitGroup;
  allGroups: ChitGroup[];
  members: Member[];
  organizerName: string;
  organizerUpi: string;
  onBack: () => void;
  onUpdateGroup: (updated: ChitGroup) => void;
  onDeleteGroup: (groupId: string) => void;
  onAddMember: (member: Member) => void;
  onOpenCollect: (slotId: string, month: number) => void;
  onShowToast: (msg: string) => void;
}

type DetailTab = 'collect' | 'lift' | 'schedule' | 'slots';

export const GroupDetailView: React.FC<GroupDetailViewProps> = ({
  group,
  allGroups,
  members,
  organizerName,
  organizerUpi,
  onBack,
  onUpdateGroup,
  onDeleteGroup,
  onAddMember,
  onOpenCollect,
  onShowToast,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(group.currentMonth);
  const [activeTab, setActiveTab] = useState<DetailTab>('collect');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  // Lift form state
  const currentLifter = group.slots.find((s) => s.liftMonth === selectedMonth) ?? null;
  const [liftSlotId, setLiftSlotId] = useState<string>(currentLifter?.id ?? '');
  const [payoutDisbursed, setPayoutDisbursed] = useState<boolean>(currentLifter?.payoutDisbursed ?? false);
  const [payoutDate, setPayoutDate] = useState<string>(currentLifter?.payoutDate ?? todayISO());
  const [payoutMode, setPayoutMode] = useState<PaymentMode>(currentLifter?.payoutMode ?? 'Bank');
  const [suretyNote, setSuretyNote] = useState<string>(currentLifter?.suretyNote ?? '');

  // Add slot state
  const [selectedMemberId, setSelectedMemberId] = useState<string>(members[0]?.id ?? '');
  const [slotCountToAdd, setSlotCountToAdd] = useState<number>(1);
  const [showQuickMember, setShowQuickMember] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const summary = useMemo(
    () => getGroupMonthSummary(group, selectedMonth),
    [group, selectedMonth]
  );

  // Sync lift form when changing month
  const selectMonth = (m: number) => {
    setSelectedMonth(m);
    const lifter = group.slots.find((s) => s.liftMonth === m) ?? null;
    setLiftSlotId(lifter?.id ?? '');
    setPayoutDisbursed(lifter?.payoutDisbursed ?? false);
    setPayoutDate(lifter?.payoutDate ?? todayISO());
    setPayoutMode(lifter?.payoutMode ?? 'Bank');
    setSuretyNote(lifter?.suretyNote ?? '');
  };

  // Eligible slots to lift in selectedMonth: not lifted yet OR already lifted in selectedMonth
  const eligibleLiftSlots = group.slots.filter(
    (s) => s.liftMonth === null || s.liftMonth === selectedMonth
  );

  const handleSaveLift = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedSlots = group.slots.map((slot) => {
      if (slot.id === liftSlotId) {
        return {
          ...slot,
          liftMonth: selectedMonth,
          payoutDisbursed,
          payoutDate: payoutDisbursed ? payoutDate : undefined,
          payoutMode: payoutDisbursed ? payoutMode : undefined,
          suretyNote: suretyNote.trim() || undefined,
        };
      }
      // Clear any previous lifter assigned to this exact selectedMonth
      if (slot.liftMonth === selectedMonth && slot.id !== liftSlotId) {
        return {
          ...slot,
          liftMonth: null,
          payoutDisbursed: false,
          payoutDate: undefined,
          payoutMode: undefined,
          suretyNote: undefined,
        };
      }
      return slot;
    });
    onUpdateGroup({ ...group, slots: updatedSlots });
    onShowToast(
      liftSlotId
        ? `Saved Month ${selectedMonth} lift. Extra ${formatINR(group.postLiftExtra)}/mo applies from Month ${selectedMonth + 1}.`
        : `Cleared Month ${selectedMonth} lift.`
    );
  };

  const handleSendLiftWhatsApp = () => {
    const slot = group.slots.find((s) => s.id === liftSlotId);
    if (!slot) return;
    const mem = memberMap.get(slot.memberId);
    const msg = composeLiftMessage({
      memberName: mem?.name ?? 'Member',
      groupName: group.name,
      slotNumber: slot.slotNumber,
      liftMonth: selectedMonth,
      monthLabel: summary.monthLabel,
      payoutAmount: summary.payoutAmount,
      newMonthlyDue: group.baseInstallment + group.postLiftExtra,
      nextMonth: selectedMonth < group.durationMonths ? selectedMonth + 1 : 0,
      organizerName,
    });
    openWhatsApp(mem?.phone ?? '', msg);
  };

  const handleSetCurrentMonth = (m: number) => {
    onUpdateGroup({ ...group, currentMonth: m });
    onShowToast(`Active month set to Month ${m}`);
  };

  const handleAddSlots = () => {
    if (!selectedMemberId) return;
    const maxSlots = group.durationMonths;
    const available = maxSlots - group.slots.length;
    if (available <= 0) {
      onShowToast(`All ${maxSlots} slots are already filled.`);
      return;
    }
    const count = Math.min(Math.max(1, slotCountToAdd), available);
    const usedNums = new Set(group.slots.map((s) => s.slotNumber));
    const added: ChitSlot[] = [];
    let nextNum = 1;
    for (let i = 0; i < count; i++) {
      while (usedNums.has(nextNum)) nextNum += 1;
      usedNums.add(nextNum);
      added.push({
        id: generateId('slot'),
        slotNumber: nextNum,
        memberId: selectedMemberId,
        liftMonth: null,
        payoutDisbursed: false,
      });
    }
    const updatedSlots = [...group.slots, ...added].sort((a, b) => a.slotNumber - b.slotNumber);
    onUpdateGroup({ ...group, slots: updatedSlots });
    const mem = memberMap.get(selectedMemberId);
    onShowToast(`Added ${count} slot${count > 1 ? 's' : ''} for ${mem?.name ?? 'member'}`);
    setSlotCountToAdd(1);
  };

  const handleQuickAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    const m: Member = {
      id: generateId('mem'),
      name: quickName.trim(),
      phone: quickPhone.trim(),
      createdAt: new Date().toISOString(),
    };
    onAddMember(m);
    setSelectedMemberId(m.id);
    setQuickName('');
    setQuickPhone('');
    setShowQuickMember(false);
    onShowToast(`Added ${m.name} to members`);
  };

  const handleRemoveSlot = (slotId: string) => {
    const updatedSlots = group.slots.filter((s) => s.id !== slotId);
    onUpdateGroup({ ...group, slots: updatedSlots });
    onShowToast('Slot removed');
  };

  const pct =
    summary.expectedCollection > 0
      ? Math.round((summary.actualCollected / summary.expectedCollection) * 100)
      : 0;

  // Count how many slots each member holds in this group (to highlight multi-slot holders)
  const memberSlotCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of group.slots) {
      counts.set(s.memberId, (counts.get(s.memberId) ?? 0) + 1);
    }
    return counts;
  }, [group.slots]);

  const filteredSlots = group.slots.filter((slot) => {
    const st = getSlotMonthState(group, slot, selectedMonth);
    if (statusFilter === 'paid') return st.status === 'paid';
    if (statusFilter === 'unpaid') return st.status !== 'paid';
    return true;
  });

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Top Group Sub-Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={onBack}
          style={{ padding: '0 10px' }}
        >
          <ArrowLeft size={16} />
          Chits
        </button>
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 16.5,
              fontWeight: 800,
              margin: 0,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {group.name}
          </h1>
          <p className="helper-text num">
            {formatINR(group.chitValue)} • {group.slots.length}/{group.durationMonths} slots
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          title="Export CSV"
          onClick={() => {
            exportGroupCsv(group, members);
            onShowToast('Exported CSV ledger');
          }}
        >
          <Download size={16} />
        </button>
      </div>

      {/* Horizontal Month Selector Strip */}
      <div className="month-strip" role="tablist" aria-label="Select month">
        {Array.from({ length: group.durationMonths }, (_, i) => i + 1).map((m) => {
          const isSelected = m === selectedMonth;
          const isCurrent = m === group.currentMonth;
          const hasLift = group.slots.some((s) => s.liftMonth === m);
          return (
            <button
              key={m}
              type="button"
              className={`month-pill ${isSelected ? 'active' : ''} ${isCurrent ? 'current' : ''}`}
              onClick={() => selectMonth(m)}
            >
              <span className="month-pill-num">M{m}</span>
              <span className="month-pill-sub">
                {hasLift ? '★ Lifted' : isCurrent ? 'Active' : getCalendarMonthLabel(group.startMonth, m).slice(0, 3)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Month Summary Card */}
      <div className="card" style={{ padding: 15 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <p className="row-title" style={{ fontSize: 15.5 }}>
              Month {selectedMonth} — {summary.monthLabel}
            </p>
            <p className="row-meta num">
              Payout: <strong>{formatINR(summary.payoutAmount)}</strong> • Foreman Cut:{' '}
              <strong>{formatINR(summary.foremanExpectedCut)}</strong>
            </p>
          </div>
          {selectedMonth !== group.currentMonth ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleSetCurrentMonth(selectedMonth)}
            >
              Set Active
            </button>
          ) : (
            <span className="badge badge-gold">Active Month</span>
          )}
        </div>

        <div className="progress-track light">
          <div className="progress-fill brand" style={{ width: `${pct}%` }} />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 9,
            fontSize: 12.5,
          }}
        >
          <span className="num">
            Collected <strong>{formatINR(summary.actualCollected)}</strong> /{' '}
            {formatINR(summary.expectedCollection)}
          </span>
          <span className="num" style={{ color: summary.pendingAmount > 0 ? 'var(--status-pending)' : 'var(--status-paid)', fontWeight: 600 }}>
            {summary.pendingAmount > 0 ? `${formatINR(summary.pendingAmount)} due` : '100% Paid'}
          </span>
        </div>
      </div>

      {/* 4-Way Segmented Navigation */}
      <div className="segmented">
        {(
          [
            ['collect', 'Collect'],
            ['lift', 'Lift'],
            ['schedule', 'Chart'],
            ['slots', `Slots (${group.slots.length})`],
          ] as Array<[DetailTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`segmented-btn ${activeTab === key ? 'active' : ''}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: COLLECT */}
      {activeTab === 'collect' && (
        <div className="list-stack" style={{ gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {(
              [
                ['all', `All (${group.slots.length})`],
                ['unpaid', `Pending (${summary.pendingCount + summary.partialCount})`],
                ['paid', `Paid (${summary.paidCount})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm ${statusFilter === k ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setStatusFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {group.slots.length === 0 ? (
            <div className="empty-state">
              <h3>No slots added yet</h3>
              <p>Add members to slots first so you can track monthly collections.</p>
              <button type="button" className="btn btn-primary" onClick={() => setActiveTab('slots')}>
                <UserPlus size={16} />
                Add Slots
              </button>
            </div>
          ) : (
            <div className="list-card">
              {filteredSlots.map((slot) => {
                const mem = memberMap.get(slot.memberId);
                const st = getSlotMonthState(group, slot, selectedMonth);
                const multiCount = memberSlotCounts.get(slot.memberId) ?? 1;

                const sendReminder = () => {
                  const memberPending = getMemberPendingSummary(allGroups, slot.memberId);
                  if (memberPending.totalGroupsEnrolled > 1 || memberPending.pendingItemsCount > 1) {
                    const msg = composeCombinedMemberReminderMessage({
                      memberName: mem?.name ?? 'Member',
                      totalDue: Math.max(memberPending.totalDue, st.remaining),
                      organizerName,
                      organizerUpi,
                    });
                    openWhatsApp(mem?.phone ?? '', msg);
                    return;
                  }

                  const msg = composeReminderMessage({
                    memberName: mem?.name ?? 'Member',
                    groupName: group.name,
                    slotNumber: slot.slotNumber,
                    month: selectedMonth,
                    monthLabel: summary.monthLabel,
                    due: st.due,
                    paid: st.paid,
                    remaining: st.remaining,
                    isPostLiftRate: st.isPostLiftRate,
                    dueDay: group.dueDay,
                    organizerName,
                    organizerUpi,
                  });
                  openWhatsApp(mem?.phone ?? '', msg);
                };

                return (
                  <div key={slot.id} className="list-row">
                    <div className="row-main">
                      <p className="row-title">
                        <span>{mem?.name ?? 'Unknown'}</span>
                        <span className="badge badge-upcoming">#{slot.slotNumber}</span>
                        {multiCount > 1 && (
                          <span className="badge badge-brand">{multiCount} slots</span>
                        )}
                      </p>
                      <p className="row-meta num">
                        Due {formatINR(st.due)}
                        {st.isPostLiftRate ? ` (Lifted M${slot.liftMonth} • +${formatINR(group.postLiftExtra)})` : ''}
                        {slot.liftMonth === selectedMonth ? ' • Lifted this month' : ''}
                        {st.paid > 0 && st.remaining > 0 ? ` • Paid ${formatINR(st.paid)}` : ''}
                      </p>
                    </div>

                    <div className="row-right">
                      <span className={`badge badge-${st.status} num`}>
                        {st.status === 'paid'
                          ? `Paid ${formatINR(st.paid)}`
                          : st.status === 'partial'
                          ? `${formatINR(st.remaining)} left`
                          : formatINR(st.due)}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {st.remaining > 0 && (
                          <button
                            type="button"
                            className="btn btn-whatsapp btn-sm"
                            aria-label={`Send WhatsApp reminder to ${mem?.name}`}
                            onClick={sendReminder}
                          >
                            <MessageCircle size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`btn btn-sm ${st.status === 'paid' ? 'btn-secondary' : 'btn-primary'}`}
                          onClick={() => onOpenCollect(slot.id, selectedMonth)}
                        >
                          {st.status === 'paid' ? 'View' : 'Pay'}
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

      {/* TAB 2: LIFT / PAYOUT */}
      {activeTab === 'lift' && (
        <form onSubmit={handleSaveLift} className="card list-stack" style={{ gap: 13 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Award size={22} color="var(--brand-gold)" />
            <div>
              <p className="row-title">Month {selectedMonth} Chit Lift & Payout</p>
              <p className="row-meta num">
                Fixed Chart Payout: <strong>{formatINR(summary.payoutAmount)}</strong>
              </p>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="lift-slot">
              Who lifted in Month {selectedMonth}?
            </label>
            <select
              id="lift-slot"
              className="field-select"
              value={liftSlotId}
              onChange={(e) => setLiftSlotId(e.target.value)}
            >
              <option value="">— Not assigned yet —</option>
              {eligibleLiftSlots.map((slot) => {
                const mem = memberMap.get(slot.memberId);
                return (
                  <option key={slot.id} value={slot.id}>
                    Slot #{slot.slotNumber} — {mem?.name ?? 'Unknown'}
                  </option>
                );
              })}
            </select>
            <p className="helper-text">
              Next-month rule: the lifted member pays {formatINR(group.baseInstallment)} in Month{' '}
              {selectedMonth}, then {formatINR(group.baseInstallment + group.postLiftExtra)}/mo from
              Month {Math.min(group.durationMonths, selectedMonth + 1)} onwards.
            </p>
          </div>

          {liftSlotId && (
            <>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 12,
                  borderRadius: 12,
                  background: payoutDisbursed ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={payoutDisbursed}
                  onChange={(e) => setPayoutDisbursed(e.target.checked)}
                  style={{ width: 19, height: 19, accentColor: 'var(--brand-primary)' }}
                />
                Payout of {formatINR(summary.payoutAmount)} disbursed to member
              </label>

              {payoutDisbursed && (
                <div className="field-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="payout-date">
                      Disbursed Date
                    </label>
                    <input
                      id="payout-date"
                      type="date"
                      className="field-input"
                      value={payoutDate}
                      onChange={(e) => setPayoutDate(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="payout-mode">
                      Mode
                    </label>
                    <select
                      id="payout-mode"
                      className="field-select"
                      value={payoutMode}
                      onChange={(e) => setPayoutMode(e.target.value as PaymentMode)}
                    >
                      <option value="Bank">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="surety-note">
                  Surety / PDC / Pro-Note Record
                </label>
                <input
                  id="surety-note"
                  className="field-input"
                  value={suretyNote}
                  onChange={(e) => setSuretyNote(e.target.value)}
                  placeholder="e.g., Signed SBI Cheque #10293, Pro-note, Guarantor..."
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
              <CheckCircle2 size={17} />
              Save Lift
            </button>
            {liftSlotId && (
              <button
                type="button"
                className="btn btn-whatsapp"
                onClick={handleSendLiftWhatsApp}
              >
                <MessageCircle size={17} />
                Notify
              </button>
            )}
          </div>
        </form>
      )}

      {/* TAB 3: FULL 20-MONTH SCHEDULE */}
      {activeTab === 'schedule' && (
        <div className="list-stack" style={{ gap: 10 }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mo</th>
                  <th>Payout</th>
                  <th>Lifted By</th>
                  <th>Collected</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: group.durationMonths }, (_, i) => i + 1).map((m) => {
                  const s = getGroupMonthSummary(group, m);
                  const lifterName = s.liftedSlot
                    ? `${memberMap.get(s.liftedSlot.memberId)?.name ?? 'Member'} (#${s.liftedSlot.slotNumber})`
                    : '—';
                  return (
                    <tr
                      key={m}
                      className={`clickable-row ${m === selectedMonth ? 'highlight-row' : ''}`}
                      onClick={() => {
                        selectMonth(m);
                        setActiveTab('collect');
                      }}
                    >
                      <td className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        M{m}
                        <div style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--ink-muted)' }}>
                          {s.monthLabel}
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {formatINR(getMonthPayout(group, m))}
                      </td>
                      <td style={{ fontSize: 12.5 }}>
                        {lifterName}
                        {s.liftedSlot?.payoutDisbursed && (
                          <div style={{ fontSize: 10.5, color: 'var(--status-paid)', fontWeight: 600 }}>
                            Disbursed
                          </div>
                        )}
                      </td>
                      <td className="num">
                        <strong>{formatINR(s.actualCollected)}</strong>
                        <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                          of {formatINR(s.expectedCollection)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="btn btn-whatsapp btn-full"
            onClick={() => openWhatsApp('', composeChitPlanExplanationMessage(group))}
          >
            <MessageCircle size={16} />
            Share Plan & Process on WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-outline btn-full"
            onClick={() => {
              exportGroupCsv(group, members);
              onShowToast('Downloaded CSV spreadsheet');
            }}
          >
            <Download size={16} />
            Export Group Ledger (CSV / Excel)
          </button>
        </div>
      )}

      {/* TAB 4: SLOTS MANAGEMENT */}
      {activeTab === 'slots' && (
        <div className="list-stack" style={{ gap: 12 }}>
          <div className="card list-stack" style={{ gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <p className="row-title">Assign Slots ({group.slots.length}/{group.durationMonths})</p>
              <button
                type="button"
                className="section-action"
                onClick={() => setShowQuickMember((v) => !v)}
              >
                <UserPlus size={14} />
                {showQuickMember ? 'Cancel' : 'New Member'}
              </button>
            </div>

            {showQuickMember && (
              <form
                onSubmit={handleQuickAddMember}
                className="card"
                style={{ background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', gap: 8, padding: 12 }}
              >
                <input
                  className="field-input"
                  placeholder="Member full name"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  required
                />
                <input
                  className="field-input"
                  type="tel"
                  placeholder="WhatsApp mobile (10 digits)"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  Save & Select Member
                </button>
              </form>
            )}

            <div className="field-row-2" style={{ gridTemplateColumns: '2fr 1fr' }}>
              <select
                className="field-select"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
              >
                {members.length === 0 ? (
                  <option value="">Add a member first</option>
                ) : (
                  members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))
                )}
              </select>
              <input
                type="number"
                min={1}
                max={Math.max(1, group.durationMonths - group.slots.length)}
                className="field-input num"
                value={slotCountToAdd}
                onChange={(e) => setSlotCountToAdd(Number(e.target.value))}
                aria-label="Number of slots"
              />
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={!selectedMemberId || group.slots.length >= group.durationMonths}
              onClick={handleAddSlots}
            >
              <Plus size={17} />
              Add {slotCountToAdd} Slot{slotCountToAdd > 1 ? 's' : ''} (Multi-slot Supported)
            </button>
          </div>

          {group.slots.length > 0 && (
            <div className="list-card">
              {group.slots.map((slot) => {
                const mem = memberMap.get(slot.memberId);
                return (
                  <div key={slot.id} className="list-row">
                    <div className="row-main">
                      <p className="row-title">
                        <span className="badge badge-brand">#{slot.slotNumber}</span>
                        {mem?.name ?? 'Unknown'}
                      </p>
                      <p className="row-meta">
                        {slot.liftMonth ? `Lifted Month ${slot.liftMonth}` : 'Not lifted yet'}
                        {mem?.phone ? ` • ${mem.phone}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      aria-label={`Remove slot ${slot.slotNumber}`}
                      onClick={() => handleRemoveSlot(slot.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group Status & Delete */}
          <div className="card" style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={() => {
                const nextStatus = group.status === 'active' ? 'completed' : 'active';
                onUpdateGroup({ ...group, status: nextStatus });
                onShowToast(`Marked group as ${nextStatus}`);
              }}
            >
              {group.status === 'active' ? 'Mark Completed' : 'Reopen Active'}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (window.confirm(`Delete "${group.name}" and all its records?`)) {
                  onDeleteGroup(group.id);
                }
              }}
            >
              <Trash2 size={16} />
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
