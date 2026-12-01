"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import type { editor as MonacoEditor } from "monaco-editor";
import {
  Bot, Check, ChevronDown, ChevronRight, Code2, Download, FileCode2, FilePlus2,
  Folder, FolderPlus, Loader2, PanelLeft, Play, Save, Search, Settings2, Trash2, Upload, X,
} from "lucide-react";
import { api, patch, post, remove } from "@/lib/client-api";
import {
  cn, LANGUAGES, fileNameForLanguage, languageById, languageFromFilename, saveEditorContext, starterCodeFor,
} from "@/lib/utils";
import { Badge, EmptyState, ErrorBanner, Modal } from "@/components/ui";
import { MonacoPane, type EditorMarker } from "./monaco-pane";
import { AiPanel } from "./ai-panel";

type ProjectFile = { id: string; path: string; content: string; language: string };
type Project = { id: string; name: string; language: string; description: string | null; files: ProjectFile[]; updatedAt: string };
type RunResult = { stdout: string; stderr: string; verdict: string; timeMs: number | null; memoryKb: number | null; error: string | null; sandbox: string };
type TreeNode = { name: string; path: string; children: TreeNode[]; file?: ProjectFile };
type NameModal = { mode: "file" | "folder" | "rename"; value: string; target?: string; language?: string };

const PREVIEW_LANGUAGES = new Set(["html", "css", "scss", "xml", "markdown", "json", "yaml", "graphql"]);

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function buildTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const file of files) {
    const parts = file.path.split("/");
    let level = root;
    let current = "";
    parts.forEach((part, index) => {
      current = current ? `${current}/${part}` : part;
      let node = level.find((item) => item.name === part && item.file === undefined);
      if (!node) {
        node = { name: part, path: current, children: [] };
        level.push(node);
      }
      if (index === parts.length - 1) node.file = file;
      level = node.children;
    });
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => (a.file ? 1 : 0) - (b.file ? 1 : 0) || a.name.localeCompare(b.name));
    nodes.forEach((node) => sort(node.children));
  };
  sort(root);
  return root;
}

