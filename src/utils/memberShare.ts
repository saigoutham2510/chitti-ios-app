import type { AppData, MemberSnapshot, PaymentEntry } from '../types';
import { getSlotPaymentsForMonth } from './chitMath';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildMemberSnapshot(data: AppData, memberId: string): MemberSnapshot | null {
  const member = data.members.find((m) => m.id === memberId);
  if (!member) return null;

  const entries: MemberSnapshot['entries'] = [];

  for (const group of data.groups) {
    const memberSlots = group.slots.filter((s) => s.memberId === memberId);
    for (const slot of memberSlots) {
      const paymentsByMonth: Record<number, PaymentEntry[]> = {};
      for (let m = 1; m <= group.durationMonths; m++) {
        const list = getSlotPaymentsForMonth(group, slot.id, m);
        if (list.length > 0) {
          paymentsByMonth[m] = list;
        }
      }
      entries.push({
        groupId: group.id,
        groupName: group.name,
        chitValue: group.chitValue,
        durationMonths: group.durationMonths,
        baseInstallment: group.baseInstallment,
        postLiftExtra: group.postLiftExtra,
        month1Payout: group.month1Payout,
        monthlyIncrement: group.monthlyIncrement,
        customPayouts: group.customPayouts,
        startMonth: group.startMonth,
        dueDay: group.dueDay,
        currentMonth: group.currentMonth,
        slotNumber: slot.slotNumber,
        liftMonth: slot.liftMonth,
        payoutDisbursed: slot.payoutDisbursed,
        payoutDate: slot.payoutDate,
        paymentsByMonth,
      });
    }
  }

  return {
    v: 1,
    generatedAt: new Date().toISOString(),
    organizerName: data.settings.organizerName,
    organizerPhone: data.settings.organizerPhone,
    organizerUpi: data.settings.organizerUpi,
    member: {
      id: member.id,
      name: member.name,
      phone: member.phone,
    },
    entries,
  };
}

export function encodeMemberSnapshotUrl(snapshot: MemberSnapshot): string {
  const json = JSON.stringify(snapshot);
  const token = toBase64Url(json);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#member=${token}`;
}

export function decodeMemberSnapshotFromHash(hash: string): MemberSnapshot | null {
  try {
    if (!hash || !hash.includes('member=')) return null;
    const match = hash.match(/member=([A-Za-z0-9\-_]+)/);
    if (!match) return null;
    const json = fromBase64Url(match[1]);
    const parsed = JSON.parse(json) as MemberSnapshot;
    if (!parsed || !parsed.member || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}
