"use client";

import React, { useEffect } from "react";
import { Skeleton } from "@/components/ui";

// Small pieces shared by the older tool pages (applications, search, interview
// prep, evaluate, CV generator) and the career-ops panel. They follow
// components/ui.tsx and the patterns of app/autopilot/page.tsx.

/** Section label: small uppercase mono with wide tracking. */
export const LABEL = "font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0";

/** Inline text link. */
export const LINK =
  "text-ctp-mauve underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve rounded";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust";

/** A link that looks like the secondary Button (44 px tall). */
export const LINK_BUTTON = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-ctp-surface2 bg-ctp-surface0 px-4 py-2.5 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 hover:border-ctp-overlay0 hover:bg-ctp-surface1 ${FOCUS}`;

/** A link that looks like the primary Button (44 px tall). */
export const LINK_BUTTON_PRIMARY = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-ctp-mauve px-4 py-2.5 text-sm font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-colors duration-150 hover:bg-ctp-lavender ${FOCUS}`;

/** Small row action: 44 px tall on phones, 36 px from sm up. */
export const ACTION = `inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-ctp-overlay0/80 bg-ctp-base px-3 text-sm font-medium text-ctp-subtext1 transition-colors duration-150 hover:border-ctp-mauve/60 hover:text-ctp-text disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;

/** Primary row action: same size as ACTION, mauve. */
export const ACTION_PRIMARY = `inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-lg bg-ctp-mauve px-3.5 text-sm font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-colors duration-150 hover:bg-ctp-lavender disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;

/** Accent row action: the main action of a row without a solid fill, so a long list stays calm. */
export const ACTION_ACCENT = `inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-ctp-mauve/50 bg-ctp-mauve/10 px-3.5 text-sm font-semibold text-ctp-mauve transition-colors duration-150 hover:border-ctp-mauve hover:bg-ctp-mauve/20 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;

/** Row list box: hairline dividers inside a mantle panel. */
export const ROW_LIST =
  "divide-y divide-ctp-surface1 overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]";

/** Stagger helper for the one page entrance (the CSS has five delay classes). */
export const enter = (i: number) => ({ style: { animationDelay: `${i * 50}ms` } });

export const ICON = {
  search: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM11 11l3.5 3.5",
  external: "M9.5 3H13v3.5M13 3 7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5",
  doc: "M4.5 2h4.6L12 4.9V13a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM6 8h4M6 10.5h4",
  check: "m3.5 8.5 3 3 6-6.5",
  close: "m4 4 8 8M12 4l-8 8",
  bolt: "M9 1.5 3.5 9H8l-1 5.5L12.5 7H8l1-5.5Z",
  copy: "M5.5 5.5V3a1 1 0 0 1 1-1H13a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-2.5M3 5.5h6.5a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z",
  download: "M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 11.5v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1",
  gauge: "M2.5 11a5.5 5.5 0 1 1 11 0M8 11l2.5-3",
  chat: "M2.5 3.5h11v7.5H7L4 13.5V11H2.5V3.5ZM5.5 6.5h5M5.5 8.5h3",
  note: "M3 2.5h10v11H3zM5.5 5.5h5M5.5 8h5M5.5 10.5h3",
  calendar: "M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2.5v3M10.5 2.5v3",
  plus: "M8 3v10M3 8h10",
  minus: "M3.5 8h9",
  arrow: "M3 8h10M9 4l4 4-4 4",
  key: "M6 10a3.5 3.5 0 1 1 2.6-1.2L14 14M11 11l1.5-1.5M12.5 12.5 14 11",
  alert: "M8 2.5 14 13H2L8 2.5ZM8 6.5v3M8 11.2v.1",
};

export function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

/** In-button progress ring (same as Run now on the dashboard). */
export function ButtonSpinner({ tone = "crust" }: { tone?: "crust" | "mauve" }) {
  return (
    <span
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 rounded-full border-2 animate-spin ${
        tone === "crust" ? "border-ctp-crust/40 border-t-ctp-crust" : "border-ctp-mauve/30 border-t-ctp-mauve"
      }`}
    />
  );
}

