import type { Metadata } from "next";
import { AuthSessionProvider } from "@/components/session-provider";
import { Nav } from "@/components/nav";
import "./globals.css";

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
    <html lang="en" className="dark">
      <body className="min-h-screen bg-ctp-base text-ctp-text antialiased">
        <AuthSessionProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-ctp-mauve focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ctp-base"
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
