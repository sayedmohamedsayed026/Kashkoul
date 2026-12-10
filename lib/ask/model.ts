/**
 * The model route. Groq's free tier is what he already runs, and it speaks the
 * OpenAI chat format, so one adapter covers it and OpenAI if he ever adds one.
 *
 * Model ids move under us: Groq retires them, and an account only sees the ones
 * its plan includes. So the chain below is a starting guess, and a
 * model-not-found answer is corrected from the account's own model list instead
 * of ending the request.
 *
 * No key means no model: the caller falls back to showing the matching entries.
 */

export type Message = { role: "system" | "user"; content: string };

/** One request to one model id, with the provider's own answer. */
export type Attempt = { model: string; status: number; detail: string };

/** The provider refused. `attempts` says which ids were tried and why each failed. */
export class ModelError extends Error {
  readonly attempts: Attempt[];

  constructor(message: string, attempts: Attempt[]) {
    super(message);
    this.name = "ModelError";
    this.attempts = attempts;
  }
}

/** Rate limited or briefly down: worth telling the visitor to try again. */
export class ModelBusyError extends ModelError {
  constructor(attempts: Attempt[]) {
    super("model busy", attempts);
    this.name = "ModelBusyError";
  }
}

type Route = { url: string; base: string; key: string; models: string[] };

/**
 * Groq's current production chat models, in the order worth trying, from
 * console.groq.com/docs/models. llama-3.3-70b-versatile is not here: it is
 * enterprise-only now and answers 404 on a free account.
 */
const GROQ_CHAIN = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

/** Ids that cannot hold a conversation, so the account's list never offers them. */
const NOT_CHAT = /whisper|orpheus|guard|tts|embed|moderation|rerank/i;

const BUSY_STATUSES = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAYS_MS = [700, 1600];
/** How many discovered ids a single request may try before giving up. */
const MAX_DISCOVERED = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Groq retires model ids; the first one that answers is remembered. */
let workingModel: string | null = null;

function route(): Route | null {
  if (process.env.GROQ_API_KEY) {
    const base = process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1";
    const preferred = process.env.GROQ_MODEL?.trim();
    return {
      url: `${base}/chat/completions`,
      base,
      key: process.env.GROQ_API_KEY,
      models: [...new Set([preferred, ...GROQ_CHAIN].filter((model): model is string => Boolean(model)))],
    };
  }
  if (process.env.OPENAI_API_KEY) {
    const base = "https://api.openai.com/v1";
    return {
      url: `${base}/chat/completions`,
      base,
      key: process.env.OPENAI_API_KEY,
      models: [process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini"],
    };
  }
  return null;
}

export function hasModel(): boolean {
  return route() !== null;
}

/** The account's own list, used when an id turns out to be gone. */
async function listModels(target: Route): Promise<string[]> {
  try {
    const response = await fetch(`${target.base}/models`, {
      headers: { Authorization: `Bearer ${target.key}` },
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { data?: { id?: string }[] };
    const ids = (data.data ?? [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0 && !NOT_CHAT.test(id));
    return [
      ...GROQ_CHAIN.filter((id) => ids.includes(id)),
      ...ids.filter((id) => !GROQ_CHAIN.includes(id)),
    ];
  } catch {
    return [];
  }
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(seconds * 1000, 3000);
}

async function bodyText(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text.replace(/\s+/g, " ").trim().slice(0, 300) || "(no body)";
}

export async function complete(messages: Message[], maxTokens = 1600): Promise<string> {
  const target = route();
  if (!target) throw new Error("no model configured");

  const attempts: Attempt[] = [];
  const queue = workingModel
    ? [workingModel, ...target.models.filter((model) => model !== workingModel)]
    : [...target.models];

  let discovered = false;
  let lastWasBusy = false;

  while (queue.length > 0) {
    const model = queue.shift() as string;

    for (let attempt = 0; ; attempt += 1) {
      // gpt-oss models think before they answer, and the reasoning is billed
      // against max_tokens: keep it short so the answer itself is not cut off.
      const payload: Record<string, unknown> = {
        model,
        messages,
        temperature: 0.2,
        max_tokens: maxTokens,
      };
      if (model.includes("gpt-oss")) payload.reasoning_effort = "low";

      const response = await fetch(target.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${target.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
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
        attempts.push({ model, status: response.status, detail: "empty completion" });
        break;
      }

      const detail = await bodyText(response);
      attempts.push({ model, status: response.status, detail });

      // Rate limited or briefly down: wait, then ask the same model once more.
      if (BUSY_STATUSES.has(response.status)) {
        lastWasBusy = true;
        if (attempt < RETRY_DELAYS_MS.length) {
          await sleep(retryAfterMs(response) ?? RETRY_DELAYS_MS[attempt] ?? 1600);
          continue;
        }
        break; // another model id has its own rate-limit bucket
      }

      lastWasBusy = false;

      // Gone, or not on this account: ask the account what it does have, once.
      if ((response.status === 400 || response.status === 404) && !discovered) {
        discovered = true;
        const known = await listModels(target);
        const fresh = known
          .filter((id) => !attempts.some((tried) => tried.model === id))
          .filter((id) => !queue.includes(id))
          .slice(0, MAX_DISCOVERED);
        if (fresh.length > 0) {
          queue.unshift(...fresh);
          console.warn(`model ${model} is not available; retrying with ${fresh.join(", ")}`);
        } else {
          console.warn(`model ${model} is not available and the account listed no replacement`);
        }
      }
      break;
    }
  }

  const summary = attempts.map((item) => `${item.model}: ${item.status} ${item.detail}`).join(" | ");
  if (lastWasBusy) throw new ModelBusyError(attempts);
  throw new ModelError(summary || "no model answered", attempts);
}
