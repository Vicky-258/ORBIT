import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export default function ErrorState({ error, onRetry }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-[var(--status-danger)]/10 border border-[var(--status-danger)]/20 flex items-center justify-center text-[var(--status-danger)] shadow-xs">
        <AlertCircle className="w-6 h-6" />
      </div>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">Simulation Failed</h3>
        <p className="text-xs text-[var(--status-danger)] font-mono bg-[var(--status-danger)]/5 p-3 rounded-xl border border-[var(--status-danger)]/20 text-left overflow-x-auto">
          {error}
        </p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="h-9 px-4 rounded-full bg-[var(--surface-container-high)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--surface-container-high)]/80 text-xs font-semibold flex items-center gap-1.5 mt-2 transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry Simulation</span>
        </button>
      )}
    </div>
  );
}
