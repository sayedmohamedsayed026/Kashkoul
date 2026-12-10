/**
 * The model route. Groq's free tier is what he already runs, and it speaks the
 * OpenAI chat format, so one adapter covers it and OpenAI if he ever adds one.
 * No key means no model: the caller falls back to showing the matching entries.
 */

export type Message = { role: "system" | "user"; content: string };

type Route = { url: string; key: string; models: string[] };

/** Groq retires model ids; the first one that answers is remembered. */
const GROQ_MODELS = [
  process.env.GROQ_MODEL,
  "openai/gpt-oss-120b",
  "llama-3.3-70b-versatile",
].filter((model): model is string => Boolean(model));

let workingModel: string | null = null;

function route(): Route | null {
  if (process.env.GROQ_API_KEY) {
    const base = process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1";
    return {
      url: `${base}/chat/completions`,
      key: process.env.GROQ_API_KEY,
      models: GROQ_MODELS,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      key: process.env.OPENAI_API_KEY,
      models: [process.env.OPENAI_MODEL ?? "gpt-4o-mini"],
    };
  }
  return null;
}

export function hasModel(): boolean {
  return route() !== null;
}

export async function complete(messages: Message[], maxTokens = 700): Promise<string> {
  const target = route();
  if (!target) throw new Error("no model configured");

  const models = workingModel ? [workingModel, ...target.models.filter((m) => m !== workingModel)] : target.models;
  let lastError = "model request failed";

  for (const model of models) {
    const response = await fetch(target.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${target.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: maxTokens }),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (text) {
        workingModel = model;
        return text;
      }
      lastError = "empty completion";
      continue;
    }

    lastError = `${model}: ${response.status}`;
    // A retired or unavailable model is worth one retry with the next id.
    if (response.status !== 400 && response.status !== 404) break;
  }

  throw new Error(lastError);
}
