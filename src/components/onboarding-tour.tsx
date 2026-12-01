"use client";

import {
  ArrowLeft, ArrowRight, Check, Code2, FolderGit2, LifeBuoy, ListFilter, Search,
  Sparkles, Target, User, Users, X, type LucideIcon,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const TOUR_KEY = "devsphere-tour-v1";

type Step = { target: string; title: string; body: string; icon: LucideIcon };

const STEPS: Step[] = [
  { target: "welcome", title: "Welcome to DevSphere", body: "This is your command center. Everything you build, practise and track shows up here.", icon: Sparkles },
  { target: "nav-editor", title: "Write code", body: "Open the Monaco-powered editor with autosave, file trees, sandboxed runs and an AI assistant.", icon: Code2 },
  { target: "nav-practice", title: "Sharpen your skills", body: "Solve DSA problems with real verdicts, hidden tests and personalised recommendations.", icon: Target },
  { target: "nav-questions", title: "Explore every question", body: "Search live questions from any level, topic or student. New ones appear automatically.", icon: ListFilter },
  { target: "nav-repos", title: "Ship with history", body: "Create repositories with commits, branches, diffs, issues and pull requests.", icon: FolderGit2 },
  { target: "nav-community", title: "Grow your network", body: "Share wins, follow developers and find opportunities matched to your skills.", icon: Users },
  { target: "nav-help", title: "Get unstuck instantly", body: "Ask students in real time or get step-by-step AI guidance with the help desk.", icon: LifeBuoy },
  { target: "search", title: "Find anything fast", body: "Press Ctrl/⌘ + K anywhere to search questions, problems, repositories and developers instantly.", icon: Search },
  { target: "quick-create", title: "Create in one click", body: "Quick-create a coding session, problem, repository, post or learning goal without leaving your flow.", icon: Sparkles },
  { target: "profile", title: "You're in control", body: "Manage your portfolio and notifications here. Start the tour again any time from this menu.", icon: User },
];

type Rect = { top: number; left: number; width: number; height: number };
type TourContextValue = { startTour: () => void };

const TourContext = createContext<TourContextValue | null>(null);

export function useTour() {
  const context = useContext(TourContext);
  if (!context) throw new Error("useTour must be used inside TourProvider");
  return context;
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  const startTour = useCallback(() => {
    setStep(0);
    setOpen(true);
  }, []);

  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(TOUR_KEY, "done");
    } catch {
      undefined;
    }
    setOpen(false);
  }, []);

  const next = useCallback(() => {
    if (step === STEPS.length - 1) finish();
    else setStep((value) => value + 1);
  }, [step, finish]);

  const back = useCallback(() => setStep((value) => Math.max(0, value - 1)), []);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const element = document.querySelector(`[data-tour="${STEPS[step].target}"]`);
      if (!element) {
        setRect(null);
        return;
      }
      const bounds = element.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) {
        setRect(null);
        return;
      }
      setRect({ top: bounds.top, left: bounds.left, width: bounds.width, height: bounds.height });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, finish, next, back]);

  const current = STEPS[step];
  const Icon = current.icon;

  const cardStyle = useMemo<React.CSSProperties>(() => {
    if (typeof window === "undefined") return { top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 340 };
    if (!rect) return { top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 340 };
    const width = Math.min(340, window.innerWidth - 32);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(16, Math.min(left, window.innerWidth - width - 16));
    const below = rect.top + rect.height + 16;
    const top = below + 220 < window.innerHeight ? below : Math.max(16, rect.top - 236);
    return { top, left, width };
  }, [rect]);

  return (
    <TourContext.Provider value={{ startTour }}>
      {children}
      {open && (
        <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label="DevSphere guided tour">
          {rect && (
            <div
              className="pointer-events-none fixed rounded-2xl transition-all duration-300"
              style={{
                top: rect.top - 6,
                left: rect.left - 6,
                width: rect.width + 12,
                height: rect.height + 12,
                boxShadow: "0 0 0 9999px rgba(14, 19, 26, 0.78), 0 0 0 2px #9aa6f2, 0 0 28px rgba(95, 104, 200, 0.28)",
              }}
            />
          )}
          <div
            className="glass animate-in fixed rounded-2xl p-5 shadow-2xl"
            style={{ ...cardStyle, position: "fixed", zIndex: 101 }}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25">
                <Icon size={19} />
              </span>
              <button className="text-fg-subtle transition-colors hover:text-fg" onClick={finish} aria-label="Skip tour"><X size={17} /></button>
            </div>
            <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-brand-400">Step {step + 1} of {STEPS.length}</p>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-fg">{current.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">{current.body}</p>
            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="flex gap-1.5">
                {STEPS.map((item, index) => (
                  <button
                    key={item.target}
                    aria-label={`Go to step ${index + 1}`}
                    onClick={() => setStep(index)}
                    className={index === step ? "h-1.5 w-5 rounded-full bg-brand-500" : "h-1.5 w-1.5 rounded-full bg-fg-subtle/50 transition-all hover:bg-fg-muted"}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={back} disabled={step === 0}><ArrowLeft size={14} />Back</button>
                <button className="btn-primary px-3 py-1.5 text-xs" onClick={next}>
                  {step === STEPS.length - 1 ? <><Check size={14} />Finish</> : <><ArrowRight size={14} />Next</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </TourContext.Provider>
  );
}
