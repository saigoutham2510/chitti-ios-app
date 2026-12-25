import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Copy, MessageCircle, Trash2, X } from 'lucide-react';
import type { Member, MoneyLoan, PersonChit } from '../types';
import { formatINR, todayISO } from '../utils/chitMath';
import { calculateMemberPendingInterest } from '../utils/pendingInterestMath';
import { openWhatsApp } from '../utils/whatsapp';

interface InlinePendingInterestBoxProps {
  member: Member;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
  onUpdateMember: (member: Member) => void;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

function parseNum(raw: string): number {
  const clean = raw.replace(/,/g, '').trim();
  if (!clean) return 0;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const InlinePendingInterestBox: React.FC<InlinePendingInterestBoxProps> = ({
  member,
  chits,
  loans,
  organizerName,
  onUpdateMember,
  onClose,
  onShowToast,
}) => {
  const todayStr = useMemo(() => todayISO(), []);
  const curYM = todayStr.slice(0, 7);
  const saved = member.pendingInterest;

  const [mode, setMode] = useState<'pct' | 'flat'>(() => saved?.mode ?? 'pct');
  const [rateStr, setRateStr] = useState(() =>
    saved?.mode === 'pct' ? String(saved.value) : '3'
  );
  const [flatInterestStr, setFlatInterestStr] = useState(() =>
    saved?.mode === 'flat' ? String(saved.value) : ''
  );
  const [tillYM, setTillYM] = useState(() => saved?.tillMonth || curYM);

  useEffect(() => {
    const s = member.pendingInterest;
    setMode(s?.mode ?? 'pct');
    setRateStr(s?.mode === 'pct' ? String(s.value) : '3');
    setFlatInterestStr(s?.mode === 'flat' ? String(s.value) : '');
    setTillYM(s?.tillMonth || curYM);
  }, [member.id, member.pendingInterest?.updatedAt, curYM]);

  const rateNum = parseNum(rateStr);
  const flatNum = parseNum(flatInterestStr);
  const activeValue = mode === 'pct' ? rateNum : flatNum;
  const effectiveTillYM = tillYM || curYM;

  const calc = useMemo(
    () =>
      calculateMemberPendingInterest({
        chits,
        loans,
        mode,
        value: activeValue,
        tillYM: effectiveTillYM,
        todayStr,
      }),
    [chits, loans, mode, activeValue, effectiveTillYM, todayStr]
  );

  const isSavedAndMatches = Boolean(
    saved &&
      saved.mode === mode &&
      saved.value === activeValue &&
      (saved.tillMonth || curYM) === effectiveTillYM
  );

  const handleSave = (
    nextMode: 'pct' | 'flat' = mode,
    nextVal: number = activeValue,
    nextTill: string = effectiveTillYM,
    quiet = false
  ) => {
    if (!(nextVal > 0)) {
      if (!quiet) onShowToast?.('Enter an interest value first');
      return;
    }
    onUpdateMember({
      ...member,
      pendingInterest: {
        mode: nextMode,
        value: nextVal,
        tillMonth: nextTill !== curYM ? nextTill : undefined,
        updatedAt: new Date().toISOString(),
      },
    });
    if (!quiet) {
      onShowToast?.(
        nextMode === 'pct'
          ? `Saved ${nextVal}%/mo pending interest for ${member.name} ✓`
          : `Saved ${formatINR(Math.round(nextVal))} flat interest for ${member.name} ✓`
      );
    }
  };

  const handleClearSaved = () => {
    onUpdateMember({
      ...member,
      pendingInterest: undefined,
    });
    setMode('pct');
    setRateStr('3');
    setFlatInterestStr('');
    setTillYM(curYM);
    onShowToast?.(`Cleared saved interest for ${member.name}`);
  };

  const buildShareText = (): string => {
    const lines: string[] = [
      `Namaste ${member.name} garu,`,
      '',
      'PENDING AMOUNT & INTEREST BREAKDOWN',
      '------------------------------------',
    ];

    if (mode === 'pct' && calc.rows.length > 0) {
      for (const r of calc.rows) {
        if (r.months > 0) {
          const rangeText =
            r.ym === calc.effectiveTillYM
              ? `${r.shortLabel} (Past 10th, ${r.months}m)`
              : `${r.shortLabel} to ${calc.shortTill} (${r.months}m)`;
          lines.push(
            `- ${rangeText}: ${formatINR(r.amount)} x ${rateNum}% x ${r.months}m = +${formatINR(r.interest)} (Total ${formatINR(r.total)})`
          );
        } else {
          lines.push(`- ${r.shortLabel} (Due by 10th, 0m): ${formatINR(r.amount)} = +₹0`);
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

  return (
    <div
      className="list-stack"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 14,
        background: 'var(--brand-gold-soft)',
        border: '1px solid rgba(184, 134, 45, 0.38)',
        gap: 9,
      }}
    >
      {/* Inline Box Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12.5,
            fontWeight: 800,
            color: 'var(--brand-gold-ink-strong)',
          }}
        >
          <Calculator size={13} />
          Interest Calculator ({member.name})
          {isSavedAndMatches && (
            <span
              className="badge badge-paid"
              style={{ fontSize: 10, padding: '1px 6px', fontWeight: 700 }}
            >
              Saved
            </span>
          )}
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

      {/* Mode Switcher */}
      <div className="segmented" style={{ background: 'rgba(255,255,255,0.55)' }}>
        <button
          type="button"
          className={`segmented-btn ${mode === 'pct' ? 'active' : ''}`}
          style={{ minHeight: 30, fontSize: 12 }}
          onClick={() => setMode('pct')}
        >
          Month-by-Month ({calc.rows.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${mode === 'flat' ? 'active' : ''}`}
          style={{ minHeight: 30, fontSize: 12 }}
          onClick={() => setMode('flat')}
        >
          Flat ₹ Interest
        </button>
      </div>

      {/* Rate & Till Month Controls */}
      {mode === 'pct' ? (
        <div className="list-stack" style={{ gap: 7 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.2, fontWeight: 700, color: 'var(--brand-gold-ink)' }}>
              Rate:
            </span>
            <input
              type="text"
              inputMode="decimal"
              className="field-input num"
              style={{
                width: 56,
                minHeight: 30,
                padding: '3px 8px',
                fontSize: 13,
                background: 'var(--bg-surface)',
              }}
              value={rateStr}
              onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="3"
              aria-label="Monthly interest percent"
            />
            <span style={{ fontSize: 11.2, fontWeight: 700, color: 'var(--brand-gold-ink)' }}>
              %/mo • Till
            </span>
            <input
              type="month"
              className="field-input num"
              style={{
                flex: 1,
                minWidth: 118,
                minHeight: 30,
                padding: '3px 7px',
                fontSize: 12,
                background: 'var(--bg-surface)',
              }}
              value={effectiveTillYM}
              onChange={(e) => setTillYM(e.target.value || curYM)}
              aria-label="Calculate interest till month"
            />
          </div>

          {/* Quick % chips */}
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

          {/* Clear Month-by-Month Explanation Rows (3 columns: Month | Interest | Total) */}
          {calc.rows.length > 0 && (
            <div
              className="list-stack"
              style={{
                gap: 6,
                background: 'var(--bg-surface)',
                borderRadius: 11,
                padding: '9px 10px',
                border: '1px solid rgba(184, 134, 45, 0.22)',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto auto',
                  gap: 10,
                  alignItems: 'center',
                  fontSize: 10.2,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  color: 'var(--brand-gold-ink)',
                }}
              >
                <span>Month</span>
                <span style={{ textAlign: 'right' }}>Interest</span>
                <span style={{ textAlign: 'right', minWidth: 70 }}>Total</span>
              </div>
              {calc.rows.map((r) => (
                <div
                  key={r.ym}
                  className="num"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto auto',
                    gap: 10,
                    alignItems: 'center',
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--ink-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        {r.ym === calc.effectiveTillYM
                          ? r.months > 0
                            ? `${r.shortLabel} (Past 10th)`
                            : r.shortLabel
                          : `${r.shortLabel} → ${calc.shortTill}`}
                      </span>
                      <span
                        className={`badge ${r.months > 0 ? 'badge-gold' : 'badge-upcoming'} num`}
                        style={{ fontSize: 10, padding: '1px 5px' }}
                      >
                        {r.months > 0 ? `${r.months}m` : '0m'}
                      </span>
                    </p>
                    <p
                      className="num"
                      style={{
                        margin: '2px 0 0',
                        fontSize: 10.8,
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {r.months > 0
                        ? `${formatINR(r.amount)} × ${rateNum}% × ${r.months}m`
                        : `${formatINR(r.amount)} • 1st–10th window`}
                    </p>
                  </div>
                  <strong
                    className="num"
                    style={{
                      textAlign: 'right',
                      whiteSpace: 'nowrap',
                      fontSize: 12,
                      color: r.interest > 0 ? 'var(--brand-gold-ink-strong)' : 'var(--ink-muted)',
                    }}
                  >
                    +{formatINR(r.interest)}
                  </strong>
                  <strong
                    className="num"
                    style={{
                      textAlign: 'right',
                      whiteSpace: 'nowrap',
                      minWidth: 70,
                      fontSize: 12.5,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    {formatINR(r.total)}
                  </strong>
                </div>
              ))}
              {/* Bottom Total Row */}
              <div
                className="num"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto auto',
                  gap: 10,
                  alignItems: 'center',
                  paddingTop: 6,
                  borderTop: '1px solid rgba(184, 134, 45, 0.35)',
                  fontSize: 12.2,
                }}
              >
                <div>
                  <strong style={{ color: 'var(--ink-primary)' }}>Total</strong>{' '}
                  <span style={{ fontSize: 10.8, color: 'var(--ink-secondary)' }}>
                    ({formatINR(calc.chitPending)})
                  </span>
                </div>
                <strong
                  style={{
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    color: 'var(--brand-gold-ink-strong)',
                  }}
                >
                  +{formatINR(calc.interest)}
                </strong>
                <strong
                  style={{
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    minWidth: 70,
                    color: 'var(--brand-gold-ink-strong)',
                  }}
                >
                  {formatINR(calc.chitPending + calc.interest)}
                </strong>
              </div>
              {calc.loanInterestDue > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle)',
                    fontSize: 11.8,
                  }}
                >
                  <span style={{ color: 'var(--ink-secondary)' }}>Loan Interest Due</span>
                  <strong className="num">{formatINR(calc.loanInterestDue)}</strong>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <input
          type="text"
          inputMode="decimal"
          className="field-input num"
          style={{
            minHeight: 34,
            padding: '5px 10px',
            fontSize: 13.5,
            background: 'var(--bg-surface)',
          }}
          value={flatInterestStr}
          onChange={(e) => setFlatInterestStr(e.target.value.replace(/[^0-9.,]/g, ''))}
          placeholder="Enter flat interest ₹"
        />
      )}

      {/* Live Calculation Summary Box */}
      <div
        className="list-stack"
        style={{
          background: 'var(--bg-surface)',
          borderRadius: 11,
          padding: '10px 11px',
          gap: 5,
          border: '1px solid rgba(184, 134, 45, 0.25)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>Original Pending Amount</span>
          <strong className="num">{formatINR(calc.totalPending)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>
            + Interest ({mode === 'pct' ? `${rateNum}%/mo till ${calc.shortTill}` : 'Flat'})
          </span>
          <strong className="num" style={{ color: 'var(--brand-gold-ink-strong)' }}>
            +{formatINR(calc.interest)}
          </strong>
        </div>
        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--ink-primary)' }}>
            Total After Interest
          </span>
          <span
            className="num"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 19,
              fontWeight: 800,
              color: 'var(--brand-gold-ink-strong)',
            }}
          >
            {formatINR(calc.grandTotal)}
          </span>
        </div>
        <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
          {mode === 'pct' && calc.rows.length > 0
            ? `Installment-wise Simple Interest (10th due cutoff): each unpaid month earns ${rateNum}%/mo up to ${calc.tillLabel} (${calc.rows[0].shortLabel} = ${calc.rows[0].months}m, each next month 1m less).`
            : `${formatINR(calc.totalPending)} pending + ${formatINR(calc.interest)} interest = ${formatINR(calc.grandTotal)}.`}
        </p>
      </div>

      {/* Save / Clear Row */}
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className={`btn btn-sm ${isSavedAndMatches ? 'btn-secondary' : 'btn-primary'}`}
          style={{ flex: 1, minHeight: 33 }}
          disabled={!(activeValue > 0)}
          onClick={() => handleSave()}
        >
          <Check size={14} />
          {isSavedAndMatches ? 'Saved on Person ✓' : 'Save Interest'}
        </button>
        {saved && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{
              minHeight: 33,
              background: 'var(--bg-surface)',
              color: 'var(--status-pending)',
              borderColor: 'rgba(220, 38, 38, 0.28)',
            }}
            onClick={handleClearSaved}
          >
            <Trash2 size={13} />
            Clear
          </button>
        )}
      </div>

      {/* Share / Copy Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button
          type="button"
          className="btn btn-whatsapp btn-sm"
          style={{ minHeight: 33 }}
          disabled={calc.totalPending <= 0}
          onClick={() => openWhatsApp(member.phone, buildShareText())}
        >
          <MessageCircle size={14} />
          Send WhatsApp
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ minHeight: 33, background: 'var(--bg-surface)' }}
          disabled={calc.totalPending <= 0}
          onClick={() => void handleCopy()}
        >
          <Copy size={14} />
          Copy Breakdown
        </button>
      </div>
    </div>
  );
};
