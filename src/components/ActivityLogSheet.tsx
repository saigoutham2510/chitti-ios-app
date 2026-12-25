import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react';
import type { AppData, PaymentMode } from '../types';
import {
  formatCompactINR,
  formatINR,
  formatPaymentMode,
  getChitDisplayName,
  getCurrentYearMonth,
  getMonthPayout,
  todayISO,
} from '../utils/chitMath';
import { formatShortDate } from '../utils/interestMath';
import { BottomSheet } from './BottomSheet';

interface ActivityLogSheetProps {
  open: boolean;
  onClose: () => void;
  data: AppData;
  onOpenPerson?: (memberId: string) => void;
}

type PeriodFilter = 'today' | 'week' | 'month' | 'all';
type ModeFilter = 'all' | PaymentMode;

interface ActivityEntry {
  id: string;
  date: string;
  memberId?: string;
  personName: string;
  title: string;
  amount: number;
  mode: PaymentMode;
  bankAccount?: string;
  direction: 'in' | 'out';
  note?: string;
}

function getDateDaysAgoISO(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const ActivityLogSheet: React.FC<ActivityLogSheetProps> = ({
  open,
  onClose,
  data,
  onOpenPerson,
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('today');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [bankFilter, setBankFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  const today = useMemo(() => todayISO(), []);
  const weekCutoff = useMemo(() => getDateDaysAgoISO(6), []);
  const curYM = useMemo(() => getCurrentYearMonth(), []);

  const allEntries = useMemo<ActivityEntry[]>(() => {
    const memberMap = new Map(data.members.map((m) => [m.id, m]));
    const list: ActivityEntry[] = [];

    for (const chit of data.chits) {
      const personName = memberMap.get(chit.memberId)?.name ?? 'Unknown';
      const chitName = getChitDisplayName(chit);

      for (const [mKey, entries] of Object.entries(chit.payments)) {
        if (!Array.isArray(entries)) continue;
        for (const p of entries) {
          if (!p.date) continue;
          list.push({
            id: p.id,
            date: p.date,
            memberId: chit.memberId,
            personName,
            title: `${chitName} • M${mKey}`,
            amount: p.amount,
            mode: p.mode,
            bankAccount: p.bankAccount,
            direction: 'in',
            note: p.note,
          });
        }
      }

      if (chit.liftMonth && chit.payoutDisbursed && chit.payoutDate) {
        list.push({
          id: `payout_${chit.id}`,
          date: chit.payoutDate,
          memberId: chit.memberId,
          personName,
          title: `Payout • ${chitName} (M${chit.liftMonth})`,
          amount: getMonthPayout(chit, chit.liftMonth),
          mode: chit.payoutMode ?? 'Bank',
          bankAccount: chit.payoutBankAccount,
          direction: 'out',
          note: chit.suretyNote,
        });
      }
    }

    for (const loan of data.loans) {
      for (const lp of loan.payments) {
        if (!lp.date) continue;
        list.push({
          id: lp.id,
          date: lp.date,
          memberId: loan.memberId,
          personName: loan.borrowerName,
          title:
            lp.kind === 'topup'
              ? 'Principal Top-Up (Given)'
              : lp.kind === 'principal'
              ? 'Principal Returned'
              : 'Interest Paid',
          amount: lp.amount,
          mode: lp.mode,
          bankAccount: lp.bankAccount,
          direction: lp.kind === 'topup' ? 'out' : 'in',
          note: lp.note,
        });
      }
    }

    for (const mp of data.extraPayouts ?? []) {
      if (mp.status === 'pending') continue;
      const d = mp.payoutDate || (mp.payoutMonth ? `${mp.payoutMonth}-15` : '');
      if (!d) continue;
      list.push({
        id: mp.id,
        date: d,
        memberId: mp.memberId,
        personName: mp.personName,
        title: mp.chitLabel || 'Payout',
        amount: mp.amount,
        mode: mp.mode,
        bankAccount: mp.bankAccount,
        direction: 'out',
        note: mp.note,
      });
    }

    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [data]);

  const usedBankAccounts = useMemo(() => {
    const set = new Set<string>();
    for (const e of allEntries) {
      if (e.mode === 'Bank' && e.bankAccount?.trim()) {
        set.add(e.bankAccount.trim());
      }
    }
    return Array.from(set);
  }, [allEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (period === 'today' && e.date !== today) return false;
      if (period === 'week' && e.date < weekCutoff) return false;
      if (period === 'month' && !e.date.startsWith(curYM)) return false;
      if (modeFilter !== 'all' && e.mode !== modeFilter) return false;
      if (
        modeFilter === 'Bank' &&
        bankFilter !== 'all' &&
        (e.bankAccount?.trim().toLowerCase() ?? '') !== bankFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        e.personName.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        (e.bankAccount?.toLowerCase().includes(q) ?? false) ||
        (e.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allEntries, period, modeFilter, bankFilter, query, today, weekCutoff, curYM]);

  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    const byMode: Record<PaymentMode, number> = { UPI: 0, Cash: 0, Bank: 0 };
    const byBank = new Map<string, number>();
    for (const e of filtered) {
      if (e.direction === 'in') {
        totalIn += e.amount;
        byMode[e.mode] = (byMode[e.mode] ?? 0) + e.amount;
        if (e.mode === 'Bank' && e.bankAccount?.trim()) {
          const bName = e.bankAccount.trim();
          byBank.set(bName, (byBank.get(bName) ?? 0) + e.amount);
        }
      } else {
        totalOut += e.amount;
      }
    }
    return {
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      byMode,
      byBank: Array.from(byBank.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [filtered]);

  return (
    <BottomSheet open={open} onClose={onClose} title="Daily Activity & Audit Log">
      <div className="list-stack" style={{ gap: 12 }}>
        {/* Period Filter */}
        <div className="segmented">
          {(
            [
              ['today', 'Today'],
              ['week', '7 Days'],
              ['month', 'This Mo'],
              ['all', 'All'],
            ] as Array<[PeriodFilter, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`segmented-btn ${period === k ? 'active' : ''}`}
              onClick={() => setPeriod(k)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Mode Filter Pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['all', 'UPI', 'Cash', 'Bank'] as ModeFilter[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`btn btn-sm ${modeFilter === m ? 'btn-primary' : 'btn-outline'}`}
              style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
              onClick={() => {
                setModeFilter(m);
                if (m !== 'Bank') setBankFilter('all');
              }}
            >
              {m === 'all' ? 'All Modes' : m}
            </button>
          ))}
        </div>

        {/* Bank Account Filter Pills when Bank mode is selected */}
        {modeFilter === 'Bank' && usedBankAccounts.length > 0 && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${bankFilter === 'all' ? 'btn-secondary' : 'btn-outline'}`}
              style={{ minHeight: 26, padding: '0 9px', fontSize: 11.5 }}
              onClick={() => setBankFilter('all')}
            >
              All Banks
            </button>
            {usedBankAccounts.map((acc) => (
              <button
                key={acc}
                type="button"
                className={`btn btn-sm ${bankFilter === acc ? 'btn-secondary' : 'btn-outline'}`}
                style={{ minHeight: 26, padding: '0 9px', fontSize: 11.5 }}
                onClick={() => setBankFilter(acc)}
              >
                {acc}
              </button>
            ))}
          </div>
        )}

        {/* Search */}
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by person, bank (Axis, SBI...), or note..."
          />
        </div>

        {/* Summary Strip */}
        <div
          style={{
            background: 'var(--bg-subtle)',
            borderRadius: 12,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <div>
              <p className="kpi-label">Money In</p>
              <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--status-paid)' }}>
                +{formatCompactINR(totals.totalIn)}
              </p>
            </div>
            <div>
              <p className="kpi-label">Money Out</p>
              <p className="num" style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--status-pending)' }}>
                −{formatCompactINR(totals.totalOut)}
              </p>
            </div>
            <div>
              <p className="kpi-label">Net</p>
              <p
                className="num"
                style={{
                  margin: 0,
                  fontWeight: 800,
                  fontSize: 14,
                  color: totals.net >= 0 ? 'var(--status-paid)' : 'var(--status-pending)',
                }}
              >
                {totals.net >= 0 ? '+' : ''}
                {formatCompactINR(totals.net)}
              </p>
            </div>
          </div>
          <p className="helper-text num">
            Inflow Split: UPI <strong>{formatINR(totals.byMode.UPI)}</strong> • Cash{' '}
            <strong>{formatINR(totals.byMode.Cash)}</strong> • Bank{' '}
            <strong>{formatINR(totals.byMode.Bank)}</strong>
          </p>
          {totals.byBank.length > 0 && (
            <p className="helper-text num" style={{ marginTop: -2 }}>
              By Bank:{' '}
              {totals.byBank.map(([acc, amt], idx) => (
                <React.Fragment key={acc}>
                  {idx > 0 ? ' • ' : ''}
                  {acc} <strong>{formatINR(amt)}</strong>
                </React.Fragment>
              ))}
            </p>
          )}
        </div>

        {/* Entries List */}
        {filtered.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <h3>No transactions found</h3>
            <p>
              {period === 'today'
                ? 'No entries recorded today yet. Switch to 7 Days or This Mo above.'
                : 'Try another filter or search term.'}
            </p>
          </div>
        ) : (
          <div className="list-card">
            {filtered.slice(0, 120).map((e) => (
              <div key={e.id} className="list-row" style={{ padding: '10px 13px' }}>
                <button
                  type="button"
                  className="row-main"
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    cursor: e.memberId && onOpenPerson ? 'pointer' : 'default',
                  }}
                  onClick={() => {
                    if (e.memberId && onOpenPerson) {
                      onClose();
                      onOpenPerson(e.memberId);
                    }
                  }}
                >
                  <span
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 9,
                      background:
                        e.direction === 'in'
                          ? 'var(--status-paid-bg)'
                          : 'var(--status-pending-bg)',
                      color:
                        e.direction === 'in' ? 'var(--status-paid)' : 'var(--status-pending)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {e.direction === 'in' ? (
                      <ArrowDownLeft size={15} />
                    ) : (
                      <ArrowUpRight size={15} />
                    )}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p className="row-title" style={{ fontSize: 13.5 }}>
                      <span>{e.personName}</span>
                      <span className="badge badge-upcoming">
                        {formatPaymentMode(e.mode, e.bankAccount)}
                      </span>
                    </p>
                    <p className="row-meta">
                      {e.title} • {formatShortDate(e.date)}
                      {e.note ? ` • ${e.note}` : ''}
                    </p>
                  </div>
                </button>
                <span
                  className="num"
                  style={{
                    fontWeight: 700,
                    fontSize: 13.5,
                    color: e.direction === 'in' ? 'var(--status-paid)' : 'var(--status-pending)',
                    flexShrink: 0,
                  }}
                >
                  {e.direction === 'in' ? '+' : '−'}
                  {formatINR(e.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
