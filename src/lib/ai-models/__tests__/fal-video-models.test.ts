import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/gemini/server", () => ({ createGemini: () => ({}) }));

import {
  FAL_VIDEO_SEED_HEADER, FAL_VIDEO_PRICE_HEADER, falVideoModelRows, falVideoPriceRows,
} from "../seeds/fal-video-models";
import { seedSql } from "../seed";
import { priceSql } from "../price-sql";
import { parseAiModelRow, parseAiModelPriceRow } from "../schema";
import { videoEstimateUsd, videoChargeUsd } from "../video-price";
import { videoAdapters } from "@/lib/video-gen/adapters";
import { buildKlingFalRequest } from "@/lib/video-gen/providers/kling-fal";
import { buildHappyWanRequest } from "@/lib/video-gen/providers/happy-wan";
import { buildH3MaxRequest } from "@/lib/video-gen/providers/h3-max";
import { normalizeH3Usage, readVideoUsage } from "@/lib/video-gen/provider-usage";
import { promptProviderOf } from "@/lib/video-gen/prompt-provider";
import { singleTakeTargetFor, singleTakeRefDialect } from "@/lib/nodes/ref-binding";
import { promptTargetOf } from "@/lib/video-gen/prompt-provider";
import { videoPromptFor } from "@/prompts/video-prompt-for";
import { asVideoPromptTarget } from "@/prompts/video-prompt-shared";
import {
  KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, H3_MAX_MODEL_ID,
} from "../model-ids";

const drift = (file: string, sql: string) => {
  const path = resolve(process.cwd(), "supabase/migrations", file);
  if (process.env.UPDATE_SEED === "1") writeFileSync(path, sql);
  expect(existsSync(path), "run with UPDATE_SEED=1 to write it").toBe(true);
  expect(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).toBe(sql);
};

const price = (modelId: string) => {
  const row = falVideoPriceRows().find((r) => r.model_id === modelId)!;
  return parseAiModelPriceRow({ id: "x", ...row })!;
};

describe("fal video models (D635)", () => {
  it("are four live video rows that pass the catalog's check, each with an adapter this build runs", () => {
    const rows = falVideoModelRows();
    expect(rows.map((r) => r.id)).toEqual([KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, H3_MAX_MODEL_ID]);
    for (const row of rows) {
      const model = parseAiModelRow({ ...row, description: null, updated_at: "x" });
      expect(model, row.id).toMatchObject({ kind: "video", status: "live" });
      expect(videoAdapters[row.adapter_key], row.adapter_key).toBeTypeOf("function");
    }
  });

  it("prices every resolution each row offers", () => {
    for (const row of falVideoModelRows()) {
      const resolutions = row.params.find((p) => p.name === "resolution")!.constraints as { options: string[] };
      for (const resolution of resolutions.options) {
        const usd = videoEstimateUsd(price(row.id), { durationSeconds: 5, audioEnabled: true, resolution, images: 0 });
        expect(usd, `${row.id} ${resolution}`).toBeGreaterThan(0);
      }
    }
    expect(videoEstimateUsd(price(HAPPY_WAN_MODEL_ID), { durationSeconds: 5, audioEnabled: true, resolution: "1080p", images: 3 }))
      .toBeCloseTo(1.0, 10);
    expect(videoEstimateUsd(price(KLING_4_MODEL_ID), { durationSeconds: 5, audioEnabled: true, resolution: "720p", images: 3 }))
      .toBeCloseTo(0.785, 10);
  });

  it("H3 Max: reference tokens past the 4,096 included are billed at $0.02 per 1,000", () => {
    const p = price(H3_MAX_MODEL_ID);
    // Two tall images fit in the included tokens; four do not (4 × 1,824 − 4,096 = 3,200).
    expect(videoEstimateUsd(p, { durationSeconds: 5, audioEnabled: false, resolution: "768p", images: 2 })).toBeCloseTo(0.4, 10);
    expect(videoEstimateUsd(p, { durationSeconds: 5, audioEnabled: false, resolution: "768p", images: 4 }))
      .toBeCloseTo(0.4 + 3200 * 0.00002, 10);

    const usage = normalizeH3Usage(5, 6000)!;
    expect(usage).toEqual({ kind: "h3", seconds: 5, referenceTokens: 6000, billableReferenceTokens: 1904 });
    expect(readVideoUsage(usage)).toEqual(usage);
    const charge = videoChargeUsd(p, { usage, durationSeconds: 5, audioEnabled: false, resolution: "1080p" })!;
    expect(charge.source).toBe("provider_usage");
    expect(charge.usd).toBeCloseTo(5 * 0.16 + 1904 * 0.00002, 10);
    expect(normalizeH3Usage(5, null)).toBeNull();
  });

  it("0115 and 0116 match the builders", () => {
    drift("0115_ai_fal_video_models.sql", seedSql(falVideoModelRows(), FAL_VIDEO_SEED_HEADER));
    drift("0116_ai_fal_video_prices.sql", priceSql(falVideoPriceRows(), FAL_VIDEO_PRICE_HEADER));
  });
});

