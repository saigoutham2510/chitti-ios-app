import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, MessageCircle, RotateCcw, SkipForward } from 'lucide-react';
import type { PersonPendingDue } from '../utils/chitMath';
import { formatINR, todayISO } from '../utils/chitMath';
import { composeCombinedMemberReminderMessage, openWhatsApp } from '../utils/whatsapp';
import { BottomSheet } from './BottomSheet';

interface ReminderQueueSheetProps {
  open: boolean;
  pendingPeople: PersonPendingDue[];
  organizerName: string;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

function getStorageKey(): string {
  return `chitti_reminded_${todayISO()}`;
}

function loadRemindedToday(): Record<string, string> {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const ReminderQueueSheet: React.FC<ReminderQueueSheetProps> = ({
  open,
  pendingPeople,
  organizerName,
  onClose,
  onShowToast,
}) => {
  const [remindedMap, setRemindedMap] = useState<Record<string, string>>(() => loadRemindedToday());
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      const fresh = loadRemindedToday();
      setRemindedMap(fresh);
      const firstUnreminded = pendingPeople.findIndex((p) => !fresh[p.memberId]);
      setActiveIndex(firstUnreminded >= 0 ? firstUnreminded : 0);
    }
  }, [open, pendingPeople]);

  const persistMap = (next: Record<string, string>) => {
    setRemindedMap(next);
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const remindedCount = useMemo(
    () => pendingPeople.filter((p) => Boolean(remindedMap[p.memberId])).length,
    [pendingPeople, remindedMap]
  );

  const safeIndex = pendingPeople.length > 0 ? Math.min(activeIndex, pendingPeople.length - 1) : 0;
  const current = pendingPeople[safeIndex] ?? null;
  const allDone = pendingPeople.length > 0 && remindedCount >= pendingPeople.length;

  const advanceToNext = (updatedMap: Record<string, string>, fromIdx: number) => {
    if (pendingPeople.length === 0) return;
    for (let offset = 1; offset <= pendingPeople.length; offset++) {
      const idx = (fromIdx + offset) % pendingPeople.length;
      if (!updatedMap[pendingPeople[idx].memberId]) {
        setActiveIndex(idx);
        return;
      }
    }
  };

  const handleSendWhatsApp = (person: PersonPendingDue, idx: number) => {
    const msg = composeCombinedMemberReminderMessage({
      memberName: person.memberName,
      totalDue: person.totalDue,
      organizerName,
    });
    openWhatsApp(person.memberPhone, msg);

    const next = { ...remindedMap, [person.memberId]: new Date().toISOString() };
    persistMap(next);
    advanceToNext(next, idx);
  };

  const handleToggleReminded = (memberId: string) => {
    const next = { ...remindedMap };
    if (next[memberId]) {
      delete next[memberId];
    } else {
      next[memberId] = new Date().toISOString();
    }
    persistMap(next);
  };

  const handleResetToday = () => {
    persistMap({});
    setActiveIndex(0);
    onShowToast("Cleared today's reminder checkmarks");
  };

  const pct =
    pendingPeople.length > 0 ? Math.round((remindedCount / pendingPeople.length) * 100) : 100;

  return (
    <BottomSheet open={open} onClose={onClose} title="WhatsApp Reminder Queue">
      {pendingPeople.length === 0 ? (
        <div className="empty-state">
          <CheckCircle2 size={30} color="var(--status-paid)" />
          <h3>No pending dues!</h3>
          <p>Everyone is caught up for now.</p>
        </div>
      ) : (
        <div className="list-stack" style={{ gap: 13 }}>
          {/* Daily Progress Header */}
          <div className="card" style={{ padding: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="row-title" style={{ fontSize: 14 }}>
                Reminded {remindedCount} of {pendingPeople.length} today
              </span>
              {remindedCount > 0 && (
                <button
                  type="button"
                  className="section-action"
                  style={{ fontSize: 12 }}
                  onClick={handleResetToday}
                >
                  <RotateCcw size={12} />
                  Reset Today
                </button>
              )}
            </div>
            <div
              style={{
                height: 7,
                background: 'var(--bg-subtle)',
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${pct}%`,
                  background: 'var(--whatsapp)',
                  borderRadius: 999,
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          </div>

          {/* Active Person Focus Card */}
          {allDone ? (
            <div
              className="card"
              style={{
                background: 'var(--status-paid-bg)',
                borderColor: 'rgba(21, 115, 71, 0.25)',
                textAlign: 'center',
                padding: 18,
              }}
            >
              <CheckCircle2 size={28} color="var(--status-paid)" style={{ marginBottom: 6 }} />
              <p className="row-title" style={{ justifyContent: 'center', color: 'var(--status-paid)' }}>
                All {pendingPeople.length} people reminded today!
              </p>
              <p className="helper-text" style={{ marginTop: 4 }}>
                Tap any name below if you want to send again.
              </p>
            </div>
          ) : (
            current && (
              <div
                className="card list-stack"
                style={{
                  gap: 11,
                  background: 'var(--whatsapp-bg)',
                  borderColor: 'rgba(27, 143, 72, 0.28)',
                  padding: 15,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <p className="helper-text" style={{ color: 'var(--whatsapp-ink)', fontWeight: 700 }}>
                      UP NEXT • {safeIndex + 1} OF {pendingPeople.length}
                    </p>
                    <p className="row-title" style={{ fontSize: 17, marginTop: 2 }}>
                      {current.memberName}
                    </p>
                    <p className="row-meta" style={{ color: 'var(--whatsapp-ink)' }}>
                      {current.memberPhone
                        ? current.memberPhone
                        : 'No phone saved — WhatsApp will let you pick contact'}
                    </p>
                  </div>
                  <span
                    className="num"
                    style={{ fontWeight: 800, fontSize: 17, color: 'var(--status-pending)', whiteSpace: 'nowrap' }}
                  >
                    {formatINR(current.totalDue)}
                  </span>
                </div>

                <div
                  style={{
                    background: 'var(--bg-surface)',
                    borderRadius: 10,
                    padding: '9px 11px',
                    fontSize: 12.5,
                    color: 'var(--ink-secondary)',
                    border: '1px solid rgba(27, 143, 72, 0.16)',
                  }}
                >
                  &ldquo;Namaste {current.memberName} garu, Just a reminder: Your pending payment is{' '}
                  <strong className="num">{formatINR(current.totalDue)}</strong>. Thank you!&rdquo;
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, background: 'var(--whatsapp)' }}
                    onClick={() => handleSendWhatsApp(current, safeIndex)}
                  >
                    <MessageCircle size={17} />
                    Send on WhatsApp
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ background: 'var(--bg-surface)' }}
                    onClick={() => advanceToNext(remindedMap, safeIndex)}
                    title="Skip to next person"
                  >
                    <SkipForward size={16} />
                    Skip
                  </button>
                </div>
              </div>
            )
          )}

          {/* Full Checklist */}
          <div>
            <p className="field-label" style={{ marginBottom: 6 }}>
              Everyone Pending ({pendingPeople.length})
            </p>
            <div className="list-card">
              {pendingPeople.map((p, idx) => {
                const isDone = Boolean(remindedMap[p.memberId]);
                const isSelected = idx === safeIndex && !allDone;
                return (
                  <div
                    key={p.memberId}
                    className="list-row"
                    style={{
                      background: isSelected ? 'var(--brand-primary-soft)' : undefined,
                      padding: '10px 12px',
                    }}
                  >
                    <button
                      type="button"
                      className="row-main"
                      style={{ textAlign: 'left' }}
                      onClick={() => setActiveIndex(idx)}
                    >
                      <p className="row-title" style={{ fontSize: 14 }}>
                        {p.memberName}
                        {isDone && (
                          <span className="badge badge-paid" style={{ fontSize: 10.5 }}>
                            <Check size={10} /> Reminded
                          </span>
                        )}
                      </p>
                      <p className="row-meta num">
                        {formatINR(p.totalDue)}
                        {p.pendingChitsCount > 1 ? ` • ${p.pendingChitsCount} chits` : ''}
                      </p>
                    </button>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        className="btn btn-whatsapp btn-sm"
                        aria-label={`Send WhatsApp to ${p.memberName}`}
                        onClick={() => handleSendWhatsApp(p, idx)}
                      >
                        <MessageCircle size={14} />
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${isDone ? 'btn-secondary' : 'btn-outline'}`}
                        style={{ padding: '0 9px' }}
                        aria-label={`Toggle reminded for ${p.memberName}`}
                        onClick={() => handleToggleReminded(p.memberId)}
                      >
                        <Check size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
