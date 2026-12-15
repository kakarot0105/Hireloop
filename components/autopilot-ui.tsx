"use client";

import React from "react";
export { Notice } from "@/components/ui";

// Small pieces shared by the Autopilot pages. They follow components/ui.tsx.

export function Select({
  className = "",
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full min-h-[44px] bg-ctp-crust border border-ctp-overlay0/80 rounded-lg px-3.5 py-2.5 text-sm text-ctp-text transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve ${className}`}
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
  size = "md",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  size?: "md" | "lg";
}) {
  const lg = size === "lg";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex ${lg ? "h-11 w-20" : "h-7 w-12"} shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? "bg-ctp-green border-ctp-green" : "bg-ctp-surface0 border-ctp-overlay0"
      }`}
    >
      <span
        className={`inline-block rounded-full bg-ctp-crust shadow transition-transform duration-150 ${
          lg ? "h-9 w-9" : "h-5 w-5"
        } ${checked ? (lg ? "translate-x-[38px]" : "translate-x-6") : "translate-x-1"}`}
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
    <label htmlFor={id} className="flex items-start gap-3 cursor-pointer text-sm text-ctp-text leading-relaxed">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 rounded accent-[#cba6f7] focus:ring-2 focus:ring-ctp-mauve/50"
      />
      <span>{children}</span>
    </label>
  );
}

export function Spinner() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Loading">
      <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
