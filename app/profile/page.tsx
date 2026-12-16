"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Input, Label, PageHeader, Panel, Skeleton, Textarea } from "@/components/ui";
import { Select } from "@/components/autopilot-ui";
import {
  BusyRing,
  IconTile,
  INSET,
  KitIcon,
  LINK_BUTTON,
  OrRule,
  SavedMark,
  enter,
} from "@/components/settings-kit";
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
    return <ProfileSkeleton />;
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

  const uploadFailed = uploadStatus.includes("failed") || uploadStatus.includes("error");
  const field = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setter(e.target.value);
    setSaved(false);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Onboarding Banner */}
      {!hasResume && (
        <section
          aria-labelledby="profile-welcome"
          className={`animate-enter relative mb-8 overflow-hidden rounded-xl border border-ctp-mauve/45 bg-ctp-mantle p-5 sm:p-6 ${INSET}`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_120%_at_0%_0%,rgba(203,166,247,0.12),transparent_70%)]"
          />
          <div className="relative">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ctp-mauve">Getting started</p>
            <h2 id="profile-welcome" className="mt-1 font-display text-xl font-semibold tracking-tight text-ctp-text">
              Welcome to Hireloop!
            </h2>
            <p className="mt-1 text-sm text-ctp-subtext1">Get started in 3 easy steps:</p>
            <ol role="list" className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-3">
              {["Upload your resume below", "Search for jobs", "Get tailored resumes & apply"].map((step, i) => (
                <li
                  key={step}
                  className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${
                    i === 0 ? "border-ctp-mauve/40 bg-ctp-mauve/10 font-medium text-ctp-text" : "border-ctp-surface1 bg-ctp-crust/50 text-ctp-subtext0"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${
                      i === 0 ? "bg-ctp-mauve text-ctp-crust" : "border border-ctp-surface2 text-ctp-subtext0"
                    }`}
                  >
                    {i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      <PageHeader
        className="animate-enter"
        eyebrow="Profile"
        title="Your Profile"
        subtitle="Your resume and preferences power the AI to create tailored applications"
      />

      {/* Resume Section */}
      <div className="animate-enter mt-8" {...enter(1)}>
        <Panel padding="none" className="overflow-hidden">
          <div className="flex items-start gap-4 border-b border-ctp-surface1 p-5 sm:p-6">
            <IconTile name="doc" />
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 font-display text-lg font-semibold tracking-tight text-ctp-text">
                Resume
                {hasResume && <SavedMark>Uploaded</SavedMark>}
              </h2>
              <p className="mt-0.5 text-sm leading-relaxed text-ctp-subtext0">
                Upload your base resume — we&apos;ll tailor it for every job you find
              </p>
            </div>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            {/* File Upload */}
            <div className="flex flex-col gap-3 rounded-lg border border-dashed border-ctp-surface2 bg-ctp-crust/50 p-4 sm:flex-row sm:items-center">
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileUpload}
                disabled={uploading}
                className="peer sr-only"
                id="resume-file"
              />
              <label
                htmlFor="resume-file"
                className={`${uploading ? "cursor-wait" : "cursor-pointer"} inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-ctp-surface2 bg-ctp-surface0 px-4 py-2.5 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 hover:border-ctp-overlay0 hover:bg-ctp-surface1 peer-focus-visible:ring-2 peer-focus-visible:ring-ctp-mauve peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ctp-crust`}
              >
                {uploading ? (
                  <span className="flex items-center gap-2">
                    <BusyRing className="border-ctp-mauve/30 border-t-ctp-mauve" />
                    Uploading...
                  </span>
                ) : (
                  <>
                    <KitIcon name="clip" className="h-4 w-4 text-ctp-mauve" />
                    Upload PDF / DOCX / TXT / MD
                  </>
                )}
              </label>
              {uploadStatus ? (
                <span
                  role={uploadFailed ? "alert" : "status"}
                  className={`inline-flex items-start gap-1.5 text-sm ${uploadFailed ? "text-ctp-red" : "text-ctp-green"}`}
                >
                  {uploadFailed && <KitIcon name="alert" className="mt-0.5 h-4 w-4" />}
                  {uploadStatus}
                </span>
              ) : (
                <span className="font-mono text-xs text-ctp-subtext0">Up to 5 MB</span>
              )}
            </div>

            <OrRule>or paste below</OrRule>

            {/* Paste Resume */}
            <div>
              <Label htmlFor="resume" className="sr-only">
                Resume text
              </Label>
              <Textarea
                id="resume"
                rows={12}
                placeholder="Paste your resume or CV here in plain text or markdown..."
                value={resume}
                onChange={(e) => {
                  setResume(e.target.value);
                  setSaved(false);
                }}
                disabled={loading}
                className="font-mono text-[13px] leading-6 disabled:opacity-50"
              />
              <p className="mt-1.5 text-right font-mono text-[11px] tabular-nums text-ctp-subtext0" aria-hidden="true">
                {resume.length.toLocaleString()} characters
              </p>
            </div>
          </div>
        </Panel>
      </div>

      {/* Preferences Section */}
      <div className="animate-enter mt-6" {...enter(2)}>
        <Panel padding="none" className="overflow-hidden">
          <div className="flex items-start gap-4 border-b border-ctp-surface1 p-5 sm:p-6">
            <IconTile name="target" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold tracking-tight text-ctp-text">Job Preferences</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-ctp-subtext0">
                Help us find the right jobs and tailor your resume better
              </p>
            </div>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <Label htmlFor="targetRole">Target Role</Label>
                <Input
                  id="targetRole"
                  type="text"
                  placeholder="e.g. Frontend Developer, Data Analyst"
                  value={targetRole}
                  onChange={field(setTargetRole)}
                />
              </div>

              <div>
                <Label htmlFor="experienceLevel">Experience Level</Label>
                <Select
                  id="experienceLevel"
                  value={experienceLevel}
                  onChange={(e) => {
                    setExperienceLevel(e.target.value);
                    setSaved(false);
                  }}
                >
                  <option value="intern">Internship</option>
                  <option value="entry">Entry Level</option>
                  <option value="mid">Mid Level</option>
                  <option value="senior">Senior</option>
                </Select>
              </div>

              <div>
                <Label htmlFor="preferredLocations">Preferred Locations</Label>
                <Input
                  id="preferredLocations"
                  type="text"
                  placeholder="e.g. Remote, New York, London"
                  value={preferredLocations}
                  onChange={field(setPreferredLocations)}
                />
              </div>

              <div>
                <Label htmlFor="desiredSalary">Desired Salary Range</Label>
                <Input
                  id="desiredSalary"
                  type="text"
                  placeholder="e.g. $60K-$80K, ₹8-12 LPA"
                  value={desiredSalary}
                  onChange={field(setDesiredSalary)}
                  className="font-mono placeholder:font-sans"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="skills">Key Skills</Label>
              <Input
                id="skills"
                type="text"
                placeholder="e.g. React, Python, SQL, Leadership, Communication"
                value={skills}
                onChange={field(setSkills)}
              />
              <p className="mt-1.5 text-xs leading-relaxed text-ctp-subtext0">
                Comma-separated. These help the AI emphasize the right skills in your tailored resumes.
              </p>
            </div>
          </div>
        </Panel>
      </div>

      {/* Save Button */}
      <div
        className={`animate-enter mt-6 flex flex-col gap-3 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4 sm:flex-row sm:items-center sm:p-5 ${INSET}`}
        {...enter(3)}
      >
        <Button onClick={handleSave} disabled={loading || !resume.trim()} className="w-full sm:w-auto sm:min-w-[140px]">
          {loading && <BusyRing />}
          {loading ? "Saving..." : "Save Profile"}
        </Button>
        {saved && (
          <span role="status" className="inline-flex items-center gap-1.5 text-sm text-ctp-green">
            <KitIcon name="check" />
            Saved successfully
          </span>
        )}
        {!saved && !resume.trim() && (
          <span className="text-sm text-ctp-subtext0">Add your resume to save.</span>
        )}
        {saved && (
          <Link href="/search" className={`${LINK_BUTTON} sm:ml-auto`}>
            Search Jobs
            <KitIcon name="arrow" className="h-4 w-4" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** Same outline as the loaded page, so nothing jumps when the data arrives. */
function ProfileSkeleton() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-20 !h-3" />
      <Skeleton variant="line" className="mt-3 w-52 !h-9" />
      <Skeleton variant="line" className="mt-3 w-96 max-w-full" />
      <Skeleton className="mt-8 h-[460px]" />
      <Skeleton className="mt-6 h-72" />
    </div>
  );
}
