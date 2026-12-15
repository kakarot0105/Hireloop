"use client";

import React from "react";
import Link from "next/link";

// ---------------------------------------------------------------------------
// Core controls (Button, Card, Badge, Textarea, Input, Label, Table)
// ---------------------------------------------------------------------------

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust disabled:opacity-50 disabled:cursor-not-allowed";

  const variants = {
    primary:
      "bg-ctp-mauve text-ctp-crust font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] hover:bg-ctp-lavender active:translate-y-px",
    secondary:
      "bg-ctp-surface0 text-ctp-text border border-ctp-surface2 hover:bg-ctp-surface1 hover:border-ctp-overlay0 shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)]",
    ghost:
      "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/70",
    danger:
      "bg-ctp-red text-ctp-crust font-semibold hover:bg-ctp-maroon",
  };

  const sizes = {
    sm: "px-3 py-1.5 min-h-[36px] text-xs sm:text-sm",
    md: "px-4 py-2.5 min-h-[44px] text-sm",
    lg: "px-6 py-3 min-h-[48px] text-base",
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface CardProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`bg-ctp-mantle border border-ctp-surface1 rounded-xl p-6 shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] ${className}`}
    >
      {children}
    </div>
  );
}

interface BadgeProps {
  children: React.ReactNode;
  color?: "green" | "yellow" | "peach" | "red" | "blue" | "mauve" | "default";
  size?: "sm" | "md";
  className?: string;
}

