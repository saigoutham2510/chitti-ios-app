import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import type { AppData, PaymentMode, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  formatPaymentMode,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitDisplayName,
  getCurrentYearMonth,
  getMonthCashflowProjection,
  getMonthPayout,
} from '../utils/chitMath';
import { formatShortDate } from '../utils/interestMath';
import { ForecastSheet } from './ForecastSheet';

interface PayoutsViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onOpenAddPayout: () => void;
  onMarkChitPayoutPaid: (chitId: string, monthIndex: number | null) => void;
  onMarkManualPayoutPaid: (id: string) => void;
  onDeleteManualPayout: (id: string) => void;
}

type PayoutViewMode = 'by_month' | 'by_person';
type PayoutStatusFilter = 'all' | 'pending' | 'paid_out' | 'not_lifted';
type PayoutItemStatus = 'paid_out' | 'need_to_pay' | 'not_lifted';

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
  subStatusLabel?: string;
  /** YYYY-MM key for monthly grouping, or null if not lifted/scheduled yet */
  payoutYM: string | null;
  payoutMonthLabel: string;
  payoutMonthIndex: number | null;
  amount: number;
  payoutDate?: string;
  payoutMode?: PaymentMode;
  payoutBankAccount?: string;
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
  onMarkChitPayoutPaid,
  onMarkManualPayoutPaid,
  onDeleteManualPayout,
}) => {
  const [viewMode, setViewMode] = useState<PayoutViewMode>('by_month');
  const [statusFilter, setStatusFilter] = useState<PayoutStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [showForecast, setShowForecast] = useState(false);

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
          payoutBankAccount: chit.payoutBankAccount,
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
          status: 'need_to_pay',
          subStatusLabel: 'Lifted • Need to Pay',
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
          status: 'need_to_pay',
          subStatusLabel: 'Need to Pay',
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

    // Include manual / multi-person payouts (both Need to Pay and Paid)
    for (const mp of data.extraPayouts ?? []) {
      const mem = mp.memberId ? memberMap.get(mp.memberId) : undefined;
      const ym =
        mp.payoutMonth && /^\d{4}-\d{2}$/.test(mp.payoutMonth)
          ? mp.payoutMonth
          : mp.payoutDate.slice(0, 7) || curYM;
      const name = mem?.name ?? mp.personName;
      const isPending = mp.status === 'pending';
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
        status: isPending ? 'need_to_pay' : 'paid_out',
        subStatusLabel: isPending ? 'Need to Pay' : undefined,
        payoutYM: ym,
        payoutMonthLabel: getCalendarMonthLabel(ym, 1),
        payoutMonthIndex: null,
        amount: mp.amount,
        payoutDate: isPending ? undefined : mp.payoutDate,
        payoutMode: isPending ? undefined : mp.mode,
        payoutBankAccount: isPending ? undefined : mp.bankAccount,
        suretyNote: mp.note,
      });
    }

    return list;
  }, [data.chits, data.extraPayouts, data.members, curYM]);

  const summary = useMemo(() => {
    let totalPaidOut = 0;
    let paidOutCount = 0;
    let pendingTotal = 0;
    let pendingCount = 0;
    let thisMonthPaid = 0;
    let thisMonthPaidCount = 0;
    let thisMonthNeedToPay = 0;
    let thisMonthNeedToPayCount = 0;
    let thisMonthTotal = 0;
    let thisMonthCount = 0;
    let notLiftedCount = 0;

    for (const r of records) {
      if (r.status === 'paid_out') {
        totalPaidOut += r.amount;
        paidOutCount += 1;
      } else if (r.status === 'need_to_pay') {
        pendingTotal += r.amount;
        pendingCount += 1;
      } else {
        notLiftedCount += 1;
      }

      if (r.payoutYM === curYM) {
        thisMonthTotal += r.amount;
        thisMonthCount += 1;
        if (r.status === 'paid_out') {
          thisMonthPaid += r.amount;
          thisMonthPaidCount += 1;
        } else if (r.status === 'need_to_pay') {
          thisMonthNeedToPay += r.amount;
          thisMonthNeedToPayCount += 1;
        }
      }
    }

    const thisMonthPaidPct =
      thisMonthTotal > 0 ? Math.min(100, Math.round((thisMonthPaid / thisMonthTotal) * 100)) : 0;

    return {
      totalPaidOut,
      paidOutCount,
      pendingTotal,
      pendingCount,
      thisMonthPaid,
      thisMonthPaidCount,
      thisMonthNeedToPay,
      thisMonthNeedToPayCount,
      thisMonthTotal,
      thisMonthCount,
      thisMonthPaidPct,
      notLiftedCount,
    };
  }, [records, curYM]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter === 'paid_out' && r.status !== 'paid_out') return false;
      if (statusFilter === 'pending' && r.status !== 'need_to_pay') return false;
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

  // Group by Month (upcoming & current months with Need to Pay first, then descending)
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
        // Need to Pay items first inside a month, then Paid items by amount
        items.sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'need_to_pay' ? -1 : 1;
          }
          return b.amount - a.amount || a.memberName.localeCompare(b.memberName);
        });
        const paidOutTotal = items
          .filter((i) => i.status === 'paid_out')
          .reduce((s, i) => s + i.amount, 0);
        const needToPayTotal = items
          .filter((i) => i.status === 'need_to_pay')
          .reduce((s, i) => s + i.amount, 0);
        const cashflow: ReturnType<typeof getMonthCashflowProjection> | null =
          getMonthCashflowProjection(data, ym);
        return {
          key: ym,
          ym,
          label: getCalendarMonthLabel(ym, 1),
          isCurrentMonth: ym === curYM,
          isFutureMonth: ym > curYM,
          items,
          totalAmount: paidOutTotal + needToPayTotal,
          paidOutTotal,
          needToPayTotal,
          cashflow: cashflow as ReturnType<typeof getMonthCashflowProjection> | null,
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
        needToPayTotal: 0,
        cashflow: null,
      });
    }

    return groups;
  }, [filteredRecords, curYM, statusFilter, query, data]);

  // Alert list of current/future months where Paying > Receiving
  const shortfallMonths = useMemo(() => {
    const monthsSet = new Set<string>();
    for (const r of records) {
      if (r.payoutYM && r.payoutYM >= curYM) {
        monthsSet.add(r.payoutYM);
      }
    }
    return Array.from(monthsSet)
      .sort()
      .map((ym) => getMonthCashflowProjection(data, ym))
      .filter((p) => p.isShortfall);
  }, [records, curYM, data]);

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
      } else if (r.status === 'need_to_pay') {
        bucket.pendingTotal += r.amount;
        bucket.pendingCount += 1;
      } else {
        bucket.notLiftedCount += 1;
      }
    }

    const list = Array.from(map.values());
    for (const g of list) {
      g.items.sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === 'need_to_pay') return -1;
          if (b.status === 'need_to_pay') return 1;
        }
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

  const renderStatusBadge = (item: PayoutRecord) => {
    if (item.status === 'paid_out') {
      return (
        <span className="badge badge-paid">
          <Award size={11} /> Paid
        </span>
      );
    }
    if (item.status === 'need_to_pay') {
      return (
        <span className="badge badge-partial">
          <Clock size={11} /> {item.subStatusLabel || 'Need to Pay'}
        </span>
      );
    }
    return <span className="badge badge-upcoming">Not Lifted</span>;
  };

  const renderItemActions = (item: PayoutRecord) => (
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
                : item.status === 'need_to_pay'
                ? 'var(--status-partial)'
                : 'var(--ink-primary)',
          }}
        >
          {item.status === 'not_lifted'
            ? `Est. ${formatINR(item.amount)}`
            : formatINR(item.amount)}
        </span>
        {renderStatusBadge(item)}
      </div>
      {item.status === 'need_to_pay' && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{
            background: 'var(--status-paid-bg)',
            color: 'var(--status-paid)',
            width: 32,
            height: 32,
            minHeight: 32,
            padding: 0,
          }}
          title={`Mark ${formatINR(item.amount)} paid to ${item.memberName}`}
          aria-label={`Mark payout paid for ${item.memberName}`}
          onClick={() => {
            if (item.source === 'manual' && item.manualPayoutId) {
              onMarkManualPayoutPaid(item.manualPayoutId);
            } else if (item.chit) {
              onMarkChitPayoutPaid(item.chit.id, item.payoutMonthIndex);
            }
          }}
        >
          <Check size={15} />
        </button>
      )}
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
  );

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Current Month Payouts Hero Card */}
      <section className="hero-card" style={{ padding: 18 }} aria-label="Current month payouts overview">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <p className="hero-eyebrow">{curMonthLabel} Payouts • Need to Pay</p>
            <div className="hero-amount-row">
              <h1
                className="hero-amount num"
                style={{ color: summary.thisMonthNeedToPay > 0 ? '#fca5a5' : '#86efac' }}
              >
                {summary.thisMonthNeedToPay > 0
                  ? formatINR(summary.thisMonthNeedToPay)
                  : summary.thisMonthTotal > 0
                  ? 'All Paid'
                  : '₹0'}
              </h1>
              {summary.thisMonthNeedToPayCount > 0 && (
                <span className="hero-of num">
                  {summary.thisMonthNeedToPayCount}{' '}
                  {summary.thisMonthNeedToPayCount === 1 ? 'left' : 'left'}
                </span>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{
                background: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                flexShrink: 0,
                padding: '0 9px',
              }}
              onClick={() => setShowForecast(true)}
            >
              <TrendingUp size={14} />
              Forecast
            </button>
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
        </div>

        {summary.thisMonthTotal > 0 && (
          <div style={{ marginTop: 12 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'rgba(255,255,255,0.8)',
                marginBottom: 5,
              }}
              className="num"
            >
              <span>
                Paid: <strong style={{ color: '#86efac' }}>{formatINR(summary.thisMonthPaid)}</strong>
              </span>
              <span>
                of {formatINR(summary.thisMonthTotal)} ({summary.thisMonthPaidPct}%)
              </span>
            </div>
            <div className="progress-track" style={{ margin: 0, height: 8 }}>
              <div
                className="progress-fill"
                style={{
                  width: `${summary.thisMonthPaidPct}%`,
                  minWidth: summary.thisMonthPaid > 0 ? 4 : 0,
                  background: 'linear-gradient(90deg, #34d399 0%, #6ee7b7 100%)',
                }}
              />
            </div>
          </div>
        )}

        <div className="hero-metrics" style={{ marginTop: 14 }}>
          <div>
            <p className="hero-metric-label">Paid ({curMonthLabel})</p>
            <p className="hero-metric-val num" style={{ color: '#86efac' }}>
              {formatINR(summary.thisMonthPaid)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Need to Pay</p>
            <p
              className="hero-metric-val num"
              style={{ color: summary.thisMonthNeedToPay > 0 ? '#fca5a5' : '#86efac' }}
            >
              {formatINR(summary.thisMonthNeedToPay)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Total ({summary.thisMonthCount})</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatCompactINR(summary.thisMonthTotal)}
            </p>
          </div>
        </div>
      </section>

      {/* Cash Shortfall Warning Banner (when Paying > Receiving in any current/upcoming month) */}
      {shortfallMonths.length > 0 && (
        <div
          className="card"
          style={{
            background: 'var(--status-pending-bg)',
            borderColor: 'rgba(220, 38, 38, 0.34)',
            padding: '11px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              color: 'var(--status-pending)',
              fontWeight: 700,
              fontSize: 13.5,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>Paying more than receiving in {shortfallMonths.length} {shortfallMonths.length === 1 ? 'month' : 'months'}</span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {shortfallMonths.map((m) => (
              <span
                key={m.yearMonth}
                className="badge badge-pending num"
                style={{ fontSize: 11.5 }}
              >
                {m.label}: −{formatCompactINR(m.shortfallAmount)} (In {formatCompactINR(m.totalReceiving)} vs Out {formatCompactINR(m.totalPaying)})
              </span>
            ))}
          </div>
        </div>
      )}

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

      {/* Search + Instant Name Suggestions */}
      <div className="list-stack" style={{ gap: 6 }}>
        <div className="search-box">
          <Search size={16} />
          <input
            ref={searchInputRef}
            type="text"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            style={{ paddingRight: query ? 36 : 14 }}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Search person, month (e.g. Jan 2027), or chit..."
          />
          {query && (
            <button
              type="button"
              className="person-ac-clear"
              aria-label="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {searchFocused &&
          (() => {
            const q = query.trim().toLowerCase();
            const uniquePeople = Array.from(
              new Map(
                records.map((r) => [r.memberName.toLowerCase(), { name: r.memberName, memberId: r.memberId }])
              ).values()
            )
              .filter((p) => !q || p.name.toLowerCase().includes(q))
              .sort((a, b) => {
                if (q) {
                  const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
                  const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
                  if (aStarts !== bStarts) return aStarts - bStarts;
                }
                return a.name.localeCompare(b.name);
              });
            if (uniquePeople.length === 0) return null;
            return (
              <div className="person-ac-list" role="listbox" aria-label="Payout person suggestions">
                <div className="person-ac-header">
                  <span>
                    {q ? `${uniquePeople.length} matching` : `Filter by person (${uniquePeople.length})`}
                  </span>
                  <span>Tap to filter</span>
                </div>
                {uniquePeople.slice(0, 30).map((p) => {
                  const idx = q ? p.name.toLowerCase().indexOf(q) : -1;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      className="person-ac-item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setQuery(p.name);
                        setSearchFocused(false);
                        searchInputRef.current?.blur();
                      }}
                    >
                      <span className="person-ac-avatar">
                        {p.name.trim().slice(0, 2).toUpperCase()}
                      </span>
                      <span className="person-ac-meta">
                        <span className="person-ac-name">
                          {idx >= 0 ? (
                            <>
                              {p.name.slice(0, idx)}
                              <mark className="person-ac-mark">{p.name.slice(idx, idx + q.length)}</mark>
                              {p.name.slice(idx + q.length)}
                            </>
                          ) : (
                            p.name
                          )}
                        </span>
                      </span>
                      <ChevronRight size={15} color="var(--ink-muted)" />
                    </button>
                  );
                })}
              </div>
            );
          })()}
      </div>

      {/* Status Filter Pills */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(
          [
            ['all', `All (${records.length})`],
            ['pending', `Need to Pay (${summary.pendingCount})`],
            ['paid_out', `Paid (${summary.paidOutCount})`],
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
            <h3>No payouts in this filter</h3>
            <p>
              Tap <strong>+ Add</strong> to add people who need a payout in any month, or switch filter tabs above.
            </p>
          </div>
        ) : (
          <div className="list-stack" style={{ gap: 12 }}>
            {monthGroups.map((group) => (
              <div
                key={group.key}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  borderColor: group.cashflow?.isShortfall
                    ? 'rgba(220, 38, 38, 0.35)'
                    : undefined,
                }}
              >
                <div
                  style={{
                    padding: '11px 14px',
                    background: group.cashflow?.isShortfall
                      ? 'var(--status-pending-bg)'
                      : group.needToPayTotal > 0
                      ? 'var(--status-partial-bg)'
                      : group.isCurrentMonth
                      ? 'var(--brand-gold-soft)'
                      : 'var(--bg-subtle)',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Calendar
                          size={15}
                          color={
                            group.cashflow?.isShortfall
                              ? 'var(--status-pending)'
                              : group.needToPayTotal > 0
                              ? 'var(--status-partial)'
                              : group.isCurrentMonth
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
                        <span className="helper-text num">({group.items.length})</span>
                      </div>
                      {(group.needToPayTotal > 0 || group.paidOutTotal > 0) && (
                        <p className="helper-text num" style={{ marginTop: 2 }}>
                          {group.needToPayTotal > 0 && (
                            <span style={{ color: 'var(--status-partial)', fontWeight: 700 }}>
                              Need to Pay: {formatINR(group.needToPayTotal)}
                            </span>
                          )}
                          {group.needToPayTotal > 0 && group.paidOutTotal > 0 ? '  •  ' : ''}
                          {group.paidOutTotal > 0 && (
                            <span style={{ color: 'var(--status-paid)', fontWeight: 600 }}>
                              Paid: {formatINR(group.paidOutTotal)}
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                    <span
                      className="num"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 800,
                        fontSize: 14.5,
                        color: 'var(--ink-primary)',
                        flexShrink: 0,
                      }}
                    >
                      {formatINR(group.totalAmount)}
                    </span>
                  </div>

                  {/* Receiving vs Paying Signal */}
                  {group.cashflow && (
                    <div
                      className="num"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        flexWrap: 'wrap',
                        fontSize: 11.8,
                        fontWeight: 700,
                        paddingTop: 5,
                        borderTop: '1px solid rgba(128, 128, 128, 0.16)',
                        color: group.cashflow.isShortfall
                          ? 'var(--status-pending)'
                          : 'var(--status-paid)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {group.cashflow.isShortfall ? (
                          <>
                            <AlertCircle size={13} />
                            Paying {formatINR(group.cashflow.shortfallAmount)} more than receiving
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={13} />
                            Covered (+{formatCompactINR(group.cashflow.net)} surplus)
                          </>
                        )}
                      </span>
                      <span style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>
                        In {formatCompactINR(group.cashflow.totalReceiving)} vs Out{' '}
                        {formatCompactINR(group.cashflow.totalPaying)}
                      </span>
                    </div>
                  )}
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
                          {item.payoutMode ? ` • ${formatPaymentMode(item.payoutMode, item.payoutBankAccount)}` : ''}
                          {item.suretyNote ? ` • ${item.suretyNote}` : ''}
                        </p>
                      </button>
                      {renderItemActions(item)}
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
                      {group.pendingCount > 0 && (
                        <span className="badge badge-partial num">
                          {group.pendingCount} Need to Pay
                        </span>
                      )}
                      {group.paidOutCount > 0 && (
                        <span className="badge badge-paid num">
                          {group.paidOutCount} Paid
                        </span>
                      )}
                      {group.notLiftedCount > 0 && (
                        <span className="badge badge-upcoming num">
                          {group.notLiftedCount} Left
                        </span>
                      )}
                    </p>
                    <p className="row-meta num">
                      {group.pendingTotal > 0 && (
                        <span style={{ color: 'var(--status-partial)', fontWeight: 600 }}>
                          Need to Pay: {formatINR(group.pendingTotal)}
                        </span>
                      )}
                      {group.pendingTotal > 0 && group.paidOutTotal > 0 ? ' • ' : ''}
                      {group.paidOutTotal > 0
                        ? `Paid: ${formatINR(group.paidOutTotal)}`
                        : group.pendingTotal === 0
                        ? 'No payout scheduled or paid yet'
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
                          {item.payoutMode ? ` • ${formatPaymentMode(item.payoutMode, item.payoutBankAccount)}` : ''}
                          {item.suretyNote ? ` • ${item.suretyNote}` : ''}
                        </p>
                      </button>
                      {renderItemActions(item)}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}
      <ForecastSheet
        open={showForecast}
        onClose={() => setShowForecast(false)}
        data={data}
      />
    </div>
  );
};
