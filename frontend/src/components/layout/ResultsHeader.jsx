import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ArrowLeft,
  Layers,
  Award,
  ShieldCheck,
  Terminal,
  Activity,
  Sliders,
  AlertTriangle,
  RotateCcw,
  Sun,
  Moon,
  Download,
  MessageSquare,
  Share2,
  Check,
} from 'lucide-react';
import OrbitLogo from '../shared/OrbitLogo';

export default function ResultsHeader() {
  const {
    goToChat,
    askInChatWithContext,
    goToPrompt,
    activeTab,
    setActiveTab,
    response,
    workloadInputs,
    isStale,
    handleRunWorkflow,
    loading,
    setIsPromptModalOpen,
    setIsStressModalOpen,
    theme,
    toggleTheme,
    createShareLink,
    isSharedView,
  } = useApp();

  const [shareCopied, setShareCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const handleShare = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const shareUrl = await createShareLink();
      if (shareUrl && navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch (e) {
      console.error('Failed to share blueprint:', e);
    } finally {
      setIsSharing(false);
    }
  };

  const candidatesCount = response?.candidates?.length || response?.decision_result?.candidates?.length || 3;
  const decisionWorkload = response?.decision_result?.workload || response?.workload || {};

  const qps = workloadInputs.qps || decisionWorkload.request_rate_rps || 500;
  const slaMs = workloadInputs.p95_sla_ms || decisionWorkload.p95_latency_target_ms || 100;
  const readPct = Math.round((workloadInputs.read_ratio ?? decisionWorkload.read_ratio ?? 0.85) * 100);
  const writePct = Math.round((workloadInputs.write_ratio ?? decisionWorkload.write_ratio ?? 0.15) * 100);

  const NAV_ITEMS = [
    { id: 'blueprint', label: 'Overview & Blueprint', icon: Award },
    { id: 'compare', label: `Compare Options (${candidatesCount})`, icon: Layers },
    { id: 'technical', label: 'Technical Proof', icon: ShieldCheck },
  ];

  return (
    <header className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)]/95 backdrop-blur-md px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 shrink-0 z-20 overflow-x-auto scrollbar-none">
      {/* Left: Back to Chat + Breadcrumb */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={goToChat}
          className="h-8 px-3 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer flex items-center gap-1.5 shadow-xs whitespace-nowrap shrink-0"
          title="Return to conversational chat (Esc)"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const rec = response?.recommendation || {};
            const candidates = response?.candidates || [];
            const winner = rec.winner || candidates.find((c) => c.id === rec.winner_id) || candidates[0];
            const title = winner?.name || rec?.winner_name || 'Recommended Architecture';
            const p95 = winner?.p95 ?? winner?.p95_latency_ms ?? '—';
            const cost = winner?.cost ?? winner?.estimated_monthly_cost_usd ?? '—';
            askInChatWithContext({
              id: winner?.id || 'workspace',
              title,
              subtitle: `${p95} ms p95 · ${qps} RPS · $${cost}/mo`,
              topology: winner?.topology || winner?.topology_summary,
              sourceTab: activeTab,
              isWinner: true,
            });
          }}
          className="h-8 px-3 rounded-full border border-[var(--border-focus)]/40 bg-[var(--accent-highlight)] hover:bg-[var(--accent-primary)] text-xs font-semibold text-[var(--accent-primary)] hover:text-[var(--text-on-accent)] transition-all cursor-pointer flex items-center gap-1.5 shadow-xs whitespace-nowrap shrink-0"
          title="Return to Chat with active architecture context pinned"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Ask in Chat</span>
        </button>

        <div className="flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)] shrink-0 whitespace-nowrap">
          <OrbitLogo size={18} className="w-4 h-4 shrink-0" />
          <span className="font-bold text-xs tracking-tight text-[var(--text-primary)]">ORBIT</span>
          <span className="text-[11px] text-[var(--text-tertiary)] font-mono hidden md:inline">/ Architecture Workspace</span>
        </div>
      </div>

      {/* Center: Clean Linear-Style Tab Switcher */}
      <nav className="inline-flex items-center gap-1 bg-[var(--surface-container-mid)] p-1 rounded-full border border-[var(--border-subtle)] shadow-inner shrink-0 whitespace-nowrap">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)]/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Workload Parameters, Theme Toggle, & AI Prompt CTA */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 whitespace-nowrap">
        {/* Workload Parameter Pill */}
        <div
          onClick={goToPrompt}
          className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--surface-container-mid)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] font-mono hover:border-[var(--border-muted)] cursor-pointer transition-colors shadow-xs"
          title="Operational constraints evaluated in SimPy. Click to modify in Tuning Studio."
        >
          <Activity className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
          <span>{qps} RPS</span>
          <span className="text-[var(--text-tertiary)]">·</span>
          <span>&lt;{slaMs}ms</span>
          <span className="text-[var(--text-tertiary)]">·</span>
          <span>{readPct}R/{writePct}W</span>
        </div>

        {/* Stale Badge if inputs changed */}
        {isStale && (
          <div
            onClick={goToPrompt}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--status-warning)]/10 border border-[var(--status-warning)]/20 text-[var(--status-warning)] text-xs font-medium cursor-pointer"
            title="Inputs modified. Click to view or re-run."
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Modified</span>
          </div>
        )}

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          className="p-1.5 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-xs"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--status-warning)]" /> : <Moon className="w-4 h-4 text-[var(--accent-primary)]" />}
        </button>

        {/* Share Blueprint CTA */}
        <button
          type="button"
          onClick={handleShare}
          disabled={isSharing || !response}
          className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 ${
            shareCopied
              ? 'bg-[var(--status-active)]/15 border-[var(--status-active)]/40 text-[var(--status-active)]'
              : 'bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[var(--text-primary)]'
          }`}
          title={isSharedView ? 'Copy shareable blueprint link' : 'Save snapshot & copy shareable URL'}
        >
          {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
          <span className="hidden sm:inline">{shareCopied ? 'Link Copied' : 'Share'}</span>
        </button>

        {/* Export Production Artifacts CTA */}
        <button
          type="button"
          onClick={() => setIsPromptModalOpen(true)}
          className="h-8 px-3.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95"
          title="Export ADR-001.md, docker-compose.yml, and AI implementation specifications"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Export Artifacts</span>
        </button>
      </div>
    </header>
  );
}