export function Badge({
  children,
  color = "default",
  size = "md",
  className = "",
}: BadgeProps) {
  const colors = {
    green: "bg-ctp-green/15 text-ctp-green border-ctp-green/35",
    yellow: "bg-ctp-yellow/15 text-ctp-yellow border-ctp-yellow/35",
    peach: "bg-ctp-peach/15 text-ctp-peach border-ctp-peach/35",
    red: "bg-ctp-red/15 text-ctp-red border-ctp-red/35",
    blue: "bg-ctp-blue/15 text-ctp-blue border-ctp-blue/35",
    mauve: "bg-ctp-mauve/15 text-ctp-mauve border-ctp-mauve/35",
    default: "bg-ctp-surface0/80 text-ctp-subtext1 border-ctp-surface2",
  };

  const sizes = {
    sm: "px-2 py-0.5 text-[11px]",
    md: "px-2.5 py-0.5 text-xs",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-mono font-medium border ${colors[color]} ${sizes[size]} ${className}`}
    >
      {children}
    </span>
  );
}

interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function Textarea({ className = "", ...props }: TextareaProps) {
  return (
    <textarea
      className={`w-full bg-ctp-crust border border-ctp-overlay0 rounded-lg px-3.5 py-3 text-sm text-ctp-text placeholder-ctp-overlay1 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve resize-y ${className}`}
      {...props}
    />
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export function Input({ className = "", ...props }: InputProps) {
  return (
    <input
      className={`w-full min-h-[44px] bg-ctp-crust border border-ctp-overlay0 rounded-lg px-3.5 py-2.5 text-sm text-ctp-text placeholder-ctp-overlay1 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve aria-[invalid=true]:border-ctp-red ${className}`}
      {...props}
    />
  );
}

interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {}

export function Label({ className = "", children, ...props }: LabelProps) {
  return (
    <label
      className={`block text-sm font-medium text-ctp-subtext1 mb-1.5 ${className}`}
      {...props}
    >
      {children}
    </label>
  );
}

interface TableProps {
  children: React.ReactNode;
  className?: string;
}

export function Table({ children, className = "" }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-ctp-surface1 bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]">
      <table className={`w-full text-sm text-left ${className}`}>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-ctp-base/80 text-ctp-subtext0 font-mono text-[11px] uppercase tracking-[0.1em] border-b border-ctp-surface1">
      {children}
    </thead>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-ctp-surface1/70">{children}</tbody>;
}

export function TableRow({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <tr className={`transition-colors duration-150 hover:bg-ctp-base/60 ${className}`}>
      {children}
    </tr>
  );
}

export function TableHead({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <th className={`px-4 py-3 font-medium ${className}`}>{children}</th>;
}

export function TableCell({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td className={`px-4 py-3 text-ctp-text ${className}`}>{children}</td>
  );
}

// ---------------------------------------------------------------------------
// Flight Deck shared primitives
// ---------------------------------------------------------------------------

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  glow?: boolean;
  className?: string;
}

/** Instrument-style page header with eyebrow, display title, subtitle, and actions. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  badge,
  backHref,
  backLabel = "Back",
  glow = true,
  className = "",
}: PageHeaderProps) {
  return (
    <header className={`relative ${className}`}>
      {glow && (
        <div
          aria-hidden="true"
          className="flight-header-glow pointer-events-none absolute -inset-x-4 sm:-inset-x-6 -top-8 bottom-0 -z-10 rounded-3xl"
        />
      )}
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.1em] text-ctp-subtext0 hover:text-ctp-text transition-colors min-h-[44px] sm:min-h-0 mb-1 sm:mb-3 py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve"
        >
          <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 12.5 5.5 8 10 3.5" />
          </svg>
          {backLabel}
        </Link>
      )}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ctp-mauve mb-1.5">
              {eyebrow}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl sm:text-[2.2rem] font-bold leading-[1.08] tracking-[-0.03em] text-ctp-text">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-sm sm:text-base text-ctp-subtext0 mt-2 max-w-2xl leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}

interface PanelProps {
  children: React.ReactNode;
  title?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  tone?: "default" | "peach" | "green" | "mauve" | "red";
  padding?: "none" | "sm" | "md" | "lg";
  className?: string;
}

/** Layered Flight Deck panel with 1px hairline border and subtle inner top highlight. */
export function Panel({
  children,
  title,
  eyebrow,
  action,
  tone = "default",
  padding = "md",
  className = "",
}: PanelProps) {
  const borders = {
    default: "border-ctp-surface1",
    peach: "border-ctp-peach/45",
    green: "border-ctp-green/45",
    mauve: "border-ctp-mauve/45",
    red: "border-ctp-red/45",
  };
  const pads = {
    none: "",
    sm: "p-4",
    md: "p-5 sm:p-6",
    lg: "p-6 sm:p-8",
  };

  return (
    <section
      className={`bg-ctp-mantle border ${borders[tone]} rounded-xl shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] ${pads[padding]} ${className}`}
    >
      {(title || eyebrow || action) && (
        <div className={`flex items-start justify-between gap-3 ${padding === "none" ? "px-5 py-4 border-b border-ctp-surface1" : "mb-4"}`}>
          <div>
            {eyebrow && (
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0">
                {eyebrow}
              </p>
            )}
            {title && (
              <h2 className="font-display text-lg font-semibold tracking-tight text-ctp-text mt-0.5">
                {title}
              </h2>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

interface StatTileProps {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: "default" | "mauve" | "green" | "peach" | "blue" | "red";
  className?: string;
}

/** Telemetry stat tile with mono uppercase label and tabular display readout. */
export function StatTile({
  label,
  value,
  note,
  tone = "default",
  className = "",
}: StatTileProps) {
  const accents = {
    default: "text-ctp-text",
    mauve: "text-ctp-mauve",
    green: "text-ctp-green",
    peach: "text-ctp-peach",
    blue: "text-ctp-blue",
    red: "text-ctp-red",
  };
  const strips = {
    default: "bg-ctp-surface2",
    mauve: "bg-ctp-mauve",
    green: "bg-ctp-green",
    peach: "bg-ctp-peach",
    blue: "bg-ctp-blue",
    red: "bg-ctp-red",
  };

  return (
    <div
      className={`relative overflow-hidden bg-ctp-mantle border border-ctp-surface1 rounded-xl p-4 sm:p-5 shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] ${className}`}
    >
      <span aria-hidden="true" className={`absolute left-0 top-3 bottom-3 w-[2px] rounded-r ${strips[tone]}`} />
      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0">
        {label}
      </div>
      <div className={`mt-2 font-display text-3xl font-bold tracking-tight tabular-nums ${accents[tone]}`}>
        {value}
      </div>
      {note && (
        <div className="mt-1 font-mono text-xs text-ctp-subtext0 tabular-nums">
          {note}
        </div>
      )}
    </div>
  );
}

export type StatusLightState = "idle" | "running" | "needs_you" | "error" | "ok";

interface StatusLightProps {
  state: StatusLightState;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

/** Instrument indicator light; pulses smoothly only while running. */
export function StatusLight({
  state,
  label,
  size = "md",
  className = "",
}: StatusLightProps) {
  const dotSize = size === "sm" ? "w-2 h-2" : "w-2.5 h-2.5";
  const haloSize = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";
  const styles: Record<StatusLightState, { dot: string; halo: string; text: string }> = {
    running: {
      dot: "bg-ctp-green",
      halo: "bg-ctp-green/35 animate-status-breathe",
      text: "text-ctp-green",
    },
    ok: {
      dot: "bg-ctp-green",
      halo: "bg-ctp-green/20",
      text: "text-ctp-green",
    },
    needs_you: {
      dot: "bg-ctp-peach",
      halo: "bg-ctp-peach/25",
      text: "text-ctp-peach",
    },
    error: {
      dot: "bg-ctp-red",
      halo: "bg-ctp-red/25",
      text: "text-ctp-red",
    },
    idle: {
      dot: "bg-ctp-overlay2",
      halo: "bg-ctp-overlay1/15",
      text: "text-ctp-subtext0",
    },
  };
  const s = styles[state];

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className="relative inline-flex items-center justify-center shrink-0" aria-hidden="true">
        <span className={`absolute rounded-full ${haloSize} ${s.halo}`} />
        <span className={`relative rounded-full ${dotSize} ${s.dot}`} />
      </span>
      {label && <span className={`text-sm font-medium ${s.text}`}>{label}</span>}
    </span>
  );
}

export type StatusChipVariant =
  | "applied"
  | "needs_you"
  | "dry_run"
  | "queued"
  | "tailored"
  | "failed"
  | "skipped"
  | "working"
  | "missing"
  | "rejected"
  | "opt_in";

const CHIP_BASE =
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap";

const CHIP_META: Record<StatusChipVariant, { label: string; color: string; dot: string }> = {
  applied: { label: "Applied", color: "bg-ctp-green/15 text-ctp-green border-ctp-green/35", dot: "bg-ctp-green" },
  working: { label: "Working", color: "bg-ctp-green/15 text-ctp-green border-ctp-green/35", dot: "bg-ctp-green" },
  needs_you: { label: "Needs you", color: "bg-ctp-peach/15 text-ctp-peach border-ctp-peach/35", dot: "bg-ctp-peach" },
  opt_in: { label: "Opt-in needed", color: "bg-ctp-peach/15 text-ctp-peach border-ctp-peach/35", dot: "bg-ctp-peach" },
  dry_run: { label: "Dry run", color: "bg-ctp-mauve/15 text-ctp-mauve border-ctp-mauve/35", dot: "bg-ctp-mauve" },
  queued: { label: "Queued", color: "bg-ctp-blue/15 text-ctp-blue border-ctp-blue/35", dot: "bg-ctp-blue" },
  tailored: { label: "Resume ready", color: "bg-ctp-sky/15 text-ctp-sky border-ctp-sky/35", dot: "bg-ctp-sky" },
  failed: { label: "Failed", color: "bg-ctp-red/15 text-ctp-red border-ctp-red/35", dot: "bg-ctp-red" },
  rejected: { label: "Rejected", color: "bg-ctp-red/15 text-ctp-red border-ctp-red/35", dot: "bg-ctp-red" },
  skipped: { label: "Skipped", color: "bg-ctp-surface0/80 text-ctp-subtext1 border-ctp-surface2", dot: "bg-ctp-overlay2" },
  missing: { label: "Not added", color: "bg-ctp-surface0/80 text-ctp-subtext0 border-ctp-surface2", dot: "bg-ctp-overlay1" },
};

export function StatusChip({
  status,
  label,
  className = "",
}: {
  status: StatusChipVariant;
  label?: string;
  className?: string;
}) {
  const m = CHIP_META[status];
  return (
    <span
      className={`${CHIP_BASE} ${m.color} ${className}`}
    >
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
      {label ?? m.label}
    </span>
  );
}

export type SignalChipTone = "good" | "bad" | "info" | "muted";

// Same colour pairs as the status chips above (green, red, blue, neutral).
const SIGNAL_TONE: Record<SignalChipTone, string> = {
  good: CHIP_META.applied.color,
  bad: CHIP_META.failed.color,
  info: CHIP_META.queued.color,
  muted: CHIP_META.skipped.color,
};

/**
 * A fact read from a job listing (visa sponsorship, contract type, likely
 * cap-exempt). Same shape as StatusChip but without the dot, so it does not
 * read as the application's status.
 */
export function SignalChip({
  tone,
  label,
  className = "",
}: {
  tone: SignalChipTone;
  label: string;
  className?: string;
}) {
  return <span className={`${CHIP_BASE} ${SIGNAL_TONE[tone]} ${className}`}>{label}</span>;
}

interface ScoreRingProps {
  score: number | null | undefined;
  size?: number;
  label?: string;
  className?: string;
}

/** SVG ring gauge for ATS / match scores with tabular-nums readout. */
export function ScoreRing({
  score,
  size = 42,
  label = "ATS",
  className = "",
}: ScoreRingProps) {
  const clamped = typeof score === "number" && Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null;
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = clamped === null ? circumference : circumference * (1 - clamped / 100);
  const strokeColor =
    clamped === null
      ? "stroke-ctp-surface2"
      : clamped >= 80
        ? "stroke-ctp-green"
        : clamped >= 60
          ? "stroke-ctp-blue"
          : "stroke-ctp-peach";
  const textColor =
    clamped === null
      ? "text-ctp-subtext0"
      : clamped >= 80
        ? "text-ctp-green"
        : clamped >= 60
          ? "text-ctp-blue"
          : "text-ctp-peach";

  return (
    <div
      className={`inline-flex flex-col items-center gap-0.5 shrink-0 ${className}`}
      title={clamped === null ? `${label}: —` : `${label} score ${clamped}`}
    >
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            className="stroke-ctp-surface0"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            className={`${strokeColor} transition-[stroke-dashoffset] duration-300`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className={`absolute font-mono text-[11px] font-semibold tabular-nums ${textColor}`}>
          {clamped === null ? "—" : clamped}
        </span>
      </div>
      {label && (
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ctp-subtext0">
          {label}
        </span>
      )}
    </div>
  );
}

const MONOGRAM_TONES = [
  "bg-ctp-mauve/15 text-ctp-mauve border-ctp-mauve/30",
  "bg-ctp-blue/15 text-ctp-blue border-ctp-blue/30",
  "bg-ctp-teal/15 text-ctp-teal border-ctp-teal/30",
  "bg-ctp-lavender/15 text-ctp-lavender border-ctp-lavender/30",
  "bg-ctp-peach/15 text-ctp-peach border-ctp-peach/30",
  "bg-ctp-green/15 text-ctp-green border-ctp-green/30",
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Company initial inside a deterministically tinted rounded square. */
export function Monogram({
  name,
  size = "md",
  className = "",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const clean = (name || "?").trim();
  const initial = (clean.charAt(0) || "?").toUpperCase();
  const tone = MONOGRAM_TONES[hashName(clean) % MONOGRAM_TONES.length];
  const dims = {
    sm: "w-8 h-8 text-xs rounded-lg",
    md: "w-10 h-10 text-sm rounded-xl",
    lg: "w-12 h-12 text-base rounded-xl",
  }[size];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 border font-display font-bold select-none ${dims} ${tone} ${className}`}
    >
      {initial}
    </span>
  );
}

