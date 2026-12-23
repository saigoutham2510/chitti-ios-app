import type { AppData, ChitGroup, ChitSlot, Member, MoneyLoan, PaymentEntry } from '../types';
import { getCalendarMonthLabel, getMonthPayout, getSlotDueForMonth, getSlotPaidForMonth, paymentKey } from './chitMath';

const STORAGE_KEY = 'chitti_ios_app_data_v1';

export function createEmptyData(): AppData {
  return {
    version: 1,
    isSampleData: false,
    members: [],
    groups: [],
    loans: [],
    settings: {
      organizerName: 'My Chitti',
      organizerPhone: '',
      organizerUpi: '',
      passcodeEnabled: false,
      passcode: '1234',
    },
  };
}

export function createSampleData(): AppData {
  const now = new Date().toISOString();
  const members: Member[] = [
    { id: 'm_1', name: 'Ramesh Reddy', phone: '9848011223', upiId: 'ramesh@upi', createdAt: now },
    { id: 'm_2', name: 'Lakshmi Devi', phone: '9848022334', createdAt: now },
    { id: 'm_3', name: 'Suresh Babu', phone: '9848033445', notes: 'Holds 2 slots in ₹1L Batch A', createdAt: now },
    { id: 'm_4', name: 'Padma Rao', phone: '9848044556', createdAt: now },
    { id: 'm_5', name: 'Kiran Kumar', phone: '9848055667', createdAt: now },
    { id: 'm_6', name: 'Venkat Naidu', phone: '9848066778', createdAt: now },
    { id: 'm_7', name: 'Swathi Sharma', phone: '9848077889', createdAt: now },
    { id: 'm_8', name: 'Mahesh Goud', phone: '9848088990', createdAt: now },
    { id: 'm_9', name: 'Anitha Chowdary', phone: '9848099001', createdAt: now },
    { id: 'm_10', name: 'Prasad Varma', phone: '9849012345', createdAt: now },
  ];

  // Build 1L group (10 active members holding 20 slots — demonstrates multi-slot members!)
  const slots1L: ChitSlot[] = [];
  for (let i = 1; i <= 20; i++) {
    const memberId = members[(i - 1) % members.length].id;
    let liftMonth: number | null = null;
    let payoutDisbursed = false;
    let payoutDate: string | undefined;
    let payoutMode: 'UPI' | 'Bank' | 'Cash' | undefined;
    let suretyNote: string | undefined;

    if (i === 1) {
      liftMonth = 1;
      payoutDisbursed = true;
      payoutDate = '2026-08-12';
      payoutMode = 'Bank';
      suretyNote = 'Signed PDC #44102 + Pro-note';
    } else if (i === 2) {
      liftMonth = 2;
      payoutDisbursed = true;
      payoutDate = '2026-09-11';
      payoutMode = 'UPI';
      suretyNote = 'Guarantor: Ramesh Reddy';
    } else if (i === 3) {
      liftMonth = 3;
      payoutDisbursed = true;
      payoutDate = '2026-10-12';
      payoutMode = 'Bank';
      suretyNote = 'Signed blank cheque (SBI)';
    } else if (i === 4) {
      liftMonth = 4;
      payoutDisbursed = true;
      payoutDate = '2026-11-11';
      payoutMode = 'Cash';
      suretyNote = 'Pro-note collected';
    }

    slots1L.push({
      id: `s1_${i}`,
      slotNumber: i,
      memberId,
      liftMonth,
      payoutDisbursed,
      payoutDate,
      payoutMode,
      suretyNote,
    });
  }

  const payments1L: Record<string, PaymentEntry[]> = {};
  const modes: Array<'UPI' | 'Cash' | 'Bank'> = ['UPI', 'Cash', 'Bank'];

  // Months 1..4 fully paid except 1 small carry-over on Slot #8 in Month 4
  for (let m = 1; m <= 4; m++) {
    for (const slot of slots1L) {
      const due = slot.liftMonth != null && m > slot.liftMonth ? 6000 : 5000;
      if (m === 4 && slot.slotNumber === 8) {
        payments1L[paymentKey(slot.id, m)] = [
          {
            id: `p_${slot.id}_${m}_1`,
            amount: 3000,
            date: `2026-11-08`,
            mode: 'UPI',
            note: 'Will pay balance ₹2,000 next week',
          },
        ];
      } else {
        payments1L[paymentKey(slot.id, m)] = [
          {
            id: `p_${slot.id}_${m}_1`,
            amount: due,
            date: `2026-${String(7 + m).padStart(2, '0')}-0${(slot.slotNumber % 8) + 1}`,
            mode: modes[slot.slotNumber % 3],
          },
        ];
      }
    }
  }

  // Month 5 (currentMonth): 14 paid, 2 partial, 4 pending
  for (const slot of slots1L) {
    const due = slot.liftMonth != null && 5 > slot.liftMonth ? 6000 : 5000;
    if (slot.slotNumber <= 14) {
      payments1L[paymentKey(slot.id, 5)] = [
        {
          id: `p_${slot.id}_5_1`,
          amount: due,
          date: '2026-12-06',
          mode: modes[slot.slotNumber % 3],
        },
      ];
    } else if (slot.slotNumber === 15 || slot.slotNumber === 16) {
      payments1L[paymentKey(slot.id, 5)] = [
        {
          id: `p_${slot.id}_5_1`,
          amount: 2500,
          date: '2026-12-09',
          mode: 'UPI',
          note: 'First installment half',
        },
      ];
    }
  }

  const group1L: ChitGroup = {
    id: 'g_1l_a',
    name: '₹1L Chit — Batch A',
    presetKey: '1L',
    chitValue: 100000,
    durationMonths: 20,
    baseInstallment: 5000,
    postLiftExtra: 1000,
    month1Payout: 95000,
    monthlyIncrement: 1000,
    startMonth: '2026-08',
    dueDay: 10,
    currentMonth: 5,
    status: 'active',
    slots: slots1L,
    payments: payments1L,
    notes: 'Monthly collection by 10th; payout on 12th.',
    createdAt: now,
  };

  // Second group: ₹5L Chit — Gold Batch (Month 2 active)
  const slots5L: ChitSlot[] = [];
  for (let i = 1; i <= 20; i++) {
    slots5L.push({
      id: `s5_${i}`,
      slotNumber: i,
      memberId: members[(i + 2) % members.length].id,
      liftMonth: i === 1 ? 1 : null,
      payoutDisbursed: i === 1,
      payoutDate: i === 1 ? '2026-11-14' : undefined,
      payoutMode: i === 1 ? 'Bank' : undefined,
      suretyNote: i === 1 ? 'HDFC PDC + Property copy' : undefined,
    });
  }

  const payments5L: Record<string, PaymentEntry[]> = {};
  for (const slot of slots5L) {
    payments5L[paymentKey(slot.id, 1)] = [
      { id: `p5_${slot.id}_1`, amount: 25000, date: '2026-11-08', mode: 'Bank' },
    ];
    if (slot.slotNumber <= 17) {
      const due2 = slot.liftMonth === 1 ? 30000 : 25000;
      payments5L[paymentKey(slot.id, 2)] = [
        { id: `p5_${slot.id}_2`, amount: due2, date: '2026-12-08', mode: slot.slotNumber % 2 === 0 ? 'UPI' : 'Bank' },
      ];
    }
  }

  const group5L: ChitGroup = {
    id: 'g_5l_gold',
    name: '₹5L Chit — Gold Batch',
    presetKey: '5L',
    chitValue: 500000,
    durationMonths: 20,
    baseInstallment: 25000,
    postLiftExtra: 5000,
    month1Payout: 475000,
    monthlyIncrement: 5000,
    startMonth: '2026-11',
    dueDay: 10,
    currentMonth: 2,
    status: 'active',
    slots: slots5L,
    payments: payments5L,
    notes: 'High-value trusted circle batch.',
    createdAt: now,
  };

  const loans: MoneyLoan[] = [
    {
      id: 'loan_1',
      borrowerName: 'Suresh Babu',
      borrowerPhone: '9848033445',
      memberId: 'm_3',
      principal: 100000,
      ratePercent: 2,
      rateUnit: 'monthly',
      calcType: 'simple',
      startDate: '2026-08-23',
      dueDate: '2027-02-23',
      status: 'active',
      suretyNote: 'Pro-note signed (₹1L @ ₹2 interest)',
      notes: 'Also holds chit slots in ₹1L & ₹5L batches',
      payments: [
        { id: 'lp_1', amount: 2000, date: '2026-09-23', kind: 'interest', mode: 'UPI', note: 'Month 1 interest' },
        { id: 'lp_2', amount: 2000, date: '2026-10-23', kind: 'interest', mode: 'UPI', note: 'Month 2 interest' },
        { id: 'lp_3', amount: 2000, date: '2026-11-23', kind: 'interest', mode: 'Cash', note: 'Month 3 interest' },
      ],
      createdAt: now,
    },
    {
      id: 'loan_2',
      borrowerName: 'Nagaraju Garu',
      borrowerPhone: '9849123456',
      principal: 250000,
      ratePercent: 1.5,
      rateUnit: 'monthly',
      calcType: 'simple',
      startDate: '2026-09-23',
      status: 'active',
      suretyNote: 'Signed cheque + witness',
      payments: [
        { id: 'lp_4', amount: 50000, date: '2026-11-23', kind: 'principal', mode: 'Bank', note: 'Part principal returned' },
        { id: 'lp_5', amount: 7500, date: '2026-11-23', kind: 'interest', mode: 'UPI', note: '2 months interest cleared' },
      ],
      createdAt: now,
    },
  ];

  return {
    version: 1,
    isSampleData: true,
    members,
    groups: [group1L, group5L],
    loans,
    settings: {
      organizerName: 'Chitti',
      organizerPhone: '',
      organizerUpi: '',
      passcodeEnabled: false,
      passcode: '1234',
    },
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const sample = createSampleData();
      saveAppData(sample);
      return sample;
    }
    const parsed = JSON.parse(raw) as AppData;
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.groups)) {
      return createSampleData();
    }
    const cleanName =
      parsed.settings?.organizerName === 'Goutham Chits'
        ? 'Chitti'
        : parsed.settings?.organizerName || 'Chitti';
    return {
      ...parsed,
      loans: Array.isArray(parsed.loans) ? parsed.loans : [],
      settings: {
        ...parsed.settings,
        organizerName: cleanName,
        organizerUpi: '',
      },
    };
  } catch {
    return createSampleData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed saving app data:', err);
  }
}

