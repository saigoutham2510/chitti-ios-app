import React, { useState } from 'react';
import { ArrowRight, Plus, Wallet } from 'lucide-react';
import type { ChitGroup } from '../types';
import { formatINR, getGroupMonthSummary } from '../utils/chitMath';

interface GroupsViewProps {
  groups: ChitGroup[];
  onOpenGroup: (groupId: string) => void;
  onOpenNewGroup: () => void;
}

export const GroupsView: React.FC<GroupsViewProps> = ({
  groups,
  onOpenGroup,
  onOpenNewGroup,
}) => {
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const filtered = groups.filter((g) => g.status === filter);

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div className="segmented" style={{ flex: 1 }}>
          <button
            type="button"
            className={`segmented-btn ${filter === 'active' ? 'active' : ''}`}
            onClick={() => setFilter('active')}
          >
            Active ({groups.filter((g) => g.status === 'active').length})
          </button>
          <button
            type="button"
            className={`segmented-btn ${filter === 'completed' ? 'active' : ''}`}
            onClick={() => setFilter('completed')}
          >
            Completed ({groups.filter((g) => g.status === 'completed').length})
          </button>
        </div>
        <button type="button" className="btn btn-primary btn-sm" style={{ minHeight: 40 }} onClick={onOpenNewGroup}>
          <Plus size={16} />
          New
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <Wallet size={28} color="var(--brand-primary)" />
          <h3>No {filter} chits</h3>
          <p>
            {filter === 'active'
              ? 'Tap New to start a ₹1L, ₹2L, ₹5L, ₹10L, or custom chit batch.'
              : 'Completed chits will appear here once marked finished.'}
          </p>
          {filter === 'active' && (
            <button type="button" className="btn btn-primary" onClick={onOpenNewGroup}>
              <Plus size={16} />
              Create Chit Group
            </button>
          )}
        </div>
      ) : (
        <div className="list-stack">
          {filtered.map((group) => {
            const summary = getGroupMonthSummary(group, group.currentMonth);
            const pct =
              summary.expectedCollection > 0
                ? Math.round((summary.actualCollected / summary.expectedCollection) * 100)
                : 0;
            const liftedCount = group.slots.filter((s) => s.liftMonth != null).length;

            return (
              <button
                key={group.id}
                type="button"
                className="card card-interactive"
                style={{ textAlign: 'left', width: '100%' }}
                onClick={() => onOpenGroup(group.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <p className="row-title" style={{ fontSize: 16 }}>
                      {group.name}
                    </p>
                    <p className="row-meta">
                      Value {formatINR(group.chitValue)} • Base {formatINR(group.baseInstallment)}/mo • +
                      {formatINR(group.postLiftExtra)} post-lift
                    </p>
                  </div>
                  <span className="badge badge-gold num">
                    M{group.currentMonth}/{group.durationMonths}
                  </span>
                </div>

                <div className="progress-track light">
                  <div className="progress-fill brand" style={{ width: `${pct}%` }} />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 10,
                    fontSize: 12.5,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span className="num">
                    {summary.paidCount}/{summary.totalSlots} paid • {liftedCount} lifted
                  </span>
                  <span style={{ color: 'var(--brand-primary)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    Manage <ArrowRight size={13} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
