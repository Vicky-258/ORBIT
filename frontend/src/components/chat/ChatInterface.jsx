import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import ChatSidebar from './ChatSidebar';
import ChatInput from './ChatInput';
import ChatMessage from './ChatMessage';
import WelcomeScreen from './WelcomeScreen';
import {
  Layers,
  ExternalLink,
  PanelLeft,
  Sun,
  Moon,
  Copy,
  Check,
} from 'lucide-react';
import {
  runDemoWorkflow,
  initFollowup,
  submitFollowupAnswer,
  explainArchitectureDecision,
  consultArchitecture,
  listSessions,
  saveSession,
  deleteSession,
} from '../../api/client';
import { normalizeResponse } from '../../api/normalizer';
import { enrichPromptWithTechnicalEstimates } from '../../utils/workloadInference';

const STORAGE_KEY = 'orbit_conversations_v4';

function getOrDeriveDecisionContext(conv, response, selectedArch = null, activeWorkload = null) {
  // Only treat this conversation as post-decision if it actually has a recommendation or active context
  const hasConvDecision =
    Boolean(conv?.activeDecisionContext) ||
    Boolean(conv?.normalizedResponse) ||
    Boolean(conv?.messages?.some((m) => m.type === 'recommendation'));
  if (!hasConvDecision) {
    return null;
  }

  // Always prefer live authoritative response + selectedArchitecture over stale conv.activeDecisionContext
  const rec = response?.recommendation || {};
  const candWinner =
    selectedArch ||
    rec.winner ||
    (response?.candidates || []).find((c) => c.id === rec.winner_id) ||
    response?.candidates?.[0];

  if (candWinner || response?.candidates?.length) {
    const winningName =
      candWinner?.name ||
      rec.winning_architecture_name ||
      rec.winner_name ||
      'Selected Architecture';
    const topology = candWinner?.topology || candWinner?.topology_summary || '';
    const p95 = candWinner?.p95 ?? candWinner?.p95_latency_ms ?? null;
    const rawWorkload = activeWorkload || response?.workload || response?.decision_result?.workload || {};
    const throughput =
      candWinner?.throughput ??
      candWinner?.throughput_achieved_rps ??
      rawWorkload.qps ??
      rawWorkload.request_rate_rps ??
      null;
    const cost = candWinner?.cost ?? candWinner?.estimated_monthly_cost_usd ?? null;

    const candidates = (response?.candidates || []).map((c) => ({
      id: c.id,
      name: c.name,
      topology: c.topology || c.topology_summary,
      p95: c.p95 ?? c.p95_latency_ms,
      p95_latency_ms: c.p95_latency_ms ?? c.p95,
      throughput: c.throughput ?? c.throughput_achieved_rps,
      cost: c.cost ?? c.estimated_monthly_cost_usd,
      estimated_monthly_cost_usd: c.estimated_monthly_cost_usd ?? c.cost,
      overall_score: c.overall_score ?? null,
      cost_score: c.cost_score ?? null,
      latency_score: c.latency_score ?? null,
      headroom_score: c.headroom_score ?? null,
      complexity_score: c.complexity_score ?? null,
      is_pareto_dominated: Boolean(c.is_pareto_dominated),
      ack_p95_latency_ms: c.ack_p95_latency_ms ?? null,
      completion_p95_latency_ms: c.completion_p95_latency_ms ?? null,
      rejection_reason: c.rejection_reason || c.reason,
    }));

    return {
      winning_name: winningName,
      topology,
      workload: {
        ...rawWorkload,
        qps: rawWorkload.qps ?? throughput,
        read_ratio: rawWorkload.read_ratio ?? 0.85,
        write_ratio: rawWorkload.write_ratio ?? 0.15,
      },
      metrics: {
        p95_latency_ms: p95,
        throughput_achieved_rps: throughput,
        cost_usd_month: cost,
      },
      candidates: candidates.length > 0 ? candidates : [{ name: winningName, p95, cost }],
    };
  }

  if (conv?.activeDecisionContext) {
    return conv.activeDecisionContext;
  }

  // Look for recommendation message in conversation messages
  const recMsg = conv?.messages?.slice().reverse().find((m) => m.type === 'recommendation');
  const recData = recMsg?.recommendationData;

  if (recData || rec.winning_architecture_name || response?.decision_result) {
    const winningName =
      recData?.winningName ||
      rec.winning_architecture_name ||
      rec.winner_name ||
      'Recommended Architecture';
    const topology = response?.decision_result?.implementation?.recommended_topology || '';
    const p95 = recData?.metrics?.p95_latency_ms ?? rec.p95_latency_ms ?? null;
    const throughput =
      recData?.metrics?.throughput_achieved_rps ??
      response?.workload?.qps ??
      response?.decision_result?.workload?.request_rate_rps ??
      null;
    const cost = recData?.metrics?.estimated_monthly_cost_usd ?? rec.cost_usd_month ?? null;

    const candidates = (response?.candidates || []).map((c) => ({
      id: c.id,
      name: c.name,
      topology: c.topology || c.topology_summary,
      p95: c.p95 ?? c.p95_latency_ms,
      p95_latency_ms: c.p95_latency_ms ?? c.p95,
      throughput: c.throughput ?? c.throughput_achieved_rps,
      cost: c.cost ?? c.estimated_monthly_cost_usd,
      estimated_monthly_cost_usd: c.estimated_monthly_cost_usd ?? c.cost,
      overall_score: c.overall_score ?? null,
      cost_score: c.cost_score ?? null,
      latency_score: c.latency_score ?? null,
      headroom_score: c.headroom_score ?? null,
      complexity_score: c.complexity_score ?? null,
      is_pareto_dominated: Boolean(c.is_pareto_dominated),
      ack_p95_latency_ms: c.ack_p95_latency_ms ?? null,
      completion_p95_latency_ms: c.completion_p95_latency_ms ?? null,
      rejection_reason: c.rejection_reason || c.reason,
    }));

    const rawWorkload = response?.workload || response?.decision_result?.workload || {};

    return {
      winning_name: winningName,
      topology,
      workload: {
        ...rawWorkload,
        qps: throughput,
        read_ratio: rawWorkload.read_ratio ?? 0.85,
        write_ratio: rawWorkload.write_ratio ?? 0.15,
      },
      metrics: {
        p95_latency_ms: p95,
        throughput_achieved_rps: throughput,
        cost_usd_month: cost,
      },
      candidates: candidates.length > 0 ? candidates : [
        { name: winningName, p95, cost },
      ],
    };
  }

  return null;
}

