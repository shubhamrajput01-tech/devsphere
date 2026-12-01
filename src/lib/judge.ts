import { languageById } from "./utils";

export type RemoteResult = {
  stdout: string;
  stderr: string;
  verdict: string;
  timeMs: number | null;
  memoryKb: number | null;
  error: string | null;
};

const JUDGE_STATUS: Record<number, string> = {
  1: "PENDING",
  2: "PENDING",
  3: "OK",
  4: "WRONG_ANSWER",
  5: "TIME_LIMIT_EXCEEDED",
  6: "COMPILATION_ERROR",
  7: "RUNTIME_ERROR",
  8: "MEMORY_LIMIT_EXCEEDED",
  9: "RUNTIME_ERROR",
  10: "RUNTIME_ERROR",
  11: "RUNTIME_ERROR",
  12: "RUNTIME_ERROR",
  13: "RUNTIME_ERROR",
  14: "RUNTIME_ERROR",
  15: "RUNTIME_ERROR",
};

const statusId = (submission: Record<string, unknown>) => {
  const raw = submission.status_id ?? (submission.status as { id?: number } | undefined)?.id ?? 1;
  return Number(raw);
};

const b64 = (value: string) => Buffer.from(value, "utf8").toString("base64");
const unb64 = (value: string | null) =>
  value ? Buffer.from(value, "base64").toString("utf8") : "";

export function remoteExecutorConfigured() {
  return Boolean(process.env.JUDGE0_URL || process.env.PISTON_URL);
}

const REMOTE_SHIM: Record<string, string> = {
  javascript: `const INPUT = require("fs").readFileSync(0, "utf8");\nconst print = (...a) => console.log(...a);\n`,
  typescript: `const INPUT = require("fs").readFileSync(0, "utf8");\nconst print = (...a) => console.log(...a);\n`,
  python: `import sys\nINPUT = sys.stdin.read()\n`,
};

export async function executeRemote(
  code: string,
  languageId: string,
  input: string,
  timeoutMs: number,
): Promise<RemoteResult> {
  const language = languageById(languageId);
  const prepared = `${REMOTE_SHIM[languageId] ?? ""}${code}`;
  if (process.env.JUDGE0_URL) return judge0(prepared, language.judge0, input, timeoutMs);
  if (process.env.PISTON_URL && language.piston) return piston(prepared, language.piston, input, timeoutMs);
  throw new Error(
    "No sandboxed execution service is configured. Set JUDGE0_URL or PISTON_URL for non-JavaScript languages.",
  );
}

async function judge0(
  code: string,
  languageId: number | null,
  input: string,
  timeoutMs: number,
): Promise<RemoteResult> {
  if (!languageId || !code.trim()) {
    throw new Error("This language is not supported by the configured executor.");
  }
  const base = process.env.JUDGE0_URL!.replace(/\/$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.JUDGE0_API_KEY) headers["X-Auth-Token"] = process.env.JUDGE0_API_KEY;

  const create = await fetch(`${base}/submissions?base64_encoded=true&wait=false`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      source_code: b64(code),
      language_id: languageId,
      stdin: b64(input),
      cpu_time_limit: Math.max(0.1, timeoutMs / 1000),
      wall_time_limit: Math.max(0.2, timeoutMs / 1000 + 0.5),
      memory_limit: 256,
    }),
  });
  if (!create.ok) throw new Error(`Executor returned ${create.status}.`);
  let submission = (await create.json()) as Record<string, unknown>;
  const token = String(submission.token ?? "");
  if (!token) throw new Error("Executor did not return a submission token.");

  for (let attempt = 0; attempt < 30; attempt++) {
    if (statusId(submission) > 2) break;
    await new Promise((resolve) => setTimeout(resolve, 350));
    const poll = await fetch(`${base}/submissions/${token}?base64_encoded=true`, { headers });
    if (!poll.ok) throw new Error(`Executor polling failed (${poll.status}).`);
    submission = (await poll.json()) as Record<string, unknown>;
  }

  const finalStatus = statusId(submission);
  return {
    stdout: unb64((submission.stdout as string | null) ?? null),
    stderr: unb64((submission.stderr as string | null) ?? null) || String(submission.message ?? ""),
    verdict: JUDGE_STATUS[finalStatus] ?? "RUNTIME_ERROR",
    timeMs: typeof submission.time === "string" ? Math.round(Number(submission.time) * 1000) : null,
    memoryKb: typeof submission.memory === "number" ? submission.memory : null,
    error:
      finalStatus === 6
        ? unb64((submission.compile_output as string | null) ?? null)
        : finalStatus === 7
          ? unb64((submission.stderr as string | null) ?? null) || String(submission.message ?? "")
          : null,
  };
}

async function piston(
  code: string,
  language: string,
  input: string,
  timeoutMs: number,
): Promise<RemoteResult> {
  const base = process.env.PISTON_URL!.replace(/\/$/, "");
  const response = await fetch(`${base}/api/v2/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language,
      version: "*",
      files: [{ name: `main.${language}`, content: code }],
      stdin: input,
      run: { timeout: timeoutMs / 1000, memoryLimit: 256 },
    }),
  });
  if (!response.ok) throw new Error(`Executor returned ${response.status}.`);
  const body = (await response.json()) as {
    compile?: { stderr?: string; code?: number };
    run?: { stdout?: string; stderr?: string; code?: number; signal?: string };
  };
  if (body.compile && body.compile.code !== 0) {
    return {
      stdout: "",
      stderr: body.compile.stderr ?? "",
      verdict: "COMPILATION_ERROR",
      timeMs: null,
      memoryKb: null,
      error: body.compile.stderr ?? "Compilation failed.",
    };
  }
  const run = body.run ?? {};
  const failed = (run.code ?? 0) !== 0 || Boolean(run.signal);
  return {
    stdout: run.stdout ?? "",
    stderr: run.stderr ?? "",
    verdict: /timeout|SIGKILL/i.test(run.signal ?? "")
      ? "TIME_LIMIT_EXCEEDED"
      : failed
        ? "RUNTIME_ERROR"
        : "OK",
    timeMs: null,
    memoryKb: null,
    error: failed ? run.stderr || `Exited with ${run.code ?? run.signal}` : null,
  };
}
