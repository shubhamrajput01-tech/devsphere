"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {FolderGit2, GitBranch, Github, Plus, Star } from "lucide-react";
import { api, post } from "@/lib/client-api";
import { Badge, EmptyState, ErrorBanner, Modal, PageHeader, Spinner } from "@/components/ui";

type Repository = {
  id: string; name: string; description: string | null; visibility: string; githubUrl: string | null;
  updatedAt: string; _count: { commits: number; issues: number; pullRequests: number };
  owner: { name: string };
};

export default function RepositoriesPage() {
  const router = useRouter();
  const [repositories, setRepositories] = useState<Repository[] | null>(null);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", visibility: "PRIVATE", initReadme: true, license: "NONE", gitignore: "NONE" });
  const [github, setGithub] = useState({ owner: "", repo: "", token: "" });

  function load() {
    setError("");
    api<Repository[]>("/api/repositories").then(setRepositories).catch((err) => setError(err.message));
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      setCreateOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }
  useEffect(load, []);

  async function create() {
    try {
      const result = await post<{ id: string }>("/api/repositories", form);
      setCreateOpen(false);
      router.push(`/repositories/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create repository.");
    }
  }

  async function importGithub() {
    try {
      const result = await post<{ id: string }>("/api/repositories/import-github", github);
      setImportOpen(false);
      setGithub({ owner: "", repo: "", token: "" });
      router.push(`/repositories/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    }
  }

  return (
    <div className="animate-in space-y-6">
      <PageHeader
        title="Projects & Repositories"
        subtitle="Real commits, branches, diffs, issues and pull requests."
        actions={<>
          <button className="btn-outline" onClick={() => setImportOpen(true)}><Github size={15} />Import from GitHub</button>
          <button className="btn-primary" onClick={() => setCreateOpen(true)}><Plus size={15} />New repository</button>
        </>}
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      {!repositories ? <Spinner /> : repositories.length === 0 ? (
        <div className="panel p-8">
          <EmptyState icon={<FolderGit2 size={30} />} title="No repositories yet" description="Create a repository to start committing files and tracking project history." action={<button className="btn-primary" onClick={() => setCreateOpen(true)}>Create repository</button>} />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {repositories.map((repo) => (
            <Link key={repo.id} href={`/repositories/${repo.id}`} className="panel p-5 transition-colors hover:border-brand-500/40">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2"><FolderGit2 size={17} className="text-brand-400" /><span className="font-medium">{repo.name}</span></div>
                <Badge tone={repo.visibility === "PUBLIC" ? "green" : "neutral"}>{repo.visibility.toLowerCase()}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 min-h-10 text-sm text-fg-muted">{repo.description || "No description."}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-fg-subtle">
                <span className="flex items-center gap-1"><GitBranch size={13} />{repo._count.commits} commits</span>
                <span>{repo._count.issues} issues</span>
                <span>{repo._count.pullRequests} PRs</span>
              </div>
              {repo.githubUrl && <p className="mt-2 truncate text-[11px] text-brand-400">{repo.githubUrl}</p>}
            </Link>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create a repository">
        <div className="space-y-4">
          <div><label className="label">Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="my-project" /></div>
          <div><label className="label">Description</label><textarea className="input min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">Visibility</label><select className="input" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}><option value="PRIVATE">Private</option><option value="PUBLIC">Public</option></select></div>
            <div><label className="label">License</label><select className="input" value={form.license} onChange={(e) => setForm({ ...form, license: e.target.value })}><option value="NONE">None</option><option value="MIT">MIT</option><option value="APACHE">Apache 2.0</option></select></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">.gitignore</label><select className="input" value={form.gitignore} onChange={(e) => setForm({ ...form, gitignore: e.target.value })}><option value="NONE">None</option><option value="NODE">Node</option><option value="PYTHON">Python</option><option value="JAVA">Java</option><option value="GENERAL">General</option></select></div>
            <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={form.initReadme} onChange={(e) => setForm({ ...form, initReadme: e.target.checked })} />Initialize with README</label>
          </div>
          <button className="btn-primary w-full" onClick={create} disabled={!form.name.trim()}>Create repository</button>
        </div>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import from GitHub">
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">Enter a personal access token with public repository read access. The token is used server-side for this request and is never stored.</p>
          <div><label className="label">Owner</label><input className="input" value={github.owner} onChange={(e) => setGithub({ ...github, owner: e.target.value })} /></div>
          <div><label className="label">Repository</label><input className="input" value={github.repo} onChange={(e) => setGithub({ ...github, repo: e.target.value })} /></div>
          <div><label className="label">Access token</label><input className="input" type="password" value={github.token} onChange={(e) => setGithub({ ...github, token: e.target.value })} /></div>
          <button className="btn-primary w-full" onClick={importGithub} disabled={!github.owner || !github.repo || !github.token}>Import repository</button>
        </div>
      </Modal>
    </div>
  );
}
