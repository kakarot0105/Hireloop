import React from "react";

// Small pieces shared by Settings, Privacy, Profile and the older Dashboard.
// No hooks and no "use client", so the server-rendered privacy page can use them too.

/** Section label: small uppercase mono with wide tracking. */
export const LABEL = "font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0";

/** Inset top highlight used by every layered surface. */
export const INSET = "shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]";

/** A link that looks like the secondary button (no button inside the link). */
export const LINK_BUTTON =
  "inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-ctp-surface2 bg-ctp-surface0 px-4 py-2.5 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 hover:border-ctp-overlay0 hover:bg-ctp-surface1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust";

/** A link that looks like the primary button. */
export const LINK_PRIMARY =
  "inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-ctp-mauve px-4 py-2.5 text-sm font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-colors duration-150 hover:bg-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust";

/** Inline text link inside running text. */
export const TEXT_LINK =
  "rounded-sm text-ctp-mauve underline decoration-ctp-mauve/40 underline-offset-4 transition-colors duration-150 hover:text-ctp-lavender hover:decoration-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve";

/** Small chip-sized action: 44 px tall on phones, 32 px from sm up. */
export const CHIP_BUTTON =
  "inline-flex h-11 sm:h-8 items-center gap-1.5 rounded-lg border px-3 font-mono text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve";

/** Staggered entrance: use with the animate-enter class. */
export const enter = (i: number) => ({ style: { animationDelay: `${i * 50}ms` } });

const PATHS = {
  cpu: (
    <>
      <rect x="4" y="4" width="8" height="8" rx="1.5" />
      <path d="M6.5 6.5h3v3h-3zM6 1.75V4M10 1.75V4M6 12v2.25M10 12v2.25M1.75 6H4M1.75 10H4M12 6h2.25M12 10h2.25" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3.5 3.5" />
    </>
  ),
  bell: <path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.25 1.5H2.75L4 10.5ZM6.5 14h3" />,
  doc: <path d="M4.5 2h4.6L12 4.9V13a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM8.75 2v3.25H12M6 8.5h4M6 11h4" />,
  target: (
    <>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="3" />
      <circle cx="8" cy="8" r="0.6" fill="currentColor" />
    </>
  ),
  clip: <path d="M13 7.4 8.1 12.3a3.1 3.1 0 0 1-4.4-4.4l5.2-5.2a2.05 2.05 0 0 1 2.9 2.9L6.6 10.8a1 1 0 0 1-1.45-1.45L9.9 4.6" />,
  arrow: <path d="M3 8h10M9 4l4 4-4 4" />,
  check: <path d="m3.5 8.5 3 3 6-6.5" />,
  external: <path d="M6 3.5h6.5V10M12.5 3.5l-9 9" />,
  bulb: <path d="M6 12.5h4M6.75 14.5h2.5M8 1.5a4.5 4.5 0 0 0-2.7 8.1c.45.34.7.8.7 1.3v.1h4v-.1c0-.5.25-.96.7-1.3A4.5 4.5 0 0 0 8 1.5Z" />,
  shield: <path d="M8 1.75 13 3.6V7.5c0 3.1-2.1 5.4-5 6.75C5.1 12.9 3 10.6 3 7.5V3.6l5-1.85Z" />,
  key: (
    <>
      <circle cx="5.5" cy="10.5" r="3" />
      <path d="m7.6 8.4 5.9-5.9M11.5 4.5l1.75 1.75M9.75 6.25l1.25 1.25" />
    </>
  ),
  list: <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />,
  alert: (
    <>
      <path d="M8 2.5 14.25 13.5H1.75L8 2.5Z" />
      <path d="M8 6.75v3" />
      <circle cx="8" cy="11.75" r="0.5" fill="currentColor" />
    </>
  ),
  trash: <path d="M2.75 4.25h10.5M6.25 4.25V2.75h3.5v1.5M4 4.25l.6 8.6a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8.6M6.75 7v4M9.25 7v4" />,
  upload: <path d="M8 10.5v-8M4.75 5.75 8 2.5l3.25 3.25M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />,
} as const;

export type KitIconName = keyof typeof PATHS;

/** Inline 16 px stroke icon. */
export function KitIcon({ name, className = "h-4 w-4" }: { name: KitIconName; className?: string }) {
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
      {PATHS[name]}
    </svg>
  );
}

/** Icon in a small tinted tile, used beside a panel title. */
export function IconTile({ name, tone = "mauve" }: { name: KitIconName; tone?: "mauve" | "red" | "green" }) {
  const tones = {
    mauve: "text-ctp-mauve",
    red: "text-ctp-red",
    green: "text-ctp-green",
  };
  return (
    <span
      aria-hidden="true"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ctp-surface1 bg-ctp-base shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] ${tones[tone]}`}
    >
      <KitIcon name={name} className="h-[18px] w-[18px]" />
    </span>
  );
}

/** Green "saved" mark with a tick, sized to sit inside a label line. */
export function SavedMark({ children = "Saved", className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-ctp-green/35 bg-ctp-green/15 px-2 py-0.5 align-middle font-mono text-[11px] font-medium leading-4 text-ctp-green ${className}`}
    >
      <KitIcon name="check" className="h-3 w-3" />
      {children}
    </span>
  );
}

/** Small spinning ring for in-button and inline progress. */
export function BusyRing({ className = "border-ctp-crust/40 border-t-ctp-crust" }: { className?: string }) {
  return <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 animate-spin ${className}`} />;
}

/** Section heading row: mono label, hairline rule, optional note on the right. */
export function SectionRule({ label, aside, className = "" }: { label: string; aside?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <p className={LABEL}>{label}</p>
      <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
      {aside}
    </div>
  );
}

/** "or" divider between two alternatives. */
export function OrRule({ children = "OR" }: { children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ctp-subtext0">{children}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
    </div>
  );
}

export interface SegItem<K extends string> {
  key: K;
  label: string;
  icon?: KitIconName;
  count?: number;
}

/**
 * Segmented control for switching views on one page. Buttons keep aria-pressed;
 * every segment is at least 44 px tall.
 */
export function SegTabs<K extends string>({
  items,
  value,
  onChange,
  label,
  full = false,
  className = "",
}: {
  items: SegItem<K>[];
  value: K;
  onChange: (key: K) => void;
  label: string;
  full?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${full ? "grid w-full" : "inline-grid max-w-full"} grid-flow-col auto-cols-fr gap-1 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-1 ${INSET} ${className}`}
    >
      {items.map((t) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(t.key)}
            className={`relative inline-flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-lg px-2 sm:px-4 text-[13px] sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve ${
              active
                ? "bg-ctp-surface0 text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.08)] ring-1 ring-inset ring-ctp-surface2"
                : "text-ctp-subtext0 hover:bg-ctp-base hover:text-ctp-text"
            }`}
          >
            {t.icon && <KitIcon name={t.icon} className={`hidden sm:block h-4 w-4 ${active ? "text-ctp-mauve" : ""}`} />}
            <span className="truncate">{t.label}</span>
            {typeof t.count === "number" && (
              <span
                className={`rounded-full px-1.5 py-px font-mono text-[11px] tabular-nums ${
                  active ? "bg-ctp-mauve/15 text-ctp-mauve" : "bg-ctp-surface0 text-ctp-subtext1"
                }`}
              >
                {t.count}
              </span>
            )}
            {active && <span aria-hidden="true" className="absolute inset-x-4 -bottom-px h-0.5 rounded-full bg-ctp-mauve" />}
          </button>
        );
      })}
    </div>
  );
}
