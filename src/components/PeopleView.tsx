import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  MessageCircle,
  Plus,
  Search,
  User,
} from 'lucide-react';
import type { AppData, Member } from '../types';
import {
  formatCompactINR,
  formatINR,
  generateId,
  getChitLifetimeSummary,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import { exportAllChitsCsv } from '../utils/storage';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface PeopleViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onAddPerson: (member: Member) => void;
  onShowToast: (msg: string) => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  data,
  onOpenPerson,
  onAddPerson,
  onShowToast,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'due' | 'paid'>('all');
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [notes, setNotes] = useState('');

  const personRows = useMemo(() => {
    return data.members.map((m) => {
      const chits = data.chits.filter((c) => c.memberId === m.id);
      const activeChits = chits.filter((c) => c.status === 'active');
      let totalDue = 0;
      let totalPaid = 0;
      for (const c of chits) {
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
        totalDue,
        totalPaid,
        activeLoansCount: activeLoans.length,
        loanInterestDue,
      };
    });
  }, [data.members, data.chits, data.loans]);

  const filtered = personRows.filter((row) => {
    if (filter === 'due' && row.totalDue <= 0) return false;
    if (filter === 'paid' && row.totalDue > 0) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return row.member.name.toLowerCase().includes(q) || row.member.phone.includes(q);
  });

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

  return (
    <div className="list-stack" style={{ gap: 13 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search person or phone..."
          />
        </div>
        <button
          type="button"
          className="icon-btn"
          title="Export All to CSV"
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
          style={{ minHeight: 42 }}
          onClick={() => setShowAdd(true)}
        >
          <Plus size={16} />
          Person
        </button>
      </div>

      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({personRows.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${filter === 'due' ? 'active' : ''}`}
          onClick={() => setFilter('due')}
        >
          Due ({personRows.filter((r) => r.totalDue > 0).length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${filter === 'paid' ? 'active' : ''}`}
          onClick={() => setFilter('paid')}
        >
          Paid ({personRows.filter((r) => r.totalDue === 0).length})
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <User size={28} color="var(--brand-primary)" />
          <h3>No people found</h3>
          <p>Add a person and attach one or more ₹1L, ₹2L, ₹5L, ₹10L, or custom chits directly under their name.</p>
          <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}>
            <Plus size={16} />
            Add Person
          </button>
        </div>
      ) : (
        <div className="list-stack" style={{ gap: 10 }}>
          {filtered.map((row) => (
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

              {/* Chit tags belonging to this person */}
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
                    <span className="helper-text">No active chits — tap to add</span>
                  ) : (
                    row.activeChits.map((c) => (
                      <span
                        key={c.id}
                        className={`badge ${c.payoutDisbursed ? 'badge-gold' : 'badge-brand'} num`}
                      >
                        {formatCompactINR(c.chitValue)} • {c.startMonth}
                        {c.payoutDisbursed ? ' ✓ Paid Out' : ''}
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
