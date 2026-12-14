/**
 * The one list of environment variables this app reads.
 *
 * `.env.example` is the human-facing copy of this list; `scripts/check-env.mjs`
 * keeps the two in step and refuses to build when the code reads something the
 * example file does not document. Keep each entry on a single line, the checker
 * parses them that way.
 */

export type EnvSpec = {
  name: string;
  required: boolean;
  note: string;
};

export const ENV: EnvSpec[] = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", required: true, note: "Supabase project URL (Project Settings -> Data API)" },
  { name: "NEXT_PUBLIC_SUPABASE_ANON_KEY", required: true, note: "Supabase anon key; RLS limits it to published entries" },
  { name: "NEXT_PUBLIC_SITE_URL", required: false, note: "canonical origin for absolute links; defaults to https://kashkouly.vercel.app" },
  { name: "GROQ_API_KEY", required: false, note: "free Groq key; without it the ask box only lists matching entries" },
  { name: "GROQ_MODEL", required: false, note: "pins the Groq model id" },
  { name: "GROQ_BASE_URL", required: false, note: "overrides the Groq endpoint, for a local stub in tests" },
  { name: "OPENAI_API_KEY", required: false, note: "optional second model route, used only when Groq is unset" },
  { name: "OPENAI_MODEL", required: false, note: "pins the OpenAI model id" },
  { name: "YOUTUBE_TRANSCRIPT_API_KEY", required: false, note: "transcript provider key for the video page; youtube refuses server reads without one" },
  { name: "SUPABASE_SERVICE_ROLE_KEY", required: false, note: "server only; lets ask-box drafts be saved instead of copied" },
  { name: "NEXT_PUBLIC_VAPID_PUBLIC_KEY", required: false, note: "web push public key; the page hands it to the browser when it subscribes" },
  { name: "VAPID_PRIVATE_KEY", required: false, note: "web push private key; server only, never leaves the send helper" },
  { name: "VAPID_SUBJECT", required: false, note: "who is sending, as a mailto: or https: address the push services can see" },
  { name: "CRON_SECRET", required: false, note: "the value Vercel sends to the daily job so only the scheduler can run it" },
  { name: "GOOGLE_CLIENT_ID", required: false, note: "Google OAuth client, for reading replies out of Gmail (read-only scope)" },
  { name: "GOOGLE_CLIENT_SECRET", required: false, note: "Google OAuth client secret; server only" },
  { name: "VERCEL_ENV", required: false, note: "set by Vercel itself; the build script only notifies from production" },
];

/** Trimmed value, or undefined for a missing or blank one. */
export function envValue(name: string): string | undefined {
  const value = process.env[name];
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function missingRequired(): string[] {
  return ENV.filter((spec) => spec.required && !envValue(spec.name)).map((spec) => spec.name);
}

/**
 * Called before the site touches data. A missing required value is a real
 * failure: the build, or the request, stops with the fix in the message instead
 * of rendering an empty site that looks fine.
 */
export function assertServerEnv(): void {
  const missing = missingRequired();
  if (missing.length === 0) return;

  const lines = missing.map((name) => {
    const note = ENV.find((spec) => spec.name === name)?.note ?? "";
    return `  - ${name}: ${note}`;
  });

  throw new Error(
    [
      "Kashkoul is missing required environment variables:",
      ...lines,
      "",
      "Local: copy .env.example to .env.local and fill them in.",
      "Vercel: Project -> Settings -> Environment Variables (all environments), then redeploy.",
    ].join("\n"),
  );
}
