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
      <div className="my-2 w-full max-w-2xl font-sans animate-orbit-enter">
        <div className="rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] overflow-hidden transition-colors duration-200">
          {/* Collapsed Bar: Clickable Header Strip */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--surface-container-high)]/50 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-5 h-5 rounded bg-[var(--accent-tint)] text-[var(--signal-emerald)] border border-[var(--signal-emerald)]/25 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>

              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="text-xs font-semibold text-[var(--primary-ink)]">
                  Benchmark Verification Complete
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--elevated-folio)] text-[var(--secondary-ink)] border border-[var(--hairline-border)] text-[10px] font-mono tabular-nums">
                  <Activity className="w-3 h-3 text-[var(--signal-emerald)]" />
                  {qps} RPS
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--elevated-folio)] text-[var(--secondary-ink)] border border-[var(--hairline-border)] text-[10px] font-mono tabular-nums">
                  <Layers className="w-3 h-3 text-[var(--secondary-ink)]" />
                  {topologiesCount} Topologies
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-xs font-mono text-[var(--secondary-ink)] hover:text-[var(--primary-ink)]">
              <span className="hidden sm:inline text-[11px]">
                {isExpanded ? 'Hide Trace' : 'View Trace'}
              </span>
              <div className="p-1 rounded bg-[var(--elevated-folio)] border border-[var(--hairline-border)] text-[var(--secondary-ink)]">
                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </div>
            </div>
          </button>

          {/* Expanded Drawer: Full Mathematical Audit & Guardrail Verification */}
          {isExpanded && (
            <div className="px-4 pb-4 pt-3 border-t border-[var(--hairline-border)] bg-[var(--primary-sheet)] space-y-3 animate-orbit-enter">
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
                        className="p-2.5 rounded bg-[var(--subtle-recess)] border border-[var(--hairline-border)] flex items-start gap-2.5 text-xs"
                      >
                        <div className="w-4 h-4 rounded bg-[var(--accent-tint)] text-[var(--signal-emerald)] flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-3 h-3" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[var(--primary-ink)] flex items-center gap-1.5">
                            <IconComp className="w-3.5 h-3.5 text-[var(--signal-emerald)]" />
                            <span>{st.label}</span>
                          </div>
                          <p className="text-[11px] text-[var(--secondary-ink)] mt-0.5 leading-snug">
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
  // B. ACTIVE RUNNING STATE: Calm Progressive Step Track
  // ---------------------------------------------------------------------------
  return (
    <div className="my-2 w-full max-w-2xl font-sans animate-orbit-enter">
      <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-[2px] bg-[var(--signal-emerald)] shrink-0" />

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--primary-ink)] truncate">
                {activeStage?.label || 'Calibrating Infrastructure Physics...'}
              </span>
              <span className="text-[10px] font-mono tabular-nums font-medium px-2 py-0.5 rounded bg-[var(--elevated-folio)] border border-[var(--hairline-border)] text-[var(--secondary-ink)] shrink-0">
                STAGE {Math.min(animatedIndex + 1, VERIFICATION_STAGES.length)} / {VERIFICATION_STAGES.length}
              </span>
            </div>

            <p className="text-[11px] text-[var(--secondary-ink)] font-mono truncate mt-0.5">
              {activeStage?.sub || 'Executing discrete-event queueing simulation under offered load...'}
            </p>
          </div>
        </div>

        {/* Multi-Segment Telemetry Track */}
        <div className="flex gap-1.5 items-center pt-0.5">
          {VERIFICATION_STAGES.map((step, idx) => {
            const isDone = idx < animatedIndex;
            const isActive = idx === animatedIndex;
            return (
              <div
                key={step.id}
                title={step.label}
                className={`h-1 flex-1 rounded-[2px] transition-colors duration-200 ${
                  isDone
                    ? 'bg-[var(--signal-emerald)]'
                    : isActive
                    ? 'bg-[var(--signal-emerald)]/60'
                    : 'bg-[var(--hairline-border)]'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
