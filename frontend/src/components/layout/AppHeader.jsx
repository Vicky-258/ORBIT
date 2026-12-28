import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Columns2,
  MessageSquare,
  LayoutDashboard,
  Sun,
  Moon,
  Share2,
  Copy,
  Check,
  Download,
  ChevronDown,
  Gauge,
  Sliders,
  LogOut,
} from 'lucide-react';
import OrbitLogo from '../shared/OrbitLogo';
import Tooltip from '../shared/Tooltip';
import { translateArchitectureTitle } from '../../utils/plainEnglish';

const BAND_OPTIONS = [
  {
    id: 'free_guard',
    name: 'Free Guard',
    desc: 'Elastic burst when needed, daily quota & fuzzy cache.',
    badge: 'Default',
  },
  {
    id: 'standard',
    name: 'Standard',
    desc: 'Balanced reasoning depth with 2,000 daily calls.',
    badge: 'Balanced',
  },
  {
    id: 'unlimited',
    name: 'Pro Unlimited',
    desc: 'Maximum reasoning depth & tool rounds, no cache.',
    badge: 'Max',
  },
];

export default function AppHeader({ authUser = null, onLogout = null, onOpenAuth = null }) {
  const {
    response,
    selectedArchitecture,
    workspaceLayout,
    setWorkspaceLayout,
    hasGeneratedResult,
    audienceMode,
    setAudienceMode,
    usageBandStatus,
    changeUsageBand,
    refreshUsageBand,
    backendConnected,
    theme,
    toggleTheme,
    createShareLink,
    setIsPromptModalOpen,
    goToPrompt,
    viewMode,
    goToChat,
  } = useApp();

  const [shareCopied, setShareCopied] = useState(false);
  const [chatCopied, setChatCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [bandMenuOpen, setBandMenuOpen] = useState(false);
  const bandRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (bandRef.current && !bandRef.current.contains(e.target)) {
        setBandMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const rec = response?.recommendation || {};
  const rawTitle = selectedArchitecture?.name || rec?.winner_name || 'New Project';
  const projectTitle =
    audienceMode === 'builder' ? translateArchitectureTitle(rawTitle) : rawTitle;

  const activeBand = usageBandStatus?.band || 'free_guard';
  const dailyCalls = usageBandStatus?.daily_calls ?? 0;
  const dailyBudget = usageBandStatus?.config?.daily_llm_budget ?? 400;
  const usagePct = Math.min(100, Math.round((dailyCalls / Math.max(1, dailyBudget)) * 100));
  const cacheHits = (usageBandStatus?.stats?.cache_hits ?? 0) + (usageBandStatus?.stats?.fuzzy_cache_hits ?? 0);
  const activeCooldowns = usageBandStatus?.active_cooldowns_seconds || {};
  const hasCooldown = Object.keys(activeCooldowns).length > 0;

  const handleShare = async () => {
    if (isSharing || !response) return;
    setIsSharing(true);
    try {
      const shareUrl = await createShareLink();
      if (shareUrl && navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2200);
    } catch (e) {
      console.error('Failed to share blueprint:', e);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <header className="h-12 border-b border-[var(--hairline-border)] bg-[var(--primary-sheet)] px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 shrink-0 z-30 overflow-hidden">
      {/* Left: Brand & Project Title */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={goToChat}
          className="flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer"
          title="ORBIT Home"
        >
          <OrbitLogo size={18} className="w-4.5 h-4.5 shrink-0" />
          <span className={`font-semibold text-xs tracking-[0.06em] text-[var(--text-primary)] ${hasGeneratedResult ? 'hidden sm:inline' : ''}`}>
            ORBIT
          </span>
        </button>

        <span className="text-[var(--border-muted)] hidden sm:inline">/</span>

        <div className="hidden sm:flex items-center gap-2 min-w-0">
          <span className="text-xs text-[var(--text-secondary)] truncate max-w-[200px] lg:max-w-[300px] xl:max-w-[380px]">
            {hasGeneratedResult ? projectTitle : 'Drafting Desk'}
          </span>
          <span
            className="w-1.5 h-1.5 rounded-[2px] shrink-0"
            style={{ backgroundColor: backendConnected ? 'var(--signal-emerald)' : 'var(--status-warning)' }}
            title={backendConnected ? 'Engine connected' : 'Engine offline'}
          />
        </div>
      </div>

      {/* Center: Layout & Audience Mode */}
      <div className="flex items-center gap-2 shrink-0">
        {hasGeneratedResult && viewMode !== 'prompt' && (
          <div
            role="group"
            aria-label="Workspace view"
            className="inline-flex items-center rounded border border-[var(--hairline-border)] bg-[var(--subtle-recess)] p-0.5"
          >
            {[
              { id: 'split', label: 'Split', icon: Columns2, desktopOnly: true, tip: 'Show AI chat and Results workspace side-by-side' },
              { id: 'chat', label: 'Chat', icon: MessageSquare, desktopOnly: false, tip: 'Focus on the AI Architect conversation' },
              { id: 'canvas', label: 'Results', icon: LayoutDashboard, desktopOnly: false, tip: 'Focus on the full-width Blueprint & Comparison results' },
            ].map((item) => {
              const Icon = item.icon;
              const active = workspaceLayout === item.id;
              return (
                <Tooltip key={item.id} content={item.tip}>
                  <button
                    type="button"
                    onClick={() => setWorkspaceLayout(item.id)}
                    className={`${item.desktopOnly ? 'hidden lg:flex' : 'flex'} px-2 sm:px-2.5 py-1 rounded-[5px] text-[11px] font-medium items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-active)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                        : item.id === 'chat' && workspaceLayout === 'split'
                        ? 'bg-[var(--bg-active)] lg:bg-transparent text-[var(--text-primary)] lg:text-[var(--text-secondary)] border border-[var(--border-strong)] lg:border-transparent'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>{item.label}</span>
                  </button>
                </Tooltip>
              );
            })}
          </div>
        )}

        <div className="hidden sm:inline-flex items-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-0.5">
          <Tooltip content="Plain-English outcomes, user capacity, and monthly cost">
            <button
              type="button"
              onClick={() => setAudienceMode('builder')}
              className={`px-2.5 py-1 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                audienceMode === 'builder'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)] border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              Builder
            </button>
          </Tooltip>
          <Tooltip content="Technical SimPy p95 latency, RPS, and provenance details">
            <button
              type="button"
              onClick={() => setAudienceMode('engineer')}
              className={`px-2.5 py-1 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                audienceMode === 'engineer'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)] border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent'
              }`}
            >
              Engineer
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Right: AI Plan, Theme, Share, Export */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <div className="relative hidden sm:block" ref={bandRef}>
          <button
            type="button"
            onClick={() => {
              const next = !bandMenuOpen;
              setBandMenuOpen(next);
              if (next) refreshUsageBand();
            }}
            className="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] hover:border-[var(--border-muted)] bg-[var(--surface-base)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
            title="AI Plan & Daily Quota"
          >
            <Gauge className="w-3 h-3" />
            <span className="hidden lg:inline">
              {BAND_OPTIONS.find((b) => b.id === activeBand)?.name || 'Free Guard'}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-[var(--text-tertiary)] hidden xl:inline">
              {dailyCalls}/{dailyBudget}
            </span>
            <ChevronDown className="w-3 h-3 text-[var(--text-tertiary)]" />
          </button>

          {bandMenuOpen && (
            <div className="animate-orbit-pop absolute right-0 mt-1.5 w-72 rounded-lg bg-[var(--elevated-folio)] border border-[var(--hairline-border)] shadow-[var(--shadow-folio)] p-3 space-y-2.5 z-50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  AI Reasoning Plan
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[var(--text-tertiary)]">
                  {usagePct}% used today
                </span>
              </div>

              <div className="space-y-1">
                <div className="h-1 w-full rounded-[2px] bg-[var(--subtle-recess)] overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, usagePct)}%`,
                      backgroundColor: usagePct > 90 ? 'var(--status-danger)' : 'var(--accent-primary)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--text-tertiary)] font-mono tabular-nums">
                  <span>{cacheHits} cached saves</span>
                  <span>{hasCooldown ? 'Cooldown active' : 'Burst ready'}</span>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded">
                {BAND_OPTIONS.map((opt) => {
                  const selected = activeBand === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={async () => {
                        await changeUsageBand(opt.id);
                        setBandMenuOpen(false);
                      }}
                      className={`w-full text-left p-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent-highlight)]'
                          : 'hover:bg-[var(--surface-container-high)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[var(--text-primary)]">
                          {opt.name}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text-tertiary)]">
                          {selected ? 'Active' : opt.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {audienceMode === 'engineer' && (
          <button
            type="button"
            onClick={goToPrompt}
            className="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Manual Tuning Studio"
          >
            <Sliders className="w-3 h-3" />
            <span className="hidden xl:inline">Tune</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Daylight Vellum (Light)' : 'Switch to Black Vellum (Dark)'}
          className="h-7 w-7 rounded border border-[var(--hairline-border)] hover:border-[var(--border-muted)] text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        {hasGeneratedResult && (
          <>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('orbit:copy-chat'));
                setChatCopied(true);
                setTimeout(() => setChatCopied(false), 1800);
              }}
              className="h-7 px-2 rounded-[6px] border border-transparent hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              title="Copy conversation transcript as Markdown"
            >
              {chatCopied ? (
                <Check className="w-3.5 h-3.5 text-[var(--tel-pass)]" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span className="hidden lg:inline">{chatCopied ? 'Copied' : 'Copy Chat'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              disabled={isSharing || !response}
              className="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="Copy shareable link"
            >
              {shareCopied ? (
                <Check className="w-3.5 h-3.5 text-[var(--status-active)]" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden lg:inline">{shareCopied ? 'Copied' : 'Share'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPromptModalOpen(true)}
              className="btn-orbital-primary h-7 px-3 text-[11px] flex items-center gap-1.5 cursor-pointer"
              title="Export Docker Compose, ADR, and AI Coding Spec"
            >
              <Download className="w-3 h-3" />
              <span className="hidden sm:inline">Export Spec</span>
            </button>
          </>
        )}
        {authUser && onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            title={`Signed in as ${authUser.email} — Click to sign out`}
            className="h-7 px-2 rounded-md border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="max-w-[120px] truncate">{authUser.email}</span>
            <LogOut className="w-3 h-3" />
          </button>
        ) : onOpenAuth ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hidden sm:flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            Sign In
          </button>
        ) : null}
      </div>
    </header>
  );
}
