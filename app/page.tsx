import Link from "next/link";
import { Button } from "@/components/ui";

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-ctp-mauve/10 via-transparent to-ctp-blue/10" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 relative">
          <div className="text-center">
            <h1 className="text-5xl sm:text-6xl font-bold bg-gradient-to-r from-ctp-mauve to-ctp-pink bg-clip-text text-transparent mb-6">
              Hireloop
            </h1>
            <p className="text-xl sm:text-2xl text-ctp-text max-w-2xl mx-auto mb-8">
              Your AI-powered job search command center. 
              Search smarter, apply better, get hired faster.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/register">
                <Button size="lg" className="w-full sm:w-auto">
                  Get Started Free
                </Button>
              </Link>
              <Link href="/login">
                <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                  Sign In
                </Button>
              </Link>
            </div>
            <p className="text-sm text-ctp-subtext0 mt-4">
              No credit card required. Bring your own API keys for unlimited usage.
            </p>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-20 border-t border-ctp-surface0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center mb-12">
            Everything you need to land your dream job
          </h2>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Feature 1 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-mauve/20 flex items-center justify-center mb-4">
                <span className="text-2xl">🔍</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Smart Job Search</h3>
              <p className="text-ctp-subtext0 text-sm">
                Search LinkedIn and Indeed simultaneously. Filter by role, location, 
                salary, and job type. Get results in seconds.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-blue/20 flex items-center justify-center mb-4">
                <span className="text-2xl">📝</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Tailored CVs</h3>
              <p className="text-ctp-subtext0 text-sm">
                Generate ATS-optimized CVs tailored to each job description. 
                Mirror keywords and highlight relevant experience automatically.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-green/20 flex items-center justify-center mb-4">
                <span className="text-2xl">⚡</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Job Evaluation</h3>
              <p className="text-ctp-subtext0 text-sm">
                Get an A-F grade on every job match. See detailed scoring across 
                10 dimensions including culture, growth, and compensation.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-yellow/20 flex items-center justify-center mb-4">
                <span className="text-2xl">🤖</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Auto-Tailoring</h3>
              <p className="text-ctp-subtext0 text-sm">
                Every job you save gets automatically analyzed. We generate tailored 
                resumes and cover letters so you&apos;re ready to apply instantly.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-peach/20 flex items-center justify-center mb-4">
                <span className="text-2xl">⏰</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Scheduled Searches</h3>
              <p className="text-ctp-subtext0 text-sm">
                Set up automated daily or weekly job searches. New matches appear 
                automatically — no need to manually search every day.
              </p>
            </div>

            {/* Feature 6 */}
            <div className="p-6 rounded-xl bg-ctp-surface0 border border-ctp-surface1 hover:border-ctp-mauve/50 transition-colors">
              <div className="w-12 h-12 rounded-lg bg-ctp-red/20 flex items-center justify-center mb-4">
                <span className="text-2xl">🔐</span>
              </div>
              <h3 className="text-lg font-semibold mb-2">Bring Your Own Keys</h3>
              <p className="text-ctp-subtext0 text-sm">
                Use your own Groq, OpenAI, Anthropic, or Firecrawl API keys. 
                Full control, unlimited usage, encrypted storage.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 border-t border-ctp-surface0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center mb-12">How it works</h2>

          <div className="space-y-8">
            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center font-bold shrink-0">
                1
              </div>
              <div>
                <h3 className="font-semibold text-lg">Search for jobs</h3>
                <p className="text-ctp-subtext0">
                  Enter your desired role, location, and preferences. We search LinkedIn 
                  and Indeed simultaneously and deduplicate results.
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center font-bold shrink-0">
                2
              </div>
              <div>
                <h3 className="font-semibold text-lg">Get evaluated matches</h3>
                <p className="text-ctp-subtext0">
                  Each job is automatically graded A-F based on fit. See detailed 
                  breakdowns of salary, culture, growth potential, and more.
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center font-bold shrink-0">
                3
              </div>
              <div>
                <h3 className="font-semibold text-lg">Generate tailored materials</h3>
                <p className="text-ctp-subtext0">
                  Paste your base CV once. For each job, we generate a tailored 
                  resume highlighting relevant experience and matching keywords.
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center font-bold shrink-0">
                4
              </div>
              <div>
                <h3 className="font-semibold text-lg">Apply with confidence</h3>
                <p className="text-ctp-subtext0">
                  Track applications, view tailored resumes, and mark jobs as applied. 
                  Everything organized in one place.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing / BYOK Section */}
      <section className="py-20 border-t border-ctp-surface0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold mb-4">Bring Your Own API Keys</h2>
          <p className="text-ctp-subtext0 mb-8 max-w-2xl mx-auto">
            Hireloop is free to use. We don&apos;t mark up API costs — you bring your own 
            keys and pay providers directly. This means unlimited usage at cost.
          </p>

          <div className="grid sm:grid-cols-3 gap-4 mb-8">
            <div className="p-4 rounded-lg bg-ctp-surface0 border border-ctp-surface1">
              <div className="text-2xl mb-2">🚀</div>
              <div className="font-semibold">Groq</div>
              <div className="text-sm text-ctp-subtext0">Free tier available</div>
            </div>
            <div className="p-4 rounded-lg bg-ctp-surface0 border border-ctp-surface1">
              <div className="text-2xl mb-2">🔥</div>
              <div className="font-semibold">Firecrawl</div>
              <div className="text-sm text-ctp-subtext0">500 credits free/month</div>
            </div>
            <div className="p-4 rounded-lg bg-ctp-surface0 border border-ctp-surface1">
              <div className="text-2xl mb-2">🧠</div>
              <div className="font-semibold">OpenAI/Anthropic</div>
              <div className="text-sm text-ctp-subtext0">Pay per use</div>
            </div>
          </div>

          <Link href="/register">
            <Button size="lg">Start Using Hireloop</Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 border-t border-ctp-surface0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-sm text-ctp-subtext0">
          <p>Built with Next.js, Tailwind, and AI. Deployed on your VPS.</p>
        </div>
      </footer>
    </div>
  );
}
