"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Input, Label, Notice, PageHeader, Panel } from "@/components/ui";
import { Checkbox, Select } from "@/components/autopilot-ui";
import {
  BusyRing,
  CHIP_BUTTON,
  IconTile,
  KitIcon,
  LABEL,
  OrRule,
  SavedMark,
  SegTabs,
  type SegItem,
  TEXT_LINK,
  enter,
} from "@/components/settings-kit";
import { GROQ_MODEL_CHOICES } from "@/lib/groq-model";
import { DeleteAccountSection } from "./delete-account-section";

const AI_PROVIDERS = [
  { value: "groq", label: "Groq (Free tier available)" },
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic (Claude)" },
  { value: "kimi", label: "Kimi / Moonshot" },
];

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  groq: GROQ_MODEL_CHOICES,
  openai: ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"],
  anthropic: ["claude-3-5-sonnet-20241022", "claude-3-opus-20240229", "claude-3-haiku-20240307"],
  kimi: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
};

interface SavedSettings {
  ai_provider: string | null;
  ai_model: string | null;
  email_notifications: boolean | null;
  has_ai_key: boolean;
  has_firecrawl_key: boolean;
  has_apify_key: boolean;
  has_anthropic_key: boolean;
}

export function SettingsPageClient() {
  const router = useRouter();

  // AI Settings
  const [provider, setProvider] = useState("groq");
  const [aiApiKey, setAiApiKey] = useState("");
  const [model, setModel] = useState("");
  const [hasAiKey, setHasAiKey] = useState(false);

  // Firecrawl
  const [firecrawlApiKey, setFirecrawlApiKey] = useState("");
  const [hasFirecrawlKey, setHasFirecrawlKey] = useState(false);

  // Apify
  const [apifyApiKey, setApifyApiKey] = useState("");
  const [hasApifyKey, setHasApifyKey] = useState(false);

  // Anthropic (for evaluations)
  const [anthropicApiKey, setAnthropicApiKey] = useState("");
  const [hasAnthropicKey, setHasAnthropicKey] = useState(false);

  // Notifications
  const [emailNotifs, setEmailNotifs] = useState(true);

  // UI State
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [clearingAiKey, setClearingAiKey] = useState(false);
  const [aiKeyStatus, setAiKeyStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTab, setActiveTab] = useState<"ai" | "scraping" | "notifications">("ai");

  function applySettings(settings: SavedSettings | null) {
    if (!settings) return;

    setProvider(settings.ai_provider || "groq");
    setModel(settings.ai_model || "");
    setHasAiKey(settings.has_ai_key);
    setHasFirecrawlKey(settings.has_firecrawl_key);
    setHasApifyKey(settings.has_apify_key);
    setHasAnthropicKey(settings.has_anthropic_key);
    setEmailNotifs(settings.email_notifications ?? true);
  }

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      setFetching(true);
      setLoadError("");

      try {
        const res = await fetch("/api/settings");

        if (res.status === 401) {
          router.replace("/login");
          return;
        }

        if (!res.ok) {
          throw new Error("Failed to load settings");
        }

        const data = await res.json();

        if (!cancelled) {
          applySettings(data.settings ?? null);
        }
      } catch {
        if (!cancelled) {
          setLoadError("Saved settings could not be loaded. You can still update them below.");
        }
      } finally {
        if (!cancelled) {
          setFetching(false);
        }
      }
    }

    void loadSettings();

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSave() {
    setLoading(true);
    setSaved(false);
    setAiKeyStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiProvider: provider,
          aiApiKey: aiApiKey || undefined,
          aiModel: model || undefined,
          firecrawlApiKey: firecrawlApiKey || undefined,
          apifyApiKey: apifyApiKey || undefined,
          anthropicApiKey: anthropicApiKey || undefined,
          emailNotifications: emailNotifs,
        }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      if (res.ok) {
        setSaved(true);
        setAiApiKey("");
        setFirecrawlApiKey("");
        setApifyApiKey("");
        setAnthropicApiKey("");

        const settingsRes = await fetch("/api/settings");
        if (settingsRes.ok) {
          const data = await settingsRes.json();
          applySettings(data.settings ?? null);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleClearAiKey() {
    setClearingAiKey(true);
    setSaved(false);
    setAiKeyStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearAiApiKey: true }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAiKeyStatus({
          ok: false,
          text: data.error || "Could not remove saved key. Try again.",
        });
        return;
      }

      setHasAiKey(false);
      setAiApiKey("");
      setAiKeyStatus({ ok: true, text: "Saved AI key removed." });

      const settingsRes = await fetch("/api/settings");
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        applySettings(data.settings ?? null);
      }
    } catch {
      setAiKeyStatus({
        ok: false,
        text: "Could not reach the server. Check your connection and try again.",
      });
    } finally {
      setClearingAiKey(false);
    }
  }

  const keyInput =
    "font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal disabled:opacity-50";
  const hint = "mt-1.5 text-xs leading-relaxed text-ctp-subtext0";

  const tabs: SegItem<typeof activeTab>[] = [
    { key: "ai", label: "AI Provider", icon: "cpu" },
    { key: "scraping", label: "Job Scraping", icon: "search" },
    { key: "notifications", label: "Notifications", icon: "bell" },
  ];
  const head = {
    ai: { n: "01", title: "AI Provider", text: "Choose your AI provider for CV generation and job evaluation" },
    scraping: { n: "02", title: "Job Scraping", text: "Choose your preferred job scraper. We support both Firecrawl and Apify." },
    notifications: { n: "03", title: "Notifications", text: "Choose when you want to be notified" },
  }[activeTab];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <PageHeader
        className="animate-enter"
        eyebrow="Account"
        title="Settings"
        subtitle="Configure your API keys and preferences"
      />
      {(fetching || loadError) && (
        <div className="animate-enter mt-4 max-w-2xl" {...enter(1)}>
          {fetching && (
            <p role="status" className="inline-flex items-center gap-2 font-mono text-xs text-ctp-subtext0">
              <BusyRing className="h-3.5 w-3.5 border-ctp-mauve/30 border-t-ctp-mauve" />
              Loading saved settings...
            </p>
          )}
          {loadError && <Notice tone="warn">{loadError}</Notice>}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_288px] lg:items-start">
        <div className="animate-enter min-w-0 lg:col-start-1" {...enter(2)}>
          {/* Tabs: three equal segments, so nothing wraps or scrolls sideways on a phone. */}
          <SegTabs items={tabs} value={activeTab} onChange={setActiveTab} label="Settings sections" full />

          <Panel padding="none" className="mt-4 overflow-hidden">
            <div className="border-b border-ctp-surface1 p-5 sm:p-6">
              <p className={LABEL}>
                <span className="text-ctp-mauve">{head.n}</span> / 03
              </p>
              <h2 className="mt-1.5 font-display text-xl font-semibold tracking-tight text-ctp-text">{head.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ctp-subtext0">{head.text}</p>
            </div>

            <div className="p-5 sm:p-6">
              {/* AI Provider Tab */}
              {activeTab === "ai" && (
                <div className="space-y-6">
                  <div>
                    <Label htmlFor="provider">Provider</Label>
                    <Select
                      id="provider"
                      value={provider}
                      onChange={(e) => {
                        setProvider(e.target.value);
                        setModel("");
                      }}
                      className="disabled:opacity-50"
                    >
                      {AI_PROVIDERS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <Label htmlFor="aiApiKey" className="flex flex-wrap items-center gap-2">
                      API Key
                      {hasAiKey && <SavedMark />}
                    </Label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <Input
                        id="aiApiKey"
                        type="password"
                        placeholder={
                          hasAiKey
                            ? "•••••••••••••••• (enter to change)"
                            : `Enter your ${provider} API key`
                        }
                        value={aiApiKey}
                        onChange={(e) => setAiApiKey(e.target.value)}
                        className={`${keyInput} flex-1`}
                      />
                      {hasAiKey && (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleClearAiKey}
                          disabled={clearingAiKey || loading || fetching}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {clearingAiKey && <BusyRing className="border-ctp-text/30 border-t-ctp-text" />}
                          {clearingAiKey ? "Removing..." : "Remove saved key"}
                        </Button>
                      )}
                    </div>
                    {aiKeyStatus && (
                      <p
                        role={aiKeyStatus.ok ? "status" : "alert"}
                        className={`mt-2 inline-flex items-start gap-1.5 text-xs ${
                          aiKeyStatus.ok ? "text-ctp-green" : "text-ctp-red"
                        }`}
                      >
                        <KitIcon name={aiKeyStatus.ok ? "check" : "alert"} className="mt-px h-3.5 w-3.5" />
                        {aiKeyStatus.text}
                      </p>
                    )}
                    <p className={`${hint} flex items-start gap-1.5`}>
                      <KitIcon name="shield" className="mt-px h-3.5 w-3.5 text-ctp-overlay2" />
                      <span>Your API key is encrypted and stored securely. We recommend using your own key for unlimited usage.</span>
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="model">
                      Model{" "}
                      <span className="font-normal text-ctp-subtext0">(optional)</span>
                    </Label>
                    <Input
                      id="model"
                      type="text"
                      placeholder={MODEL_SUGGESTIONS[provider]?.[0] || "e.g. gpt-4o-mini"}
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="font-mono"
                    />
                    {MODEL_SUGGESTIONS[provider] && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className={`${LABEL} mr-1 w-full sm:w-auto`}>Suggested</span>
                        {MODEL_SUGGESTIONS[provider].map((m) => (
                          <button
                            key={m}
                            onClick={() => setModel(m)}
                            aria-pressed={model === m}
                            className={`${CHIP_BUTTON} max-w-full ${
                              model === m
                                ? "border-ctp-mauve/60 bg-ctp-mauve/10 text-ctp-mauve"
                                : "border-ctp-surface2 bg-ctp-base text-ctp-subtext1 hover:border-ctp-mauve/50 hover:text-ctp-text"
                            }`}
                          >
                            <span className="truncate">{m}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Scraping Tab */}
              {activeTab === "scraping" && (
                <div className="space-y-6">
                  {/* Firecrawl */}
                  <div>
                    <Label htmlFor="firecrawlKey" className="flex flex-wrap items-center gap-2">
                      Firecrawl API Key
                      {hasFirecrawlKey && <SavedMark />}
                    </Label>
                    <Input
                      id="firecrawlKey"
                      type="password"
                      placeholder={
                        hasFirecrawlKey
                          ? "•••••••••••••••• (enter to change)"
                          : "fc_... (or leave blank to use server default)"
                      }
                      value={firecrawlApiKey}
                      onChange={(e) => setFirecrawlApiKey(e.target.value)}
                      className={keyInput}
                    />
                    <p className={hint}>
                      Scrapes LinkedIn & Indeed via markdown parsing. Get your key from{" "}
                      <a href="https://firecrawl.dev" target="blank" rel="noopener noreferrer" className={TEXT_LINK}>
                        firecrawl.dev
                      </a>
                      . Free tier: <span className="font-mono tabular-nums">500</span> credits/month.
                    </p>
                  </div>

                  {/* OR Divider */}
                  <OrRule />

                  {/* Apify */}
                  <div>
                    <Label htmlFor="apifyKey" className="flex flex-wrap items-center gap-2">
                      Apify API Key
                      {hasApifyKey && <SavedMark />}
                    </Label>
                    <Input
                      id="apifyKey"
                      type="password"
                      placeholder={
                        hasApifyKey
                          ? "•••••••••••••••• (enter to change)"
                          : "apify_api_... (or leave blank to use server default)"
                      }
                      value={apifyApiKey}
                      onChange={(e) => setApifyApiKey(e.target.value)}
                      className={keyInput}
                    />
                    <p className={hint}>
                      Uses LinkedIn Jobs Scraper actor. Get your key from{" "}
                      <a href="https://console.apify.com" target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>
                        console.apify.com
                      </a>
                      . Free tier: <span className="font-mono tabular-nums">$5</span> credits/month.
                    </p>
                  </div>

                  <div className="-mx-5 border-t border-ctp-surface1 px-5 pt-6 sm:-mx-6 sm:px-6">
                    <Label htmlFor="anthropicKey" className="flex flex-wrap items-center gap-2">
                      Anthropic API Key (Optional)
                      {hasAnthropicKey && <SavedMark />}
                    </Label>
                    <Input
                      id="anthropicKey"
                      type="password"
                      placeholder={
                        hasAnthropicKey
                          ? "•••••••••••••••• (enter to change)"
                          : "sk-ant-... (for job evaluations)"
                      }
                      value={anthropicApiKey}
                      onChange={(e) => setAnthropicApiKey(e.target.value)}
                      className={keyInput}
                    />
                    <p className={hint}>
                      Optional. Used for advanced job offer evaluations. Claude provides excellent analysis of job fit.
                    </p>
                  </div>
                </div>
              )}

              {/* Notifications Tab */}
              {activeTab === "notifications" && (
                <div className="rounded-lg border border-ctp-surface1 bg-ctp-crust/40 px-4 py-2">
                  <Checkbox id="email-notifications" checked={emailNotifs} onChange={setEmailNotifs}>
                    <span className="block font-medium text-ctp-text">New jobs found</span>
                    <span className="mt-0.5 block text-xs text-ctp-subtext0">
                      Email me when scheduled searches find new matching jobs
                    </span>
                  </Checkbox>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-ctp-surface1 bg-ctp-crust/40 p-5 sm:flex-row sm:items-center sm:p-6">
              <Button onClick={handleSave} disabled={loading || fetching} className="w-full sm:w-auto sm:min-w-[148px]">
                {loading && <BusyRing />}
                {loading ? "Saving..." : fetching ? "Loading..." : "Save Settings"}
              </Button>
              {saved && (
                <p role="status" className="inline-flex items-center gap-1.5 text-sm text-ctp-green">
                  <KitIcon name="check" />
                  Saved successfully
                </p>
              )}
            </div>
          </Panel>
        </div>

        {/* Help Card */}
        <aside
          aria-labelledby="settings-tips"
          className="animate-enter lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          {...enter(3)}
        >
          <Panel>
            <div className="flex items-center gap-3">
              <IconTile name="bulb" />
              <div>
                <p className={LABEL}>Good to know</p>
                <h2 id="settings-tips" className="font-display text-lg font-semibold tracking-tight text-ctp-text">
                  Tips
                </h2>
              </div>
            </div>
            <ul role="list" className="mt-5 space-y-3.5 text-sm leading-relaxed text-ctp-subtext0">
              {[
                <>
                  <strong className="font-semibold text-ctp-text">Groq</strong> offers a generous free tier with fast inference
                </>,
                <>
                  <strong className="font-semibold text-ctp-text">Firecrawl</strong> free tier (<span className="font-mono tabular-nums">500</span> credits) is enough for ~<span className="font-mono tabular-nums">50</span> job searches/month
                </>,
                <>
                  <strong className="font-semibold text-ctp-text">Apify</strong> provides more reliable LinkedIn scraping with structured data
                </>,
                <>You can use the app without adding any keys — we&apos;ll use server defaults (if configured)</>,
                <>
                  Your API keys are encrypted with <span className="font-mono">AES-256</span> before storage
                </>,
              ].map((tip, i) => (
                <li key={i} className="flex gap-3">
                  <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-ctp-mauve/70" />
                  <span className="min-w-0">{tip}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </aside>

        <div className="animate-enter min-w-0 lg:col-start-1" {...enter(4)}>
          <DeleteAccountSection />
        </div>
      </div>
    </div>
  );
}
