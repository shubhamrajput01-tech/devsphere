"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, Building2, CheckCircle2, ExternalLink, MapPin, Plus, Send } from "lucide-react";
import { api, patch, post, remove } from "@/lib/client-api";
import { Avatar, Badge, EmptyState, ErrorBanner, Modal, PageHeader, Spinner } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";

type Job = {
  id: string; title: string; description: string; skills: string | null; location: string | null;
  type: string; experience: string | null; salary: string | null; externalUrl: string | null;
  status: string; createdAt: string; applied: boolean;
  company: { name: string; website: string | null; verified: boolean } | null;
  recruiter: { name: string; avatarUrl: string | null };
  applications: { id: string; status: string; coverLetter: string | null }[];
  _count: { applications: number };
};
type Applications = {
  mine: { id: string; status: string; job: { id: string; title: string; type: string; location: string | null; company: { name: string } | null } }[];
  received: { id: string; status: string; applicant: { id: string; name: string; profile: { headline: string | null; skills: string | null } | null }; job: { title: string } }[];
};
type MeResponse = { user: { role: string } | null };

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [applications, setApplications] = useState<Applications | null>(null);
  const [selected, setSelected] = useState<Job | null>(null);
  const [role, setRole] = useState<"RECRUITER" | "DEVELOPER">("DEVELOPER");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("ALL");
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [coverLetter, setCoverLetter] = useState("");
  const [view, setView] = useState<"jobs" | "applications">("jobs");
  const [form, setForm] = useState({ title: "", description: "", skills: "", location: "", type: "FULL_TIME", experience: "", salary: "", externalUrl: "" });

  const load = useCallback(async () => {
    try {
      setJobs(await api<Job[]>(`/api/jobs?q=${encodeURIComponent(query)}&type=${type}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load jobs.");
    }
    try {
      setApplications(await api<Applications>("/api/applications"));
    } catch {
      setApplications(null);
    }
    try {
      const me = await api<MeResponse>("/api/auth/me");
      setRole(me.user?.role === "RECRUITER" ? "RECRUITER" : "DEVELOPER");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your role.");
    }
  }, [query, type]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get("job");
    if (!jobId) return;
    setView("jobs");
    api<Job>(`/api/jobs/${encodeURIComponent(jobId)}`).then(setSelected).catch((err) => {
      setError(err instanceof Error ? err.message : "Could not open that job.");
    });
  }, []);

  async function openDetails(jobId: string) {
    try {
      const detail = await api<Job>(`/api/jobs/${encodeURIComponent(jobId)}`);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load job details.");
    }
  }

  async function apply() {
    if (!selected) return;
    try {
      await post(`/api/jobs/${selected.id}/apply`, { coverLetter });
      setSelected(null);
      setCoverLetter("");
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not apply."); }
  }

  async function withdraw(jobId: string) {
    try {
      await remove(`/api/jobs/${jobId}/apply`);
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not withdraw application."); }
  }

  async function createJob() {
    try {
      await post("/api/jobs", { ...form, externalUrl: form.externalUrl || undefined });
      setCreateOpen(false);
      setForm({ title: "", description: "", skills: "", location: "", type: "FULL_TIME", experience: "", salary: "", externalUrl: "" });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not post job."); }
  }

  async function setStatus(id: string, status: string) {
    try {
      await patch(`/api/applications/${id}`, { status });
      load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update application."); }
  }

  return (
    <div className="animate-in space-y-5">
      <PageHeader title="Opportunities" subtitle="Discover roles and manage applications." actions={role === "RECRUITER" ? <button className="btn-primary" onClick={() => setCreateOpen(true)}><Plus size={15} />Post a job</button> : undefined} />
      {error && <ErrorBanner message={error} onRetry={() => { setError(""); void load(); }} />}
      <div className="flex flex-wrap items-center gap-2 border-b border-surface-line pb-3">
        {(["jobs", "applications"] as const).map((item) => <button key={item} onClick={() => setView(item)} className={cn("rounded-lg px-3 py-1.5 text-xs capitalize", view === item ? "bg-brand-500/15 text-brand-400" : "text-fg-muted hover:text-fg")}>{item}</button>)}
        {view === "jobs" && (
          <>
            <input className="input ml-auto w-56" placeholder="Search roles…" value={query} onChange={(event) => setQuery(event.target.value)} />
            <select className="input w-auto" value={type} onChange={(event) => setType(event.target.value)}>
              {["ALL", "FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "REMOTE"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
            </select>
            <button className="btn-outline" onClick={() => void load()}>Search</button>
          </>
        )}
      </div>

      {view === "jobs" && (!jobs ? <Spinner /> : jobs.length === 0 ? (
        <div className="panel p-8"><EmptyState icon={<Briefcase size={28} />} title="No open roles" description="Try another search or check back later." /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {jobs.map((job) => (
            <div key={job.id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={job.company?.name ?? job.recruiter.name} size={40} />
                  <div><h2 className="font-semibold">{job.title}</h2><p className="text-xs text-fg-muted">{job.company?.name ?? job.recruiter.name} {job.company?.verified && <BadgeCheckIcon />}</p></div>
                </div>
                {job.applied && <Badge tone="green">Applied</Badge>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-fg-muted">
                {job.location && <span className="flex items-center gap-1"><MapPin size={12} />{job.location}</span>}
                <span className="flex items-center gap-1"><Briefcase size={12} />{job.type.replaceAll("_", " ")}</span>
                {job.experience && <span>{job.experience}</span>}
                {job.salary && <span>{job.salary}</span>}
              </div>
              <p className="mt-3 line-clamp-3 min-h-14 text-sm text-fg-muted">{job.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">{(job.skills ?? "").split(",").filter(Boolean).slice(0, 6).map((skill) => <Badge key={skill}>{skill.trim()}</Badge>)}</div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-fg-subtle">
                <span>{relativeTime(job.createdAt)} · {job._count.applications} applicants</span>
                <div className="flex gap-2">
                  {job.applied ? <button className="btn-ghost" onClick={() => withdraw(job.id)}>Withdraw</button> : <button className="btn-primary" onClick={() => { setSelected(job); setCoverLetter(""); }}><Send size={13} />Apply</button>}
                  <button className="btn-outline" onClick={() => void openDetails(job.id)}>Details</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}

      {view === "applications" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel p-5">
            <h2 className="card-title">My applications</h2>
            <div className="mt-3 space-y-2">
              {!applications?.mine.length && <p className="text-sm text-fg-muted">You have not applied to any jobs.</p>}
              {applications?.mine.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg border border-surface-line p-3">
                  <div><p className="text-sm font-medium">{item.job.title}</p><p className="text-xs text-fg-subtle">{item.job.company?.name ?? "Direct"} · {item.status}</p></div>
                  <button className="btn-ghost" onClick={() => withdraw(item.job.id)}>Withdraw</button>
                </div>
              ))}
            </div>
          </div>
          <div className="panel p-5">
            <h2 className="card-title">Applicants to my jobs</h2>
            <div className="mt-3 space-y-2">
              {!applications?.received.length && <p className="text-sm text-fg-muted">No applications to review yet.</p>}
              {applications?.received.map((item) => (
                <div key={item.id} className="rounded-lg border border-surface-line p-3">
                  <p className="text-sm font-medium">{item.applicant.name}</p>
                  <p className="text-xs text-fg-subtle">{item.applicant.profile?.headline ?? "Developer"} · applied to {item.job.title}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {["REVIEWED", "SHORTLISTED", "REJECTED", "HIRED"].map((status) => <button key={status} className={cn("btn-ghost", item.status === status && "text-brand-400")} onClick={() => setStatus(item.id, status)}>{status}</button>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title ?? "Job"}>
        {selected && (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-fg-muted"><Building2 size={14} />{selected.company?.name ?? selected.recruiter.name}{selected.location ? ` · ${selected.location}` : ""}</p>
            <div className="whitespace-pre-wrap rounded-lg border border-surface-line p-3 text-sm text-fg-muted">{selected.description}</div>
            <div className="flex flex-wrap gap-1">{(selected.skills ?? "").split(",").filter(Boolean).map((skill) => <Badge key={skill}>{skill.trim()}</Badge>)}</div>
            {selected.applied ? (
              <div className="flex items-center gap-2 text-sm text-emerald-400"><CheckCircle2 size={16} />You already applied.</div>
            ) : (
              <>
                <div><label className="label">Cover letter (optional)</label><textarea className="input min-h-24" value={coverLetter} onChange={(event) => setCoverLetter(event.target.value)} /></div>
                <button className="btn-primary w-full" onClick={apply}>Submit application</button>
              </>
            )}
            {selected.externalUrl && <a className="inline-flex items-center gap-1 text-xs text-brand-400 hover:underline" href={selected.externalUrl} target="_blank" rel="noreferrer">Original posting <ExternalLink size={12} /></a>}
          </div>
        )}
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Post a job">
        <div className="space-y-3">
          <input className="input" placeholder="Job title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          <textarea className="input min-h-24" placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="input" placeholder="Skills (comma separated)" value={form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} />
            <input className="input" placeholder="Location" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
            <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>{["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "REMOTE"].map((item) => <option key={item}>{item}</option>)}</select>
            <input className="input" placeholder="Experience" value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} />
            <input className="input" placeholder="Salary" value={form.salary} onChange={(event) => setForm({ ...form, salary: event.target.value })} />
            <input className="input" placeholder="External URL (optional)" value={form.externalUrl} onChange={(event) => setForm({ ...form, externalUrl: event.target.value })} />
          </div>
          <button className="btn-primary w-full" onClick={createJob} disabled={!form.title || form.description.length < 20}>Publish job</button>
        </div>
      </Modal>
    </div>
  );
}

function BadgeCheckIcon() {
  return <Badge tone="blue">verified</Badge>;
}
