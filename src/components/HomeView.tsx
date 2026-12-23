import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Percent,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import type { AppData } from '../types';
import {
  formatCompactINR,
  formatINR,
  getChitLifetimeSummary,
  getOwnerDashboard,
} from '../utils/chitMath';
import { getInterestPortfolio } from '../utils/interestMath';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';

interface HomeViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onOpenPeopleTab: () => void;
  onOpenAddChit: () => void;
  onOpenInterest: () => void;
  onQuickCollect: (chitId: string, month: number) => void;
  onClearSampleData: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  data,
  onOpenPerson,
  onOpenPeopleTab,
  onOpenAddChit,
  onOpenInterest,
  onQuickCollect,
  onClearSampleData,
}) => {
  const metrics = getOwnerDashboard(data);
  const interest = getInterestPortfolio(data.loans);
  const progressPct =
    metrics.currentMonthExpected > 0
      ? Math.min(100, Math.round((metrics.currentMonthCollected / metrics.currentMonthExpected) * 100))
      : 0;

  return (
    <div className="list-stack" style={{ gap: 16 }}>
      {data.isSampleData && (
        <div className="sample-banner">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <Sparkles size={16} color="#8f6215" style={{ marginTop: 2, flexShrink: 0 }} />
            <p className="sample-banner-text">
              <strong>Demo data loaded</strong> (organized by person) so you can explore.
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
            <p className="hero-metric-val num" style={{ color: metrics.currentMonthPending > 0 ? '#fca5a5' : '#86efac' }}>
              {formatCompactINR(metrics.currentMonthPending)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">People</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {metrics.peopleCount}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Active Chits</p>
            <p className="hero-metric-val num">{metrics.activeChitsCount}</p>
          </div>
        </div>
      </section>

      {/* Cash-Flow Snapshot */}
      <section className="kpi-grid-2" aria-label="Cash flow overview">
        <div className="kpi-tile">
          <p className="kpi-label">Total Collected</p>
          <p className="kpi-value num">{formatCompactINR(metrics.allTimeCollected)}</p>
          <p className="kpi-sub num">
            Payouts Paid: {formatCompactINR(metrics.allTimeDisbursed)}
          </p>
        </div>
        <div className="kpi-tile">
          <p className="kpi-label">Total Pending Due</p>
          <p
            className="kpi-value num"
            style={{ color: metrics.allTimePendingTillCurrent > 0 ? 'var(--status-pending)' : 'var(--status-paid)' }}
          >
            {formatCompactINR(metrics.allTimePendingTillCurrent)}
          </p>
          <p className="kpi-sub num">
            {metrics.pendingByPerson.length}{' '}
            {metrics.pendingByPerson.length === 1 ? 'person' : 'people'} due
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

      {/* Pending Dues — Strictly By Person */}
      <section>
        <div className="section-header">
          <h2 className="section-title">
            Pending Dues ({metrics.pendingByPerson.length}{' '}
            {metrics.pendingByPerson.length === 1 ? 'person' : 'people'})
          </h2>
          <button type="button" className="section-action" onClick={onOpenAddChit}>
            <Plus size={15} />
            Add Chit
          </button>
        </div>

        {metrics.pendingByPerson.length === 0 ? (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CheckCircle2 size={24} color="var(--status-paid)" />
            <div>
              <p className="row-title">All caught up!</p>
              <p className="row-meta">No pending chit payments right now.</p>
            </div>
          </div>
        ) : (
          <div className="list-card">
            {metrics.pendingByPerson.map((entry) => (
              <div key={entry.memberId} className="list-row">
                <button
                  type="button"
                  className="row-main"
                  style={{ textAlign: 'left' }}
                  onClick={() => onOpenPerson(entry.memberId)}
                >
                  <p className="row-title">
                    {entry.memberName}
                    {entry.pendingChitsCount > 1 && (
                      <span className="badge badge-brand">
                        {entry.pendingChitsCount} chits
                      </span>
                    )}
                    {entry.hasPastMonthOverdue && (
                      <span className="badge badge-pending">
                        <AlertCircle size={11} /> Overdue
                      </span>
                    )}
                  </p>
                  <p className="row-meta">
                    {entry.pendingMonthsCount > 1
                      ? `${entry.pendingMonthsCount} pending payments • Tap to view`
                      : `${entry.firstPending.chitName} • M${entry.firstPending.month} (${entry.firstPending.monthLabel})`}
                  </p>
                </button>
                <div className="row-right">
                  <span className="num" style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--status-pending)' }}>
                    {formatINR(entry.totalDue)}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-whatsapp btn-sm"
                      aria-label={`Remind ${entry.memberName}`}
                      onClick={() => {
                        const msg = composeCombinedMemberReminderMessage({
                          memberName: entry.memberName,
                          totalDue: entry.totalDue,
                          organizerName: data.settings.organizerName,
                        });
                        openWhatsApp(entry.memberPhone, msg);
                      }}
                    >
                      <MessageCircle size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onQuickCollect(entry.firstPending.chitId, entry.firstPending.month)
                      }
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

      {/* People Overview */}
      <section>
        <div className="section-header">
          <h2 className="section-title">People ({data.members.length})</h2>
          <button type="button" className="section-action" onClick={onOpenPeopleTab}>
            View All <ArrowRight size={14} />
          </button>
        </div>

        {data.members.length === 0 ? (
          <div className="empty-state">
            <Users size={28} color="var(--brand-primary)" />
            <h3>No People Added Yet</h3>
            <p>Add a person and attach their ₹1L, ₹2L, ₹5L, ₹10L, or custom chits directly.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenAddChit}>
              <Plus size={16} />
              Add Person & Chit
            </button>
          </div>
        ) : (
          <div className="list-card">
            {data.members.slice(0, 6).map((m) => {
              const personChits = data.chits.filter((c) => c.memberId === m.id && c.status === 'active');
              let due = 0;
              for (const c of personChits) {
                due += getChitLifetimeSummary(c).overdueTillCurrent;
              }
              return (
                <button
                  key={m.id}
                  type="button"
                  className="list-row"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => onOpenPerson(m.id)}
                >
                  <div className="row-main">
                    <p className="row-title">{m.name}</p>
                    <p className="row-meta num">
                      {personChits.length === 0
                        ? 'No active chits'
                        : personChits
                            .map((c) => `${formatCompactINR(c.chitValue)} (M${c.currentMonth})`)
                            .join(' • ')}
                    </p>
                  </div>
                  <span className={`badge ${due > 0 ? 'badge-pending' : 'badge-paid'} num`}>
                    {due > 0 ? `${formatINR(due)} due` : 'Paid'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
