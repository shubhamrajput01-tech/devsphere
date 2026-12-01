"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell, BookOpen, Braces, Briefcase, ChevronDown, Code2, FolderGit2,
  Home, LifeBuoy, ListFilter, Menu, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings,
  Sparkles, Target, User, Users, X,
} from "lucide-react";
import { api, post } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui";
import { useTour } from "@/components/onboarding-tour";
import type { SessionUser } from "@/lib/auth";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: Home, tour: "nav-dashboard" },
  { href: "/editor", label: "Editor", icon: Code2, tour: "nav-editor" },
  { href: "/practice", label: "Practice", icon: Target, tour: "nav-practice" },
  { href: "/questions", label: "Questions", icon: ListFilter, tour: "nav-questions" },
  { href: "/repositories", label: "Projects", icon: FolderGit2, tour: "nav-repos" },
  { href: "/community", label: "Community", icon: Users, tour: "nav-community" },
  { href: "/help", label: "Help", icon: LifeBuoy, tour: "nav-help" },
  { href: "/roadmap", label: "Roadmap", icon: BookOpen, tour: "nav-roadmap" },
  { href: "/profile", label: "Profile", icon: User, tour: "nav-profile" },
  { href: "/settings", label: "Settings", icon: Settings, tour: "nav-settings" },
];

const SECONDARY = [
  { href: "/jobs", label: "Opportunities", icon: Briefcase },
  { href: "/notifications", label: "Notifications", icon: Bell },
];

type Notification = {
  id: string; title: string; body: string | null; link: string | null;
  read: boolean; createdAt: string; type: string;
};

