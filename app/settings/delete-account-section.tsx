"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, Label } from "@/components/ui";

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
    <Card className="mt-6 !p-6 border-ctp-red/50">
      <section aria-labelledby="delete-account-title">
        <h2 id="delete-account-title" className="text-lg font-semibold text-ctp-red">
          Delete my account
        </h2>
        <p className="text-sm text-ctp-subtext0 mt-2">
          This deletes your account and everything Hireloop keeps about you: your resume and preferences, form answers,
          saved jobs, applications with their tailored resumes, PDFs and screenshots, saved AI keys and settings. It
          happens at once and cannot be undone. Applications already sent to employers stay with them.
        </p>
        <p className="text-sm text-ctp-subtext0 mt-2">
          See the{" "}
          <Link href="/privacy" className="text-ctp-mauve hover:underline">
            privacy page
          </Link>{" "}
          for what is stored.
        </p>
        <div className="mt-4 max-w-xs">
          <Label htmlFor="delete-confirm">Type {WORD} to confirm</Label>
          <input
            id="delete-confirm"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={deleting}
            className="w-full px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text focus:outline-none focus:ring-2 focus:ring-ctp-red/50 disabled:opacity-50"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-ctp-red mt-3">
            {error}
          </p>
        )}
        <Button variant="danger" className="mt-4" onClick={handleDelete} disabled={typed !== WORD || deleting}>
          {deleting ? "Deleting..." : "Delete my account and data"}
        </Button>
      </section>
    </Card>
  );
}
