import React, { useState } from 'react';
import { ArrowLeft, Award, Calculator, CheckCircle2, MessageCircle } from 'lucide-react';
import type { MemberSnapshot } from '../types';
import {
  formatINR,
  getCalendarMonthLabel,
  getMonthPayout,
  getSlotDueForMonth,
  simulateLift,
} from '../utils/chitMath';
import { openWhatsApp } from '../utils/whatsapp';
import appIcon from '../assets/app-icon.png';

interface MemberPortalViewProps {
  snapshot: MemberSnapshot;
  isPreview?: boolean;
  onExitPreview?: () => void;
}

export const MemberPortalView: React.FC<MemberPortalViewProps> = ({
  snapshot,
  isPreview = false,
  onExitPreview,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [simMonth, setSimMonth] = useState(10);

  const selected = snapshot.entries[activeIdx] ?? null;

  // Overall totals across all slots owned by this member
  let overallPaid = 0;
  let overallDueNow = 0;
  for (const entry of snapshot.entries) {
    for (let m = 1; m <= entry.durationMonths; m++) {
      const paid = (entry.paymentsByMonth[m] ?? []).reduce((s, p) => s + p.amount, 0);
      overallPaid += paid;
      if (m <= entry.currentMonth) {
        const due = getSlotDueForMonth(entry, entry.liftMonth, m);
        overallDueNow += Math.max(0, due - paid);
      }
    }
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-brand">
          <img src={appIcon} alt="Chitti" className="top-bar-logo" />
          <div style={{ minWidth: 0 }}>
            <p className="top-bar-title" style={{ fontSize: 17 }}>
              {snapshot.member.name}
            </p>
            <p className="top-bar-subtitle">
              Member Passbook • {snapshot.organizerName}
            </p>
          </div>
        </div>
        {isPreview && onExitPreview ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={onExitPreview}>
            <ArrowLeft size={15} />
            Admin
          </button>
        ) : (
          snapshot.organizerPhone && (
            <button
              type="button"
              className="btn btn-whatsapp btn-sm"
              onClick={() =>
                openWhatsApp(
                  snapshot.organizerPhone,
                  `Namaste ${snapshot.organizerName}, I am checking my Chitti passbook (${snapshot.member.name}).`
                )
              }
            >
              <MessageCircle size={15} />
              Contact
            </button>
          )
        )}
      </header>

      <main className="main-content" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        {isPreview && (
          <div className="sample-banner">
            <p className="sample-banner-text">
              <strong>Member Preview Mode:</strong> This is the exact read-only passbook{' '}
              {snapshot.member.name} sees on their iPhone.
            </p>
          </div>
        )}

        {/* Member Summary Hero */}
        <section className="hero-card">
          <p className="hero-eyebrow">My Chitti Summary</p>
          <div className="hero-amount-row">
            <h1 className="hero-amount num">{formatINR(overallPaid)}</h1>
            <span className="hero-of">Total Paid</span>
          </div>
          <div className="hero-metrics" style={{ marginTop: 14 }}>
            <div>
              <p className="hero-metric-label">My Slots</p>
              <p className="hero-metric-val num">{snapshot.entries.length}</p>
            </div>
            <div>
              <p className="hero-metric-label">Current Due</p>
              <p
                className="hero-metric-val num"
                style={{ color: overallDueNow > 0 ? '#fca5a5' : '#86efac' }}
              >
                {overallDueNow > 0 ? formatINR(overallDueNow) : 'All Paid'}
              </p>
            </div>
            <div>
              <p className="hero-metric-label">Updated</p>
              <p className="hero-metric-val" style={{ fontSize: 13 }}>
                {new Date(snapshot.generatedAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
            </div>
          </div>
        </section>

        {snapshot.entries.length === 0 ? (
          <div className="empty-state">
            <h3>No active slots yet</h3>
            <p>Once your organizer assigns your chit slot, your schedule will appear here.</p>
          </div>
        ) : (
          <>
            {/* Slot selector if member holds multiple slots */}
            {snapshot.entries.length > 1 && (
              <div className="month-strip">
                {snapshot.entries.map((e, idx) => (
                  <button
                    key={`${e.groupId}-${e.slotNumber}`}
                    type="button"
                    className={`month-pill ${idx === activeIdx ? 'active' : ''}`}
                    style={{ minWidth: 'auto', padding: '8px 14px' }}
                    onClick={() => setActiveIdx(idx)}
                  >
                    <span className="month-pill-num">{e.groupName}</span>
                    <span className="month-pill-sub">Slot #{e.slotNumber}</span>
                  </button>
                ))}
              </div>
            )}

            {selected && (
              <>
                <div className="card list-stack" style={{ gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <p className="row-title" style={{ fontSize: 16 }}>
                        {selected.groupName} — Slot #{selected.slotNumber}
                      </p>
                      <p className="row-meta num">
                        Chit Value {formatINR(selected.chitValue)} • Month {selected.currentMonth} of{' '}
                        {selected.durationMonths} • Due {selected.dueDay}th
                      </p>
                    </div>
                    {selected.liftMonth ? (
                      <span className="badge badge-gold">
                        <Award size={12} /> Lifted M{selected.liftMonth}
                      </span>
                    ) : (
                      <span className="badge badge-brand">Non-Prized</span>
                    )}
                  </div>

                  {selected.liftMonth && (
                    <div
                      style={{
                        background: 'var(--brand-gold-soft)',
                        borderRadius: 12,
                        padding: 11,
                        fontSize: 13,
                        color: '#6b4b12',
                      }}
                    >
                      <strong className="num">
                        Payout: {formatINR(getMonthPayout(selected, selected.liftMonth))}
                      </strong>{' '}
                      ({selected.payoutDisbursed ? `Disbursed ${selected.payoutDate ?? ''}` : 'Pending disbursement'}).
                      From Month {Math.min(selected.durationMonths, selected.liftMonth + 1)}, monthly
                      payment is{' '}
                      <strong className="num">
                        {formatINR(selected.baseInstallment + selected.postLiftExtra)}
                      </strong>
                      .
                    </div>
                  )}

                  {snapshot.organizerUpi && (
                    <p className="helper-text">
                      Pay via UPI: <strong style={{ color: 'var(--ink-primary)' }}>{snapshot.organizerUpi}</strong>
                    </p>
                  )}
                </div>

                {/* If not lifted yet, let member simulate lifting in any future month */}
                {!selected.liftMonth && (
                  <div className="card list-stack" style={{ gap: 8 }}>
                    <p className="row-title" style={{ fontSize: 14.5 }}>
                      <Calculator size={16} color="var(--brand-primary)" />
                      What if I lift in Month {Math.max(selected.currentMonth, Math.min(simMonth, selected.durationMonths))}?
                    </p>
                    <input
                      type="range"
                      min={selected.currentMonth}
                      max={selected.durationMonths}
                      value={Math.max(selected.currentMonth, Math.min(simMonth, selected.durationMonths))}
                      onChange={(e) => setSimMonth(Number(e.target.value))}
                      style={{ width: '100%', accentColor: 'var(--brand-primary)' }}
                    />
                    {(() => {
                      const m = Math.max(selected.currentMonth, Math.min(simMonth, selected.durationMonths));
                      const s = simulateLift(selected, m);
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 12.5 }}>
                          <div>
                            <span className="helper-text">You Get</span>
                            <p className="num" style={{ margin: '2px 0 0', fontWeight: 700, color: 'var(--brand-primary)' }}>
                              {formatINR(s.payout)}
                            </p>
                          </div>
                          <div>
                            <span className="helper-text">Total Paid</span>
                            <p className="num" style={{ margin: '2px 0 0', fontWeight: 700 }}>
                              {formatINR(s.totalPaid)}
                            </p>
                          </div>
                          <div>
                            <span className="helper-text">{s.netDifference >= 0 ? 'Net Gain' : 'Net Cost'}</span>
                            <p
                              className="num"
                              style={{
                                margin: '2px 0 0',
                                fontWeight: 700,
                                color: s.netDifference >= 0 ? 'var(--status-paid)' : 'var(--status-pending)',
                              }}
                            >
                              {s.netDifference >= 0 ? '+' : ''}
                              {formatINR(s.netDifference)}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Full Month-by-Month Passbook Table */}
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th>Due</th>
                        <th>Paid</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: selected.durationMonths }, (_, i) => i + 1).map((m) => {
                        const due = getSlotDueForMonth(selected, selected.liftMonth, m);
                        const entries = selected.paymentsByMonth[m] ?? [];
                        const paid = entries.reduce((sum, e) => sum + e.amount, 0);
                        const status =
                          paid >= due
                            ? 'paid'
                            : paid > 0
                            ? 'partial'
                            : m > selected.currentMonth
                            ? 'upcoming'
                            : 'pending';

                        return (
                          <tr key={m} className={m === selected.currentMonth ? 'highlight-row' : ''}>
                            <td className="num" style={{ fontWeight: 700 }}>
                              M{m}
                              <div style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--ink-muted)' }}>
                                {getCalendarMonthLabel(selected.startMonth, m)}
                              </div>
                            </td>
                            <td className="num">
                              {formatINR(due)}
                              {selected.liftMonth === m && (
                                <div style={{ fontSize: 10, color: 'var(--brand-gold)', fontWeight: 700 }}>
                                  Lifted ★
                                </div>
                              )}
                            </td>
                            <td className="num" style={{ fontWeight: 600 }}>
                              {paid > 0 ? formatINR(paid) : '—'}
                              {entries.length > 0 && (
                                <div style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
                                  {entries[entries.length - 1].mode} • {entries[entries.length - 1].date}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={`badge badge-${status}`}>
                                {status === 'paid' && <CheckCircle2 size={11} />}
                                {status === 'paid'
                                  ? 'Paid'
                                  : status === 'partial'
                                  ? 'Partial'
                                  : status === 'upcoming'
                                  ? 'Upcoming'
                                  : 'Due'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
};