export function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { startTour } = useTour();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [results, setResults] = useState<{ label: string; href: string; group: string }[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const loadNotifications = () =>
    api<Notification[]>("/api/notifications?limit=8").then(setNotifications).catch(() => {});

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (searchOpen) setTimeout(() => searchRef.current?.focus(), 30);
  }, [searchOpen]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api<{ label: string; href: string; group: string }[]>(`/api/search?q=${encodeURIComponent(query)}`)
        .then(setResults)
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setMobileOpen(false);
    setQuickOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (quickRef.current && !quickRef.current.contains(target)) setQuickOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setQuickOpen(false);
        setProfileOpen(false);
        setSearchOpen(false);
      }
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !typing) {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await post("/api/auth/logout", {});
      router.push("/login");
      router.refresh();
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : "Could not sign out.");
      setSigningOut(false);
    }
  }

  const unread = notifications.filter((item) => !item.read).length;
  const quickItems = [
    { href: "/editor?new=1", label: "Coding session", icon: Code2 },
    { href: "/practice?new=1", label: "Practice problem", icon: Target },
    { href: "/repositories?new=1", label: "Repository", icon: FolderGit2 },
    { href: "/community?new=1", label: "Community post", icon: Users },
    { href: "/roadmap?goal=1", label: "Learning goal", icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-surface-base">
      {mobileOpen && <div className="fixed inset-0 z-30 bg-surface-base/80 lg:hidden" onClick={() => setMobileOpen(false)} />}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-surface-line bg-surface-panel/95 shadow-[16px_0_40px_-32px_rgba(4,7,12,0.8)] backdrop-blur-xl transition-all duration-200",
          collapsed ? "w-16" : "w-60",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className={cn("flex h-14 items-center gap-2 border-b border-surface-line px-3", collapsed && "justify-center px-2")}>
          <Link href="/dashboard" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-600 via-brand-500 to-accent-500 text-white shadow-glow"><Braces size={17} /></span>
            {!collapsed && <span>Dev<span className="gradient-text">Sphere</span></span>}
          </Link>
          <button className="btn-ghost ml-auto h-8 w-8 px-0 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={17} /></button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {NAV.map(({ href, label, icon: Icon, tour }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                data-tour={tour}
                title={collapsed ? label : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
                  collapsed && "justify-center px-0",
                  active ? "bg-brand-500/12 text-brand-300" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
                )}
              >
                <Icon size={17} className="shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            );
          })}
          <div className="my-2 border-t border-surface-line" />
          {SECONDARY.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} title={collapsed ? label : undefined} className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors", collapsed && "justify-center px-0", active ? "bg-brand-500/12 text-brand-300" : "text-fg-muted hover:bg-surface-hover hover:text-fg")}>
                <Icon size={17} className="shrink-0" />
                {!collapsed && <span className="flex-1">{label}</span>}
                {!collapsed && href === "/notifications" && unread > 0 && <span className="rounded-full bg-brand-500/80 px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-surface-line p-2">
          <button className="btn-ghost w-full justify-start py-1.5 text-[13px]" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">
            {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /><span>Collapse</span></>}
          </button>
        </div>
      </aside>

      <div className={cn("transition-all duration-200", collapsed ? "lg:pl-16" : "lg:pl-60")}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-surface-line bg-surface-base/85 px-3 backdrop-blur-xl sm:px-4">
          <button className="btn-ghost h-9 w-9 px-0 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={19} /></button>

          <button data-tour="search" className="btn-ghost hidden min-w-0 flex-1 items-center gap-2 justify-start border border-surface-line bg-surface-panel/80 px-3 py-1.5 text-fg-subtle sm:flex" onClick={() => setSearchOpen(true)}>
            <Search size={15} />
            <span className="truncate text-[13px]">Search problems, repositories, developers…</span>
            <kbd className="ml-auto rounded border border-surface-line px-1.5 py-0.5 text-[10px]">⌘K</kbd>
          </button>
          <button className="btn-ghost h-8 w-8 px-0 sm:hidden" onClick={() => setSearchOpen(true)} aria-label="Search"><Search size={17} /></button>

          <div className="relative ml-auto flex items-center gap-1">
            <div className="relative" ref={quickRef}>
              <button data-tour="quick-create" className="btn-ghost h-8 w-8 px-0" onClick={() => setQuickOpen(!quickOpen)} aria-label="Quick create" title="Quick create" aria-expanded={quickOpen}><Plus size={18} /></button>
              {quickOpen && (
                <div className="panel absolute right-0 top-11 z-50 w-56 p-1.5 shadow-xl">
                  <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Create new</p>
                  {quickItems.map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg"><Icon size={15} />{label}</Link>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <Link data-tour="notifications" href="/notifications" className="btn-ghost relative h-8 w-8 px-0" aria-label="Notifications" title="Notifications">
                <Bell size={17} />
                {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-brand-400 ring-2 ring-surface-base" />}
              </Link>
            </div>

            <div className="relative" ref={profileRef}>
              <button data-tour="profile" className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-hover" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen}>
                <Avatar name={user.name} url={user.avatarUrl} size={30} />
                <ChevronDown size={14} className="text-fg-subtle" />
              </button>
              {profileOpen && (
                <div className="panel absolute right-0 top-11 z-50 w-60 p-1.5 shadow-xl">
                  <div className="border-b border-surface-line px-2 py-2">
                    <p className="truncate text-sm font-medium">{user.name}</p>
                    <p className="truncate text-xs text-fg-muted">{user.email}</p>
                  </div>
                  <Link href="/profile" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg"><User size={15} />Profile & portfolio</Link>
                  <Link href="/settings" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg"><Settings size={15} />Settings</Link>
                  <button onClick={() => { setProfileOpen(false); startTour(); }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-brand-400 hover:bg-brand-500/10"><Sparkles size={15} />Take the tour</button>
                  {signOutError && <p className="px-2 py-1 text-[11px] text-rose-400">{signOutError}</p>}
                  <button onClick={signOut} disabled={signingOut} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm text-rose-400 hover:bg-rose-500/10 disabled:opacity-60">{signingOut ? "Signing out…" : "Sign out"}</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6 lg:px-8">{children}</main>
      </div>

      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-surface-base/85 px-4 pt-[12vh]" onMouseDown={() => setSearchOpen(false)}>
          <div className="panel w-full max-w-xl overflow-hidden shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-surface-line px-4">
              <Search size={18} className="text-fg-subtle" />
              <input ref={searchRef} className="w-full bg-transparent py-4 text-sm outline-none placeholder:text-fg-subtle" placeholder="Search questions, problems, people…" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button className="text-fg-subtle" onClick={() => setSearchOpen(false)} aria-label="Close search"><X size={17} /></button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {!query && <p className="px-3 py-6 text-center text-sm text-fg-muted">Type to search questions, problems, repositories and developers.</p>}
              {query && results.length === 0 && <p className="px-3 py-6 text-center text-sm text-fg-muted">No matches for “{query}”.</p>}
              {results.map((result, index) => (
                <Link key={`${result.href}-${index}`} href={result.href} onClick={() => setSearchOpen(false)} className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm hover:bg-surface-hover">
                  <span className="truncate">{result.label}</span>
                  <span className="ml-3 shrink-0 text-[10px] uppercase tracking-wider text-fg-subtle">{result.group}</span>
                </Link>
              ))}
              {query && (
                <Link href={`/questions?q=${encodeURIComponent(query)}`} onClick={() => setSearchOpen(false)} className="mt-1 flex items-center justify-between rounded-lg border border-brand-500/20 bg-brand-500/[0.06] px-3 py-2.5 text-xs font-semibold text-brand-400 hover:bg-brand-500/10">
                  Explore all live questions for “{query}”<span>→</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
