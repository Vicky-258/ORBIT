import React from 'react';
import StatusBadge from '../shared/StatusBadge';
import EvidenceBadge from '../shared/EvidenceBadge';
import { Award } from 'lucide-react';

export default function ArchitectureComparisonTable({
  candidates = [],
  winnerId,
  slaMs = 100,
  budgetUsd = 250,
}) {
  return (
    <div className="bg-[var(--elevated-folio)] rounded-md border border-[var(--hairline-border)] overflow-hidden font-sans">
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse min-w-[640px] tabular-nums">
          <thead>
            <tr className="border-b border-[var(--hairline-border)] bg-[var(--subtle-recess)]">
              <th className="py-3 px-4 text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-secondary)] w-1/4">
                Metric
              </th>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                return (
                  <th
                    key={cand.id}
                    className={`py-3 px-4 text-xs align-top min-w-[220px] ${
                      isWinner
                        ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isWinner ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[var(--accent-tint)] text-[var(--signal-emerald)] border border-[var(--signal-emerald)]/25">
                            <Award className="w-3 h-3" />
                            <span>Recommended</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono text-[var(--secondary-ink)] border border-[var(--hairline-border)] bg-[var(--elevated-folio)]">
                            Alternative
                          </span>
                        )}
                        {!cand.is_pareto_dominated && cand.feasible !== false && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] border border-[var(--accent-primary)]/20">
                            Pareto Optimal
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-sm text-[var(--text-primary)] tracking-tight break-words">
                        {cand.name}
                      </div>
                      <div
                        className="text-[11px] text-[var(--text-tertiary)] font-mono whitespace-normal break-words leading-snug"
                        title={cand.topology || cand.topology_summary || ''}
                      >
                        {cand.topology || cand.topology_summary}
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
            {/* Row 1: p95 latency */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">p95 Latency</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">SLA: &lt; {slaMs} ms</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const p95 = cand.p95 ?? cand.p95_latency_ms;
                const isSlaMet = p95 != null && p95 <= slaMs;
                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <span className={`text-sm font-mono font-semibold tabular-nums whitespace-nowrap ${isSlaMet ? 'text-[var(--status-active)]' : 'text-[var(--status-danger)]'}`}>
                        {p95 != null ? `${p95} ms` : '—'}
                      </span>
                      {cand.completion_p95_latency_ms != null && (
                        <div className="text-[10px] font-mono text-[var(--text-tertiary)]">
                          Ack {cand.ack_p95_latency_ms ?? p95}ms · Worker {cand.completion_p95_latency_ms}ms
                        </div>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>

            {/* Row 2: Throughput */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Throughput</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">Simulated under offered load</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const throughput = cand.throughput ?? cand.throughput_achieved_rps;
                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    <span className="text-sm font-mono text-[var(--text-primary)] font-semibold tabular-nums whitespace-nowrap">
                      {throughput != null ? `${Math.round(throughput)} RPS` : '—'}
                    </span>
                  </td>
                );
              })}
            </tr>

            {/* Row 3: Estimated monthly cost */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Monthly Hosting Cost</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">Cloud list budget: &lt; ${budgetUsd}/mo</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const cost = cand.cost ?? cand.estimated_monthly_cost_usd;
                const isOverBudget = cost != null && budgetUsd != null && cost > budgetUsd;
                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-mono font-semibold ${isOverBudget ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}>
                        {cost != null ? `$${cost}/mo` : 'Not modelled'}
                      </span>
                      <EvidenceBadge provenance={cand.cost_provenance || (cost != null ? 'ASSUMED' : 'NOT_MODELLED')} />
                    </div>
                  </td>
                );
              })}
            </tr>

            {/* Row 4: Database CPU */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Database CPU</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">Estimated resource utilization</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const cpu = cand.cpu ?? cand.cpu_utilization_pct;
                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[var(--text-secondary)]">
                        {cpu != null ? `${cpu}%` : 'Not modelled'}
                      </span>
                      <EvidenceBadge provenance={cand.cpu_provenance || (cpu != null ? 'ESTIMATED' : 'NOT_MODELLED')} />
                    </div>
                  </td>
                );
              })}
            </tr>

            {/* Row 5: Constraint outcome */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Constraint Outcome</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">SLA &amp; budget compliance</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const p95 = cand.p95 ?? cand.p95_latency_ms;
                const cost = cand.cost ?? cand.estimated_monthly_cost_usd;
                const isSlaMet = p95 != null && p95 <= slaMs;
                const isBudgetMet = cost == null || budgetUsd == null || cost <= budgetUsd;
                const isFeasible = cand.feasible ?? (isSlaMet && isBudgetMet);

                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    <StatusBadge
                      status={isFeasible ? 'FEASIBLE' : 'INFEASIBLE'}
                      type="constraint"
                    />
                  </td>
                );
              })}
            </tr>

            {/* Row 6: Target-Anchored V2 Utilities */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Evaluation V2 Utilities</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">Target-anchored [0–1] margins</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 font-mono text-[11px] ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20' : ''
                    }`}
                  >
                    {cand.overall_score != null ? (
                      <div className="space-y-1">
                        <div className="font-bold text-[var(--text-primary)]">
                          Rank {cand.overall_score.toFixed(3)}
                        </div>
                        <div className="text-[10px] text-[var(--text-tertiary)] leading-snug">
                          Cost {cand.cost_score?.toFixed(2) ?? '—'} · Lat {cand.latency_score?.toFixed(2) ?? '—'} · Headroom {cand.headroom_score?.toFixed(2) ?? '—'} · Simp {cand.complexity_score?.toFixed(2) ?? '—'}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Row 7: Primary trade-off */}
            <tr className="hover:bg-[var(--surface-container-high)]/20 transition-colors">
              <td className="py-3 px-4 font-medium">
                <div className="font-semibold text-[var(--text-primary)]">Primary Trade-Off</div>
                <div className="text-[10px] text-[var(--text-tertiary)] font-mono mt-0.5">Architectural compromise</div>
              </td>
              {candidates.map((cand) => {
                const isWinner = cand.id === winnerId;
                const isCached = cand.id?.includes('cached');
                const isAsync = cand.id?.includes('async');
                const tradeOffText = isCached
                  ? 'Cache invalidation sync & extra memory cost'
                  : isAsync
                  ? 'Eventual consistency; higher read-after-write latency'
                  : 'Database thread & connection saturation at peak load';

                return (
                  <td
                    key={cand.id}
                    className={`py-3 px-4 text-[var(--text-secondary)] font-sans leading-relaxed ${
                      isWinner ? 'bg-[var(--status-active)]/5 border-x border-[var(--status-active)]/20 font-medium' : ''
                    }`}
                  >
                    {tradeOffText}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
