import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Copy, MessageCircle } from 'lucide-react';
import type { Member, MoneyLoan, PersonChit } from '../types';
import {
  formatINR,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitMonthState,
  todayISO,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import { openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface PendingInterestSheetProps {
  open: boolean;
  member: Member;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

function getMonthDiff(fromYM: string, toYM: string): number {
  const [fy, fm] = fromYM.split('-').map(Number);
  const [ty, tm] = toYM.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  return Math.max(0, (ty - fy) * 12 + (tm - fm));
}

function parseNum(raw: string): number {
  const clean = raw.replace(/,/g, '').trim();
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const PendingInterestSheet: React.FC<PendingInterestSheetProps> = ({
  open,
  member,
  chits,
  loans,
  organizerName,
  onClose,
  onShowToast,
}) => {
  const curYM = useMemo(() => todayISO().slice(0, 7), []);
  const [mode, setMode] = useState<'aging' | 'flat'>('aging');
  const [rateStr, setRateStr] = useState('3');
  const [flatInterestStr, setFlatInterestStr] = useState('');
  const [tillYM, setTillYM] = useState(curYM);

  useEffect(() => {
    if (!open) return;
    setTillYM(curYM);
    setRateStr('3');
    setFlatInterestStr('');
    setMode('aging');
  }, [open, member.id, curYM]);

  const rateNum = parseNum(rateStr);
  const effectiveTillYM = tillYM || curYM;
  const tillLabel = useMemo(() => getCalendarMonthLabel(effectiveTillYM, 1), [effectiveTillYM]);
  const shortTill = tillLabel.replace(' 20', ' ');

  // Group all unpaid active chit installments by calendar month (Jun -> Dec = 6m, Jul -> Dec = 5m, ...)
  const calc = useMemo(() => {
    const byYM = new Map<string, { amount: number; count: number }>();
    let chitPending = 0;

    for (const c of chits) {
      if (c.status !== 'active') continue;
      for (let m = 1; m <= c.currentMonth; m++) {
        const st = getChitMonthState(c, m);
        if (st.remaining > 0) {
          const ym = getCalendarYearMonth(c.startMonth, m);
          const prev = byYM.get(ym) ?? { amount: 0, count: 0 };
          byYM.set(ym, { amount: prev.amount + st.remaining, count: prev.count + 1 });
          chitPending += st.remaining;
        }
      }
    }

    let loanInterestDue = 0;
    for (const l of loans) {
      if (l.status !== 'active') continue;
      const sum = getLoanLiveSummary(l);
      if (sum.interestBalanceDue > 0) loanInterestDue += sum.interestBalanceDue;
    }

    const totalPending = chitPending + loanInterestDue;
    const rows = Array.from(byYM.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([ym, info]) => {
        const months = getMonthDiff(ym, effectiveTillYM);
        const interest = Math.round((info.amount * rateNum * months) / 100);
        const label = getCalendarMonthLabel(ym, 1);
        return {
          ym,
          label,
          shortLabel: label.replace(' 20', ' '),
          amount: info.amount,
          chitCount: info.count,
          months,
          interest,
          total: info.amount + interest,
        };
      });

    const agingInterest = rows.reduce((sum, r) => sum + r.interest, 0);
    const interest =
      mode === 'flat'
        ? Math.round(parseNum(flatInterestStr))
        : rows.length > 0
        ? agingInterest
        : Math.round((totalPending * rateNum) / 100);
    const grandTotal = totalPending + interest;

    return {
      rows,
      chitPending,
      loanInterestDue,
      totalPending,
      interest,
      grandTotal,
    };
  }, [chits, loans, effectiveTillYM, rateNum, mode, flatInterestStr]);

  const buildShareText = (): string => {
    const lines: string[] = [
      `Namaste ${member.name} garu,`,
      '',
      'PENDING AMOUNT & INTEREST BREAKDOWN',
      '------------------------------------',
    ];

    if (mode === 'aging' && calc.rows.length > 0) {
      for (const r of calc.rows) {
        if (r.months > 0) {
          lines.push(
            `- ${r.shortLabel} to ${shortTill} (${r.months}m): ${formatINR(r.amount)} x ${rateNum}% x ${r.months}m = +${formatINR(r.interest)} (Total ${formatINR(r.total)})`
          );
        } else {
          lines.push(`- ${r.shortLabel} (Current, 0m): ${formatINR(r.amount)} = +₹0`);
        }
      }
      if (calc.loanInterestDue > 0) {
        lines.push(`- Loan Interest Pending: ${formatINR(calc.loanInterestDue)}`);
      }
      lines.push('------------------------------------');
      lines.push(`Original Pending  : ${formatINR(calc.totalPending)}`);
      lines.push(`Interest (${rateNum}%/mo) : +${formatINR(calc.interest)}`);
      lines.push(`TOTAL PAYABLE     : *${formatINR(calc.grandTotal)}*`);
    } else {
      lines.push(`Original Pending : ${formatINR(calc.totalPending)}`);
      lines.push(`Interest Added   : +${formatINR(calc.interest)}`);
      lines.push('------------------------------------');
      lines.push(`TOTAL PAYABLE    : *${formatINR(calc.grandTotal)}*`);
    }

    lines.push('');
    lines.push('Please clear at the earliest. Thank you!');
    if (organizerName) lines.push(`- ${organizerName}`);
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      onShowToast?.('Copied interest calculation breakdown');
    } catch {
      onShowToast?.('Could not copy to clipboard');
    }
  };

  const handleWhatsApp = () => {
    openWhatsApp(member.phone, buildShareText());
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Pending Interest Calculator">
      <div className="list-stack" style={{ gap: 12 }}>
        {/* Person Context Banner */}
        <div
          className="card"
          style={{
            background: 'var(--bg-subtle)',
            padding: '10px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p className="row-title" style={{ fontSize: 14.5 }}>
              <Calculator size={14} color="var(--brand-primary-text)" />
              {member.name}
            </p>
            <p className="row-meta num">
              {calc.rows.length > 0
                ? `${calc.rows.length} pending month${calc.rows.length > 1 ? 's' : ''} (since ${calc.rows[0].label}) • Till ${tillLabel}`
                : calc.totalPending > 0
                ? 'Overdue balance detected'
                : 'No current pending amount'}
            </p>
          </div>
          <span className="badge badge-pending num" style={{ fontSize: 12, flexShrink: 0 }}>
            Due {formatINR(calc.totalPending)}
          </span>
        </div>

        {/* Mode Switcher */}
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${mode === 'aging' ? 'active' : ''}`}
            onClick={() => setMode('aging')}
          >
            Month-by-Month ({calc.rows.length})
          </button>
          <button
            type="button"
            className={`segmented-btn ${mode === 'flat' ? 'active' : ''}`}
            onClick={() => setMode('flat')}
          >
            Flat ₹ Interest
          </button>
        </div>

        {/* Rate & Till Month Controls */}
        {mode === 'aging' ? (
          <div className="list-stack" style={{ gap: 8 }}>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="pi-rate">
                  Interest Rate (%/mo)
                </label>
                <input
                  id="pi-rate"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={rateStr}
                  onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="e.g. 3"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="pi-till">
                  Calculate Till Month
                </label>
                <input
                  id="pi-till"
                  type="month"
                  className="field-input num"
                  value={effectiveTillYM}
                  onChange={(e) => setTillYM(e.target.value || curYM)}
                />
              </div>
            </div>

            {/* Quick Rate Chips */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-muted)' }}>
                Quick Rate:
              </span>
              {['1', '1.5', '2', '2.5', '3'].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`btn btn-sm num ${rateStr === r ? 'btn-primary' : 'btn-outline'}`}
                  style={{ minHeight: 26, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => setRateStr(r)}
                >
                  {r}%/mo
                </button>
              ))}
            </div>

            {/* Month-by-Month Breakdown Card */}
            {calc.rows.length > 0 && (
              <div className="list-card">
                {calc.rows.map((r) => (
                  <div key={r.ym} className="list-row" style={{ padding: '9px 11px' }}>
                    <div className="row-main">
                      <p className="row-title num" style={{ fontSize: 13 }}>
                        {r.shortLabel} → {shortTill}{' '}
                        <span
                          className={`badge ${r.months > 0 ? 'badge-gold' : 'badge-upcoming'} num`}
                        >
                          {r.months > 0 ? `${r.months} mo${r.months > 1 ? 's' : ''}` : 'Current (0m)'}
                        </span>
                      </p>
                      <p className="row-meta num" style={{ fontSize: 11.5 }}>
                        {r.months > 0
                          ? `${formatINR(r.amount)} × ${rateNum}% × ${r.months}m = +${formatINR(r.interest)} int`
                          : `${formatINR(r.amount)} • No interest for current month`}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span
                        className="num"
                        style={{
                          display: 'block',
                          fontWeight: 700,
                          fontSize: 13.5,
                          color: 'var(--ink-primary)',
                        }}
                      >
                        {formatINR(r.total)}
                      </span>
                      {r.interest > 0 && (
                        <span
                          className="num"
                          style={{
                            display: 'block',
                            fontSize: 10.8,
                            fontWeight: 700,
                            color: 'var(--brand-gold-ink-strong)',
                          }}
                        >
                          +{formatINR(r.interest)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {calc.loanInterestDue > 0 && (
                  <div className="list-row" style={{ padding: '9px 11px' }}>
                    <div className="row-main">
                      <p className="row-title" style={{ fontSize: 13 }}>
                        Loan Interest Pending
                      </p>
                      <p className="row-meta" style={{ fontSize: 11.5 }}>
                        No extra interest charged on loan interest
                      </p>
                    </div>
                    <span className="num" style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {formatINR(calc.loanInterestDue)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="field-group">
            <label className="field-label" htmlFor="pi-flat">
              Flat Interest Amount (₹)
            </label>
            <input
              id="pi-flat"
              type="text"
              inputMode="decimal"
              className="field-input num"
              value={flatInterestStr}
              onChange={(e) => setFlatInterestStr(e.target.value.replace(/[^0-9.,]/g, ''))}
              placeholder="Enter flat interest ₹"
            />
          </div>
        )}

        {/* Clear Explanation & Final Total Card */}
        <div
          className="card list-stack"
          style={{
            background: 'var(--brand-gold-soft)',
            borderColor: 'rgba(184, 134, 45, 0.36)',
            padding: '13px 14px',
            gap: 8,
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 11.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: 'var(--brand-gold-ink)',
            }}
          >
            Calculation Summary
          </p>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
            <span style={{ color: 'var(--ink-secondary)' }}>Original Pending Amount</span>
            <strong className="num">{formatINR(calc.totalPending)}</strong>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
            <span style={{ color: 'var(--ink-secondary)' }}>
              + Interest ({mode === 'aging' ? `${rateNum}%/mo till ${shortTill}` : 'Flat'})
            </span>
            <strong className="num" style={{ color: 'var(--brand-gold-ink-strong)' }}>
              +{formatINR(calc.interest)}
            </strong>
          </div>

          <div
            style={{
              height: 1,
              background: 'rgba(184, 134, 45, 0.28)',
              margin: '2px 0',
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink-primary)' }}>
              Total After Interest
            </span>
            <span
              className="num"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 21,
                fontWeight: 800,
                color: 'var(--brand-gold-ink-strong)',
              }}
            >
              {formatINR(calc.grandTotal)}
            </span>
          </div>

          <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', margin: 0 }}>
            {mode === 'aging' && calc.rows.length > 0
              ? `Installment-wise Simple Interest: Each unpaid month earns ${rateNum}%/mo up to ${tillLabel} (${calc.rows[0].shortLabel} = ${calc.rows[0].months}m, each following month 1m less).`
              : `Formula: ${formatINR(calc.totalPending)} pending + ${formatINR(calc.interest)} interest = ${formatINR(calc.grandTotal)}.`}
          </p>
        </div>

        {/* Action Buttons: Share Explanation on WhatsApp or Copy */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className="btn btn-whatsapp"
            disabled={calc.totalPending <= 0}
            onClick={handleWhatsApp}
          >
            <MessageCircle size={16} />
            Send WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={calc.totalPending <= 0}
            onClick={() => void handleCopy()}
          >
            <Copy size={16} />
            Copy Summary
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
