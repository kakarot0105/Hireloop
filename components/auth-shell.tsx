import React from "react";
import { StatusLight } from "@/components/ui";

// Shared layout for sign in, sign up, forgot password and reset password:
// a brand panel beside the form from `lg`, a single column below it.

const STATIONS = [
  { x: 80, label: "Tailor", tone: "mauve" },
  { x: 200, label: "Check", tone: "mauve" },
  { x: 320, label: "Apply", tone: "green" },
] as const;

/** A resume travelling through Tailor, Check and Apply. Plays once, then rests at Apply. */
function PipelineMotif() {
  return (
    <svg
      viewBox="28 0 344 136"
      className="w-full max-w-[480px]"
      role="img"
      aria-label="A resume moving through three steps: Tailor, Check, Apply"
    >
      {/* Rail */}
      <path d="M28 84H372" className="stroke-ctp-surface2" strokeWidth="1" />
      <path
        d="M28 84H320"
        pathLength={1}
        className="auth-rail stroke-ctp-mauve"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Stations */}
      {STATIONS.map((s, i) => (
        <g key={s.label}>
          <circle cx={s.x} cy={84} r={7} className="fill-ctp-mantle stroke-ctp-overlay0" strokeWidth="1" />
          <g className={`auth-station auth-station-${i + 1}`}>
            <circle
              cx={s.x}
              cy={84}
              r={11}
              className={s.tone === "green" ? "fill-ctp-green/20" : "fill-ctp-mauve/20"}
            />
            <circle cx={s.x} cy={84} r={4} className={s.tone === "green" ? "fill-ctp-green" : "fill-ctp-mauve"} />
          </g>
          <text
            x={s.x}
            y={120}
            textAnchor="middle"
            className="fill-ctp-subtext0 font-mono uppercase"
            fontSize="11"
            letterSpacing="1.4"
          >
            <tspan className="fill-ctp-overlay2">{`0${i + 1} `}</tspan>
            {s.label}
          </text>
        </g>
      ))}
      {/* The resume */}
      <g className="auth-doc">
        <rect x={29} y={22} width={22} height={28} rx={3} className="fill-ctp-base stroke-ctp-subtext0" strokeWidth="1" />
        <path d="M34 30h8M34 35h12M34 40h12M34 45h7" className="stroke-ctp-mauve" strokeWidth="1.25" strokeLinecap="round" />
        <path d="M40 54v18" className="stroke-ctp-surface2" strokeWidth="1" strokeDasharray="2 3" />
      </g>
    </svg>
  );
}

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel (desktop only; the top bar carries the wordmark on smaller screens) */}
      <aside className="relative hidden overflow-hidden border-r border-ctp-surface1 bg-ctp-mantle lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div aria-hidden="true" className="flight-brand-glow pointer-events-none absolute inset-0" />
        <div className="relative animate-enter">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ctp-subtext0">
            Job applications, handled for you
          </p>
          <p className="mt-4 font-display text-5xl font-semibold tracking-tight text-ctp-text xl:text-6xl">
            Hireloop
          </p>
          <p className="mt-6 max-w-sm text-lg leading-relaxed text-ctp-subtext1">
            Tell it the jobs you want. It finds them, tailors your resume and applies.
          </p>
        </div>

        <div className="relative animate-enter enter-delay-2 py-12">
          <PipelineMotif />
        </div>

        <div className="relative animate-enter enter-delay-4 flex items-center gap-3 border-t border-ctp-surface1 pt-6">
          <StatusLight state="ok" size="sm" />
          <p className="font-mono text-xs text-ctp-subtext0">Checks for new jobs every 15 minutes</p>
        </div>
      </aside>

      {/* Form panel */}
      <div className="relative flex items-start justify-center px-4 py-10 sm:px-6 sm:py-16 lg:items-center lg:py-12">
        <div
          aria-hidden="true"
          className="flight-header-glow pointer-events-none absolute inset-x-0 top-0 h-48 lg:hidden"
        />
        <div className="relative w-full max-w-[400px]">
          <header className="animate-enter mb-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ctp-mauve">{eyebrow}</p>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ctp-text sm:text-4xl">
              {title}
            </h1>
            {subtitle && <p className="mt-3 text-base leading-relaxed text-ctp-subtext0">{subtitle}</p>}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Text link used inside the auth forms. The padding keeps a 44 px tap height without moving the line. */
export const AUTH_LINK =
  "-my-3 inline-block rounded py-3 font-medium text-ctp-mauve underline-offset-4 transition-colors duration-150 hover:text-ctp-lavender hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve";

/** Inline message under a field. */
export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-2 flex items-start gap-2 text-sm text-ctp-red">
      <svg
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="10" cy="10" r="8" />
        <path d="M10 6.5v4" />
        <circle cx="10" cy="13.6" r="0.5" fill="currentColor" />
      </svg>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** "or" rule between the sign-in services and the email form. */
export function AuthDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3" role="presentation">
      <span className="h-px flex-1 bg-ctp-surface1" />
      <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ctp-subtext0">{children}</span>
      <span className="h-px flex-1 bg-ctp-surface1" />
    </div>
  );
}

const OAUTH_BUTTON =
  "flex min-h-[48px] w-full items-center justify-center gap-3 rounded-lg border border-ctp-surface2 bg-ctp-mantle px-4 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 hover:border-ctp-overlay0 hover:bg-ctp-surface0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust disabled:cursor-not-allowed disabled:opacity-50";

/** The two sign-in service buttons, with the page's own wording. */
export function OAuthButtons({
  githubLabel,
  googleLabel,
  disabled,
  onSelect,
}: {
  githubLabel: string;
  googleLabel: string;
  disabled?: boolean;
  onSelect: (provider: "github" | "google") => void;
}) {
  return (
    <div className="grid gap-3">
      <button type="button" onClick={() => onSelect("github")} disabled={disabled} className={OAUTH_BUTTON}>
        <svg aria-hidden="true" className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
        </svg>
        {githubLabel}
      </button>
      <button type="button" onClick={() => onSelect("google")} disabled={disabled} className={OAUTH_BUTTON}>
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
        {googleLabel}
      </button>
    </div>
  );
}

/** Result box (link sent, password changed, link expired). */
export function AuthResult({
  tone,
  role,
  children,
}: {
  tone: "success" | "warn";
  role: "status" | "alert";
  children: React.ReactNode;
}) {
  const color = tone === "success" ? "text-ctp-green" : "text-ctp-peach";
  const rail = tone === "success" ? "bg-ctp-green" : "bg-ctp-peach";
  return (
    <div
      role={role}
      className="animate-enter enter-delay-1 relative overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-mantle p-6 pl-7 text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]"
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-[3px] ${rail}`} />
      <svg
        aria-hidden="true"
        className={`mb-4 h-8 w-8 ${color}`}
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {tone === "success" ? (
          <>
            <circle cx="16" cy="16" r="13" className="opacity-40" />
            <path d="m10.5 16.5 3.8 3.8 7.2-7.8" pathLength={1} className="animate-draw" />
          </>
        ) : (
          <>
            <circle cx="16" cy="16" r="13" className="opacity-40" />
            <path d="M16 9.5V17" />
            <circle cx="16" cy="21.5" r="0.75" fill="currentColor" />
          </>
        )}
      </svg>
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}
