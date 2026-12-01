"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import {
  ArrowLeft, Check, Code2, Download, FilePlus2, GitBranch, GitCommitHorizontal,
  Github, Plus, RotateCcw, Save, Settings, Trash2,
} from "lucide-react";
import { api, patch, post, remove } from "@/lib/client-api";
import { Badge, EmptyState, ErrorBanner, Modal, Spinner } from "@/components/ui";
import { cn, languageFromFilename, relativeTime } from "@/lib/utils";

type FileEntry = { id: string; path: string; content: string; blobHash: string | null };
type Commit = { id: string; sha: string; message: string; branch: string; parentSha: string | null; createdAt: string; author: { name: string } };
type Branch = { id: string; name: string; headSha: string };
type Comment = { id: string; body: string; createdAt: string; author: { name: string } };
type Issue = { id: string; number: number; title: string; body: string | null; labels: string | null; status: string; createdAt: string; author: { name: string }; assignee: { name: string } | null; comments: Comment[] };
type Pull = { id: string; number: number; title: string; body: string | null; sourceBranch: string; targetBranch: string; status: string; createdAt: string; author: { name: string }; comments: Comment[] };
type RepoData = {
  repository: { id: string; name: string; description: string | null; visibility: string; defaultBranch: string; currentBranch: string; githubUrl: string | null; owner: { id: string } };
  branch: string; files: FileEntry[]; commits: Commit[]; branches: Branch[]; issues: Issue[]; pulls: Pull[];
  workingChanges: { path: string; status: string }[];
};

type Tab = "code" | "issues" | "pulls" | "commits" | "branches" | "insights" | "settings";

export default function RepositoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RepositoryDetail id={id} />;
}

