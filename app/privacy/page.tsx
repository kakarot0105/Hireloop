import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { INSET, LABEL, TEXT_LINK, enter } from "@/components/settings-kit";
import { PROVIDERS } from "@/lib/ai-providers";

export const metadata: Metadata = {
  title: "Privacy (test version) | Hireloop",
};

const link = TEXT_LINK;
const SHARED_AI_SERVICES = PROVIDERS.filter((p) => p.id !== "custom");

const SECTIONS = [
  { id: "stores", title: "What Hireloop stores" },
  { id: "receives", title: "Who receives your data" },
  { id: "keep", title: "How long it is kept" },
  { id: "delete", title: "Delete everything" },
  { id: "contact", title: "Contact" },
] as const;

/** One band of the document: mono number in a gutter, display heading, body. */
function Band({ n, children }: { n: number; children: React.ReactNode }) {
  const s = SECTIONS[n - 1];
  return (
    <section
      aria-labelledby={s.id}
      className="grid gap-x-6 border-t border-ctp-surface1 p-5 first:border-t-0 sm:grid-cols-[40px_minmax(0,1fr)] sm:p-8"
    >
      <p aria-hidden="true" className="hidden font-mono text-xs tabular-nums leading-7 text-ctp-mauve sm:block">
        {String(n).padStart(2, "0")}
      </p>
      <div className="min-w-0">
        <h2 id={s.id} className="flex scroll-mt-24 items-baseline gap-3 font-display text-xl font-semibold tracking-tight text-ctp-text">
          <span aria-hidden="true" className="font-mono text-xs font-normal tabular-nums tracking-normal text-ctp-mauve sm:hidden">
            {String(n).padStart(2, "0")}
          </span>
          {s.title}
        </h2>
        {children}
      </div>
    </section>
  );
}

/** A list item with a small square marker instead of a browser bullet. */
function Item({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-ctp-mauve/70" />
      <div className="min-w-0">{children}</div>
    </li>
  );
}

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <PageHeader
        className="animate-enter max-w-3xl"
        eyebrow="Your data"
        title="Privacy (test version)"
        subtitle="Hireloop is being tested. This page says what it keeps about you, who else gets it, and how to delete it."
      />

      <div className="mt-8 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_220px] lg:items-start">
        <article
          className={`animate-enter min-w-0 max-w-3xl rounded-xl border border-ctp-surface1 bg-ctp-mantle text-[15px] leading-7 ${INSET}`}
          {...enter(1)}
        >
          <Band n={1}>
            <ul role="list" className="mt-3 space-y-2.5 text-ctp-subtext1">
              <Item>
                Your account: email address, name, and a hash of your password (not the password itself). If you sign in
                with GitHub or Google, the link to that account.
              </Item>
              <Item>Your resume text and your job preferences.</Item>
              <Item>Your answers for application forms, such as contact details and work questions.</Item>
              <Item>
                The applications it prepares for you: the job, the tailored resume, PDFs of that resume and screenshots of
                the filled-in forms.
              </Item>
              <Item>AI keys you save. They are encrypted before they are stored.</Item>
              <Item>Counts of how much you used each day, to keep within limits.</Item>
            </ul>
          </Band>

          <Band n={2}>
            <ul role="list" className="mt-3 space-y-2.5 text-ctp-subtext1">
              <Item>
                AI services. To tailor your resume and answer form questions, Hireloop sends your resume and job text to an
                AI service. Without your own key, your resume goes to the shared free services below. With your own keys, it
                goes only to the services you added. Google Gemini is used only after its opt-in.
                <ul
                  role="list"
                  className="mt-3 divide-y divide-ctp-surface1 overflow-hidden rounded-lg border border-ctp-surface1 bg-ctp-crust/50 text-sm leading-6"
                >
                  {SHARED_AI_SERVICES.map((p) => (
                    <li key={p.id} className="flex gap-3 px-3.5 py-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full ${p.trainsOnPrompts ? "bg-ctp-peach" : "bg-ctp-green"}`}
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-ctp-text">{p.name}</span>:{" "}
                        {p.trainsOnPrompts
                          ? "may use the data it receives for training"
                          : "does not use the data it receives for training"}
                        {p.optIn ? " (used only after opt-in)" : ""}.
                      </span>
                    </li>
                  ))}
                </ul>
              </Item>
              <Item>
                Employers. When Hireloop fills in an application form, the employer&apos;s form receives your tailored
                resume and your answers. In test mode, forms are filled in but not submitted.
              </Item>
              <Item>Emails to you (the daily summary and password reset links) go through the Resend email service.</Item>
            </ul>
          </Band>

          <Band n={3}>
            <p className="mt-3 text-ctp-subtext1">Your data stays until you delete it.</p>
          </Band>

          <Band n={4}>
            <p className="mt-3 text-ctp-subtext1">
              In{" "}
              <Link href="/settings" className={link}>
                Settings
              </Link>
              , use &quot;Delete my account&quot;. It removes your account and everything listed above, including the
              files, at once. It cannot reach what was already sent: applications employers received and text sent to AI
              services stay with them.
            </p>
          </Band>

          <Band n={5}>
            <p className="mt-3 text-ctp-subtext1">
              {contact ? (
                <>
                  Questions or requests:{" "}
                  <a href={`mailto:${contact}`} className={`${link} break-all`}>
                    {contact}
                  </a>
                </>
              ) : (
                "Contact the person who invited you to test Hireloop."
              )}
            </p>
          </Band>
        </article>

        {/* Contents rail: only where there is room beside the text. */}
        <nav aria-label="On this page" className="animate-enter hidden lg:sticky lg:top-24 lg:block" {...enter(2)}>
          <p className={LABEL}>On this page</p>
          <ol className="mt-3 border-l border-ctp-surface1">
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="-ml-px flex min-h-[36px] items-center gap-3 border-l border-transparent py-1.5 pl-4 text-sm text-ctp-subtext0 transition-colors duration-150 hover:border-ctp-mauve hover:text-ctp-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ctp-mauve"
                >
                  <span className="font-mono text-[11px] tabular-nums text-ctp-subtext0">{String(i + 1).padStart(2, "0")}</span>
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </div>
  );
}
