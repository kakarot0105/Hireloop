import type { Metadata } from "next";
import { AuthSessionProvider } from "@/components/session-provider";
import { Nav } from "@/components/nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hireloop | AI Job Hunt Command Center",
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
          <Nav />
          <main>{children}</main>
        </AuthSessionProvider>
      </body>
    </html>
  );
}
