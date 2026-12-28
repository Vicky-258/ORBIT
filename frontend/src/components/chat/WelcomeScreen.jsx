import React, { useState } from 'react';
import {
  ArrowRight,
  Copy,
  Check,
  Pencil,
} from 'lucide-react';

const STARTER_ARCHETYPES = [
  {
    id: 'ecommerce-cached',
    title: 'Online Store & Catalog',
    tag: 'Read-Heavy',
    summary:
      'Instant product browsing for thousands of shoppers with safe cart checkouts.',
    metrics: '~50k daily users · <$250/mo',
    prompt:
      'Design a backend for an e-commerce API expecting approximately 500 requests per second. The p95 latency must remain below 100 ms, the monthly infrastructure budget is $250, and the system should support read-heavy traffic with occasional writes.',
  },
  {
    id: 'transactional-oltp',
    title: 'Payments, Bookings & Orders',
    tag: 'Transactional',
    summary:
      'Strict data consistency where every order or ledger entry is saved safely.',
    metrics: '~15k daily users · <$300/mo',
    prompt:
      'Write-heavy transactional workload with 150 RPS, 40% reads and 60% writes, p95 latency under 150 ms, monthly budget $300.',
  },
  {
    id: 'async-event-stream',
    title: 'Live Activity & Event Pipeline',
    tag: 'Bursty Load',
    summary:
      'Absorbs viral traffic spikes by queuing heavy background work cleanly.',
    metrics: '~30k daily users · <$350/mo',
    prompt:
      'Background processing workload: 300 RPS incoming, background tasks can be processed asynchronously, p95 API response target 100 ms, budget $350/month.',
  },
  {
    id: 'geospatial-discovery',
    title: 'Maps, Delivery & Nearby Search',
    tag: 'Real-Time',
    summary:
      'Live location tracking and spatial "near me" queries under peak concurrency.',
    metrics: '~80k daily users · Low latency',
    prompt:
      'Design a real-time proximity discovery system with friend location tracking and nearby restaurant alerts under peak concurrent usage.',
  },
];

const QUICK_SCALES = [
  { id: 'starter', label: 'Small (~5k/day)', rps: 100 },
  { id: 'growth', label: 'Growth (~50k/day)', rps: 500 },
  { id: 'scale', label: 'Scale (~250k/day)', rps: 1500 },
];

const QUICK_PRIORITIES = [
  { id: 'speed', label: 'Fastest User Experience', sla: 60, mix: '85% reads, 15% writes' },
  { id: 'reliability', label: 'Strict Order / Payment Safety', sla: 120, mix: '40% reads, 60% writes' },
  { id: 'burst', label: 'Handle Viral Traffic Spikes', sla: 100, mix: '20% reads, 80% async writes' },
];

const QUICK_BUDGETS = [150, 250, 500];

