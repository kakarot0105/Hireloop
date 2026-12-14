"use client";

import React from "react";

// Small pieces shared by the Autopilot pages. They follow components/ui.tsx.

export function Select({
  className = "",
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full bg-ctp-base border border-ctp-surface1 rounded-lg px-3 py-2.5 text-ctp-text focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? "bg-ctp-green border-ctp-green" : "bg-ctp-surface1 border-ctp-surface1"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-ctp-base shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  children,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  children: React.ReactNode;
  id: string;
}) {
  return (
    <label htmlFor={id} className="flex items-start gap-3 cursor-pointer text-sm text-ctp-text">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[#cba6f7] focus:ring-2 focus:ring-ctp-mauve/50"
      />
      <span>{children}</span>
    </label>
  );
}

export function Spinner() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function Notice({
  tone = "default",
  children,
}: {
  tone?: "default" | "warn" | "error" | "ok";
  children: React.ReactNode;
}) {
  const tones = {
    default: "border-ctp-surface1 bg-ctp-surface0 text-ctp-subtext0",
    warn: "border-ctp-yellow/40 bg-ctp-yellow/10 text-ctp-yellow",
    error: "border-ctp-red/40 bg-ctp-red/10 text-ctp-red",
    ok: "border-ctp-green/40 bg-ctp-green/10 text-ctp-green",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}
