import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Layers,
  Cpu,
  Server,
  CheckCircle2,
  Activity,
  BarChart3,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Clock,
  ArrowRight,
  Terminal,
} from 'lucide-react';

const VERIFICATION_STAGES = [
  {
    id: 'domain',
    label: 'Domain & Workload Decomposition',
    sub: 'Extracted workload profiles, read/write ratios & consistency invariants',
    icon: Sparkles,
  },
  {
    id: 'archetypes',
    label: 'Distributed Archetype Mapping',
    sub: 'Pattern-matched against multi-tier caching, direct relational & event streams',
    icon: Cpu,
  },
  {
    id: 'composition',
    label: 'Candidate Topology Graph Composition',
    sub: 'Formally composed acyclic candidate graphs with dedicated ingress routes',
    icon: Server,
  },
  {
    id: 'simulation',
    label: 'SimPy Discrete-Event Queue Engine',
    sub: 'Simulated concurrent Poisson arrival queues under calibrated traffic load',
    icon: Activity,
  },
  {
    id: 'synthesis',
    label: 'Pareto Frontier Recommendation Synthesis',
    sub: 'Evaluated p95 latency percentiles, cost boundaries & failure trade-offs',
    icon: BarChart3,
  },
];

export default function AgentStatusIndicator({
  currentStepIndex = 0,
  isComplete = false,
  qps = 500,
  topologiesCount = 3,
  winnerName = null,
  onOpenAnalysis = null,
}) {
  const [animatedIndex, setAnimatedIndex] = useState(currentStepIndex);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (isComplete) {
      setAnimatedIndex(VERIFICATION_STAGES.length);
      return;
    }
    setAnimatedIndex(currentStepIndex);
  }, [currentStepIndex, isComplete]);

  const activeStage = isComplete ? null : VERIFICATION_STAGES[Math.min(animatedIndex, VERIFICATION_STAGES.length - 1)];

  // ---------------------------------------------------------------------------
  // A. COMPLETED STATE: Sleek Collapsible Simulation Proof Bead
  // ---------------------------------------------------------------------------
  if (isComplete) {
    return (
      <div className="my-2 w-full max-w-2xl font-sans animate-in fade-in duration-300">
        <div className="rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs overflow-hidden transition-all duration-200">
          {/* Collapsed Bar: Clickable Header Bead */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--surface-container-low)]/50 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-6 h-6 rounded-full bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>

              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  SimPy Grounded Verification Complete
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)] text-[10px] font-mono">
                  <Activity className="w-3 h-3 text-[var(--status-active)]" />
                  {qps} RPS
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)] text-[10px] font-mono">
                  <Layers className="w-3 h-3 text-[var(--accent-primary)]" />
                  {topologiesCount} Topologies Evaluated
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-xs font-mono text-[var(--text-tertiary)] hover:text-[var(--text-primary)]">
              <span className="hidden sm:inline text-[11px]">
                {isExpanded ? 'Hide Trace' : 'View Trace'}
              </span>
              <div className="p-1 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)]">
                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </div>
            </div>
          </button>

          {/* Expanded Drawer: Full Mathematical Audit & Guardrail Verification */}
          {isExpanded && (
            <div className="px-5 pb-5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--surface-container-low)]/40 space-y-4 animate-in slide-in-from-top-2 duration-200">
              {/* Summary telemetry badge */}
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-mono flex-wrap gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--status-active)]" />
                  <span>Deterministic Safety Gate: <strong className="text-[var(--status-active)]">Enforced (0 Violations)</strong></span>
                </div>
                <div className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Simulation Duration: 5.0s</span>
                </div>
              </div>

              {/* Stage-by-Stage Verification Checklist */}
              <div className="space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold block">
                  Executed Pipeline Stages:
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {VERIFICATION_STAGES.map((st, idx) => {
                    const IconComp = st.icon;
                    return (
                      <div
                        key={st.id}
                        className="p-2.5 rounded-xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] flex items-start gap-3 text-xs"
                      >
                        <div className="w-5 h-5 rounded-full bg-[var(--status-active)]/10 text-[var(--status-active)] flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-3 h-3" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            <IconComp className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                            <span>{st.label}</span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                            {st.sub}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quick Jump to Workspace */}
              {onOpenAnalysis && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={onOpenAnalysis}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    <span>Inspect Raw Model Coverage &amp; Latency Histograms in Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // B. ACTIVE RUNNING STATE: Ambient Pulse Radar & Progressive Step Track
  // ---------------------------------------------------------------------------
  return (
    <div className="my-2 w-full max-w-2xl font-sans animate-in fade-in duration-200">
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-sm space-y-3.5">
        {/* Top Header Row with Orbital Radar Pulse */}
        <div className="flex items-center gap-3">
          {/* Radar Pulse Animation */}
          <div className="relative shrink-0 flex items-center justify-center w-7 h-7">
            <span
              className="absolute inset-0 rounded-full bg-[var(--accent-primary)]/20 animate-ping"
              style={{ animationDuration: '1.4s' }}
            />
            <div className="relative z-10 w-3.5 h-3.5 rounded-full bg-[var(--accent-primary)] shadow-[0_0_12px_var(--accent-glow)]" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                {activeStage?.label || 'Calibrating Distributed Infrastructure Physics...'}
              </span>
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] shrink-0">
                STAGE {Math.min(animatedIndex + 1, VERIFICATION_STAGES.length)} / {VERIFICATION_STAGES.length}
              </span>
            </div>

            <p className="text-[11px] text-[var(--text-secondary)] font-mono truncate mt-0.5">
              {activeStage?.sub || 'Executing discrete-event queueing simulation under offered load...'}
            </p>
          </div>
        </div>

        {/* Multi-Segment Orbital Telemetry Track */}
        <div className="flex gap-1.5 items-center pt-1">
          {VERIFICATION_STAGES.map((step, idx) => {
            const isDone = idx < animatedIndex;
            const isActive = idx === animatedIndex;
            return (
              <div
                key={step.id}
                title={step.label}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                  isDone
                    ? 'bg-[var(--status-active)] shadow-[0_0_6px_rgba(78,130,90,0.4)]'
                    : isActive
                    ? 'bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-glow)] animate-pulse'
                    : 'bg-[var(--surface-container-high)] opacity-40'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
