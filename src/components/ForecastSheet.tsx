import React, { useMemo, useState } from 'react';
import { AlertCircle, Calendar, CheckCircle2 } from 'lucide-react';
import type { AppData } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCalendarYearMonth,
  getCurrentYearMonth,
  getMonthCashflowProjection,
} from '../utils/chitMath';
import { BottomSheet } from './BottomSheet';

interface ForecastSheetProps {
  open: boolean;
  onClose: () => void;
  data: AppData;
}

export const ForecastSheet: React.FC<ForecastSheetProps> = ({ open, onClose, data }) => {
  const [monthsAhead, setMonthsAhead] = useState<6 | 12>(6);

  const curYM = useMemo(() => getCurrentYearMonth(), []);

  const rows = useMemo(() => {
    const list = [];
    for (let i = 0; i < monthsAhead; i++) {
      const ym = getCalendarYearMonth(curYM, i + 1);
      list.push(getMonthCashflowProjection(data, ym));
    }
    return list;
  }, [data, curYM, monthsAhead]);

  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let shortfallCount = 0;
    for (const r of rows) {
      totalIn += r.totalReceiving;
      totalOut += r.totalPaying;
      if (r.isShortfall) shortfallCount += 1;
    }
    return {
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      shortfallCount,
    };
  }, [rows]);

  return (
    <BottomSheet open={open} onClose={onClose} title={`${monthsAhead}-Month Cash-Flow Forecast`}>
      <div className="list-stack" style={{ gap: 12 }}>
        {/* 6 vs 12 Months Switcher */}
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${monthsAhead === 6 ? 'active' : ''}`}
            onClick={() => setMonthsAhead(6)}
          >
            Next 6 Months
          </button>
          <button
            type="button"
            className={`segmented-btn ${monthsAhead === 12 ? 'active' : ''}`}
            onClick={() => setMonthsAhead(12)}
          >
            Next 12 Months
          </button>
        </div>

        {/* Period Summary Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            background: 'var(--bg-subtle)',
            borderRadius: 12,
            padding: '10px 12px',
          }}
        >
          <div>
            <p className="kpi-label">Total Receiving</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--status-paid)' }}>
              {formatCompactINR(totals.totalIn)}
            </p>
          </div>
          <div>
            <p className="kpi-label">Planned Payouts</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--brand-gold-ink-strong)' }}>
              {formatCompactINR(totals.totalOut)}
            </p>
          </div>
          <div>
            <p className="kpi-label">{totals.net >= 0 ? 'Net Surplus' : 'Net Shortfall'}</p>
            <p
              className="num"
              style={{
                margin: 0,
                fontWeight: 800,
                fontSize: 14,
                color: totals.net >= 0 ? 'var(--status-paid)' : 'var(--status-pending)',
              }}
            >
              {totals.net >= 0 ? '+' : ''}
              {formatCompactINR(totals.net)}
            </p>
          </div>
        </div>

        {totals.shortfallCount > 0 && (
          <div
            style={{
              background: 'var(--status-pending-bg)',
              border: '1px solid rgba(220, 38, 38, 0.3)',
              borderRadius: 11,
              padding: '9px 11px',
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12.5,
              fontWeight: 700,
              color: 'var(--status-pending)',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>
              {totals.shortfallCount} {totals.shortfallCount === 1 ? 'month has' : 'months have'}{' '}
              payouts higher than incoming money.
            </span>
          </div>
        )}

        {/* Month-by-Month Cards */}
        <div className="list-stack" style={{ gap: 8 }}>
          {rows.map((r, idx) => {
            const pctOut =
              r.totalReceiving > 0
                ? Math.min(100, Math.round((r.totalPaying / r.totalReceiving) * 100))
                : r.totalPaying > 0
                ? 100
                : 0;
            return (
              <div
                key={r.yearMonth}
                className="card"
                style={{
                  padding: '11px 13px',
                  borderColor: r.isShortfall ? 'rgba(220, 38, 38, 0.35)' : undefined,
                  background: r.isShortfall ? 'var(--status-pending-bg)' : 'var(--bg-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calendar
                      size={14}
                      color={r.isShortfall ? 'var(--status-pending)' : 'var(--brand-primary-text)'}
                    />
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{r.label}</span>
                    {idx === 0 && <span className="badge badge-gold">Current</span>}
                  </div>
                  <span
                    className="num"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontWeight: 800,
                      fontSize: 13.5,
                      color: r.isShortfall ? 'var(--status-pending)' : 'var(--status-paid)',
                    }}
                  >
                    {r.isShortfall ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
                    {r.isShortfall
                      ? `−${formatINR(r.shortfallAmount)} Shortfall`
                      : `+${formatINR(r.net)} Left`}
                  </span>
                </div>

                <div
                  className="num"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                    color: 'var(--ink-secondary)',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>
                    Receiving: <strong style={{ color: 'var(--ink-primary)' }}>{formatINR(r.totalReceiving)}</strong>
                    {r.expectedInterestInflow > 0 && (
                      <span>
                        {' '}
                        ({formatCompactINR(r.expectedChitInflow)}C + {formatCompactINR(r.expectedInterestInflow)}I)
                      </span>
                    )}
                  </span>
                  <span>
                    Paying:{' '}
                    <strong
                      style={{
                        color: r.isShortfall ? 'var(--status-pending)' : 'var(--ink-primary)',
                      }}
                    >
                      {formatINR(r.totalPaying)}
                    </strong>
                  </span>
                </div>

                <div
                  style={{
                    height: 5,
                    borderRadius: 999,
                    background: 'var(--bg-subtle)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pctOut}%`,
                      minWidth: r.totalPaying > 0 ? 4 : 0,
                      height: '100%',
                      borderRadius: 999,
                      background: r.isShortfall ? 'var(--status-pending)' : 'var(--brand-primary)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
};
