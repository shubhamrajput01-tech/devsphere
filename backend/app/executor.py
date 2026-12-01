from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parents[2]
TYPESCRIPT_MODULE = ROOT / "node_modules" / "typescript" / "lib" / "typescript.js"

LANGUAGES: dict[str, dict[str, Any]] = {
    "javascript": {"label": "JavaScript", "extension": ".js", "filename": "main.js", "judge0": 63, "piston": "javascript", "local": True, "kind": "code"},
    "typescript": {"label": "TypeScript", "extension": ".ts", "filename": "main.ts", "judge0": 74, "piston": "typescript", "local": True, "kind": "code"},
    "python": {"label": "Python", "extension": ".py", "filename": "main.py", "judge0": 71, "piston": "python", "local": True, "kind": "code"},
    "java": {"label": "Java", "extension": ".java", "filename": "Main.java", "judge0": 62, "piston": "java", "local": False, "kind": "code"},
    "cpp": {"label": "C++", "extension": ".cpp", "filename": "main.cpp", "judge0": 54, "piston": "c++", "local": True, "kind": "code"},
    "c": {"label": "C", "extension": ".c", "filename": "main.c", "judge0": 49, "piston": "c", "local": True, "kind": "code"},
    "csharp": {"label": "C#", "extension": ".cs", "filename": "Main.cs", "judge0": 58, "piston": "csharp", "local": False, "kind": "code"},
    "go": {"label": "Go", "extension": ".go", "filename": "main.go", "judge0": 59, "piston": "go", "local": False, "kind": "code"},
    "rust": {"label": "Rust", "extension": ".rs", "filename": "main.rs", "judge0": 79, "piston": "rust", "local": False, "kind": "code"},
    "php": {"label": "PHP", "extension": ".php", "filename": "main.php", "judge0": 66, "piston": "php", "local": False, "kind": "code"},
    "ruby": {"label": "Ruby", "extension": ".rb", "filename": "main.rb", "judge0": 75, "piston": "ruby", "local": False, "kind": "code"},
    "kotlin": {"label": "Kotlin", "extension": ".kt", "filename": "Main.kt", "judge0": 78, "piston": "kotlin", "local": False, "kind": "code"},
    "swift": {"label": "Swift", "extension": ".swift", "filename": "main.swift", "judge0": 77, "piston": "swift", "local": False, "kind": "code"},
    "scala": {"label": "Scala", "extension": ".scala", "filename": "Main.scala", "judge0": 76, "piston": "scala", "local": False, "kind": "code"},
    "dart": {"label": "Dart", "extension": ".dart", "filename": "main.dart", "judge0": 80, "piston": "dart", "local": False, "kind": "code"},
    "r": {"label": "R", "extension": ".r", "filename": "main.r", "judge0": 73, "piston": "r", "local": False, "kind": "code"},
    "lua": {"label": "Lua", "extension": ".lua", "filename": "main.lua", "judge0": 16, "piston": "lua", "local": False, "kind": "code"},
    "perl": {"label": "Perl", "extension": ".pl", "filename": "main.pl", "judge0": 68, "piston": "perl", "local": False, "kind": "code"},
    "bash": {"label": "Shell", "extension": ".sh", "filename": "main.sh", "judge0": 81, "piston": "bash", "local": False, "kind": "code"},
    "sql": {"label": "SQL", "extension": ".sql", "filename": "main.sql", "judge0": 65, "piston": "sql", "local": False, "kind": "code"},
    "html": {"label": "HTML", "extension": ".html", "filename": "index.html", "judge0": None, "piston": None, "local": False, "kind": "markup"},
    "css": {"label": "CSS", "extension": ".css", "filename": "styles.css", "judge0": None, "piston": None, "local": False, "kind": "markup"},
    "scss": {"label": "SCSS", "extension": ".scss", "filename": "styles.scss", "judge0": None, "piston": None, "local": False, "kind": "markup"},
    "json": {"label": "JSON", "extension": ".json", "filename": "data.json", "judge0": None, "piston": None, "local": False, "kind": "data"},
    "yaml": {"label": "YAML", "extension": ".yaml", "filename": "config.yaml", "judge0": None, "piston": None, "local": False, "kind": "data"},
    "xml": {"label": "XML", "extension": ".xml", "filename": "document.xml", "judge0": None, "piston": None, "local": False, "kind": "markup"},
    "markdown": {"label": "Markdown", "extension": ".md", "filename": "README.md", "judge0": None, "piston": None, "local": False, "kind": "plain"},
    "dockerfile": {"label": "Dockerfile", "extension": ".dockerfile", "filename": "Dockerfile", "judge0": None, "piston": None, "local": False, "kind": "plain"},
    "powershell": {"label": "PowerShell", "extension": ".ps1", "filename": "main.ps1", "judge0": None, "piston": None, "local": False, "kind": "plain"},
    "objectivec": {"label": "Objective-C", "extension": ".m", "filename": "main.m", "judge0": None, "piston": None, "local": False, "kind": "code"},
    "graphql": {"label": "GraphQL", "extension": ".graphql", "filename": "query.graphql", "judge0": None, "piston": None, "local": False, "kind": "data"},
    "ini": {"label": "INI", "extension": ".ini", "filename": "config.ini", "judge0": None, "piston": None, "local": False, "kind": "data"},
    "bat": {"label": "Batch", "extension": ".bat", "filename": "main.bat", "judge0": None, "piston": None, "local": False, "kind": "plain"},
    "plaintext": {"label": "Plain Text", "extension": ".txt", "filename": "notes.txt", "judge0": None, "piston": None, "local": False, "kind": "plain"},
}