/** Mono section label followed by a hairline rule. */
export function SectionLabel({
  children,
  as: Tag = "h2",
  id,
  className = "",
  tone,
}: {
  children: React.ReactNode;
  as?: "h2" | "h3" | "p";
  id?: string;
  className?: string;
  tone?: "mauve" | "green" | "peach";
}) {
  const color = tone === "mauve" ? "!text-ctp-mauve" : tone === "green" ? "!text-ctp-green" : tone === "peach" ? "!text-ctp-peach" : "";
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <Tag id={id} className={`${LABEL} ${color}`}>
        {children}
      </Tag>
      <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
    </div>
  );
}

const GRADE_TONE: Record<string, string> = {
  A: "text-ctp-green border-ctp-green/45 bg-ctp-green/10",
  B: "text-ctp-blue border-ctp-blue/45 bg-ctp-blue/10",
  C: "text-ctp-yellow border-ctp-yellow/45 bg-ctp-yellow/10",
  D: "text-ctp-peach border-ctp-peach/45 bg-ctp-peach/10",
  F: "text-ctp-red border-ctp-red/45 bg-ctp-red/10",
};

/** Letter grade (A to F) as an instrument readout with a small mono caption. */
export function GradeMark({
  grade,
  size = "md",
  label = "Score",
  className = "",
}: {
  grade: string;
  size?: "md" | "lg";
  label?: string;
  className?: string;
}) {
  const g = String(grade).trim();
  const tone = GRADE_TONE[g.toUpperCase()] || "text-ctp-subtext1 border-ctp-surface2 bg-ctp-surface0/60";
  const box = size === "lg" ? "h-16 w-16 rounded-2xl text-4xl" : "h-10 w-10 rounded-xl text-lg";
  return (
    <div className={`inline-flex shrink-0 flex-col items-center gap-1 ${className}`}>
      <span
        className={`inline-flex items-center justify-center border font-display font-bold leading-none tabular-nums ${box} ${tone}`}
        aria-label={`${label}: ${g}`}
        role="img"
      >
        <span aria-hidden="true">{g}</span>
      </span>
      <span aria-hidden="true" className="font-mono text-[9px] uppercase tracking-[0.12em] text-ctp-subtext0">
        {label}
      </span>
    </div>
  );
}

/** Same outline as a tool page while the session loads, so nothing jumps. */
export function ToolsPageSkeleton({ width = "max-w-4xl" }: { width?: string }) {
  return (
    <div className={`${width} mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10`} role="status" aria-label="Loading">
      <span className="sr-only">Loading...</span>
      <Skeleton variant="line" className="w-24 !h-3" />
      <Skeleton variant="line" className="mt-3 w-64 max-w-full !h-9" />
      <Skeleton variant="line" className="mt-3 w-96 max-w-full" />
      <Skeleton className="mt-8 h-56" />
    </div>
  );
}

/** Placeholder rows for a list that is loading. */
export function RowSkeleton({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className={ROW_LIST}>
      <span className="sr-only">{label}...</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-start gap-3 px-4 py-4 sm:gap-4 sm:px-5">
          <Skeleton className="h-10 w-10 shrink-0 !rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton variant="line" className="w-2/3 max-w-xs" />
            <Skeleton variant="line" className="w-1/2 max-w-[220px] !h-3" />
            <Skeleton variant="line" className="mt-3 w-full max-w-md !h-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Modal dialog: a bottom sheet on phones, a centred card from sm up. Escape and
 * the backdrop close it. The header and body are supplied by the page.
 */
export function ToolsDialog({
  label,
  onClose,
  header,
  children,
  size = "lg",
}: {
  label: string;
  onClose: () => void;
  header: React.ReactNode;
  children: React.ReactNode;
  size?: "md" | "lg";
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-ctp-crust/85 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`animate-enter flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-ctp-surface2 bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06),0_24px_64px_-16px_rgba(0,0,0,0.7)] sm:max-h-[88vh] sm:rounded-2xl ${
          size === "md" ? "max-w-md" : "max-w-3xl"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ctp-surface1 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">{header}</div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ctp-subtext0 transition-colors duration-150 hover:bg-ctp-surface0/70 hover:text-ctp-text ${FOCUS}`}
          >
            <Icon d={ICON.close} />
            Close
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-6">{children}</div>
      </div>
    </div>
  );
}
