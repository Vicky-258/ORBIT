import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import useDialogFocus from '../../hooks/useDialogFocus';
import { runStressTest } from '../../api/client';
import {
  Activity,
  Sliders,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Zap,
  Layers,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  X,
  Award,
} from 'lucide-react';

const PRESET_SCENARIOS = [
  {
    id: 'surge_3x',
    title: '3x Peak Traffic Spike',
    desc: 'Simulate high concurrency surge up to 300% offered load',
    multiplier: 3.0,
    readRatio: 0.85,
    slaMs: 100,
    icon: TrendingUp,
  },
  {
    id: 'write_burst',
    title: '50% Write Burst Event',
    desc: 'Flash sale or viral write rush testing database lock queues',
    multiplier: 1.5,
    readRatio: 0.50,
    slaMs: 100,
    icon: Zap,
  },
  {
    id: 'cache_cold',
    title: 'Cold Cache Drop',
    desc: 'Simulate high cache eviction and uncacheable queries',
    multiplier: 1.2,
    readRatio: 0.65,
    slaMs: 100,
    icon: Layers,
  },
  {
    id: 'strict_sla',
    title: 'Strict SLA (<35ms)',
    desc: 'Tighten latency threshold to evaluate ultra-low latency fitness',
    multiplier: 1.0,
    readRatio: 0.85,
    slaMs: 35,
    icon: Clock,
  },
];

