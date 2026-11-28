import React, { useState, useEffect } from 'react';
import { marked } from 'marked';
import { Sparkles, Copy, Check, ExternalLink, FileCode } from 'lucide-react';

/**
 * Interactive Code Block with language badge and one-click copy
 */
export function CodeBlock({ code, lang = '' }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = code;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Failed to copy code:', err);
    }
  };

  const displayLang = (lang || 'code').toUpperCase();

  return (
    <div className="my-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] overflow-hidden shadow-xs">
      {/* Code Block Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-container-mid)]/60 text-xs font-mono">
        <span className="flex items-center gap-1.5 text-[var(--text-tertiary)] font-semibold tracking-wider">
          <FileCode className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>{displayLang}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md hover:bg-[var(--surface-container-high)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer active:scale-95 text-xs font-medium"
          title="Copy code snippet"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--status-active)]" />
              <span className="text-[var(--status-active)] font-medium">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code Text Content */}
      <pre className="p-4 font-mono text-[13px] sm:text-sm text-[var(--text-primary)] leading-relaxed overflow-x-auto scrollbar-thin">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Recursive inline token renderer for rich Markdown inline styles
 */
function renderInlineToken(token, key, isUser = false) {
  if (!token) return null;

  switch (token.type) {
    case 'strong':
      return (
        <strong
          key={key}
          className={`font-bold ${isUser ? 'text-inherit font-extrabold' : 'text-[var(--text-primary)] font-bold'}`}
        >
          {token.tokens ? token.tokens.map((t, i) => renderInlineToken(t, `${key}-${i}`, isUser)) : token.text}
        </strong>
      );

    case 'em':
      return (
        <em
          key={key}
          className={`italic ${isUser ? 'text-inherit' : 'text-[var(--text-primary)]'}`}
        >
          {token.tokens ? token.tokens.map((t, i) => renderInlineToken(t, `${key}-${i}`, isUser)) : token.text}
        </em>
      );

    case 'codespan':
      return (
        <code
          key={key}
          className={`font-mono text-[12px] sm:text-[13px] px-1.5 py-0.5 rounded border ${
            isUser
              ? 'bg-black/15 text-inherit border-black/10'
              : 'bg-[var(--surface-container-high)] text-[var(--text-primary)] border-[var(--border-subtle)]'
          }`}
        >
          {token.text}
        </code>
      );

    case 'link':
      return (
        <a
          key={key}
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--accent-primary)] hover:underline inline-flex items-center gap-0.5 font-medium transition-colors"
        >
          {token.tokens ? token.tokens.map((t, i) => renderInlineToken(t, `${key}-${i}`, isUser)) : token.text}
          <ExternalLink className="w-2.5 h-2.5 inline shrink-0" />
        </a>
      );

    case 'del':
      return (
        <del key={key} className="line-through text-[var(--text-tertiary)]">
          {token.tokens ? token.tokens.map((t, i) => renderInlineToken(t, `${key}-${i}`, isUser)) : token.text}
        </del>
      );

    case 'br':
      return <br key={key} />;

    case 'escape':
    case 'text':
    default:
      return token.text || '';
  }
}

/**
 * Top-level block token renderer for GitHub-Flavored Markdown
 */
