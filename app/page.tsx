"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

const STATS = [
  { label: "Job Sources", value: "6+", icon: "🌐" },
  { label: "Free Resumes", value: "5", icon: "📄" },
  { label: "ATS Score", value: "95%+", icon: "🎯" },
  { label: "Apply Time", value: "<30s", icon: "⚡" },
];

const FEATURES = [
  {
    icon: "🔍",
    title: "Multi-Source Search",
    desc: "Searches RemoteOK, Remotive, Jobicy, JSearch, Arbeitnow & FindWork simultaneously. Get 50+ results in seconds.",
    color: "ctp-mauve",
  },
  {
    icon: "📝",
    title: "On-Demand Tailored Resumes",
    desc: "Upload your resume once. When you're ready to apply, generate an ATS-optimized resume matched to that job.",
    color: "ctp-blue",
  },
  {
    icon: "🎯",
    title: "One-Click Apply",
    desc: "Copy your tailored resume, click Apply Now, and you're redirected to the application. Track everything in one place.",
    color: "ctp-green",
  },
  {
    icon: "📊",
    title: "Application Tracker",
    desc: "Full pipeline: Saved → Applied → Interview → Offer. Add notes for each job, never lose track of where you stand.",
    color: "ctp-peach",
  },
  {
    icon: "🤖",
    title: "AI Cover Letters",
    desc: "Auto-generated cover letters tailored to each job description. Stand out from templates everyone else uses.",
    color: "ctp-pink",
  },
  {
    icon: "🔐",
    title: "BYOK — No Limits",
    desc: "5 free uses on us. Then bring your own Groq, OpenAI, or Anthropic key for unlimited everything. AES-256 encrypted.",
    color: "ctp-red",
  },
];

const STEPS = [
  {
    num: "01",
    title: "Upload Your Resume",
    desc: "Paste or upload your base resume. Set your target role, skills, and preferences.",
  },
  {
    num: "02",
    title: "Search Jobs",
    desc: "Enter a role like 'React Developer'. We search 6+ job boards simultaneously and return all matches.",
  },
  {
    num: "03",
    title: "Tailor When You Apply",
    desc: "Open career-ops on a job you want, generate a tailored resume + cover letter on demand — no wasted tokens.",
  },
  {
    num: "04",
    title: "Apply & Track",
    desc: "Copy your tailored resume, click Apply Now, and track your status from Applied → Interview → Offer.",
  },
];

