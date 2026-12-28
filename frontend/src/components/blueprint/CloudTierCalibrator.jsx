import React, { useState, useEffect } from 'react';
import { calibrateCloudTier } from '../../api/client';
import { useApp } from '../../context/AppContext';

const TIER_OPTIONS = [
  { id: 'aws_starter', label: 'AWS Starter' },
  { id: 'aws_production', label: 'AWS Production' },
  { id: 'aws_scale', label: 'AWS High-Memory' },
  { id: 'gcp_production', label: 'GCP Cloud Run + SQL' },
];

export default function CloudTierCalibrator({ winner, workload = {} }) {
  const { audienceMode } = useApp();
  const isBuilder = audienceMode === 'builder';

  const [selectedTierId, setSelectedTierId] = useState('aws_production');
  const [calibration, setCalibration] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const archId = winner?.id || 'arch_b_cached';
  const offeredRps = workload.qps ?? workload.request_rate_rps ?? 500;
  const readRatio = workload.read_ratio ?? 0.85;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    calibrateCloudTier({
      tier_id: selectedTierId,
      architecture_id: archId,
      offered_rps: offeredRps,
      read_ratio: readRatio,
    })
      .then((res) => {
        if (active) setCalibration(res);
      })
      .catch(() => {
        if (active) {
          setCalibration(null);
          setError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTierId, archId, offeredRps, readRatio]);

  const tier = calibration?.tier;
  const isHealthy = calibration?.headroom_status !== 'Near Saturation';
  const hasCache = calibration?.has_cache ?? archId.includes('cached');
  const hasQueue = calibration?.has_queue ?? archId.includes('async');

  return (
    <section className="pb-6 border-b border-[var(--border-subtle)] space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="type-monograph-h2 text-base sm:text-lg text-[var(--primary-ink)]">
              {isBuilder ? 'Cloud Hosting & Sizing Estimate' : 'Cloud Provider & Hardware Tier Calibrator'}
            </h2>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
              · {archId}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {isBuilder
              ? 'Estimated cloud instance sizes and database headroom for your selected setup'
              : 'Estimated AWS / GCP SKU pricing and Little’s Law database pool utilization'}
          </p>
        </div>

        {/* Tier Selector */}
        <div className="inline-flex items-center rounded border border-[var(--hairline-border)] bg-[var(--subtle-recess)] p-0.5 overflow-x-auto shrink-0 max-w-full">
          {TIER_OPTIONS.map((opt) => {
            const isActive = selectedTierId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedTierId(opt.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--elevated-folio)] text-[var(--primary-ink)] border border-[var(--hairline-border)]'
                    : 'text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div className="py-3 text-xs text-[var(--status-warning)] border-y border-[var(--border-subtle)]">
          Unable to calibrate cloud tier right now. Ensure the backend API is running.
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-[var(--border-subtle)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)] transition-opacity ${
            loading ? 'opacity-60' : 'opacity-100'
          }`}
        >
          {/* 1. Estimated Cost */}
          <div className="py-3.5 sm:pr-4 space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
              Live SKU Tier Pricing
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {calibration?.calibrated_monthly_cost_usd != null
                ? `$${calibration.calibrated_monthly_cost_usd}`
                : '—'}
              <span className="text-xs font-normal text-[var(--text-tertiary)] ml-1">/mo</span>
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate" title="Hero shows SimPy catalog estimate; this calibrator shows live cloud SKU pricing for the selected tier.">
              {tier?.label ? `${tier.label} SKU (vs. SimPy catalog)` : 'Loading tier pricing...'}
            </div>
          </div>

          {/* 2. Compute / Cache / Queue SKUs */}
          <div className="py-3.5 sm:px-4 space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
              {hasQueue ? 'Compute, Cache & Queue' : hasCache ? 'Compute & Cache SKUs' : 'Compute SKU'}
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--text-primary)] leading-snug">
              {tier?.api_sku || '—'}
            </div>
            <div className="text-xs font-mono text-[var(--text-secondary)] truncate">
              {hasCache ? tier?.cache_sku || '—' : 'Direct DB (no cache)'}
              {hasQueue && calibration?.queue_sku ? ` + ${calibration.queue_sku}` : ''}
            </div>
          </div>

          {/* 3. Database Instance */}
          <div className="py-3.5 sm:px-4 space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
              Database Instance
            </div>
            <div className="text-xs font-semibold font-mono text-[var(--text-primary)] leading-snug">
              {tier?.db_sku || '—'}
            </div>
            <div className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              DB Load: {calibration?.estimated_db_rps != null ? `${calibration.estimated_db_rps} RPS` : '—'}
            </div>
          </div>

          {/* 4. Pool & CPU Headroom */}
          <div className="py-3.5 sm:pl-4 space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-tertiary)]">
              Pool &amp; CPU Estimate
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-lg font-semibold font-mono tabular-nums ${
                  isHealthy ? 'text-[var(--status-active)]' : 'text-[var(--status-warning)]'
                }`}
              >
                {calibration?.estimated_db_cpu_pct != null ? `${calibration.estimated_db_cpu_pct}%` : '—'} CPU
              </span>
              {calibration?.headroom_status && (
                <span
                  className={`text-[11px] font-medium ${
                    isHealthy ? 'text-[var(--status-active)]' : 'text-[var(--status-warning)]'
                  }`}
                >
                  · {calibration.headroom_status}
                </span>
              )}
            </div>
            <div className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              Conns:{' '}
              {calibration?.estimated_active_connections != null
                ? `${calibration.estimated_active_connections} / ${calibration.max_connections} (${calibration.connection_pool_utilization_pct}%)`
                : '—'}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
