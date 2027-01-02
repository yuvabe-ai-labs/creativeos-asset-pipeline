import "server-only";
import { APIConnectionTimeoutError } from "openai";
import { createOpenAI } from "@/lib/openai/server";
import { openAiCost, type OpenAiChatUsage, type RecordFor } from "@/lib/generations/record-for";
import { recordProviderCost } from "@/lib/generations/record-cost";
import { SEEDANCE_SKILL } from "@/prompts/seedance-skill";
import { checkRewrite, rewriteBrief, type RewriteRefusal } from "./rewrite-check";

// D744 — a reel clip's prompt, rewritten by GPT-6.3 Astra following Seedance's own prompt skill.
// The model sees what Seedance will get: the builder's prompt and the same pictures, in order.
// One request, never retried: a rewrite that fails costs the clip nothing (the builder's prompt is sent).

/** The bare model name the request is made with; its catalog id is ASTRA_MODEL_ID. */
export const REWRITE_MODEL = "gpt-6.3-astra";
/** The longest a rewrite is waited for. One in the 2 January 2027 test took 35 seconds. */
export const REWRITE_TIMEOUT_MS = 120_000;

export type ClipRewrite =
  | { outcome: "used"; prompt: string; reason: null; seconds: number; usage: Record<string, unknown> | null }
  | { outcome: "refused"; reason: RewriteRefusal; seconds: number; usage: Record<string, unknown> | null }
  | { outcome: "failed"; reason: "timeout" | "error"; seconds: number; usage: null };

type Answer = { choices: { message: { content: string | null } }[]; usage?: unknown };
type RewriteDeps = {
  create?: (body: unknown, options: unknown) => Promise<Answer>;
  record?: typeof recordProviderCost;
  now?: () => number;
};

const askOpenAi: NonNullable<RewriteDeps["create"]> = (body, options) =>
  createOpenAI({ maxRetries: 0 }).chat.completions.create(body as never, options as never) as unknown as Promise<Answer>;

/** Never throws. One request, never retried. Records what the request cost whenever the model answered, used or not. */
export async function rewriteClipPrompt(
  args: { builderPrompt: string; referenceUrls: readonly string[]; recordFor?: RecordFor },
  deps: RewriteDeps = {},
): Promise<ClipRewrite> {
  const now = deps.now ?? Date.now;
  const started = now();
  const seconds = () => Math.round((now() - started) / 1000);

  let answer: Answer;
  try {
    answer = await (deps.create ?? askOpenAi)({
      model: REWRITE_MODEL,
      messages: [
        { role: "system", content: SEEDANCE_SKILL },
        { role: "user", content: [
          { type: "text", text: rewriteBrief(args.builderPrompt, args.referenceUrls.length) },
          ...args.referenceUrls.flatMap((url, i) => [
            { type: "text", text: `@Image ${i + 1}:` },
            { type: "image_url", image_url: { url } },
          ]),
        ] },
      ],
    }, { timeout: REWRITE_TIMEOUT_MS, maxRetries: 0 });
  } catch (e) {
    // By class: the SDK's timeout error carries the plain name "Error".
    const timeout = e instanceof APIConnectionTimeoutError;
    console.error("[clip-rewrite]", timeout ? "timed out" : "failed", e instanceof Error ? e.message : e);
    return { outcome: "failed", reason: timeout ? "timeout" : "error", seconds: seconds(), usage: null };
  }

  const took = seconds();
  const usage = answer.usage && typeof answer.usage === "object" ? answer.usage as Record<string, unknown> : null;
  try {
    const cost = openAiCost(args.recordFor, "clip_prompt", REWRITE_MODEL, usage as OpenAiChatUsage | null, "chat");
    if (cost) await (deps.record ?? recordProviderCost)(cost);
  } catch (e) {
    console.error("[clip-rewrite]", "cost not recorded", e instanceof Error ? e.message : e);
  }

  let checked: ReturnType<typeof checkRewrite>;
  try {
    checked = checkRewrite({ builderPrompt: args.builderPrompt, rewrite: answer.choices?.[0]?.message?.content ?? "", pictureCount: args.referenceUrls.length });
  } catch (e) {
    console.error("[clip-rewrite]", "answer could not be read", e instanceof Error ? e.message : e);
    return { outcome: "failed", reason: "error", seconds: took, usage: null };
  }
  return checked.ok
    ? { outcome: "used", prompt: checked.prompt, reason: null, seconds: took, usage }
    : { outcome: "refused", reason: checked.reason, seconds: took, usage };
}
