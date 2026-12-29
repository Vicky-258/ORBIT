import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowUp,
  Loader2,
  Zap,
  TrendingUp,
  Layers,
  Server,
  Sparkles,
  Copy,
  Check,
  X,
  Pin,
} from 'lucide-react';

const COMPOSER_QUICK_CHIPS = [
  { id: 'caching', label: 'In-Memory Caching', icon: Zap, prompt: 'Evaluate how adding a Redis cache tier impacts database connection saturation and p95 queue wait times.' },
  { id: 'stress', label: '3x Peak Load', icon: TrendingUp, prompt: 'Stress-test the architecture candidate up to 3x peak offered load and identify the primary saturation bottleneck.' },
  { id: 'queue', label: 'Async Queue Buffering', icon: Layers, prompt: 'Model an asynchronous message queue buffer to absorb peak write bursts and simulate worker queue depths in SimPy.' },
  { id: 'direct-db', label: 'Direct DB vs. Cache', icon: Server, prompt: 'Compare direct PostgreSQL connection pooling against Redis read caching under 60% write contention.' },
];

export default function ChatInput({
  value,
  onChange,
  onSubmit,
  disabled = false,
  placeholder = "Describe your system, load, or ask a trade-off question...",
  onSelectQuickPrompt = null,
  onRecallLastPrompt = null,
  pinnedContext = null,
  onClearPinnedContext = null,
}) {
  const textareaRef = useRef(null);
  const [copied, setCopied] = useState(false);

  // Auto-focus composer when an architecture context is pinned from the workspace
  useEffect(() => {
    if (pinnedContext && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [pinnedContext]);

  // Auto-resize textarea height cleanly up to 180px then scroll internally
  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      const scrollH = el.scrollHeight;
      const nextH = Math.min(Math.max(scrollH, 24), 180);
      el.style.height = `${nextH}px`;
      el.style.overflowY = scrollH > 180 ? 'auto' : 'hidden';
    }
  }, [value]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSubmit();
      }
    } else if (e.key === 'ArrowUp' && (!value || value.trim().length === 0) && onRecallLastPrompt) {
      e.preventDefault();
      onRecallLastPrompt();
    } else if (e.key === 'Escape' && value) {
      e.preventDefault();
      onChange('');
    }
  };

  const handleCopyInput = async () => {
    if (!value) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn('Copy input failed', e);
    }
  };

  const hasText = Boolean(value && value.trim().length > 0);

  return (
    <div className="w-full max-w-[740px] mx-auto px-4 py-3 select-none">
      {/* Unified Input Container */}
      <div className="relative flex flex-col rounded-lg border border-[var(--hairline-border)] bg-[var(--elevated-folio)] focus-within:border-[var(--border-muted)] transition-colors duration-150 overflow-visible">

        {/* Pinned Architecture Context Banner */}
        {pinnedContext && (
          <div className="px-4 py-2.5 bg-[var(--accent-tint)] border-b border-[var(--hairline-border)] rounded-t-lg flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded bg-[var(--signal-emerald)]/15 text-[var(--signal-emerald)] flex items-center justify-center shrink-0">
                <Pin className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-[var(--signal-emerald)] shrink-0">
                  Pinned Context:
                </span>
                <span className="text-xs font-semibold text-[var(--primary-ink)] truncate">
                  {pinnedContext.title}
                </span>
                {pinnedContext.subtitle && (
                  <span className="text-[11px] font-mono text-[var(--secondary-ink)] hidden sm:inline whitespace-nowrap">
                    ({pinnedContext.subtitle})
                  </span>
                )}
              </div>
            </div>
            {onClearPinnedContext && (
              <button
                type="button"
                onClick={onClearPinnedContext}
                title="Unpin architecture context"
                className="p-1 rounded text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] hover:bg-[var(--subtle-recess)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Text Input Row */}
        <div className="px-5 pt-4 pb-2">
          <textarea
            id="orbit-chat-composer"
            name="chat_prompt"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={
              pinnedContext
                ? `Ask about ${pinnedContext.title}...`
                : placeholder
            }
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] resize-none outline-none overflow-hidden leading-[22px] scrollbar-thin scrollbar-thumb-[var(--border-default)] m-0 p-0 block font-sans"
            style={{ minHeight: '24px', maxHeight: '180px' }}
          />
        </div>

        {/* Bottom Dock Toolbar */}
        <div className="flex items-center justify-between px-3.5 py-2 border-t border-[var(--hairline-border)] bg-[var(--subtle-recess)] rounded-b-lg min-h-[38px] gap-2">
          {/* Left Helper Hint */}
          <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-tertiary)] whitespace-nowrap overflow-hidden">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[10px] font-mono leading-none">
                ↵
              </kbd>
              <span>Send</span>
            </span>
            <span className="hidden xl:inline text-[var(--text-tertiary)]">·</span>
            <span className="hidden xl:inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[10px] font-mono leading-none">
                Shift+↵
              </kbd>
              <span>New line</span>
            </span>

            {hasText && (
              <>
                <span className="hidden lg:inline text-[var(--text-tertiary)]">·</span>
                <span className="text-[10px] hidden lg:inline tabular-nums">
                  {value.length} chars
                </span>
              </>
            )}

            {!hasText && onRecallLastPrompt && (
              <>
                <span className="hidden sm:inline text-[var(--text-tertiary)]">·</span>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px]">
                  <kbd className="px-1 py-0.5 rounded bg-[var(--surface-container-high)] border border-[var(--border-subtle)] text-[9px] font-mono leading-none">
                    ↑
                  </kbd>
                  <span>Recall</span>
                </span>
              </>
            )}
          </div>

          {/* Right Action Bar: Clear, Copy, Send */}
          <div className="flex items-center gap-1.5 shrink-0">
            {hasText && (
              <button
                type="button"
                onClick={handleCopyInput}
                title={copied ? "Copied!" : "Copy prompt"}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[var(--status-active)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {hasText && (
              <button
                type="button"
                onClick={() => onChange('')}
                title="Clear input (Esc)"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onSubmit}
              disabled={disabled || !hasText}
              className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                disabled
                  ? 'bg-[var(--surface-container-high)] text-[var(--text-tertiary)] cursor-not-allowed opacity-60'
                  : hasText
                  ? 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)]'
                  : 'bg-[var(--surface-container-high)] text-[var(--text-tertiary)] cursor-not-allowed opacity-50'
              }`}
              title={disabled ? 'Running...' : 'Send'}
            >
              {disabled ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
              ) : (
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.25]" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
