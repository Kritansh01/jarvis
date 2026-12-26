// The AI providers. Each one takes the instructions and the conversation as plain text
// and returns the answer. Never log a prompt, an answer or a key here.
import type { Env } from "../_shared/auth.ts";

export type Prompt = { instructions: string; input: string };
type Part = { type?: string; text?: string };
type Step = { type?: string; content?: Part[] };

type Provider = {
  key: string; // name of the secret
  request: (key: string, env: Env, prompt: Prompt) => [string, RequestInit];
  // deno-lint-ignore no-explicit-any
  text: (reply: any) => string;
};

// The text parts of the message steps. Reasoning steps can come first, so look at the type.
function textOf(steps: unknown, step: string, part: string): string {
  if (!Array.isArray(steps)) return "";
  return (steps as Step[])
    .filter((s) => s?.type === step && Array.isArray(s.content))
    .flatMap((s) => s.content!)
    .filter((p) => p?.type === part && typeof p.text === "string")
    .map((p) => p.text)
    .join("").trim();
}

export const PROVIDERS = {
  openai: {
    key: "OPENAI_API_KEY",
    request: (key, env, { instructions, input }) => [
      "https://api.openai.com/v1/responses",
      {
        headers: { Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: env("OPENAI_MODEL") || "gpt-6-luna",
          instructions,
          input,
          reasoning: { effort: "low" },
          max_output_tokens: 1000,
          store: false,
        }),
      },
    ],
    text: (reply) => textOf(reply?.output, "message", "output_text"),
  },
  gemini: {
    key: "GEMINI_API_KEY",
    request: (key, env, { instructions, input }) => [
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        headers: { "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
        body: JSON.stringify({
          model: env("GEMINI_MODEL") || "gemini-3.5-flash-lite",
          system_instruction: instructions,
          input,
          generation_config: {
            max_output_tokens: 1000,
            thinking_level: "minimal",
          },
          store: false,
        }),
      },
    ],
    text: (reply) => textOf(reply?.steps, "model_output", "text"),
  },
} satisfies Record<string, Provider>;

export class ProviderError extends Error {
  constructor(public status: number, code: unknown) {
    // Only a short code such as "credit_balance_exhausted" may reach the logs.
    const safe = typeof code === "string" && /^[A-Za-z_]{1,60}$/.test(code);
    super(`status ${status} ${safe ? code : "unknown"}`);
  }
}

export async function complete(
  name: keyof typeof PROVIDERS,
  env: Env,
  prompt: Prompt,
  fetcher: typeof fetch,
): Promise<string> {
  const provider: Provider = PROVIDERS[name];
  const [url, init] = provider.request(env(provider.key)!, env, prompt);
  const res = await fetcher(url, {
    ...init,
    method: "POST",
    headers: { ...init.headers, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45_000),
  });
  const reply = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ProviderError(
      res.status,
      reply?.error?.code ?? reply?.error?.status,
    );
  }
  const text = provider.text(reply);
  if (!text) throw new ProviderError(res.status, "empty_answer");
  return text;
}
