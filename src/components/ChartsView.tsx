import React, { useMemo, useState } from 'react';
import { Calculator, Copy, Info, MessageCircle } from 'lucide-react';
import { PRESET_PLANS, formatINR, getMonthPayout, simulateLift } from '../utils/chitMath';
import { composeChitPlanExplanationMessage, openWhatsApp } from '../utils/whatsapp';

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
  const lastMonthNetGain = lastMonthPayout - plan.baseInstallment * plan.durationMonths;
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
          Select any chit amount to view the full process, simulate lifts, or share complete details on WhatsApp in 1 click.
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
            Share {formatINR(plan.chitValue)} Chit Plan & Full Process
          </p>
          <p className="helper-text" style={{ color: '#24663c' }}>
            Sends complete rules, step-by-step process, post-lift payment example, and full {plan.durationMonths}-month payout chart in one WhatsApp message.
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
            style={{ background: '#fff', minHeight: 40 }}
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
                  const d = Math.max(2, Number(e.target.value));
                  setCustomDuration(d);
                  setCustomBase(Math.round(customValue / d));
                }}
              />
            </div>
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">Base / Month</label>
              <input
                type="number"
                className="field-input num"
                value={customBase}
                onChange={(e) => setCustomBase(Number(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Extra After Lift</label>
              <input
                type="number"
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

      {/* Detailed Step-by-Step Process Card for Selected Amount */}
      <section className="card list-stack" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Info size={17} color="var(--brand-primary)" />
          <h2 className="section-title" style={{ fontSize: 15 }}>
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
            padding: '10px 12px',
          }}
        >
          <div>
            <p className="kpi-label">Before Lift</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
              {formatINR(plan.baseInstallment)} / mo
            </p>
          </div>
          <div>
            <p className="kpi-label">After Lift (Next Mo)</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--brand-primary)' }}>
              {formatINR(postLiftMonthly)} / mo (+{formatINR(plan.postLiftExtra)})
            </p>
          </div>
          <div>
            <p className="kpi-label">Month 1 Payout</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
              {formatINR(getMonthPayout(plan, 1))}
            </p>
          </div>
          <div>
            <p className="kpi-label">Month {plan.durationMonths} Payout</p>
            <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--status-paid)' }}>
              {formatINR(lastMonthPayout)}
            </p>
          </div>
        </div>

        <ol
          style={{
            margin: 0,
            paddingLeft: 18,
            fontSize: 13,
            color: 'var(--ink-secondary)',
            display: 'grid',
            gap: 7,
          }}
        >
          <li>
            <strong>Monthly Payment:</strong> Every member pays{' '}
            <strong className="num">{formatINR(plan.baseInstallment)}</strong> every month for{' '}
            <strong className="num">{plan.durationMonths} months</strong>.
          </li>
          <li>
            <strong>Fixed Monthly Payout:</strong> One member lifts the chit each month at the fixed chart amount. Payout rises by{' '}
            <strong className="num">+{formatINR(plan.monthlyIncrement)}</strong> every month.
          </li>
          <li>
            <strong>Post-Lift Rule:</strong> If you lift in Month {sampleLiftMonth}, you receive{' '}
            <strong className="num">{formatINR(getMonthPayout(plan, sampleLiftMonth))}</strong>, pay{' '}
            <strong className="num">{formatINR(plan.baseInstallment)}</strong> in Month {sampleLiftMonth}, and pay{' '}
            <strong className="num">{formatINR(postLiftMonthly)}/mo</strong> from Month {sampleLiftMonth + 1} to Month {plan.durationMonths}.
          </li>
          <li>
            <strong>Savings Benefit:</strong> Waiting until Month {plan.durationMonths} means you pay{' '}
            <strong className="num">{formatINR(plan.baseInstallment * plan.durationMonths)}</strong> total and receive{' '}
            <strong className="num">{formatINR(lastMonthPayout)}</strong> (
            <strong className="num" style={{ color: 'var(--status-paid)' }}>
              {lastMonthNetGain >= 0 ? '+' : ''}
              {formatINR(lastMonthNetGain)}
            </strong>{' '}
            net gain).
          </li>
        </ol>
      </section>

      {/* Interactive Lift Simulator */}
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
            <p className="hero-metric-label">Payout Received</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatINR(sim.payout)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Total Paid ({plan.durationMonths}m)</p>
            <p className="hero-metric-val num">{formatINR(sim.totalPaid)}</p>
          </div>
          <div>
            <p className="hero-metric-label">{sim.netDifference >= 0 ? 'Net Profit' : 'Net Cost'}</p>
            <p
              className="hero-metric-val num"
              style={{ color: sim.netDifference >= 0 ? '#86efac' : '#fca5a5' }}
            >
              {sim.netDifference >= 0 ? '+' : ''}
              {formatINR(sim.netDifference)}
            </p>
          </div>
        </div>

        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', margin: '10px 0 0' }} className="num">
          Months 1–{sim.liftMonth}: {formatINR(sim.baseInstallment)}/mo ({sim.monthsAtBase}×)
          {sim.monthsAtExtra > 0
            ? ` • Months ${sim.liftMonth + 1}–${plan.durationMonths}: ${formatINR(sim.postLiftInstallment)}/mo (${sim.monthsAtExtra}×)`
            : ' • Final month (no extra payments)'}
        </p>
      </div>

      {/* Full Fixed Payout Chart */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mo</th>
              <th>Payout</th>
              <th>Base</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: plan.durationMonths }, (_, i) => i + 1).map((m) => {
              const rowSim = simulateLift(plan, m);
              return (
                <tr
                  key={m}
                  className={`clickable-row ${m === safeSimMonth ? 'highlight-row' : ''}`}
                  onClick={() => setSimMonth(m)}
                >
                  <td className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    M{m}
                  </td>
                  <td className="num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {formatINR(getMonthPayout(plan, m))}
                  </td>
                  <td className="num" style={{ color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                    {formatINR(plan.baseInstallment)}
                  </td>
                  <td
                    className="num"
                    style={{
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      color: rowSim.netDifference >= 0 ? 'var(--status-paid)' : 'var(--status-pending)',
                    }}
                  >
                    {rowSim.netDifference >= 0 ? '+' : ''}
                    {formatINR(rowSim.netDifference)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
