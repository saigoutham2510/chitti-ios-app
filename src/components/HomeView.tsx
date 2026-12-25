import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  Flag,
  MessageCircle,
  Percent,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { AppData } from '../types';
import {
  formatCompactINR,
  formatINR,
  getChitMonthState,
  getCompletedChitsForDelete,
  getCurrentYearMonth,
  getFinishingSoonChits,
  getMonthCashflowProjection,
  getMonthlyCashFlowReport,
  getOutOfSyncChitsCount,
  getOwnerDashboard,
  getUpcomingPayouts,
} from '../utils/chitMath';
import { formatShortDate, getInterestPortfolio, getLoanLiveSummary } from '../utils/interestMath';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';

const ReminderQueueSheet = lazy(() =>
  import('./ReminderQueueSheet').then((m) => ({ default: m.ReminderQueueSheet }))
);
const MonthlyReportSheet = lazy(() =>
  import('./MonthlyReportSheet').then((m) => ({ default: m.MonthlyReportSheet }))
);
const ForecastSheet = lazy(() =>
  import('./ForecastSheet').then((m) => ({ default: m.ForecastSheet }))
);
const ActivityLogSheet = lazy(() =>
  import('./ActivityLogSheet').then((m) => ({ default: m.ActivityLogSheet }))
);

interface HomeViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onOpenPeopleTab: () => void;
  onOpenPayouts: () => void;
  onOpenAddChit: () => void;
  onOpenInterest: () => void;
  onQuickCollect: (chitId: string, month: number) => void;
  onQuickPayFull: (chitId: string, month: number) => void;
  onQuickPayAllForPerson: (memberId: string) => void;
  onQuickPayLoanInterest: (loanId: string) => void;
  onMarkChitSettled: (chitId: string) => void;
  onDeleteChit: (chitId: string) => void;
  onSyncAllMonths: () => void;
  onQuickBackup: () => void;
  onClearSampleData: () => void;
  onShowToast: (msg: string) => void;
}

interface UnifiedOverdueItem {
  id: string;
  kind: 'chit' | 'loan';
  memberId?: string;
  loanId?: string;
  name: string;
  phone: string;
  amount: number;
  overdueDays: number;
  detail: string;
}

