import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Shared accessible dialog focus-trap, Escape-close, background inerting,
 * and trigger focus-restoration hook for drawers and modals.
 */
export default function useDialogFocus({ isOpen, onClose, containerRef }) {
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const container = containerRef?.current;
    const inertedNodes = [];

    // Mark background siblings of the overlay branch inert so keyboard/SR users cannot leave the dialog
    const appShell = document.querySelector('#root > div');
    if (appShell && container) {
      Array.from(appShell.children).forEach((child) => {
        if (!child.contains(container)) {
          inertedNodes.push({
            el: child,
            prevInert: child.inert,
            prevAriaHidden: child.getAttribute('aria-hidden'),
          });
          child.inert = true;
          child.setAttribute('aria-hidden', 'true');
        }
      });
    }

    // Move focus into the dialog on the next frame
    const rafId = requestAnimationFrame(() => {
      if (!container) return;
      const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
      const target = focusables[0] || container;
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (e.key === 'Tab' && container) {
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown, true);

      inertedNodes.forEach(({ el, prevInert, prevAriaHidden }) => {
        el.inert = Boolean(prevInert);
        if (prevAriaHidden === null) {
          el.removeAttribute('aria-hidden');
        } else {
          el.setAttribute('aria-hidden', prevAriaHidden);
        }
      });

      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    };
  }, [isOpen, containerRef]);
}
