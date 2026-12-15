"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "@/lib/auth-client";
import { Button } from "./ui";
import { useEffect, useRef, useState } from "react";

interface Notification {
  id: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

function BellIcon({ unread }: { unread: number }) {
  return (
    <div className="relative">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="w-5 h-5 text-ctp-subtext0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 bg-ctp-red text-ctp-base text-[10px] font-bold rounded-full flex items-center justify-center">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </div>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
    >
      {open ? (
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M6 18L18 6M6 6l12 12"
        />
      ) : (
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 6h16M4 12h16M4 18h16"
        />
      )}
    </svg>
  );
}

const PRIMARY = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/autopilot", label: "Run Hireloop" },
  { href: "/applications", label: "Applications" },
  { href: "/search", label: "Search" },
  { href: "/profile", label: "Profile" },
];

const MORE = [
  { href: "/interview-prep", label: "Interview Prep" },
  { href: "/evaluate", label: "Evaluate" },
  { href: "/cv-generator", label: "CV Generator" },
  { href: "/settings", label: "Settings" },
];

function isActive(pathname: string | null, href: string): boolean {
  return pathname === href || (!!pathname && pathname.startsWith(`${href}/`));
}

export function Nav() {
  const pathname = usePathname();
  const { data: session, isPending } = useSession();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const moreActive = MORE.some((l) => isActive(pathname, l.href));

  // Fetch notifications when session is available
  useEffect(() => {
    if (!session) return;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60_000);
    return () => clearInterval(interval);
  }, [session]);

  // A new page closes any open menu.
  useEffect(() => {
    setMobileMenuOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  async function fetchNotifications() {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications || []);
      setUnread(data.unread || 0);
    } catch {
      // ignore
    }
  }

  async function handleBellClick() {
    setBellOpen((v) => !v);
    if (!bellOpen && unread > 0) {
      await fetch("/api/notifications/read", { method: "POST" });
      setUnread(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    }
  }

  // Close dropdowns on an outside click; Escape closes any open menu.
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setBellOpen(false);
      setMoreOpen(false);
      setMobileMenuOpen((open) => {
        if (open) menuButtonRef.current?.focus();
        return false;
      });
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const linkClass = (active: boolean) =>
    `whitespace-nowrap px-3 py-2 rounded-lg text-sm transition-colors ${
      active ? "bg-ctp-surface0 text-ctp-text" : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50"
    }`;

  return (
    <nav aria-label="Main" className="border-b border-ctp-surface1 bg-ctp-base/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 h-16">
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/" className="shrink-0 py-2 text-ctp-mauve font-bold text-lg tracking-tight">
              Hireloop
            </Link>
            {session && (
              <div className="hidden lg:flex items-center gap-0.5">
                {PRIMARY.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive(pathname, link.href) ? "page" : undefined}
                    className={linkClass(isActive(pathname, link.href))}
                  >
                    {link.label}
                  </Link>
                ))}
                <div ref={moreRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMoreOpen((v) => !v)}
                    aria-expanded={moreOpen}
                    aria-controls="nav-more"
                    className={`${linkClass(moreActive)} inline-flex items-center gap-1`}
                  >
                    More
                    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                      <path d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" />
                    </svg>
                  </button>
                  {moreOpen && (
                    <div
                      id="nav-more"
                      className="absolute left-0 top-full mt-2 w-48 rounded-xl border border-ctp-surface1 bg-ctp-surface0 py-1 shadow-xl"
                    >
                      {MORE.map((link) => (
                        <Link
                          key={link.href}
                          href={link.href}
                          aria-current={isActive(pathname, link.href) ? "page" : undefined}
                          onClick={() => setMoreOpen(false)}
                          className={`block px-4 py-2.5 text-sm transition-colors ${
                            isActive(pathname, link.href)
                              ? "text-ctp-text bg-ctp-surface1/60"
                              : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface1/50"
                          }`}
                        >
                          {link.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {isPending ? (
              <div className="w-20 h-9 bg-ctp-surface0 rounded-lg animate-pulse" />
            ) : session ? (
              <>
                {/* Notification Bell */}
                <div ref={bellRef} className="relative">
                  <button
                    onClick={handleBellClick}
                    className="p-2.5 rounded-lg hover:bg-ctp-surface0 transition-colors"
                    aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                    aria-expanded={bellOpen}
                  >
                    <BellIcon unread={unread} />
                  </button>

                  {bellOpen && (
                    <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-ctp-surface0 border border-ctp-surface1 rounded-xl shadow-xl overflow-hidden z-50">
                      <div className="px-4 py-2 border-b border-ctp-surface1 text-xs font-semibold text-ctp-subtext0 uppercase tracking-wide">
                        Notifications
                      </div>
                      {notifications.length === 0 ? (
                        <p className="px-4 py-3 text-sm text-ctp-subtext0">
                          No notifications yet
                        </p>
                      ) : (
                        <ul className="max-h-72 overflow-y-auto divide-y divide-ctp-surface1">
                          {notifications.map((n) => (
                            <li key={n.id}>
                              {n.link ? (
                                <Link
                                  href={n.link}
                                  className="block px-4 py-3 hover:bg-ctp-surface1/50 transition-colors"
                                  onClick={() => setBellOpen(false)}
                                >
                                  <p className="text-sm text-ctp-text">{n.message}</p>
                                  <p className="text-xs text-ctp-subtext0 mt-0.5">
                                    {new Date(n.created_at).toLocaleString()}
                                  </p>
                                </Link>
                              ) : (
                                <div className="px-4 py-3">
                                  <p className="text-sm text-ctp-text">{n.message}</p>
                                  <p className="text-xs text-ctp-subtext0 mt-0.5">
                                    {new Date(n.created_at).toLocaleString()}
                                  </p>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <Link
                  href="/profile"
                  aria-label="Your profile"
                  className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-ctp-surface0 transition-colors"
                >
                  <span className="w-8 h-8 rounded-full bg-ctp-mauve text-ctp-base flex items-center justify-center text-xs font-bold">
                    {(session.user?.name || session.user?.email || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="text-sm text-ctp-text hidden xl:inline max-w-[120px] truncate">
                    {session.user?.name || session.user?.email?.split("@")[0] || "User"}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden lg:inline-flex whitespace-nowrap py-2"
                  onClick={() =>
                    signOut({
                      fetchOptions: {
                        onSuccess: () => {
                          window.location.href = "/";
                        },
                      },
                    })
                  }
                >
                  Sign out
                </Button>
                {/* Menu button below the desktop width */}
                <button
                  ref={menuButtonRef}
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="lg:hidden p-2.5 rounded-lg text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0 transition-colors"
                  aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="nav-mobile"
                >
                  <MenuIcon open={mobileMenuOpen} />
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-ctp-mauve px-4 py-2 text-sm font-medium text-ctp-base transition-colors hover:bg-ctp-mauve/80 focus:outline-none focus:ring-2 focus:ring-ctp-mauve/50"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>

        {/* Menu below the desktop width */}
        {mobileMenuOpen && session && (
          <div id="nav-mobile" className="lg:hidden border-t border-ctp-surface1 py-2">
            <div className="grid gap-1 sm:grid-cols-2">
              {[...PRIMARY, ...MORE].map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-4 py-3 text-sm transition-colors ${
                    isActive(pathname, link.href)
                      ? "bg-ctp-surface0 text-ctp-text font-medium"
                      : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={() =>
                  signOut({
                    fetchOptions: {
                      onSuccess: () => {
                        window.location.href = "/";
                      },
                    },
                  })
                }
                className="rounded-lg px-4 py-3 text-left text-sm text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50 transition-colors"
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