export const HomeView: React.FC<HomeViewProps> = ({
  data,
  onOpenPerson,
  onOpenPayouts,
  onOpenAddChit,
  onOpenInterest,
  onQuickCollect,
  onQuickPayFull,
  onQuickPayAllForPerson,
  onQuickPayLoanInterest,
  onMarkChitSettled,
  onDeleteChit,
  onSyncAllMonths,
  onQuickBackup,
  onClearSampleData,
  onShowToast,
}) => {
  const [showAllPending, setShowAllPending] = useState(false);
  const [pendingSearch, setPendingSearch] = useState('');
  const [showAllFinishing, setShowAllFinishing] = useState(false);
  const [showCompletedDeleteList, setShowCompletedDeleteList] = useState(false);
  const [showReminderQueue, setShowReminderQueue] = useState(false);
  const [showMonthlyReport, setShowMonthlyReport] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const [showActivityLog, setShowActivityLog] = useState(false);
  const [showAllChitOverdue, setShowAllChitOverdue] = useState(false);
  const [showAllInterestOverdue, setShowAllInterestOverdue] = useState(false);

  const currentYM = getCurrentYearMonth();
  const metrics = useMemo(() => getOwnerDashboard(data), [data]);
  const interest = useMemo(() => getInterestPortfolio(data.loans), [data.loans]);
  const payouts = useMemo(() => getUpcomingPayouts(data), [data]);
  const finishingChits = useMemo(() => getFinishingSoonChits(data), [data]);
  const completedForDelete = useMemo(() => getCompletedChitsForDelete(data), [data]);
  const outOfSyncCount = useMemo(() => getOutOfSyncChitsCount(data.chits), [data.chits]);
  const currentMonthReport = useMemo(
    () => getMonthlyCashFlowReport(data, currentYM),
    [data, currentYM]
  );

  const chitOverdueItems = useMemo<UnifiedOverdueItem[]>(() => {
    const items: UnifiedOverdueItem[] = [];
    for (const p of metrics.pendingByPerson) {
      if (p.hasPastMonthOverdue) {
        const sinceShort = p.dueSinceLabel.replace(' 20', ' ');
        const chitTag = p.pendingChitsCount > 1 ? ` • ${p.pendingChitsCount} chits` : '';
        const detail = `Due ${p.dueMonthsCount} mo${p.dueMonthsCount > 1 ? 's' : ''} (since ${sinceShort})${chitTag}`;
        items.push({
          id: `chit_${p.memberId}`,
          kind: 'chit',
          memberId: p.memberId,
          name: p.memberName,
          phone: p.memberPhone,
          amount: p.totalDue,
          overdueDays: p.dueMonthsCount * 30,
          detail,
        });
      }
    }
    return items.sort((a, b) => b.overdueDays - a.overdueDays || b.amount - a.amount);
  }, [metrics.pendingByPerson]);

  const interestOverdueItems = useMemo<UnifiedOverdueItem[]>(() => {
    const items: UnifiedOverdueItem[] = [];
    for (const loan of data.loans) {
      if (loan.status !== 'active') continue;
      const sum = getLoanLiveSummary(loan);
      const isPastMonth =
        sum.interestBalanceDue > 0 &&
        Boolean(sum.overdueSinceDate && sum.overdueSinceDate.slice(0, 7) < currentYM);
      if (isPastMonth) {
        const sincePart = sum.overdueSinceDate
          ? `since ${formatShortDate(sum.overdueSinceDate)}`
          : '';
        items.push({
          id: `loan_${loan.id}`,
          kind: 'loan',
          memberId: loan.memberId,
          loanId: loan.id,
          name: loan.borrowerName,
          phone: loan.borrowerPhone,
          amount: sum.interestBalanceDue,
          overdueDays: Math.max(1, sum.overdueMonths) * 30,
          detail: `Due ${sum.overdueMonths} mo${sum.overdueMonths > 1 ? 's' : ''}${sincePart ? ` (${sincePart})` : ''}`,
        });
      }
    }
    return items.sort((a, b) => b.overdueDays - a.overdueDays || b.amount - a.amount);
  }, [data.loans, currentYM]);

  const chitOverdueTotal = useMemo(
    () => chitOverdueItems.reduce((sum, item) => sum + item.amount, 0),
    [chitOverdueItems]
  );

  const interestOverdueTotal = useMemo(
    () => interestOverdueItems.reduce((sum, item) => sum + item.amount, 0),
    [interestOverdueItems]
  );

  const combinedExpected =
    metrics.currentMonthExpected + interest.currentMonthInterestExpected;
  const combinedCollected =
    metrics.currentMonthCollected + interest.currentMonthInterestCollected;
  const combinedPending = Math.max(0, combinedExpected - combinedCollected);

  const progressPct =
    combinedExpected > 0
      ? Math.min(100, Math.round((combinedCollected / combinedExpected) * 100))
      : 0;
  const chitPct =
    metrics.currentMonthExpected > 0
      ? Math.min(
          100,
          Math.round((metrics.currentMonthCollected / metrics.currentMonthExpected) * 100)
        )
      : 0;
  const interestPct =
    interest.currentMonthInterestExpected > 0
      ? Math.min(
          100,
          Math.round(
            (interest.currentMonthInterestCollected / interest.currentMonthInterestExpected) * 100
          )
        )
      : 0;
  const chitSharePct =
    combinedExpected > 0
      ? Math.min(100, (metrics.currentMonthCollected / combinedExpected) * 100)
      : 0;
  const interestSharePct =
    combinedExpected > 0
      ? Math.min(
          100 - chitSharePct,
          (interest.currentMonthInterestCollected / combinedExpected) * 100
        )
      : 0;

  const currentMonthPendingPeopleCount = useMemo(() => {
    const ids = new Set<string>();
    for (const chit of data.chits) {
      if (chit.status !== 'active') continue;
      const curDue = getChitMonthState(chit, chit.currentMonth).remaining;
      if (curDue > 0) ids.add(chit.memberId);
    }
    return ids.size;
  }, [data.chits]);

  // Backup safety check (nudge if real data exists and never backed up or > 7 days old)
  const backupAgeDays = data.settings.lastBackupAt
    ? Math.floor((Date.now() - new Date(data.settings.lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const showBackupWarning =
    !data.isSampleData && data.members.length > 0 && (backupAgeDays === null || backupAgeDays >= 7);

  const netCashThisMonth = combinedExpected - payouts.thisMonthTotal;

  const filteredPending = useMemo(() => {
    const q = pendingSearch.trim().toLowerCase();
    if (!q) return metrics.pendingByPerson;
    return metrics.pendingByPerson.filter(
      (p) => p.memberName.toLowerCase().includes(q) || p.memberPhone.includes(q)
    );
  }, [metrics.pendingByPerson, pendingSearch]);

  const visiblePending =
    showAllPending || pendingSearch.trim().length > 0
      ? filteredPending
      : filteredPending.slice(0, 12);

  const visibleFinishing = showAllFinishing ? finishingChits : finishingChits.slice(0, 4);

  return (
    <div className="list-stack" style={{ gap: 15 }}>
      {data.isSampleData && (
        <div className="sample-banner">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <Sparkles size={16} color="var(--brand-gold-ink-strong)" style={{ marginTop: 2, flexShrink: 0 }} />
            <p className="sample-banner-text">
              <strong>Demo data loaded</strong> (organized by person) so you can explore.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: 'var(--bg-surface)', flexShrink: 0 }}
            onClick={onClearSampleData}
          >
            Start Fresh
          </button>
        </div>
      )}

      {/* Backup Safety Reminder */}
      {showBackupWarning && (
        <div
          className="card"
          style={{
            background: 'var(--brand-gold-soft)',
            borderColor: 'rgba(184, 134, 45, 0.3)',
            padding: '11px 13px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <ShieldAlert size={17} color="var(--brand-gold-ink-strong)" style={{ flexShrink: 0 }} />
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--brand-gold-ink)' }}>
              <strong>
                {backupAgeDays === null
                  ? 'Not backed up yet'
                  : `Last backed up ${backupAgeDays} days ago`}
              </strong>
              {' '}— save a copy to iCloud/Files.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: 'var(--bg-surface)', flexShrink: 0 }}
            onClick={onQuickBackup}
          >
            <Download size={13} />
            Backup
          </button>
        </div>
      )}

      {/* Real-Time Month Sync Banner */}
      {outOfSyncCount > 0 && (
        <div
          className="card"
          style={{
            background: 'var(--brand-primary-soft)',
            borderColor: 'rgba(14, 77, 58, 0.2)',
            padding: '11px 13px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <p style={{ margin: 0, fontSize: 12.8, color: 'var(--brand-primary-text)' }}>
            <strong>{outOfSyncCount} active chit{outOfSyncCount > 1 ? 's' : ''}</strong> can sync to today&apos;s calendar month.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flexShrink: 0 }}
            onClick={onSyncAllMonths}
          >
            <RefreshCw size={13} />
            Sync Now
          </button>
        </div>
      )}

      {/* Period Completed — Good for Delete Banner */}
      {completedForDelete.length > 0 && (() => {
        const goodCount = completedForDelete.filter((x) => x.readiness.isGoodForDelete).length;
        const reviewCount = completedForDelete.length - goodCount;
        const allReady = reviewCount === 0;
        return (
          <div
            className="card list-stack"
            style={{
              background: allReady ? 'var(--status-paid-bg)' : 'var(--status-partial-bg)',
              borderColor: allReady
                ? 'rgba(21, 115, 71, 0.28)'
                : 'rgba(180, 83, 9, 0.28)',
              padding: '11px 13px',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
                {allReady ? (
                  <CheckCircle2
                    size={17}
                    color="var(--status-paid)"
                    style={{ flexShrink: 0, marginTop: 1 }}
                  />
                ) : (
                  <AlertCircle
                    size={17}
                    color="var(--status-partial)"
                    style={{ flexShrink: 0, marginTop: 1 }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13,
                      fontWeight: 700,
                      color: allReady ? 'var(--status-paid)' : 'var(--status-partial)',
                    }}
                  >
                    {completedForDelete.length} Completed Chit
                    {completedForDelete.length > 1 ? 's' : ''} — Good for Delete
                  </p>
                  <p
                    style={{
                      margin: '2px 0 0',
                      fontSize: 11.8,
                      color: allReady ? 'var(--status-paid-ink)' : 'var(--status-partial-ink)',
                    }}
                  >
                    {allReady
                      ? 'Period finished & paid up — check and delete.'
                      : `${goodCount > 0 ? `${goodCount} ready • ` : ''}${reviewCount} need quick check before delete.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ background: 'var(--bg-surface)', flexShrink: 0 }}
                onClick={() => setShowCompletedDeleteList((v) => !v)}
              >
                {showCompletedDeleteList ? 'Hide' : 'Review'}
              </button>
            </div>

            {showCompletedDeleteList && (
              <div
                style={{
                  background: 'var(--bg-surface)',
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                  overflow: 'hidden',
                }}
              >
                {completedForDelete.map((item) => {
                  const r = item.readiness;
                  return (
                    <div
                      key={item.chitId}
                      className="list-row"
                      style={{ padding: '10px 12px' }}
                    >
                      <button
                        type="button"
                        className="row-main"
                        style={{ textAlign: 'left' }}
                        onClick={() => onOpenPerson(item.memberId)}
                      >
                        <p className="row-title" style={{ fontSize: 13.5 }}>
                          {item.memberName}
                          <span
                            className={`badge ${
                              r.isGoodForDelete ? 'badge-paid' : 'badge-partial'
                            }`}
                          >
                            {r.isGoodForDelete ? 'Good for Delete' : 'Check First'}
                          </span>
                        </p>
                        <p className="row-meta num">
                          {item.chitName} • Ended {r.endLabel} •{' '}
                          {r.isGoodForDelete
                            ? `All ${r.durationMonths}/${r.durationMonths} paid`
                            : r.remainingDue > 0
                            ? `${formatINR(r.remainingDue)} unpaid`
                            : 'Payout not marked Paid Out'}
                        </p>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          background: r.isGoodForDelete
                            ? '#dc2626'
                            : 'var(--bg-surface)',
                          color: r.isGoodForDelete ? '#fff' : 'var(--status-pending)',
                          border: r.isGoodForDelete
                            ? 'none'
                            : '1px solid rgba(185, 28, 28, 0.35)',
                          flexShrink: 0,
                          padding: '0 9px',
                        }}
                        aria-label={`Delete ${item.chitName} for ${item.memberName}`}
                        onClick={() => {
                          const warnings: string[] = [];
                          if (r.remainingDue > 0) {
                            warnings.push(`${formatINR(r.remainingDue)} still unpaid`);
                          }
                          if (!r.payoutDone) {
                            warnings.push('payout not marked Paid Out yet');
                          }
                          const warnText =
                            warnings.length > 0
                              ? `\n\nNote: ${warnings.join(' and ')}.`
                              : '';
                          if (
                            window.confirm(
                              `Delete ${item.chitName} for ${item.memberName}?${warnText}`
                            )
                          ) {
                            onDeleteChit(item.chitId);
                          }
                        }}
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Hero Collection Card */}
      <section className="hero-card" aria-label="Monthly collection summary">
        <p className="hero-eyebrow">Active Month Collections • {currentMonthReport.label}</p>
        <div className="hero-amount-row">
          <h1 className="hero-amount num">{formatINR(combinedCollected)}</h1>
          <span className="hero-of num">
            of {formatINR(combinedExpected)} ({progressPct}%)
          </span>
        </div>

        {/* Combined Live Progress Bar (Gold = Chits, Mint = Interest) */}
        <div
          className="progress-track"
          style={{ height: 10, display: 'flex', margin: '12px 0 12px' }}
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            style={{
              width: `${chitSharePct}%`,
              minWidth: metrics.currentMonthCollected > 0 ? 4 : 0,
              height: '100%',
              background: 'linear-gradient(90deg, #e5c478 0%, #f5dfa2 100%)',
              transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          <div
            style={{
              width: `${interestSharePct}%`,
              minWidth: interest.currentMonthInterestCollected > 0 ? 4 : 0,
              height: '100%',
              background: 'linear-gradient(90deg, #34d399 0%, #6ee7b7 100%)',
              transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>

        {/* Clear Chits + Interest Breakdown */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.09)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 12,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            marginBottom: 14,
          }}
        >
          {/* Chits Row */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: '#f5dfa2',
                    flexShrink: 0,
                  }}
                />
                Chits ({metrics.activeChitsCount})
              </span>
              <span className="num" style={{ color: 'rgba(255, 255, 255, 0.92)' }}>
                <strong>{formatINR(metrics.currentMonthCollected)}</strong>
                <span style={{ color: 'rgba(255, 255, 255, 0.65)' }}>
                  {' / '}
                  {formatINR(metrics.currentMonthExpected)} ({chitPct}%)
                </span>
              </span>
            </div>
            <div
              style={{
                height: 5,
                background: 'rgba(255, 255, 255, 0.14)',
                borderRadius: 999,
                marginTop: 5,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${chitPct}%`,
                  minWidth: metrics.currentMonthCollected > 0 ? 4 : 0,
                  height: '100%',
                  borderRadius: 999,
                  background: '#f5dfa2',
                  transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </div>
          </div>

          {/* Interest Row */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: '#6ee7b7',
                    flexShrink: 0,
                  }}
                />
                Interest ({interest.activeLoansCount})
              </span>
              <span className="num" style={{ color: 'rgba(255, 255, 255, 0.92)' }}>
                <strong>{formatINR(interest.currentMonthInterestCollected)}</strong>
                <span style={{ color: 'rgba(255, 255, 255, 0.65)' }}>
                  {' / '}
                  {formatINR(interest.currentMonthInterestExpected)} ({interestPct}%)
                </span>
              </span>
            </div>
            <div
              style={{
                height: 5,
                background: 'rgba(255, 255, 255, 0.14)',
                borderRadius: 999,
                marginTop: 5,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${interestPct}%`,
                  minWidth: interest.currentMonthInterestCollected > 0 ? 4 : 0,
                  height: '100%',
                  borderRadius: 999,
                  background: '#6ee7b7',
                  transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </div>
          </div>
        </div>

        <div className="hero-metrics">
          <div>
            <p className="hero-metric-label">Pending Now</p>
            <p
              className="hero-metric-val num"
              style={{ color: combinedPending > 0 ? '#fca5a5' : '#86efac' }}
            >
              {formatCompactINR(combinedPending)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">People</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {metrics.peopleCount}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Active</p>
            <p className="hero-metric-val num">
              {metrics.activeChitsCount}C • {interest.activeLoansCount}I
            </p>
          </div>
        </div>
      </section>

      {/* Cash Shortfall Signal on Home (Paying > Receiving this month) */}
      {(() => {
        const curCashflow = getMonthCashflowProjection(data, getCurrentYearMonth());
        if (!curCashflow.isShortfall) return null;
        return (
          <button
            type="button"
            className="card card-interactive"
            style={{
              width: '100%',
              textAlign: 'left',
              background: 'var(--status-pending-bg)',
              borderColor: 'rgba(220, 38, 38, 0.34)',
              padding: '11px 13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
            onClick={onOpenPayouts}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
              <AlertCircle
                size={17}
                color="var(--status-pending)"
                style={{ flexShrink: 0, marginTop: 1 }}
              />
              <div style={{ minWidth: 0 }}>
                <p
                  className="num"
                  style={{
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--status-pending)',
                  }}
                >
                  {curCashflow.label}: Paying {formatINR(curCashflow.shortfallAmount)} more than
                  receiving
                </p>
                <p className="row-meta num" style={{ marginTop: 2 }}>
                  Receiving {formatCompactINR(curCashflow.totalReceiving)} vs Paying{' '}
                  {formatCompactINR(curCashflow.totalPaying)} • Tap to review Payouts
                </p>
              </div>
            </div>
            <ArrowRight size={16} color="var(--status-pending)" style={{ flexShrink: 0 }} />
          </button>
        );
      })()}

      {/* Cash-Flow Snapshot (Current Month Only) */}
      <section className="kpi-grid-2" aria-label="Monthly cash flow overview">
        <button
          type="button"
          className="kpi-tile"
          style={{ textAlign: 'left' }}
          onClick={() => setShowMonthlyReport(true)}
        >
          <p className="kpi-label">{currentMonthReport.label} Collected</p>
          <p className="kpi-value num">{formatCompactINR(combinedCollected)}</p>
          <p className="kpi-sub num">
            Payouts Paid: {formatCompactINR(currentMonthReport.payoutsDisbursed)}
          </p>
        </button>
        <div className="kpi-tile">
          <p className="kpi-label">{currentMonthReport.label} Pending</p>
          <p
            className="kpi-value num"
            style={{
              color:
                combinedPending > 0
                  ? 'var(--status-pending)'
                  : 'var(--status-paid)',
            }}
          >
            {formatCompactINR(combinedPending)}
          </p>
          <p className="kpi-sub num">
            {interest.currentMonthInterestPending > 0
              ? `Incl. ${formatCompactINR(interest.currentMonthInterestPending)} interest`
              : `${currentMonthPendingPeopleCount} ${
                  currentMonthPendingPeopleCount === 1 ? 'person' : 'people'
                } due this mo`}
          </p>
        </div>
      </section>

      {/* Monthly Cash-Flow & Mode Breakdown Card */}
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
        onClick={() => setShowMonthlyReport(true)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: 'var(--brand-primary-soft)',
              color: 'var(--brand-primary-text)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <BarChart3 size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p className="row-title">
              {currentMonthReport.label} Report & Cash/UPI Split
            </p>
            <p className="row-meta num">
              UPI {formatCompactINR(currentMonthReport.inflowByMode.UPI)} • Cash{' '}
              {formatCompactINR(currentMonthReport.inflowByMode.Cash)} • Bank{' '}
              {formatCompactINR(currentMonthReport.inflowByMode.Bank)}
            </p>
          </div>
        </div>
        <ArrowRight size={16} color="var(--brand-primary-text)" style={{ flexShrink: 0 }} />
      </button>

      {/* Quick Tools: 6-Month Forecast & Daily Activity Log */}
      <section className="kpi-grid-2" aria-label="Forecast and activity tools">
        <button
          type="button"
          className="card card-interactive"
          style={{
            textAlign: 'left',
            padding: '12px 13px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
          onClick={() => setShowForecast(true)}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--brand-primary-soft)',
              color: 'var(--brand-primary-text)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <TrendingUp size={17} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p className="row-title" style={{ fontSize: 13.5 }}>
              6-Mo Forecast
            </p>
            <p className="row-meta" style={{ fontSize: 11.5 }}>
              In vs Payouts
            </p>
          </div>
        </button>

        <button
          type="button"
          className="card card-interactive"
          style={{
            textAlign: 'left',
            padding: '12px 13px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
          onClick={() => setShowActivityLog(true)}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--brand-gold-soft)',
              color: 'var(--brand-gold-ink-strong)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ClipboardList size={17} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p className="row-title" style={{ fontSize: 13.5 }}>
              Activity Log
            </p>
            <p className="row-meta" style={{ fontSize: 11.5 }}>
              Daily audit feed
            </p>
          </div>
        </button>
      </section>

      {/* Past-Month Due — Chits (Separate from Interest) */}
      {chitOverdueItems.length > 0 && (
        <section>
          <div className="section-header">
            <h2
              className="section-title"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: 'var(--status-pending)',
              }}
            >
              <AlertCircle size={15} />
              Chits Past-Month Due ({chitOverdueItems.length})
            </h2>
            <span
              className="badge badge-pending num"
              style={{ fontWeight: 700 }}
            >
              {formatCompactINR(chitOverdueTotal)}
            </span>
          </div>

          <div
            className="list-card"
            style={{ borderColor: 'rgba(220, 38, 38, 0.28)' }}
          >
            {(showAllChitOverdue
              ? chitOverdueItems
              : chitOverdueItems.slice(0, 5)
            ).map((item) => (
              <div
                key={item.id}
                className="list-row"
                style={{ padding: '10px 12px', gap: 10 }}
              >
                <button
                  type="button"
                  className="row-main"
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => {
                    if (item.memberId) {
                      onOpenPerson(item.memberId);
                    }
                  }}
                >
                  <p className="row-title">{item.name}</p>
                  <p className="row-meta num">{item.detail}</p>
                </button>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  <span
                    className="num"
                    style={{
                      fontWeight: 700,
                      fontSize: 13.5,
                      color: 'var(--status-pending)',
                    }}
                  >
                    {formatINR(item.amount)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{
                      width: 32,
                      height: 32,
                      background: 'var(--status-paid-bg)',
                      color: 'var(--status-paid)',
                      border: '1px solid rgba(21, 128, 61, 0.25)',
                    }}
                    title={`Mark ${formatINR(item.amount)} paid`}
                    aria-label={`Mark ${item.name} overdue chit amount paid`}
                    onClick={() => {
                      if (item.memberId) {
                        onQuickPayAllForPerson(item.memberId);
                      }
                    }}
                  >
                    <Check size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{
                      width: 32,
                      height: 32,
                      background: 'rgba(37, 211, 102, 0.14)',
                      color: '#15803d',
                      border: '1px solid rgba(37, 211, 102, 0.3)',
                    }}
                    title={`Send WhatsApp reminder to ${item.name}`}
                    aria-label={`WhatsApp remind ${item.name}`}
                    onClick={() => {
                      const msg = composeCombinedMemberReminderMessage({
                        memberName: item.name,
                        totalDue: item.amount,
                        organizerName: data.settings.organizerName,
                      });
                      openWhatsApp(item.phone, msg);
                    }}
                  >
                    <MessageCircle size={15} />
                  </button>
                </div>
              </div>
            ))}

            {chitOverdueItems.length > 5 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{
                  width: '100%',
                  borderRadius: 0,
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderBottom: 'none',
                }}
                onClick={() => setShowAllChitOverdue((v) => !v)}
              >
                {showAllChitOverdue
                  ? 'Show Fewer'
                  : `Show All ${chitOverdueItems.length} Chits Past-Month Due`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Past-Month Due — Money Interest (Separate from Chits) */}
      {interestOverdueItems.length > 0 && (
        <section>
          <div className="section-header">
            <h2
              className="section-title"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: 'var(--brand-gold-ink-strong)',
              }}
            >
              <Percent size={15} />
              Interest Past-Month Due ({interestOverdueItems.length})
            </h2>
            <span
              className="badge badge-gold num"
              style={{ fontWeight: 700 }}
            >
              {formatCompactINR(interestOverdueTotal)}
            </span>
          </div>

          <div
            className="list-card"
            style={{ borderColor: 'rgba(184, 134, 45, 0.32)' }}
          >
            {(showAllInterestOverdue
              ? interestOverdueItems
              : interestOverdueItems.slice(0, 5)
            ).map((item) => (
              <div
                key={item.id}
                className="list-row"
                style={{ padding: '10px 12px', gap: 10 }}
              >
                <button
                  type="button"
                  className="row-main"
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => {
                    if (item.memberId) {
                      onOpenPerson(item.memberId);
                    } else {
                      onOpenInterest();
                    }
                  }}
                >
                  <p className="row-title">{item.name}</p>
                  <p className="row-meta num">{item.detail}</p>
                </button>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  <span
                    className="num"
                    style={{
                      fontWeight: 700,
                      fontSize: 13.5,
                      color: 'var(--status-pending)',
                    }}
                  >
                    {formatINR(item.amount)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{
                      width: 32,
                      height: 32,
                      background: 'var(--status-paid-bg)',
                      color: 'var(--status-paid)',
                      border: '1px solid rgba(21, 128, 61, 0.25)',
                    }}
                    title={`Mark ${formatINR(item.amount)} interest paid`}
                    aria-label={`Mark ${item.name} overdue interest paid`}
                    onClick={() => {
                      if (item.loanId) {
                        onQuickPayLoanInterest(item.loanId);
                      }
                    }}
                  >
                    <Check size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{
                      width: 32,
                      height: 32,
                      background: 'rgba(37, 211, 102, 0.14)',
                      color: '#15803d',
                      border: '1px solid rgba(37, 211, 102, 0.3)',
                    }}
                    title={`Send WhatsApp reminder to ${item.name}`}
                    aria-label={`WhatsApp remind ${item.name}`}
                    onClick={() => {
                      const msg = composeCombinedMemberReminderMessage({
                        memberName: item.name,
                        totalDue: item.amount,
                        organizerName: data.settings.organizerName,
                      });
                      openWhatsApp(item.phone, msg);
                    }}
                  >
                    <MessageCircle size={15} />
                  </button>
                </div>
              </div>
            ))}

            {interestOverdueItems.length > 5 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{
                  width: '100%',
                  borderRadius: 0,
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderBottom: 'none',
                }}
                onClick={() => setShowAllInterestOverdue((v) => !v)}
              >
                {showAllInterestOverdue
                  ? 'Show Fewer'
                  : `Show All ${interestOverdueItems.length} Interest Past-Month Due`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Finishing Final Month (1-Tap Mark Settled) */}
      {finishingChits.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Flag size={15} color="var(--brand-primary-text)" />
              Finishing This Month ({finishingChits.length})
            </h2>
            {finishingChits.length > 4 && (
              <button
                type="button"
                className="section-action"
                onClick={() => setShowAllFinishing((v) => !v)}
              >
                {showAllFinishing ? 'Show Less' : `Show All (${finishingChits.length})`}
              </button>
            )}
          </div>

          <div className="list-card">
            {visibleFinishing.map((item) => (
              <div key={item.chitId} className="list-row" style={{ padding: '11px 13px' }}>
                <button
                  type="button"
                  className="row-main"
                  style={{ textAlign: 'left' }}
                  onClick={() => onOpenPerson(item.memberId)}
                >
                  <p className="row-title" style={{ fontSize: 14 }}>
                    {item.memberName}
                    <span className="badge badge-gold num">
                      M{item.currentMonth}/{item.durationMonths}
                    </span>
                  </p>
                  <p className="row-meta num">
                    {item.chitName} • Ends {item.endLabel} •{' '}
                    {item.isFullyPaid ? (
                      <strong style={{ color: 'var(--status-paid)' }}>
                        All {item.durationMonths} paid
                      </strong>
                    ) : (
                      <strong style={{ color: 'var(--status-pending)' }}>
                        {formatINR(item.remainingDue)} left
                      </strong>
                    )}
                  </p>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${item.isFullyPaid ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => onMarkChitSettled(item.chitId)}
                >
                  <CheckCircle2 size={14} />
                  Settle
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Payouts Calendar & Monthly Cash-Flow Check */}
      {payouts.items.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={15} color="var(--brand-primary-text)" />
              Scheduled Payouts ({payouts.items.length})
            </h2>
          </div>

          <div className="card list-stack" style={{ gap: 10 }}>
            {payouts.thisMonthTotal > 0 && (
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 11,
                  padding: '9px 11px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                }}
              >
                <div>
                  <p className="kpi-label">This Mo Inflow</p>
                  <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>
                    {formatCompactINR(combinedExpected)}
                  </p>
                </div>
                <div>
                  <p className="kpi-label">Payouts Due</p>
                  <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 13, color: 'var(--brand-gold-ink-strong)' }}>
                    {formatCompactINR(payouts.thisMonthTotal)}
                  </p>
                </div>
                <div>
                  <p className="kpi-label">{netCashThisMonth >= 0 ? 'Cash Surplus' : 'Cash Needed'}</p>
                  <p
                    className="num"
                    style={{
                      margin: 0,
                      fontWeight: 700,
                      fontSize: 13,
                      color: netCashThisMonth >= 0 ? 'var(--status-paid)' : 'var(--status-pending)',
                    }}
                  >
                    {netCashThisMonth >= 0 ? '+' : ''}
                    {formatCompactINR(netCashThisMonth)}
                  </p>
                </div>
              </div>
            )}

            <div className="list-stack" style={{ gap: 0 }}>
              {payouts.items.slice(0, 6).map((item) => (
                <button
                  key={item.chitId}
                  type="button"
                  className="list-row"
                  style={{ width: '100%', textAlign: 'left', padding: '10px 2px' }}
                  onClick={() => onOpenPerson(item.memberId)}
                >
                  <div className="row-main">
                    <p className="row-title" style={{ fontSize: 14 }}>
                      {item.memberName}
                    </p>
                    <p className="row-meta num">
                      {item.chitName} • Est. {formatINR(item.estimatedPayout)}
                    </p>
                  </div>
                  <span
                    className={`badge ${
                      item.isCurrentMonth
                        ? 'badge-gold'
                        : item.isPastMonth
                        ? 'badge-pending'
                        : 'badge-brand'
                    }`}
                  >
                    {item.scheduledLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Pending Dues — Strictly By Person (with 1-tap Pay All + Reminder Queue + Show All) */}
      <section>
        <div className="section-header" style={{ flexWrap: 'wrap', gap: 6 }}>
          <h2 className="section-title">
            Pending Dues ({metrics.pendingByPerson.length}{' '}
            {metrics.pendingByPerson.length === 1 ? 'person' : 'people'})
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {metrics.pendingByPerson.length > 0 && (
              <button
                type="button"
                className="btn btn-whatsapp btn-sm"
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                onClick={() => setShowReminderQueue(true)}
              >
                <MessageCircle size={13} />
                Remind Queue
              </button>
            )}
            <button type="button" className="section-action" onClick={onOpenAddChit}>
              <Plus size={15} />
              Add
            </button>
          </div>
        </div>

        {metrics.pendingByPerson.length > 8 && (
          <div className="search-box" style={{ marginBottom: 8 }}>
            <Search size={15} />
            <input
              type="search"
              value={pendingSearch}
              onChange={(e) => setPendingSearch(e.target.value)}
              placeholder="Filter pending people..."
            />
          </div>
        )}

        {metrics.pendingByPerson.length === 0 ? (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CheckCircle2 size={24} color="var(--status-paid)" />
            <div>
              <p className="row-title">All caught up!</p>
              <p className="row-meta">No pending chit payments right now.</p>
            </div>
          </div>
        ) : (
          <div className="list-stack" style={{ gap: 8 }}>
            <div className="list-card">
              {visiblePending.map((entry) => {
                const isMulti = entry.pendingMonthsCount > 1;
                const sinceShort = entry.dueSinceLabel.replace(' 20', ' ');
                return (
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
                        <span
                          className={`badge ${
                            entry.hasPastMonthOverdue ? 'badge-pending' : 'badge-partial'
                          } num`}
                        >
                          {entry.dueMonthsCount} mo{entry.dueMonthsCount > 1 ? 's' : ''} due
                        </span>
                      </p>
                      <p className="row-meta num">
                        {entry.dueMonthsCount > 1
                          ? `Due for ${entry.dueMonthsCount} months (since ${sinceShort})`
                          : `Due 1 month (${sinceShort}) • ${entry.firstPending.chitName}`}
                      </p>
                    </button>
                    <div className="row-right">
                      <span
                        className="num"
                        style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--status-pending)' }}
                      >
                        {formatINR(entry.totalDue)}
                      </span>
                      <div style={{ display: 'flex', gap: 5 }}>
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
                        {isMulti ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{
                              background: 'var(--status-paid-bg)',
                              color: 'var(--status-paid)',
                              padding: '0 9px',
                              fontWeight: 700,
                            }}
                            title={`1-Tap Pay All (${formatINR(entry.totalDue)})`}
                            aria-label={`Mark all dues paid for ${entry.memberName}`}
                            onClick={() => onQuickPayAllForPerson(entry.memberId)}
                          >
                            <CheckCheck size={14} />
                            All
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{
                              background: 'var(--status-paid-bg)',
                              color: 'var(--status-paid)',
                              padding: '0 9px',
                            }}
                            title="1-Tap Mark Paid in Full"
                            aria-label={`Mark ${entry.memberName} paid in full`}
                            onClick={() =>
                              onQuickPayFull(entry.firstPending.chitId, entry.firstPending.month)
                            }
                          >
                            <Check size={14} />
                          </button>
                        )}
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
                );
              })}
            </div>

            {filteredPending.length > 12 && !pendingSearch.trim() && (
              <button
                type="button"
                className="btn btn-outline btn-full btn-sm"
                onClick={() => setShowAllPending((v) => !v)}
              >
                {showAllPending
                  ? 'Show Fewer Pending'
                  : `Show All ${filteredPending.length} Pending People`}
              </button>
            )}
          </div>
        )}
      </section>

      {/* First-run Empty State when no people have been added yet */}
      {data.members.length === 0 && (
        <section>
          <div className="empty-state">
            <Users size={28} color="var(--brand-primary-text)" />
            <h3>No People Added Yet</h3>
            <p>Add a person and attach their ₹1L, ₹2L, ₹5L, ₹10L, or custom chits directly.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenAddChit}>
              <Plus size={16} />
              Add Person &amp; Chit
            </button>
          </div>
        </section>
      )}

      <Suspense fallback={null}>
        {showReminderQueue && (
          <ReminderQueueSheet
            open={showReminderQueue}
            pendingPeople={metrics.pendingByPerson}
            organizerName={data.settings.organizerName}
            onClose={() => setShowReminderQueue(false)}
            onShowToast={onShowToast}
          />
        )}

        {showMonthlyReport && (
          <MonthlyReportSheet
            open={showMonthlyReport}
            data={data}
            onClose={() => setShowMonthlyReport(false)}
            onShowToast={onShowToast}
          />
        )}

        {showForecast && (
          <ForecastSheet
            open={showForecast}
            onClose={() => setShowForecast(false)}
            data={data}
          />
        )}

        {showActivityLog && (
          <ActivityLogSheet
            open={showActivityLog}
            onClose={() => setShowActivityLog(false)}
            data={data}
            onOpenPerson={onOpenPerson}
          />
        )}
      </Suspense>
    </div>
  );
};