/** Empty state with inline vector emblem, concise message, and optional CTA. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center text-center rounded-xl border border-dashed border-ctp-surface2 bg-ctp-mantle/60 px-6 py-12 ${className}`}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-ctp-surface1 bg-ctp-base text-ctp-mauve shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)]">
        {icon || (
          <svg aria-hidden="true" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        )}
      </div>
      <h3 className="font-display text-lg font-semibold text-ctp-text">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-ctp-subtext0 leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Loading placeholder block. */
export function Skeleton({
  className = "",
  variant = "block",
}: {
  className?: string;
  variant?: "line" | "block" | "circle";
}) {
  const shape =
    variant === "circle"
      ? "rounded-full"
      : variant === "line"
        ? "h-4 rounded"
        : "rounded-xl";
  return (
    <div
      aria-hidden="true"
      className={`bg-ctp-surface0/70 animate-pulse ${shape} ${className}`}
    />
  );
}

export type NoticeTone = "info" | "warn" | "error" | "success" | "default" | "ok";

export function Notice({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: NoticeTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const normalized = tone === "default" ? "info" : tone === "ok" ? "success" : tone;
  const styles = {
    info: {
      box: "border-ctp-surface2 bg-ctp-mantle text-ctp-subtext1",
      icon: "text-ctp-blue",
    },
    warn: {
      box: "border-ctp-peach/45 bg-ctp-peach/10 text-ctp-peach",
      icon: "text-ctp-peach",
    },
    error: {
      box: "border-ctp-red/45 bg-ctp-red/10 text-ctp-red",
      icon: "text-ctp-red",
    },
    success: {
      box: "border-ctp-green/45 bg-ctp-green/10 text-ctp-green",
      icon: "text-ctp-green",
    },
  }[normalized];

  return (
    <div
      role={normalized === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${styles.box} ${className}`}
    >
      <svg
        aria-hidden="true"
        className={`w-4 h-4 mt-0.5 shrink-0 ${styles.icon}`}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {normalized === "success" ? (
          <>
            <circle cx="10" cy="10" r="8" />
            <path d="m6.8 10.2 2.2 2.2 4.2-4.4" />
          </>
        ) : normalized === "error" || normalized === "warn" ? (
          <>
            <path d="M10 3.2 17.5 16.5H2.5L10 3.2Z" />
            <path d="M10 8.5v3.5" />
            <circle cx="10" cy="14.2" r="0.5" fill="currentColor" />
          </>
        ) : (
          <>
            <circle cx="10" cy="10" r="8" />
            <path d="M10 9.5v4" />
            <circle cx="10" cy="6.8" r="0.6" fill="currentColor" />
          </>
        )}
      </svg>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export interface StepItem {
  id: string | number;
  label: string;
  description?: string;
}

interface StepperProps {
  steps: StepItem[];
  currentStep: number;
  orientation?: "horizontal" | "vertical";
  onSelectStep?: (stepNumber: number) => void;
  className?: string;
}

/**
 * Accessible step indicator: a vertical rail (nodes joined by a hairline) or a
 * horizontal segmented bar. `currentStep` may be steps.length + 1 to show every step done.
 */
export function Stepper({
  steps,
  currentStep,
  orientation = "horizontal",
  onSelectStep,
  className = "",
}: StepperProps) {
  const shown = Math.min(Math.max(currentStep, 1), steps.length);
  const check = (
    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3.5 8.5 3 3 6-6.5" />
    </svg>
  );

  if (orientation === "vertical") {
    return (
      <nav aria-label="Setup progress" className={className}>
        <ol>
          {steps.map((s, i) => {
            const n = i + 1;
            const state = n < currentStep ? "done" : n === currentStep ? "current" : "todo";
            const clickable = !!onSelectStep && n <= currentStep;
            return (
              <li key={s.id} className="relative" aria-current={state === "current" ? "step" : undefined}>
                {i < steps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-5 top-[38px] -bottom-[6px] w-px -translate-x-1/2 transition-colors duration-200 ${
                      state === "done" ? "bg-ctp-green/50" : "bg-ctp-surface1"
                    }`}
                  />
                )}
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onSelectStep(n)}
                  className={`group w-full flex items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve disabled:cursor-default ${
                    state === "done" ? "hover:bg-ctp-mantle" : ""
                  }`}
                >
                  <span
                    className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums transition-colors duration-200 ${
                      state === "current"
                        ? "border-ctp-mauve bg-ctp-mauve text-ctp-crust ring-4 ring-ctp-mauve/15"
                        : state === "done"
                          ? "border-ctp-green/60 bg-ctp-crust text-ctp-green"
                          : "border-ctp-surface2 bg-ctp-crust text-ctp-subtext0"
                    }`}
                  >
                    {state === "done" ? check : n}
                  </span>
                  <span className="min-w-0 pt-0.5">
                    <span
                      className={`block text-sm leading-5 ${
                        state === "current"
                          ? "font-semibold text-ctp-text"
                          : state === "done"
                            ? "font-medium text-ctp-subtext1 group-hover:text-ctp-text"
                            : "font-medium text-ctp-subtext0"
                      }`}
                    >
                      {s.label}
                    </span>
                    {s.description && (
                      <span className="block text-xs text-ctp-overlay2 mt-0.5">
                        {s.description}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }

  return (
    <nav aria-label="Setup progress" className={className}>
      <div
        className="sr-only"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={shown}
        aria-label={`Step ${shown} of ${steps.length}`}
      />
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const n = i + 1;
          const state = n < currentStep ? "done" : n === currentStep ? "current" : "todo";
          const clickable = !!onSelectStep && n <= currentStep;
          return (
            <li key={s.id} aria-current={state === "current" ? "step" : undefined}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onSelectStep(n)}
                aria-label={`${n}. ${s.label}`}
                className="group block w-full min-h-[44px] rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-4 focus-visible:ring-offset-ctp-crust disabled:cursor-default"
              >
                <span
                  aria-hidden="true"
                  className={`block h-1 rounded-full transition-colors duration-200 ${
                    state === "current" ? "bg-ctp-mauve" : state === "done" ? "bg-ctp-green/60" : "bg-ctp-surface1"
                  }`}
                />
                <span className="mt-2.5 flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      state === "current" ? "text-ctp-mauve" : state === "done" ? "text-ctp-green" : "text-ctp-subtext0"
                    }`}
                  >
                    {String(n).padStart(2, "0")}
                  </span>
                  <span
                    className={`hidden sm:block truncate text-sm ${
                      state === "current"
                        ? "font-semibold text-ctp-text"
                        : state === "done"
                          ? "font-medium text-ctp-subtext1 group-hover:text-ctp-text"
                          : "font-medium text-ctp-subtext0"
                    }`}
                  >
                    {s.label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {currentStep <= steps.length && (
        <p className="sm:hidden mt-1 text-sm font-semibold text-ctp-text">
          {steps[shown - 1]?.label}
        </p>
      )}
    </nav>
  );
}
