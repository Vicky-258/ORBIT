import React, { useEffect, useState, Suspense, lazy } from 'react';
import { useApp } from './context/AppContext';
import { getAuthConfig, authMe, authLogout, setAuthToken } from './api/client';

import AppHeader from './components/layout/AppHeader';
import ChatInterface from './components/chat/ChatInterface';
import AuthScreen from './components/auth/AuthScreen';
import LoadingState from './components/shared/LoadingState';
import ErrorState from './components/shared/ErrorState';
import EmptyState from './components/shared/EmptyState';
import Tooltip from './components/shared/Tooltip';
import { Award, Layers, ShieldCheck, Activity } from 'lucide-react';

const PromptStudio = lazy(() => import('./components/prompt/PromptStudio'));
const WorkloadDrawer = lazy(() => import('./components/workload/WorkloadDrawer'));
const ImplementationPromptModal = lazy(() => import('./components/blueprint/ImplementationPromptModal'));
const WhatIfStressTester = lazy(() => import('./components/stress/WhatIfStressTester'));
const ArchitectureBlueprint = lazy(() => import('./components/blueprint/ArchitectureBlueprint'));
const CompareOptions = lazy(() => import('./components/comparison/CompareOptions'));
const TechnicalProof = lazy(() => import('./components/evidence/TechnicalProof'));
const FeatureManager = lazy(() => import('./features/FeatureManager'));

const WORKSPACE_CACHE_KEYS = [
  'orbit_conversations_v4',
  'orbit_active_snapshot_v1',
  'orbit_conversations_v1',
  'orbit_active_conv_v1',
];

