import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  Calculator,
  CalendarClock,
  Copy,
  Image as ImageIcon,
  Info,
  MessageCircle,
  PieChart,
  ShieldCheck,
  Smartphone,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Member, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  getFixedDefaultMonthly,
  getMonthPayout,
  isFixedChit,
  isFixedChitValue,
  simulateLift,
} from '../utils/chitMath';
import { normalizeChitRecord } from '../utils/storage';
import { composeChitPlanExplanationMessage, openWhatsApp } from '../utils/whatsapp';
import { shareOrDownloadChitPlanImage } from '../utils/planCardImage';
import stepSavingImg from '../assets/charts/step-saving.webp';
import stepPayoutImg from '../assets/charts/step-payout.webp';
import stepPostLiftImg from '../assets/charts/step-postlift.webp';
import paymentMethodsImg from '../assets/charts/payment-methods.webp';

interface ChartsViewProps {
  chits?: PersonChit[];
  members?: Member[];
  onShowToast?: (msg: string) => void;
}

const LAKH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

interface OrganizerPlanMetrics {
  durationMonths: number;
  batchTotalCollected: number;
  batchTotalPaidOut: number;
  batchProfit: number;
  collectedPerChit: number;
  profitPerChit: number;
  profitPerChitPerMonth: number;
  batchProfitPerMonth: number;
  marginPct: number;
}

function computeOrganizerPlanMetrics(planSpec: {
  chitValue: number;
  durationMonths: number;
  baseInstallment: number;
  postLiftExtra: number;
  month1Payout: number;
  monthlyIncrement: number;
  customPayouts?: Record<number, number>;
}): OrganizerPlanMetrics {
  const dur = Math.max(1, planSpec.durationMonths);
  let batchTotalCollected = 0;
  let batchTotalPaidOut = 0;
  for (let m = 1; m <= dur; m++) {
    const s = simulateLift(planSpec, m);
    batchTotalCollected += s.totalPaid;
    batchTotalPaidOut += s.payout;
  }
  const batchProfit = batchTotalCollected - batchTotalPaidOut;
  const collectedPerChit = Math.round(batchTotalCollected / dur);
  const profitPerChit = Math.round(batchProfit / dur);
  const profitPerChitPerMonth = Math.round(batchProfit / (dur * dur));
  const batchProfitPerMonth = Math.round(batchProfit / dur);
  const marginPct = batchTotalCollected > 0 ? (batchProfit / batchTotalCollected) * 100 : 0;
  return {
    durationMonths: dur,
    batchTotalCollected,
    batchTotalPaidOut,
    batchProfit,
    collectedPerChit,
    profitPerChit,
    profitPerChitPerMonth,
    batchProfitPerMonth,
    marginPct,
  };
}

