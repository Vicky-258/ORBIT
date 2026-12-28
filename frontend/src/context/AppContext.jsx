import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
  runDemoWorkflow,
  checkBackendHealth,
  getSharedBlueprint,
  saveSharedBlueprint,
  getUsageBandStatus,
  setUsageBand as apiSetUsageBand,
} from '../api/client';
import { getInitialFeatureStates } from '../features/registry';
import { CANONICAL_PRESETS, DEFAULT_PROMPT } from '../constants/presets';
import { normalizeResponse } from '../api/normalizer';
import canonicalScenarios from '../constants/canonicalScenarios.json';

const AppContext = createContext(null);
const ACTIVE_SNAPSHOT_KEY = 'orbit_active_snapshot_v1';
const VALID_VIEWS = new Set(['chat', 'prompt', 'results']);
const VALID_TABS = new Set(['blueprint', 'compare', 'technical']);

function readUrlState() {
  try {
    const params = new URLSearchParams(window.location.search);
    const bpId = params.get('blueprint') || null;
    const rawView = params.get('view');
    const rawTab = params.get('tab');
    const viewMode = VALID_VIEWS.has(rawView) ? rawView : bpId ? 'results' : 'chat';
    const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'blueprint';
    return { viewMode, activeTab, blueprintId: bpId };
  } catch {
    return { viewMode: 'chat', activeTab: 'blueprint', blueprintId: null };
  }
}

