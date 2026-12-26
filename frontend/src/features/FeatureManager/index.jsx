import React, { useRef } from 'react';
import { useApp } from '../../context/AppContext';
import useDialogFocus from '../../hooks/useDialogFocus';
import { getRegisteredFeatures } from '../registry';
import {
  X,
  Sliders,
  RotateCcw,
  Check,
  PlusCircle,
  HelpCircle,
  Sparkles,
} from 'lucide-react';

export default function FeatureManager() {
  const {
    isFeatureManagerOpen,
    setIsFeatureManagerOpen,
    featureStates,
    toggleFeature,
    resetFeatures,
  } = useApp();

  const dialogRef = useRef(null);
  useDialogFocus({
    isOpen: isFeatureManagerOpen,
    onClose: () => setIsFeatureManagerOpen(false),
    containerRef: dialogRef,
  });

  if (!isFeatureManagerOpen) return null;

  const features = getRegisteredFeatures();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-fadeIn" role="dialog" aria-modal="true" aria-labelledby="feature-manager-title">
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl bg-[var(--elevated-folio)] border border-[var(--hairline-border)] shadow-[var(--shadow-folio)] rounded-lg overflow-hidden flex flex-col max-h-[90vh] text-[var(--primary-ink)] outline-none"
      >
        {/* Header */}
        <div className="p-5 border-b border-[var(--hairline-border)] flex items-center justify-between bg-[var(--primary-sheet)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded bg-[var(--accent-tint)] text-[var(--signal-emerald)]">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 id="feature-manager-title" className="text-base font-semibold text-[var(--primary-ink)] tracking-tight">Feature &amp; Modular Slot Manager</h2>
              <p className="text-xs text-[var(--secondary-ink)]">
                Easily toggle, enable, or disable features in your ORBIT workspace in real-time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFeatureManagerOpen(false)}
            className="p-1.5 rounded text-[var(--secondary-ink)] hover:text-[var(--primary-ink)] hover:bg-[var(--subtle-recess)] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feature List */}
        <div className="p-5 overflow-y-auto space-y-3 divide-y divide-[var(--hairline-border)]">
          {features.map((feat) => {
            const isEnabled = featureStates[feat.id] !== false;
            const IconComp = feat.icon;

            return (
              <div key={feat.id} className="pt-3 first:pt-0 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded mt-0.5 ${isEnabled ? 'bg-[var(--accent-tint)] text-[var(--signal-emerald)]' : 'bg-[var(--subtle-recess)] text-[var(--secondary-ink)]'}`}>
                    {IconComp ? <IconComp className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--primary-ink)]">{feat.title}</span>
                      {feat.badge && (
                        <span className="badge badge-slate text-[10px]">{feat.badge}</span>
                      )}
                      {feat.required && (
                        <span className="badge badge-indigo text-[10px]">Required</span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--secondary-ink)] mt-0.5 leading-relaxed">{feat.description}</p>
                    <span className="text-[10px] font-mono text-[var(--secondary-ink)]">Category: {feat.category}</span>
                  </div>
                </div>

                <div className="shrink-0 pt-1">
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      disabled={feat.required}
                      onChange={() => toggleFeature(feat.id)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {/* Developer Guide Snippet: How to add new features */}
        <div className="p-4 bg-[var(--subtle-recess)] border-t border-[var(--hairline-border)] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--signal-emerald)] flex items-center gap-1.5">
              <PlusCircle className="w-3.5 h-3.5" /> How to Add a New Feature
            </span>
            <span className="text-[var(--secondary-ink)] font-mono text-[10px]">Modular Feature Architecture</span>
          </div>
          <p className="text-[11px] text-[var(--secondary-ink)]">
            Drop your component into <code className="text-[var(--signal-emerald)] font-mono">src/features/YourFeature/index.jsx</code> and add 1 line to <code className="text-[var(--signal-emerald)] font-mono">src/features/registry.js</code>. It will automatically mount, register in the state tree, and appear in this manager!
          </p>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-[var(--primary-sheet)] border-t border-[var(--hairline-border)] flex items-center justify-between">
          <button
            type="button"
            onClick={resetFeatures}
            className="btn btn-ghost text-xs flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => setIsFeatureManagerOpen(false)}
            className="btn btn-primary text-xs px-5"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
