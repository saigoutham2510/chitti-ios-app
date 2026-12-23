import React, { useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  MessageCircle,
  Percent,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import type { AppData, Member } from '../types';
import {
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getSlotLifetimeSummary,
  getSlotMonthState,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import { buildMemberSnapshot, encodeMemberSnapshotUrl } from '../utils/memberShare';
import {
  composeCombinedMemberReminderMessage,
  composeMemberPortalShareMessage,
  openWhatsApp,
} from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface MembersViewProps {
  data: AppData;
  onAddMember: (member: Member) => void;
  onUpdateMember: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onPreviewMemberPortal: (memberId: string) => void;
  onQuickCollect: (groupId: string, slotId: string, month: number) => void;
  onOpenInterestTab: () => void;
  onShowToast: (msg: string) => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  data,
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  onPreviewMemberPortal,
  onQuickCollect,
  onOpenInterestTab,
  onShowToast,
}) => {
  const [query, setQuery] = useState('');
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  // Add/Edit form fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [notes, setNotes] = useState('');

  const openAdd = () => {
    setEditingMember(null);
    setName('');
    setPhone('');
    setUpiId('');
    setReferredBy('');
    setNotes('');
    setShowAddSheet(true);
  };

  const openEdit = (m: Member) => {
    setEditingMember(m);
    setName(m.name);
    setPhone(m.phone);
    setUpiId(m.upiId ?? '');
    setReferredBy(m.referredBy ?? '');
    setNotes(m.notes ?? '');
    setShowAddSheet(true);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingMember) {
      onUpdateMember({
        ...editingMember,
        name: name.trim(),
        phone: phone.trim(),
        upiId: upiId.trim() || undefined,
        referredBy: referredBy.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onShowToast('Member updated');
    } else {
      onAddMember({
        id: generateId('mem'),
        name: name.trim(),
        phone: phone.trim(),
        upiId: upiId.trim() || undefined,
        referredBy: referredBy.trim() || undefined,
        notes: notes.trim() || undefined,
        createdAt: new Date().toISOString(),
      });
      onShowToast('Member added');
    }
    setShowAddSheet(false);
  };

  const memberStats = useMemo(() => {
    const map = new Map<
      string,
      {
        groupsCount: number;
        slotsCount: number;
        totalPaid: number;
        totalOverdue: number;
        activeLoanPrincipal: number;
        activeLoanInterestDue: number;
        activeLoansCount: number;
        pendingRows: Array<{
          groupId: string;
          groupName: string;
          slotId: string;
          slotNumber: number;
          month: number;
          monthLabel: string;
          remaining: number;
        }>;
        entries: Array<{
          groupId: string;
          groupName: string;
          slotId: string;
          slotNumber: number;
          currentMonth: number;
          firstPendingMonth: number | null;
          liftMonth: number | null;
          totalPaid: number;
          overdue: number;
          totalPayable: number;
        }>;
      }
    >();

    for (const m of data.members) {
      map.set(m.id, {
        groupsCount: 0,
        slotsCount: 0,
        totalPaid: 0,
        totalOverdue: 0,
        activeLoanPrincipal: 0,
        activeLoanInterestDue: 0,
        activeLoansCount: 0,
        pendingRows: [],
        entries: [],
      });
    }

    for (const g of data.groups) {
      const seenMembersInGroup = new Set<string>();
      for (const s of g.slots) {
        const entry = map.get(s.memberId);
        if (!entry) continue;
        if (!seenMembersInGroup.has(s.memberId)) {
          seenMembersInGroup.add(s.memberId);
          entry.groupsCount += 1;
        }
        const life = getSlotLifetimeSummary(g, s);
        let firstPendingMonth: number | null = null;
        for (let m = 1; m <= g.currentMonth; m++) {
          const st = getSlotMonthState(g, s, m);
          if (st.remaining > 0) {
            if (firstPendingMonth === null) firstPendingMonth = m;
            entry.pendingRows.push({
              groupId: g.id,
              groupName: g.name,
              slotId: s.id,
              slotNumber: s.slotNumber,
              month: m,
              monthLabel: getCalendarMonthLabel(g.startMonth, m),
              remaining: st.remaining,
            });
          }
        }
        entry.slotsCount += 1;
        entry.totalPaid += life.totalPaid;
        entry.totalOverdue += life.overdueTillCurrent;
        entry.entries.push({
          groupId: g.id,
          groupName: g.name,
          slotId: s.id,
          slotNumber: s.slotNumber,
          currentMonth: g.currentMonth,
          firstPendingMonth,
          liftMonth: s.liftMonth,
          totalPaid: life.totalPaid,
          overdue: life.overdueTillCurrent,
          totalPayable: life.totalPayableFullTerm,
        });
      }
    }

    for (const loan of data.loans) {
      if (loan.status !== 'active' || !loan.memberId) continue;
      const entry = map.get(loan.memberId);
      if (!entry) continue;
      const sum = getLoanLiveSummary(loan);
      entry.activeLoansCount += 1;
      entry.activeLoanPrincipal += sum.principalRemaining;
      entry.activeLoanInterestDue += sum.interestBalanceDue;
    }

    return map;
  }, [data.members, data.groups, data.loans]);

  const filtered = data.members.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.phone.includes(q);
  });

  const selectedMember = data.members.find((m) => m.id === selectedMemberId) ?? null;
  const selectedStats = selectedMember ? memberStats.get(selectedMember.id) : null;
  const selectedMemberLoans = selectedMember
    ? data.loans.filter((l) => l.memberId === selectedMember.id && l.status === 'active')
    : [];

  const handleSharePortalWhatsApp = (member: Member) => {
    const snap = buildMemberSnapshot(data, member.id);
    if (!snap) return;
    const url = encodeMemberSnapshotUrl(snap);
    const msg = composeMemberPortalShareMessage({
      memberName: member.name,
      portalUrl: url,
      organizerName: data.settings.organizerName,
    });
    openWhatsApp(member.phone, msg);
  };

  const handleCombinedWhatsAppReminder = (member: Member) => {
    const st = memberStats.get(member.id);
    if (!st || st.pendingRows.length === 0) return;
    const msg = composeCombinedMemberReminderMessage({
      memberName: member.name,
      items: st.pendingRows,
      totalDue: st.totalOverdue,
      organizerName: data.settings.organizerName,
      organizerUpi: data.settings.organizerUpi,
    });
    openWhatsApp(member.phone, msg);
  };

  const handleCopyPortalLink = async (member: Member) => {
    const snap = buildMemberSnapshot(data, member.id);
    if (!snap) return;
    const url = encodeMemberSnapshotUrl(snap);
    try {
      await navigator.clipboard.writeText(url);
      onShowToast('Member passbook link copied!');
    } catch {
      onShowToast('Could not copy automatically — use WhatsApp Share.');
    }
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search member or phone..."
          />
        </div>
        <button type="button" className="btn btn-primary btn-sm" style={{ minHeight: 42 }} onClick={openAdd}>
          <Plus size={16} />
          Add
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <User size={28} color="var(--brand-primary)" />
          <h3>No members found</h3>
          <p>Add your chit subscribers here to assign slots across multiple chittis and share their unified passbook.</p>
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} />
            Add First Member
          </button>
        </div>
      ) : (
        <div className="list-card">
          {filtered.map((m) => {
            const st = memberStats.get(m.id);
            return (
              <button
                key={m.id}
                type="button"
                className="list-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => setSelectedMemberId(m.id)}
              >
                <div className="row-main">
                  <p className="row-title">
                    {m.name}
                    {st && st.slotsCount > 0 && (
                      <span className="badge badge-brand">
                        {st.groupsCount > 1
                          ? `${st.groupsCount} chits • ${st.slotsCount} slots`
                          : `${st.slotsCount} slot${st.slotsCount > 1 ? 's' : ''}`}
                      </span>
                    )}
                    {st && st.activeLoansCount > 0 && (
                      <span className="badge badge-gold">+Loan</span>
                    )}
                  </p>
                  <p className="row-meta num">
                    {m.phone || 'No phone'} • Paid {formatINR(st?.totalPaid ?? 0)}
                  </p>
                </div>
                <div className="row-right">
                  {st && st.totalOverdue > 0 ? (
                    <span className="badge badge-pending num">{formatINR(st.totalOverdue)} due</span>
                  ) : (
                    <span className="badge badge-paid">Clear</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Member Detail Sheet (Cross-Chitti + Linked Interest Exposure) */}
      <BottomSheet
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMemberId(null)}
        title={selectedMember?.name ?? 'Member'}
      >
        {selectedMember && selectedStats && (
          <div className="list-stack" style={{ gap: 13 }}>
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p className="row-title">
                  <Phone size={14} /> {selectedMember.phone || 'No phone number'}
                </p>
                {selectedMember.upiId && <p className="row-meta">UPI: {selectedMember.upiId}</p>}
                {selectedMember.referredBy && <p className="row-meta">Ref: {selectedMember.referredBy}</p>}
                {selectedMember.notes && <p className="row-meta">{selectedMember.notes}</p>}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const target = selectedMember;
                  setSelectedMemberId(null);
                  openEdit(target);
                }}
              >
                Edit
              </button>
            </div>

            {/* Combined Cross-Chitti Dues Bar */}
            {selectedStats.totalOverdue > 0 && (
              <div
                className="card"
                style={{
                  background: 'var(--status-pending-bg)',
                  borderColor: 'rgba(185, 28, 28, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <p className="field-label" style={{ color: 'var(--status-pending)', marginBottom: 2 }}>
                    Combined Due Across {selectedStats.groupsCount} Chit{selectedStats.groupsCount > 1 ? 's' : ''}
                  </p>
                  <p className="num" style={{ margin: 0, fontWeight: 800, fontSize: 18, color: 'var(--status-pending)' }}>
                    {formatINR(selectedStats.totalOverdue)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-whatsapp btn-sm"
                  onClick={() => handleCombinedWhatsAppReminder(selectedMember)}
                >
                  <MessageCircle size={15} />
                  Remind All
                </button>
              </div>
            )}

            {/* Linked Money Interest Exposure (if this chit member also took money on interest) */}
            {selectedMemberLoans.length > 0 && (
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
                  <p className="row-title" style={{ fontSize: 13.5, color: '#6b4b12' }}>
                    <Percent size={14} /> Active Money Interest ({selectedMemberLoans.length})
                  </p>
                  <p className="row-meta num" style={{ color: '#6b4b12' }}>
                    Principal {formatINR(selectedStats.activeLoanPrincipal)} • Int. Due{' '}
                    <strong>{formatINR(selectedStats.activeLoanInterestDue)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: '#fff' }}
                  onClick={() => {
                    setSelectedMemberId(null);
                    onOpenInterestTab();
                  }}
                >
                  View Loan
                </button>
              </div>
            )}

            {/* Member Portal Sharing Controls */}
            <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.16)' }}>
              <p className="field-label" style={{ color: 'var(--brand-primary)', marginBottom: 4 }}>
                Unified Member Passbook ({selectedStats.groupsCount} Chit{selectedStats.groupsCount === 1 ? '' : 's'})
              </p>
              <p className="helper-text" style={{ marginBottom: 10 }}>
                One link shows {selectedMember.name} all their slots across every chit batch on their iPhone.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-whatsapp btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleSharePortalWhatsApp(selectedMember)}
                >
                  <MessageCircle size={15} />
                  WhatsApp Passbook
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: '#fff' }}
                  onClick={() => handleCopyPortalLink(selectedMember)}
                >
                  <Copy size={14} />
                  Copy Link
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const id = selectedMember.id;
                    setSelectedMemberId(null);
                    onPreviewMemberPortal(id);
                  }}
                >
                  <Eye size={14} />
                  Preview
                </button>
              </div>
            </div>

            {/* Assigned Slots Across All Chittis */}
            <div>
              <p className="field-label" style={{ marginBottom: 8 }}>
                Slots Across All Chittis ({selectedStats.entries.length})
              </p>
              {selectedStats.entries.length === 0 ? (
                <div className="card">
                  <p className="helper-text">Not assigned to any chit group yet.</p>
                </div>
              ) : (
                <div className="list-card">
                  {selectedStats.entries.map((item) => (
                    <div key={`${item.groupId}-${item.slotNumber}`} className="list-row">
                      <div className="row-main">
                        <p className="row-title">
                          {item.groupName}
                          <span className="badge badge-upcoming">#{item.slotNumber}</span>
                        </p>
                        <p className="row-meta num">
                          {item.liftMonth ? `Lifted M${item.liftMonth}` : 'Not lifted'} • Paid{' '}
                          {formatINR(item.totalPaid)} / {formatINR(item.totalPayable)}
                        </p>
                      </div>
                      <div className="row-right">
                        <span className={`badge ${item.overdue > 0 ? 'badge-pending' : 'badge-paid'} num`}>
                          {item.overdue > 0 ? `${formatINR(item.overdue)} due` : 'Paid up'}
                        </span>
                        {item.firstPendingMonth !== null && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setSelectedMemberId(null);
                              onQuickCollect(item.groupId, item.slotId, item.firstPendingMonth!);
                            }}
                          >
                            Collect M{item.firstPendingMonth}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-danger btn-full"
              onClick={() => {
                if (selectedStats.slotsCount > 0) {
                  onShowToast('Remove this member from chit slots before deleting.');
                  return;
                }
                if (window.confirm(`Delete member "${selectedMember.name}"?`)) {
                  onDeleteMember(selectedMember.id);
                  setSelectedMemberId(null);
                }
              }}
            >
              <Trash2 size={16} />
              Delete Member
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Add / Edit Member Sheet */}
      <BottomSheet
        open={showAddSheet}
        onClose={() => setShowAddSheet(false)}
        title={editingMember ? 'Edit Member' : 'Add Member'}
      >
        <form onSubmit={handleSaveMember} className="list-stack" style={{ gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="m-name">Full Name</label>
            <input
              id="m-name"
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Ramesh Reddy"
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="m-phone">WhatsApp Mobile Number</label>
            <input
              id="m-phone"
              type="tel"
              className="field-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit Indian mobile"
            />
          </div>
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="m-upi">UPI ID (Optional)</label>
              <input
                id="m-upi"
                className="field-input"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@upi"
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="m-ref">Referred By</label>
              <input
                id="m-ref"
                className="field-input"
                value={referredBy}
                onChange={(e) => setReferredBy(e.target.value)}
                placeholder="Guarantor / Friend"
              />
            </div>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="m-notes">Notes</label>
            <input
              id="m-notes"
              className="field-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any details or payment preference"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full">
            {editingMember ? 'Save Changes' : 'Add Member'}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
