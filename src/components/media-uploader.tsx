"use client";

import { useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import NextImage from "next/image";
import { Check, FileText, Image as ImageIcon, LoaderCircle, Search, Trash2, UploadCloud, Video, X } from "lucide-react";
import { Avatar, Badge, EmptyState, Modal } from "@/components/ui";
import { remove, upload } from "@/lib/client-api";
import { cn, relativeTime } from "@/lib/utils";

export type MediaKind = "AVATAR" | "PHOTO" | "VIDEO" | "CERTIFICATE";

export type MediaAsset = {
  id: string;
  kind: MediaKind;
  title: string | null;
  url: string;
  mimeType: string;
  size: number;
  createdAt: string;
};

const CONFIG: Record<MediaKind, { label: string; accept: string; hint: string; tone: "blue" | "violet" | "green" | "orange"; max: number }> = {
  AVATAR: { label: "Profile picture", accept: "image/png,image/jpeg,image/webp,image/gif", hint: "PNG, JPG, WebP or GIF up to 8 MB.", tone: "blue", max: 8 * 1024 * 1024 },
  PHOTO: { label: "Photo", accept: "image/png,image/jpeg,image/webp,image/gif", hint: "PNG, JPG, WebP or GIF up to 12 MB.", tone: "violet", max: 12 * 1024 * 1024 },
  VIDEO: { label: "Video", accept: "video/mp4,video/webm,video/quicktime", hint: "MP4, WebM or MOV up to 150 MB.", tone: "orange", max: 150 * 1024 * 1024 },
  CERTIFICATE: { label: "Certificate", accept: "application/pdf,image/png,image/jpeg,image/webp", hint: "PDF, PNG, JPG or WebP up to 20 MB.", tone: "green", max: 20 * 1024 * 1024 },
};

const MIME_LABELS: Record<string, string> = {
  "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP", "image/gif": "GIF",
  "video/mp4": "MP4", "video/webm": "WebM", "video/quicktime": "MOV",
  "application/pdf": "PDF",
};

type QueueItem = { name: string; status: "uploading" | "done" | "error"; message?: string };

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function acceptedLabel(kind: MediaKind) {
  return CONFIG[kind].accept.split(",").map((type) => MIME_LABELS[type] ?? type).join(", ");
}

function isSupported(kind: MediaKind, file: File) {
  return CONFIG[kind].accept.split(",").includes(file.type);
}

function resolveKind(file: File, selected: MediaKind): MediaKind {
  if (file.type.startsWith("video/")) return "VIDEO";
  if (file.type === "application/pdf") return "CERTIFICATE";
  if (selected === "CERTIFICATE") return "CERTIFICATE";
  if (file.type.startsWith("image/")) return "PHOTO";
  return selected;
}

function titleFor(file: File, kind: MediaKind) {
  return file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || CONFIG[kind].label;
}

export function AvatarUploader({
  url,
  name,
  onUploaded,
  onRemoved,
}: {
  url: string | null;
  name: string;
  onUploaded: (url: string) => void;
  onRemoved: () => void | Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "AVATAR");
      form.append("title", file.name.replace(/\.[^.]+$/, ""));
      const asset = await upload<MediaAsset>("/api/uploads", form);
      onUploaded(asset.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload profile picture.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Avatar name={name} url={url} size={64} />
      <div>
        <input ref={inputRef} type="file" accept={CONFIG.AVATAR.accept} className="hidden" onChange={(event) => void handleChange(event)} />
        <div className="flex flex-wrap gap-2">
          <button className="btn-outline" onClick={() => inputRef.current?.click()} disabled={busy}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <UploadCloud size={14} />}
            {busy ? "Uploading…" : "Add profile picture"}
          </button>
          {url && <button className="btn-ghost" onClick={() => void onRemoved()} disabled={busy}>Remove</button>}
        </div>
        <p className="mt-1 text-[11px] text-fg-subtle">{CONFIG.AVATAR.hint}</p>
        {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
      </div>
    </div>
  );
}

export function MediaManager({
  kinds,
  assets,
  onChange,
}: {
  kinds: MediaKind[];
  assets: MediaAsset[];
  onChange: (assets: MediaAsset[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedKind, setSelectedKind] = useState<MediaKind>(kinds[0] ?? "PHOTO");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeKind = kinds.includes(selectedKind) ? selectedKind : kinds[0] ?? "PHOTO";
  const busy = queue.some((item) => item.status === "uploading");

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setQueue(list.map((file) => ({ name: file.name, status: "uploading" })));
    setError("");
    setNotice("");
    const uploaded: MediaAsset[] = [];
    const failures: string[] = [];
    for (let index = 0; index < list.length; index += 1) {
      const file = list[index];
      const kind = resolveKind(file, activeKind);
      try {
        if (!isSupported(kind, file)) {
          throw new Error(`${file.name} is not supported. Use ${acceptedLabel(kind)} for ${CONFIG[kind].label.toLowerCase()} uploads.`);
        }
        if (file.size > CONFIG[kind].max) {
          throw new Error(`${file.name} is too large. ${CONFIG[kind].label} uploads are limited to ${formatBytes(CONFIG[kind].max)}.`);
        }
        const form = new FormData();
        form.append("file", file);
        form.append("kind", kind);
        form.append("title", titleFor(file, kind));
        const asset = await upload<MediaAsset>("/api/uploads", form);
        uploaded.push(asset);
        setQueue((current) => current.map((item, position) => position === index ? { ...item, status: "done" } : item));
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed.";
        failures.push(`${file.name}: ${message}`);
        setQueue((current) => current.map((item, position) => position === index ? { ...item, status: "error", message } : item));
      }
    }
    if (uploaded.length) {
      onChange([...uploaded, ...assets]);
      setNotice(`${uploaded.length} file${uploaded.length === 1 ? "" : "s"} added to your portfolio.`);
    }
    if (failures.length) setError(failures.join(" · "));
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleDelete(asset: MediaAsset) {
    try {
      await remove(`/api/uploads/${asset.id}`);
      onChange(assets.filter((item) => item.id !== asset.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove upload.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-surface-line bg-surface-base/30 p-3">
        <p className="text-xs font-semibold">Accepted portfolio files</p>
        <div className="mt-2 grid gap-1.5 text-[11px] text-fg-subtle sm:grid-cols-3">
          <p><span className="font-medium text-fg-muted">Photos:</span> {CONFIG.PHOTO.hint}</p>
          <p><span className="font-medium text-fg-muted">Videos:</span> {CONFIG.VIDEO.hint}</p>
          <p><span className="font-medium text-fg-muted">Certificates:</span> {CONFIG.CERTIFICATE.hint}</p>
        </div>
        <p className="mt-2 text-[11px] text-fg-subtle">PDFs are saved as certificates automatically. Other file types are rejected.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {kinds.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setSelectedKind(kind)}
            className={cn(
              "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
              activeKind === kind ? "border-brand-500/50 bg-brand-500/15 text-brand-300" : "border-surface-line text-fg-muted hover:bg-surface-hover",
            )}
          >
            <MediaKindIcon kind={kind} />{CONFIG[kind].label}
          </button>
        ))}
      </div>
      <div
        role="button"
        tabIndex={0}
        className={cn(
          "rounded-2xl border-2 border-dashed p-5 text-center outline-none transition",
          dragging ? "border-brand-400 bg-brand-500/10" : "border-surface-line bg-surface-base/40 hover:border-brand-500/40",
          busy && "pointer-events-none opacity-70",
        )}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); void uploadFiles(event.dataTransfer.files); }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          accept={CONFIG[activeKind].accept}
          onChange={(event) => void uploadFiles(event.target.files ?? [])}
        />
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400">
          {busy ? <LoaderCircle size={20} className="animate-spin" /> : <UploadCloud size={20} />}
        </div>
        <p className="mt-3 text-sm font-semibold">{busy ? "Uploading files…" : "Drop files here or click to browse"}</p>
        <p className="mt-1 text-[11px] text-fg-subtle">{CONFIG[activeKind].hint} Multiple files are supported.</p>
        <button type="button" className="btn-primary mt-3" onClick={(event) => { event.stopPropagation(); inputRef.current?.click(); }} disabled={busy}>Choose files</button>
      </div>
      {queue.length > 0 && (
        <div className="space-y-1">
          {queue.map((item, index) => (
            <div key={`${item.name}-${index}`} className="flex items-center gap-2 rounded-lg border border-surface-line bg-surface-base/40 px-3 py-2 text-xs">
              {item.status === "uploading" && <LoaderCircle size={13} className="animate-spin text-brand-400" />}
              {item.status === "done" && <Check size={13} className="text-emerald-400" />}
              {item.status === "error" && <X size={13} className="text-rose-400" />}
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className={cn("text-[10px]", item.status === "error" ? "text-rose-400" : item.status === "done" ? "text-emerald-400" : "text-fg-subtle")}>
                {item.message ?? item.status}
              </span>
            </div>
          ))}
        </div>
      )}
      {notice && <p className="text-xs text-emerald-400">{notice}</p>}
      {error && <p className="text-xs text-rose-400">{error}</p>}
      <MediaGallery assets={assets} onDelete={(asset) => void handleDelete(asset)} />
    </div>
  );
}

export function MediaGallery({ assets, onDelete }: { assets: MediaAsset[]; onDelete?: (asset: MediaAsset) => void }) {
  const visible = assets.filter((asset) => asset.kind !== "AVATAR");
  const [filter, setFilter] = useState<"ALL" | MediaKind>("ALL");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<MediaAsset | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const kinds = Array.from(new Set(visible.map((asset) => asset.kind)));
  const filtered = visible.filter((asset) => (
    (filter === "ALL" || asset.kind === filter)
    && (!query.trim() || (asset.title ?? "").toLowerCase().includes(query.trim().toLowerCase()))
  ));

  if (visible.length === 0) {
    return <EmptyState icon={<ImageIcon size={24} />} title="Nothing shared yet" description="Upload photos, videos or certificates to build your portfolio." />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setFilter("ALL")} className={cn("rounded-lg border px-2.5 py-1 text-[11px] font-semibold", filter === "ALL" ? "border-brand-500/50 bg-brand-500/15 text-brand-300" : "border-surface-line text-fg-muted")}>All ({visible.length})</button>
        {kinds.map((kind) => (
          <button key={kind} type="button" onClick={() => setFilter(kind)} className={cn("flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold", filter === kind ? "border-brand-500/50 bg-brand-500/15 text-brand-300" : "border-surface-line text-fg-muted")}>
            <MediaKindIcon kind={kind} />{CONFIG[kind].label} ({visible.filter((asset) => asset.kind === kind).length})
          </button>
        ))}
        <label className="ml-auto flex min-w-44 items-center gap-2 rounded-lg border border-surface-line bg-surface-base/60 px-2.5 py-1">
          <Search size={12} className="text-fg-subtle" />
          <input className="w-full bg-transparent text-[11px] outline-none" placeholder="Search uploads" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon={<Search size={24} />} title="No matching uploads" description="Try another search or choose a different category." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((asset) => (
            <article key={asset.id} className="group rounded-xl border border-surface-line bg-surface-base/40 p-2.5 transition hover:border-brand-500/40">
              <div className="relative aspect-video overflow-hidden rounded-lg border border-surface-line bg-surface-base">
                {asset.kind === "VIDEO" ? (
                  <video className="h-full w-full object-cover" src={asset.url} controls preload="metadata" />
                ) : (
                  <button type="button" className="relative block h-full w-full" onClick={() => setPreview(asset)} aria-label={`Preview ${asset.title ?? CONFIG[asset.kind].label}`}>
                    {asset.mimeType.startsWith("image/") ? (
                      <NextImage fill className="object-cover transition group-hover:scale-105" src={asset.url} alt={asset.title ?? CONFIG[asset.kind].label} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-fg-subtle">
                        <FileText size={26} />
                        <span className="text-[11px]">Click to preview</span>
                      </div>
                    )}
                  </button>
                )}
              </div>
              <div className="mt-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{asset.title ?? CONFIG[asset.kind].label}</p>
                  <p className="mt-0.5 text-[10px] text-fg-subtle">{formatBytes(asset.size)} · {relativeTime(asset.createdAt)}</p>
                </div>
                <Badge tone={CONFIG[asset.kind].tone}>{asset.kind.toLowerCase()}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button className="btn-ghost flex-1 justify-center px-2 py-1 text-[10px]" onClick={() => setPreview(asset)}>Preview</button>
                <a className="btn-ghost flex-1 justify-center px-2 py-1 text-[10px]" href={asset.url} target="_blank" rel="noreferrer">Open</a>
                {onDelete && (confirming === asset.id ? (
                  <span className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] text-rose-400">
                    Remove?
                    <button className="px-1 font-semibold" onClick={() => { setConfirming(null); onDelete(asset); }}>Yes</button>
                    <button className="px-1" onClick={() => setConfirming(null)}>No</button>
                  </span>
                ) : (
                  <button className="btn-ghost px-2 py-1 text-[10px] text-rose-400" onClick={() => setConfirming(asset.id)}><Trash2 size={12} />Remove</button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.title ?? "Preview"} width="max-w-4xl">
        {preview && (
          <div className="space-y-4">
            {preview.kind === "VIDEO" ? (
              <video className="max-h-[65vh] w-full rounded-lg" src={preview.url} controls autoPlay />
            ) : preview.mimeType.startsWith("image/") ? (
              <NextImage src={preview.url} alt={preview.title ?? CONFIG[preview.kind].label} width={1200} height={800} className="mx-auto max-h-[65vh] w-auto rounded-lg object-contain" />
            ) : (
              <iframe className="h-[65vh] w-full rounded-lg border border-surface-line" src={preview.url} title={preview.title ?? "Certificate preview"} />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
              <span>{formatBytes(preview.size)} · {relativeTime(preview.createdAt)}</span>
              <a className="btn-outline" href={preview.url} target="_blank" rel="noreferrer">Open in new tab</a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function MediaKindIcon({ kind }: { kind: MediaKind }) {
  if (kind === "VIDEO") return <Video size={14} />;
  if (kind === "CERTIFICATE") return <FileText size={14} />;
  return <ImageIcon size={14} />;
}
