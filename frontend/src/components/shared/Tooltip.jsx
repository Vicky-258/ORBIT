import React, { useState, useId } from 'react';

/**
 * Lightweight, accessible Swiss-style Tooltip for ORBIT.
 * Explains technical tabs, metrics, and provenance badges in plain English.
 */
export default function Tooltip({
  content,
  children,
  side = 'bottom',
  align = 'center',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  if (!content) return children;

  const posClass =
    side === 'top'
      ? 'bottom-full mb-1.5'
      : 'top-full mt-1.5';

  const alignClass =
    align === 'start'
      ? 'left-0'
      : align === 'end'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onPointerDown={() => setOpen(false)}
      onClick={() => setOpen(false)}
      onFocus={(e) => {
        if (e.target?.matches?.(':focus-visible')) {
          setOpen(true);
        }
      }}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? tooltipId : undefined}
    >
      {children}
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`animate-orbit-pop pointer-events-none absolute ${posClass} ${alignClass} z-50 w-max max-w-[230px] px-2.5 py-1.5 rounded-md bg-[var(--elevated-folio)] border border-[var(--hairline-border)] shadow-[var(--shadow-folio)] text-[11px] font-sans font-normal normal-case tracking-normal text-[var(--primary-ink)] leading-snug text-left whitespace-normal`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
