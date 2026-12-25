import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Copy, MessageCircle, X } from 'lucide-react';
import type { InterestRateUnit, Member, MoneyLoan, PersonChit } from '../types';
import {
  formatINR,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitMonthState,
  todayISO,
} from '../utils/chitMath';
import {
  calculateDuration,
  calculateInterest,
  formatShortDate,
  getLoanLiveSummary,
} from '../utils/interestMath';
import { openWhatsApp } from '../utils/whatsapp';

interface PendingInterestBoxProps {
  member: Member;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

interface OverdueInstallment {
  id: string;
  title: string;
  monthLabel: string;
  dueDateISO: string;
  remaining: number;
  monthsOverdue: number;
  daysOverdue: number;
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
  const today = useMemo(() => todayISO(), []);

  // Gather every overdue/unpaid chit month + loan interest due for this person
  const overdueData = useMemo(() => {
    const items: OverdueInstallment[] = [];
    let chitPendingTotal = 0;
    let loanInterestDue = 0;

    for (const c of chits) {
      if (c.status !== 'active') continue;
      const chitName = getChitDisplayName(c);
      for (let m = 1; m <= c.currentMonth; m++) {
        const st = getChitMonthState(c, m);
        if (st.remaining > 0) {
          chitPendingTotal += st.remaining;
          const dur = calculateDuration(st.dueDateISO, today);
          items.push({
            id: `${c.id}_m${m}`,
            title: `${chitName} • M${m}`,
            monthLabel: getCalendarMonthLabel(c.startMonth, m),
            dueDateISO: st.dueDateISO,
            remaining: st.remaining,
            monthsOverdue: dur.months,
            daysOverdue: dur.days,
          });
        }
      }
    }

    for (const l of loans) {
      if (l.status !== 'active') continue;
      const sum = getLoanLiveSummary(l);
      if (sum.interestBalanceDue > 0) {
        loanInterestDue += sum.interestBalanceDue;
      }
    }

    items.sort((a, b) => a.dueDateISO.localeCompare(b.dueDateISO));
    const oldest = items[0] ?? null;
    const totalPending = chitPendingTotal + loanInterestDue;

    return {
      items,
      chitPendingTotal,
      loanInterestDue,
      totalPending,
      oldestDueISO: oldest?.dueDateISO ?? today,
      defaultMonths: oldest
        ? Math.max(1, oldest.monthsOverdue + (oldest.daysOverdue >= 15 ? 1 : 0))
        : 1,
    };
  }, [chits, loans, today]);

  const [calcMode, setCalcMode] = useState<'total' | 'itemized'>('total');
  const [amountStr, setAmountStr] = useState(() =>
    overdueData.totalPending > 0 ? String(overdueData.totalPending) : ''
  );
  const [rateStr, setRateStr] = useState('2');
  const [rateUnit, setRateUnit] = useState<InterestRateUnit>('monthly');
  const [durationType, setDurationType] = useState<'months' | 'dates'>('months');
  const [monthsStr, setMonthsStr] = useState(() => String(overdueData.defaultMonths));
  const [extraDaysStr, setExtraDaysStr] = useState('0');
  const [fromDate, setFromDate] = useState(() => overdueData.oldestDueISO);
  const [toDate, setToDate] = useState(today);

  useEffect(() => {
    setAmountStr(overdueData.totalPending > 0 ? String(overdueData.totalPending) : '');
    setMonthsStr(String(overdueData.defaultMonths));
    setExtraDaysStr('0');
    setFromDate(overdueData.oldestDueISO);
    setToDate(today);
    setCalcMode('total');
  }, [member.id, overdueData.totalPending, overdueData.defaultMonths, overdueData.oldestDueISO, today]);

  const rateNum = parseNum(rateStr);
  const monthlyRatePct = rateUnit === 'monthly' ? rateNum : rateNum / 12;

  const totalCalc = useMemo(() => {
    const principal = Math.round(parseNum(amountStr));
    const dur =
      durationType === 'dates'
        ? calculateDuration(fromDate, toDate)
        : {
            months: Math.max(0, Math.floor(Number(monthsStr) || 0)),
            days: Math.max(0, Math.floor(Number(extraDaysStr) || 0)),
          };
    const res = calculateInterest({
      principal,
      ratePercent: rateNum,
      rateUnit,
      calcType: 'simple',
      months: dur.months,
      days: dur.days,
    });
    const interestAmt = res.totalInterest;
    const grandTotal = principal + interestAmt;
    const perMonth = Math.round((principal * monthlyRatePct) / 100);
    const perDay = Math.round(perMonth / 30);

    const durLabel =
      dur.months > 0 && dur.days > 0
        ? `${dur.months} mo${dur.months > 1 ? 's' : ''} ${dur.days}d`
        : dur.months > 0
        ? `${dur.months} month${dur.months > 1 ? 's' : ''}`
        : `${dur.days} day${dur.days !== 1 ? 's' : ''}`;

    return { principal, interestAmt, grandTotal, perMonth, perDay, durLabel };
  }, [amountStr, durationType, fromDate, toDate, monthsStr, extraDaysStr, rateNum, rateUnit, monthlyRatePct]);