JUDGE_STATUS = {
    1: "PENDING", 2: "PENDING", 3: "OK", 4: "WRONG_ANSWER",
    5: "TIME_LIMIT_EXCEEDED", 6: "COMPILATION_ERROR", 7: "RUNTIME_ERROR",
    8: "MEMORY_LIMIT_EXCEEDED", 9: "RUNTIME_ERROR", 10: "RUNTIME_ERROR",
    11: "RUNTIME_ERROR", 12: "RUNTIME_ERROR", 13: "RUNTIME_ERROR",
    14: "RUNTIME_ERROR", 15: "RUNTIME_ERROR",
}

JS_HARNESS = """
const fs = require("fs");
const INPUT = fs.readFileSync(0, "utf8");
const print = (...args) => console.log(...args);
try {
  new Function("INPUT", "print", %s)(INPUT, print);
} catch (error) {
  console.error(error && error.stack ? error.stack : String(error));
  process.exit(1);
}
"""

TS_HARNESS = """
const fs = require("fs");
const ts = require(%s);
const INPUT = fs.readFileSync(0, "utf8");
const print = (...args) => console.log(...args);
try {
  const output = ts.transpileModule(%s, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: false,
  }).outputText;
  new Function("INPUT", "print", output)(INPUT, print);
} catch (error) {
  console.error(error && error.stack ? error.stack : String(error));
  process.exit(1);
}
"""

PYTHON_HARNESS = """
import sys
INPUT = sys.stdin.read()
try:
    exec(compile(%s, "solution.py", "exec"), {"INPUT": INPUT, "__name__": "__main__"})
except BaseException:
    import traceback
    traceback.print_exc()
    sys.exit(1)
"""

REMOTE_SHIM = {
    "javascript": 'const INPUT = require("fs").readFileSync(0, "utf8");\nconst print = (...a) => console.log(...a);\n',
    "typescript": 'const INPUT = require("fs").readFileSync(0, "utf8");\nconst print = (...a) => console.log(...a);\n',
    "python": "import sys\nINPUT = sys.stdin.read()\n",
}


def make_result(
    stdout: str = "",
    stderr: str = "",
    verdict: str = "OK",
    time_ms: int | None = None,
    memory_kb: Any = None,
    error: str | None = None,
    sandbox: str = "isolated-service",
    **extra: Any,
) -> dict[str, Any]:
    return {
        "stdout": stdout,
        "stderr": stderr,
        "verdict": verdict,
        "timeMs": time_ms,
        "memoryKb": memory_kb,
        "error": error,
        "sandbox": sandbox,
        **extra,
    }


def remote_configured() -> bool:
    return bool(os.getenv("JUDGE0_URL") or os.getenv("PISTON_URL"))


def language_info(language_id: str) -> dict[str, Any]:
    return LANGUAGES.get(language_id) or LANGUAGES["plaintext"]


def b64(value: str) -> str:
    return base64.b64encode(value.encode("utf-8")).decode("ascii")


def unb64(value: Any) -> str:
    if not value:
        return ""
    try:
        return base64.b64decode(str(value)).decode("utf-8", errors="replace")
    except Exception:
        return str(value)


