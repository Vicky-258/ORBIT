import React from 'react';
import Tooltip from './Tooltip';

/**
 * Honest Evidence Provenance Badge
 * Distinguishes: Measured, Simulation-derived, Model-derived, Estimated, Assumed, Not modelled
 */
export default function EvidenceBadge({ provenance, className = '' }) {
  if (!provenance) return null;

  const normalized = String(provenance).toUpperCase();

  let label = 'Simulated';
  let tip = 'Computed by running your workload through the SimPy discrete-event queue simulator.';
  let badgeStyle = 'bg-[var(--accent-highlight)] text-[var(--text-primary)] border-[var(--border-subtle)]';
  let dotColor = 'bg-[var(--accent-primary)]';

  if (normalized.includes('MEASURED') || normalized === 'EMPIRICAL_MEASURED') {
    label = 'Measured';
    tip = 'Directly measured from a real benchmark run on live hardware/containers.';
    badgeStyle = 'bg-[var(--status-active)]/10 text-[var(--status-active)] border-[var(--status-active)]/25';
    dotColor = 'bg-[var(--status-active)]';
  } else if (normalized.includes('SIMPY') || normalized.includes('SIMULAT')) {
    label = 'Simulation-derived';
    tip = 'Simulated in SimPy using calibrated component latency and queue models — not yet benchmarked on your live servers.';
    badgeStyle = 'bg-[var(--surface-container-high)] text-[var(--text-secondary)] border-[var(--border-subtle)]';
    dotColor = 'bg-[var(--status-compute)]';
  } else if (normalized.includes('MODEL') || normalized === 'ESTIMATED') {
    label = 'Model-derived';
    tip = 'Estimated from statistical performance curves fitted to benchmark data.';
    badgeStyle = 'bg-[var(--surface-container-high)] text-[var(--text-secondary)] border-[var(--border-subtle)]';
    dotColor = 'bg-[var(--text-tertiary)]';
  } else if (normalized.includes('ASSUM')) {
    label = 'Assumption-based';
    tip = 'Estimated from standard cloud list pricing and assumed resource sizing.';
    badgeStyle = 'bg-[var(--status-warning)]/10 text-[var(--status-warning)] border-[var(--status-warning)]/25';
    dotColor = 'bg-[var(--status-warning)]';
  } else if (normalized.includes('NOT_MODELLED') || normalized.includes('UNAVAILABLE')) {
    label = 'Not modelled';
    tip = 'No calibrated model was available for this metric.';
    badgeStyle = 'bg-[var(--surface-container-high)] text-[var(--text-tertiary)] border-[var(--border-subtle)]';
    dotColor = 'bg-[var(--text-tertiary)]';
  } else {
    label = provenance;
  }

  return (
    <Tooltip content={tip} align="end">
      <span
        tabIndex={0}
        className={`inline-flex items-center gap-1.5 py-0.5 px-2 rounded border text-[10px] font-medium font-mono cursor-help ${badgeStyle} ${className}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
        <span>{label}</span>
      </span>
    </Tooltip>
  );
}
