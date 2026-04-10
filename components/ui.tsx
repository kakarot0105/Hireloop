"use client";

import React from "react";

// Button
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
    "inline-flex items-center justify-center font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50 disabled:cursor-not-allowed";

  const variants = {
    primary: "bg-ctp-mauve text-ctp-base hover:bg-ctp-mauve/80",
    secondary:
      "bg-ctp-surface0 text-ctp-text border border-ctp-surface1 hover:bg-ctp-surface1",
    ghost: "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0",
    danger: "bg-ctp-red text-ctp-base hover:bg-ctp-red/80",
  };

  const sizes = {
    sm: "px-3 py-1.5 text-sm",
    md: "px-4 py-2 text-sm",
    lg: "px-6 py-3 text-base",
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

// Card
interface CardProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`bg-ctp-surface0 border border-ctp-surface1 rounded-xl p-6 ${className}`}
    >
      {children}
    </div>
  );
}

// Badge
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
    green: "bg-ctp-green/20 text-ctp-green border-ctp-green/30",
    yellow: "bg-ctp-yellow/20 text-ctp-yellow border-ctp-yellow/30",
    peach: "bg-ctp-peach/20 text-ctp-peach border-ctp-peach/30",
    red: "bg-ctp-red/20 text-ctp-red border-ctp-red/30",
    blue: "bg-ctp-blue/20 text-ctp-blue border-ctp-blue/30",
    mauve: "bg-ctp-mauve/20 text-ctp-mauve border-ctp-mauve/30",
    default:
      "bg-ctp-surface1/50 text-ctp-subtext0 border-ctp-surface1",
  };

  const sizes = {
    sm: "px-1.5 py-0.5 text-[10px]",
    md: "px-2.5 py-0.5 text-xs",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium border ${colors[color]} ${sizes[size]} ${className}`}
    >
      {children}
    </span>
  );
}

// Textarea
interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function Textarea({ className = "", ...props }: TextareaProps) {
  return (
    <textarea
      className={`w-full bg-ctp-base border border-ctp-surface1 rounded-lg px-4 py-3 text-ctp-text placeholder-ctp-overlay0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve resize-y ${className}`}
      {...props}
    />
  );
}

// Input
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export function Input({ className = "", ...props }: InputProps) {
  return (
    <input
      className={`w-full bg-ctp-base border border-ctp-surface1 rounded-lg px-4 py-2.5 text-ctp-text placeholder-ctp-overlay0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 focus:border-ctp-mauve ${className}`}
      {...props}
    />
  );
}

// Label
interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {}

export function Label({ className = "", children, ...props }: LabelProps) {
  return (
    <label
      className={`block text-sm font-medium text-ctp-subtext0 mb-1.5 ${className}`}
      {...props}
    >
      {children}
    </label>
  );
}

// Table
interface TableProps {
  children: React.ReactNode;
  className?: string;
}

export function Table({ children, className = "" }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-ctp-surface1">
      <table className={`w-full text-sm text-left ${className}`}>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-ctp-surface0 text-ctp-subtext0 text-xs uppercase tracking-wider">
      {children}
    </thead>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-ctp-surface1">{children}</tbody>;
}

export function TableRow({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <tr className={`bg-ctp-base hover:bg-ctp-surface0/50 ${className}`}>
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
