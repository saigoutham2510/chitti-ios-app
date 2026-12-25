import React, { useMemo, useRef, useState } from 'react';
import { Check, Search, UserCheck, UserPlus, X } from 'lucide-react';
import type { Member } from '../types';

interface PersonAutocompleteProps {
  id?: string;
  members: Member[];
  /** Current text in the input box */
  value: string;
  /** Currently linked existing member id (empty string if none / new person) */
  selectedMemberId: string;
  /** Called when the user types freely in the input */
  onChangeText: (text: string) => void;
  /** Called when the user picks an existing member from suggestions */
  onSelectMember: (member: Member) => void;
  /** Called when the user clears the selection / text */
  onClear?: () => void;
  placeholder?: string;
  required?: boolean;
  /** Show "+ Add '<query>' as new person" action when typed text doesn't exactly match */
  allowCreateNew?: boolean;
  newPersonHint?: string;
  /** Optional callback invoked when user confirms creating/using a typed new name (click or Enter) */
  onCreateNew?: (name: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderHighlighted(text: string, query: string): React.ReactNode {
  const q = query.trim();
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
}

export const PersonAutocomplete: React.FC<PersonAutocompleteProps> = ({
  id,
  members,
  value,
  selectedMemberId,
  onChangeText,
  onSelectMember,
  onClear,
  placeholder = 'Type person name to search or add...',
  required = false,
  allowCreateNew = true,
  newPersonHint = 'New person',
  onCreateNew,
}) => {
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedMember = useMemo(
    () => (selectedMemberId ? members.find((m) => m.id === selectedMemberId) ?? null : null),
    [members, selectedMemberId]
  );

  const trimmed = value.trim();
  const q = trimmed.toLowerCase();

  const matches = useMemo(() => {
    const score = (m: Member): number => {
      if (!q) return 3;
      const nameLower = m.name.toLowerCase();
      const phoneLower = (m.phone || '').toLowerCase();
      if (nameLower === q) return 0;
      if (nameLower.startsWith(q)) return 1;
      // Word boundary match (e.g. "teacher" in "Bharati Teacher")
      if (nameLower.split(/\s+/).some((w) => w.startsWith(q))) return 2;
      if (nameLower.includes(q)) return 3;
      if (phoneLower.includes(q)) return 4;
      return 99;
    };

    return members
      .map((m) => ({ m, s: score(m) }))
      .filter((item) => item.s < 99)
      .sort((a, b) => a.s - b.s || a.m.name.localeCompare(b.m.name))
      .map((item) => item.m);
  }, [members, q]);

  const exactMatch = useMemo(
    () => (q ? members.find((m) => m.name.trim().toLowerCase() === q) ?? null : null),
    [members, q]
  );

  const showDropdown = focused && (matches.length > 0 || (allowCreateNew && trimmed.length > 0 && !exactMatch));

  const handlePick = (member: Member) => {
    onSelectMember(member);
    setFocused(false);
    setActiveIdx(-1);
    inputRef.current?.blur();
  };

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else {
      onChangeText('');
    }
    setActiveIdx(-1);
    setFocused(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onCreateNew && trimmed.length > 0) {
      e.preventDefault();
      if (showDropdown && activeIdx >= 0 && activeIdx < matches.length) {
        handlePick(matches[activeIdx]);
      } else if (exactMatch) {
        handlePick(exactMatch);
      } else {
        onCreateNew(trimmed);
        setActiveIdx(-1);
      }
      return;
    }
    if (!showDropdown) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => Math.min(matches.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => Math.max(-1, prev - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0 && activeIdx < matches.length) {
      e.preventDefault();
      handlePick(matches[activeIdx]);
    } else if (e.key === 'Escape') {
      setFocused(false);
      setActiveIdx(-1);
    }
  };

  return (
    <div className="person-ac">
      <div className={`person-ac-input-wrap ${selectedMember ? 'is-linked' : ''}`}>
        <span className="person-ac-leading" aria-hidden="true">
          {selectedMember ? <UserCheck size={16} /> : <Search size={15} />}
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="field-input person-ac-input"
          value={value}
          placeholder={placeholder}
          required={required}
          onFocus={() => {
            setFocused(true);
            setActiveIdx(-1);
          }}
          onBlur={() => {
            // Slight delay so tap/click on an option registers cleanly on iOS Safari
            setTimeout(() => setFocused(false), 160);
          }}
          onChange={(e) => {
            onChangeText(e.target.value);
            setFocused(true);
            setActiveIdx(-1);
          }}
          onKeyDown={handleKeyDown}
        />
        {selectedMember && (
          <span className="person-ac-badge" title="Linked to existing person">
            Saved
          </span>
        )}
        {(value || selectedMember) && (
          <button
            type="button"
            className="person-ac-clear"
            aria-label="Clear name"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="person-ac-list" role="listbox" aria-label="Matching people">
          {matches.length > 0 && (
            <div className="person-ac-header">
              <span>
                {q
                  ? `${matches.length} matching ${matches.length === 1 ? 'person' : 'people'}`
                  : `Select person (${matches.length})`}
              </span>
              <span>Tap to select</span>
            </div>
          )}

          {matches.slice(0, 40).map((m, idx) => {
            const isSelected = m.id === selectedMemberId;
            const isActive = idx === activeIdx;
            return (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`person-ac-item ${isSelected ? 'selected' : ''} ${isActive ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handlePick(m)}
              >
                <span className="person-ac-avatar">{getInitials(m.name)}</span>
                <span className="person-ac-meta">
                  <span className="person-ac-name">{renderHighlighted(m.name, trimmed)}</span>
                  {m.phone && (
                    <span className="person-ac-phone num">{renderHighlighted(m.phone, trimmed)}</span>
                  )}
                </span>
                {isSelected && (
                  <span className="person-ac-check" aria-hidden="true">
                    <Check size={15} />
                  </span>
                )}
              </button>
            );
          })}

          {allowCreateNew && trimmed.length > 0 && !exactMatch && (
            <button
              type="button"
              className="person-ac-item person-ac-new"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (onCreateNew) {
                  onCreateNew(trimmed);
                }
                setFocused(false);
                inputRef.current?.blur();
              }}
            >
              <span className="person-ac-avatar is-new">
                <UserPlus size={14} />
              </span>
              <span className="person-ac-meta">
                <span className="person-ac-name">
                  Use “<strong>{trimmed}</strong>”
                </span>
                <span className="person-ac-phone">{newPersonHint}</span>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
