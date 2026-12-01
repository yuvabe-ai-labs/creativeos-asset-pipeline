import { describe, it, expect } from "vitest";
import { answersMessage, cleanAnswerGroups, stillOpen } from "../answer-groups";
import type { OpenItem } from "../schema";

const item = (id: string, label: string): OpenItem => ({ id, label, question: `${label}?`, path: id });
const open = [
  item("header.postDate", "Post date"),
  item("context.purpose", "Purpose"),
  item("context.settingAndCamera", "Setting and camera"),
  item("context.disclaimers", "Disclaimers"),
  item("confirm.c1", "To confirm"),
];

describe("cleanAnswerGroups (D613)", () => {
  it("keeps a group for an open item, named by its label, case and spaces aside", () => {
    expect(cleanAnswerGroups([{ item: "  post DATE ", options: ["Thu 3 Dec", "Sat 5 Dec"] }], open)).toEqual([
      { itemId: "header.postDate", label: "Post date", options: ["Thu 3 Dec", "Sat 5 Dec"] },
    ]);
  });

  it("drops an item that is not open, a repeat, a confirmation and a group with nothing to offer", () => {
    const raw = [
      { item: "Region", options: ["Kerala"] },
      { item: "Purpose", options: ["Brand awareness"] },
      { item: "Purpose", options: ["Launch"] },
      { item: "To confirm", options: ["Yes"] },
      { item: "Disclaimers", options: ["", "  "] },
    ];
    expect(cleanAnswerGroups(raw, open)).toEqual([{ itemId: "context.purpose", label: "Purpose", options: ["Brand awareness"] }]);
  });

  it("orders groups as the open list does, and keeps three groups of three options at most", () => {
    const raw = [
      { item: "Disclaimers", options: ["None apply"] },
      { item: "Setting and camera", options: ["a", "b", "c", "d"] },
      { item: "Purpose", options: ["p"] },
      { item: "Post date", options: ["Thu 3 Dec"] },
    ];
    const out = cleanAnswerGroups(raw, open);
    expect(out.map((g) => g.label)).toEqual(["Post date", "Purpose", "Setting and camera"]);
    expect(out[2].options).toEqual(["a", "b", "c"]);
  });

  it("reads anything that is not a list of groups as none", () => {
    expect(cleanAnswerGroups(undefined, open)).toEqual([]);
    expect(cleanAnswerGroups("Post date", open)).toEqual([]);
    expect(cleanAnswerGroups([null, "x", { item: 3, options: "y" }], open)).toEqual([]);
  });
});

describe("stillOpen", () => {
  it("drops a group whose item has been settled since", () => {
    const groups = cleanAnswerGroups([{ item: "Post date", options: ["Thu 3 Dec"] }, { item: "Purpose", options: ["p"] }], open);
    expect(stillOpen(groups, open.slice(1)).map((g) => g.label)).toEqual(["Purpose"]);
  });
});

describe("answersMessage", () => {
  it("writes one line per pick, in the groups' order, each naming its item", () => {
    const groups = cleanAnswerGroups([{ item: "Post date", options: ["Sat 5 Dec"] }, { item: "Purpose", options: ["Brand awareness"] }, { item: "Disclaimers", options: ["None apply"] }], open);
    expect(answersMessage(groups, { "context.purpose": "Brand awareness", "header.postDate": "Sat 5 Dec" })).toBe("Post date: Sat 5 Dec\nPurpose: Brand awareness");
    expect(answersMessage(groups, {})).toBe("");
  });
});
