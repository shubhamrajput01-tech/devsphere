import { createHash } from "node:crypto";

export type SnapshotFile = { path: string; content: string };

export function makeSha(seed: string) {
  return createHash("sha1")
    .update(seed + Date.now() + Math.random())
    .digest("hex")
    .slice(0, 40);
}

export function blobHash(content: string) {
  return createHash("sha1").update(content).digest("hex");
}

export function createSnapshot(files: SnapshotFile[]) {
  return JSON.stringify(
    [...files]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((file) => ({ path: file.path, content: file.content, hash: blobHash(file.content) })),
  );
}

export function readSnapshot(snapshot: string): SnapshotFile[] {
  try {
    const parsed = JSON.parse(snapshot) as SnapshotFile[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type DiffLine = { type: "add" | "del" | "same"; text: string };

export function diffText(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > 160000) {
    return [
      ...a.map((text) => ({ type: "del" as const, text })),
      ...b.map((text) => ({ type: "add" as const, text })),
    ];
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      result.push({ type: "same", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: "del", text: a[i++] });
    } else {
      result.push({ type: "add", text: b[j++] });
    }
  }
  while (i < a.length) result.push({ type: "del", text: a[i++] });
  while (j < b.length) result.push({ type: "add", text: b[j++] });
  return result;
}

export type FileDiff = { path: string; status: "added" | "removed" | "modified"; lines: DiffLine[] };

export function diffSnapshots(beforeSnapshot: string, afterSnapshot: string): FileDiff[] {
  const before = new Map(readSnapshot(beforeSnapshot).map((f) => [f.path, f.content]));
  const after = new Map(readSnapshot(afterSnapshot).map((f) => [f.path, f.content]));
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  const diffs: FileDiff[] = [];
  for (const path of paths) {
    const oldContent = before.get(path);
    const newContent = after.get(path);
    if (oldContent === undefined) {
      diffs.push({ path, status: "added", lines: (newContent ?? "").split("\n").map((text) => ({ type: "add", text })) });
    } else if (newContent === undefined) {
      diffs.push({ path, status: "removed", lines: oldContent.split("\n").map((text) => ({ type: "del", text })) });
    } else if (oldContent !== newContent) {
      diffs.push({ path, status: "modified", lines: diffText(oldContent, newContent) });
    }
  }
  return diffs;
}

export function statsFromDiff(diffs: FileDiff[]) {
  return diffs.reduce(
    (acc, file) => {
      for (const line of file.lines) {
        if (line.type === "add") acc.added++;
        if (line.type === "del") acc.removed++;
      }
      return acc;
    },
    { added: 0, removed: 0 },
  );
}
