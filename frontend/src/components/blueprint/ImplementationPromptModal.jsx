import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import useDialogFocus from '../../hooks/useDialogFocus';
import {
  generateADR,
  generateDockerCompose,
  generateEnvExample,
  generateK6Script,
  generateInitSql,
  generateStarterReadme,
  triggerFileDownload,
} from '../../utils/artifactGenerators';
import { triggerZipDownload } from '../../utils/zipBuilder';
import { generateImplementationPrompt } from '../../utils/aiPromptGenerator';
import {
  X,
  Copy,
  Check,
  Terminal,
  FileText,
  Server,
  Key,
  Download,
  RefreshCw,
  Sparkles,
  Archive,
  Activity,
  Database,
} from 'lucide-react';

const ARTIFACT_TABS = [
  { id: 'adr', label: 'ADR-001.md', filename: 'ADR-001.md', mime: 'text/markdown', icon: FileText, desc: 'Michael Nygard Architecture Decision Record' },
  { id: 'compose', label: 'docker-compose.yml', filename: 'docker-compose.yml', mime: 'text/yaml', icon: Server, desc: 'Containerized compose stack with tuned connection limits' },
  { id: 'env', label: '.env.example', filename: '.env.example', mime: 'text/plain', icon: Key, desc: 'Calibrated connection pool sizes & timeout variables' },
  { id: 'k6', label: 'loadtest.k6.js', filename: 'loadtest.k6.js', mime: 'text/javascript', icon: Activity, desc: 'Calibrated k6 verification script for local SLA testing' },
  { id: 'sql', label: 'init.sql', filename: 'init.sql', mime: 'text/sql', icon: Database, desc: 'PostgreSQL 16 schema, indexes & seed data' },
  { id: 'prompt', label: 'AI Prompt.md', filename: 'ai-implementation-prompt.md', mime: 'text/markdown', icon: Terminal, desc: 'Strict non-goals & specification for Cursor / Claude Code' },
];

