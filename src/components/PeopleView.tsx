import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  Calculator,
  Check,
  ChevronRight,
  Contact,
  Copy,
  Download,
  GitMerge,
  MessageCircle,
  Phone,
  Plus,
  Search,
  User,
  X,
} from 'lucide-react';
import type { AppData, Member } from '../types';
import {
  formatCompactINR,
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitAdvanceStatus,
  getChitDeleteReadiness,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  getChitPayoutMonthLabel,
  getCurrentYearMonth,
} from '../utils/chitMath';
import { loadSavedContacts, type ImportedPhoneContact } from '../utils/contacts';
import { getLoanLiveSummary } from '../utils/interestMath';
import { exportAllChitsCsv } from '../utils/storage';
import { calculateSavedPendingInterest } from '../utils/pendingInterestMath';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';
import { ImportContactsSheet } from './ImportContactsSheet';
import { InlinePendingInterestBox } from './PendingInterestSheet';

interface PeopleViewProps {
  data: AppData;
  onOpenPerson: (memberId: string) => void;
  onAddPerson: (member: Member) => void;
  onUpdateMember: (member: Member) => void;
  onBulkUpdatePhones: (phoneMap: Record<string, string>) => void;
  onQuickPayFull: (chitId: string, month: number) => void;
  onQuickPayAllForPerson: (memberId: string) => void;
  onOpenMerge: () => void;
  onShowToast: (msg: string) => void;
}

type ViewMode = 'people' | 'all_chits';
type PersonFilter = 'all' | 'due' | 'late' | 'paid';
type PersonSort = 'due_desc' | 'name_asc' | 'value_desc';
type ChitFilter = 'all' | 'paid_out' | 'not_paid_out' | 'settled';

