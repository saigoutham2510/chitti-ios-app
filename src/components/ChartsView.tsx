import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  Calculator,
  CalendarClock,
  Copy,
  Info,
  MessageCircle,
  Smartphone,
} from 'lucide-react';
import { PRESET_PLANS, formatINR, getMonthPayout, simulateLift } from '../utils/chitMath';
import { composeChitPlanExplanationMessage, openWhatsApp } from '../utils/whatsapp';
import stepSavingImg from '../assets/charts/step-saving.webp';
import stepPayoutImg from '../assets/charts/step-payout.webp';
import stepPostLiftImg from '../assets/charts/step-postlift.webp';
import paymentMethodsImg from '../assets/charts/payment-methods.webp';

interface ChartsViewProps {
  onShowToast?: (msg: string) => void;
}

export const ChartsView: React.FC<ChartsViewProps> = ({ onShowToast }) => {
  const [selectedKey, setSelectedKey] = useState<'1L' | '2L' | '5L' | '10L' | 'custom'>('1L');
  const [customValue, setCustomValue] = useState(300000);
  const [customDuration, setCustomDuration] = useState(20);
  const [customBase, setCustomBase] = useState(15000);
  const [customExtra, setCustomExtra] = useState(3000);
  const [customM1, setCustomM1] = useState(285000);
  const [customStep, setCustomStep] = useState(3000);
  const [simMonth, setSimMonth] = useState(6);

  const plan = useMemo(() => {
    if (selectedKey !== 'custom') {
      return PRESET_PLANS.find((p) => p.key === selectedKey) ?? PRESET_PLANS[0];
    }
    return {
      key: 'custom' as const,
      label: `Custom (${formatINR(customValue)})`,
      shortLabel: 'Custom',
      chitValue: customValue,
      durationMonths: Math.max(2, Math.min(60, customDuration)),
      baseInstallment: customBase,
      postLiftExtra: customExtra,
      month1Payout: customM1,
      monthlyIncrement: customStep,
    };
  }, [selectedKey, customValue, customDuration, customBase, customExtra, customM1, customStep]);

  const safeSimMonth = Math.min(simMonth, plan.durationMonths);
  const sim = useMemo(() => simulateLift(plan, safeSimMonth), [plan, safeSimMonth]);

  const lastMonthPayout = getMonthPayout(plan, plan.durationMonths);
  const fullBaseTotal = plan.baseInstallment * plan.durationMonths;
  const waitingBonus = lastMonthPayout - fullBaseTotal;
  const postLiftMonthly = plan.baseInstallment + plan.postLiftExtra;
  const sampleLiftMonth = Math.min(4, Math.max(1, plan.durationMonths - 1));

  const handleSharePlanWhatsApp = () => {
    const msg = composeChitPlanExplanationMessage(plan);
    openWhatsApp('', msg);
  };

  const handleCopyPlan = async () => {
    const msg = composeChitPlanExplanationMessage(plan);
    try {
      await navigator.clipboard.writeText(msg);
      onShowToast?.(`${plan.label} details copied!`);
    } catch {
      onShowToast?.('Could not copy automatically — tap Share on WhatsApp.');
    }
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div>
        <h1 className="section-title" style={{ fontSize: 19, marginBottom: 4 }}>
          Payout Charts & Process
        </h1>
        <p className="helper-text">
          Pick any chit amount to view the exact monthly payout chart or share a simple step-by-step explanation on WhatsApp in 1 click.
        </p>
      </div>

      {/* Plan Switcher */}
      <div className="segmented">
        {PRESET_PLANS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`segmented-btn ${selectedKey === p.key ? 'active' : ''}`}
            onClick={() => setSelectedKey(p.key)}
          >
            {p.shortLabel}
          </button>
        ))}
        <button
          type="button"
          className={`segmented-btn ${selectedKey === 'custom' ? 'active' : ''}`}
          onClick={() => setSelectedKey('custom')}
        >
          Custom
        </button>
      </div>

      {/* 1-Click Share Full Plan & Process on WhatsApp */}
      <div
        className="card"
        style={{
          background: 'var(--whatsapp-bg)',
          borderColor: 'rgba(27, 143, 72, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div>
          <p className="row-title" style={{ color: 'var(--whatsapp)', fontSize: 14.5 }}>
            Share {formatINR(plan.chitValue)} Chit Plan on WhatsApp
          </p>
          <p className="helper-text" style={{ color: 'var(--whatsapp-ink)' }}>
            One-click message with simple rules, real-life examples, and the full {plan.durationMonths}-month payout chart.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flex: 1, background: 'var(--whatsapp)', minHeight: 40 }}
            onClick={handleSharePlanWhatsApp}
          >
            <MessageCircle size={16} />
            Share on WhatsApp
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: 'var(--bg-surface)', minHeight: 40 }}
            onClick={handleCopyPlan}
          >
            <Copy size={15} />
            Copy
          </button>
        </div>
      </div>

      {selectedKey === 'custom' && (
        <div className="card list-stack" style={{ gap: 10 }}>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">Chit Value (₹)</label>
              <input
                type="number"
                className="field-input num"
                value={customValue}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setCustomValue(v);
                  setCustomBase(Math.round(v / customDuration));
                  setCustomExtra(Math.round(v * 0.01));
                  setCustomM1(Math.round(v * 0.95));
                  setCustomStep(Math.round(v * 0.01));
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Months</label>
              <input
                type="number"
                min={2}
                max={60}
                className="field-input num"
                value={customDuration}
                onChange={(e) => {
                  const d = Math.max(2, Math.min(60, Number(e.target.value) || 20));
                  setCustomDuration(d);
                  setCustomBase(d === 25 ? 15750 : Math.round(customValue / d));
                  if (d === 25) setCustomExtra(0);
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[20, 25].map((m) => (
              <button
                key={m}
                type="button"
                className={`btn btn-sm ${customDuration === m ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setCustomDuration(m);
                  setCustomBase(m === 25 ? 15750 : Math.round(customValue / m));
                  setCustomExtra(m === 25 ? 0 : Math.round(customValue * 0.01));
                }}
              >
                {m} Months{m === 25 ? ' (Fixed)' : ''}
              </button>
            ))}
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">
                {customExtra === 0 ? 'Fixed / Month (₹)' : 'Base / Month (₹)'}
              </label>
              <input
                type="number"
                className="field-input num"
                value={customBase}
                onChange={(e) => setCustomBase(Number(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Extra After Lift (₹)</label>
              <input
                type="number"
                min={0}
                className="field-input num"
                value={customExtra}
                onChange={(e) => setCustomExtra(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">Month 1 Payout</label>
              <input
                type="number"
                className="field-input num"
                value={customM1}
                onChange={(e) => setCustomM1(Number(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Step / Month</label>
              <input
                type="number"
                className="field-input num"
                value={customStep}
                onChange={(e) => setCustomStep(Number(e.target.value))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Clear Step-by-Step Guide Card */}
      <section className="card list-stack" style={{ gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Info size={17} color="var(--brand-primary-text)" />
          <h2 className="section-title" style={{ fontSize: 15.5 }}>
            How the {formatINR(plan.chitValue)} Chit Works
          </h2>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: 8,
            background: 'var(--bg-subtle)',
            borderRadius: 12,
            padding: '11px 12px',
          }}
        >
          <div>
            <p className="kpi-label">Before Lifting</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14.5 }}>
              {formatINR(plan.baseInstallment)} / mo
            </p>
          </div>
          <div>
            <p className="kpi-label">
              {plan.postLiftExtra === 0 ? 'After Lifting (Fixed)' : 'After Lifting (Next Mo)'}
            </p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14.5, color: 'var(--brand-primary-text)' }}>
              {formatINR(postLiftMonthly)} / mo
            </p>
          </div>
          <div>
            <p className="kpi-label">Starts At (Month 1)</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14.5 }}>
              {formatINR(getMonthPayout(plan, 1))}
            </p>
          </div>
          <div>
            <p className="kpi-label">Grows To (Month {plan.durationMonths})</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14.5, color: 'var(--status-paid)' }}>
              {formatINR(lastMonthPayout)}
            </p>
          </div>
        </div>

        {/* Illustrated 3-Step Visual Guide */}
        <div className="list-stack" style={{ gap: 10 }}>
          {/* Step 1: Monthly Saving */}
          <div className="chart-story-card">
            <div className="chart-story-media">
              <img
                src={stepSavingImg}
                alt="Members contributing monthly savings together"
                loading="lazy"
              />
              <span className="chart-story-badge">Step 1</span>
              <span className="chart-story-chip num">
                {formatINR(plan.baseInstallment)} / mo
              </span>
            </div>
            <div className="chart-story-body">
              <h3 className="chart-story-title">Simple Monthly Saving</h3>
              <p className="chart-story-desc">
                {plan.durationMonths} members join together for {plan.durationMonths} months. Everyone pays{' '}
                <strong className="num">{formatINR(plan.baseInstallment)}</strong> every month between the <strong>1st–10th</strong>.
              </p>
            </div>
          </div>

          {/* Step 2: Growing Fixed Payout */}
          <div className="chart-story-card">
            <div className="chart-story-media">
              <img
                src={stepPayoutImg}
                alt="Monthly payout growing steadily with no bidding"
                loading="lazy"
              />
              <span className="chart-story-badge">Step 2</span>
              <span className="chart-story-chip num">
                +{formatINR(plan.monthlyIncrement)} / month
              </span>
            </div>
            <div className="chart-story-body">
              <h3 className="chart-story-title">Fixed Monthly Payout (No Bidding)</h3>
              <p className="chart-story-desc">
                One member lifts the chit each month at the exact fixed chart amount — growing from{' '}
                <strong className="num">{formatINR(getMonthPayout(plan, 1))}</strong> in Month 1 up to{' '}
                <strong className="num">{formatINR(lastMonthPayout)}</strong> in Month {plan.durationMonths}.
              </p>
            </div>
          </div>

          {/* Step 3: Pre vs Post Lift Rule */}
          <div className="chart-story-card">
            <div className="chart-story-media">
              <img
                src={stepPostLiftImg}
                alt="Pre-lift and post-lift monthly payment rule"
                loading="lazy"
              />
              <span className="chart-story-badge">Step 3</span>
              <span className="chart-story-chip num">
                {plan.postLiftExtra === 0
                  ? `Fixed ${formatINR(plan.baseInstallment)}/mo`
                  : `Pre ${formatINR(plan.baseInstallment)} → Post ${formatINR(postLiftMonthly)}`}
              </span>
            </div>
            <div className="chart-story-body">
              <h3 className="chart-story-title">Simple Rule After You Lift</h3>
              {plan.postLiftExtra === 0 ? (
                <p className="chart-story-desc">
                  <strong>Fixed monthly payment:</strong> You pay the exact same{' '}
                  <strong className="num">{formatINR(plan.baseInstallment)}/mo</strong> for all{' '}
                  {plan.durationMonths} months — <strong>even after lifting</strong> (no extra increase).
                </p>
              ) : (
                <p className="chart-story-desc">
                  Pay <strong className="num">{formatINR(plan.baseInstallment)}/mo</strong> before lifting (including your lift month). From the{' '}
                  <strong>next month onward</strong>, pay{' '}
                  <strong className="num">{formatINR(postLiftMonthly)}/mo</strong> (+{formatINR(plan.postLiftExtra)} extra) until Month {plan.durationMonths}.
                </p>
              )}
            </div>
          </div>

          <div
            style={{
              background: 'var(--brand-primary-soft)',
              borderRadius: 12,
              padding: '10px 12px',
              fontSize: 12.8,
              color: 'var(--ink-primary)',
            }}
          >
            <strong style={{ color: 'var(--brand-primary-text)' }}>Two Quick Examples:</strong>
            <p style={{ margin: '4px 0 0' }}>
              • <strong>Early need (Month {sampleLiftMonth}):</strong> Receive{' '}
              <strong className="num">{formatINR(getMonthPayout(plan, sampleLiftMonth))}</strong>. Pay{' '}
              <span className="num">{formatINR(plan.baseInstallment)}</span> in Months 1–{sampleLiftMonth}, then{' '}
              <span className="num">{formatINR(postLiftMonthly)}/mo</span> in Months {sampleLiftMonth + 1}–{plan.durationMonths}.
            </p>
            <p style={{ margin: '4px 0 0' }}>
              • <strong>Save till end (Month {plan.durationMonths}):</strong> Pay{' '}
              <span className="num">{formatINR(plan.baseInstallment)}/mo</span> all {plan.durationMonths} months (
              <strong className="num">{formatINR(fullBaseTotal)}</strong> total) and take home{' '}
              <strong className="num">{formatINR(lastMonthPayout)}</strong>
              {waitingBonus > 0 ? (
                <>
                  {' '}— an extra <strong className="num" style={{ color: 'var(--status-paid)' }}>{formatINR(waitingBonus)}</strong> bonus for waiting!
                </>
              ) : (
                '.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Illustrated Payment Methods & Due Window Card */}
      <section className="card list-stack" style={{ gap: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
            Payment Methods
          </h2>
          <span className="badge badge-brand" style={{ fontSize: 11 }}>
            UPI • Bank • Cash
          </span>
        </div>

        <div className="chart-story-card" style={{ border: 'none', background: 'transparent' }}>
          <div className="chart-story-media" style={{ borderRadius: 12 }}>
            <img
              src={paymentMethodsImg}
              alt="UPI, Bank Transfer, and Cash payment methods"
              loading="lazy"
            />
            <span className="chart-story-badge">3 Easy Ways</span>
            <span className="chart-story-chip">Instant Receipt</span>
          </div>
        </div>

        <div className="pay-method-grid">
          <div className="pay-method-tile">
            <span className="pay-method-icon">
              <Smartphone size={16} />
            </span>
            <p className="pay-method-name">UPI</p>
            <p className="pay-method-sub">GPay, PhonePe, Paytm for quick monthly pay</p>
          </div>
          <div className="pay-method-tile">
            <span className="pay-method-icon">
              <Building2 size={16} />
            </span>
            <p className="pay-method-name">Bank</p>
            <p className="pay-method-sub">IMPS / NEFT / RTGS for large payouts</p>
          </div>
          <div className="pay-method-tile">
            <span className="pay-method-icon">
              <Banknote size={16} />
            </span>
            <p className="pay-method-name">Cash</p>
            <p className="pay-method-sub">Direct handover logged right away</p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 11px',
            borderRadius: 11,
            background: 'var(--brand-gold-soft)',
            border: '1px solid rgba(184, 134, 45, 0.24)',
            color: 'var(--brand-gold-ink)',
            fontSize: 12.2,
          }}
        >
          <CalendarClock size={16} style={{ flexShrink: 0 }} />
          <span>
            <strong>Due Window:</strong> Pay monthly installments between the{' '}
            <strong>1st and 10th</strong> of every month. Payments after the 10th are marked late.
          </span>
        </div>
      </section>

      {/* Interactive Lift Estimator (Clean — No Net column) */}
      <div className="hero-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span className="hero-eyebrow" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Calculator size={13} /> If lifted in Month {safeSimMonth}
          </span>
          <span className="badge" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}>
            {plan.label}
          </span>
        </div>

        <input
          type="range"
          min={1}
          max={plan.durationMonths}
          value={safeSimMonth}
          onChange={(e) => setSimMonth(Number(e.target.value))}
          style={{ width: '100%', accentColor: '#f5dfa2', marginBottom: 12 }}
          aria-label="Simulate lift month"
        />

        <div className="hero-metrics" style={{ paddingTop: 10 }}>
          <div>
            <p className="hero-metric-label">Payout You Get</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatINR(sim.payout)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Before Lift</p>
            <p className="hero-metric-val num">{formatINR(sim.baseInstallment)}/mo</p>
          </div>
          <div>
            <p className="hero-metric-label">After Lift</p>
            <p className="hero-metric-val num">
              {sim.monthsAtExtra > 0 ? `${formatINR(sim.postLiftInstallment)}/mo` : 'Done'}
            </p>
          </div>
        </div>

        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.82)', margin: '10px 0 0' }} className="num">
          Months 1–{sim.liftMonth}: {formatINR(sim.baseInstallment)}/mo ({sim.monthsAtBase}×)
          {sim.monthsAtExtra > 0
            ? ` • Months ${sim.liftMonth + 1}–${plan.durationMonths}: ${formatINR(sim.postLiftInstallment)}/mo (${sim.monthsAtExtra}×)`
            : ' • Final month (no extra installments)'}
        </p>
      </div>

      {/* Full Fixed Payout Chart (3 Clean Columns — No Net) */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Month</th>
              <th>Payout (You Get)</th>
              <th>Monthly Base</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: plan.durationMonths }, (_, i) => i + 1).map((m) => (
              <tr
                key={m}
                className={`clickable-row ${m === safeSimMonth ? 'highlight-row' : ''}`}
                onClick={() => setSimMonth(m)}
              >
                <td className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                  Month {m}
                </td>
                <td className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--brand-primary-text)' }}>
                  {formatINR(getMonthPayout(plan, m))}
                </td>
                <td className="num" style={{ color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                  {formatINR(plan.baseInstallment)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="helper-text" style={{ textAlign: 'center' }}>
        {plan.postLiftExtra === 0
          ? `Note: Fixed monthly payment of ${formatINR(plan.baseInstallment)}/month for all ${plan.durationMonths} months (stays the same even after lifting).`
          : `Note: After lifting the chit, pay an extra ${formatINR(plan.postLiftExtra)}/month (total ${formatINR(postLiftMonthly)}/month) starting from the next month.`}
      </p>
    </div>
  );
};
