import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calculator,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  FileText,
  GitMerge,
  Image as ImageIcon,
  MessageCircle,
  Percent,
  Plus,
  Trash2,
} from 'lucide-react';
import type { AppData, Member, MoneyLoan, PaymentEntry, PaymentMode, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  formatPaymentMode,
  generateId,
  getCalendarMonthLabel,
  getCalendarYearMonth,
  getChitAdvanceStatus,
  getChitDeleteReadiness,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  getChitPayoutMonthLabel,
  getEndMonthLabel,
  getMonthCashflowProjection,
  getMonthPayout,
  getRealtimeCurrentMonth,
  todayISO,
} from '../utils/chitMath';
import { getLoanLiveSummary } from '../utils/interestMath';
import {
  composeCombinedMemberReminderMessage,
  composeLiftMessage,
  composePersonChitSummaryMessage,
  openWhatsApp,
} from '../utils/whatsapp';
import { shareOrDownloadMemberStatementImage } from '../utils/statementCardImage';
import { BankAccountPicker, getEffectiveBankAccounts } from './BankAccountPicker';
import { BottomSheet } from './BottomSheet';
import { PersonLoansSection } from './PersonLoansSection';

interface PersonDetailViewProps {
  appData: AppData;
  member: Member;
  chits: PersonChit[];
  loans: MoneyLoan[];
  organizerName: string;
  onAddBankAccount: (bankName: string) => void;
  onBack: () => void;
  onUpdateMember: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onAddChitForPerson: () => void;
  onAddInterestForPerson: () => void;
  onOpenMerge: () => void;
  onUpdateChit: (chit: PersonChit) => void;
  onAddChits: (chits: PersonChit[]) => void;
  onDeleteChit: (chitId: string) => void;
  onUpdateLoan: (loan: MoneyLoan) => void;
  onDeleteLoan: (loanId: string) => void;
  onQuickPayLoanInterest: (loanId: string) => void;
  onOpenCollect: (chitId: string, month: number) => void;
  onQuickPayFull: (chitId: string, month: number) => void;
  onMarkMonthsPaid: (
    chitId: string,
    months: number[],
    mode?: PaymentMode,
    bankAccount?: string
  ) => void;
  onMarkMonthsUnpaid: (chitId: string, months: number[]) => void;
  onQuickPayAllForPerson: (memberId: string) => void;
  onSettlePersonDuesFromPayout: (
    memberId: string,
    date: string,
    mode: PaymentMode,
    bankAccount?: string
  ) => void;
  onOpenInterestTab: () => void;
  onShowToast: (msg: string) => void;
}

