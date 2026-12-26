import React from 'react';
import { useApp } from '../../context/AppContext';
import RecommendationHero from './RecommendationHero';
import ArchitectureTopology from './ArchitectureTopology';
import CloudTierCalibrator from './CloudTierCalibrator';
import WhyThisArchitecture from './WhyThisArchitecture';
import ReconsiderConditions from './ReconsiderConditions';
import { translateNodeRole } from '../../utils/plainEnglish';

export default function ArchitectureBlueprint() {
  const { response, selectedArchitecture, activeWorkload, audienceMode } = useApp();
  const isBuilder = audienceMode === 'builder';

  const decisionResult = response?.decision_result || response?.decisionResult;
  const workload = activeWorkload || decisionResult?.workload || response?.workload || {};
  const candidates = response?.candidates || [];
  const recommendation = response?.recommendation || {};
  const explanation = decisionResult?.explanation || {};

  const winner = selectedArchitecture || recommendation.winner || candidates[0];

  const topologyStr = winner?.topology || winner?.topology_summary || '';
  const topologyParts = topologyStr
    .split(/→|->|➔/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-7 max-w-5xl mx-auto pb-14 font-sans">
      {/* 1. Executive Verdict & Hairline Metric Strip */}
      <RecommendationHero winner={winner} recommendation={recommendation} workload={workload} />

      {/* 2. Live Traffic Map + Hairline Component Breakdown */}
      <section className="animate-stagger-2 pb-6 border-b border-[var(--border-subtle)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <div>
            <h2 className="type-monograph-h2 text-base sm:text-lg text-[var(--text-primary)]">
              {isBuilder ? 'System Traffic Flow' : 'Interactive Topology Pipeline'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isBuilder
                ? 'Live simulation of how requests travel through your stack'
                : 'Discrete-event request flow and node queue contention'}
            </p>
          </div>
          {!isBuilder && (
            <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
              {topologyStr}
            </span>
          )}
        </div>

        <ArchitectureTopology
          nodes={winner?.topologyNodes || []}
          topologyStr={topologyStr}
        />

        {/* Hairline-divided Component Breakdown (Zero nested cards) */}
        {isBuilder && topologyParts.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <div className="type-eyebrow text-[var(--text-tertiary)]">
              Stack Breakdown
            </div>
            <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {topologyParts.map((part, idx) => {
                const info = translateNodeRole(part);
                return (
                  <div
                    key={idx}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-semibold text-[var(--text-primary)] shrink-0">
                        {part}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                        {info.role}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] sm:text-right">
                      {info.plain}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 3. Cloud Provider & Hardware Tier Calibrator */}
      <CloudTierCalibrator winner={winner} workload={workload} />

      {/* 4. Rationale & Upgrade Triggers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <WhyThisArchitecture
          recommendation={
            winner?.id && recommendation?.winner_id && winner.id !== recommendation.winner_id
              ? {
                  ...recommendation,
                  winner_id: winner.id,
                  decision_rationale: [
                    `Selected ${winner.name}: simulated at ${winner.p95 ?? '—'}ms p95 (${winner.throughput ? Math.round(winner.throughput) : '—'} RPS) at an estimated $${winner.cost ?? '—'}/mo.`,
                    ...(winner.cacheHit ? [`Cache hit rate of ${winner.cacheHit}% shields database connections.`] : []),
                  ],
                }
              : recommendation
          }
          candidates={candidates}
        />
        <ReconsiderConditions
          winnerId={winner?.id}
          conditions={explanation.conditions_for_reconsideration || recommendation.conditions_for_change}
        />
      </div>
    </div>
  );
}
