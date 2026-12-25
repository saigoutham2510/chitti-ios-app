import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Contact,
  Minus,
  Plus,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';
import type { Member, PaymentEntry, PaymentMode, PersonChit } from '../types';
import {
  FIXED_25_DURATION,
  FIXED_25_PLAN_OPTIONS,
  PRESET_PLANS,
  formatINR,
  generateId,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getCurrentYearMonth,
  getFixedDefaultMonthly,
  getMonthPayout,
  getRealtimeCurrentMonth,
  isFixedChit,
  isFixedChitValue,
} from '../utils/chitMath';
import {
  loadSavedContacts,
  parseVCardText,
  saveImportedContacts,
  type ImportedPhoneContact,
} from '../utils/contacts';
import { BankAccountPicker } from './BankAccountPicker';
import { BottomSheet } from './BottomSheet';
import { PersonAutocomplete } from './PersonAutocomplete';

export interface BatchPrefillTemplate {
  chitValue: number;
  durationMonths: number;
  baseInstallment: number;
  postLiftExtra: number;
  month1Payout: number;
  monthlyIncrement: number;
  startMonth: string;
  currentMonth: number;
  dueDay: number;
  label?: string;
}

interface BatchEntry {
  key: string;
  memberId?: string;
  name: string;
  phone: string;
  quantity: number;
}

interface AddChitSheetProps {
  open: boolean;
  members: Member[];
  defaultMemberId?: string | null;
  initialMode?: 'single' | 'batch';
  prefillTemplate?: BatchPrefillTemplate | null;
  bankAccounts?: string[];
  onAddBankAccount: (bankName: string) => void;
  onClose: () => void;
  onCreateChits: (chits: PersonChit[], newMembers?: Member[]) => void;
}

