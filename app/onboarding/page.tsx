"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Card, Input, Label, Textarea } from "@/components/ui";
import { Checkbox, Notice, Select, Spinner, Switch } from "@/components/autopilot-ui";
import { extractContacts, splitFullName } from "@/lib/resume-contacts";
import { LIMITS, answerErrors, sanitizeAnswers } from "@/lib/autopilot-validate";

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

const STEPS = ["Resume", "Jobs you want", "Your answers", "Consent and limits"];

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
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Step 2
  const [role, setRole] = useState("");
  const [locations, setLocations] = useState("");
  const [remoteOk, setRemoteOk] = useState(true);
  const [exclude, setExclude] = useState("");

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

  function goTo(n: number) {
    moveFocus.current = true;
    setStep(n);
  }

  function set<K extends keyof Answers>(key: K, value: Answers[K]) {
    setAnswers((a) => ({ ...a, [key]: value }));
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
        setUploadMsg(data.error || "Upload failed. Try a PDF, DOCX, TXT or MD file.");
        return;
      }
      const fresh = await fetch("/api/profile").then((r) => r.json());
      setResume(fresh.resume || "");
      setUploadMsg(`Read ${data.length} characters from ${file.name}.`);
    } catch {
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
      router.push("/autopilot");
    } catch {
      setError("Could not save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;

  const preview = resume.trim().slice(0, 700);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <h1 className="text-2xl font-bold">Set up Hireloop</h1>
      <p className="text-ctp-subtext0 mt-1">Four short steps. You can change all of this later.</p>

      {/* Progress */}
      <nav aria-label="Setup progress" className="mt-6 mb-8">
        <div
          className="h-1.5 bg-ctp-surface1 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={step}
          aria-label={`Step ${step} of 4`}
        >
          <div className="h-full bg-ctp-mauve rounded-full transition-all duration-300" style={{ width: `${(step / 4) * 100}%` }} />
        </div>
        <ol className="mt-3 grid grid-cols-4 gap-2 text-xs">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li key={label} aria-current={state === "current" ? "step" : undefined}>
                <button
                  type="button"
                  disabled={n > step}
                  onClick={() => goTo(n)}
                  className={`text-left w-full rounded focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50 disabled:cursor-default ${
                    state === "current" ? "text-ctp-text font-medium" : state === "done" ? "text-ctp-mauve hover:underline" : "text-ctp-overlay0"
                  }`}
                >
                  <span className="block">{n}.</span>
                  <span className="hidden sm:block">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="sm:hidden mt-1 text-sm text-ctp-text">{STEPS[step - 1]}</p>
      </nav>

      {step === 1 && (
        <Card>
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
            Your resume
          </h2>
          <p className="text-sm text-ctp-subtext0 mt-1 mb-4">
            Hireloop rewords and reorders it for each job. It never adds skills you do not have.
          </p>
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
            className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-10 text-center cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-ctp-mauve/50 ${
              dragging ? "border-ctp-mauve bg-ctp-mauve/10" : "border-ctp-surface1 hover:border-ctp-overlay0"
            }`}
          >
            <span className="font-medium text-ctp-text">
              {uploading ? "Reading your file..." : "Drop your resume here, or pick a file"}
            </span>
            <span className="text-xs text-ctp-subtext0">PDF, DOCX, TXT or MD</span>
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
          {uploadMsg && <p className="text-sm text-ctp-subtext0 mt-3">{uploadMsg}</p>}
          {preview ? (
            <div className="mt-5">
              <p className="text-sm text-ctp-subtext0 mb-2">
                What we read ({resume.trim().length.toLocaleString()} characters). Check that it looks like your resume.
              </p>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-ctp-base border border-ctp-surface1 p-4 text-xs text-ctp-subtext0 font-sans">
                {preview}
                {resume.trim().length > preview.length ? "\n..." : ""}
              </pre>
              <p className="text-xs text-ctp-overlay0 mt-2">
                To edit the text by hand, use your <Link href="/profile" className="text-ctp-mauve hover:underline">profile</Link>.
              </p>
            </div>
          ) : null}
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-5">
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
              Jobs you want
            </h2>
            <p className="text-sm text-ctp-subtext0 mt-1">Hireloop only applies to jobs that match these.</p>
          </div>
          <div>
            <Label htmlFor="role">Target role</Label>
            <Input id="role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Backend engineer" maxLength={200} />
          </div>
          <div>
            <Label htmlFor="locations">Locations, separated by commas</Label>
            <Input id="locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="New York, Austin" maxLength={500} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ctp-text">Remote jobs are fine</p>
              <p className="text-xs text-ctp-subtext0">Remote jobs match whatever the location.</p>
            </div>
            <Switch checked={remoteOk} onChange={setRemoteOk} label="Remote jobs are fine" />
          </div>
          <div>
            <Label htmlFor="exclude">Skip titles with these words</Label>
            <Input id="exclude" value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="Senior, Staff, Principal, Manager" />
            <p className="text-xs text-ctp-overlay0 mt-1">Separated by commas. Leave empty to keep every level.</p>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-6">
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
              Your answers
            </h2>
            <p className="text-sm text-ctp-subtext0 mt-1">
              Used to fill application forms. We filled in what we found in your resume; check it.
            </p>
          </div>
          <fieldset className="grid sm:grid-cols-2 gap-4">
            <legend className="sr-only">Contact details</legend>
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
                  <p id={`a-${key}-error`} className="text-xs text-ctp-red mt-1">
                    {fieldErrors[key]}
                  </p>
                )}
              </div>
            ))}
          </fieldset>

          <fieldset className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-ctp-surface1">
            <legend className="sr-only">Work questions</legend>
            <div className="pt-4">
              <Label htmlFor="a-auth">Allowed to work in the job&apos;s country?</Label>
              <Select id="a-auth" value={answers.workAuthorization} onChange={(e) => set("workAuthorization", e.target.value as YesNo)}>
                <option value="">Ask me each time</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </div>
            <div className="sm:pt-4">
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
          </fieldset>
          <p className="text-xs text-ctp-overlay0 -mt-2">
            When a form asks a yes or no question you left on &quot;Ask me each time&quot;, the job goes to &quot;Needs you&quot;.
          </p>

          <fieldset className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-ctp-surface1">
            <legend className="sr-only">Voluntary questions</legend>
            <p className="text-sm text-ctp-subtext0 sm:col-span-2">
              Voluntary questions. &quot;Decline to answer&quot; is picked unless you choose otherwise.
            </p>
            {DEMOGRAPHICS.map((d) => (
              <div key={d.key}>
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

          <div className="pt-4 border-t border-ctp-surface1">
            <Checkbox id="a-privacy" checked={answers.consentPrivacy} onChange={(v) => set("consentPrivacy", v)}>
              Tick the privacy-policy box on forms for me. Many forms require it; without it those jobs go to &quot;Needs you&quot;.
            </Checkbox>
          </div>
        </Card>
      )}

      {step === 4 && (
        <div className="space-y-5">
          <Card>
            <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
              What Hireloop does for you
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-ctp-subtext0 list-disc pl-5">
              <li>Reads open jobs on company career pages (Greenhouse, Lever and Ashby) and picks ones that match you.</li>
              <li>Tailors your resume for each job and checks it scores well with applicant tracking systems.</li>
              <li>Fills in the application form and submits it, then emails you a summary each day.</li>
              <li>Stops and asks you when a form has a CAPTCHA, a login or a question it cannot answer.</li>
            </ul>
            <div className="mt-4 space-y-3">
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
          </Card>

          <Card className="space-y-5">
            <h2 className="text-lg font-semibold">Limits</h2>
            <div className="grid sm:grid-cols-3 gap-4">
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
                    onChange={(e) => setValue(e.target.value)}
                    aria-invalid={ok ? undefined : true}
                    aria-describedby={`${id}-range`}
                  />
                  <p id={`${id}-range`} className={`text-xs mt-1 ${ok ? "text-ctp-overlay0" : "text-ctp-red"}`}>
                    {ok ? `${min} to ${max}` : `Enter a whole number from ${min} to ${max}.`}
                  </p>
                </div>
              ))}
            </div>
            <div>
              <Label htmlFor="blocklist">Never apply to these companies</Label>
              <Textarea id="blocklist" rows={4} value={blocklist} onChange={(e) => setBlocklist(e.target.value)} placeholder={"One company per line"} />
            </div>
            <p className="text-xs text-ctp-overlay0">Hireloop also applies to each company at most once every 30 days.</p>
          </Card>

          <Card>
            <Checkbox id="consent" checked={consent} onChange={setConsent}>
              I want Hireloop to apply to jobs for me, using my resume and the answers above, within these limits. Without
              my own keys, my resume goes to the shared free AI services. With my own keys, it goes only to the services
              I added; Google Gemini is used only after its opt-in. I can turn it off at any time.
            </Checkbox>
            {!consent && (
              <p className="text-xs text-ctp-overlay0 mt-3 pl-7">
                Without this, your settings are saved and Run Hireloop stays off.
              </p>
            )}
            <p className="text-sm text-ctp-subtext0 mt-3 pl-7">
              See the shared AI services, whether they may train on your data, what Hireloop stores, and how to delete
              it on the{" "}
              <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="text-ctp-mauve hover:underline">
                privacy page<span className="sr-only"> (opens in a new tab)</span>
              </Link>
              .
            </p>
          </Card>
        </div>
      )}

      {error && (
        <div className="mt-5">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => goTo(Math.max(1, step - 1))} disabled={step === 1 || saving}>
          Back
        </Button>
        {step < 4 ? (
          <Button onClick={next} disabled={uploading}>
            Continue
          </Button>
        ) : (
          <Button onClick={finish} disabled={saving}>
            {saving ? "Saving..." : consent ? "Save and turn on" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
}
