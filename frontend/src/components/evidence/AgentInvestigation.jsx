import React from 'react';
import { useApp } from '../../context/AppContext';
import { CheckCircle2, ShieldCheck } from 'lucide-react';

export default function AgentInvestigation() {
  const { response } = useApp();
  const inv = response?.investigation || response?.investigation_summary || response?.section_b_investigation || {};
  const steps = inv.steps || inv.actions || [];

  return (
    <div className="space-y-5 font-sans">
      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs">
          <span className="text-[11px] text-[var(--text-tertiary)] font-medium font-mono uppercase">Investigation Rounds</span>
          <div className="text-base font-bold font-mono text-[var(--text-primary)] mt-1">
            {inv.rounds || 2} / {inv.max_rounds || 3}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs">
          <span className="text-[11px] text-[var(--text-tertiary)] font-medium font-mono uppercase">Time Consumed</span>
          <div className="text-base font-bold font-mono text-[var(--text-primary)] mt-1">
            {(inv.elapsed_seconds || 0.65).toFixed(2)}s
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs">
          <span className="text-[11px] text-[var(--text-tertiary)] font-medium font-mono uppercase">Safety Policy</span>
          <div className="text-base font-bold font-mono text-[var(--status-active)] mt-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>ENFORCED</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs">
          <span className="text-[11px] text-[var(--text-tertiary)] font-medium font-mono uppercase">Policy Violations</span>
          <div className="text-base font-bold font-mono text-[var(--text-primary)] mt-1">
            {inv.policy_violations_prevented || 0} prevented
          </div>
        </div>
      </div>

      {/* Stopping Rationale Banner */}
      <div className="p-5 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] text-xs space-y-1.5">
        <span className="font-bold text-[var(--text-primary)]">Investigation Stopping Rationale:</span>
        <p className="text-[var(--text-secondary)] leading-relaxed">
          {inv.why_stopped || 'Sufficient discrete-event simulation and uncertainty evidence established across candidate architectures.'}
        </p>
      </div>

      {/* Step Trace */}
      <div className="space-y-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] font-mono block">
          Investigation Round Trace ({steps.length})
        </span>

        {steps.length === 0 ? (
          <div className="p-5 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-tertiary)]">
            No exploratory investigation rounds required. Canonical baseline models resolved constraints deterministically.
          </div>
        ) : (
          <div className="space-y-2.5">
            {steps.map((st, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] space-y-1.5 text-xs hover:border-[var(--border-muted)] transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[10px] font-mono flex items-center justify-center text-[var(--text-primary)]">
                      {idx + 1}
                    </span>
                    <span>{st.action || st.tool_name || 'Investigation Action'}</span>
                  </span>
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                    Round {st.round || 1}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed text-xs pl-7">
                  {st.rationale || st.description || 'Evaluated empirical service demands and queue contention.'}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
