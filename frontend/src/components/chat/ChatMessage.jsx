import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  ExternalLink,
  AlertTriangle,
  RotateCcw,
  TrendingUp,
  Clock,
  DollarSign,
  Award,
  HelpCircle,
  MessageSquare,
  Sparkles,
  Activity,
  Copy,
  Check,
  Pencil,
  RotateCw,
  X,
  Pin,
  Wrench,
} from 'lucide-react';
import AgentStatusIndicator from './AgentStatusIndicator';
import FollowupClarification from './FollowupClarification';
import OrbitLogo from '../shared/OrbitLogo';
import MarkdownRenderer, { TypewriterMarkdown } from './MarkdownRenderer';

export default function ChatMessage({
  message,
  onSelectOption,
  onSelectFollowupOption,
  onSubmitFollowupFreeText,
  onTriggerSuggestedAction,
  onOpenAnalysis,
  onRetry,
  onStreamComplete,
  onOpenStressTest,
  onEditPrompt,
  onRerunPrompt,
  onRegenerate,
  hideOpenBlueprint = false,
  isLastAssistant = true,
  audienceMode = 'engineer',
  budgetUsd = null,
}) {
  const isUser = message.sender === 'user';
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showFullResponse, setShowFullResponse] = useState(false);
  const [editText, setEditText] = useState(message.content || '');
  const editTextareaRef = useRef(null);
  const shouldCollapseResponse =
    message.type !== 'error' &&
    !message.isTyping &&
    !message.isStreaming &&
    (message.content?.length > 1400 || (message.content?.match(/\n/g)?.length || 0) > 18);

  // Auto-focus and auto-resize textarea when editing opens
  useEffect(() => {
    if (isEditing && editTextareaRef.current) {
      const el = editTextareaRef.current;
      el.style.height = 'auto';
      el.style.height = `${Math.min(Math.max(el.scrollHeight, 60), 220)}px`;
      el.focus();
    }
  }, [isEditing, editText]);

  const handleCopy = async (textToCopy) => {
    if (!textToCopy) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  };

  const handleSaveEdit = () => {
    const trimmed = editText.trim();
    if (trimmed && onEditPrompt) {
      onEditPrompt(message.id, trimmed);
    }
    setIsEditing(false);
  };

  // 1. Status Type: Multi-phase ambient telemetry track (flush with vertical spine)
  if (message.type === 'status') {
    return (
      <div className="w-full py-1">
        <AgentStatusIndicator
          currentStepIndex={message.statusStepIndex ?? 0}
          isComplete={message.statusComplete ?? false}
          qps={message.qps || 500}
          topologiesCount={message.topologiesCount || 3}
          winnerName={message.winnerName}
          onOpenAnalysis={onOpenAnalysis}
        />
      </div>
    );
  }

  // 2. Question / Clarification Type: Aligned directly to vertical spine (no left gutter)
  if (message.type === 'question') {
    return (
      <div className="group w-full py-2 space-y-2.5 font-sans">
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)]">
          <OrbitLogo size={14} className="w-3.5 h-3.5 shrink-0" />
          <span>ORBIT Systems Architect</span>
        </div>
        {message.content && (
          <p className="text-sm text-[var(--text-secondary)] leading-[22px] font-normal">
            {message.content}
          </p>
        )}
        <FollowupClarification
          clarification={message.clarificationPayload}
          suggestedActions={message.suggestedActions || []}
          selectedOptionId={message.selectedOptionId}
          isSubmitting={message.isSubmitting}
          showProbes={isLastAssistant}
          onSelectOption={(qId, optId) =>
            onSelectFollowupOption && onSelectFollowupOption(message.id, qId, optId)
          }
          onSubmitFreeText={(txt) =>
            onSubmitFollowupFreeText &&
            onSubmitFollowupFreeText(message.id, message.clarificationPayload?.requirement_id, txt)
          }
          onTriggerSuggestedAction={(act) =>
            onTriggerSuggestedAction && onTriggerSuggestedAction(act)
          }
        />
      </div>
    );
  }

  // 3. Recommendation Type: Unified single assistant turn (card + rationale + follow-up probes)
  if (message.type === 'recommendation' && message.recommendationData) {
    const { winningName, summary, metrics } = message.recommendationData;
    const rationaleContent = message.explanation || '';
    return (
      <div className="group w-full py-2 space-y-3 font-sans">
        {/* Single Inline Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)]">
            <OrbitLogo size={14} className="w-3.5 h-3.5 shrink-0" />
            <span>ORBIT Systems Architect</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-mono text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity">
            {message.source && (
              <span className="whitespace-nowrap">
                {message.source === 'llm' || message.source === 'LLM'
                  ? `Model: ${message.providerMeta?.model || 'LLM'}`
                  : 'Deterministic Fallback'}
              </span>
            )}
            <span>
              {message.timestamp
                ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : ''}
            </span>
          </div>
        </div>

        {/* Summary Card (Locked to exact vertical spine, no pl-10 gutter) */}
        <div className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--tel-pass)] mb-1 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--tel-pass)] shrink-0" aria-hidden="true" />
                <span>Recommended Architecture</span>
              </div>
              <h3 className="text-[15px] sm:text-base font-medium tracking-[-0.015em] text-[var(--text-primary)] leading-snug">
                {winningName}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                const text = [
                  `# Recommended Architecture: ${winningName}`,
                  `p95 Latency: ${metrics?.p95_latency_ms || 9.7} ms`,
                  `Throughput: ${metrics?.throughput_achieved_rps || 150} RPS`,
                  `Estimated Monthly Cost: $${metrics?.estimated_monthly_cost_usd || 133}`,
                  '',
                  rationaleContent || summary,
                ].join('\n');
                handleCopy(text);
              }}
              className="btn-orbital-secondary h-7 px-2.5 text-[11px] flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
              title="Copy architecture summary as Markdown"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-[var(--tel-pass)]" strokeWidth={1.5} />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" strokeWidth={1.5} />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          {metrics && (() => {
            const isBuilder = audienceMode === 'builder';
            const p95Num = Number(metrics.p95_latency_ms ?? 0);
            const rpsNum = Math.round(Number(metrics.throughput_achieved_rps ?? 0));
            const costNum = Math.round(Number(metrics.estimated_monthly_cost_usd ?? 0));
            const speedLabel = p95Num <= 15 ? 'Instant' : p95Num <= 50 ? 'Fast' : 'Moderate';
            const estDailyUsersK = Math.max(1, Math.round((rpsNum * 100) / 1000));
            const budgetDelta = budgetUsd != null ? Math.round(Number(budgetUsd) - costNum) : null;

            if (isBuilder) {
              return (
                <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                      Speed
                    </div>
                    <div className="text-lg sm:text-[22px] font-semibold text-[var(--tel-pass)] whitespace-nowrap">
                      {speedLabel}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                      {p95Num.toFixed(1)} ms p95
                    </div>
                  </div>
                  <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                      Capacity
                    </div>
                    <div className="text-lg sm:text-[22px] font-semibold text-[var(--text-focal)] whitespace-nowrap">
                      ~{estDailyUsersK}k<span className="text-xs font-normal text-[var(--text-muted)] ml-1">users/day</span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                      {rpsNum} RPS
                    </div>
                  </div>
                  <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                      Est. Cost
                    </div>
                    <div className="text-lg sm:text-[22px] font-semibold text-[var(--text-focal)] whitespace-nowrap">
                      ${costNum}<span className="text-xs font-mono font-normal text-[var(--text-muted)] ml-1">/mo</span>
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums whitespace-nowrap ${
                        budgetDelta == null
                          ? 'text-[var(--text-muted)]'
                          : budgetDelta >= 0
                          ? 'text-[var(--tel-pass)]'
                          : 'text-[var(--tel-fail)]'
                      }`}
                    >
                      {budgetDelta == null
                        ? 'Estimated'
                        : budgetDelta >= 0
                        ? `$${budgetDelta} under budget`
                        : `$${Math.abs(budgetDelta)} over budget`}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                    p95 Latency
                  </div>
                  <div className="type-telemetry-kpi text-lg sm:text-[22px] text-[var(--tel-pass)] inline-flex items-baseline justify-center gap-1 whitespace-nowrap">
                    <span>{metrics.p95_latency_ms}</span>
                    <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">ms</span>
                  </div>
                </div>
                <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                    Throughput
                  </div>
                  <div className="type-telemetry-kpi text-lg sm:text-[22px] text-[var(--text-primary)] inline-flex items-baseline justify-center gap-1 whitespace-nowrap">
                    <span>{metrics.throughput_achieved_rps != null ? Math.round(metrics.throughput_achieved_rps) : '—'}</span>
                    <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">RPS</span>
                  </div>
                </div>
                <div className="px-2 sm:px-3 py-3 text-center space-y-0.5 min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] font-medium whitespace-nowrap">
                    Monthly Cost
                  </div>
                  <div className="type-telemetry-kpi text-lg sm:text-[22px] text-[var(--text-primary)] inline-flex items-baseline justify-center gap-1 whitespace-nowrap">
                    <span>${metrics.estimated_monthly_cost_usd}</span>
                    <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">/mo</span>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center gap-2 flex-col sm:flex-row">
            {message.action && !hideOpenBlueprint && (
              <button
                type="button"
                onClick={() => onOpenAnalysis && onOpenAnalysis(message.action)}
                className="btn-orbital-secondary flex-1 w-full h-8 px-4 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Open Blueprint</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}

            {onOpenStressTest && (
              <button
                type="button"
                onClick={onOpenStressTest}
                className="btn-orbital-secondary flex-1 w-full h-8 px-4 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                title="Simulate traffic spikes"
              >
                <Activity className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Test Traffic Spike</span>
              </button>
            )}
          </div>
        </div>

        {message.isExplaining && !rationaleContent ? (
          <div className="flex items-center gap-2 py-2 text-xs font-mono text-[var(--text-muted)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--tel-warn)] animate-pulse shrink-0" aria-hidden="true" />
            <span>Synthesizing explanation for your workload...</span>
          </div>
        ) : rationaleContent ? (
          <div className="text-sm text-[var(--text-secondary)]">
            <MarkdownRenderer content={rationaleContent} isUser={false} />
          </div>
        ) : null}

        {isLastAssistant && message.suggestedQueries && message.suggestedQueries.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-[0.08em] block font-medium">
              Follow-up probes
            </span>
            <div className="flex flex-wrap gap-1.5">
              {message.suggestedQueries.map((query, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectOption && onSelectOption(query)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-xs font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer text-left"
                >
                  <MessageSquare className="w-3 h-3 text-[var(--text-muted)] shrink-0" strokeWidth={1.5} />
                  <span>{query}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // 4. Default / Consultation Message
  const isError = message.type === 'error';
  const roleLabel = isUser
    ? 'Architect (You)'
    : message.roleLabel || 'ORBIT Systems Architect';

  // ---------------------------------------------------------------------------
  // USER MESSAGE (WITH HOVER ACTION BAR: COPY, EDIT, RE-RUN)
  // ---------------------------------------------------------------------------
  if (isUser) {
    return (
      <div className="group w-full py-1.5 flex gap-3 font-sans justify-end">
        <div className="flex flex-col gap-1.5 max-w-[88%] sm:max-w-[78%] items-end">
          {/* Header Row: Action Bar + Role Label */}
          <div className="flex items-center justify-between gap-3 w-full px-1">
            {/* Action Bar (Visible on hover or when editing/copied) */}
            <div className={`flex items-center gap-1 transition-opacity ${
              isEditing || copied ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}>
              {/* Copy Prompt Button */}
              <button
                type="button"
                onClick={() => handleCopy(message.content)}
                title={copied ? 'Copied to clipboard!' : 'Copy prompt'}
                className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer flex items-center gap-1 text-[10px] font-mono"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--status-active)]" />
                    <span className="text-[var(--status-active)] font-medium">Copied</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Edit Prompt Button */}
              {onEditPrompt && !isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(true);
                    setEditText(message.content);
                  }}
                  title="Edit prompt"
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Re-run Prompt Button */}
              {onRerunPrompt && !isEditing && (
                <button
                  type="button"
                  onClick={() => onRerunPrompt(message.id, message.content)}
                  title="Re-run simulation with this prompt"
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <span className="hidden" />
          </div>

          {/* Pinned Architecture Context Chip (if attached to user prompt) */}
          {message.pinnedContext && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--accent-tint)] border border-[var(--signal-emerald)]/30 text-[11px] font-mono text-[var(--signal-emerald)] max-w-full">
              <Pin className="w-3 h-3 shrink-0" />
              <span className="truncate font-semibold">{message.pinnedContext.title}</span>
              {message.pinnedContext.subtitle && (
                <span className="text-[10px] text-[var(--secondary-ink)] hidden sm:inline shrink-0">
                  · {message.pinnedContext.subtitle}
                </span>
              )}
            </div>
          )}

          {/* Message Bubble or Inline Editor */}
          {isEditing ? (
            <div className="w-full rounded-md p-3.5 bg-[var(--elevated-folio)] border border-[var(--signal-emerald)] space-y-2.5 animate-fadeIn">
              <textarea
                ref={editTextareaRef}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                    e.preventDefault();
                    handleSaveEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setIsEditing(false);
                  }
                }}
                rows={2}
                className="w-full bg-[var(--subtle-recess)] text-[var(--primary-ink)] text-xs sm:text-sm p-3 rounded border border-[var(--hairline-border)] focus:border-[var(--signal-emerald)] outline-none resize-none leading-relaxed font-sans"
                placeholder="Edit your prompt..."
              />
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-[var(--secondary-ink)]">
                  Esc to cancel · Return to submit
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="btn-orbital-secondary px-3 py-1 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    disabled={!editText.trim()}
                    className="btn-orbital-primary px-3.5 py-1 text-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save &amp; Submit
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="w-fit max-w-full rounded-lg px-4 py-2.5 bg-[var(--bg-elevated)] font-normal transition-colors text-sm leading-[22px] text-[var(--text-primary)] text-left break-words"
            >
              <MarkdownRenderer content={message.content} isUser={true} />
            </div>
          )}

          {/* Timestamp (hover-only) */}
          <span className="text-[11px] font-mono text-[var(--text-muted)] px-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {message.timestamp
              ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : ''}
          </span>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // ASSISTANT MESSAGE (Inline Emblem on Header Row, Zero Left Gutter)
  // ---------------------------------------------------------------------------
  return (
    <div className="group w-full py-2 flex flex-col gap-1.5 font-sans">
      <div className="flex flex-col gap-1.5 w-full">
        {/* Header Row: Inline ORBIT Emblem + Role Label + Hover Timestamp + Action Bar */}
        <div className="flex items-center justify-between gap-3 w-full">
          <span className="text-[11px] font-mono text-[var(--text-secondary)] flex items-center gap-1.5">
            {isError ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--tel-fail)] shrink-0" strokeWidth={1.5} />
            ) : (
              <OrbitLogo size={14} className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{roleLabel}</span>
            {message.timestamp && (
              <span className="text-[11px] font-mono text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity ml-1">
                {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </span>

          {/* Assistant Action Pills (Copy Response, Regenerate) */}
          {!message.isTyping && !isError && (
            <div className={`flex items-center gap-1 transition-opacity ${
              copied ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
            }`}>
              <button
                type="button"
                onClick={() => handleCopy(message.content)}
                title={copied ? 'Copied response!' : 'Copy response'}
                className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer flex items-center gap-1 text-[10px] font-mono"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--status-active)]" />
                    <span className="text-[var(--status-active)] font-medium">Copied</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  onClick={() => onRegenerate(message.id)}
                  title="Regenerate answer"
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Message Content (Borderless Editorial Layout) */}
        <div
          className={`py-1 transition-colors ${
            isError
              ? 'px-3.5 py-2.5 rounded-md bg-[var(--status-danger)]/10 text-[var(--status-danger)] border border-[var(--status-danger)]/25'
              : 'text-[var(--text-primary)]'
          }`}
        >
          {message.isTyping ? (
            <div className="flex items-center gap-2 py-1 text-xs text-[var(--secondary-ink)]">
              <span className="inline-block w-1.5 h-1.5 rounded-[2px] bg-[var(--signal-emerald)]" />
              <span>{message.content || 'Analyzing architectural trade-offs...'}</span>
            </div>
          ) : (
            <div>
              {/* Quiet verification summary strip when live simulation updated */}
              {message.updatedSimulation && (
                <div className="mb-3 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 text-[11px] font-mono text-[var(--text-secondary)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--tel-pass)] shrink-0" aria-hidden="true" />
                    <span className="text-[var(--text-primary)] font-medium truncate">
                      {message.updatedSimulation.swapped_component || 'Updated'}
                    </span>
                    {message.updatedSimulation.p95_latency_ms != null && (
                      <span className="text-[var(--text-muted)] whitespace-nowrap shrink-0">
                        p95 {message.updatedSimulation.p95_latency_ms}ms
                      </span>
                    )}
                  </div>
                  {onOpenAnalysis && !message.isStreaming && (
                    <button
                      type="button"
                      onClick={() => onOpenAnalysis({ view: 'results' })}
                      className="btn-orbital-secondary h-7 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <span>Results</span>
                      <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              )}

              {/* Formatted Markdown with progressive streaming typewriter */}
              {message.isStreaming ? (
                <TypewriterMarkdown
                  content={message.content}
                  isStreaming={true}
                  onComplete={() => onStreamComplete && onStreamComplete(message.id)}
                  isUser={false}
                />
              ) : (
                <>
                  <div className={`relative ${shouldCollapseResponse && !showFullResponse ? 'max-h-[27rem] overflow-hidden' : ''}`}>
                    <MarkdownRenderer content={message.content} isUser={false} />
                    {shouldCollapseResponse && !showFullResponse && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--bg-surface)] to-transparent" />
                    )}
                  </div>
                  {shouldCollapseResponse && (
                    <button
                      type="button"
                      onClick={() => setShowFullResponse((visible) => !visible)}
                      className="mt-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showFullResponse ? 'Show shorter explanation' : 'Read full explanation'}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Interactive Suggested Doubts & Query Chips (final assistant message only) */}
          {isLastAssistant && message.suggestedQueries && message.suggestedQueries.length > 0 && !message.isTyping && !message.isStreaming && (
            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] space-y-2 animate-fadeIn">
              <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-[0.08em] block font-medium">
                Follow-up probes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {message.suggestedQueries.map((query, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onSelectOption && onSelectOption(query)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-xs font-normal text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer text-left"
                  >
                    <MessageSquare className="w-3 h-3 text-[var(--text-muted)] shrink-0" strokeWidth={1.5} />
                    <span>{query}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Legacy Options */}
          {!message.clarificationPayload && message.options?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.options.map((opt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectOption && onSelectOption(opt)}
                  className="px-3 py-1.5 rounded border border-[var(--hairline-border)] bg-[var(--subtle-recess)] hover:border-[var(--border-muted)] text-xs font-medium text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] transition-colors cursor-pointer"
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {/* Error Retry */}
          {isError && (
            <div className="mt-3 pt-2.5 border-t border-[var(--status-danger)]/20 flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--status-danger)]">Simulation interrupted. Retry?</span>
              {onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(message.retryPrompt)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--status-danger)] text-white font-semibold text-xs transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {/* Timestamp */}
        <span className="text-[10px] font-mono text-[var(--text-tertiary)] px-1">
          {message.timestamp
            ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : ''}
        </span>
      </div>
    </div>
  );
}
