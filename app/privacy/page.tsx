import type { Metadata } from "next";
import Link from "next/link";
import { PROVIDERS } from "@/lib/ai-providers";

export const metadata: Metadata = {
  title: "Privacy (test version) | Hireloop",
};

const link = "text-ctp-mauve underline underline-offset-4 hover:text-ctp-lavender";
const SHARED_AI_SERVICES = PROVIDERS.filter((p) => p.id !== "custom");

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();

  return (
    <div className="mx-auto max-w-2xl px-5 py-12 sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold tracking-tight text-ctp-text">Privacy (test version)</h1>
      <p className="mt-4 leading-relaxed text-ctp-subtext0">
        Hireloop is being tested. This page says what it keeps about you, who else gets it, and how to delete it.
      </p>

      <section className="mt-10" aria-labelledby="stores">
        <h2 id="stores" className="text-xl font-semibold text-ctp-text">What Hireloop stores</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-ctp-subtext0">
          <li>
            Your account: email address, name, and a hash of your password (not the password itself). If you sign in
            with GitHub or Google, the link to that account.
          </li>
          <li>Your resume text and your job preferences.</li>
          <li>Your answers for application forms, such as contact details and work questions.</li>
          <li>
            The applications it prepares for you: the job, the tailored resume, PDFs of that resume and screenshots of
            the filled-in forms.
          </li>
          <li>AI keys you save. They are encrypted before they are stored.</li>
          <li>Counts of how much you used each day, to keep within limits.</li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="receives">
        <h2 id="receives" className="text-xl font-semibold text-ctp-text">Who receives your data</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-ctp-subtext0">
          <li>
            AI services. To tailor your resume and answer form questions, Hireloop sends your resume and job text to an
            AI service. Without your own key, your resume goes to the shared free services below. With your own keys, it
            goes only to the services you added. Google Gemini is used only after its opt-in.
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {SHARED_AI_SERVICES.map((p) => (
                <li key={p.id}>
                  <span className="text-ctp-text">{p.name}</span>:{" "}
                  {p.trainsOnPrompts
                    ? "may use the data it receives for training"
                    : "does not use the data it receives for training"}
                  {p.optIn ? " (used only after opt-in)" : ""}.
                </li>
              ))}
            </ul>
          </li>
          <li>
            Employers. When Hireloop fills in an application form, the employer&apos;s form receives your tailored
            resume and your answers. In test mode, forms are filled in but not submitted.
          </li>
          <li>Emails to you (the daily summary and password reset links) go through the Resend email service.</li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="keep">
        <h2 id="keep" className="text-xl font-semibold text-ctp-text">How long it is kept</h2>
        <p className="mt-3 leading-relaxed text-ctp-subtext0">Your data stays until you delete it.</p>
      </section>

      <section className="mt-10" aria-labelledby="delete">
        <h2 id="delete" className="text-xl font-semibold text-ctp-text">Delete everything</h2>
        <p className="mt-3 leading-relaxed text-ctp-subtext0">
          In{" "}
          <Link href="/settings" className={link}>
            Settings
          </Link>
          , use &quot;Delete my account&quot;. It removes your account and everything listed above, including the
          files, at once. It cannot reach what was already sent: applications employers received and text sent to AI
          services stay with them.
        </p>
      </section>

      <section className="mt-10" aria-labelledby="contact">
        <h2 id="contact" className="text-xl font-semibold text-ctp-text">Contact</h2>
        <p className="mt-3 leading-relaxed text-ctp-subtext0">
          {contact ? (
            <>
              Questions or requests:{" "}
              <a href={`mailto:${contact}`} className={link}>
                {contact}
              </a>
            </>
          ) : (
            "Contact the person who invited you to test Hireloop."
          )}
        </p>
      </section>
    </div>
  );
}
