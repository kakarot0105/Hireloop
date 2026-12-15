"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Input, Label, Notice, PageHeader, Panel, Skeleton, Stepper, Textarea } from "@/components/ui";
import { Checkbox, Select, Switch } from "@/components/autopilot-ui";
import { extractContacts, splitFullName } from "@/lib/resume-contacts";
import { CONTRACT_FILTERS, LIMITS, answerErrors, asContractFilter, sanitizeAnswers } from "@/lib/autopilot-validate";
import type { ContractFilter } from "@/lib/autopilot-validate";

type YesNo = "" | "yes" | "no";

interface Answers {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  linkedin: string;
  github: string;
  website: string;
  workAuthorization: YesNo;
  sponsorship: YesNo;
  salary: string;
  noticePeriod: string;
  howHeard: string;
  gender: string;
  race: string;
  veteran: string;
  disability: string;
  consentPrivacy: boolean;
}

const EMPTY: Answers = {
  firstName: "", lastName: "", email: "", phone: "", city: "", linkedin: "", github: "", website: "",
  workAuthorization: "", sponsorship: "", salary: "", noticePeriod: "", howHeard: "",
  gender: "", race: "", veteran: "", disability: "", consentPrivacy: false,
};

const STEPS = [
  { id: 1, label: "Resume", description: "Upload it once" },
  { id: 2, label: "Jobs you want", description: "Role and places" },
  { id: 3, label: "Your answers", description: "For application forms" },
  { id: 4, label: "Consent and limits", description: "Your say-so and caps" },
];

const LABEL = "font-mono text-[11px] uppercase tracking-[0.12em] text-ctp-subtext0";
const HINT = "text-xs text-ctp-overlay2 mt-1.5";
const LINK = "text-ctp-mauve underline-offset-4 hover:underline";
const WHAT_IT_DOES = [
  "Reads open jobs on company career pages (Greenhouse, Lever and Ashby) and picks ones that match you.",
  "Tailors your resume for each job and checks it scores well with applicant tracking systems.",
  "Fills in the application form and submits it, then emails you a summary each day.",
  "Stops and asks you when a form has a CAPTCHA, a login or a question it cannot answer.",
];

// Plain names for the contract-role setting, in the order of CONTRACT_FILTERS.
const CONTRACT_FILTER_LABELS: Record<ContractFilter, string> = {
  include_all: "Include all jobs",
  only_c2c: "Only C2C (corp-to-corp) roles",
  exclude_c2c: "Leave out C2C roles",
  exclude_all_contract: "Leave out all contract roles",
};

function two(n: number): string {
  return String(n).padStart(2, "0");
}

/** Step counter, the step's heading (focused after a step change) and one line under it. */
function StepHead({
  n,
  title,
  headingRef,
  children,
}: {
  n: number;
  title: string;
  headingRef: React.RefObject<HTMLHeadingElement>;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <p className={LABEL}>
        <span className="text-ctp-mauve">Step {two(n)}</span> / {two(STEPS.length)}
      </p>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-2xl font-semibold tracking-[-0.02em] text-ctp-text mt-1.5 focus:outline-none"
      >
        {title}
      </h2>
      {children && <p className="text-sm sm:text-[15px] text-ctp-subtext0 mt-2 leading-relaxed max-w-xl">{children}</p>}
    </div>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <legend className={`${LABEL} mb-4 block w-full`}>{children}</legend>;
}

function OnboardingSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12" role="status" aria-label="Loading">
      <Skeleton variant="line" className="w-16 h-3" />
      <Skeleton className="mt-3 h-9 w-64 max-w-full" />
      <Skeleton variant="line" className="mt-3 w-72 max-w-full" />
      <div className="mt-8 lg:mt-10 grid gap-8 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-10">
        <div className="hidden lg:block space-y-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 px-2">
              <Skeleton variant="circle" className="h-6 w-6" />
              <Skeleton variant="line" className="w-28" />
            </div>
          ))}
        </div>
        <div>
          <Skeleton className="h-11 lg:hidden mb-8" />
          <Skeleton className="h-96" />
        </div>
      </div>
    </div>
  );
}

