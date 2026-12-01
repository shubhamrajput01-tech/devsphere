import { ApiError, rateLimit } from "./auth";

const BASE = "You are DevSphere AI, a precise and friendly assistant inside a coding workspace. Answer the user's actual question first. Be direct, practical and concise by default. Use Markdown with fenced code blocks when code helps. If you are unsure or lack live information, say so plainly instead of inventing facts.";
const SYSTEM = {
  ASK: BASE,
  EXPLAIN:
    "Explain the supplied code clearly, line by line where useful. Focus on what each part does and why. Do not rewrite the whole program unless asked.",
  DEBUG:
    "Act as a debugging partner. Identify the likely cause of the error, list concrete diagnostic steps, and explain the reasoning. Do not simply hand back a finished solution.",
  REVIEW:
    "Review the code for readability, correctness, naming, complexity and edge cases. Give prioritized, actionable suggestions with brief reasoning.",
  CONCEPT:
    "Explain the data structure or algorithm concept using a small concrete example, then state its complexity and when to use it.",
  GENERATE:
    "Provide a small focused code example for the requested idea. Explain the key lines after the snippet.",
  EDGE_CASES:
    "List likely edge cases for this solution and explain what could break for each one. Do not provide a complete rewritten solution.",
  HINT:
    "Give progressive hints for a coding problem. Reveal the minimum needed for the requested hint level: level 1 direction, level 2 approach, level 3 implementation detail. Never reveal a full solution.",
};

export async function askAI(input: {
  userId: string;
  mode: keyof typeof SYSTEM;
  question: string;
  code?: string;
  selection?: string;
  language?: string;
  hintLevel?: number;
  history?: { role: "user" | "assistant"; content: string }[];
}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      "AI assistant is not configured. Set OPENAI_API_KEY on the server to enable it.",
      503,
    );
  }
  rateLimit(`ai:${input.userId}`, 30, 60 * 60 * 1000);

  const context = [
    `Language: ${input.language || "javascript"}`,
    input.selection ? `Selected code:\n\`\`\`\n${input.selection}\n\`\`\`` : "",
    input.code ? `Full code:\n\`\`\`\n${input.code}\n\`\`\`` : "",
    `Request: ${input.question}`,
    input.mode === "HINT" ? `Hint level: ${input.hintLevel ?? 1} of 3` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const response = await fetch(
    `${(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.3,
        max_tokens: 900,
        messages: [
          { role: "system", content: SYSTEM[input.mode] },
          ...(input.history ?? []).slice(-8).map((turn) => ({ role: turn.role, content: turn.content.slice(0, 4000) })),
          { role: "user", content: context },
        ],
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new ApiError(
      `AI service returned ${response.status}. ${detail.slice(0, 200)}`.trim(),
      502,
    );
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const answer = body.choices?.[0]?.message?.content;
  if (!answer) throw new ApiError("The AI service returned an empty response.", 502);
  return answer;
}
