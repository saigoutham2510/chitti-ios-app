import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Copy, MessageCircle, X } from 'lucide-react';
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

interface PendingInterestBoxProps {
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

export const InlinePendingInterestBox: React.FC<PendingInterestBoxProps> = ({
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
    setTillYM(curYM);
    setRateStr('3');
    setFlatInterestStr('');
    setMode('aging');
  }, [member.id, curYM]);

  const rateNum = parseNum(rateStr);
  const tillLabel = useMemo(() => getCalendarMonthLabel(tillYM || curYM, 1), [tillYM, curYM]);

  // Group all unpaid active chit installments by calendar month (Jun -> Dec = 6m, Jul -> Dec = 5m, ...)
  const calc = useMemo(() => {
    const byYM = new Map<string, number>();
    let chitPending = 0;

    for (const c of chits) {
      if (c.status !== 'active') continue;
      for (let m = 1; m <= c.currentMonth; m++) {
        const st = getChitMonthState(c, m);
        if (st.remaining > 0) {
          const ym = getCalendarYearMonth(c.startMonth, m);
          byYM.set(ym, (byYM.get(ym) ?? 0) + st.remaining);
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
      .map(([ym, amount]) => {
        const months = getMonthDiff(ym, tillYM || curYM);
        const interest = Math.round((amount * rateNum * months) / 100);
        return {
          ym,
          label: getCalendarMonthLabel(ym, 1),
          amount,
          months,
          interest,
          total: amount + interest,
        };
      });

    const agingInterest = rows.reduce((sum, r) => sum + r.interest, 0);
    const interest = mode === 'flat' ? Math.round(parseNum(flatInterestStr)) : agingInterest;
    const grandTotal = totalPending + interest;

    return {
      rows,
      chitPending,
      loanInterestDue,
      totalPending,
      interest,
      grandTotal,
    };
  }, [chits, loans, tillYM, curYM, rateNum, mode, flatInterestStr]);

  const buildShareText = (): string => {
    const lines: string[] = [
      `Namaste ${member.name} garu,`,
      '',
      'PENDING AMOUNT & INTEREST BREAKDOWN',
      '------------------------------------',
    ];

    if (mode === 'aging' && calc.rows.length > 0) {
      const shortTill = tillLabel.replace(' 20', ' ');
      for (const r of calc.rows) {
        const shortMo = r.label.replace(' 20', ' ');
        if (r.months > 0) {
          lines.push(
            `- ${shortMo} to ${shortTill} (${r.months}m): ${formatINR(r.amount)} x ${rateNum}% = +${formatINR(r.interest)}`
          );
        } else {
          lines.push(`- ${shortMo} (Current, 0m): ${formatINR(r.amount)} = +₹0`);
        }
      }
      if (calc.loanInterestDue > 0) {
        lines.push(`- Loan Interest Due: ${formatINR(calc.loanInterestDue)}`);
      }
      lines.push('------------------------------------');
      lines.push(`Pending Amount    : ${formatINR(calc.totalPending)}`);
      lines.push(`Interest (${rateNum}%/mo) : +${formatINR(calc.interest)}`);
      lines.push(`TOTAL PAYABLE     : *${formatINR(calc.grandTotal)}*`);
    } else {
      lines.push(`Pending Amount : ${formatINR(calc.totalPending)}`);
      lines.push(`Interest Added : +${formatINR(calc.interest)}`);
      lines.push('------------------------------------');
      lines.push(`TOTAL PAYABLE  : *${formatINR(calc.grandTotal)}*`);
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

  const shortTill = tillLabel.replace(' 20', ' ');

  return (
    <div
      className="list-stack"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 14,
        background: 'var(--brand-gold-soft)',
        border: '1px solid rgba(184, 134, 45, 0.38)',
        gap: 8,
      }}
    >
      {/* Inline Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12.2,
            fontWeight: 800,
            color: 'var(--brand-gold-ink-strong)',
          }}
        >
          <Calculator size={13} />
          Per-Month Aging Interest ({member.name})
        </span>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 25, height: 25, background: 'var(--bg-surface)' }}
          aria-label="Close interest calculator"
          onClick={onClose}
        >
          <X size={13} />
        </button>
      </div>

      {/* Controls: Rate % / Flat ₹ + Till Month */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'inline-flex',
            borderRadius: 8,
            overflow: 'hidden',
            border: '1px solid rgba(184, 134, 45, 0.35)',
            background: 'var(--bg-surface)',
          }}
        >
          <button
            type="button"
            style={{
              padding: '4px 8px',
              fontSize: 11,
              fontWeight: 700,
              background: mode === 'aging' ? 'var(--brand-primary)' : 'transparent',
              color: mode === 'aging' ? '#ffffff' : 'var(--ink-secondary)',
            }}
            onClick={() => setMode('aging')}
          >
            %/mo
          </button>
          <button
            type="button"
            style={{
              padding: '4px 8px',
              fontSize: 11,
              fontWeight: 700,
              background: mode === 'flat' ? 'var(--brand-primary)' : 'transparent',
              color: mode === 'flat' ? '#ffffff' : 'var(--ink-secondary)',
            }}
            onClick={() => setMode('flat')}
          >
            ₹ Flat
          </button>
        </div>

        {mode === 'aging' ? (
          <>
            <input
              type="text"
              inputMode="decimal"
              className="field-input num"
              style={{
                width: 58,
                minHeight: 30,
                padding: '4px 8px',
                fontSize: 13,
                background: 'var(--bg-surface)',
              }}
              value={rateStr}
              onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="3"
              aria-label="Monthly interest percent"
            />
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--brand-gold-ink)' }}>Till</span>
            <input
              type="month"
              className="field-input"
              style={{
                flex: 1,
                minWidth: 120,
                minHeight: 30,
                padding: '3px 7px',
                fontSize: 12,
                background: 'var(--bg-surface)',
              }}
              value={tillYM}
              onChange={(e) => setTillYM(e.target.value || curYM)}
              aria-label="Calculate interest till month"
            />
          </>
        ) : (
          <input
            type="text"
            inputMode="decimal"
            className="field-input num"
            style={{
              flex: 1,
              minHeight: 30,
              padding: '4px 9px',
              fontSize: 13,
              background: 'var(--bg-surface)',
            }}
            value={flatInterestStr}
            onChange={(e) => setFlatInterestStr(e.target.value.replace(/[^0-9.,]/g, ''))}
            placeholder="Enter interest ₹"
          />
        )}
      </div>

      {/* Quick % chips */}
      {mode === 'aging' && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {['1', '1.5', '2', '2.5', '3'].map((r) => (
            <button
              key={r}
              type="button"
              className={`btn btn-sm num ${rateStr === r ? 'btn-primary' : 'btn-outline'}`}
              style={{
                minHeight: 24,
                padding: '0 7px',
                fontSize: 11,
                background: rateStr === r ? undefined : 'var(--bg-surface)',
              }}
              onClick={() => setRateStr(r)}
            >
              {r}%/mo
            </button>
          ))}
        </div>
      )}

      {/* Month-by-Month Aging Breakdown */}
      {mode === 'aging' && calc.rows.length > 0 && (
        <div
          className="list-stack"
          style={{
            gap: 4,
            background: 'var(--bg-surface)',
            borderRadius: 10,
            padding: '7px 9px',
          }}
        >
          {calc.rows.map((r) => (
            <div
              key={r.ym}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
              }}
            >
              <span className="num" style={{ color: 'var(--ink-secondary)', minWidth: 0 }}>
                <strong>
                  {r.label.replace(' 20', ' ')} → {shortTill}
                </strong>{' '}
                ({r.months}m): {formatINR(r.amount)}
              </span>
              <strong
                className="num"
                style={{
                  flexShrink: 0,
                  color: r.interest > 0 ? 'var(--brand-gold-ink-strong)' : 'var(--ink-muted)',
                }}
              >
                +{formatINR(r.interest)}
              </strong>
            </div>
          ))}
          {calc.loanInterestDue > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
              <span style={{ color: 'var(--ink-secondary)' }}>Loan Interest Due</span>
              <strong className="num">{formatINR(calc.loanInterestDue)}</strong>
            </div>
          )}
        </div>
      )}

      {/* Live Result Box */}
      <div
        className="list-stack"
        style={{
          background: 'var(--bg-surface)',
          borderRadius: 11,
          padding: '9px 11px',
          gap: 4,
          border: '1px solid rgba(184, 134, 45, 0.25)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.2 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>Pending Amount</span>
          <strong className="num">{formatINR(calc.totalPending)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.2 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>
            + Interest ({mode === 'aging' ? `${rateNum}%/mo till ${shortTill}` : 'Flat'})
          </span>
          <strong className="num" style={{ color: 'var(--brand-gold-ink-strong)' }}>
            +{formatINR(calc.interest)}
          </strong>
        </div>
        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 13.2, fontWeight: 800, color: 'var(--ink-primary)' }}>
            Total With Interest
          </span>
          <span
            className="num"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 18,
              fontWeight: 800,
              color: 'var(--brand-gold-ink-strong)',
            }}
          >
            {formatINR(calc.grandTotal)}
          </span>
        </div>
      </div>

      {/* Share / Copy Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button
          type="button"
          className="btn btn-whatsapp btn-sm"
          style={{ minHeight: 32 }}
          disabled={calc.totalPending <= 0}
          onClick={() => openWhatsApp(member.phone, buildShareText())}
        >
          <MessageCircle size={13} />
          Send WhatsApp
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ minHeight: 32, background: 'var(--bg-surface)' }}
          disabled={calc.totalPending <= 0}
          onClick={() => void handleCopy()}
        >
          <Copy size={13} />
          Copy Breakdown
        </button>
      </div>
    </div>
  );
};