export const PeopleView: React.FC<PeopleViewProps> = ({
  data,
  onOpenPerson,
  onAddPerson,
  onUpdateMember,
  onBulkUpdatePhones,
  onQuickPayFull,
  onQuickPayAllForPerson,
  onOpenMerge,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('people');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSuggIdx, setActiveSuggIdx] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [personFilter, setPersonFilter] = useState<PersonFilter>('all');
  const [personSort, setPersonSort] = useState<PersonSort>('due_desc');
  const [chitFilter, setChitFilter] = useState<ChitFilter>('all');

  // Add Person modal
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [notes, setNotes] = useState('');
  const [showContactPickInAdd, setShowContactPickInAdd] = useState(false);
  const [contactPickQuery, setContactPickQuery] = useState('');

  // Bulk Phone Entry & iPhone Contacts Import modals
  const [showBulkPhones, setShowBulkPhones] = useState(false);
  const [bulkMissingOnly, setBulkMissingOnly] = useState(true);
  const [phoneDrafts, setPhoneDrafts] = useState<Record<string, string>>({});
  const [showImportContacts, setShowImportContacts] = useState(false);
  const [savedContacts, setSavedContacts] = useState<ImportedPhoneContact[]>(() => loadSavedContacts());
  const [interestCalcMemberId, setInterestCalcMemberId] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members]);

  const personRows = useMemo(() => {
    return data.members.map((m) => {
      const chits = data.chits.filter((c) => c.memberId === m.id);
      const activeChits = chits.filter((c) => c.status === 'active');
      let totalDue = 0;
      let totalPaid = 0;
      let activeChitValue = 0;
      let goodForDeleteCount = 0;
      let periodCompletedCount = 0;
      let hasPastMonthOverdue = false;
      const pendingYMs = new Set<string>();
      let canPayAdvance = false;
      let maxAdvancePaidMonths = 0;
      const ledgerNums: string[] = [];
      for (const c of chits) {
        if (c.status === 'active') activeChitValue += c.chitValue;
        if (c.ledgerNo) ledgerNums.push(c.ledgerNo.toLowerCase());
        const life = getChitLifetimeSummary(c);
        totalDue += life.overdueTillCurrent;
        totalPaid += life.totalPaid;
        const r = getChitDeleteReadiness(c);
        if (r.isPeriodCompleted) periodCompletedCount += 1;
        if (r.isGoodForDelete) goodForDeleteCount += 1;
        const adv = getChitAdvanceStatus(c);
        if (adv.nextAdvanceMonth !== null) canPayAdvance = true;
        if (adv.advancePaidMonths > maxAdvancePaidMonths) {
          maxAdvancePaidMonths = adv.advancePaidMonths;
        }
        for (let mo = 1; mo <= c.currentMonth; mo++) {
          const st = getChitMonthState(c, mo);
          if (st.remaining > 0) {
            pendingYMs.add(getCalendarYearMonth(c.startMonth, mo));
            if (mo < c.currentMonth) hasPastMonthOverdue = true;
          }
        }
      }

      const activeLoans = data.loans.filter((l) => l.memberId === m.id && l.status === 'active');
      let loanPrincipal = 0;
      let loanInterestDue = 0;
      for (const l of activeLoans) {
        const s = getLoanLiveSummary(l);
        loanPrincipal += s.principalRemaining;
        loanInterestDue += s.interestBalanceDue;
        if (s.monthlyInterestOnRemaining > 0) canPayAdvance = true;
        if (s.advancePaidMonths > maxAdvancePaidMonths) {
          maxAdvancePaidMonths = s.advancePaidMonths;
        }
      }

      return {
        member: m,
        chits,
        activeChits,
        ledgerNums,
        totalDue,
        totalPaid,
        activeChitValue,
        loanPrincipal,
        combinedTotalAmount: activeChitValue + loanPrincipal,
        goodForDeleteCount,
        periodCompletedCount,
        hasPastMonthOverdue,
        dueMonthsCount: pendingYMs.size,
        activeLoansCount: activeLoans.length,
        loanInterestDue,
        combinedPendingDue: totalDue + loanInterestDue,
        savedPendingInterest: calculateSavedPendingInterest(m.pendingInterest, chits, activeLoans),
        canPayAdvance,
        maxAdvancePaidMonths,
      };
    });
  }, [data.members, data.chits, data.loans]);

  const filteredPeople = personRows
    .filter((row) => {
      if (personFilter === 'due' && row.combinedPendingDue <= 0) return false;
      if (personFilter === 'late' && !row.hasPastMonthOverdue) return false;
      if (personFilter === 'paid' && row.combinedPendingDue > 0) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const qDigits = q.replace('#', '');
      return (
        row.member.name.toLowerCase().includes(q) ||
        row.member.phone.includes(q) ||
        row.ledgerNums.some((ln) => ln.includes(q) || ln.replace('#', '') === qDigits)
      );
    })
    .sort((a, b) => {
      if (personSort === 'name_asc') {
        return a.member.name.localeCompare(b.member.name);
      }
      if (personSort === 'value_desc') {
        return (
          b.combinedTotalAmount - a.combinedTotalAmount ||
          a.member.name.localeCompare(b.member.name)
        );
      }
      // due_desc (default)
      return (
        b.combinedPendingDue - a.combinedPendingDue ||
        a.member.name.localeCompare(b.member.name)
      );
    });

  // Flat "All Chits" list sorted by start date (newest first) then person name
  const sortedChits = useMemo(() => {
    return [...data.chits].sort((a, b) => {
      const dateCmp = b.startMonth.localeCompare(a.startMonth);
      if (dateCmp !== 0) return dateCmp;
      const na = memberMap.get(a.memberId)?.name ?? '';
      const nb = memberMap.get(b.memberId)?.name ?? '';
      return na.localeCompare(nb);
    });
  }, [data.chits, memberMap]);

  const filteredChits = sortedChits.filter((c) => {
    if (chitFilter === 'paid_out' && !(c.status === 'active' && c.payoutDisbursed)) return false;
    if (chitFilter === 'not_paid_out' && !(c.status === 'active' && !c.payoutDisbursed)) return false;
    if (chitFilter === 'settled' && c.status !== 'completed') return false;

    const q = query.trim().toLowerCase();
    if (!q) return true;
    const mem = memberMap.get(c.memberId);
    return (
      (mem?.name.toLowerCase().includes(q) ?? false) ||
      (mem?.phone.includes(q) ?? false) ||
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

  const pendingPeople = useMemo(
    () =>
      personRows
        .filter((r) => r.combinedPendingDue > 0)
        .sort(
          (a, b) =>
            b.combinedPendingDue - a.combinedPendingDue ||
            a.member.name.localeCompare(b.member.name)
        ),
    [personRows]
  );

  const handleCopyPendingList = async () => {
    if (pendingPeople.length === 0) {
      onShowToast('Everyone is paid up!');
      return;
    }
    const monthLabel = getCalendarMonthLabel(getCurrentYearMonth(), 1);
    const totalDue = pendingPeople.reduce((s, r) => s + r.combinedPendingDue, 0);
    const lines = [
      `PENDING LIST - ${monthLabel} (${pendingPeople.length} ${pendingPeople.length === 1 ? 'person' : 'people'} | Total: ${formatINR(totalDue)})`,
      `-------------------------`,
      ...pendingPeople.map((r, i) => {
        const tag = r.dueMonthsCount > 1 ? ` (${r.dueMonthsCount} mos due)` : '';
        return `${i + 1}. ${r.member.name} - ${formatINR(r.combinedPendingDue)}${tag}`;
      }),
    ];
    const text = lines.join('\n');

    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    onShowToast(
      copied
        ? `Copied ${pendingPeople.length} pending ${pendingPeople.length === 1 ? 'person' : 'people'} (${formatINR(totalDue)}) ✓`
        : 'Could not copy automatically'
    );
  };

  const trimmedQuery = query.trim();
  const searchSuggestions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    const qDigits = q.replace('#', '');
    const score = (row: (typeof personRows)[number]): number => {
      if (!q) return 3;
      const nameLower = row.member.name.toLowerCase();
      if (nameLower === q) return 0;
      if (nameLower.startsWith(q)) return 1;
      if (nameLower.split(/\s+/).some((w) => w.startsWith(q))) return 2;
      if (nameLower.includes(q)) return 3;
      if (
        row.member.phone.includes(q) ||
        row.ledgerNums.some((ln) => ln.includes(q) || ln.replace('#', '') === qDigits)
      ) {
        return 4;
      }
      return 99;
    };

    return personRows
      .map((row) => ({ row, s: score(row) }))
      .filter((item) => item.s < 99)
      .sort((a, b) => a.s - b.s || a.row.member.name.localeCompare(b.row.member.name))
      .map((item) => item.row);
  }, [personRows, trimmedQuery]);

  const renderHighlight = (text: string, qRaw: string) => {
    const q = qRaw.trim();
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="person-ac-mark">{text.slice(idx, idx + q.length)}</mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  const getInitials = (fullName: string) => {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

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

      {/* Search + Instant Name Suggestions + Bulk Phones + CSV + Add Person */}
      <div className="list-stack" style={{ gap: 6 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <div className="search-box" style={{ flex: 1 }}>
            <Search size={16} />
            <input
              ref={searchInputRef}
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              style={{ paddingRight: query ? 36 : 14 }}
              onFocus={() => {
                setSearchFocused(true);
                setActiveSuggIdx(-1);
              }}
              onBlur={() => {
                setTimeout(() => setSearchFocused(false), 160);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
                setActiveSuggIdx(-1);
              }}
              onKeyDown={(e) => {
                if (!searchFocused || searchSuggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveSuggIdx((prev) => Math.min(searchSuggestions.length - 1, prev + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveSuggIdx((prev) => Math.max(-1, prev - 1));
                } else if (e.key === 'Enter' && activeSuggIdx >= 0 && activeSuggIdx < searchSuggestions.length) {
                  e.preventDefault();
                  const chosen = searchSuggestions[activeSuggIdx];
                  setSearchFocused(false);
                  searchInputRef.current?.blur();
                  onOpenPerson(chosen.member.id);
                } else if (e.key === 'Escape') {
                  setSearchFocused(false);
                  setActiveSuggIdx(-1);
                }
              }}
              placeholder="Search name or phone..."
            />
            {query && (
              <button
                type="button"
                className="person-ac-clear"
                aria-label="Clear search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setActiveSuggIdx(-1);
                  searchInputRef.current?.focus();
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Import iPhone Contacts (.vcf)"
            aria-label="Import iPhone Contacts"
            onClick={() => setShowImportContacts(true)}
            style={
              missingPhonesCount > 0
                ? { borderColor: 'rgba(14,77,58,0.35)', background: 'var(--brand-primary-soft)', color: 'var(--brand-primary-text)' }
                : undefined
            }
          >
            <Contact size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title={`Bulk Edit Phones (${missingPhonesCount} missing)`}
            aria-label="Bulk add phone numbers"
            onClick={openBulkPhones}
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
            onClick={() => {
              setShowContactPickInAdd(false);
              setContactPickQuery('');
              setShowAdd(true);
            }}
          >
            <Plus size={16} />
            Add
          </button>
        </div>

        {searchFocused && searchSuggestions.length > 0 && (
          <div className="person-ac-list" role="listbox" aria-label="People suggestions">
            <div className="person-ac-header">
              <span>
                {trimmedQuery
                  ? `${searchSuggestions.length} matching ${searchSuggestions.length === 1 ? 'person' : 'people'}`
                  : `All people (${searchSuggestions.length})`}
              </span>
              <span>Tap name to open</span>
            </div>
            {searchSuggestions.slice(0, 40).map((row, idx) => {
              const isActive = idx === activeSuggIdx;
              const subParts: string[] = [];
              if (row.activeChits.length > 0) {
                subParts.push(`${row.activeChits.length} ${row.activeChits.length === 1 ? 'chit' : 'chits'}`);
              }
              if (row.activeLoansCount > 0) {
                subParts.push(`${row.activeLoansCount} interest`);
              }
              if (row.member.phone) {
                subParts.push(row.member.phone);
              }
              return (
                <button
                  key={row.member.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  className={`person-ac-item ${isActive ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchFocused(false);
                    setActiveSuggIdx(-1);
                    searchInputRef.current?.blur();
                    onOpenPerson(row.member.id);
                  }}
                >
                  <span className="person-ac-avatar">{getInitials(row.member.name)}</span>
                  <span className="person-ac-meta">
                    <span className="person-ac-name">
                      {renderHighlight(row.member.name, trimmedQuery)}
                    </span>
                    {subParts.length > 0 && (
                      <span className="person-ac-phone num">{subParts.join(' • ')}</span>
                    )}
                  </span>
                  {row.combinedPendingDue > 0 ? (
                    <span
                      className="num"
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: row.hasPastMonthOverdue ? 'var(--status-pending)' : 'var(--status-partial)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatCompactINR(row.combinedPendingDue)} due
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--status-paid)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Paid ✓
                    </span>
                  )}
                  <ChevronRight size={15} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick iPhone Contacts Auto-Fill Banner when numbers are missing */}
      {missingPhonesCount > 0 && viewMode === 'people' && !trimmedQuery && !searchFocused && (
        <div
          className="card"
          style={{
            background: 'var(--brand-primary-soft)',
            borderColor: 'rgba(14, 77, 58, 0.2)',
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p className="row-title" style={{ fontSize: 13.5, color: 'var(--brand-primary-text)' }}>
              {missingPhonesCount} {missingPhonesCount === 1 ? 'person missing' : 'people missing'} WhatsApp #
            </p>
            <p className="helper-text">
              Import iPhone Contacts (.vcf) to auto-fill numbers in 1 tap.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flexShrink: 0 }}
            onClick={() => setShowImportContacts(true)}
          >
            <Contact size={14} />
            Import
          </button>
        </div>
      )}

      {/* Quick Action Bar: Sort + Merge Same Person */}
      {viewMode === 'people' && data.members.length >= 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--ink-secondary)',
            }}
          >
            <ArrowUpDown size={13} color="var(--brand-primary-text)" />
            <select
              aria-label="Sort people"
              value={personSort}
              onChange={(e) => setPersonSort(e.target.value as PersonSort)}
              style={{
                background: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-strong)',
                borderRadius: 9,
                padding: '5px 9px',
                fontSize: 12.2,
                fontWeight: 600,
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="due_desc">Sort: Due High → Low</option>
              <option value="name_asc">Sort: Name A → Z</option>
              <option value="value_desc">Sort: Total Value</option>
            </select>
          </label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {pendingPeople.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: 32, padding: '0 10px', fontSize: 12.2 }}
                onClick={() => void handleCopyPendingList()}
              >
                <Copy size={13} />
                Copy Pending ({pendingPeople.length})
              </button>
            )}
            {data.members.length >= 2 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ minHeight: 32, padding: '0 10px', fontSize: 12.2 }}
                onClick={onOpenMerge}
              >
                <GitMerge size={14} />
                Merge
              </button>
            )}
          </div>
        </div>
      )}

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
              Due ({personRows.filter((r) => r.combinedPendingDue > 0).length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${personFilter === 'late' ? 'active' : ''}`}
              onClick={() => setPersonFilter('late')}
            >
              Past Mos ({personRows.filter((r) => r.hasPastMonthOverdue).length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${personFilter === 'paid' ? 'active' : ''}`}
              onClick={() => setPersonFilter('paid')}
            >
              Paid ({personRows.filter((r) => r.combinedPendingDue === 0).length})
            </button>
          </div>

          {filteredPeople.length === 0 ? (
            <div className="empty-state">
              <User size={28} color="var(--brand-primary-text)" />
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
                        {row.dueMonthsCount > 1 && (
                          <span className="badge badge-pending num">
                            {row.dueMonthsCount} mos due
                          </span>
                        )}
                        {row.activeLoansCount > 0 && <span className="badge badge-gold">+Loan</span>}
                      </p>
                      <p className="row-meta num">
                        Total <strong style={{ color: 'var(--ink-primary)' }}>{formatINR(row.combinedTotalAmount)}</strong>
                        {row.loanPrincipal > 0
                          ? ` (${formatCompactINR(row.activeChitValue)} chits + ${formatCompactINR(row.loanPrincipal)} principal)`
                          : row.activeChitValue > 0
                          ? ` (${row.activeChits.length} chit${row.activeChits.length > 1 ? 's' : ''})`
                          : ''}
                      </p>
                      <p className="row-meta num">
                        {row.member.phone || 'No phone'} • Paid {formatINR(row.totalPaid)}
                      </p>
                      {row.combinedPendingDue > 0 &&
                        row.savedPendingInterest &&
                        row.savedPendingInterest.interest > 0 && (
                          <p
                            className="row-meta num"
                            style={{ color: 'var(--brand-gold-ink-strong)', fontWeight: 700, marginTop: 2 }}
                          >
                            +{formatINR(row.savedPendingInterest.interest)} int (
                            {row.member.pendingInterest?.mode === 'pct'
                              ? `${row.member.pendingInterest.value}%/mo`
                              : 'Flat'}
                            ) → Total {formatINR(row.savedPendingInterest.grandTotal)}
                          </p>
                        )}
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                      {row.combinedPendingDue > 0 ? (
                        <>
                          <span className="badge badge-pending num">{formatINR(row.combinedPendingDue)} due</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{
                              background: 'var(--status-paid-bg)',
                              color: 'var(--status-paid)',
                              width: 28,
                              height: 28,
                              minHeight: 28,
                              padding: 0,
                              borderRadius: 8,
                            }}
                            title={`Mark ${formatINR(row.combinedPendingDue)} paid`}
                            aria-label={`Mark ${row.member.name} paid`}
                            onClick={() => onQuickPayAllForPerson(row.member.id)}
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{
                              background:
                                interestCalcMemberId === row.member.id
                                  ? 'var(--brand-gold)'
                                  : 'var(--brand-gold-soft)',
                              color:
                                interestCalcMemberId === row.member.id
                                  ? '#ffffff'
                                  : 'var(--brand-gold-ink-strong)',
                              width: 28,
                              height: 28,
                              minHeight: 28,
                              padding: 0,
                              borderRadius: 8,
                            }}
                            title={`Calculate interest on ${formatINR(row.combinedPendingDue)} pending`}
                            aria-label={`Calculate pending interest for ${row.member.name}`}
                            onClick={() =>
                              setInterestCalcMemberId((cur) =>
                                cur === row.member.id ? null : row.member.id
                              )
                            }
                          >
                            <Calculator size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-whatsapp btn-sm"
                            style={{
                              width: 28,
                              height: 28,
                              minHeight: 28,
                              padding: 0,
                              borderRadius: 8,
                            }}
                            aria-label={`Remind ${row.member.name}`}
                            onClick={() => {
                              const msg = composeCombinedMemberReminderMessage({
                                memberName: row.member.name,
                                totalDue: row.combinedPendingDue,
                                organizerName: data.settings.organizerName,
                              });
                              openWhatsApp(row.member.phone, msg);
                            }}
                          >
                            <MessageCircle size={13} />
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="badge badge-paid num">
                            {row.maxAdvancePaidMonths > 0
                              ? `Clear • +${row.maxAdvancePaidMonths}m`
                              : 'Clear'}
                          </span>
                          {row.canPayAdvance && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{
                                background: 'var(--status-paid-bg)',
                                color: 'var(--status-paid)',
                                width: 32,
                                height: 32,
                                minHeight: 32,
                                padding: 0,
                              }}
                              title="Pay next month in advance"
                              aria-label={`Pay next month in advance for ${row.member.name}`}
                              onClick={() => onQuickPayAllForPerson(row.member.id)}
                            >
                              <Check size={15} />
                            </button>
                          )}
                        </>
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
                      {row.periodCompletedCount > 0 && (
                        <span
                          className={`badge ${
                            row.goodForDeleteCount > 0 ? 'badge-paid' : 'badge-partial'
                          }`}
                        >
                          {row.goodForDeleteCount > 0
                            ? `Good for Delete${row.goodForDeleteCount > 1 ? ` (${row.goodForDeleteCount})` : ''}`
                            : `Period Done • Check`}
                        </span>
                      )}
                      {row.activeChits.length === 0 ? (
                        <span className="helper-text">
                          {row.chits.length > 0 ? 'All chits settled' : 'No active chits — tap to add'}
                        </span>
                      ) : (
                        row.activeChits.map((c) => {
                          const payoutMo = c.payoutDisbursed ? getChitPayoutMonthLabel(c) : null;
                          const durTag =
                            c.durationMonths === 25 ? '25m Fixed' : `${c.durationMonths}m`;
                          return (
                            <span
                              key={c.id}
                              className={`badge ${c.payoutDisbursed ? 'badge-gold' : 'badge-brand'} num`}
                            >
                              {formatCompactINR(c.chitValue)} ({durTag}) •{' '}
                              {payoutMo
                                ? `Paid ${payoutMo.replace(' 20', ' ')}`
                                : getCalendarMonthLabel(c.startMonth, 1).replace(' 20', ' ')}
                            </span>
                          );
                        })
                      )}
                    </div>
                    <ChevronRight size={16} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
                  </button>

                  {interestCalcMemberId === row.member.id && (
                    <InlinePendingInterestBox
                      member={row.member}
                      chits={row.chits}
                      loans={data.loans.filter((l) => l.memberId === row.member.id)}
                      organizerName={data.settings.organizerName}
                      onUpdateMember={onUpdateMember}
                      onClose={() => setInterestCalcMemberId(null)}
                      onShowToast={onShowToast}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* VIEW 2: ALL CHITS FLAT LIST */}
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
                const adv = getChitAdvanceStatus(c);
                const payoutMo = c.payoutDisbursed ? getChitPayoutMonthLabel(c) : null;
                const quickPayMonth =
                  cur.remaining > 0 ? c.currentMonth : adv.nextAdvanceMonth;
                return (
                  <div key={c.id} className="list-row">
                    <button
                      type="button"
                      className="row-main"
                      style={{ textAlign: 'left' }}
                      onClick={() => onOpenPerson(c.memberId)}
                    >
                      <p className="row-title">
                        <span>{mem?.name ?? 'Unknown'}</span>
                        <span className="badge badge-brand num">
                          {formatCompactINR(c.chitValue)} •{' '}
                          {c.durationMonths === 25 ? '25m Fixed' : `${c.durationMonths}m`}
                        </span>
                      </p>
                      <p className="row-meta num">
                        Start {getCalendarMonthLabel(c.startMonth, 1)} • M{c.currentMonth}/{c.durationMonths} •{' '}
                        {formatINR(cur.due)}/mo
                        {c.scheduledPayoutMonth && !c.payoutDisbursed
                          ? ` • Sched ${getCalendarMonthLabel(c.scheduledPayoutMonth, 1)}`
                          : ''}
                      </p>
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <div className="row-right">
                        {c.status === 'completed' ? (
                          <span className="badge badge-paid">Settled</span>
                        ) : c.payoutDisbursed ? (
                          <span className="badge badge-gold num">
                            <Award size={11} /> {payoutMo ? `Paid ${payoutMo.replace(' 20', ' ')}` : 'Paid Out'}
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
                            {cur.remaining > 0
                              ? `${formatINR(cur.remaining)} due`
                              : adv.advancePaidMonths > 0
                              ? `Paid • +${adv.advancePaidMonths}m`
                              : 'Paid'}
                          </span>
                        )}
                      </div>
                      {c.status === 'active' && quickPayMonth !== null && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{
                            background: 'var(--status-paid-bg)',
                            color: 'var(--status-paid)',
                            width: 32,
                            height: 32,
                            minHeight: 32,
                            padding: 0,
                          }}
                          title={
                            cur.remaining > 0
                              ? `Mark M${quickPayMonth} paid`
                              : `Pay M${quickPayMonth} (${getCalendarMonthLabel(c.startMonth, quickPayMonth)}) in advance`
                          }
                          aria-label={
                            cur.remaining > 0
                              ? `Mark M${quickPayMonth} paid for ${mem?.name ?? 'member'}`
                              : `Pay M${quickPayMonth} in advance for ${mem?.name ?? 'member'}`
                          }
                          onClick={() => onQuickPayFull(c.id, quickPayMonth)}
                        >
                          <Check size={15} />
                        </button>
                      )}
                    </div>
                  </div>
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
          <button
            type="button"
            className="btn btn-outline btn-full btn-sm"
            style={{
              background: 'var(--brand-primary-soft)',
              borderColor: 'rgba(14, 77, 58, 0.25)',
              color: 'var(--brand-primary-text)',
            }}
            onClick={() => {
              setShowBulkPhones(false);
              setShowImportContacts(true);
            }}
          >
            <Contact size={15} />
            Auto-Fill from iPhone Contacts (.vcf)
          </button>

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
          <button
            type="button"
            className="btn btn-outline btn-full btn-sm"
            style={{
              background: 'var(--brand-primary-soft)',
              borderColor: 'rgba(14, 77, 58, 0.25)',
              color: 'var(--brand-primary-text)',
            }}
            onClick={() => {
              const latest = loadSavedContacts();
              setSavedContacts(latest);
              if (latest.length > 0) {
                setShowContactPickInAdd((v) => !v);
              } else {
                setShowAdd(false);
                setShowImportContacts(true);
              }
            }}
          >
            <Contact size={15} />
            {savedContacts.length > 0
              ? showContactPickInAdd
                ? 'Hide Phone Contacts'
                : `Pick from Phone Contacts (${savedContacts.length})`
              : 'Import from iPhone Contacts (.vcf)'}
          </button>

          {showContactPickInAdd && savedContacts.length > 0 && (
            <div
              className="list-stack"
              style={{
                gap: 6,
                background: 'var(--bg-subtle)',
                borderRadius: 12,
                padding: 8,
              }}
            >
              <div className="search-box" style={{ background: 'var(--bg-surface)' }}>
                <Search size={14} />
                <input
                  type="search"
                  value={contactPickQuery}
                  onChange={(e) => setContactPickQuery(e.target.value)}
                  placeholder="Search imported contacts..."
                />
              </div>
              <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 4 }}>
                {savedContacts
                  .filter((c) => {
                    const q = contactPickQuery.trim().toLowerCase();
                    if (!q) return true;
                    return c.name.toLowerCase().includes(q) || c.phone.includes(q);
                  })
                  .slice(0, 25)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{
                        justifyContent: 'space-between',
                        background: 'var(--bg-surface)',
                        padding: '6px 10px',
                        minHeight: 34,
                      }}
                      onClick={() => {
                        setName(c.name);
                        setPhone(c.phone);
                        setShowContactPickInAdd(false);
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                      <span className="num" style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                        {c.phone}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}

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

      {/* iPhone Contacts (.vcf) Import & Smart Auto-Match Sheet */}
      <ImportContactsSheet
        open={showImportContacts}
        members={data.members}
        onClose={() => setShowImportContacts(false)}
        onBulkUpdatePhones={onBulkUpdatePhones}
        onAddPerson={onAddPerson}
        onContactsUpdated={(list) => setSavedContacts(list)}
        onShowToast={onShowToast}
      />
    </div>
  );
};
