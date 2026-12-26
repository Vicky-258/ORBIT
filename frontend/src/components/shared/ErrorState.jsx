import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export default function ErrorState({ error, onRetry }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
      <div className="w-12 h-12 rounded-md bg-[var(--status-danger)]/10 border border-[var(--status-danger)]/25 flex items-center justify-center text-[var(--status-danger)]">
        <AlertCircle className="w-6 h-6" />
      </div>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-base font-semibold text-[var(--primary-ink)]">Simulation Failed</h3>
        <p className="text-xs text-[var(--status-danger)] font-mono bg-[var(--status-danger)]/5 p-3 rounded-md border border-[var(--status-danger)]/25 text-left overflow-x-auto">
          {error}
        </p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-orbital-secondary h-9 px-4 text-xs flex items-center gap-1.5 mt-2 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry Simulation</span>
        </button>
      )}
    </div>
  );
}