export default function ChatInterface({ embeddedInWorkbench = false }) {
  const {
    goToResults,
    syncResponseAndWorkload,
    response,
    selectedArchitecture,
    activeWorkload,
    backendConnected,
    options,
    setIsStressModalOpen,
    pinnedContext,
    setPinnedContext,
    usageBandStatus,
    refreshUsageBand,
    applyUpdatedSimulation,
    setHasGeneratedResult,
    audienceMode,
  } = useApp();

  const [showPaperTrail, setShowPaperTrail] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (embeddedInWorkbench) return true;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return true;
    return false;
  });

  useEffect(() => {
    if (embeddedInWorkbench) {
      setSidebarCollapsed(true);
    }
  }, [embeddedInWorkbench]);
  const [conversations, setConversations] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [activeConversationId, setActiveConversationId] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed[0].id;
        }
      }
    } catch {}
    return null;
  });

  // Sync initial response if active conversation has a saved normalizedResponse
  useEffect(() => {
    if (activeConversationId) {
      const activeConv = conversations.find((c) => c.id === activeConversationId);
      if (activeConv?.normalizedResponse) {
        syncResponseAndWorkload(activeConv.normalizedResponse, activeConv.title || '');
      }
    }
  }, []);

  // Clean up any orphaned or incomplete status indicators on initial mount only
  useEffect(() => {
    setConversations((prev) =>
      prev.map((c) => ({
        ...c,
        messages: (c.messages || []).filter(
          (m) => (m.type !== 'status' || m.statusComplete) && !m.isTyping
        ),
      }))
    );
  }, []);

  const [inputValue, setInputValue] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const messagesEndRef = useRef(null);

  // Sync conversations to localStorage + backend SQLite session store
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch (e) {
      console.error('Failed to save conversations to localStorage', e);
    }
  }, [conversations]);

  // Hydrate sessions from backend SQLite store on mount
  useEffect(() => {
    let active = true;
    listSessions()
      .then((res) => {
        if (!active || !Array.isArray(res?.sessions) || res.sessions.length === 0) return;
        setConversations((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const missing = res.sessions.filter((s) => s?.id && !existingIds.has(s.id));
          return missing.length > 0 ? [...prev, ...missing] : prev;
        });
      })
      .catch(() => {
        // Offline / backend not ready yet; localStorage remains primary
      });
    return () => {
      active = false;
    };
  }, []);

  // Background-sync active conversation to backend SQLite store
  useEffect(() => {
    const activeConv = conversations.find((c) => c.id === activeConversationId);
    if (!activeConv || !activeConv.id) return;
    const timer = setTimeout(() => {
      saveSession(activeConv.id, activeConv.title || 'Architecture Session', activeConv).catch(() => {});
    }, 800);
    return () => clearTimeout(timer);
  }, [conversations, activeConversationId]);

  // Handler for switching active conversations with authoritative blueprint & workload sync
  const handleSelectConversation = (id) => {
    setActiveConversationId(id);
    const target = conversations.find((c) => c.id === id);
    if (target?.normalizedResponse) {
      syncResponseAndWorkload(target.normalizedResponse, target.title || '');
    } else {
      syncResponseAndWorkload(null);
    }
  };

  // Keep right-hand Blueprint Sheet & workload synced with active conversation on initial mount
  useEffect(() => {
    const current = conversations.find((c) => c.id === activeConversationId);
    if (current?.normalizedResponse) {
      syncResponseAndWorkload(current.normalizedResponse, current.title || '');
    }
  }, []);

  // Handler for typewriter stream completion
  const handleStreamComplete = (msgId) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversationId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId ? { ...m, isStreaming: false } : m
              ),
            }
          : c
      )
    );
  };

  // State version tracker per conversation for idempotent submissions
  const [conversationVersions, setConversationVersions] = useState({});

  // Handler for dynamic followup option selection
  const handleSelectFollowupOption = async (messageId, questionId, optionId) => {
    if (isProcessing) return;
    setIsProcessing(true);

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversationId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId ? { ...m, selectedOptionId: optionId, isSubmitting: true } : m
              ),
            }
          : c
      )
    );

    try {
      const currentVer = conversationVersions[activeConversationId] || 1;
      const res = await submitFollowupAnswer({
        conversationId: activeConversationId,
        questionId,
        optionId,
        stateVersion: currentVer,
      });

      setConversationVersions((prev) => ({
        ...prev,
        [activeConversationId]: res.state_version,
      }));

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, isSubmitting: false } : m
                ),
              }
            : c
        )
      );

      if (!res.is_ready_for_simulation && res.next_clarification) {
        const nextMsg = {
          id: `clarify_${Date.now()}`,
          sender: 'assistant',
          type: 'question',
          content: "Got it! To calibrate the concurrency and resource footprint precisely:",
          clarificationPayload: res.next_clarification,
          suggestedActions: res.suggested_actions || [],
          timestamp: new Date().toISOString(),
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId
              ? { ...c, messages: [...c.messages, nextMsg] }
              : c
          )
        );
        setIsProcessing(false);
      } else {
        const optObj = res.next_clarification?.options?.find((o) => o.id === optionId);
        const synthesisNote = `Option selected: ${optObj?.label || optionId}. Calibrating simulation parameters and synthesizing topology.`;
        const wl = res.inferred_workload || {};
        executeArchitectureSimulation(synthesisNote, activeConversationId, {
          budget_usd: wl.budget_usd,
          budget_is_hard: wl.budget_is_hard,
          optimization_profile: wl.optimization_profile,
        });
      }
    } catch (err) {
      console.error('Followup option error:', err);
      setIsProcessing(false);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, isSubmitting: false } : m
                ),
              }
            : c
        )
      );
    }
  };

  // Handler for free-text submission in followup
  const handleSubmitFollowupFreeText = async (messageId, questionId, text) => {
    if (isProcessing || !text) return;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversationId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId ? { ...m, isSubmitting: true } : m
              ),
            }
          : c
      )
    );

    try {
      const currentVer = conversationVersions[activeConversationId] || 1;
      const res = await submitFollowupAnswer({
        conversationId: activeConversationId,
        questionId: questionId || 'custom_specs',
        freeText: text,
        stateVersion: currentVer,
      });

      setConversationVersions((prev) => ({
        ...prev,
        [activeConversationId]: res.state_version,
      }));

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, isSubmitting: false } : m
                ),
              }
            : c
        )
      );

      if (!res.is_ready_for_simulation && res.next_clarification) {
        const nextMsg = {
          id: `clarify_${Date.now()}`,
          sender: 'assistant',
          type: 'question',
          content: "Got it! To calibrate your cloud infrastructure budget:",
          clarificationPayload: res.next_clarification,
          suggestedActions: res.suggested_actions || [],
          timestamp: new Date().toISOString(),
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId
              ? { ...c, messages: [...c.messages, nextMsg] }
              : c
          )
        );
        setIsProcessing(false);
      } else {
        const wl = res.inferred_workload || {};
        executeArchitectureSimulation(text, activeConversationId, {
          budget_usd: wl.budget_usd,
          budget_is_hard: wl.budget_is_hard,
          optimization_profile: wl.optimization_profile,
        });
      }
    } catch (err) {
      console.error('Followup free-text error:', err);
      executeArchitectureSimulation(text, activeConversationId);
    }
  };

  const handleTriggerSuggestedAction = (action) => {
    goToResults();
  };

  // Auto-scroll on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversations, isProcessing]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const messages = activeConversation ? activeConversation.messages : [];

  const hasGeneratedArchitecture = Boolean(
    (response && (response.recommendation || response.candidates?.length > 0)) ||
    messages.some((m) => m.type === 'recommendation')
  );

  const handleNewConversation = () => {
    const newId = `conv_${Date.now()}`;
    const newConv = {
      id: newId,
      title: 'New Architecture Synthesis',
      createdAt: new Date().toISOString(),
      messages: [],
      activeDecisionContext: null,
      normalizedResponse: null,
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveConversationId(newId);
    setPinnedContext(null);
    syncResponseAndWorkload(null);
  };

  const handleDeleteConversation = (id, e) => {
    e.stopPropagation();
    setConversations((prev) => prev.filter((c) => c.id !== id));
    deleteSession(id).catch(() => {});
    if (activeConversationId === id) {
      const remaining = conversations.filter((c) => c.id !== id);
      setActiveConversationId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  const [sessionCopied, setSessionCopied] = useState(false);

  const handleCopyTranscript = async () => {
    if (!messages || messages.length === 0) return;

    const transcriptLines = [
      `# ORBIT Systems Architecture Synthesis Transcript`,
      `Session: ${activeConversation?.title || 'Architecture Synthesis'}`,
      `Date: ${new Date().toLocaleString()}`,
      `--------------------------------------------------`,
      '',
    ];

    messages.forEach((msg) => {
      if (msg.sender === 'user') {
        transcriptLines.push(`### Architect (You)`);
        transcriptLines.push(msg.content);
        transcriptLines.push('');
      } else if (msg.type === 'recommendation' && msg.recommendationData) {
        transcriptLines.push(`### Synthesized Optimal Architecture: ${msg.recommendationData.winningName}`);
        transcriptLines.push(`- p95 Latency: ${msg.recommendationData.metrics?.p95_latency_ms} ms`);
        transcriptLines.push(`- Simulated Throughput: ${msg.recommendationData.metrics?.throughput_achieved_rps} RPS`);
        transcriptLines.push(`- Estimated Monthly Cost: $${msg.recommendationData.metrics?.estimated_monthly_cost_usd}`);
        transcriptLines.push('');
        transcriptLines.push(msg.recommendationData.summary);
        transcriptLines.push('');
      } else if (msg.type === 'consultation' || msg.type === 'text') {
        transcriptLines.push(`### ORBIT Systems Architect`);
        transcriptLines.push(msg.content);
        transcriptLines.push('');
      }
    });

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(transcriptLines.join('\n'));
      }
      setSessionCopied(true);
      setTimeout(() => setSessionCopied(false), 2000);
    } catch (err) {
      console.warn('Failed to copy session transcript:', err);
    }
  };

  useEffect(() => {
    const onCopyChat = () => {
      handleCopyTranscript();
    };
    window.addEventListener('orbit:copy-chat', onCopyChat);
    return () => window.removeEventListener('orbit:copy-chat', onCopyChat);
  });

  const handleSendMessage = async (customText = null, overrideMessages = null) => {
    const text = (customText !== null ? customText : inputValue).trim();
    if (!text || isProcessing) return;

    let convId = activeConversationId;
    let currentConv = conversations.find((c) => c.id === convId);

    const baseMessages = overrideMessages !== null ? overrideMessages : (currentConv?.messages || []);

    if (!convId || !currentConv) {
      convId = `conv_${Date.now()}`;
      currentConv = {
        id: convId,
        title: text.slice(0, 34) + (text.length > 34 ? '...' : ''),
        createdAt: new Date().toISOString(),
        messages: [],
        activeDecisionContext: null,
      };
      setConversations((prev) => [currentConv, ...prev]);
      setActiveConversationId(convId);
    } else if (baseMessages.length === 0) {
      currentConv.title = text.slice(0, 34) + (text.length > 34 ? '...' : '');
    }

    const activePin = pinnedContext;

    const userMessage = {
      id: `msg_${Date.now()}`,
      sender: 'user',
      type: 'text',
      content: text,
      ...(activePin ? { pinnedContext: activePin } : {}),
      timestamp: new Date().toISOString(),
    };

    if (activePin) {
      setPinnedContext(null);
    }

    // =========================================================================
    // CASE A: ACTIVE POST-DECISION ARCHITECTURAL CONSULTATION (USER ASKS DOUBTS)
    // =========================================================================
    const lowerText = text.toLowerCase();
    const isExplicitRestart =
      lowerText.startsWith('new architecture') ||
      lowerText.startsWith('start over') ||
      lowerText.startsWith('simulate a new') ||
      lowerText.startsWith('reset');

    const decisionContext = getOrDeriveDecisionContext(
      { ...currentConv, messages: baseMessages },
      response,
      selectedArchitecture,
      activeWorkload
    );

    if (decisionContext && !isExplicitRestart) {
      const consultMsgId = `consult_${Date.now()}`;
      const typingMessage = {
        id: consultMsgId,
        sender: 'assistant',
        type: 'consultation',
        roleLabel: 'ORBIT Systems Architect',
        isTyping: true,
        content: 'Reviewing queue models and architectural trade-offs...',
        timestamp: new Date().toISOString(),
      };

      // Filter out any stale/incomplete status messages that might have gotten stuck
      const existingMsgs = baseMessages.filter(
        (m) => m.type !== 'status' || m.statusComplete
      );

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                activeDecisionContext: decisionContext,
                messages: [...existingMsgs, userMessage, typingMessage],
              }
            : c
        )
      );
      setInputValue('');
      setIsProcessing(true);

      try {
        const historyPayload = existingMsgs
          .map((m) => ({
            role: m.sender === 'user' ? 'user' : 'assistant',
            content: m.content || '',
          }))
          .filter((h) => h.content);

        const consultMessage = activePin
          ? `[Pinned Architecture Context: ${activePin.title} (${activePin.subtitle || activePin.topology || 'Blueprint'})]\n\n${text}`
          : text;

        const consultDecisionContext = activePin
          ? { ...decisionContext, pinned_focus: activePin }
          : decisionContext;

        const consultRes = await consultArchitecture({
          conversationId: convId,
          message: consultMessage,
          conversationHistory: historyPayload,
          decisionContext: consultDecisionContext,
          usageBand: usageBandStatus?.band || null,
        });

        if (consultRes.updated_simulation) {
          applyUpdatedSimulation(consultRes.updated_simulation);
        }
        if (consultRes.recommended_architecture_id) {
          selectArchitecture(consultRes.recommended_architecture_id);
        }
        refreshUsageBand();

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === consultMsgId
                      ? {
                          ...m,
                          isTyping: false,
                          isStreaming: true,
                          content: consultRes.reply,
                          suggestedQueries: consultRes.suggested_queries || [],
                          toolTraces: consultRes.tool_traces || [],
                          updatedSimulation: consultRes.updated_simulation || null,
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        console.error('Architecture consultation error:', err);
        const isCachedDecision = decisionContext?.topology?.toLowerCase().includes('redis') || decisionContext?.winning_name?.toLowerCase().includes('cached');
        const fallbackQueries = isCachedDecision
          ? [
              'How does Redis keep our response times fast?',
              'What happens if our traffic doubles?',
              'How should I handle cache invalidation cleanly?',
            ]
          : [
              'Why is direct PostgreSQL sufficient without a cache?',
              'What happens if our traffic doubles?',
              'How can we minimize monthly cloud hosting costs?',
            ];

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === consultMsgId
                      ? {
                          ...m,
                          isTyping: false,
                          content:
                            `Unable to reach the live AI architect right now to answer your question about **${decisionContext?.winning_name || 'this architecture'}**. Please retry in a moment.`,
                          suggestedQueries: fallbackQueries,
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    // =========================================================================
    // CASE B: INITIAL ARCHITECTURE SYNTHESIS & SIMULATION PIPELINE
    // =========================================================================
    const statusMsgId = `status_${Date.now()}`;
    const statusMessage = {
      id: statusMsgId,
      sender: 'assistant',
      type: 'status',
      statusStepIndex: 0,
      statusComplete: false,
      timestamp: new Date().toISOString(),
    };

    const existingMsgs = baseMessages.filter(
      (m) => m.type !== 'status' || m.statusComplete
    );

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId ? { ...c, messages: [...existingMsgs, userMessage, statusMessage] } : c
      )
    );
    setInputValue('');
    setIsProcessing(true);

    // STEP 1: DYNAMIC FOLLOWUP CONTEXT DISCOVERY
    let discoveredOptions = {};
    try {
      const followupRes = await initFollowup(convId, text);
      if (followupRes?.inferred_workload) {
        const wl = followupRes.inferred_workload;
        discoveredOptions = {
          budget_usd: wl.budget_usd,
          budget_is_hard: wl.budget_is_hard,
          optimization_profile: wl.optimization_profile,
        };
      }
      if (followupRes && !followupRes.is_ready_for_simulation && followupRes.next_clarification) {
        setConversationVersions((prev) => ({
          ...prev,
          [convId]: followupRes.state_version,
        }));

        const questionMsg = {
          id: `clarify_${Date.now()}`,
          sender: 'assistant',
          type: 'question',
          content: "I've started mapping your architecture. To calibrate the right infrastructure topology, please clarify this key design requirement:",
          clarificationPayload: followupRes.next_clarification,
          suggestedActions: followupRes.suggested_actions || [],
          timestamp: new Date().toISOString(),
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) => (m.id === statusMsgId ? questionMsg : m)),
                }
              : c
          )
        );
        setIsProcessing(false);
        return;
      }
    } catch (e) {
      console.warn('Backend followup discovery notice, proceeding to simulation:', e);
    }

    // STEP 2: ARCHITECTURE COMPOSITION & SIMULATION PHASE
    executeArchitectureSimulation(text, convId, discoveredOptions, statusMsgId, baseMessages);
  };

  const handleEditPrompt = (messageId, newContent) => {
    if (!newContent || isProcessing) return;
    const currentConv = conversations.find((c) => c.id === activeConversationId);
    if (!currentConv) return;
    const msgIndex = currentConv.messages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) return;

    // Truncate messages after this point
    const priorMessages = currentConv.messages.slice(0, msgIndex);
    const hadRecommendationBefore = priorMessages.some((m) => m.type === 'recommendation');
    if (!hadRecommendationBefore) {
      syncResponseAndWorkload(null);
    }
    handleSendMessage(newContent, priorMessages);
  };

  const handleRerunPrompt = (messageId, content) => {
    handleEditPrompt(messageId, content);
  };

  const handleRegenerateResponse = (assistantMsgId) => {
    if (isProcessing) return;
    const currentConv = conversations.find((c) => c.id === activeConversationId);
    if (!currentConv) return;
    const astIndex = currentConv.messages.findIndex((m) => m.id === assistantMsgId);
    if (astIndex === -1) return;

    // Find preceding user message
    const precedingUserMsg = currentConv.messages
      .slice(0, astIndex)
      .reverse()
      .find((m) => m.sender === 'user');
    if (!precedingUserMsg) return;

    const userIndex = currentConv.messages.findIndex((m) => m.id === precedingUserMsg.id);
    const priorMessages = currentConv.messages.slice(0, userIndex);
    const hadRecommendationBefore = priorMessages.some((m) => m.type === 'recommendation');
    if (!hadRecommendationBefore) {
      syncResponseAndWorkload(null);
    }
    handleSendMessage(precedingUserMsg.content, priorMessages);
  };

  const handleRecallLastPrompt = () => {
    const currentConv = conversations.find((c) => c.id === activeConversationId);
    if (!currentConv) return;
    const lastUserMsg = currentConv.messages
      .slice()
      .reverse()
      .find((m) => m.sender === 'user');
    if (lastUserMsg) {
      setInputValue(lastUserMsg.content);
    }
  };

  const executeArchitectureSimulation = async (
    synthesisContextText,
    targetConvId = null,
    options = {},
    existingStatusId = null,
    overrideHistory = null
  ) => {
    const convId = targetConvId || activeConversationId;
    const currentConv = conversations.find((c) => c.id === convId);
    const existingHistory = overrideHistory !== null ? overrideHistory : (currentConv ? currentConv.messages : []);

    setIsProcessing(true);

    const statusMsgId = existingStatusId || `status_${Date.now()}`;
    if (!existingStatusId) {
      const statusMessage = {
        id: statusMsgId,
        sender: 'assistant',
        type: 'status',
        statusStepIndex: 1,
        statusComplete: false,
        timestamp: new Date().toISOString(),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, messages: [...c.messages, statusMessage] } : c
        )
      );
    }

    try {
      const stepTimer1 = setTimeout(() => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === statusMsgId ? { ...m, statusStepIndex: 3 } : m
                  ),
                }
              : c
          )
        );
      }, 600);

      const stepTimer2 = setTimeout(() => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === statusMsgId ? { ...m, statusStepIndex: 5 } : m
                  ),
                }
              : c
          )
        );
      }, 1400);

      const promptParts = [
        ...existingHistory.map((m) => m.content).filter(Boolean),
        synthesisContextText,
      ];
      const rawContext = promptParts.join('\n');
      const calibratedPrompt = enrichPromptWithTechnicalEstimates(rawContext);

      const workflowOptions = {
        ...options,
        clarification_turn: 1,
      };

      const rawResponse = await runDemoWorkflow(calibratedPrompt, workflowOptions);
      const normalized = normalizeResponse(rawResponse);
      syncResponseAndWorkload(normalized, synthesisContextText);

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      const rec = normalized.recommendation || {};
      const candWinner =
        rec.winner ||
        (normalized.candidates || []).find((c) => c.id === rec.winner_id) ||
        normalized.candidates?.[0];
      const winningName =
        candWinner?.name || rec.winner_name || rec.winning_architecture_name || 'Selected Architecture';
      const summary =
        rec.executive_summary ||
        rec.summary ||
        'Architecture evaluated through discrete-event simulation.';
      const topology = candWinner?.topology || candWinner?.topology_summary || '';

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === statusMsgId
                    ? {
                        ...m,
                        statusStepIndex: 5,
                        statusComplete: true,
                        qps: normalized.workload?.qps || 500,
                        topologiesCount: (normalized.candidates || []).length || 3,
                        winnerName: winningName,
                      }
                    : m
                ),
              }
            : c
        )
      );

      const winnerP95 = candWinner?.p95_latency_ms ?? candWinner?.p95 ?? null;
      const winnerThroughput = candWinner?.throughput_achieved_rps ?? candWinner?.throughput ?? normalized.workload?.qps ?? null;
      const winnerCost = candWinner?.estimated_monthly_cost_usd ?? candWinner?.cost ?? null;

      const decisionContext = {
        winning_name: winningName,
        topology,
        workload: {
          ...(normalized.workload || {}),
          qps: normalized.workload?.qps,
          read_ratio: normalized.workload?.read_ratio ?? 0.85,
          write_ratio: normalized.workload?.write_ratio ?? 0.15,
        },
        metrics: {
          p95_latency_ms: winnerP95,
          throughput_achieved_rps: winnerThroughput,
          cost_usd_month: winnerCost,
        },
        candidates: (normalized.candidates || []).map((cand) => ({
          id: cand.id,
          name: cand.name,
          topology: cand.topology || cand.topology_summary,
          p95: cand.p95 ?? cand.p95_latency_ms,
          p95_latency_ms: cand.p95_latency_ms ?? cand.p95,
          throughput: cand.throughput ?? cand.throughput_achieved_rps,
          cost: cand.cost ?? cand.estimated_monthly_cost_usd,
          estimated_monthly_cost_usd: cand.estimated_monthly_cost_usd ?? cand.cost,
          overall_score: cand.overall_score ?? null,
          cost_score: cand.cost_score ?? null,
          latency_score: cand.latency_score ?? null,
          headroom_score: cand.headroom_score ?? null,
          complexity_score: cand.complexity_score ?? null,
          is_pareto_dominated: Boolean(cand.is_pareto_dominated),
          ack_p95_latency_ms: cand.ack_p95_latency_ms ?? null,
          completion_p95_latency_ms: cand.completion_p95_latency_ms ?? null,
          rejection_reason: cand.rejection_reason || cand.reason,
        })),
      };

      // 1. Immediately render the unified Recommendation Card and open Split workspace
      //    so the user never stares at STAGE 5/5 waiting on LLM explanation latency.
      const recMsgId = `rec_${Date.now()}`;
      const botResponse = {
        id: recMsgId,
        sender: 'assistant',
        type: 'recommendation',
        content: '',
        explanation: '',
        isExplaining: true,
        suggestedQueries: [],
        source: null,
        providerMeta: null,
        recommendationData: {
          winningName,
          summary,
          metrics: {
            p95_latency_ms: winnerP95,
            throughput_achieved_rps: winnerThroughput,
            estimated_monthly_cost_usd: winnerCost,
          },
        },
        action: {
          label: 'View Blueprint Sheet',
          view: 'results',
        },
        timestamp: new Date().toISOString(),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                activeDecisionContext: decisionContext,
                normalizedResponse: normalized,
                messages: [...c.messages, botResponse],
              }
            : c
        )
      );
      goToResults();

      // 2. Fetch live explanation in the background and patch into the same unified turn
      try {
        const explainRes = await explainArchitectureDecision({
          recommendation: {
            winner_name: winningName,
            topology,
            p95_latency_ms: winnerP95,
            cost_usd_month: winnerCost,
          },
          workload: normalized.workload || {},
          candidates: decisionContext.candidates,
          audienceMode,
          userPrompt: synthesisContextText || text,
          appType: normalized.workload?.app_type || null,
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === recMsgId
                      ? {
                          ...m,
                          isExplaining: false,
                          explanation: explainRes.explanation || '',
                          suggestedQueries: explainRes.suggested_queries || [],
                          source: explainRes.source || null,
                          providerMeta: explainRes.provider_meta || null,
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        console.warn('Explain decision notice:', err);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === recMsgId ? { ...m, isExplaining: false } : m
                  ),
                }
              : c
          )
        );
      }
    } catch (err) {
      console.error('Architecture analysis error logged to system:', err);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.filter((m) => m.id !== statusMsgId),
              }
            : c
        )
      );

      const errorMsg = {
        id: `err_${Date.now()}`,
        sender: 'assistant',
        type: 'error',
        content:
          'I was unable to complete the simulation and architecture analysis due to a server connection issue. Your requirements and inputs have been saved.',
        retryPrompt: synthesisContextText,
        timestamp: new Date().toISOString(),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, messages: [...c.messages, errorMsg] } : c
        )
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex h-full w-full bg-[var(--primary-sheet)] text-[var(--primary-ink)] overflow-hidden font-sans">
      {/* Collapsible Sidebar on Subtle Recess */}
      <ChatSidebar
        collapsed={sidebarCollapsed}
        isCollapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        conversations={conversations}
        activeId={activeConversationId}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
        backendConnected={backendConnected}
      />

      {/* Main Conversational Primary Sheet */}
      <main className="flex-1 flex flex-col h-full min-h-0 min-w-0 bg-[var(--bg-canvas)] relative overflow-hidden">
        {/* Scrollable Message List or Welcome Screen (Single Vertical Spine: max-w-[740px]) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-6 scrollbar-thin scrollbar-thumb-[var(--border-default)] flex flex-col">
          {messages.length === 0 ? (
            <WelcomeScreen
              onSelectPrompt={(p) => handleSendMessage(p)}
              onCustomizePrompt={(p) => setInputValue(p)}
            />
          ) : (
            <div className="max-w-[880px] w-full mx-auto flex-1 flex flex-col justify-start space-y-5 pb-8">
              {(() => {
                const recIndex = messages.findIndex((m) => m.type === 'recommendation');
                const trailMsgs =
                  recIndex > 0
                    ? messages
                        .slice(0, recIndex)
                        .filter((m) => m.type === 'question' || (m.type === 'status' && m.statusComplete))
                    : [];
                const trailIds = new Set(trailMsgs.map((m) => m.id));
                const clarCount = trailMsgs.filter((m) => m.type === 'question').length;
                const statusMsg = trailMsgs.find((m) => m.type === 'status');
                const topoCount = statusMsg?.topologiesCount || response?.candidates?.length || 3;
                const trailRps = statusMsg?.qps || activeWorkload?.qps || 500;

                return messages.map((msg, idx) => {
                  const isLastAssistant =
                    msg.sender === 'assistant' &&
                    !messages.slice(idx + 1).some((m) => m.sender === 'assistant' && m.type !== 'status');

                  if (trailIds.has(msg.id)) {
                    return null;
                  }

                  const renderMsg = (m) => (
                    <ChatMessage
                      key={m.id}
                      message={m}
                      isLastAssistant={isLastAssistant && m.id === msg.id}
                      audienceMode={audienceMode}
                      budgetUsd={activeWorkload?.budget_usd ?? null}
                      onSelectOption={(opt) => handleSendMessage(opt)}
                      onSelectFollowupOption={handleSelectFollowupOption}
                      onSubmitFollowupFreeText={handleSubmitFollowupFreeText}
                      onTriggerSuggestedAction={handleTriggerSuggestedAction}
                      onOpenAnalysis={() => goToResults()}
                      onRetry={(retryPrompt) => handleSendMessage(retryPrompt)}
                      onStreamComplete={handleStreamComplete}
                      onOpenStressTest={() => setIsStressModalOpen(true)}
                      onEditPrompt={handleEditPrompt}
                      onRerunPrompt={handleRerunPrompt}
                      onRegenerate={handleRegenerateResponse}
                      hideOpenBlueprint={embeddedInWorkbench}
                    />
                  );

                  if (msg.type === 'recommendation' && idx === recIndex && trailMsgs.length > 0) {
                    return (
                      <div key={msg.id} className="space-y-3">
                        {/* Single Quiet Expandable Pre-Answer Paper Trail Row */}
                        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setShowPaperTrail((v) => !v)}
                            className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0 truncate">
                              <Check className="w-3.5 h-3.5 text-[var(--tel-pass)] shrink-0" strokeWidth={1.75} />
                              <span className="truncate">
                                Simulated {topoCount} topologies
                                {clarCount > 0 ? ` · ${clarCount} clarification${clarCount > 1 ? 's' : ''}` : ''}
                                {` · ${trailRps} RPS`}
                              </span>
                            </span>
                            <span className="text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                              {showPaperTrail ? 'Hide trace ▴' : 'View trace ▾'}
                            </span>
                          </button>
                          {showPaperTrail && (
                            <div className="px-3.5 pb-3 pt-2 border-t border-[var(--border-subtle)] space-y-2 bg-[var(--bg-canvas)]">
                              {trailMsgs.map((tm) => renderMsg(tm))}
                            </div>
                          )}
                        </div>
                        {renderMsg(msg)}
                      </div>
                    );
                  }

                  return renderMsg(msg);
                });
              })()}
              <div ref={messagesEndRef} className="h-2" />
            </div>
          )}
        </div>

        {/* Docked Composer Bar */}
        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <ChatInput
            value={inputValue}
            onChange={setInputValue}
            onSubmit={() => handleSendMessage()}
            disabled={isProcessing}
            onSelectQuickPrompt={(p) => handleSendMessage(p)}
            onRecallLastPrompt={handleRecallLastPrompt}
            pinnedContext={pinnedContext}
            onClearPinnedContext={() => setPinnedContext(null)}
          />
        </div>
      </main>
    </div>
  );
}
