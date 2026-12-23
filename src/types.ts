export type PaymentMode = 'UPI' | 'Cash' | 'Bank';

export interface PaymentEntry {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  mode: PaymentMode;
  note?: string;
}

export interface ChitSlot {
  id: string;
  slotNumber: number; // 1..durationMonths
  memberId: string;
  liftMonth: number | null; // 1..durationMonths if lifted
  payoutDisbursed: boolean;
  payoutDate?: string;
  payoutMode?: PaymentMode;
  suretyNote?: string; // e.g., PDC cheque #, pro-note, guarantor
}

export interface ChitGroup {
  id: string;
  name: string;
  presetKey: '1L' | '2L' | '5L' | '10L' | 'custom';
  chitValue: number;
  durationMonths: number;
  baseInstallment: number; // Paid every month up to and including liftMonth
  postLiftExtra: number; // Added starting from (liftMonth + 1) through durationMonths
  month1Payout: number;
  monthlyIncrement: number;
  customPayouts?: Record<number, number>; // Optional month-specific overrides
  startMonth: string; // YYYY-MM
  dueDay: number; // 1..28
  currentMonth: number; // 1..durationMonths
  status: 'active' | 'completed';
  slots: ChitSlot[];
  /** Key format: `${slotId}:${month}` */
  payments: Record<string, PaymentEntry[]>;
  notes?: string;
  createdAt: string;
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  upiId?: string;
  referredBy?: string;
  notes?: string;
  createdAt: string;
}

export interface AppSettings {
  organizerName: string;
  organizerPhone: string;
  organizerUpi: string;
  passcodeEnabled: boolean;
  passcode: string; // 4-digit PIN (local device lock)
  gistToken?: string;
  gistId?: string;
  lastSyncedAt?: string;
}

export type InterestRateUnit = 'monthly' | 'yearly';
export type InterestCalcType = 'simple' | 'compound';

export interface LoanPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  kind: 'interest' | 'principal';
  mode: PaymentMode;
  note?: string;
}

export interface MoneyLoan {
  id: string;
  borrowerName: string;
  borrowerPhone: string;
  memberId?: string; // Optional link to an existing Chitti member for cross-exposure tracking
  principal: number;
  ratePercent: number; // e.g., 2 means 2% per month ("₹2 interest") when rateUnit='monthly'
  rateUnit: InterestRateUnit;
  calcType: InterestCalcType;
  startDate: string; // YYYY-MM-DD
  dueDate?: string; // Optional expected return date
  status: 'active' | 'closed';
  suretyNote?: string;
  notes?: string;
  payments: LoanPayment[];
  createdAt: string;
}

export interface AppData {
  version: number;
  isSampleData?: boolean;
  members: Member[];
  groups: ChitGroup[];
  loans: MoneyLoan[];
  settings: AppSettings;
}

export interface PresetPlan {
  key: '1L' | '2L' | '5L' | '10L';
  label: string;
  shortLabel: string;
  chitValue: number;
  durationMonths: number;
  baseInstallment: number;
  postLiftExtra: number;
  month1Payout: number;
  monthlyIncrement: number;
}

/** Compact read-only payload shared with a specific member via URL hash */
export interface MemberSnapshot {
  v: number;
  generatedAt: string;
  organizerName: string;
  organizerPhone: string;
  organizerUpi: string;
  member: {
    id: string;
    name: string;
    phone: string;
  };
  entries: Array<{
    groupId: string;
    groupName: string;
    chitValue: number;
    durationMonths: number;
    baseInstallment: number;
    postLiftExtra: number;
    month1Payout: number;
    monthlyIncrement: number;
    customPayouts?: Record<number, number>;
    startMonth: string;
    dueDay: number;
    currentMonth: number;
    slotNumber: number;
    liftMonth: number | null;
    payoutDisbursed: boolean;
    payoutDate?: string;
    paymentsByMonth: Record<number, PaymentEntry[]>;
  }>;
}
