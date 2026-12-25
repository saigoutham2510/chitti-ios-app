import React, { useState } from 'react';
import { Building2, Check, Plus, X } from 'lucide-react';
import { DEFAULT_BANK_ACCOUNTS } from '../types';

interface BankAccountPickerProps {
  bankAccounts?: string[];
  selected?: string;
  onSelect: (bankName: string) => void;
  onAddBankAccount: (bankName: string) => void;
  label?: string;
  compact?: boolean;
  /** When true, tapping any bank chip acts as an immediate confirmation action */
  instantAction?: boolean;
}

export function getEffectiveBankAccounts(bankAccounts?: string[]): string[] {
  const source = bankAccounts && bankAccounts.length > 0 ? bankAccounts : DEFAULT_BANK_ACCOUNTS;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of source) {
    const clean = b.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export const BankAccountPicker: React.FC<BankAccountPickerProps> = ({
  bankAccounts,
  selected,
  onSelect,
  onAddBankAccount,
  label = 'Select Bank Account',
  compact = false,
  instantAction = false,
}) => {
  const accounts = getEffectiveBankAccounts(bankAccounts);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const handleSaveNew = () => {
    const clean = draft.trim();
    if (!clean) return;
    const existing = accounts.find((a) => a.toLowerCase() === clean.toLowerCase());
    const finalName = existing ?? clean;
    if (!existing) {
      onAddBankAccount(finalName);
    }
    setDraft('');
    setAdding(false);
    onSelect(finalName);
  };

  return (
    <div
      className="list-stack"
      style={{
        gap: compact ? 6 : 8,
        padding: compact ? '8px 10px' : '10px 12px',
        borderRadius: 12,
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: compact ? 11.2 : 12,
            fontWeight: 700,
            color: 'var(--ink-secondary)',
          }}
        >
          <Building2 size={compact ? 12 : 13} />
          {label}
        </span>
        {instantAction && (
          <span style={{ fontSize: 10.8, color: 'var(--ink-muted)' }}>Tap to confirm</span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {accounts.map((acc) => {
          const isSelected = Boolean(selected && selected.toLowerCase() === acc.toLowerCase());
          return (
            <button
              key={acc}
              type="button"
              className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline'}`}
              style={{
                minHeight: compact ? 28 : 32,
                padding: compact ? '0 9px' : '0 11px',
                fontSize: compact ? 11.5 : 12.4,
                background: isSelected ? undefined : 'var(--bg-surface)',
              }}
              onClick={() => onSelect(acc)}
            >
              {isSelected && <Check size={12} />}
              {acc}
            </button>
          );
        })}

        {!adding && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{
              minHeight: compact ? 28 : 32,
              padding: compact ? '0 9px' : '0 11px',
              fontSize: compact ? 11.5 : 12.2,
            }}
            onClick={() => setAdding(true)}
          >
            <Plus size={12} />
            Add New
          </button>
        )}
      </div>

      {adding && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="text"
            className="field-input"
            style={{
              flex: 1,
              minHeight: 34,
              padding: '6px 10px',
              fontSize: 13,
              background: 'var(--bg-surface)',
            }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveNew();
              }
            }}
            placeholder="e.g. HDFC, Kotak, Canara..."
            autoFocus
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ minHeight: 34, padding: '0 11px' }}
            disabled={!draft.trim()}
            onClick={handleSaveNew}
          >
            <Check size={13} />
            {instantAction ? 'Add & Pay' : 'Add'}
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32 }}
            aria-label="Cancel add bank"
            onClick={() => {
              setAdding(false);
              setDraft('');
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