def local_command(code: str, language: str, temp_dir: Path) -> tuple[list[str] | None, dict[str, Any] | None]:
    if language == "javascript":
        path = temp_dir / "harness.js"
        path.write_text(JS_HARNESS % json.dumps(code), encoding="utf-8")
        return [shutil.which("node") or "node", str(path)], None

    if language == "typescript":
        if not TYPESCRIPT_MODULE.exists():
            return None, make_result(
                stderr="TypeScript runtime is not available.",
                verdict="RUNTIME_ERROR",
                error="TypeScript runtime is not available.",
                sandbox="local",
                localUnavailable=True,
            )
        module_path = str(TYPESCRIPT_MODULE).replace("\\", "/")
        path = temp_dir / "harness.js"
        path.write_text(TS_HARNESS % (json.dumps(module_path), json.dumps(code)), encoding="utf-8")
        return [shutil.which("node") or "node", str(path)], None

    if language == "python":
        path = temp_dir / "harness.py"
        path.write_text(PYTHON_HARNESS % json.dumps(code), encoding="utf-8")
        return [sys.executable, str(path)], None

    if language in {"c", "cpp"}:
        compiler = "gcc" if language == "c" else "g++"
        compiler_path = shutil.which(compiler)
        if not compiler_path:
            return None, make_result(
                stderr=f"{compiler} is not installed on this machine.",
                verdict="RUNTIME_ERROR",
                error=f"{compiler} is not installed on this machine. Configure JUDGE0_URL or PISTON_URL to run this language.",
                sandbox="local",
                localUnavailable=True,
            )
        source = temp_dir / ("main.c" if language == "c" else "main.cpp")
        executable = temp_dir / ("main.exe" if os.name == "nt" else "main")
        source.write_text(code, encoding="utf-8")
        standard = "-std=c11" if language == "c" else "-std=c++17"
        try:
            compiled = subprocess.run(
                [compiler_path, standard, str(source), "-o", str(executable), "-O2"],
                capture_output=True,
                text=True,
                timeout=20,
                cwd=str(temp_dir),
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            return None, make_result(
                stderr=str(exc),
                verdict="COMPILATION_ERROR",
                error=str(exc),
                sandbox="local",
            )
        if compiled.returncode != 0:
            message = compiled.stderr or compiled.stdout or "Compilation failed."
            return None, make_result(
                stdout=compiled.stdout,
                stderr=message,
                verdict="COMPILATION_ERROR",
                error=message,
                sandbox="local",
            )
        return [str(executable)], None

    return None, make_result(
        stderr="Local execution is not available for this language.",
        verdict="RUNTIME_ERROR",
        error="Local execution is not available for this language.",
        sandbox="local",
        localUnavailable=True,
    )


def run_local(code: str, language: str, input_text: str, timeout_ms: int) -> dict[str, Any]:
    temp_dir = Path(tempfile.mkdtemp(prefix="devsphere-run-"))
    try:
        command, failure = local_command(code, language, temp_dir)
        if failure is not None:
            return failure
        if command is None:
            return make_result(stderr="Unsupported language.", verdict="RUNTIME_ERROR", sandbox="local")

        started = time.perf_counter()
        try:
            completed = subprocess.run(
                command,
                input=input_text,
                text=True,
                capture_output=True,
                timeout=max(0.2, timeout_ms / 1000),
                cwd=str(temp_dir),
                env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
            )
            elapsed = int((time.perf_counter() - started) * 1000)
            failed = completed.returncode != 0
            stderr = completed.stderr
            if "timed out" in stderr.lower() or "TimeoutExpired" in stderr:
                verdict = "TIME_LIMIT_EXCEEDED"
            else:
                verdict = "RUNTIME_ERROR" if failed else "OK"
            return make_result(
                stdout=completed.stdout,
                stderr=stderr,
                verdict=verdict,
                time_ms=elapsed,
                error=stderr if failed else None,
                sandbox="local",
            )
        except subprocess.TimeoutExpired:
            return make_result(
                stderr="Execution exceeded the time limit.",
                verdict="TIME_LIMIT_EXCEEDED",
                time_ms=timeout_ms,
                error="Time limit exceeded",
                sandbox="local",
            )
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def run_remote(code: str, language: str, input_text: str, timeout_ms: int) -> dict[str, Any]:
    info = language_info(language)
    prepared = REMOTE_SHIM.get(language, "") + code
    if os.getenv("JUDGE0_URL") and info.get("judge0"):
        return run_judge0(prepared, info, input_text, timeout_ms)
    if os.getenv("PISTON_URL") and info.get("piston"):
        return run_piston(prepared, info, input_text, timeout_ms)
    return make_result(
        stderr=f"{info['label']} needs a configured execution service.",
        verdict="COMPILATION_ERROR",
        error="Set JUDGE0_URL or PISTON_URL in .env to run this language.",
    )


def run_judge0(code: str, info: dict[str, Any], input_text: str, timeout_ms: int) -> dict[str, Any]:
    language_id = info.get("judge0")
    if not language_id or not code.strip():
        return make_result(stderr="Unsupported language.", verdict="COMPILATION_ERROR", error="Unsupported language")

    base = os.environ["JUDGE0_URL"].rstrip("/")
    headers = {"Content-Type": "application/json"}
    if os.getenv("JUDGE0_API_KEY"):
        headers["X-Auth-Token"] = os.environ["JUDGE0_API_KEY"]
    with httpx.Client(timeout=20) as client:
        created = client.post(f"{base}/submissions?base64_encoded=true&wait=false", headers=headers, json={
            "source_code": b64(code), "language_id": language_id, "stdin": b64(input_text),
            "cpu_time_limit": max(0.1, timeout_ms / 1000),
            "wall_time_limit": max(0.2, timeout_ms / 1000 + 0.5),
            "memory_limit": 256,
        })
        if not created.is_success:
            return make_result(
                stderr=f"Executor returned {created.status_code}.",
                verdict="RUNTIME_ERROR",
            )
        data = created.json()
        token = str(data.get("token", ""))
        if not token:
            return make_result(stderr="Executor did not return a token.", verdict="RUNTIME_ERROR")
        for _ in range(30):
            status = int(data.get("status_id") or (data.get("status") or {}).get("id") or 1)
            if status > 2:
                break
            time.sleep(0.35)
            polled = client.get(f"{base}/submissions/{token}?base64_encoded=true", headers=headers)
            if not polled.is_success:
                break
            data = polled.json()

    final = int(data.get("status_id") or (data.get("status") or {}).get("id") or 1)
    time_value = data.get("time")
    stderr = unb64(data.get("stderr")) or str(data.get("message") or "")
    error = None
    if final == 6:
        error = unb64(data.get("compile_output")) or "Compilation failed."
    elif final == 7:
        error = stderr or "Runtime error."
    return make_result(
        stdout=unb64(data.get("stdout")),
        stderr=stderr,
        verdict=JUDGE_STATUS.get(final, "RUNTIME_ERROR"),
        time_ms=int(float(time_value) * 1000) if isinstance(time_value, str) else None,
        memory_kb=data.get("memory") if isinstance(data.get("memory"), int) else None,
        error=error,
        sandbox="judge0",
    )


def run_piston(code: str, info: dict[str, Any], input_text: str, timeout_ms: int) -> dict[str, Any]:
    base = os.environ["PISTON_URL"].rstrip("/")
    piston_language = str(info.get("piston", "python"))
    filename = str(info.get("filename") or f"main.{info.get('extension', '.txt').lstrip('.')}")
    with httpx.Client(timeout=20) as client:
        response = client.post(f"{base}/api/v2/execute", json={
            "language": piston_language,
            "version": "*",
            "files": [{"name": filename, "content": code}],
            "stdin": input_text,
            "run_timeout": timeout_ms,
            "compile_timeout": timeout_ms,
            "run_memory_limit": 256 * 1024 * 1024,
            "compile_memory_limit": 256 * 1024 * 1024,
        })
    if not response.is_success:
        return make_result(stderr=f"Executor returned {response.status_code}.", verdict="RUNTIME_ERROR")

    body = response.json()
    compile_result = body.get("compile") or {}
    if compile_result and compile_result.get("code", 0) != 0:
        stderr = compile_result.get("stderr") or "Compilation failed."
        return make_result(stderr=stderr, verdict="COMPILATION_ERROR", error=stderr, sandbox="piston")

    run = body.get("run") or {}
    failed = run.get("code", 0) != 0 or bool(run.get("signal"))
    signal = str(run.get("signal") or "").lower()
    verdict = "TIME_LIMIT_EXCEEDED" if "timeout" in signal or "sigkill" in signal else ("RUNTIME_ERROR" if failed else "OK")
    stderr = str(run.get("stderr") or "")
    error = stderr or f"Exited with {run.get('code', run.get('signal'))}" if failed else None
    return make_result(
        stdout=str(run.get("stdout") or ""),
        stderr=stderr,
        verdict=verdict,
        error=error,
        sandbox="piston",
    )


def run_code(code: str, language: str, input_text: str, timeout_ms: int) -> dict[str, Any]:
    info = language_info(language)
    if info.get("kind") != "code":
        return make_result(
            verdict="OK",
            time_ms=0,
            stderr="Preview this file in the editor.",
            sandbox="preview",
        )
    if remote_configured():
        return run_remote(code, language, input_text, timeout_ms)
    if info.get("local"):
        return run_local(code, language, input_text, timeout_ms)
    return run_remote(code, language, input_text, timeout_ms)