export default function WelcomeScreen({ onSelectPrompt, onCustomizePrompt = null }) {
  const [copiedId, setCopiedId] = useState(null);
  const [scaleId, setScaleId] = useState('growth');
  const [priorityId, setPriorityId] = useState('speed');
  const [budgetUsd, setBudgetUsd] = useState(250);

  const handleCopy = async (id, prompt, e) => {
    e.stopPropagation();
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch (err) {
      console.warn('Copy prompt failed', err);
    }
  };

  const handleQuickEstimate = () => {
    const scale = QUICK_SCALES.find((s) => s.id === scaleId) || QUICK_SCALES[1];
    const prio = QUICK_PRIORITIES.find((p) => p.id === priorityId) || QUICK_PRIORITIES[0];
    const generatedPrompt = `Design a backend for a web application serving ${scale.label} (~${scale.rps} requests/sec) with ${prio.mix}, p95 latency under ${prio.sla} ms, and a monthly cloud budget of $${budgetUsd}. Priority: ${prio.label}.`;
    onSelectPrompt(generatedPrompt);
  };

  return (
    <div className="flex flex-col items-start w-full max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-16 select-none">
      {/* 1. Editorial Header */}
      <div className="animate-orbit-enter space-y-2.5 mb-6">
        <div className="type-eyebrow text-[var(--secondary-ink)]">
          Architecture Drafting Desk
        </div>
        <h1 className="type-monograph-h1 text-2xl sm:text-[30px] text-[var(--primary-ink)]">
          Describe your app. Get a verified backend blueprint.
        </h1>
        <p className="text-[13px] sm:text-sm text-[var(--secondary-ink)] leading-[1.6] max-w-2xl">
          Write what you are building in plain English. ORBIT models the traffic, compares trade-offs, and estimates monthly hosting costs before you write code.
        </p>
      </div>

      {/* 2. Quick Estimator Strip (Hairline-bounded, zero card nesting) */}
      <div className="animate-stagger-1 w-full py-4 border-y border-[var(--hairline-border)] mb-6 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--primary-ink)]">
            Quick Estimator
          </span>
          <span className="text-[11px] text-[var(--secondary-ink)]">
            Translate scale &amp; budget into a specification
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1.55fr_0.9fr_auto] gap-2">
          <select
            aria-label="Expected Users"
            value={scaleId}
            onChange={(e) => setScaleId(e.target.value)}
            className="h-9 pl-2.5 pr-7 rounded bg-[var(--elevated-folio)] border border-[var(--hairline-border)] text-xs text-[var(--primary-ink)] outline-none focus:border-[var(--signal-emerald)] cursor-pointer font-mono tabular-nums"
          >
            {QUICK_SCALES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>

          <select
            aria-label="Top Priority"
            value={priorityId}
            onChange={(e) => setPriorityId(e.target.value)}
            className="h-9 pl-2.5 pr-7 rounded bg-[var(--elevated-folio)] border border-[var(--hairline-border)] text-xs text-[var(--primary-ink)] outline-none focus:border-[var(--signal-emerald)] cursor-pointer"
          >
            {QUICK_PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>

          <select
            aria-label="Monthly Budget"
            value={budgetUsd}
            onChange={(e) => setBudgetUsd(Number(e.target.value))}
            className="h-9 pl-2.5 pr-7 rounded bg-[var(--elevated-folio)] border border-[var(--hairline-border)] text-xs text-[var(--primary-ink)] outline-none focus:border-[var(--signal-emerald)] cursor-pointer font-mono tabular-nums"
          >
            {QUICK_BUDGETS.map((b) => (
              <option key={b} value={b}>Budget: ${b}/mo</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleQuickEstimate}
            className="btn-orbital-primary h-9 px-3.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Design Backend</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* 3. 2×2 Hairline Grid of Reference Blueprints */}
      <div className="animate-stagger-2 w-full space-y-2.5">
        <div className="type-eyebrow text-[var(--secondary-ink)]">
          Reference Blueprints
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[var(--hairline-border)] border border-[var(--hairline-border)] rounded-md overflow-hidden">
          {STARTER_ARCHETYPES.map((item) => (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectPrompt(item.prompt)}
              onKeyDown={(e) => e.key === 'Enter' && onSelectPrompt(item.prompt)}
              className="group bg-[var(--elevated-folio)] hover:bg-[var(--subtle-recess)] p-4 text-left flex flex-col justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--subtle-recess)] border border-[var(--hairline-border)] text-[var(--secondary-ink)]">
                    {item.tag}
                  </span>
                  <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => handleCopy(item.id, item.prompt, e)}
                      title="Copy prompt"
                      className="p-1 rounded text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3 h-3 text-[var(--signal-emerald)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    {onCustomizePrompt && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCustomizePrompt(item.prompt);
                        }}
                        title="Edit prompt"
                        className="p-1 rounded text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-[var(--primary-ink)] group-hover:text-[var(--signal-emerald)] transition-colors">
                  {item.title}
                </h2>
                <p className="text-xs text-[var(--secondary-ink)] leading-relaxed">
                  {item.summary}
                </p>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--secondary-ink)] pt-2 border-t border-[var(--hairline-border)]">
                <span>{item.metrics}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
