/**
 * Plain-English translation utilities for non-architect SaaS users.
 * Translates SimPy / infrastructure metrics into intuitive product outcomes.
 */

export function translateLatency(p95Ms, slaMs = 100) {
  const val = Number(p95Ms ?? 0);
  const target = Number(slaMs || 100);
  const ratio = val > 0 ? Math.max(1, Math.round(target / val)) : 10;

  if (val <= 20) {
    return {
      headline: 'Feels Instant',
      detail: `${ratio}× faster than your ${target}ms goal`,
      status: 'optimal',
    };
  }
  if (val <= target) {
    return {
      headline: 'Fast & Responsive',
      detail: `Safely under your ${target}ms goal`,
      status: 'optimal',
    };
  }
  return {
    headline: 'Noticeable Delay',
    detail: `Exceeds your ${target}ms goal — consider caching or scaling`,
    status: 'warning',
  };
}

export function translateLoad(rps) {
  const qps = Number(rps || 500);
  const approxDau = Math.max(1, Math.round((qps * 86400) / 800 / 1000));
  return {
    headline: `~${approxDau}k daily users`,
    detail: `Handles ${Math.round(qps)} requests every second`,
  };
}

export function translateBudget(costUsd, budgetUsd = 250) {
  const cost = Number(costUsd ?? 0);
  const budget = Number(budgetUsd || 250);
  const diff = Math.round(budget - cost);
  if (diff >= 0) {
    return {
      headline: `$${diff}/mo under budget`,
      detail: `Target limit: $${budget}/mo`,
      withinBudget: true,
    };
  }
  return {
    headline: `$${Math.abs(diff)}/mo over budget`,
    detail: `Target limit: $${budget}/mo`,
    withinBudget: false,
  };
}

export function translateArchitectureTitle(rawName = '') {
  const lower = rawName.toLowerCase();
  if (lower.includes('cache') || lower.includes('redis') || lower.includes('arch_b')) {
    return 'Balanced Speed Setup (API + Fast Cache + Database)';
  }
  if (lower.includes('async') || lower.includes('queue') || lower.includes('kafka') || lower.includes('arch_c')) {
    return 'High-Scale Event Setup (API + Background Queue + Workers)';
  }
  if (lower.includes('simple') || lower.includes('direct') || lower.includes('relational') || lower.includes('arch_a')) {
    return 'Starter Direct Setup (API + PostgreSQL Database)';
  }
  return rawName || 'Recommended Cloud Setup';
}

export function translateNodeRole(nodeName = '') {
  const lower = nodeName.toLowerCase();
  if (lower.includes('redis') || lower.includes('cache')) {
    return {
      role: 'Speed Layer (In-Memory Cache)',
      plain: 'Remembers popular pages & queries in ultra-fast memory so your database stays relaxed.',
    };
  }
  if (lower.includes('postgres') || lower.includes('db') || lower.includes('sql') || lower.includes('mongo')) {
    return {
      role: 'Primary Data Vault',
      plain: 'Safely stores users, orders, and transactions with reliable backups and consistency.',
    };
  }
  if (lower.includes('kafka') || lower.includes('queue') || lower.includes('rabbit') || lower.includes('broker')) {
    return {
      role: 'Traffic Shock Absorber',
      plain: 'Buffers sudden bursts of background work so your app never freezes during spikes.',
    };
  }
  if (lower.includes('worker')) {
    return {
      role: 'Background Worker',
      plain: 'Processes heavy jobs (emails, media, analytics) asynchronously behind the scenes.',
    };
  }
  return {
    role: 'App Server / API Gateway',
    plain: 'Receives user requests, enforces auth/rules, and routes traffic to the right service.',
  };
}