function formatUnits(u: number): string {
  const rounded = Math.round(u * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const REFERENCE_PLANS: Array<{
  id: string;
  label: string;
  chitValue: number;
  durationMonths: number;
}> = [
  { id: '1L-20', label: '₹1L (20m Regular)', chitValue: 100000, durationMonths: 20 },
  { id: '2L-20', label: '₹2L (20m Regular)', chitValue: 200000, durationMonths: 20 },
  { id: '3L-20', label: '₹3L (20m Regular)', chitValue: 300000, durationMonths: 20 },
  { id: '3L-25', label: '₹3L Fixed (25m • ₹15,750/mo)', chitValue: 300000, durationMonths: 25 },
  { id: '5L-20', label: '₹5L (20m Regular)', chitValue: 500000, durationMonths: 20 },
  { id: '6L-20', label: '₹6L (20m Regular)', chitValue: 600000, durationMonths: 20 },
  { id: '6L-25', label: '₹6L Fixed (25m • ₹32,000/mo)', chitValue: 600000, durationMonths: 25 },
  { id: '10L-20', label: '₹10L (20m Regular)', chitValue: 1000000, durationMonths: 20 },
  { id: '15L-20', label: '₹15L (20m Regular)', chitValue: 1500000, durationMonths: 20 },
];

function parseCleanInt(raw: string): number {
  const n = Number(raw.replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function formatLakhLabel(val: number): string {
  const lakhs = val / 100000;
  if (Number.isInteger(lakhs) && lakhs >= 1) {
    return `₹${lakhs} ${lakhs === 1 ? 'Lakh' : 'Lakhs'} Chit`;
  }
  if (Number.isInteger(lakhs * 2) && lakhs >= 0.5) {
    return `₹${lakhs} Lakhs Chit`;
  }
  return `${formatINR(val)} Chit`;
}

export const ChartsView: React.FC<ChartsViewProps> = ({
  chits = [],
  members = [],
  onShowToast,
}) => {
  const [chartTab, setChartTab] = useState<'plan' | 'organizer'>('plan');
  const [portfolioSubTab, setPortfolioSubTab] = useState<'units' | 'people'>('units');
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [chitValue, setChitValue] = useState(100000);
  const [durationMonths, setDurationMonths] = useState(20);
  const [baseInstallment, setBaseInstallment] = useState(5000);
  const [postLiftExtra, setPostLiftExtra] = useState(1000);
  const [month1Payout, setMonth1Payout] = useState(95000);
  const [monthlyIncrement, setMonthlyIncrement] = useState(1000);
  const [simMonth, setSimMonth] = useState(1);
  const [orgChitCountStr, setOrgChitCountStr] = useState('1');
  const [showSharePreview, setShowSharePreview] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);

  const applyValueAndDuration = (val: number, dur: number) => {
    const safeDur = Math.max(2, Math.min(60, Math.round(dur) || 20));
    const roundedVal = Math.max(0, Math.round(val));
    // Fixed (25 months) is available for ₹3 Lakhs (₹15,750/mo) and ₹6 Lakhs (₹32,000/mo)
    const safeVal = safeDur === 25 ? (isFixedChitValue(roundedVal) ? roundedVal : 300000) : roundedVal;
    setChitValue(safeVal);
    setDurationMonths(safeDur);
    if (safeVal > 0) {
      const isFixed = safeDur === 25 && isFixedChitValue(safeVal);
      const nextBase = isFixed ? getFixedDefaultMonthly(safeVal) : Math.round(safeVal / safeDur);
      setBaseInstallment(nextBase);
      setPostLiftExtra(isFixed ? 0 : Math.round(safeVal * 0.01));
      setMonth1Payout(isFixed ? safeVal : Math.round(safeVal * 0.95));
      setMonthlyIncrement(Math.round(safeVal * 0.01));
    }
  };

  const matchedLakh = LAKH_OPTIONS.find((l) => l * 100000 === chitValue);
  const dropdownSelectValue = isCustomOpen
    ? 'custom'
    : matchedLakh
    ? String(matchedLakh)
    : 'custom';

  const handleSelectDropdown = (val: string) => {
    if (val === 'custom') {
      setIsCustomOpen(true);
      return;
    }
    const l = Number(val);
    if (l >= 1 && l <= 15) {
      setIsCustomOpen(false);
      const nextDur = durationMonths === 25 && !isFixedChitValue(l * 100000) ? 20 : durationMonths;
      applyValueAndDuration(l * 100000, nextDur);
    }
  };

  const plan = useMemo(() => {
    const label = formatLakhLabel(chitValue);
    const shortLabel = matchedLakh ? `₹${matchedLakh}L` : formatINR(chitValue);
    return {
      key: 'custom' as const,
      label,
      shortLabel,
      chitValue,
      durationMonths: Math.max(2, Math.min(60, durationMonths)),
      baseInstallment,
      postLiftExtra,
      month1Payout,
      monthlyIncrement,
    };
  }, [
    chitValue,
    durationMonths,
    baseInstallment,
    postLiftExtra,
    month1Payout,
    monthlyIncrement,
    matchedLakh,
  ]);

  const safeSimMonth = Math.min(simMonth, plan.durationMonths);
  const sim = useMemo(() => simulateLift(plan, safeSimMonth), [plan, safeSimMonth]);

  const allMonthsSim = useMemo(
    () =>
      Array.from({ length: plan.durationMonths }, (_, i) => simulateLift(plan, i + 1)),
    [plan]
  );

  const organizerMetrics = useMemo(() => computeOrganizerPlanMetrics(plan), [plan]);

  const referencePlanRows = useMemo(
    () =>
      REFERENCE_PLANS.map((ref) => {
        const isFixed = isFixedChit(ref);
        const spec = {
          chitValue: ref.chitValue,
          durationMonths: ref.durationMonths,
          baseInstallment: isFixed
            ? getFixedDefaultMonthly(ref.chitValue)
            : Math.round(ref.chitValue / ref.durationMonths),
          postLiftExtra: isFixed ? 0 : Math.round(ref.chitValue * 0.01),
          month1Payout: isFixed ? ref.chitValue : Math.round(ref.chitValue * 0.95),
          monthlyIncrement: Math.round(ref.chitValue * 0.01),
        };
        return {
          ...ref,
          metrics: computeOrganizerPlanMetrics(spec),
        };
      }),
    []
  );

  // Live long-run organizer profit — Regular (20m, ₹1L units) & Fixed (₹3L & ₹6L, 25m) calculated separately
  const portfolioProfit = useMemo(() => {
    const active = chits.filter((c) => c.status === 'active').map(normalizeChitRecord);
    const memberNameById = new Map(members.map((m) => [m.id, m.name]));

    const buildPool = (poolChits: PersonChit[], isFixedPool: boolean) => {
      const peopleSet = new Set<string>();
      const byGroup = new Map<
        string,
        {
          key: string;
          label: string;
          chitValue: number;
          durationMonths: number;
          count: number;
          memberIds: Set<string>;
          units: number;
          expectedCollected: number;
          perChitProfit: number;
          totalProfit: number;
          monthlyProfit: number;
          marginPct: number;
        }
      >();

      const byPerson = new Map<
        string,
        {
          memberId: string;
          name: string;
          chitCount: number;
          units: number;
          expectedCollected: number;
          totalProfit: number;
          monthlyProfit: number;
          liftedCount: number;
          liftedActualNet: number;
        }
      >();

      let totalLongRunProfit = 0;
      let totalMonthlyProfit = 0;
      let totalExpectedCollected = 0;
      let totalUnits = 0;

      for (const c of poolChits) {
        const m = computeOrganizerPlanMetrics(c);
        const unitsForChit = c.chitValue / 100000;

        peopleSet.add(c.memberId);
        totalLongRunProfit += m.profitPerChit;
        totalMonthlyProfit += m.profitPerChitPerMonth;
        totalExpectedCollected += m.collectedPerChit;
        totalUnits += unitsForChit;

        const key = `${c.chitValue}_${c.durationMonths}`;
        const existing = byGroup.get(key);
        if (existing) {
          existing.count += 1;
          existing.memberIds.add(c.memberId);
          existing.units += unitsForChit;
          existing.expectedCollected += m.collectedPerChit;
          existing.totalProfit += m.profitPerChit;
          existing.monthlyProfit += m.profitPerChitPerMonth;
          existing.marginPct =
            existing.expectedCollected > 0
              ? (existing.totalProfit / existing.expectedCollected) * 100
              : 0;
        } else {
          byGroup.set(key, {
            key,
            label: `${formatCompactINR(c.chitValue)} (${c.durationMonths}m${isFixedPool ? ' Fixed' : ''})`,
            chitValue: c.chitValue,
            durationMonths: c.durationMonths,
            count: 1,
            memberIds: new Set([c.memberId]),
            units: unitsForChit,
            expectedCollected: m.collectedPerChit,
            perChitProfit: m.profitPerChit,
            totalProfit: m.profitPerChit,
            monthlyProfit: m.profitPerChitPerMonth,
            marginPct: m.marginPct,
          });
        }

        const liftedNet =
          c.liftMonth !== null && c.liftMonth >= 1
            ? (() => {
                const s = simulateLift(c, c.liftMonth);
                return s.totalPaid - s.payout;
              })()
            : null;

        const personEntry = byPerson.get(c.memberId);
        if (personEntry) {
          personEntry.chitCount += 1;
          personEntry.units += unitsForChit;
          personEntry.expectedCollected += m.collectedPerChit;
          personEntry.totalProfit += m.profitPerChit;
          personEntry.monthlyProfit += m.profitPerChitPerMonth;
          if (liftedNet !== null) {
            personEntry.liftedCount += 1;
            personEntry.liftedActualNet += liftedNet;
          }
        } else {
          byPerson.set(c.memberId, {
            memberId: c.memberId,
            name: memberNameById.get(c.memberId) || 'Member',
            chitCount: 1,
            units: unitsForChit,
            expectedCollected: m.collectedPerChit,
            totalProfit: m.profitPerChit,
            monthlyProfit: m.profitPerChitPerMonth,
            liftedCount: liftedNet !== null ? 1 : 0,
            liftedActualNet: liftedNet !== null ? liftedNet : 0,
          });
        }
      }

      const groups = Array.from(byGroup.values())
        .map((g) => ({
          ...g,
          peopleCount: g.memberIds.size,
          batches: isFixedPool ? g.count / 25 : g.units / 20,
        }))
        .sort((a, b) => b.totalProfit - a.totalProfit || b.chitValue - a.chitValue);

      const people = Array.from(byPerson.values())
        .map((p) => ({
          ...p,
          marginPct: p.expectedCollected > 0 ? (p.totalProfit / p.expectedCollected) * 100 : 0,
        }))
        .sort((a, b) => b.totalProfit - a.totalProfit || b.chitCount - a.chitCount);

      const activePeopleCount = peopleSet.size;
      const marginPct =
        totalExpectedCollected > 0 ? (totalLongRunProfit / totalExpectedCollected) * 100 : 0;

      return {
        activeCount: poolChits.length,
        activePeopleCount,
        totalUnits,
        batches: isFixedPool ? poolChits.length / 25 : totalUnits / 20,
        totalExpectedCollected,
        totalLongRunProfit,
        totalMonthlyProfit,
        marginPct,
        avgProfitPerPerson:
          activePeopleCount > 0 ? Math.round(totalLongRunProfit / activePeopleCount) : 0,
        avgProfitPerChit:
          poolChits.length > 0 ? Math.round(totalLongRunProfit / poolChits.length) : 0,
        groups,
        people,
      };
    };

    const regular = buildPool(
      active.filter((c) => !isFixedChit(c)),
      false
    );
    const fixed = buildPool(
      active.filter((c) => isFixedChit(c)),
      true
    );

    return { regular, fixed };
  }, [chits, members]);

  const breakEvenMonth = useMemo(() => {
    const found = allMonthsSim.find((s) => s.netDifference >= 0);
    return found ? found.liftMonth : null;
  }, [allMonthsSim]);

  const maxAbsNet = useMemo(
    () => Math.max(1, ...allMonthsSim.map((s) => Math.abs(s.netDifference))),
    [allMonthsSim]
  );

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
      onShowToast?.('Could not copy automatically — tap Share Text.');
    }
  };

  const handleSharePlanImage = async () => {
    setSharingImage(true);
    try {
      const res = await shareOrDownloadChitPlanImage(plan);
      if (res === 'downloaded') {
        onShowToast?.(`Saved ${plan.label} image card — ready to send on WhatsApp ✓`);
      } else if (res === 'shared') {
        onShowToast?.(`Shared ${plan.label} image card ✓`);
      }
    } catch {
      onShowToast?.('Could not create image card — try Share Text instead.');
    } finally {
      setSharingImage(false);
    }
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div>
        <h1 className="section-title" style={{ fontSize: 19, marginBottom: 4 }}>
          Payout Charts & Process
        </h1>
        <p className="helper-text">
          Pick any chit amount (₹1L–₹15L) to view the exact monthly payout chart or share a simple step-by-step explanation on WhatsApp in 1 click.
        </p>
      </div>

      {/* Plan Switcher: 1–15 Lakhs Dropdown + "+ ₹50k" + 20m Regular / ₹3L Fixed / ₹6L Fixed */}
      <div className="card list-stack" style={{ gap: 10 }}>
        <div className="field-group">
          <label className="field-label" htmlFor="chart-lakh-select">
            Select Chit Amount (1–15 Lakhs)
          </label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              id="chart-lakh-select"
              className="field-select num"
              style={{ flex: 1 }}
              value={dropdownSelectValue}
              onChange={(e) => handleSelectDropdown(e.target.value)}
            >
              {LAKH_OPTIONS.map((l) => (
                <option key={l} value={String(l)}>
                  ₹{l} {l === 1 ? 'Lakh' : 'Lakhs'} ({formatINR(l * 100000)})
                </option>
              ))}
              <option value="custom">
                {!matchedLakh
                  ? `Custom (${formatINR(chitValue)})`
                  : 'Custom Amount...'}
              </option>
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm num"
              style={{ minHeight: 44, padding: '0 12px', flexShrink: 0, fontWeight: 700 }}
              onClick={() =>
                applyValueAndDuration(chitValue + 50000, durationMonths === 25 ? 20 : durationMonths)
              }
              title="Add ₹50,000 to chit amount"
            >
              + ₹50k
            </button>
          </div>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${durationMonths === 20 ? 'active' : ''}`}
            onClick={() => applyValueAndDuration(chitValue, 20)}
          >
            20m Regular
          </button>
          <button
            type="button"
            className={`segmented-btn ${durationMonths === 25 && chitValue === 300000 ? 'active' : ''}`}
            onClick={() => applyValueAndDuration(300000, 25)}
          >
            ₹3L Fixed (25m)
          </button>
          <button
            type="button"
            className={`segmented-btn ${durationMonths === 25 && chitValue === 600000 ? 'active' : ''}`}
            onClick={() => applyValueAndDuration(600000, 25)}
          >
            ₹6L Fixed (25m)
          </button>
        </div>
      </div>

      {isCustomOpen && (
        <div className="card list-stack" style={{ gap: 10 }}>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">Chit Value (₹)</label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(chitValue)}
                onChange={(e) => {
                  const v = parseCleanInt(e.target.value);
                  const nextDur = durationMonths === 25 && !isFixedChitValue(v) ? 20 : durationMonths;
                  applyValueAndDuration(v, nextDur);
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Months</label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(durationMonths)}
                onChange={(e) => {
                  const d = Math.max(2, Math.min(60, parseCleanInt(e.target.value) || 20));
                  applyValueAndDuration(chitValue, d);
                }}
              />
            </div>
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">
                {postLiftExtra === 0 ? 'Fixed / Month (₹)' : 'Base / Month (₹)'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(baseInstallment)}
                onChange={(e) => setBaseInstallment(parseCleanInt(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Extra After Lift (₹)</label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(postLiftExtra)}
                onChange={(e) => setPostLiftExtra(parseCleanInt(e.target.value))}
              />
            </div>
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label">Month 1 Payout</label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(month1Payout)}
                onChange={(e) => setMonth1Payout(parseCleanInt(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Step / Month</label>
              <input
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={String(monthlyIncrement)}
                onChange={(e) => setMonthlyIncrement(parseCleanInt(e.target.value))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Member-Safe Plan & Share vs Private Organizer Profit View */}
      <div className="segmented" role="tablist" aria-label="Charts view mode">
        <button
          type="button"
          role="tab"
          aria-selected={chartTab === 'plan'}
          className={`segmented-btn ${chartTab === 'plan' ? 'active' : ''}`}
          onClick={() => setChartTab('plan')}
        >
          Plan &amp; Share
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={chartTab === 'organizer'}
          className={`segmented-btn ${chartTab === 'organizer' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
          onClick={() => setChartTab('organizer')}
        >
          <ShieldCheck size={14} />
          Organizer Profit
        </button>
      </div>

      {chartTab === 'plan' && (
        <>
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
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <p className="row-title" style={{ color: 'var(--whatsapp)', fontSize: 14.5 }}>
                  Share {formatINR(plan.chitValue)} Chit Plan on WhatsApp
                </p>
                <p className="helper-text" style={{ color: 'var(--whatsapp-ink)' }}>
                  Clean summary, 3-step guide &amp; {plan.durationMonths}-month payout schedule (organizer profit is never shared).
                </p>
              </div>
              <button
                type="button"
                className="section-action"
                style={{ color: 'var(--whatsapp)', fontSize: 12, flexShrink: 0 }}
                onClick={() => setShowSharePreview((v) => !v)}
              >
                {showSharePreview ? 'Hide' : 'Preview'}
              </button>
            </div>

            {showSharePreview && (
              <pre
                style={{
                  margin: 0,
                  padding: '10px 11px',
                  borderRadius: 11,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--ink-primary)',
                  fontSize: 11.5,
                  lineHeight: 1.48,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  maxHeight: 280,
                  overflowY: 'auto',
                }}
              >
                {composeChitPlanExplanationMessage(plan)}
              </pre>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%', background: 'var(--whatsapp)', minHeight: 42 }}
                disabled={sharingImage}
                onClick={() => void handleSharePlanImage()}
              >
                <ImageIcon size={16} />
                {sharingImage ? 'Creating Plan Card…' : 'Share Plan Image (Best for WhatsApp)'}
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ flex: 1, background: 'var(--bg-surface)', minHeight: 38 }}
                  onClick={handleSharePlanWhatsApp}
                >
                  <MessageCircle size={15} />
                  Share as Text
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'var(--bg-surface)', minHeight: 38 }}
                  onClick={handleCopyPlan}
                >
                  <Copy size={15} />
                  Copy Text
                </button>
              </div>
            </div>
          </div>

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
                {isFixedChit(plan)
                  ? `${formatCompactINR(getMonthPayout(plan, 1))} → ${formatCompactINR(lastMonthPayout)}`
                  : `+${formatINR(plan.monthlyIncrement)} / month`}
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
            <strong>1st and 10th</strong> of every month.
          </span>
        </div>
      </section>

      {/* Interactive Lift Estimator (Clean — No Net column) */}
      <div className="hero-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
          <span className="hero-eyebrow" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Calculator size={13} /> If lifted in Month {safeSimMonth}
          </span>
          <select
            aria-label="Select chit amount (1 to 15 Lakhs)"
            className="num"
            value={dropdownSelectValue}
            onChange={(e) => handleSelectDropdown(e.target.value)}
            style={{
              background: 'rgba(255, 255, 255, 0.16)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {LAKH_OPTIONS.map((l) => (
              <option key={l} value={String(l)} style={{ color: '#141c18', background: '#ffffff' }}>
                ₹{l} {l === 1 ? 'Lakh' : 'Lakhs'} Chit
              </option>
            ))}
            <option value="custom" style={{ color: '#141c18', background: '#ffffff' }}>
              {!matchedLakh ? plan.label : 'Custom...'}
            </option>
          </select>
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
        </>
      )}

      {chartTab === 'organizer' && (
        <>
          {/* Card 1: Organizer Long-Run Profit Hero Card (Selected Plan) */}
          {(() => {
            const parsedCount = parseCleanInt(orgChitCountStr);
            const activeChitCount = Math.max(1, parsedCount || 1);
            const isPos = organizerMetrics.profitPerChit >= 0;
            const multTotal = organizerMetrics.profitPerChit * activeChitCount;
            const multMonthly = organizerMetrics.profitPerChitPerMonth * activeChitCount;
            const quickCounts = Array.from(
              new Set([1, 5, 10, organizerMetrics.durationMonths])
            );

            return (
              <div className="hero-card" style={{ padding: 18 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    className="hero-eyebrow"
                    style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <ShieldCheck size={13} /> Organizer Profit • Not Shared
                  </span>
                  <select
                    aria-label="Select chit plan"
                    className="num"
                    value={
                      isFixedChit(plan)
                        ? `${plan.chitValue === 600000 ? '6L' : '3L'}-25`
                        : matchedLakh && matchedLakh >= 1 && matchedLakh <= 10 && organizerMetrics.durationMonths === 20
                        ? `${matchedLakh}L-20`
                        : 'other'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '3L-25') {
                        setIsCustomOpen(false);
                        applyValueAndDuration(300000, 25);
                        return;
                      }
                      if (val === '6L-25') {
                        setIsCustomOpen(false);
                        applyValueAndDuration(600000, 25);
                        return;
                      }
                      const m = val.match(/^(\d+)L-20$/);
                      if (m) {
                        setIsCustomOpen(false);
                        applyValueAndDuration(Number(m[1]) * 100000, 20);
                      }
                    }}
                    style={{
                      background: 'rgba(255, 255, 255, 0.16)',
                      border: '1px solid rgba(255, 255, 255, 0.28)',
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#ffffff',
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((l) => (
                      <option
                        key={l}
                        value={`${l}L-20`}
                        style={{ color: '#141c18', background: '#ffffff' }}
                      >
                        ₹{l}L • 20m
                      </option>
                    ))}
                    <option value="3L-25" style={{ color: '#141c18', background: '#ffffff' }}>
                      ₹3L Fixed • 25m
                    </option>
                    <option value="6L-25" style={{ color: '#141c18', background: '#ffffff' }}>
                      ₹6L Fixed • 25m
                    </option>
                    {!isFixedChit(plan) && (!matchedLakh || matchedLakh > 10 || organizerMetrics.durationMonths !== 20) && (
                      <option
                        value="other"
                        style={{ color: '#141c18', background: '#ffffff' }}
                      >
                        {`${plan.shortLabel} • ${organizerMetrics.durationMonths}m`}
                      </option>
                    )}
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <span
                    className="num"
                    style={{
                      fontSize: 30,
                      fontWeight: 800,
                      letterSpacing: '-0.02em',
                      color: isPos ? '#f5dfa2' : '#fca5a5',
                      lineHeight: 1.1,
                    }}
                  >
                    {isPos ? '+' : ''}
                    {formatINR(organizerMetrics.profitPerChit)}
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: 'rgba(255,255,255,0.88)' }}>
                    per 1 chit ({organizerMetrics.durationMonths} mos)
                  </span>
                </div>

                <p
                  className="num"
                  style={{
                    margin: '4px 0 12px',
                    fontSize: 12.2,
                    color: 'rgba(255,255,255,0.8)',
                  }}
                >
                  Avg {isPos ? '+' : ''}
                  {formatINR(organizerMetrics.profitPerChitPerMonth)}/mo per chit slot in the long run
                </p>

                <div className="hero-metrics" style={{ paddingTop: 10 }}>
                  <div>
                    <p className="hero-metric-label">
                      Full Batch ({organizerMetrics.durationMonths})
                    </p>
                    <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
                      {organizerMetrics.batchProfit >= 0 ? '+' : ''}
                      {formatCompactINR(organizerMetrics.batchProfit)}
                    </p>
                  </div>
                  <div>
                    <p className="hero-metric-label">Avg / Mo (Batch)</p>
                    <p className="hero-metric-val num">
                      {organizerMetrics.batchProfitPerMonth >= 0 ? '+' : ''}
                      {formatCompactINR(organizerMetrics.batchProfitPerMonth)}
                    </p>
                  </div>
                  <div>
                    <p className="hero-metric-label">Margin</p>
                    <p className="hero-metric-val num">
                      {organizerMetrics.marginPct.toFixed(1)}%
                    </p>
                  </div>
                </div>

                <div
                  className="num"
                  style={{
                    marginTop: 11,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(0, 0, 0, 0.22)',
                    fontSize: 11.8,
                    color: 'rgba(255,255,255,0.86)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <div>
                    Full {organizerMetrics.durationMonths}-chit batch: Collected{' '}
                    <strong>{formatINR(organizerMetrics.batchTotalCollected)}</strong> − Paid Out{' '}
                    <strong>{formatINR(organizerMetrics.batchTotalPaidOut)}</strong>
                  </div>
                  <div style={{ color: '#f5dfa2', fontWeight: 700 }}>
                    Net Batch Profit: {organizerMetrics.batchProfit >= 0 ? '+' : ''}
                    {formatINR(organizerMetrics.batchProfit)}
                  </div>
                </div>

                {/* Quick × Chits Profit Calculator */}
                <div
                  style={{
                    marginTop: 12,
                    paddingTop: 11,
                    borderTop: '1px solid rgba(255,255,255,0.16)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <label
                      htmlFor="org-chit-count"
                      style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}
                    >
                      Calculate for # of {plan.shortLabel} chits:
                    </label>
                    <input
                      id="org-chit-count"
                      type="text"
                      inputMode="numeric"
                      className="num"
                      value={orgChitCountStr}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
                        setOrgChitCountStr(clean);
                      }}
                      placeholder="1"
                      style={{
                        width: 68,
                        padding: '5px 8px',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.28)',
                        background: 'rgba(255,255,255,0.14)',
                        color: '#ffffff',
                        fontSize: 13.5,
                        fontWeight: 700,
                        textAlign: 'center',
                        outline: 'none',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {quickCounts.map((cnt) => {
                      const sel = activeChitCount === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setOrgChitCountStr(String(cnt))}
                          className="num"
                          style={{
                            flex: 1,
                            minWidth: 56,
                            padding: '5px 6px',
                            borderRadius: 8,
                            border: sel
                              ? '1.5px solid #f5dfa2'
                              : '1px solid rgba(255,255,255,0.22)',
                            background: sel
                              ? 'rgba(245, 223, 162, 0.22)'
                              : 'rgba(255,255,255,0.08)',
                            color: sel ? '#f5dfa2' : 'rgba(255,255,255,0.88)',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {cnt === organizerMetrics.durationMonths ? `${cnt} (Batch)` : `${cnt}×`}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="num"
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      background: 'rgba(255,255,255,0.12)',
                      borderRadius: 9,
                      padding: '8px 10px',
                    }}
                  >
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.88)' }}>
                      {activeChitCount} {activeChitCount === 1 ? 'chit' : 'chits'} total:
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#f5dfa2' }}>
                      {multTotal >= 0 ? '+' : ''}
                      {formatINR(multTotal)}{' '}
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.82)' }}>
                        ({multMonthly >= 0 ? '+' : ''}
                        {formatCompactINR(multMonthly)}/mo)
                      </span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFormulaInfo((v) => !v)}
                    style={{
                      alignSelf: 'flex-start',
                      background: 'transparent',
                      border: 'none',
                      padding: '2px 0 0',
                      color: 'rgba(255,255,255,0.82)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      textDecoration: 'underline',
                      cursor: 'pointer',
                    }}
                  >
                    {showFormulaInfo ? 'Hide how it is calculated' : 'How is this calculated?'}
                  </button>

                  {showFormulaInfo && (
                    <div
                      className="num"
                      style={{
                        background: 'rgba(0, 0, 0, 0.26)',
                        borderRadius: 10,
                        padding: '9px 11px',
                        fontSize: 11.6,
                        lineHeight: 1.5,
                        color: 'rgba(255,255,255,0.88)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div>
                        <strong>1. Full Cycle ({organizerMetrics.durationMonths} picks):</strong>{' '}
                        Assumes 1 slot is lifted each month from Month 1 to Month{' '}
                        {organizerMetrics.durationMonths}.
                      </div>
                      <div>
                        <strong>2. Pool Balance:</strong> Total collected from all{' '}
                        {organizerMetrics.durationMonths} slots ({formatINR(organizerMetrics.batchTotalCollected)})
                        {' '}− total payouts given ({formatINR(organizerMetrics.batchTotalPaidOut)}) ={' '}
                        <strong style={{ color: '#f5dfa2' }}>
                          {organizerMetrics.batchProfit >= 0 ? '+' : ''}
                          {formatINR(organizerMetrics.batchProfit)}
                        </strong>{' '}
                        ({organizerMetrics.marginPct.toFixed(1)}% margin).
                      </div>
                      <div>
                        <strong>3. Per Chit / Unit:</strong> Divided across{' '}
                        {organizerMetrics.durationMonths} slots ={' '}
                        <strong style={{ color: '#f5dfa2' }}>
                          {organizerMetrics.profitPerChit >= 0 ? '+' : ''}
                          {formatINR(organizerMetrics.profitPerChit)}/chit
                        </strong>
                        {organizerMetrics.durationMonths === 20
                          ? ' (₹1L = 1 unit = +₹5,000; ₹10L = 10 units = +₹50,000).'
                          : '.'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Card 2A: Regular Chits (20m) — Converted to ₹1L Units & Margin */}
          <section className="card list-stack" style={{ gap: 11 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
                  Regular Chits (20m) — ₹1L Units
                </h2>
                <p className="helper-text" style={{ marginTop: 2 }}>
                  Converts active 20m regular chits into ₹1L units (20 units = 1 full batch)
                </p>
              </div>
              <span className="badge badge-brand num" style={{ fontSize: 11, flexShrink: 0 }}>
                {portfolioProfit.regular.activePeopleCount}{' '}
                {portfolioProfit.regular.activePeopleCount === 1 ? 'person' : 'people'} •{' '}
                {portfolioProfit.regular.activeCount}{' '}
                {portfolioProfit.regular.activeCount === 1 ? 'chit' : 'chits'}
              </span>
            </div>

            {portfolioProfit.regular.activeCount > 0 ? (
              <>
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
                    <p className="kpi-label">Est. Long-Run Profit</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 16,
                        color: 'var(--status-paid)',
                      }}
                    >
                      {portfolioProfit.regular.totalLongRunProfit >= 0 ? '+' : ''}
                      {formatINR(portfolioProfit.regular.totalLongRunProfit)}
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      Avg {portfolioProfit.regular.totalMonthlyProfit >= 0 ? '+' : ''}
                      {formatCompactINR(portfolioProfit.regular.totalMonthlyProfit)}/mo
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Profit Margin</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 16,
                        color: 'var(--brand-primary-text)',
                      }}
                    >
                      {portfolioProfit.regular.marginPct.toFixed(1)}%
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      on {formatCompactINR(portfolioProfit.regular.totalExpectedCollected)} pool
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Total ₹1L Units</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 15.5,
                        color: 'var(--ink-primary)',
                      }}
                    >
                      {formatUnits(portfolioProfit.regular.totalUnits)} units
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      {portfolioProfit.regular.batches.toFixed(2)} batches (of 20u)
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Avg Profit / Person</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 15.5,
                        color: 'var(--ink-primary)',
                      }}
                    >
                      +{formatCompactINR(portfolioProfit.regular.avgProfitPerPerson)}
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      +{formatCompactINR(portfolioProfit.regular.avgProfitPerChit)} / chit
                    </p>
                  </div>
                </div>

                {/* Sub-tabs for Regular: By Units & Chits vs By Person */}
                <div className="segmented" role="tablist" aria-label="Regular chits breakdown">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={portfolioSubTab === 'units'}
                    className={`segmented-btn ${portfolioSubTab === 'units' ? 'active' : ''}`}
                    onClick={() => setPortfolioSubTab('units')}
                  >
                    By Units &amp; Chits ({portfolioProfit.regular.groups.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={portfolioSubTab === 'people'}
                    className={`segmented-btn ${portfolioSubTab === 'people' ? 'active' : ''}`}
                    onClick={() => setPortfolioSubTab('people')}
                  >
                    By Person ({portfolioProfit.regular.activePeopleCount})
                  </button>
                </div>

                {portfolioSubTab === 'units' ? (
                  <div className="list-stack" style={{ gap: 6 }}>
                    {portfolioProfit.regular.groups.map((grp) => (
                      <button
                        key={grp.key}
                        type="button"
                        onClick={() => applyValueAndDuration(grp.chitValue, grp.durationMonths)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          width: '100%',
                          padding: '9px 10px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface)',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p className="row-title num" style={{ fontSize: 13.2, margin: 0 }}>
                            {grp.count}× {grp.label}{' '}
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: 'var(--brand-primary-text)',
                              }}
                            >
                              • {formatUnits(grp.units)}u ({grp.batches.toFixed(2)} batch)
                            </span>
                          </p>
                          <p className="helper-text num" style={{ margin: '2px 0 0', fontSize: 11.2 }}>
                            {grp.peopleCount} {grp.peopleCount === 1 ? 'person' : 'people'} •{' '}
                            {grp.marginPct.toFixed(1)}% margin • +{formatINR(grp.perChitProfit)}/chit
                          </p>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <strong
                            className="num"
                            style={{ fontSize: 13.5, color: 'var(--status-paid)', display: 'block' }}
                          >
                            {grp.totalProfit >= 0 ? '+' : ''}
                            {formatINR(grp.totalProfit)}
                          </strong>
                          <span className="num" style={{ fontSize: 10.8, color: 'var(--ink-muted)' }}>
                            +{formatCompactINR(grp.monthlyProfit)}/mo
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="list-stack" style={{ gap: 6 }}>
                    {portfolioProfit.regular.people.map((person) => (
                      <div
                        key={person.memberId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '9px 10px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface)',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p
                            className="row-title"
                            style={{
                              fontSize: 13.2,
                              margin: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {person.name}
                          </p>
                          <p className="helper-text num" style={{ margin: '2px 0 0', fontSize: 11.2 }}>
                            {person.chitCount} {person.chitCount === 1 ? 'chit' : 'chits'} •{' '}
                            {formatUnits(person.units)}u • {person.marginPct.toFixed(1)}% margin
                          </p>
                          {person.liftedCount > 0 && (
                            <p
                              className="num"
                              style={{
                                margin: '2px 0 0',
                                fontSize: 10.8,
                                fontWeight: 600,
                                color:
                                  person.liftedActualNet >= 0
                                    ? 'var(--status-paid)'
                                    : 'var(--status-overdue)',
                              }}
                            >
                              Lifted ({person.liftedCount}): actual pool net{' '}
                              {person.liftedActualNet >= 0 ? '+' : ''}
                              {formatINR(person.liftedActualNet)}
                            </p>
                          )}
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <strong
                            className="num"
                            style={{ fontSize: 13.5, color: 'var(--status-paid)', display: 'block' }}
                          >
                            {person.totalProfit >= 0 ? '+' : ''}
                            {formatINR(person.totalProfit)}
                          </strong>
                          <span className="num" style={{ fontSize: 10.8, color: 'var(--ink-muted)' }}>
                            +{formatCompactINR(person.monthlyProfit)}/mo
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="helper-text" style={{ margin: 0 }}>
                No active 20-month regular chits yet. Active regular chits automatically convert to ₹1L units here.
              </p>
            )}
          </section>

          {/* Card 2B: Fixed Chits (₹3L & ₹6L • 25m) — Separate Calculation */}
          <section className="card list-stack" style={{ gap: 11 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
                  Fixed Chits (₹3L &amp; ₹6L • 25m)
                </h2>
                <p className="helper-text" style={{ marginTop: 2 }}>
                  Calculated separately from 20m chits (25 chits = 1 full fixed batch)
                </p>
              </div>
              <span className="badge badge-gold num" style={{ fontSize: 11, flexShrink: 0 }}>
                {portfolioProfit.fixed.activePeopleCount}{' '}
                {portfolioProfit.fixed.activePeopleCount === 1 ? 'person' : 'people'} •{' '}
                {portfolioProfit.fixed.activeCount}{' '}
                {portfolioProfit.fixed.activeCount === 1 ? 'chit' : 'chits'}
              </span>
            </div>

            {portfolioProfit.fixed.activeCount > 0 ? (
              <>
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
                    <p className="kpi-label">Est. Long-Run Profit</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 16,
                        color: 'var(--status-paid)',
                      }}
                    >
                      {portfolioProfit.fixed.totalLongRunProfit >= 0 ? '+' : ''}
                      {formatINR(portfolioProfit.fixed.totalLongRunProfit)}
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      Avg {portfolioProfit.fixed.totalMonthlyProfit >= 0 ? '+' : ''}
                      {formatCompactINR(portfolioProfit.fixed.totalMonthlyProfit)}/mo
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Profit Margin</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 16,
                        color: 'var(--brand-gold-ink)',
                      }}
                    >
                      {portfolioProfit.fixed.marginPct.toFixed(1)}%
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      on {formatCompactINR(portfolioProfit.fixed.totalExpectedCollected)} pool
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Fixed Batch Progress</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 15.5,
                        color: 'var(--ink-primary)',
                      }}
                    >
                      {portfolioProfit.fixed.activeCount} / 25 chits
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      {portfolioProfit.fixed.batches.toFixed(2)} batches (of 25)
                    </p>
                  </div>

                  <div>
                    <p className="kpi-label">Avg Profit / Person</p>
                    <p
                      className="num"
                      style={{
                        margin: 0,
                        fontWeight: 800,
                        fontSize: 15.5,
                        color: 'var(--ink-primary)',
                      }}
                    >
                      +{formatCompactINR(portfolioProfit.fixed.avgProfitPerPerson)}
                    </p>
                    <p className="helper-text num" style={{ margin: '1px 0 0', fontSize: 11 }}>
                      +{formatCompactINR(portfolioProfit.fixed.avgProfitPerChit)} / chit
                    </p>
                  </div>
                </div>

                <div className="list-stack" style={{ gap: 6 }}>
                  {portfolioProfit.fixed.people.map((person) => (
                    <div
                      key={person.memberId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '9px 10px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p
                          className="row-title"
                          style={{
                            fontSize: 13.2,
                            margin: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {person.name}
                        </p>
                        <p className="helper-text num" style={{ margin: '2px 0 0', fontSize: 11.2 }}>
                          {person.chitCount} {person.chitCount === 1 ? 'fixed chit' : 'fixed chits'} •{' '}
                          {person.marginPct.toFixed(1)}% margin
                        </p>
                        {person.liftedCount > 0 && (
                          <p
                            className="num"
                            style={{
                              margin: '2px 0 0',
                              fontSize: 10.8,
                              fontWeight: 600,
                              color:
                                person.liftedActualNet >= 0
                                  ? 'var(--status-paid)'
                                  : 'var(--status-overdue)',
                            }}
                          >
                            Lifted ({person.liftedCount}): actual pool net{' '}
                            {person.liftedActualNet >= 0 ? '+' : ''}
                            {formatINR(person.liftedActualNet)}
                          </p>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <strong
                          className="num"
                          style={{ fontSize: 13.5, color: 'var(--status-paid)', display: 'block' }}
                        >
                          {person.totalProfit >= 0 ? '+' : ''}
                          {formatINR(person.totalProfit)}
                        </strong>
                        <span className="num" style={{ fontSize: 10.8, color: 'var(--ink-muted)' }}>
                          +{formatCompactINR(person.monthlyProfit)}/mo
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="helper-text" style={{ margin: 0 }}>
                No active Fixed (25m) chits yet. ₹3L Fixed (+₹32,550/chit • 8.3%) &amp; ₹6L Fixed (+₹77,600/chit • 9.7%) will appear here separately.
              </p>
            )}
          </section>

          {/* Card 3: Profit Per Chit Across All Standard Plans (Regular & Fixed Separated) */}
          <section className="card list-stack" style={{ gap: 11 }}>
            <div>
              <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
                Organizer Profit by Chit Size
              </h2>
              <p className="helper-text" style={{ marginTop: 2 }}>
                Tap any plan to load it above (20m Regular &amp; 25m Fixed shown separately)
              </p>
            </div>

            {[
              {
                title: '20-Month Regular Chits (4.6% Margin)',
                rows: referencePlanRows.filter((r) => r.durationMonths === 20),
              },
              {
                title: '25-Month Fixed Chits (8.3% – 9.7% Margin)',
                rows: referencePlanRows.filter((r) => r.durationMonths === 25),
              },
            ].map((section) => (
              <div key={section.title} className="list-stack" style={{ gap: 5 }}>
                <p
                  className="kpi-label"
                  style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--ink-secondary)' }}
                >
                  {section.title}
                </p>
                <div
                  style={{
                    borderRadius: 11,
                    border: '1px solid var(--border-subtle)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.35fr 0.9fr 1fr',
                      gap: 6,
                      padding: '7px 10px',
                      background: 'var(--bg-subtle)',
                      fontSize: 10.8,
                      fontWeight: 700,
                      color: 'var(--ink-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                    }}
                  >
                    <span>Chit Plan</span>
                    <span style={{ textAlign: 'right' }}>Per 1 Chit</span>
                    <span style={{ textAlign: 'right' }}>Full Batch</span>
                  </div>

                  {section.rows.map((row, idx) => {
                    const isSelected =
                      plan.chitValue === row.chitValue &&
                      plan.durationMonths === row.durationMonths;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => applyValueAndDuration(row.chitValue, row.durationMonths)}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1.35fr 0.9fr 1fr',
                          gap: 6,
                          width: '100%',
                          padding: '9px 10px',
                          border: 'none',
                          borderTop: idx > 0 ? '1px solid var(--border-subtle)' : 'none',
                          background: isSelected
                            ? 'var(--brand-primary-soft)'
                            : 'var(--bg-surface)',
                          alignItems: 'center',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div>
                          <span
                            className="num"
                            style={{
                              fontSize: 12.8,
                              fontWeight: isSelected ? 800 : 700,
                              color: isSelected ? 'var(--brand-primary-text)' : 'var(--ink-primary)',
                              display: 'block',
                            }}
                          >
                            {row.label}
                          </span>
                          <span className="num" style={{ fontSize: 10.8, color: 'var(--ink-muted)' }}>
                            +{formatINR(row.metrics.profitPerChitPerMonth)}/mo per slot
                          </span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong
                            className="num"
                            style={{ fontSize: 12.8, color: 'var(--status-paid)' }}
                          >
                            +{formatINR(row.metrics.profitPerChit)}
                          </strong>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong
                            className="num"
                            style={{ fontSize: 12.8, color: 'var(--ink-primary)', display: 'block' }}
                          >
                            +{formatCompactINR(row.metrics.batchProfit)}
                          </strong>
                          <span className="num" style={{ fontSize: 10.6, color: 'var(--ink-muted)' }}>
                            {row.durationMonths} chits
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {/* Member Profit / Loss Ratio (Pie + Bar Chart) — Shown in Plan & Share (Admin Only, never included in WhatsApp shares) */}
      {chartTab === 'plan' && (() => {
        const isProfit = sim.netDifference > 0;
        const isBreakEven = sim.netDifference === 0;
        const isLoss = sim.netDifference < 0;
        const totalPaidSafe = Math.max(1, sim.totalPaid);
        const payoutSafe = Math.max(1, sim.payout);
        const netPct = (sim.netDifference / totalPaidSafe) * 100;
        const per100Return = Math.round((sim.payout / totalPaidSafe) * 100);
        const returnMultiple = sim.payout / totalPaidSafe;

        // SVG Donut math (radius 50, circumference ~314.16)
        const radius = 50;
        const circ = 2 * Math.PI * radius;
        const primaryRatio = isLoss
          ? Math.min(1, Math.max(0, sim.payout / totalPaidSafe))
          : Math.min(1, Math.max(0, sim.totalPaid / payoutSafe));
        const primaryLen = primaryRatio * circ;
        const diffLen = Math.max(0, circ - primaryLen);

        const diffColor = isLoss ? '#ef4444' : '#d4a23c';
        const centerPctText = `${netPct > 0 ? '+' : ''}${netPct.toFixed(1)}%`;

        const earlySim = allMonthsSim[0];
        const breakEvenSim = breakEvenMonth ? allMonthsSim[breakEvenMonth - 1] : null;
        const finalSim = allMonthsSim[allMonthsSim.length - 1];

        return (
          <>
            {/* Donut / Pie Ratio Breakdown (Member Perspective — Admin Only) */}
            <section className="card list-stack" style={{ gap: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  <PieChart size={16} color="var(--brand-primary-text)" />
                  <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
                    Member Profit / Loss (Month {safeSimMonth})
                  </h2>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'var(--bg-subtle)',
                      color: 'var(--ink-muted)',
                      letterSpacing: '0.03em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Admin Only
                  </span>
                </div>
                <span
                  className={`badge num ${isLoss ? 'badge-pending' : isProfit ? 'badge-paid' : 'badge-gold'}`}
                  style={{ fontSize: 11.5 }}
                >
                  {isLoss ? (
                    <TrendingDown size={12} />
                  ) : (
                    <TrendingUp size={12} />
                  )}
                  {isLoss
                    ? `${centerPctText} Cost`
                    : isProfit
                    ? `${centerPctText} Profit`
                    : 'Break-Even'}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                }}
              >
                {/* Crisp SVG Donut / Pie Chart */}
                <div style={{ position: 'relative', width: 138, height: 138, flexShrink: 0 }}>
                  <svg viewBox="0 0 132 132" width="138" height="138" aria-label="Payout vs Total Paid pie diagram">
                    <circle
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke="var(--bg-subtle)"
                      strokeWidth="18"
                    />
                    {/* Primary Emerald Slice */}
                    <circle
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="18"
                      strokeDasharray={`${primaryLen} ${circ}`}
                      strokeLinecap="butt"
                      transform="rotate(-90 66 66)"
                      style={{ transition: 'stroke-dasharray 260ms ease' }}
                    />
                    {/* Profit (Gold) or Early-Lift Cost (Coral Red) Slice */}
                    {diffLen > 0.5 && (
                      <circle
                        cx="66"
                        cy="66"
                        r={radius}
                        fill="none"
                        stroke={diffColor}
                        strokeWidth="18"
                        strokeDasharray={`${diffLen} ${circ}`}
                        strokeDashoffset={-primaryLen}
                        strokeLinecap="butt"
                        transform="rotate(-90 66 66)"
                        style={{ transition: 'stroke-dasharray 260ms ease, stroke-dashoffset 260ms ease' }}
                      />
                    )}
                  </svg>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      className="num"
                      style={{
                        fontSize: 19,
                        fontWeight: 800,
                        lineHeight: 1.1,
                        color: isLoss
                          ? 'var(--status-overdue)'
                          : isProfit
                          ? 'var(--status-paid)'
                          : 'var(--brand-primary-text)',
                      }}
                    >
                      {centerPctText}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        color: 'var(--ink-muted)',
                        marginTop: 2,
                      }}
                    >
                      {isLoss ? 'Early Cost' : isBreakEven ? 'Break-Even' : 'Net Profit'}
                    </span>
                  </div>
                </div>

                {/* Breakdown Legend */}
                <div style={{ flex: '1 1 175px', display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.8, color: 'var(--ink-secondary)' }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: '#10b981', flexShrink: 0 }} />
                      {isLoss ? 'You Get (Payout)' : 'Your Paid Total'}
                    </span>
                    <strong className="num" style={{ fontSize: 13.8, color: 'var(--ink-primary)' }}>
                      {formatINR(isLoss ? sim.payout : sim.totalPaid)}
                    </strong>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.8, color: 'var(--ink-secondary)' }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: diffColor, flexShrink: 0 }} />
                      {isLoss ? 'Early-Lift Cost' : 'Profit Bonus'}
                    </span>
                    <strong
                      className="num"
                      style={{
                        fontSize: 13.8,
                        color: isLoss ? 'var(--status-overdue)' : 'var(--status-paid)',
                      }}
                    >
                      {sim.netDifference > 0 ? '+' : ''}
                      {formatINR(sim.netDifference)}
                    </strong>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingTop: 7,
                      borderTop: '1px dashed var(--border-subtle)',
                    }}
                  >
                    <span style={{ fontSize: 12.2, color: 'var(--ink-muted)', fontWeight: 600 }}>
                      {isLoss ? 'Total You Pay' : 'Total You Get'}
                    </span>
                    <strong className="num" style={{ fontSize: 13.5, color: 'var(--ink-primary)' }}>
                      {formatINR(isLoss ? sim.totalPaid : sim.payout)}
                    </strong>
                  </div>

                  <div
                    style={{
                      background: 'var(--bg-subtle)',
                      borderRadius: 9,
                      padding: '7px 10px',
                      fontSize: 11.8,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    Ratio:{' '}
                    <strong className="num" style={{ color: 'var(--ink-primary)' }}>
                      {returnMultiple.toFixed(2)}×
                    </strong>{' '}
                    — For every <strong className="num">₹100</strong> paid, you get{' '}
                    <strong
                      className="num"
                      style={{
                        color: isLoss ? 'var(--status-overdue)' : 'var(--status-paid)',
                      }}
                    >
                      ₹{per100Return}
                    </strong>
                    .
                  </div>
                </div>
              </div>

              {/* Quick 3-Scenario Jump Pills */}
              <div style={{ display: 'grid', gridTemplateColumns: breakEvenSim ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)', gap: 7 }}>
                {[
                  { label: `Early (M1)`, month: 1, net: earlySim.netDifference },
                  ...(breakEvenSim && breakEvenSim.liftMonth !== 1 && breakEvenSim.liftMonth !== plan.durationMonths
                    ? [{ label: `Break-Even (M${breakEvenSim.liftMonth})`, month: breakEvenSim.liftMonth, net: breakEvenSim.netDifference }]
                    : []),
                  { label: `End (M${plan.durationMonths})`, month: plan.durationMonths, net: finalSim.netDifference },
                ].map((item) => {
                  const active = safeSimMonth === item.month;
                  return (
                    <button
                      key={item.month}
                      type="button"
                      onClick={() => setSimMonth(item.month)}
                      style={{
                        padding: '8px 6px',
                        borderRadius: 10,
                        border: active
                          ? '1.5px solid var(--brand-primary)'
                          : '1px solid var(--border-subtle)',
                        background: active ? 'var(--brand-primary-soft)' : 'var(--bg-subtle)',
                        cursor: 'pointer',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                        {item.label}
                      </span>
                      <span
                        className="num"
                        style={{
                          fontSize: 12.2,
                          fontWeight: 800,
                          color:
                            item.net < 0
                              ? 'var(--status-overdue)'
                              : item.net > 0
                              ? 'var(--status-paid)'
                              : 'var(--brand-primary-text)',
                        }}
                      >
                        {item.net > 0 ? '+' : ''}
                        {formatCompactINR(item.net)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Card 2: Interactive Profit vs Loss Journey Across All Months */}
            <section className="card list-stack" style={{ gap: 11 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <h2 className="section-title" style={{ fontSize: 15.5, margin: 0 }}>
                    Profit vs. Loss by Lift Month
                  </h2>
                  <p className="helper-text" style={{ marginTop: 2 }}>
                    Tap any bar to inspect that month in the pie chart above
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                  <span style={{ color: 'var(--status-paid)' }}>▲ Profit</span>
                  <span style={{ color: 'var(--status-overdue)' }}>▼ Cost</span>
                </div>
              </div>

              {/* Selected Month Live Pill */}
              <div
                className="num"
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 10,
                  padding: '8px 11px',
                  fontSize: 12.2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                  Month {safeSimMonth}: Get {formatINR(sim.payout)}
                </span>
                <span
                  style={{
                    fontWeight: 700,
                    color: isLoss ? 'var(--status-overdue)' : 'var(--status-paid)',
                  }}
                >
                  {sim.netDifference > 0 ? '+' : ''}
                  {formatINR(sim.netDifference)} ({centerPctText})
                </span>
              </div>

              {/* Diverging Bar Chart (Green Up = Profit, Red Down = Early Cost) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  gap: plan.durationMonths > 20 ? 2 : 3,
                  paddingTop: 4,
                  paddingBottom: 2,
                }}
              >
                {allMonthsSim.map((mSim) => {
                  const isSel = mSim.liftMonth === safeSimMonth;
                  const heightPct = Math.max(
                    6,
                    Math.round((Math.abs(mSim.netDifference) / maxAbsNet) * 100)
                  );
                  const pos = mSim.netDifference >= 0;
                  const showTick =
                    isSel ||
                    mSim.liftMonth === 1 ||
                    mSim.liftMonth === plan.durationMonths ||
                    mSim.liftMonth % 5 === 0;

                  return (
                    <button
                      key={mSim.liftMonth}
                      type="button"
                      onClick={() => setSimMonth(mSim.liftMonth)}
                      title={`Month ${mSim.liftMonth}: Get ${formatINR(mSim.payout)} • Net ${mSim.netDifference >= 0 ? '+' : ''}${formatINR(mSim.netDifference)}`}
                      aria-label={`Month ${mSim.liftMonth}`}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: 0,
                        border: 'none',
                        background: isSel ? 'rgba(212, 162, 60, 0.14)' : 'transparent',
                        borderRadius: 6,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                      }}
                    >
                      {/* Profit Half (Above Break-Even Line) */}
                      <div
                        style={{
                          width: '100%',
                          height: 62,
                          display: 'flex',
                          alignItems: 'flex-end',
                          justifyContent: 'center',
                          padding: '0 1px',
                        }}
                      >
                        {pos && mSim.netDifference > 0 && (
                          <div
                            style={{
                              width: '100%',
                              maxWidth: 16,
                              height: `${heightPct}%`,
                              borderRadius: '4px 4px 1px 1px',
                              background: isSel ? '#d4a23c' : '#10b981',
                              opacity: isSel ? 1 : 0.78,
                              transition: 'all 180ms ease',
                            }}
                          />
                        )}
                      </div>

                      {/* Break-Even Baseline */}
                      <div
                        style={{
                          width: '100%',
                          height: 2,
                          background: isSel ? '#d4a23c' : 'var(--border-strong)',
                        }}
                      />

                      {/* Cost / Loss Half (Below Break-Even Line) */}
                      <div
                        style={{
                          width: '100%',
                          height: 62,
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'center',
                          padding: '0 1px',
                        }}
                      >
                        {!pos && (
                          <div
                            style={{
                              width: '100%',
                              maxWidth: 16,
                              height: `${heightPct}%`,
                              borderRadius: '1px 1px 4px 4px',
                              background: isSel ? '#d4a23c' : '#ef4444',
                              opacity: isSel ? 1 : 0.75,
                              transition: 'all 180ms ease',
                            }}
                          />
                        )}
                      </div>

                      {/* Month Label */}
                      <span
                        className="num"
                        style={{
                          fontSize: isSel ? 10 : 9,
                          fontWeight: isSel ? 800 : 600,
                          color: isSel ? 'var(--brand-primary-text)' : 'var(--ink-muted)',
                          marginTop: 4,
                          height: 13,
                          lineHeight: '13px',
                        }}
                      >
                        {showTick ? mSim.liftMonth : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="helper-text" style={{ margin: 0 }}>
                {breakEvenMonth ? (
                  <>
                    <strong>Break-Even at Month {breakEvenMonth}:</strong> Lifting in{' '}
                    {breakEvenMonth > 1 ? `Months 1–${breakEvenMonth - 1}` : 'early months'} has an
                    early-cash cost; waiting from <strong>Month {breakEvenMonth}–{plan.durationMonths}</strong>{' '}
                    earns net profit up to{' '}
                    <strong className="num" style={{ color: 'var(--status-paid)' }}>
                      +{formatINR(Math.max(0, finalSim.netDifference))}
                    </strong>
                    .
                  </>
                ) : (
                  <>
                    {plan.postLiftExtra === 0
                      ? `Fixed monthly payment of ${formatINR(plan.baseInstallment)}/month for all ${plan.durationMonths} months.`
                      : `After lifting, pay ${formatINR(postLiftMonthly)}/month starting from the next month.`}
                  </>
                )}
              </p>
            </section>
          </>
        );
      })()}
    </div>
  );
};
