import React from 'react';
import { useApp } from '../../context/AppContext';

export default function ReconsiderConditions({ conditions = [], winnerId = '' }) {
  const { audienceMode } = useApp();
  const isBuilder = audienceMode === 'builder';

  const getDefaultConditions = () => {
    const id = String(winnerId || '').toLowerCase();
    if (id.includes('async')) {
      return [
        {
          category: 'Worker Saturation',
          text: 'If background queue lag grows beyond 500ms during peak spikes, scale worker replicas horizontally.',
          adjustment: 'Scale async worker pool',
        },
        {
          category: 'Read-Heavy Shift',
          text: 'If read traffic climbs above 90% with repeated hot keys, add a Redis read-through cache in front of PostgreSQL.',
          adjustment: 'Add Redis read cache',
        },
        {
          category: 'Cost Consolidation',
          text: 'If traffic drops below 300 req/sec and strict synchronous writes are required, simplify to direct pooled PostgreSQL.',
          adjustment: 'Consolidate to sync API + DB',
        },
      ];
    }
    if (id.includes('simple')) {
      return [
        {
          category: 'Read Amplification',
          text: 'If read traffic exceeds 75% and DB CPU rises above 70%, introduce a Redis cache layer.',
          adjustment: 'Add Redis cache tier',
        },
        {
          category: 'Traffic Growth',
          text: 'Above 650 req/sec, add PgBouncer connection pooling and a read replica to protect primary latency.',
          adjustment: 'Add PgBouncer + read replica',
        },
        {
          category: 'Write Bursts',
          text: 'If write spikes queue up synchronous requests, decouple heavy mutations behind a message queue.',
          adjustment: 'Move writes to async queue',
        },
      ];
    }
    return [
      {
        category: 'More Writes',
        text: 'If write traffic rises above 40%, caching helps less and an async queue or direct pooled DB becomes better.',
        adjustment: 'Evaluate async queue or direct DB',
      },
      {
        category: 'Higher Traffic',
        text: 'Above 650 req/sec, add read replicas or connection pooling so the primary database stays fast.',
        adjustment: 'Add PgBouncer + read replica',
      },
      {
        category: 'Tighter Budget',
        text: 'If your monthly budget drops below $150/mo, remove the dedicated cache tier.',
        adjustment: 'Use single compute + database node',
      },
    ];
  };

  const displayConditions = conditions.length > 0 ? conditions : getDefaultConditions();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="type-monograph-h2 text-base sm:text-lg text-[var(--primary-ink)]">
          {isBuilder ? 'When You Should Upgrade' : 'Operational Boundaries'}
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          {isBuilder
            ? 'Traffic or budget shifts that change this recommendation'
            : 'Scale or workload shifts requiring topology reassessment'}
        </p>
      </div>

      <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {displayConditions.map((item, idx) => {
          const isObj = typeof item === 'object' && item !== null;
          const text = isObj ? item.text || item.condition : item;
          const category = isObj ? item.category : `Trigger ${idx + 1}`;
          const adjustment = isObj ? item.adjustment : null;

          return (
            <div key={idx} className="py-3 space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {category}
                </span>
                {adjustment && (
                  <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                    → {adjustment}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                {text}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