function RepositoryDetail({ id }: { id: string }) {
  const [data, setData] = useState<RepoData | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const selectedRef = useRef("");
  const [tab, setTab] = useState<Tab>("code");
  const [branch, setBranch] = useState("");
  const [selected, setSelected] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [error, setError] = useState("");
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [issueForm, setIssueForm] = useState({ title: "", body: "", labels: "" });
  const [pullForm, setPullForm] = useState({ title: "", sourceBranch: "", targetBranch: "" });
  const [pullDiff, setPullDiff] = useState<{ path: string; status: string }[] | null>(null);
  const [branchForm, setBranchForm] = useState({ name: "", from: "" });
  const [settings, setSettings] = useState({ name: "", description: "", visibility: "PRIVATE" });
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async (targetBranch?: string) => {
    setError("");
    try {
      const result = await api<RepoData>(`/api/repositories/${id}${targetBranch ? `?branch=${encodeURIComponent(targetBranch)}` : ""}`);
      setData(result);
      setBranch(result.branch);
      const current = selectedRef.current;
      if (!current || !result.files.some((file) => file.path === current)) {
        const first = result.files[0]?.path ?? "";
        selectedRef.current = first;
        setSelected(first);
        setFileContent(result.files[0]?.content ?? "");
      }
      setSettings({
        name: result.repository.name,
        description: result.repository.description ?? "",
        visibility: result.repository.visibility,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load repository.");
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    api<{ user: { id: string } | null }>("/api/auth/me")
      .then((me) => setCurrentUserId(me.user?.id ?? ""))
      .catch(() => setCurrentUserId(""));
  }, []);

  useEffect(() => {
    const file = data?.files.find((item) => item.path === selected);
    if (file) setFileContent(file.content);
  }, [selected, data]);

  const isOwner = Boolean(data && currentUserId && data.repository.owner.id === currentUserId);
  const selectedFile = data?.files.find((file) => file.path === selected);
  const dirtyFile = Boolean(selectedFile && fileContent !== selectedFile.content);

  async function saveFile() {
    try {
      await post(`/api/repositories/${id}/files`, { path: selected, content: fileContent });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed."); }
  }

  async function createFile() {
    try {
      await post(`/api/repositories/${id}/files`, { path: newFilePath, content: "" });
      setNewFileOpen(false);
      selectedRef.current = newFilePath;
      setSelected(newFilePath);
      setNewFilePath("");
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create file."); }
  }

  async function deleteFile(path: string) {
    if (!window.confirm(`Delete ${path}?`)) return;
    try {
      await remove(`/api/repositories/${id}/files?path=${encodeURIComponent(path)}`);
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete file."); }
  }

  async function commit() {
    try {
      await post(`/api/repositories/${id}/commits`, { message: commitMessage, branch });
      setCommitMessage("");
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Commit failed."); }
  }

  async function revert(sha: string) {
    if (!window.confirm("Revert this commit in the working tree?")) return;
    try {
      await post(`/api/repositories/${id}/commits`, { action: "REVERT", sha });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Revert failed."); }
  }

  async function branchAction(action: "CREATE" | "SWITCH" | "MERGE" | "DELETE", name: string, from?: string) {
    try {
      const result = await post<{ currentBranch?: string }>(`/api/repositories/${id}/branches`, { action, name, from });
      if (result.currentBranch) setBranch(result.currentBranch);
      setBranchForm({ name: "", from: "" });
      await load(result.currentBranch || branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Branch operation failed."); }
  }

  async function createIssue() {
    try {
      await post(`/api/repositories/${id}/issues`, {
        title: issueForm.title,
        body: issueForm.body,
        labels: issueForm.labels.split(",").map((item) => item.trim()).filter(Boolean),
      });
      setIssueForm({ title: "", body: "", labels: "" });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create issue."); }
  }

  async function toggleIssue(issue: Issue) {
    try {
      await patch(`/api/repositories/${id}/issues/${issue.id}`, { status: issue.status === "OPEN" ? "CLOSED" : "OPEN" });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update issue."); }
  }

  async function comment(endpoint: string, key: string) {
    const body = commentDrafts[key]?.trim();
    if (!body) return;
    try {
      await post(endpoint, { body });
      setCommentDrafts({ ...commentDrafts, [key]: "" });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Comment failed."); }
  }

  async function createPull() {
    try {
      const result = await post<{ diffs: { path: string; status: string }[] }>(`/api/repositories/${id}/pulls`, pullForm);
      setPullDiff(result.diffs);
      setPullForm({ title: "", sourceBranch: "", targetBranch: "" });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create pull request."); }
  }

  async function mergePull(prId: string) {
    try {
      await patch(`/api/repositories/${id}/pulls/${prId}`, { action: "MERGE" });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Merge failed."); }
  }

  async function reviewPull(prId: string, status: string) {
    try {
      await patch(`/api/repositories/${id}/pulls/${prId}`, { status });
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not review pull request."); }
  }

  async function saveSettings() {
    try {
      await patch(`/api/repositories/${id}`, settings);
      await load(branch);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save settings."); }
  }

  async function deleteRepository() {
    if (!window.confirm(`Delete ${data?.repository.name}? This cannot be undone.`)) return;
    try {
      await remove(`/api/repositories/${id}`);
      window.location.href = "/repositories";
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete repository."); }
  }

  async function exportZip() {
    if (!data) return;
    const zip = new JSZip();
    for (const file of data.files) zip.file(file.path, file.content);
    const blob = await zip.generateAsync({ type: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${data.repository.name}.zip`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (error && !data) return <ErrorBanner message={error} onRetry={() => load()} />;
  if (!data) return <Spinner />;

  const allTabs: { id: Tab; label: string; count?: number }[] = [
    { id: "code", label: "Code" },
    { id: "issues", label: "Issues", count: data.issues.filter((item) => item.status === "OPEN").length },
    { id: "pulls", label: "Pull Requests", count: data.pulls.filter((item) => item.status === "OPEN" || item.status === "APPROVED").length },
    { id: "commits", label: "Commits" },
    { id: "branches", label: "Branches", count: data.branches.length },
    { id: "insights", label: "Insights" },
    { id: "settings", label: "Settings" },
  ];
  const tabs = allTabs.filter((item) => item.id !== "settings" || isOwner);

  return (
    <div className="animate-in space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/repositories" className="mb-1 inline-flex items-center gap-1 text-xs text-fg-muted hover:text-brand-400"><ArrowLeft size={13} />Repositories</Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{data.repository.name}</h1>
            <Badge tone={data.repository.visibility === "PUBLIC" ? "green" : "neutral"}>{data.repository.visibility.toLowerCase()}</Badge>
          </div>
          <p className="mt-1 text-sm text-fg-muted">{data.repository.description || "No description."}</p>
          {data.repository.githubUrl && (
            <a href={data.repository.githubUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand-400 hover:underline"><Github size={13} />{data.repository.githubUrl}</a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto py-1.5 text-xs" value={branch} onChange={(event) => branchAction("SWITCH", event.target.value)} disabled={!isOwner}>
            {data.branches.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </select>
          <button className="btn-outline" onClick={exportZip}><Download size={15} />Download ZIP</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load()} />}

      <div className="flex gap-1 overflow-x-auto border-b border-surface-line">
        {tabs.map((item) => (
          <button key={item.id} onClick={() => setTab(item.id)} className={cn("shrink-0 border-b-2 px-3 py-2 text-xs", tab === item.id ? "border-brand-500 text-brand-400" : "border-transparent text-fg-muted hover:text-fg")}>
            {item.label}{item.count !== undefined && <span className="ml-1.5 rounded bg-surface-raised px-1.5 py-0.5 text-[10px]">{item.count}</span>}
          </button>
        ))}
      </div>

      {tab === "code" && (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <div className="panel p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold">Files</span>
              <button className="btn-ghost h-7 w-7 px-0" onClick={() => setNewFileOpen(true)} title="New file" disabled={!isOwner}><FilePlus2 size={14} /></button>
            </div>
            <div className="space-y-0.5">
              {data.files.map((file) => (
                <div key={file.id} className={cn("group flex items-center justify-between rounded px-2 py-1.5 text-xs", selected === file.path ? "bg-brand-500/12 text-brand-400" : "text-fg-muted hover:bg-surface-hover")}>
                  <button className="flex min-w-0 items-center gap-2" onClick={() => { selectedRef.current = file.path; setSelected(file.path); setFileContent(file.content); }}><Code2 size={13} className="shrink-0" /><span className="truncate">{file.path.split("/").pop()}</span></button>
                  <button className="hidden text-fg-subtle group-hover:inline" onClick={() => deleteFile(file.path)} aria-label={`Delete ${file.path}`} disabled={!isOwner}><Trash2 size={12} /></button>
                </div>
              ))}
              {data.files.length === 0 && <p className="py-4 text-xs text-fg-muted">No files on this branch.</p>}
            </div>
            <div className="divider my-3" />
            <p className="text-xs font-semibold">Commit</p>
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1">
                {data.workingChanges.slice(0, 8).map((change) => <Badge key={change.path} tone="orange">{change.path} · {change.status}</Badge>)}
                {data.workingChanges.length === 0 && <span className="text-[11px] text-fg-subtle">Working tree clean</span>}
              </div>
              <textarea className="input min-h-16 resize-none text-xs" placeholder="Commit message" value={commitMessage} onChange={(event) => setCommitMessage(event.target.value)} />
              <button className="btn-primary w-full" onClick={commit} disabled={!isOwner || !commitMessage.trim()}><GitCommitHorizontal size={14} />Commit changes</button>
            </div>
          </div>

          <div className="panel overflow-hidden">
            <div className="flex h-10 items-center justify-between border-b border-surface-line px-3">
              <span className="truncate text-xs font-medium">{selected || "No file selected"}</span>
              {selected && <span className="text-[11px] text-fg-subtle">{languageFromFilename(selected).label}</span>}
            </div>
            {selected ? (
              <>
                <textarea
                  className="mono h-[420px] w-full resize-none bg-surface-base p-4 text-xs leading-relaxed text-fg outline-none"
                  value={fileContent}
                  onChange={(event) => setFileContent(event.target.value)}
                  spellCheck={false}
                />
                <div className="flex justify-end border-t border-surface-line p-2">
                  <button className="btn-primary" onClick={saveFile} disabled={!isOwner || !dirtyFile}><Save size={14} />Save file</button>
                </div>
              </>
            ) : <EmptyState title="Select a file" description="Choose a file from the tree to view or edit it." />}
          </div>
        </div>
      )}

      {tab === "issues" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            {data.issues.length === 0 && <EmptyState icon={<Settings size={24} />} title="No issues yet" description="Track bugs and tasks for this repository." />}
            {data.issues.map((issue) => {
              const labels: string[] = (() => { try { return JSON.parse(issue.labels || "[]"); } catch { return []; } })();
              return (
                <div key={issue.id} className="panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">#{issue.number} {issue.title}</span><Badge tone={issue.status === "OPEN" ? "green" : "neutral"}>{issue.status.toLowerCase()}</Badge></div>
                      <p className="mt-1 text-xs text-fg-subtle">Opened by {issue.author.name} · {relativeTime(issue.createdAt)}{issue.assignee ? ` · assigned to ${issue.assignee.name}` : ""}</p>
                    </div>
                    <button className="btn-outline" onClick={() => toggleIssue(issue)} disabled={!isOwner}>{issue.status === "OPEN" ? "Close" : "Reopen"}</button>
                  </div>
                  {issue.body && <p className="mt-3 whitespace-pre-wrap text-sm text-fg-muted">{issue.body}</p>}
                  <div className="mt-3 flex flex-wrap gap-1">{labels.map((label) => <Badge key={label}>{label}</Badge>)}</div>
                  <div className="divider my-3" />
                  {issue.comments.map((commentItem) => (
                    <div key={commentItem.id} className="mb-2 text-sm"><span className="font-medium">{commentItem.author.name}</span><p className="text-fg-muted">{commentItem.body}</p></div>
                  ))}
                  <div className="mt-3 flex gap-2">
                    <input className="input" placeholder="Add a comment" value={commentDrafts[issue.id] ?? ""} onChange={(event) => setCommentDrafts({ ...commentDrafts, [issue.id]: event.target.value })} />
                    <button className="btn-outline" onClick={() => comment(`/api/repositories/${id}/issues/${issue.id}/comments`, issue.id)}>Comment</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="panel h-fit p-4">
            <h2 className="card-title">New issue</h2>
            <div className="mt-3 space-y-3">
              <input className="input" placeholder="Title" value={issueForm.title} onChange={(event) => setIssueForm({ ...issueForm, title: event.target.value })} />
              <textarea className="input min-h-24" placeholder="Description" value={issueForm.body} onChange={(event) => setIssueForm({ ...issueForm, body: event.target.value })} />
              <input className="input" placeholder="Labels (comma separated)" value={issueForm.labels} onChange={(event) => setIssueForm({ ...issueForm, labels: event.target.value })} />
              <button className="btn-primary w-full" onClick={createIssue} disabled={!issueForm.title.trim()}>Create issue</button>
            </div>
          </div>
        </div>
      )}

      {tab === "pulls" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            {data.pulls.length === 0 && <EmptyState title="No pull requests" description="Compare two branches and propose changes." />}
            {data.pulls.map((pull) => (
              <div key={pull.id} className="panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">#{pull.number} {pull.title}</p>
                    <p className="mt-1 text-xs text-fg-subtle">{pull.sourceBranch} → {pull.targetBranch} · by {pull.author.name} · {relativeTime(pull.createdAt)}</p>
                  </div>
                  <Badge tone={pull.status === "MERGED" ? "violet" : pull.status === "APPROVED" ? "green" : "neutral"}>{pull.status.toLowerCase().replaceAll("_", " ")}</Badge>
                </div>
                {pull.body && <p className="mt-2 text-sm text-fg-muted">{pull.body}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {pull.status !== "MERGED" && pull.status !== "CLOSED" && (
                    <>
                      <button className="btn-primary" onClick={() => mergePull(pull.id)} disabled={!isOwner}><Check size={14} />Merge</button>
                      <button className="btn-outline" onClick={() => reviewPull(pull.id, "APPROVED")} disabled={!isOwner}>Approve</button>
                      <button className="btn-outline" onClick={() => reviewPull(pull.id, "CHANGES_REQUESTED")} disabled={!isOwner}>Request changes</button>
                      <button className="btn-ghost" onClick={() => reviewPull(pull.id, "CLOSED")} disabled={!isOwner}>Close</button>
                    </>
                  )}
                </div>
                <div className="divider my-3" />
                {pull.comments.map((commentItem) => <div key={commentItem.id} className="mb-2 text-sm"><span className="font-medium">{commentItem.author.name}</span><p className="text-fg-muted">{commentItem.body}</p></div>)}
                <div className="mt-3 flex gap-2">
                  <input className="input" placeholder="Review comment" value={commentDrafts[pull.id] ?? ""} onChange={(event) => setCommentDrafts({ ...commentDrafts, [pull.id]: event.target.value })} />
                  <button className="btn-outline" onClick={() => comment(`/api/repositories/${id}/pulls/${pull.id}/comments`, pull.id)}>Comment</button>
                </div>
              </div>
            ))}
          </div>
          <div className="panel h-fit p-4">
            <h2 className="card-title">New pull request</h2>
            <div className="mt-3 space-y-3">
              <input className="input" placeholder="Title" value={pullForm.title} onChange={(event) => setPullForm({ ...pullForm, title: event.target.value })} />
              <div><label className="label">Source branch</label><select className="input" value={pullForm.sourceBranch} onChange={(event) => setPullForm({ ...pullForm, sourceBranch: event.target.value })}><option value="">Select</option>{data.branches.map((item) => <option key={item.id}>{item.name}</option>)}</select></div>
              <div><label className="label">Target branch</label><select className="input" value={pullForm.targetBranch} onChange={(event) => setPullForm({ ...pullForm, targetBranch: event.target.value })}><option value="">Select</option>{data.branches.map((item) => <option key={item.id}>{item.name}</option>)}</select></div>
              <button className="btn-primary w-full" onClick={createPull} disabled={!pullForm.title || !pullForm.sourceBranch || !pullForm.targetBranch}>Compare branches</button>
              {pullDiff && (
                <div className="rounded-lg border border-surface-line p-2">
                  <p className="mb-1 text-xs font-semibold">{pullDiff.length} changed files</p>
                  {pullDiff.slice(0, 10).map((diff) => <p key={diff.path} className="font-mono text-[11px] text-fg-muted">{diff.status}: {diff.path}</p>)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "commits" && (
        <div className="panel divide-y divide-surface-line">
          {data.commits.map((commitItem) => (
            <div key={commitItem.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{commitItem.message}</p>
                <p className="mt-1 font-mono text-[11px] text-fg-subtle">{commitItem.sha.slice(0, 10)} · {commitItem.branch} · {commitItem.author.name} · {relativeTime(commitItem.createdAt)}</p>
              </div>
              <button className="btn-ghost" onClick={() => revert(commitItem.sha)} disabled={!isOwner}><RotateCcw size={14} />Revert</button>
            </div>
          ))}
          {data.commits.length === 0 && <EmptyState title="No commits" description="Commit your files to start a history." />}
        </div>
      )}

      {tab === "branches" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel divide-y divide-surface-line">
            {data.branches.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div><p className="flex items-center gap-2 text-sm font-medium"><GitBranch size={14} className="text-brand-400" />{item.name}{item.name === branch && <Badge tone="blue">current</Badge>}</p><p className="mt-1 font-mono text-[11px] text-fg-subtle">{item.headSha.slice(0, 12)}</p></div>
                <div className="flex gap-1">
                  {item.name !== branch && <button className="btn-ghost" onClick={() => branchAction("SWITCH", item.name)} disabled={!isOwner}>Switch</button>}
                  {item.name !== data.repository.defaultBranch && <button className="btn-ghost" onClick={() => branchAction("DELETE", item.name)} disabled={!isOwner}><Trash2 size={13} /></button>}
                </div>
              </div>
            ))}
          </div>
          <div className="panel h-fit space-y-3 p-4">
            <h2 className="card-title">Branch actions</h2>
            <input className="input" placeholder="Branch name" value={branchForm.name} onChange={(event) => setBranchForm({ ...branchForm, name: event.target.value })} disabled={!isOwner} />
            <div><label className="label">From branch (for merge)</label><select className="input" value={branchForm.from} onChange={(event) => setBranchForm({ ...branchForm, from: event.target.value })} disabled={!isOwner}><option value="">Select</option>{data.branches.map((item) => <option key={item.id}>{item.name}</option>)}</select></div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={() => branchAction("CREATE", branchForm.name)} disabled={!isOwner || !branchForm.name.trim()}>Create</button>
              <button className="btn-outline" onClick={() => branchAction("MERGE", branchForm.name, branchForm.from)} disabled={!isOwner || !branchForm.name || !branchForm.from}>Merge into source</button>
            </div>
            <p className="text-[11px] text-fg-subtle">Merges are fast-forward only. Diverged branches must be reviewed through a pull request.</p>
          </div>
        </div>
      )}

      {tab === "insights" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Commits", value: data.commits.length, color: "bg-brand-500" },
            { label: "Files", value: data.files.length, color: "bg-accent-500" },
            { label: "Issues", value: data.issues.length, color: "bg-emerald-500" },
            { label: "Pull requests", value: data.pulls.length, color: "bg-amber-500" },
          ].map((item) => (
            <div key={item.label} className="panel p-5">
              <p className="text-xs uppercase tracking-wider text-fg-muted">{item.label}</p>
              <p className="mt-2 text-3xl font-semibold">{item.value}</p>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-raised"><div className={cn("h-full", item.color)} style={{ width: `${Math.min(100, item.value * 8)}%` }} /></div>
            </div>
          ))}
        </div>
      )}

      {isOwner && tab === "settings" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel space-y-4 p-5">
            <h2 className="card-title">Repository settings</h2>
            <div><label className="label">Name</label><input className="input" value={settings.name} onChange={(event) => setSettings({ ...settings, name: event.target.value })} disabled={!isOwner} /></div>
            <div><label className="label">Description</label><textarea className="input min-h-20" value={settings.description} onChange={(event) => setSettings({ ...settings, description: event.target.value })} disabled={!isOwner} /></div>
            <div><label className="label">Visibility</label><select className="input" value={settings.visibility} onChange={(event) => setSettings({ ...settings, visibility: event.target.value })} disabled={!isOwner}><option value="PRIVATE">Private</option><option value="PUBLIC">Public</option></select></div>
            <button className="btn-primary" onClick={saveSettings} disabled={!isOwner}>Save settings</button>
          </div>
          <div className="panel space-y-3 border-rose-500/20 p-5">
            <h2 className="card-title text-rose-400">Danger zone</h2>
            <p className="text-sm text-fg-muted">Deleting a repository permanently removes its files, commits, branches, issues and pull requests.</p>
            <button className="btn-danger" onClick={deleteRepository} disabled={!isOwner}><Trash2 size={14} />Delete repository</button>
          </div>
        </div>
      )}

      <Modal open={newFileOpen} onClose={() => setNewFileOpen(false)} title="New file">
        <div className="space-y-4">
          <div><label className="label">File path</label><input className="input" autoFocus value={newFilePath} onChange={(event) => setNewFilePath(event.target.value)} placeholder="src/index.js" /></div>
          <button className="btn-primary w-full" onClick={createFile} disabled={!isOwner || !newFilePath.trim()}>Create file</button>
        </div>
      </Modal>
    </div>
  );
}
