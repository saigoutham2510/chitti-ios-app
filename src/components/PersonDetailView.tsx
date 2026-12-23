import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  MessageCircle,
  Percent,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Member, MoneyLoan, PaymentMode, PersonChit } from '../types';
import {
  formatINR,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  getEndMonthLabel,
  getMonthPayout,
  todayISO,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import {
  composeCombinedMemberReminderMessage,
  composeLiftMessage,
  openWhatsApp,
} from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface PersonDetailViewProps {
  member: Member;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
  onBack: () => void;
  onUpdateMember: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onAddChitForPerson: () => void;
  onUpdateChit: (chit: PersonChit) => void;
  onDeleteChit: (chitId: string) => void;
  onOpenCollect: (chitId: string, month: number) => void;
  onOpenInterestTab: () => void;
  onShowToast: (msg: string) => void;
}

export const PersonDetailView: React.FC<PersonDetailViewProps> = ({
  member,
  chits,
  loans,
  organizerName,
  onBack,
  onUpdateMember,
  onDeleteMember,
  onAddChitForPerson,
  onUpdateChit,
  onDeleteChit,
  onOpenCollect,
  onOpenInterestTab,
  onShowToast,
}) => {
  // Edit Person Modal
  const [showEditPerson, setShowEditPerson] = useState(false);
  const [editName, setEditName] = useState(member.name);
  const [editPhone, setEditPhone] = useState(member.phone);
  const [editRef, setEditRef] = useState(member.referredBy ?? '');
  const [editNotes, setEditNotes] = useState(member.notes ?? '');

  // Lift Modal for a specific chit
  const [liftChitId, setLiftChitId] = useState<string | null>(null);
  const [liftMonthVal, setLiftMonthVal] = useState<string>('');
  const [payoutDisbursed, setPayoutDisbursed] = useState(false);
  const [payoutDate, setPayoutDate] = useState(todayISO());
  const [payoutMode, setPayoutMode] = useState<PaymentMode>('Bank');
  const [suretyNote, setSuretyNote] = useState('');

  // Track which chits have their full 20-month grid expanded
  const [expandedChits, setExpandedChits] = useState<Record<string, boolean>>({});

  const liftChit = chits.find((c) => c.id === liftChitId) ?? null;

  const totals = useMemo(() => {
    let totalDue = 0;
    let totalPaid = 0;
    let activeCount = 0;
    for (const c of chits) {
      if (c.status === 'active') activeCount += 1;
      const life = getChitLifetimeSummary(c);
      totalDue += life.overdueTillCurrent;
      totalPaid += life.totalPaid;
    }
    const activeLoans = loans.filter((l) => l.status === 'active');
    let loanPrincipal = 0;
    let loanIntDue = 0;
    for (const l of activeLoans) {
      const s = getLoanLiveSummary(l);
      loanPrincipal += s.principalRemaining;
      loanIntDue += s.interestBalanceDue;
    }
    return {
      totalDue,
      totalPaid,
      activeCount,
      activeLoans,
      loanPrincipal,
      loanIntDue,
    };
  }, [chits, loans]);

  const openLiftModal = (c: PersonChit) => {
    setLiftChitId(c.id);
    setLiftMonthVal(c.liftMonth ? String(c.liftMonth) : String(c.currentMonth));
    setPayoutDisbursed(c.payoutDisbursed);
    setPayoutDate(c.payoutDate ?? todayISO());
    setPayoutMode(c.payoutMode ?? 'Bank');
    setSuretyNote(c.suretyNote ?? '');
  };

  const handleSaveLift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liftChit) return;
    const m = liftMonthVal ? Number(liftMonthVal) : null;
    onUpdateChit({
      ...liftChit,
      liftMonth: m,
      payoutDisbursed: m ? payoutDisbursed : false,
      payoutDate: m && payoutDisbursed ? payoutDate : undefined,
      payoutMode: m && payoutDisbursed ? payoutMode : undefined,
      suretyNote: m && suretyNote.trim() ? suretyNote.trim() : undefined,
    });
    onShowToast(
      m
        ? `Marked lifted in Month ${m}. Extra ${formatINR(liftChit.postLiftExtra)}/mo applies from Month ${m + 1}.`
        : 'Cleared lift status'
    );
    setLiftChitId(null);
  };

  const handleSavePerson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    onUpdateMember({
      ...member,
      name: editName.trim(),
      phone: editPhone.trim(),
      referredBy: editRef.trim() || undefined,
      notes: editNotes.trim() || undefined,
    });
    setShowEditPerson(false);
    onShowToast('Person updated');
  };

  const handleSendTotalReminder = () => {
    if (totals.totalDue <= 0) {
      onShowToast('No pending chit dues for this person.');
      return;
    }
    const msg = composeCombinedMemberReminderMessage({
      memberName: member.name,
      totalDue: totals.totalDue,
      organizerName,
    });
    openWhatsApp(member.phone, msg);
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={onBack} style={{ padding: '0 10px' }}>
          <ArrowLeft size={16} />
          People
        </button>
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 17,
              fontWeight: 800,
              margin: 0,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {member.name}
          </h1>
          <p className="helper-text">{member.phone || 'No phone number'}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Edit person"
          onClick={() => {
            setEditName(member.name);
            setEditPhone(member.phone);
            setEditRef(member.referredBy ?? '');
            setEditNotes(member.notes ?? '');
            setShowEditPerson(true);
          }}
        >
          <Edit3 size={16} />
        </button>
      </div>

      {/* Person Overview Hero Card */}
      <section className="hero-card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <p className="hero-eyebrow">Total Pending Across All Chits</p>
            <p
              className="hero-amount num"
              style={{ color: totals.totalDue > 0 ? '#fca5a5' : '#86efac' }}
            >
              {totals.totalDue > 0 ? formatINR(totals.totalDue) : 'All Paid'}
            </p>
          </div>
          {totals.totalDue > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#1b8f48', color: '#fff' }}
              onClick={handleSendTotalReminder}
            >
              <MessageCircle size={15} />
              Remind
            </button>
          )}
        </div>

        <div className="hero-metrics" style={{ marginTop: 14 }}>
          <div>
            <p className="hero-metric-label">Active Chits</p>
            <p className="hero-metric-val num">{totals.activeCount}</p>
          </div>
          <div>
            <p className="hero-metric-label">Total Paid</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatINR(totals.totalPaid)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Interest Loans</p>
            <p className="hero-metric-val num">{totals.activeLoans.length}</p>
          </div>
        </div>
      </section>

      {/* Active Money Interest Card (if linked to this person) */}
      {totals.activeLoans.length > 0 && (
        <div
          className="card"
          style={{
            background: 'var(--brand-gold-soft)',
            borderColor: 'rgba(184, 134, 45, 0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div>
            <p className="row-title" style={{ fontSize: 14, color: '#6b4b12' }}>
              <Percent size={14} /> Money Interest ({totals.activeLoans.length} active)
            </p>
            <p className="row-meta num" style={{ color: '#6b4b12' }}>
              Principal {formatINR(totals.loanPrincipal)} • Int. Pending{' '}
              <strong>{formatINR(totals.loanIntDue)}</strong>
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: '#fff' }}
            onClick={onOpenInterestTab}
          >
            Open
          </button>
        </div>
      )}

      {/* Chits Section Header */}
      <div className="section-header" style={{ marginBottom: 0 }}>
        <h2 className="section-title">Chits ({chits.length})</h2>
        <button type="button" className="btn btn-primary btn-sm" onClick={onAddChitForPerson}>
          <Plus size={15} />
          Add Chit
        </button>
      </div>

      {chits.length === 0 ? (
        <div className="empty-state">
          <h3>No chits for {member.name} yet</h3>
          <p>Tap Add Chit to attach a ₹1L, ₹2L, ₹5L, ₹10L, or custom chit directly to {member.name}.</p>
          <button type="button" className="btn btn-primary" onClick={onAddChitForPerson}>
            <Plus size={16} />
            Add First Chit
          </button>
        </div>
      ) : (
        <div className="list-stack" style={{ gap: 12 }}>
          {chits.map((chit) => {
            const life = getChitLifetimeSummary(chit);
            const cur = getChitMonthState(chit, chit.currentMonth);
            const curLabel = getCalendarMonthLabel(chit.startMonth, chit.currentMonth);
            const isExpanded = Boolean(expandedChits[chit.id]);

            const stepMonth = (delta: number) => {
              const next = Math.max(1, Math.min(chit.durationMonths, chit.currentMonth + delta));
              if (next !== chit.currentMonth) {
                onUpdateChit({ ...chit, currentMonth: next });
              }
            };

            return (
              <div key={chit.id} className="card list-stack" style={{ gap: 12 }}>
                {/* Chit Card Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <p className="row-title" style={{ fontSize: 16 }}>
                      {chit.ledgerNo && <span className="badge badge-upcoming">{chit.ledgerNo}</span>}
                      {getChitDisplayName(chit)}
                      {chit.status === 'completed' && (
                        <span className="badge badge-paid">Settled</span>
                      )}
                    </p>
                    <p className="row-meta num" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      <Calendar size={12} />
                      <span>
                        {getCalendarMonthLabel(chit.startMonth, 1)} →{' '}
                        {getEndMonthLabel(chit.startMonth, chit.durationMonths)}
                      </span>
                      <span>•</span>
                      <span>
                        {formatINR(chit.baseInstallment)}/mo
                        {chit.postLiftExtra > 0 ? ` (+${formatINR(chit.postLiftExtra)} post-lift)` : ''}
                      </span>
                    </p>
                    {chit.scheduledPayoutMonth && !chit.payoutDisbursed && (
                      <p className="row-meta" style={{ color: 'var(--brand-primary)', fontWeight: 600 }}>
                        Scheduled Payout: {getCalendarMonthLabel(chit.scheduledPayoutMonth, 1)}
                      </p>
                    )}
                  </div>
                  {chit.payoutDisbursed ? (
                    <span className="badge badge-gold num">
                      <Award size={12} /> Paid Out{chit.liftMonth ? ` (M${chit.liftMonth})` : ''}
                    </span>
                  ) : chit.liftMonth ? (
                    <span className="badge badge-partial num">Lifted M{chit.liftMonth}</span>
                  ) : (
                    <span className="badge badge-upcoming">Active</span>
                  )}
                </div>

                {/* Active Month Stepper & Current Month Payment */}
                <div
                  style={{
                    background: 'var(--bg-subtle)',
                    borderRadius: 14,
                    padding: '11px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={chit.currentMonth <= 1}
                        aria-label="Previous month"
                        onClick={() => stepMonth(-1)}
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <div style={{ textAlign: 'center', minWidth: 94 }}>
                        <span className="num" style={{ fontWeight: 700, fontSize: 14 }}>
                          Month {chit.currentMonth}/{chit.durationMonths}
                        </span>
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{curLabel}</div>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={chit.currentMonth >= chit.durationMonths}
                        aria-label="Next month"
                        onClick={() => stepMonth(1)}
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span className={`badge badge-${cur.status} num`}>
                        {cur.status === 'paid'
                          ? `Paid ${formatINR(cur.paid)}`
                          : cur.status === 'partial'
                          ? `${formatINR(cur.remaining)} left`
                          : `Due ${formatINR(cur.due)}`}
                      </span>
                      {cur.isPostLiftRate && (
                        <div style={{ fontSize: 10.5, color: '#8f6215', fontWeight: 600, marginTop: 2 }}>
                          Includes +{formatINR(chit.postLiftExtra)}
                        </div>
                      )}
                    </div>
                  </div>

                  {life.overdueTillCurrent > cur.remaining && (
                    <div
                      style={{
                        background: 'var(--status-pending-bg)',
                        color: 'var(--status-pending)',
                        borderRadius: 9,
                        padding: '6px 10px',
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span className="num">
                        Total Due (incl. earlier months): {formatINR(life.overdueTillCurrent)}
                      </span>
                      {life.firstPendingMonth && life.firstPendingMonth !== chit.currentMonth && (
                        <button
                          type="button"
                          style={{ color: 'var(--status-pending)', textDecoration: 'underline', fontWeight: 700 }}
                          onClick={() => onOpenCollect(chit.id, life.firstPendingMonth!)}
                        >
                          Pay M{life.firstPendingMonth}
                        </button>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => onOpenCollect(chit.id, chit.currentMonth)}
                    >
                      {cur.status === 'paid' ? `View M${chit.currentMonth}` : `Collect M${chit.currentMonth}`}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ background: '#fff' }}
                      onClick={() => openLiftModal(chit)}
                    >
                      <Award size={14} />
                      {chit.liftMonth ? `Lift (M${chit.liftMonth})` : 'Mark Lifted'}
                    </button>
                  </div>
                </div>

                {/* Lift Info Note if lifted */}
                {chit.liftMonth && (
                  <p className="helper-text num" style={{ color: '#6b4b12' }}>
                    <strong>Lifted M{chit.liftMonth}:</strong> Payout{' '}
                    <strong>{formatINR(getMonthPayout(chit, chit.liftMonth))}</strong> (
                    {chit.payoutDisbursed ? `Disbursed ${chit.payoutDate ?? ''}` : 'Not disbursed yet'})
                    {chit.suretyNote ? ` • Surety: ${chit.suretyNote}` : ''}
                  </p>
                )}

                {/* Toggle All 20 Months Grid */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="section-action"
                    onClick={() =>
                      setExpandedChits((prev) => ({ ...prev, [chit.id]: !prev[chit.id] }))
                    }
                  >
                    {isExpanded ? 'Hide All Months' : `Show All ${chit.durationMonths} Months`}
                  </button>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="helper-text"
                      style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}
                      onClick={() => {
                        const nextStatus = chit.status === 'active' ? 'completed' : 'active';
                        onUpdateChit({ ...chit, status: nextStatus });
                        onShowToast(`Marked chit ${nextStatus}`);
                      }}
                    >
                      {chit.status === 'active' ? 'Complete' : 'Reopen'}
                    </button>
                    <button
                      type="button"
                      className="helper-text"
                      style={{ fontWeight: 600, color: 'var(--status-pending)' }}
                      onClick={() => {
                        if (window.confirm(`Delete ${getChitDisplayName(chit)} for ${member.name}?`)) {
                          onDeleteChit(chit.id);
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5, 1fr)',
                      gap: 6,
                    }}
                  >
                    {Array.from({ length: chit.durationMonths }, (_, i) => i + 1).map((m) => {
                      const st = getChitMonthState(chit, m);
                      const isLift = chit.liftMonth === m;
                      const bg =
                        st.status === 'paid'
                          ? 'var(--status-paid-bg)'
                          : st.status === 'partial'
                          ? 'var(--status-partial-bg)'
                          : st.status === 'pending'
                          ? 'var(--status-pending-bg)'
                          : 'var(--bg-subtle)';
                      const color =
                        st.status === 'paid'
                          ? 'var(--status-paid)'
                          : st.status === 'partial'
                          ? 'var(--status-partial)'
                          : st.status === 'pending'
                          ? 'var(--status-pending)'
                          : 'var(--ink-muted)';

                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onOpenCollect(chit.id, m)}
                          style={{
                            padding: '7px 4px',
                            borderRadius: 10,
                            background: bg,
                            color,
                            border: isLift
                              ? '1.5px solid var(--brand-gold)'
                              : m === chit.currentMonth
                              ? '1.5px solid var(--brand-primary)'
                              : '1px solid transparent',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 1,
                          }}
                        >
                          <span className="num" style={{ fontSize: 11.5, fontWeight: 700 }}>
                            M{m}{isLift ? '★' : ''}
                          </span>
                          <span style={{ fontSize: 9, opacity: 0.85, lineHeight: 1.1 }}>
                            {getCalendarMonthLabel(chit.startMonth, m).replace(' 20', ' ')}
                          </span>
                          <span className="num" style={{ fontSize: 9.5, fontWeight: 700 }}>
                            {st.status === 'paid'
                              ? 'Paid'
                              : st.status === 'partial'
                              ? 'Part'
                              : st.status === 'pending'
                              ? 'Due'
                              : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Person Button */}
      <button
        type="button"
        className="btn btn-danger btn-full"
        onClick={() => {
          if (window.confirm(`Delete ${member.name} and all their chit records?`)) {
            onDeleteMember(member.id);
          }
        }}
      >
        <Trash2 size={15} />
        Delete Person
      </button>

      {/* Lift Bottom Sheet */}
      <BottomSheet
        open={Boolean(liftChit)}
        onClose={() => setLiftChitId(null)}
        title={liftChit ? `Lift Status — ${getChitDisplayName(liftChit)}` : 'Lift Status'}
      >
        {liftChit && (
          <form onSubmit={handleSaveLift} className="list-stack" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="lift-m">Lifted in Which Month?</label>
              <select
                id="lift-m"
                className="field-select"
                value={liftMonthVal}
                onChange={(e) => setLiftMonthVal(e.target.value)}
              >
                <option value="">— Not Lifted Yet —</option>
                {Array.from({ length: liftChit.durationMonths }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Month {m} ({getCalendarMonthLabel(liftChit.startMonth, m)}) — Payout{' '}
                    {formatINR(getMonthPayout(liftChit, m))}
                  </option>
                ))}
              </select>
              {liftMonthVal && (
                <p className="helper-text num">
                  Payout: <strong>{formatINR(getMonthPayout(liftChit, Number(liftMonthVal)))}</strong>.
                  From Month {Math.min(liftChit.durationMonths, Number(liftMonthVal) + 1)} onwards,
                  monthly payment becomes{' '}
                  <strong>{formatINR(liftChit.baseInstallment + liftChit.postLiftExtra)}</strong>.
                </p>
              )}
            </div>

            {liftMonthVal && (
              <>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 12,
                    borderRadius: 12,
                    background: payoutDisbursed ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={payoutDisbursed}
                    onChange={(e) => setPayoutDisbursed(e.target.checked)}
                    style={{ width: 19, height: 19, accentColor: 'var(--brand-primary)' }}
                  />
                  Payout disbursed to {member.name}
                </label>

                {payoutDisbursed && (
                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label">Disbursed Date</label>
                      <input
                        type="date"
                        className="field-input"
                        value={payoutDate}
                        onChange={(e) => setPayoutDate(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Mode</label>
                      <select
                        className="field-select"
                        value={payoutMode}
                        onChange={(e) => setPayoutMode(e.target.value as PaymentMode)}
                      >
                        <option value="Bank">Bank</option>
                        <option value="UPI">UPI</option>
                        <option value="Cash">Cash</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="field-group">
                  <label className="field-label">Surety / PDC / Pro-Note</label>
                  <input
                    className="field-input"
                    value={suretyNote}
                    onChange={(e) => setSuretyNote(e.target.value)}
                    placeholder="Cheque #, pro-note, guarantor..."
                  />
                </div>
              </>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                <CheckCircle2 size={16} />
                Save Lift
              </button>
              {liftMonthVal && (
                <button
                  type="button"
                  className="btn btn-whatsapp"
                  onClick={() => {
                    const m = Number(liftMonthVal);
                    const msg = composeLiftMessage({
                      memberName: member.name,
                      groupName: getChitDisplayName(liftChit),
                      slotNumber: 1,
                      liftMonth: m,
                      monthLabel: getCalendarMonthLabel(liftChit.startMonth, m),
                      payoutAmount: getMonthPayout(liftChit, m),
                      newMonthlyDue: liftChit.baseInstallment + liftChit.postLiftExtra,
                      nextMonth: m < liftChit.durationMonths ? m + 1 : 0,
                      organizerName,
                    });
                    openWhatsApp(member.phone, msg);
                  }}
                >
                  <MessageCircle size={16} />
                  Notify
                </button>
              )}
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Edit Person Modal */}
      <BottomSheet open={showEditPerson} onClose={() => setShowEditPerson(false)} title="Edit Person">
        <form onSubmit={handleSavePerson} className="list-stack" style={{ gap: 12 }}>
          <div className="field-group">
            <label className="field-label">Full Name</label>
            <input
              className="field-input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label">WhatsApp Phone</label>
            <input
              type="tel"
              className="field-input"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Referred By</label>
            <input
              className="field-input"
              value={editRef}
              onChange={(e) => setEditRef(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Notes</label>
            <input
              className="field-input"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full">
            Save Changes
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
