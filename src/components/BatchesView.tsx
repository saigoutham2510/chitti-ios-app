import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Layers,
  Plus,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppData, Member } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCalendarMonthLabel,
  getChitLifetimeSummary,
  getChitMonthState,
  getCurrentYearMonth,
  getRealtimeCurrentMonth,
} from '../utils/chitMath';
import { formatUnits, getChitLakhUnits } from '../utils/smartBatch';
import type { BatchPrefillTemplate } from './AddChitSheet';
import { SmartBatchSection } from './SmartBatchSection';

interface BatchesViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onQuickPayFull: (chitId: string, month: number) => void;
  onStartNewBatch: (template?: BatchPrefillTemplate | null, mode?: 'single' | 'batch') => void;
}

type BatchesTabMode = 'by_amount' | 'smart_cross';
type ClubSlotFilter = 'all' | 'not_lifted' | 'pending' | 'lifted';

interface AmountClubSlot {
  chit: AppData['chits'][number];
  member?: Member;
  startLabel: string;
  liveCurrentMonth: number;
  dueThisMonth: number;
  isLate: boolean;
  isLifted: boolean;
}

interface AmountClub {
  key: string;
  chitValue: number;
  durationMonths: number;
  isFixed: boolean;
  amountLabel: string;
  clubTitle: string;
  unitsPerSlot: number;
  totalUnits: number;
  oldestStartLabel: string;
  newestStartLabel: string;
  dateSpanLabel: string;
  template: BatchPrefillTemplate;
  slots: AmountClubSlot[];
  paidCount: number;
  pendingCount: number;
  liftedCount: number;
  notLiftedCount: number;
  pendingTotal: number;
  monthlyBaseCollection: number;
}

function buildQuickTemplateForAmount(chitValue: number, isFixed: boolean): BatchPrefillTemplate {
  const startMonth = getCurrentYearMonth();
  const durationMonths = isFixed ? 25 : 20;
  const baseInstallment = isFixed ? 15750 : Math.round(chitValue / durationMonths);
  const postLiftExtra = isFixed ? 0 : Math.round(chitValue * 0.01);
  return {
    chitValue,
    durationMonths,
    baseInstallment,
    postLiftExtra,
    month1Payout: Math.round(chitValue * 0.95),
    monthlyIncrement: Math.round(chitValue * 0.01),
    startMonth,
    currentMonth: 1,
    dueDay: 10,
  };
}

