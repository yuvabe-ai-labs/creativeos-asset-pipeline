import { describe, it, expect } from "vitest";
import { buildHistory, fileNameToTitle, scriptCreatedMessage, copilotActionChangesCanvas, COPILOT_VIEW_ONLY_REPLY } from "./actions";

describe("buildHistory", () => {
  it("appends the new user message and drops empty / placeholder turns", () => {
    const prior = [
      { role: "user" as const, content: "hi" },
      { role: "assistant" as const, content: "" }, // streaming placeholder → dropped
      { role: "assistant" as const, content: "Created a Script node. Parse it?" },
    ];
    expect(buildHistory(prior, "yes")).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "Created a Script node. Parse it?" },
      { role: "user", content: "yes" },
    ]);
  });
});

describe("fileNameToTitle", () => {
  it("strips the extension, de-dashes/underscores, and title-cases", () => {
    expect(fileNameToTitle("prakriti-reel.md")).toBe("Prakriti Reel");
    expect(fileNameToTitle("my_script.txt")).toBe("My Script");
    expect(fileNameToTitle("notes")).toBe("Notes");
    expect(fileNameToTitle("")).toBe("");
  });
});

describe("scriptCreatedMessage", () => {
  it("includes the handle so the model can target THIS node on 'yes'", () => {
    const msg = scriptCreatedMessage("SCR-7C2A", "One Script");
    expect(msg).toContain("SCR-7C2A");
    expect(msg).toContain("One Script");
    expect(msg.toLowerCase()).toContain("parse");
  });

  it("still includes the handle when there is no title", () => {
    expect(scriptCreatedMessage("SCR-7C2A")).toContain("SCR-7C2A");
  });
});

const node = (id: string, type: string, selected: boolean, title?: string) =>
  ({ id, type, position: { x: 0, y: 0 }, data: title ? { title } : {}, selected }) as never;

import { mergeMentionedIds, selectionSignature } from "./actions";

describe("mergeMentionedIds", () => {
  it("keeps typed mentions first, then context ids", () => {
    expect(mergeMentionedIds(["a", "b"], ["c"])).toEqual(["a", "b", "c"]);
  });
  it("dedupes a node that was both typed and selected", () => {
    expect(mergeMentionedIds(["a"], ["a", "b"])).toEqual(["a", "b"]);
  });
  it("handles empty sides", () => {
    expect(mergeMentionedIds([], [])).toEqual([]);
    expect(mergeMentionedIds([], ["x"])).toEqual(["x"]);
  });
});

describe("selectionSignature", () => {
  it("returns empty string when nothing is selected", () => {
    expect(selectionSignature([node("a1b2c3d4", "file", false)])).toBe("");
  });
  it("is order-stable regardless of node order", () => {
    const a = node("bbbb2222", "file", true);
    const b = node("aaaa1111", "prompt", true);
    expect(selectionSignature([a, b])).toBe(selectionSignature([b, a]));
    expect(selectionSignature([a, b])).toBe("aaaa1111,bbbb2222");
  });
  it("ignores unselected nodes", () => {
    expect(
      selectionSignature([node("aaaa1111", "file", true), node("bbbb2222", "shot", false)]),
    ).toBe("aaaa1111");
  });
});

describe("copilotActionChangesCanvas", () => {
  it("treats opening a node as navigation and every other action as a canvas change", () => {
    expect(copilotActionChangesCanvas("open_node")).toBe(false);
    for (const name of ["add_node", "create_script_node", "parse_script", "connect_nodes", "run_playbook"] as const) {
      expect(copilotActionChangesCanvas(name)).toBe(true);
    }
  });

  it("has one short plain reply for a view-only canvas", () => {
    expect(COPILOT_VIEW_ONLY_REPLY).not.toMatch(/—/);
    expect(COPILOT_VIEW_ONLY_REPLY.length).toBeLessThan(80);
  });
});
