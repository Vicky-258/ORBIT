import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import EvidenceBadge from '../shared/EvidenceBadge';
import Tooltip from '../shared/Tooltip';
import {
  translateLatency,
  translateLoad,
  translateBudget,
  translateArchitectureTitle,
} from '../../utils/plainEnglish';

export default function RecommendationHero({ winner, recommendation = {}, workload = {} }) {
  const { audienceMode, selectedArchitectureId } = useApp();
  const isBuilder = audienceMode === 'builder';
  const [copiedBlueprint, setCopiedBlueprint] = useState(false);

  const isRecommended = !recommendation?.winner_id || winner?.id === recommendation.winner_id;
  const rawTitle =
    winner?.name ||
    recommendation?.winner_name ||
    recommendation?.selected_architecture_name ||
    'Selected Architecture';
  const title = isBuilder ? translateArchitectureTitle(rawTitle) : rawTitle;
  const topology = winner?.topology || winner?.topology_summary || '—';

  const slaMs = workload.p95_sla_ms ?? workload.p95_latency_target_ms ?? null;
  const budgetUsd = workload.budget_usd ?? workload.max_monthly_budget_usd ?? null;
  const qps = workload.qps ?? workload.request_rate_rps ?? null;

  const p95Val = winner?.p95 ?? winner?.p95_latency_ms ?? null;
  const throughputVal = winner?.throughput ?? winner?.throughput_achieved_rps ?? null;
  const costVal = winner?.cost ?? winner?.estimated_monthly_cost_usd ?? null;
  const isBudgetMet = costVal != null && budgetUsd != null ? costVal <= budgetUsd : true;
  const confidencePct =
    recommendation?.confidence_pct ??
    (p95Val != null && slaMs && slaMs > 0
      ? Math.min(99, Math.max(75, Math.round(98 - (p95Val / slaMs) * 20)))
      : null);

  const latencyCopy = translateLatency(p95Val ?? 0, slaMs ?? 100);
  const loadCopy = translateLoad(throughputVal ?? qps ?? 0);
  const budgetCopy = budgetUsd != null ? translateBudget(costVal ?? 0, budgetUsd) : null;

  const executiveSummary = isBuilder
    ? p95Val != null
      ? `Simulated at ${p95Val}ms p95 under ${qps ?? 'target'} req/s${budgetUsd != null && costVal != null ? ` · estimated $${costVal}/mo vs $${budgetUsd}/mo budget` : ''}.`
      : 'Reviewing workload and simulation parameters.'
    : recommendation?.executive_summary && isRecommended
    ? recommendation.executive_summary
    : `${title}: ${p95Val != null ? `${p95Val}ms p95 simulated` : 'latency pending'}${slaMs != null ? ` (SLA <${slaMs}ms)` : ''}${costVal != null ? `, $${costVal}/mo estimated` : ''}.`;

  const handleCopyBlueprint = async () => {
    const spec = [
      `# Architecture Blueprint: ${title}`,
      ``,
      `- **Topology**: ${topology}`,
      `- **Workload**: ${qps ?? '—'} RPS · SLA < ${slaMs ?? '—'} ms · Budget ${budgetUsd != null ? `$${budgetUsd}/mo` : 'Uncapped'}`,
      `- **Simulated p95 Latency**: ${p95Val != null ? `${p95Val} ms` : '—'}`,
      `- **Simulated Throughput**: ${throughputVal != null ? `${Math.round(throughputVal)} RPS` : '—'}`,
      `- **Estimated Monthly Cost**: ${costVal != null ? `$${costVal}/mo` : '—'}`,
      ``,
      `## Summary`,
      executiveSummary,
    ].join('\n');

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(spec);
      }
      setCopiedBlueprint(true);
      setTimeout(() => setCopiedBlueprint(false), 2200);
    } catch (err) {
      console.warn('Copy blueprint failed', err);
    }
  };

  return (
    <section className="animate-orbit-enter pb-6 border-b border-[var(--hairline-border)] space-y-5">
      {/* 1. Provenance Metadata + Title + User Requirements + Copy Blueprint CTA */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[var(--secondary-ink)]">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--accent-tint)] border border-[var(--signal-emerald)]/25 text-[var(--signal-emerald)] font-medium">
              <span className="w-1.5 h-1.5 rounded-[2px] bg-[var(--signal-emerald)]" />
              {isRecommended ? 'Recommended · SimPy Simulated' : `Selected (${selectedArchitectureId}) · SimPy Simulated`}
            </span>
            {confidencePct != null && (
              <>
                <span>·</span>
                <span className="tabular-nums">{confidencePct}% model fit</span>
              </>
            )}
            {!isBuilder && (
              <>
                <span>·</span>
                <span>{topology}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Explicit User Requirements Strip */}
            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--secondary-ink)]">
              <span className="uppercase opacity-75">Req:</span>
              <span>{qps != null ? `${qps} RPS` : '—'}</span>
              <span>·</span>
              <span>{slaMs != null ? `<${slaMs}ms SLA` : '—'}</span>
              <span>·</span>
              <span>{budgetUsd != null ? `$${budgetUsd}/mo cap` : 'No budget cap'}</span>
            </div>

            <button
              type="button"
              onClick={handleCopyBlueprint}
              className="btn-orbital-primary h-7 px-3 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Copy structured Blueprint specification for AI coding agent or developer handoff"
            >
              {copiedBlueprint ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied Blueprint</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Blueprint</span>
                </>
              )}
            </button>
          </div>
        </div>

        <h1 className="type-monograph-h1 text-2xl sm:text-[28px] text-[var(--text-primary)]">
          {title}
        </h1>

        <p className="text-[13px] sm:text-sm text-[var(--text-secondary)] leading-[1.62] max-w-3xl">
          {executiveSummary}
        </p>
      </div>

      {/* 2. Hairline-Divided 3-Column Metric Strip with Honest Provenance */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border-subtle)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
        {/* Metric 1: Simulated Latency */}
        <div className="py-3.5 sm:pr-5 space-y-1">
          <div className="flex items-center justify-between type-eyebrow text-[var(--text-tertiary)]">
            <Tooltip content="95% of user requests complete faster than this simulated response time." align="start">
              <span className="cursor-help underline decoration-dotted underline-offset-4">
                {isBuilder ? 'Simulated Speed' : 'p95 Latency'}
              </span>
            </Tooltip>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="type-telemetry-kpi text-2xl text-[var(--text-primary)]">
              {p95Val != null ? p95Val : '—'}
            </span>
            <span className="text-xs text-[var(--text-tertiary)] font-mono">ms</span>
          </div>
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between gap-2">
            <span>{slaMs != null ? `Goal: < ${slaMs} ms` : 'Simulated tail latency'}</span>
            {p95Val != null && slaMs != null && (
              <span className={`font-medium shrink-0 ${p95Val <= slaMs ? 'text-[var(--status-active)]' : 'text-[var(--status-danger)]'}`}>
                {isBuilder ? latencyCopy.headline : p95Val <= slaMs ? 'Within SLA' : 'Exceeds SLA'}
              </span>
            )}
          </div>
        </div>

        {/* Metric 2: Simulated Throughput */}
        <div className="py-3.5 sm:px-5 space-y-1">
          <div className="flex items-center justify-between type-eyebrow text-[var(--text-tertiary)]">
            <Tooltip content="Maximum requests per second this architecture handles cleanly under simulation." align="start">
              <span className="cursor-help underline decoration-dotted underline-offset-4">
                {isBuilder ? 'Simulated Capacity' : 'Throughput'}
              </span>
            </Tooltip>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="type-telemetry-kpi text-2xl text-[var(--text-primary)]">
              {throughputVal != null ? Math.round(throughputVal) : '—'}
            </span>
            <span className="text-xs text-[var(--text-tertiary)] font-mono">
              {isBuilder ? 'req/s' : 'RPS'}
            </span>
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {isBuilder ? loadCopy.headline : `Offered load: ${qps ?? '—'} RPS`}
          </div>
        </div>

        {/* Metric 3: Estimated Monthly Cost */}
        <div className="py-3.5 sm:pl-5 space-y-1">
          <div className="flex items-center justify-between type-eyebrow text-[var(--text-tertiary)]">
            <Tooltip content="Estimated monthly cloud bill based on standard compute, cache, and database pricing." align="start">
              <span className="cursor-help underline decoration-dotted underline-offset-4">
                {isBuilder ? 'Estimated Cost' : 'Est. Monthly Cost'}
              </span>
            </Tooltip>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="type-telemetry-kpi text-2xl text-[var(--text-primary)]">
              {costVal != null ? `$${costVal}` : '—'}
            </span>
            <span className="text-xs text-[var(--text-tertiary)] font-mono">/mo</span>
          </div>
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between gap-2">
            <span>{budgetUsd != null ? `User budget: $${budgetUsd}/mo` : 'No budget cap set'}</span>
            {budgetCopy && (
              <span className={`font-medium shrink-0 ${isBudgetMet ? 'text-[var(--status-active)]' : 'text-[var(--status-danger)]'}`}>
                {budgetCopy.headline}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Single Quiet Provenance Legend */}
      <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-tertiary)]">
        <span className="w-1.5 h-1.5 rounded-[2px] bg-[var(--signal-emerald)] shrink-0" />
        <span>Provenance: Latency &amp; throughput SimPy-simulated · Monthly cost assumption-based</span>
      </div>
    </section>
  );
}
