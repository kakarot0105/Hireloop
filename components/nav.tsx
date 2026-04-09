"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "@/lib/auth-client";
import { Button } from "./ui";

export function Nav() {
  const pathname = usePathname();
  const { data: session, isPending } = useSession();

  const links = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/search", label: "Search" },
    { href: "/evaluate", label: "Evaluate" },
    { href: "/cv-generator", label: "CV Generator" },
    { href: "/profile", label: "Profile" },
  ];

  return (
    <nav className="border-b border-ctp-surface1 bg-ctp-base/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-8">
            <Link
              href="/"
              className="text-ctp-mauve font-bold text-lg tracking-tight"
            >
              Hireloop
            </Link>
            {session && (
              <div className="hidden sm:flex items-center gap-1">
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                      pathname === link.href
                        ? "bg-ctp-surface0 text-ctp-text"
                        : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div>
            {isPending ? (
              <div className="w-20 h-9 bg-ctp-surface0 rounded-lg animate-pulse" />
            ) : session ? (
              <div className="flex items-center gap-3">
                <span className="text-sm text-ctp-subtext0 hidden sm:inline">
                  {session.user?.name || "User"}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => signOut({ fetchOptions: { onSuccess: () => { window.location.href = "/"; } } })}
                >
                  Sign out
                </Button>
              </div>
            ) : (
              <Link href="/">
                <Button size="sm">Sign in</Button>
              </Link>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
