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
}) {
  const isUser = message.sender === 'user';
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content || '');
  const editTextareaRef = useRef(null);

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

  // 1. Status Type: Multi-phase ambient telemetry track
  if (message.type === 'status') {
    return (
      <div className="w-full py-2 px-1">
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

  // 2. Question / Clarification Type: Full-width orbital decision card
  if (message.type === 'question') {
    return (
      <div className="w-full py-3 space-y-3 font-sans">
        {message.content && (
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
              <OrbitLogo size={18} className="w-4 h-4" />
            </div>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed pt-0.5 font-medium">
              {message.content}
            </p>
          </div>
        )}

        <div className="pl-10">
          <FollowupClarification
            clarification={message.clarificationPayload}
            suggestedActions={message.suggestedActions || []}
            selectedOptionId={message.selectedOptionId}
            isSubmitting={message.isSubmitting}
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
      </div>
    );
  }

  // 3. Recommendation Type: Full-width synthesized blueprint card
  if (message.type === 'recommendation' && message.recommendationData) {
    const { winningName, summary, metrics } = message.recommendationData;
    return (
      <div className="w-full py-3 space-y-3 font-sans">
        {message.content && (
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
              <OrbitLogo size={18} className="w-4 h-4" />
            </div>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed pt-0.5 font-medium">
              {message.content}
            </p>
          </div>
        )}

        <div className="pl-10 w-full max-w-3xl lg:max-w-4xl">
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-container-mid)] overflow-hidden shadow-sm">
            {/* Header with Copy Blueprint Button */}
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[var(--status-active)] mb-1 font-semibold">
                  <Award className="w-3.5 h-3.5" />
                  <span>Synthesized Optimal Architecture</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-tight">
                  {winningName}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = [
                      `# Recommended Architecture: ${winningName}`,
                      `p95 Latency: ${metrics?.p95_latency_ms || 9.7} ms`,
                      `Throughput: ${metrics?.throughput_achieved_rps || 150} RPS`,
                      `Estimated Monthly Cost: $${metrics?.estimated_monthly_cost_usd || 133}`,
                      '',
                      summary,
                    ].join('\n');
                    handleCopy(text);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-low)] border border-[var(--border-subtle)] hover:border-[var(--border-muted)] text-[10px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-xs active:scale-95"
                  title="Copy architecture summary as Markdown"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-[var(--status-active)]" />
                      <span className="text-[var(--status-active)]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <span className="text-[10px] font-mono px-3 py-1 rounded-full bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20 shrink-0 font-semibold">
                  OPTIMAL SLA
                </span>
              </div>
            </div>

            {/* Executive Summary */}
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)]/50">
              <p className="text-[14px] sm:text-[15px] text-[var(--text-secondary)] leading-relaxed font-sans">
                {summary}
              </p>
            </div>

            {/* Discrete-Event Simulation Metrics Grid */}
            {metrics && (
              <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] bg-[var(--surface-container-mid)]">
                <div className="px-4 py-3.5 text-center space-y-1">
                  <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
                    <Clock className="w-3 h-3 text-[var(--status-active)]" />
                    <span>p95 Latency</span>
                  </div>
                  <div className="font-mono font-bold text-lg sm:text-xl text-[var(--status-active)]">
                    {metrics.p95_latency_ms}
                    <span className="text-xs font-normal text-[var(--text-tertiary)] ml-0.5">ms</span>
                  </div>
                </div>
                <div className="px-4 py-3.5 text-center space-y-1">
                  <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
                    <TrendingUp className="w-3 h-3 text-[var(--accent-primary)]" />
                    <span>Throughput</span>
                  </div>
                  <div className="font-mono font-bold text-lg sm:text-xl text-[var(--text-primary)]">
                    {metrics.throughput_achieved_rps}
                    <span className="text-xs font-normal text-[var(--text-tertiary)] ml-0.5">RPS</span>
                  </div>
                </div>
                <div className="px-4 py-3.5 text-center space-y-1">
                  <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
                    <DollarSign className="w-3 h-3 text-[var(--status-compute)]" />
                    <span>Monthly Cost</span>
                  </div>
                  <div className="font-mono font-bold text-lg sm:text-xl text-[var(--text-primary)]">
                    ${metrics.estimated_monthly_cost_usd}
                  </div>
                </div>
              </div>
            )}

            {/* Primary Action Row: Blueprint + What-If Stress Tester */}
            <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-container-low)] flex items-center gap-2.5 flex-col sm:flex-row">
              {message.action && (
                <button
                  type="button"
                  onClick={() => onOpenAnalysis && onOpenAnalysis(message.action)}
                  className="btn-orbital-primary flex-1 w-full h-9 px-4 text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>View Blueprint</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}

              {onOpenStressTest && (
                <button
                  type="button"
                  onClick={onOpenStressTest}
                  className="btn-orbital-secondary flex-1 w-full h-9 px-4 text-xs flex items-center justify-center gap-2 cursor-pointer"
                  title="Simulate traffic spikes"
                >
                  <Activity className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Test Traffic Spike</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <span className="text-[10px] font-mono text-[var(--text-tertiary)] pl-10 block">
          {message.timestamp
            ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : ''}
        </span>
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
                className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer active:scale-95 flex items-center gap-1 text-[10px] font-mono"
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
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer active:scale-95"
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
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer active:scale-95"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <span className="text-[10px] font-mono text-[var(--text-tertiary)]">
              {roleLabel}
            </span>
          </div>

          {/* Pinned Architecture Context Chip (if attached to user prompt) */}
          {message.pinnedContext && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-highlight)] border border-[var(--border-focus)]/30 text-[11px] font-mono text-[var(--accent-primary)] max-w-full">
              <Pin className="w-3 h-3 shrink-0" />
              <span className="truncate font-semibold">{message.pinnedContext.title}</span>
              {message.pinnedContext.subtitle && (
                <span className="text-[10px] text-[var(--text-secondary)] hidden sm:inline shrink-0">
                  · {message.pinnedContext.subtitle}
                </span>
              )}
            </div>
          )}

          {/* Message Bubble or Inline Editor */}
          {isEditing ? (
            <div className="w-full rounded-2xl p-3.5 bg-[var(--surface-container-mid)] border border-[var(--border-focus)] shadow-lg space-y-2.5 animate-fadeIn">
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
                className="w-full bg-[var(--surface-container-low)] text-[var(--text-primary)] text-xs sm:text-sm p-3 rounded-xl border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] outline-none resize-none leading-relaxed font-sans"
                placeholder="Edit your prompt..."
              />
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-[var(--text-tertiary)]">
                  Esc to cancel · Return to submit
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1 rounded-full border border-[var(--border-subtle)] hover:bg-[var(--surface-container-high)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    disabled={!editText.trim()}
                    className="px-3.5 py-1 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] font-semibold text-xs transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save &amp; Submit
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="w-fit max-w-full rounded-3xl px-5 py-3 sm:px-6 sm:py-3.5 shadow-xs bg-[var(--surface-container-high)] border border-[var(--border-muted)] hover:border-[var(--accent-primary)]/40 font-normal rounded-tr-xs transition-all selection:bg-[var(--accent-highlight)] text-[15px] sm:text-base leading-relaxed text-[var(--text-primary)] text-left break-words"
            >
              <MarkdownRenderer content={message.content} isUser={true} />
            </div>
          )}

          {/* Timestamp */}
          <span className="text-[10px] font-mono text-[var(--text-tertiary)] px-1">
            {message.timestamp
              ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : ''}
          </span>
        </div>

        {/* User Avatar Bead */}
        <div className="w-7 h-7 rounded-full bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
          <User className="w-3.5 h-3.5" />
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // ASSISTANT MESSAGE (WITH HOVER ACTION BAR: COPY RESPONSE, REGENERATE)
  // ---------------------------------------------------------------------------
  return (
    <div className="group w-full py-2 flex gap-3 font-sans justify-start">
      {/* Bot Avatar */}
      <div
        className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 mt-0.5 shadow-sm ${
          isError
            ? 'bg-[var(--status-danger)]/10 border-[var(--status-danger)]/30 text-[var(--status-danger)]'
            : 'bg-[var(--surface-container-high)] border-[var(--border-subtle)] text-[var(--accent-primary)]'
        }`}
      >
        {isError ? <AlertTriangle className="w-3.5 h-3.5" /> : <OrbitLogo size={18} className="w-4 h-4" />}
      </div>

      <div className="flex flex-col gap-1.5 max-w-[96%] sm:max-w-[92%] items-start">
        {/* Header Row: Role Label + Assistant Action Bar */}
        <div className="flex items-center justify-between gap-3 w-full px-1">
          <span className="text-[10px] font-mono text-[var(--text-tertiary)] flex items-center gap-1.5">
            <span>{roleLabel}</span>
            {!isError && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-active)]" />
            )}
          </span>

          {/* Assistant Action Pills (Copy Response, Regenerate) */}
          {!message.isTyping && !isError && (
            <div className={`flex items-center gap-1 transition-opacity ${
              copied ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}>
              <button
                type="button"
                onClick={() => handleCopy(message.content)}
                title={copied ? 'Copied response!' : 'Copy response'}
                className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer active:scale-95 flex items-center gap-1 text-[10px] font-mono"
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
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-all cursor-pointer active:scale-95"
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
            <div className="flex items-center gap-2 py-1 text-xs text-[var(--text-secondary)]">
              <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-pulse" />
              <span>{message.content || 'Analyzing architectural trade-offs...'}</span>
            </div>
          ) : (
            <div>
              {/* Agentic Tool Execution Traces (if any tools ran during this consultation) */}
              {message.toolTraces && message.toolTraces.length > 0 && (
                <div className="mb-3.5 p-3 rounded-2xl bg-[var(--surface-container-low)] border border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] font-semibold">
                      <Wrench className="w-3 h-3 text-[var(--accent-primary)]" />
                      <span>Agent Actions ({message.toolTraces.length})</span>
                    </div>
                    {message.updatedSimulation && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--status-active)]/15 text-[var(--status-active)] text-[10px] font-medium">
                        Live Blueprint Updated
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {message.toolTraces.map((trace, idx) => {
                      const isUnavailable = trace.status === 'unavailable';
                      const isSynthetic = trace.status === 'fallback_synthetic';
                      return (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 text-[11px] font-mono px-2.5 py-1.5 rounded-xl bg-[var(--surface-container-mid)] border border-[var(--border-subtle)]"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--text-primary)]">{trace.tool}</span>
                            <span className="text-[var(--text-secondary)] ml-2 font-sans text-xs">{trace.summary}</span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] shrink-0 font-semibold ${
                              isUnavailable
                                ? 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                                : isSynthetic
                                ? 'bg-[var(--accent-highlight)] text-[var(--accent-primary)]'
                                : 'bg-[var(--status-active)]/15 text-[var(--status-active)]'
                            }`}
                          >
                            {isUnavailable ? 'Unavailable' : isSynthetic ? 'Synthetic' : 'Verified'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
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
                <MarkdownRenderer content={message.content} isUser={false} />
              )}

              {/* Optional Quick Workspace Link when agent ran a live simulation */}
              {message.updatedSimulation && onOpenAnalysis && !message.isStreaming && (
                <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => onOpenAnalysis({ view: 'results' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent-highlight)] hover:bg-[var(--accent-primary)] text-[var(--accent-primary)] hover:text-[var(--text-on-accent)] border border-[var(--border-focus)]/30 text-xs font-semibold transition-all cursor-pointer active:scale-95"
                  >
                    <span>Open Blueprint Workspace</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Interactive Suggested Doubts & Query Pills */}
          {message.suggestedQueries && message.suggestedQueries.length > 0 && !message.isTyping && !message.isStreaming && (
            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] space-y-2 animate-fadeIn">
              <span className="text-[10px] font-mono text-[var(--text-tertiary)] uppercase tracking-wider block font-semibold">
                Explore doubts &amp; trade-offs:
              </span>
              <div className="flex flex-wrap gap-2">
                {message.suggestedQueries.map((query, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onSelectOption && onSelectOption(query)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-low)] hover:border-[var(--accent-primary)] hover:bg-[var(--surface-container-high)] text-xs sm:text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer text-left shadow-2xs active:scale-95"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                    <span>{query}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Legacy Pill Options */}
          {!message.clarificationPayload && message.options?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.options.map((opt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectOption && onSelectOption(opt)}
                  className="px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-high)] hover:border-[var(--border-muted)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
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
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--status-danger)] text-white font-semibold text-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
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
