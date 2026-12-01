import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function asTextList(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const parsed = parseJson<unknown>(trimmed, null);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  }
  return trimmed.split(",").map((item) => item.trim()).filter(Boolean);
}

export function safeHttpUrl(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw, "https://devsphere.local");
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return raw;
  } catch {
    return null;
  }
  return null;
}

export function stringify(value: unknown) {
  return JSON.stringify(value ?? null);
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function truncate(value: string, length = 140) {
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

export function formatDate(value: Date | string) {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function relativeTime(value: Date | string) {
  const diff = Date.now() - new Date(value).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

export type LanguageInfo = {
  id: string;
  label: string;
  extension: string;
  extensions: string[];
  monaco: string;
  judge0: number | null;
  piston: string | null;
  executable: boolean;
  kind: "code" | "markup" | "data" | "plain";
};

const language = (
  id: string,
  label: string,
  extension: string,
  monaco: string,
  judge0: number | null,
  piston: string | null,
  kind: LanguageInfo["kind"] = "code",
  extensions: string[] = [],
  executable = judge0 !== null || piston !== null,
): LanguageInfo => ({ id, label, extension, extensions, monaco, judge0, piston, executable, kind });

export const LANGUAGES: LanguageInfo[] = [
  language("javascript", "JavaScript", ".js", "javascript", 63, "javascript", "code", [".jsx", ".mjs", ".cjs"]),
  language("typescript", "TypeScript", ".ts", "typescript", 74, "typescript", "code", [".tsx"]),
  language("python", "Python", ".py", "python", 71, "python"),
  language("java", "Java", ".java", "java", 62, "java"),
  language("cpp", "C++", ".cpp", "cpp", 54, "c++", "code", [".cc", ".cxx", ".hpp", ".hxx"]),
  language("c", "C", ".c", "c", 49, "c", "code", [".h"]),
  language("csharp", "C#", ".cs", "csharp", 58, "csharp"),
  language("go", "Go", ".go", "go", 59, "go"),
  language("rust", "Rust", ".rs", "rust", 79, "rust"),
  language("php", "PHP", ".php", "php", 66, "php"),
  language("ruby", "Ruby", ".rb", "ruby", 75, "ruby"),
  language("kotlin", "Kotlin", ".kt", "kotlin", 78, "kotlin", "code", [".kts"]),
  language("swift", "Swift", ".swift", "swift", 77, "swift"),
  language("scala", "Scala", ".scala", "scala", 76, "scala"),
  language("dart", "Dart", ".dart", "dart", 80, "dart"),
  language("r", "R", ".r", "r", 73, "r"),
  language("lua", "Lua", ".lua", "lua", 16, "lua"),
  language("perl", "Perl", ".pl", "perl", 68, "perl", "code", [".pm"]),
  language("bash", "Shell", ".sh", "shell", 81, "bash", "code", [".bash"]),
  language("sql", "SQL", ".sql", "sql", 65, "sql"),
  language("html", "HTML", ".html", "html", null, null, "markup", [".htm"]),
  language("css", "CSS", ".css", "css", null, null, "markup"),
  language("scss", "SCSS", ".scss", "scss", null, null, "markup"),
  language("json", "JSON", ".json", "json", null, null, "data"),
  language("yaml", "YAML", ".yaml", "yaml", null, null, "data", [".yml"]),
  language("xml", "XML", ".xml", "xml", null, null, "markup"),
  language("markdown", "Markdown", ".md", "markdown", null, null, "plain", [".markdown"]),
  language("dockerfile", "Dockerfile", ".dockerfile", "dockerfile", null, null, "plain"),
  language("powershell", "PowerShell", ".ps1", "powershell", null, null),
  language("objectivec", "Objective-C", ".m", "objective-c", null, null, "code", [".mm"]),
  language("graphql", "GraphQL", ".graphql", "graphql", null, null, "data", [".gql"]),
  language("ini", "INI", ".ini", "ini", null, null, "data"),
  language("bat", "Batch", ".bat", "bat", null, null),
  language("plaintext", "Plain Text", ".txt", "plaintext", null, null, "plain", [".log"]),
];

export const EXECUTABLE_LANGUAGES = LANGUAGES.filter((item) => item.executable);

export function languageById(id: string): LanguageInfo {
  return LANGUAGES.find((item) => item.id === id) ?? LANGUAGES[LANGUAGES.length - 1];
}

export function languageFromFilename(name: string): LanguageInfo {
  const base = name.split(/[\\/]/).pop() ?? "";
  if (base.toLowerCase() === "dockerfile") return languageById("dockerfile");
  const dot = base.lastIndexOf(".");
  const extension = dot > 0 ? base.slice(dot).toLowerCase() : "";
  return LANGUAGES.find((item) => [item.extension, ...item.extensions].includes(extension))
    ?? languageById("plaintext");
}

export type EditorContext = { path: string; language: string; code: string; updatedAt: number };

const EDITOR_CONTEXT_KEY = "devsphere:active-file";

export function saveEditorContext(path: string, languageId: string, code: string) {
  if (typeof window === "undefined" || !path) return;
  try {
    const value: EditorContext = {
      path,
      language: languageById(languageId).label,
      code: code.slice(0, 12000),
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(EDITOR_CONTEXT_KEY, JSON.stringify(value));
  } catch {
    undefined;
  }
}

export function readEditorContext(): EditorContext | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(EDITOR_CONTEXT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<EditorContext>;
    if (!value.path || !value.language) return null;
    return {
      path: value.path,
      language: value.language,
      code: typeof value.code === "string" ? value.code : "",
      updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function monacoLanguageId(id: string): string {
  return languageById(id).monaco;
}

export function fileNameForLanguage(languageId: string, base = "main"): string {
  const info = languageById(languageId);
  return info.id === "dockerfile" ? "Dockerfile" : `${base}${info.extension}`;
}

export const STARTER_CODE: Record<string, string> = {
  javascript: `// INPUT holds the test case input. Use print(...) to write the answer.\nconst tokens = INPUT.trim().split(/\\s+/);\nprint(tokens[0] ?? "");\n`,
  typescript: `// INPUT holds the test case input. Use print(...) to write the answer.\nconst tokens: string[] = INPUT.trim().split(/\\s+/).filter(Boolean);\nprint(tokens[0] ?? "");\n`,
  python: `data = INPUT.split()\nprint(data[0] if data else "")\n`,
  java: `import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner in = new Scanner(System.in);\n    System.out.println(in.hasNext() ? in.next() : "");\n  }\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  string value; cin >> value;\n  cout << value << '\\n';\n  return 0;\n}\n`,
  c: `#include <stdio.h>\nint main(void) {\n  char value[256];\n  if (scanf("%255s", value) == 1) printf("%s\\n", value);\n  return 0;\n}\n`,
  csharp: `using System;\nclass MainClass {\n  static void Main() {\n    var input = Console.ReadLine()?.Split(new[] {' ', '\\t'}, StringSplitOptions.RemoveEmptyEntries);\n    Console.WriteLine(input != null && input.Length > 0 ? input[0] : "");\n  }\n}\n`,
  go: `package main\nimport ("bufio"; "fmt"; "os"; "strings")\nfunc main() {\n  scanner := bufio.NewScanner(os.Stdin)\n  if scanner.Scan() {\n    fields := strings.Fields(scanner.Text())\n    if len(fields) > 0 { fmt.Println(fields[0]) }\n  }\n}\n`,
  rust: `use std::io::{self, Read};\nfn main() {\n  let mut input = String::new();\n  io::stdin().read_to_string(&mut input).unwrap();\n  println!("{}", input.split_whitespace().next().unwrap_or(""));\n}\n`,
  php: `<?php\n$input = preg_split('/\\s+/', trim(stream_get_contents(STDIN)), -1, PREG_SPLIT_NO_EMPTY);\necho ($input[0] ?? '') . PHP_EOL;\n`,
  ruby: `value = STDIN.read.split.first\nputs value\n`,
  kotlin: `fun main() {\n  val value = readLine()?.trim()?.split(Regex("\\\\s+"))?.firstOrNull().orEmpty()\n  println(value)\n}\n`,
  swift: `let value = (readLine() ?? "").split(separator: " ").first.map(String.init) ?? ""\nprint(value)\n`,
  scala: `val value = scala.io.StdIn.readLine().split(" ").headOption.getOrElse("")\nprintln(value)\n`,
  dart: `import 'dart:io';\nvoid main() {\n  final value = (stdin.readLineSync() ?? '').split(' ').first;\n  print(value);\n}\n`,
  r: `input <- readLines("stdin", n = 1)\nvalue <- strsplit(input, "[[:space:]]+")[[1]][1]\ncat(value, "\\n")\n`,
  lua: `local value = io.read("*a"):match("%S+") or ""\nprint(value)\n`,
  perl: `my $line = <STDIN> // "";\nmy ($value) = split /\\s+/, $line;\nprint ($value // ""), "\\n";\n`,
  bash: `read -r line\nprintf '%s\\n' "\${line%% *}"\n`,
  sql: `-- Write your query here\nSELECT 1;\n`,
  html: `<!doctype html>\n<html><body><h1>Hello DevSphere</h1></body></html>\n`,
  css: `body { font-family: system-ui; }\n`,
  scss: `$primary: #7c9cff;\nbody { color: $primary; }\n`,
  json: `{\n  "name": "devsphere"\n}\n`,
  yaml: `name: devsphere\n`,
  xml: `<?xml version="1.0"?>\n<root>DevSphere</root>\n`,
  markdown: `# Hello DevSphere\n\nStart writing here.\n`,
  dockerfile: `FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nCMD ["node", "main.js"]\n`,
  powershell: `$value = Read-Host\nWrite-Output $value\n`,
  objectivec: `#import <Foundation/Foundation.h>\nint main(int argc, const char * argv[]) {\n  @autoreleasepool {\n    NSLog(@"Hello DevSphere");\n  }\n  return 0;\n}\n`,
  graphql: `query {\n  viewer {\n    name\n  }\n}\n`,
  ini: `[devsphere]\nname = DevSphere\n`,
  bat: `@echo off\necho Hello DevSphere\n`,
  plaintext: `Start writing here.\n`,
};

export function starterCodeFor(languageId: string): string {
  return STARTER_CODE[languageId] ?? `// ${languageById(languageId).label}\n`;
}

export const VERDICT_META: Record<string, { label: string; tone: string }> = {
  ACCEPTED: { label: "Accepted", tone: "green" },
  WRONG_ANSWER: { label: "Wrong Answer", tone: "red" },
  COMPILATION_ERROR: { label: "Compilation Error", tone: "orange" },
  RUNTIME_ERROR: { label: "Runtime Error", tone: "red" },
  TIME_LIMIT_EXCEEDED: { label: "Time Limit Exceeded", tone: "yellow" },
  MEMORY_LIMIT_EXCEEDED: { label: "Memory Limit Exceeded", tone: "yellow" },
  PENDING: { label: "Pending", tone: "gray" },
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
