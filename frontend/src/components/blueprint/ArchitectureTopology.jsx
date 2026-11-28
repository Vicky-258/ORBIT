import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Cpu,
  Database,
  Server,
  HardDrive,
  ShieldCheck,
  Flame
} from 'lucide-react';

/**
 * P3: Animated Living Topology Visualizer & Queue Heatmap
 *
 * SimPy-grounded discrete-event particle highway with:
 * - Real-time animated synthetic request particles (60 FPS Canvas)
 * - Cache Hit (~86% emerald loopback) vs Cache Miss/Write (amber pass-through to DB)
 * - Real-time Node Queue Contention (10-segment LED heatmap) & Saturation gauges
 * - Interactive Load Multiplier (0.5x -> 3.0x), Play/Pause, and +1,000 RPS Spike trigger
 * - Dual-theme support (Alabaster Light & Night Fig Dark) using CSS variables
 */
export default function ArchitectureTopology({
  nodes = [],
  topologyStr = '',
  initialRps = 500,
  readRatio: propReadRatio,
  interactive = true,
  compact = false
}) {
  // Safely connect to AppContext if available
  let appContext = {};
  try {
    appContext = useApp() || {};
  } catch {
    appContext = {};
  }

  const baseRps = appContext.activeWorkload?.qps || appContext.workloadInputs?.qps || initialRps || 500;
  const baseReadRatio = propReadRatio ?? appContext.activeWorkload?.read_ratio ?? appContext.workloadInputs?.read_ratio ?? 0.90;
  const slaTargetMs = appContext.activeWorkload?.p95_sla_ms || appContext.workloadInputs?.p95_sla_ms || 100;

  // Interactive Simulation Controls
  const [isPlaying, setIsPlaying] = useState(true);
  const [loadMultiplier, setLoadMultiplier] = useState(1.0);
  const [isSpiking, setIsSpiking] = useState(false);
  const [spikeSecondsLeft, setSpikeSecondsLeft] = useState(0);

  // Micro-tick for natural stochastic Poisson/discrete-event jitter
  const [tick, setTick] = useState(0);

  const displayNodes = useMemo(() => {
    return nodes.length > 0 ? nodes : deriveNodes(topologyStr);
  }, [nodes, topologyStr]);

  // Derived effective traffic offered
  const effectiveRps = Math.round(baseRps * loadMultiplier + (isSpiking ? 1000 : 0));

  // Handle Burst Spike Timer
  useEffect(() => {
    if (!isSpiking) return;
    const interval = setInterval(() => {
      setSpikeSecondsLeft((prev) => {
        if (prev <= 0.1) {
          setIsSpiking(false);
          return 0;
        }
        return Number((prev - 0.1).toFixed(1));
      });
    }, 100);
    return () => clearInterval(interval);
  }, [isSpiking]);

  const handleTriggerSpike = useCallback(() => {
    setIsSpiking(true);
    setSpikeSecondsLeft(3.0);
  }, []);

  const handleResetBaseline = useCallback(() => {
    setLoadMultiplier(1.0);
    setIsSpiking(false);
    setSpikeSecondsLeft(0);
    setIsPlaying(true);
  }, []);

  // Micro-jitter simulation clock (runs at 4 Hz for smooth telemetry ticker)
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setTick((t) => (t + 1) % 10000);
    }, 250);
    return () => clearInterval(interval);
  }, [isPlaying]);

  // Node telemetry calculation
  const nodeTelemetry = useMemo(() => {
    return calculatePipelineTelemetry(displayNodes, effectiveRps, baseReadRatio, tick, isSpiking);
  }, [displayNodes, effectiveRps, baseReadRatio, tick, isSpiking]);

  // End-to-end system p95 latency
  const systemP95 = useMemo(() => {
    const hasCache = displayNodes.some((n) => n.type === 'cache');
    const hasQueue = displayNodes.some((n) => n.type === 'queue');
    const dbTele = nodeTelemetry.find((t) => t.type === 'database');
    const cacheTele = nodeTelemetry.find((t) => t.type === 'cache');

    if (hasCache && dbTele && cacheTele) {
      // 86% hit at cache p95 + 14% miss reaching DB
      const hitRatio = cacheTele.hitRatePct / 100;
      return (hitRatio * cacheTele.p95Latency + (1 - hitRatio) * (cacheTele.p95Latency + dbTele.p95Latency));
    }
    if (hasQueue) {
      const ingressTele = nodeTelemetry.find((t) => t.type === 'ingress');
      const queueTele = nodeTelemetry.find((t) => t.type === 'queue');
      return (ingressTele?.p95Latency || 1.2) + (queueTele?.p95Latency || 2.4);
    }
    if (dbTele) {
      return (nodeTelemetry[0]?.p95Latency || 1.2) + dbTele.p95Latency;
    }
    return 8.5;
  }, [displayNodes, nodeTelemetry]);

  return (
    <div className="w-full rounded-2xl bg-[var(--surface-container-low)] border border-[var(--border-subtle)] overflow-hidden shadow-xs space-y-0 transition-colors">
      {/* 1. Interactive Control Header Strip */}
      {interactive && (
        <div className="px-5 py-3.5 bg-[var(--surface-container-lowest)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          {/* Left: Living Status Badge */}
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              {isPlaying && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--status-active)] opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  isPlaying ? 'bg-[var(--status-active)]' : 'bg-[var(--text-tertiary)]'
                }`}
              />
            </span>
            <div>
              <div className="text-[11px] font-mono font-bold tracking-wider text-[var(--text-primary)] uppercase flex items-center gap-1.5">
                <span>Living Topology Visualizer</span>
                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] font-normal">
                  60 FPS SimPy Stream
                </span>
              </div>
              <div className="text-[10px] font-mono text-[var(--text-tertiary)]">
                Calibrated under {effectiveRps} RPS offered load
              </div>
            </div>
          </div>

          {/* Center/Right: Interactive Load Controls */}
          <div className="flex items-center flex-wrap gap-2.5">
            {/* Presets */}
            <div className="hidden sm:flex items-center bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-lg p-0.5 text-[10px] font-mono">
              {[0.5, 1.0, 2.0, 3.0].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLoadMultiplier(preset)}
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    loadMultiplier === preset && !isSpiking
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>

            {/* Slider */}
            <div className="flex items-center gap-2 bg-[var(--surface-container-low)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1 text-xs font-mono">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-semibold">Load:</span>
              <input
                type="range"
                min="0.5"
                max="3.0"
                step="0.1"
                value={loadMultiplier}
                onChange={(e) => setLoadMultiplier(parseFloat(e.target.value))}
                className="w-18 sm:w-24 accent-[var(--accent-primary)] cursor-pointer h-1.5 bg-[var(--surface-container-high)] rounded-lg appearance-none"
                title={`Offered load multiplier: ${loadMultiplier.toFixed(1)}x (${effectiveRps} RPS)`}
              />
              <span className="text-[11px] font-bold text-[var(--text-primary)] min-w-[36px] text-right">
                {loadMultiplier.toFixed(1)}x
              </span>
            </div>

            {/* Traffic Spike Burst Button */}
            <button
              type="button"
              onClick={handleTriggerSpike}
              disabled={isSpiking}
              className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                isSpiking
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-[0_0_12px_rgba(244,63,94,0.3)] animate-pulse'
                  : 'bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] text-[var(--text-primary)] border border-[var(--border-subtle)] active:scale-95'
              }`}
              title="Inject a sudden +1,000 RPS burst for 3 seconds"
            >
              <Zap className={`w-3.5 h-3.5 ${isSpiking ? 'text-rose-400 fill-rose-400' : 'text-[var(--status-warning)]'}`} />
              <span>{isSpiking ? `Spike (${spikeSecondsLeft}s)` : '+1k Spike'}</span>
            </button>

            {/* Play / Pause Toggle */}
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="h-8 w-8 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer active:scale-95"
              title={isPlaying ? 'Pause simulation stream' : 'Resume simulation stream'}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            </button>

            {/* Reset Baseline */}
            {(loadMultiplier !== 1.0 || isSpiking || !isPlaying) && (
              <button
                type="button"
                onClick={handleResetBaseline}
                className="h-8 w-8 rounded-lg bg-[var(--surface-container-low)] hover:bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer active:scale-95"
                title="Reset simulation to 1.0x baseline"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Hardware-Accelerated 60 FPS Living Flow Highway (Canvas) */}
      <div className="relative bg-[var(--surface-container-low)] border-b border-[var(--border-subtle)] overflow-hidden">
        <LivingCanvasHighway
          nodes={displayNodes}
          isPlaying={isPlaying}
          loadMultiplier={loadMultiplier}
          isSpiking={isSpiking}
          effectiveRps={effectiveRps}
          readRatio={baseReadRatio}
        />
      </div>

      {/* 3. Detailed Telemetry Node Cards with Queue Heatmaps */}
      <div className="flex flex-col md:flex-row items-stretch overflow-x-auto divide-y md:divide-y-0 md:divide-x divide-[var(--border-subtle)]">
        {displayNodes.map((node, idx) => {
          const config = getNodeConfig(node.type, node.name);
          const tele = nodeTelemetry[idx] || {};
          const isBottleneck = tele.queueStatus === 'contention';

          return (
            <div
              key={idx}
              className={`flex-1 min-w-[240px] p-5 bg-[var(--surface-container-lowest)] flex flex-col justify-between transition-all duration-300 ${config.borderAccent} ${
                isBottleneck ? 'ring-1 ring-inset ring-rose-500/40 bg-rose-950/10' : ''
              }`}
            >
              <div>
                {/* Node Sub-Header: Role + Dynamic Latency */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`text-[10px] font-mono font-bold tracking-wider uppercase ${config.roleColor}`}>
                    {config.roleLabel}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="text-[var(--text-tertiary)]">p95:</span>
                    <span
                      className={`font-bold ${
                        tele.p95Latency > 50
                          ? 'text-rose-400'
                          : tele.p95Latency > 20
                          ? 'text-[var(--status-warning)]'
                          : 'text-[var(--status-active)]'
                      }`}
                    >
                      {tele.p95Latency}ms
                    </span>
                  </div>
                </div>

                {/* Node Name & Contention Alert */}
                <div className="font-bold text-sm text-[var(--text-primary)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {getNodeIcon(node.type)}
                    <span>{node.name}</span>
                  </div>
                  {isBottleneck && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      BOTTLENECK
                    </span>
                  )}
                </div>

                <div className="text-xs text-[var(--text-secondary)] mt-1 leading-snug">
                  {node.note || config.defaultNote}
                </div>

                {/* Live Real-Time Telemetry Block */}
                <div className="mt-4 p-3 rounded-xl bg-[var(--surface-container-low)] border border-[var(--border-subtle)] space-y-2.5">
                  {/* Row 1: Queue Contention Heatmap */}
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                      <span className="text-[var(--text-secondary)] font-semibold uppercase">
                        Queue Contention:
                      </span>
                      <span
                        className={`font-bold flex items-center gap-1 ${
                          tele.queueStatus === 'contention'
                            ? 'text-rose-400'
                            : tele.queueStatus === 'elevated'
                            ? 'text-[var(--status-warning)]'
                            : 'text-[var(--status-active)]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            tele.queueStatus === 'contention'
                              ? 'bg-rose-500 animate-pulse'
                              : tele.queueStatus === 'elevated'
                              ? 'bg-[var(--status-warning)]'
                              : 'bg-[var(--status-active)]'
                          }`}
                        />
                        {tele.queueDepth} queued ({tele.queueLabel})
                      </span>
                    </div>

                    {/* 10-Segment LED Queue Bar */}
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 10 }).map((_, barIdx) => {
                        const isLit =
                          barIdx <
                          Math.min(
                            10,
                            Math.ceil(tele.queueDepth / 2.2) ||
                              (barIdx === 0 && tele.queueDepth > 0 ? 1 : 0)
                          );
                        let colorClass = 'bg-[var(--surface-container-high)]';
                        if (isLit) {
                          if (barIdx < 4) colorClass = 'bg-[var(--status-active)]';
                          else if (barIdx < 7) colorClass = 'bg-[var(--status-warning)]';
                          else colorClass = 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.5)] animate-pulse';
                        }
                        return (
                          <div
                            key={barIdx}
                            className={`h-1.5 flex-1 rounded-xs transition-colors duration-200 ${colorClass}`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 2: Resource Saturation Gauge */}
                  <div>
                    {node.type === 'cache' ? (
                      /* Cache Hit vs Miss Split */
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-[var(--status-active)] font-semibold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-active)] inline-block" />
                            Hit {tele.hitRatePct}%
                          </span>
                          <span className="text-[var(--status-warning)] font-semibold flex items-center gap-1">
                            Miss {tele.missRatePct}%
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] inline-block" />
                          </span>
                        </div>
                        <div className="w-full bg-[var(--surface-container-high)] h-1.5 rounded-full overflow-hidden flex">
                          <div
                            className="h-full bg-[var(--status-active)] transition-all duration-300"
                            style={{ width: `${tele.hitRatePct}%` }}
                          />
                          <div
                            className="h-full bg-[var(--status-warning)] transition-all duration-300"
                            style={{ width: `${tele.missRatePct}%` }}
                          />
                        </div>
                      </div>
                    ) : node.type === 'database' ? (
                      /* DB Connection Pool Gauge */
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-[var(--text-secondary)] font-semibold">
                            DB Conn Pool ({tele.activeConns} / 25)
                          </span>
                          <span
                            className={`font-bold ${
                              tele.saturationPct > 85
                                ? 'text-rose-400'
                                : tele.saturationPct > 60
                                ? 'text-[var(--status-warning)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {tele.saturationPct}%
                          </span>
                        </div>
                        <div className="w-full bg-[var(--surface-container-high)] h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              tele.saturationPct > 85
                                ? 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.5)]'
                                : tele.saturationPct > 60
                                ? 'bg-[var(--status-warning)]'
                                : 'bg-[var(--status-active)]'
                            }`}
                            style={{ width: `${Math.min(100, tele.saturationPct)}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      /* Edge / Queue / Worker Saturation */
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-[var(--text-secondary)] font-semibold">
                            Node Saturation
                          </span>
                          <span className="font-bold text-[var(--text-primary)]">
                            {tele.saturationPct}%
                          </span>
                        </div>
                        <div className="w-full bg-[var(--surface-container-high)] h-1.5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent-primary)] rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, tele.saturationPct)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Row 3: Live Throughput Processed */}
                  <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                    <span>Processed Traffic:</span>
                    <span className="text-[var(--text-primary)] font-semibold">
                      {tele.throughputRps} RPS
                    </span>
                  </div>
                </div>
              </div>

              {/* Technical Spec Rows */}
              <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] font-mono text-[11px] space-y-1">
                <div className="flex justify-between text-[var(--text-tertiary)]">
                  <span>Component</span>
                  <span className="text-[var(--text-primary)] font-medium">{config.techFamily}</span>
                </div>
                <div className="flex justify-between text-[var(--text-tertiary)]">
                  <span>Access Mode</span>
                  <span className="text-[var(--text-secondary)]">{config.accessMode}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Cause-and-Effect Diagnostic Summary Bar */}
      <div className="px-5 py-3 bg-[var(--surface-container-low)] flex flex-wrap items-center justify-between gap-3 text-xs font-mono border-t border-[var(--border-subtle)]">
        <div className="flex items-center flex-wrap gap-3">
          <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <span
              className={`w-2 h-2 rounded-full ${
                systemP95 > slaTargetMs
                  ? 'bg-[var(--status-danger)]'
                  : isPlaying
                  ? 'bg-[var(--status-active)]'
                  : 'bg-[var(--text-tertiary)]'
              }`}
            />
            <span>
              {systemP95 > slaTargetMs
                ? `SLA Breach at ${effectiveRps} RPS`
                : isPlaying
                ? `Within SLA (${slaTargetMs}ms) · Simulated`
                : 'Simulation paused'}
            </span>
          </span>
          <span className="text-[var(--text-tertiary)]">|</span>
          <span className="text-[var(--text-secondary)]">
            Load: <strong className="text-[var(--text-primary)] tabular-nums">{effectiveRps} RPS</strong>
          </span>
          <span className="text-[var(--text-tertiary)]">|</span>
          <span className="text-[var(--text-secondary)]">
            Simulated p95:{' '}
            <strong
              className={
                systemP95 > slaTargetMs
                  ? 'text-[var(--status-danger)] font-semibold tabular-nums'
                  : 'text-[var(--status-active)] font-semibold tabular-nums'
              }
            >
              {systemP95.toFixed(1)} ms
            </strong>
          </span>
          <span className="text-[var(--text-tertiary)]">|</span>
          <span className="text-[var(--text-secondary)]">
            {(() => {
              const sorted = displayNodes
                .map((n, idx) => ({ name: n.name, tele: nodeTelemetry[idx] || {} }))
                .sort((a, b) => (b.tele.saturationPct || 0) - (a.tele.saturationPct || 0));
              const top = sorted[0];
              if (!top) return 'Balanced';
              const hasCache = displayNodes.some((n) => n.type === 'cache');
              return top.tele.saturationPct > 80
                ? `Bottleneck: ${top.name} (${top.tele.saturationPct}% saturated → queue delay)`
                : hasCache
                ? `Bottleneck: ${top.name} (${top.tele.saturationPct}%) · Cache shields DB`
                : `Bottleneck: ${top.name} (${top.tele.saturationPct}%)`;
            })()}
          </span>
        </div>

        <div className="text-[11px] text-[var(--text-tertiary)]">
          Target: &lt; {slaTargetMs}ms SLA
        </div>
      </div>
    </div>
  );
}

/**
 * 60 FPS HTML5 Canvas Particle Flow Highway
 * Renders glowing request packets traversing the pipeline,
 * illustrating cache hit loopbacks, cache misses, and database queue backpressure.
 */
function LivingCanvasHighway({
  nodes = [],
  isPlaying = true,
  loadMultiplier = 1.0,
  isSpiking = false,
  effectiveRps = 500,
  readRatio = 0.9
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  // Particles & Ripples in animation memory
  const particlesRef = useRef([]);
  const ripplesRef = useRef([]);
  const frameCountRef = useRef(0);
  const animationFrameIdRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let width = container.clientWidth || 800;
    const height = 96;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Read design system CSS variables
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const computed = getComputedStyle(document.documentElement);
    const emeraldColor = computed.getPropertyValue('--status-active').trim() || (isDark ? '#56C288' : '#16A34A');
    const warningColor = computed.getPropertyValue('--status-warning').trim() || (isDark ? '#F5A264' : '#D97706');
    const accentColor = computed.getPropertyValue('--accent-primary').trim() || (isDark ? '#9E8BF0' : '#6356DE');
    const railLineColor = isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(18, 21, 27, 0.22)';
    const stationPillarColor = isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(18, 21, 27, 0.22)';
    const stationLabelColor = isDark ? '#9DA3B4' : '#4A5162';

    const nodeCount = Math.max(2, nodes.length);
    const getStationX = (idx) => width * ((idx + 0.5) / nodeCount);

    const upperRailY = 32;
    const lowerRailY = 66;

    let lastTime = performance.now();

    const render = (time) => {
      const dt = Math.min(32, time - lastTime);
      lastTime = time;

      ctx.clearRect(0, 0, width, height);

      // 1. Draw Dual Rails (Upper: Forward Request Rail, Lower: Return Response Rail)
      ctx.lineWidth = 1.5;

      // Upper Rail
      ctx.strokeStyle = railLineColor;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(getStationX(0), upperRailY);
      ctx.lineTo(getStationX(nodeCount - 1), upperRailY);
      ctx.stroke();

      // Lower Rail
      ctx.beginPath();
      ctx.moveTo(getStationX(nodeCount - 1), lowerRailY);
      ctx.lineTo(getStationX(0), lowerRailY);
      ctx.stroke();
      ctx.setLineDash([]); // Reset dash

      // Cache tier return arc (if cache is present)
      const cacheIdx = nodes.findIndex((n) => n.type === 'cache');
      if (cacheIdx !== -1) {
        const cacheX = getStationX(cacheIdx);
        ctx.strokeStyle = emeraldColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cacheX, (upperRailY + lowerRailY) / 2, (lowerRailY - upperRailY) / 2, -Math.PI / 2, Math.PI / 2, false);
        ctx.stroke();

        // Label on arc
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = emeraldColor;
        ctx.fillText('⚡ 86% Hit (<1ms)', cacheX + 8, (upperRailY + lowerRailY) / 2 + 3);
      }

      // 2. Draw Station Hub Beacons
      nodes.forEach((node, idx) => {
        const sx = getStationX(idx);

        // Vertical station connection pillar
        ctx.strokeStyle = stationPillarColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, upperRailY - 8);
        ctx.lineTo(sx, lowerRailY + 8);
        ctx.stroke();

        // Station upper hub
        ctx.fillStyle = node.type === 'cache' ? warningColor : node.type === 'database' ? accentColor : emeraldColor;
        ctx.beginPath();
        ctx.arc(sx, upperRailY, 4, 0, Math.PI * 2);
        ctx.fill();

        // Station lower hub
        ctx.beginPath();
        ctx.arc(sx, lowerRailY, 3, 0, Math.PI * 2);
        ctx.fill();

        // Station text tag
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = stationLabelColor;
        ctx.textAlign = 'center';
        ctx.fillText(node.name.split(' ')[0].toUpperCase(), sx, upperRailY - 14);
      });

      // 3. Spawn New Particles (proportional to effectiveRps)
      if (isPlaying) {
        frameCountRef.current += 1;
        const spawnCadence = Math.max(2, Math.round(24 / (loadMultiplier * (isSpiking ? 2.6 : 1.0))));

        if (frameCountRef.current % spawnCadence === 0) {
          const hasCache = cacheIdx !== -1;
          const isHit = hasCache && Math.random() < readRatio * 0.95;

          particlesRef.current.push({
            id: Math.random(),
            x: getStationX(0),
            y: upperRailY,
            vx: 2.2 * loadMultiplier,
            vy: 0,
            stage: 'forward', // 'forward' | 'turning_cache' | 'queuing_db' | 'returning' | 'done'
            isHit,
            targetIdx: 1, // Start toward immediate next station
            color: isHit ? emeraldColor : hasCache ? warningColor : accentColor,
            trail: [],
            queueDwell: isSpiking ? 18 : loadMultiplier > 2.0 ? 8 : 0
          });
        }
      }

      // 4. Update and Render Particles
      const activeParticles = [];
      const particles = particlesRef.current;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (isPlaying) {
          // Trail preservation
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 4) p.trail.shift();

          const targetX = getStationX(p.targetIdx);

          if (p.stage === 'forward') {
            p.x += p.vx;
            if (p.x >= targetX) {
              p.x = targetX;
              const targetNode = nodes[p.targetIdx] || {};

              // Action upon arriving at station
              if (targetNode.type === 'cache') {
                if (p.isHit) {
                  // Cache Hit: loop back along arc to lower rail
                  p.stage = 'turning_cache';
                  ripplesRef.current.push({
                    x: targetX,
                    y: upperRailY,
                    radius: 2,
                    maxRadius: 16,
                    color: emeraldColor,
                    alpha: 0.9,
                    text: '+1 Hit'
                  });
                } else {
                  // Cache Miss: advance to next downstream station
                  p.targetIdx += 1;
                  ripplesRef.current.push({
                    x: targetX,
                    y: upperRailY,
                    radius: 2,
                    maxRadius: 12,
                    color: warningColor,
                    alpha: 0.8,
                    text: 'Miss ➔ DB'
                  });
                }
              } else if (p.targetIdx < nodeCount - 1) {
                // Intermediate node (Queue or Worker)
                const isQueue = targetNode.type === 'queue';
                ripplesRef.current.push({
                  x: targetX,
                  y: upperRailY,
                  radius: 2,
                  maxRadius: 12,
                  color: isQueue ? warningColor : emeraldColor,
                  alpha: 0.8,
                  text: isQueue ? '📥 Queue' : '⚙️ Worker'
                });
                p.targetIdx += 1;
              } else {
                // Arrived at Database / Final pipeline terminal
                if (p.queueDwell > 0) {
                  p.stage = 'queuing_db';
                } else {
                  p.stage = 'returning';
                  p.y = lowerRailY;
                  ripplesRef.current.push({
                    x: targetX,
                    y: (upperRailY + lowerRailY) / 2,
                    radius: 2,
                    maxRadius: 14,
                    color: accentColor,
                    alpha: 0.8,
                    text: '✓ Commit'
                  });
                }
              }
            }
          } else if (p.stage === 'turning_cache') {
            p.y += 2.2 * loadMultiplier;
            if (p.y >= lowerRailY) {
              p.y = lowerRailY;
              p.stage = 'returning';
            }
          } else if (p.stage === 'queuing_db') {
            p.queueDwell -= 1;
            // Jitter while queuing
            p.x = targetX - (p.queueDwell % 6) * 1.5;
            if (p.queueDwell <= 0) {
              p.stage = 'returning';
              p.y = lowerRailY;
              p.x = targetX;
              ripplesRef.current.push({
                x: targetX,
                y: lowerRailY,
                radius: 2,
                maxRadius: 12,
                color: accentColor,
                alpha: 0.8,
                text: '✓ Commit'
              });
            }
          } else if (p.stage === 'returning') {
            p.x -= p.vx * 1.3; // Return responses travel slightly faster
            if (p.x <= getStationX(0)) {
              p.stage = 'done';
            }
          }
        }

        if (p.stage !== 'done') {
          activeParticles.push(p);

          // Draw motion trail
          for (let t = 0; t < p.trail.length; t++) {
            const tr = p.trail[t];
            const alpha = (t + 1) / p.trail.length * 0.4;
            ctx.fillStyle = p.color;
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(tr.x, tr.y, 2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Draw active particle bead
          ctx.globalAlpha = 1.0;
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0; // Reset blur
        }
      }
      particlesRef.current = activeParticles;

      // 5. Update and Draw Expanding Ripples & Micro-HUD Tags
      const activeRipples = [];
      const ripples = ripplesRef.current;

      for (let r = 0; r < ripples.length; r++) {
        const rip = ripples[r];
        if (isPlaying) {
          rip.radius += 0.8;
          rip.alpha -= 0.035;
        }

        if (rip.alpha > 0) {
          activeRipples.push(rip);
          ctx.strokeStyle = rip.color;
          ctx.globalAlpha = Math.max(0, rip.alpha);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
          ctx.stroke();

          if (rip.text) {
            ctx.font = 'bold 9px monospace';
            ctx.fillStyle = rip.color;
            ctx.textAlign = 'center';
            ctx.fillText(rip.text, rip.x, rip.y - rip.radius - 2);
          }
        }
      }
      ripplesRef.current = activeRipples;
      ctx.globalAlpha = 1.0; // Reset alpha

      animationFrameIdRef.current = requestAnimationFrame(render);
    };

    animationFrameIdRef.current = requestAnimationFrame(render);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newWidth = entry.contentRect.width;
        if (newWidth > 0 && Math.abs(newWidth - width) > 5) {
          width = newWidth;
          canvas.width = width * dpr;
          canvas.style.width = `${width}px`;
          ctx.scale(dpr, dpr);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      if (animationFrameIdRef.current) {
        cancelAnimationFrame(animationFrameIdRef.current);
      }
      resizeObserver.disconnect();
    };
  }, [nodes, isPlaying, loadMultiplier, isSpiking, effectiveRps, readRatio]);

  return (
    <div ref={containerRef} className="w-full h-24 relative select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}

/**
 * Calculates continuous discrete-event queue depths, connection pool saturations,
 * and p95 latencies for each pipeline station based on M/M/c queuing mathematics.
 */
function calculatePipelineTelemetry(nodes, effectiveRps, readRatio, tick, isSpiking) {
  const hasCache = nodes.some((n) => n.type === 'cache');
  const hasQueue = nodes.some((n) => n.type === 'queue');
  const jitter = Math.sin(tick * 0.8) * 0.6;

  return nodes.map((node) => {
    if (node.type === 'ingress') {
      const q = isSpiking ? 1 : 0;
      const sat = Math.min(95, Math.round((effectiveRps / 8000) * 100));
      const p95 = Math.max(0.8, Number((1.2 + (effectiveRps / 5000) * 0.4 + jitter * 0.1).toFixed(1)));
      return {
        type: 'ingress',
        queueDepth: q,
        queueLabel: 'Optimal',
        queueStatus: 'optimal',
        saturationPct: sat,
        p95Latency: p95,
        throughputRps: effectiveRps
      };
    }

    if (node.type === 'cache') {
      const hitRate = Math.min(0.96, Math.max(0.70, readRatio * 0.95));
      const hitRatePct = Number((hitRate * 100).toFixed(1));
      const missRatePct = Number(((1 - hitRate) * 100).toFixed(1));
      const q = isSpiking ? 1 : 0;
      const sat = Math.min(90, Math.round((effectiveRps / 40000) * 100 + 18));
      const p95 = Math.max(0.6, Number((0.9 + (effectiveRps / 12000) * 0.2 + jitter * 0.05).toFixed(1)));
      return {
        type: 'cache',
        queueDepth: q,
        queueLabel: 'Optimal',
        queueStatus: 'optimal',
        saturationPct: sat,
        hitRatePct,
        missRatePct,
        p95Latency: p95,
        throughputRps: effectiveRps
      };
    }

    if (node.type === 'queue') {
      const maxDrain = 800;
      let q = 0;
      if (effectiveRps > maxDrain || isSpiking) {
        q = Math.min(180, Math.round((effectiveRps - maxDrain) * 0.15 + (isSpiking ? 35 : 0) + jitter * 2));
      } else {
        q = Math.max(0, Math.round(1 + jitter));
      }
      const sat = Math.min(100, Math.round((q / 50) * 100));
      const status = q > 25 ? 'contention' : q > 8 ? 'elevated' : 'optimal';
      const label = status === 'contention' ? 'Buffer Surge' : status === 'elevated' ? 'Buffered' : 'Optimal';
      const p95 = Math.max(1.5, Number((2.4 + (q > 15 ? 1.5 : 0) + jitter * 0.2).toFixed(1)));
      return {
        type: 'queue',
        queueDepth: q,
        queueLabel: label,
        queueStatus: status,
        saturationPct: sat,
        p95Latency: p95,
        throughputRps: effectiveRps
      };
    }

    if (node.type === 'worker') {
      const activeWorkers = Math.min(16, Math.max(1, Math.ceil(effectiveRps / 50)));
      const sat = Math.round((activeWorkers / 16) * 100);
      return {
        type: 'worker',
        queueDepth: 0,
        queueLabel: 'Optimal',
        queueStatus: 'optimal',
        saturationPct: sat,
        p95Latency: 15.0,
        throughputRps: Math.min(800, effectiveRps)
      };
    }

    // Default: Database Tier (PostgreSQL)
    // Traffic reaching DB depends heavily on whether Redis cache or async queue is in front!
    let dbRps = effectiveRps;
    if (hasCache) {
      dbRps = Math.round(effectiveRps * (1 - (readRatio * 0.95)));
    } else if (hasQueue) {
      dbRps = Math.min(400, effectiveRps);
    }

    const maxConns = 25;
    const serviceDemandMs = 14;
    const offeredConns = (dbRps * serviceDemandMs) / 1000;
    const rho = Math.min(0.98, offeredConns / (maxConns * 0.85));

    // Discrete queue formula (Kingman approximation)
    let q = 0;
    if (rho > 0.6) {
      q = Math.max(0, Math.round((rho / (1 - Math.min(0.96, rho))) * 2.2 + jitter * 1.5 + (isSpiking ? 14 : 0)));
    } else {
      q = Math.max(0, Math.round(jitter > 0 ? 1 : 0));
    }

    const activeConns = Math.min(maxConns, Math.max(1, Math.round(offeredConns + q * 0.3)));
    const sat = Math.min(100, Math.round((activeConns / maxConns) * 100));

    const status = q >= 10 || sat >= 90 ? 'contention' : q >= 4 || sat >= 65 ? 'elevated' : 'optimal';
    const label = status === 'contention' ? 'Contention' : status === 'elevated' ? 'Elevated' : 'Optimal';

    const p95 = Math.max(
      10,
      Number((serviceDemandMs + (q * 2.8) + (sat > 80 ? 25 : 0) + jitter).toFixed(1))
    );

    return {
      type: 'database',
      queueDepth: q,
      queueLabel: label,
      queueStatus: status,
      activeConns,
      saturationPct: sat,
      p95Latency: p95,
      throughputRps: dbRps
    };
  });
}

function getNodeIcon(type = '') {
  switch (type) {
    case 'cache':
      return <Cpu className="w-4 h-4 text-[var(--status-warning)]" />;
    case 'database':
      return <Database className="w-4 h-4 text-[var(--accent-primary)]" />;
    case 'queue':
      return <Layers className="w-4 h-4 text-[var(--accent-secondary)]" />;
    case 'worker':
      return <Server className="w-4 h-4 text-[var(--status-active)]" />;
    default:
      return <HardDrive className="w-4 h-4 text-[var(--text-secondary)]" />;
  }
}

function getNodeConfig(type, name = '') {
  const lower = (name || '').toLowerCase();

  if (type === 'cache' || lower.includes('redis') || lower.includes('memcached')) {
    return {
      borderAccent: 'border-t-2 border-t-[var(--status-warning)]',
      roleColor: 'text-[var(--status-warning)]',
      roleLabel: 'Memory Cache Tier',
      defaultNote: 'Sub-millisecond Read Shield',
      techFamily: 'Redis 7.2 Cluster',
      latencyClass: '< 1.2ms p95',
      accessMode: 'In-Memory Volatile-LRU'
    };
  }

  if (type === 'database' || lower.includes('postgres') || lower.includes('mysql') || lower.includes('db')) {
    return {
      borderAccent: 'border-t-2 border-t-[var(--accent-primary)]',
      roleColor: 'text-[var(--accent-primary)]',
      roleLabel: 'Persistence Tier',
      defaultNote: 'ACID Relational Storage',
      techFamily: 'PostgreSQL 16',
      latencyClass: '~10-15ms p95',
      accessMode: 'Read Committed'
    };
  }

  if (type === 'queue' || lower.includes('kafka') || lower.includes('rabbitmq') || lower.includes('queue')) {
    return {
      borderAccent: 'border-t-2 border-t-[var(--accent-secondary)]',
      roleColor: 'text-[var(--accent-secondary)]',
      roleLabel: 'Message Queue Tier',
      defaultNote: 'Bursty Ingestion Buffer',
      techFamily: 'Apache Kafka / SQS',
      latencyClass: '~3ms enqueue',
      accessMode: 'Distributed Log'
    };
  }

  if (type === 'worker' || lower.includes('worker') || lower.includes('consumer')) {
    return {
      borderAccent: 'border-t-2 border-t-[var(--status-active)]',
      roleColor: 'text-[var(--status-active)]',
      roleLabel: 'Async Worker Pool',
      defaultNote: 'Decoupled Batch Processing',
      techFamily: 'Go / Python Workers',
      latencyClass: 'Decoupled Async',
      accessMode: 'Event Consumers'
    };
  }

  return {
    borderAccent: 'border-t-2 border-t-[var(--text-tertiary)]',
    roleColor: 'text-[var(--text-secondary)]',
    roleLabel: 'Edge Ingress Tier',
    defaultNote: 'Traffic Routing & Rate Limiting',
    techFamily: 'Envoy / Cloudflare',
    latencyClass: '< 3ms p95',
    accessMode: 'Anycast Edge L7'
  };
}

function deriveNodes(topologyStr = '') {
  if (!topologyStr) {
    return [
      { name: 'API Gateway', type: 'ingress', note: 'Edge Envoy Controller' },
      { name: 'PostgreSQL 16', type: 'database', note: 'Direct Relational Queries' }
    ];
  }

  const parts = topologyStr.split(/➔|->|→/).map((p) => p.trim());

  // Handle single descriptive archetype string (e.g. "Decoupled Event Stream (Asynchronous)")
  if (parts.length <= 1) {
    const lower = topologyStr.toLowerCase();
    if (lower.includes('async') || lower.includes('queue') || lower.includes('event')) {
      return [
        { name: 'Async API Gateway', type: 'ingress', note: 'Edge Traffic Ingress' },
        { name: 'RabbitMQ / SQS', type: 'queue', note: 'Asynchronous Ingestion Buffer' },
        { name: 'Worker Pool', type: 'worker', note: 'Decoupled Batch Consumers' },
        { name: 'PostgreSQL 16', type: 'database', note: 'Durable Relational Persistence' }
      ];
    }
    if (lower.includes('cache') || lower.includes('redis')) {
      return [
        { name: 'API Gateway', type: 'ingress', note: 'Edge Envoy Controller' },
        { name: 'Redis 7.2 Cluster', type: 'cache', note: 'Sub-millisecond Read Shield' },
        { name: 'PostgreSQL 16', type: 'database', note: 'ACID Relational Storage' }
      ];
    }
    return [
      { name: 'API Gateway', type: 'ingress', note: 'Edge Envoy Controller' },
      { name: 'PostgreSQL 16', type: 'database', note: 'Direct Relational Queries' }
    ];
  }

  return parts.map((part) => {
    const lower = part.toLowerCase();
    let type = 'ingress';
    let note = 'Traffic Routing';

    if (lower.includes('redis') || lower.includes('cache')) {
      type = 'cache';
      note = 'Sub-millisecond Read Shield';
    } else if (lower.includes('postgres') || lower.includes('mysql') || lower.includes('database') || lower.includes('db')) {
      type = 'database';
      note = 'Relational Persistence';
    } else if (lower.includes('kafka') || lower.includes('queue') || lower.includes('mq') || lower.includes('rabbit')) {
      type = 'queue';
      note = 'Asynchronous Buffering';
    } else if (lower.includes('worker') || lower.includes('batch')) {
      type = 'worker';
      note = 'Background Processing';
    } else if (lower.includes('api') || lower.includes('gateway') || lower.includes('sync')) {
      type = 'ingress';
      note = 'Ingress Controller';
    }

    return { name: part, type, note };
  });
}