export const AddChitSheet: React.FC<AddChitSheetProps> = ({
  open,
  members,
  defaultMemberId,
  initialMode = 'single',
  prefillTemplate = null,
  bankAccounts,
  onAddBankAccount,
  onClose,
  onCreateChits,
}) => {
  const [entryMode, setEntryMode] = useState<'single' | 'batch'>(
    defaultMemberId ? 'single' : initialMode
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>(defaultMemberId || '');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  // Batch (multiple people) state
  const [batchEntries, setBatchEntries] = useState<BatchEntry[]>([]);
  const [batchSearch, setBatchSearch] = useState('');
  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const [savedContacts, setSavedContacts] = useState<ImportedPhoneContact[]>(() => loadSavedContacts());
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const vcfInputRef = useRef<HTMLInputElement>(null);

  const [chitType, setChitType] = useState<'standard' | 'fixed'>('standard');
  const [presetKey, setPresetKey] = useState<'1L' | '2L' | '5L' | '10L' | 'custom'>('1L');
  const [chitValueStr, setChitValueStr] = useState('100000');
  const [durationStr, setDurationStr] = useState('20');
  const [baseStr, setBaseStr] = useState('5000');
  const [extraStr, setExtraStr] = useState('1000');
  const [m1PayoutStr, setM1PayoutStr] = useState('95000');
  const [incrementStr, setIncrementStr] = useState('1000');
  const [showPayoutSettings, setShowPayoutSettings] = useState(false);
  const [startMonth, setStartMonth] = useState(() => getCurrentYearMonth());
  const [currentMonthStr, setCurrentMonthStr] = useState('1');
  const [markPriorPaid, setMarkPriorPaid] = useState(true);
  const [priorPayMode, setPriorPayMode] = useState<PaymentMode>('UPI');
  const [priorPayBank, setPriorPayBank] = useState<string>(
    () => (bankAccounts && bankAccounts[0]) || 'Axis'
  );
  const [dueDayStr, setDueDayStr] = useState('10');
  const [quantity, setQuantity] = useState(1);
  const [label, setLabel] = useState('');
  const wasOpenRef = useRef(false);

  const parseIntClean = (raw: string): number => {
    const n = Number(raw.replace(/,/g, '').trim());
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  };

  const chitValue = parseIntClean(chitValueStr);
  const durationMonths = Math.max(2, Math.min(60, parseIntClean(durationStr) || 20));
  const baseInstallment = parseIntClean(baseStr);
  const postLiftExtra = parseIntClean(extraStr);
  const month1Payout = parseIntClean(m1PayoutStr);
  const monthlyIncrement = parseIntClean(incrementStr);
  const currentMonth = Math.max(1, Math.min(durationMonths, parseIntClean(currentMonthStr) || 1));
  const dueDay = Math.max(1, Math.min(28, parseIntClean(dueDayStr) || 10));

  // Only reset form when sheet transitions from closed -> open
  React.useEffect(() => {
    if (open && !wasOpenRef.current) {
      setSavedContacts(loadSavedContacts());
      setShowContactPicker(false);
      setContactSearch('');
      setShowPayoutSettings(false);
      setEntryMode(defaultMemberId ? 'single' : initialMode);
      setBatchEntries([]);
      setBatchSearch('');
      setShowExistingPicker(false);
      setShowPasteBox(false);
      setPasteText('');
      if (defaultMemberId) {
        const m = members.find((item) => item.id === defaultMemberId);
        setSelectedMemberId(defaultMemberId);
        setNewName(m ? m.name : '');
        setNewPhone(m ? m.phone : '');
      } else {
        setSelectedMemberId('');
        setNewName('');
        setNewPhone('');
      }
      setQuantity(1);
      setMarkPriorPaid(true);
      setPriorPayMode('UPI');

      if (prefillTemplate) {
        const isFixedTpl = isFixedChit(prefillTemplate);
        setChitType(isFixedTpl ? 'fixed' : 'standard');
        const presetMatch = PRESET_PLANS.find((p) => p.chitValue === prefillTemplate.chitValue);
        setPresetKey(!isFixedTpl && presetMatch ? presetMatch.key : 'custom');
        setChitValueStr(String(prefillTemplate.chitValue));
        setDurationStr(String(prefillTemplate.durationMonths));
        setBaseStr(String(prefillTemplate.baseInstallment));
        setExtraStr(String(prefillTemplate.postLiftExtra));
        setM1PayoutStr(String(prefillTemplate.month1Payout));
        setIncrementStr(String(prefillTemplate.monthlyIncrement));
        setStartMonth(prefillTemplate.startMonth);
        setCurrentMonthStr(String(prefillTemplate.currentMonth));
        setDueDayStr(String(prefillTemplate.dueDay || 10));
        setLabel(prefillTemplate.label ?? '');
      } else {
        setLabel('');
        const todayYM = getCurrentYearMonth();
        setStartMonth(todayYM);
        setCurrentMonthStr('1');
      }
    }
    wasOpenRef.current = open;
  }, [open, defaultMemberId, initialMode, prefillTemplate, members]);

  const handleStartMonthChange = (nextStart: string) => {
    setStartMonth(nextStart);
    if (/^\d{4}-\d{2}$/.test(nextStart)) {
      setCurrentMonthStr(String(getRealtimeCurrentMonth(nextStart, durationMonths)));
    }
  };

  const FIXED_DURATION_MONTHS = FIXED_25_DURATION;

  const applyFixedPlan = (targetVal: number) => {
    const safeVal = isFixedChitValue(targetVal) ? targetVal : 300000;
    setChitType('fixed');
    setPresetKey('custom');
    setChitValueStr(String(safeVal));
    setDurationStr(String(FIXED_DURATION_MONTHS));
    if (/^\d{4}-\d{2}$/.test(startMonth)) {
      setCurrentMonthStr(String(getRealtimeCurrentMonth(startMonth, FIXED_DURATION_MONTHS)));
    }
    setBaseStr(String(getFixedDefaultMonthly(safeVal)));
    setExtraStr('0');
    setM1PayoutStr(String(safeVal));
    setIncrementStr(String(Math.round(safeVal * 0.01)));
  };

  const recalcFromValue = (val: number, dur: number, mode: 'standard' | 'fixed') => {
    if (mode === 'fixed') {
      applyFixedPlan(val);
      return;
    }
    if (val <= 0 || dur < 2) return;
    const base = Math.round(val / dur);
    const extra = Math.round(val * 0.01);
    setBaseStr(String(base));
    setExtraStr(String(extra));
    setM1PayoutStr(String(Math.round(val * 0.95)));
    setIncrementStr(String(Math.round(val * 0.01)));
  };

  const handleSelectChitType = (mode: 'standard' | 'fixed') => {
    setChitType(mode);
    if (mode === 'fixed') {
      applyFixedPlan(isFixedChitValue(chitValue) ? chitValue : 300000);
    } else {
      setDurationStr('20');
      if (/^\d{4}-\d{2}$/.test(startMonth)) {
        setCurrentMonthStr(String(getRealtimeCurrentMonth(startMonth, 20)));
      }
      const nextVal = chitValue > 0 ? chitValue : 100000;
      const presetMatch = PRESET_PLANS.find((p) => p.chitValue === nextVal);
      setPresetKey(presetMatch ? presetMatch.key : 'custom');
      setBaseStr(String(Math.round(nextVal / 20)));
      setExtraStr(String(Math.round(nextVal * 0.01)));
      setM1PayoutStr(String(Math.round(nextVal * 0.95)));
      setIncrementStr(String(Math.round(nextVal * 0.01)));
    }
  };

  const selectPreset = (key: '1L' | '2L' | '5L' | '10L' | 'custom') => {
    setChitType('standard');
    setPresetKey(key);
    if (key === 'custom') return;
    const p = PRESET_PLANS.find((item) => item.key === key);
    if (!p) return;
    setChitValueStr(String(p.chitValue));
    setDurationStr(String(p.durationMonths));
    if (/^\d{4}-\d{2}$/.test(startMonth)) {
      setCurrentMonthStr(String(getRealtimeCurrentMonth(startMonth, p.durationMonths)));
    }
    setBaseStr(String(p.baseInstallment));
    setExtraStr(String(p.postLiftExtra));
    setM1PayoutStr(String(p.month1Payout));
    setIncrementStr(String(p.monthlyIncrement));
  };

  const handleExactValuePick = (val: number) => {
    setChitType('standard');
    const presetMatch = PRESET_PLANS.find((p) => p.chitValue === val);
    setPresetKey(presetMatch ? presetMatch.key : 'custom');
    setChitValueStr(String(val));
    const nextDur = durationMonths === FIXED_DURATION_MONTHS ? 20 : durationMonths;
    if (nextDur !== durationMonths) {
      setDurationStr(String(nextDur));
      if (/^\d{4}-\d{2}$/.test(startMonth)) {
        setCurrentMonthStr(String(getRealtimeCurrentMonth(startMonth, nextDur)));
      }
    }
    recalcFromValue(val, nextDur, 'standard');
  };

  const handleChitValueInput = (raw: string) => {
    const clean = raw.replace(/[^0-9,]/g, '');
    setChitValueStr(clean);
    const val = parseIntClean(clean);
    const presetMatch = PRESET_PLANS.find((p) => p.chitValue === val);
    setPresetKey(presetMatch ? presetMatch.key : 'custom');
    if (val >= 1000) {
      recalcFromValue(val, durationMonths, 'standard');
    }
  };

  const handleDurationChange = (months: number) => {
    const safe = Math.max(2, Math.min(60, Math.round(months) || 20));
    setDurationStr(String(safe));
    if (/^\d{4}-\d{2}$/.test(startMonth)) {
      setCurrentMonthStr(String(getRealtimeCurrentMonth(startMonth, safe)));
    } else if (currentMonth > safe) {
      setCurrentMonthStr(String(safe));
    }
    setChitType('standard');
    if (chitValue > 0) {
      setBaseStr(String(Math.round(chitValue / safe)));
      setExtraStr(String(Math.round(chitValue * 0.01)));
    }
  };

  const isFixedMonthly = chitType === 'fixed';

  const lastPayout = useMemo(
    () => getMonthPayout({ chitValue, durationMonths, month1Payout, monthlyIncrement }, durationMonths),
    [chitValue, durationMonths, month1Payout, monthlyIncrement]
  );

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return savedContacts.slice(0, 25);
    return savedContacts
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 25);
  }, [savedContacts, contactSearch]);

  const handleQuickVcfImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseVCardText(String(reader.result ?? ''));
      if (parsed.length > 0) {
        saveImportedContacts(parsed);
        setSavedContacts(parsed);
        setShowContactPicker(true);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const lockedPerson = defaultMemberId ? members.find((m) => m.id === defaultMemberId) : null;
  const isBatchMode = !lockedPerson && entryMode === 'batch';

  const addMemberToBatch = (member: Member, incrementIfPresent = true) => {
    setBatchEntries((prev) => {
      const idx = prev.findIndex(
        (e) =>
          e.memberId === member.id ||
          e.name.trim().toLowerCase() === member.name.trim().toLowerCase()
      );
      if (idx >= 0) {
        if (!incrementIfPresent) return prev;
        return prev.map((item, i) =>
          i === idx
            ? { ...item, memberId: member.id, quantity: Math.min(10, item.quantity + 1) }
            : item
        );
      }
      return [
        ...prev,
        {
          key: generateId('be'),
          memberId: member.id,
          name: member.name,
          phone: member.phone,
          quantity: 1,
        },
      ];
    });
  };

  const toggleExistingInBatch = (member: Member) => {
    setBatchEntries((prev) => {
      const exists = prev.some((e) => e.memberId === member.id);
      if (exists) {
        return prev.filter((e) => e.memberId !== member.id);
      }
      return [
        ...prev,
        {
          key: generateId('be'),
          memberId: member.id,
          name: member.name,
          phone: member.phone,
          quantity: 1,
        },
      ];
    });
  };

  const addNameToBatch = (rawName: string, phone = '', qty = 1) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const exactExisting = members.find(
      (m) => m.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exactExisting) {
      setBatchEntries((prev) => {
        const idx = prev.findIndex((e) => e.memberId === exactExisting.id);
        if (idx >= 0) {
          return prev.map((item, i) =>
            i === idx ? { ...item, quantity: Math.min(10, item.quantity + qty) } : item
          );
        }
        return [
          ...prev,
          {
            key: generateId('be'),
            memberId: exactExisting.id,
            name: exactExisting.name,
            phone: exactExisting.phone,
            quantity: Math.max(1, Math.min(10, qty)),
          },
        ];
      });
      return;
    }

    setBatchEntries((prev) => {
      const idx = prev.findIndex(
        (e) => !e.memberId && e.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx
            ? {
                ...item,
                phone: item.phone || phone.trim(),
                quantity: Math.min(10, item.quantity + qty),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          key: generateId('be'),
          name: trimmed,
          phone: phone.trim(),
          quantity: Math.max(1, Math.min(10, qty)),
        },
      ];
    });
  };

  const handleAddPastedNames = () => {
    const tokens = pasteText
      .split(/[\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    for (const rawToken of tokens) {
      let token = rawToken;
      let qty = 1;
      let phone = '';

      // Support optional "Name x2" or "Name ×2"
      const qtyMatch = token.match(/\s*[x×]\s*(\d+)\s*$/i);
      if (qtyMatch) {
        qty = Math.max(1, Math.min(10, Number(qtyMatch[1]) || 1));
        token = token.slice(0, qtyMatch.index).trim();
      }

      // Support optional "Name - 9876543210"
      const phoneMatch = token.match(/\s*[-:]\s*(\+?\d[\d\s]{7,14})$/);
      if (phoneMatch) {
        phone = phoneMatch[1].replace(/\s+/g, '');
        token = token.slice(0, phoneMatch.index).trim();
      }

      if (token) {
        addNameToBatch(token, phone, qty);
      }
    }
    setPasteText('');
    setShowPasteBox(false);
  };

  const batchTotalPeople = useMemo(() => {
    const pendingName = batchSearch.trim();
    if (!pendingName) return batchEntries.length;
    const alreadyIn = batchEntries.some(
      (e) => e.name.trim().toLowerCase() === pendingName.toLowerCase()
    );
    return alreadyIn ? batchEntries.length : batchEntries.length + 1;
  }, [batchEntries, batchSearch]);

  const batchTotalChits = useMemo(() => {
    const sum = batchEntries.reduce((acc, e) => acc + e.quantity, 0);
    return batchSearch.trim() ? sum + 1 : sum;
  }, [batchEntries, batchSearch]);

  const batchMemberIdSet = useMemo(
    () => new Set(batchEntries.map((e) => e.memberId).filter((id): id is string => Boolean(id))),
    [batchEntries]
  );

  const sortedExistingMembers = useMemo(
    () => [...members].sort((a, b) => a.name.localeCompare(b.name)),
    [members]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (chitValue <= 0 || durationMonths < 2) return;

    const isValidFixed =
      isFixedMonthly ||
      (durationMonths === FIXED_DURATION_MONTHS && isFixedChitValue(chitValue));
    const finalChitValue = isValidFixed
      ? isFixedChitValue(chitValue)
        ? Math.round(chitValue)
        : 300000
      : Math.round(chitValue);
    const finalDuration = isValidFixed
      ? FIXED_DURATION_MONTHS
      : durationMonths === FIXED_DURATION_MONTHS
      ? 20
      : durationMonths;
    const now = new Date().toISOString();
    const safeCur = Math.max(1, Math.min(finalDuration, currentMonth));
    const safeDueDay = Math.max(1, Math.min(28, dueDay));
    const safeBase =
      !isValidFixed && durationMonths === FIXED_DURATION_MONTHS
        ? Math.round(finalChitValue / 20)
        : Math.round(baseInstallment);
    const safeExtra = isValidFixed
      ? 0
      : finalDuration === 20 && postLiftExtra === 0
      ? Math.round(finalChitValue * 0.01)
      : Math.round(postLiftExtra);

    const buildChitsForMember = (memberId: string, qty: number): PersonChit[] => {
      const list: PersonChit[] = [];
      for (let i = 0; i < qty; i++) {
        const autoLabel =
          qty > 1
            ? label.trim()
              ? `${label.trim()} #${i + 1}`
              : `Chit #${i + 1}`
            : label.trim() || undefined;

        const initialPayments: Record<number, PaymentEntry[]> = {};
        if (markPriorPaid && safeCur > 1 && safeBase > 0) {
          const dayStr = String(safeDueDay).padStart(2, '0');
          for (let m = 1; m < safeCur; m++) {
            const ym = getCalendarYearMonth(startMonth, m);
            initialPayments[m] = [
              {
                id: generateId('pay'),
                amount: safeBase,
                date: `${ym}-${dayStr}`,
                mode: priorPayMode,
                bankAccount: priorPayMode === 'Bank' ? priorPayBank : undefined,
                note: 'Prior month paid',
              },
            ];
          }
        }

        list.push({
          id: generateId('chit'),
          memberId,
          label: autoLabel,
          presetKey: isFixedMonthly ? 'custom' : presetKey,
          chitValue: finalChitValue,
          durationMonths: finalDuration,
          baseInstallment: safeBase,
          postLiftExtra: safeExtra,
          month1Payout: Math.round(month1Payout),
          monthlyIncrement: Math.round(monthlyIncrement),
          startMonth,
          dueDay: safeDueDay,
          currentMonth: safeCur,
          liftMonth: null,
          payoutDisbursed: false,
          status: 'active',
          payments: initialPayments,
          createdAt: now,
        });
      }
      return list;
    };

    if (isBatchMode) {
      const effectiveEntries: BatchEntry[] = [...batchEntries];
      const typedPending = batchSearch.trim();
      if (typedPending) {
        const existingMatch = members.find(
          (m) => m.name.trim().toLowerCase() === typedPending.toLowerCase()
        );
        const alreadyIdx = effectiveEntries.findIndex(
          (item) =>
            (existingMatch && item.memberId === existingMatch.id) ||
            item.name.trim().toLowerCase() === typedPending.toLowerCase()
        );
        if (alreadyIdx >= 0) {
          effectiveEntries[alreadyIdx] = {
            ...effectiveEntries[alreadyIdx],
            quantity: Math.min(10, effectiveEntries[alreadyIdx].quantity + 1),
          };
        } else {
          effectiveEntries.push({
            key: generateId('be'),
            memberId: existingMatch?.id,
            name: existingMatch ? existingMatch.name : typedPending,
            phone: existingMatch ? existingMatch.phone : '',
            quantity: 1,
          });
        }
      }

      if (effectiveEntries.length === 0) return;

      const createdMembers: Member[] = [];
      const createdMembersByLower = new Map<string, Member>();
      const allCreatedChits: PersonChit[] = [];

      for (const entry of effectiveEntries) {
        const trimmedName = entry.name.trim();
        if (!trimmedName) continue;
        const lower = trimmedName.toLowerCase();
        let memberId = entry.memberId;

        if (!memberId) {
          const exactExisting = members.find((m) => m.name.trim().toLowerCase() === lower);
          if (exactExisting) {
            memberId = exactExisting.id;
          } else {
            const alreadyNew = createdMembersByLower.get(lower);
            if (alreadyNew) {
              memberId = alreadyNew.id;
            } else {
              const nm: Member = {
                id: generateId('mem'),
                name: trimmedName,
                phone: entry.phone.trim(),
                createdAt: now,
              };
              createdMembers.push(nm);
              createdMembersByLower.set(lower, nm);
              memberId = nm.id;
            }
          }
        }

        const qty = Math.max(1, Math.min(10, entry.quantity));
        allCreatedChits.push(...buildChitsForMember(memberId, qty));
      }

      if (allCreatedChits.length === 0) return;

      onCreateChits(allCreatedChits, createdMembers.length > 0 ? createdMembers : undefined);
      setBatchEntries([]);
      setBatchSearch('');
      onClose();
      return;
    }

    // Single-person mode
    let memberId = selectedMemberId;
    let createdMember: Member | undefined;

    if (!memberId) {
      const trimmedName = newName.trim();
      if (!trimmedName) return;
      const exactExisting = members.find(
        (m) => m.name.trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (exactExisting) {
        memberId = exactExisting.id;
      } else {
        createdMember = {
          id: generateId('mem'),
          name: trimmedName,
          phone: newPhone.trim(),
          createdAt: now,
        };
        memberId = createdMember.id;
      }
    }

    const qty = Math.max(1, Math.min(10, quantity));
    const created = buildChitsForMember(memberId, qty);

    onCreateChits(created, createdMember ? [createdMember] : undefined);
    setNewName('');
    setNewPhone('');
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={
        lockedPerson
          ? `Add Chit for ${lockedPerson.name}`
          : isBatchMode
          ? 'Start New Batch'
          : 'Add New Chit'
      }
    >
      <form onSubmit={handleSubmit} className="list-stack" style={{ gap: 13 }}>
        {/* Single Person vs Batch Switcher */}
        {!lockedPerson && (
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${entryMode === 'single' ? 'active' : ''}`}
              onClick={() => setEntryMode('single')}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <User size={14} />
              Single Person
            </button>
            <button
              type="button"
              className={`segmented-btn ${entryMode === 'batch' ? 'active' : ''}`}
              onClick={() => setEntryMode('batch')}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Users size={14} />
              New Batch (Multiple)
            </button>
          </div>
        )}

        {/* Person Selection (Single Person Mode) */}
        {!lockedPerson && !isBatchMode && (
          <div className="card list-stack" style={{ gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <label className="field-label" htmlFor="ac-person-name">
                Person
              </label>
              {!selectedMemberId && (
                <button
                  type="button"
                  className="section-action"
                  onClick={() => {
                    if (savedContacts.length > 0) {
                      setShowContactPicker((v) => !v);
                    } else {
                      vcfInputRef.current?.click();
                    }
                  }}
                >
                  <Contact size={14} />
                  {savedContacts.length > 0 ? 'Pick Contact' : 'Import .vcf'}
                </button>
              )}
              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard,text/x-vcard"
                style={{ display: 'none' }}
                onChange={handleQuickVcfImport}
              />
            </div>

            {showContactPicker && !selectedMemberId && savedContacts.length > 0 && (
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
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder={`Search ${savedContacts.length} phone contacts...`}
                  />
                </div>
                <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gap: 4 }}>
                  {filteredContacts.map((c) => (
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
                        setSelectedMemberId('');
                        setNewName(c.name);
                        setNewPhone(c.phone);
                        setShowContactPicker(false);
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

            <PersonAutocomplete
              id="ac-person-name"
              members={members}
              value={newName}
              selectedMemberId={selectedMemberId}
              placeholder={
                members.length > 0
                  ? 'Type name to pick existing or add new...'
                  : 'Enter person name'
              }
              required
              allowCreateNew
              newPersonHint="Creates a new person"
              onChangeText={(txt) => {
                setNewName(txt);
                if (selectedMemberId) {
                  setSelectedMemberId('');
                }
              }}
              onSelectMember={(m) => {
                setSelectedMemberId(m.id);
                setNewName(m.name);
                setNewPhone(m.phone);
                setShowContactPicker(false);
              }}
              onClear={() => {
                setSelectedMemberId('');
                setNewName('');
                setNewPhone('');
              }}
            />

            {!selectedMemberId && newName.trim().length > 0 && (
              <div className="field-group">
                <label className="field-label" htmlFor="ac-new-phone">
                  WhatsApp Phone (Optional for new person)
                </label>
                <input
                  id="ac-new-phone"
                  className="field-input"
                  type="tel"
                  placeholder="10-digit WhatsApp number"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
            )}
          </div>
        )}

        {/* Multiple People Selection (Batch Mode) */}
        {isBatchMode && (
          <div className="card list-stack" style={{ gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <label className="field-label" htmlFor="ac-batch-person">
                People in Batch{' '}
                {batchTotalPeople > 0 && (
                  <span className="num" style={{ color: 'var(--brand-primary-text)', fontWeight: 700 }}>
                    ({batchTotalPeople} {batchTotalPeople === 1 ? 'person' : 'people'} • {batchTotalChits}{' '}
                    {batchTotalChits === 1 ? 'chit' : 'chits'})
                  </span>
                )}
              </label>
              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard,text/x-vcard"
                style={{ display: 'none' }}
                onChange={handleQuickVcfImport}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <PersonAutocomplete
                  id="ac-batch-person"
                  members={members}
                  value={batchSearch}
                  selectedMemberId=""
                  placeholder={
                    members.length > 0
                      ? 'Search existing or type new name...'
                      : 'Type person name and tap Add...'
                  }
                  allowCreateNew
                  newPersonHint="Tap to add to this batch"
                  onChangeText={(txt) => setBatchSearch(txt)}
                  onSelectMember={(m) => {
                    addMemberToBatch(m, true);
                    setBatchSearch('');
                  }}
                  onCreateNew={(typed) => {
                    addNameToBatch(typed);
                    setBatchSearch('');
                  }}
                  onClear={() => setBatchSearch('')}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ minHeight: 44, padding: '0 13px', flexShrink: 0 }}
                disabled={!batchSearch.trim()}
                onClick={() => {
                  if (!batchSearch.trim()) return;
                  addNameToBatch(batchSearch);
                  setBatchSearch('');
                }}
              >
                <Plus size={15} />
                Add
              </button>
            </div>

            {/* Quick Bulk Add Shortcuts */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {members.length > 0 && (
                <button
                  type="button"
                  className={`btn btn-sm ${showExistingPicker ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                  onClick={() => {
                    setShowExistingPicker((v) => !v);
                    setShowPasteBox(false);
                    setShowContactPicker(false);
                  }}
                >
                  <Users size={13} />
                  Pick Existing ({members.length})
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${showPasteBox ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                onClick={() => {
                  setShowPasteBox((v) => !v);
                  setShowExistingPicker(false);
                  setShowContactPicker(false);
                }}
              >
                <ClipboardList size={13} />
                Paste Names
              </button>
              <button
                type="button"
                className={`btn btn-sm ${showContactPicker ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                onClick={() => {
                  if (savedContacts.length > 0) {
                    setShowContactPicker((v) => !v);
                    setShowExistingPicker(false);
                    setShowPasteBox(false);
                  } else {
                    vcfInputRef.current?.click();
                  }
                }}
              >
                <Contact size={13} />
                {savedContacts.length > 0 ? 'Contacts' : 'Import .vcf'}
              </button>
            </div>

            {/* Multi-select Existing People Grid */}
            {showExistingPicker && sortedExistingMembers.length > 0 && (
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 12,
                  padding: 8,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  maxHeight: 168,
                  overflowY: 'auto',
                }}
              >
                {sortedExistingMembers.map((m) => {
                  const isAdded = batchMemberIdSet.has(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`btn btn-sm ${isAdded ? 'btn-primary' : 'btn-outline'}`}
                      style={{
                        minHeight: 30,
                        padding: '0 10px',
                        fontSize: 12.2,
                        background: isAdded ? undefined : 'var(--bg-surface)',
                      }}
                      onClick={() => toggleExistingInBatch(m)}
                    >
                      {isAdded && <Check size={12} />}
                      {m.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bulk Paste Names Box */}
            {showPasteBox && (
              <div
                className="list-stack"
                style={{
                  gap: 7,
                  background: 'var(--bg-subtle)',
                  borderRadius: 12,
                  padding: 9,
                }}
              >
                <textarea
                  className="field-input"
                  rows={3}
                  style={{ minHeight: 74, fontSize: 13.5, resize: 'vertical' }}
                  placeholder={'Paste or type names separated by commas or new lines:\nRamesh, Suresh, Kiran x2\nLakshmi - 9876543210'}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11.2, color: 'var(--ink-muted)' }}>
                    Tip: Add <strong>x2</strong> after a name for 2 chits
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ minHeight: 32, padding: '0 12px', fontSize: 12.2 }}
                    disabled={!pasteText.trim()}
                    onClick={handleAddPastedNames}
                  >
                    <Plus size={13} />
                    Add All
                  </button>
                </div>
              </div>
            )}

            {/* Contact Picker (adds directly to batch without closing) */}
            {showContactPicker && savedContacts.length > 0 && (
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
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder={`Tap contacts to add (${savedContacts.length})...`}
                  />
                </div>
                <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gap: 4 }}>
                  {filteredContacts.map((c) => {
                    const already = batchEntries.some(
                      (e) => e.name.trim().toLowerCase() === c.name.trim().toLowerCase()
                    );
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{
                          justifyContent: 'space-between',
                          background: already ? 'var(--brand-primary-soft)' : 'var(--bg-surface)',
                          borderColor: already ? 'var(--brand-primary)' : undefined,
                          padding: '6px 10px',
                          minHeight: 34,
                        }}
                        onClick={() => addNameToBatch(c.name, c.phone, 1)}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {already && <Check size={12} color="var(--brand-primary-text)" />}
                          {c.name}
                        </span>
                        <span className="num" style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                          {c.phone}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Added People List with Individual Chit Count Steppers */}
            {batchEntries.length > 0 ? (
              <div className="list-stack" style={{ gap: 6, maxHeight: 230, overflowY: 'auto' }}>
                {batchEntries.map((entry, idx) => (
                  <div
                    key={entry.key}
                    style={{
                      background: 'var(--bg-subtle)',
                      borderRadius: 11,
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                        <span
                          className="num"
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: 'var(--ink-muted)',
                            width: 18,
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}.
                        </span>
                        <span
                          style={{
                            fontSize: 13.8,
                            fontWeight: 600,
                            color: 'var(--ink-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.name}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: 999,
                            flexShrink: 0,
                            background: entry.memberId
                              ? 'var(--brand-primary-soft)'
                              : 'rgba(180, 122, 16, 0.14)',
                            color: entry.memberId ? 'var(--brand-primary-text)' : 'var(--accent-gold)',
                          }}
                        >
                          {entry.memberId ? 'Saved' : 'New'}
                        </span>
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          aria-label={`Decrease chits for ${entry.name}`}
                          disabled={entry.quantity <= 1}
                          onClick={() =>
                            setBatchEntries((prev) =>
                              prev.map((item) =>
                                item.key === entry.key
                                  ? { ...item, quantity: Math.max(1, item.quantity - 1) }
                                  : item
                              )
                            )
                          }
                        >
                          <Minus size={12} />
                        </button>
                        <span
                          className="num"
                          title="Chits for this person"
                          style={{ fontSize: 12.5, fontWeight: 700, minWidth: 22, textAlign: 'center' }}
                        >
                          ×{entry.quantity}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          aria-label={`Increase chits for ${entry.name}`}
                          disabled={entry.quantity >= 10}
                          onClick={() =>
                            setBatchEntries((prev) =>
                              prev.map((item) =>
                                item.key === entry.key
                                  ? { ...item, quantity: Math.min(10, item.quantity + 1) }
                                  : item
                              )
                            )
                          }
                        >
                          <Plus size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26, color: 'var(--status-overdue)' }}
                          aria-label={`Remove ${entry.name}`}
                          onClick={() =>
                            setBatchEntries((prev) => prev.filter((item) => item.key !== entry.key))
                          }
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>

                    {!entry.memberId && (
                      <input
                        type="tel"
                        className="field-input"
                        style={{ minHeight: 32, padding: '4px 9px', fontSize: 12.5 }}
                        placeholder="WhatsApp phone (optional)"
                        value={entry.phone}
                        onChange={(e) =>
                          setBatchEntries((prev) =>
                            prev.map((item) =>
                              item.key === entry.key ? { ...item, phone: e.target.value } : item
                            )
                          )
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="helper-text" style={{ margin: 0 }}>
                Add everyone joining this batch above. Each person gets their own chit so you can record payments & payout details individually.
              </p>
            )}
          </div>
        )}

        {/* Chit Type Switcher: Standard vs Fixed Chit (₹3L / ₹6L) */}
        <div className="field-group">
          <span className="field-label">Chit Type</span>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${chitType === 'standard' ? 'active' : ''}`}
              onClick={() => handleSelectChitType('standard')}
            >
              Standard Chit
            </button>
            <button
              type="button"
              className={`segmented-btn ${chitType === 'fixed' ? 'active' : ''}`}
              onClick={() => handleSelectChitType('fixed')}
            >
              Fixed Chit (₹3L / ₹6L)
            </button>
          </div>
        </div>

        {chitType === 'fixed' ? (
          /* Fixed Chit is offered for ₹3 Lakhs (₹15,750/mo) and ₹6 Lakhs (₹32,000/mo) — 25 Months */
          <div className="card list-stack" style={{ gap: 10 }}>
            <div className="preset-grid">
              {FIXED_25_PLAN_OPTIONS.map((opt) => {
                const isSelected = Math.round(chitValue) === opt.chitValue;
                return (
                  <button
                    key={opt.chitValue}
                    type="button"
                    className={`preset-tile ${isSelected ? 'active' : ''}`}
                    onClick={() => applyFixedPlan(opt.chitValue)}
                  >
                    <p className="preset-tile-title num">{opt.label}</p>
                    <p className="preset-tile-sub num">
                      {formatINR(opt.defaultMonthly)}/mo • 25 Mos Fixed
                    </p>
                  </button>
                );
              })}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 11,
                background: 'var(--brand-gold-soft)',
                border: '1px solid rgba(184, 134, 45, 0.25)',
              }}
            >
              <div>
                <p className="row-title num" style={{ fontSize: 15, color: 'var(--brand-gold-ink)' }}>
                  {Math.round(chitValue) === 600000 ? '₹6 Lakhs Fixed Chit' : '₹3 Lakhs Fixed Chit'}
                </p>
                <p className="helper-text" style={{ color: 'var(--brand-gold-ink)', marginTop: 2 }}>
                  25 months • Same monthly pay before &amp; after lifting.
                </p>
              </div>
              <span className="badge badge-gold num" style={{ flexShrink: 0 }}>
                25 Mos
              </span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="ac-base">
                Fixed Monthly Amount (₹) — Stays same even after lift
              </label>
              <input
                id="ac-base"
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={baseStr}
                onChange={(e) => setBaseStr(e.target.value.replace(/[^0-9,]/g, ''))}
                required
              />
            </div>

            <button
              type="button"
              onClick={() => setShowPayoutSettings((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                color: 'var(--ink-secondary)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span className="num" style={{ minWidth: 0 }}>
                Official Payout: <strong>{formatINR(getMonthPayout({ chitValue, durationMonths, month1Payout, monthlyIncrement }, 1))}</strong> (M1) →{' '}
                <strong>{formatINR(lastPayout)}</strong> (M25)
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  color: 'var(--brand-primary-text)',
                  flexShrink: 0,
                }}
              >
                {showPayoutSettings ? 'Hide' : 'Edit'}
                {showPayoutSettings ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>

            {showPayoutSettings && (
              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-m1">Month 1 Payout (₹)</label>
                  <input
                    id="ac-m1"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={m1PayoutStr}
                    onChange={(e) => setM1PayoutStr(e.target.value.replace(/[^0-9,]/g, ''))}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-step">Payout Step / Mo (₹)</label>
                  <input
                    id="ac-step"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={incrementStr}
                    onChange={(e) => setIncrementStr(e.target.value.replace(/[^0-9,]/g, ''))}
                    required
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Preset Amount Selector (Standard Chits) */}
            <div className="field-group">
              <span className="field-label">Chit Amount</span>
              <div className="preset-grid">
                {PRESET_PLANS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`preset-tile ${presetKey === p.key ? 'active' : ''}`}
                    onClick={() => selectPreset(p.key)}
                  >
                    <p className="preset-tile-title num">{p.label}</p>
                    <p className="preset-tile-sub num">
                      {formatINR(p.baseInstallment)}/mo • +{formatINR(p.postLiftExtra)} after lift
                    </p>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`preset-tile ${presetKey === 'custom' ? 'active' : ''}`}
                style={{ width: '100%' }}
                onClick={() => selectPreset('custom')}
              >
                <p className="preset-tile-title">Custom Amount / Duration</p>
                <p className="preset-tile-sub">
                  Set any chit value, months, monthly base &amp; post-lift extra
                </p>
              </button>
            </div>

            {/* Always-Editable Chit Terms (Pre-filled by preset/dropdown, 100% editable!) */}
            <div className="card list-stack" style={{ gap: 10 }}>
              {/* Quick 1L - 15L Dropdown + "+ ₹50k" Button */}
              {(() => {
                const lakhOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
                const matchedLakh = lakhOptions.find((l) => l * 100000 === chitValue);
                return (
                  <div className="field-group">
                    <label className="field-label" htmlFor="ac-lakh-select">
                      Quick Chit Value (1–15 Lakhs)
                    </label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <select
                        id="ac-lakh-select"
                        className="field-select num"
                        style={{ flex: 1 }}
                        value={matchedLakh ? String(matchedLakh * 100000) : 'custom'}
                        onChange={(e) => {
                          if (e.target.value === 'custom') return;
                          handleExactValuePick(Number(e.target.value));
                        }}
                      >
                        {lakhOptions.map((l) => (
                          <option key={l} value={String(l * 100000)}>
                            ₹{l} Lakh{l > 1 ? 's' : ''} ({formatINR(l * 100000)})
                          </option>
                        ))}
                        <option value="custom">
                          {matchedLakh ? 'Custom Value' : `Custom (${formatINR(chitValue)})`}
                        </option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ minHeight: 42, padding: '0 12px', whiteSpace: 'nowrap', fontWeight: 700 }}
                        onClick={() => handleExactValuePick(chitValue + 50000)}
                      >
                        + ₹50k
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-val">Chit Value (₹)</label>
                  <input
                    id="ac-val"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={chitValueStr}
                    onChange={(e) => handleChitValueInput(e.target.value)}
                    placeholder="e.g. 1500000"
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-dur">Total Months</label>
                  <input
                    id="ac-dur"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={durationStr}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9]/g, '');
                      setDurationStr(raw);
                      const m = Number(raw);
                      if (m >= 2 && m <= 60) {
                        handleDurationChange(m);
                      }
                    }}
                    required
                  />
                </div>
              </div>

              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-base">Base / Month (₹)</label>
                  <input
                    id="ac-base"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={baseStr}
                    onChange={(e) => setBaseStr(e.target.value.replace(/[^0-9,]/g, ''))}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ac-extra">Extra After Lift (₹)</label>
                  <input
                    id="ac-extra"
                    type="text"
                    inputMode="numeric"
                    className="field-input num"
                    value={extraStr}
                    onChange={(e) => setExtraStr(e.target.value.replace(/[^0-9,]/g, ''))}
                    required
                  />
                </div>
              </div>
              <p className="helper-text num" style={{ color: 'var(--brand-primary-text)', fontWeight: 600, marginTop: -4 }}>
                Before Lift: <strong>{formatINR(baseInstallment)}/mo</strong> • After Lift:{' '}
                <strong>{formatINR(baseInstallment + postLiftExtra)}/mo</strong>
              </p>

              <button
                type="button"
                onClick={() => setShowPayoutSettings((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-subtle)',
                  color: 'var(--ink-secondary)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span className="num" style={{ minWidth: 0 }}>
                  Payout Chart: <strong>{formatINR(month1Payout)}</strong> (M1) •{' '}
                  <strong>+{formatINR(monthlyIncrement)}</strong>/mo
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    color: 'var(--brand-primary-text)',
                    flexShrink: 0,
                  }}
                >
                  {showPayoutSettings ? 'Hide' : 'Edit'}
                  {showPayoutSettings ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </span>
              </button>

              {showPayoutSettings && (
                <div className="field-row-2">
                  <div className="field-group">
                    <label className="field-label" htmlFor="ac-m1">Month 1 Payout (₹)</label>
                    <input
                      id="ac-m1"
                      type="text"
                      inputMode="numeric"
                      className="field-input num"
                      value={m1PayoutStr}
                      onChange={(e) => setM1PayoutStr(e.target.value.replace(/[^0-9,]/g, ''))}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="ac-step">Payout Step / Mo (₹)</label>
                    <input
                      id="ac-step"
                      type="text"
                      inputMode="numeric"
                      className="field-input num"
                      value={incrementStr}
                      onChange={(e) => setIncrementStr(e.target.value.replace(/[^0-9,]/g, ''))}
                      required
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ac-start">Start Month</label>
            <input
              id="ac-start"
              type="month"
              className="field-input"
              value={startMonth}
              onChange={(e) => handleStartMonthChange(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ac-cur">
              Current Month
              {/^\d{4}-\d{2}$/.test(startMonth)
                ? ` • ${getCalendarMonthLabel(startMonth, Math.max(1, Math.min(durationMonths, currentMonth)))}`
                : ` (1–${durationMonths})`}
            </label>
            <input
              id="ac-cur"
              type="text"
              inputMode="numeric"
              className="field-input num"
              value={currentMonthStr}
              onChange={(e) => setCurrentMonthStr(e.target.value.replace(/[^0-9]/g, ''))}
              required
            />
          </div>
        </div>

        {currentMonth > 1 && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 11,
              background: markPriorPaid ? 'var(--status-paid-bg)' : 'var(--bg-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                color: markPriorPaid ? 'var(--status-paid)' : 'var(--ink-secondary)',
                fontSize: 12.8,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={markPriorPaid}
                onChange={(e) => setMarkPriorPaid(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: 'var(--brand-primary)' }}
              />
              <span>
                Mark prior months (M1–M{Math.min(durationMonths, currentMonth) - 1}) as already Paid
              </span>
            </label>
            {markPriorPaid && (
              <div className="list-stack" style={{ gap: 8, paddingLeft: 26 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
                    Mode:
                  </span>
                  {(['UPI', 'Cash', 'Bank'] as PaymentMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`btn btn-sm ${priorPayMode === m ? 'btn-primary' : 'btn-outline'}`}
                      style={{
                        minHeight: 26,
                        padding: '0 9px',
                        fontSize: 11.5,
                        background: priorPayMode === m ? undefined : 'var(--bg-surface)',
                      }}
                      onClick={() => setPriorPayMode(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {priorPayMode === 'Bank' && (
                  <BankAccountPicker
                    bankAccounts={bankAccounts}
                    selected={priorPayBank}
                    onSelect={setPriorPayBank}
                    onAddBankAccount={onAddBankAccount}
                    label="Received in Bank Account"
                    compact
                  />
                )}
              </div>
            )}
          </div>
        )}

        {isBatchMode ? (
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="ac-due">Due Day (1–28)</label>
              <input
                id="ac-due"
                type="text"
                inputMode="numeric"
                className="field-input num"
                value={dueDayStr}
                onChange={(e) => setDueDayStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ac-label">Batch Label (Optional)</label>
              <input
                id="ac-label"
                className="field-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., Jan Batch, Group A"
              />
            </div>
          </div>
        ) : (
          <>
            <div className="field-row-2">
              <div className="field-group">
                <span className="field-label">How Many Chits?</span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    minHeight: 44,
                    padding: '4px 6px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    aria-label="Decrease chit count"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="num" style={{ fontWeight: 700, fontSize: 15 }}>
                    {quantity}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 32, height: 32 }}
                    aria-label="Increase chit count"
                    disabled={quantity >= 10}
                    onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="ac-due">Due Day (1–28)</label>
                <input
                  id="ac-due"
                  type="text"
                  inputMode="numeric"
                  className="field-input num"
                  value={dueDayStr}
                  onChange={(e) => setDueDayStr(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="ac-label">Optional Label (e.g., 2nd Chit, Jan Start)</label>
              <input
                id="ac-label"
                className="field-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Leave blank for default"
              />
            </div>
          </>
        )}

        <div className="card" style={{ background: 'var(--brand-primary-soft)', borderColor: 'rgba(14,77,58,0.16)', padding: 12 }}>
          <p className="helper-text num" style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>
            Payout: {formatINR(month1Payout)} (M1) → {formatINR(lastPayout)} (M{durationMonths}) •{' '}
            {isFixedMonthly
              ? `Monthly: ${formatINR(baseInstallment)} fixed (same even after lift)`
              : `Monthly: ${formatINR(baseInstallment)} → ${formatINR(baseInstallment + postLiftExtra)} after lift`}
          </p>
          {isBatchMode && (
            <p className="helper-text num" style={{ color: 'var(--ink-secondary)', marginTop: 4 }}>
              {batchTotalChits > 0 ? (
                <>
                  Batch Total: <strong>{batchTotalPeople} {batchTotalPeople === 1 ? 'person' : 'people'}</strong> •{' '}
                  <strong>{batchTotalChits} {batchTotalChits === 1 ? 'chit' : 'chits'}</strong> •{' '}
                  <strong>{formatINR(batchTotalChits * baseInstallment)}/mo</strong> base collection.
                  {' '}Payout details can be added individually per person anytime.
                </>
              ) : (
                'Each person gets their own individual chit so you can set lift & payout details separately.'
              )}
            </p>
          )}
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-full"
          disabled={isBatchMode && batchTotalChits === 0}
        >
          <Check size={17} />
          {isBatchMode
            ? batchTotalChits > 0
              ? `Create Batch (${batchTotalPeople} ${batchTotalPeople === 1 ? 'Person' : 'People'} • ${batchTotalChits} ${batchTotalChits === 1 ? 'Chit' : 'Chits'})`
              : 'Add People Above to Create Batch'
            : `Add ${quantity > 1 ? `${quantity} Chits` : 'Chit'}`}
        </button>
      </form>
    </BottomSheet>
  );
};
