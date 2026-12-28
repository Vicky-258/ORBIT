import React from 'react';

export default function LoadingState({
  message = 'Simulating Candidate Architectures...',
  subtitle = 'Executing discrete-event queueing simulations with SimPy, calculating p95 latencies, and evaluating constraints.',
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-5 select-none">
      {/* Playful Vellum & Emerald Architectural Queueing Schematic */}
      <div className="px-6 py-4 rounded-lg bg-[var(--subtle-recess)] border border-[var(--hairline-border)] flex flex-col items-center gap-3">
        <svg
          width="164"
          height="54"
          viewBox="0 0 164 54"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="overflow-visible"
        >
          {/* Drafting Hairline Rails */}
          <line x1="34" y1="22" x2="72" y2="22" stroke="var(--hairline-border)" strokeWidth="1.5" />
          <line x1="92" y1="22" x2="130" y2="22" stroke="var(--hairline-border)" strokeWidth="1.5" />
          {/* Secondary Cache Loopback Rail */}
          <path
            d="M 82 32 L 82 43 L 24 43 L 24 32"
            stroke="var(--hairline-border)"
            strokeWidth="1"
            strokeDasharray="3 3"
            fill="none"
          />

          {/* Moving Signal Emerald Request Packets */}
          <rect
            x="24"
            y="19.5"
            width="8"
            height="5"
            rx="1.5"
            fill="var(--signal-emerald)"
            className="animate-vellum-packet"
          />
          <rect
            x="24"
            y="19.5"
            width="6"
            height="5"
            rx="1.5"
            fill="var(--signal-emerald-hover)"
            className="animate-vellum-packet-short"
          />

          {/* Node 1: Ingress */}
          <rect
            x="12"
            y="10"
            width="24"
            height="24"
            rx="4"
            strokeWidth="1.25"
            className="animate-vellum-node-1"
          />
          <text
            x="24"
            y="25"
            textAnchor="middle"
            fill="var(--secondary-ink)"
            fontSize="7"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            API
          </text>

          {/* Node 2: Cache / Router */}
          <rect
            x="70"
            y="10"
            width="24"
            height="24"
            rx="4"
            strokeWidth="1.25"
            className="animate-vellum-node-2"
          />
          <text
            x="82"
            y="25"
            textAnchor="middle"
            fill="var(--secondary-ink)"
            fontSize="7"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            MEM
          </text>

          {/* Node 3: Primary Store */}
          <rect
            x="128"
            y="10"
            width="24"
            height="24"
            rx="4"
            strokeWidth="1.25"
            className="animate-vellum-node-3"
          />
          <text
            x="140"
            y="25"
            textAnchor="middle"
            fill="var(--secondary-ink)"
            fontSize="7"
            fontFamily="var(--font-mono)"
            fontWeight="600"
          >
            DB
          </text>
        </svg>

        {/* Calibrated Progress Sweep Bar */}
        <div className="w-40 h-1 rounded-[2px] bg-[var(--hairline-border)] overflow-hidden relative">
          <div className="w-16 h-full bg-[var(--signal-emerald)] rounded-[2px] animate-vellum-sweep" />
        </div>
      </div>

      <div className="space-y-1">
        <h3 className="text-sm sm:text-base font-semibold text-[var(--primary-ink)] tracking-tight">
          {message}
        </h3>
        <p className="text-xs text-[var(--secondary-ink)] max-w-md leading-relaxed">
          {subtitle}
        </p>
      </div>
    </div>
  );
}
