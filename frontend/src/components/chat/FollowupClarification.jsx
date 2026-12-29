import React, { useState } from 'react';
import {
  ArrowRight,
  Send,
  Loader2,
  ChevronRight,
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
  const [exploreOpen, setExploreOpen] = useState(false);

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
    <div className="space-y-3 font-sans w-full">
      {/* ── Compact 2×2 Clarification Card ── */}
      {clarification && (
        <div className="rounded-lg overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {/* Header Strip */}
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--border-subtle)]">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Architectural Clarification
            </span>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded-[4px] border whitespace-nowrap ${
                clarification.is_required
                  ? 'bg-[var(--tel-warn-bg)] text-[var(--tel-warn)] border-[var(--tel-warn)]/25'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-default)]'
              }`}
            >
              {clarification.is_required ? 'Required' : 'Optional'}
            </span>
          </div>

          {/* Question Body */}
          <div className="px-4 pt-3 pb-2 space-y-1">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-snug tracking-[-0.015em]">
              {clarification.question}
            </h3>
            {clarification.description && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {clarification.description}
              </p>
            )}
          </div>

          {/* 2×2 Selectable Tile Grid (No Checkboxes, No Sparkles, No Neon Impact) */}
          <div className="px-4 pb-3 pt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {clarification.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              const isRecommended = option.is_recommended || option.id === clarification.recommendation_id;

              // Split optional trailing price range e.g. "Balanced (~$250–$300/mo)" for cleaner top row
              const priceMatch = option.label.match(/\((~?\$[^)]+)\)\s*$/);
              const titleText = priceMatch ? option.label.replace(priceMatch[0], '').trim() : option.label;
              const priceText = priceMatch ? priceMatch[1] : null;

              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={isSubmitting || !!selectedOptionId}
                  onClick={() => !selectedOptionId && onSelectOption(clarification.requirement_id, option.id)}
                  className={`text-left rounded-[6px] border px-3.5 py-2.5 transition-colors duration-150 flex flex-col gap-1 ${
                    isSelected
                      ? 'bg-[var(--bg-active)] border-[var(--border-strong)]'
                      : selectedOptionId
                      ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] opacity-45 cursor-not-allowed'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-active)] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                      <span className="text-xs font-semibold text-[var(--text-primary)] leading-tight">
                        {titleText}
                      </span>
                      {priceText && (
                        <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                          {priceText}
                        </span>
                      )}
                    </div>
                    {isSelected && isSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 text-[var(--text-secondary)] animate-spin shrink-0 mt-0.5" />
                    ) : isRecommended ? (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[4px] border border-[var(--border-default)] text-[var(--text-secondary)] bg-[var(--bg-surface)] whitespace-nowrap shrink-0">
                        Recommended
                      </span>
                    ) : null}
                  </div>

                  {option.description && (
                    <p className="text-xs text-[var(--text-muted)] leading-snug line-clamp-2">
                      {option.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Free-Text Specification Alternative */}
          {clarification.allow_free_text && !selectedOptionId && (
            <div className="px-4 pb-3 border-t border-[var(--border-subtle)] pt-2.5">
              {!showFreeTextInput ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowFreeTextInput(true)}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer flex items-center gap-1 font-mono"
                >
                  <ChevronRight className="w-3 h-3" strokeWidth={1.5} />
                  Enter custom specification...
                </button>
              ) : (
                <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
                  <input
                    id="orbit-custom-clarification"
                    name="custom_clarification"
                    type="text"
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="e.g. 1,200 RPS peak, 15ms SLA, dual-region replicas..."
                    disabled={isSubmitting}
                    autoFocus
                    className="flex-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[6px] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors font-mono"
                  />
                  <button
                    type="submit"
                    disabled={!customText.trim() || isSubmitting}
                    className="btn-orbital-primary h-8 px-3 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Send className="w-3 h-3" strokeWidth={1.5} />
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

      {/* ── Suggested Next Investigations (Collapsed when required clarification is active) ── */}
      {suggestedActions && suggestedActions.length > 0 && (() => {
        const isRequiredActive = Boolean(clarification?.is_required && !selectedOptionId);
        const showList = !isRequiredActive || exploreOpen;

        return (
          <div className="space-y-2 pt-0.5">
            {isRequiredActive ? (
              <button
                type="button"
                onClick={() => setExploreOpen((prev) => !prev)}
                aria-expanded={exploreOpen}
                className="flex items-center gap-1 px-0.5 text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <ChevronRight className={`w-3 h-3 transition-transform ${exploreOpen ? 'rotate-90' : ''}`} strokeWidth={1.5} />
                <span>Explore further ({suggestedActions.length})</span>
              </button>
            ) : (
              <span className="text-[10px] font-mono font-medium uppercase tracking-[0.08em] text-[var(--text-muted)] px-0.5 block">
                Next probes
              </span>
            )}

            {showList && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {suggestedActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onTriggerSuggestedAction && onTriggerSuggestedAction(action)}
                    className="px-3.5 py-2.5 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-active)] transition-colors text-left flex items-center justify-between gap-2 group cursor-pointer"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {action.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] leading-snug line-clamp-1">
                        {action.description}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" strokeWidth={1.5} />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
