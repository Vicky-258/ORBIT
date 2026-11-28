import React, { useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  Send,
  Loader2,
  Check,
  ChevronRight,
  HelpCircle,
  Zap,
} from 'lucide-react';

export default function FollowupClarification({
  clarification,
  suggestedActions = [],
  selectedOptionId = null,
  isSubmitting = false,
  onSelectOption,
  onSubmitFreeText,
  onTriggerSuggestedAction,
}) {
  const [customText, setCustomText] = useState('');
  const [showFreeTextInput, setShowFreeTextInput] = useState(false);

  if (!clarification && (!suggestedActions || suggestedActions.length === 0)) {
    return null;
  }

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    if (!customText.trim() || isSubmitting) return;
    onSubmitFreeText(customText.trim());
    setCustomText('');
    setShowFreeTextInput(false);
  };

  return (
    <div className="space-y-4 font-sans max-w-2xl">
      {/* ── Clarification Card ── */}
      {clarification && (
        <div className="rounded-3xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-container-mid)] shadow-xl">
          {/* Card Header Strip */}
          <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-[var(--accent-highlight)] flex items-center justify-center">
                <Sparkles className="w-3 h-3 text-[var(--accent-primary)]" />
              </div>
              <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                Architectural Clarification
              </span>
            </div>
            <span
              className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border ${
                clarification.is_required
                  ? 'bg-[var(--status-warning)]/10 text-[var(--status-warning)] border-[var(--status-warning)]/20'
                  : 'bg-[var(--surface-container-high)] text-[var(--text-tertiary)] border-[var(--border-subtle)]'
              }`}
            >
              {clarification.is_required ? 'Required Specification' : 'Optional Refinement'}
            </span>
          </div>

          {/* Question Body */}
          <div className="px-5 pt-4 pb-2 space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
              {clarification.question}
            </h3>
            {clarification.description && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {clarification.description}
              </p>
            )}
          </div>

          {/* Options List */}
          <div className="px-5 pb-4 pt-2 space-y-2">
            {clarification.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const isRecommended = option.is_recommended || option.id === clarification.recommendation_id;

              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={isSubmitting || !!selectedOptionId}
                  onClick={() => !selectedOptionId && onSelectOption(clarification.requirement_id, option.id)}
                  className={`w-full text-left rounded-2xl border transition-all duration-200 group relative overflow-hidden ${
                    isSelected
                      ? 'bg-[var(--accent-highlight)] border-[var(--border-focus)] ring-2 ring-[var(--accent-glow)]'
                      : selectedOptionId
                      ? 'bg-[var(--surface-container-low)] border-[var(--border-subtle)] opacity-40 cursor-not-allowed'
                      : 'bg-[var(--surface-container-low)] border-[var(--border-subtle)] hover:border-[var(--border-muted)] hover:bg-[var(--surface-container-high)]/60 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3.5 px-4 py-3">
                    {/* Spherical Satellite Radio Bead */}
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-all ${
                        isSelected
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-glow)]'
                          : 'border-[var(--border-muted)] group-hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 text-[var(--text-on-accent)] stroke-[3]" />}
                    </div>

                    <div className="flex-1 space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-semibold ${isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'}`}>
                          {option.label}
                        </span>
                        {isRecommended && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[var(--status-active)]/10 text-[var(--status-active)] border border-[var(--status-active)]/20">
                            <Sparkles className="w-2.5 h-2.5" />
                            Recommended
                          </span>
                        )}
                      </div>

                      {option.description && (
                        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                          {option.description}
                        </p>
                      )}

                      {option.architectural_impact && (
                        <div className="text-[10px] text-[var(--accent-secondary)] font-mono flex items-center gap-1 pt-0.5">
                          <span className="text-[var(--text-tertiary)]">Impact:</span>
                          <span>{option.architectural_impact}</span>
                        </div>
                      )}
                    </div>

                    {/* Submitting Spinner */}
                    {isSelected && isSubmitting && (
                      <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Free-Text Specification Alternative Toggle */}
          {clarification.allow_free_text && !selectedOptionId && (
            <div className="px-5 pb-4 border-t border-[var(--border-subtle)] pt-3">
              {!showFreeTextInput ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowFreeTextInput(true)}
                  className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors cursor-pointer flex items-center gap-1.5 font-mono"
                >
                  <ChevronRight className="w-3 h-3" />
                  Or enter custom technical specification...
                </button>
              ) : (
                <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="e.g. 1,200 RPS peak, 15ms SLA, dual-region active-active replicas..."
                    disabled={isSubmitting}
                    autoFocus
                    className="flex-1 bg-[var(--surface-container-high)] border border-[var(--border-subtle)] rounded-full px-4 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--border-focus)] transition-all font-mono"
                  />
                  <button
                    type="submit"
                    disabled={!customText.trim() || isSubmitting}
                    className="h-8 px-4 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-40"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Send className="w-3 h-3" />
                        <span>Submit</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Suggested Next Investigations ── */}
      {suggestedActions && suggestedActions.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-1.5 px-1">
            <Zap className="w-3 h-3 text-[var(--status-warning)]" />
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Suggested Next Investigations
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestedActions.map((action) => (
              <button
                key={action.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => onTriggerSuggestedAction && onTriggerSuggestedAction(action)}
                className="px-4 py-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-container-mid)] hover:border-[var(--border-muted)] hover:bg-[var(--surface-container-high)] transition-all text-left flex items-center justify-between gap-2.5 group cursor-pointer shadow-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] truncate transition-colors">
                    {action.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-1">
                    {action.description}
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
