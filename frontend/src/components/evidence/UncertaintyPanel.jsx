import React from 'react';
import { Info } from 'lucide-react';

export default function UncertaintyPanel() {
  const uncertaintyItems = [
    {
      title: 'Heuristic Prediction Uncertainty vs. Statistical Confidence Intervals',
      badge: 'Uncertainty Modeling',
      description:
        'ORBIT outputs heuristic prediction intervals based on piecewise regression residual errors. These are heuristic uncertainty bounds, not formal frequentist 95% confidence intervals, and should be interpreted as operational risk boundaries.',
    },
    {
      title: 'Container Isolation vs. Production Hypervisor Contention',
      badge: 'Environmental Caveat',
      description:
        'Benchmarks were executed inside cgroups v2 pinned CPU containers. Multi-tenant hypervisor noise, shared noisy-neighbor disk I/O, and cross-AZ cloud network transit jitter are not modeled in local discrete-event simulation.',
    },
    {
      title: 'Monthly Cloud Infrastructure Cost Approximation',
      badge: 'Cost Model Assumption',
      description:
        'Hosting prices reflect standard AWS/GCP list container and database VM pricing (730 continuous running hours per month). Dynamic autoscaling, spot instance discounts, data egress fees, and IOPS provisioned costs are not included.',
    },
    {
      title: 'Extrapolation Beyond 650 RPS Operating Range',
      badge: 'Extrapolation Limitation',
      description:
        'PostgreSQL regression models were trained up to 650 RPS under SF2 pgbench conditions. Traffic inputs beyond 650 RPS rely on ridge regularized slope continuation and require physical verification before deploying.',
    },
  ];

  return (
    <div className="space-y-4 text-xs font-sans">
      <div className="p-5 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] text-[var(--text-secondary)] space-y-1.5 shadow-xs">
        <span className="font-bold text-[var(--text-primary)]">Scientific Uncertainty &amp; Limitation Disclosures</span>
        <p className="text-[var(--text-secondary)] leading-relaxed">
          In alignment with ORBIT empirical integrity guidelines, all heuristic bounds and model limitations are disclosed openly to prevent overconfident architectural conclusions.
        </p>
      </div>

      <div className="space-y-3">
        {uncertaintyItems.map((item, idx) => (
          <div
            key={idx}
            className="p-4 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-xs space-y-2 text-xs hover:border-[var(--border-muted)] transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Info className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" />
                <span>{item.title}</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-container-high)] text-[var(--text-secondary)] border border-[var(--border-subtle)] text-[10px] font-mono shrink-0">
                {item.badge}
              </span>
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed pl-6">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
