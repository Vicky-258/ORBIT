import React from 'react';
import { CheckCircle2, XCircle, AlertTriangle, HelpCircle } from 'lucide-react';

export default function StatusBadge({ status, type = 'constraint', className = '' }) {
  if (!status) return null;

  const normalized = String(status).toUpperCase();

  if (type === 'constraint') {
    if (normalized === 'PASS' || normalized === 'SATISFIED' || normalized === 'FEASIBLE') {
      return (
        <span className={`inline-flex items-center gap-1 py-0.5 px-2.5 rounded-full text-[10px] font-semibold font-mono bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 ${className}`}>
          <CheckCircle2 className="w-3 h-3 text-[var(--status-active)]" />
          <span>PASS</span>
        </span>
      );
    }
    if (normalized === 'FAIL' || normalized === 'VIOLATED' || normalized === 'INFEASIBLE') {
      return (
        <span className={`inline-flex items-center gap-1 py-0.5 px-2.5 rounded-full text-[10px] font-semibold font-mono bg-[var(--status-danger)]/10 text-[var(--status-danger)] border border-[var(--status-danger)]/20 ${className}`}>
          <XCircle className="w-3 h-3 text-[var(--status-danger)]" />
          <span>FAIL</span>
        </span>
      );
    }
    if (normalized === 'UNCERTAIN' || normalized === 'BORDERLINE') {
      return (
        <span className={`inline-flex items-center gap-1 py-0.5 px-2.5 rounded-full text-[10px] font-semibold font-mono bg-[var(--status-warning)]/10 text-[var(--status-warning)] border border-[var(--status-warning)]/20 ${className}`}>
          <AlertTriangle className="w-3 h-3 text-[var(--status-warning)]" />
          <span>UNCERTAIN</span>
        </span>
      );
    }
    return (
      <span className={`inline-flex items-center gap-1 py-0.5 px-2.5 rounded-full text-[10px] font-medium font-mono bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)] ${className}`}>
        <HelpCircle className="w-3 h-3 text-[var(--text-tertiary)]" />
        <span>NOT EVALUATED</span>
      </span>
    );
  }

  // Evidence coverage type
  if (normalized === 'OBSERVED') {
    return (
      <span className={`inline-flex items-center py-0.5 px-2.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 ${className}`}>
        OBSERVED
      </span>
    );
  }
  if (normalized === 'INTERPOLATED') {
    return (
      <span className={`inline-flex items-center py-0.5 px-2.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--status-info)]/10 text-[var(--status-info)] border border-[var(--status-info)]/20 ${className}`}>
        INTERPOLATED
      </span>
    );
  }
  if (normalized === 'OUT_OF_RANGE') {
    return (
      <span className={`inline-flex items-center py-0.5 px-2.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--status-warning)]/10 text-[var(--status-warning)] border border-[var(--status-warning)]/20 ${className}`}>
        OUT OF RANGE
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center py-0.5 px-2.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--status-danger)]/10 text-[var(--status-danger)] border border-[var(--status-danger)]/20 ${className}`}>
      INSUFFICIENT EVIDENCE
    </span>
  );
}
