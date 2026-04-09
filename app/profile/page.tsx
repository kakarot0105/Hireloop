"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Card, Textarea, Label } from "@/components/ui";

export default function ProfilePage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [resume, setResume] = useState("");
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadStatus("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("userId", session!.user.id);
      const res = await fetch("/api/profile", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setUploadStatus(`Uploaded (${data.length} chars extracted). Reload to see.`);
        // Re-fetch resume text
        const refreshed = await fetch("/api/profile", {
          headers: { "x-user-id": session!.user.id },
        }).then((r) => r.json());
        setResume(refreshed.resume || "");
      } else {
        setUploadStatus(data.error || "Upload failed");
      }
    } catch {
      setUploadStatus("Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Your Profile</h1>
        <p className="text-ctp-subtext0 mt-1">
          Save your resume here — it will be used when tailoring applications
        </p>
      </div>

      <Card>
        <div className="space-y-4">
          {/* File Upload */}
          <div>
            <Label>Upload Resume File</Label>
            <div className="flex items-center gap-3 mt-1">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
                id="resume-file"
              />
              <label
                htmlFor="resume-file"
                className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-ctp-surface1 text-sm text-ctp-text hover:bg-ctp-surface0 transition-colors disabled:opacity-50"
              >
                {uploading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
                    Uploading...
                  </span>
                ) : (
                  "Choose PDF / DOCX / TXT"
                )}
              </label>
              {uploadStatus && (
                <span
                  className={`text-sm ${uploadStatus.includes("failed") || uploadStatus.includes("error") ? "text-ctp-red" : "text-ctp-green"}`}
                >
                  {uploadStatus}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-ctp-subtext0 text-xs">
            <span>— or paste below —</span>
          </div>

          {/* Paste Resume */}
          <div>
            <Label htmlFor="resume">Resume / CV Text</Label>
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
