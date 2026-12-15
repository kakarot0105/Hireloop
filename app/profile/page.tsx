"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Card, Label } from "@/components/ui";
import Link from "next/link";

export default function ProfilePage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [resume, setResume] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [preferredLocations, setPreferredLocations] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("entry");
  const [desiredSalary, setDesiredSalary] = useState("");
  const [skills, setSkills] = useState("");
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
    fetch("/api/profile")
      .then((r) => r.json())
      .then((data) => {
        setResume(data.resume || "");
        setTargetRole(data.target_role || "");
        setPreferredLocations(data.preferred_locations || "");
        setExperienceLevel(data.experience_level || "entry");
        setDesiredSalary(data.desired_salary || "");
        setSkills(data.skills || "");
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

  const hasResume = resume.trim().length > 0;

  async function handleSave() {
    setLoading(true);
    setSaved(false);
    try {
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeText: resume,
          targetRole,
          preferredLocations,
          experienceLevel,
          desiredSalary,
          skills,
        }),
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
      const res = await fetch("/api/profile", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setUploadStatus(`✓ Uploaded (${data.length} characters extracted)`);
        const refreshed = await fetch("/api/profile").then((r) => r.json());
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
      {/* Onboarding Banner */}
      {!hasResume && (
        <div className="mb-6 rounded-xl bg-gradient-to-r from-ctp-mauve/20 to-ctp-blue/20 border border-ctp-mauve/30 p-5">
          <h2 className="text-lg font-bold text-ctp-mauve mb-2">
            👋 Welcome to Hireloop!
          </h2>
          <p className="text-sm text-ctp-subtext1 mb-3">
            Get started in 3 easy steps:
          </p>
          <div className="flex flex-col sm:flex-row gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center text-xs font-bold">
                1
              </span>
              <span className="text-ctp-text font-medium">
                Upload your resume below
              </span>
            </div>
            <span className="hidden sm:block text-ctp-overlay0">→</span>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-ctp-surface1 text-ctp-subtext0 flex items-center justify-center text-xs font-bold">
                2
              </span>
              <span className="text-ctp-subtext0">Search for jobs</span>
            </div>
            <span className="hidden sm:block text-ctp-overlay0">→</span>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-ctp-surface1 text-ctp-subtext0 flex items-center justify-center text-xs font-bold">
                3
              </span>
              <span className="text-ctp-subtext0">
                Get tailored resumes & apply
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="mb-8">
        <h1 className="text-2xl font-bold">Your Profile</h1>
        <p className="text-ctp-subtext0 mt-1">
          Your resume and preferences power the AI to create tailored
          applications
        </p>
      </div>

      {/* Resume Section */}
      <Card className="mb-6">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-1 flex items-center gap-2">
              📄 Resume
              {hasResume && (
                <span className="text-xs bg-ctp-green/20 text-ctp-green px-2 py-0.5 rounded-full">
                  ✓ Uploaded
                </span>
              )}
            </h2>
            <p className="text-sm text-ctp-subtext0">
              Upload your base resume — we&apos;ll tailor it for every job you
              find
            </p>
          </div>

          {/* File Upload */}
          <div>
            <div className="flex items-center gap-3">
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
                className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-ctp-surface1 text-sm text-ctp-text hover:bg-ctp-surface0 transition-colors border border-ctp-surface2"
              >
                {uploading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
                    Uploading...
                  </span>
                ) : (
                  <>
                    <span>📎</span>
                    Upload PDF / DOCX / TXT / MD
                  </>
                )}
              </label>
              {uploadStatus && (
                <span
                  className={`text-sm ${
                    uploadStatus.includes("failed") ||
                    uploadStatus.includes("error")
                      ? "text-ctp-red"
                      : "text-ctp-green"
                  }`}
                >
                  {uploadStatus}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-ctp-subtext0 text-xs">
            <div className="flex-1 h-px bg-ctp-surface1" />
            <span>or paste below</span>
            <div className="flex-1 h-px bg-ctp-surface1" />
          </div>

          {/* Paste Resume */}
          <div>
            <Label htmlFor="resume" className="sr-only">
              Resume text
            </Label>
            <textarea
              id="resume"
              rows={12}
              placeholder="Paste your resume or CV here in plain text or markdown..."
              value={resume}
              onChange={(e) => {
                setResume(e.target.value);
                setSaved(false);
              }}
              disabled={loading}
              className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:opacity-50 text-sm font-mono"
            />
          </div>
        </div>
      </Card>

      {/* Preferences Section */}
      <Card className="mb-6">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold mb-1">🎯 Job Preferences</h2>
            <p className="text-sm text-ctp-subtext0">
              Help us find the right jobs and tailor your resume better
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="targetRole">Target Role</Label>
              <input
                id="targetRole"
                type="text"
                placeholder="e.g. Frontend Developer, Data Analyst"
                value={targetRole}
                onChange={(e) => {
                  setTargetRole(e.target.value);
                  setSaved(false);
                }}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
              />
            </div>

            <div>
              <Label htmlFor="experienceLevel">Experience Level</Label>
              <select
                id="experienceLevel"
                value={experienceLevel}
                onChange={(e) => {
                  setExperienceLevel(e.target.value);
                  setSaved(false);
                }}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
              >
                <option value="intern">Internship</option>
                <option value="entry">Entry Level</option>
                <option value="mid">Mid Level</option>
                <option value="senior">Senior</option>
              </select>
            </div>

            <div>
              <Label htmlFor="preferredLocations">
                Preferred Locations
              </Label>
              <input
                id="preferredLocations"
                type="text"
                placeholder="e.g. Remote, New York, London"
                value={preferredLocations}
                onChange={(e) => {
                  setPreferredLocations(e.target.value);
                  setSaved(false);
                }}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
              />
            </div>

            <div>
              <Label htmlFor="desiredSalary">Desired Salary Range</Label>
              <input
                id="desiredSalary"
                type="text"
                placeholder="e.g. $60K-$80K, ₹8-12 LPA"
                value={desiredSalary}
                onChange={(e) => {
                  setDesiredSalary(e.target.value);
                  setSaved(false);
                }}
                className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="skills">Key Skills</Label>
            <input
              id="skills"
              type="text"
              placeholder="e.g. React, Python, SQL, Leadership, Communication"
              value={skills}
              onChange={(e) => {
                setSkills(e.target.value);
                setSaved(false);
              }}
              className="w-full mt-1 px-3 py-2 rounded-lg bg-ctp-surface0 border border-ctp-surface1 text-ctp-text placeholder:text-ctp-subtext0 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
            />
            <p className="text-xs text-ctp-subtext0 mt-1">
              Comma-separated. These help the AI emphasize the right skills in your tailored resumes.
            </p>
          </div>
        </div>
      </Card>

      {/* Save Button */}
      <div className="flex items-center gap-3">
        <Button
          onClick={handleSave}
          disabled={loading || !resume.trim()}
        >
          {loading ? "Saving..." : "Save Profile"}
        </Button>
        {saved && (
          <span className="text-sm text-ctp-green">✓ Saved successfully</span>
        )}
        {saved && (
          <Link href="/search">
            <Button variant="secondary">Search Jobs →</Button>
          </Link>
        )}
      </div>
    </div>
  );
}