export default function LandingPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // Redirect logged-in users to dashboard
  useEffect(() => {
    if (!isPending && session) {
      router.push("/dashboard");
    }
  }, [isPending, session, router]);

  if (!mounted || isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ctp-mauve border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (session) return null; // redirecting to dashboard

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* Animated background */}
      <div className="fixed inset-0 -z-10">
        <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] bg-ctp-mauve/8 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] bg-ctp-blue/8 rounded-full blur-[120px] animate-pulse" style={{ animationDelay: "2s" }} />
        <div className="absolute top-[40%] right-[20%] w-[300px] h-[300px] bg-ctp-pink/5 rounded-full blur-[100px] animate-pulse" style={{ animationDelay: "4s" }} />
      </div>

      {/* Hero */}
      <section className="relative pt-16 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            {/* Badge */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-ctp-mauve/10 border border-ctp-mauve/20 text-ctp-mauve text-sm font-medium mb-8 animate-fade-in">
              <span className="w-2 h-2 bg-ctp-green rounded-full animate-pulse" />
              6+ Job Sources • On-Demand Tailored Resumes • Free Tier
            </div>

            {/* Main heading */}
            <h1 className="text-5xl sm:text-7xl font-black tracking-tight mb-6">
              <span className="bg-gradient-to-r from-ctp-mauve via-ctp-pink to-ctp-blue bg-clip-text text-transparent">
                Stop Applying.
              </span>
              <br />
              <span className="text-ctp-text">
                Start Landing.
              </span>
            </h1>

            <p className="text-lg sm:text-xl text-ctp-subtext0 max-w-2xl mx-auto mb-10 leading-relaxed">
              Upload your resume once. Search 6+ job boards at once. Get 
              <span className="text-ctp-mauve font-medium"> ATS-optimized resumes </span> 
              tailored to every single job. Copy, apply, track — all in one place.
            </p>

            {/* CTA buttons */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
              <Link href="/register">
                <Button size="lg" className="w-full sm:w-auto text-base px-8 py-3 shadow-lg shadow-ctp-mauve/20 hover:shadow-ctp-mauve/40 transition-shadow">
                  Get Started Free →
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto text-base px-8 py-3">
                  I have an account
                </Button>
              </Link>
            </div>

            {/* Stats row */}
            <div className="flex flex-wrap justify-center gap-6 sm:gap-10">
              {STATS.map((s) => (
                <div key={s.label} className="text-center">
                  <div className="text-2xl mb-1">{s.icon}</div>
                  <div className="text-2xl font-bold text-ctp-text">{s.value}</div>
                  <div className="text-xs text-ctp-subtext0">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 relative">
        <div className="absolute inset-0 bg-ctp-surface0/30" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-3">
              Everything you need to
              <span className="bg-gradient-to-r from-ctp-mauve to-ctp-blue bg-clip-text text-transparent"> land your dream job</span>
            </h2>
            <p className="text-ctp-subtext0 text-lg">Built by a student, for students. No bloat, no BS.</p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className="group p-6 rounded-2xl bg-ctp-base border border-ctp-surface1 hover:border-ctp-mauve/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-ctp-mauve/5"
              >
                <div className={`w-12 h-12 rounded-xl bg-${f.color}/15 flex items-center justify-center mb-4 text-2xl group-hover:scale-110 transition-transform`}>
                  {f.icon}
                </div>
                <h3 className="text-lg font-semibold mb-2 group-hover:text-ctp-mauve transition-colors">{f.title}</h3>
                <p className="text-ctp-subtext0 text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold mb-3">
              From resume to offer in
              <span className="bg-gradient-to-r from-ctp-green to-ctp-teal bg-clip-text text-transparent"> 4 simple steps</span>
            </h2>
          </div>

          <div className="space-y-6">
            {STEPS.map((step, i) => (
              <div
                key={step.num}
                className="flex gap-5 p-6 rounded-2xl bg-ctp-surface0/50 border border-ctp-surface1 hover:border-ctp-mauve/30 transition-all group"
              >
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-ctp-mauve to-ctp-pink text-ctp-base flex items-center justify-center font-bold text-lg shrink-0 group-hover:scale-110 transition-transform">
                  {step.num}
                </div>
                <div>
                  <h3 className="font-semibold text-lg mb-1 group-hover:text-ctp-mauve transition-colors">{step.title}</h3>
                  <p className="text-ctp-subtext0 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing / BYOK */}
      <section className="py-20 relative">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-ctp-mauve/5 to-transparent" />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">
            Free to start.
            <span className="bg-gradient-to-r from-ctp-peach to-ctp-red bg-clip-text text-transparent"> No strings attached.</span>
          </h2>
          <p className="text-ctp-subtext0 text-lg mb-10 max-w-2xl mx-auto">
            Get 5 free searches, 5 tailored resumes, and 5 evaluations. 
            Then add your own API key for unlimited everything — at cost.
          </p>

          <div className="grid sm:grid-cols-3 gap-4 mb-10">
            <div className="p-5 rounded-2xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-green/30 transition-colors">
              <div className="text-3xl mb-3">🚀</div>
              <div className="font-bold text-lg mb-1">Groq</div>
              <div className="text-sm text-ctp-green font-medium">Free tier • Blazing fast</div>
            </div>
            <div className="p-5 rounded-2xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-blue/30 transition-colors">
              <div className="text-3xl mb-3">🧠</div>
              <div className="font-bold text-lg mb-1">OpenAI</div>
              <div className="text-sm text-ctp-blue font-medium">GPT-4o • Best quality</div>
            </div>
            <div className="p-5 rounded-2xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-peach/30 transition-colors">
              <div className="text-3xl mb-3">🔮</div>
              <div className="font-bold text-lg mb-1">Anthropic</div>
              <div className="text-sm text-ctp-peach font-medium">Claude • Most creative</div>
            </div>
          </div>

          <Link href="/register">
            <Button size="lg" className="text-base px-10 py-3 shadow-lg shadow-ctp-mauve/20 hover:shadow-ctp-mauve/40 transition-shadow">
              Start Your Job Hunt →
            </Button>
          </Link>
          <p className="text-sm text-ctp-overlay0 mt-4">
            No credit card • No spam • No BS
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 border-t border-ctp-surface0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm text-ctp-subtext0">
            <span className="font-semibold text-ctp-mauve">Hireloop</span> — Built for students who want to get hired, not just apply.
          </div>
          <div className="flex gap-4 text-sm text-ctp-overlay0">
            <Link href="/login" className="hover:text-ctp-text transition-colors">Sign In</Link>
            <Link href="/register" className="hover:text-ctp-text transition-colors">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