function clearLocalWorkspaceCache() {
  try {
    WORKSPACE_CACHE_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const {
    viewMode,
    goToChat,
    goToPrompt,
    activeTab,
    setActiveTab,
    loading,
    error,
    response,
    handleRunWorkflow,
    isStressModalOpen,
    setIsStressModalOpen,
    workspaceLayout,
    hasGeneratedResult,
    audienceMode,
  } = useApp();

  const [authChecked, setAuthChecked] = useState(false);
  const [isColdStarting, setIsColdStarting] = useState(false);
  const [requireAuth, setRequireAuth] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    let active = true;
    const coldTimer = setTimeout(() => {
      if (active) setIsColdStarting(true);
    }, 1500);
    Promise.all([getAuthConfig(), authMe()])
      .then(([cfg, user]) => {
        if (!active) return;
        setRequireAuth(Boolean(cfg?.require_auth));
        if (!user) setAuthToken('');
        setAuthUser(user || null);
      })
      .catch(() => {
        if (active) setRequireAuth(false);
      })
      .finally(() => {
        clearTimeout(coldTimer);
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
      clearTimeout(coldTimer);
    };
  }, []);

  const handleLogout = async () => {
    await authLogout();
    clearLocalWorkspaceCache();
    try {
      localStorage.removeItem('orbit_last_auth_email');
    } catch {
      // ignore
    }
    setAuthUser(null);
    window.location.reload();
  };

  // Keyboard shortcut: Esc closes Tuning Studio back to workspace
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && viewMode === 'prompt') {
        goToChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode, goToChat]);

  const candidatesCount = response?.candidates?.length || 3;

  const CANVAS_TABS = [
    {
      id: 'blueprint',
      label: audienceMode === 'builder' ? 'Your Blueprint' : 'Overview & Blueprint',
      icon: Award,
      tip: 'Interactive traffic map, speed & cost estimates, and stack breakdown for the selected design.',
    },
    {
      id: 'compare',
      label: audienceMode === 'builder' ? `Compare Plans (${candidatesCount})` : `Compare Options (${candidatesCount})`,
      icon: Layers,
      tip: 'Compare Simple, Cached, and Async setups side-by-side and switch the active selection.',
    },
    {
      id: 'technical',
      label: audienceMode === 'builder' ? 'Under the Hood' : 'Technical Proof',
      icon: ShieldCheck,
      tip: 'Agent investigation steps, calibrated database models, and simulation assumptions.',
    },
  ];

  // Optional auth gate for public POC deployments (ORBIT_REQUIRE_AUTH=true)
  if (!authChecked) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        {isColdStarting ? (
          <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] font-mono tracking-[0.06em] text-[var(--text-secondary)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--tel-warn)] animate-pulse shrink-0" aria-hidden="true" />
            <span>WAKING SIMULATION ENGINE · COLD START</span>
          </div>
        ) : (
          <LoadingState
            message="Initializing workspace..."
            subtitle="Connecting to the ORBIT API and hydrating component catalog."
          />
        )}
      </div>
    );
  }
  if ((requireAuth && !authUser) || showAuthModal) {
    return (
      <AuthScreen
        onAuthenticated={(user) => {
          try {
            const prevEmail = localStorage.getItem('orbit_last_auth_email');
            if (user?.email && prevEmail !== user.email) {
              clearLocalWorkspaceCache();
              localStorage.setItem('orbit_last_auth_email', user.email);
            }
          } catch {
            // ignore
          }
          setAuthUser(user);
          setShowAuthModal(false);
          window.location.reload();
        }}
      />
    );
  }

  // Optional Manual Tuning Studio
  if (viewMode === 'prompt') {
    return (
      <div className="h-screen w-screen flex flex-col bg-[var(--surface-base)] text-[var(--text-primary)] overflow-hidden font-sans">
        <AppHeader authUser={authUser} onLogout={handleLogout} onOpenAuth={() => setShowAuthModal(true)} />
        <div className="flex-1 min-h-0 overflow-hidden">
          <Suspense fallback={<LoadingState message="Loading Tuning Studio..." />}>
            <PromptStudio />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <ImplementationPromptModal />
          <FeatureManager />
          {isStressModalOpen && (
            <WhatIfStressTester isModal={true} onClose={() => setIsStressModalOpen(false)} />
          )}
        </Suspense>
      </div>
    );
  }

  const showSplit = hasGeneratedResult && workspaceLayout === 'split';
  const showChat = !hasGeneratedResult || workspaceLayout === 'chat' || showSplit;
  const showCanvas = hasGeneratedResult && (workspaceLayout === 'canvas' || showSplit);

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--desk-base)] text-[var(--primary-ink)] overflow-hidden font-sans">
      <AppHeader authUser={authUser} onLogout={handleLogout} onOpenAuth={() => setShowAuthModal(true)} />

      {/* Physical Sheet Hierarchy: Primary Sheet (Chat) + Elevated Folio (Comparison / Blueprint) */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-[var(--desk-base)]">
        {/* Left Pane: Primary Sheet (AI Architect Thread) */}
        <section
          className={`h-full min-h-0 flex flex-col bg-[var(--primary-sheet)] overflow-hidden transition-[width,opacity,transform] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showChat
              ? showSplit
                ? 'w-full lg:w-[36%] xl:w-[34%] border-r border-[var(--hairline-border)]'
                : 'w-full'
              : 'w-0 opacity-0 pointer-events-none'
          }`}
        >
          <ChatInterface embeddedInWorkbench={showSplit} />
        </section>

        {/* Right Pane: Elevated Folio (Comparison & Blueprint Workspace) */}
        {hasGeneratedResult && (
          <section
            className={`h-full min-h-0 flex flex-col bg-[var(--elevated-folio)] overflow-hidden transition-[width,opacity,transform] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              showCanvas
                ? showSplit
                  ? 'hidden lg:flex lg:w-[64%] xl:w-[66%] animate-folio-slide shadow-[var(--shadow-folio)]'
                  : 'flex w-full animate-folio-slide'
                : 'w-0 opacity-0 pointer-events-none'
            }`}
          >
            {/* Compact Folio Sub-Navigation (Underline Tabs on Subtle Recess) */}
            <div className="px-4 sm:px-6 border-b border-[var(--hairline-border)] bg-[var(--subtle-recess)] flex items-center justify-between gap-3 shrink-0">
              <nav aria-label="Results section" className="flex items-center gap-4 -mb-px">
                {CANVAS_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <Tooltip key={tab.id} content={tab.tip} align="start">
                      <button
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`py-2.5 border-b-2 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[var(--signal-emerald)] text-[var(--primary-ink)]'
                            : 'border-transparent text-[var(--secondary-ink)] hover:text-[var(--primary-ink)]'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 ${active ? 'text-[var(--signal-emerald)]' : ''}`} />
                        <span>{tab.label}</span>
                      </button>
                    </Tooltip>
                  );
                })}
              </nav>

              <Tooltip content="Simulate 2×–5× traffic spikes, write bursts, and cache drops." align="end">
                <button
                  type="button"
                  onClick={() => setIsStressModalOpen(true)}
                  className="btn-orbital-secondary h-7 px-2.5 text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 bg-[var(--elevated-folio)]"
                >
                  <Activity className="w-3 h-3" />
                  <span>{audienceMode === 'builder' ? 'Viral Spike Test' : 'Stress Simulator'}</span>
                </button>
              </Tooltip>
            </div>

            {/* Scrollable Blueprint / Compare / Proof Canvas */}
            <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 min-h-0">
              <div className="max-w-5xl mx-auto">
                {loading ? (
                  <LoadingState message="Testing your architecture under simulated traffic..." />
                ) : error ? (
                  <ErrorState error={error} onRetry={() => handleRunWorkflow()} />
                ) : !response ? (
                  <EmptyState onGoToPrompt={goToPrompt} />
                ) : (
                  <Suspense fallback={<LoadingState message="Loading Architecture View..." />}>
                    <div key={activeTab} className="animate-orbit-enter">
                      {activeTab === 'blueprint' && <ArchitectureBlueprint />}
                      {activeTab === 'compare' && <CompareOptions />}
                      {activeTab === 'technical' && <TechnicalProof />}
                    </div>
                  </Suspense>
                )}
              </div>
            </main>
          </section>
        )}
      </div>

      {/* Global Drawers & Modals */}
      <Suspense fallback={null}>
        <WorkloadDrawer />
        <ImplementationPromptModal />
        <FeatureManager />
        {isStressModalOpen && (
          <WhatIfStressTester isModal={true} onClose={() => setIsStressModalOpen(false)} />
        )}
      </Suspense>
    </div>
  );
}
