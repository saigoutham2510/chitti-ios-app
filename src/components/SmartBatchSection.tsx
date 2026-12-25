import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FlaskConical,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { AppData, PersonChit } from '../types';
import { formatCompactINR, formatINR, getCurrentYearMonth } from '../utils/chitMath';
import {
  computeSmartBatches,
  createSampleCrossMatchPreview,
  formatUnits,
  type SmartBatchScope,
} from '../utils/smartBatch';

interface SmartBatchSectionProps {
  data: AppData;
  searchQuery: string;
  onOpenPerson: (memberId: string) => void;
  onQuickPayFull: (chitId: string, month: number) => void;
}

type SlotFilter = 'all' | 'not_lifted' | 'pending' | 'lifted';

const SEGMENT_COLORS = ['#0e4d3a', '#d4a23c', '#0d9488', '#2563eb', '#7c3aed', '#059669'];

export const SmartBatchSection: React.FC<SmartBatchSectionProps> = ({
  data,
  searchQuery,
  onOpenPerson,
  onQuickPayFull,
}) => {
  const [scope, setScope] = useState<SmartBatchScope>('by_month');
  const [useSandbox, setUseSandbox] = useState(false);
  const [sandboxExtraChits, setSandboxExtraChits] = useState<PersonChit[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');

  const samplePack = useMemo(() => createSampleCrossMatchPreview(), []);

  const effectiveChits = useMemo(() => {
    if (!useSandbox) return data.chits;
    return [...samplePack.chits, ...sandboxExtraChits];
  }, [useSandbox, data.chits, samplePack.chits, sandboxExtraChits]);

  const effectiveMembers = useMemo(() => {
    if (!useSandbox) return data.members;
    const extras = sandboxExtraChits.map((c, idx) => ({
      id: c.memberId,
      name: `What-If Slot #${idx + 1} (${formatCompactINR(c.chitValue)})`,
      phone: '',
      createdAt: c.createdAt,
    }));
    return [...samplePack.members, ...extras];
  }, [useSandbox, data.members, samplePack.members, sandboxExtraChits]);

  const result = useMemo(
    () => computeSmartBatches(effectiveChits, effectiveMembers, scope),
    [effectiveChits, effectiveMembers, scope]
  );

  const handleAddWhatIfSlot = (chitValue: number) => {
    const ym = getCurrentYearMonth();
    const id = `whatif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const base = Math.round(chitValue / 20);
    const extra = Math.round(chitValue * 0.01);
    const newChit: PersonChit = {
      id,
      memberId: `mem-${id}`,
      presetKey: chitValue === 100000 ? '1L' : chitValue === 200000 ? '2L' : chitValue === 500000 ? '5L' : chitValue === 1000000 ? '10L' : 'custom',
      chitValue,
      durationMonths: 20,
      baseInstallment: base,
      postLiftExtra: extra,
      month1Payout: Math.round(chitValue * 0.95),
      monthlyIncrement: Math.round(chitValue * 0.01),
      startMonth: ym,
      dueDay: 10,
      currentMonth: 1,
      liftMonth: null,
      payoutDisbursed: false,
      status: 'active',
      payments: {},
      createdAt: new Date().toISOString(),
    };
    setSandboxExtraChits((prev) => [...prev, newChit]);
  };

  const q = searchQuery.trim().toLowerCase();
  const visibleBatches = result.regularBatches.filter((b) => {
    if (!q) return true;
    return (
      b.title.toLowerCase().includes(q) ||
      b.scopeLabel.toLowerCase().includes(q) ||
      b.mergeSummary.toLowerCase().includes(q) ||
      b.slots.some((s) => s.member?.name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="list-stack" style={{ gap: 11 }}>
      {/* Smart Lakh-Unit Summary Hero */}
      <div
        className="card list-stack"
        style={{
          gap: 10,
          padding: 14,
          background: 'var(--brand-primary-soft)',
          borderColor: 'rgba(14, 77, 58, 0.24)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <p
              className="row-title"
              style={{
                fontSize: 15,
                color: 'var(--brand-primary-text)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Sparkles size={15} />
              Smart Lakh-Unit Batching
            </p>
            <p className="helper-text" style={{ marginTop: 3 }}>
              Rule: <strong>₹1 Lakh = 1 unit</strong> • <strong>20 units = 1 full Regular Batch</strong>{' '}
              (e.g., 2 × ₹5L + 10 × ₹1L = 20u).
            </p>
          </div>
          <span className="badge badge-gold" style={{ fontSize: 10.5, flexShrink: 0 }}>
            Preview
          </span>
        </div>

        {/* Scope Switcher */}
        <div className="segmented" style={{ background: 'var(--bg-surface)' }}>
          <button
            type="button"
            className={`segmented-btn ${scope === 'by_month' ? 'active' : ''}`}
            onClick={() => setScope('by_month')}
          >
            Same Start Month
          </button>
          <button
            type="button"
            className={`segmented-btn ${scope === 'all_active' ? 'active' : ''}`}
            onClick={() => setScope('all_active')}
          >
            All Active Combined
          </button>
        </div>

        {/* Global Lakh-Unit Stats */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
            background: 'var(--bg-surface)',
            borderRadius: 11,
            padding: '9px 10px',
          }}
        >
          <div>
            <p className="kpi-label" style={{ fontSize: 10.5 }}>Total Units</p>
            <p className="num" style={{ fontSize: 14, fontWeight: 800, margin: 0, color: 'var(--ink-primary)' }}>
              {formatUnits(result.totalRegularUnits)}u
            </p>
            <p className="num" style={{ fontSize: 10.5, color: 'var(--ink-muted)', margin: 0 }}>
              {result.totalRegularChits} chits
            </p>
          </div>
          <div>
            <p className="kpi-label" style={{ fontSize: 10.5 }}>Smart Batches</p>
            <p className="num" style={{ fontSize: 14, fontWeight: 800, margin: 0, color: 'var(--status-paid)' }}>
              {result.fullBatchCount} Full
            </p>
            <p className="num" style={{ fontSize: 10.5, color: 'var(--ink-muted)', margin: 0 }}>
              {result.partialBatchCount} open • {result.crossMatchedBatchCount} mixed
            </p>
          </div>
          <div>
            <p className="kpi-label" style={{ fontSize: 10.5 }}>Not Lifted</p>
            <p className="num" style={{ fontSize: 14, fontWeight: 800, margin: 0, color: 'var(--brand-primary-text)' }}>
              {formatUnits(result.totalUnliftedUnits)}u
            </p>
            <p className="num" style={{ fontSize: 10.5, color: 'var(--ink-muted)', margin: 0 }}>
              {formatUnits(result.totalLiftedUnits)}u lifted
            </p>
          </div>
        </div>

        {/* Sandbox Toggle for Risk-Free Testing */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${useSandbox ? 'btn-primary' : 'btn-outline'}`}
            style={{
              minHeight: 30,
              padding: '0 10px',
              fontSize: 11.8,
              background: useSandbox ? undefined : 'var(--bg-surface)',
            }}
            onClick={() => {
              setUseSandbox((v) => !v);
              setSandboxExtraChits([]);
            }}
          >
            <FlaskConical size={13} />
            {useSandbox ? 'Exit Sandbox (Show My Real Data)' : 'Try Sample Cross-Match Sandbox'}
          </button>
          {useSandbox && (
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--brand-gold-ink)' }}>
              In-memory only — won&apos;t save or sync
            </span>
          )}
        </div>

        {/* Interactive What-If Adder while in Sandbox */}
        {useSandbox && (
          <div
            style={{
              background: 'var(--bg-surface)',
              borderRadius: 11,
              padding: '9px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Test adding slots to current month:
              </span>
              {sandboxExtraChits.length > 0 && (
                <button
                  type="button"
                  className="section-action"
                  style={{ fontSize: 11.5 }}
                  onClick={() => setSandboxExtraChits([])}
                >
                  <RotateCcw size={12} />
                  Reset
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { label: '+ ₹1L (1u)', val: 100000 },
                { label: '+ ₹2L (2u)', val: 200000 },
                { label: '+ ₹5L (5u)', val: 500000 },
                { label: '+ ₹10L (10u)', val: 1000000 },
              ].map((btn) => (
                <button
                  key={btn.val}
                  type="button"
                  className="btn btn-secondary btn-sm num"
                  style={{ minHeight: 28, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => handleAddWhatIfSlot(btn.val)}
                >
                  <Plus size={12} />
                  {btn.label.replace(/^\+\s*/, '')}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {visibleBatches.length === 0 ? (
        <div className="empty-state">
          <Layers size={28} color="var(--brand-primary-text)" />
          <h3>No regular chits to smart-batch yet</h3>
          <p>
            Add active 20-month chits, or tap <strong>Try Sample Cross-Match Sandbox</strong> above to test how ₹1L, ₹5L, and ₹10L chits auto-merge into 20-unit batches.
          </p>
        </div>
      ) : (
        visibleBatches.map((batch) => {
          const isExpanded =
            expandedId === batch.id || (expandedId === null && visibleBatches.length <= 2);

          const filteredSlots = batch.slots.filter((s) => {
            if (slotFilter === 'not_lifted' && s.isLifted) return false;
            if (slotFilter === 'lifted' && !s.isLifted) return false;
            if (slotFilter === 'pending' && s.dueThisMonth <= 0) return false;
            if (!q) return true;
            return (
              batch.title.toLowerCase().includes(q) ||
              (s.member?.name.toLowerCase().includes(q) ?? false)
            );
          });

          return (
            <div key={batch.id} className="card list-stack" style={{ gap: 10, padding: 14 }}>
              {/* Batch Header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <button
                  type="button"
                  style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                  onClick={() => setExpandedId((cur) => (cur === batch.id ? '__none__' : batch.id))}
                >
                  <p
                    className="row-title"
                    style={{
                      fontSize: 15.2,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>{batch.title}</span>
                    {batch.isCrossMatched && (
                      <span className="badge badge-gold" style={{ fontSize: 10, padding: '2px 7px' }}>
                        Cross-Matched
                      </span>
                    )}
                    <span
                      className={`badge num ${batch.isFull ? 'badge-paid' : 'badge-partial'}`}
                      style={{ fontSize: 10.5, padding: '2px 7px' }}
                    >
                      {formatUnits(batch.filledUnits)}/{batch.targetUnits}u{' '}
                      {batch.isFull ? 'Full ✓' : `(${formatUnits(batch.remainingUnits)}u open)`}
                    </span>
                  </p>
                  <p className="row-meta num" style={{ marginTop: 2 }}>
                    {batch.slots.length} {batch.slots.length === 1 ? 'slot' : 'slots'} • Base inflow{' '}
                    <strong>{formatINR(batch.monthlyBaseCollection)}/mo</strong> • Pool{' '}
                    {formatCompactINR(batch.filledUnits * 100000)}
                  </p>
                </button>

                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 30, height: 30, flexShrink: 0 }}
                  aria-label={isExpanded ? 'Collapse smart batch' : 'Expand smart batch'}
                  onClick={() => setExpandedId((cur) => (cur === batch.id ? '__none__' : batch.id))}
                >
                  {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
              </div>

              {/* Multi-Color Lakh-Unit Fill Bar */}
              <div>
                <div
                  style={{
                    height: 11,
                    borderRadius: 999,
                    background: 'var(--bg-subtle)',
                    overflow: 'hidden',
                    display: 'flex',
                    gap: 2,
                    padding: 1.5,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {batch.composition.map((comp, idx) => {
                    const widthPct = Math.min(100, (comp.totalUnits / batch.targetUnits) * 100);
                    return (
                      <div
                        key={comp.chitValue}
                        title={`${comp.count} × ${comp.label} = ${formatUnits(comp.totalUnits)} Lakh-Units`}
                        style={{
                          width: `${widthPct}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* What Was Merged — Transparent Explanation Box */}
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 11,
                  padding: '9px 11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {batch.composition.map((comp, idx) => (
                    <span
                      key={comp.chitValue}
                      className="num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                        }}
                      />
                      {comp.count} × {comp.label} = {formatUnits(comp.totalUnits)}u
                    </span>
                  ))}
                  {!batch.isFull && (
                    <span
                      className="num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        border: '1px dashed var(--border-strong)',
                        color: 'var(--ink-muted)',
                      }}
                    >
                      +{formatUnits(batch.remainingUnits)}u needed
                    </span>
                  )}
                </div>
                <p className="helper-text num" style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  <strong style={{ color: 'var(--ink-primary)' }}>Smart Merge:</strong> {batch.mergeSummary}
                  {batch.fillHint ? ` ${batch.fillHint}` : ''}
                </p>
              </div>

              {/* Cross-Match Payout Watch (Admin Cash-Flow Reality Check) */}
              {batch.payoutWatch && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '9px 11px',
                    borderRadius: 11,
                    background:
                      batch.payoutWatch.severity === 'warn'
                        ? 'var(--brand-gold-soft)'
                        : 'var(--bg-subtle)',
                    border:
                      batch.payoutWatch.severity === 'warn'
                        ? '1px solid rgba(184, 134, 45, 0.3)'
                        : '1px solid var(--border-subtle)',
                    color:
                      batch.payoutWatch.severity === 'warn'
                        ? 'var(--brand-gold-ink)'
                        : 'var(--ink-secondary)',
                    fontSize: 12,
                  }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span className="num">{batch.payoutWatch.message}</span>
                </div>
              )}

              {/* Batch Metrics Strip */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 6,
                  background: 'var(--bg-subtle)',
                  borderRadius: 10,
                  padding: '8px 10px',
                }}
              >
                <div>
                  <p className="kpi-label" style={{ fontSize: 10.5 }}>Paid Slots</p>
                  <p className="num" style={{ fontSize: 13.2, fontWeight: 800, margin: 0, color: 'var(--status-paid)' }}>
                    {batch.paidSlotCount}/{batch.slots.length}
                  </p>
                </div>
                <div>
                  <p className="kpi-label" style={{ fontSize: 10.5 }}>Units Left</p>
                  <p className="num" style={{ fontSize: 13.2, fontWeight: 800, margin: 0, color: 'var(--brand-primary-text)' }}>
                    {formatUnits(batch.unliftedUnits)}/{formatUnits(batch.filledUnits)}u
                  </p>
                </div>
                <div>
                  <p className="kpi-label" style={{ fontSize: 10.5 }}>Pending</p>
                  <p
                    className="num"
                    style={{
                      fontSize: 13.2,
                      fontWeight: 800,
                      margin: 0,
                      color: batch.pendingTotal > 0 ? 'var(--status-pending)' : 'var(--status-paid)',
                    }}
                  >
                    {batch.pendingTotal > 0 ? formatCompactINR(batch.pendingTotal) : 'Clear ✓'}
                  </p>
                </div>
              </div>

              {/* Expanded Member Slots */}
              {isExpanded && (
                <>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {(
                      [
                        ['all', `All (${batch.slots.length})`],
                        ['not_lifted', `Not Lifted (${batch.slots.filter((s) => !s.isLifted).length})`],
                        ['pending', `Pending (${batch.pendingSlotCount})`],
                        ['lifted', `Lifted (${batch.slots.filter((s) => s.isLifted).length})`],
                      ] as Array<[SlotFilter, string]>
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={`btn btn-sm ${slotFilter === k ? 'btn-primary' : 'btn-outline'}`}
                        style={{ minHeight: 27, padding: '0 9px', fontSize: 11.5 }}
                        onClick={() => setSlotFilter(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="list-stack" style={{ gap: 6 }}>
                    {filteredSlots.map((slot) => {
                      const c = slot.chit;
                      const mem = slot.member;
                      const liftLabel = c.payoutDisbursed
                        ? `Paid Out M${c.liftMonth ?? '?'}`
                        : c.liftMonth !== null
                        ? `Lifted M${c.liftMonth}`
                        : 'Not Lifted';
                      return (
                        <div
                          key={c.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'var(--bg-subtle)',
                          }}
                        >
                          <button
                            type="button"
                            style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                            disabled={useSandbox}
                            onClick={() => {
                              if (!useSandbox) onOpenPerson(c.memberId);
                            }}
                          >
                            <p
                              className="row-title"
                              style={{
                                fontSize: 13.5,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 5,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>{mem?.name ?? 'Member'}</span>
                              <span
                                className="badge badge-brand num"
                                style={{ fontSize: 10, padding: '1px 6px' }}
                              >
                                {formatCompactINR(c.chitValue)} • {formatUnits(slot.units)}u
                              </span>
                              <span
                                className={`badge ${slot.isLifted ? 'badge-gold' : 'badge-upcoming'}`}
                                style={{ fontSize: 10, padding: '1px 6px' }}
                              >
                                {liftLabel}
                              </span>
                            </p>
                            <p className="row-meta num" style={{ fontSize: 11.5 }}>
                              Base {formatINR(c.baseInstallment)}/mo •{' '}
                              {slot.dueThisMonth > 0
                                ? `${formatINR(slot.dueThisMonth)} due${slot.isLate ? ' (Late)' : ''}`
                                : 'Paid ✓'}
                            </p>
                          </button>

                          {!useSandbox && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                              {slot.dueThisMonth > 0 ? (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ minHeight: 28, padding: '0 9px', fontSize: 11.5 }}
                                  onClick={() => onQuickPayFull(c.id, c.currentMonth)}
                                >
                                  <Check size={12} />
                                  Paid
                                </button>
                              ) : (
                                <span className="badge badge-paid" style={{ fontSize: 10.5 }}>
                                  Paid ✓
                                </span>
                              )}
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 28, height: 28 }}
                                aria-label={`Open ${mem?.name ?? 'member'}`}
                                onClick={() => onOpenPerson(c.memberId)}
                              >
                                <ChevronRight size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })
      )}

      {/* Fixed ₹3L (25-Month) Batches kept separate cleanly */}
      {!useSandbox && result.fixedBatches.length > 0 && (
        <div className="card list-stack" style={{ gap: 8, padding: 13 }}>
          <p className="row-title" style={{ fontSize: 13.8, color: 'var(--brand-gold-ink)' }}>
            ₹3L Fixed Chits (25 Months) — Tracked Separately
          </p>
          <p className="helper-text" style={{ margin: 0 }}>
            25-month Fixed chits follow a 25-slot cycle and are not merged into 20-unit Regular batches.
          </p>
          {result.fixedBatches.map((fb) => (
            <div
              key={fb.startMonth}
              className="num"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 9,
                background: 'var(--bg-subtle)',
                fontSize: 12.5,
              }}
            >
              <strong>₹3L Fixed • {fb.startLabel}</strong>
              <span style={{ color: 'var(--ink-secondary)' }}>
                {fb.slotCount}/{fb.targetSlots} slots ({fb.liftedCount} lifted)
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