export const PersonDetailView: React.FC<PersonDetailViewProps> = ({
  appData,
  member,
  chits,
  loans,
  organizerName,
  onAddBankAccount,
  onBack,
  onUpdateMember,
  onDeleteMember,
  onAddChitForPerson,
  onAddInterestForPerson,
  onOpenMerge,
  onUpdateChit,
  onAddChits,
  onDeleteChit,
  onUpdateLoan,
  onDeleteLoan,
  onQuickPayLoanInterest,
  onOpenCollect,
  onQuickPayFull,
  onMarkMonthsPaid,
  onMarkMonthsUnpaid,
  onQuickPayAllForPerson,
  onSettlePersonDuesFromPayout,
  onShowToast,
}) => {
  const effectiveBanks = getEffectiveBankAccounts(appData.settings.bankAccounts);

  // Edit Person Modal
  const [showEditPerson, setShowEditPerson] = useState(false);
  const [showPendingInterest, setShowPendingInterest] = useState(false);
  const [heroIntValue, setHeroIntValue] = useState<string>(() =>
    member.pendingInterest?.value ? String(member.pendingInterest.value) : ''
  );
  const [heroIntType, setHeroIntType] = useState<'pct' | 'flat'>(
    () => member.pendingInterest?.mode ?? 'pct'
  );
  const [heroTillMonth, setHeroTillMonth] = useState<string>(
    () => member.pendingInterest?.tillMonth || todayISO().slice(0, 7)
  );

  // Keep hero interest fields synced when switching members or after Vault sync
  useEffect(() => {
    const saved = member.pendingInterest;
    setHeroIntValue(saved?.value ? String(saved.value) : '');
    setHeroIntType(saved?.mode ?? 'pct');
    setHeroTillMonth(saved?.tillMonth || todayISO().slice(0, 7));
  }, [member.id, member.pendingInterest?.updatedAt]);

  const saveHeroInterest = (
    nextType: 'pct' | 'flat',
    nextValNum: number,
    nextTill: string,
    showToastMsg = false
  ) => {
    if (!(nextValNum > 0)) return;
    const curYMNow = todayISO().slice(0, 7);
    const normalizedTill = nextTill && nextTill !== curYMNow ? nextTill : undefined;
    onUpdateMember({
      ...member,
      pendingInterest: {
        mode: nextType,
        value: nextValNum,
        tillMonth: normalizedTill,
        updatedAt: new Date().toISOString(),
      },
    });
    if (showToastMsg) {
      onShowToast(
        nextType === 'pct'
          ? `Saved ${nextValNum}%/mo pending interest ✓`
          : `Saved ${formatINR(Math.round(nextValNum))} flat interest ✓`
      );
    }
  };

  const clearHeroInterest = () => {
    setHeroIntValue('');
    setHeroIntType('pct');
    setHeroTillMonth(todayISO().slice(0, 7));
    if (member.pendingInterest) {
      onUpdateMember({
        ...member,
        pendingInterest: undefined,
      });
      onShowToast('Cleared saved interest');
    }
  };

  // Auto-save whenever user enters/edits a positive interest rate or flat amount
  useEffect(() => {
    const parsed = Number(heroIntValue.replace(/,/g, '').trim());
    const validVal = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    if (!(validVal > 0)) return;
    const curYMNow = todayISO().slice(0, 7);
    const normalizedTill = heroTillMonth && heroTillMonth !== curYMNow ? heroTillMonth : undefined;
    const saved = member.pendingInterest;
    if (
      saved &&
      saved.mode === heroIntType &&
      saved.value === validVal &&
      saved.tillMonth === normalizedTill
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      onUpdateMember({
        ...member,
        pendingInterest: {
          mode: heroIntType,
          value: validVal,
          tillMonth: normalizedTill,
          updatedAt: new Date().toISOString(),
        },
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [heroIntValue, heroIntType, heroTillMonth, member, onUpdateMember]);

  const [editName, setEditName] = useState(member.name);
  const [editPhone, setEditPhone] = useState(member.phone);
  const [editRef, setEditRef] = useState(member.referredBy ?? '');
  const [editNotes, setEditNotes] = useState(member.notes ?? '');

  // Edit Chit Modal
  const [editChitId, setEditChitId] = useState<string | null>(null);
  const [ecLabel, setEcLabel] = useState('');
  const [ecValue, setEcValue] = useState('');
  const [ecDuration, setEcDuration] = useState('20');
  const [ecBase, setEcBase] = useState('');
  const [ecExtra, setEcExtra] = useState('');
  const [ecM1Payout, setEcM1Payout] = useState('');
  const [ecIncrement, setEcIncrement] = useState('');
  const [ecStartMonth, setEcStartMonth] = useState('');
  const [ecCurrentMonth, setEcCurrentMonth] = useState('');
  const [ecScheduledPayout, setEcScheduledPayout] = useState('');
  const [ecNotes, setEcNotes] = useState('');
  const [ecExtraCopies, setEcExtraCopies] = useState(0);
  const [ecCopyPriorPaid, setEcCopyPriorPaid] = useState(true);

  // Lift & Payout Settlement Modal
  const [liftChitId, setLiftChitId] = useState<string | null>(null);
  const [liftMonthVal, setLiftMonthVal] = useState<string>('');
  const [grossPayoutStr, setGrossPayoutStr] = useState<string>('');
  const [deductPendingDues, setDeductPendingDues] = useState<boolean>(false);
  const [markDeductedPaid, setMarkDeductedPaid] = useState<boolean>(false);
  const [extraDeductionStr, setExtraDeductionStr] = useState<string>('0');
  const [payoutDisbursed, setPayoutDisbursed] = useState(false);
  const [payoutMonth, setPayoutMonth] = useState(() => todayISO().slice(0, 7));
  const [payoutDate, setPayoutDate] = useState(todayISO());
  const [payoutMode, setPayoutMode] = useState<PaymentMode>('Bank');
  const [payoutBankAccount, setPayoutBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');
  const [suretyNote, setSuretyNote] = useState('');

  // Track which chits have their full months grid expanded + multi-month bulk pay selection
  const [expandedChits, setExpandedChits] = useState<Record<string, boolean>>({});
  const [multiSelectChitId, setMultiSelectChitId] = useState<string | null>(null);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]);
  const [bulkMode, setBulkMode] = useState<PaymentMode>('UPI');
  const [bulkBankAccount, setBulkBankAccount] = useState<string>(effectiveBanks[0] ?? 'Axis');

  const liftChit = chits.find((c) => c.id === liftChitId) ?? null;
  const editingChit = chits.find((c) => c.id === editChitId) ?? null;

  const totals = useMemo(() => {
    let totalDue = 0;
    let totalPaid = 0;
    let activeCount = 0;
    let activeChitValue = 0;
    let monthlyChitDue = 0;
    for (const c of chits) {
      const life = getChitLifetimeSummary(c);
      if (c.status === 'active') {
        activeCount += 1;
        activeChitValue += c.chitValue;
        const isPostLiftActive =
          c.payoutDisbursed || (c.liftMonth != null && c.liftMonth <= c.currentMonth);
        monthlyChitDue += isPostLiftActive
          ? c.baseInstallment + c.postLiftExtra
          : c.baseInstallment;
      }
      totalDue += life.overdueTillCurrent;
      totalPaid += life.totalPaid;
    }
    const activeLoans = loans.filter((l) => l.status === 'active');
    let loanPrincipal = 0;
    let loanIntDue = 0;
    let monthlyInterestIncome = 0;
    for (const l of activeLoans) {
      const s = getLoanLiveSummary(l);
      loanPrincipal += s.principalRemaining;
      loanIntDue += s.interestBalanceDue;
      monthlyInterestIncome += s.monthlyInterestOnRemaining;
    }
    const combinedPendingDue = totalDue + loanIntDue;
    const combinedTotalAmount = activeChitValue + loanPrincipal;
    const monthlyTotalDue = monthlyChitDue + monthlyInterestIncome;
    return {
      totalDue,
      totalPaid,
      activeCount,
      activeChitValue,
      monthlyChitDue,
      activeLoans,
      loanPrincipal,
      loanIntDue,
      monthlyInterestIncome,
      combinedPendingDue,
      combinedTotalAmount,
      monthlyTotalDue,
    };
  }, [chits, loans]);

  const openEditChit = (c: PersonChit) => {
    setEditChitId(c.id);
    setEcLabel(c.label ?? '');
    setEcValue(String(c.chitValue));
    setEcDuration(String(c.durationMonths));
    setEcBase(String(c.baseInstallment));
    setEcExtra(String(c.postLiftExtra));
    setEcM1Payout(String(c.month1Payout));
    setEcIncrement(String(c.monthlyIncrement));
    setEcStartMonth(c.startMonth);
    setEcCurrentMonth(String(c.currentMonth));
    setEcScheduledPayout(c.scheduledPayoutMonth ?? '');
    setEcNotes(c.notes ?? '');
    setEcExtraCopies(0);
    setEcCopyPriorPaid(true);
  };

  const handleSaveEditChit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChit) return;
    const parseIntClean = (raw: string, fallback: number) => {
      const cleaned = raw.replace(/,/g, '').trim();
      if (!cleaned) return fallback;
      const n = Number(cleaned);
      return Number.isFinite(n) ? Math.round(n) : fallback;
    };
    const dur = Math.max(2, Math.min(60, parseIntClean(ecDuration, editingChit.durationMonths)));
    const cur = Math.max(1, Math.min(dur, parseIntClean(ecCurrentMonth, editingChit.currentMonth)));
    const safeVal = Math.max(1, parseIntClean(ecValue, editingChit.chitValue));
    const safeBase = Math.max(0, parseIntClean(ecBase, 0));
    const rawExtra = Math.max(0, parseIntClean(ecExtra, 0));
    const safeExtra =
      dur === 25
        ? 0
        : dur === 20 && rawExtra === 0
        ? Math.round(safeVal * 0.01)
        : rawExtra;
    const safeM1 = Math.max(0, parseIntClean(ecM1Payout, 0));
    const safeInc = Math.max(0, parseIntClean(ecIncrement, 0));
    const safeStart = ecStartMonth || editingChit.startMonth;
    const safeLabel = ecLabel.trim() || undefined;
    const safeNotes = ecNotes.trim() || undefined;

    onUpdateChit({
      ...editingChit,
      ledgerNo: undefined,
      label: safeLabel,
      chitValue: safeVal,
      durationMonths: dur,
      baseInstallment: safeBase,
      postLiftExtra: safeExtra,
      month1Payout: safeM1,
      monthlyIncrement: safeInc,
      startMonth: safeStart,
      currentMonth: cur,
      scheduledPayoutMonth: ecScheduledPayout || undefined,
      notes: safeNotes,
    });

    const extraCount = Math.max(0, Math.min(9, Math.round(ecExtraCopies)));
    if (extraCount > 0) {
      const now = new Date().toISOString();
      const safeDueDay = Math.max(1, Math.min(28, editingChit.dueDay || 10));
      const dayStr = String(safeDueDay).padStart(2, '0');
      const payMode = appData.settings.defaultPaymentMode ?? 'UPI';
      const newCopies: PersonChit[] = [];

      for (let i = 0; i < extraCount; i++) {
        const copyNum = i + 2;
        const copyLabel = safeLabel ? `${safeLabel} #${copyNum}` : `Chit #${copyNum}`;
        const initialPayments: Record<number, PaymentEntry[]> = {};
        if (ecCopyPriorPaid && cur > 1 && safeBase > 0) {
          for (let m = 1; m < cur; m++) {
            const ym = getCalendarYearMonth(safeStart, m);
            initialPayments[m] = [
              {
                id: generateId('pay'),
                amount: safeBase,
                date: `${ym}-${dayStr}`,
                mode: payMode,
                note: 'Prior month paid',
              },
            ];
          }
        }
        newCopies.push({
          id: generateId('chit'),
          memberId: editingChit.memberId,
          label: copyLabel,
          presetKey: editingChit.presetKey,
          chitValue: safeVal,
          durationMonths: dur,
          baseInstallment: safeBase,
          postLiftExtra: safeExtra,
          month1Payout: safeM1,
          monthlyIncrement: safeInc,
          startMonth: safeStart,
          dueDay: safeDueDay,
          currentMonth: cur,
          liftMonth: null,
          payoutDisbursed: false,
          status: 'active',
          payments: initialPayments,
          notes: safeNotes,
          createdAt: now,
        });
      }
      onAddChits(newCopies);
    } else {
      onShowToast('Chit updated');
    }

    setEditChitId(null);
  };

  const openLiftModal = (c: PersonChit) => {
    const initialM = c.liftMonth ? c.liftMonth : c.currentMonth;
    const defaultYM = c.payoutDate?.slice(0, 7) || getCalendarYearMonth(c.startMonth, initialM);
    const todayStr = todayISO();
    const defaultDate =
      c.payoutDate ||
      (defaultYM === todayStr.slice(0, 7) ? todayStr : `${defaultYM}-15`);
    setLiftChitId(c.id);
    setLiftMonthVal(String(initialM));
    setGrossPayoutStr(String(getMonthPayout(c, initialM)));
    setDeductPendingDues(totals.totalDue > 0 && !c.payoutDisbursed);
    setMarkDeductedPaid(false);
    setExtraDeductionStr('0');
    setPayoutDisbursed(c.liftMonth ? c.payoutDisbursed : true);
    setPayoutMonth(defaultYM);
    setPayoutDate(defaultDate);
    setPayoutMode(c.payoutMode ?? 'Bank');
    setPayoutBankAccount(c.payoutBankAccount ?? effectiveBanks[0] ?? 'Axis');
    setSuretyNote(c.suretyNote ?? '');
  };

  const parsePayoutInt = (raw: string) => {
    const n = Number(raw.replace(/,/g, '').trim());
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  };
  const grossPayoutNum = parsePayoutInt(grossPayoutStr);
  const pendingDeductionNum = deductPendingDues ? totals.totalDue : 0;
  const extraDeductionNum = parsePayoutInt(extraDeductionStr);
  const netHandoverAmount = Math.max(0, grossPayoutNum - pendingDeductionNum - extraDeductionNum);

  const handleSaveLift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liftChit) return;
    const m = liftMonthVal ? Number(liftMonthVal) : null;
    const updatedCustomPayouts = { ...(liftChit.customPayouts ?? {}) };
    if (m && grossPayoutNum > 0) {
      const defaultChartAmt = getMonthPayout({ ...liftChit, customPayouts: undefined }, m);
      if (grossPayoutNum !== defaultChartAmt) {
        updatedCustomPayouts[m] = grossPayoutNum;
      } else {
        delete updatedCustomPayouts[m];
      }
    }

    const hasNewDeduction = m && payoutDisbursed && (pendingDeductionNum > 0 || extraDeductionNum > 0);
    const baseNote = hasNewDeduction
      ? suretyNote.replace(/(?:^|\s*•\s*)Net paid ₹[^•]+$/i, '').trim()
      : suretyNote.trim();
    const settlementNoteParts: string[] = [];
    if (baseNote) settlementNoteParts.push(baseNote);
    if (hasNewDeduction) {
      settlementNoteParts.push(
        `Net paid ${formatINR(netHandoverAmount)} (Gross ${formatINR(grossPayoutNum)}${
          pendingDeductionNum > 0 ? ` − Dues ${formatINR(pendingDeductionNum)}` : ''
        }${extraDeductionNum > 0 ? ` − Adj ${formatINR(extraDeductionNum)}` : ''})`
      );
    }

    const finalPayoutDate =
      m && payoutDisbursed
        ? payoutDate || (payoutMonth ? `${payoutMonth}-15` : todayISO())
        : undefined;
    const finalPayoutBank =
      m && payoutDisbursed && payoutMode === 'Bank'
        ? payoutBankAccount || effectiveBanks[0]
        : undefined;

    onUpdateChit({
      ...liftChit,
      liftMonth: m,
      customPayouts: Object.keys(updatedCustomPayouts).length > 0 ? updatedCustomPayouts : undefined,
      payoutDisbursed: m ? payoutDisbursed : false,
      payoutDate: finalPayoutDate,
      payoutMode: m && payoutDisbursed ? payoutMode : undefined,
      payoutBankAccount: finalPayoutBank,
      suretyNote: m && settlementNoteParts.length > 0 ? settlementNoteParts.join(' • ') : undefined,
    });

    if (m && payoutDisbursed && deductPendingDues && markDeductedPaid && totals.totalDue > 0) {
      onSettlePersonDuesFromPayout(
        member.id,
        finalPayoutDate ?? todayISO(),
        payoutMode,
        finalPayoutBank
      );
    }

    const pMonthText = payoutMonth
      ? getCalendarMonthLabel(payoutMonth, 1)
      : m
      ? getCalendarMonthLabel(liftChit.startMonth, m)
      : '';
    onShowToast(
      m
        ? `Saved ${pMonthText} (M${m}) payout${payoutDisbursed ? ` • Net ${formatINR(netHandoverAmount)}` : ''}`
        : 'Cleared payout status'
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
    if (totals.combinedPendingDue <= 0) {
      onShowToast('No pending dues for this person.');
      return;
    }
    const msg = composeCombinedMemberReminderMessage({
      memberName: member.name,
      totalDue: totals.combinedPendingDue,
      organizerName,
    });
    openWhatsApp(member.phone, msg);
  };

  const [includeInterestInText, setIncludeInterestInText] = useState(true);

  const buildInterestLinesForStatement = () => {
    if (!includeInterestInText || totals.activeLoans.length === 0) return [];
    const lines: Array<{ label: string; amount: number }> = [];
    for (const loan of totals.activeLoans) {
      const s = getLoanLiveSummary(loan);
      if (s.interestBalanceDue > 0) {
        const mos =
          s.monthlyInterestOnRemaining > 0
            ? Math.round(s.interestBalanceDue / s.monthlyInterestOnRemaining)
            : 0;
        lines.push({
          label: mos > 1 ? `Interest (${mos} mos)` : 'Interest',
          amount: s.interestBalanceDue,
        });
      } else if (totals.totalDue === 0 && s.monthlyInterestOnRemaining > 0) {
        lines.push({
          label: 'Interest',
          amount: s.monthlyInterestOnRemaining,
        });
      }
    }
    return lines;
  };

  const handleSendChitDetails = (targetChits: PersonChit[], withInterest = false) => {
    if (targetChits.length === 0) return;
    const msg = composePersonChitSummaryMessage({
      memberName: member.name,
      chits: targetChits,
      interestLines: withInterest ? buildInterestLinesForStatement() : undefined,
    });
    openWhatsApp(member.phone, msg);
  };

  const handleCopyChitDetails = async (targetChits: PersonChit[], withInterest = false) => {
    if (targetChits.length === 0) return;
    const msg = composePersonChitSummaryMessage({
      memberName: member.name,
      chits: targetChits,
      interestLines: withInterest ? buildInterestLinesForStatement() : undefined,
    });
    try {
      await navigator.clipboard.writeText(msg);
      onShowToast('Copied statement text ✓');
    } catch {
      onShowToast('Tap WhatsApp to share details.');
    }
  };

  const [sharingStatementImg, setSharingStatementImg] = useState(false);

  const handleShareStatementImage = async () => {
    setSharingStatementImg(true);
    try {
      const res = await shareOrDownloadMemberStatementImage({
        member,
        chits,
        loans,
        includeInterest: includeInterestInText,
      });
      if (res === 'downloaded') {
        onShowToast(`Saved ${member.name}'s statement image — ready for WhatsApp ✓`);
      } else if (res === 'shared') {
        onShowToast(`Shared ${member.name}'s statement image ✓`);
      }
    } catch {
      onShowToast('Could not create statement image — try Text instead.');
    } finally {
      setSharingStatementImg(false);
    }
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="icon-btn"
            title="Merge another person into this profile"
            aria-label="Merge person"
            onClick={onOpenMerge}
          >
            <GitMerge size={16} />
          </button>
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
      </div>

      {/* Person Overview Hero Card */}
      {(() => {
        const parsedInt = Number(heroIntValue.replace(/,/g, '').trim());
        const heroIntNum = Number.isFinite(parsedInt) && parsedInt > 0 ? parsedInt : 0;
        const todayStr = todayISO();
        const curYM = todayStr.slice(0, 7);
        const todayDay = Number(todayStr.slice(8, 10)) || 1;
        const tillYM = heroTillMonth || curYM;
        const tillLabel = getCalendarMonthLabel(tillYM, 1);
        const shortTill = tillLabel.replace(' 20', ' ');

        const getOverdueInterestMonths = (fromYM: string, toYM: string): number => {
          const [fy, fm] = fromYM.split('-').map(Number);
          const [ty, tm] = toYM.split('-').map(Number);
          if (!fy || !fm || !ty || !tm) return 0;
          const rawDiff = (ty - fy) * 12 + (tm - fm);
          if (rawDiff < 0) return 0;
          // 10th of each month is the due cutoff: once past the 10th (or for any selected target month),
          // the target month itself counts as 1 month overdue (e.g. Dec = 1m, Nov = 2m, ..., Jun = 7m).
          const pastTenth = toYM !== curYM || todayDay > 10;
          return pastTenth ? rawDiff + 1 : rawDiff;
        };

        // Group unpaid active chit installments by calendar month with 10th-of-month due cutoff
        const unpaidByYM = new Map<string, number>();
        for (const c of chits) {
          if (c.status !== 'active') continue;
          for (let m = 1; m <= c.currentMonth; m++) {
            const st = getChitMonthState(c, m);
            if (st.remaining > 0) {
              const ym = getCalendarYearMonth(c.startMonth, m);
              unpaidByYM.set(ym, (unpaidByYM.get(ym) ?? 0) + st.remaining);
            }
          }
        }

        const agingRows = Array.from(unpaidByYM.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([ym, amount]) => {
            const months = getOverdueInterestMonths(ym, tillYM);
            const interest =
              heroIntType === 'pct' && heroIntNum > 0
                ? Math.round((amount * heroIntNum * months) / 100)
                : 0;
            const label = getCalendarMonthLabel(ym, 1);
            return {
              ym,
              label,
              shortLabel: label.replace(' 20', ' '),
              amount,
              months,
              interest,
            };
          });

        const agingInterest = agingRows.reduce((sum, r) => sum + r.interest, 0);
        const computedInterest =
          totals.combinedPendingDue > 0 && heroIntNum > 0
            ? heroIntType === 'pct'
              ? agingRows.length > 0
                ? agingInterest
                : Math.round((totals.combinedPendingDue * heroIntNum) / 100)
              : Math.round(heroIntNum)
            : 0;
        const totalWithInterest = totals.combinedPendingDue + computedInterest;
        const interestFormulaText =
          heroIntType === 'pct'
            ? agingRows.length > 0
              ? `${heroIntNum}%/mo aging till ${shortTill}`
              : `${heroIntNum}%/mo`
            : 'flat interest';

        const buildHeroInterestMsg = () => {
          const lines: string[] = [
            `Namaste ${member.name} garu,`,
            '',
            'PENDING AMOUNT WITH INTEREST',
            '----------------------------',
          ];
          if (heroIntType === 'pct' && agingRows.length > 0) {
            for (const r of agingRows) {
              if (r.months > 0) {
                const rangeText =
                  r.ym === tillYM
                    ? `${r.shortLabel} (Past 10th, ${r.months}m)`
                    : `${r.shortLabel} to ${shortTill} (${r.months}m)`;
                lines.push(
                  `- ${rangeText}: ${formatINR(r.amount)} x ${heroIntNum}% x ${r.months}m = +${formatINR(r.interest)} (Total ${formatINR(r.amount + r.interest)})`
                );
              } else {
                lines.push(`- ${r.shortLabel} (Due by 10th, 0m): ${formatINR(r.amount)} = +₹0`);
              }
            }
            if (totals.loanIntDue > 0) {
              lines.push(`- Loan Interest Due: ${formatINR(totals.loanIntDue)}`);
            }
            lines.push('----------------------------');
          }
          lines.push(`Pending Amount : ${formatINR(totals.combinedPendingDue)}`);
          lines.push(`Interest       : +${formatINR(computedInterest)} (${interestFormulaText})`);
          lines.push(`TOTAL PAYABLE  : *${formatINR(totalWithInterest)}*`);
          lines.push('');
          lines.push('Please clear at the earliest. Thank you!');
          if (organizerName) lines.push(`- ${organizerName}`);
          return lines.join('\n');
        };

        return (
          <section className="hero-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className="hero-eyebrow">
                  {totals.loanIntDue > 0 ? 'Total Pending (Chits + Interest)' : 'Total Pending Across All Chits'}
                </p>
                <p
                  className="hero-amount num"
                  style={{ color: totals.combinedPendingDue > 0 ? '#fca5a5' : '#86efac' }}
                >
                  {totals.combinedPendingDue > 0 ? formatINR(totals.combinedPendingDue) : 'All Paid'}
                </p>
                {totals.loanIntDue > 0 && (
                  <p className="hero-of num" style={{ margin: '4px 0 0', color: '#f5dfa2' }}>
                    {totals.totalDue > 0
                      ? `Chits ${formatINR(totals.totalDue)} + Interest ${formatINR(totals.loanIntDue)}`
                      : `Interest ${formatINR(totals.loanIntDue)} pending`}
                  </p>
                )}

                {/* Live Total With Interest directly under the actual pending value */}
                {(showPendingInterest || Boolean(member.pendingInterest)) &&
                  totals.combinedPendingDue > 0 &&
                  heroIntNum > 0 && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '7px 10px',
                        borderRadius: 10,
                        background: 'rgba(245, 223, 162, 0.16)',
                        border: '1px solid rgba(245, 223, 162, 0.36)',
                      }}
                    >
                      <p
                        className="num"
                        style={{
                          margin: 0,
                          fontSize: 10.5,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em',
                          color: 'rgba(255,255,255,0.82)',
                        }}
                      >
                        Total With Interest
                        {member.pendingInterest ? ' • Saved' : ''}
                      </p>
                      <p
                        className="num"
                        style={{
                          margin: '2px 0 0',
                          fontFamily: 'var(--font-display)',
                          fontSize: 19,
                          fontWeight: 800,
                          color: '#f5dfa2',
                          lineHeight: 1.15,
                        }}
                      >
                        {formatINR(totalWithInterest)}
                      </p>
                      <p
                        className="num"
                        style={{
                          margin: '2px 0 0',
                          fontSize: 11,
                          color: 'rgba(255,255,255,0.88)',
                        }}
                      >
                        {formatINR(totals.combinedPendingDue)} + {formatINR(computedInterest)} ({interestFormulaText})
                      </p>
                    </div>
                  )}
              </div>
              {totals.combinedPendingDue > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      background: '#1b8f48',
                      color: '#fff',
                      minHeight: 28,
                      padding: '4px 9px',
                      fontSize: 11.5,
                      gap: 4,
                      borderRadius: 9,
                    }}
                    onClick={handleSendTotalReminder}
                  >
                    <MessageCircle size={12} />
                    Remind
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      background: 'rgba(255,255,255,0.18)',
                      color: '#f5dfa2',
                      minHeight: 28,
                      padding: '4px 9px',
                      fontSize: 11.5,
                      gap: 4,
                      borderRadius: 9,
                    }}
                    onClick={() => onQuickPayAllForPerson(member.id)}
                  >
                    <CheckCheck size={12} />
                    Pay All
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      background: showPendingInterest ? '#f5dfa2' : 'rgba(245, 223, 162, 0.22)',
                      color: showPendingInterest ? '#1d2d25' : '#f5dfa2',
                      border: '1px solid rgba(245, 223, 162, 0.35)',
                      minHeight: 28,
                      padding: '4px 9px',
                      fontSize: 11.5,
                      gap: 4,
                      borderRadius: 9,
                    }}
                    onClick={() => setShowPendingInterest((v) => !v)}
                  >
                    <Calculator size={12} />
                    + Interest
                  </button>
                </div>
              )}
            </div>

            {/* Inline Quick Interest Value Entry Box — shown only when + Interest is clicked */}
            {showPendingInterest && totals.combinedPendingDue > 0 && (
              <div
                style={{
                  marginTop: 12,
                  padding: '9px 11px',
                  borderRadius: 12,
                  background: 'rgba(0, 0, 0, 0.18)',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#f5dfa2', whiteSpace: 'nowrap' }}>
                    Add Interest:
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="num"
                    value={heroIntValue}
                    onChange={(e) => setHeroIntValue(e.target.value.replace(/[^0-9.,]/g, ''))}
                    placeholder={heroIntType === 'pct' ? 'e.g. 3' : '₹ amount'}
                    aria-label="Enter interest value"
                    style={{
                      width: heroIntType === 'pct' ? 62 : 96,
                      minHeight: 30,
                      padding: '4px 8px',
                      borderRadius: 8,
                      border: '1px solid rgba(245, 223, 162, 0.45)',
                      background: 'rgba(255, 255, 255, 0.12)',
                      color: '#ffffff',
                      fontSize: 13.5,
                      fontWeight: 700,
                      outline: 'none',
                    }}
                  />
                  <div
                    style={{
                      display: 'inline-flex',
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: '1px solid rgba(255,255,255,0.22)',
                    }}
                  >
                    <button
                      type="button"
                      style={{
                        padding: '4px 8px',
                        fontSize: 11.2,
                        fontWeight: 700,
                        background: heroIntType === 'pct' ? '#f5dfa2' : 'transparent',
                        color: heroIntType === 'pct' ? '#1d2d25' : 'rgba(255,255,255,0.82)',
                      }}
                      onClick={() => setHeroIntType('pct')}
                    >
                      %/mo
                    </button>
                    <button
                      type="button"
                      style={{
                        padding: '4px 8px',
                        fontSize: 11.2,
                        fontWeight: 700,
                        background: heroIntType === 'flat' ? '#f5dfa2' : 'transparent',
                        color: heroIntType === 'flat' ? '#1d2d25' : 'rgba(255,255,255,0.82)',
                      }}
                      onClick={() => setHeroIntType('flat')}
                    >
                      ₹
                    </button>
                  </div>

                  {heroIntType === 'pct' && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)' }}>Till</span>
                      <input
                        type="month"
                        className="num"
                        value={tillYM}
                        onChange={(e) => setHeroTillMonth(e.target.value || curYM)}
                        aria-label="Calculate interest till month"
                        style={{
                          minHeight: 28,
                          padding: '2px 6px',
                          borderRadius: 8,
                          border: '1px solid rgba(255, 255, 255, 0.25)',
                          background: 'rgba(255, 255, 255, 0.12)',
                          color: '#ffffff',
                          fontSize: 11.5,
                          fontWeight: 700,
                          outline: 'none',
                          colorScheme: 'dark',
                        }}
                      />
                    </div>
                  )}

                  {(heroIntValue || member.pendingInterest) && (
                    <button
                      type="button"
                      style={{
                        marginLeft: 'auto',
                        padding: '3px 7px',
                        borderRadius: 7,
                        fontSize: 11,
                        fontWeight: 700,
                        background: 'rgba(255,255,255,0.14)',
                        color: 'rgba(255,255,255,0.88)',
                      }}
                      onClick={clearHeroInterest}
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Quick % chips + Save / Send WhatsApp when calculated */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {['1', '1.5', '2', '2.5', '3'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        className="num"
                        style={{
                          padding: '2px 7px',
                          borderRadius: 7,
                          fontSize: 11,
                          fontWeight: 700,
                          background:
                            heroIntType === 'pct' && heroIntValue === r
                              ? '#f5dfa2'
                              : 'rgba(255,255,255,0.12)',
                          color:
                            heroIntType === 'pct' && heroIntValue === r
                              ? '#1d2d25'
                              : 'rgba(255,255,255,0.85)',
                        }}
                        onClick={() => {
                          setHeroIntType('pct');
                          setHeroIntValue(r);
                          saveHeroInterest('pct', Number(r), tillYM, false);
                        }}
                      >
                        {r}%
                      </button>
                    ))}
                  </div>

                  {heroIntNum > 0 && (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {(() => {
                        const normalizedTill = tillYM !== curYM ? tillYM : undefined;
                        const isSavedNow = Boolean(
                          member.pendingInterest &&
                            member.pendingInterest.mode === heroIntType &&
                            member.pendingInterest.value === heroIntNum &&
                            member.pendingInterest.tillMonth === normalizedTill
                        );
                        return (
                          <button
                            type="button"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              padding: '3px 8px',
                              borderRadius: 7,
                              fontSize: 11,
                              fontWeight: 700,
                              background: isSavedNow ? 'rgba(245, 223, 162, 0.24)' : '#f5dfa2',
                              color: isSavedNow ? '#f5dfa2' : '#1d2d25',
                              border: '1px solid rgba(245, 223, 162, 0.45)',
                            }}
                            onClick={() => saveHeroInterest(heroIntType, heroIntNum, tillYM, true)}
                          >
                            <Check size={11} />
                            {isSavedNow ? 'Saved' : 'Save'}
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 8px',
                          borderRadius: 7,
                          fontSize: 11,
                          fontWeight: 700,
                          background: '#1b8f48',
                          color: '#ffffff',
                        }}
                        onClick={() => openWhatsApp(member.phone, buildHeroInterestMsg())}
                      >
                        <MessageCircle size={11} />
                        Send Total
                      </button>
                      <button
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 7px',
                          borderRadius: 7,
                          fontSize: 11,
                          fontWeight: 700,
                          background: 'rgba(255,255,255,0.16)',
                          color: '#ffffff',
                        }}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(buildHeroInterestMsg());
                            onShowToast('Copied total with interest');
                          } catch {
                            onShowToast('Could not copy');
                          }
                        }}
                      >
                        <Copy size={11} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Month-by-Month Aging Breakdown */}
                {heroIntType === 'pct' && agingRows.length > 0 && (
                  <div
                    style={{
                      padding: '7px 9px',
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.07)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: 'rgba(255,255,255,0.72)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                      }}
                    >
                      <span>Month-by-Month Aging</span>
                      <span>Till {shortTill}</span>
                    </div>
                    {heroIntNum > 0 ? (
                      <>
                        {/* 3-Column Header: Month | Interest | Total */}
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr auto auto',
                            gap: 10,
                            alignItems: 'center',
                            paddingTop: 4,
                            borderTop: '1px solid rgba(255,255,255,0.14)',
                            fontSize: 10,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            color: 'rgba(255,255,255,0.65)',
                          }}
                        >
                          <span>Month</span>
                          <span style={{ textAlign: 'right' }}>Interest</span>
                          <span style={{ textAlign: 'right', minWidth: 70 }}>Total</span>
                        </div>
                        {agingRows.map((r) => (
                          <div
                            key={r.ym}
                            className="num"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '1fr auto auto',
                              gap: 10,
                              alignItems: 'center',
                              fontSize: 11.2,
                              color: 'rgba(255,255,255,0.9)',
                              paddingTop: 4,
                              borderTop: '1px dashed rgba(255,255,255,0.12)',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div>
                                {r.months > 0 ? (
                                  r.ym === tillYM ? (
                                    <>
                                      <strong>{r.shortLabel}</strong>{' '}
                                      <span style={{ color: '#f5dfa2' }}>(Past 10th, {r.months}m)</span>
                                    </>
                                  ) : (
                                    <>
                                      <strong>{r.shortLabel}</strong> → {shortTill}{' '}
                                      <span style={{ color: '#f5dfa2' }}>({r.months}m)</span>
                                    </>
                                  )
                                ) : (
                                  <>
                                    <strong>{r.shortLabel}</strong>{' '}
                                    <span style={{ color: 'rgba(255,255,255,0.6)' }}>(Due by 10th, 0m)</span>
                                  </>
                                )}
                              </div>
                              <div style={{ fontSize: 10.3, color: 'rgba(255,255,255,0.7)' }}>
                                {r.months > 0
                                  ? `${formatINR(r.amount)} × ${heroIntNum}% × ${r.months}m`
                                  : `${formatINR(r.amount)} • 1st–10th window`}
                              </div>
                            </div>
                            <strong
                              style={{
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                                color: r.interest > 0 ? '#f5dfa2' : 'rgba(255,255,255,0.55)',
                              }}
                            >
                              +{formatINR(r.interest)}
                            </strong>
                            <strong
                              style={{
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                                minWidth: 70,
                                color: '#ffffff',
                              }}
                            >
                              {formatINR(r.amount + r.interest)}
                            </strong>
                          </div>
                        ))}
                        {/* Bottom Total Row */}
                        {(() => {
                          const agingPrincipal = agingRows.reduce((s, r) => s + r.amount, 0);
                          return (
                            <div
                              className="num"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr auto auto',
                                gap: 10,
                                alignItems: 'center',
                                paddingTop: 6,
                                marginTop: 2,
                                borderTop: '1px solid rgba(245, 223, 162, 0.35)',
                                fontSize: 11.8,
                              }}
                            >
                              <div>
                                <strong style={{ color: '#ffffff' }}>Total</strong>{' '}
                                <span style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.72)' }}>
                                  ({formatINR(agingPrincipal)})
                                </span>
                              </div>
                              <strong style={{ textAlign: 'right', whiteSpace: 'nowrap', color: '#f5dfa2' }}>
                                +{formatINR(agingInterest)}
                              </strong>
                              <strong
                                style={{
                                  textAlign: 'right',
                                  whiteSpace: 'nowrap',
                                  minWidth: 70,
                                  color: '#f5dfa2',
                                }}
                              >
                                {formatINR(agingPrincipal + agingInterest)}
                              </strong>
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                      <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>
                        Enter % above to calculate installment-wise interest across {agingRows.length} pending month
                        {agingRows.length !== 1 ? 's' : ''} ({agingRows[0].shortLabel} → {shortTill}
                        {agingRows[0].months > 0 ? ` = ${agingRows[0].months}m` : ''}, each next month 1m less).
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

        {/* Combined Total Exposure + Total They Owe */}
        <div
          style={{
            marginTop: 14,
            padding: '11px 12px',
            borderRadius: 14,
            background: 'rgba(255, 255, 255, 0.1)',
            border: '1px solid rgba(245, 223, 162, 0.24)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span className="hero-metric-label" style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              Total Amount (Chits + Principal)
            </span>
            <span className="num" style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: '#f5dfa2' }}>
              {formatINR(totals.combinedTotalAmount)}
            </span>
          </div>
          <p className="num" style={{ margin: '4px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>
            Chits ({totals.activeCount}): <strong>{formatINR(totals.activeChitValue)}</strong>
            {'  +  '}
            Principal ({totals.activeLoans.length}): <strong>{formatINR(totals.loanPrincipal)}</strong>
          </p>

          <div style={{ height: 1, background: 'rgba(255,255,255,0.14)', margin: '9px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span className="hero-metric-label" style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              They Owe Per Month
            </span>
            <span
              className="num"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 18,
                fontWeight: 800,
                color: totals.monthlyTotalDue > 0 ? '#fca5a5' : '#86efac',
              }}
            >
              {formatINR(totals.monthlyTotalDue)}/mo
            </span>
          </div>
          <p className="num" style={{ margin: '4px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>
            Chits: <strong>{formatINR(totals.monthlyChitDue)}/mo</strong>
            {totals.monthlyInterestIncome > 0 && (
              <>
                {'  +  '}Interest:{' '}
                <strong style={{ color: '#f5dfa2' }}>
                  {formatINR(totals.monthlyInterestIncome)}/mo
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="hero-metrics" style={{ marginTop: 12 }}>
          <div>
            <p className="hero-metric-label">Chit Amount</p>
            <p className="hero-metric-val num">{formatINR(totals.activeChitValue)}</p>
          </div>
          <div>
            <p className="hero-metric-label">Principal</p>
            <p className="hero-metric-val num" style={{ color: '#f5dfa2' }}>
              {formatINR(totals.loanPrincipal)}
            </p>
          </div>
          <div>
            <p className="hero-metric-label">Total Paid</p>
            <p className="hero-metric-val num">{formatINR(totals.totalPaid)}</p>
          </div>
        </div>
          </section>
        );
      })()}

      {/* Send Detailed Chit (+ Interest) Status Explanation on WhatsApp */}
      {chits.length > 0 && (
        <div
          className="card"
          style={{
            background: 'var(--whatsapp-bg)',
            borderColor: 'rgba(27, 143, 72, 0.24)',
            padding: '11px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0 }}>
              <p className="row-title" style={{ fontSize: 13.5, color: 'var(--whatsapp)' }}>
                <FileText size={14} /> Send Status Statement
              </p>
              <p className="helper-text" style={{ color: 'var(--whatsapp-ink)' }}>
                Share visual card or text for WhatsApp.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'var(--whatsapp)', color: 'var(--bg-surface)', padding: '0 10px' }}
                disabled={sharingStatementImg}
                title="Share Statement Image Card"
                onClick={() => void handleShareStatementImage()}
              >
                <ImageIcon size={14} />
                {sharingStatementImg ? 'Saving…' : 'Image'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ background: 'var(--bg-surface)', padding: '0 9px' }}
                title="Send as WhatsApp Text"
                onClick={() => handleSendChitDetails(chits, true)}
              >
                <MessageCircle size={14} />
                Text
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ background: 'var(--bg-surface)', padding: '0 9px' }}
                title="Copy text message"
                aria-label="Copy statement text"
                onClick={() => handleCopyChitDetails(chits, true)}
              >
                <Copy size={14} />
              </button>
            </div>
          </div>

          {totals.activeLoans.length > 0 && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12.2,
                fontWeight: 600,
                color: 'var(--whatsapp-ink)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={includeInterestInText}
                onChange={(e) => setIncludeInterestInText(e.target.checked)}
                style={{ width: 15, height: 15, accentColor: 'var(--whatsapp)' }}
              />
              <span className="num">
                Include monthly interest in statement
                {totals.loanIntDue > 0 ? ` (${formatINR(totals.loanIntDue)} pending)` : ''}
              </span>
            </label>
          )}
        </div>
      )}

      {/* Inline Money Interest Cards (same style & controls as Chits right below) */}
      <PersonLoansSection
        loans={loans}
        member={member}
        organizerName={organizerName}
        defaultPayMode={appData.settings.defaultPaymentMode ?? 'UPI'}
        bankAccounts={appData.settings.bankAccounts}
        onAddBankAccount={onAddBankAccount}
        onAddInterestForPerson={onAddInterestForPerson}
        onUpdateLoan={onUpdateLoan}
        onDeleteLoan={onDeleteLoan}
        onQuickPayLoanInterest={onQuickPayLoanInterest}
        onShowToast={onShowToast}
      />

      {/* Chits Section Header */}
      <div className="section-header" style={{ marginBottom: 0 }}>
        <h2 className="section-title">Chits ({chits.length})</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{
              background: 'var(--brand-gold-soft)',
              borderColor: 'rgba(184, 134, 45, 0.35)',
              color: 'var(--brand-gold-ink-strong)',
            }}
            onClick={onAddInterestForPerson}
          >
            <Percent size={13} />
            + Interest
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onAddChitForPerson}>
            <Plus size={15} />
            Add Chit
          </button>
        </div>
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
            const adv = getChitAdvanceStatus(chit);
            const curLabel = getCalendarMonthLabel(chit.startMonth, chit.currentMonth);
            const isExpanded = Boolean(expandedChits[chit.id]);
            const readiness = getChitDeleteReadiness(chit);

            const stepMonth = (delta: number) => {
              const next = Math.max(1, Math.min(chit.durationMonths, chit.currentMonth + delta));
              if (next !== chit.currentMonth) {
                onUpdateChit({ ...chit, currentMonth: next });
              }
            };

            const handleConfirmDeleteThisChit = () => {
              const warnings: string[] = [];
              if (readiness.remainingDue > 0) {
                warnings.push(`${formatINR(readiness.remainingDue)} still marked unpaid`);
              }
              if (!readiness.payoutDone && chit.status !== 'completed') {
                warnings.push('payout not marked Paid Out yet');
              }
              const warnText =
                warnings.length > 0 ? `\n\nNote: ${warnings.join(' and ')}.` : '';
              if (
                window.confirm(
                  `Delete ${getChitDisplayName(chit)} for ${member.name}?${warnText}`
                )
              ) {
                onDeleteChit(chit.id);
              }
            };

            return (
              <div key={chit.id} className="card list-stack" style={{ gap: 12 }}>
                {/* Chit Card Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p className="row-title" style={{ fontSize: 16 }}>
                      <span>{getChitDisplayName(chit)}</span>
                      <span
                        className={`badge num ${
                          chit.durationMonths === 25 ? 'badge-gold' : 'badge-brand'
                        }`}
                        style={{ fontSize: 11 }}
                      >
                        {chit.durationMonths === 25
                          ? '25 Mos • Fixed'
                          : chit.durationMonths === 20
                          ? '20 Mos • Regular'
                          : `${chit.durationMonths} Mos`}
                      </span>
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
                    </p>
                    {(() => {
                      const isFixed = chit.durationMonths === 25 || chit.postLiftExtra <= 0;
                      const preAmt = chit.baseInstallment;
                      const postAmt = chit.baseInstallment + chit.postLiftExtra;
                      const isPostActive = Boolean(
                        !isFixed &&
                          (chit.payoutDisbursed ||
                            (chit.liftMonth != null && chit.liftMonth <= chit.currentMonth))
                      );
                      return (
                        <p
                          className="row-meta num"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            flexWrap: 'wrap',
                            marginTop: 2,
                          }}
                        >
                          <span
                            style={
                              !isPostActive
                                ? { color: 'var(--brand-primary-text)', fontWeight: 700 }
                                : undefined
                            }
                          >
                            Pre: {formatINR(preAmt)}/mo
                          </span>
                          <span>•</span>
                          <span
                            style={
                              isPostActive
                                ? { color: 'var(--brand-gold-ink-strong)', fontWeight: 700 }
                                : undefined
                            }
                          >
                            Post: {formatINR(postAmt)}/mo{isFixed ? ' (Fixed)' : ''}
                          </span>
                        </p>
                      );
                    })()}
                    {chit.scheduledPayoutMonth && !chit.payoutDisbursed && (
                      <p className="row-meta" style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>
                        Scheduled Payout: {getCalendarMonthLabel(chit.scheduledPayoutMonth, 1)}
                      </p>
                    )}
                    {chit.notes && <p className="row-meta">{chit.notes}</p>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                    {chit.payoutDisbursed ? (
                      <span className="badge badge-gold num">
                        <Award size={12} />{' '}
                        {(() => {
                          const pMo = getChitPayoutMonthLabel(chit);
                          return pMo ? `Paid Out • ${pMo}` : `Paid Out${chit.liftMonth ? ` (M${chit.liftMonth})` : ''}`;
                        })()}
                      </span>
                    ) : chit.liftMonth ? (
                      <span className="badge badge-partial num">
                        Lifted {getCalendarMonthLabel(chit.startMonth, chit.liftMonth)} (M{chit.liftMonth})
                      </span>
                    ) : (
                      <span className="badge badge-upcoming">Active</span>
                    )}
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        className="btn btn-whatsapp btn-sm"
                        style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                        title="Send this chit's details on WhatsApp"
                        aria-label={`Send ${getChitDisplayName(chit)} details on WhatsApp`}
                        onClick={() => handleSendChitDetails([chit])}
                      >
                        <MessageCircle size={12} />
                        Text
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5 }}
                        onClick={() => openEditChit(chit)}
                      >
                        <Edit3 size={12} />
                        Edit
                      </button>
                    </div>
                  </div>
                </div>

                {/* Period Completed — Good for Delete Banner */}
                {readiness.isPeriodCompleted && (
                  <div
                    style={{
                      background: readiness.isGoodForDelete
                        ? 'var(--status-paid-bg)'
                        : 'var(--status-partial-bg)',
                      border: `1px solid ${
                        readiness.isGoodForDelete
                          ? 'rgba(21, 115, 71, 0.28)'
                          : 'rgba(180, 83, 9, 0.28)'
                      }`,
                      borderRadius: 12,
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
                      {readiness.isGoodForDelete ? (
                        <CheckCircle2
                          size={17}
                          color="var(--status-paid)"
                          style={{ flexShrink: 0, marginTop: 1 }}
                        />
                      ) : (
                        <AlertCircle
                          size={17}
                          color="var(--status-partial)"
                          style={{ flexShrink: 0, marginTop: 1 }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 13,
                            fontWeight: 700,
                            color: readiness.isGoodForDelete
                              ? 'var(--status-paid)'
                              : 'var(--status-partial)',
                          }}
                        >
                          {readiness.isGoodForDelete
                            ? 'Period Completed — Good for Delete'
                            : 'Period Completed — Check Before Delete'}
                        </p>
                        <p
                          className="num"
                          style={{
                            margin: '2px 0 0',
                            fontSize: 11.8,
                            color: readiness.isGoodForDelete ? 'var(--status-paid-ink)' : 'var(--status-partial-ink)',
                          }}
                        >
                          {readiness.isGoodForDelete
                            ? `All ${readiness.durationMonths}/${readiness.durationMonths} months paid • ${
                                readiness.payoutDone ? 'Paid out' : 'Settled'
                              } • ${formatINR(readiness.totalPaid)} collected`
                            : [
                                readiness.remainingDue > 0
                                  ? `${formatINR(readiness.remainingDue)} unpaid`
                                  : `All ${readiness.monthsPaidCount}/${readiness.durationMonths} paid`,
                                readiness.payoutDone
                                  ? 'Paid out'
                                  : 'Payout not marked Paid Out yet',
                              ].join(' • ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: readiness.isGoodForDelete
                          ? '#dc2626'
                          : 'var(--bg-surface)',
                        color: readiness.isGoodForDelete
                          ? '#fff'
                          : 'var(--status-pending)',
                        border: readiness.isGoodForDelete
                          ? 'none'
                          : '1px solid rgba(185, 28, 28, 0.35)',
                        flexShrink: 0,
                        padding: '0 10px',
                      }}
                      onClick={handleConfirmDeleteThisChit}
                    >
                      <Trash2 size={13} />
                      Delete
                    </button>
                  </div>
                )}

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
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          {curLabel} • 1–{cur.dueDay}th
                        </div>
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
                      {(() => {
                        const curEntries = chit.payments[chit.currentMonth] ?? [];
                        const curModes = Array.from(
                          new Set(curEntries.map((e) => formatPaymentMode(e.mode, e.bankAccount)))
                        ).join(' + ');
                        return (
                          <>
                            <span className={`badge badge-${cur.isLate ? 'pending' : cur.status} num`}>
                              {cur.status === 'paid'
                                ? `Paid ${formatINR(cur.paid)}`
                                : cur.isLate
                                ? `Late • ${formatINR(cur.remaining)}`
                                : cur.status === 'partial'
                                ? `${formatINR(cur.remaining)} left`
                                : `Due ${formatINR(cur.due)}`}
                            </span>
                            {curModes && (cur.status === 'paid' || cur.status === 'partial') && (
                              <div
                                style={{
                                  fontSize: 10.5,
                                  color: 'var(--brand-primary-text)',
                                  fontWeight: 700,
                                  marginTop: 2,
                                }}
                              >
                                via {curModes}
                              </div>
                            )}
                          </>
                        );
                      })()}
                      {cur.isLate && cur.lateDays > 0 && (
                        <div style={{ fontSize: 10.5, color: 'var(--status-pending)', fontWeight: 700, marginTop: 2 }}>
                          Late ({cur.lateDays}d past {cur.dueDay}th)
                        </div>
                      )}
                      {cur.wasPaidLate && cur.lateDays > 0 && (
                        <div style={{ fontSize: 10.5, color: 'var(--status-partial)', fontWeight: 700, marginTop: 2 }}>
                          Paid Late (+{cur.lateDays}d)
                        </div>
                      )}
                      {cur.remaining === 0 && adv.advancePaidMonths > 0 && adv.paidThroughMonth && (
                        <div style={{ fontSize: 10.5, color: 'var(--status-paid)', fontWeight: 700, marginTop: 2 }}>
                          +{adv.advancePaidMonths} mo ahead (thru {getCalendarMonthLabel(chit.startMonth, adv.paidThroughMonth)})
                        </div>
                      )}
                      {cur.isPostLiftRate && (
                        <div style={{ fontSize: 10.5, color: 'var(--brand-gold-ink-strong)', fontWeight: 600, marginTop: 2 }}>
                          Includes +{formatINR(chit.postLiftExtra)}
                        </div>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const unpaidDueMonths: number[] = [];
                    for (let m = 1; m <= chit.currentMonth; m++) {
                      if (getChitMonthState(chit, m).remaining > 0) unpaidDueMonths.push(m);
                    }
                    const earlierUnpaidMonths = unpaidDueMonths.filter((m) => m !== chit.currentMonth);
                    const curMoShort = getCalendarMonthLabel(chit.startMonth, chit.currentMonth).replace(' 20', ' ');

                    return (
                      <>
                        {life.overdueTillCurrent > cur.remaining && earlierUnpaidMonths.length > 0 && (
                          <div
                            style={{
                              background: 'var(--status-pending-bg)',
                              color: 'var(--status-pending)',
                              borderRadius: 10,
                              padding: '8px 10px',
                              fontSize: 12,
                              fontWeight: 600,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 7,
                            }}
                          >
                            <span className="num">
                              Total Due ({unpaidDueMonths.length} unpaid month{unpaidDueMonths.length > 1 ? 's' : ''}):{' '}
                              <strong>{formatINR(life.overdueTillCurrent)}</strong>
                            </span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {earlierUnpaidMonths.map((m) => {
                                const moShort = getCalendarMonthLabel(chit.startMonth, m).replace(' 20', ' ');
                                return (
                                  <button
                                    key={m}
                                    type="button"
                                    className="num"
                                    style={{
                                      padding: '4px 9px',
                                      borderRadius: 8,
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      background: 'rgba(220, 38, 38, 0.16)',
                                      color: 'var(--status-pending)',
                                      border: '1px solid rgba(220, 38, 38, 0.34)',
                                    }}
                                    onClick={() => onOpenCollect(chit.id, m)}
                                  >
                                    Pay {moShort}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {cur.remaining > 0 ? (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ flex: 1, minWidth: 110 }}
                              onClick={() => onOpenCollect(chit.id, chit.currentMonth)}
                            >
                              Pay {curMoShort}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{
                                  flex: adv.nextAdvanceMonth === null ? 1 : undefined,
                                  background: 'var(--status-paid-bg)',
                                  color: 'var(--status-paid)',
                                  fontWeight: 700,
                                  padding: '0 10px',
                                  whiteSpace: 'nowrap',
                                }}
                                title={`View ${getCalendarMonthLabel(chit.startMonth, chit.currentMonth)} payment`}
                                onClick={() => onOpenCollect(chit.id, chit.currentMonth)}
                              >
                                <Check size={14} />
                                {curMoShort} Paid
                              </button>
                              {adv.nextAdvanceMonth !== null && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ flex: 1, minWidth: 100 }}
                                  title={`Pay ${getCalendarMonthLabel(chit.startMonth, adv.nextAdvanceMonth)} (M${adv.nextAdvanceMonth}) in advance`}
                                  onClick={() => onQuickPayFull(chit.id, adv.nextAdvanceMonth!)}
                                >
                                  Pay {getCalendarMonthLabel(chit.startMonth, adv.nextAdvanceMonth).replace(' 20', ' ')}
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={chit.payoutDisbursed}
                            style={{
                              background: chit.payoutDisbursed
                                ? 'var(--status-paid-bg)'
                                : 'var(--bg-surface)',
                              color: chit.payoutDisbursed ? 'var(--status-paid)' : undefined,
                              borderColor: chit.payoutDisbursed
                                ? 'rgba(21, 115, 71, 0.28)'
                                : undefined,
                            }}
                            title={
                              chit.payoutDisbursed
                                ? 'Already paid out'
                                : chit.liftMonth
                                ? 'Mark payout disbursed'
                                : 'Record lift and payout'
                            }
                            onClick={() => openLiftModal(chit)}
                          >
                            <Award size={14} />
                            {chit.payoutDisbursed
                              ? 'Paid Out'
                              : chit.liftMonth
                              ? 'Payout'
                              : 'Lift / Pay'}
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Inline Future Payout Month Planner + Cash-Flow Signal */}
                {!chit.payoutDisbursed && chit.status === 'active' && (() => {
                  const schedYM = chit.scheduledPayoutMonth ?? '';
                  const proj = schedYM ? getMonthCashflowProjection(appData, schedYM) : null;
                  const estForSched = (() => {
                    if (!schedYM) return null;
                    const [sy, sm] = chit.startMonth.split('-').map(Number);
                    const [py, pm] = schedYM.split('-').map(Number);
                    const idx =
                      sy && sm && py && pm
                        ? Math.max(1, Math.min(chit.durationMonths, (py - sy) * 12 + (pm - sm) + 1))
                        : chit.currentMonth;
                    return { idx, amount: getMonthPayout(chit, idx) };
                  })();
                  return (
                    <div
                      style={{
                        background: proj?.isShortfall
                          ? 'var(--status-pending-bg)'
                          : 'var(--bg-subtle)',
                        border: proj?.isShortfall
                          ? '1px solid rgba(220, 38, 38, 0.32)'
                          : '1px solid var(--border-subtle)',
                        borderRadius: 12,
                        padding: '9px 11px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <Calendar
                            size={14}
                            color={
                              proj?.isShortfall
                                ? 'var(--status-pending)'
                                : 'var(--brand-primary-text)'
                            }
                            style={{ flexShrink: 0 }}
                          />
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                            {schedYM ? 'Planned Payout' : 'Plan Payout Month'}
                          </span>
                          {estForSched && (
                            <span className="helper-text num">
                              (M{estForSched.idx} • Est. {formatINR(estForSched.amount)})
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <input
                            type="month"
                            aria-label={`Plan future payout month for ${getChitDisplayName(chit)}`}
                            className="field-input"
                            style={{
                              minHeight: 30,
                              height: 30,
                              padding: '0 8px',
                              fontSize: 12,
                              width: 138,
                            }}
                            value={schedYM}
                            onChange={(e) => {
                              const nextYM = e.target.value || undefined;
                              onUpdateChit({
                                ...chit,
                                scheduledPayoutMonth: nextYM,
                              });
                              onShowToast(
                                nextYM
                                  ? `Planned payout for ${getCalendarMonthLabel(nextYM, 1)} ✓`
                                  : 'Cleared planned payout month'
                              );
                            }}
                          />
                          {schedYM && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ minHeight: 30, padding: '0 8px', fontSize: 11.5 }}
                              onClick={() => {
                                onUpdateChit({ ...chit, scheduledPayoutMonth: undefined });
                                onShowToast('Cleared planned payout month');
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {proj && (
                        <div
                          className="num"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            flexWrap: 'wrap',
                            fontSize: 11.8,
                            fontWeight: 700,
                            color: proj.isShortfall
                              ? 'var(--status-pending)'
                              : 'var(--status-paid)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {proj.isShortfall ? (
                              <>
                                <AlertCircle size={13} />
                                Paying {formatINR(proj.shortfallAmount)} more than receiving in{' '}
                                {proj.label}
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={13} />
                                {proj.label} covered (+{formatCompactINR(proj.net)} left)
                              </>
                            )}
                          </span>
                          <span style={{ fontWeight: 600, opacity: 0.88 }}>
                            In {formatCompactINR(proj.totalReceiving)} vs Out{' '}
                            {formatCompactINR(proj.totalPaying)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Clear Payout Month Summary Strip if lifted */}
                {chit.liftMonth && (
                  <div
                    className="num"
                    style={{
                      background: 'var(--brand-gold-soft)',
                      border: '1px solid rgba(184, 134, 45, 0.25)',
                      borderRadius: 11,
                      padding: '8px 11px',
                      fontSize: 12.2,
                      color: 'var(--brand-gold-ink)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong>
                          Payout Month: {getChitPayoutMonthLabel(chit)} (M{chit.liftMonth})
                        </strong>{' '}
                        • <strong>{formatINR(getMonthPayout(chit, chit.liftMonth))}</strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => openLiftModal(chit)}
                        aria-label="Edit payout details"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 9px',
                          borderRadius: 999,
                          border: '1px solid rgba(184, 134, 45, 0.45)',
                          background: 'var(--bg-surface)',
                          color: 'var(--brand-gold-ink-strong)',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Edit3 size={11.5} />
                        Edit
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.9 }}>
                      {chit.payoutDisbursed
                        ? `Paid Out${chit.payoutDate ? ` on ${chit.payoutDate}` : ''}${
                            chit.payoutMode ? ` (${chit.payoutMode})` : ''
                          }`
                        : 'Lift recorded — Payout not disbursed yet'}
                      {chit.suretyNote ? ` • ${chit.suretyNote}` : ''}
                    </div>
                  </div>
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
                      {chit.status === 'active' ? 'Mark Settled' : 'Reopen'}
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

                {isExpanded && (() => {
                  const isSelecting = multiSelectChitId === chit.id;
                  const dueMonthsList: number[] = [];
                  const unpaidMonthsList: number[] = [];
                  const paidMonthsList: number[] = [];
                  for (let m = 1; m <= chit.durationMonths; m++) {
                    const st = getChitMonthState(chit, m);
                    const hasEntries = (chit.payments[m]?.length ?? 0) > 0;
                    if (st.remaining > 0) {
                      unpaidMonthsList.push(m);
                      if (m <= chit.currentMonth) dueMonthsList.push(m);
                    }
                    if (hasEntries) {
                      paidMonthsList.push(m);
                    }
                  }

                  const selectedUnpaidMonths = isSelecting
                    ? selectedMonths.filter((m) => getChitMonthState(chit, m).remaining > 0)
                    : [];
                  const selectedPaidMonths = isSelecting
                    ? selectedMonths.filter((m) => (chit.payments[m]?.length ?? 0) > 0)
                    : [];

                  const selectedUnpaidTotal = selectedUnpaidMonths.reduce(
                    (sum, m) => sum + getChitMonthState(chit, m).remaining,
                    0
                  );
                  const selectedPaidTotal = selectedPaidMonths.reduce(
                    (sum, m) =>
                      sum + (chit.payments[m] ?? []).reduce((acc, e) => acc + e.amount, 0),
                    0
                  );

                  const toggleMonthSelection = (m: number) => {
                    setSelectedMonths((prev) =>
                      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort((a, b) => a - b)
                    );
                  };

                  return (
                    <div className="list-stack" style={{ gap: 9 }}>
                      {/* Multi-Month Bulk Mark Paid / Unpaid Controls */}
                      {!isSelecting ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ flex: 1, minHeight: 34, fontSize: 12 }}
                            onClick={() => {
                              setMultiSelectChitId(chit.id);
                              setSelectedMonths([]);
                            }}
                          >
                            <CheckCheck size={14} />
                            Select Multiple Months
                          </button>
                          {dueMonthsList.length >= 2 && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{
                                background: 'var(--status-paid-bg)',
                                color: 'var(--status-paid)',
                                fontWeight: 700,
                                minHeight: 34,
                                fontSize: 12,
                              }}
                              onClick={() => onMarkMonthsPaid(chit.id, dueMonthsList)}
                            >
                              <Check size={14} />
                              Pay All Due ({dueMonthsList.length})
                            </button>
                          )}
                        </div>
                      ) : (
                        <div
                          className="card list-stack"
                          style={{
                            background: 'var(--brand-primary-soft)',
                            borderColor: 'rgba(14, 77, 58, 0.25)',
                            padding: '10px 11px',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--brand-primary-text)' }}>
                              Tap any paid or unpaid months ({selectedMonths.length} picked)
                            </span>
                            <button
                              type="button"
                              className="helper-text"
                              style={{ fontWeight: 700, color: 'var(--ink-secondary)' }}
                              onClick={() => {
                                setMultiSelectChitId(null);
                                setSelectedMonths([]);
                              }}
                            >
                              Cancel
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {dueMonthsList.length > 0 && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ background: 'var(--bg-surface)', minHeight: 28, fontSize: 11.5, padding: '0 8px' }}
                                onClick={() => setSelectedMonths(dueMonthsList)}
                              >
                                All Due ({dueMonthsList.length})
                              </button>
                            )}
                            {unpaidMonthsList.length > 0 && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ background: 'var(--bg-surface)', minHeight: 28, fontSize: 11.5, padding: '0 8px' }}
                                onClick={() => setSelectedMonths(unpaidMonthsList)}
                              >
                                All Unpaid ({unpaidMonthsList.length})
                              </button>
                            )}
                            {paidMonthsList.length > 0 && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ background: 'var(--bg-surface)', minHeight: 28, fontSize: 11.5, padding: '0 8px' }}
                                onClick={() => setSelectedMonths(paidMonthsList)}
                              >
                                All Paid ({paidMonthsList.length})
                              </button>
                            )}
                            {selectedMonths.length > 0 && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ background: 'var(--bg-surface)', minHeight: 28, fontSize: 11.5, padding: '0 8px' }}
                                onClick={() => setSelectedMonths([])}
                              >
                                Clear
                              </button>
                            )}
                          </div>

                          {/* Mark Paid controls when unpaid months are selected (or nothing picked yet) */}
                          {(selectedUnpaidMonths.length > 0 || selectedMonths.length === 0) && (
                            <>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <select
                                  className="field-select"
                                  style={{ width: 92, minHeight: 36, padding: '4px 8px', fontSize: 12.5, background: 'var(--bg-surface)' }}
                                  value={bulkMode}
                                  onChange={(e) => setBulkMode(e.target.value as PaymentMode)}
                                  aria-label="Bulk payment mode"
                                >
                                  <option value="UPI">UPI</option>
                                  <option value="Cash">Cash</option>
                                  <option value="Bank">Bank</option>
                                </select>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ flex: 1, minHeight: 36 }}
                                  disabled={selectedUnpaidMonths.length === 0}
                                  onClick={() => {
                                    onMarkMonthsPaid(
                                      chit.id,
                                      selectedUnpaidMonths,
                                      bulkMode,
                                      bulkMode === 'Bank' ? bulkBankAccount || effectiveBanks[0] : undefined
                                    );
                                    setMultiSelectChitId(null);
                                    setSelectedMonths([]);
                                  }}
                                >
                                  <Check size={14} />
                                  Mark {selectedUnpaidMonths.length} Paid
                                  {selectedUnpaidTotal > 0 ? ` (${formatINR(selectedUnpaidTotal)})` : ''}
                                </button>
                              </div>

                              {bulkMode === 'Bank' && (
                                <BankAccountPicker
                                  bankAccounts={effectiveBanks}
                                  selected={bulkBankAccount}
                                  onSelect={setBulkBankAccount}
                                  onAddBankAccount={onAddBankAccount}
                                  label="Received in Bank Account"
                                  compact
                                />
                              )}
                            </>
                          )}

                          {/* Mark Unpaid action whenever any paid/partial months are selected */}
                          {selectedPaidMonths.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm btn-full"
                              style={{ minHeight: 36 }}
                              onClick={() => {
                                onMarkMonthsUnpaid(chit.id, selectedPaidMonths);
                                setMultiSelectChitId(null);
                                setSelectedMonths([]);
                              }}
                            >
                              <Trash2 size={14} />
                              Mark {selectedPaidMonths.length} Unpaid
                              {selectedPaidTotal > 0 ? ` (Clear ${formatINR(selectedPaidTotal)})` : ''}
                            </button>
                          )}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(5, 1fr)',
                          gap: 6,
                        }}
                      >
                        {Array.from({ length: chit.durationMonths }, (_, i) => i + 1).map((m) => {
                          const st = getChitMonthState(chit, m);
                          const mEntries = chit.payments[m] ?? [];
                          const mModes = Array.from(
                            new Set(mEntries.map((e) => formatPaymentMode(e.mode, e.bankAccount, true)))
                          ).join('+');
                          const isLift = chit.liftMonth === m;
                          const isPicked = isSelecting && selectedMonths.includes(m);
                          const isPaidTile = st.status === 'paid';
                          const bg = isPicked
                            ? isPaidTile
                              ? 'var(--status-pending)'
                              : 'var(--brand-primary)'
                            : st.status === 'paid'
                            ? 'var(--status-paid-bg)'
                            : st.status === 'partial'
                            ? 'var(--status-partial-bg)'
                            : st.status === 'pending'
                            ? 'var(--status-pending-bg)'
                            : 'var(--bg-subtle)';
                          const color = isPicked
                            ? '#ffffff'
                            : st.status === 'paid'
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
                              onClick={() => {
                                if (isSelecting) {
                                  toggleMonthSelection(m);
                                } else {
                                  onOpenCollect(chit.id, m);
                                }
                              }}
                              style={{
                                padding: '7px 4px',
                                borderRadius: 10,
                                background: bg,
                                color,
                                border: isPicked
                                  ? isPaidTile
                                    ? '1.5px solid var(--status-pending)'
                                    : '1.5px solid var(--brand-primary)'
                                  : isLift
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
                                M{m}{isPicked ? '✓' : isLift ? '★' : ''}
                              </span>
                              <span style={{ fontSize: 9, opacity: 0.85, lineHeight: 1.1 }}>
                                {getCalendarMonthLabel(chit.startMonth, m).replace(' 20', ' ')}
                              </span>
                              <span className="num" style={{ fontSize: 9.5, fontWeight: 700 }}>
                                {isPicked
                                  ? 'Pick'
                                  : st.status === 'paid'
                                  ? st.wasPaidLate
                                    ? 'Late✓'
                                    : 'Paid'
                                  : st.isLate
                                  ? 'Late'
                                  : st.status === 'partial'
                                  ? 'Part'
                                  : st.status === 'pending'
                                  ? 'Due'
                                  : '—'}
                              </span>
                              {!isPicked && mModes && (st.status === 'paid' || st.status === 'partial') && (
                                <span
                                  style={{
                                    fontSize: 8.5,
                                    fontWeight: 800,
                                    letterSpacing: '0.02em',
                                    padding: '1px 4px',
                                    borderRadius: 4,
                                    background: 'rgba(0, 0, 0, 0.1)',
                                    lineHeight: 1.15,
                                    marginTop: 1,
                                    maxWidth: '100%',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {mModes}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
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

      {/* Edit Chit Inline Modal */}
      <BottomSheet
        open={Boolean(editingChit)}
        onClose={() => setEditChitId(null)}
        title="Edit Chit Details"
      >
        {editingChit && (
          <form onSubmit={handleSaveEditChit} className="list-stack" style={{ gap: 11 }}>
            <div className="field-group">
              <label className="field-label">Label (Opt.)</label>
              <input
                className="field-input"
                value={ecLabel}
                onChange={(e) => setEcLabel(e.target.value)}
                placeholder="e.g., 2nd Chit"
              />
            </div>
            {(() => {
              const parseIntClean = (s: string) => {
                const n = Number(s.replace(/,/g, '').trim());
                return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
              };
              const curValNum = parseIntClean(ecValue);
              const curDurNum = Math.max(2, Math.min(60, parseIntClean(ecDuration) || 20));
              const isFixedNow = curDurNum === 25;
              const lakhOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
              const matchedLakh = lakhOptions.find((l) => l * 100000 === curValNum);

              const applyValueAndRecalc = (val: number, dur = curDurNum) => {
                // Fixed (25 months) only exists for ₹3 Lakhs; any other amount uses Regular (20 months)
                const effectiveDur = dur === 25 && val !== 300000 ? 20 : dur;
                const fixed = effectiveDur === 25 && val === 300000;
                setEcValue(val > 0 ? String(val) : '');
                if (effectiveDur !== curDurNum) {
                  setEcDuration(String(effectiveDur));
                }
                if (val > 0) {
                  const nextBase = fixed ? 15750 : Math.round(val / effectiveDur);
                  const nextExtra = fixed ? 0 : Math.round(val * 0.01);
                  setEcBase(String(nextBase));
                  setEcExtra(String(nextExtra));
                  setEcM1Payout(String(Math.round(val * 0.95)));
                  setEcIncrement(String(Math.round(val * 0.01)));
                }
              };

              const applyFixedThreeLakh = () => {
                setEcValue('300000');
                setEcDuration('25');
                setEcBase('15750');
                setEcExtra('0');
                setEcM1Payout('285000');
                setEcIncrement('3000');
              };

              return (
                <>
                  {/* Quick 1L - 15L Dropdown + "+ ₹50k" button */}
                  <div className="field-group">
                    <label className="field-label" htmlFor="ec-lakh-select">
                      Quick Chit Value (1–15 Lakhs)
                    </label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <select
                        id="ec-lakh-select"
                        className="field-select num"
                        style={{ flex: 1 }}
                        value={matchedLakh ? String(matchedLakh * 100000) : 'custom'}
                        onChange={(e) => {
                          if (e.target.value === 'custom') return;
                          applyValueAndRecalc(Number(e.target.value));
                        }}
                      >
                        {lakhOptions.map((l) => (
                          <option key={l} value={String(l * 100000)}>
                            ₹{l} Lakh{l > 1 ? 's' : ''} ({formatINR(l * 100000)})
                          </option>
                        ))}
                        <option value="custom">
                          {matchedLakh ? 'Custom Value' : `Custom (${formatINR(curValNum)})`}
                        </option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ minHeight: 42, padding: '0 12px', whiteSpace: 'nowrap', fontWeight: 700 }}
                        onClick={() => applyValueAndRecalc(curValNum + 50000)}
                      >
                        + ₹50k
                      </button>
                    </div>
                  </div>

                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label" htmlFor="ec-val">Chit Value (₹)</label>
                      <input
                        id="ec-val"
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecValue}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9,]/g, '');
                          setEcValue(raw);
                          const val = parseIntClean(raw);
                          if (val >= 1000) {
                            const nextDur = isFixedNow && val !== 300000 ? 20 : curDurNum;
                            const nextFixed = nextDur === 25 && val === 300000;
                            if (nextDur !== curDurNum) setEcDuration(String(nextDur));
                            setEcBase(String(nextFixed ? 15750 : Math.round(val / nextDur)));
                            setEcExtra(String(nextFixed ? 0 : Math.round(val * 0.01)));
                            setEcM1Payout(String(Math.round(val * 0.95)));
                            setEcIncrement(String(Math.round(val * 0.01)));
                          }
                        }}
                        placeholder="e.g. 1500000"
                        required
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="ec-dur">Total Months</label>
                      <input
                        id="ec-dur"
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecDuration}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setEcDuration(raw);
                          const d = Number(raw);
                          if (d === 25) {
                            applyFixedThreeLakh();
                          } else if (d >= 2 && d <= 60 && curValNum > 0) {
                            applyValueAndRecalc(curValNum, d);
                          }
                        }}
                        required
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {['20', '25'].map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`btn btn-sm ${ecDuration === m ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                          onClick={() => {
                            if (m === '25') {
                              applyFixedThreeLakh();
                            } else {
                              setEcDuration('20');
                              if (curValNum > 0) {
                                setEcBase(String(Math.round(curValNum / 20)));
                                setEcExtra(String(Math.round(curValNum * 0.01)));
                              }
                            }
                          }}
                        >
                          {m === '25' ? '₹3L Fixed (25 Mos)' : '20 Mos (Regular)'}
                        </button>
                      ))}
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.2, fontWeight: 600, color: 'var(--brand-primary-text)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={isFixedNow}
                        onChange={(e) => {
                          if (e.target.checked) {
                            applyFixedThreeLakh();
                          } else {
                            setEcDuration('20');
                            const val = curValNum || editingChit.chitValue;
                            setEcBase(String(Math.round(val / 20)));
                            setEcExtra(String(Math.round(val * 0.01)));
                          }
                        }}
                        style={{ width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
                      />
                      ₹3L Fixed (25 Mos)
                    </label>
                  </div>
                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label">
                        {isFixedNow ? 'Fixed Monthly (₹)' : 'Base Monthly (₹)'}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecBase}
                        onChange={(e) => setEcBase(e.target.value.replace(/[^0-9,]/g, ''))}
                        required
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Extra After Lift (₹)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecExtra}
                        onChange={(e) => setEcExtra(e.target.value.replace(/[^0-9,]/g, ''))}
                        required
                      />
                    </div>
                  </div>
                  {!isFixedNow && (
                    <p className="helper-text num" style={{ color: 'var(--brand-primary-text)', fontWeight: 600, marginTop: -4 }}>
                      Before Lift: <strong>{formatINR(parseIntClean(ecBase))}/mo</strong> • After Lift:{' '}
                      <strong>{formatINR(parseIntClean(ecBase) + parseIntClean(ecExtra))}/mo</strong>
                    </p>
                  )}
                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label">Start Month</label>
                      <input
                        type="month"
                        className="field-input"
                        value={ecStartMonth}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setEcStartMonth(nextStart);
                          if (/^\d{4}-\d{2}$/.test(nextStart)) {
                            setEcCurrentMonth(String(getRealtimeCurrentMonth(nextStart, curDurNum)));
                          }
                        }}
                        required
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">
                        Current Month
                        {/^\d{4}-\d{2}$/.test(ecStartMonth)
                          ? ` • ${getCalendarMonthLabel(
                              ecStartMonth,
                              Math.max(1, Math.min(curDurNum, parseIntClean(ecCurrentMonth) || 1))
                            )}`
                          : ` (1–${curDurNum})`}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecCurrentMonth}
                        onChange={(e) => setEcCurrentMonth(e.target.value.replace(/[^0-9]/g, ''))}
                        required
                      />
                    </div>
                  </div>
                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label">Month 1 Payout (₹)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecM1Payout}
                        onChange={(e) => setEcM1Payout(e.target.value.replace(/[^0-9,]/g, ''))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Step / Month (₹)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={ecIncrement}
                        onChange={(e) => setEcIncrement(e.target.value.replace(/[^0-9,]/g, ''))}
                      />
                    </div>
                  </div>
                </>
              );
            })()}
            <div className="field-group">
              <label className="field-label">Scheduled Payout Month (Optional)</label>
              <input
                type="month"
                className="field-input"
                value={ecScheduledPayout}
                onChange={(e) => setEcScheduledPayout(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Notes</label>
              <input
                className="field-input"
                value={ecNotes}
                onChange={(e) => setEcNotes(e.target.value)}
                placeholder="Any notes"
              />
            </div>

            {/* Increase Number of Chits (Add Identical Copies) */}
            <div
              className="card"
              style={{
                padding: '11px 12px',
                background: ecExtraCopies > 0 ? 'var(--brand-primary-soft)' : 'var(--bg-subtle)',
                borderColor: ecExtraCopies > 0 ? 'rgba(14, 77, 58, 0.28)' : 'var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <p className="row-title" style={{ fontSize: 13.5 }}>
                    Number of Chits
                  </p>
                  <p className="row-meta" style={{ fontSize: 11.5 }}>
                    {ecExtraCopies === 0
                      ? 'Tap + to add more chits with these same terms'
                      : `Keeping this chit + adding ${ecExtraCopies} more (${1 + ecExtraCopies} total)`}
                  </p>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ width: 32, height: 32, padding: 0, fontSize: 16, fontWeight: 700 }}
                    disabled={ecExtraCopies <= 0}
                    aria-label="Decrease chits count"
                    onClick={() => setEcExtraCopies((n) => Math.max(0, n - 1))}
                  >
                    −
                  </button>
                  <span
                    className="num"
                    style={{
                      minWidth: 22,
                      textAlign: 'center',
                      fontWeight: 800,
                      fontSize: 15,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    {1 + ecExtraCopies}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: 32, height: 32, padding: 0, fontSize: 16, fontWeight: 700 }}
                    disabled={ecExtraCopies >= 9}
                    aria-label="Increase chits count"
                    onClick={() => setEcExtraCopies((n) => Math.min(9, n + 1))}
                  >
                    +
                  </button>
                </div>
              </div>

              {ecExtraCopies > 0 && Number(ecCurrentMonth) > 1 && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: 12.2,
                    fontWeight: 600,
                    color: 'var(--brand-primary-text)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={ecCopyPriorPaid}
                    onChange={(e) => setEcCopyPriorPaid(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
                  />
                  Mark prior months (M1–M{Number(ecCurrentMonth) - 1}) paid on new chit
                  {ecExtraCopies > 1 ? 's' : ''}
                </label>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-full">
              <Check size={16} />
              {ecExtraCopies > 0
                ? `Save & Add ${ecExtraCopies} More Chit${ecExtraCopies > 1 ? 's' : ''}`
                : 'Save Chit Changes'}
            </button>
          </form>
        )}
      </BottomSheet>

      {/* Lift & Payout Settlement Calculator Modal */}
      <BottomSheet
        open={Boolean(liftChit)}
        onClose={() => setLiftChitId(null)}
        title={liftChit?.liftMonth ? 'Edit Payout Details' : 'Lift & Payout Settlement'}
      >
        {liftChit && (
          <form onSubmit={handleSaveLift} className="list-stack" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="lift-m">Lifted in Which Month?</label>
              <select
                id="lift-m"
                className="field-select"
                value={liftMonthVal}
                onChange={(e) => {
                  const val = e.target.value;
                  setLiftMonthVal(val);
                  if (val) {
                    const mNum = Number(val);
                    setGrossPayoutStr(String(getMonthPayout(liftChit, mNum)));
                    const calYM = getCalendarYearMonth(liftChit.startMonth, mNum);
                    setPayoutMonth(calYM);
                    const dayPart = payoutDate.slice(8, 10) || '15';
                    setPayoutDate(`${calYM}-${dayPart}`);
                  }
                }}
              >
                <option value="">— Not Lifted Yet —</option>
                {Array.from({ length: liftChit.durationMonths }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Month {m} ({getCalendarMonthLabel(liftChit.startMonth, m)}) — Chart{' '}
                    {formatINR(getMonthPayout(liftChit, m))}
                  </option>
                ))}
              </select>
            </div>

            {liftMonthVal && (
              <>
                {/* Payout Settlement Calculator Box */}
                <div
                  className="card list-stack"
                  style={{
                    background: 'var(--brand-primary-soft)',
                    borderColor: 'rgba(14, 77, 58, 0.2)',
                    gap: 10,
                  }}
                >
                  <p className="row-title" style={{ fontSize: 14, color: 'var(--brand-primary-text)' }}>
                    <Calculator size={15} /> Net Payout Settlement Calculator
                  </p>

                  <div className="field-row-2">
                    <div className="field-group">
                      <label className="field-label">Gross Payout (₹)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={grossPayoutStr}
                        onChange={(e) => setGrossPayoutStr(e.target.value.replace(/[^0-9,]/g, ''))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Extra Deduction (₹)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input num"
                        value={extraDeductionStr}
                        onChange={(e) => setExtraDeductionStr(e.target.value.replace(/[^0-9,]/g, ''))}
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {totals.totalDue > 0 && (
                    <div className="list-stack" style={{ gap: 6 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={deductPendingDues}
                          onChange={(e) => setDeductPendingDues(e.target.checked)}
                          style={{ width: 17, height: 17, accentColor: 'var(--brand-primary)' }}
                        />
                        <span>
                          Deduct {member.name}&apos;s pending chit dues (
                          <strong className="num">{formatINR(totals.totalDue)}</strong>)
                        </span>
                      </label>
                      {deductPendingDues && payoutDisbursed && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, paddingLeft: 24, cursor: 'pointer', color: 'var(--ink-secondary)' }}>
                          <input
                            type="checkbox"
                            checked={markDeductedPaid}
                            onChange={(e) => setMarkDeductedPaid(e.target.checked)}
                            style={{ width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
                          />
                          <span>Automatically mark those pending dues as Paid</span>
                        </label>
                      )}
                    </div>
                  )}

                  <div
                    style={{
                      background: 'var(--bg-surface)',
                      borderRadius: 11,
                      padding: '10px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                      Net Cash to Hand Over
                    </span>
                    <span
                      className="num"
                      style={{ fontSize: 19, fontWeight: 800, color: 'var(--brand-primary-text)' }}
                    >
                      {formatINR(netHandoverAmount)}
                    </span>
                  </div>
                </div>

                {(() => {
                  const targetYM =
                    payoutMonth ||
                    getCalendarYearMonth(liftChit.startMonth, Number(liftMonthVal) || liftChit.currentMonth);
                  const proj = getMonthCashflowProjection(appData, targetYM, {
                    excludeChitIds: [liftChit.id],
                    additionalPayout: grossPayoutNum,
                  });
                  return (
                    <div
                      className="num"
                      style={{
                        background: proj.isShortfall
                          ? 'var(--status-pending-bg)'
                          : 'var(--status-paid-bg)',
                        border: proj.isShortfall
                          ? '1px solid rgba(220, 38, 38, 0.32)'
                          : '1px solid rgba(21, 115, 71, 0.25)',
                        borderRadius: 11,
                        padding: '9px 11px',
                        fontSize: 12.2,
                        color: proj.isShortfall
                          ? 'var(--status-pending)'
                          : 'var(--status-paid)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                        {proj.isShortfall ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
                        {proj.isShortfall
                          ? `${proj.label}: Paying ${formatINR(proj.shortfallAmount)} more than receiving`
                          : `${proj.label}: Covered (+${formatINR(proj.net)} surplus)`}
                      </div>
                      <div style={{ fontSize: 11.5, opacity: 0.9 }}>
                        Receiving {formatINR(proj.totalReceiving)} vs Paying {formatINR(proj.totalPaying)}
                      </div>
                    </div>
                  );
                })()}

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
                  Mark Paid Out ({formatINR(netHandoverAmount)})
                </label>

                {payoutDisbursed && (
                  <div className="list-stack" style={{ gap: 10 }}>
                    <div className="field-row-2">
                      <div className="field-group">
                        <label className="field-label">Payout Month</label>
                        <input
                          type="month"
                          className="field-input"
                          value={payoutMonth}
                          onChange={(e) => {
                            const ym = e.target.value;
                            setPayoutMonth(ym);
                            if (ym) {
                              const dayPart = payoutDate.slice(8, 10) || '15';
                              setPayoutDate(`${ym}-${dayPart}`);
                            }
                          }}
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label">Exact Paid Date</label>
                        <input
                          type="date"
                          className="field-input"
                          value={payoutDate}
                          onChange={(e) => {
                            const d = e.target.value;
                            setPayoutDate(d);
                            if (d.length >= 7) setPayoutMonth(d.slice(0, 7));
                          }}
                        />
                      </div>
                    </div>
                    <div className="field-group">
                      <label className="field-label">Payout Mode</label>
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
                    {payoutMode === 'Bank' && (
                      <BankAccountPicker
                        bankAccounts={effectiveBanks}
                        selected={payoutBankAccount}
                        onSelect={setPayoutBankAccount}
                        onAddBankAccount={onAddBankAccount}
                        label="Bank Account"
                      />
                    )}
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
                Save Payout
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
                      payoutAmount: netHandoverAmount,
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

            {liftChit.liftMonth != null && (
              <button
                type="button"
                className="btn btn-outline btn-sm btn-full"
                style={{ color: 'var(--status-pending)', borderColor: 'rgba(220, 38, 38, 0.3)' }}
                onClick={() => {
                  if (
                    window.confirm(
                      `Remove recorded payout for ${getChitDisplayName(liftChit)} and mark as Not Lifted?`
                    )
                  ) {
                    onUpdateChit({
                      ...liftChit,
                      liftMonth: null,
                      payoutDisbursed: false,
                      payoutDate: undefined,
                      payoutMode: undefined,
                      suretyNote: undefined,
                    });
                    onShowToast('Cleared payout status');
                    setLiftChitId(null);
                  }
                }}
              >
                <Trash2 size={14} />
                Clear / Undo Payout
              </button>
            )}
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