export function exportJsonBackup(data: AppData): void {
  // Strip gistToken from exported backup file for security
  const safeCopy: AppData = {
    ...data,
    settings: { ...data.settings, gistToken: undefined },
  };
  const blob = new Blob([JSON.stringify(safeCopy, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `chitti-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportGroupCsv(group: ChitGroup, members: Member[]): void {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const headers = [
    'Slot #',
    'Member Name',
    'Phone',
    'Lift Month',
    'Payout Disbursed',
    ...Array.from({ length: group.durationMonths }, (_, i) => `M${i + 1} (${getCalendarMonthLabel(group.startMonth, i + 1)})`),
    'Total Paid',
  ];

  const rows = group.slots.map((slot) => {
    const m = memberMap.get(slot.memberId);
    let totalPaid = 0;
    const monthCells = Array.from({ length: group.durationMonths }, (_, idx) => {
      const month = idx + 1;
      const paid = getSlotPaidForMonth(group, slot.id, month);
      const due = getSlotDueForMonth(group, slot.liftMonth, month);
      totalPaid += paid;
      return `${paid}/${due}`;
    });
    return [
      slot.slotNumber,
      `"${(m?.name ?? 'Unknown').replace(/"/g, '""')}"`,
      m?.phone ?? '',
      slot.liftMonth ?? '-',
      slot.liftMonth ? (slot.payoutDisbursed ? `Yes (${getMonthPayout(group, slot.liftMonth)})` : 'Pending') : '-',
      ...monthCells,
      totalPaid,
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${group.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-ledger.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Optional Private GitHub Gist Cloud Sync (syncs across iPhone/iPad/Mac) */
export async function pushDataToGist(
  data: AppData,
  token: string,
  existingGistId?: string
): Promise<{ gistId: string; syncedAt: string }> {
  const safePayload: AppData = {
    ...data,
    settings: { ...data.settings, gistToken: undefined },
  };
  const body = {
    description: 'Chitti Personal Chit Manager — Private Cloud Backup',
    public: false,
    files: {
      'chitti-backup.json': {
        content: JSON.stringify(safePayload, null, 2),
      },
    },
  };

  const url = existingGistId
    ? `https://api.github.com/gists/${existingGistId}`
    : 'https://api.github.com/gists';

  const res = await fetch(url, {
    method: existingGistId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub Gist sync failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const json = (await res.json()) as { id: string };
  return { gistId: json.id, syncedAt: new Date().toISOString() };
}

export async function pullDataFromGist(token: string, gistId: string): Promise<AppData> {
  const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) {
    throw new Error(`Unable to fetch cloud backup (${res.status}). Check Token and Gist ID.`);
  }
  const json = (await res.json()) as { files?: Record<string, { content?: string }> };
  const file = json.files?.['chitti-backup.json'];
  if (!file?.content) {
    throw new Error('Backup file chitti-backup.json not found in this Gist.');
  }
  const parsed = JSON.parse(file.content) as AppData;
  if (!Array.isArray(parsed.members) || !Array.isArray(parsed.groups)) {
    throw new Error('Cloud backup format is invalid.');
  }
  return {
    ...parsed,
    loans: Array.isArray(parsed.loans) ? parsed.loans : [],
  };
}
