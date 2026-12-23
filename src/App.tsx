import React, { useEffect, useState } from 'react';
import {
  Calculator,
  Home,
  Percent,
  Plus,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AppData,
  AppSettings,
  ChitGroup,
  Member,
  MemberSnapshot,
  MoneyLoan,
  PaymentEntry,
} from './types';
import { paymentKey } from './utils/chitMath';
import { buildMemberSnapshot, decodeMemberSnapshotFromHash } from './utils/memberShare';
import { createEmptyData, loadAppData, saveAppData } from './utils/storage';
import { HomeView } from './components/HomeView';
import { GroupsView } from './components/GroupsView';
import { GroupDetailView } from './components/GroupDetailView';
import { InterestView } from './components/InterestView';
import { MembersView } from './components/MembersView';
import { ChartsView } from './components/ChartsView';
import { SettingsView } from './components/SettingsView';
import { NewGroupSheet } from './components/NewGroupSheet';
import { PaymentSheet } from './components/PaymentSheet';
import { MemberPortalView } from './components/MemberPortalView';
import { PasscodeLock } from './components/PasscodeLock';
import appIcon from './assets/app-icon.png';

type MainTab = 'home' | 'groups' | 'interest' | 'members' | 'charts' | 'settings';

export const App: React.FC = () => {
  // Detect read-only shared Member Passbook URL hash (#member=...)
  const [sharedMemberSnapshot, setSharedMemberSnapshot] = useState<MemberSnapshot | null>(() =>
    decodeMemberSnapshotFromHash(window.location.hash)
  );

  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);

  // Payment sheet state
  const [collectTarget, setCollectTarget] = useState<{
    groupId: string;
    slotId: string;
    month: number;
  } | null>(null);

  // In-app preview of Member Portal
  const [previewMemberId, setPreviewMemberId] = useState<string | null>(null);

  // Local PIN lock state
  const [unlocked, setUnlocked] = useState<boolean>(() => !loadAppData().settings.passcodeEnabled);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Listen for hash changes (if a member opens a link while app is open)
  useEffect(() => {
    const onHash = () => {
      setSharedMemberSnapshot(decodeMemberSnapshotFromHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Persist every data change automatically
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // If opened via shared #member=... URL, render read-only Member Portal immediately
  if (sharedMemberSnapshot) {
    return <MemberPortalView snapshot={sharedMemberSnapshot} />;
  }

  // If Passcode Lock is enabled and not unlocked yet
  if (data.settings.passcodeEnabled && !unlocked) {
    return (
      <PasscodeLock
        expectedPin={data.settings.passcode}
        organizerName={data.settings.organizerName}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  // If Organizer is previewing a specific member's passbook
  if (previewMemberId) {
    const snap = buildMemberSnapshot(data, previewMemberId);
    if (snap) {
      return (
        <MemberPortalView
          snapshot={snap}
          isPreview
          onExitPreview={() => setPreviewMemberId(null)}
        />
      );
    }
  }

  const updateData = (updater: (prev: AppData) => AppData) => {
    setData((prev) => updater(prev));
  };

  const handleCreateGroup = (group: ChitGroup, newMembers: Member[]) => {
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      members: [...prev.members, ...newMembers],
      groups: [group, ...prev.groups],
    }));
    setActiveTab('groups');
    setSelectedGroupId(group.id);
    showToast(`Created "${group.name}"`);
  };

  const handleUpdateGroup = (updated: ChitGroup) => {
    updateData((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === updated.id ? updated : g)),
    }));
  };

  const handleDeleteGroup = (groupId: string) => {
    updateData((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
    }));
    setSelectedGroupId(null);
    showToast('Chit group deleted');
  };

  const handleAddMember = (member: Member) => {
    updateData((prev) => ({
      ...prev,
      members: [...prev.members, member],
    }));
  };

  const handleUpdateMember = (member: Member) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === member.id ? member : m)),
    }));
  };

  const handleDeleteMember = (memberId: string) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== memberId),
    }));
    showToast('Member deleted');
  };

  const handleAddLoan = (loan: MoneyLoan) => {
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      loans: [loan, ...prev.loans],
    }));
  };

  const handleUpdateLoan = (updated: MoneyLoan) => {
    updateData((prev) => ({
      ...prev,
      loans: prev.loans.map((l) => (l.id === updated.id ? updated : l)),
    }));
  };

  const handleDeleteLoan = (loanId: string) => {
    updateData((prev) => ({
      ...prev,
      loans: prev.loans.filter((l) => l.id !== loanId),
    }));
    showToast('Interest entry deleted');
  };

  const handleAddPayment = (
    groupId: string,
    slotId: string,
    month: number,
    entry: PaymentEntry
  ) => {
    const key = paymentKey(slotId, month);
    updateData((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== groupId) return g;
        const existing = g.payments[key] ?? [];
        return {
          ...g,
          payments: {
            ...g.payments,
            [key]: [...existing, entry],
          },
        };
      }),
    }));
    showToast('Payment recorded');
  };

  const handleDeletePayment = (
    groupId: string,
    slotId: string,
    month: number,
    entryId: string
  ) => {
    const key = paymentKey(slotId, month);
    updateData((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== groupId) return g;
        const existing = g.payments[key] ?? [];
        return {
          ...g,
          payments: {
            ...g.payments,
            [key]: existing.filter((e) => e.id !== entryId),
          },
        };
      }),
    }));
    showToast('Payment entry removed');
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    updateData((prev) => ({ ...prev, settings }));
  };

  const handleClearSampleData = () => {
    if (window.confirm('Clear demo chits & interest entries and start fresh with your own data?')) {
      setData({
        ...createEmptyData(),
        settings: data.settings,
      });
      setSelectedGroupId(null);
      showToast('Started fresh — tap + to create your first chit!');
    }
  };

  const selectedGroup = selectedGroupId
    ? data.groups.find((g) => g.id === selectedGroupId) ?? null
    : null;

  const collectGroup = collectTarget
    ? data.groups.find((g) => g.id === collectTarget.groupId) ?? null
    : null;
  const collectSlot =
    collectGroup && collectTarget
      ? collectGroup.slots.find((s) => s.id === collectTarget.slotId) ?? null
      : null;
  const collectMember = collectSlot
    ? data.members.find((m) => m.id === collectSlot.memberId) ?? null
    : null;

  return (
    <div className="app-shell">
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {/* Top Sticky Bar */}
      <header className="top-bar">
        <div className="top-bar-brand">
          <img src={appIcon} alt="Chitti icon" className="top-bar-logo" />
          <div style={{ minWidth: 0 }}>
            <p className="top-bar-title">{data.settings.organizerName || 'Chitti'}</p>
            <p className="top-bar-subtitle">Personal Chit & Interest</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className={`icon-btn ${activeTab === 'settings' && !selectedGroup ? 'primary' : ''}`}
            aria-label="Settings and Backup"
            onClick={() => {
              setSelectedGroupId(null);
              setActiveTab(activeTab === 'settings' ? 'home' : 'settings');
            }}
          >
            <Settings size={18} />
          </button>
          <button
            type="button"
            className="icon-btn primary"
            aria-label="Create new chit group"
            onClick={() => setShowNewGroup(true)}
          >
            <Plus size={20} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="main-content">
        {selectedGroup ? (
          <GroupDetailView
            group={selectedGroup}
            members={data.members}
            organizerName={data.settings.organizerName}
            organizerUpi={data.settings.organizerUpi}
            onBack={() => setSelectedGroupId(null)}
            onUpdateGroup={handleUpdateGroup}
            onDeleteGroup={handleDeleteGroup}
            onAddMember={handleAddMember}
            onOpenCollect={(slotId, month) =>
              setCollectTarget({ groupId: selectedGroup.id, slotId, month })
            }
            onShowToast={showToast}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            data={data}
            onOpenGroup={(id) => {
              setActiveTab('groups');
              setSelectedGroupId(id);
            }}
            onOpenNewGroup={() => setShowNewGroup(true)}
            onOpenInterest={() => setActiveTab('interest')}
            onQuickCollect={(groupId, slotId, month) =>
              setCollectTarget({ groupId, slotId, month })
            }
            onClearSampleData={handleClearSampleData}
          />
        ) : activeTab === 'groups' ? (
          <GroupsView
            groups={data.groups}
            onOpenGroup={(id) => setSelectedGroupId(id)}
            onOpenNewGroup={() => setShowNewGroup(true)}
          />
        ) : activeTab === 'interest' ? (
          <InterestView
            loans={data.loans}
            members={data.members}
            organizerName={data.settings.organizerName}
            organizerUpi={data.settings.organizerUpi}
            onAddLoan={handleAddLoan}
            onUpdateLoan={handleUpdateLoan}
            onDeleteLoan={handleDeleteLoan}
            onShowToast={showToast}
          />
        ) : activeTab === 'members' ? (
          <MembersView
            data={data}
            onAddMember={handleAddMember}
            onUpdateMember={handleUpdateMember}
            onDeleteMember={handleDeleteMember}
            onPreviewMemberPortal={(memberId) => setPreviewMemberId(memberId)}
            onQuickCollect={(groupId, slotId, month) =>
              setCollectTarget({ groupId, slotId, month })
            }
            onOpenInterestTab={() => setActiveTab('interest')}
            onShowToast={showToast}
          />
        ) : activeTab === 'charts' ? (
          <ChartsView />
        ) : (
          <SettingsView
            data={data}
            onUpdateSettings={handleUpdateSettings}
            onReplaceAllData={(next) => {
              setData(next);
              setSelectedGroupId(null);
            }}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Bottom 5-Tab iOS Navigation Bar */}
      <nav className="tab-bar" aria-label="Main navigation">
        {(
          [
            ['home', 'Home', Home],
            ['groups', 'Chits', Wallet],
            ['interest', 'Interest', Percent],
            ['members', 'Members', Users],
            ['charts', 'Charts', Calculator],
          ] as Array<[MainTab, string, React.FC<{ size?: number }>]>
        ).map(([key, label, Icon]) => {
          const isActive = activeTab === key && !selectedGroup;
          const isGroupsActive = key === 'groups' && Boolean(selectedGroup);
          return (
            <button
              key={key}
              type="button"
              className={`tab-item ${isActive || isGroupsActive ? 'active' : ''}`}
              onClick={() => {
                setSelectedGroupId(null);
                setActiveTab(key);
              }}
            >
              <span className="tab-icon-wrap">
                <Icon size={20} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Modals */}
      <NewGroupSheet
        open={showNewGroup}
        members={data.members}
        onClose={() => setShowNewGroup(false)}
        onCreateGroup={handleCreateGroup}
      />

      <PaymentSheet
        open={Boolean(collectTarget)}
        group={collectGroup}
        slot={collectSlot}
        member={collectMember}
        month={collectTarget?.month ?? 1}
        organizerName={data.settings.organizerName}
        onClose={() => setCollectTarget(null)}
        onAddPayment={handleAddPayment}
        onDeletePayment={handleDeletePayment}
      />
    </div>
  );
};

export default App;
