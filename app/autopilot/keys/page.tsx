"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Input, Label, PageHeader, Panel, Skeleton, StatusChip, StatusLight, type StatusLightState } from "@/components/ui";
import { Checkbox, Notice } from "@/components/autopilot-ui";
import { PROVIDERS, type ProviderInfo } from "@/lib/ai-providers";

interface KeyState {
  provider: string;
  saved: boolean;
  lastOkAt: string | null;
  lastError: string | null;
}

interface RouterState {
  hasOwnKeys: boolean;
  tailoredCount: number;
  sharedAppsPerDay: number;
  freeApplicationsLeft: number;
  sharedLimitReason: "user_daily_limit" | "site_daily_cap" | null;
  needsKeys: boolean;
  usingSharedPool: boolean;
}

interface KeysView {
  keys: KeyState[];
  router: RouterState;
  geminiOptIn: boolean;
  isOwner?: boolean;
}

const GOAL = 100;

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Saved and its last test passed (no error since). */
function working(k: KeyState | undefined): boolean {
  return !!k && k.saved && !!k.lastOkAt && !k.lastError;
}

function ProviderCard({
  p,
  state,
  geminiOptIn,
  onOptIn,
  onChange,
}: {
  p: ProviderInfo;
  state: KeyState | undefined;
  geminiOptIn: boolean;
  onOptIn: (v: boolean) => Promise<{ error?: string } | undefined>;
  onChange: (v: KeysView) => void;
}) {
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "remove">("");
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const blockedByOptIn = p.optIn && !geminiOptIn;
  const ok = working(state) && (!p.optIn || geminiOptIn);

  async function handleOptIn(v: boolean) {
    const result = await onOptIn(v);
    if (result?.error) {
      setMsg({ tone: "error", text: result.error });
    }
  }

  async function save() {
    setBusy("save");
    setMsg(null);
    try {
      const res = await fetch("/api/autopilot/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: p.id, key, ...(p.keyFormat === "custom" ? { baseUrl, model } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.keys) onChange(data);
      if (!res.ok) {
        if (res.status === 401) {
          setMsg({ tone: "error", text: "You are signed out. Sign in again." });
          return;
        }
        setMsg({ tone: "error", text: `Not saved. ${data.error || "The key test failed."}` });
        return;
      }
      setKey("");
      setMsg({ tone: "ok", text: "Key tested and saved." });
    } catch {
      setMsg({ tone: "error", text: "Not saved. Check your connection and try again." });
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    setBusy("remove");
    setMsg(null);
    try {
      const res = await fetch(`/api/autopilot/keys?provider=${encodeURIComponent(p.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (data.keys) onChange(data);
      setMsg(res.ok ? { tone: "ok", text: "Key removed." } : { tone: "error", text: data.error || "Could not remove the key." });
    } finally {
      setBusy("");
    }
  }

  const light: StatusLightState = p.keyless
    ? "idle"
    : ok
      ? "ok"
      : state?.saved && blockedByOptIn
        ? "needs_you"
        : state?.saved && state.lastError
          ? "error"
          : "idle";
  const frame = ok ? "border-ctp-green/45" : light === "error" ? "border-ctp-red/45" : "border-ctp-surface1";

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-xl border bg-ctp-mantle shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)] transition-colors duration-200 ${frame}`}
    >
      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <StatusLight state={light} className="mt-[7px]" />
              <h2 className="font-display text-lg font-semibold leading-6 tracking-tight text-ctp-text">{p.name}</h2>
            </div>
            <div className="shrink-0 pt-0.5">
              {p.keyless ? (
                <StatusChip status="missing" label="Built in" />
              ) : ok ? (
                <StatusChip status="working" />
              ) : state?.saved && blockedByOptIn ? (
                <StatusChip status="opt_in" />
              ) : state?.saved && state.lastError ? (
                <StatusChip status="rejected" label="Error" />
              ) : state?.saved ? (
                <StatusChip status="missing" label="Saved" />
              ) : (
                <StatusChip status="missing" />
              )}
            </div>
          </div>
          <p className="mt-2 font-mono text-xs tabular-nums text-ctp-subtext0">
            {p.keyless
              ? "Built in, no key needed"
              : p.appsPerDay > 0
                ? `About ${p.appsPerDay} applications a day`
                : "No daily figure published"}
          </p>
          {p.trainsOnPrompts && (
            <p className="mt-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ctp-surface2 bg-ctp-surface0/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-ctp-subtext1">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ctp-peach" />
                May train on prompts
              </span>
            </p>
          )}
        </div>

        <p className="text-sm leading-relaxed text-ctp-subtext0">{p.note}</p>

        {!p.keyless && (
          <ol role="list" className="space-y-2">
            {p.steps.map((s, i) => (
              <li key={s} className="flex gap-3 text-sm leading-6 text-ctp-text">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ctp-surface2 bg-ctp-base font-mono text-[11px] tabular-nums text-ctp-subtext1"
                >
                  {i + 1}
                </span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
        )}
        {p.signupUrl && (
          <a
            href={p.signupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded text-sm font-medium text-ctp-mauve transition-colors duration-150 hover:text-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve sm:min-h-0"
          >
            Get a {p.name.replace(/ \(.*\)$/, "")} key
            <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 3.5h6.5V10M12.5 3.5l-9 9" />
            </svg>
          </a>
        )}
      </div>

      {!p.keyless && (
        <div className="flex flex-col gap-4 border-t border-ctp-surface1 bg-ctp-crust/40 p-5 sm:p-6">
          <p className="break-words font-mono text-xs leading-5 text-ctp-subtext0" aria-live="polite">
            {state?.saved
              ? [
                  "Saved",
                  state.lastOkAt ? `last worked ${fmtDate(state.lastOkAt)}` : "",
                  state.lastError ? `last error: ${state.lastError}` : "",
                ]
                  .filter(Boolean)
                  .join(", ")
              : "No key saved"}
          </p>

          {p.optIn && (
            <div className="rounded-lg border border-ctp-peach/45 bg-ctp-peach/10 px-3 py-1">
              <Checkbox id={`optin-${p.id}`} checked={geminiOptIn} onChange={handleOptIn}>
                I accept that Google may read my resume text to improve its products.
              </Checkbox>
              {blockedByOptIn && <p className="pb-2 pl-8 text-xs text-ctp-subtext1">Saving is off until you tick this.</p>}
            </div>
          )}

          {p.keyFormat === "custom" && (
            <div className="grid gap-4">
              <div>
                <Label htmlFor={`base-${p.id}`}>Base URL</Label>
                <Input
                  id={`base-${p.id}`}
                  className="font-mono"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.example.com/v1"
                />
              </div>
              <div>
                <Label htmlFor={`model-${p.id}`}>Model id</Label>
                <Input id={`model-${p.id}`} className="font-mono" value={model} onChange={(e) => setModel(e.target.value)} placeholder="model-name" />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor={`key-${p.id}`}>{p.keyFormat === "accountId:token" ? "Account ID and token (accountId:token)" : "API key"}</Label>
            <div className="flex flex-col gap-2">
              <Input
                id={`key-${p.id}`}
                type="password"
                autoComplete="off"
                spellCheck={false}
                className="font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal disabled:cursor-not-allowed disabled:opacity-60"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={state?.saved ? "Paste a new key to replace it" : "Paste your key"}
                disabled={blockedByOptIn}
              />
              <div className="flex gap-2">
                <Button className="flex-1 whitespace-nowrap" onClick={save} disabled={!key.trim() || busy !== "" || blockedByOptIn}>
                  {busy === "save" && <BusyDot className="border-ctp-crust/40 border-t-ctp-crust" />}
                  {busy === "save" ? "Testing..." : "Test and save"}
                </Button>
                {state?.saved && (
                  <Button variant="secondary" className="whitespace-nowrap" onClick={remove} disabled={busy !== ""}>
                    {busy === "remove" && <BusyDot className="border-ctp-text/30 border-t-ctp-text" />}
                    {busy === "remove" ? "Removing..." : "Remove"}
                  </Button>
                )}
              </div>
            </div>
          </div>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        </div>
      )}
    </article>
  );
}

function BusyDot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 animate-spin ${className}`} />;
}

const LABEL = "font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0";
const enter = (i: number) => ({ style: { animationDelay: `${i * 50}ms` } });

function KeysSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-40 !h-3" />
      <Skeleton variant="line" className="mt-4 w-24 !h-3" />
      <Skeleton variant="line" className="mt-3 w-40 !h-9" />
      <Skeleton variant="line" className="mt-3 w-full max-w-2xl" />
      <Skeleton variant="line" className="mt-2 w-2/3 max-w-xl" />
      <Skeleton className="mt-8 h-40" />
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-80" />
        ))}
      </div>
    </div>
  );
}

export default function KeysPage() {
  const router = useRouter();
  const [view, setView] = useState<KeysView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/autopilot/keys")
      .then((r) => {
        if (r.status === 401) {
          router.push("/login");
          return null;
        }
        return r.ok ? r.json() : Promise.reject();
      })
      .then((d) => d && setView(d))
      .catch(() => setError("Could not load your keys. Reload the page to try again."));
  }, [router]);

  async function setOptIn(v: boolean): Promise<{ error?: string } | undefined> {
    try {
      const res = await fetch("/api/autopilot/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geminiOptIn: v }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.keys) setView(data);
      if (!res.ok) {
        return { error: data.error || "Could not update the opt-in. Try again." };
      }
    } catch {
      return { error: "Could not update the opt-in. Check your connection." };
    }
  }

  if (error) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <PageHeader eyebrow="Run Hireloop" title="AI keys" backHref="/autopilot" backLabel="Back to Run Hireloop" className="animate-enter" />
        <Notice tone="error" className="mt-8">
          {error}
        </Notice>
      </div>
    );
  }
  if (!view) return <KeysSkeleton />;

  const byId = new Map(view.keys.map((k) => [k.provider, k]));
  const perDay = PROVIDERS.filter((p) => !p.keyless && working(byId.get(p.id)) && (!p.optIn || view.geminiOptIn)).reduce((sum, p) => sum + p.appsPerDay, 0);
  const pct = Math.min(100, (perDay / GOAL) * 100);
  const r = view.router;
  const keyed = PROVIDERS.filter((p) => !p.keyless);
  const workingCount = keyed.filter((p) => working(byId.get(p.id)) && (!p.optIn || view.geminiOptIn)).length;
  const freePct = r.sharedAppsPerDay > 0 ? Math.max(0, Math.min(100, (r.freeApplicationsLeft / r.sharedAppsPerDay) * 100)) : 0;
  const freeText = r.usingSharedPool
    ? `${r.freeApplicationsLeft} of ${r.sharedAppsPerDay} free ${r.sharedAppsPerDay === 1 ? "application" : "applications"} left today (resets 00:00 UTC)`
    : r.hasOwnKeys
      ? "Using your own keys"
      : r.sharedLimitReason === "user_daily_limit"
        ? "Today's free allowance used (resets 00:00 UTC)"
        : r.sharedLimitReason === "site_daily_cap"
          ? "Site-wide daily shared allowance reached (resets 00:00 UTC)"
          : "Add a key to keep going";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Run Hireloop"
        title="AI keys"
        backHref="/autopilot"
        backLabel="Back to Run Hireloop"
        subtitle={
          <>
            Without your own keys, your resume goes to the shared free AI services. With your own keys, it goes only to the
            services you added; Google Gemini is used only after its opt-in. Each key is tested before it is saved, stored
            encrypted, and never shown again. See the{" "}
            <Link href="/privacy" className="text-ctp-mauve underline decoration-ctp-mauve/40 underline-offset-2 hover:decoration-ctp-mauve">
              privacy page
            </Link>{" "}
            for which shared services may train on data.
          </>
        }
      />
      {view.isOwner && (
        <p className="animate-enter mt-3 max-w-2xl text-sm text-ctp-subtext0" {...enter(1)}>
          Your keys are also used for testers who have not added their own.
        </p>
      )}

      <div className="animate-enter mt-8" {...enter(1)}>
        <Panel padding="none">
          <div className="grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="p-5 sm:p-6">
              <p className={LABEL}>Capacity from your keys</p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-5xl font-bold leading-none tracking-tight tabular-nums text-ctp-text">{perDay}</span>
                <span className="text-sm text-ctp-subtext0">
                  {" "}of <span className="font-mono tabular-nums">{GOAL}</span> applications a day
                </span>
              </p>
              <div
                className="mt-5 h-2 overflow-hidden rounded-full bg-ctp-surface2"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={GOAL}
                aria-valuenow={perDay}
                aria-label="Applications a day from your keys"
              >
                <div className="h-full rounded-full bg-ctp-green transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between font-mono text-[11px] tabular-nums text-ctp-subtext0" aria-hidden="true">
                <span>0</span>
                <span>50</span>
                <span>{GOAL}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ctp-subtext0">
                Rough total from your working keys. Add more keys to get closer to {GOAL}.
              </p>
            </div>
            <div className="border-t border-ctp-surface1 p-5 sm:p-6 md:border-l md:border-t-0">
              <p className={LABEL}>Free daily allowance</p>
              {r.usingSharedPool ? (
                <>
                  <p className="mt-3 flex flex-wrap items-baseline gap-x-2" aria-hidden="true">
                    <span className="font-display text-5xl font-bold leading-none tracking-tight tabular-nums text-ctp-text">{r.freeApplicationsLeft}</span>
                    <span className="text-sm text-ctp-subtext0">
                      of <span className="font-mono tabular-nums">{r.sharedAppsPerDay}</span> left
                    </span>
                  </p>
                  <div className="mt-5 h-2 overflow-hidden rounded-full bg-ctp-surface2" aria-hidden="true">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${r.freeApplicationsLeft ? "bg-ctp-mauve" : "bg-ctp-peach"}`}
                      style={{ width: `${freePct}%` }}
                    />
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ctp-subtext0">{freeText}</p>
                </>
              ) : (
                <div className="mt-4 flex items-start gap-3">
                  <StatusLight state={r.hasOwnKeys ? "ok" : "needs_you"} className="mt-1.5" />
                  <p className={`text-base font-medium leading-relaxed ${r.hasOwnKeys ? "text-ctp-text" : "text-ctp-peach"}`}>{freeText}</p>
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>

      {r.needsKeys && (
        <div className="animate-enter mt-4" {...enter(2)}>
          <Notice tone="warn">
            {r.sharedLimitReason === "user_daily_limit"
              ? `You have used today's ${r.sharedAppsPerDay} free ${r.sharedAppsPerDay === 1 ? "application" : "applications"} on the shared AI services. It resets at 00:00 UTC, or add a working key below to lift the limit.`
              : r.sharedLimitReason === "site_daily_cap"
                ? "Today's shared free AI allowance across Hireloop is full. It resets at 00:00 UTC, or add a working key below to lift the limit."
                : "No free AI services are available right now. Hireloop is paused until you add a working key below."}
          </Notice>
        </div>
      )}

      <div className="animate-enter mt-10 flex items-center gap-3" {...enter(3)}>
        <p className={LABEL}>Services</p>
        <span aria-hidden="true" className="h-px flex-1 bg-ctp-surface1" />
        <p className="font-mono text-[11px] tabular-nums text-ctp-subtext0">
          <span className={workingCount ? "text-ctp-green" : ""}>{workingCount}</span> / {keyed.length} working
        </p>
      </div>
      <div className="animate-enter mt-4 grid gap-4 md:grid-cols-2" {...enter(4)}>
        {PROVIDERS.map((p) => (
          <ProviderCard key={p.id} p={p} state={byId.get(p.id)} geminiOptIn={view.geminiOptIn} onOptIn={setOptIn} onChange={setView} />
        ))}
      </div>
    </div>
  );
}
