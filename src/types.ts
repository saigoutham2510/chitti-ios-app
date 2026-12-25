export type PaymentMode = 'UPI' | 'Cash' | 'Bank';

export const DEFAULT_BANK_ACCOUNTS: string[] = [
  'Axis',
  'ICICI',
  'SBI',
  'SBI Joint Account',
  'IDBI Dolly',
];

export interface PaymentEntry {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  mode: PaymentMode;
  bankAccount?: string; // When mode === 'Bank', e.g. 'Axis', 'ICICI', 'SBI', etc.
  note?: string;
}

/** A single chit belonging directly to a person (no batch required) */
export interface PersonChit {
  id: string;
  memberId: string;
  ledgerNo?: string; // Notebook entry number e.g. "#26"
  label?: string; // Optional note/tag e.g. "2nd Chit"
  presetKey: '1L' | '2L' | '5L' | '10L' | 'custom';
  chitValue: number;
  durationMonths: number;
  baseInstallment: number; // Paid every month up to and including liftMonth
  postLiftExtra: number; // Added starting from (liftMonth + 1) through durationMonths
  month1Payout: number;
  monthlyIncrement: number;
  customPayouts?: Record<number, number>;
  startMonth: string; // YYYY-MM
  dueDay: number; // 1..28
  currentMonth: number; // 1..durationMonths
  liftMonth: number | null;
  payoutDisbursed: boolean;
  payoutDate?: string;
  payoutMode?: PaymentMode;
  payoutBankAccount?: string;
  scheduledPayoutMonth?: string; // Optional planned payout month e.g. "2026-09"
  suretyNote?: string;
  status: 'active' | 'completed';
  /** Payments keyed by month number (1..durationMonths) */
  payments: Record<number, PaymentEntry[]>;
  notes?: string;
  createdAt: string;
}

export interface MemberPendingInterest {
  mode: 'pct' | 'flat';
  value: number; // % per month (e.g. 3) or flat ₹ amount
  tillMonth?: string; // Optional fixed YYYY-MM; omitted means auto current month
  updatedAt: string; // ISO timestamp
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  referredBy?: string;
  notes?: string;
  pendingInterest?: MemberPendingInterest;
  createdAt: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface AppSettings {
  organizerName: string;
  organizerPhone: string;
  organizerUpi: string;
  passcodeEnabled: boolean;
  passcode: string; // 4-digit PIN (local device lock)
  biometricEnabled?: boolean; // Face ID / Touch ID unlock via WebAuthn
  defaultPaymentMode?: PaymentMode; // Default mode for 1-tap quick-pay shortcuts ('UPI' | 'Cash' | 'Bank')
  bankAccounts?: string[]; // Saved receiving/paying bank accounts when mode === 'Bank'
  themeMode?: ThemeMode; // 'system' (default) | 'light' | 'dark'
  gistToken?: string;
  gistId?: string;
  lastSyncedAt?: string;
  lastBackupAt?: string;
}

export type InterestRateUnit = 'monthly' | 'yearly';
export type InterestCalcType = 'simple' | 'compound';

export interface LoanPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  kind: 'interest' | 'principal' | 'topup';
  mode: PaymentMode;
  bankAccount?: string;
  note?: string;
  cycleMonth?: number; // 1-based monthly interest cycle number (M1, M2, ...)
}

export interface MoneyLoan {
  id: string;
  borrowerName: string;
  borrowerPhone: string;
  memberId?: string;
  principal: number;
  ratePercent: number;
  rateUnit: InterestRateUnit;
  calcType: InterestCalcType;
  startDate: string; // YYYY-MM-DD
  dueDate?: string;
  status: 'active' | 'closed';
  suretyNote?: string;
  notes?: string;
  payments: LoanPayment[];
  createdAt: string;
}

export interface ManualPayout {
  id: string;
  memberId?: string;
  personName: string;
  chitId?: string;
  chitLabel?: string;
  amount: number;
  payoutMonth: string; // YYYY-MM
  payoutDate: string; // YYYY-MM-DD
  mode: PaymentMode;
  bankAccount?: string;
  status?: 'pending' | 'paid'; // 'pending' = Need to Pay, 'paid' = Paid (default)
  note?: string;
  createdAt: string;
}

export interface AppData {
  version: number;
  isSampleData?: boolean;
  members: Member[];
  chits: PersonChit[];
  loans: MoneyLoan[];
  extraPayouts?: ManualPayout[];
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
