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
  // The button is the 44 px tall tap target; the track inside it carries the look.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex h-11 shrink-0 items-center rounded-full focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span
        className={`relative inline-flex ${lg ? "h-11 w-20" : "h-7 w-12"} items-center rounded-full border transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-ctp-mauve group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-ctp-crust ${
          checked ? "bg-ctp-green border-ctp-green" : "bg-ctp-surface0 border-ctp-overlay0"
        }`}
      >
        <span
          className={`inline-block rounded-full bg-ctp-crust shadow transition-transform duration-150 ${
            lg ? "h-9 w-9" : "h-5 w-5"
          } ${checked ? (lg ? "translate-x-[38px]" : "translate-x-6") : "translate-x-1"}`}
        />
      </span>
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
  // The whole label is the tap target (at least 44 px tall); the box is drawn, the input stays native.
  return (
    <label htmlFor={id} className="flex min-h-[44px] items-start gap-3 cursor-pointer text-sm text-ctp-text leading-relaxed">
      <span className="relative mt-0.5 flex h-5 w-5 shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer h-5 w-5 cursor-pointer appearance-none rounded-md border border-ctp-overlay0 bg-ctp-crust transition-colors duration-150 checked:border-ctp-mauve checked:bg-ctp-mauve focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle"
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-5 w-5 text-ctp-crust opacity-0 transition-opacity duration-150 peer-checked:opacity-100"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5.5 10.5 3 3 6-6.5" />
        </svg>
      </span>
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
