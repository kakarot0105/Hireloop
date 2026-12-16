import Link from "next/link";
import HeroScene, { SignedInRedirect } from "@/components/hero-scene";
import { StatusLight } from "@/components/ui";

const STEPS = [
  {
    title: "Tell it what you want",
    desc: "Answer a few questions about the role and places you want, and add your resume.",
    // a resume page
    icon: "M6.5 3h7.4L18 7.1V20a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM13.5 3v4.5H18M8.5 12h7M8.5 15.5h7M8.5 9h3",
  },
  {
    title: "It finds and tailors",
    desc: "Hireloop finds matching jobs on company career pages and tailors a truthful resume for each one.",
    // a magnifier over a line
    icon: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13ZM15.2 15.2 20 20M7.5 10.5h6",
  },
  {
    title: "It applies and reports back",
    desc: "It sends the applications and emails you a daily summary. Anything it could not finish lands in your Needs you list.",
    // a paper plane
    icon: "M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4 17-6.5Z",
  },
];

const GUARDRAILS = [
  ["Off until you say yes", "Nothing runs until you give consent during setup."],
  ["A daily cap", "20 applications a day by default. You can change it."],
  ["One per company", "At most one application to the same company every 30 days."],
  ["Your blocklist", "Companies on your list are never applied to."],
  [
    "Only jobs that fit",
    "A job must match your role with a score of 60 or more, and the tailored resume must pass an ATS check at 60 or more by default.",
  ],
  [
    "Nothing invented",
    "It rewords and reorders what is already in your resume. It never adds experience or skills you do not have.",
  ],
  [
    "No CAPTCHA or login tricks",
    "It never tries to get past a CAPTCHA or a login. Those jobs go to your Needs you list.",
  ],
];

const focus =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-crust";
/** Page gutter, the same as the top bar so the edges line up. */
const WRAP = "mx-auto max-w-6xl px-4 sm:px-6 lg:px-8";
/** Small mono caps, the label style of the signed-in pages. */
const LABEL = "font-mono text-[11px] uppercase tracking-[0.14em]";
/** Inner top highlight of a layered surface. */
const LINE = "shadow-[inset_0_1px_0_0_rgba(205,214,244,0.05)]";
/** Footer link with a 44 px tap height that does not move its line. */
const FOOT_LINK = `-my-3 inline-block rounded py-3 font-medium text-ctp-text underline underline-offset-4 transition-colors duration-150 hover:text-ctp-mauve ${focus}`;

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