export default function WhatIfStressTester({ isModal = false, onClose = null }) {
  const { response, workloadInputs, updateWorkloadField, handleRunWorkflow } = useApp();

  const decisionWorkload = response?.decision_result?.workload || response?.workload || {};
  const baseQps = workloadInputs.qps || decisionWorkload.request_rate_rps || 500;
  const baseSla = workloadInputs.p95_sla_ms || decisionWorkload.p95_latency_target_ms || 100;
  const baseReadRatio = workloadInputs.read_ratio ?? decisionWorkload.read_ratio ?? 0.85;

  // Stressed workload tuning controls
  const [multiplier, setMultiplier] = useState(1.5);
  const [readRatio, setReadRatio] = useState(baseReadRatio);
  const [targetSla, setTargetSla] = useState(baseSla);

  const [stressData, setStressData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const dialogRef = useRef(null);

  useDialogFocus({
    isOpen: Boolean(isModal),
    onClose: () => onClose && onClose(),
    containerRef: dialogRef,
  });
  const [hoveredPoint, setHoveredPoint] = useState(null);

  const effectiveQps = Math.round(baseQps * multiplier);
  const writeRatio = parseFloat((1 - readRatio).toFixed(2));

  // Run discrete-event stress test via backend SimPy engine
  useEffect(() => {
    let active = true;
    const fetchStress = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await runStressTest({
          base_workload: {
            request_rate_rps: baseQps,
            p95_latency_target_ms: targetSla,
            max_monthly_budget_usd: decisionWorkload.max_monthly_budget_usd || decisionWorkload.budget_usd || 250,
            read_ratio: readRatio,
            write_ratio: writeRatio,
            soft_preferences: decisionWorkload.soft_preferences || undefined,
          },
          scale_multiplier: multiplier,
          read_ratio: readRatio,
          write_ratio: writeRatio,
          p95_sla_ms: targetSla,
          include_multi_step_curve: true,
        });
        if (active) {
          setStressData(res);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          console.error('Stress test error:', err);
          setError(err.message || 'Failed to execute SimPy stress test.');
          setLoading(false);
        }
      }
    };

    const timer = setTimeout(fetchStress, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [baseQps, multiplier, readRatio, writeRatio, targetSla]);

  const handleApplyScenario = (preset) => {
    setMultiplier(preset.multiplier);
    setReadRatio(preset.readRatio);
    setTargetSla(preset.slaMs);
  };

  const handleAdoptAsBaseline = () => {
    updateWorkloadField('qps', effectiveQps);
    updateWorkloadField('read_ratio', readRatio);
    updateWorkloadField('write_ratio', writeRatio);
    updateWorkloadField('p95_sla_ms', targetSla);
    handleRunWorkflow();
    if (onClose) onClose();
  };

  // SVG Curve Calculations
  const curvePoints = stressData?.curve || [];
  const svgDimensions = { width: 560, height: 200, padX: 45, padY: 25 };

  const { maxLatency, rpsRange } = useMemo(() => {
    let maxL = targetSla * 1.5;
    let minR = Infinity;
    let maxR = -Infinity;

    curvePoints.forEach((pt) => {
      minR = Math.min(minR, pt.rps);
      maxR = Math.max(maxR, pt.rps);
      Object.values(pt.candidates || {}).forEach((c) => {
        if (c.p95_latency_ms != null && c.p95_latency_ms < 1500) {
          maxL = Math.max(maxL, c.p95_latency_ms * 1.15);
        }
      });
    });

    return {
      maxLatency: Math.max(maxL, 120),
      rpsRange: { min: minR === Infinity ? 250 : minR, max: maxR === -Infinity ? 1500 : maxR },
    };
  }, [curvePoints, targetSla]);

  const getSvgX = (rps) => {
    const range = rpsRange.max - rpsRange.min || 1;
    return svgDimensions.padX + ((rps - rpsRange.min) / range) * (svgDimensions.width - 2 * svgDimensions.padX);
  };

  const getSvgY = (lat) => {
    const clamped = Math.min(lat, maxLatency);
    return svgDimensions.height - svgDimensions.padY - (clamped / maxLatency) * (svgDimensions.height - 2 * svgDimensions.padY);
  };

  const slaLineY = getSvgY(targetSla);

  const candidateLineColors = {
    arch_a_simple: '#A855F7', // Purple
    arch_b_cached: '#78C288', // Emerald/Mint
    arch_c_async: '#F59E6D',  // Amber
  };

  const content = (
    <div className="space-y-6 text-[var(--text-primary)] font-sans">
      {/* 1. Header & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 text-[10px] font-mono font-semibold">
              <Activity className="w-3 h-3" />
              SimPy Discrete-Event Queue Engine
            </span>
            <span className="text-xs text-[var(--text-tertiary)] font-mono">
              Poisson Arrival Stress Simulation
            </span>
          </div>
          <h2 id="stress-simulator-title" className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight">
            &quot;What-If&quot; Concurrency &amp; Traffic Stress Studio
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-2xl">
            Simulate traffic surges, write bursts, and cache degradation against candidate architectures to detect queuing saturation and operational breaking points.
          </p>
        </div>

        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer self-start sm:self-auto"
            title="Close What-If Tester (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 2. Quick Preset Stress Scenarios */}
      <div>
        <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] block mb-2 font-semibold">
          Pre-Configured Stress Scenarios:
        </span>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PRESET_SCENARIOS.map((p) => {
            const Icon = p.icon;
            const isSelected = multiplier === p.multiplier && readRatio === p.readRatio && targetSla === p.slaMs;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyScenario(p)}
                className={`p-3 rounded-md border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--surface-container-high)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/30'
                    : 'bg-[var(--surface-container-lowest)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] hover:bg-[var(--surface-container-low)]'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-tertiary)]'}`} />
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">{p.title}</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-2">
                  {p.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Interactive Workload Tuning Sliders */}
      <div className="p-5 rounded-lg bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] font-mono flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Live Workload Calibration Sliders
          </span>
          <span className="text-xs text-[var(--text-tertiary)] font-mono">
            Baseline: {baseQps} RPS
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1">
          {/* Slider 1: Concurrency Multiplier */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-[var(--text-secondary)]">Traffic Load Multiplier</span>
              <span className="font-mono font-bold text-[var(--accent-primary)] px-2 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)]">
                {multiplier.toFixed(1)}x ({effectiveQps} RPS)
              </span>
            </div>
            <input
              type="range"
              min="0.5"
              max="4.0"
              step="0.1"
              value={multiplier}
              onChange={(e) => setMultiplier(parseFloat(e.target.value))}
              className="w-full h-1.5 rounded bg-[var(--surface-container-high)] accent-[var(--accent-primary)] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-[var(--text-tertiary)]">
              <span>0.5x (250)</span>
              <span>1.0x (500)</span>
              <span>2.5x (1250)</span>
              <span>4.0x (2000)</span>
            </div>
          </div>

          {/* Slider 2: Read / Write Ratio */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-[var(--text-secondary)]">Read / Write Ratio</span>
              <span className="font-mono font-bold text-[var(--text-primary)] px-2 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)]">
                {Math.round(readRatio * 100)}% R / {Math.round(writeRatio * 100)}% W
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="0.95"
              step="0.05"
              value={readRatio}
              onChange={(e) => setReadRatio(parseFloat(e.target.value))}
              className="w-full h-1.5 rounded bg-[var(--surface-container-high)] accent-[var(--accent-primary)] cursor-pointer"
            />
            <div className="flex justify-between gap-2 text-[10px] font-mono text-[var(--text-tertiary)] whitespace-nowrap">
              <span>20/80 Writes</span>
              <span>50/50 Balanced</span>
              <span>95/5 Reads</span>
            </div>
          </div>

          {/* Slider 3: p95 SLA Constraint */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-[var(--text-secondary)]">p95 Latency SLA Cap</span>
              <span className="font-mono font-bold text-[var(--status-active)] px-2 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)]">
                &lt; {targetSla} ms
              </span>
            </div>
            <input
              type="range"
              min="20"
              max="250"
              step="5"
              value={targetSla}
              onChange={(e) => setTargetSla(parseFloat(e.target.value))}
              className="w-full h-1.5 rounded bg-[var(--surface-container-high)] accent-[var(--status-active)] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-[var(--text-tertiary)]">
              <span>Strict (20ms)</span>
              <span>Target (100ms)</span>
              <span>Relaxed (250ms)</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Live SimPy Latency Curve & Interactive Visualization */}
      <div className="p-5 rounded-lg bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] font-mono">
              SimPy Predicted p95 Latency Curve Across Concurrency Load
            </span>
            {loading && (
              <span className="inline-block w-2 h-2 rounded-[2px] bg-[var(--signal-emerald)]" />
            )}
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-[var(--accent-primary)]" />
              Arch A (Simple)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-[var(--status-active)]" />
              Arch B (Cached)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-[var(--status-warning)]" />
              Arch C (Async)
            </span>
            <span className="flex items-center gap-1.5 text-[var(--status-warning)]">
              <span className="w-3 border-t-2 border-dashed border-[var(--status-warning)]" />
              SLA Limit ({targetSla}ms)
            </span>
          </div>
        </div>

        {/* SVG Chart */}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgDimensions.width} ${svgDimensions.height}`}
            className="w-full h-48 sm:h-56 select-none"
          >
            {/* Grid Lines */}
            <line
              x1={svgDimensions.padX}
              y1={svgDimensions.height - svgDimensions.padY}
              x2={svgDimensions.width - svgDimensions.padX}
              y2={svgDimensions.height - svgDimensions.padY}
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />
            <line
              x1={svgDimensions.padX}
              y1={svgDimensions.padY}
              x2={svgDimensions.padX}
              y2={svgDimensions.height - svgDimensions.padY}
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />

            {/* Target SLA Threshold Line */}
            <line
              x1={svgDimensions.padX}
              y1={slaLineY}
              x2={svgDimensions.width - svgDimensions.padX}
              y2={slaLineY}
              stroke="var(--status-warning)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text
              x={svgDimensions.width - svgDimensions.padX - 4}
              y={slaLineY - 4}
              textAnchor="end"
              className="text-[9px] fill-[var(--status-warning)] font-mono font-bold"
            >
              SLA: {targetSla}ms
            </text>

            {/* Candidate Curves */}
            {['arch_a_simple', 'arch_b_cached', 'arch_c_async'].map((candId) => {
              const points = curvePoints
                .filter((p) => p.candidates?.[candId]?.p95_latency_ms != null)
                .map((p) => ({
                  x: getSvgX(p.rps),
                  y: getSvgY(p.candidates[candId].p95_latency_ms),
                  rps: p.rps,
                  latency: p.candidates[candId].p95_latency_ms,
                  candId,
                }));

              if (points.length === 0) return null;
              const pathD = points.reduce((acc, pt, idx) => `${acc} ${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`, '');
              const strokeColor = candidateLineColors[candId] || 'var(--text-tertiary)';

              return (
                <g key={candId}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-all duration-300"
                  />
                  {points.map((pt, pIdx) => (
                    <circle
                      key={pIdx}
                      cx={pt.x}
                      cy={pt.y}
                      r="3.5"
                      fill={strokeColor}
                      stroke="var(--surface-container-lowest)"
                      strokeWidth="1.5"
                      className="cursor-pointer hover:scale-150 transition-transform"
                      onMouseEnter={() => setHoveredPoint(pt)}
                      onMouseLeave={() => setHoveredPoint(null)}
                    />
                  ))}
                </g>
              );
            })}

            {/* X-axis labels */}
            {curvePoints.map((pt, i) => (
              <text
                key={i}
                x={getSvgX(pt.rps)}
                y={svgDimensions.height - 8}
                textAnchor="middle"
                className="text-[9px] fill-[var(--text-tertiary)] font-mono"
              >
                {pt.rps}RPS
              </text>
            ))}

            {/* Current Stressed Indicator Line */}
            <line
              x1={getSvgX(effectiveQps)}
              y1={svgDimensions.padY}
              x2={getSvgX(effectiveQps)}
              y2={svgDimensions.height - svgDimensions.padY}
              stroke="var(--accent-primary)"
              strokeWidth="1.5"
              strokeDasharray="2 2"
            />
            <text
              x={getSvgX(effectiveQps)}
              y={svgDimensions.padY - 4}
              textAnchor="middle"
              className="text-[9px] fill-[var(--accent-primary)] font-mono font-bold"
            >
              Current: {effectiveQps} RPS
            </text>
          </svg>
        </div>

        {/* Hovered Point Tooltip Pill */}
        {hoveredPoint && (
          <div className="flex items-center justify-center">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-xs font-mono">
              <span className="font-bold">{hoveredPoint.rps} RPS</span>
              <span>·</span>
              <span>p95: {hoveredPoint.latency}ms</span>
              <span>·</span>
              <span className={hoveredPoint.latency <= targetSla ? 'text-[var(--status-active)] font-bold' : 'text-[var(--status-warning)] font-bold'}>
                {hoveredPoint.latency <= targetSla ? 'Within SLA' : 'SLA Breached'}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* 5. Candidate Evaluation Under Stressed Workload */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(stressData?.candidates || []).map((cand) => {
          const isWinner = cand.id === stressData.winner_id;
          const isBreached = !cand.is_sla_met;

          return (
            <div
              key={cand.id}
              className={`p-5 rounded-md border flex flex-col justify-between transition-all ${
                isWinner
                  ? 'bg-[var(--surface-container-lowest)] border-[var(--status-active)]/50 ring-1 ring-[var(--status-active)]/20'
                  : 'bg-[var(--surface-container-lowest)] border-[var(--border-subtle)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold uppercase tracking-wider ${
                    isWinner
                      ? 'bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20'
                      : 'bg-[var(--surface-container-high)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]'
                  }`}>
                    {isWinner ? 'Best Under Stress' : 'Candidate'}
                  </span>

                  <span className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold ${
                    isBreached ? 'text-[var(--status-warning)]' : 'text-[var(--status-active)]'
                  }`}>
                    {isBreached ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{isBreached ? 'SLA Breached' : 'SLA Met'}</span>
                  </span>
                </div>

                <h3 className="text-sm font-bold text-[var(--text-primary)] leading-snug">
                  {cand.name}
                </h3>

                <div className="my-3 space-y-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className={`text-2xl font-extrabold font-mono tracking-tight ${isBreached ? 'text-[var(--status-warning)]' : 'text-[var(--status-active)]'}`}>
                      {cand.p95_latency_ms}
                    </span>
                    <span className="text-xs text-[var(--text-tertiary)] font-mono">ms p95</span>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--text-tertiary)] block">
                    Throughput: {cand.throughput_achieved_rps} RPS · DB CPU: {cand.db_utilization}%
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between text-[var(--text-tertiary)]">
                  <span>Breaking Point:</span>
                  <span className="text-[var(--text-primary)] font-semibold">~{cand.breaking_point_rps} RPS</span>
                </div>
                <div className="text-[10px] text-[var(--text-secondary)] leading-tight pt-1">
                  {cand.failure_mode}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 6. Senior Architect Verdict Banner */}
      {stressData?.verdict && (
        <div className="p-5 rounded-lg bg-[var(--surface-container-high)] border border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-[var(--accent-primary)] uppercase tracking-wider">
            <Award className="w-4 h-4" />
            <span>Senior Systems Architect Stress Verdict:</span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
            {stressData.verdict}
          </p>
        </div>
      )}

      {/* 7. Footer Actions */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)] flex-wrap">
        <button
          type="button"
          onClick={() => {
            setMultiplier(1.0);
            setReadRatio(baseReadRatio);
            setTargetSla(baseSla);
          }}
          className="flex items-center gap-1.5 px-4 py-2 rounded border border-[var(--border-subtle)] bg-[var(--surface-container-high)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset to Base Workload</span>
        </button>

        <div className="flex items-center gap-2">
          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-[var(--border-subtle)] bg-transparent hover:bg-[var(--surface-container-high)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
            >
              Close
            </button>
          )}

          <button
            type="button"
            onClick={handleAdoptAsBaseline}
            className="flex items-center gap-2 px-5 py-2 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-bold transition-all shadow-md cursor-pointer"
          >
            <span>Adopt {effectiveQps} RPS as Workspace Baseline</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-fadeIn" role="dialog" aria-modal="true" aria-labelledby="stress-simulator-title">
        <div
          className="fixed inset-0"
          onClick={onClose}
        />
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-[var(--elevated-folio)] border border-[var(--hairline-border)] rounded-lg p-6 sm:p-8 shadow-[var(--shadow-folio)] z-10 scrollbar-thin scrollbar-thumb-[var(--border-muted)] outline-none"
        >
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-7 rounded-lg bg-[var(--elevated-folio)] border border-[var(--hairline-border)]">
      {content}
    </div>
  );
}
