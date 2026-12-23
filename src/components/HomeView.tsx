import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Percent,
  Plus,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { AppData, ChitGroup } from '../types';
import {
  formatCompactINR,
  formatINR,
  getForemanDashboard,
  getGroupMonthSummary,
} from '../utils/chitMath';
import { getInterestPortfolio } from '../utils/interestMath';
import { composeReminderMessage, openWhatsApp } from '../utils/whatsapp';

interface HomeViewProps {
  data: AppData;
  onOpenGroup: (groupId: string) => void;
  onOpenNewGroup: () => void;
  onOpenInterest: () => void;
  onQuickCollect: (groupId: string, slotId: string, month: number) => void;
  onClearSampleData: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  data,
  onOpenGroup,
  onOpenNewGroup,
  onOpenInterest,
  onQuickCollect,
  onClearSampleData,
}) => {
  const metrics = getForemanDashboard(data);
  const interest = getInterestPortfolio(data.loans);
  const progressPct =
    metrics.currentMonthExpected > 0
      ? Math.min(100, Math.round((metrics.currentMonthCollected / metrics.currentMonthExpected) * 100))
      : 0;

  const activeGroups = data.groups.filter((g) => g.status === 'active');

  const handleRemindPending = (item: (typeof metrics.pendingItems)[number]) => {
    const group = data.groups.find((g) => g.id === item.groupId);
    const msg = composeReminderMessage({
      memberName: item.memberName,
      groupName: item.groupName,
      slotNumber: item.slotNumber,
      month: item.month,
      monthLabel: item.monthLabel,
      due: item.due,
      paid: item.paid,
      remaining: item.remaining,
      isPostLiftRate: item.isPostLiftRate,
      dueDay: group?.dueDay ?? 10,
      organizerName: data.settings.organizerName,
      organizerUpi: data.settings.organizerUpi,
    });
    openWhatsApp(item.memberPhone, msg);
  };

  return (
    <div className="list-stack" style={{ gap: 16 }}>
      {data.isSampleData && (
        <div className="sample-banner">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <Sparkles size={16} color="#8f6215" style={{ marginTop: 2, flexShrink: 0 }} />
            <p className="sample-banner-text">
              <strong>Demo data loaded</strong> (₹1L & ₹5L batches) so you can explore.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: '#fff', flexShrink: 0 }}
            onClick={onClearSampleData}
          >
            Start Fresh
          </button>
        </div>
      )}

      {/* Hero Collection Card */}
      <section className="hero-card" aria-label="Monthly collection summary">
        <p className="hero-eyebrow">Active Month Collections</p>
        <div className="hero-amount-row">
          <h1 className="hero-amount num">{formatINR(metrics.currentMonthCollected)}</h1>
          <span className="hero-of num">
            of {formatINR(metrics.currentMonthExpected)} ({progressPct}%)
          </span>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="hero-metrics">
          <div>
            <p className="hero-metric-label">Pending Now</p>
            <p className="hero-metric-val num">{formatCompactINR(metrics.currentMonthPending)}</p>
          </div>
          <div>
            <p className="hero-metric-label">Foreman Cut / Mo</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatCompactINR(metrics.currentMonthForemanCut)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Active Chits</p>
            <p className="hero-metric-val num">
              {metrics.activeGroupsCount} ({metrics.totalSlotsCount} slots)
            </p>
          </div>
        </div>
      </section>

      {/* Foreman Cash-Flow Snapshot */}
      <section className="kpi-grid-2" aria-label="Cash flow overview">
        <div className="kpi-tile">
          <p className="kpi-label">Total Inflow (All Time)</p>
          <p className="kpi-value num">{formatCompactINR(metrics.allTimeCollected)}</p>
          <p className="kpi-sub num">
            Disbursed: {formatCompactINR(metrics.allTimeDisbursed)}
          </p>
        </div>
        <div className="kpi-tile">
          <p className="kpi-label">Commission Earned</p>
          <p className="kpi-value num" style={{ color: 'var(--brand-primary)' }}>
            {formatCompactINR(metrics.allTimeForemanEarned)}
          </p>
          <p className="kpi-sub num">
            Total Overdue: {formatCompactINR(metrics.allTimePendingTillCurrent)}
          </p>
        </div>
      </section>

      {/* Money Interest Quick Summary */}
      <button
        type="button"
        className="card card-interactive"
        style={{
          textAlign: 'left',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
        onClick={onOpenInterest}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: 'var(--brand-gold-soft)',
              color: '#8f6215',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Percent size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p className="row-title">
              Money Interest ({interest.activeLoansCount} active)
            </p>
            <p className="row-meta num">
              Out {formatCompactINR(interest.totalPrincipalOut)} •{' '}
              <strong>{formatCompactINR(interest.monthlyInterestIncome)}/mo</strong> • Due{' '}
              {formatCompactINR(interest.totalUnpaidInterest)}
            </p>
          </div>
        </div>
        <ArrowRight size={16} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
      </button>

      {/* Active Chit Groups */}
      <section>
        <div className="section-header">
          <h2 className="section-title">Active Chits</h2>
          <button type="button" className="section-action" onClick={onOpenNewGroup}>
            <Plus size={15} />
            New Chit
          </button>
        </div>

        {activeGroups.length === 0 ? (
          <div className="empty-state">
            <Wallet size={30} color="var(--brand-primary)" />
            <h3>No Active Chits Yet</h3>
            <p>Create your first ₹1L, ₹2L, ₹5L, ₹10L, or custom personal chit group.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenNewGroup}>
              <Plus size={17} />
              Create Chit Group
            </button>
          </div>
        ) : (
          <div className="list-stack">
            {activeGroups.map((group: ChitGroup) => {
              const summary = getGroupMonthSummary(group, group.currentMonth);
              const pct =
                summary.expectedCollection > 0
                  ? Math.round((summary.actualCollected / summary.expectedCollection) * 100)
                  : 0;
              return (
                <button
                  key={group.id}
                  type="button"
                  className="card card-interactive"
                  style={{ textAlign: 'left', width: '100%' }}
                  onClick={() => onOpenGroup(group.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <p className="row-title" style={{ fontSize: 15.5 }}>
                        {group.name}
                      </p>
                      <p className="row-meta">
                        Month {group.currentMonth}/{group.durationMonths} ({summary.monthLabel}) •{' '}
                        Payout {formatINR(summary.payoutAmount)}
                      </p>
                    </div>
                    <span className="badge badge-brand num">
                      {summary.paidCount}/{summary.totalSlots} Paid
                    </span>
                  </div>

                  <div className="progress-track light">
                    <div className="progress-fill brand" style={{ width: `${pct}%` }} />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: 10,
                      fontSize: 12.5,
                    }}
                  >
                    <span className="num" style={{ color: 'var(--ink-secondary)' }}>
                      Collected <strong>{formatINR(summary.actualCollected)}</strong> /{' '}
                      {formatINR(summary.expectedCollection)}
                    </span>
                    <span style={{ color: 'var(--brand-primary)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      Open <ArrowRight size={13} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending / Defaulters Action List */}
      <section>
        <div className="section-header">
          <h2 className="section-title">
            Pending Dues ({metrics.pendingItems.length})
          </h2>
        </div>

        {metrics.pendingItems.length === 0 ? (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CheckCircle2 size={24} color="var(--status-paid)" />
            <div>
              <p className="row-title">All caught up!</p>
              <p className="row-meta">No pending installments up to the current month.</p>
            </div>
          </div>
        ) : (
          <div className="list-card">
            {metrics.pendingItems.slice(0, 10).map((item) => (
              <div key={`${item.groupId}-${item.slotId}-${item.month}`} className="list-row">
                <div className="row-main">
                  <p className="row-title">
                    {item.memberName}
                    <span className="badge badge-upcoming">#{item.slotNumber}</span>
                    {item.isPastMonth && (
                      <span className="badge badge-pending">
                        <AlertCircle size={11} /> Overdue M{item.month}
                      </span>
                    )}
                  </p>
                  <p className="row-meta">
                    {item.groupName} • M{item.month} ({item.monthLabel})
                    {item.paid > 0 ? ` • Paid ${formatINR(item.paid)}` : ''}
                  </p>
                </div>
                <div className="row-right">
                  <span className="num" style={{ fontWeight: 700, fontSize: 14, color: 'var(--status-pending)' }}>
                    {formatINR(item.remaining)}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-whatsapp btn-sm"
                      aria-label={`Remind ${item.memberName} on WhatsApp`}
                      onClick={() => handleRemindPending(item)}
                    >
                      <MessageCircle size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onQuickCollect(item.groupId, item.slotId, item.month)}
                    >
                      Collect
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
