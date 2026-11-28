import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { X, Play, Sliders } from 'lucide-react';
import WorkloadPresets from './WorkloadPresets';
import AdvancedSettings from './AdvancedSettings';

export default function WorkloadDrawer() {
  const {
    isWorkloadDrawerOpen,
    setIsWorkloadDrawerOpen,
    prompt,
    setPrompt,
    workloadInputs,
    updateWorkloadField,
    handleRunWorkflow,
    loading,
  } = useApp();

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isWorkloadDrawerOpen) {
        setIsWorkloadDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isWorkloadDrawerOpen, setIsWorkloadDrawerOpen]);

  if (!isWorkloadDrawerOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    handleRunWorkflow();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end font-sans">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={() => setIsWorkloadDrawerOpen(false)}
      />

      {/* Slide-over Drawer Panel */}
      <div className="relative w-full max-w-xl bg-[var(--surface-container-low)] border-l border-[var(--border-subtle)] h-full shadow-2xl flex flex-col z-10 overflow-hidden text-[var(--text-primary)]">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0 bg-[var(--surface-container-mid)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-primary)] shadow-2xs">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] tracking-tight">
                Configure Workload Requirements
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Adjust traffic, latency SLA, and budget to evaluate architectures
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsWorkloadDrawerOpen(false)}
            className="p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer Body (Scrollable) */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. Presets */}
          <WorkloadPresets />

          {/* 2. Numeric Workload Inputs */}
          <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Core Performance &amp; SLA Inputs
            </label>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">
                  Expected Traffic (RPS)
                </label>
                <input
                  type="number"
                  min="10"
                  max="5000"
                  step="10"
                  value={workloadInputs.qps}
                  onChange={(e) => updateWorkloadField('qps', parseFloat(e.target.value) || 100)}
                  className="font-mono text-xs w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl p-2.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                <span className="text-[11px] text-[var(--text-tertiary)] mt-1 block">Offered requests per second</span>
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">
                  Max Response Time (p95 ms)
                </label>
                <input
                  type="number"
                  min="5"
                  max="1000"
                  step="5"
                  value={workloadInputs.p95_sla_ms}
                  onChange={(e) => updateWorkloadField('p95_sla_ms', parseFloat(e.target.value) || 100)}
                  className="font-mono text-xs w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl p-2.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                <span className="text-[11px] text-[var(--text-tertiary)] mt-1 block">Maximum acceptable SLA tail latency</span>
              </div>
            </div>

            {/* Traffic Mix Slider */}
            <div className="p-4 rounded-2xl bg-[var(--surface-container-mid)] border border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium">Traffic Mix (Reads vs. Writes):</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {Math.round((workloadInputs.read_ratio ?? 0.85) * 100)}% Read / {Math.round((workloadInputs.write_ratio ?? 0.15) * 100)}% Write
                </span>
              </div>
              <input
                type="range"
                min="0.05"
                max="0.95"
                step="0.05"
                value={workloadInputs.read_ratio ?? 0.85}
                onChange={(e) => updateWorkloadField('read_ratio', parseFloat(e.target.value))}
                className="w-full accent-[var(--accent-primary)]"
              />
              <div className="flex justify-between text-[11px] text-[var(--text-tertiary)] font-sans">
                <span>Write-Heavy (OLTP)</span>
                <span>Balanced</span>
                <span>Read-Heavy (Catalog)</span>
              </div>
            </div>

            {/* Budget */}
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">
                Maximum Monthly Cloud Budget ($/mo)
              </label>
              <input
                type="number"
                min="20"
                max="5000"
                step="10"
                value={workloadInputs.budget_usd || 250}
                onChange={(e) => updateWorkloadField('budget_usd', parseFloat(e.target.value) || 250)}
                className="font-mono text-xs w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl p-2.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <span className="text-[11px] text-[var(--text-tertiary)] mt-1 block">Infrastructure hosting spending ceiling</span>
            </div>
          </div>

          {/* 3. Natural Language Workload Description */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Natural Language Description
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Design a backend for an e-commerce API expecting approximately 500 requests per second with p95 latency under 100 ms..."
              className="text-xs bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-xl p-3 text-[var(--text-primary)] placeholder-[var(--text-tertiary)] transition-all resize-none w-full focus:outline-none"
            />
            <span className="text-[11px] text-[var(--text-tertiary)] block">
              Parsed by ORBIT into structured traffic and constraint parameters.
            </span>
          </div>

          {/* 4. Advanced Simulation Settings */}
          <AdvancedSettings />
        </form>

        {/* Drawer Footer */}
        <div className="p-4 px-6 border-t border-[var(--border-subtle)] bg-[var(--surface-container-mid)] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsWorkloadDrawerOpen(false)}
            className="h-9 px-4 rounded-full bg-[var(--surface-container-low)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--surface-container-high)] text-xs font-semibold transition-all cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => handleRunWorkflow()}
            disabled={loading}
            className="h-9 px-5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-bold flex items-center gap-2 transition-all shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-[var(--text-on-accent)] border-t-transparent rounded-full animate-spin" />
                <span>Simulating...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Save &amp; Run Simulation</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