  const itemizedCalc = useMemo(() => {
    const rows = overdueData.items.map((item) => {
      const effMonths = item.monthsOverdue;
      const effDays = item.daysOverdue;
      const res = calculateInterest({
        principal: item.remaining,
        ratePercent: rateNum,
        rateUnit,
        calcType: 'simple',
        months: effMonths,
        days: effDays,
      });
      const interest = res.totalInterest;
      const durText =
        effMonths > 0 && effDays > 0
          ? `${effMonths}m ${effDays}d`
          : effMonths > 0
          ? `${effMonths} mo${effMonths > 1 ? 's' : ''}`
          : effDays > 0
          ? `${effDays}d`
          : 'Current';
      return {
        ...item,
        interest,
        totalWithInterest: item.remaining + interest,
        durText,
      };
    });

    const principal = rows.reduce((acc, r) => acc + r.remaining, 0) + overdueData.loanInterestDue;
    const interestAmt = rows.reduce((acc, r) => acc + r.interest, 0);
    const grandTotal = principal + interestAmt;
    const perMonth = Math.round((principal * monthlyRatePct) / 100);
    const perDay = Math.round(perMonth / 30);

    return { rows, principal, interestAmt, grandTotal, perMonth, perDay };
  }, [overdueData.items, overdueData.loanInterestDue, rateNum, rateUnit, monthlyRatePct]);

  const activePrincipal = calcMode === 'itemized' ? itemizedCalc.principal : totalCalc.principal;
  const activeInterest = calcMode === 'itemized' ? itemizedCalc.interestAmt : totalCalc.interestAmt;
  const activeGrandTotal = calcMode === 'itemized' ? itemizedCalc.grandTotal : totalCalc.grandTotal;
  const activePerMonth = calcMode === 'itemized' ? itemizedCalc.perMonth : totalCalc.perMonth;
  const activePerDay = calcMode === 'itemized' ? itemizedCalc.perDay : totalCalc.perDay;
  const rateLabel = `${rateNum}%/${rateUnit === 'monthly' ? 'mo' : 'yr'}`;

  const buildShareText = (): string => {
    const lines: string[] = [
      `Namaste ${member.name} garu,`,
      '',
      'PENDING AMOUNT & INTEREST CALCULATION',
      '------------------------------------',
    ];

    if (calcMode === 'itemized' && itemizedCalc.rows.length > 0) {
      for (const r of itemizedCalc.rows) {
        lines.push(
          `- ${r.monthLabel} (${r.title}): ${formatINR(r.remaining)} + ${formatINR(r.interest)} int (${r.durText}) = ${formatINR(r.totalWithInterest)}`
        );
      }
      if (overdueData.loanInterestDue > 0) {
        lines.push(`- Loan Interest Due: ${formatINR(overdueData.loanInterestDue)}`);
      }
      lines.push('------------------------------------');
      lines.push(`Pending Amount  : ${formatINR(activePrincipal)}`);
      lines.push(`Interest (${rateLabel}): +${formatINR(activeInterest)}`);
      lines.push(`TOTAL PAYABLE   : *${formatINR(activeGrandTotal)}*`);
    } else {
      lines.push(`Pending Amount  : ${formatINR(activePrincipal)}`);
      lines.push(`Interest Rate   : ${rateLabel}`);
      lines.push(
        durationType === 'dates'
          ? `Period          : ${formatShortDate(fromDate)} to ${formatShortDate(toDate)} (${totalCalc.durLabel})`
          : `Period          : ${totalCalc.durLabel}`
      );
      lines.push(`Interest Added  : +${formatINR(activeInterest)}`);
      lines.push('------------------------------------');
      lines.push(`TOTAL PAYABLE   : *${formatINR(activeGrandTotal)}*`);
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
      {/* Inline Header */}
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
          <Calculator size={14} />
          Interest on Pending ({member.name})
        </span>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 26, height: 26, background: 'var(--bg-surface)' }}
          aria-label="Close interest calculator"
          onClick={onClose}
        >
          <X size={13} />
        </button>
      </div>

