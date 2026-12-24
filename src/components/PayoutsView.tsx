import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import type { AppData, PaymentMode, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitDisplayName,
  getCurrentYearMonth,
  getMonthPayout,
} from '../utils/chitMath';
import { formatShortDate } from '../utils/interestMath';

interface PayoutsViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onOpenAddPayout: () => void;
  onDeleteManualPayout: (id: string) => void;
}

type PayoutViewMode = 'by_month' | 'by_person';
type PayoutStatusFilter = 'all' | 'paid_out' | 'pending' | 'not_lifted';
type PayoutItemStatus = 'paid_out' | 'lifted_pending' | 'scheduled' | 'not_lifted';

interface PayoutRecord {
  id: string;
  source: 'chit' | 'manual';
  chit?: PersonChit;
  manualPayoutId?: string;
  memberId: string | null;
  personKey: string;
  memberName: string;
  memberPhone: string;
  chitName: string;
  chitValue: number | null;
  status: PayoutItemStatus;
  /** YYYY-MM key for monthly grouping, or null if not lifted/scheduled yet */
  payoutYM: string | null;
  payoutMonthLabel: string;
  payoutMonthIndex: number | null;
  amount: number;
  payoutDate?: string;
  payoutMode?: PaymentMode;
  suretyNote?: string;
}

function getScheduledMonthIndex(chit: PersonChit, schedYM: string): number {
  const [sy, sm] = chit.startMonth.split('-').map(Number);
  const [py, pm] = schedYM.split('-').map(Number);
  if (sy && sm && py && pm) {
    return Math.max(1, Math.min(chit.durationMonths, (py - sy) * 12 + (pm - sm) + 1));
  }
  return chit.currentMonth;
}

