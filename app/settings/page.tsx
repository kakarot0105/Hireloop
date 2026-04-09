"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Label } from "@/components/ui";

const PROVIDERS = [
  { value: "groq", label: "Groq (default)" },
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "kimi", label: "Kimi / Moonshot" },
];

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  groq: ["llama-3.3-70b-versatile", "mixtral-8x7b-32768"],
  openai: ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"],
  anthropic: ["claude-haiku-4-5-20251001", "claude-sonnet-4-6", "claude-opus-4-6"],
  kimi: ["moonshot-v1-8k", "moonshot-v1-32k"],
};

export default function SettingsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();

  const [provider, setProvider] = useState("groq");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!isPending && !session) router.push("/");
  }, [isPending, session, router]);

  useEffect(() => {
    if (!session) return;
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data.settings) {
          setProvider(data.settings.ai_provider || "groq");
          setModel(data.settings.ai_model || "");
          setEmailNotifs(data.settings.email_notifications ?? true);
        }
        setFetching(false);
      })
      .catch(() => setFetching(false));
  }, [session]);

  if (isPending || fetching) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) return null;

  async function handleSave() {
    setLoading(true);
    setSaved(false);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiProvider: provider,
          aiApiKey: apiKey || undefined,
          aiModel: model || undefined,
          emailNotifications: emailNotifs,
        }),
      });
      setSaved(true);
      setApiKey(""); // clear after save
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50";

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-ctp-subtext0 mt-1">Configure your AI provider and preferences</p>
      </div>

      <Card>
        <h2 className="text-lg font-semibold mb-4">AI Provider</h2>
        <div className="space-y-4">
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
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="apiKey">
              API Key{" "}
              <span className="text-ctp-subtext0 font-normal">
                (leave blank to keep existing)
              </span>
            </Label>
            <input
              id="apiKey"
              type="password"
              placeholder={
                provider === "groq"
                  ? "gsk_... (or leave blank to use server default)"
                  : "Enter your API key"
              }
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className={inputClass}
            />
            <p className="text-xs text-ctp-subtext0 mt-1">
              Stored encrypted with AES-256.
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

        <hr className="border-ctp-surface1 my-6" />

        <h2 className="text-lg font-semibold mb-4">Notifications</h2>
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={emailNotifs}
            onChange={(e) => setEmailNotifs(e.target.checked)}
            className="w-4 h-4 accent-ctp-mauve"
          />
          <span className="text-sm text-ctp-text">
            Email me when scheduled searches find new jobs
          </span>
        </label>

        <div className="flex items-center gap-3 mt-6">
          <Button onClick={handleSave} disabled={loading}>
            {loading ? "Saving..." : "Save Settings"}
          </Button>
          {saved && (
            <span className="text-sm text-ctp-green">Saved successfully</span>
          )}
        </div>
      </Card>
    </div>
  );
}