function loadPersistedSnapshot() {
  try {
    const raw = localStorage.getItem(ACTIVE_SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }) {
  const initialUrlState = useMemo(() => readUrlState(), []);
  const initialSnapshot = useMemo(() => loadPersistedSnapshot(), []);

  const [selectedPresetId, setSelectedPresetId] = useState('ecommerce');
  const [prompt, setPrompt] = useState(() => initialSnapshot?.prompt || DEFAULT_PROMPT);

  // Editable workload parameters
  const [workloadInputs, setWorkloadInputs] = useState(() => (
    initialSnapshot?.workloadInputs || {
      qps: 500,
      p95_sla_ms: 100,
      read_ratio: 0.90,
      write_ratio: 0.10,
      budget_usd: 250,
    }
  ));

  // Track the exact workload parameters that produced the current response
  const [lastSimulatedWorkload, setLastSimulatedWorkload] = useState(() => (
    initialSnapshot?.lastSimulatedWorkload || {
      prompt: DEFAULT_PROMPT,
      qps: 500,
      p95_sla_ms: 100,
      read_ratio: 0.90,
      write_ratio: 0.10,
      budget_usd: 250,
    }
  ));

  const [options, setOptions] = useState({
    auto_benchmark_missing: true,
    force_synthetic: true,
    simulation_duration_seconds: 5.0,
    random_seed: 42,
    include_async: true,
    include_unsupported: false,
    max_investigation_rounds: 3,
    investigation_budget_seconds: 60.0,
  });

  // Restore last active simulation snapshot or start clean on welcome screen
  const [response, setResponse] = useState(() => {
    if (initialSnapshot?.response) {
      return initialSnapshot.response;
    }
    return null;
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [viewMode, setViewMode] = useState(initialUrlState.viewMode); // 'chat' | 'prompt' | 'results'
  const [activeTab, setActiveTab] = useState(initialUrlState.activeTab); // 'blueprint' | 'compare' | 'technical'
  const [sharedBlueprintId, setSharedBlueprintId] = useState(initialUrlState.blueprintId);
  const [isSharedView, setIsSharedView] = useState(Boolean(initialUrlState.blueprintId));
  const [backendConnected, setBackendConnected] = useState(true);

  // Single authoritative selected architecture ID & derived objects
  const [selectedArchitectureId, setSelectedArchitectureId] = useState(() => {
    const resp = initialSnapshot?.response || null;
    return resp?.recommendation?.winner_id || resp?.candidates?.[0]?.id || null;
  });

  const syncResponseAndWorkload = useCallback((normalized, promptText = '') => {
    if (!normalized) {
      setResponse(null);
      setSelectedArchitectureId(null);
      setHasGeneratedResult(false);
      return;
    }
    setResponse(normalized);
    const nextWinnerId = normalized.recommendation?.winner_id || normalized.candidates?.[0]?.id || null;
    setSelectedArchitectureId(nextWinnerId);
    setHasGeneratedResult(true);
    const w = normalized.workload || normalized.decision_result?.workload;
    if (w) {
      const syncedWorkload = {
        qps: w.qps ?? w.request_rate_rps ?? 500,
        p95_sla_ms: w.p95_sla_ms ?? w.p95_latency_target_ms ?? 100,
        read_ratio: w.read_ratio ?? 0.85,
        write_ratio: w.write_ratio ?? 0.15,
        budget_usd: w.budget_usd ?? w.max_monthly_budget_usd ?? 250,
      };
      setWorkloadInputs(syncedWorkload);
      setLastSimulatedWorkload({
        prompt: promptText || prompt,
        ...syncedWorkload,
      });
      if (promptText) setPrompt(promptText);
    }
  }, [prompt]);

  const selectArchitecture = useCallback((archId) => {
    if (!archId) return;
    setSelectedArchitectureId(archId);
  }, []);

  const selectedArchitecture = useMemo(() => {
    if (!response) return null;
    const candidates = response.candidates || [];
    return (
      candidates.find((c) => c.id === selectedArchitectureId) ||
      response.recommendation?.winner ||
      candidates[0] ||
      null
    );
  }, [response, selectedArchitectureId]);

  const activeWorkload = useMemo(() => {
    const w = response?.workload || response?.decision_result?.workload || {};
    return {
      qps: w.qps ?? w.request_rate_rps ?? workloadInputs.qps,
      p95_sla_ms: w.p95_sla_ms ?? w.p95_latency_target_ms ?? workloadInputs.p95_sla_ms,
      read_ratio: w.read_ratio ?? workloadInputs.read_ratio,
      write_ratio: w.write_ratio ?? workloadInputs.write_ratio,
      budget_usd: w.budget_usd ?? w.max_monthly_budget_usd ?? workloadInputs.budget_usd,
      app_type: w.app_type || 'custom',
      facts: w.facts || {},
      assumptions: w.assumptions || [],
    };
  }, [response, workloadInputs]);

  // SaaS Audience Mode ('engineer' = default telemetry view, 'builder' = plain-English summary)
  const [audienceMode, setAudienceMode] = useState(() => {
    try {
      return localStorage.getItem('orbit_audience_mode') || 'engineer';
    } catch {
      return 'engineer';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('orbit_audience_mode', audienceMode);
    } catch {
      // ignore storage errors
    }
  }, [audienceMode]);

  // Unified Split Workbench Layout ('split' | 'chat' | 'canvas')
  const [workspaceLayout, setWorkspaceLayout] = useState(() =>
    initialUrlState.viewMode === 'results' || initialUrlState.blueprintId ? 'split' : 'chat'
  );
  const [hasGeneratedResult, setHasGeneratedResult] = useState(() =>
    Boolean(initialUrlState.blueprintId || initialUrlState.viewMode === 'results' || initialSnapshot?.response)
  );

  // Elastic LLM Usage Band telemetry
  const [usageBandStatus, setUsageBandStatus] = useState(null);

  const refreshUsageBand = useCallback(async () => {
    try {
      const data = await getUsageBandStatus();
      setUsageBandStatus(data);
    } catch {
      // ignore if backend offline
    }
  }, []);

  const changeUsageBand = useCallback(async (band) => {
    try {
      const data = await apiSetUsageBand(band);
      setUsageBandStatus(data);
      return data;
    } catch (e) {
      console.error('Failed to switch usage band:', e);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshUsageBand();
  }, [refreshUsageBand]);

  const applyUpdatedSimulation = useCallback((updatedSim) => {
    if (!updatedSim) return;
    setResponse((prev) => {
      if (!prev) return prev;
      // Custom topology swaps evaluate a standalone DAG without replacing baseline A/B/C candidates.
      const hasCandidateList = Array.isArray(updatedSim.candidates) && updatedSim.candidates.length > 0;
      if (updatedSim.tool === 'simulate_custom_topology' || (!hasCandidateList && !updatedSim.winner_id)) {
        return {
          ...prev,
          custom_simulation: updatedSim,
        };
      }

      const simWinner = updatedSim.winner || {};
      const nextWinnerId = updatedSim.winner_id || prev.recommendation?.winner_id;
      const nextWinnerName = updatedSim.winner_name || prev.recommendation?.winner_name;
      const nextP95 = simWinner.p95_latency_ms ?? updatedSim.p95_latency_ms ?? updatedSim.p95;
      const nextRps = simWinner.throughput_achieved_rps ?? updatedSim.throughput_achieved_rps ?? updatedSim.achieved_rps;
      const nextCost = simWinner.estimated_monthly_cost_usd ?? updatedSim.cost_usd_month;
      const nextQps = updatedSim.effective_qps ?? prev.workload?.qps;

      const simCandById = new Map((updatedSim.candidates || []).map((sc) => [sc.id, sc]));
      const updatedCandidates = (prev.candidates || []).map((c) => {
        const sc = simCandById.get(c.id);
        if (sc) {
          return {
            ...c,
            p95: sc.p95_latency_ms ?? c.p95,
            p95_latency_ms: sc.p95_latency_ms ?? c.p95_latency_ms,
            throughput: sc.throughput_achieved_rps ?? c.throughput,
            throughput_achieved_rps: sc.throughput_achieved_rps ?? c.throughput_achieved_rps,
            cost: sc.estimated_monthly_cost_usd ?? c.cost,
            estimated_monthly_cost_usd: sc.estimated_monthly_cost_usd ?? c.estimated_monthly_cost_usd,
            dbCpu: sc.db_utilization_pct ?? c.dbCpu,
          };
        }
        if (c.id !== nextWinnerId) return c;
        return {
          ...c,
          p95: nextP95 ?? c.p95,
          p95_latency_ms: nextP95 ?? c.p95_latency_ms,
          throughput: nextRps ?? c.throughput,
          throughput_achieved_rps: nextRps ?? c.throughput_achieved_rps,
        };
      });

      const nextWinnerCand = updatedCandidates.find((c) => c.id === nextWinnerId) || prev.recommendation?.winner;
      return {
        ...prev,
        workload: prev.workload ? { ...prev.workload, qps: nextQps } : prev.workload,
        candidates: updatedCandidates,
        recommendation: {
          ...prev.recommendation,
          winner_id: nextWinnerId,
          winner_name: nextWinnerName,
          winner: nextWinnerCand
            ? {
                ...nextWinnerCand,
                p95: nextP95 ?? nextWinnerCand.p95,
                p95_latency_ms: nextP95 ?? nextWinnerCand.p95_latency_ms,
                throughput: nextRps ?? nextWinnerCand.throughput,
                throughput_achieved_rps: nextRps ?? nextWinnerCand.throughput_achieved_rps,
                cost: nextCost ?? nextWinnerCand.cost,
              }
            : prev.recommendation?.winner,
        },
      };
    });
    if (updatedSim.winner_id) {
      setSelectedArchitectureId(updatedSim.winner_id);
    }
  }, []);

  // Theme Mode: 'dark' (Orbital Night Fig) | 'light' (Orbital Plum & Alabaster)
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('orbit_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('orbit_theme', theme);
    } catch (e) {
      console.error('Failed to sync theme', e);
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.classList.add('theme-transitioning');

    setTheme((prev) => {
      const nextTheme = prev === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', nextTheme);
      try {
        localStorage.setItem('orbit_theme', nextTheme);
      } catch (e) {
        console.error('Failed to sync theme', e);
      }
      return nextTheme;
    });

    window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
    }, 280);
  }, []);

  const goToChat = useCallback(() => {
    setViewMode('chat');
    setWorkspaceLayout('chat');
  }, []);
  const goToPrompt = useCallback(() => setViewMode('prompt'), []);
  const goToResults = useCallback(() => {
    setHasGeneratedResult(true);
    setViewMode('results');
    setWorkspaceLayout((prev) => (prev === 'chat' ? 'split' : prev));
  }, []);

  // Load shared blueprint from URL if ?blueprint=<id> is present on initial load
  useEffect(() => {
    const bpId = initialUrlState.blueprintId;
    if (!bpId) return;
    let active = true;
    setLoading(true);
    getSharedBlueprint(bpId)
      .then((bp) => {
        if (!active) return;
        const normalized = bp.response?.candidates ? bp.response : normalizeResponse(bp.response);
        setResponse(normalized);
        if (bp.workload && Object.keys(bp.workload).length > 0) {
          setWorkloadInputs((prev) => ({ ...prev, ...bp.workload }));
        }
        if (bp.prompt) {
          setPrompt(bp.prompt);
        }
        setIsSharedView(true);
        setViewMode('results');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Could not load shared blueprint.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialUrlState.blueprintId]);

  // Persist active simulation snapshot so refreshing preserves workspace state
  useEffect(() => {
    if (!response) return;
    try {
      localStorage.setItem(
        ACTIVE_SNAPSHOT_KEY,
        JSON.stringify({
          prompt,
          workloadInputs,
          lastSimulatedWorkload,
          response,
        })
      );
    } catch (e) {
      console.warn('Could not persist active snapshot:', e);
    }
  }, [prompt, workloadInputs, lastSimulatedWorkload, response]);

  // Sync viewMode, activeTab, and sharedBlueprintId to URL query parameters
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      params.set('view', viewMode);
      if (viewMode === 'results') {
        params.set('tab', activeTab);
      } else {
        params.delete('tab');
      }
      if (sharedBlueprintId && viewMode === 'results') {
        params.set('blueprint', sharedBlueprintId);
      } else if (viewMode !== 'results') {
        params.delete('blueprint');
      }
      const nextSearch = `?${params.toString()}`;
      if (window.location.search !== nextSearch) {
        window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}`);
      }
    } catch (e) {
      console.warn('Failed to sync URL state:', e);
    }
  }, [viewMode, activeTab, sharedBlueprintId]);

  // Support browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = readUrlState();
      setViewMode(next.viewMode);
      setActiveTab(next.activeTab);
      setSharedBlueprintId(next.blueprintId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Create and return a shareable blueprint URL
  const createShareLink = useCallback(async () => {
    if (!response) return null;
    const rec = response?.recommendation || {};
    const candidates = response?.candidates || [];
    const winner = rec.winner || candidates.find((c) => c.id === rec.winner_id) || candidates[0];
    const title = winner?.name || rec?.winner_name || 'ORBIT Architecture Blueprint';

    const saved = await saveSharedBlueprint({
      title,
      prompt,
      workload: workloadInputs,
      response,
    });
    setSharedBlueprintId(saved.id);
    setIsSharedView(true);

    const url = new URL(window.location.href);
    url.searchParams.set('view', 'results');
    url.searchParams.set('tab', activeTab);
    url.searchParams.set('blueprint', saved.id);
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    return url.toString();
  }, [response, prompt, workloadInputs, activeTab]);

  // Pinned architecture context when jumping from Workspace back to Chat
  const [pinnedContext, setPinnedContext] = useState(null);
  const askInChatWithContext = useCallback((contextObj) => {
    setPinnedContext(contextObj || null);
    setWorkspaceLayout((prev) => (prev === 'canvas' ? 'split' : prev));
  }, []);

  // Modal / Drawer open states
  const [isWorkloadDrawerOpen, setIsWorkloadDrawerOpen] = useState(false);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
  const [isStressModalOpen, setIsStressModalOpen] = useState(false);
  const [isFeatureManagerOpen, setIsFeatureManagerOpen] = useState(false);
  const [featureStates, setFeatureStates] = useState(getInitialFeatureStates);

  // Check backend health periodically
  useEffect(() => {
    let isMounted = true;
    async function checkHealth() {
      const isHealthy = await checkBackendHealth();
      if (isMounted) setBackendConnected(isHealthy);
    }
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Determine if the current inputs have diverged from the last simulated result (Stale Detection)
  const isStale = useMemo(() => {
    if (!lastSimulatedWorkload) return false;
    return (
      prompt !== lastSimulatedWorkload.prompt ||
      workloadInputs.qps !== lastSimulatedWorkload.qps ||
      workloadInputs.p95_sla_ms !== lastSimulatedWorkload.p95_sla_ms ||
      workloadInputs.read_ratio !== lastSimulatedWorkload.read_ratio ||
      workloadInputs.budget_usd !== lastSimulatedWorkload.budget_usd
    );
  }, [prompt, workloadInputs, lastSimulatedWorkload]);

  const toggleFeature = (featureId) => {
    setFeatureStates((prev) => ({
      ...prev,
      [featureId]: !prev[featureId],
    }));
  };

  const setFeatureEnabled = (featureId, enabled) => {
    setFeatureStates((prev) => ({
      ...prev,
      [featureId]: enabled,
    }));
  };

  const resetFeatures = () => {
    setFeatureStates(getInitialFeatureStates());
  };

  // 1-Click Preset Loader
  const loadPreset = useCallback((preset) => {
    setSelectedPresetId(preset.id);
    setPrompt(preset.prompt);
    setError(null);

    // Extract default numbers from preset
    const qpsNum = preset.id === 'ecommerce' ? 500 : preset.id === 'transactional' ? 150 : 300;
    const slaNum = preset.id === 'transactional' ? 150 : 100;
    const readNum = preset.id === 'ecommerce' ? 0.90 : preset.id === 'transactional' ? 0.40 : 0.10;
    const writeNum = 1 - readNum;
    const budgetNum = preset.id === 'ecommerce' ? 250 : preset.id === 'transactional' ? 300 : 350;

    const newInputs = {
      qps: qpsNum,
      p95_sla_ms: slaNum,
      read_ratio: readNum,
      write_ratio: writeNum,
      budget_usd: budgetNum,
    };

    setWorkloadInputs(newInputs);

    // Load pre-computed canonical scenario simulation data
    const scenarioKey = preset.scenarioKey || (
      preset.id === 'ecommerce' ? 'scenario_1_ecommerce' :
      preset.id === 'transactional' ? 'scenario_2_transactional' :
      'scenario_3_background_worker'
    );

    const fixture = canonicalScenarios[scenarioKey];
    if (fixture) {
      const normalized = normalizeResponse(fixture);
      setResponse(normalized);
      setLastSimulatedWorkload({
        prompt: preset.prompt,
        ...newInputs,
      });
    }
  }, []);

  const updateWorkloadField = (field, value) => {
    setWorkloadInputs((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === 'read_ratio') {
        updated.write_ratio = parseFloat((1 - value).toFixed(2));
      } else if (field === 'write_ratio') {
        updated.read_ratio = parseFloat((1 - value).toFixed(2));
      }
      return updated;
    });
  };

  const handleRunWorkflow = async (overridePrompt, overrideOptions) => {
    const queryPrompt = overridePrompt || prompt;
    const queryOptions = overrideOptions || options;
    setLoading(true);
    setError(null);
    setViewMode('results');

    try {
      const rawData = await runDemoWorkflow(queryPrompt, queryOptions);
      const normalized = normalizeResponse(rawData);
      setResponse(normalized);
      setLastSimulatedWorkload({
        prompt: queryPrompt,
        ...workloadInputs,
      });
      setIsWorkloadDrawerOpen(false);
    } catch (err) {
      console.error('Simulation execution failed:', err);
      setError(err.message || 'Simulation execution failed. Please verify API status and retry.');
    } finally {
      setLoading(false);
    }
  };

  const resetToDefault = () => {
    loadPreset(CANONICAL_PRESETS[0]);
    setActiveTab('blueprint');
    setError(null);
  };

  return (
    <AppContext.Provider
      value={{
        prompt,
        setPrompt,
        workloadInputs,
        setWorkloadInputs,
        updateWorkloadField,
        lastSimulatedWorkload,
        isStale,
        selectedPresetId,
        setSelectedPresetId,
        options,
        setOptions,
        response,
        setResponse,
        syncResponseAndWorkload,
        selectedArchitectureId,
        selectArchitecture,
        selectedArchitecture,
        activeWorkload,
        loading,
        error,
        setError,
        handleRunWorkflow,
        loadPreset,
        resetToDefault,
        viewMode,
        setViewMode,
        goToChat,
        goToPrompt,
        goToResults,
        sharedBlueprintId,
        isSharedView,
        createShareLink,
        pinnedContext,
        setPinnedContext,
        askInChatWithContext,
        activeTab,
        setActiveTab,
        isWorkloadDrawerOpen,
        setIsWorkloadDrawerOpen,
        isPromptModalOpen,
        setIsPromptModalOpen,
        isStressModalOpen,
        setIsStressModalOpen,
        isFeatureManagerOpen,
        setIsFeatureManagerOpen,
        featureStates,
        toggleFeature,
        setFeatureEnabled,
        resetFeatures,
        backendConnected,
        theme,
        toggleTheme,
        audienceMode,
        setAudienceMode,
        workspaceLayout,
        setWorkspaceLayout,
        hasGeneratedResult,
        setHasGeneratedResult,
        usageBandStatus,
        refreshUsageBand,
        changeUsageBand,
        applyUpdatedSimulation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