export const PayoutsView: React.FC<PayoutsViewProps> = ({
  data,
  onOpenPerson,
  onOpenAddPayout,
  onDeleteManualPayout,
}) => {
  const [viewMode, setViewMode] = useState<PayoutViewMode>('by_month');
  const [statusFilter, setStatusFilter] = useState<PayoutStatusFilter>('all');
  const [query, setQuery] = useState('');

  const curYM = useMemo(() => getCurrentYearMonth(), []);
  const curMonthLabel = useMemo(() => getCalendarMonthLabel(curYM, 1), [curYM]);

  const records = useMemo<PayoutRecord[]>(() => {
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const list: PayoutRecord[] = [];

    for (const chit of data.chits) {
      const mem = memberMap.get(chit.memberId);
      const memberName = mem?.name ?? 'Unknown';
      const memberPhone = mem?.phone ?? '';
      const chitName = getChitDisplayName(chit);

      if (chit.payoutDisbursed) {
        const payoutYM =
          chit.payoutDate && /^\d{4}-\d{2}/.test(chit.payoutDate)
            ? chit.payoutDate.slice(0, 7)
            : chit.liftMonth != null
            ? getCalendarYearMonth(chit.startMonth, chit.liftMonth)
            : chit.scheduledPayoutMonth ?? chit.startMonth;
        const payoutMonthIndex = chit.liftMonth ?? null;
        const amount =
          chit.liftMonth != null
            ? getMonthPayout(chit, chit.liftMonth)
            : chit.month1Payout;

        list.push({
          id: `chit_${chit.id}`,
          source: 'chit',
          chit,
          memberId: chit.memberId,
          personKey: chit.memberId,
          memberName,
          memberPhone,
          chitName,
          chitValue: chit.chitValue,
          status: 'paid_out',
          payoutYM,
          payoutMonthLabel: getCalendarMonthLabel(payoutYM, 1),
          payoutMonthIndex,
          amount,
          payoutDate: chit.payoutDate,
          payoutMode: chit.payoutMode,
          suretyNote: chit.suretyNote,
        });
      } else if (chit.liftMonth != null) {
        const payoutYM = getCalendarYearMonth(chit.startMonth, chit.liftMonth);
        list.push({
          id: `chit_${chit.id}`,
          source: 'chit',
          chit,
          memberId: chit.memberId,
          personKey: chit.memberId,
          memberName,
          memberPhone,
          chitName,
          chitValue: chit.chitValue,
          status: 'lifted_pending',
          payoutYM,
          payoutMonthLabel: getCalendarMonthLabel(payoutYM, 1),
          payoutMonthIndex: chit.liftMonth,
          amount: getMonthPayout(chit, chit.liftMonth),
          suretyNote: chit.suretyNote,
        });
      } else if (chit.scheduledPayoutMonth && chit.status === 'active') {
        const schedYM = chit.scheduledPayoutMonth;
        const idx = getScheduledMonthIndex(chit, schedYM);
        list.push({
          id: `chit_${chit.id}`,
          source: 'chit',
          chit,
          memberId: chit.memberId,
          personKey: chit.memberId,
          memberName,
          memberPhone,
          chitName,
          chitValue: chit.chitValue,
          status: 'scheduled',
          payoutYM: schedYM,
          payoutMonthLabel: getCalendarMonthLabel(schedYM, 1),
          payoutMonthIndex: idx,
          amount: getMonthPayout(chit, idx),
          suretyNote: chit.suretyNote,
        });
      } else if (chit.status === 'active') {
        list.push({
          id: `chit_${chit.id}`,
          source: 'chit',
          chit,
          memberId: chit.memberId,
          personKey: chit.memberId,
          memberName,
          memberPhone,
          chitName,
          chitValue: chit.chitValue,
          status: 'not_lifted',
          payoutYM: null,
          payoutMonthLabel: 'Not lifted yet',
          payoutMonthIndex: null,
          amount: getMonthPayout(chit, chit.currentMonth),
          suretyNote: chit.suretyNote,
        });
      }
    }

    // Include manual / split payouts (e.g., when paying out 2 people)
    for (const mp of data.extraPayouts ?? []) {
      const mem = mp.memberId ? memberMap.get(mp.memberId) : undefined;
      const ym =
        mp.payoutMonth && /^\d{4}-\d{2}$/.test(mp.payoutMonth)
          ? mp.payoutMonth
          : mp.payoutDate.slice(0, 7);
      const name = mem?.name ?? mp.personName;
      list.push({
        id: `manual_${mp.id}`,
        source: 'manual',
        manualPayoutId: mp.id,
        memberId: mem?.id ?? null,
        personKey: mem?.id ?? `custom:${name.toLowerCase()}`,
        memberName: name,
        memberPhone: mem?.phone ?? '',
        chitName: mp.chitLabel || 'Payout',
        chitValue: null,
        status: 'paid_out',
        payoutYM: ym,
        payoutMonthLabel: getCalendarMonthLabel(ym, 1),
        payoutMonthIndex: null,
        amount: mp.amount,
        payoutDate: mp.payoutDate,
        payoutMode: mp.mode,
        suretyNote: mp.note,
      });
    }

    return list;
  }, [data.chits, data.extraPayouts, data.members]);

  const summary = useMemo(() => {
    let totalPaidOut = 0;
    let paidOutCount = 0;
    let pendingTotal = 0;
    let pendingCount = 0;
    let thisMonthTotal = 0;
    let thisMonthCount = 0;
    let notLiftedCount = 0;

    for (const r of records) {
      if (r.status === 'paid_out') {
        totalPaidOut += r.amount;
        paidOutCount += 1;
      } else if (r.status === 'lifted_pending' || r.status === 'scheduled') {
        pendingTotal += r.amount;
        pendingCount += 1;
      } else {
        notLiftedCount += 1;
      }

      if (r.payoutYM === curYM) {
        thisMonthTotal += r.amount;
        thisMonthCount += 1;
      }
    }

    return {
      totalPaidOut,
      paidOutCount,
      pendingTotal,
      pendingCount,
      thisMonthTotal,
      thisMonthCount,
      notLiftedCount,
    };
  }, [records, curYM]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter === 'paid_out' && r.status !== 'paid_out') return false;
      if (
        statusFilter === 'pending' &&
        r.status !== 'lifted_pending' &&
        r.status !== 'scheduled'
      ) {
        return false;
      }
      if (statusFilter === 'not_lifted' && r.status !== 'not_lifted') return false;
      if (!q) return true;
      return (
        r.memberName.toLowerCase().includes(q) ||
        r.memberPhone.includes(q) ||
        r.chitName.toLowerCase().includes(q) ||
        r.payoutMonthLabel.toLowerCase().includes(q) ||
        (r.payoutYM ?? '').includes(q) ||
        (r.suretyNote?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [records, statusFilter, query]);

  // Group by Month (YYYY-MM descending so upcoming/current/recent appear first, unscheduled at bottom)
  const monthGroups = useMemo(() => {
    const map = new Map<string, PayoutRecord[]>();
    const unscheduled: PayoutRecord[] = [];

    for (const r of filteredRecords) {
      if (!r.payoutYM) {
        unscheduled.push(r);
      } else {
        const arr = map.get(r.payoutYM) ?? [];
        arr.push(r);
        map.set(r.payoutYM, arr);
      }
    }

    const groups = Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ym, items]) => {
        items.sort((a, b) => b.amount - a.amount || a.memberName.localeCompare(b.memberName));
        const paidOutTotal = items
          .filter((i) => i.status === 'paid_out')
          .reduce((s, i) => s + i.amount, 0);
        const pendingTotal = items
          .filter((i) => i.status === 'lifted_pending' || i.status === 'scheduled')
          .reduce((s, i) => s + i.amount, 0);
        return {
          key: ym,
          ym,
          label: getCalendarMonthLabel(ym, 1),
          isCurrentMonth: ym === curYM,
          isFutureMonth: ym > curYM,
          items,
          totalAmount: paidOutTotal + pendingTotal,
          paidOutTotal,
          pendingTotal,
        };
      });

    if (unscheduled.length > 0 && (statusFilter === 'not_lifted' || query.trim().length > 0)) {
      unscheduled.sort((a, b) => a.memberName.localeCompare(b.memberName));
      groups.push({
        key: 'unscheduled',
        ym: '',
        label: 'Not Lifted / Unscheduled',
        isCurrentMonth: false,
        isFutureMonth: false,
        items: unscheduled,
        totalAmount: unscheduled.reduce((s, i) => s + i.amount, 0),
        paidOutTotal: 0,
        pendingTotal: 0,
      });
    }

    return groups;
  }, [filteredRecords, curYM, statusFilter, query]);

  // Group by Person
  const personGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        personKey: string;
        memberId: string | null;
        memberName: string;
        memberPhone: string;
        items: PayoutRecord[];
        paidOutTotal: number;
        paidOutCount: number;
        pendingTotal: number;
        pendingCount: number;
        notLiftedCount: number;
      }
    >();

    for (const r of filteredRecords) {
      let bucket = map.get(r.personKey);
      if (!bucket) {
        bucket = {
          personKey: r.personKey,
          memberId: r.memberId,
          memberName: r.memberName,
          memberPhone: r.memberPhone,
          items: [],
          paidOutTotal: 0,
          paidOutCount: 0,
          pendingTotal: 0,
          pendingCount: 0,
          notLiftedCount: 0,
        };
        map.set(r.personKey, bucket);
      }
      bucket.items.push(r);
      if (r.status === 'paid_out') {
        bucket.paidOutTotal += r.amount;
        bucket.paidOutCount += 1;
      } else if (r.status === 'lifted_pending' || r.status === 'scheduled') {
        bucket.pendingTotal += r.amount;
        bucket.pendingCount += 1;
      } else {
        bucket.notLiftedCount += 1;
      }
    }

    const list = Array.from(map.values());
    for (const g of list) {
      g.items.sort((a, b) => {
        const ymA = a.payoutYM ?? '0000-00';
        const ymB = b.payoutYM ?? '0000-00';
        return ymB.localeCompare(ymA) || b.amount - a.amount;
      });
    }
    list.sort(
      (a, b) =>
        b.pendingTotal - a.pendingTotal ||
        b.paidOutTotal - a.paidOutTotal ||
        a.memberName.localeCompare(b.memberName)
    );
    return list;
  }, [filteredRecords]);

  const renderStatusBadge = (status: PayoutItemStatus) => {
    if (status === 'paid_out') {
      return (
        <span className="badge badge-gold">
          <Award size={11} /> Paid Out
        </span>
      );
    }
    if (status === 'lifted_pending') {
      return (
        <span className="badge badge-partial">
          <Clock size={11} /> Payout Due
        </span>
      );
    }
    if (status === 'scheduled') {
      return (
        <span className="badge badge-brand">
          <Calendar size={11} /> Scheduled
        </span>
      );
    }
    return <span className="badge badge-upcoming">Not Lifted</span>;
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Payouts Overview Hero Card */}
      <section className="hero-card" style={{ padding: 18 }} aria-label="Payouts overview">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <p className="hero-eyebrow">Total Payouts Paid Out</p>
            <div className="hero-amount-row">
              <h1 className="hero-amount num">{formatINR(summary.totalPaidOut)}</h1>
              <span className="hero-of num">
                {summary.paidOutCount} {summary.paidOutCount === 1 ? 'payout' : 'payouts'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              background: 'rgba(255,255,255,0.18)',
              color: '#f5dfa2',
              flexShrink: 0,
              padding: '0 10px',
            }}
            onClick={onOpenAddPayout}
          >
            <Plus size={14} />
            Add
          </button>
        </div>

        <div className="hero-metrics" style={{ marginTop: 14 }}>
          <div>
            <p className="hero-metric-label">{curMonthLabel}</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatCompactINR(summary.thisMonthTotal)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Pending / Sched</p>
            <p
              className="hero-metric-val num"
              style={{ color: summary.pendingTotal > 0 ? '#fca5a5' : '#86efac' }}
            >
              {formatCompactINR(summary.pendingTotal)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Not Lifted</p>
            <p className="hero-metric-val num">{summary.notLiftedCount}</p>
          </div>
        </div>
      </section>

      {/* Top Mode Switcher: By Month vs By Person */}
      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'by_month' ? 'active' : ''}`}
          onClick={() => setViewMode('by_month')}
        >
          By Month
        </button>
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'by_person' ? 'active' : ''}`}
          onClick={() => setViewMode('by_person')}
        >
          By Person ({personGroups.length})
        </button>
      </div>

      {/* Search */}
      <div className="search-box">
        <Search size={16} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search person, month (e.g. Dec 2026), or chit..."
        />
      </div>

      {/* Status Filter Pills */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(
          [
            ['all', `All (${records.length})`],
            ['paid_out', `Paid Out (${summary.paidOutCount})`],
            ['pending', `Pending / Sched (${summary.pendingCount})`],
            ['not_lifted', `Not Lifted (${summary.notLiftedCount})`],
          ] as Array<[PayoutStatusFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`btn btn-sm ${statusFilter === key ? 'btn-primary' : 'btn-outline'}`}
            style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
            onClick={() => setStatusFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* VIEW 1: BY MONTH */}
      {viewMode === 'by_month' && (
        monthGroups.length === 0 ? (
          <div className="empty-state">
            <Award size={28} color="var(--brand-primary-text)" />
            <h3>No payouts found</h3>
            <p>
              {statusFilter === 'all'
                ? 'Tap + Add Payout or mark a chit as Lifted / Paid Out on any person to see monthly payouts here.'
                : 'Try another filter or search term.'}
            </p>
          </div>
        ) : (
          <div className="list-stack" style={{ gap: 12 }}>
            {monthGroups.map((group) => (
              <div key={group.key} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '11px 14px',
                    background: group.isCurrentMonth
                      ? 'var(--brand-gold-soft)'
                      : 'var(--bg-subtle)',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Calendar
                      size={15}
                      color={
                        group.isCurrentMonth
                          ? 'var(--brand-gold-ink-strong)'
                          : 'var(--brand-primary-text)'
                      }
                    />
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: 'var(--ink-primary)',
                      }}
                    >
                      {group.label}
                    </span>
                    {group.isCurrentMonth && (
                      <span className="badge badge-gold">This Month</span>
                    )}
                    {group.isFutureMonth && (
                      <span className="badge badge-brand">Upcoming</span>
                    )}
                    <span className="helper-text num">
                      ({group.items.length})
                    </span>
                  </div>
                  <span
                    className="num"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 800,
                      fontSize: 14.5,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    {formatINR(group.totalAmount)}
                  </span>
                </div>

                <div>
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="list-row"
                      style={{ padding: '11px 14px' }}
                    >
                      <button
                        type="button"
                        className="row-main"
                        style={{ textAlign: 'left', cursor: item.memberId ? 'pointer' : 'default' }}
                        onClick={() => {
                          if (item.memberId) onOpenPerson(item.memberId);
                        }}
                      >
                        <p className="row-title" style={{ fontSize: 14.5 }}>
                          <span>{item.memberName}</span>
                          <span className="badge badge-brand num">
                            {item.chitValue != null
                              ? formatCompactINR(item.chitValue)
                              : item.chitName}
                          </span>
                        </p>
                        <p className="row-meta num">
                          {item.payoutMonthIndex != null ? `M${item.payoutMonthIndex}` : item.chitName}
                          {item.payoutDate ? ` • ${formatShortDate(item.payoutDate)}` : ''}
                          {item.payoutMode ? ` • ${item.payoutMode}` : ''}
                          {item.suretyNote ? ` • ${item.suretyNote}` : ''}
                        </p>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <div className="row-right">
                          <span
                            className="num"
                            style={{
                              fontWeight: 700,
                              fontSize: 14.5,
                              color:
                                item.status === 'paid_out'
                                  ? 'var(--brand-gold-ink-strong)'
                                  : item.status === 'lifted_pending'
                                  ? 'var(--status-partial)'
                                  : 'var(--ink-primary)',
                            }}
                          >
                            {item.status === 'not_lifted'
                              ? `Est. ${formatINR(item.amount)}`
                              : formatINR(item.amount)}
                          </span>
                          {renderStatusBadge(item.status)}
                        </div>
                        {item.source === 'manual' && item.manualPayoutId && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30, color: 'var(--status-pending)' }}
                            aria-label={`Delete payout for ${item.memberName}`}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete ${formatINR(item.amount)} payout for ${item.memberName}?`
                                )
                              ) {
                                onDeleteManualPayout(item.manualPayoutId!);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* VIEW 2: BY PERSON */}
      {viewMode === 'by_person' && (
        personGroups.length === 0 ? (
          <div className="empty-state">
            <User size={28} color="var(--brand-primary-text)" />
            <h3>No matching people</h3>
            <p>Try another filter or search query.</p>
          </div>
        ) : (
          <div className="list-stack" style={{ gap: 10 }}>
            {personGroups.map((group) => (
              <div key={group.personKey} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '12px 14px',
                    background: 'var(--bg-subtle)',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    cursor: group.memberId ? 'pointer' : 'default',
                  }}
                  onClick={() => {
                    if (group.memberId) onOpenPerson(group.memberId);
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p className="row-title" style={{ fontSize: 15 }}>
                      <span>{group.memberName}</span>
                      {group.paidOutCount > 0 && (
                        <span className="badge badge-gold num">
                          {group.paidOutCount} Paid
                        </span>
                      )}
                      {group.pendingCount > 0 && (
                        <span className="badge badge-partial num">
                          {group.pendingCount} Pending
                        </span>
                      )}
                      {group.notLiftedCount > 0 && (
                        <span className="badge badge-upcoming num">
                          {group.notLiftedCount} Left
                        </span>
                      )}
                    </p>
                    <p className="row-meta num">
                      {group.paidOutTotal > 0
                        ? `Paid Out: ${formatINR(group.paidOutTotal)}`
                        : 'No payout disbursed yet'}
                      {group.pendingTotal > 0
                        ? ` • Pending: ${formatINR(group.pendingTotal)}`
                        : ''}
                    </p>
                  </div>
                  {group.memberId && (
                    <ChevronRight size={16} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
                  )}
                </button>

                <div>
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="list-row"
                      style={{ padding: '10px 14px' }}
                    >
                      <button
                        type="button"
                        className="row-main"
                        style={{ textAlign: 'left', cursor: item.memberId ? 'pointer' : 'default' }}
                        onClick={() => {
                          if (item.memberId) onOpenPerson(item.memberId);
                        }}
                      >
                        <p className="row-title" style={{ fontSize: 14 }}>
                          <span>{item.chitName}</span>
                        </p>
                        <p className="row-meta num">
                          {item.status === 'not_lifted' && item.chit
                            ? `Started ${getCalendarMonthLabel(item.chit.startMonth, 1)} • M${item.chit.currentMonth}/${item.chit.durationMonths}`
                            : `${item.payoutMonthLabel}${
                                item.payoutMonthIndex != null ? ` (M${item.payoutMonthIndex})` : ''
                              }`}
                          {item.payoutDate ? ` • ${formatShortDate(item.payoutDate)}` : ''}
                          {item.payoutMode ? ` • ${item.payoutMode}` : ''}
                          {item.suretyNote ? ` • ${item.suretyNote}` : ''}
                        </p>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <div className="row-right">
                          <span
                            className="num"
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              color:
                                item.status === 'paid_out'
                                  ? 'var(--brand-gold-ink-strong)'
                                  : item.status === 'lifted_pending'
                                  ? 'var(--status-partial)'
                                  : 'var(--ink-primary)',
                            }}
                          >
                            {item.status === 'not_lifted'
                              ? `Est. ${formatINR(item.amount)}`
                              : formatINR(item.amount)}
                          </span>
                          {renderStatusBadge(item.status)}
                        </div>
                        {item.source === 'manual' && item.manualPayoutId && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 30, height: 30, color: 'var(--status-pending)' }}
                            aria-label={`Delete payout for ${item.memberName}`}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete ${formatINR(item.amount)} payout for ${item.memberName}?`
                                )
                              ) {
                                onDeleteManualPayout(item.manualPayoutId!);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};
