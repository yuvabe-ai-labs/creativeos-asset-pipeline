import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { rewriteClipPrompt } from "../rewrite";

// Live check: paid, one GPT-6.3 Astra call, about $0.37. No clip is made and nothing is recorded.
// It sends the builder's prompt from the fixture and real pictures, and expects a rewrite that
// passes the check. Opt-in:
//   CLIP_REWRITE_EVAL=1 CLIP_REWRITE_REFS=<a JSON list of picture URLs> OPENAI_API_KEY=… \
//     npx vitest run src/lib/reels/clip/__tests__/rewrite.live.test.ts
// Add CLIP_REWRITE_OUT=<a file> to keep the seconds, the tokens and the prompt: a reporter may drop what is printed.
describe.skipIf(process.env.CLIP_REWRITE_EVAL !== "1")("rewriteClipPrompt, live", () => {
  it("GPT-6.3 Astra writes a prompt the check passes", async () => {
    const builderPrompt = readFileSync(resolve(process.cwd(), "src/lib/reels/clip/__tests__/fixtures/rewrite-builder.txt"), "utf8").replace(/\r\n/g, "\n");
    const refs: unknown = JSON.parse(readFileSync(process.env.CLIP_REWRITE_REFS ?? "", "utf8"));
    // A bare list, or what a clip's run keeps: { referenceUrls: [...] }.
    const list = Array.isArray(refs) ? refs : (refs as { referenceUrls?: unknown } | null)?.referenceUrls;
    const referenceUrls = (Array.isArray(list) ? list : []).filter((u): u is string => typeof u === "string");
    expect(referenceUrls.length).toBeGreaterThan(0);

    const r = await rewriteClipPrompt({ builderPrompt, referenceUrls });
    console.log("[clip-rewrite live]", JSON.stringify({ outcome: r.outcome, reason: r.reason, seconds: r.seconds, usage: r.usage, length: r.outcome === "used" ? r.prompt.length : null }));
    if (r.outcome === "used") console.log(r.prompt);
    if (process.env.CLIP_REWRITE_OUT) writeFileSync(process.env.CLIP_REWRITE_OUT, JSON.stringify(r, null, 2));
    expect(r.outcome).toBe("used");
  }, 180_000);
});
