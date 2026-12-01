import vm from "node:vm";

export type ExecutionResult = {
  stdout: string;
  stderr: string;
  verdict: "OK" | "COMPILATION_ERROR" | "RUNTIME_ERROR" | "TIME_LIMIT_EXCEEDED";
  timeMs: number;
  error: string | null;
};

function format(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Local development executor for JavaScript only.
 * The context disables code generation and has no access to process, require,
 * network or filesystem. Production deployments should set JUDGE0_URL/PISTON_URL
 * so untrusted code runs in a separate isolated container.
 */
export function executeJavaScript(
  code: string,
  input: string,
  timeoutMs = 3000,
): ExecutionResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const lines = input.split(/\r?\n/);
  let lineIndex = 0;
  const started = Date.now();

  const sandbox: Record<string, unknown> = {
    console: {
      log: (...args: unknown[]) => stdout.push(args.map(format).join(" ")),
      info: (...args: unknown[]) => stdout.push(args.map(format).join(" ")),
      warn: (...args: unknown[]) => stderr.push(args.map(format).join(" ")),
      error: (...args: unknown[]) => stderr.push(args.map(format).join(" ")),
    },
    print: (...args: unknown[]) => stdout.push(args.map(format).join(" ")),
    INPUT: input,
    readLine: () => (lineIndex < lines.length ? lines[lineIndex++] : ""),
    readLines: () => [...lines],
    Math,
    JSON,
    Date,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Map,
    Set,
    WeakMap,
    WeakSet,
    RegExp,
    Promise,
    BigInt,
    Symbol,
    Error,
    TypeError,
    RangeError,
    Intl,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
  };

  let context: vm.Context;
  try {
    context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
      name: "devsphere-sandbox",
    });
  } catch (error) {
    return {
      stdout: "",
      stderr: "",
      verdict: "RUNTIME_ERROR",
      timeMs: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  try {
    vm.runInContext(code, context, { timeout: timeoutMs, displayErrors: true });
    return {
      stdout: stdout.join("\n"),
      stderr: stderr.join("\n"),
      verdict: "OK",
      timeMs: Date.now() - started,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const timedOut = /timed out|timeout/i.test(message);
    const compilation = error instanceof SyntaxError;
    return {
      stdout: stdout.join("\n"),
      stderr: stderr.join("\n"),
      verdict: timedOut
        ? "TIME_LIMIT_EXCEEDED"
        : compilation
          ? "COMPILATION_ERROR"
          : "RUNTIME_ERROR",
      timeMs: Date.now() - started,
      error: message,
    };
  }
}