export default function ImplementationPromptModal() {
  const {
    isPromptModalOpen,
    setIsPromptModalOpen,
    response,
    selectedArchitecture,
    activeWorkload,
  } = useApp();

  const [activeTab, setActiveTab] = useState('adr');
  const [copied, setCopied] = useState(false);
  const [downloadAllSuccess, setDownloadAllSuccess] = useState(false);
  const dialogRef = useRef(null);

  useDialogFocus({
    isOpen: isPromptModalOpen,
    onClose: () => setIsPromptModalOpen(false),
    containerRef: dialogRef,
  });

  // Editable content buffer per tab
  const [contents, setContents] = useState({
    adr: '',
    compose: '',
    env: '',
    k6: '',
    sql: '',
    prompt: '',
  });

  const decisionResult = response?.decision_result || response?.decisionResult;
  const workload = activeWorkload || decisionResult?.workload || response?.workload || {};
  const candidates = response?.candidates || [];
  const recommendation = response?.recommendation || {};
  const winner = selectedArchitecture || recommendation.winner || candidates[0];

  // Initialize or regenerate all artifact contents whenever modal opens or response changes
  const refreshArtifacts = () => {
    if (!response) return;
    const adr = generateADR(winner, workload, candidates, recommendation, decisionResult);
    const compose = generateDockerCompose(winner, workload, decisionResult);
    const env = generateEnvExample(winner, workload, decisionResult);
    const k6 = generateK6Script(winner, workload);
    const sql = generateInitSql(winner, workload);
    const effectiveResponse = winner
      ? {
          ...response,
          recommendation: {
            ...recommendation,
            winner_id: winner.id,
            winner_name: winner.name,
            winner,
          },
        }
      : response;
    const prompt = generateImplementationPrompt(effectiveResponse, workload);

    setContents({
      adr,
      compose,
      env,
      k6,
      sql,
      prompt,
    });
    setCopied(false);
  };

  useEffect(() => {
    if (isPromptModalOpen && response) {
      refreshArtifacts();
    }
  }, [isPromptModalOpen, response, selectedArchitecture]);

  if (!isPromptModalOpen) return null;

  const currentTabConfig = ARTIFACT_TABS.find((t) => t.id === activeTab) || ARTIFACT_TABS[0];
  const currentContent = contents[activeTab] || '';

  const handleCopyCurrent = async () => {
    try {
      await navigator.clipboard.writeText(currentContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy artifact content', err);
    }
  };

  const handleDownloadCurrent = () => {
    triggerFileDownload(currentTabConfig.filename, currentContent, currentTabConfig.mime);
  };

  const handleDownloadAll = () => {
    const readme = generateStarterReadme(winner, workload);
    triggerZipDownload('orbit-starter-stack.zip', [
      ...ARTIFACT_TABS.map((tab) => ({
        name: tab.filename,
        content: contents[tab.id] || '',
      })),
      { name: 'README.md', content: readme },
    ]);
    setDownloadAllSuccess(true);
    setTimeout(() => setDownloadAllSuccess(false), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 select-none font-sans animate-fadeIn" role="dialog" aria-modal="true" aria-labelledby="artifact-studio-title">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={() => setIsPromptModalOpen(false)}
      />

      {/* Elevated Folio Modal */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-4xl bg-[var(--elevated-folio)] border border-[var(--hairline-border)] rounded-lg shadow-[var(--shadow-folio)] flex flex-col z-10 max-h-[92vh] overflow-hidden text-[var(--primary-ink)] outline-none"
      >
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--hairline-border)] flex items-center justify-between shrink-0 bg-[var(--primary-sheet)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-[var(--accent-tint)] border border-[var(--signal-emerald)]/25 flex items-center justify-center text-[var(--signal-emerald)]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="artifact-studio-title" className="type-monograph-h2 text-base sm:text-lg text-[var(--primary-ink)]">
                  Production Architecture &amp; Artifact Studio
                </h2>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-[var(--accent-tint)] text-[var(--signal-emerald)] border border-[var(--signal-emerald)]/25 text-[10px] font-mono font-semibold">
                  SimPy Calibrated
                </span>
              </div>
              <p className="text-xs text-[var(--secondary-ink)]">
                Ready-to-deploy Architecture Decision Record, Docker Compose stack, and environment configs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadAll}
              className="btn-orbital-primary hidden sm:flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer"
              title="Download complete starter stack (ADR, Compose, .env, k6 load test, init.sql, README) as a .zip archive"
            >
              {downloadAllSuccess ? <Check className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
              <span>{downloadAllSuccess ? 'Downloaded ZIP!' : 'Download Starter Repo (.zip)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPromptModalOpen(false)}
              className="p-1.5 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
              title="Close modal (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Switcher Bar */}
        <div className="px-5 sm:px-6 py-2.5 bg-[var(--surface-container-low)]/80 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5">
            {ARTIFACT_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded text-xs font-mono font-medium flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-container-high)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden md:flex items-center text-[11px] font-mono text-[var(--text-tertiary)]">
            {currentTabConfig.desc}
          </div>
        </div>

        {/* Modal Body: Editable Code & Text Viewer */}
        <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-2 font-mono text-xs">
          <div className="flex items-center justify-between text-[var(--text-secondary)] text-xs font-sans">
            <span className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--text-primary)] font-mono">{currentTabConfig.filename}</span>
              <span>— Editable preview:</span>
            </span>
            <span className="text-[var(--text-tertiary)] font-mono tabular-nums">
              {currentContent.split('\n').length} lines · {currentContent.length} chars
            </span>
          </div>

          <textarea
            value={currentContent}
            onChange={(e) => setContents({ ...contents, [activeTab]: e.target.value })}
            rows={19}
            className="w-full bg-[var(--subtle-recess)] border border-[var(--hairline-border)] rounded-md p-4 font-mono tabular-nums text-xs text-[var(--primary-ink)] leading-[1.6] resize-none focus:outline-none focus:border-[var(--signal-emerald)] transition-colors selection:bg-[var(--accent-tint)]"
            spellCheck={false}
          />
        </div>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--surface-container-low)] flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={refreshArtifacts}
            className="px-3.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition-all"
            title="Reset manual edits to original generated content"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Edits</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopyCurrent}
              className="h-9 px-4 rounded border border-[var(--border-subtle)] bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-mid)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--status-active)]" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
              <span>{copied ? 'Copied to Clipboard!' : `Copy ${currentTabConfig.filename}`}</span>
            </button>

            {/* Download Button */}
            <button
              type="button"
              onClick={handleDownloadCurrent}
              className="h-9 px-4 rounded bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--text-on-accent)] text-xs font-bold flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Download {currentTabConfig.filename}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