function renderBlockToken(token, index, isUser = false) {
  if (!token) return null;

  switch (token.type) {
    case 'heading': {
      const depth = token.depth || 3;
      const content = token.tokens
        ? token.tokens.map((t, i) => renderInlineToken(t, `h-${index}-${i}`, isUser))
        : token.text;

      if (depth === 1) {
        return (
          <h2
            key={`block-${index}`}
            className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] mt-5 mb-2.5 tracking-tight flex items-center gap-2"
          >
            <Sparkles className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
            <span>{content}</span>
          </h2>
        );
      }
      if (depth === 2) {
        return (
          <h3
            key={`block-${index}`}
            className="text-lg sm:text-xl font-bold text-[var(--text-primary)] mt-4.5 mb-2 tracking-tight flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <span>{content}</span>
          </h3>
        );
      }
      return (
        <h4
          key={`block-${index}`}
          className="text-base sm:text-lg font-bold text-[var(--text-primary)] mt-3.5 mb-1.5 tracking-tight flex items-center gap-1.5"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] shrink-0" />
          <span>{content}</span>
        </h4>
      );
    }

    case 'paragraph': {
      const children = token.tokens
        ? token.tokens.map((t, i) => renderInlineToken(t, `p-${index}-${i}`, isUser))
        : token.text;
      return (
        <p
          key={`block-${index}`}
          className={`text-[15px] sm:text-base leading-relaxed sm:leading-7 my-2.5 ${
            isUser ? 'text-inherit font-normal' : 'text-[var(--text-primary)]'
          }`}
        >
          {children}
        </p>
      );
    }

    case 'list': {
      const isOrdered = Boolean(token.ordered);
      const ListTag = isOrdered ? 'ol' : 'ul';

      return (
        <ListTag
          key={`block-${index}`}
          start={token.start || 1}
          className={`my-2.5 pl-6 space-y-2 text-[15px] sm:text-base leading-relaxed sm:leading-7 ${
            isOrdered
              ? 'list-decimal marker:font-mono marker:font-bold marker:text-[var(--accent-primary)]'
              : 'list-disc marker:text-[var(--accent-primary)]'
          }`}
        >
          {token.items.map((item, itemIdx) => {
            const itemContent = item.tokens
              ? item.tokens.map((t, i) => {
                  if (t.type === 'text') {
                    return t.tokens
                      ? t.tokens.map((subT, subIdx) =>
                          renderInlineToken(subT, `li-${index}-${itemIdx}-${i}-${subIdx}`, isUser)
                        )
                      : t.text;
                  }
                  if (t.type === 'list') {
                    return renderBlockToken(t, `sublist-${index}-${itemIdx}-${i}`, isUser);
                  }
                  return renderBlockToken(t, `subitem-${index}-${itemIdx}-${i}`, isUser);
                })
              : item.text;

            return (
              <li
                key={`li-${index}-${itemIdx}`}
                className={`leading-relaxed ${
                  isUser ? 'text-inherit font-normal' : 'text-[var(--text-primary)]'
                }`}
              >
                {itemContent}
              </li>
            );
          })}
        </ListTag>
      );
    }

    case 'code':
      return <CodeBlock key={`block-${index}`} code={token.text} lang={token.lang} />;

    case 'blockquote': {
      return (
        <blockquote
          key={`block-${index}`}
          className="my-3.5 pl-4 py-2 border-l-2 border-[var(--accent-primary)] bg-[var(--surface-container-high)]/30 rounded-r-xl text-sm sm:text-[15px] text-[var(--text-secondary)] italic leading-relaxed"
        >
          {token.tokens
            ? token.tokens.map((t, i) => renderBlockToken(t, `bq-${index}-${i}`, isUser))
            : token.text}
        </blockquote>
      );
    }

    case 'table': {
      const headerCols = token.header || [];
      const rows = token.rows || [];
      const align = token.align || [];

      return (
        <div
          key={`block-${index}`}
          className="my-3.5 rounded-xl border border-[var(--border-subtle)] overflow-hidden shadow-xs bg-[var(--surface-container-mid)]/40 overflow-x-auto scrollbar-thin"
        >
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-[var(--surface-container-high)] border-b border-[var(--border-subtle)]">
                {headerCols.map((col, colIdx) => (
                  <th
                    key={`th-${index}-${colIdx}`}
                    style={{ textAlign: align[colIdx] || 'left' }}
                    className="px-4 py-2.5 font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)] text-xs"
                  >
                    {col.tokens
                      ? col.tokens.map((t, i) => renderInlineToken(t, `th-${index}-${colIdx}-${i}`, isUser))
                      : col.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/50">
              {rows.map((row, rowIdx) => (
                <tr
                  key={`tr-${index}-${rowIdx}`}
                  className="hover:bg-[var(--surface-container-high)]/40 transition-colors"
                >
                  {row.map((cell, cellIdx) => (
                    <td
                      key={`td-${index}-${rowIdx}-${cellIdx}`}
                      style={{ textAlign: align[cellIdx] || 'left' }}
                      className="px-4 py-2.5 text-xs sm:text-sm font-sans text-[var(--text-secondary)]"
                    >
                      {cell.tokens
                        ? cell.tokens.map((t, i) =>
                            renderInlineToken(t, `td-${index}-${rowIdx}-${cellIdx}-${i}`, isUser)
                          )
                        : cell.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    case 'hr':
      return (
        <hr
          key={`block-${index}`}
          className={`my-3.5 ${
            isUser ? 'border-[var(--text-on-accent)]/20' : 'border-[var(--border-subtle)]'
          }`}
        />
      );

    case 'space':
      return null;

    default:
      return (
        <div key={`block-${index}`} className="my-1 text-xs text-[var(--text-primary)]">
          {token.raw}
        </div>
      );
  }
}

/**
 * Full Markdown renderer parsing raw Markdown content into native styled React elements
 */
export default function MarkdownRenderer({ content, isUser = false }) {
  if (!content) return null;

  let tokens = [];
  try {
    tokens = marked.lexer(content, { breaks: true, gfm: true });
  } catch (err) {
    console.warn('Marked lexer fallback notice:', err);
    return <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">{content}</div>;
  }

  return (
    <div className="space-y-1 font-sans selection:bg-[var(--accent-highlight)]">
      {tokens.map((token, index) => renderBlockToken(token, index, isUser))}
    </div>
  );
}

/**
 * Progressive streaming typewriter for architectural explanations with full Markdown rendering
 */
export function TypewriterMarkdown({ content, isStreaming = false, onComplete, isUser = false }) {
  const [displayedLength, setDisplayedLength] = useState(() => {
    return isStreaming ? 0 : (content?.length || 0);
  });

  const fullLength = content?.length || 0;
  const isDone = displayedLength >= fullLength;

  useEffect(() => {
    if (!isStreaming) {
      setDisplayedLength(fullLength);
      return;
    }

    if (displayedLength >= fullLength) {
      if (onComplete) onComplete();
      return;
    }

    // Dynamic chunk speed: ~8-16 characters every 16ms frame (~500-1000 chars/second)
    const chunk = fullLength > 1200 ? 16 : fullLength > 600 ? 10 : 8;

    const timer = setTimeout(() => {
      setDisplayedLength((prev) => Math.min(fullLength, prev + chunk));
    }, 16);

    return () => clearTimeout(timer);
  }, [displayedLength, fullLength, isStreaming, onComplete]);

  // Click-to-complete handler: instant reveal
  const handleFastForward = () => {
    if (isStreaming && !isDone) {
      setDisplayedLength(fullLength);
      if (onComplete) onComplete();
    }
  };

  const visibleContent = isStreaming ? content.slice(0, displayedLength) : content;

  return (
    <div
      onClick={handleFastForward}
      className={isStreaming && !isDone ? 'cursor-pointer select-text' : ''}
      title={isStreaming && !isDone ? 'Click to reveal complete text' : undefined}
    >
      <MarkdownRenderer content={visibleContent} isUser={isUser} />
      {isStreaming && !isDone && (
        <span
          className="inline-block w-1.5 h-3.5 ml-1 bg-[var(--accent-primary)] animate-pulse rounded-full align-middle shadow-[0_0_8px_var(--accent-glow)]"
        />
      )}
    </div>
  );
}
