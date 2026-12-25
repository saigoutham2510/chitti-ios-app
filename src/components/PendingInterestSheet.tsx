import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Copy, MessageCircle } from 'lucide-react';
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
import { BottomSheet } from './BottomSheet';

interface PendingInterestSheetProps {
  open: boolean;
  onClose: () => void;
  member: Member | null;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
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

export const PendingInterestSheet: React.FC<PendingInterestSheetProps> = ({
  open,
  onClose,
  member,
  chits,
  loans,
  organizerName,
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
  const [amountStr, setAmountStr] = useState('');
  const [rateStr, setRateStr] = useState('2');
  const [rateUnit, setRateUnit] = useState<InterestRateUnit>('monthly');
  const [durationType, setDurationType] = useState<'months' | 'dates'>('months');
  const [monthsStr, setMonthsStr] = useState('1');
  const [extraDaysStr, setExtraDaysStr] = useState('0');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);

  useEffect(() => {
    if (!open || !member) return;
    setAmountStr(overdueData.totalPending > 0 ? String(overdueData.totalPending) : '');
    setRateStr('2');
    setRateUnit('monthly');
    setDurationType('months');
    setMonthsStr(String(overdueData.defaultMonths));
    setExtraDaysStr('0');
    setFromDate(overdueData.oldestDueISO);
    setToDate(today);
    setCalcMode('total');
  }, [open, member?.id, overdueData.totalPending, overdueData.defaultMonths, overdueData.oldestDueISO, today]);

  const rateNum = parseNum(rateStr);
  const monthlyRatePct = rateUnit === 'monthly' ? rateNum : rateNum / 12;

  // Compute Flat / Total Pending calculation
  const totalCalc = useMemo(() => {
    const principal = Math.round(parseNum(amountStr));
    const dur =
      durationType === 'dates'
        ? calculateDuration(fromDate, toDate)
        : {
            months: Math.max(0, Math.floor(Number(monthsStr) || 0)),
            days: Math.max(0, Math.floor(Number(extraDaysStr) || 0)),
          };
    const exactMonths = dur.months + dur.days / 30;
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
        ? `${dur.months} mo${dur.months > 1 ? 's' : ''} ${dur.days} day${dur.days > 1 ? 's' : ''}`
        : dur.months > 0
        ? `${dur.months} month${dur.months > 1 ? 's' : ''}`
        : `${dur.days} day${dur.days !== 1 ? 's' : ''}`;

    return {
      principal,
      interestAmt,
      grandTotal,
      perMonth,
      perDay,
      dur,
      exactMonths,
      durLabel,
    };
  }, [amountStr, durationType, fromDate, toDate, monthsStr, extraDaysStr, rateNum, rateUnit, monthlyRatePct]);

  // Compute Month-by-Month Itemized calculation (each missed chit installment charged for its own overdue period)
  const itemizedCalc = useMemo(() => {
    const rows = overdueData.items.map((item) => {
      const effMonths = item.monthsOverdue === 0 && item.daysOverdue === 0 ? 0 : item.monthsOverdue;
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

  if (!member) return null;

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
    const text = buildShareText();
    try {
      await navigator.clipboard.writeText(text);
      onShowToast?.('Copied interest calculation breakdown');
    } catch {
      onShowToast?.('Could not copy to clipboard');
    }
  };

  const handleWhatsApp = () => {
    openWhatsApp(member.phone, buildShareText());
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Pending Interest Calculator"
    >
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
              {overdueData.items.length > 0
                ? `${overdueData.items.length} pending installment${overdueData.items.length > 1 ? 's' : ''} (since ${overdueData.items[0].monthLabel})`
                : overdueData.totalPending > 0
                ? 'Overdue balance detected'
                : 'No current pending — enter any amount to estimate'}
            </p>
          </div>
          <span
            className="badge badge-pending num"
            style={{ fontSize: 12, flexShrink: 0 }}
          >
            Due {formatINR(overdueData.totalPending)}
          </span>
        </div>

        {/* Mode Switcher when multiple unpaid installments exist */}
        {overdueData.items.length > 1 && (
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${calcMode === 'total' ? 'active' : ''}`}
              onClick={() => setCalcMode('total')}
            >
              On Total Pending
            </button>
            <button
              type="button"
              className={`segmented-btn ${calcMode === 'itemized' ? 'active' : ''}`}
              onClick={() => setCalcMode('itemized')}
            >
              Month-by-Month ({overdueData.items.length})
            </button>
          </div>
        )}

        {/* Total Pending Inputs */}
        {calcMode === 'total' && (
          <div className="list-stack" style={{ gap: 10 }}>
            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="pi-amt">
                  Pending Amount (₹)
                </label>
                <input
                  id="pi-amt"
                  type="text"
                  inputMode="decimal"
                  className="field-input num"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="Enter pending ₹"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="pi-rate">
                  Interest Rate (%)
                </label>
                <div style={{ display: 'flex', gap: 5 }}>
                  <input
                    id="pi-rate"
                    type="text"
                    inputMode="decimal"
                    className="field-input num"
                    style={{ flex: 1, minWidth: 0 }}
                    value={rateStr}
                    onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
                  />
                  <select
                    className="field-select"
                    style={{ width: 76, padding: '0 6px', fontSize: 12 }}
                    value={rateUnit}
                    onChange={(e) => setRateUnit(e.target.value as InterestRateUnit)}
                    aria-label="Rate unit"
                  >
                    <option value="monthly">/ Mo</option>
                    <option value="yearly">/ Yr</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Quick Rate Chips */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-muted)' }}>
                Rate:
              </span>
              {['1', '1.5', '2', '2.5', '3'].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`btn btn-sm num ${rateUnit === 'monthly' && rateStr === r ? 'btn-primary' : 'btn-outline'}`}
                  style={{ minHeight: 26, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => {
                    setRateUnit('monthly');
                    setRateStr(r);
                  }}
                >
                  {r}%/mo
                </button>
              ))}
            </div>

            {/* Duration Toggle: Months vs Exact Dates */}
            <div className="list-stack" style={{ gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field-label" style={{ margin: 0 }}>
                  Delay Duration
                </span>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${durationType === 'months' ? 'btn-secondary' : 'btn-outline'}`}
                    style={{ minHeight: 24, padding: '0 8px', fontSize: 11 }}
                    onClick={() => setDurationType('months')}
                  >
                    By Months
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${durationType === 'dates' ? 'btn-secondary' : 'btn-outline'}`}
                    style={{ minHeight: 24, padding: '0 8px', fontSize: 11 }}
                    onClick={() => setDurationType('dates')}
                  >
                    From–To Dates
                  </button>
                </div>
              </div>

              {durationType === 'months' ? (
                <>
                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label" htmlFor="pi-mos">Months</label>
                      <input
                        id="pi-mos"
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={monthsStr}
                        onChange={(e) => setMonthsStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="pi-days">Extra Days</label>
                      <input
                        id="pi-days"
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={extraDaysStr}
                        onChange={(e) => setExtraDaysStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {[1, 2, 3, 4, 6, 12].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`btn btn-sm num ${monthsStr === String(m) && extraDaysStr === '0' ? 'btn-primary' : 'btn-outline'}`}
                        style={{ minHeight: 26, padding: '0 9px', fontSize: 11.5 }}
                        onClick={() => {
                          setMonthsStr(String(m));
                          setExtraDaysStr('0');
                        }}
                      >
                        {m} mo{m > 1 ? 's' : ''}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="field-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="pi-from">From Date</label>
                    <input
                      id="pi-from"
                      type="date"
                      className="field-input"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="pi-to">Till Date</label>
                    <input
                      id="pi-to"
                      type="date"
                      className="field-input"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Itemized Mode Rate Picker + Breakdown List */}
        {calcMode === 'itemized' && (
          <div className="list-stack" style={{ gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="field-label" style={{ margin: 0 }}>Rate:</span>
              <input
                type="text"
                inputMode="decimal"
                className="field-input num"
                style={{ width: 64, minHeight: 32, padding: '4px 8px', fontSize: 13 }}
                value={rateStr}
                onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.]/g, ''))}
              />
              <select
                className="field-select"
                style={{ width: 74, minHeight: 32, padding: '4px 6px', fontSize: 12 }}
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
                  style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => {
                    setRateUnit('monthly');
                    setRateStr(r);
                  }}
                >
                  {r}%
                </button>
              ))}
            </div>

            <div className="list-card">
              {itemizedCalc.rows.map((r) => (
                <div key={r.id} className="list-row" style={{ padding: '9px 11px' }}>
                  <div className="row-main">
                    <p className="row-title" style={{ fontSize: 13 }}>
                      {r.monthLabel} <span className="badge badge-upcoming num">{r.durText}</span>
                    </p>
                    <p className="row-meta num" style={{ fontSize: 11.5 }}>
                      {r.title} • {formatINR(r.remaining)} + {formatINR(r.interest)} int
                    </p>
                  </div>
                  <span className="num" style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink-primary)' }}>
                    {formatINR(r.totalWithInterest)}
                  </span>
                </div>
              ))}
              {overdueData.loanInterestDue > 0 && (
                <div className="list-row" style={{ padding: '9px 11px' }}>
                  <div className="row-main">
                    <p className="row-title" style={{ fontSize: 13 }}>Loan Interest Pending</p>
                    <p className="row-meta" style={{ fontSize: 11.5 }}>No interest charged on interest</p>
                  </div>
                  <span className="num" style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {formatINR(overdueData.loanInterestDue)}
                  </span>
                </div>
              )}
            </div>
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
            <strong className="num">{formatINR(activePrincipal)}</strong>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
            <span style={{ color: 'var(--ink-secondary)' }}>
              + Interest ({rateLabel}
              {calcMode === 'total' ? ` × ${totalCalc.durLabel}` : ' by due date'})
            </span>
            <strong className="num" style={{ color: 'var(--brand-gold-ink-strong)' }}>
              +{formatINR(activeInterest)}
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
              {formatINR(activeGrandTotal)}
            </span>
          </div>

          <p className="helper-text num" style={{ color: 'var(--brand-gold-ink)', margin: 0 }}>
            {calcMode === 'total'
              ? `Formula: ${formatINR(activePrincipal)} × ${rateLabel} for ${totalCalc.durLabel} = ${formatINR(activeInterest)} interest → Total ${formatINR(activeGrandTotal)}.`
              : `Each unpaid month is charged ${rateLabel} from its own due date (${overdueData.items.length} installments).`}
            {activePerMonth > 0 && (
              <>
                <br />
                Ongoing rate: <strong>+{formatINR(activePerMonth)}/mo</strong> (≈ {formatINR(activePerDay)}/day)
              </>
            )}
          </p>
        </div>

        {/* Action Buttons: Share Explanation on WhatsApp or Copy */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className="btn btn-whatsapp"
            disabled={activePrincipal <= 0}
            onClick={handleWhatsApp}
          >
            <MessageCircle size={16} />
            Send WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={activePrincipal <= 0}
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
