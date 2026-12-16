import type { Metadata } from "next";
import { Bricolage_Grotesque, Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import { AuthSessionProvider } from "@/components/session-provider";
import { Nav } from "@/components/nav";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Hireloop | AI Job Hunt Command Center", template: "%s | Hireloop" },
  description:
    "Evaluate job offers, track applications, and generate tailored CVs with AI.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark ${bricolage.variable} ${hanken.variable} ${jetbrains.variable}`}
    >
      <body className="min-h-screen bg-ctp-crust text-ctp-text font-sans antialiased relative selection:bg-ctp-mauve/30 selection:text-ctp-text">
        <div aria-hidden="true" className="flight-grain" />
        <AuthSessionProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-ctp-mauve focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ctp-crust"
          >
            Skip to content
          </a>
          <Nav />
          <main id="main" tabIndex={-1} className="focus:outline-none">
            {children}
          </main>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
