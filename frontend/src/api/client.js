/**
 * ORBIT REST API Client
 */

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const AUTH_TOKEN_KEY = 'orbit_auth_token';

export function getAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function apiFetch(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  return fetch(`${API_BASE}${path}`, { ...options, headers });
}

export async function getAuthConfig() {
  const res = await apiFetch('/auth/config');
  if (!res.ok) return { require_auth: false, demo_mode: false };
  return await res.json();
}

export async function authRegister(email, password) {
  const res = await apiFetch('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || `Registration failed (${res.status})`);
  if (data.token) setAuthToken(data.token);
  return data;
}

export async function authLogin(email, password) {
  const res = await apiFetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || `Login failed (${res.status})`);
  if (data.token) setAuthToken(data.token);
  return data;
}

export async function authMe() {
  const token = getAuthToken();
  if (!token) return null;
  const res = await apiFetch('/auth/me');
  if (!res.ok) return null;
  const data = await res.json();
  return data.user || null;
}

export async function authLogout() {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken('');
  }
}

export async function runDemoWorkflow(prompt, options = {}) {
  const payload = {
    prompt,
    auto_benchmark_missing: options.auto_benchmark_missing ?? true,
    force_synthetic: options.force_synthetic ?? true,
    simulation_duration_seconds: options.simulation_duration_seconds ?? 5.0,
    random_seed: options.random_seed ?? 42,
    include_async: options.include_async ?? true,
    include_unsupported: options.include_unsupported ?? false,
    max_investigation_rounds: options.max_investigation_rounds ?? 3,
    investigation_budget_seconds: options.investigation_budget_seconds ?? 60.0,
    ...(options.budget_usd !== undefined && options.budget_usd !== null ? { budget_usd: options.budget_usd } : {}),
    ...(options.budget_is_hard !== undefined && options.budget_is_hard !== null ? { budget_is_hard: options.budget_is_hard } : {}),
    ...(options.optimization_profile ? { optimization_profile: options.optimization_profile } : {}),
  };

  const response = await apiFetch('/demo/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API error ${response.status}: ${errorText}`);
  }

  return await response.json();
}

export async function listRegistryModels() {
  const response = await apiFetch('/registry/models');
  if (!response.ok) {
    throw new Error(`Failed to fetch models: ${response.status}`);
  }
  return await response.json();
}

export async function listCatalogComponents() {
  const response = await apiFetch('/catalog/components');
  if (!response.ok) {
    throw new Error(`Failed to fetch catalog components: ${response.status}`);
  }
  return await response.json();
}

export async function listCandidates() {
  const response = await apiFetch('/candidates?include_async=true&include_unsupported=false');
  if (!response.ok) {
    throw new Error(`Failed to fetch candidates: ${response.status}`);
  }
  return await response.json();
}

export async function checkBackendHealth() {
  try {
    const response = await apiFetch('/health');
    return response.ok;
  } catch (err) {
    return false;
  }
}

export async function initFollowup(conversationId, prompt) {
  const response = await apiFetch('/followup/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversation_id: conversationId, prompt }),
  });
  if (!response.ok) {
    throw new Error(`Followup init error: ${response.status}`);
  }
  return await response.json();
}

export async function submitFollowupAnswer({ conversationId, questionId, optionId, freeText, stateVersion }) {
  const response = await apiFetch('/followup/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversation_id: conversationId,
      question_id: questionId,
      option_id: optionId || null,
      free_text: freeText || null,
      state_version: stateVersion || 1,
    }),
  });
  if (!response.ok) {
    throw new Error(`Followup answer error: ${response.status}`);
  }
  return await response.json();
}

export async function getFollowupState(conversationId) {
  const response = await apiFetch(`/followup/state/${conversationId}`);
  if (!response.ok) {
    throw new Error(`Followup state error: ${response.status}`);
  }
  return await response.json();
}

export async function explainArchitectureDecision({
  recommendation,
  workload,
  candidates = [],
  audienceMode = 'engineer',
  userPrompt = null,
  appType = null,
}) {
  const response = await apiFetch('/agent/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recommendation,
      workload,
      candidates,
      audience_mode: audienceMode,
      ...(userPrompt ? { user_prompt: userPrompt } : {}),
      ...(appType ? { app_type: appType } : {}),
    }),
  });
  if (!response.ok) {
    throw new Error(`Explain decision error: ${response.status}`);
  }
  return await response.json();
}

export async function consultArchitecture({
  conversationId,
  message,
  conversationHistory = [],
  decisionContext = {},
  usageBand = null,
}) {
  const payload = {
    conversation_id: conversationId,
    message,
    conversation_history: conversationHistory,
    decision_context: decisionContext,
  };
  if (usageBand) {
    payload.usage_band = usageBand;
  }
  const response = await apiFetch('/agent/consult', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Architecture consultation error: ${response.status}`);
  }
  return await response.json();
}

export async function getUsageBandStatus() {
  const response = await apiFetch('/llm/usage-band');
  if (!response.ok) {
    throw new Error(`Failed to fetch usage band status: ${response.status}`);
  }
  return await response.json();
}

export async function setUsageBand(band) {
  const response = await apiFetch('/llm/usage-band', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ band }),
  });
  if (!response.ok) {
    throw new Error(`Failed to update usage band: ${response.status}`);
  }
  return await response.json();
}

export async function runStressTest(params = {}) {
  const response = await apiFetch('/simulation/stress-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    throw new Error(`Stress test error: ${response.status}`);
  }
  return await response.json();
}

export async function saveSharedBlueprint({ title, prompt = '', workload = {}, response: blueprintResponse }) {
  const res = await apiFetch('/blueprints', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      prompt,
      workload,
      response: blueprintResponse,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to save shared blueprint: ${res.status}`);
  }
  return await res.json();
}

export async function getSharedBlueprint(blueprintId) {
  const res = await apiFetch(`/blueprints/${encodeURIComponent(blueprintId)}`);
  if (!res.ok) {
    throw new Error(`Shared blueprint not found: ${res.status}`);
  }
  return await res.json();
}

export async function listSessions() {
  const res = await apiFetch('/sessions');
  if (!res.ok) {
    throw new Error(`Failed to list sessions: ${res.status}`);
  }
  return await res.json();
}

export async function saveSession(conversationId, title, payload) {
  const res = await apiFetch(`/sessions/${encodeURIComponent(conversationId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, payload }),
  });
  if (!res.ok) {
    throw new Error(`Failed to save session: ${res.status}`);
  }
  return await res.json();
}

export async function deleteSession(conversationId) {
  const res = await apiFetch(`/sessions/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`Failed to delete session: ${res.status}`);
  }
  return await res.json();
}

export async function listCloudTiers() {
  const res = await apiFetch('/cloud/tiers');
  if (!res.ok) {
    throw new Error(`Failed to fetch cloud tiers: ${res.status}`);
  }
  return await res.json();
}

export async function calibrateCloudTier(params = {}) {
  const res = await apiFetch('/cloud/calibrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(`Failed to calibrate cloud tier: ${res.status}`);
  }
  return await res.json();
}
