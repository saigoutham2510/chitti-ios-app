import React, { useEffect, useMemo, useState } from 'react';
import { Check, GitMerge, Search, Sparkles } from 'lucide-react';
import type { Member, MoneyLoan, PersonChit } from '../types';
import { BottomSheet } from './BottomSheet';

export interface MergePeoplePayload {
  primaryMemberId: string;
  mergeMemberIds: string[]; // includes primaryMemberId + secondary IDs
  primaryName: string;
  primaryPhone: string;
  keepOldNameAsLabel: boolean;
}

interface MergePeopleSheetProps {
  open: boolean;
  members: Member[];
  chits: PersonChit[];
  loans: MoneyLoan[];
  preselectedMemberId?: string | null;
  onClose: () => void;
  onConfirmMerge: (payload: MergePeoplePayload) => void;
}

function getBaseTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(garu|aunty|uncle|sir|teacher|husband|son|daughter|brother|sis|driver|tailor)\b/g, ' ')
    .replace(/laxmi/g, 'lakshmi')
    .replace(/bharathi/g, 'bharati')
    .replace(/sushma/g, 'susma')
    .split(/\s+/)
    .filter((t) => t.length >= 4);
}

export const MergePeopleSheet: React.FC<MergePeopleSheetProps> = ({
  open,
  members,
  chits,
  loans,
  preselectedMemberId,
  onClose,
  onConfirmMerge,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [primaryId, setPrimaryId] = useState<string>('');
  const [primaryName, setPrimaryName] = useState<string>('');
  const [primaryPhone, setPrimaryPhone] = useState<string>('');
  const [keepOldNameAsLabel, setKeepOldNameAsLabel] = useState<boolean>(false);

  const countsByMember = useMemo(() => {
    const map = new Map<string, { chits: number; loans: number }>();
    for (const m of members) {
      map.set(m.id, { chits: 0, loans: 0 });
    }
    for (const c of chits) {
      const b = map.get(c.memberId);
      if (b) b.chits += 1;
    }
    for (const l of loans) {
      if (l.memberId) {
        const b = map.get(l.memberId);
        if (b) b.loans += 1;
      }
    }
    return map;
  }, [members, chits, loans]);

  // Suggest possible duplicate/family groups sharing a distinctive base word
  const suggestedGroups = useMemo(() => {
    const tokenBuckets = new Map<string, Member[]>();
    for (const m of members) {
      const tokens = Array.from(new Set(getBaseTokens(m.name)));
      for (const tok of tokens) {
        const list = tokenBuckets.get(tok) ?? [];
        list.push(m);
        tokenBuckets.set(tok, list);
      }
    }
    const seenKeys = new Set<string>();
    const groups: Array<{ label: string; members: Member[] }> = [];
    for (const [tok, list] of tokenBuckets.entries()) {
      if (list.length < 2) continue;
      const key = list
        .map((m) => m.id)
        .sort()
        .join('|');
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      groups.push({
        label: tok.charAt(0).toUpperCase() + tok.slice(1),
        members: list,
      });
    }
    return groups.slice(0, 8);
  }, [members]);

  useEffect(() => {
    if (open) {
      setSearch('');
      setKeepOldNameAsLabel(false);
      if (preselectedMemberId) {
        const mem = members.find((m) => m.id === preselectedMemberId);
        setSelectedIds(mem ? [mem.id] : []);
        setPrimaryId(mem?.id ?? '');
        setPrimaryName(mem?.name ?? '');
        setPrimaryPhone(mem?.phone ?? '');
      } else {
        setSelectedIds([]);
        setPrimaryId('');
        setPrimaryName('');
        setPrimaryPhone('');
      }
    }
  }, [open, preselectedMemberId, members]);

  const syncPrimarySelection = (nextIds: string[], preferredPrimaryId?: string) => {
    setSelectedIds(nextIds);
    if (nextIds.length === 0) {
      setPrimaryId('');
      setPrimaryName('');
      setPrimaryPhone('');
      return;
    }
    const chosenId =
      preferredPrimaryId && nextIds.includes(preferredPrimaryId)
        ? preferredPrimaryId
        : nextIds.includes(primaryId)
        ? primaryId
        : nextIds[0];

    const chosenMember = members.find((m) => m.id === chosenId);
    setPrimaryId(chosenId);
    if (chosenMember) {
      setPrimaryName(chosenMember.name);
      // Prefer primary member's phone, otherwise first non-empty phone among selected
      const bestPhone =
        chosenMember.phone.trim() ||
        nextIds
          .map((id) => members.find((m) => m.id === id)?.phone.trim() ?? '')
          .find((p) => p.length > 0) ||
        '';
      setPrimaryPhone(bestPhone);
    }
  };

  const toggleMember = (id: string) => {
    const exists = selectedIds.includes(id);
    const next = exists ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
    syncPrimarySelection(next);
  };

  const handleSelectPrimaryRadio = (id: string) => {
    const m = members.find((x) => x.id === id);
    if (!m) return;
    setPrimaryId(id);
    setPrimaryName(m.name);
    if (m.phone.trim()) {
      setPrimaryPhone(m.phone.trim());
    }
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? members.filter((m) => m.name.toLowerCase().includes(q) || m.phone.includes(q))
      : members;
    // Keep already-selected people near the top when not searching
    if (!q && selectedIds.length > 0) {
      const selSet = new Set(selectedIds);
      return [...list].sort((a, b) => {
        const as = selSet.has(a.id) ? 0 : 1;
        const bs = selSet.has(b.id) ? 0 : 1;
        if (as !== bs) return as - bs;
        return a.name.localeCompare(b.name);
      });
    }
    return list;
  }, [members, search, selectedIds]);

  const selectedMembers = useMemo(
    () =>
      selectedIds
        .map((id) => members.find((m) => m.id === id))
        .filter((m): m is Member => Boolean(m)),
    [selectedIds, members]
  );

  const combinedTotals = useMemo(() => {
    let totalChits = 0;
    let totalLoans = 0;
    for (const id of selectedIds) {
      const c = countsByMember.get(id);
      if (c) {
        totalChits += c.chits;
        totalLoans += c.loans;
      }
    }
    return { totalChits, totalLoans };
  }, [selectedIds, countsByMember]);

  const handleMergeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length < 2 || !primaryId || !primaryName.trim()) return;
    onConfirmMerge({
      primaryMemberId: primaryId,
      mergeMemberIds: selectedIds,
      primaryName: primaryName.trim(),
      primaryPhone: primaryPhone.trim(),
      keepOldNameAsLabel,
    });
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Merge Same Person">
      <form onSubmit={handleMergeSubmit} className="list-stack" style={{ gap: 13 }}>
        <p className="helper-text">
          Select 2 or more entries that belong to the same person, then pick the{' '}
          <strong>Primary Name</strong>. All their chits, payments, dates, and loans will combine into one profile.
        </p>

        {/* Smart Possible Duplicate Suggestions */}
        {suggestedGroups.length > 0 && (
          <div
            className="card list-stack"
            style={{
              background: 'var(--brand-gold-soft)',
              borderColor: 'rgba(184, 134, 45, 0.25)',
              padding: '10px 12px',
              gap: 7,
            }}
          >
            <p className="row-title" style={{ fontSize: 13, color: 'var(--brand-gold-ink)' }}>
              <Sparkles size={14} /> Similar Names Found (Tap to select)
            </p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {suggestedGroups.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'var(--bg-surface)', minHeight: 30, fontSize: 12, padding: '0 9px' }}
                  onClick={() => syncPrimarySelection(g.members.map((m) => m.id), g.members[0].id)}
                >
                  {g.label} ({g.members.length})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 1: Select People to Merge */}
        <div className="list-stack" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="field-label">1. Select People to Combine ({selectedIds.length} picked)</span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                className="section-action"
                style={{ fontSize: 12 }}
                onClick={() => syncPrimarySelection([])}
              >
                Clear
              </button>
            )}
          </div>

          <div className="search-box">
            <Search size={15} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search people to merge..."
            />
          </div>

          <div className="list-card" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {filteredMembers.map((m) => {
              const checked = selectedIds.includes(m.id);
              const counts = countsByMember.get(m.id) ?? { chits: 0, loans: 0 };
              return (
                <label
                  key={m.id}
                  className="list-row"
                  style={{
                    padding: '9px 12px',
                    cursor: 'pointer',
                    background: checked ? 'var(--brand-primary-soft)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(m.id)}
                      style={{ width: 18, height: 18, accentColor: 'var(--brand-primary)', flexShrink: 0 }}
                    />
                    <div className="row-main">
                      <p className="row-title" style={{ fontSize: 14 }}>
                        {m.name}
                      </p>
                      <p className="row-meta num">
                        {counts.chits} chit{counts.chits === 1 ? '' : 's'}
                        {counts.loans > 0 ? ` • ${counts.loans} loan${counts.loans === 1 ? '' : 's'}` : ''}
                        {m.phone ? ` • ${m.phone}` : ''}
                      </p>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Step 2: Pick Primary Name */}
        {selectedMembers.length >= 2 && (
          <div
            className="card list-stack"
            style={{
              background: 'var(--brand-primary-soft)',
              borderColor: 'rgba(14, 77, 58, 0.22)',
              gap: 10,
            }}
          >
            <p className="row-title" style={{ fontSize: 14, color: 'var(--brand-primary-text)' }}>
              2. Choose Primary Name
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {selectedMembers.map((m) => (
                <label
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    background: 'var(--bg-surface)',
                    borderRadius: 10,
                    padding: '8px 11px',
                    border:
                      primaryId === m.id
                        ? '1.5px solid var(--brand-primary)'
                        : '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="merge-primary"
                    checked={primaryId === m.id}
                    onChange={() => handleSelectPrimaryRadio(m.id)}
                    style={{ width: 17, height: 17, accentColor: 'var(--brand-primary)' }}
                  />
                  <span style={{ fontWeight: 700, fontSize: 13.5, flex: 1 }}>{m.name}</span>
                  {primaryId === m.id && (
                    <span className="badge badge-brand" style={{ fontSize: 10.5 }}>
                      Primary
                    </span>
                  )}
                </label>
              ))}
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="merge-final-name">
                  Final Display Name
                </label>
                <input
                  id="merge-final-name"
                  className="field-input"
                  style={{ background: 'var(--bg-surface)' }}
                  value={primaryName}
                  onChange={(e) => setPrimaryName(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="merge-final-phone">
                  WhatsApp Phone
                </label>
                <input
                  id="merge-final-phone"
                  type="tel"
                  className="field-input"
                  style={{ background: 'var(--bg-surface)' }}
                  value={primaryPhone}
                  onChange={(e) => setPrimaryPhone(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                color: 'var(--ink-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={keepOldNameAsLabel}
                onChange={(e) => setKeepOldNameAsLabel(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
              />
              <span>Keep secondary name as chit label (useful for family members)</span>
            </label>

            <div
              style={{
                background: 'var(--bg-surface)',
                borderRadius: 10,
                padding: '8px 11px',
                fontSize: 12.5,
                color: 'var(--ink-primary)',
              }}
            >
              Result: <strong>{primaryName || 'Primary'}</strong> will have{' '}
              <strong className="num">{combinedTotals.totalChits} chits</strong>
              {combinedTotals.totalLoans > 0 ? (
                <>
                  {' '}
                  and <strong className="num">{combinedTotals.totalLoans} loans</strong>
                </>
              ) : null}{' '}
              in one place.
            </div>
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={selectedMembers.length < 2 || !primaryName.trim()}
        >
          {selectedMembers.length < 2 ? (
            <>
              <GitMerge size={16} />
              Pick at least 2 people to merge
            </>
          ) : (
            <>
              <Check size={17} />
              Merge {selectedMembers.length} Entries into {primaryName.trim()}
            </>
          )}
        </button>
      </form>
    </BottomSheet>
  );
};
