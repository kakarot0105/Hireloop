"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Badge, Button, Card, Input, Label } from "@/components/ui";
import { Checkbox, Notice, Spinner } from "@/components/autopilot-ui";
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

  return (
    <Card className={`flex flex-col gap-4 ${ok ? "border-ctp-green/40" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ctp-text">{p.name}</h2>
          <p className="text-xs text-ctp-subtext0 mt-0.5">
            {p.keyless
              ? "Built in, no key needed"
              : p.appsPerDay > 0
                ? `About ${p.appsPerDay} applications a day`
                : "No daily figure published"}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {p.trainsOnPrompts && <Badge color="peach" size="sm">May train on prompts</Badge>}
          {state?.saved && p.optIn && !geminiOptIn && <Badge color="peach" size="sm">Off until you tick the opt-in</Badge>}
          {ok && <Badge color="green" size="sm">Working</Badge>}
        </div>
      </div>

      <p className="text-sm text-ctp-subtext0">{p.note}</p>

      {!p.keyless && (
        <ol className="text-sm text-ctp-text list-decimal pl-5 space-y-1">
          {p.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      {p.signupUrl && (
        <a href={p.signupUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-ctp-mauve hover:underline w-fit">
          Get a {p.name.replace(/ \(.*\)$/, "")} key
        </a>
      )}

      {!p.keyless && (
        <>
          <p className="text-xs text-ctp-subtext0" aria-live="polite">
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
            <div className="rounded-lg border border-ctp-peach/30 bg-ctp-peach/10 p-3">
              <Checkbox id={`optin-${p.id}`} checked={geminiOptIn} onChange={handleOptIn}>
                I accept that Google may read my resume text to improve its products.
              </Checkbox>
              {blockedByOptIn && <p className="text-xs text-ctp-subtext0 mt-2 pl-7">Saving is off until you tick this.</p>}
            </div>
          )}

          {p.keyFormat === "custom" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor={`base-${p.id}`}>Base URL</Label>
                <Input id={`base-${p.id}`} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" />
              </div>
              <div>
                <Label htmlFor={`model-${p.id}`}>Model id</Label>
                <Input id={`model-${p.id}`} value={model} onChange={(e) => setModel(e.target.value)} placeholder="model-name" />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor={`key-${p.id}`}>{p.keyFormat === "accountId:token" ? "Account ID and token (accountId:token)" : "API key"}</Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id={`key-${p.id}`}
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={state?.saved ? "Paste a new key to replace it" : "Paste your key"}
                disabled={blockedByOptIn}
              />
              <div className="flex gap-2 shrink-0">
                <Button onClick={save} disabled={!key.trim() || busy !== "" || blockedByOptIn}>
                  {busy === "save" ? "Testing..." : "Test and save"}
                </Button>
                {state?.saved && (
                  <Button variant="secondary" onClick={remove} disabled={busy !== ""}>
                    {busy === "remove" ? "Removing..." : "Remove"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </Card>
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
      <div className="max-w-5xl mx-auto px-4 py-8">
        <Notice tone="error">{error}</Notice>
      </div>
    );
  }
  if (!view) return <Spinner />;

  const byId = new Map(view.keys.map((k) => [k.provider, k]));
  const perDay = PROVIDERS.filter((p) => !p.keyless && working(byId.get(p.id)) && (!p.optIn || view.geminiOptIn)).reduce((sum, p) => sum + p.appsPerDay, 0);
  const pct = Math.min(100, (perDay / GOAL) * 100);
  const r = view.router;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link href="/autopilot" className="text-sm text-ctp-subtext0 hover:text-ctp-text">
        Back to Run Hireloop
      </Link>
      <h1 className="text-2xl font-bold mt-2">AI keys</h1>
      <p className="text-ctp-subtext0 mt-1 max-w-2xl">
        Without your own keys, your resume goes to the shared free AI services. With your own keys, it goes only to the
        services you added; Google Gemini is used only after its opt-in. Each key is tested before it is saved, stored
        encrypted, and never shown again. See the{" "}
        <Link href="/privacy" className="text-ctp-mauve hover:underline">
          privacy page
        </Link>{" "}
        for which shared services may train on data.
      </p>
      {view.isOwner && (
        <p className="text-sm text-ctp-subtext0 mt-2 max-w-2xl">
          Your keys are also used for testers who have not added their own.
        </p>
      )}

      <Card className="mt-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-3xl font-bold text-ctp-text">
              {perDay}
              <span className="text-base font-normal text-ctp-subtext0"> of {GOAL} applications a day</span>
            </p>
            <p className="text-sm text-ctp-subtext0 mt-1">Rough total from your working keys. Add more keys to get closer to {GOAL}.</p>
          </div>
          <p className="text-sm text-ctp-subtext0">
            {r.usingSharedPool
              ? `${r.freeApplicationsLeft} of ${r.sharedAppsPerDay} free ${r.sharedAppsPerDay === 1 ? "application" : "applications"} left today (resets 00:00 UTC)`
              : r.hasOwnKeys
                ? "Using your own keys"
                : r.sharedLimitReason === "user_daily_limit"
                  ? "Today's free allowance used (resets 00:00 UTC)"
                  : r.sharedLimitReason === "site_daily_cap"
                    ? "Site-wide daily shared allowance reached (resets 00:00 UTC)"
                    : "Add a key to keep going"}
          </p>
        </div>
        <div
          className="mt-4 h-3 rounded-full bg-ctp-surface1 overflow-hidden"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={GOAL}
          aria-valuenow={perDay}
          aria-label="Applications a day from your keys"
        >
          <div className="h-full rounded-full bg-ctp-green transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
      </Card>

      {r.needsKeys && (
        <div className="mt-4">
          <Notice tone="warn">
            {r.sharedLimitReason === "user_daily_limit"
              ? `You have used today's ${r.sharedAppsPerDay} free ${r.sharedAppsPerDay === 1 ? "application" : "applications"} on the shared AI services. It resets at 00:00 UTC, or add a working key below to lift the limit.`
              : r.sharedLimitReason === "site_daily_cap"
                ? "Today's shared free AI allowance across Hireloop is full. It resets at 00:00 UTC, or add a working key below to lift the limit."
                : "No free AI services are available right now. Hireloop is paused until you add a working key below."}
          </Notice>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4 mt-6">
        {PROVIDERS.map((p) => (
          <ProviderCard key={p.id} p={p} state={byId.get(p.id)} geminiOptIn={view.geminiOptIn} onOptIn={setOptIn} onChange={setView} />
        ))}
      </div>
    </div>
  );
}
