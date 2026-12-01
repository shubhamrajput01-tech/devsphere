"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Braces } from "lucide-react";
import { api, post } from "@/lib/client-api";
import { cn, LANGUAGES } from "@/lib/utils";

const LANG_OPTIONS = LANGUAGES.filter((item) => item.kind === "code").map((item) => item.label);
const INTERESTS = ["Data Structures", "Web Development", "Competitive Programming", "Open Source", "Machine Learning", "Backend Systems", "Mobile Development", "Interview Prep"];
const LEVELS = [
  { id: "BEGINNER", label: "Beginner" },
  { id: "INTERMEDIATE", label: "Intermediate" },
  { id: "ADVANCED", label: "Advanced" },
];
const CAREERS = [
  { id: "INTERNSHIP", label: "Internship" },
  { id: "PLACEMENT", label: "Placement" },
  { id: "OPEN_SOURCE", label: "Open source" },
  { id: "PERSONAL_DEVELOPMENT", label: "Personal development" },
];

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export default function OnboardingPage() {
  const router = useRouter();
  const [role, setRole] = useState("DEVELOPER");
  const [languages, setLanguages] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [skillLevel, setSkillLevel] = useState("BEGINNER");
  const [goals, setGoals] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("JavaScript");
  const [careerGoal, setCareerGoal] = useState("INTERNSHIP");
  const [company, setCompany] = useState({ name: "", description: "", website: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ user: { role: string; name: string } }>("/api/auth/me")
      .then((me) => {
        setRole(me.user.role);
        setGoals(me.user.role === "RECRUITER" ? "Hire and assess developers" : "");
      })
      .catch(() => router.push("/login"));
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (role === "RECRUITER") {
        if (!company.name) throw new Error("Company name is required.");
        await post("/api/companies", company);
      }
      await post("/api/onboarding", {
        languages: languages.length ? languages : [preferredLanguage],
        interests: interests.length ? interests : ["Web Development"],
        skillLevel,
        goals,
        preferredLanguage,
        careerGoal: role === "RECRUITER" ? "PLACEMENT" : careerGoal,
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save onboarding.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-surface-base px-5 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center gap-2 text-lg font-semibold">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 text-white"><Braces size={18} /></span>
          DevSphere
        </div>
        <div className="panel p-7">
          <h1 className="text-xl font-semibold">{role === "RECRUITER" ? "Set up your recruiting workspace" : "Personalize your workspace"}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {role === "RECRUITER" ? "Tell us about your company and who you are looking for." : "Your answers tune the dashboard, roadmap and problem recommendations."}
          </p>
          {error && <div className="mt-4 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</div>}

          <form onSubmit={submit} className="mt-7 space-y-7">
            {role === "RECRUITER" ? (
              <section className="space-y-4">
                <h2 className="card-title">Company</h2>
                <div>
                  <label className="label">Company name</label>
                  <input className="input" value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} required />
                </div>
                <div>
                  <label className="label">About the company</label>
                  <textarea className="input min-h-24" value={company.description} onChange={(e) => setCompany({ ...company, description: e.target.value })} />
                </div>
                <div>
                  <label className="label">Website</label>
                  <input className="input" type="url" placeholder="https://" value={company.website} onChange={(e) => setCompany({ ...company, website: e.target.value })} />
                </div>
              </section>
            ) : (
              <>
                <section>
                  <h2 className="card-title">Languages you know</h2>
                  <p className="mb-3 mt-1 text-xs text-fg-muted">Select all that apply.</p>
                  <div className="flex flex-wrap gap-2">
                    {LANG_OPTIONS.map((lang) => (
                      <button type="button" key={lang} onClick={() => setLanguages(toggle(languages, lang))} className={cn("chip transition-colors", languages.includes(lang) && "border-brand-500/40 bg-brand-500/15 text-brand-400")}>{lang}</button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="card-title">Current skill level</h2>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {LEVELS.map((level) => (
                      <button type="button" key={level.id} onClick={() => setSkillLevel(level.id)} className={cn("rounded-lg border px-3 py-3 text-sm transition-colors", skillLevel === level.id ? "border-brand-500/50 bg-brand-500/10 text-brand-400" : "border-surface-line bg-surface-base text-fg-muted hover:bg-surface-hover")}>{level.label}</button>
                    ))}
                  </div>
                </section>

                <section>
                  <h2 className="card-title">Areas of interest</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {INTERESTS.map((interest) => (
                      <button type="button" key={interest} onClick={() => setInterests(toggle(interests, interest))} className={cn("chip transition-colors", interests.includes(interest) && "border-accent-500/40 bg-accent-500/15 text-accent-400")}>{interest}</button>
                    ))}
                  </div>
                </section>

                <section className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label">Preferred language</label>
                    <select className="input" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
                      {LANG_OPTIONS.map((lang) => <option key={lang}>{lang}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Career goal</label>
                    <select className="input" value={careerGoal} onChange={(e) => setCareerGoal(e.target.value)}>
                      {CAREERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                  </div>
                </section>
              </>
            )}

            <section>
              <label className="label">{role === "RECRUITER" ? "Hiring focus" : "Learning goals"}</label>
              <textarea className="input min-h-24" required minLength={3} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder={role === "RECRUITER" ? "What roles are you hiring for?" : "What do you want to achieve on DevSphere?"} />
            </section>

            <button className="btn-primary w-full" disabled={loading}>{loading ? "Saving…" : "Finish setup"}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
