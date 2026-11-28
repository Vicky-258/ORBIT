import React from 'react';
import StatusBadge from '../shared/StatusBadge';
import { Database, ShieldCheck, AlertCircle } from 'lucide-react';

export default function ModelCoverage() {
  const coverageData = [
    {
      component: 'postgres_db (PostgreSQL 16-alpine)',
      modelType: 'piecewise_ridge + lookup_interpolation',
      status: 'OBSERVED',
      range: 'QPS: [100 - 650], Concurrency: [1 - 64], SF2',
      r2: '0.940 - 0.986',
      notes: 'Fully calibrated against 12 live benchmark trials on isolated Linux cgroups.',
    },
    {
      component: 'redis_cache (Redis 7.2-alpine)',
      modelType: 'sub-millisecond empirical microbenchmark',
      status: 'OBSERVED',
      range: 'QPS: [100 - 5000], Concurrency: [1 - 128]',
      r2: 'Calibrated Point Estimate (~0.65ms)',
      notes: 'In-memory service demand model; sub-millisecond tail latency bounds.',
    },
    {
      component: 'kafka_queue + worker',
      modelType: 'discrete-event queueing model',
      status: 'OBSERVED',
      range: 'QPS: [100 - 1500], Worker Threads: [2 - 8]',
      r2: 'M/M/k Poisson Arrival Simulation',
      notes: 'Calibrated enqueue latency with background asynchronous worker batching.',
    },
    {
      component: 'postgres_db (Traffic > 650 RPS)',
      modelType: 'piecewise_ridge extrapolation',
      status: 'INTERPOLATED',
      range: 'QPS: [650 - 800]',
      r2: 'Heuristic Ridge Regression',
      notes: 'Model interpolates CPU contention beyond measured 650 RPS boundary.',
    },
    {
      component: 'mongodb_unregistered (Uncalibrated)',
      modelType: 'none',
      status: 'INSUFFICIENT_EVIDENCE',
      range: 'Unsupported / Unregistered',
      r2: 'N/A',
      notes: 'Missing baseline trial measurements; excluded from feasible recommendations.',
    },
  ];

  return (
    <div className="space-y-4 text-xs font-sans">
      <div className="p-5 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] text-[var(--text-secondary)] space-y-1.5 shadow-xs">
        <span className="font-bold text-[var(--text-primary)]">Empirical Model Operating Ranges</span>
        <p className="text-[var(--text-secondary)] leading-relaxed">
          The table below indicates the validated boundaries for each empirical performance model registered in SQLite. Operating within the <strong className="text-[var(--status-active)] font-semibold">OBSERVED</strong> range guarantees high fidelity.
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] overflow-hidden shadow-xs">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--text-secondary)] font-mono">
              <th className="py-3 px-4 font-semibold">Component &amp; Version</th>
              <th className="py-3 px-4 font-semibold">Coverage Status</th>
              <th className="py-3 px-4 font-semibold">Validated Operating Range</th>
              <th className="py-3 px-4 font-semibold">Fit Metric (R²)</th>
              <th className="py-3 px-4 font-semibold">Validation Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {coverageData.map((row, idx) => (
              <tr key={idx} className="hover:bg-[var(--surface-container-high)]/30 transition-colors">
                <td className="py-3 px-4 font-semibold text-[var(--text-primary)] font-mono text-[11px]">
                  {row.component}
                </td>
                <td className="py-3 px-4">
                  <StatusBadge status={row.status} type="evidence" />
                </td>
                <td className="py-3 px-4 font-mono text-[var(--text-tertiary)] text-[11px]">
                  {row.range}
                </td>
                <td className="py-3 px-4 font-mono text-[var(--text-secondary)] text-[11px]">
                  {row.r2}
                </td>
                <td className="py-3 px-4 text-[var(--text-secondary)] text-xs">
                  {row.notes}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
