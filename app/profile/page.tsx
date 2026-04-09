"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Textarea, Label } from "@/components/ui";

export default function ProfilePage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [resumeText, setResumeText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  useEffect(() => {
    if (session) {
      fetch("/api/profile")
        .then((res) => res.json())
        .then((data) => {
          setResumeText(data.resume_text || "");
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [session]);

  if (isPending || (session && loading)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) return null;

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume_text: resumeText }),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Your Profile</h1>
        <p className="text-ctp-subtext0 mt-1">
          Save your resume here — it will be pre-loaded when you evaluate jobs or generate CVs
        </p>
      </div>

      <Card>
        <div className="space-y-4">
          <div>
            <Label htmlFor="resume">Resume / CV</Label>
            <Textarea
              id="resume"
              rows={20}
              placeholder="Paste your full resume or CV here in plain text or markdown...

Example:
# John Doe
john@example.com | linkedin.com/in/johndoe

## Experience
### Senior Engineer @ Acme Corp (2021–present)
- Led team of 5 engineers building microservices platform
- Reduced API latency by 40% through caching strategy
..."
              value={resumeText}
              onChange={(e) => {
                setResumeText(e.target.value);
                setSaved(false);
              }}
              disabled={saving}
            />
          </div>

          <div className="flex items-center gap-3">
            <Button
              onClick={handleSave}
              disabled={saving}
              size="lg"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-ctp-base border-t-transparent rounded-full animate-spin" />
                  Saving...
                </span>
              ) : (
                "Save Resume"
              )}
            </Button>
            {saved && (
              <span className="text-sm text-ctp-green">Saved successfully</span>
            )}
          </div>
        </div>
      </Card>

      <p className="mt-4 text-xs text-ctp-overlay0">
        Your resume is stored securely and used only to personalize your evaluations and CV generation.
      </p>
    </div>
  );
}