export const BatchesView: React.FC<BatchesViewProps> = ({
  data,
  onOpenPerson,
  onQuickPayFull,
  onStartNewBatch,
}) => {
  const [tabMode, setTabMode] = useState<BatchesTabMode>('by_amount');
  const [query, setQuery] = useState('');
  const [selectedAmountKey, setSelectedAmountKey] = useState<string>('all');
  const [slotFilter, setSlotFilter] = useState<ClubSlotFilter>('all');
  const [expandedClubKey, setExpandedClubKey] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);

  // Club active chits strictly by Chit Amount (any start date).
  // Inside each Amount Club, order slots from oldest start date -> newest start date.
  const amountClubs = useMemo<AmountClub[]>(() => {
    const clubMap = new Map<string, AmountClub>();

    for (const c of data.chits) {
      if (c.status !== 'active') continue;

      const isFixed = c.durationMonths === 25 && (c.postLiftExtra <= 0 || c.chitValue === 300000);
      const clubKey = `${c.chitValue}|${isFixed ? 'fixed' : 'reg'}`;
      let club = clubMap.get(clubKey);

      if (!club) {
        const valTag = formatCompactINR(c.chitValue);
        const amountLabel = isFixed ? `${valTag} Fixed` : valTag;
        const clubTitle = isFixed ? `${valTag} Fixed (25m) Club` : `${valTag} Club`;
        const unitsPerSlot = getChitLakhUnits(c.chitValue);
        club = {
          key: clubKey,
          chitValue: c.chitValue,
          durationMonths: isFixed ? 25 : 20,
          isFixed,
          amountLabel,
          clubTitle,
          unitsPerSlot,
          totalUnits: 0,
          oldestStartLabel: '',
          newestStartLabel: '',
          dateSpanLabel: '',
          template: buildQuickTemplateForAmount(c.chitValue, isFixed),
          slots: [],
          paidCount: 0,
          pendingCount: 0,
          liftedCount: 0,
          notLiftedCount: 0,
          pendingTotal: 0,
          monthlyBaseCollection: 0,
        };
        clubMap.set(clubKey, club);
      }

      const life = getChitLifetimeSummary(c);
      const curSt = getChitMonthState(c, c.currentMonth);
      const isLifted = Boolean(c.liftMonth !== null || c.payoutDisbursed);
      club.slots.push({
        chit: c,
        member: memberMap.get(c.memberId),
        startLabel: getCalendarMonthLabel(c.startMonth, 1),
        liveCurrentMonth: getRealtimeCurrentMonth(c.startMonth, c.durationMonths),
        dueThisMonth: life.overdueTillCurrent,
        isLate: curSt.isLate,
        isLifted,
      });
    }

    const clubs = Array.from(clubMap.values()).map((club) => {
      // Strictly oldest start date -> newest start date (tie-break alphabetically by member name)
      club.slots.sort((a, b) => {
        const byStart = a.chit.startMonth.localeCompare(b.chit.startMonth);
        if (byStart !== 0) return byStart;
        return (a.member?.name ?? '').localeCompare(b.member?.name ?? '');
      });

      const oldestStartLabel = club.slots[0]?.startLabel ?? '';
      const newestStartLabel = club.slots[club.slots.length - 1]?.startLabel ?? '';
      const dateSpanLabel =
        oldestStartLabel && newestStartLabel
          ? oldestStartLabel === newestStartLabel
            ? `Started ${oldestStartLabel}`
            : `${oldestStartLabel} → ${newestStartLabel}`
          : '';

      const paidCount = club.slots.filter((s) => s.dueThisMonth <= 0).length;
      const liftedCount = club.slots.filter((s) => s.isLifted).length;
      const pendingTotal = club.slots.reduce((acc, s) => acc + s.dueThisMonth, 0);
      const monthlyBaseCollection = club.slots.reduce((acc, s) => acc + s.chit.baseInstallment, 0);
      const totalUnits = Math.round(club.slots.length * club.unitsPerSlot * 100) / 100;

      return {
        ...club,
        totalUnits,
        oldestStartLabel,
        newestStartLabel,
        dateSpanLabel,
        paidCount,
        pendingCount: club.slots.length - paidCount,
        liftedCount,
        notLiftedCount: club.slots.length - liftedCount,
        pendingTotal,
        monthlyBaseCollection,
      };
    });

    // Sort clubs largest chit amount first (₹15L -> ₹10L -> ₹5L -> ₹3L Fixed -> ₹2L -> ₹1L)
    return clubs.sort(
      (a, b) => b.chitValue - a.chitValue || Number(a.isFixed) - Number(b.isFixed)
    );
  }, [data.chits, memberMap]);

  const q = query.trim().toLowerCase();
  const visibleClubs = amountClubs.filter((club) => {
    if (selectedAmountKey !== 'all' && club.key !== selectedAmountKey) return false;
    if (!q) return true;
    return (
      club.amountLabel.toLowerCase().includes(q) ||
      club.clubTitle.toLowerCase().includes(q) ||
      club.slots.some(
        (s) =>
          s.startLabel.toLowerCase().includes(q) ||
          s.chit.startMonth.toLowerCase().includes(q) ||
          (s.member?.name.toLowerCase().includes(q) ?? false)
      )
    );
  });

  return (
    <div className="list-stack" style={{ gap: 12 }}>
      {/* Header + Start New Batch Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h1 className="section-title" style={{ fontSize: 19, margin: 0 }}>
            Batches &amp; Clubs
          </h1>
          <p className="helper-text" style={{ marginTop: 2 }}>
            Clubbed by chit amount (any start date) • ordered oldest to newest
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ minHeight: 36, padding: '0 11px', flexShrink: 0 }}
          onClick={() => onStartNewBatch(null, 'batch')}
        >
          <Plus size={15} />
          New Batch
        </button>
      </div>

      {/* Mode Switcher: Clubbed by Amount (default) vs Smart Cross-Match (20u) */}
      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${tabMode === 'by_amount' ? 'active' : ''}`}
          onClick={() => setTabMode('by_amount')}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
        >
          <Layers size={13} />
          By Amount ({amountClubs.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${tabMode === 'smart_cross' ? 'active' : ''}`}
          onClick={() => setTabMode('smart_cross')}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
        >
          <Sparkles size={13} />
          Smart Cross-Match (20u)
        </button>
      </div>

      {/* Search Bar */}
      <div className="search-box">
        <Search size={15} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search person, amount (e.g. 10L, 1L), or start month..."
          style={{ paddingRight: query ? 36 : 14 }}
        />
        {query && (
          <button
            type="button"
            className="person-ac-clear"
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {tabMode === 'smart_cross' ? (
        <SmartBatchSection
          data={data}
          searchQuery={query}
          onOpenPerson={onOpenPerson}
          onQuickPayFull={onQuickPayFull}
        />
      ) : (
        <>
          {/* Quick Add People by Chit Amount */}
          <div
            className="card list-stack"
            style={{
              gap: 8,
              padding: '10px 12px',
              background: 'var(--bg-subtle)',
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)' }}>
              Quick Add People by Chit Amount:
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { label: '₹1L', val: 100000, fixed: false },
                { label: '₹2L', val: 200000, fixed: false },
                { label: '₹3L Fixed', val: 300000, fixed: true },
                { label: '₹5L', val: 500000, fixed: false },
                { label: '₹10L', val: 1000000, fixed: false },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="btn btn-outline btn-sm num"
                  style={{
                    minHeight: 30,
                    padding: '0 10px',
                    fontSize: 12,
                    background: 'var(--bg-surface)',
                  }}
                  onClick={() =>
                    onStartNewBatch(buildQuickTemplateForAmount(preset.val, preset.fixed), 'batch')
                  }
                >
                  <Plus size={12} />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Amount Filter Pills */}
          {amountClubs.length > 1 && (
            <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 2 }}>
              <button
                type="button"
                className={`btn btn-sm ${selectedAmountKey === 'all' ? 'btn-primary' : 'btn-outline'}`}
                style={{ minHeight: 29, padding: '0 10px', fontSize: 11.8, whiteSpace: 'nowrap' }}
                onClick={() => setSelectedAmountKey('all')}
              >
                All Amounts
              </button>
              {amountClubs.map((club) => (
                <button
                  key={club.key}
                  type="button"
                  className={`btn btn-sm num ${selectedAmountKey === club.key ? 'btn-primary' : 'btn-outline'}`}
                  style={{ minHeight: 29, padding: '0 10px', fontSize: 11.8, whiteSpace: 'nowrap' }}
                  onClick={() => setSelectedAmountKey(club.key)}
                >
                  {club.amountLabel} ({club.slots.length})
                </button>
              ))}
            </div>
          )}

          {/* Amount Club Cards (One Club Card per Amount, members ordered oldest -> newest start date) */}
          {visibleClubs.length === 0 ? (
            <div className="empty-state">
              <Layers size={28} color="var(--brand-primary-text)" />
              <h3>No active amount clubs yet</h3>
              <p>
                Tap any quick-add chip above (like <strong>+ ₹10L</strong> or <strong>+ ₹1L</strong>) or tap{' '}
                <strong>New Batch</strong> to add people into an amount club.
              </p>
            </div>
          ) : (
            <div className="list-stack" style={{ gap: 12 }}>
              {visibleClubs.map((club) => {
                const isExpanded =
                  expandedClubKey === club.key ||
                  (expandedClubKey === null && visibleClubs.length <= 3);

                const visibleSlots = club.slots.filter((s) => {
                  if (slotFilter === 'not_lifted' && s.isLifted) return false;
                  if (slotFilter === 'lifted' && !s.isLifted) return false;
                  if (slotFilter === 'pending' && s.dueThisMonth <= 0) return false;
                  if (!q) return true;
                  return (
                    club.amountLabel.toLowerCase().includes(q) ||
                    club.clubTitle.toLowerCase().includes(q) ||
                    s.startLabel.toLowerCase().includes(q) ||
                    s.chit.startMonth.toLowerCase().includes(q) ||
                    (s.member?.name.toLowerCase().includes(q) ?? false)
                  );
                });

                return (
                  <div key={club.key} className="card list-stack" style={{ gap: 10, padding: 14 }}>
                    {/* Club Header (Amount Title + Date Range + Add / Add Multiple) */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <button
                        type="button"
                        style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                        onClick={() =>
                          setExpandedClubKey((cur) => (cur === club.key ? '__none__' : club.key))
                        }
                      >
                        <p
                          className="row-title num"
                          style={{
                            fontSize: 15.8,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span>{club.clubTitle}</span>
                          <span className="badge badge-brand" style={{ fontSize: 10.5 }}>
                            {club.slots.length} {club.slots.length === 1 ? 'slot' : 'slots'}
                            {!club.isFixed ? ` • ${formatUnits(club.totalUnits)}u` : ''}
                          </span>
                        </p>
                        <p className="row-meta num" style={{ marginTop: 3 }}>
                          {club.dateSpanLabel ? `${club.dateSpanLabel} • ` : ''}
                          {formatINR(club.monthlyBaseCollection)}/mo base
                        </p>
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minHeight: 30, padding: '0 9px', fontSize: 11.5 }}
                          title={`Add person to ${club.clubTitle}`}
                          onClick={() => onStartNewBatch(club.template, 'single')}
                        >
                          <UserPlus size={13} />
                          Add
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ minHeight: 30, padding: '0 8px', fontSize: 11.5 }}
                          title={`Add multiple people to ${club.clubTitle}`}
                          onClick={() => onStartNewBatch(club.template, 'batch')}
                        >
                          <Users size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          aria-label={isExpanded ? 'Collapse club' : 'Expand club'}
                          onClick={() =>
                            setExpandedClubKey((cur) => (cur === club.key ? '__none__' : club.key))
                          }
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                      </div>
                    </div>

                    {/* Club Stats Strip */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 6,
                        background: 'var(--bg-subtle)',
                        borderRadius: 10,
                        padding: '8px 10px',
                      }}
                    >
                      <div>
                        <p className="kpi-label" style={{ fontSize: 10.5 }}>Paid</p>
                        <p className="num" style={{ fontSize: 13.5, fontWeight: 800, margin: 0, color: 'var(--status-paid)' }}>
                          {club.paidCount}/{club.slots.length}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label" style={{ fontSize: 10.5 }}>Not Lifted</p>
                        <p className="num" style={{ fontSize: 13.5, fontWeight: 800, margin: 0, color: 'var(--brand-primary-text)' }}>
                          {club.notLiftedCount} left
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label" style={{ fontSize: 10.5 }}>Pending</p>
                        <p
                          className="num"
                          style={{
                            fontSize: 13.5,
                            fontWeight: 800,
                            margin: 0,
                            color: club.pendingTotal > 0 ? 'var(--status-pending)' : 'var(--status-paid)',
                          }}
                        >
                          {club.pendingTotal > 0 ? formatCompactINR(club.pendingTotal) : 'Clear ✓'}
                        </p>
                      </div>
                    </div>

                    {isExpanded && (
                      <>
                        {/* Slot Filters + Sort Indicator */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {(
                              [
                                ['all', `All (${club.slots.length})`],
                                ['not_lifted', `Not Lifted (${club.notLiftedCount})`],
                                ['pending', `Pending (${club.pendingCount})`],
                                ['lifted', `Lifted (${club.liftedCount})`],
                              ] as Array<[ClubSlotFilter, string]>
                            ).map(([k, lbl]) => (
                              <button
                                key={k}
                                type="button"
                                className={`btn btn-sm ${slotFilter === k ? 'btn-primary' : 'btn-outline'}`}
                                style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                                onClick={() => setSlotFilter(k)}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 10.8,
                              fontWeight: 600,
                              color: 'var(--ink-tertiary)',
                            }}
                          >
                            <Calendar size={11} />
                            Oldest → Newest
                          </span>
                        </div>

                        {visibleSlots.length === 0 ? (
                          <p className="helper-text" style={{ margin: 0, textAlign: 'center', padding: '6px 0' }}>
                            No people match this filter.
                          </p>
                        ) : (
                          <div className="list-stack" style={{ gap: 6 }}>
                            {visibleSlots.map((slot) => {
                              const c = slot.chit;
                              const mem = slot.member;
                              const liftLabel = c.payoutDisbursed
                                ? `Paid Out M${c.liftMonth ?? '?'}`
                                : c.liftMonth !== null
                                ? `Lifted M${c.liftMonth}`
                                : 'Not Lifted';
                              return (
                                <div
                                  key={c.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                    padding: '8px 10px',
                                    borderRadius: 10,
                                    background: 'var(--bg-subtle)',
                                  }}
                                >
                                  <button
                                    type="button"
                                    style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                                    onClick={() => onOpenPerson(c.memberId)}
                                  >
                                    <p
                                      className="row-title"
                                      style={{
                                        fontSize: 13.8,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <span>{mem?.name ?? 'Member'}</span>
                                      <span
                                        className={`badge ${slot.isLifted ? 'badge-gold' : 'badge-brand'}`}
                                        style={{ fontSize: 10, padding: '1px 6px' }}
                                      >
                                        {liftLabel}
                                      </span>
                                    </p>
                                    <p className="row-meta num" style={{ fontSize: 11.5, marginTop: 2 }}>
                                      <strong style={{ color: 'var(--ink-secondary)' }}>
                                        {slot.startLabel}
                                      </strong>{' '}
                                      (M{slot.liveCurrentMonth}/{c.durationMonths})
                                      {c.label ? ` • ${c.label}` : ''} •{' '}
                                      {slot.dueThisMonth > 0
                                        ? `${formatINR(slot.dueThisMonth)} due${slot.isLate ? ' (Late)' : ''}`
                                        : 'Paid ✓'}
                                    </p>
                                  </button>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                                    {slot.dueThisMonth > 0 ? (
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        style={{ minHeight: 28, padding: '0 9px', fontSize: 11.5 }}
                                        onClick={() => onQuickPayFull(c.id, c.currentMonth)}
                                      >
                                        <Check size={12} />
                                        Paid
                                      </button>
                                    ) : (
                                      <span className="badge badge-paid" style={{ fontSize: 10.5 }}>
                                        Paid ✓
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28 }}
                                      aria-label={`Open ${mem?.name ?? 'member'}`}
                                      onClick={() => onOpenPerson(c.memberId)}
                                    >
                                      <ChevronRight size={14} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
