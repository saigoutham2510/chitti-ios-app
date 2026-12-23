import React, { useEffect, useState } from 'react';
import {
  Calculator,
  Home,
  Percent,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import type {
  AppData,
  AppSettings,
  Member,
  MoneyLoan,
  PaymentEntry,
  PersonChit,
} from './types';
import { createEmptyData, loadAppData, saveAppData } from './utils/storage';
import { HomeView } from './components/HomeView';
import { PeopleView } from './components/PeopleView';
import { PersonDetailView } from './components/PersonDetailView';
import { InterestView } from './components/InterestView';
import { ChartsView } from './components/ChartsView';
import { SettingsView } from './components/SettingsView';
import { AddChitSheet } from './components/AddChitSheet';
import { PaymentSheet } from './components/PaymentSheet';
import { PasscodeLock } from './components/PasscodeLock';
import appIcon from './assets/app-icon.png';

type MainTab = 'home' | 'people' | 'interest' | 'charts' | 'settings';

export const App: React.FC = () => {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [addChitModal, setAddChitModal] = useState<{ open: boolean; memberId?: string | null }>({
    open: false,
  });

  // Payment sheet state
  const [collectTarget, setCollectTarget] = useState<{
    chitId: string;
    month: number;
  } | null>(null);

  // Local PIN lock state
  const [unlocked, setUnlocked] = useState<boolean>(() => !loadAppData().settings.passcodeEnabled);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => setToast(msg);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist every data change automatically
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  if (data.settings.passcodeEnabled && !unlocked) {
    return (
      <PasscodeLock
        expectedPin={data.settings.passcode}
        organizerName={data.settings.organizerName}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  const updateData = (updater: (prev: AppData) => AppData) => {
    setData((prev) => updater(prev));
  };

  const handleCreateChits = (createdChits: PersonChit[], newMember?: Member) => {
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
      members: newMember ? [...prev.members, newMember] : prev.members,
      chits: [...createdChits, ...prev.chits],
    }));
    const targetMemberId = newMember?.id ?? createdChits[0]?.memberId;
    if (targetMemberId) {
      setActiveTab('people');
      setSelectedPersonId(targetMemberId);
    }
    showToast(
      createdChits.length > 1
        ? `Added ${createdChits.length} chits`
        : 'Chit added'
    );
  };

  const handleUpdateChit = (updated: PersonChit) => {
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => (c.id === updated.id ? updated : c)),
    }));
  };

  const handleDeleteChit = (chitId: string) => {
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.filter((c) => c.id !== chitId),
    }));
    showToast('Chit deleted');
  };

  const handleAddMember = (member: Member) => {
    updateData((prev) => ({
      ...prev,
      isSampleData: false,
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
      chits: prev.chits.filter((c) => c.memberId !== memberId),
    }));
    setSelectedPersonId(null);
    showToast('Person deleted');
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

  const handleAddPayment = (chitId: string, month: number, entry: PaymentEntry) => {
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const existing = c.payments[month] ?? [];
        return {
          ...c,
          payments: {
            ...c.payments,
            [month]: [...existing, entry],
          },
        };
      }),
    }));
    showToast('Payment recorded');
  };

  const handleDeletePayment = (chitId: string, month: number, entryId: string) => {
    updateData((prev) => ({
      ...prev,
      chits: prev.chits.map((c) => {
        if (c.id !== chitId) return c;
        const existing = c.payments[month] ?? [];
        return {
          ...c,
          payments: {
            ...c.payments,
            [month]: existing.filter((e) => e.id !== entryId),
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
    if (window.confirm('Clear demo records and start fresh with your own people and chits?')) {
      setData({
        ...createEmptyData(),
        settings: data.settings,
      });
      setSelectedPersonId(null);
      showToast('Started fresh — tap + to add your first person & chit!');
    }
  };

  const selectedPerson = selectedPersonId
    ? data.members.find((m) => m.id === selectedPersonId) ?? null
    : null;
  const selectedPersonChits = selectedPerson
    ? data.chits.filter((c) => c.memberId === selectedPerson.id)
    : [];
  const selectedPersonLoans = selectedPerson
    ? data.loans.filter((l) => l.memberId === selectedPerson.id)
    : [];

  const collectChit = collectTarget
    ? data.chits.find((c) => c.id === collectTarget.chitId) ?? null
    : null;
  const collectMember = collectChit
    ? data.members.find((m) => m.id === collectChit.memberId) ?? null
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
            <p className="top-bar-subtitle">Owner Ledger • By Person</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className={`icon-btn ${activeTab === 'settings' && !selectedPerson ? 'primary' : ''}`}
            aria-label="Settings and Backup"
            onClick={() => {
              setSelectedPersonId(null);
              setActiveTab(activeTab === 'settings' ? 'home' : 'settings');
            }}
          >
            <Settings size={18} />
          </button>
          <button
            type="button"
            className="icon-btn primary"
            aria-label="Add new chit"
            onClick={() => setAddChitModal({ open: true, memberId: selectedPerson?.id ?? null })}
          >
            <Plus size={20} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="main-content">
        {selectedPerson ? (
          <PersonDetailView
            member={selectedPerson}
            chits={selectedPersonChits}
            loans={selectedPersonLoans}
            organizerName={data.settings.organizerName}
            onBack={() => setSelectedPersonId(null)}
            onUpdateMember={handleUpdateMember}
            onDeleteMember={handleDeleteMember}
            onAddChitForPerson={() => setAddChitModal({ open: true, memberId: selectedPerson.id })}
            onUpdateChit={handleUpdateChit}
            onDeleteChit={handleDeleteChit}
            onOpenCollect={(chitId, month) => setCollectTarget({ chitId, month })}
            onOpenInterestTab={() => {
              setSelectedPersonId(null);
              setActiveTab('interest');
            }}
            onShowToast={showToast}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            data={data}
            onOpenPerson={(id) => {
              setActiveTab('people');
              setSelectedPersonId(id);
            }}
            onOpenPeopleTab={() => setActiveTab('people')}
            onOpenAddChit={() => setAddChitModal({ open: true, memberId: null })}
            onOpenInterest={() => setActiveTab('interest')}
            onQuickCollect={(chitId, month) => setCollectTarget({ chitId, month })}
            onClearSampleData={handleClearSampleData}
          />
        ) : activeTab === 'people' ? (
          <PeopleView
            data={data}
            onOpenPerson={(id) => setSelectedPersonId(id)}
            onAddPerson={handleAddMember}
            onShowToast={showToast}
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
        ) : activeTab === 'charts' ? (
          <ChartsView onShowToast={showToast} />
        ) : (
          <SettingsView
            data={data}
            onUpdateSettings={handleUpdateSettings}
            onReplaceAllData={(next) => {
              setData(next);
              setSelectedPersonId(null);
            }}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Bottom 4-Tab iOS Navigation Bar */}
      <nav className="tab-bar" aria-label="Main navigation">
        {(
          [
            ['home', 'Home', Home],
            ['people', 'People', Users],
            ['interest', 'Interest', Percent],
            ['charts', 'Charts', Calculator],
          ] as Array<[MainTab, string, React.FC<{ size?: number }>]>
        ).map(([key, label, Icon]) => {
          const isActive = activeTab === key && !selectedPerson;
          const isPeopleActive = key === 'people' && Boolean(selectedPerson);
          return (
            <button
              key={key}
              type="button"
              className={`tab-item ${isActive || isPeopleActive ? 'active' : ''}`}
              onClick={() => {
                setSelectedPersonId(null);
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
      <AddChitSheet
        open={addChitModal.open}
        members={data.members}
        defaultMemberId={addChitModal.memberId}
        onClose={() => setAddChitModal({ open: false })}
        onCreateChits={handleCreateChits}
      />

      <PaymentSheet
        open={Boolean(collectTarget)}
        chit={collectChit}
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
