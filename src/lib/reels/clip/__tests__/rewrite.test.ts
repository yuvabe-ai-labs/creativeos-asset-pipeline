import { describe, it, expect, vi } from "vitest";
import { APIConnectionTimeoutError } from "openai";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SEEDANCE_SKILL } from "@/prompts/seedance-skill";
import { ASTRA_MODEL_ID } from "@/lib/ai-models/text-models";
import { rewriteBrief, cleanRewrite } from "../rewrite-check";
import { rewriteClipPrompt, REWRITE_MODEL, REWRITE_TIMEOUT_MS } from "../rewrite";

// D744 — the one request that rewrites a reel clip's prompt. The model and the recorder are injected.
const fixture = (name: string) => readFileSync(resolve(process.cwd(), "src/lib/reels/clip/__tests__/fixtures", name), "utf8").replace(/\r\n/g, "\n");
const builder = fixture("rewrite-builder.txt");
const astra = fixture("rewrite-astra.txt");
const urls = Array.from({ length: 9 }, (_, i) => `https://cdn.test/p${i + 1}.jpg`);
const usage = { prompt_tokens: 36814, completion_tokens: 1897, total_tokens: 38711 };
const recordFor = { orgId: "org1", clientId: "c1", userId: "u1", userEmail: "a@b.test" };
const answer = (content: string | null) => vi.fn(async () => ({ choices: [{ message: { content } }], usage }));
const record = () => vi.fn(async () => {});

describe("rewriteClipPrompt", () => {
  it("names a model the catalog prices", () => {
    expect(`openai:${REWRITE_MODEL}`).toBe(ASTRA_MODEL_ID);
    expect(REWRITE_TIMEOUT_MS).toBe(120_000);
  });

  it("gives the model the skill, the brief and each picture under its name, once", async () => {
    const create = answer(astra);
    await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls }, { create, record: record() });
    expect(create).toHaveBeenCalledTimes(1);
    const [body, options] = create.mock.calls[0] as unknown as [{ model: string; messages: { role: string; content: unknown }[] }, unknown];
    expect(options).toEqual({ timeout: 120_000, maxRetries: 0 });
    expect(body.model).toBe("gpt-6.3-astra");
    expect(body.messages[0]).toEqual({ role: "system", content: SEEDANCE_SKILL });
    expect(body.messages[1].role).toBe("user");
    expect(body.messages[1].content).toEqual([
      { type: "text", text: rewriteBrief(builder, 9) },
      ...urls.flatMap((url, i) => [{ type: "text", text: `@Image ${i + 1}:` }, { type: "image_url", image_url: { url } }]),
    ]);
    expect(body.messages).toHaveLength(2);
  });

  it("uses a rewrite that passes, and records what it cost", async () => {
    const rec = record();
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls, recordFor }, { create: answer(astra), record: rec, now: vi.fn().mockReturnValueOnce(1_000).mockReturnValueOnce(36_400) });
    expect(r).toEqual({ outcome: "used", prompt: cleanRewrite(astra), reason: null, seconds: 35, usage });
    expect(rec).toHaveBeenCalledTimes(1);
    expect(rec.mock.calls[0]).toEqual([{
      ...recordFor, type: "clip_prompt", modelId: "openai:gpt-6.3-astra",
      meters: { input_token: 36814, text_output_token: 1897 }, raw: usage,
    }]);
  });

  it("refuses a rewrite that changes a spoken line, and still records its cost", async () => {
    const rec = record();
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls, recordFor }, { create: answer(astra.replace("{my skin feels so tight.}", "{my skin feels tight.}")), record: rec });
    expect(r).toMatchObject({ outcome: "refused", reason: "spoken-lines", usage });
    expect(rec).toHaveBeenCalledTimes(1);
  });

  it("refuses an answer with no words in it", async () => {
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls }, { create: answer(null), record: record() });
    expect(r).toMatchObject({ outcome: "refused", reason: "empty" });
  });

  it("a request that times out fails without throwing, and records nothing", async () => {
    const rec = record();
    // The SDK's own error, as it throws it: its `name` is plain "Error".
    const timeout = new APIConnectionTimeoutError();
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls, recordFor }, { create: vi.fn(async () => { throw timeout; }), record: rec });
    expect(r).toMatchObject({ outcome: "failed", reason: "timeout", usage: null });
    expect(rec).not.toHaveBeenCalled();
  });

  it("any other failure is an error", async () => {
    const rec = record();
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls, recordFor }, { create: vi.fn(async () => { throw new Error("500"); }), record: rec });
    expect(r).toMatchObject({ outcome: "failed", reason: "error", usage: null });
    expect(rec).not.toHaveBeenCalled();
  });

  it("a record that cannot be kept does not change the result", async () => {
    const r = await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls, recordFor }, { create: answer(astra), record: vi.fn(async () => { throw new Error("db"); }) });
    expect(r.outcome).toBe("used");
  });

  it("records nothing when nobody is named", async () => {
    const rec = record();
    await rewriteClipPrompt({ builderPrompt: builder, referenceUrls: urls }, { create: answer(astra), record: rec });
    expect(rec).not.toHaveBeenCalled();
  });
});
