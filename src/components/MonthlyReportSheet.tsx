import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Copy, MessageCircle } from 'lucide-react';
import type { AppData } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCurrentYearMonth,
  getMonthlyCashFlowReport,
} from '../utils/chitMath';
import { openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface MonthlyReportSheetProps {
  open: boolean;
  data: AppData;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

function shiftYearMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1;
  const d = new Date(y, m + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const MonthlyReportSheet: React.FC<MonthlyReportSheetProps> = ({
  open,
  data,
  onClose,
  onShowToast,
}) => {
  const [yearMonth, setYearMonth] = useState<string>(() => getCurrentYearMonth());

  const report = useMemo(() => getMonthlyCashFlowReport(data, yearMonth), [data, yearMonth]);

  const modeRows: Array<{ label: 'UPI' | 'Cash' | 'Bank'; amount: number; color: string }> = [
    { label: 'UPI', amount: report.inflowByMode.UPI, color: 'var(--brand-primary-text)' },
    { label: 'Cash', amount: report.inflowByMode.Cash, color: '#b8862d' },
    { label: 'Bank', amount: report.inflowByMode.Bank, color: '#2563eb' },
  ];

  const buildSummaryText = () => {
    return [
      `*Monthly Cash-Flow — ${report.label}*`,
      ``,
      `• Chit Collected: *${formatINR(report.chitCollected)}*`,
      ...(report.interestCollected > 0
        ? [`• Interest Collected: *${formatINR(report.interestCollected)}*`]
        : []),
      ...(report.principalReturned > 0
        ? [`• Principal Returned: *${formatINR(report.principalReturned)}*`]
        : []),
      `• Total Inflow: *${formatINR(report.totalInflow)}*`,
      `• Payouts Given (${report.payoutsCount}): *${formatINR(report.payoutsDisbursed)}*`,
      `• Net Cash Flow: *${report.netCashFlow >= 0 ? '+' : ''}${formatINR(report.netCashFlow)}*`,
      ``,
      `*Inflow by Mode:*`,
      `• UPI: ${formatINR(report.inflowByMode.UPI)}`,
      `• Cash: ${formatINR(report.inflowByMode.Cash)}`,
      `• Bank: ${formatINR(report.inflowByMode.Bank)}`,
    ].join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText());
      onShowToast(`Copied ${report.label} report!`);
    } catch {
      onShowToast('Could not copy automatically.');
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Monthly Cash-Flow Report">
      <div className="list-stack" style={{ gap: 13 }}>
        {/* Month Selector */}
        <div
          className="card"
          style={{
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="icon-btn"
            style={{ width: 34, height: 34 }}
            aria-label="Previous month"
            onClick={() => setYearMonth((ym) => shiftYearMonth(ym, -1))}
          >
            <ChevronLeft size={16} />
          </button>

          <input
            type="month"
            className="field-input"
            style={{
              textAlign: 'center',
              fontWeight: 700,
              maxWidth: 185,
              minHeight: 36,
              padding: '4px 10px',
            }}
            value={yearMonth}
            onChange={(e) => {
              if (e.target.value) setYearMonth(e.target.value);
            }}
          />

          <button
            type="button"
            className="icon-btn"
            style={{ width: 34, height: 34 }}
            aria-label="Next month"
            onClick={() => setYearMonth((ym) => shiftYearMonth(ym, 1))}
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {/* Hero Net Cash Card */}
        <div className="hero-card" style={{ padding: 16 }}>
          <p className="hero-eyebrow">{report.label} Net Cash Flow</p>
          <p
            className="hero-amount num"
            style={{ color: report.netCashFlow >= 0 ? '#86efac' : '#fca5a5' }}
          >
            {report.netCashFlow >= 0 ? '+' : ''}
            {formatINR(report.netCashFlow)}
          </p>

          <div className="hero-metrics" style={{ marginTop: 12 }}>
            <div>
              <p className="hero-metric-label">Total Inflow</p>
              <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
                {formatCompactINR(report.totalInflow)}
              </p>
            </div>
            <div>
              <p className="hero-metric-label">Payouts ({report.payoutsCount})</p>
              <p className="hero-metric-val num">
                {formatCompactINR(report.payoutsDisbursed)}
              </p>
            </div>
            <div>
              <p className="hero-metric-label">Entries</p>
              <p className="hero-metric-val num">{report.transactions.length}</p>
            </div>
          </div>
        </div>

        {/* Inflow Breakdown by Source */}
        <div className="kpi-grid-2">
          <div className="kpi-tile">
            <p className="kpi-label">Chit Collections</p>
            <p className="kpi-value num">{formatCompactINR(report.chitCollected)}</p>
          </div>
          <div className="kpi-tile">
            <p className="kpi-label">Interest & Loans</p>
            <p className="kpi-value num">
              {formatCompactINR(report.interestCollected + report.principalReturned)}
            </p>
          </div>
        </div>

        {/* Payment Mode Breakdown (UPI / Cash / Bank) */}
        <div className="card list-stack" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <p className="row-title" style={{ fontSize: 14.5 }}>
              Inflow by Payment Mode
            </p>
            <span className="helper-text num">{formatINR(report.totalInflow)}</span>
          </div>

          {modeRows.map((row) => {
            const pct =
              report.totalInflow > 0 ? Math.round((row.amount / report.totalInflow) * 100) : 0;
            return (
              <div key={row.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span style={{ fontWeight: 600 }}>{row.label}</span>
                  <span className="num" style={{ fontWeight: 700 }}>
                    {formatINR(row.amount)}{' '}
                    <span style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>({pct}%)</span>
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    background: 'var(--bg-subtle)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      background: row.color,
                      borderRadius: 999,
                    }}
                  />
                </div>
              </div>
            );
          })}

          <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
            <button
              type="button"
              className="btn btn-whatsapp btn-sm"
              style={{ flex: 1 }}
              onClick={() => openWhatsApp('', buildSummaryText())}
            >
              <MessageCircle size={14} />
              Share Summary
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleCopy}>
              <Copy size={14} />
              Copy
            </button>
          </div>
        </div>

        {/* Transactions in Selected Month */}
        <div>
          <p className="field-label" style={{ marginBottom: 6 }}>
            Activity in {report.label} ({report.transactions.length})
          </p>
          {report.transactions.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 16 }}>
              <p className="helper-text">No payments or payouts recorded in {report.label}.</p>
            </div>
          ) : (
            <div className="list-card">
              {report.transactions.slice(0, 40).map((tx) => {
                const isOut = tx.kind === 'payout_out';
                return (
                  <div key={tx.id} className="list-row" style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                      <span
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          background: isOut ? 'var(--brand-gold-soft)' : 'var(--status-paid-bg)',
                          color: isOut ? 'var(--brand-gold-ink-strong)' : 'var(--status-paid)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {isOut ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
                      </span>
                      <div className="row-main">
                        <p className="row-title" style={{ fontSize: 13.5 }}>
                          {tx.personName}
                        </p>
                        <p className="row-meta">
                          {tx.title} • {tx.date}
                        </p>
                      </div>
                    </div>
                    <div className="row-right" style={{ gap: 2 }}>
                      <span
                        className="num"
                        style={{
                          fontWeight: 700,
                          fontSize: 13.5,
                          color: isOut ? 'var(--brand-gold-ink-strong)' : 'var(--status-paid)',
                        }}
                      >
                        {isOut ? '−' : '+'}
                        {formatINR(tx.amount)}
                      </span>
                      <span className="badge badge-brand" style={{ fontSize: 10 }}>
                        {tx.mode}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
