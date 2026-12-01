import { executeRemote, remoteExecutorConfigured, type RemoteResult } from "./judge";
import { executeJavaScript } from "./sandbox";
import { languageById } from "./utils";

export type RunResult = RemoteResult;

export async function runCode(
  code: string,
  languageId: string,
  input: string,
  timeoutMs: number,
): Promise<RunResult> {
  const language = languageById(languageId);

  if (!language.executable) {
    return {
      stdout: "",
      stderr: "",
      verdict: "OK",
      timeMs: 0,
      memoryKb: null,
      error: null,
    };
  }

  if (languageId === "javascript" && !remoteExecutorConfigured()) {
    const result = executeJavaScript(code, input, timeoutMs);
    return {
      stdout: result.stdout,
      stderr: result.stderr,
      verdict: result.verdict,
      timeMs: result.timeMs,
      memoryKb: null,
      error: result.error,
    };
  }

  return executeRemote(code, languageId, input, timeoutMs);
}