describe("request shapes, per fal's schemas (D635)", () => {
  it("Kling 4.0: frames, references and @ImageN tags; resolution and an integer duration as fields; Avoid line", () => {
    const r = buildKlingFalRequest("kling-4-0", {
      prompt: "@image_1 pours from @image_2",
      startFrameUrl: "https://x.test/s.png",
      endFrameUrl: "https://x.test/e.png",
      referenceUrls: ["https://x.test/a.png", "https://x.test/b.png"],
      params: { duration: 8, resolution: "1080p", aspect_ratio: "9:16", negative_prompt: "flicker" },
    });
    expect(r.endpoint).toBe("kling/v4/reference-to-video");
    expect(r.body).toMatchObject({
      start_image_url: "https://x.test/s.png",
      end_image_url: "https://x.test/e.png",
      image_urls: ["https://x.test/a.png", "https://x.test/b.png"],
      duration: 8,
      resolution: "1080p",
      aspect_ratio: "9:16",
    });
    expect(r.body.prompt).toMatch(/^@Image1 pours from @Image2/);
    expect(r.body.prompt).toMatch(/Avoid: flicker/);
    expect(r.body).not.toHaveProperty("generate_audio");
    expect(r.durationSeconds).toBe(8);
  });

  it("Kling 4.0: a shot ladder becomes multi_prompt with integer durations that sum to the clip", () => {
    const r = buildKlingFalRequest("kling-4-0", {
      prompt: "shot 1, 3, A door opens;\nshot 2, 4, A hand waves;",
      referenceUrls: [],
      params: {},
    });
    const shots = r.body.multi_prompt as Array<{ prompt: string; duration: number }>;
    expect(shots.map((s) => s.duration)).toEqual([3, 4]);
    expect(r.durationSeconds).toBe(7);
  });

  it("HappyWan: references as reference_image_urls, Image N without @, audio as a boolean", () => {
    const r = buildHappyWanRequest("alibaba/happy-wan/prime/reference-to-video", {
      prompt: "@Image 1 sits on @Image 2",
      referenceUrls: ["https://x.test/a.png", "https://x.test/b.png"],
      params: { duration: 60, resolution: "1080p", audio: "off", aspect_ratio: "9:16" },
    });
    expect(r).toEqual({
      endpoint: "alibaba/happy-wan/prime/reference-to-video",
      body: {
        prompt: "Image 1 sits on Image 2",
        reference_image_urls: ["https://x.test/a.png", "https://x.test/b.png"],
        duration: 45,
        resolution: "1080p",
        aspect_ratio: "9:16",
        audio: false,
      },
      durationSeconds: 45,
    });
  });

  it("HappyWan: a frame together with references is refused, not dropped (D651)", () => {
    expect(() =>
      buildHappyWanRequest("alibaba/happy-wan/reference-to-video", {
        prompt: "p", startFrameUrl: "https://x.test/s.png", referenceUrls: ["https://x.test/a.png"], params: {},
      }),
    ).toThrow(/can't use reference images together with a start or end frame/);
  });

  it("H3 Max: prompt expansion off, frames as image_url / end_image_url, upper-case resolution, at most 9 references", () => {
    const refs = Array.from({ length: 11 }, (_, i) => `https://x.test/${i}.png`);
    const r = buildH3MaxRequest("minimax/h3-max/reference-to-video", {
      prompt: "@Image 1 turns to camera",
      startFrameUrl: "https://x.test/s.png",
      endFrameUrl: "https://x.test/e.png",
      referenceUrls: refs,
      params: { duration: 6, resolution: "768p", aspect_ratio: "9:16" },
    });
    expect(r.body).toEqual({
      prompt: "Image 1 turns to camera",
      prompt_expansion_mode: "disabled",
      image_url: "https://x.test/s.png",
      end_image_url: "https://x.test/e.png",
      reference_image_urls: refs.slice(0, 9),
      duration: 6,
      resolution: "768P",
      aspect_ratio: "9:16",
    });
  });

  it("HappyWan and H3 Max requests carry Seedance's request lines", () => {
    expect(promptProviderOf("alibaba")).toBe("seedance");
    expect(promptProviderOf("minimax")).toBe("seedance");
    expect(promptProviderOf("kling")).toBe("kling");
  });

  it("Kling 4.0 sends the writer's @Image N as fal's @ImageN", () => {
    const r = buildKlingFalRequest("kling-4-0", { prompt: "@Image 1 defines the jar. @Image 12 is the room.", referenceUrls: [], params: {} });
    expect(r.body.prompt).toMatch(/^@Image1 defines the jar\. @Image12 is the room\./);
  });
});

describe("each new model has its own prompt writer (D638)", () => {
  const model = (id: string, provider: string) => ({ id, provider });
  it("maps each model to its own writer, and the older models as before", () => {
    expect(promptTargetOf(model(KLING_4_MODEL_ID, "kling"))).toBe("kling-4");
    expect(promptTargetOf(model("kling:kling-3-0-omni", "kling"))).toBe("kling");
    expect(promptTargetOf(model(HAPPY_WAN_MODEL_ID, "alibaba"))).toBe("happy-wan");
    expect(promptTargetOf(model(HAPPY_WAN_PRIME_MODEL_ID, "alibaba"))).toBe("happy-wan");
    expect(promptTargetOf(model(H3_MAX_MODEL_ID, "minimax"))).toBe("h3");
    expect(promptTargetOf(model("seedance:seedance-2-5", "seedance"))).toBe("seedance");
    expect(promptTargetOf(model("gemini:gemini-omni-1.2-flash", "gemini"))).toBe("gemini-omni");
    expect(promptTargetOf(undefined)).toBe("veo");
  });

  it("each writer is its own record, naming its model", () => {
    expect(videoPromptFor("kling-4")).toMatchObject({ id: "video-prompt-generate-kling-4", version: 1 });
    expect(videoPromptFor("kling-4").system).toMatch(/for Kling 4\.0/);
    expect(videoPromptFor("kling-4").system).toMatch(/One continuous shot with no cuts\./);
    expect(videoPromptFor("happy-wan")).toMatchObject({ id: "video-prompt-generate-happy-wan", version: 2 });
    expect(videoPromptFor("happy-wan").system).toMatch(/there\s+is no first frame/);
    expect(videoPromptFor("happy-wan").system).toMatch(/Generate single shot\./);
    expect(videoPromptFor("h3")).toMatchObject({ id: "video-prompt-generate-h3", version: 1 });
    expect(videoPromptFor("h3").system).toMatch(/with small amplitude at slow speed/);
    for (const t of ["kling-4", "happy-wan", "h3"] as const) {
      expect(videoPromptFor(t).system, t).toMatch(/Do not write dialogue, voiceover, music or on-screen text/);
    }
  });

  it("their prompts use @Image N handles, rendered for each model when sent", () => {
    for (const id of [KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, H3_MAX_MODEL_ID]) {
      const target = singleTakeTargetFor(model(id, id.split(":")[0]));
      expect(singleTakeRefDialect(target, ["a"])?.tokenForId("a", ""), id).toBe("@Image 1");
    }
    expect(singleTakeTargetFor(model("kling:kling-3-0", "kling"))).toBeUndefined();
  });

  it("a stored or posted target is kept when known, Veo otherwise", () => {
    expect(asVideoPromptTarget("h3")).toBe("h3");
    expect(asVideoPromptTarget("kling-4")).toBe("kling-4");
    expect(asVideoPromptTarget("openai")).toBe("veo");
  });
});

describe("the fal models in Multishot (D639)", async () => {
  const { multishotCapabilityFor, multishotModelsSharingPlan, bestFitMultishotModel, CURRENT_MULTISHOT_MODELS, checkLadder } =
    await import("@/lib/nodes/multishot-models");
  const { PACK_FLOOR_SECONDS, PACK_CEILING_SECONDS } = await import("@/lib/nodes/group-shots");
  const { renderPlan, h3CutTime } = await import("@/lib/nodes/multishot-plan");
  const { multishotPromptFor } = await import("@/prompts/multishot-prompt-for");

  const cuts = [{ id: "a", seconds: 3 }, { id: "b", seconds: 4 }] as Parameters<typeof renderPlan>[1];
  const plan = {
    version: 1 as const,
    look: "Warm kitchen light.",
    beats: [{ cutId: "a", text: "A hand lifts the jar." }, { cutId: "b", text: "the camera cuts to the jar on the shelf." }],
  } as Parameters<typeof renderPlan>[0];

  it("each is a Multishot model with fal's limits", () => {
    expect(multishotCapabilityFor(KLING_4_MODEL_ID)).toMatchObject({ maxTotalSeconds: 30, maxCutChars: 512, shotFormat: "triple" });
    expect(multishotCapabilityFor(HAPPY_WAN_MODEL_ID)).toMatchObject({ minTotalSeconds: 2, maxTotalSeconds: 45, shotFormat: "wan-shot" });
    expect(multishotCapabilityFor(HAPPY_WAN_PRIME_MODEL_ID)).toMatchObject({ maxTotalSeconds: 45, shotFormat: "wan-shot" });
    expect(multishotCapabilityFor(H3_MAX_MODEL_ID)).toMatchObject({ maxTotalSeconds: 15, maxPromptChars: 7000, shotFormat: "h3-shot" });
    expect(checkLadder([{ seconds: 40 }], multishotCapabilityFor(HAPPY_WAN_MODEL_ID)).ok).toBe(true);
  });

  it("are chosen by hand only: script grouping, the new-node pick and the help list are unchanged", () => {
    expect(PACK_FLOOR_SECONDS).toBe(3);
    expect(PACK_CEILING_SECONDS).toBe(30);
    expect(CURRENT_MULTISHOT_MODELS.map((m) => m.id)).not.toContain(HAPPY_WAN_MODEL_ID);
    expect(bestFitMultishotModel([{ seconds: 40 }])).not.toBe(HAPPY_WAN_MODEL_ID);
  });

  it("HappyWan: Alibaba's 'Shot 1 [0–3 s]' form after the overall description", () => {
    expect(renderPlan(plan, cuts, multishotCapabilityFor(HAPPY_WAN_MODEL_ID))).toBe(
      "Warm kitchen light.\n\nShot 1 [0–3 s] A hand lifts the jar.\nShot 2 [3–7 s] the camera cuts to the jar on the shelf.",
    );
  });

  it("H3 Max: MiniMax's '[Shot 1]' then '[Shot N] At MM:SS.mmm,' cut times", () => {
    expect(renderPlan(plan, cuts, multishotCapabilityFor(H3_MAX_MODEL_ID))).toBe(
      "Warm kitchen light.\n\n[Shot 1] A hand lifts the jar.\n[Shot 2] At 00:03.000, the camera cuts to the jar on the shelf.",
    );
    expect(h3CutTime(75.5)).toBe("01:15.500");
  });

  it("Kling 4.0: Kling's triples, sent as fal's per-shot list", () => {
    const rendered = renderPlan(plan, cuts, multishotCapabilityFor(KLING_4_MODEL_ID));
    const r = buildKlingFalRequest("kling-4-0", { prompt: rendered, referenceUrls: [], params: {} });
    expect((r.body.multi_prompt as Array<{ duration: number }>).map((s) => s.duration)).toEqual([3, 4]);
  });

  it("each has its own writer, and a plan is shared only with a model that reads it unchanged", () => {
    expect(multishotPromptFor(KLING_4_MODEL_ID).id).toBe("multishot-prompt-kling-4@3");
    expect(multishotPromptFor(HAPPY_WAN_MODEL_ID).id).toBe("multishot-prompt-happy-wan@3");
    expect(multishotPromptFor(HAPPY_WAN_PRIME_MODEL_ID).id).toBe("multishot-prompt-happy-wan@3");
    expect(multishotPromptFor(H3_MAX_MODEL_ID).id).toBe("multishot-prompt-h3@3");
    expect(multishotPromptFor(H3_MAX_MODEL_ID).system).toMatch(/Begin every beat after the first with "the camera cuts to"/);
    expect(multishotModelsSharingPlan(HAPPY_WAN_MODEL_ID)).toEqual([HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID]);
    expect(multishotModelsSharingPlan(H3_MAX_MODEL_ID)).toEqual([H3_MAX_MODEL_ID]);
    expect(multishotModelsSharingPlan(KLING_4_MODEL_ID)).toContain("kling:kling-3-0-omni");
  });
});
