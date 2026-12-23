import type { Member } from '../types';

export interface ImportedPhoneContact {
  id: string;
  name: string;
  phone: string;
  allPhones: string[];
}

const CONTACTS_STORAGE_KEY = 'chitti_phone_contacts_v1';

export function loadSavedContacts(): ImportedPhoneContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveImportedContacts(contacts: ImportedPhoneContact[]): void {
  try {
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedContacts(): void {
  try {
    localStorage.removeItem(CONTACTS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/** Decode vCard QUOTED-PRINTABLE UTF-8 text (used in some iOS/Android exports) */
function decodeQuotedPrintable(input: string): string {
  const cleaned = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '=' && i + 2 < cleaned.length && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i));
    }
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return cleaned;
  }
}

function unescapeVCardValue(val: string): string {
  return val
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/** Clean a phone number string while keeping 10-digit Indian or full international digits */
export function cleanPhoneDisplay(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 10) {
    return digits;
  }
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Parse standard iPhone / iCloud / Android .vcf (vCard 2.1, 3.0, 4.0) text
 * into a clean, deduplicated, alphabetically sorted contact list.
 */
export function parseVCardText(vcardText: string): ImportedPhoneContact[] {
  // Unfold folded lines (RFC 2426 / 6350: CRLF or LF followed by space/tab)
  const unfolded = vcardText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1);

  const byKey = new Map<string, ImportedPhoneContact>();

  for (const rawBlock of blocks) {
    const endIdx = rawBlock.search(/END:VCARD/i);
    const block = endIdx >= 0 ? rawBlock.slice(0, endIdx) : rawBlock;
    const lines = block.split(/\r?\n/);

    let fn = '';
    let structuredName = '';
    let org = '';
    let nickname = '';
    const phoneEntries: Array<{ num: string; priority: number }> = [];

    for (const line of lines) {
      if (!line.includes(':')) continue;
      const colonIdx = line.indexOf(':');
      const leftRaw = line.slice(0, colonIdx);
      const valueRaw = line.slice(colonIdx + 1);

      // Strip iOS item prefixes like "item1.TEL;type=CELL"
      const leftClean = leftRaw.replace(/^item\d+\./i, '');
      const parts = leftClean.split(';');
      const prop = parts[0].toUpperCase().trim();
      const paramsUpper = parts.slice(1).join(';').toUpperCase();
      const isQP = paramsUpper.includes('QUOTED-PRINTABLE');

      const decoded = unescapeVCardValue(isQP ? decodeQuotedPrintable(valueRaw) : valueRaw);
      if (!decoded) continue;

      if (prop === 'FN') {
        fn = decoded;
      } else if (prop === 'N') {
        // N:Family;Given;Additional;Prefix;Suffix
        const nParts = valueRaw.split(';').map((p) => unescapeVCardValue(isQP ? decodeQuotedPrintable(p) : p));
        const combined = [nParts[1], nParts[2], nParts[0]].filter(Boolean).join(' ').trim();
        if (combined) structuredName = combined;
      } else if (prop === 'NICKNAME') {
        nickname = decoded;
      } else if (prop === 'ORG') {
        org = decoded.replace(/;+/g, ' ').trim();
      } else if (prop === 'TEL') {
        const num = cleanPhoneDisplay(decoded);
        if (num.replace(/\D/g, '').length < 7) continue;
        let priority = 2;
        if (paramsUpper.includes('PREF')) priority -= 2;
        if (paramsUpper.includes('CELL') || paramsUpper.includes('IPHONE') || paramsUpper.includes('MOBILE')) {
          priority -= 1;
        }
        phoneEntries.push({ num, priority });
      }
    }

    const name = (fn || structuredName || nickname || org).replace(/\s+/g, ' ').trim();
    if (!name || phoneEntries.length === 0) continue;

    phoneEntries.sort((a, b) => a.priority - b.priority);
    const uniquePhones: string[] = [];
    for (const pe of phoneEntries) {
      if (!uniquePhones.includes(pe.num)) uniquePhones.push(pe.num);
    }

    const primaryPhone = uniquePhones[0];
    const dedupeKey = `${name.toLowerCase()}::${primaryPhone.replace(/\D/g, '')}`;
    if (!byKey.has(dedupeKey)) {
      byKey.set(dedupeKey, {
        id: `vc_${byKey.size + 1}_${primaryPhone.replace(/\D/g, '').slice(-4)}`,
        name,
        phone: primaryPhone,
        allPhones: uniquePhones,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/** Normalize Indian / Telugu name spelling variants for smarter auto-matching */
function phoneticNormalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ') // strip parenthetical hints like (Ravali) or (Driver)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(garu|aunty|uncle|sir|madam|mam|akka|anna|bro|brother|sis|sister)\b/g, ' ')
    .replace(/laxmi/g, 'lakshmi')
    .replace(/bharathi/g, 'bharati')
    .replace(/sushma/g, 'susma')
    .replace(/vamsi/g, 'vamshi')
    .replace(/shree|sree/g, 'sri')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/ph/g, 'p')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/sh/g, 's')
    .replace(/\s+/g, ' ')
    .trim();
}

function rawNormalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ContactMatchSuggestion {
  member: Member;
  contact: ImportedPhoneContact;
  confidence: 'exact' | 'high' | 'suggested';
  score: number;
}

/**
 * Match imported iPhone contacts against Chitti members (prioritizing those missing phone numbers).
 */
export function matchContactsToMembers(
  contacts: ImportedPhoneContact[],
  members: Member[],
  missingOnly = true
): ContactMatchSuggestion[] {
  const targetMembers = missingOnly ? members.filter((m) => !m.phone.trim()) : members;
  const suggestions: ContactMatchSuggestion[] = [];

  for (const member of targetMembers) {
    const mRaw = rawNormalize(member.name);
    const mPhon = phoneticNormalize(member.name);
    const mTokens = mPhon.split(' ').filter((t) => t.length >= 2);
    if (mTokens.length === 0) continue;

    let best: { contact: ImportedPhoneContact; score: number; confidence: 'exact' | 'high' | 'suggested' } | null = null;

    for (const c of contacts) {
      const cRaw = rawNormalize(c.name);
      const cPhon = phoneticNormalize(c.name);
      const cTokens = cPhon.split(' ').filter((t) => t.length >= 2);
      if (cTokens.length === 0) continue;

      let score = 0;
      let confidence: 'exact' | 'high' | 'suggested' = 'suggested';

      if (mRaw === cRaw) {
        score = 100;
        confidence = 'exact';
      } else if (mPhon && cPhon && mPhon === cPhon) {
        score = 94;
        confidence = 'exact';
      } else {
        // Token overlap
        const matchedTokens = mTokens.filter(
          (mt) => cTokens.includes(mt) || (mt.length >= 4 && cTokens.some((ct) => ct.startsWith(mt) || mt.startsWith(ct)))
        );
        const allMemberTokensMatched = matchedTokens.length === mTokens.length;
        const firstTokenExact = mTokens[0] === cTokens[0];

        if (allMemberTokensMatched && mTokens.length >= 2) {
          score = 88;
          confidence = 'high';
        } else if (allMemberTokensMatched && mTokens[0].length >= 4) {
          score = firstTokenExact ? 84 : 76;
          confidence = firstTokenExact ? 'high' : 'suggested';
        } else if (matchedTokens.length >= 1 && matchedTokens[0].length >= 4) {
          const ratio = matchedTokens.length / Math.max(mTokens.length, cTokens.length);
          score = Math.round(52 + ratio * 25);
          confidence = 'suggested';
        }
      }

      if (score >= 58 && (!best || score > best.score)) {
        best = { contact: c, score, confidence };
      }
    }

    if (best) {
      suggestions.push({
        member,
        contact: best.contact,
        confidence: best.confidence,
        score: best.score,
      });
    }
  }

  suggestions.sort((a, b) => b.score - a.score || a.member.name.localeCompare(b.member.name));
  return suggestions;
}

/** Check if the browser supports the native Web Contact Picker API */
export function hasNativeContactPicker(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nav = navigator as any;
  return Boolean(nav?.contacts && typeof nav.contacts.select === 'function');
}

export async function pickFromNativeContactPicker(multiple = true): Promise<ImportedPhoneContact[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nav = navigator as any;
  if (!nav?.contacts?.select) return [];
  const picked = (await nav.contacts.select(['name', 'tel'], { multiple })) as Array<{
    name?: string[];
    tel?: string[];
  }>;
  const results: ImportedPhoneContact[] = [];
  for (const item of picked) {
    const name = (item.name?.[0] ?? '').trim();
    const phones = (item.tel ?? []).map(cleanPhoneDisplay).filter((p) => p.replace(/\D/g, '').length >= 7);
    if (!name || phones.length === 0) continue;
    results.push({
      id: `nat_${results.length + 1}_${phones[0].slice(-4)}`,
      name,
      phone: phones[0],
      allPhones: phones,
    });
  }
  return results;
}