      {/* Mode Switcher when multiple unpaid installments exist */}
      {overdueData.items.length > 1 && (
        <div className="segmented" style={{ background: 'rgba(255,255,255,0.55)' }}>
          <button
            type="button"
            className={`segmented-btn ${calcMode === 'total' ? 'active' : ''}`}
            style={{ fontSize: 11.5, padding: '5px 8px' }}
            onClick={() => setCalcMode('total')}
          >
            On Total Pending
          </button>
          <button
            type="button"
            className={`segmented-btn ${calcMode === 'itemized' ? 'active' : ''}`}
            style={{ fontSize: 11.5, padding: '5px 8px' }}
            onClick={() => setCalcMode('itemized')}
          >
            Month-by-Month ({overdueData.items.length})
          </button>
        </div>
      )}

      {/* Inputs: Total Pending Mode */}
      {calcMode === 'total' ? (
        <div className="list-stack" style={{ gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
            <div>
              <label
                style={{ display: 'block', fontSize: 10.8, fontWeight: 700, color: 'var(--brand-gold-ink)', marginBottom: 3 }}
              >
                Pending (₹)
              </label>
              <input
                type="text"
                inputMode="decimal"
                className="field-input num"
                style={{ minHeight: 34, padding: '5px 9px', fontSize: 13.5, background: 'var(--bg-surface)' }}
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="Pending ₹"
              />
            </div>
            <div>
              <label
                style={{ display: 'block', fontSize: 10.8, fontWeight: 700, color: 'var(--brand-gold-ink)', marginBottom: 3 }}
              >
                Rate (%)
              </label>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  style={{ flex: 1, minWidth: 0, minHeight: 34, padding: '5px 8px', fontSize: 13.5, background: 'var(--bg-surface)' }}
                  value={rateStr}
                  onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
                />
                <select
                  className="field-select"
                  style={{ width: 64, minHeight: 34, padding: '0 4px', fontSize: 11.5, background: 'var(--bg-surface)' }}
                  value={rateUnit}
                  onChange={(e) => setRateUnit(e.target.value as InterestRateUnit)}
                  aria-label="Rate unit"
                >
                  <option value="monthly">/Mo</option>
                  <option value="yearly">/Yr</option>
                </select>
              </div>
            </div>
          </div>

          {/* Quick Rate Chips */}
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            {['1', '1.5', '2', '2.5', '3'].map((r) => (
              <button
                key={r}
                type="button"
                className={`btn btn-sm num ${rateUnit === 'monthly' && rateStr === r ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  minHeight: 25,
                  padding: '0 7px',
                  fontSize: 11,
                  background: rateUnit === 'monthly' && rateStr === r ? undefined : 'var(--bg-surface)',
                }}
                onClick={() => {
                  setRateUnit('monthly');
                  setRateStr(r);
                }}
              >
                {r}%/mo
              </button>
            ))}
          </div>

          {/* Duration: Months vs Dates */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10.8, fontWeight: 700, color: 'var(--brand-gold-ink)' }}>
              Delay Period
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${durationType === 'months' ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  minHeight: 23,
                  padding: '0 7px',
                  fontSize: 10.8,
                  background: durationType === 'months' ? undefined : 'var(--bg-surface)',
                }}
                onClick={() => setDurationType('months')}
              >
                Months
              </button>
              <button
                type="button"
                className={`btn btn-sm ${durationType === 'dates' ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  minHeight: 23,
                  padding: '0 7px',
                  fontSize: 10.8,
                  background: durationType === 'dates' ? undefined : 'var(--bg-surface)',
                }}
                onClick={() => setDurationType('dates')}
              >
                Dates
              </button>
            </div>
          </div>

          {durationType === 'months' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: 'var(--brand-gold-ink)', marginBottom: 2 }}>
                    Months
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    style={{ minHeight: 32, padding: '4px 9px', fontSize: 13, background: 'var(--bg-surface)' }}
                    value={monthsStr}
                    onChange={(e) => setMonthsStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: 'var(--brand-gold-ink)', marginBottom: 2 }}>
                    Extra Days
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    style={{ minHeight: 32, padding: '4px 9px', fontSize: 13, background: 'var(--bg-surface)' }}
                    value={extraDaysStr}
                    onChange={(e) => setExtraDaysStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {[1, 2, 3, 4, 6, 12].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm num ${monthsStr === String(m) && extraDaysStr === '0' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      minHeight: 24,
                      padding: '0 8px',
                      fontSize: 11,
                      background: monthsStr === String(m) && extraDaysStr === '0' ? undefined : 'var(--bg-surface)',
                    }}
                    onClick={() => {
                      setMonthsStr(String(m));
                      setExtraDaysStr('0');
                    }}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              <div>
                <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: 'var(--brand-gold-ink)', marginBottom: 2 }}>
                  From
                </label>
                <input
                  type="date"
                  className="field-input"
                  style={{ minHeight: 32, padding: '4px 7px', fontSize: 12.2, background: 'var(--bg-surface)' }}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 10.5, fontWeight: 600, color: 'var(--brand-gold-ink)', marginBottom: 2 }}>
                  Till
                </label>
                <input
                  type="date"
                  className="field-input"
                  style={{ minHeight: 32, padding: '4px 7px', fontSize: 12.2, background: 'var(--bg-surface)' }}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Month-by-Month Itemized Breakdown */
        <div className="list-stack" style={{ gap: 7 }}>
          <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--brand-gold-ink)' }}>Rate:</span>
            <input
              type="text"
              inputMode="decimal"
              className="field-input num"
              style={{ width: 54, minHeight: 28, padding: '3px 7px', fontSize: 12.5, background: 'var(--bg-surface)' }}
              value={rateStr}
              onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
            />
            <select
              className="field-select"
              style={{ width: 64, minHeight: 28, padding: '0 4px', fontSize: 11.5, background: 'var(--bg-surface)' }}
              value={rateUnit}
              onChange={(e) => setRateUnit(e.target.value as InterestRateUnit)}
            >
              <option value="monthly">%/mo</option>
              <option value="yearly">%/yr</option>
            </select>
            {['1.5', '2', '3'].map((r) => (
              <button
                key={r}
                type="button"
                className={`btn btn-sm num ${rateUnit === 'monthly' && rateStr === r ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  minHeight: 25,
                  padding: '0 7px',
                  fontSize: 11,
                  background: rateUnit === 'monthly' && rateStr === r ? undefined : 'var(--bg-surface)',
                }}
                onClick={() => {
                  setRateUnit('monthly');
                  setRateStr(r);
                }}
              >
                {r}%
              </button>
            ))}
          </div>

          <div
            className="list-stack"
            style={{
              gap: 4,
              background: 'var(--bg-surface)',
              borderRadius: 10,
              padding: '7px 9px',
            }}
          >
            {itemizedCalc.rows.map((r) => (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11.8,
                }}
              >
                <span style={{ color: 'var(--ink-secondary)', minWidth: 0 }}>
                  <strong>{r.monthLabel}</strong> ({r.durText}): {formatINR(r.remaining)} +{' '}
                  <span style={{ color: 'var(--brand-gold-ink-strong)', fontWeight: 700 }}>
                    {formatINR(r.interest)}
                  </span>
                </span>
                <strong className="num" style={{ flexShrink: 0 }}>
                  {formatINR(r.totalWithInterest)}
                </strong>
              </div>
            ))}
            {overdueData.loanInterestDue > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.8 }}>
                <span style={{ color: 'var(--ink-secondary)' }}>Loan Interest Due</span>
                <strong className="num">{formatINR(overdueData.loanInterestDue)}</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Result Box Right Inside the Card */}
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
          <span style={{ color: 'var(--ink-secondary)' }}>Pending Amount</span>
          <strong className="num">{formatINR(activePrincipal)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>
            + Interest ({rateLabel}
            {calcMode === 'total' ? ` × ${totalCalc.durLabel}` : ''})
          </span>
          <strong className="num" style={{ color: 'var(--brand-gold-ink-strong)' }}>
            +{formatINR(activeInterest)}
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
              fontSize: 18.5,
              fontWeight: 800,
              color: 'var(--brand-gold-ink-strong)',
            }}
          >
            {formatINR(activeGrandTotal)}
          </span>
        </div>
        <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
          {calcMode === 'total'
            ? `${formatINR(activePrincipal)} × ${rateLabel} (${totalCalc.durLabel}) = +${formatINR(activeInterest)} → ${formatINR(activeGrandTotal)}`
            : `Calculated per overdue month at ${rateLabel}`}
          {activePerMonth > 0 ? ` • +${formatINR(activePerMonth)}/mo (₹${activePerDay}/day)` : ''}
        </p>
      </div>

      {/* Share / Copy Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button
          type="button"
          className="btn btn-whatsapp btn-sm"
          style={{ minHeight: 33 }}
          disabled={activePrincipal <= 0}
          onClick={() => openWhatsApp(member.phone, buildShareText())}
        >
          <MessageCircle size={14} />
          Send WhatsApp
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ minHeight: 33, background: 'var(--bg-surface)' }}
          disabled={activePrincipal <= 0}
          onClick={() => void handleCopy()}
        >
          <Copy size={14} />
          Copy Breakdown
        </button>
      </div>
    </div>
  );
};
