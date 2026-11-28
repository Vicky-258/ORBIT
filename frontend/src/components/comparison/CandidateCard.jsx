import React from 'react';
import EvidenceBadge from '../shared/EvidenceBadge';
import { Award, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';

export default function CandidateCard({
  candidate,
  isWinner,
  slaMs = 100,
  budgetUsd = 250,
  onSelectCandidate,
  isSelected
}) {
  const p95 = candidate.p95 ?? candidate.p95_latency_ms;
  const throughput = candidate.throughput ?? candidate.throughput_achieved_rps;
  const cost = candidate.cost ?? candidate.estimated_monthly_cost_usd;

  const isSlaMet = p95 != null ? p95 <= slaMs : true;
  const isBudgetMet = cost != null && budgetUsd ? cost <= budgetUsd : true;

  // Derive primary advantage & trade-off
  const isSimple = candidate.id?.includes('simple');
  const isCached = candidate.id?.includes('cached');
  const isAsync = candidate.id?.includes('async');

  const advantage = isCached
    ? 'Sub-millisecond read latency via in-memory caching'
    : isAsync
    ? 'Absorbs peak write bursts with zero request drops'
    : 'Minimal operational overhead with single database';

  const tradeoff = isCached
    ? 'Requires cache invalidation synchronization'
    : isAsync
    ? 'Higher latency for synchronous read requests'
    : 'Database connection exhaustion under high concurrency';

  return (
    <div
      onClick={onSelectCandidate}
      className={`rounded-2xl border p-5 sm:p-6 transition-all duration-200 cursor-pointer relative shadow-xs flex flex-col justify-between font-sans ${
        isWinner
          ? 'bg-[var(--surface-container-lowest)] border-[var(--status-active)]/40 hover:border-[var(--status-active)]/60 ring-1 ring-[var(--status-active)]/20'
          : isSelected
          ? 'bg-[var(--surface-container-lowest)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/30'
          : 'bg-[var(--surface-container-lowest)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] hover:bg-[var(--surface-container-low)]'
      }`}
    >
      <div>
        {/* Top Header Badge Row */}
        <div className="flex items-center justify-between gap-2 mb-3">
          {isWinner ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 text-xs font-semibold font-mono">
              <Award className="w-3.5 h-3.5" />
              <span>Recommended Winner</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)] text-[11px] font-medium font-mono">
              Alternative Candidate
            </span>
          )}

          <div className="flex items-center gap-1 text-[11px] font-mono">
            {isSlaMet ? (
              <span className="text-[var(--status-active)] flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> SLA Met
              </span>
            ) : (
              <span className="text-[var(--status-danger)] flex items-center gap-1">
                <XCircle className="w-3 h-3" /> SLA Violated
              </span>
            )}
          </div>
        </div>

        {/* Candidate Title & Topology Summary */}
        <h3 className="text-base font-bold text-[var(--text-primary)] tracking-tight leading-snug mb-1">
          {candidate.name}
        </h3>
        <p className="text-xs text-[var(--text-secondary)] font-mono mb-4 leading-relaxed line-clamp-1">
          {candidate.topology || candidate.topology_summary}
        </p>

        {/* Metric Triad Box */}
        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] mb-4 text-center">
          <div>
            <div className="text-[10px] text-[var(--text-tertiary)] font-medium font-mono">p95 Latency</div>
            <div className={`text-sm font-bold font-mono mt-0.5 ${isSlaMet ? 'text-[var(--status-active)]' : 'text-[var(--status-danger)]'}`}>
              {p95 != null ? `${p95}ms` : '—'}
            </div>
            <div className="text-[9px] text-[var(--text-tertiary)] font-mono">&lt;{slaMs}ms</div>
          </div>

          <div>
            <div className="text-[10px] text-[var(--text-tertiary)] font-medium font-mono">Throughput</div>
            <div className="text-sm font-bold font-mono text-[var(--text-primary)] mt-0.5">
              {throughput != null ? Math.round(throughput) : '—'}
            </div>
            <div className="text-[9px] text-[var(--text-tertiary)] font-mono">RPS verified</div>
          </div>

          <div>
            <div className="text-[10px] text-[var(--text-tertiary)] font-medium font-mono">Est. Cost</div>
            <div className="text-sm font-bold font-mono text-[var(--text-primary)] mt-0.5">
              {cost != null ? `$${cost}` : '—'}
            </div>
            <div className="text-[9px] text-[var(--text-tertiary)] font-mono">/month</div>
          </div>
        </div>

        {/* Key Trade-offs Section */}
        <div className="space-y-1.5 text-xs">
          <div className="flex items-start gap-2">
            <span className="text-[var(--status-active)] font-bold shrink-0">+</span>
            <span className="text-[var(--text-secondary)] leading-snug">{advantage}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-[var(--status-warning)] font-bold shrink-0">−</span>
            <span className="text-[var(--text-tertiary)] leading-snug">{tradeoff}</span>
          </div>
        </div>
      </div>

      {/* Footer Details Prompt */}
      <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-tertiary)] font-mono">
        <span className="text-[11px]">ID: {candidate.id}</span>
        <div className="flex items-center gap-1 text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] transition-colors">
          <span>Inspect Deep-Dive</span>
          <ArrowRight className="w-3 h-3" />
        </div>
      </div>
    </div>
  );
}
