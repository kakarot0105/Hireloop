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
    <div className="relative flex items-center justify-center">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="w-[18px] h-[18px]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 bg-ctp-peach text-ctp-crust font-mono tabular-nums text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-ctp-mantle">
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
      className="w-5 h-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      {open ? (
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.9}
          d="M6 18L18 6M6 6l12 12"
        />
      ) : (
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.9}
          d="M4 7h16M4 12h16M4 17h16"
        />
      )}
    </svg>
  );
}

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="w-7 h-7 rounded-lg bg-ctp-mauve/15 border border-ctp-mauve/40 flex items-center justify-center text-ctp-mauve shadow-[inset_0_1px_0_0_rgba(203,166,247,0.22)] transition-colors duration-150 group-hover:bg-ctp-mauve/20 group-hover:border-ctp-mauve/60"
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v6m0 6v6" />
        <path d="M5.5 8.5 12 3l6.5 5.5" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    </span>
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
    setBellOpen(false);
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
    `group relative inline-flex items-center h-14 px-2.5 xl:px-3 whitespace-nowrap text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-inset rounded-md ${
      active ? "text-ctp-text" : "text-ctp-subtext0 hover:text-ctp-text"
    }`;

  const underlineClass = (active: boolean) =>
    `pointer-events-none absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-ctp-mauve transition-all duration-200 ease-out origin-center ${
      active
        ? "opacity-100 scale-x-100 shadow-[0_0_8px_rgba(203,166,247,0.55)]"
        : "opacity-0 scale-x-0 group-hover:opacity-45 group-hover:scale-x-75"
    }`;

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 z-50 border-b border-ctp-surface1/90 bg-ctp-mantle/85 backdrop-blur-md shadow-[inset_0_-1px_0_0_rgba(205,214,244,0.04)]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 h-14">
          <div className="flex items-center gap-4 xl:gap-6 min-w-0">
            <Link
              href="/"
              className="group shrink-0 inline-flex items-center gap-2.5 min-h-[44px] pr-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle"
            >
              <BrandMark />
              <span className="font-display font-bold text-lg tracking-tight text-ctp-text group-hover:text-ctp-mauve transition-colors duration-150">
                Hireloop
              </span>
            </Link>

            {session && (
              <div className="hidden lg:flex items-center gap-0.5">
                {PRIMARY.map((link) => {
                  const active = isActive(pathname, link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      className={linkClass(active)}
                    >
                      <span>{link.label}</span>
                      <span aria-hidden="true" className={underlineClass(active)} />
                    </Link>
                  );
                })}
                <div ref={moreRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMoreOpen((v) => !v)}
                    aria-expanded={moreOpen}
                    aria-controls="nav-more"
                    className={`${linkClass(moreActive || moreOpen)} gap-1.5`}
                  >
                    <span>More</span>
                    <svg
                      aria-hidden="true"
                      className={`w-3.5 h-3.5 text-ctp-overlay2 transition-transform duration-150 ${
                        moreOpen ? "rotate-180 text-ctp-mauve" : ""
                      }`}
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" />
                    </svg>
                    <span aria-hidden="true" className={underlineClass(moreActive)} />
                  </button>
                  {moreOpen && (
                    <div
                      id="nav-more"
                      className="absolute left-0 top-full mt-2 w-56 rounded-xl border border-ctp-surface2/90 bg-ctp-mantle/95 backdrop-blur-md py-1.5 shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06),0_18px_40px_-12px_rgba(0,0,0,0.7)] z-50"
                    >
                      <div className="px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ctp-overlay2 border-b border-ctp-surface1/60 mb-1">
                        Tools &amp; Settings
                      </div>
                      {MORE.map((link) => {
                        const active = isActive(pathname, link.href);
                        return (
                          <Link
                            key={link.href}
                            href={link.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => setMoreOpen(false)}
                            className={`flex items-center justify-between min-h-[44px] mx-1.5 px-3 py-2 rounded-lg text-sm transition-colors duration-150 ${
                              active
                                ? "text-ctp-text bg-ctp-surface0/90 font-medium"
                                : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/60"
                            }`}
                          >
                            <span>{link.label}</span>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="w-1.5 h-1.5 rounded-full bg-ctp-mauve shadow-[0_0_6px_rgba(203,166,247,0.7)]"
                              />
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isPending ? (
              <div className="w-20 h-9 bg-ctp-surface0/70 border border-ctp-surface1 rounded-lg animate-pulse" />
            ) : session ? (
              <>
                {/* Notification Bell */}
                <div ref={bellRef} className="relative">
                  <button
                    type="button"
                    onClick={handleBellClick}
                    className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle ${
                      bellOpen
                        ? "bg-ctp-surface0 text-ctp-text"
                        : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/70"
                    }`}
                    aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                    aria-expanded={bellOpen}
                    aria-controls="nav-notifications"
                  >
                    <BellIcon unread={unread} />
                  </button>

                  {bellOpen && (
                    <div
                      id="nav-notifications"
                      className="fixed left-4 right-4 top-[64px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-ctp-mantle/95 backdrop-blur-md border border-ctp-surface2/90 rounded-xl shadow-[inset_0_1px_0_0_rgba(205,214,244,0.06),0_18px_40px_-12px_rgba(0,0,0,0.7)] overflow-hidden z-50"
                    >
                      <div className="px-4 py-2.5 border-b border-ctp-surface1/80 flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-ctp-overlay2 uppercase tracking-[0.14em]">
                          Notifications
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-ctp-subtext0">
                          {notifications.length}
                        </span>
                      </div>
                      {notifications.length === 0 ? (
                        <div className="px-4 py-6 text-center">
                          <p className="text-sm text-ctp-subtext0">No notifications yet</p>
                          <p className="text-xs text-ctp-overlay2 mt-1">
                            Run updates and alerts appear here.
                          </p>
                        </div>
                      ) : (
                        <ul className="max-h-72 overflow-y-auto divide-y divide-ctp-surface1/70">
                          {notifications.map((n) => (
                            <li key={n.id}>
                              {n.link ? (
                                <Link
                                  href={n.link}
                                  className="block min-h-[44px] px-4 py-3 hover:bg-ctp-surface0/70 transition-colors duration-150"
                                  onClick={() => setBellOpen(false)}
                                >
                                  <p className="text-sm text-ctp-text leading-snug">{n.message}</p>
                                  <p className="font-mono tabular-nums text-[11px] text-ctp-overlay2 mt-1">
                                    {new Date(n.created_at).toLocaleString()}
                                  </p>
                                </Link>
                              ) : (
                                <div className="px-4 py-3">
                                  <p className="text-sm text-ctp-text leading-snug">{n.message}</p>
                                  <p className="font-mono tabular-nums text-[11px] text-ctp-overlay2 mt-1">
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
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center xl:justify-start gap-2 px-1.5 xl:px-2.5 rounded-lg hover:bg-ctp-surface0/70 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle"
                >
                  <span className="w-8 h-8 rounded-lg bg-ctp-mauve/15 border border-ctp-mauve/40 text-ctp-mauve font-display font-bold text-xs flex items-center justify-center shadow-[inset_0_1px_0_0_rgba(203,166,247,0.2)]">
                    {(session.user?.name || session.user?.email || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="text-sm text-ctp-text hidden xl:inline max-w-[120px] truncate">
                    {session.user?.name || session.user?.email?.split("@")[0] || "User"}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden lg:inline-flex whitespace-nowrap min-h-[38px]"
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
                  type="button"
                  ref={menuButtonRef}
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className={`lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle ${
                    mobileMenuOpen
                      ? "bg-ctp-surface0 text-ctp-text"
                      : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/70"
                  }`}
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
                className="min-h-[44px] inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-ctp-mauve px-4 py-2 text-sm font-semibold text-ctp-crust shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28)] transition-all duration-150 hover:bg-ctp-lavender focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ctp-mauve focus-visible:ring-offset-2 focus-visible:ring-offset-ctp-mantle"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>

        {/* Menu below the desktop width */}
        {mobileMenuOpen && session && (
          <div
            id="nav-mobile"
            className="lg:hidden border-t border-ctp-surface1/80 py-3 space-y-3 max-h-[calc(100dvh-3.5rem)] overflow-y-auto"
          >
            <div>
              <p className="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ctp-overlay2">
                Navigation
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                {PRIMARY.map((link) => {
                  const active = isActive(pathname, link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`min-h-[44px] flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm transition-colors duration-150 ${
                        active
                          ? "bg-ctp-surface0/90 text-ctp-text font-medium border border-ctp-surface1"
                          : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50 border border-transparent"
                      }`}
                    >
                      <span>{link.label}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-ctp-mauve shadow-[0_0_6px_rgba(203,166,247,0.7)]"
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-ctp-surface1/60 pt-2.5">
              <p className="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ctp-overlay2">
                Tools &amp; Settings
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                {MORE.map((link) => {
                  const active = isActive(pathname, link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`min-h-[44px] flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm transition-colors duration-150 ${
                        active
                          ? "bg-ctp-surface0/90 text-ctp-text font-medium border border-ctp-surface1"
                          : "text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50 border border-transparent"
                      }`}
                    >
                      <span>{link.label}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-ctp-mauve shadow-[0_0_6px_rgba(203,166,247,0.7)]"
                        />
                      )}
                    </Link>
                  );
                })}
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
                  className="min-h-[44px] flex items-center rounded-lg px-3.5 py-2.5 text-left text-sm text-ctp-subtext0 hover:text-ctp-text hover:bg-ctp-surface0/50 transition-colors duration-150"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
