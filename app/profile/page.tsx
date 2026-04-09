"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Textarea, Label } from "@/components/ui";

export default function ProfilePage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [resume, setResume] = useState("");
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!isPending && !session) {
      router.push("/");
    }
  }, [isPending, session, router]);

  useEffect(() => {
    if (!session?.user?.id) return;
    fetch("/api/profile", {
      headers: { "x-user-id": session.user.id },
    })
      .then((r) => r.json())
      .then((data) => {
        setResume(data.resume || "");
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
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText: resume, userId: session!.user.id }),
      });
      setSaved(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Your Profile</h1>
        <p className="text-ctp-subtext0 mt-1">
          Save your resume here — it will be used automatically when evaluating jobs
        </p>
      </div>

      <Card>
        <div className="space-y-4">
          <div>
            <Label htmlFor="resume">Resume / CV</Label>
            <Textarea
              id="resume"
              rows={20}
              placeholder="Paste your resume or CV here in plain text or markdown..."
              value={resume}
              onChange={(e) => {
                setResume(e.target.value);
                setSaved(false);
              }}
              disabled={loading}
            />
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={handleSave} disabled={loading || !resume.trim()}>
              {loading ? "Saving..." : "Save Resume"}
            </Button>
            {saved && (
              <span className="text-sm text-ctp-green">Saved successfully</span>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
