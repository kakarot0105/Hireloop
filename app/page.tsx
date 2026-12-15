import Link from "next/link";
import HeroScene, { SignedInRedirect } from "@/components/hero-scene";

const STEPS = [
  {
    title: "Tell it what you want",
    desc: "Answer a few questions about the role and places you want, and add your resume.",
  },
  {
    title: "It finds and tailors",
    desc: "Hireloop finds matching jobs on company career pages and tailors a truthful resume for each one.",
  },
  {
    title: "It applies and reports back",
    desc: "It sends the applications and emails you a daily summary. Anything it could not finish lands in your Needs you list.",
  },
];

const GUARDRAILS = [
  ["Off until you say yes", "Nothing runs until you give consent during setup."],
  ["A daily cap", "20 applications a day by default. You can change it."],
  ["One per company", "At most one application to the same company every 30 days."],
  ["Your blocklist", "Companies on your list are never applied to."],
  [
    "Only jobs that fit",
    "A job must match your role with a score of 60 or more, and the tailored resume must pass an ATS check at 80 or more by default.",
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
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-lavender focus-visible:ring-offset-4 focus-visible:ring-offset-ctp-base";

export default function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <SignedInRedirect />

      {/* Hero */}
      <section className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(60% 55% at 75% 45%, rgba(203,166,247,0.10), transparent 70%), radial-gradient(40% 40% at 10% 0%, rgba(137,180,250,0.07), transparent 70%)",
          }}
        />
        <div className="mx-auto grid max-w-6xl items-center gap-4 px-5 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] lg:gap-0 lg:px-8 lg:pb-10 lg:pt-20">
          <div className="relative z-10 max-w-xl">
            <h1 className="text-[2.2rem] font-extrabold leading-[1.02] tracking-[-0.035em] text-ctp-text sm:text-6xl lg:text-[3.15rem] xl:text-[3.6rem]">
              Finds the job.
              <br />
              Tailors your resume.
              <br />
              Applies for you.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ctp-subtext0">
              Hireloop finds jobs on company career pages, tailors and ATS-checks your resume for each one,
              sends the application, and emails you a summary every day.
            </p>
            <div className="mt-9 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
              <Link
                href="/register"
                className={`inline-flex items-center justify-center rounded-xl bg-ctp-mauve px-8 py-4 text-lg font-semibold text-ctp-base shadow-[0_10px_40px_-10px_rgba(203,166,247,0.65)] transition-colors hover:bg-ctp-lavender ${focus}`}
              >
                Run Hireloop
              </Link>
              <p className="text-sm text-ctp-subtext0">Free. No card needed.</p>
            </div>
          </div>

          <div className="relative -mx-5 h-[320px] sm:mx-0 sm:h-[400px] lg:-mr-16 lg:h-[560px]">
            <HeroScene />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28 lg:px-8" aria-labelledby="how">
        <h2 id="how" className="text-3xl font-bold tracking-tight text-ctp-text sm:text-4xl">
          How it works
        </h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative border-t border-ctp-surface1 pt-6">
              <span
                aria-hidden="true"
                className="absolute -top-px left-0 h-px w-16 bg-ctp-mauve"
              />
              <span className="block text-5xl font-extrabold leading-none tracking-tight text-ctp-surface1">
                {i + 1}
              </span>
              <h3 className="mt-5 text-xl font-semibold text-ctp-text">{s.title}</h3>
              <p className="mt-2 max-w-sm leading-relaxed text-ctp-subtext0">{s.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Free promise */}
      <section className="border-y border-ctp-surface0 bg-ctp-surface0/30" aria-labelledby="free">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:px-8">
          <div>
            <h2 id="free" className="text-3xl font-bold tracking-tight text-ctp-text sm:text-4xl">
              Free, for good
            </h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ctp-subtext0">
              Hireloop never charges you and never asks for a card. There is no paid plan waiting for you later.
            </p>
          </div>
          <div>
            <dl className="divide-y divide-ctp-surface1 border-y border-ctp-surface1">
              <div className="grid gap-1 py-6 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className="font-semibold text-ctp-green">Up to 5 a day free</dt>
                <dd className="leading-relaxed text-ctp-text">
                  Without your own keys, your resume goes to the shared free AI services (resets daily at 00:00 UTC).
                </dd>
              </div>
              <div className="grid gap-1 py-6 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <dt className="font-semibold text-ctp-blue">Lift the limit</dt>
                <dd className="leading-relaxed text-ctp-text">
                  With your own free AI keys (such as Groq, Cerebras, OpenRouter and NVIDIA), your resume goes only to
                  the services you added. Google Gemini is used only after its opt-in.
                </dd>
              </div>
            </dl>
            <p className="mt-6 max-w-xl text-sm leading-relaxed text-ctp-subtext0">
              Free keys have daily limits, so how many applications Hireloop can send each day depends on the keys
              you add. See the{" "}
              <Link href="/privacy" className={`text-ctp-text underline underline-offset-4 hover:text-ctp-mauve ${focus}`}>
                privacy page
              </Link>{" "}
              for the shared AI services and whether they may train on data.
            </p>
          </div>
        </div>
      </section>

      {/* Guardrails */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28 lg:px-8" aria-labelledby="rules">
        <h2 id="rules" className="text-3xl font-bold tracking-tight text-ctp-text sm:text-4xl">
          What it will and will not do
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-ctp-subtext0">
          Hireloop applies in your name, so it works inside limits you can see.
        </p>
        <ul className="mt-12 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {GUARDRAILS.map(([title, desc]) => (
            <li key={title} className="border-l-2 border-ctp-surface1 pl-5">
              <h3 className="font-semibold text-ctp-text">{title}</h3>
              <p className="mt-1.5 text-[0.95rem] leading-relaxed text-ctp-subtext0">{desc}</p>
            </li>
          ))}
        </ul>
      </section>

      <footer className="border-t border-ctp-surface0">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-ctp-subtext0 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            <span className="font-semibold text-ctp-mauve">Hireloop</span> applies to jobs for you, within your
            rules.
          </p>
          <p>
            Already have an account?{" "}
            <Link href="/login" className={`rounded text-ctp-text underline underline-offset-4 hover:text-ctp-mauve ${focus}`}>
              Sign in
            </Link>
            <span aria-hidden="true"> · </span>
            <Link href="/privacy" className={`rounded text-ctp-text underline underline-offset-4 hover:text-ctp-mauve ${focus}`}>
              Privacy
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