/** Whole number from min to max, as typed (no silent clamping). */
function inRange(text: string, min: number, max: number): boolean {
  if (!/^\d+$/.test(text.trim())) return false;
  const n = Number(text);
  return n >= min && n <= max;
}

// Wording follows the usual US application forms so saved answers match their options.
const DEMOGRAPHICS: { key: "gender" | "race" | "veteran" | "disability"; label: string; options: string[] }[] = [
  { key: "gender", label: "Gender", options: ["Female", "Male", "Non-binary"] },
  {
    key: "race",
    label: "Race or ethnicity",
    options: [
      "Hispanic or Latino", "White", "Black or African American", "Asian",
      "Native Hawaiian or Other Pacific Islander", "American Indian or Alaska Native", "Two or More Races",
    ],
  },
  {
    key: "veteran",
    label: "Veteran status",
    options: ["I am not a protected veteran", "I identify as one or more of the classifications of protected veteran"],
  },
  {
    key: "disability",
    label: "Disability",
    options: [
      "No, I do not have a disability and have not had one in the past",
      "Yes, I have a disability, or have had one in the past",
    ],
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Focus moves to the new step's heading only after the user changes step.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);

  // Step 1
  const [resume, setResume] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [uploadOk, setUploadOk] = useState(true);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Step 2
  const [role, setRole] = useState("");
  const [locations, setLocations] = useState("");
  const [remoteOk, setRemoteOk] = useState(true);
  const [exclude, setExclude] = useState("");
  const [skipNoSponsorship, setSkipNoSponsorship] = useState(true);
  const [contractFilter, setContractFilter] = useState<ContractFilter>("include_all");
  const [preferCapExempt, setPreferCapExempt] = useState(false);

  // Step 3
  const [answers, setAnswers] = useState<Answers>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");

  // Step 4
  const [hadConsent, setHadConsent] = useState(false);
  const [consent, setConsent] = useState(false);
  // Kept as typed so an out-of-range number shows the allowed range instead of being clamped.
  const [cap, setCap] = useState("20");
  const [minAts, setMinAts] = useState("60");
  const [minMatch, setMinMatch] = useState("60");
  const [blocklist, setBlocklist] = useState("");
  const [dryRun, setDryRun] = useState(true);

  // Finish screen: shown once, the first time setup is saved. Later saves go straight to the dashboard.
  const [wasOnboarded, setWasOnboarded] = useState(false);
  const [done, setDone] = useState(false);
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/autopilot/settings").then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
      fetch("/api/profile").then((r): Promise<{ resume?: string }> => (r.ok ? r.json() : Promise.resolve({}))),
    ])
      .then(([s, p]) => {
        setResume(p.resume || "");
        setRole(s.profile.targetRole || "");
        setLocations(s.profile.locations || "");
        setRemoteOk(s.settings.remoteOk);
        setExclude((s.settings.excludeSeniority || []).join(", "));
        setSkipNoSponsorship(s.settings.skipNoSponsorship !== false);
        setContractFilter(asContractFilter(s.settings.contractFilter) ?? "include_all");
        setPreferCapExempt(s.settings.preferCapExempt === true);
        const a = s.settings.answers || {};
        setAnswers({
          ...EMPTY,
          ...Object.fromEntries(Object.entries(a).filter(([k, v]) => k in EMPTY && v !== undefined && v !== null)),
        } as Answers);
        setAccountName(s.account.name || "");
        setAccountEmail(s.account.email || "");
        setHadConsent(!!s.settings.consentAt);
        setConsent(!!s.settings.consentAt);
        setCap(String(s.settings.dailyCap));
        setMinAts(String(s.settings.minAts));
        setMinMatch(String(s.settings.minMatch));
        setBlocklist((s.settings.blocklist || []).join("\n"));
        setDryRun(s.dryRun);
        setWasOnboarded(!!s.settings.onboardedAt);
        const stepParam = Number(new URLSearchParams(window.location.search).get("step"));
        if (stepParam >= 1 && stepParam <= 4 && (p.resume || stepParam === 1)) setStep(stepParam);
      })
      .catch((status) => {
        if (status === 401) router.push("/login");
        else setError("Could not load your settings. Reload the page to try again.");
      })
      .finally(() => setLoading(false));
  }, [router]);

  // Keep ?step=N in the address so a reload returns here; focus the new heading after a step change.
  useEffect(() => {
    if (loading) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("step") !== String(step)) {
      url.searchParams.set("step", String(step));
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    if (moveFocus.current) {
      moveFocus.current = false;
      headingRef.current?.focus();
    }
  }, [step, loading]);

  useEffect(() => {
    if (!done) return;
    window.scrollTo({ top: 0 });
    doneRef.current?.focus();
  }, [done]);

  function goTo(n: number) {
    moveFocus.current = true;
    setDone(false);
    setStep(n);
  }

  function set<K extends keyof Answers>(key: K, value: Answers[K]) {
    setAnswers((a) => ({ ...a, [key]: value }));
    // The banner under the panel repeats the field error; drop it once that field is edited.
    if (key in fieldErrors) setError("");
    setFieldErrors((f) => {
      if (!(key in f)) return f;
      const rest = { ...f };
      delete rest[key];
      return rest;
    });
  }

  /** Same format checks as the server, shown on the fields. Returns the first bad input's id, or null. */
  function checkAnswers(): string | null {
    const errs = answerErrors(sanitizeAnswers(answers));
    setFieldErrors(Object.fromEntries(errs.map((e) => [e.field, e.message])));
    if (!errs.length) return null;
    setError(errs.length === 1 ? errs[0].message : "Some answers need fixing. See the fields marked in red.");
    return `a-${errs[0].field}`;
  }

  // Fills empty answers from the resume text and the account name; never overwrites.
  function prefill() {
    const found = extractContacts(resume);
    const name = splitFullName(accountName);
    setAnswers((a) => ({
      ...a,
      firstName: a.firstName || name.first,
      lastName: a.lastName || name.last,
      email: a.email || found.email || accountEmail,
      phone: a.phone || found.phone || "",
      linkedin: a.linkedin || found.linkedin || "",
      github: a.github || found.github || "",
      website: a.website || found.website || "",
    }));
  }

  async function upload(file: File) {
    setUploading(true);
    setUploadMsg("");
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/profile", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadOk(false);
        setUploadMsg(data.error || "Upload failed. Try a PDF, DOCX, TXT or MD file.");
        return;
      }
      const fresh = await fetch("/api/profile").then((r) => r.json());
      setResume(fresh.resume || "");
      setUploadOk(true);
      setUploadMsg(`Read ${data.length} characters from ${file.name}.`);
    } catch {
      setUploadOk(false);
      setUploadMsg("Upload failed. Check your connection and try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function next() {
    setError("");
    if (step === 1 && !resume.trim()) return setError("Add your resume to continue.");
    if (step === 2 && !role.trim()) return setError("Enter the role you want.");
    if (step === 2) prefill();
    if (step === 3) {
      const bad = checkAnswers();
      if (bad) return document.getElementById(bad)?.focus();
    }
    goTo(Math.min(4, step + 1));
    window.scrollTo({ top: 0 });
  }

  const capOk = inRange(cap, LIMITS.capMin, LIMITS.capMax);
  const minAtsOk = inRange(minAts, 0, 100);
  const minMatchOk = inRange(minMatch, 0, 100);

  async function finish() {
    setError("");
    if (checkAnswers()) return goTo(3);
    if (!capOk || !minAtsOk || !minMatchOk) {
      setError("Check the limits: each number must be in the range shown under it.");
      document.getElementById(!capOk ? "cap" : !minAtsOk ? "min-ats" : "min-match")?.focus();
      return;
    }
    setSaving(true);
    const payload: Record<string, unknown> = {
      targetRole: role,
      locations,
      remoteOk,
      excludeSeniority: exclude,
      skipNoSponsorship,
      contractFilter,
      preferCapExempt,
      answers: {
        ...answers,
        fullName: `${answers.firstName} ${answers.lastName}`.trim(),
      },
      dailyCap: Number(cap),
      minAts: Number(minAts),
      minMatch: Number(minMatch),
      blocklist,
      onboarded: true,
    };
    if (consent) {
      payload.consent = true;
      payload.enabled = true;
    } else if (hadConsent) {
      payload.consent = false;
    }
    try {
      const res = await fetch("/api/autopilot/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save. Try again.");
        return;
      }
      if (wasOnboarded) router.push("/autopilot");
      else {
        setWasOnboarded(true);
        setDone(true);
      }
    } catch {
      setError("Could not save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <OnboardingSkeleton />;

  const resumeLength = resume.trim().length;
  const preview = resume.trim().slice(0, 700);
  const shownStep = done ? STEPS.length + 1 : step;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        className="animate-enter"
        eyebrow="Setup"
        title="Set up Hireloop"
        subtitle="Four short steps. You can change all of this later."
      />

      <div className="mt-8 lg:mt-10 grid gap-8 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-10">
        {/* Progress: a rail beside the panel on desktop, a bar above it on smaller screens. */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 animate-enter" style={{ animationDelay: "50ms" }}>
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-ctp-surface1 px-2 pb-3">
              <span className={LABEL}>Progress</span>
              <span className="font-mono text-xs tabular-nums text-ctp-subtext0">
                <span className={done ? "text-ctp-green" : "text-ctp-text"}>{two(done ? STEPS.length : step)}</span>/{two(STEPS.length)}
              </span>
            </div>
            <Stepper steps={STEPS} currentStep={shownStep} orientation="vertical" onSelectStep={goTo} />
          </div>
        </aside>

        <div className="min-w-0">
          <Stepper
            steps={STEPS}
            currentStep={shownStep}
            onSelectStep={goTo}
            className="lg:hidden mb-6 animate-enter"
          />

          <div key={done ? "done" : step} className="animate-enter" style={{ animationDelay: "100ms" }}>
            {done && (
              <Panel padding="lg" tone={consent ? "green" : "default"} className="text-center sm:text-left">
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:gap-6">
                  <span
                    aria-hidden="true"
                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border bg-ctp-crust shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] ${
                      consent ? "border-ctp-green/50 text-ctp-green" : "border-ctp-surface2 text-ctp-mauve"
                    }`}
                  >
                    <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path className="animate-draw" pathLength={1} d="m5 12.5 4.5 4.5L19 7" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <p className={LABEL}>Setup complete</p>
                    <h2
                      ref={doneRef}
                      tabIndex={-1}
                      className="font-display text-3xl font-bold leading-tight tracking-[-0.03em] text-ctp-text mt-1.5 focus:outline-none"
                    >
                      {consent ? "Hireloop is on" : "Your settings are saved"}
                    </h2>
                    <p className="text-sm sm:text-[15px] text-ctp-subtext0 mt-2 leading-relaxed max-w-xl">
                      {consent
                        ? dryRun
                          ? "It checks for new jobs every 15 minutes. This server is in dry run, so forms are filled to check them and nothing is submitted."
                          : "It checks for new jobs every 15 minutes and applies within your limits."
                        : "Run Hireloop stays off until you turn it on."}
                    </p>
                  </div>
                </div>

                <dl className="mt-8 grid gap-px overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-surface1 text-left sm:grid-cols-2">
                  {(
                    [
                      ["Target role", role.trim()],
                      ["Locations", [locations.trim(), remoteOk ? "Remote" : ""].filter(Boolean).join(" + ") || "Not set"],
                      ["Applications a day", cap],
                      ["Resume", `${resumeLength.toLocaleString()} characters`],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="min-w-0 bg-ctp-base px-4 py-3">
                      <dt className={LABEL}>{label}</dt>
                      <dd className="mt-1 truncate font-mono text-sm tabular-nums text-ctp-text" title={value}>
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-8 flex justify-center sm:justify-start">
                  <Link
                    href="/autopilot"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-ctp-mauve px-6 py-3 text-base font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-colors duration-150 hover:bg-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle sm:w-auto"
                  >
                    Go to Run Hireloop
                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 8h10M9 4l4 4-4 4" />
                    </svg>
                  </Link>
                </div>
              </Panel>
            )}

            {!done && step === 1 && (
              <Panel padding="lg">
                <StepHead n={1} title="Your resume" headingRef={headingRef}>
                  Hireloop rewords and reorders it for each job. It never adds skills you do not have.
                </StepHead>
                <label
                  htmlFor="resume-file"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) upload(f);
                  }}
                  className={`group mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 sm:py-14 text-center cursor-pointer transition-colors duration-200 focus-within:ring-2 focus-within:ring-ctp-mauve focus-within:ring-offset-2 focus-within:ring-offset-ctp-mantle ${
                    dragging
                      ? "border-ctp-mauve bg-ctp-mauve/10"
                      : "border-ctp-overlay0 bg-ctp-crust/50 hover:border-ctp-mauve/70 hover:bg-ctp-mauve/5"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-14 w-14 items-center justify-center rounded-2xl border bg-ctp-base shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-200 ${
                      dragging ? "border-ctp-mauve text-ctp-mauve" : "border-ctp-surface2 text-ctp-mauve"
                    }`}
                  >
                    {uploading ? (
                      <span className="h-6 w-6 rounded-full border-2 border-ctp-mauve border-t-transparent animate-spin" />
                    ) : (
                      <svg className="h-7 w-7 transition-transform duration-200 group-hover:-translate-y-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
                        <path d="M14 3v5h5" />
                        <path d="M12 17v-6M9.5 13.5 12 11l2.5 2.5" />
                      </svg>
                    )}
                  </span>
                  <span className="mt-4 font-display text-lg font-semibold text-ctp-text">
                    {uploading ? "Reading your file..." : "Drop your resume here, or pick a file"}
                  </span>
                  <span className="mt-2 font-mono text-xs text-ctp-subtext0">
                    PDF, DOCX, TXT or MD <span aria-hidden="true" className="text-ctp-overlay1">/</span> up to 5 MB
                  </span>
                  {!uploading && (
                    <span
                      aria-hidden="true"
                      className="mt-5 inline-flex min-h-[44px] items-center rounded-lg border border-ctp-surface2 bg-ctp-surface0 px-4 text-sm font-medium text-ctp-text shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06)] transition-colors duration-150 group-hover:border-ctp-overlay0 group-hover:bg-ctp-surface1"
                    >
                      {resumeLength ? "Replace file" : "Choose file"}
                    </span>
                  )}
                  <input
                    id="resume-file"
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) upload(f);
                    }}
                  />
                </label>
                {uploadMsg &&
                  (uploadOk ? (
                    <p role="status" className="mt-4 flex items-start gap-2 text-sm text-ctp-green">
                      <svg aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="10" cy="10" r="8" />
                        <path d="m6.8 10.2 2.2 2.2 4.2-4.4" />
                      </svg>
                      <span className="min-w-0 break-words">{uploadMsg}</span>
                    </p>
                  ) : (
                    <Notice tone="error" className="mt-4">
                      {uploadMsg}
                    </Notice>
                  ))}
                {preview ? (
                  <div className="mt-8">
                    <p className="text-sm text-ctp-subtext0 mb-3">
                      What we read ({resumeLength.toLocaleString()} characters). Check that it looks like your resume.
                    </p>
                    <div className="overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-base">
                      <div className="flex items-center justify-between gap-3 border-b border-ctp-surface1 px-4 py-2.5">
                        <span className={LABEL}>Parsed text</span>
                        <span className="font-mono text-[11px] tabular-nums text-ctp-subtext0">
                          {resumeLength > preview.length ? `first ${preview.length} shown` : "all shown"}
                        </span>
                      </div>
                      <pre
                        tabIndex={0}
                        aria-label="Text read from your resume"
                        className="max-h-64 overflow-auto whitespace-pre-wrap break-words px-4 py-4 text-[13px] leading-relaxed text-ctp-subtext1 font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ctp-mauve"
                      >
                        {preview}
                        {resumeLength > preview.length ? "\n..." : ""}
                      </pre>
                    </div>
                    <p className={HINT + " mt-3"}>
                      To edit the text by hand, use your <Link href="/profile" className={LINK}>profile</Link>.
                    </p>
                  </div>
                ) : null}
              </Panel>
            )}

            {!done && step === 2 && (
              <Panel padding="lg">
                <StepHead n={2} title="Jobs you want" headingRef={headingRef}>
                  Hireloop only applies to jobs that match these.
                </StepHead>
                <div className="mt-8 space-y-6">
                  <div>
                    <Label htmlFor="role">Target role</Label>
                    <Input id="role" value={role} onChange={(e) => {
                        setRole(e.target.value);
                        setError("");
                      }} placeholder="Backend engineer" maxLength={200} />
                  </div>
                  <div>
                    <Label htmlFor="locations">Locations, separated by commas</Label>
                    <Input id="locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="New York, Austin" maxLength={500} />
                  </div>
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-ctp-surface1 bg-ctp-crust/50 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ctp-text">Remote jobs are fine</p>
                      <p className="text-xs text-ctp-subtext0 mt-0.5">Remote jobs match whatever the location.</p>
                    </div>
                    <Switch checked={remoteOk} onChange={setRemoteOk} label="Remote jobs are fine" />
                  </div>
                  <div>
                    <Label htmlFor="exclude">Skip titles with these words</Label>
                    <Input id="exclude" value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="Senior, Staff, Principal, Manager" />
                    <p className={HINT}>Separated by commas. Leave empty to keep every level.</p>
                  </div>
                </div>

                <div className="mt-8 border-t border-ctp-surface1 pt-8">
                  <fieldset className="space-y-6">
                    <GroupLabel>Visa and contract filters</GroupLabel>
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-ctp-surface1 bg-ctp-crust/50 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ctp-text">Skip jobs that say they do not sponsor visas</p>
                        <p className="text-xs text-ctp-subtext0 mt-0.5 leading-relaxed">
                          Only jobs that say so in the listing are skipped. Jobs that do not mention sponsorship are kept.{" "}
                          {answers.sponsorship === "yes"
                            ? "Used because you answered Yes to \"Need visa sponsorship?\"."
                            : "Used only when you answer Yes to \"Need visa sponsorship?\" in the next step."}
                        </p>
                      </div>
                      <Switch
                        checked={skipNoSponsorship}
                        onChange={setSkipNoSponsorship}
                        label="Skip jobs that say they do not sponsor visas"
                      />
                    </div>
                    <div>
                      <Label htmlFor="contract-filter">Contract roles</Label>
                      <Select
                        id="contract-filter"
                        value={contractFilter}
                        onChange={(e) => setContractFilter(asContractFilter(e.target.value) ?? "include_all")}
                        aria-describedby="contract-filter-hint"
                      >
                        {CONTRACT_FILTERS.map((f) => (
                          <option key={f} value={f}>
                            {CONTRACT_FILTER_LABELS[f]}
                          </option>
                        ))}
                      </Select>
                      <p id="contract-filter-hint" className={HINT}>
                        Read from the wording of each listing. C2C roles are rare on company career pages, so &quot;Only C2C&quot;
                        can leave very few jobs.
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-ctp-surface1 bg-ctp-crust/50 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ctp-text">Put likely cap-exempt employers first</p>
                        <p className="text-xs text-ctp-subtext0 mt-0.5 leading-relaxed">
                          Universities, university hospitals, nonprofit research institutes and government research labs can
                          often hire on H-1B outside the yearly lottery. Hireloop guesses this from the employer&apos;s name and
                          the listing, so check it yourself. No job is left out; these are just tried first.
                        </p>
                      </div>
                      <Switch
                        checked={preferCapExempt}
                        onChange={setPreferCapExempt}
                        label="Put likely cap-exempt employers first"
                      />
                    </div>
                  </fieldset>
                </div>
              </Panel>
            )}

            {!done && step === 3 && (
              <Panel padding="lg">
                <StepHead n={3} title="Your answers" headingRef={headingRef}>
                  Used to fill application forms. We filled in what we found in your resume; check it.
                </StepHead>
                <fieldset className="mt-8 grid sm:grid-cols-2 gap-x-4 gap-y-5">
                  <GroupLabel>Contact details</GroupLabel>
                  {(
                    [
                      ["firstName", "First name", "text"],
                      ["lastName", "Last name", "text"],
                      ["email", "Email", "email"],
                      ["phone", "Phone", "tel"],
                      ["city", "City", "text"],
                      ["linkedin", "LinkedIn", "url"],
                      ["github", "GitHub", "url"],
                      ["website", "Website", "url"],
                    ] as const
                  ).map(([key, label, type]) => (
                    <div key={key}>
                      <Label htmlFor={`a-${key}`}>{label}</Label>
                      <Input
                        id={`a-${key}`}
                        type={type}
                        value={answers[key]}
                        onChange={(e) => set(key, e.target.value)}
                        maxLength={300}
                        aria-invalid={fieldErrors[key] ? true : undefined}
                        aria-describedby={fieldErrors[key] ? `a-${key}-error` : undefined}
                      />
                      {fieldErrors[key] && (
                        <p id={`a-${key}-error`} className="text-xs text-ctp-red mt-1.5">
                          {fieldErrors[key]}
                        </p>
                      )}
                    </div>
                  ))}
                </fieldset>

                <div className="mt-8 border-t border-ctp-surface1 pt-8">
                <fieldset className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
                  <GroupLabel>Work questions</GroupLabel>
                  <div>
                    <Label htmlFor="a-auth">Allowed to work in the job&apos;s country?</Label>
                    <Select id="a-auth" value={answers.workAuthorization} onChange={(e) => set("workAuthorization", e.target.value as YesNo)}>
                      <option value="">Ask me each time</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="a-sponsor">Need visa sponsorship?</Label>
                    <Select id="a-sponsor" value={answers.sponsorship} onChange={(e) => set("sponsorship", e.target.value as YesNo)}>
                      <option value="">Ask me each time</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="a-salary">Expected salary</Label>
                    <Input id="a-salary" value={answers.salary} onChange={(e) => set("salary", e.target.value)} placeholder="120,000 USD" maxLength={200} />
                  </div>
                  <div>
                    <Label htmlFor="a-notice">Notice period or start date</Label>
                    <Input id="a-notice" value={answers.noticePeriod} onChange={(e) => set("noticePeriod", e.target.value)} placeholder="2 weeks" maxLength={200} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="a-heard">How did you hear about the job?</Label>
                    <Input id="a-heard" value={answers.howHeard} onChange={(e) => set("howHeard", e.target.value)} placeholder="Company careers page" maxLength={200} />
                  </div>
                  <p className="text-xs text-ctp-overlay2 sm:col-span-2">
                    When a form asks a yes or no question you left on &quot;Ask me each time&quot;, the job goes to &quot;Needs you&quot;.
                  </p>
                </fieldset>
                </div>

                <div className="mt-8 border-t border-ctp-surface1 pt-8">
                <fieldset className="grid sm:grid-cols-2 gap-x-4 gap-y-5">
                  <GroupLabel>Voluntary questions</GroupLabel>
                  <p className="text-sm text-ctp-subtext0 sm:col-span-2">
                    Voluntary questions. &quot;Decline to answer&quot; is picked unless you choose otherwise.
                  </p>
                  {DEMOGRAPHICS.map((d) => (
                    <div key={d.key} className="min-w-0">
                      <Label htmlFor={`a-${d.key}`}>{d.label}</Label>
                      <Select id={`a-${d.key}`} value={answers[d.key]} onChange={(e) => set(d.key, e.target.value)}>
                        <option value="">Decline to answer</option>
                        {d.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </fieldset>
                </div>

                <div className="mt-8 pt-6 border-t border-ctp-surface1">
                  <Checkbox id="a-privacy" checked={answers.consentPrivacy} onChange={(v) => set("consentPrivacy", v)}>
                    Tick the privacy-policy box on forms for me. Many forms require it; without it those jobs go to &quot;Needs you&quot;.
                  </Checkbox>
                </div>
              </Panel>
            )}

            {!done && step === 4 && (
              <Panel padding="none" className="overflow-hidden">
                <div className="p-6 sm:p-8">
                  <StepHead n={4} title="What Hireloop does for you" headingRef={headingRef} />
                  <ul className="mt-6 divide-y divide-ctp-surface1/70 border-y border-ctp-surface1/70">
                    {WHAT_IT_DOES.map((text, i) => (
                      <li key={text} className="flex items-start gap-4 py-3.5">
                        <span aria-hidden="true" className="mt-0.5 font-mono text-xs tabular-nums text-ctp-mauve">
                          {two(i + 1)}
                        </span>
                        <span className="text-sm sm:text-[15px] leading-relaxed text-ctp-subtext1">{text}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-6 space-y-3">
                    {dryRun && (
                      <Notice tone="warn">
                        This server is in dry run: forms are filled to check them, but nothing is submitted until the operator turns live
                        submits on.
                      </Notice>
                    )}
                    <Notice>
                      Without your own keys, you get up to 5 free tailored applications a day (resets at 00:00 UTC), and your
                      resume goes to the shared free AI services. With your own keys, it goes only to the services you added;
                      Google Gemini is used only after its opt-in. Add your own free keys at any time to lift the limit.
                    </Notice>
                  </div>
                </div>

                <div className="border-t border-ctp-surface1 p-6 sm:p-8">
                  <p className={LABEL}>Guard rails</p>
                  <h2 className="font-display text-xl font-semibold tracking-tight text-ctp-text mt-1">Limits</h2>
                  <div className="mt-6 grid sm:grid-cols-3 gap-x-4 gap-y-5">
                    {(
                      [
                        ["cap", "Applications a day", cap, setCap, capOk, LIMITS.capMin, LIMITS.capMax],
                        ["min-ats", "Lowest ATS score", minAts, setMinAts, minAtsOk, 0, 100],
                        ["min-match", "Lowest match score", minMatch, setMinMatch, minMatchOk, 0, 100],
                      ] as const
                    ).map(([id, label, value, setValue, ok, min, max]) => (
                      <div key={id}>
                        <Label htmlFor={id}>{label}</Label>
                        <Input
                          id={id}
                          type="number"
                          inputMode="numeric"
                          min={min}
                          max={max}
                          step={1}
                          value={value}
                          onChange={(e) => {
                            setValue(e.target.value);
                            setError("");
                          }}
                          aria-invalid={ok ? undefined : true}
                          aria-describedby={`${id}-range`}
                          className="font-mono text-base tabular-nums"
                        />
                        <p id={`${id}-range`} className={`text-xs mt-1.5 ${ok ? "font-mono tabular-nums text-ctp-overlay2" : "text-ctp-red"}`}>
                          {ok ? `${min} to ${max}` : `Enter a whole number from ${min} to ${max}.`}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-6">
                    <Label htmlFor="blocklist">Never apply to these companies</Label>
                    <Textarea id="blocklist" rows={4} value={blocklist} onChange={(e) => setBlocklist(e.target.value)} placeholder={"One company per line"} />
                  </div>
                  <p className={HINT + " mt-3"}>Hireloop also applies to each company at most once every 30 days.</p>
                </div>

                <div className={`border-t p-6 sm:p-8 transition-colors duration-200 ${consent ? "border-ctp-mauve/45 bg-ctp-mauve/[0.06]" : "border-ctp-surface1 bg-ctp-base/60"}`}>
                  <p className={LABEL}>Your consent</p>
                  <div className="mt-4">
                    <Checkbox id="consent" checked={consent} onChange={setConsent}>
                      I want Hireloop to apply to jobs for me, using my resume and the answers above, within these limits. Without
                      my own keys, my resume goes to the shared free AI services. With my own keys, it goes only to the services
                      I added; Google Gemini is used only after its opt-in. I can turn it off at any time.
                    </Checkbox>
                  </div>
                  {!consent && (
                    <p className="text-xs text-ctp-subtext0 mt-3 pl-8">
                      Without this, your settings are saved and Run Hireloop stays off.
                    </p>
                  )}
                  <p className="text-sm text-ctp-subtext0 mt-3 pl-8 leading-relaxed">
                    See the shared AI services, whether they may train on your data, what Hireloop stores, and how to delete
                    it on the{" "}
                    <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={LINK}>
                      privacy page<span className="sr-only"> (opens in a new tab)</span>
                    </Link>
                    .
                  </p>
                </div>
              </Panel>
            )}
          </div>

          {error && !done && (
            <div className="mt-5">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          {!done && (
            <div className="mt-6 flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => goTo(Math.max(1, step - 1))} disabled={step === 1 || saving}>
                <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 12.5 5.5 8 10 3.5" />
                </svg>
                Back
              </Button>
              {step < 4 ? (
                <Button onClick={next} disabled={uploading} className="min-w-[9rem]">
                  Continue
                  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 8h10M9 4l4 4-4 4" />
                  </svg>
                </Button>
              ) : (
                <Button onClick={finish} disabled={saving} className="min-w-[9rem]">
                  {saving ? "Saving..." : consent ? "Save and turn on" : "Save"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
