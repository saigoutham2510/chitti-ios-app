import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { PRESET_PLANS, formatINR, getMonthPayout, simulateLift } from '../utils/chitMath';

export const ChartsView: React.FC = () => {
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

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div>
        <h1 className="section-title" style={{ fontSize: 19, marginBottom: 4 }}>
          Payout Charts & Calculator
        </h1>
        <p className="helper-text">
          Exact schedules from your Chitti sheet — tap any month to simulate total payment vs payout.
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

      {/* Interactive Lift Simulator */}
      <div className="hero-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span className="hero-eyebrow" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Calculator size={13} /> If a member lifts in Month {safeSimMonth}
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
