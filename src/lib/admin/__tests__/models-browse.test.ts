import { describe, expect, it } from "vitest";
import type { ModelListRow } from "../models-list";
import { BROWSE_GROUPS, browseCounts, browseRows, firstModelId, groupPickers, matchesQuery, monthTotals } from "../models-browse";

let n = 0;
function row(patch: Partial<ModelListRow> & Pick<ModelListRow, "id">): ModelListRow {
  return {
    label: patch.id,
    provider: "Acme",
    kind: "video",
    group: "Video",
    status: "live",
    broken: false,
    order: n++,
    price: { kind: "price", usd: 0.1, unit: "a second", varies: true },
    typical: { credits: 500, label: "5 s, 720p" },
    atCost: false,
    next: null,
    changed: null,
    month: null,
    ...patch,
  };
}

const ROWS: ModelListRow[] = [
  row({ id: "kling-3", label: "Kling 3.0", provider: "Kling", month: { runs: 2, costUsd: 0.5 } }),
  row({ id: "seedance", label: "Seedance 2.5", provider: "Seedance", status: "hidden" }),
  row({ id: "omni-11", label: "Gemini Omni 1.1 Flash", provider: "Google", month: { runs: 174, costUsd: 101.08 } }),
  row({ id: "kling-31", label: "Kling 3.1 Omni", provider: "Kling", status: "draft", price: null, typical: null }),
  row({ id: "veo", label: "Veo 3.1 Fast", provider: "Veo", status: "retired" }),
  row({ id: "nano", label: "Nano Banana", provider: "Gemini", kind: "image", group: "Image", month: { runs: 3, costUsd: 0.12 } }),
  row({ id: "edit-1", label: "Image edit", provider: "OpenAI", kind: "edit", group: "Image" }),
  row({ id: "nano-2", label: "Nano Banana 2", provider: "Gemini", kind: "image", group: "Image" }),
  row({ id: "dub", label: "Dub", provider: "Sarvam", kind: "dub", group: "Audio & lip sync" }),
  row({ id: "broken", label: "Broken one", kind: "video", group: "Video", broken: true, price: null, typical: null }),
];
const ids = (rows: readonly ModelListRow[]) => rows.map((r) => r.id);

describe("matchesQuery", () => {
  it("matches name, provider or kind, any case, trimmed", () => {
    expect(matchesQuery(ROWS[0], " KLING ")).toBe(true);
    expect(matchesQuery(ROWS[2], "google")).toBe(true);
    expect(matchesQuery(ROWS[8], "lip sync")).toBe(true);
    expect(matchesQuery(ROWS[0], "zzz")).toBe(false);
    expect(matchesQuery(ROWS[0], "")).toBe(true);
  });
});

describe("browseCounts", () => {
  it("counts each kind, with retired models under Retired whatever their kind", () => {
    expect(BROWSE_GROUPS.at(-1)).toBe("Retired");
    expect(browseCounts(ROWS)).toEqual({ Video: 5, Image: 3, Text: 0, "Audio & lip sync": 1, Other: 0, Retired: 1 });
  });
});

describe("browseRows", () => {
  it("lists a kind in picker order: hidden, draft and failing last, each in its saved place", () => {
    expect(ids(browseRows(ROWS, "Video", ""))).toEqual(["kling-3", "omni-11", "seedance", "kling-31", "broken"]);
  });
  it("lists one stored kind before the next within a kind", () => {
    expect(ids(browseRows(ROWS, "Image", ""))).toEqual(["nano", "nano-2", "edit-1"]);
  });
  it("keeps retired models under Retired only", () => {
    expect(ids(browseRows(ROWS, "Retired", ""))).toEqual(["veo"]);
    expect(ids(browseRows(ROWS, "Video", ""))).not.toContain("veo");
  });
  it("searches every kind, retired last", () => {
    expect(ids(browseRows(ROWS, "Image", "kling"))).toEqual(["kling-3", "kling-31"]);
    expect(ids(browseRows(ROWS, "Text", "veo"))).toEqual(["veo"]);
    expect(browseRows(ROWS, "Video", "zzz")).toEqual([]);
  });
});

describe("firstModelId", () => {
  it("opens on the first model in picker order of the first kind that has one", () => {
    expect(firstModelId(ROWS)).toBe("kling-3");
    expect(firstModelId(ROWS.filter((r) => r.group !== "Video"))).toBe("nano");
    expect(firstModelId([ROWS[4]])).toBe("veo");
    expect(firstModelId([])).toBeNull();
  });
});

describe("monthTotals", () => {
  it("adds up the month", () => {
    expect(monthTotals(ROWS).runs).toBe(179);
    expect(monthTotals(ROWS).costUsd).toBeCloseTo(101.7);
  });
});

describe("groupPickers", () => {
  it("gives one picker per stored kind with two or more live models, holding every model of the kind", () => {
    const video = groupPickers(ROWS, "Video");
    expect(video).toHaveLength(1);
    expect(video[0].map((m) => m.id)).toEqual(["kling-3", "seedance", "omni-11", "kling-31", "veo", "broken"]);
    expect(video[0][5]).toEqual({ id: "broken", label: "Broken one", kind: "video", status: "live", broken: true });
  });
  it("leaves out a kind with a single live model", () => {
    expect(groupPickers(ROWS, "Image").map((p) => p[0].kind)).toEqual(["image"]);
    expect(groupPickers(ROWS, "Audio & lip sync")).toEqual([]);
  });
});
