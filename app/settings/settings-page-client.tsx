"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Label } from "@/components/ui";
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

  const inputClass =
    "w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50";

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-ctp-subtext0 mt-1">
          Configure your API keys and preferences
        </p>
        {fetching && (
          <p className="text-sm text-ctp-subtext0 mt-2">Loading saved settings...</p>
        )}
        {loadError && (
          <p className="text-sm text-ctp-peach mt-2">{loadError}</p>
        )}
      </div>

      {/* Tabs: wrap onto a second line on narrow screens instead of overflowing. */}
      <div className="flex flex-wrap gap-x-1 mb-6 border-b border-ctp-surface1">
        {[
          { key: "ai", label: "AI Provider", icon: "🤖" },
          { key: "scraping", label: "Job Scraping", icon: "🔍" },
          { key: "notifications", label: "Notifications", icon: "🔔" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key as typeof activeTab)}
            type="button"
            aria-pressed={activeTab === t.key}
            className={`px-3 sm:px-4 py-2 text-sm font-medium rounded-t-lg transition-colors -mb-px border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === t.key
                ? "border-ctp-mauve text-ctp-mauve"
                : "border-transparent text-ctp-subtext0 hover:text-ctp-text"
            }`}
          >
            <span aria-hidden="true" className="hidden sm:inline">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      <Card className="!p-6">
        {/* AI Provider Tab */}
        {activeTab === "ai" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold mb-1">AI Provider</h2>
              <p className="text-sm text-ctp-subtext0 mb-4">
                Choose your AI provider for CV generation and job evaluation
              </p>
            </div>

            <div>
              <Label htmlFor="provider">Provider</Label>
              <select
                id="provider"
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setModel("");
                }}
                className={inputClass}
              >
                {AI_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="aiApiKey">
                API Key
                {hasAiKey && (
                  <span className="ml-2 text-xs text-ctp-green">
                    ✓ Saved
                  </span>
                )}
              </Label>
              <div className="mt-1 flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  id="aiApiKey"
                  type="password"
                  placeholder={
                    hasAiKey
                      ? "•••••••••••••••• (enter to change)"
                      : `Enter your ${provider} API key`
                  }
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  className={`${inputClass} !mt-0 flex-1`}
                />
                {hasAiKey && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleClearAiKey}
                    disabled={clearingAiKey || loading || fetching}
                    className="shrink-0 whitespace-nowrap"
                  >
                    {clearingAiKey ? "Removing..." : "Remove saved key"}
                  </Button>
                )}
              </div>
              {aiKeyStatus && (
                <p
                  role={aiKeyStatus.ok ? "status" : "alert"}
                  className={`text-xs mt-1.5 ${
                    aiKeyStatus.ok ? "text-ctp-green" : "text-ctp-red"
                  }`}
                >
                  {aiKeyStatus.text}
                </p>
              )}
              <p className="text-xs text-ctp-subtext0 mt-1">
                Your API key is encrypted and stored securely. We recommend using your own key for unlimited usage.
              </p>
            </div>

            <div>
              <Label htmlFor="model">
                Model{" "}
                <span className="text-ctp-subtext0 font-normal">(optional)</span>
              </Label>
              <input
                id="model"
                type="text"
                placeholder={MODEL_SUGGESTIONS[provider]?.[0] || "e.g. gpt-4o-mini"}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className={inputClass}
              />
              {MODEL_SUGGESTIONS[provider] && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {MODEL_SUGGESTIONS[provider].map((m) => (
                    <button
                      key={m}
                      onClick={() => setModel(m)}
                      className="text-xs px-2 py-0.5 rounded bg-ctp-surface1 text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0 transition-colors"
                    >
                      {m}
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
            <div>
              <h2 className="text-lg font-semibold mb-1">Job Scraping</h2>
              <p className="text-sm text-ctp-subtext0 mb-4">
                Choose your preferred job scraper. We support both Firecrawl and Apify.
              </p>
            </div>

            {/* Firecrawl */}
            <div>
              <Label htmlFor="firecrawlKey">
                Firecrawl API Key
                {hasFirecrawlKey && (
                  <span className="ml-2 text-xs text-ctp-green">✓ Saved</span>
                )}
              </Label>
              <input
                id="firecrawlKey"
                type="password"
                placeholder={
                  hasFirecrawlKey
                    ? "•••••••••••••••• (enter to change)"
                    : "fc_... (or leave blank to use server default)"
                }
                value={firecrawlApiKey}
                onChange={(e) => setFirecrawlApiKey(e.target.value)}
                className={inputClass}
              />
              <p className="text-xs text-ctp-subtext0 mt-1">
                Scrapes LinkedIn & Indeed via markdown parsing. Get your key from{" "}
                <a
                  href="https://firecrawl.dev"
                  target="blank"
                  rel="noopener noreferrer"
                  className="text-ctp-mauve hover:underline"
                >
                  firecrawl.dev
                </a>
                . Free tier: 500 credits/month.
              </p>
            </div>

            {/* OR Divider */}
            <div className="flex items-center gap-4">
              <div className="flex-1 h-px bg-ctp-surface1"></div>
              <span className="text-sm text-ctp-subtext0">OR</span>
              <div className="flex-1 h-px bg-ctp-surface1"></div>
            </div>

            {/* Apify */}
            <div>
              <Label htmlFor="apifyKey">
                Apify API Key
                {hasApifyKey && (
                  <span className="ml-2 text-xs text-ctp-green">✓ Saved</span>
                )}
              </Label>
              <input
                id="apifyKey"
                type="password"
                placeholder={
                  hasApifyKey
                    ? "•••••••••••••••• (enter to change)"
                    : "apify_api_... (or leave blank to use server default)"
                }
                value={apifyApiKey}
                onChange={(e) => setApifyApiKey(e.target.value)}
                className={inputClass}
              />
              <p className="text-xs text-ctp-subtext0 mt-1">
                Uses LinkedIn Jobs Scraper actor. Get your key from{" "}
                <a
                  href="https://console.apify.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ctp-mauve hover:underline"
                >
                  console.apify.com
                </a>
                . Free tier: $5 credits/month.
              </p>
            </div>

            <div className="pt-4 border-t border-ctp-surface1">
              <Label htmlFor="anthropicKey">
                Anthropic API Key (Optional)
                {hasAnthropicKey && (
                  <span className="ml-2 text-xs text-ctp-green">✓ Saved</span>
                )}
              </Label>
              <input
                id="anthropicKey"
                type="password"
                placeholder={
                  hasAnthropicKey
                    ? "•••••••••••••••• (enter to change)"
                    : "sk-ant-... (for job evaluations)"
                }
                value={anthropicApiKey}
                onChange={(e) => setAnthropicApiKey(e.target.value)}
                className={inputClass}
              />
              <p className="text-xs text-ctp-subtext0 mt-1">
                Optional. Used for advanced job offer evaluations. Claude provides excellent analysis of job fit.
              </p>
            </div>
          </div>
        )}

        {/* Notifications Tab */}
        {activeTab === "notifications" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold mb-1">Notifications</h2>
              <p className="text-sm text-ctp-subtext0 mb-4">
                Choose when you want to be notified
              </p>
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotifs}
                onChange={(e) => setEmailNotifs(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-ctp-mauve"
              />
              <div>
                <span className="text-sm text-ctp-text font-medium">
                  New jobs found
                </span>
                <p className="text-xs text-ctp-subtext0 mt-0.5">
                  Email me when scheduled searches find new matching jobs
                </p>
              </div>
            </label>
          </div>
        )}

        <div className="flex items-center gap-3 mt-8 pt-6 border-t border-ctp-surface1">
          <Button onClick={handleSave} disabled={loading || fetching}>
            {loading ? "Saving..." : fetching ? "Loading..." : "Save Settings"}
          </Button>
          {saved && (
            <span className="text-sm text-ctp-green">✓ Saved successfully</span>
          )}
        </div>
      </Card>

      {/* Help Card */}
      <Card className="mt-6 !p-6">
        <h3 className="font-semibold mb-2">💡 Tips</h3>
        <ul className="text-sm text-ctp-subtext0 space-y-2 list-disc list-inside">
          <li>
            <strong className="text-ctp-text">Groq</strong> offers a generous free tier with fast inference
          </li>
          <li>
            <strong className="text-ctp-text">Firecrawl</strong> free tier (500 credits) is enough for ~50 job searches/month
          </li>
          <li>
            <strong className="text-ctp-text">Apify</strong> provides more reliable LinkedIn scraping with structured data
          </li>
          <li>
            You can use the app without adding any keys — we&apos;ll use server defaults (if configured)
          </li>
          <li>
            Your API keys are encrypted with AES-256 before storage
          </li>
        </ul>
      </Card>

      <DeleteAccountSection />
    </div>
  );
}
