import React from 'react';
import { useApp } from '../../context/AppContext';
import { CANONICAL_PRESETS } from '../../constants/presets';
import { Check } from 'lucide-react';

export default function WorkloadPresets() {
  const { selectedPresetId, loadPreset } = useApp();

  return (
    <div className="space-y-3 font-sans">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-[var(--text-primary)] block">
          Workload Presets
        </label>
        <span className="text-xs text-[var(--text-tertiary)] font-sans">1-Click Scenarios</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {CANONICAL_PRESETS.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadPreset(preset)}
              className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer relative group ${
                isSelected
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-[var(--accent-primary)] shadow-sm'
                  : 'bg-[var(--surface-container-mid)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] hover:bg-[var(--surface-container-high)] text-[var(--text-primary)]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-[10px] py-0.5 px-2 rounded-full font-mono font-semibold ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                  }`}>
                    {preset.badge}
                  </span>
                  {isSelected && (
                    <div className="w-4 h-4 rounded-full bg-white flex items-center justify-center text-[var(--accent-primary)]">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </div>
                  )}
                </div>

                <div className={`text-xs font-bold ${isSelected ? 'text-[var(--text-on-accent)]' : 'text-[var(--text-primary)]'} tracking-tight mt-1`}>
                  {preset.title.replace(/Scenario \d+: /, '')}
                </div>

                <p className={`text-xs ${isSelected ? 'text-white/80' : 'text-[var(--text-secondary)]'} line-clamp-2 leading-relaxed font-sans`}>
                  {preset.description}
                </p>
              </div>

              <div className={`text-[11px] font-mono ${isSelected ? 'text-white/80 border-white/20' : 'text-[var(--text-tertiary)] border-[var(--border-subtle)]'} mt-3 pt-2.5 border-t flex items-center justify-between font-medium`}>
                <span className={isSelected ? 'text-white' : 'text-[var(--text-primary)]'}>{preset.qps}</span>
                <span>{preset.sla}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
