import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Braces, Code2, GitBranch, Sparkles, Target, Terminal, Users, Zap } from "lucide-react";
import { getSession } from "@/lib/auth";

const features = [
  { icon: Code2, title: "Editor that means business", text: "Monaco editing, file trees, autosave, sandboxed runs and real diagnostics.", tone: "from-brand-500/20 to-brand-600/10" },
  { icon: Target, title: "Practice with feedback", text: "Curated problems, hidden tests and verdicts from an actual execution engine.", tone: "from-accent-500/20 to-accent-600/10" },
  { icon: GitBranch, title: "Projects with history", text: "Commits, branches, diffs and pull requests attached to your repositories.", tone: "from-brand-600/20 to-accent-500/10" },
  { icon: Users, title: "A professional network", text: "Share work, follow developers, and find roles matched to your skills.", tone: "from-accent-600/20 to-brand-500/10" },
];

const sampleCode = [
  { n: 1, text: <><span className="text-brand-300">const</span> <span className="text-fg">workspace</span> = <span className="text-fg-subtle">&#123;</span></> },
  { n: 2, text: <>  <span className="text-fg-muted">code</span>: <span className="text-accent-400">&quot;editor&quot;</span>,</> },
  { n: 3, text: <>  <span className="text-fg-muted">practice</span>: <span className="text-accent-400">&quot;daily&quot;</span>,</> },
  { n: 4, text: <>  <span className="text-fg-muted">ship</span>: <span className="text-accent-400">true</span>,</> },
  { n: 5, text: <>  <span className="text-fg-muted">connect</span>: <span className="text-accent-400">&quot;developers&quot;</span>,</> },
  { n: 6, text: <><span className="text-fg-subtle">&#125;</span>;</> },
  { n: 7, text: <></> },
  { n: 8, text: <><span className="text-brand-300">await</span> <span className="text-brand-400">build</span>(workspace);</> },
];

export default async function LandingPage() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <main className="relative min-h-screen overflow-hidden bg-surface-base">
      <div className="pointer-events-none absolute -left-40 top-0 h-80 w-80 rounded-full bg-brand-500/[0.07] blur-[110px]" />
      <div className="pointer-events-none absolute -right-32 top-1/3 h-80 w-80 rounded-full bg-accent-500/[0.05] blur-[110px]" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="group flex items-center gap-2.5 font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 via-brand-500 to-accent-500 text-white shadow-glow">
            <Braces size={19} />
          </span>
          <span className="text-lg">Dev<span className="gradient-text">Sphere</span></span>
        </Link>
        <div className="flex items-center gap-1">
          <Link href="/login" className="btn-ghost hidden sm:inline-flex">Sign in</Link>
          <Link href="/register" className="btn-primary">Get started <ArrowRight size={15} /></Link>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid max-w-6xl items-center gap-14 px-6 pb-20 pt-12 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
        <div className="max-w-3xl">
          <div className="chip mb-6 border-brand-500/30 bg-brand-500/10 text-brand-300">
            <Sparkles size={13} className="text-accent-400" /> One workspace for your entire developer workflow
          </div>
          <h1 className="text-5xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl lg:text-7xl">
            Code. Practice.<br />Build. <span className="gradient-text">Connect.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-fg-muted sm:text-lg">
            Your editor, algorithm practice, repositories, learning paths and professional network —
            finally in one place, where every win compounds.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/register" className="btn-primary pulse-ring px-6 py-3.5 text-base">
              Create free account <ArrowRight size={17} />
            </Link>
            <Link href="/login" className="btn-outline px-6 py-3.5 text-base">Sign in</Link>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 text-xs text-fg-subtle">
            <span className="flex items-center gap-2"><Zap size={14} className="text-accent-400" />Instant feedback loops</span>
            <span className="flex items-center gap-2"><Terminal size={14} className="text-brand-400" />Real execution engine</span>
            <span className="flex items-center gap-2"><Sparkles size={14} className="text-brand-300" />AI-assisted workflow</span>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-lg">
          <div className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-brand-500/10 via-accent-500/5 to-brand-600/10 blur-3xl" />
          <div className="panel shine float relative overflow-hidden rounded-2xl">
            <div className="flex items-center gap-2 border-b border-surface-line px-4 py-3">
              <span className="h-2.5 w-2.5 rounded-full bg-fg-subtle/50" />
              <span className="h-2.5 w-2.5 rounded-full bg-fg-subtle/40" />
              <span className="h-2.5 w-2.5 rounded-full bg-fg-subtle/30" />
              <span className="ml-3 flex items-center gap-1.5 text-[11px] text-fg-subtle"><Braces size={12} /> workspace.ts</span>
            </div>
            <div className="mono space-y-1 px-5 py-5 text-[13px] leading-7">
              {sampleCode.map((line) => (
                <div key={line.n} className="flex gap-4">
                  <span className="w-4 select-none text-right text-fg-subtle/60">{line.n}</span>
                  <span className="text-fg">{line.text}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-surface-line bg-surface-base/40 px-4 py-3 text-[11px]">
              <span className="flex items-center gap-2 text-accent-400"><span className="h-1.5 w-1.5 rounded-full bg-accent-400" />All checks passed</span>
              <span className="text-fg-subtle">main · 3 files changed</span>
            </div>
          </div>
          <div className="glass absolute -bottom-6 -left-6 hidden items-center gap-3 rounded-xl px-4 py-3 shadow-panel sm:flex float-slow">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400"><Target size={17} /></span>
            <div>
              <p className="text-xs font-semibold">Daily challenge solved</p>
              <p className="text-[11px] text-fg-subtle">+25 points · streak extended</p>
            </div>
          </div>
        </div>
      </section>

      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-20">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-400">Everything connected</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">One account. Every developer tool.</h2>
          </div>
          <p className="max-w-sm text-sm text-fg-muted">Built for momentum — move from idea to code to shipped work without losing context.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, text, tone }) => (
            <div key={title} className="panel group p-5 transition-transform hover:-translate-y-0.5">
              <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${tone} text-brand-300 ring-1 ring-white/[0.06] transition-transform group-hover:scale-105`}>
                <Icon size={21} />
              </div>
              <h3 className="font-bold tracking-tight">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-20">
        <div className="panel glow-ring relative overflow-hidden p-8 text-center sm:p-12">
          <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-96 -translate-x-1/2 rounded-full bg-brand-500/10 blur-3xl" />
          <Sparkles size={22} className="mx-auto mb-4 text-accent-400" />
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Ready to build your developer home?</h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-fg-muted">Join DevSphere and turn scattered tabs into a single, beautiful workspace.</p>
          <Link href="/register" className="btn-primary mt-7 px-6 py-3">Start for free <ArrowRight size={16} /></Link>
        </div>
      </section>

      <footer className="relative z-10 border-t border-surface-line py-6 text-center text-xs text-fg-subtle">
        DevSphere · Built for developers who would rather build than switch tabs.
      </footer>
    </main>
  );
}