function TreeView({
  nodes,
  depth,
  activePath,
  languages,
  onOpen,
  onDelete,
}: {
  nodes: TreeNode[];
  depth: number;
  activePath: string;
  languages: Record<string, string>;
  onOpen: (file: ProjectFile) => void;
  onDelete: (path: string) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <>
      {nodes.map((node) => {
        if (node.file) {
          const language = languageById(languages[node.file.path] ?? languageFromFilename(node.file.path).id);
          return (
            <div
              key={node.path}
              className={cn(
                "group flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors",
                activePath === node.path ? "bg-brand-500/12 text-brand-400" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
              )}
              style={{ paddingLeft: 8 + depth * 14 }}
              title={node.path}
            >
              <button onClick={() => onOpen(node.file!)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <FileCode2 size={14} className="shrink-0" /> <span className="truncate">{node.name}</span>
                <span className="ml-auto shrink-0 text-[9px] text-fg-subtle">{language.label}</span>
              </button>
              <button
                onClick={() => onDelete(node.path)}
                className="shrink-0 text-fg-subtle opacity-0 transition-opacity hover:text-rose-400 group-hover:opacity-100 focus:opacity-100"
                title={`Delete ${node.path}`}
                aria-label={`Delete ${node.path}`}
              >
                <Trash2 size={12} />
              </button>
            </div>
          );
        }
        const isOpen = open[node.path] !== false;
        return (
          <div key={node.path}>
            <button
              onClick={() => setOpen((current) => ({ ...current, [node.path]: !isOpen }))}
              className="flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-fg-muted hover:bg-surface-hover"
              style={{ paddingLeft: 6 + depth * 14 }}
            >
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <Folder size={14} className="text-brand-400" /> <span className="truncate">{node.name}</span>
            </button>
            {isOpen && <TreeView nodes={node.children} depth={depth + 1} activePath={activePath} languages={languages} onOpen={onOpen} onDelete={onDelete} />}
          </div>
        );
      })}
    </>
  );
}

export function CodeWorkspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [active, setActive] = useState<Project | null>(null);
  const [contents, setContents] = useState<Record<string, string>>({});
  const [fileLanguages, setFileLanguages] = useState<Record<string, string>>({});
  const [activePath, setActivePath] = useState("");
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [leftTab, setLeftTab] = useState<"explorer" | "search" | "source" | "tools">("explorer");
  const [bottomTab, setBottomTab] = useState<"terminal" | "output" | "problems" | "tests" | "preview">("terminal");
  const [bottomOpen, setBottomOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [result, setResult] = useState<RunResult | null>(null);
  const [markers, setMarkers] = useState<EditorMarker[]>([]);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [stdin, setStdin] = useState("");
  const [timeoutMs, setTimeoutMs] = useState(3000);
  const [minimap, setMinimap] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [search, setSearch] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
  const [nameModal, setNameModal] = useState<NameModal | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newProject, setNewProject] = useState({ name: "Untitled project", language: "javascript" });
  const [recovery, setRecovery] = useState<Record<string, string> | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const shortcutActions = useRef({ save: () => {}, run: () => {} });

  function loadProjects() {
    setError("");
    api<Project[]>("/api/projects").then((list) => {
      setProjects(list);
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("project");
      const target = list.find((item) => item.id === requested) ?? list[0] ?? null;
      if (target) openProject(target);
      if (params.get("new") === "1") setCreateOpen(true);
    }).catch((err) => setError(err.message));
  }

  useEffect(loadProjects, []);

  function openProject(project: Project) {
    const projectFiles = Array.isArray(project.files) ? project.files : [];
    const serverFiles = Object.fromEntries(projectFiles.map((file) => [file.path, file.content]));
    const languages = Object.fromEntries(projectFiles.map((file) => [
      file.path,
      LANGUAGES.some((item) => item.id === file.language) ? file.language : languageFromFilename(file.path).id,
    ]));
    setActive({ ...project, files: projectFiles });
    setContents(serverFiles);
    setFileLanguages(languages);
    setOpenTabs(projectFiles.slice(0, 3).map((file) => file.path));
    setActivePath(projectFiles[0]?.path ?? "");
    setDirty(new Set());
    setResult(null);
    setMarkers([]);
    try {
      const draft = localStorage.getItem(`devsphere:draft:${project.id}`);
      if (draft) {
        const parsed = JSON.parse(draft) as Record<string, string>;
        const differs = Object.keys(parsed).some((key) => parsed[key] !== serverFiles[key]);
        if (differs) setRecovery(parsed);
      }
    } catch {
      /* ignore malformed local draft */
    }
  }

  const fileEntries = useMemo(() => Object.entries(contents), [contents]);
  const activeLanguage = activePath
    ? fileLanguages[activePath] ?? languageFromFilename(activePath).id
    : active?.language || "javascript";
  const languageInfo = languageById(activeLanguage);
  const activeCode = contents[activePath] ?? "";

  useEffect(() => {
    saveEditorContext(activePath, activeLanguage, activeCode);
  }, [activePath, activeLanguage, activeCode]);

  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return fileEntries.filter(([path, content]) => path.toLowerCase().includes(query) || content.toLowerCase().includes(query));
  }, [fileEntries, search]);

  const quickOpenResults = useMemo(() => {
    const query = quickQuery.trim().toLowerCase();
    return fileEntries.filter(([path]) => !query || path.toLowerCase().includes(query)).slice(0, 20);
  }, [fileEntries, quickQuery]);

  const previewHtml = useMemo(() => {
    const styles = fileEntries
      .filter(([path]) => ["css", "scss"].includes(languageFromFilename(path).id))
      .map(([, content]) => content)
      .join("\n");
    if (languageInfo.id === "html") {
      const styleTag = `<style>${styles}</style>`;
      return activeCode.includes("</head>") ? activeCode.replace("</head>", `${styleTag}</head>`) : `${styleTag}${activeCode}`;
    }
    if (languageInfo.id === "css" || languageInfo.id === "scss") {
      return `<!doctype html><html><head><style>${styles || activeCode}</style></head><body><h1>DevSphere preview</h1><p>This preview uses your project's stylesheets.</p><button>Sample button</button></body></html>`;
    }
    return `<!doctype html><html><body><pre style="font:13px ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(activeCode || "Nothing to preview.")}</pre></body></html>`;
  }, [activeCode, fileEntries, languageInfo.id]);

  useEffect(() => {
    if (!active || dirty.size === 0) return;
    const timer = setTimeout(() => saveProject(), 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contents, dirty]);

  useEffect(() => {
    if (!active) return;
    try {
      if (dirty.size) localStorage.setItem(`devsphere:draft:${active.id}`, JSON.stringify(contents));
      else localStorage.removeItem(`devsphere:draft:${active.id}`);
    } catch {
      /* storage may be unavailable */
    }
  }, [contents, dirty, active]);

  useEffect(() => {
    setResult(null);
    setMarkers([]);
  }, [activePath]);

  shortcutActions.current = { save: () => { void saveProject(); }, run: () => { void run(); } };

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void shortcutActions.current.save();
      } else if (event.key === "Enter") {
        event.preventDefault();
        void shortcutActions.current.run();
      } else if (key === "p") {
        event.preventDefault();
        setQuickOpen(true);
        setQuickQuery("");
      } else if (key === "b") {
        event.preventDefault();
        setSidebarOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function saveProject() {
    if (!active) return;
    setSaving(true);
    setError("");
    try {
      const payload = fileEntries.map(([path, content]) => ({
        path,
        content,
        language: fileLanguages[path] ?? languageFromFilename(path).id,
      }));
      const updated = await patch<Project>(`/api/projects/${active.id}`, {
        language: activeLanguage,
        files: payload,
      });
      setActive(updated);
      setProjects((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      setDirty(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  function updateCode(path: string, value: string) {
    setContents((current) => ({ ...current, [path]: value }));
    setDirty((current) => new Set(current).add(path));
  }

  function changeLanguage(next: string) {
    if (!activePath || !languageById(next)) return;
    setFileLanguages((current) => ({ ...current, [activePath]: next }));
    setDirty((current) => new Set(current).add(activePath));
    setMarkers([]);
  }

  function openFile(file: ProjectFile) {
    setActivePath(file.path);
    setOpenTabs((current) => (current.includes(file.path) ? current : [...current, file.path]));
    setQuickOpen(false);
  }

  function closeTab(path: string) {
    setOpenTabs((current) => current.filter((item) => item !== path));
    if (activePath === path) setActivePath(openTabs.find((item) => item !== path) ?? "");
  }

  function deleteFile(path: string) {
    if (!window.confirm(`Delete ${path}?`)) return;
    setContents((current) => {
      const next = { ...current };
      delete next[path];
      return next;
    });
    setFileLanguages((current) => {
      const next = { ...current };
      delete next[path];
      return next;
    });
    setOpenTabs((current) => current.filter((item) => item !== path));
    if (activePath === path) setActivePath("");
    setDirty((current) => new Set(current).add(path));
    setResult(null);
    setMarkers([]);
  }

  function applyNameModal() {
    if (!active || !nameModal) return;
    const value = nameModal.value.trim().replace(/^\/+/, "");
    if (!value) return;
    if (nameModal.mode === "rename" && nameModal.target) {
      const oldPath = nameModal.target;
      const newPath = value;
      setContents((current) => {
        const next = { ...current };
        next[newPath] = next[oldPath] ?? "";
        delete next[oldPath];
        return next;
      });
      setFileLanguages((current) => {
        const next = { ...current, [newPath]: current[oldPath] ?? languageFromFilename(newPath).id };
        delete next[oldPath];
        return next;
      });
      setOpenTabs((current) => current.map((path) => (path === oldPath ? newPath : path)));
      setActivePath((current) => (current === oldPath ? newPath : current));
      setDirty((current) => {
        const next = new Set(current);
        next.delete(oldPath);
        next.add(newPath);
        return next;
      });
    } else if (nameModal.mode === "folder") {
      const path = `${value.replace(/\/$/, "")}/.gitkeep`;
      setContents((current) => ({ ...current, [path]: "" }));
      setDirty((current) => new Set(current).add(path));
      setActivePath(path);
      setOpenTabs((current) => [...current, path]);
    } else {
      const chosenLanguage = nameModal.language ?? activeLanguage;
      const hasExtension = /\.[a-z0-9]+$/i.test(value);
      const path = hasExtension ? value : `${value}${languageById(chosenLanguage).extension}`;
      setContents((current) => ({ ...current, [path]: "" }));
      setFileLanguages((current) => ({ ...current, [path]: chosenLanguage }));
      setDirty((current) => new Set(current).add(path));
      setActivePath(path);
      setOpenTabs((current) => [...current, path]);
    }
    setNameModal(null);
  }

  async function createProject() {
    setError("");
    try {
      const chosenLanguage = newProject.language || "javascript";
      const project = await post<Project>("/api/projects", {
        ...newProject,
        language: chosenLanguage,
        files: [{
          path: fileNameForLanguage(chosenLanguage),
          content: starterCodeFor(chosenLanguage),
          language: chosenLanguage,
        }],
      });
      setProjects((current) => [project, ...current]);
      openProject(project);
      setCreateOpen(false);
      setNewProject({ name: "Untitled project", language: "javascript" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    }
  }

  async function deleteProject() {
    if (!active || !window.confirm(`Delete project “${active.name}”? This cannot be undone.`)) return;
    setError("");
    try {
      await remove(`/api/projects/${active.id}`);
      const list = await api<Project[]>("/api/projects");
      setProjects(list);
      if (list[0]) openProject(list[0]);
      else {
        setActive(null);
        setContents({});
        setFileLanguages({});
        setOpenTabs([]);
        setActivePath("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete project.");
    }
  }

  async function run() {
    if (!activePath || contents[activePath] === undefined) {
      setError("Open a file before running code.");
      return;
    }
    setBottomOpen(true);
    if (!languageInfo.executable) {
      setBottomTab("preview");
      setResult(null);
      return;
    }
    if (!activeCode.trim()) {
      setError("Write some code before running.");
      return;
    }
    setRunning(true);
    setError("");
    setBottomTab("terminal");
    try {
      const response = await post<RunResult>("/api/execute", {
        code: activeCode,
        language: activeLanguage,
        input: stdin,
        timeout: timeoutMs,
      });
      setResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Execution failed.");
    } finally {
      setRunning(false);
    }
  }

  function formatDocument() {
    void editorRef.current?.getAction("editor.action.formatDocument")?.run();
  }

  async function exportZip() {
    if (!active) return;
    const zip = new JSZip();
    for (const [path, content] of Object.entries(contents)) zip.file(path, content);
    const blob = await zip.generateAsync({ type: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${active.name.replace(/[^a-z0-9-_]+/gi, "-")}.zip`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importZip(file: File) {
    setError("");
    try {
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter((entry) => !entry.dir && !entry.name.includes("__MACOSX"));
      const payload = await Promise.all(
        entries.slice(0, 200).map(async (entry) => ({
          path: entry.name.replace(/^\.\//, ""),
          content: await entry.async("string"),
          language: languageFromFilename(entry.name).id,
        })),
      );
      const project = await post<Project>("/api/projects", {
        name: file.name.replace(/\.zip$/i, "") || "Imported project",
        language: payload[0]?.language || "javascript",
        files: payload,
      });
      setProjects((current) => [project, ...current]);
      openProject(project);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import that ZIP.");
    }
  }

  if (!active) {
    return (
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div className="panel p-8">
          <EmptyState
            icon={<Code2 size={30} />}
            title="No coding project open"
            description="Create a project to start editing, saving and running code in the browser."
            action={<button className="btn-primary" onClick={() => setCreateOpen(true)}>New project</button>}
          />
        </div>
        <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create a coding project">
          <ProjectCreateForm value={newProject} onChange={setNewProject} onSubmit={createProject} />
        </Modal>
      </div>
    );
  }

  return (
    <div className="animate-in space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Code Editor</h1>
          <p className="text-xs text-fg-muted" title="Autosaved locally and to your account">{active.name} · autosaved</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-outline h-9 w-9 px-0" onClick={() => setSidebarOpen((current) => !current)} title="Toggle explorer (Ctrl+B)"><PanelLeft size={15} /></button>
          <Badge tone={saving ? "yellow" : dirty.size ? "orange" : "green"}>
            {saving ? <Loader2 size={11} className="animate-spin" /> : dirty.size ? <span className="h-1.5 w-1.5 rounded-full bg-orange-400" /> : <Check size={11} />}
            {saving ? "Saving" : dirty.size ? `${dirty.size} unsaved` : "Saved"}
          </Badge>
          <select
            aria-label="Active file language"
            className="input h-9 w-auto py-1 text-xs"
            value={activeLanguage}
            onChange={(event) => changeLanguage(event.target.value)}
            disabled={!activePath}
            title="Language mode for the active file"
          >
            {LANGUAGES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <button className="btn-outline" onClick={() => saveProject()} disabled={!dirty.size || saving}><Save size={15} />Save</button>
          <button className="btn-outline" onClick={() => importRef.current?.click()}><Upload size={15} />Import ZIP</button>
          <button className="btn-outline" onClick={exportZip}><Download size={15} />Export ZIP</button>
          <button className="btn-outline" onClick={() => setAiOpen(!aiOpen)}><Bot size={15} />AI assistant</button>
          <button className="btn-primary" onClick={run} disabled={running}>{running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}Run</button>
          <button className="btn-ghost h-9 w-9 px-0" onClick={deleteProject} title="Delete project" aria-label="Delete project"><Trash2 size={15} /></button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadProjects} />}

      {recovery && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
          <span>Unsaved changes were recovered from this browser for “{active.name}”.</span>
          <span className="flex gap-2">
            <button className="btn-ghost text-amber-200" onClick={() => { setContents(recovery); setDirty(new Set(Object.keys(recovery))); setRecovery(null); }}>Restore draft</button>
            <button className="btn-ghost text-amber-200" onClick={() => setRecovery(null)}>Discard</button>
          </span>
        </div>
      )}

      <div className="panel flex h-[calc(100vh-190px)] min-h-[520px] overflow-hidden">
        {sidebarOpen && (
          <aside className="flex w-56 shrink-0 flex-col border-r border-surface-line bg-surface-base">
            <div className="flex h-10 items-center border-b border-surface-line px-2 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
              {(["explorer", "search", "source", "tools"] as const).map((tab) => (
                <button key={tab} onClick={() => setLeftTab(tab)} className={cn("rounded px-2 py-1 capitalize", leftTab === tab ? "bg-surface-hover text-fg" : "hover:text-fg")}>
                  {tab === "source" ? "Git" : tab}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto py-2">
              {leftTab === "explorer" && (
                <>
                  <div className="mb-2 flex items-center justify-between px-3">
                    <span className="truncate text-xs font-semibold">{active.name}</span>
                    <span className="flex gap-0.5">
                      <button className="btn-ghost h-6 w-6 px-0" title="New file" onClick={() => setNameModal({ mode: "file", value: "", language: activeLanguage })}><FilePlus2 size={14} /></button>
                      <button className="btn-ghost h-6 w-6 px-0" title="New folder" onClick={() => setNameModal({ mode: "folder", value: "" })}><FolderPlus size={14} /></button>
                    </span>
                  </div>
                  <TreeView
                    nodes={buildTree(fileEntries.map(([path, content]) => ({
                      id: path,
                      path,
                      content,
                      language: fileLanguages[path] ?? languageFromFilename(path).id,
                    })))}
                    depth={0}
                    activePath={activePath}
                    languages={fileLanguages}
                    onOpen={openFile}
                    onDelete={deleteFile}
                  />
                  {fileEntries.length === 0 && <p className="px-3 py-4 text-xs text-fg-muted">No files. Create one with the + button.</p>}
                </>
              )}

              {leftTab === "search" && (
                <div className="px-3">
                  <input className="input mb-3" placeholder="Search files…" value={search} onChange={(event) => setSearch(event.target.value)} />
                  {searchResults.map(([path, content]) => {
                    const line = content.split("\n").find((item) => item.toLowerCase().includes(search.toLowerCase())) ?? "";
                    return (
                      <button key={path} onClick={() => { setActivePath(path); setOpenTabs((current) => [...new Set([...current, path])]); }} className="mb-2 block w-full rounded border border-surface-line p-2 text-left hover:bg-surface-hover">
                        <p className="truncate text-xs font-medium">{path}</p>
                        <p className="mt-1 truncate font-mono text-[10px] text-fg-subtle">{line.trim()}</p>
                      </button>
                    );
                  })}
                  {search && searchResults.length === 0 && <p className="text-xs text-fg-muted">No matches.</p>}
                </div>
              )}

              {leftTab === "source" && (
                <div className="px-3">
                  <p className="text-xs font-semibold">Working tree</p>
                  <p className="mt-1 text-[11px] text-fg-muted" title="Coding projects autosave to your account. Use repositories for commits and branches.">Autosaved here · use repositories for Git.</p>
                  <div className="mt-3 space-y-1">
                    {[...dirty].map((path) => (
                      <div key={path} className="flex items-center justify-between rounded bg-surface-raised px-2 py-1.5 text-[11px]">
                        <span className="truncate">{path}</span><span className="text-orange-400">M</span>
                      </div>
                    ))}
                    {dirty.size === 0 && <p className="text-xs text-fg-muted">No pending changes.</p>}
                  </div>
                  <button className="btn-outline mt-3 w-full" onClick={() => saveProject()} disabled={!dirty.size}>Save changes</button>
                </div>
              )}

              {leftTab === "tools" && (
                <div className="space-y-3 px-3 text-xs">
                  <div>
                    <p className="font-semibold" title="Click to set the active file's language mode">Languages</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {LANGUAGES.map((lang) => (
                        <button
                          key={lang.id}
                          onClick={() => changeLanguage(lang.id)}
                          disabled={!activePath}
                          className={cn("chip transition-colors hover:bg-brand-500/20", activeLanguage === lang.id && "border-brand-500/50 bg-brand-500/20 text-brand-400")}
                          title={`Set ${activePath || "the active file"} to ${lang.label}`}
                        >
                          {lang.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="divider pt-3">
                    <p className="font-semibold" title="Ctrl/Cmd+S save · Ctrl/Cmd+Enter run · Ctrl/Cmd+P go to file · Ctrl/Cmd+B toggle sidebar · Ctrl/Cmd+F find">Shortcuts</p>
                    <p className="mt-2 text-[10px] text-fg-muted">Ctrl+S save · Ctrl+Enter run · Ctrl+P file · Ctrl+B sidebar</p>
                  </div>
                  <button className="btn-outline w-full" onClick={() => setAiOpen(true)}><Bot size={14} />Open AI assistant</button>
                </div>
              )}
            </div>
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center overflow-x-auto border-b border-surface-line bg-surface-base">
            {openTabs.map((path) => (
              <div key={path} className={cn("group flex h-full items-center gap-2 border-r border-surface-line px-3 text-xs", activePath === path ? "bg-surface-panel text-fg" : "text-fg-muted")}>
                <button onClick={() => setActivePath(path)} className="flex items-center gap-2 whitespace-nowrap">
                  <FileCode2 size={13} />{path.split("/").pop()}
                  {dirty.has(path) && <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />}
                </button>
                <button onClick={() => closeTab(path)} className="text-fg-subtle opacity-60 hover:opacity-100" aria-label={`Close ${path}`}><X size={12} /></button>
              </div>
            ))}
            <button className="btn-ghost ml-2 h-7 w-7 px-0" onClick={() => setNameModal({ mode: "file", value: "", language: activeLanguage })} title="New file"><FilePlus2 size={14} /></button>
            <button className="btn-ghost h-7 w-7 px-0" onClick={() => { setQuickOpen(true); setQuickQuery(""); }} title="Go to file (Ctrl+P)"><Search size={13} /></button>
          </div>

          <div className="relative min-h-0 flex-1">
            {activePath && contents[activePath] !== undefined ? (
              <MonacoPane
                value={contents[activePath]}
                language={activeLanguage}
                onChange={(value) => updateCode(activePath, value)}
                onSelectionChange={(value) => setSelection(value.text)}
                onCursorChange={setCursor}
                onMarkersChange={setMarkers}
                minimap={minimap}
                wordWrap={wordWrap}
                fontSize={fontSize}
                onMount={(editor, monaco) => {
                  editorRef.current = editor;
                  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => shortcutActions.current.save());
                  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => shortcutActions.current.run());
                  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => { setQuickOpen(true); setQuickQuery(""); });
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-fg-muted">Select a file in the explorer to start editing.</div>
            )}
          </div>

          <div className="flex h-6 shrink-0 items-center gap-3 border-t border-surface-line bg-brand-600 px-3 text-[10px] text-white/90">
            <select
              aria-label="Language mode"
              className="max-w-40 cursor-pointer bg-transparent py-0 text-[10px] text-white outline-none"
              value={activeLanguage}
              onChange={(event) => changeLanguage(event.target.value)}
              disabled={!activePath}
            >
              {LANGUAGES.map((item) => <option key={item.id} value={item.id} className="bg-surface-base text-fg">{item.label}</option>)}
            </select>
            <span>Ln {cursor.line}, Col {cursor.column}</span>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
            <button className="hover:text-white" onClick={() => setWordWrap((current) => !current)}>Word wrap: {wordWrap ? "On" : "Off"}</button>
            <button className="hover:text-white" onClick={() => setMinimap((current) => !current)}>Minimap: {minimap ? "On" : "Off"}</button>
            <button className="hover:text-white" onClick={() => setFontSize((current) => Math.min(22, current + 1))} title="Increase font size">A+</button>
            <button className="hover:text-white" onClick={() => setFontSize((current) => Math.max(10, current - 1))} title="Decrease font size">A-</button>
            <button className="flex items-center gap-1 hover:text-white" onClick={formatDocument}><Settings2 size={11} />Format</button>
            <span className="ml-auto">{languageInfo.executable ? "Ctrl+Enter to run" : "Preview available"}</span>
          </div>

          <div className={cn("shrink-0 border-t border-surface-line bg-surface-base", bottomOpen ? "h-56" : "h-9")}>
            <div className="flex h-9 items-center justify-between px-3">
              <div className="flex gap-1">
                {(["terminal", "output", "problems", "tests", "preview"] as const).map((tab) => (
                  <button key={tab} onClick={() => { setBottomTab(tab); setBottomOpen(true); }} className={cn("rounded px-2 py-1 text-[11px] capitalize", bottomOpen && bottomTab === tab ? "bg-surface-hover text-fg" : "text-fg-muted hover:text-fg")}>{tab === "terminal" ? "Execution console" : tab}</button>
                ))}
              </div>
              <button className="text-fg-subtle" onClick={() => setBottomOpen(!bottomOpen)} aria-label="Toggle panel"><ChevronDown size={15} className={cn("transition-transform", !bottomOpen && "rotate-180")} /></button>
            </div>

            {bottomOpen && (
              <div className="flex h-[calc(100%-2.25rem)] gap-4 overflow-auto border-t border-surface-line px-4 py-3">
                <div className="w-64 shrink-0 space-y-2">
                  <label className="label">stdin</label>
                  <textarea className="input h-20 resize-none font-mono text-xs" value={stdin} onChange={(event) => setStdin(event.target.value)} placeholder="Input passed to your program" />
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-fg-muted">Timeout</label>
                    <input className="input w-20 py-1 text-xs" type="number" min={100} max={10000} step={100} value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} />
                    <span className="text-[11px] text-fg-subtle">ms</span>
                  </div>
                </div>

                <div className="min-w-0 flex-1 font-mono text-xs">
                  {bottomTab === "terminal" && (
                    <div>
                      <p className="mb-2 text-[10px] uppercase tracking-wider text-fg-subtle" title="Shell commands are not available; code runs in a sandbox or isolated execution service.">
                        {result?.sandbox === "local" ? "Local sandbox" : result?.sandbox === "judge0" || result?.sandbox === "piston" ? "Isolated execution" : "Execution console"} — no shell
                      </p>
                      {result ? (
                        <>
                          <p className={cn("mb-2 font-semibold", result.verdict === "OK" ? "text-emerald-400" : "text-rose-400")}>{result.verdict.replaceAll("_", " ")}</p>
                          <pre className="whitespace-pre-wrap text-fg">{result.stdout || "(no output)"}</pre>
                          {result.stderr && <pre className="mt-2 whitespace-pre-wrap text-rose-300">{result.stderr}</pre>}
                          {result.error && <pre className="mt-2 whitespace-pre-wrap text-amber-300">{result.error}</pre>}
                          <p className="mt-2 text-fg-subtle">Time: {result.timeMs ?? "—"} ms · Memory: {result.memoryKb ?? "—"} KB</p>
                        </>
                      ) : (
                        <p className="text-fg-subtle" title="Run the active file to see stdout, stderr and errors here.">Run the active file to see output.</p>
                      )}
                    </div>
                  )}
                  {bottomTab === "output" && <pre className="whitespace-pre-wrap text-fg-muted">{result?.stdout || "No output yet."}</pre>}
                  {bottomTab === "problems" && (
                    <div className="space-y-1">
                      {markers.map((marker, index) => (
                        <p key={index} className="whitespace-pre-wrap text-rose-300">
                          {marker.startLineNumber}:{marker.startColumn} — {marker.message}
                        </p>
                      ))}
                      {result?.error && <pre className="whitespace-pre-wrap text-amber-300">{result.error}</pre>}
                      {markers.length === 0 && !result?.error && <p className="text-fg-subtle">No diagnostics reported.</p>}
                    </div>
                  )}
                  {bottomTab === "tests" && <p className="text-fg-subtle">Open a practice problem to run test cases against your solution.</p>}
                  {bottomTab === "preview" && (
                    PREVIEW_LANGUAGES.has(activeLanguage) ? (
                      <iframe title="Preview" sandbox="allow-scripts" srcDoc={previewHtml} className="h-full w-full rounded border border-surface-line bg-white" />
                    ) : (
                      <p className="text-fg-subtle" title="Preview is available for HTML, CSS, XML, Markdown and data files. Choose one of those languages in the status bar.">Preview: HTML, CSS, XML, Markdown or data files · select in status bar.</p>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {aiOpen && (
          <div className="w-80 shrink-0 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:w-full">
            <AiPanel
              onClose={() => setAiOpen(false)}
              getContext={() => ({
                code: activeCode,
                selection,
                language: languageInfo.label,
                context: activePath ? `Active file: ${activePath}` : "",
              })}
              onInsertCode={(snippet) => {
                if (!activePath) return;
                setContents((current) => {
                  const existing = current[activePath] ?? "";
                  if (existing.includes(snippet)) return current;
                  return { ...current, [activePath]: `${existing}${existing.endsWith("\n") ? "" : "\n"}\n${snippet}\n` };
                });
                setDirty((current) => new Set(current).add(activePath));
              }}
            />
          </div>
        )}
      </div>

      <input ref={importRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) importZip(file); event.target.value = ""; }} />

      <Modal open={quickOpen} onClose={() => setQuickOpen(false)} title="Go to file" width="max-w-xl">
        <input
          className="input mb-3"
          autoFocus
          placeholder="Type a file name…"
          value={quickQuery}
          onChange={(event) => setQuickQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && quickOpenResults[0]) openFile({ id: quickOpenResults[0][0], path: quickOpenResults[0][0], content: quickOpenResults[0][1], language: activeLanguage }); }}
        />
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {quickOpenResults.map(([path]) => (
            <button key={path} onClick={() => openFile({ id: path, path, content: contents[path], language: fileLanguages[path] ?? languageFromFilename(path).id })} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-fg-muted hover:bg-surface-hover hover:text-fg">
              <FileCode2 size={13} /> {path}
            </button>
          ))}
          {quickOpenResults.length === 0 && <p className="text-xs text-fg-muted">No matching files.</p>}
        </div>
      </Modal>

      <Modal open={Boolean(nameModal)} onClose={() => setNameModal(null)} title={nameModal?.mode === "rename" ? "Rename file" : nameModal?.mode === "folder" ? "New folder" : "New file"}>
        <div className="space-y-4">
          <div>
            <label className="label">{nameModal?.mode === "folder" ? "Folder name" : "File path"}</label>
            <input className="input" autoFocus value={nameModal?.value ?? ""} onChange={(event) => setNameModal(nameModal ? { ...nameModal, value: event.target.value } : null)} placeholder={nameModal?.mode === "folder" ? "components" : "src/main"} onKeyDown={(event) => { if (event.key === "Enter") applyNameModal(); }} />
          </div>
          {nameModal?.mode === "file" && (
            <div>
              <label className="label">Language</label>
              <select className="input" value={nameModal.language ?? activeLanguage} onChange={(event) => setNameModal({ ...nameModal, language: event.target.value })}>
                {LANGUAGES.map((item) => <option key={item.id} value={item.id}>{item.label} ({item.extension})</option>)}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-outline" onClick={() => setNameModal(null)}>Cancel</button>
            <button className="btn-primary" onClick={applyNameModal}>Create</button>
          </div>
        </div>
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New coding project">
        <ProjectCreateForm value={newProject} onChange={setNewProject} onSubmit={createProject} />
      </Modal>
    </div>
  );
}

function ProjectCreateForm({
  value,
  onChange,
  onSubmit,
}: {
  value: { name: string; language: string };
  onChange: (value: { name: string; language: string }) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <label className="label">Project name</label>
        <input className="input" autoFocus value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} />
      </div>
      <div>
        <label className="label">Primary language</label>
        <select className="input" value={value.language} onChange={(event) => onChange({ ...value, language: event.target.value })}>
          {LANGUAGES.map((language) => <option key={language.id} value={language.id}>{language.label}</option>)}
        </select>
      </div>
      <button className="btn-primary w-full" onClick={onSubmit} disabled={!value.name.trim()}>Create project</button>
    </div>
  );
}