/** Section title followed by a hairline rule (the dashboard's section style, at display size). */
function SectionHead({ id, title }: { id: string; title: string }) {
  return (
    <div className="flex items-center gap-6">
      <h2 id={id} className="text-balance font-display text-3xl font-bold tracking-[-0.03em] text-ctp-text sm:text-4xl">
        {title}
      </h2>
      <span aria-hidden="true" className="mt-2 hidden h-px flex-1 bg-ctp-surface1 sm:block" />
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <SignedInRedirect />

      {/* Hero */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="flight-header-glow pointer-events-none absolute inset-x-0 -top-8 -z-10 h-[560px] lg:h-[640px]"
        />
        <div
          className={`${WRAP} grid items-center gap-8 pt-12 sm:pt-16 lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] lg:gap-0 lg:pb-8`}
        >
          <div className="relative z-10 max-w-xl">
            <p className={`animate-enter flex items-center gap-3 text-ctp-subtext0 ${LABEL}`}>
              <StatusLight state="ok" size="sm" />
              Job applications, handled for you
            </p>
            <h1 className="animate-enter enter-delay-1 mt-6 font-display text-[2.25rem] font-bold leading-[1.04] tracking-[-0.035em] text-ctp-text sm:text-6xl lg:text-[3.25rem] xl:text-[3.75rem]">
              Finds the job.
              <br />
              Tailors your resume.
              <br />
              <span className="text-ctp-mauve">Applies for you.</span>
            </h1>
            <p className="animate-enter enter-delay-2 mt-6 max-w-[34rem] text-lg leading-relaxed text-ctp-subtext1">
              Hireloop finds jobs on company career pages, tailors and ATS-checks your resume for each one,
              sends the application, and emails you a summary every day.
            </p>
            <div className="animate-enter enter-delay-3 mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
              <Link
                href="/register"
                className={`group inline-flex min-h-[56px] items-center justify-center gap-3 rounded-xl bg-ctp-mauve px-8 text-lg font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28),0_12px_40px_-16px_rgba(203,166,247,0.6)] transition-colors duration-150 hover:bg-ctp-lavender ${focus}`}
              >
                Run Hireloop
                <Icon
                  d="M5 12h14M13 6l6 6-6 6"
                  className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-0.5"
                />
              </Link>
              <p className="flex items-center gap-2 font-mono text-xs text-ctp-subtext0">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ctp-green" />
                Free. No card needed.
              </p>
            </div>
          </div>

          <div className="relative -mx-4 h-[320px] sm:mx-0 sm:h-[400px] lg:-mr-16 lg:h-[560px]">
            <HeroScene />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className={`${WRAP} py-16 sm:py-24 lg:pt-16`} aria-labelledby="how">
        <SectionHead id="how" title="How it works" />
        <ol className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={`flex flex-col rounded-xl border border-ctp-surface1 bg-ctp-mantle p-6 ${LINE}`}
            >
              <div className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ctp-mauve/40 bg-ctp-mauve/10 text-ctp-mauve"
                >
                  <Icon d={s.icon} />
                </span>
                <span className={`${LABEL} text-ctp-subtext0`}>
                  Step <span className="tabular-nums text-ctp-mauve">{String(i + 1).padStart(2, "0")}</span>
                </span>
                {/* The rail carries on towards the next step. */}
                <span
                  aria-hidden="true"
                  className={`h-px flex-1 ${
                    i < STEPS.length - 1 ? "bg-gradient-to-r from-ctp-mauve/50 to-ctp-surface1" : "bg-ctp-surface1"
                  }`}
                />
              </div>
              <h3 className="mt-6 font-display text-xl font-semibold tracking-tight text-ctp-text">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-ctp-subtext0">{s.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Free promise */}
      <section className="border-y border-ctp-surface1 bg-ctp-mantle" aria-labelledby="free">
        <div className={`${WRAP} grid gap-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16`}>
          <div>
            <SectionHead id="free" title="Free, for good" />
            <p className="mt-6 max-w-md text-lg leading-relaxed text-ctp-subtext0">
              Hireloop never charges you and never asks for a card. There is no paid plan waiting for you later.
            </p>
          </div>
          <div>
            <dl className={`divide-y divide-ctp-surface1 overflow-hidden rounded-xl border border-ctp-surface1 bg-ctp-base ${LINE}`}>
              <div className="grid gap-2 p-6 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className={`flex items-start gap-2 pt-1 text-ctp-green ${LABEL}`}>
                  <span aria-hidden="true" className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-ctp-green" />
                  <span>
                    Up to <span className="tabular-nums">5</span> a day free
                  </span>
                </dt>
                <dd className="leading-relaxed text-ctp-text">
                  Without your own keys, your resume goes to the shared free AI services (resets daily at{" "}
                  <span className="font-mono text-[0.9em] tabular-nums">00:00</span> UTC).
                </dd>
              </div>
              <div className="grid gap-2 p-6 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className={`flex items-start gap-2 pt-1 text-ctp-blue ${LABEL}`}>
                  <span aria-hidden="true" className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-ctp-blue" />
                  <span>Lift the limit</span>
                </dt>
                <dd className="leading-relaxed text-ctp-text">
                  With your own free AI keys (such as Groq, Cerebras, OpenRouter and NVIDIA), your resume goes only to
                  the services you added. Google Gemini is used only after its opt-in.
                </dd>
              </div>
            </dl>
            <p className="mt-6 max-w-xl text-sm leading-relaxed text-ctp-subtext0">
              Free keys have daily limits, so how many applications Hireloop can send each day depends on the keys
              you add. See the{" "}
              <Link
                href="/privacy"
                className={`rounded text-ctp-text underline underline-offset-4 transition-colors duration-150 hover:text-ctp-mauve ${focus}`}
              >
                privacy page
              </Link>{" "}
              for the shared AI services and whether they may train on data.
            </p>
          </div>
        </div>
      </section>

      {/* Guardrails */}
      <section className={`${WRAP} py-16 sm:py-24`} aria-labelledby="rules">
        <SectionHead id="rules" title="What it will and will not do" />
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ctp-subtext0">
          Hireloop applies in your name, so it works inside limits you can see.
        </p>
        <ul className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {GUARDRAILS.map(([title, desc]) => (
            <li key={title} className="flex gap-4">
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ctp-surface1 bg-ctp-mantle text-ctp-green ${LINE}`}
              >
                <Icon
                  d="M12 3.5 18.5 6v5.5c0 4-2.8 7.2-6.5 8.5-3.7-1.3-6.5-4.5-6.5-8.5V6L12 3.5ZM9 12l2 2 4-4.5"
                  className="h-4 w-4"
                />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold leading-8 tracking-tight text-ctp-text">{title}</h3>
                <p className="mt-1 text-[0.95rem] leading-relaxed text-ctp-subtext0">{desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <footer className="border-t border-ctp-surface1 bg-ctp-mantle">
        <div
          className={`${WRAP} flex flex-col gap-4 py-8 text-sm text-ctp-subtext0 sm:flex-row sm:items-center sm:justify-between`}
        >
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <StatusLight state="ok" size="sm" />
            <span>
              <span className="font-display text-base font-semibold tracking-tight text-ctp-mauve">Hireloop</span>{" "}
              applies to jobs for you, within your rules.
            </span>
          </p>
          <p className="flex flex-wrap items-center gap-x-2">
            <span>Already have an account?</span>
            <Link href="/login" className={FOOT_LINK}>
              Sign in
            </Link>
            <span aria-hidden="true" className="text-ctp-overlay2">
              ·
            </span>
            <Link href="/privacy" className={FOOT_LINK}>
              Privacy
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
