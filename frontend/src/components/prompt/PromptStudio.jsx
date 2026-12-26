import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { CANONICAL_PRESETS } from '../../constants/presets';
import { inferWorkloadFromPrompt } from '../../utils/workloadInference';
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Sliders,
  ChevronDown,
  ChevronUp,
  Cpu,
  Clock,
  DollarSign,
  BarChart3,
  Zap,
  CheckCircle2,
  RefreshCw,
  Wand2,
  Info,
  Sun,
  Moon,
} from 'lucide-react';
import OrbitLogo from '../shared/OrbitLogo';

export default function PromptStudio() {
  const {
    prompt,
    setPrompt,
    workloadInputs,
    setWorkloadInputs,
    updateWorkloadField,
    selectedPresetId,
    setSelectedPresetId,
    loadPreset,
    handleRunWorkflow,
    loading,
    response,
    goToResults,
    goToChat,
    backendConnected,
    setIsFeatureManagerOpen,
    options,
    setOptions,
    theme,
    toggleTheme,
  } = useApp();

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showManualTuning, setShowManualTuning] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);

  // Compute smart inference from prompt
  const inferred = useMemo(() => {
    return inferWorkloadFromPrompt(prompt);
  }, [prompt]);

  // When prompt changes, if auto-sync is enabled, automatically update workload inputs
  useEffect(() => {
    if (autoSyncEnabled && inferred && selectedPresetId === 'custom') {
      setWorkloadInputs((prev) => ({
        ...prev,
        qps: inferred.qps,
        p95_sla_ms: inferred.p95_sla_ms,
        read_ratio: inferred.read_ratio,
        write_ratio: inferred.write_ratio,
        budget_usd: inferred.budget_usd,
      }));
    }
  }, [prompt, autoSyncEnabled, inferred, selectedPresetId, setWorkloadInputs]);

  const handlePromptChange = (e) => {
    const val = e.target.value;
    setPrompt(val);
    if (selectedPresetId !== 'custom') {
      setSelectedPresetId('custom');
    }
  };

  const handleApplyInference = () => {
    if (inferred) {
      setWorkloadInputs({
        qps: inferred.qps,
        p95_sla_ms: inferred.p95_sla_ms,
        read_ratio: inferred.read_ratio,
        write_ratio: inferred.write_ratio,
        budget_usd: inferred.budget_usd,
      });
      setAutoSyncEnabled(true);
    }
  };

  const handleManualFieldChange = (field, val) => {
    setAutoSyncEnabled(false);
    updateWorkloadField(field, val);
  };

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRunWorkflow();
    }
  };

  const handleOptionChange = (key, value) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--desk-base)] text-[var(--primary-ink)] flex flex-col font-sans">
      {/* Slim Context Sub-Bar (No duplicate AppHeader or theme toggle) */}
      <div className="h-10 border-b border-[var(--hairline-border)] px-6 sm:px-10 lg:px-12 flex items-center justify-between shrink-0 bg-[var(--subtle-recess)] sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goToChat}
            className="h-7 px-2.5 rounded border border-[var(--hairline-border)] bg-[var(--elevated-folio)] hover:border-[var(--border-muted)] text-xs font-medium text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] transition-colors cursor-pointer flex items-center gap-1.5"
            title="Return to conversational chat (Esc)"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Chat</span>
          </button>

          <span className="text-xs font-mono text-[var(--secondary-ink)] border-l border-[var(--hairline-border)] pl-3">
            Manual Tuning Studio
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-[11px] text-[var(--secondary-ink)] font-mono">
            <span className={`w-1.5 h-1.5 rounded-[2px] ${backendConnected ? 'bg-[var(--signal-emerald)]' : 'bg-[var(--status-warning)]'}`} />
            <span>{backendConnected ? 'SimPy Engine Online' : 'Local Verification'}</span>
          </div>

          {response && (
            <button
              type="button"
              onClick={goToResults}
              className="btn-orbital-primary h-7 px-3 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span>View Active Blueprint</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Expansive Studio Canvas */}
      <main className="flex-1 overflow-y-auto px-6 sm:px-10 lg:px-12 py-10 sm:py-14 flex flex-col items-center">
        <div className="w-full max-w-5xl space-y-8">
          {/* Hero Section */}
          <div className="text-center space-y-3.5 max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Developer-First Architecture Copilot</span>
            </div>
            <h1 className="font-display type-monograph-h1 text-2xl sm:text-[28px] text-[var(--primary-ink)]">
              What backend are you building?
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-2xl mx-auto leading-relaxed">
              Describe what you want to build in plain English. ORBIT automatically infers your traffic load, latency SLAs, and access patterns to design the optimal backend architecture.
            </p>
          </div>

          {/* Primary Prompt Input Card */}
          <div className="bg-[var(--surface-container-lowest)] rounded-lg border border-[var(--border-subtle)] p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="prompt-input" className="text-xs sm:text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
                  <span>Describe your application, target users, or key features:</span>
                </label>
                <span className="text-xs text-[var(--text-tertiary)] font-mono hidden sm:inline">
                  Press ⌘ + Enter to simulate
                </span>
              </div>
              <textarea
                id="prompt-input"
                rows={4}
                value={prompt}
                onChange={handlePromptChange}
                onKeyDown={handleKeyDown}
                placeholder="e.g. Design a photo-sharing backend expecting approximately 500 requests per second with strict p95 latency under 100 ms and a $250 monthly budget..."
                className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-md p-4 sm:p-5 text-sm sm:text-base text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent-primary)] transition-all font-sans leading-relaxed resize-y min-h-[110px]"
              />
            </div>

            {/* Presets Row */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider font-mono">
                  Or load a canonical archetype scenario:
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {CANONICAL_PRESETS.map((preset) => {
                  const isSelected = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        loadPreset(preset);
                        setAutoSyncEnabled(false);
                      }}
                      className={`p-3.5 rounded-md border text-left transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-[var(--accent-primary)]'
                          : 'bg-[var(--surface-container-low)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[var(--text-primary)] hover:bg-[var(--surface-container-high)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <span className="text-xs font-semibold tracking-tight">
                          {preset.title.replace(/Scenario \d+: /, '')}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--text-on-accent)] shrink-0" />
                        )}
                      </div>
                      <p className={`text-[11px] leading-snug mb-2 font-sans ${isSelected ? 'text-[var(--text-on-accent)] opacity-85' : 'text-[var(--secondary-ink)]'}`}>
                        {preset.description}
                      </p>
                      <div className={`flex items-center justify-between text-[11px] font-mono tabular-nums pt-1.5 border-t ${isSelected ? 'border-[var(--text-on-accent)]/20 text-[var(--text-on-accent)] opacity-85' : 'border-[var(--hairline-border)] text-[var(--text-tertiary)]'}`}>
                        <span>{preset.qps}</span>
                        <span>{preset.sla}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Intelligent Architecture Inferences */}
          {inferred && (
            <div className="bg-[var(--surface-container-lowest)] rounded-lg border border-[var(--border-subtle)] p-6 sm:p-7 space-y-4 relative overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded bg-[var(--status-active)]/10 border border-[var(--status-active)]/20 flex items-center justify-center text-[var(--status-active)]">
                    <Wand2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-semibold text-[var(--primary-ink)] tracking-tight flex items-center gap-2">
                      <span>Architecture Inferences from Prompt</span>
                      <span className="px-2.5 py-0.5 rounded bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 text-[10px] font-semibold font-mono">
                        Auto-Derived
                      </span>
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      ORBIT interpreted your requirements into concrete distributed systems specifications:
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplyInference}
                    className="h-8 px-3 rounded bg-[var(--surface-container-low)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--surface-container-high)] text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                    title="Re-synchronize simulation parameters from prompt"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Re-infer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowManualTuning(!showManualTuning)}
                    className="h-8 px-3 rounded bg-[var(--surface-container-low)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--surface-container-high)] text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{showManualTuning ? 'Hide Technical Knobs' : 'Tune Knobs Manually'}</span>
                  </button>
                </div>
              </div>

              {/* Inferred Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {/* 1. Inferred Load */}
                <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-1.5">
                  <div className="space-y-1">
                    <span className="text-[var(--secondary-ink)] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap">
                      <Zap className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
                      <span>Traffic Target</span>
                    </span>
                    <div className="type-telemetry-kpi text-[var(--primary-ink)] text-sm whitespace-nowrap">
                      ~{workloadInputs.qps} req/s
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--secondary-ink)] leading-snug">
                    {inferred.explanations.qps}
                  </p>
                </div>

                {/* 2. Inferred Latency */}
                <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-1.5">
                  <div className="space-y-1">
                    <span className="text-[var(--secondary-ink)] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                      <span>Speed Requirement</span>
                    </span>
                    <div className="type-telemetry-kpi text-[var(--primary-ink)] text-sm whitespace-nowrap">
                      &lt; {workloadInputs.p95_sla_ms} ms
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--secondary-ink)] leading-snug">
                    {inferred.explanations.p95_sla_ms}
                  </p>
                </div>

                {/* 3. Inferred Access Pattern */}
                <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-1.5">
                  <div className="space-y-1">
                    <span className="text-[var(--secondary-ink)] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap">
                      <BarChart3 className="w-3.5 h-3.5 text-[var(--status-active)] shrink-0" />
                      <span>Access Pattern</span>
                    </span>
                    <div className="type-telemetry-kpi text-[var(--primary-ink)] text-sm whitespace-nowrap">
                      {Math.round(workloadInputs.read_ratio * 100)}/{Math.round(workloadInputs.write_ratio * 100)} R/W
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--secondary-ink)] leading-snug">
                    {inferred.explanations.read_ratio}
                  </p>
                </div>

                {/* 4. Inferred Budget */}
                <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-1.5">
                  <div className="space-y-1">
                    <span className="text-[var(--secondary-ink)] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap">
                      <DollarSign className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                      <span>Budget Limit</span>
                    </span>
                    <div className="type-telemetry-kpi text-[var(--primary-ink)] text-sm whitespace-nowrap">
                      ${workloadInputs.budget_usd} / mo
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--secondary-ink)] leading-snug">
                    {inferred.explanations.budget_usd}
                  </p>
                </div>
              </div>

              {/* Informative reassurance */}
              <div className="p-3.5 rounded-md bg-[var(--surface-container-low)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex items-start gap-2.5">
                <Info className="w-4 h-4 text-[var(--text-tertiary)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-medium text-[var(--text-primary)]">No technical setup required:</span>
                  <p className="text-[var(--text-secondary)] text-xs">
                    You can click <strong className="text-[var(--text-primary)]">Simulate &amp; Generate Blueprint</strong> immediately. ORBIT will test candidate topologies against this inferred load and prove which architecture works best for your app.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Manual Parameter Tuning */}
          {showManualTuning && (
            <div className="bg-[var(--surface-container-lowest)] rounded-lg border border-[var(--border-subtle)] p-6 sm:p-8 space-y-6 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-[var(--primary-ink)] tracking-tight flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[var(--secondary-ink)]" />
                    <span>Manual Workload Configuration &amp; SLA Tuning</span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Adjust numeric parameters directly if you have specific hardware or SLA constraints:
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] font-mono">
                  <span>{workloadInputs.qps} RPS</span>
                  <span className="text-[var(--text-tertiary)]">•</span>
                  <span>{workloadInputs.p95_sla_ms}ms SLA</span>
                  <span className="text-[var(--text-tertiary)]">•</span>
                  <span>${workloadInputs.budget_usd}/mo</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {/* 1. Target RPS */}
                <div className="bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-md p-4 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                        <span>Traffic Volume (RPS)</span>
                      </label>
                      <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                        {workloadInputs.qps} req/s
                      </span>
                    </div>
                    <input
                      type="number"
                      min="10"
                      max="5000"
                      step="25"
                      value={workloadInputs.qps}
                      onChange={(e) => handleManualFieldChange('qps', parseFloat(e.target.value) || 100)}
                      className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    />
                    <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">
                      Rule of thumb: 10K DAU ≈ 25 RPS · 100K DAU ≈ 240 RPS
                    </span>
                  </div>
                  <div className="flex items-center gap-1 pt-1">
                    {[100, 240, 500, 1000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleManualFieldChange('qps', val)}
                        className={`flex-1 text-[11px] font-mono py-1 rounded border transition-colors cursor-pointer text-center ${
                          workloadInputs.qps === val
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold'
                            : 'bg-[var(--surface-container-high)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Latency SLA */}
                <div className="bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-md p-4 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
                        <span>p95 Latency SLA</span>
                      </label>
                      <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                        &lt; {workloadInputs.p95_sla_ms} ms
                      </span>
                    </div>
                    <input
                      type="number"
                      min="10"
                      max="2000"
                      step="10"
                      value={workloadInputs.p95_sla_ms}
                      onChange={(e) => handleManualFieldChange('p95_sla_ms', parseFloat(e.target.value) || 100)}
                      className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    />
                    <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">
                      &lt; 100ms keeps mobile feed browsing smooth
                    </span>
                  </div>
                  <div className="flex items-center gap-1 pt-1">
                    {[50, 100, 150, 300].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleManualFieldChange('p95_sla_ms', val)}
                        className={`flex-1 text-[11px] font-mono py-1 rounded border transition-colors cursor-pointer text-center ${
                          workloadInputs.p95_sla_ms === val
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold'
                            : 'bg-[var(--surface-container-high)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {val}ms
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Read / Write Split */}
                <div className="bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-md p-4 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5 text-[var(--status-active)]" />
                        <span>Read / Write Ratio</span>
                      </label>
                      <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                        {Math.round(workloadInputs.read_ratio * 100)}% R / {Math.round(workloadInputs.write_ratio * 100)}% W
                      </span>
                    </div>

                    {/* Dual color split indicator */}
                    <div className="h-2 w-full rounded overflow-hidden flex bg-[var(--surface-container-high)] my-2">
                      <div
                        className="bg-[var(--status-active)] transition-all duration-200"
                        style={{ width: `${workloadInputs.read_ratio * 100}%` }}
                        title={`Read: ${Math.round(workloadInputs.read_ratio * 100)}%`}
                      />
                      <div
                        className="bg-[var(--status-warning)] transition-all duration-200"
                        style={{ width: `${workloadInputs.write_ratio * 100}%` }}
                        title={`Write: ${Math.round(workloadInputs.write_ratio * 100)}%`}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">
                      Social/photo is 90/10; Transactional is 40/60
                    </span>
                  </div>
                  <div className="flex items-center gap-1 pt-1">
                    {[
                      { r: 0.9, w: 0.1, label: '90/10' },
                      { r: 0.8, w: 0.2, label: '80/20' },
                      { r: 0.5, w: 0.5, label: '50/50' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          handleManualFieldChange('read_ratio', preset.r);
                          handleManualFieldChange('write_ratio', preset.w);
                        }}
                        className={`flex-1 text-[11px] font-mono py-1 rounded border transition-colors cursor-pointer text-center ${
                          Math.round(workloadInputs.read_ratio * 10) === Math.round(preset.r * 10)
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold'
                            : 'bg-[var(--surface-container-high)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. Monthly Budget */}
                <div className="bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-md p-4 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                        <DollarSign className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
                        <span>Monthly Budget</span>
                      </label>
                      <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                        ${workloadInputs.budget_usd} / mo
                      </span>
                    </div>
                    <input
                      type="number"
                      min="50"
                      max="5000"
                      step="50"
                      value={workloadInputs.budget_usd}
                      onChange={(e) => handleManualFieldChange('budget_usd', parseFloat(e.target.value) || 250)}
                      className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    />
                    <span className="text-[10px] text-[var(--text-tertiary)] mt-1 block">
                      $250 covers managed Redis + PostgreSQL tier
                    </span>
                  </div>
                  <div className="flex items-center gap-1 pt-1">
                    {[100, 250, 500, 1000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleManualFieldChange('budget_usd', val)}
                        className={`flex-1 text-[11px] font-mono py-1 rounded border transition-colors cursor-pointer text-center ${
                          workloadInputs.budget_usd === val
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold'
                            : 'bg-[var(--surface-container-high)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        ${val}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Progressive Disclosure: Advanced Simulation Settings Accordion */}
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="flex items-center justify-between w-full text-left text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1.5 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[var(--text-tertiary)]" />
                    <span>Advanced Simulation Parameters (SimPy queue duration, seeds, rounds)</span>
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)]" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 mt-2 border-t border-[var(--border-subtle)]">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] block">
                        SimPy Duration (s)
                      </label>
                      <input
                        type="number"
                        min="1.0"
                        max="30.0"
                        step="0.5"
                        value={options.simulation_duration_seconds}
                        onChange={(e) => handleOptionChange('simulation_duration_seconds', parseFloat(e.target.value) || 5.0)}
                        className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] block">
                        Max Investigation Rounds
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={options.max_investigation_rounds}
                        onChange={(e) => handleOptionChange('max_investigation_rounds', parseInt(e.target.value) || 3)}
                        className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)] block">
                        Simulation Random Seed
                      </label>
                      <input
                        type="number"
                        value={options.random_seed}
                        onChange={(e) => handleOptionChange('random_seed', parseInt(e.target.value) || 42)}
                        className="w-full bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Primary Action Button Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <div className="text-xs sm:text-sm text-[var(--text-secondary)] flex items-center gap-2">
              <span>Ready to simulate and evaluate 3 candidate architectures against your requirements.</span>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleRunWorkflow()}
              className="w-full sm:w-auto h-12 px-8 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 cursor-pointer shadow-md transition-all disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-[var(--text-on-accent)]" />
                  <span>Simulating Discrete Events...</span>
                </>
              ) : (
                <>
                  <span>Simulate &amp; Generate Blueprint</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
