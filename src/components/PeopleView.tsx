import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronRight,
  Download,
  MessageCircle,
  Phone,
  Plus,
  Search,
  User,
} from 'lucide-react';
import type { AppData, Member } from '../types';
import {
  formatCompactINR,
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  parseLedgerNumber,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import { exportAllChitsCsv } from '../utils/storage';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface PeopleViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onAddPerson: (member: Member) => void;
  onBulkUpdatePhones: (phoneMap: Record<string, string>) => void;
  onShowToast: (msg: string) => void;
}

type ViewMode = 'people' | 'all_chits';
type PersonFilter = 'all' | 'due' | 'paid';
type ChitFilter = 'all' | 'paid_out' | 'not_paid_out' | 'settled';

export const PeopleView: React.FC<PeopleViewProps> = ({
  data,
  onOpenPerson,
  onAddPerson,
  onBulkUpdatePhones,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('people');
  const [query, setQuery] = useState('');
  const [personFilter, setPersonFilter] = useState<PersonFilter>('all');
  const [chitFilter, setChitFilter] = useState<ChitFilter>('all');

  // Add Person modal
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [notes, setNotes] = useState('');

  // Bulk Phone Entry modal
  const [showBulkPhones, setShowBulkPhones] = useState(false);
  const [bulkMissingOnly, setBulkMissingOnly] = useState(true);
  const [phoneDrafts, setPhoneDrafts] = useState<Record<string, string>>({});

  const memberMap = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);

  const personRows = useMemo(() => {
    return data.members.map((m) => {
      const chits = data.chits.filter((c) => c.memberId === m.id);
      const activeChits = chits.filter((c) => c.status === 'active');
      let totalDue = 0;
      let totalPaid = 0;
      const ledgerNums: string[] = [];
      for (const c of chits) {
        if (c.ledgerNo) ledgerNums.push(c.ledgerNo.toLowerCase());
        const life = getChitLifetimeSummary(c);
        totalDue += life.overdueTillCurrent;
        totalPaid += life.totalPaid;
      }

      const activeLoans = data.loans.filter((l) => l.memberId === m.id && l.status === 'active');
      let loanInterestDue = 0;
      for (const l of activeLoans) {
        loanInterestDue += getLoanLiveSummary(l).interestBalanceDue;
      }

      return {
        member: m,
        chits,
        activeChits,
        ledgerNums,
        totalDue,
        totalPaid,
        activeLoansCount: activeLoans.length,
        loanInterestDue,
      };
    });
  }, [data.members, data.chits, data.loans]);

  const filteredPeople = personRows.filter((row) => {
    if (personFilter === 'due' && row.totalDue <= 0) return false;
    if (personFilter === 'paid' && row.totalDue > 0) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const qDigits = q.replace('#', '');
    return (
      row.member.name.toLowerCase().includes(q) ||
      row.member.phone.includes(q) ||
      row.ledgerNums.some((ln) => ln.includes(q) || ln.replace('#', '') === qDigits)
    );
  });

  // Flat "All Chits" list sorted by Ledger #
  const sortedChits = useMemo(() => {
    return [...data.chits].sort((a, b) => {
      const na = parseLedgerNumber(a.ledgerNo);
      const nb = parseLedgerNumber(b.ledgerNo);
      if (na !== nb) return na - nb;
      return a.startMonth.localeCompare(b.startMonth);
    });
  }, [data.chits]);

  const filteredChits = sortedChits.filter((c) => {
    if (chitFilter === 'paid_out' && !(c.status === 'active' && c.payoutDisbursed)) return false;
    if (chitFilter === 'not_paid_out' && !(c.status === 'active' && !c.payoutDisbursed)) return false;
    if (chitFilter === 'settled' && c.status !== 'completed') return false;

    const q = query.trim().toLowerCase();
    if (!q) return true;
    const mem = memberMap.get(c.memberId);
    const qDigits = q.replace('#', '');
    return (
      (mem?.name.toLowerCase().includes(q) ?? false) ||
      (mem?.phone.includes(q) ?? false) ||
      (c.ledgerNo?.toLowerCase().includes(q) ?? false) ||
      (c.ledgerNo?.replace('#', '') === qDigits) ||
      getChitDisplayName(c).toLowerCase().includes(q) ||
      c.startMonth.includes(q)
    );
  });

  const missingPhonesCount = data.members.filter((m) => !m.phone.trim()).length;

  const openBulkPhones = () => {
    const drafts: Record<string, string> = {};
    for (const m of data.members) {
      drafts[m.id] = m.phone;
    }
    setPhoneDrafts(drafts);
    setBulkMissingOnly(missingPhonesCount > 0);
    setShowBulkPhones(true);
  };

  const handleSaveBulkPhones = (e: React.FormEvent) => {
    e.preventDefault();
    onBulkUpdatePhones(phoneDrafts);
    setShowBulkPhones(false);
    onShowToast('Saved WhatsApp phone numbers!');
  };

  const handleAddPerson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const m: Member = {
      id: generateId('mem'),
      name: name.trim(),
      phone: phone.trim(),
      referredBy: referredBy.trim() || undefined,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onAddPerson(m);
    setName('');
    setPhone('');
    setReferredBy('');
    setNotes('');
    setShowAdd(false);
    onOpenPerson(m.id);
    onShowToast(`Added ${m.name} — tap + Add Chit to assign chits`);
  };

  const paidOutCount = data.chits.filter((c) => c.status === 'active' && c.payoutDisbursed).length;
  const notPaidOutCount = data.chits.filter((c) => c.status === 'active' && !c.payoutDisbursed).length;
  const settledCount = data.chits.filter((c) => c.status === 'completed').length;

  return (
    <div className="list-stack" style={{ gap: 12 }}>
      {/* Top View Mode Switcher: By Person vs All Chits */}
      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'people' ? 'active' : ''}`}
          onClick={() => setViewMode('people')}
        >
          By Person ({data.members.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'all_chits' ? 'active' : ''}`}
          onClick={() => setViewMode('all_chits')}
        >
          All Chits ({data.chits.length})
        </button>
      </div>

      {/* Search + Bulk Phones + CSV + Add Person */}
      <div style={{ display: 'flex', gap: 6 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone, or #38..."
          />
        </div>
        <button
          type="button"
          className="icon-btn"
          title={`Bulk Edit Phones (${missingPhonesCount} missing)`}
          aria-label="Bulk add phone numbers"
          onClick={openBulkPhones}
          style={
            missingPhonesCount > 0
              ? { borderColor: 'rgba(184,134,45,0.45)', background: 'var(--brand-gold-soft)', color: '#8f6215' }
              : undefined
          }
        >
          <Phone size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Export All to CSV"
          aria-label="Export CSV"
          onClick={() => {
            exportAllChitsCsv(data);
            onShowToast('Exported CSV ledger');
          }}
        >
          <Download size={16} />
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ minHeight: 40, padding: '0 10px' }}
          onClick={() => setShowAdd(true)}
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      {/* VIEW 1: BY PERSON */}
      {viewMode === 'people' && (
        <>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${personFilter === 'all' ? 'active' : ''}`}
              onClick={() => setPersonFilter('all')}
            >
              All ({personRows.length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${personFilter === 'due' ? 'active' : ''}`}
              onClick={() => setPersonFilter('due')}
            >
              Due ({personRows.filter((r) => r.totalDue > 0).length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${personFilter === 'paid' ? 'active' : ''}`}
              onClick={() => setPersonFilter('paid')}
            >
              Paid ({personRows.filter((r) => r.totalDue === 0).length})
            </button>
          </div>

          {filteredPeople.length === 0 ? (
            <div className="empty-state">
              <User size={28} color="var(--brand-primary)" />
              <h3>No people found</h3>
              <p>Try a different search or tap Add to add a new person.</p>
            </div>
          ) : (
            <div className="list-stack" style={{ gap: 10 }}>
              {filteredPeople.map((row) => (
                <div key={row.member.id} className="card" style={{ padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <button
                      type="button"
                      style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
                      onClick={() => onOpenPerson(row.member.id)}
                    >
                      <p className="row-title" style={{ fontSize: 15.5 }}>
                        {row.member.name}
                        {row.activeLoansCount > 0 && <span className="badge badge-gold">+Loan</span>}
                      </p>
                      <p className="row-meta num">
                        {row.member.phone || 'No phone'} • Paid {formatINR(row.totalPaid)}
                      </p>
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {row.totalDue > 0 ? (
                        <>
                          <span className="badge badge-pending num">{formatINR(row.totalDue)} due</span>
                          <button
                            type="button"
                            className="btn btn-whatsapp btn-sm"
                            aria-label={`Remind ${row.member.name}`}
                            onClick={() => {
                              const msg = composeCombinedMemberReminderMessage({
                                memberName: row.member.name,
                                totalDue: row.totalDue,
                                organizerName: data.settings.organizerName,
                              });
                              openWhatsApp(row.member.phone, msg);
                            }}
                          >
                            <MessageCircle size={14} />
                          </button>
                        </>
                      ) : (
                        <span className="badge badge-paid">Clear</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-subtle)',
                      textAlign: 'left',
                    }}
                    onClick={() => onOpenPerson(row.member.id)}
                  >
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {row.activeChits.length === 0 ? (
                        <span className="helper-text">
                          {row.chits.length > 0 ? 'All chits settled' : 'No active chits — tap to add'}
                        </span>
                      ) : (
                        row.activeChits.map((c) => (
                          <span
                            key={c.id}
                            className={`badge ${c.payoutDisbursed ? 'badge-gold' : 'badge-brand'} num`}
                          >
                            {c.ledgerNo ? `${c.ledgerNo} ` : ''}
                            {formatCompactINR(c.chitValue)} • {c.startMonth}
                            {c.payoutDisbursed ? ' ✓' : ''}
                          </span>
                        ))
                      )}
                    </div>
                    <ChevronRight size={16} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* VIEW 2: ALL CHITS FLAT LIST BY LEDGER # */}
      {viewMode === 'all_chits' && (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['all', `All (${data.chits.length})`],
                ['paid_out', `Paid Out (${paidOutCount})`],
                ['not_paid_out', `Pending Payout (${notPaidOutCount})`],
                ['settled', `Settled (${settledCount})`],
              ] as Array<[ChitFilter, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm ${chitFilter === k ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setChitFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredChits.length === 0 ? (
            <div className="empty-state">
              <h3>No matching chits</h3>
              <p>Try clearing your filter or search query.</p>
            </div>
          ) : (
            <div className="list-card">
              {filteredChits.map((c) => {
                const mem = memberMap.get(c.memberId);
                const cur = getChitMonthState(c, c.currentMonth);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="list-row"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => onOpenPerson(c.memberId)}
                  >
                    <div className="row-main">
                      <p className="row-title">
                        {c.ledgerNo && <span className="badge badge-upcoming">{c.ledgerNo}</span>}
                        <span>{mem?.name ?? 'Unknown'}</span>
                        <span className="badge badge-brand num">{formatCompactINR(c.chitValue)}</span>
                      </p>
                      <p className="row-meta num">
                        {getCalendarMonthLabel(c.startMonth, 1)} • M{c.currentMonth}/{c.durationMonths} •{' '}
                        {formatINR(cur.due)}/mo
                        {c.scheduledPayoutMonth && !c.payoutDisbursed
                          ? ` • Sched ${getCalendarMonthLabel(c.scheduledPayoutMonth, 1)}`
                          : ''}
                      </p>
                    </div>
                    <div className="row-right">
                      {c.status === 'completed' ? (
                        <span className="badge badge-paid">Settled</span>
                      ) : c.payoutDisbursed ? (
                        <span className="badge badge-gold">
                          <Award size={11} /> Paid Out
                        </span>
                      ) : (
                        <span className="badge badge-upcoming">Active</span>
                      )}
                      {c.status === 'active' && (
                        <span
                          className="num"
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: cur.remaining > 0 ? 'var(--status-pending)' : 'var(--status-paid)',
                          }}
                        >
                          {cur.remaining > 0 ? `${formatINR(cur.remaining)} due` : 'Paid'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Bulk Phone Number Entry Sheet */}
      <BottomSheet
        open={showBulkPhones}
        onClose={() => setShowBulkPhones(false)}
        title="Bulk Add WhatsApp Numbers"
      >
        <form onSubmit={handleSaveBulkPhones} className="list-stack" style={{ gap: 12 }}>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${bulkMissingOnly ? 'active' : ''}`}
              onClick={() => setBulkMissingOnly(true)}
            >
              Missing Only ({missingPhonesCount})
            </button>
            <button
              type="button"
              className={`segmented-btn ${!bulkMissingOnly ? 'active' : ''}`}
              onClick={() => setBulkMissingOnly(false)}
            >
              All People ({data.members.length})
            </button>
          </div>

          <div className="list-card">
            {data.members
              .filter((m) => (!bulkMissingOnly ? true : !m.phone.trim()))
              .map((m) => (
                <div key={m.id} className="list-row" style={{ gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p className="row-title" style={{ fontSize: 14 }}>{m.name}</p>
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    className="field-input num"
                    style={{ width: 155, minHeight: 36, padding: '6px 10px', fontSize: 14 }}
                    placeholder="10-digit mobile"
                    value={phoneDrafts[m.id] ?? ''}
                    onChange={(e) =>
                      setPhoneDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                  />
                </div>
              ))}
          </div>

          <button type="submit" className="btn btn-primary btn-full">
            <Check size={17} />
            Save All Phone Numbers
          </button>
        </form>
      </BottomSheet>

      {/* Add Person Bottom Sheet */}
      <BottomSheet open={showAdd} onClose={() => setShowAdd(false)} title="Add Person">
        <form onSubmit={handleAddPerson} className="list-stack" style={{ gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="p-name">Full Name</label>
            <input
              id="p-name"
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Suresh Babu"
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="p-phone">WhatsApp Mobile</label>
            <input
              id="p-phone"
              type="tel"
              className="field-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="p-ref">Referred By (Optional)</label>
            <input
              id="p-ref"
              className="field-input"
              value={referredBy}
              onChange={(e) => setReferredBy(e.target.value)}
              placeholder="Guarantor / Friend"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="p-notes">Notes (Optional)</label>
            <input
              id="p-notes"
              className="field-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any details"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full">
            Save Person
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
