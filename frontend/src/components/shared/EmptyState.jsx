import React from 'react';
import { Layers, ArrowRight } from 'lucide-react';

export default function EmptyState({ onGoToPrompt }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-[var(--surface-container-mid)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] shadow-sm">
        <Layers className="w-6 h-6" />
      </div>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">No Simulation Results Yet</h3>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Describe your application requirements in the chat to simulate candidates, evaluate constraints, and view architecture blueprints.
        </p>
      </div>
      {onGoToPrompt && (
        <button
          type="button"
          onClick={onGoToPrompt}
          className="h-9 px-4 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center gap-2 mt-2 transition-all shadow-sm cursor-pointer"
        >
          <span>Open Architecture Studio</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
