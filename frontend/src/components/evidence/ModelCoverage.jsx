import React, { useEffect, useState } from 'react';
import { listCatalogComponents, listRegistryModels } from '../../api/client';
import { ShieldCheck, FlaskConical, Calculator, Loader2 } from 'lucide-react';

const PROVENANCE_META = {
  MEASURED_BENCHMARK: {
    label: 'MEASURED BENCHMARK',
    dotClass: 'bg-[var(--tel-pass)]',
    className:
      'bg-[var(--tel-pass-bg)] text-[var(--tel-pass)] border-[var(--tel-pass)]/25',
  },
  SYNTHETIC_FIXTURE: {
    label: 'SYNTHETIC FIXTURE',
    dotClass: 'border-[1.5px] border-[var(--tel-warn)] bg-transparent',
    className:
      'bg-[var(--tel-warn-bg)] text-[var(--tel-warn)] border-[var(--tel-warn)]/25',
  },
  ANALYTICAL_ESTIMATE: {
    label: 'ANALYTICAL ESTIMATE',
    dotClass: 'border-[1.5px] border-[var(--tel-info)] bg-transparent',
    className:
      'bg-[var(--tel-info-bg)] text-[var(--tel-info)] border-[var(--tel-info)]/25',
  },
};

function ProvenanceBadge({ provenance }) {
  const meta = PROVENANCE_META[provenance] || PROVENANCE_META.ANALYTICAL_ESTIMATE;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] border text-[10px] leading-3 font-mono font-semibold tracking-[0.06em] whitespace-nowrap ${meta.className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export default function ModelCoverage() {
  const [components, setComponents] = useState([]);
  const [registryModels, setRegistryModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([listCatalogComponents(), listRegistryModels()])
      .then(([catRes, regRes]) => {
        if (!active) return;
        const catItems = catRes.status === 'fulfilled' ? catRes.value?.components || [] : [];
        const regItems = regRes.status === 'fulfilled' && Array.isArray(regRes.value) ? regRes.value : [];
        setComponents(catItems);
        setRegistryModels(regItems);
        if (catRes.status === 'rejected' && regRes.status === 'rejected') {
          setError('Could not load live component catalog from backend.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const registryByName = new Map();
  registryModels.forEach((m) => {
    if (m?.component_name) {
      registryByName.set(m.component_name.toLowerCase(), m);
    }
  });

  const rows = components.map((comp) => {
    const reg = registryByName.get(comp.profile_id.toLowerCase());
    const provenance = reg
      ? reg.is_synthetic_fixture
        ? 'SYNTHETIC_FIXTURE'
        : 'MEASURED_BENCHMARK'
      : comp.provenance || 'ANALYTICAL_ESTIMATE';

    const range = reg
      ? `RPS: [${Math.round(reg.min_supported_rps)} – ${Math.round(reg.max_supported_rps)}], Conc: [${reg.min_supported_concurrency} – ${reg.max_supported_concurrency}]`
      : `Prior Sat: ~${Math.round(comp.saturation_rps)} RPS, Read: ${comp.base_read_ms}ms / Write: ${comp.base_write_ms}ms`;

    const metric = reg && reg.r2_score != null ? `R² = ${Number(reg.r2_score).toFixed(3)}` : comp.cost_model.toUpperCase();
    return {
      id: comp.profile_id,
      displayName: comp.display_name,
      version: reg?.version || comp.default_version,
      category: comp.category,
      provenance,
      range,
      metric,
      notes: comp.description || comp.failure_mode,
      hasRegistryModel: Boolean(reg),
    };
  });

  const counts = rows.reduce(
    (acc, r) => {
      acc[r.provenance] = (acc[r.provenance] || 0) + 1;
      return acc;
    },
    { MEASURED_BENCHMARK: 0, SYNTHETIC_FIXTURE: 0, ANALYTICAL_ESTIMATE: 0 }
  );

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-xs text-[var(--secondary-ink)]">
        <Loader2 className="w-4 h-4 animate-spin text-[var(--signal-emerald)]" />
        <span>Loading live component catalog &amp; provenance metadata...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs font-sans">
      <div className="p-4 rounded-md bg-[var(--subtle-recess)] border border-[var(--hairline-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--primary-ink)]">
            Live Component Catalog &amp; Epistemic Provenance ({rows.length} components)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance="MEASURED_BENCHMARK" />
            <span className="font-mono text-[11px] text-[var(--secondary-ink)]">{counts.MEASURED_BENCHMARK}</span>
            <ProvenanceBadge provenance="SYNTHETIC_FIXTURE" />
            <span className="font-mono text-[11px] text-[var(--secondary-ink)]">{counts.SYNTHETIC_FIXTURE}</span>
            <ProvenanceBadge provenance="ANALYTICAL_ESTIMATE" />
            <span className="font-mono text-[11px] text-[var(--secondary-ink)]">{counts.ANALYTICAL_ESTIMATE}</span>
          </div>
        </div>
        <p className="text-[var(--secondary-ink)] leading-relaxed">
          Every component simulated by ORBIT is served dynamically from{' '}
          <code className="font-mono text-[11px]">/api/catalog/components</code> and merged with active{' '}
          <code className="font-mono text-[11px]">ComponentRegistry</code> calibrations.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded border border-red-500/30 bg-red-500/10 text-red-400 text-xs">
          {error}
        </div>
      )}

      <div className="rounded-md border border-[var(--hairline-border)] bg-[var(--elevated-folio)] overflow-x-auto">
        <table className="w-full text-left min-w-[700px]">
          <thead>
            <tr className="border-b border-[var(--hairline-border)] bg-[var(--subtle-recess)] text-[var(--secondary-ink)] font-mono text-[11px]">
              <th className="py-3 px-4 font-semibold">Component &amp; Version</th>
              <th className="py-3 px-4 font-semibold">Provenance</th>
              <th className="py-3 px-4 font-semibold">Operating Range / Prior</th>
              <th className="py-3 px-4 font-semibold whitespace-nowrap">Fit / Pricing</th>
              <th className="py-3 px-4 font-semibold">Behavior Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--hairline-border)]">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-[var(--subtle-recess)]/60 transition-colors">
                <td className="py-3 px-4">
                  <div className="font-semibold text-[var(--primary-ink)]">{row.displayName}</div>
                  <div className="font-mono text-[10px] text-[var(--secondary-ink)]">
                    {row.id} · {row.version} · {row.category}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <ProvenanceBadge provenance={row.provenance} />
                </td>
                <td className="py-3 px-4 font-mono text-[var(--secondary-ink)] text-[11px]">
                  {row.range}
                </td>
                <td className="py-3 px-4 font-mono text-[var(--secondary-ink)] text-[11px]">
                  {row.metric}
                </td>
                <td className="py-3 px-4 text-[var(--secondary-ink)] text-xs leading-relaxed">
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
