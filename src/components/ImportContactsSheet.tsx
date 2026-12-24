import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Contact,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import type { Member } from '../types';
import {
  clearSavedContacts,
  hasNativeContactPicker,
  loadSavedContacts,
  matchContactsToMembers,
  parseVCardText,
  pickFromNativeContactPicker,
  saveImportedContacts,
  type ImportedPhoneContact,
} from '../utils/contacts';
import { generateId } from '../utils/chitMath';
import { BottomSheet } from './BottomSheet';

interface ImportContactsSheetProps {
  open: boolean;
  members: Member[];
  onClose: () => void;
  onBulkUpdatePhones: (phoneMap: Record<string, string>) => void;
  onAddPerson: (member: Member) => void;
  onContactsUpdated?: (contacts: ImportedPhoneContact[]) => void;
  onShowToast: (msg: string) => void;
}

export const ImportContactsSheet: React.FC<ImportContactsSheetProps> = ({
  open,
  members,
  onClose,
  onBulkUpdatePhones,
  onAddPerson,
  onContactsUpdated,
  onShowToast,
}) => {
  const [contacts, setContacts] = useState<ImportedPhoneContact[]>(() => loadSavedContacts());
  const [tab, setTab] = useState<'match' | 'browse'>('match');
  const [search, setSearch] = useState('');
  const [selectedMatchIds, setSelectedMatchIds] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const missingMembersCount = useMemo(
    () => members.filter((m) => !m.phone.trim()).length,
    [members]
  );

  const matches = useMemo(
    () => matchContactsToMembers(contacts, members, true),
    [contacts, members]
  );

  useEffect(() => {
    if (open) {
      const saved = loadSavedContacts();
      setContacts(saved);
      setSearch('');
      const initialMatches = matchContactsToMembers(saved, members, true);
      const defaults: Record<string, boolean> = {};
      for (const m of initialMatches) {
        defaults[m.member.id] = m.confidence === 'exact' || m.confidence === 'high';
      }
      setSelectedMatchIds(defaults);
      setTab(initialMatches.length > 0 ? 'match' : 'browse');
    }
  }, [open, members]);

  const applyImportedContacts = (parsed: ImportedPhoneContact[]) => {
    if (parsed.length === 0) {
      onShowToast('No contacts with phone numbers found in that file.');
      return;
    }
    saveImportedContacts(parsed);
    setContacts(parsed);
    onContactsUpdated?.(parsed);

    const newMatches = matchContactsToMembers(parsed, members, true);
    const defaults: Record<string, boolean> = {};
    for (const m of newMatches) {
      defaults[m.member.id] = m.confidence === 'exact' || m.confidence === 'high';
    }
    setSelectedMatchIds(defaults);
    setTab(newMatches.length > 0 ? 'match' : 'browse');
    onShowToast(
      newMatches.length > 0
        ? `Loaded ${parsed.length} contacts • Found ${newMatches.length} matches!`
        : `Loaded ${parsed.length} iPhone contacts!`
    );
  };

  const handleVcfFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const parsed = parseVCardText(text);
        applyImportedContacts(parsed);
      } catch {
        onShowToast('Could not read that .vcf contacts file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleNativePick = async () => {
    try {
      const picked = await pickFromNativeContactPicker(true);
      if (picked.length > 0) {
        // Merge with existing saved contacts
        const merged = [...picked, ...contacts];
        const dedup = new Map<string, ImportedPhoneContact>();
        for (const c of merged) {
          dedup.set(`${c.name.toLowerCase()}::${c.phone}`, c);
        }
        applyImportedContacts(
          Array.from(dedup.values()).sort((a, b) => a.name.localeCompare(b.name))
        );
      }
    } catch {
      onShowToast('Contact picker cancelled or unavailable.');
    }
  };

  const selectedMatchesCount = matches.filter((m) => selectedMatchIds[m.member.id]).length;

  const handleApplyMatches = () => {
    const phoneMap: Record<string, string> = {};
    let count = 0;
    for (const m of matches) {
      if (selectedMatchIds[m.member.id]) {
        phoneMap[m.member.id] = m.contact.phone;
        count += 1;
      }
    }
    if (count === 0) return;
    onBulkUpdatePhones(phoneMap);
    onShowToast(`Saved ${count} WhatsApp number${count > 1 ? 's' : ''} from Contacts ✓`);
    if (count >= matches.length) {
      onClose();
    }
  };

  const existingPhoneSet = useMemo(
    () => new Set(members.map((m) => m.phone.replace(/\D/g, '').slice(-10)).filter(Boolean)),
    [members]
  );

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts.slice(0, 60);
    return contacts
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 60);
  }, [contacts, search]);

  const handleAddContactAsPerson = (c: ImportedPhoneContact) => {
    const newMem: Member = {
      id: generateId('mem'),
      name: c.name,
      phone: c.phone,
      createdAt: new Date().toISOString(),
    };
    onAddPerson(newMem);
    onShowToast(`Added ${c.name} (${c.phone})`);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Import iPhone Contacts">
      <div className="list-stack" style={{ gap: 13 }}>
        {/* 3-Step iPhone Guide */}
        <div
          className="card"
          style={{
            background: 'var(--brand-primary-soft)',
            borderColor: 'rgba(14, 77, 58, 0.18)',
            padding: '11px 13px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
            <Smartphone size={15} color="var(--brand-primary-text)" />
            <p className="row-title" style={{ fontSize: 13.5, color: 'var(--brand-primary-text)' }}>
              How to export from your iPhone (10 sec)
            </p>
          </div>
          <ol
            style={{
              margin: 0,
              paddingLeft: 17,
              fontSize: 12.3,
              color: 'var(--ink-secondary)',
              display: 'grid',
              gap: 3,
            }}
          >
            <li>
              Open iPhone <strong>Contacts</strong> app → tap <strong>Lists</strong> (top-left).
            </li>
            <li>
              Press &amp; hold <strong>All Contacts</strong> → tap <strong>Export</strong> →{' '}
              <strong>Save to Files</strong>.
            </li>
            <li>
              Tap <strong>Choose .vcf File</strong> below. Contacts stay 100% private on your iPhone.
            </li>
          </ol>
        </div>

        {/* Upload / Pick Buttons */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            {contacts.length > 0 ? 'Update .vcf File' : 'Choose .vcf File'}
          </button>
          {hasNativeContactPicker() && (
            <button type="button" className="btn btn-outline" onClick={handleNativePick}>
              <Contact size={16} />
              Pick
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".vcf,text/vcard,text/x-vcard"
            style={{ display: 'none' }}
            onChange={handleVcfFile}
          />
        </div>

        {contacts.length > 0 && (
          <>
            {/* Mode Tabs: Auto-Match Missing Phones vs Browse All */}
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${tab === 'match' ? 'active' : ''}`}
                onClick={() => setTab('match')}
              >
                Auto-Match ({matches.length})
              </button>
              <button
                type="button"
                className={`segmented-btn ${tab === 'browse' ? 'active' : ''}`}
                onClick={() => setTab('browse')}
              >
                All Contacts ({contacts.length})
              </button>
            </div>

            {tab === 'match' ? (
              matches.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 16 }}>
                  <p className="row-title" style={{ justifyContent: 'center', fontSize: 14.5 }}>
                    {missingMembersCount === 0
                      ? 'All people already have phone numbers!'
                      : 'No automatic name matches found'}
                  </p>
                  <p className="helper-text" style={{ marginTop: 4 }}>
                    {missingMembersCount === 0
                      ? 'Use "All Contacts" tab to add new people anytime.'
                      : 'Switch to "All Contacts" or use the contact picker inside Add Person.'}
                  </p>
                </div>
              ) : (
                <div className="list-stack" style={{ gap: 10 }}>
                  <p className="helper-text" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={13} color="var(--brand-primary-text)" />
                    Review matched numbers below, then tap Save.
                  </p>
                  <div className="list-card">
                    {matches.map((m) => {
                      const checked = Boolean(selectedMatchIds[m.member.id]);
                      return (
                        <label
                          key={m.member.id}
                          className="list-row"
                          style={{ padding: '10px 12px', cursor: 'pointer' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedMatchIds((prev) => ({
                                  ...prev,
                                  [m.member.id]: e.target.checked,
                                }))
                              }
                              style={{ width: 19, height: 19, accentColor: 'var(--brand-primary)', flexShrink: 0 }}
                            />
                            <div className="row-main">
                              <p className="row-title" style={{ fontSize: 14 }}>
                                {m.member.name}
                                <span
                                  className={`badge ${
                                    m.confidence === 'exact'
                                      ? 'badge-paid'
                                      : m.confidence === 'high'
                                      ? 'badge-brand'
                                      : 'badge-gold'
                                  }`}
                                  style={{ fontSize: 10 }}
                                >
                                  {m.confidence === 'exact'
                                    ? 'Exact'
                                    : m.confidence === 'high'
                                    ? 'Strong'
                                    : 'Check'}
                                </span>
                              </p>
                              <p className="row-meta num">
                                {m.contact.name} • <strong>{m.contact.phone}</strong>
                              </p>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    disabled={selectedMatchesCount === 0}
                    onClick={handleApplyMatches}
                  >
                    <Check size={17} />
                    Save {selectedMatchesCount} Matched Number{selectedMatchesCount === 1 ? '' : 's'}
                  </button>
                </div>
              )
            ) : (
              <div className="list-stack" style={{ gap: 10 }}>
                <div className="search-box">
                  <Search size={15} />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={`Search ${contacts.length} imported contacts...`}
                  />
                </div>

                <div className="list-card">
                  {filteredContacts.length === 0 ? (
                    <div style={{ padding: 14, textAlign: 'center' }}>
                      <p className="helper-text">No contacts match &ldquo;{search}&rdquo;.</p>
                    </div>
                  ) : (
                    filteredContacts.map((c) => {
                      const norm10 = c.phone.replace(/\D/g, '').slice(-10);
                      const alreadySaved = norm10.length >= 10 && existingPhoneSet.has(norm10);
                      return (
                        <div key={c.id} className="list-row" style={{ padding: '10px 12px' }}>
                          <div className="row-main">
                            <p className="row-title" style={{ fontSize: 14 }}>
                              {c.name}
                            </p>
                            <p className="row-meta num">{c.phone}</p>
                          </div>
                          {alreadySaved ? (
                            <span className="badge badge-paid">In Chitti</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleAddContactAsPerson(c)}
                            >
                              <UserPlus size={13} />
                              Add
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {contacts.length > 60 && !search.trim() && (
                  <p className="helper-text" style={{ textAlign: 'center' }}>
                    Showing first 60 of {contacts.length} contacts — type a name above to search all.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn btn-danger btn-sm btn-full"
              onClick={() => {
                clearSavedContacts();
                setContacts([]);
                onContactsUpdated?.([]);
                onShowToast('Cleared imported contacts from device');
              }}
            >
              <Trash2 size={14} />
              Clear Saved Contacts ({contacts.length})
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  );
};
