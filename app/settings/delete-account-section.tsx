"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Input, Label, Notice } from "@/components/ui";
import { BusyRing, IconTile, INSET, LABEL, TEXT_LINK } from "@/components/settings-kit";

const WORD = "DELETE";

export function DeleteAccountSection() {
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    if (typed !== WORD) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: WORD }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not delete your account. Try again.");
        setDeleting(false);
        return;
      }
      // Signed out by the server; a full load resets the page state.
      window.location.assign("/");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setDeleting(false);
    }
  }

  return (
    <section
      aria-labelledby="delete-account-title"
      className={`overflow-hidden rounded-xl border border-ctp-red/45 bg-ctp-mantle ${INSET}`}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <IconTile name="trash" tone="red" />
          <div>
            <p className={LABEL}>Danger zone</p>
            <h2 id="delete-account-title" className="font-display text-lg font-semibold tracking-tight text-ctp-red">
              Delete my account
            </h2>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-ctp-subtext0">
          This deletes your account and everything Hireloop keeps about you: your resume and preferences, form answers,
          saved jobs, applications with their tailored resumes, PDFs and screenshots, saved AI keys and settings. It
          happens at once and cannot be undone. Applications already sent to employers stay with them.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ctp-subtext0">
          See the{" "}
          <Link href="/privacy" className={TEXT_LINK}>
            privacy page
          </Link>{" "}
          for what is stored.
        </p>
      </div>
      <div className="border-t border-ctp-red/25 bg-ctp-red/[0.04] p-5 sm:p-6">
        <Label htmlFor="delete-confirm">
          Type <span className="font-mono font-semibold tracking-[0.08em] text-ctp-red">{WORD}</span> to confirm
        </Label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            id="delete-confirm"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={deleting}
            className="font-mono tracking-[0.08em] focus:!border-ctp-red focus:!ring-ctp-red/50 disabled:opacity-50 sm:max-w-[240px]"
          />
          <Button
            variant="danger"
            className="w-full whitespace-nowrap sm:w-auto"
            onClick={handleDelete}
            disabled={typed !== WORD || deleting}
          >
            {deleting && <BusyRing />}
            {deleting ? "Deleting..." : "Delete my account and data"}
          </Button>
        </div>
        {error && (
          <Notice tone="error" className="mt-3">
            {error}
          </Notice>
        )}
      </div>
    </section>
  );
}
