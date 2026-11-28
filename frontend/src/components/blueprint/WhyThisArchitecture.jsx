import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function WhyThisArchitecture({ recommendation = {}, candidates = [] }) {
  const [showAlternatives, setShowAlternatives] = useState(false);
  const { audienceMode } = useApp();
  const isBuilder = audienceMode === 'builder';

  const rationale =
    recommendation.decision_rationale?.length > 0
      ? recommendation.decision_rationale
      : [
          'Meets your speed target under peak traffic without dropping requests.',
          'Balances fast response times with low monthly hosting cost.',
          'Protects your database from getting overwhelmed during busy periods.',
        ];

  const tradeOffs =
    recommendation.main_trade_offs?.length > 0
      ? recommendation.main_trade_offs
      : recommendation.trade_offs_and_risks?.length > 0
      ? recommendation.trade_offs_and_risks
      : [
          'Requires keeping cached items in sync when data updates.',
          'Adds one extra managed service (Redis) to monitor.',
        ];

  const alternatives =
    recommendation.rejected_alternatives?.length > 0
      ? recommendation.rejected_alternatives
      : candidates.filter((c) => !c.id?.includes('cached') && c.id !== recommendation.winner_id);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
          {isBuilder ? 'Why This Setup Works' : 'Architecture Rationale'}
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          {isBuilder ? 'Key strengths and trade-offs' : 'Simulation-grounded selection factors'}
        </p>
      </div>

      {/* 1. Strengths */}
      <div className="space-y-2">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--status-active)]">
          Strengths
        </div>
        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {rationale.map((item, idx) => (
            <div key={idx} className="py-2.5 flex items-start gap-2.5 text-[13px] text-[var(--text-secondary)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--status-active)] mt-0.5 shrink-0" />
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Trade-offs */}
      <div className="space-y-2">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--status-warning)]">
          Trade-offs
        </div>
        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {tradeOffs.map((item, idx) => (
            <div key={idx} className="py-2.5 flex items-start gap-2.5 text-[13px] text-[var(--text-secondary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] mt-2 shrink-0" />
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Discarded Alternatives */}
      {alternatives.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowAlternatives((prev) => !prev)}
            className="w-full flex items-center justify-between py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span>Why other options were skipped ({alternatives.length})</span>
            {showAlternatives ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)]" />
            )}
          </button>

          {showAlternatives && (
            <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
              {alternatives.map((alt, idx) => {
                const name = alt.name || alt.architecture_name || `Alternative ${idx + 1}`;
                const reason =
                  alt.rejection_reason ||
                  alt.reason ||
                  'Exceeded latency target or cost limit under peak load.';

                return (
                  <div key={idx} className="py-2.5 space-y-1 text-xs">
                    <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <XCircle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />
                      <span>{name}</span>
                    </div>
                    <p className="text-[var(--text-secondary)] pl-5 leading-relaxed">{reason}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
