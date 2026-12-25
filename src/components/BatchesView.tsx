import React, { useMemo, useState } from 'react';
import {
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

interface AmountStartClub {
  key: string;
  chitValue: number;
  durationMonths: number;
  isFixed: boolean;
  startMonth: string;
  startLabel: string;
  currentMonth: number;
  amountTitle: string;
  unitsPerSlot: number;
  totalUnits: number;
  targetSlots: number;
  template: BatchPrefillTemplate;
  slots: Array<{
    chit: AppData['chits'][number];
    member?: Member;
    dueThisMonth: number;
    isLate: boolean;
    isLifted: boolean;
  }>;
  paidCount: number;
  pendingCount: number;
  liftedCount: number;
  notLiftedCount: number;
  pendingTotal: number;
  monthlyBaseCollection: number;
}

interface AmountBucket {
  bucketKey: string;
  chitValue: number;
  isFixed: boolean;
  amountLabel: string;
  totalSlots: number;
  totalUnits: number;
  totalNotLifted: number;
  totalPending: number;
  clubs: AmountStartClub[];
  quickTemplate: BatchPrefillTemplate;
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
  const [selectedStartMonth, setSelectedStartMonth] = useState<string>('all');
  const [slotFilter, setSlotFilter] = useState<ClubSlotFilter>('all');
  const [expandedClubKey, setExpandedClubKey] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);

  // Club all active chits by Amount + Start Month (unfiltered so Amount pills stay stable)
  const allAmountBuckets = useMemo<AmountBucket[]>(() => {
    const clubMap = new Map<string, AmountStartClub>();

    for (const c of data.chits) {
      if (c.status !== 'active') continue;

      const isFixed = c.durationMonths === 25 && (c.postLiftExtra <= 0 || c.chitValue === 300000);
      const clubKey = `${c.chitValue}|${isFixed ? 'fixed' : c.durationMonths}|${c.startMonth}`;
      let club = clubMap.get(clubKey);

      if (!club) {
        const startLabel = getCalendarMonthLabel(c.startMonth, 1);
        const valTag = formatCompactINR(c.chitValue);
        const amountTitle = isFixed ? `${valTag} Fixed (25m)` : `${valTag} Club`;
        const unitsPerSlot = getChitLakhUnits(c.chitValue);
        club = {
          key: clubKey,
          chitValue: c.chitValue,
          durationMonths: c.durationMonths,
          isFixed,
          startMonth: c.startMonth,
          startLabel,
          currentMonth: getRealtimeCurrentMonth(c.startMonth, c.durationMonths),
          amountTitle,
          unitsPerSlot,
          totalUnits: 0,
          targetSlots: isFixed ? 25 : 20,
          template: {
            chitValue: c.chitValue,
            durationMonths: c.durationMonths,
            baseInstallment: c.baseInstallment,
            postLiftExtra: c.postLiftExtra,
            month1Payout: c.month1Payout,
            monthlyIncrement: c.monthlyIncrement,
            startMonth: c.startMonth,
            currentMonth: c.currentMonth,
            dueDay: c.dueDay,
          },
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
        dueThisMonth: life.overdueTillCurrent,
        isLate: curSt.isLate,
        isLifted,
      });
    }

    // Finalize each club stats
    const clubs = Array.from(clubMap.values()).map((club) => {
      club.slots.sort((a, b) => {
        if (b.dueThisMonth !== a.dueThisMonth) return b.dueThisMonth - a.dueThisMonth;
        return (a.member?.name ?? '').localeCompare(b.member?.name ?? '');
      });
      const paidCount = club.slots.filter((s) => s.dueThisMonth <= 0).length;
      const liftedCount = club.slots.filter((s) => s.isLifted).length;
      const pendingTotal = club.slots.reduce((acc, s) => acc + s.dueThisMonth, 0);
      const monthlyBaseCollection = club.slots.reduce((acc, s) => acc + s.chit.baseInstallment, 0);
      const totalUnits = Math.round(club.slots.length * club.unitsPerSlot * 100) / 100;
      return {
        ...club,
        totalUnits,
        paidCount,
        pendingCount: club.slots.length - paidCount,
        liftedCount,
        notLiftedCount: club.slots.length - liftedCount,
        pendingTotal,
        monthlyBaseCollection,
      };
    });

    // Group clubs into top-level Amount Buckets (₹10L, ₹5L, ₹3L Fixed, ₹2L, ₹1L...)
    const bucketMap = new Map<string, AmountBucket>();
    for (const club of clubs) {
      const bucketKey = `${club.chitValue}|${club.isFixed ? 'fixed' : 'reg'}`;
      let bucket = bucketMap.get(bucketKey);
      if (!bucket) {
        const valTag = formatCompactINR(club.chitValue);
        bucket = {
          bucketKey,
          chitValue: club.chitValue,
          isFixed: club.isFixed,
          amountLabel: club.isFixed ? `${valTag} Fixed` : valTag,
          totalSlots: 0,
          totalUnits: 0,
          totalNotLifted: 0,
          totalPending: 0,
          clubs: [],
          quickTemplate: club.template,
        };
        bucketMap.set(bucketKey, bucket);
      }
      bucket.clubs.push(club);
      bucket.totalSlots += club.slots.length;
      bucket.totalUnits = Math.round((bucket.totalUnits + club.totalUnits) * 100) / 100;
      bucket.totalNotLifted += club.notLiftedCount;
      bucket.totalPending += club.pendingTotal;
    }

    const result = Array.from(bucketMap.values());
    for (const b of result) {
      b.clubs.sort((a, c) => a.startMonth.localeCompare(c.startMonth));
      if (b.clubs.length > 0) b.quickTemplate = b.clubs[b.clubs.length - 1].template;
    }
    // Sort largest amount first (₹15L -> ₹10L -> ₹5L -> ₹3L Fixed -> ₹2L -> ₹1L)
    return result.sort(
      (a, b) => b.chitValue - a.chitValue || Number(a.isFixed) - Number(b.isFixed)
    );
  }, [data.chits, memberMap]);

  // Only show Start Dates that actually exist for the currently selected Amount (oldest -> newest)
  const availableStartMonths = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bucket of allAmountBuckets) {
      if (selectedAmountKey !== 'all' && bucket.bucketKey !== selectedAmountKey) continue;
      for (const club of bucket.clubs) {
        if (!club.startMonth) continue;
        counts.set(club.startMonth, (counts.get(club.startMonth) ?? 0) + club.slots.length);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([ym, count]) => ({ ym, count }));
  }, [allAmountBuckets, selectedAmountKey]);

  const effectiveStartMonth =
    selectedStartMonth !== 'all' && availableStartMonths.some((m) => m.ym === selectedStartMonth)
      ? selectedStartMonth
      : 'all';

  const handleSelectAmount = (nextKey: string) => {
    setSelectedAmountKey(nextKey);
    if (selectedStartMonth !== 'all') {
      const stillValid =
        nextKey === 'all' ||
        allAmountBuckets.some(
          (b) =>
            b.bucketKey === nextKey &&
            b.clubs.some((c) => c.startMonth === selectedStartMonth)
        );
      if (!stillValid) setSelectedStartMonth('all');
    }
  };

  const q = query.trim().toLowerCase();
  const visibleBuckets = useMemo(() => {
    const out: AmountBucket[] = [];
    for (const b of allAmountBuckets) {
      if (selectedAmountKey !== 'all' && b.bucketKey !== selectedAmountKey) continue;
      const matchingClubs = b.clubs.filter((c) => {
        if (effectiveStartMonth !== 'all' && c.startMonth !== effectiveStartMonth) return false;
        if (!q) return true;
        return (
          b.amountLabel.toLowerCase().includes(q) ||
          c.startLabel.toLowerCase().includes(q) ||
          c.slots.some((s) => s.member?.name.toLowerCase().includes(q))
        );
      });
      if (matchingClubs.length === 0) continue;
      const totalSlots = matchingClubs.reduce((acc, c) => acc + c.slots.length, 0);
      const totalUnits =
        Math.round(matchingClubs.reduce((acc, c) => acc + c.totalUnits, 0) * 100) / 100;
      const totalNotLifted = matchingClubs.reduce((acc, c) => acc + c.notLiftedCount, 0);
      const totalPending = matchingClubs.reduce((acc, c) => acc + c.pendingTotal, 0);
      out.push({
        ...b,
        clubs: matchingClubs,
        totalSlots,
        totalUnits,
        totalNotLifted,
        totalPending,
      });
    }
    return out;
  }, [allAmountBuckets, selectedAmountKey, effectiveStartMonth, q]);

  const totalClubsCount = visibleBuckets.reduce((acc, b) => acc + b.clubs.length, 0);

  return (
    <div className="list-stack" style={{ gap: 12 }}>
      {/* Header + Start New Batch Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h1 className="section-title" style={{ fontSize: 19, margin: 0 }}>
            Batches &amp; Clubs
          </h1>
          <p className="helper-text" style={{ marginTop: 2 }}>
            Clubbed by chit amount &amp; start month (oldest → newest)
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
          By Amount ({allAmountBuckets.length})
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
          placeholder="Search person, amount (e.g. 10L, 1L), or month..."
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
          {/* Quick Start Amount Clubs (Add 10L / 5L / 3L Fixed / 2L / 1L people in 1 tap) */}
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

          {/* Filter Pills: Amount Club + Available Start Dates for selected amount */}
          {(allAmountBuckets.length > 1 || availableStartMonths.length > 1) && (
            <div className="list-stack" style={{ gap: 7 }}>
              {allAmountBuckets.length > 1 && (
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${selectedAmountKey === 'all' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ minHeight: 29, padding: '0 10px', fontSize: 11.8, whiteSpace: 'nowrap' }}
                    onClick={() => handleSelectAmount('all')}
                  >
                    All Amounts
                  </button>
                  {allAmountBuckets.map((b) => (
                    <button
                      key={b.bucketKey}
                      type="button"
                      className={`btn btn-sm num ${selectedAmountKey === b.bucketKey ? 'btn-primary' : 'btn-outline'}`}
                      style={{ minHeight: 29, padding: '0 10px', fontSize: 11.8, whiteSpace: 'nowrap' }}
                      onClick={() => handleSelectAmount(b.bucketKey)}
                    >
                      {b.amountLabel} ({b.totalSlots})
                    </button>
                  ))}
                </div>
              )}

              {availableStartMonths.length > 1 && (
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${effectiveStartMonth === 'all' ? 'btn-secondary' : 'btn-outline'}`}
                    style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                    onClick={() => setSelectedStartMonth('all')}
                  >
                    All Start Dates
                  </button>
                  {availableStartMonths.map(({ ym, count }) => (
                    <button
                      key={ym}
                      type="button"
                      className={`btn btn-sm num ${effectiveStartMonth === ym ? 'btn-secondary' : 'btn-outline'}`}
                      style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                      onClick={() => setSelectedStartMonth(ym)}
                    >
                      {getCalendarMonthLabel(ym, 1)} ({count})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Amount Club Sections */}
          {visibleBuckets.length === 0 ? (
            <div className="empty-state">
              <Layers size={28} color="var(--brand-primary-text)" />
              <h3>No active clubs yet</h3>
              <p>
                Tap any quick-add chip above (like <strong>+ ₹10L</strong> or <strong>+ ₹1L</strong>) or tap{' '}
                <strong>New Batch</strong> to start clubbing people by amount.
              </p>
            </div>
          ) : (
            <div className="list-stack" style={{ gap: 14 }}>
              {visibleBuckets.map((bucket) => (
                <section key={bucket.bucketKey} className="list-stack" style={{ gap: 8 }}>
                  {/* Amount Group Header (e.g. ₹10L Club • 4 slots • 40 Lakh-Units) */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '2px 2px 0',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <h2 className="section-title num" style={{ fontSize: 16, margin: 0 }}>
                        {bucket.amountLabel} Club
                      </h2>
                      <span className="badge badge-brand num" style={{ fontSize: 11 }}>
                        {bucket.totalSlots} {bucket.totalSlots === 1 ? 'slot' : 'slots'}
                        {!bucket.isFixed ? ` • ${formatUnits(bucket.totalUnits)}u` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="section-action"
                      style={{ fontSize: 12 }}
                      onClick={() => onStartNewBatch(bucket.quickTemplate, 'batch')}
                    >
                      <Users size={13} />
                      + Add {bucket.amountLabel}
                    </button>
                  </div>

                  {/* Start-Month Cards inside this Amount Club */}
                  {bucket.clubs.map((club) => {
                    const isExpanded =
                      expandedClubKey === club.key ||
                      (expandedClubKey === null && totalClubsCount <= 3);

                    const visibleSlots = club.slots.filter((s) => {
                      if (slotFilter === 'not_lifted' && s.isLifted) return false;
                      if (slotFilter === 'lifted' && !s.isLifted) return false;
                      if (slotFilter === 'pending' && s.dueThisMonth <= 0) return false;
                      if (!q) return true;
                      return (
                        bucket.amountLabel.toLowerCase().includes(q) ||
                        club.startLabel.toLowerCase().includes(q) ||
                        (s.member?.name.toLowerCase().includes(q) ?? false)
                      );
                    });

                    return (
                      <div key={club.key} className="card list-stack" style={{ gap: 10, padding: 14 }}>
                        {/* Club Header (Start Date + Add Person / Add Multiple) */}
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
                                fontSize: 14.8,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>Started {club.startLabel}</span>
                              <span className="badge badge-upcoming" style={{ fontSize: 10.5 }}>
                                M{club.currentMonth}/{club.durationMonths}
                              </span>
                            </p>
                            <p className="row-meta num" style={{ marginTop: 2 }}>
                              {club.slots.length} {club.slots.length === 1 ? 'person/slot' : 'slots'}
                              {!club.isFixed ? ` (${formatUnits(club.totalUnits)} Lakh-Units)` : ''} •{' '}
                              {formatINR(club.monthlyBaseCollection)}/mo base
                            </p>
                          </button>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ minHeight: 30, padding: '0 9px', fontSize: 11.5 }}
                              title={`Add person to ${bucket.amountLabel} (${club.startLabel})`}
                              onClick={() => onStartNewBatch(club.template, 'single')}
                            >
                              <UserPlus size={13} />
                              Add
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ minHeight: 30, padding: '0 8px', fontSize: 11.5 }}
                              title={`Add multiple people to ${bucket.amountLabel} (${club.startLabel})`}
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
                                            gap: 6,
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
                                        <p className="row-meta num" style={{ fontSize: 11.5 }}>
                                          {c.label ? `${c.label} • ` : ''}
                                          {slot.dueThisMonth > 0
                                            ? `${formatINR(slot.dueThisMonth)} due${slot.isLate ? ' (Late)' : ''}`
                                            : 'Current month paid ✓'}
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
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
