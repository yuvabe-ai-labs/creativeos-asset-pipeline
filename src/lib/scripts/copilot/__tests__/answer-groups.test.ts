import { describe, it, expect } from "vitest";
import reel06 from "@/lib/scripts/fixtures/reel-06.json";
import { scriptDocSchema } from "@/lib/scripts/schema";
import { answerGroupsFor, answersMessage, cleanAnswerGroups, stillOpen } from "../answer-groups";
import { fillToFinal, POST_DATE_ITEM_ID } from "../fill-to-final";
import { EMPTY_BRIEF, EMPTY_NOTES, type AnswerGroup, type GenerateState, type OpenItem } from "../schema";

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

describe("answerGroupsFor (D613)", () => {
  type Msg = GenerateState["messages"][number];
  const msg = (role: "user" | "assistant", content: string, answers?: AnswerGroup[]): Msg => ({ id: `m-${content}`, role, content, card: null, suggestions: [], answers, createdAt: "t" });
  const state = (docJson: unknown, messages: Msg[] = [], stage: "generate" | "visualise" = "generate"): GenerateState => {
    const doc = docJson ? scriptDocSchema.parse(docJson) : null;
    return {
      script: { id: "s1", clientId: "c1", stage, doc, brief: EMPTY_BRIEF, notes: EMPTY_NOTES, docVersion: 1, createdAt: "t", updatedAt: "t" },
      messages, openItems: fillToFinal(doc, EMPTY_NOTES), avatars: [], formats: [],
    };
  };
  const noDate = { ...reel06, header: { ...reel06.header, postDate: "" } };
  const gappy = { ...noDate, context: { ...reel06.context, purpose: "" } };
  const giveDate = { label: "I'll give a date", fill: "Post date: " };
  const dates: AnswerGroup = { itemId: POST_DATE_ITEM_ID, label: "Post date", options: ["Thu 3 Dec", "Sat 5 Dec"] };
  const purpose: AnswerGroup = { itemId: "context.purpose", label: "Purpose", options: ["Brand awareness"] };

  it("names the open post date by the id the date option looks for", () => {
    expect(fillToFinal(scriptDocSchema.parse(noDate), EMPTY_NOTES)[0].id).toBe(POST_DATE_ITEM_ID);
  });

  it("shows the newest reply's groups, with a way to type a date beside the dates proposed", () => {
    expect(answerGroupsFor(state(gappy, [msg("user", "UGC"), msg("assistant", "Done.", [dates, purpose])]))).toEqual([
      { itemId: POST_DATE_ITEM_ID, label: "Post date", options: [{ label: "Thu 3 Dec" }, { label: "Sat 5 Dec" }, giveDate] },
      { itemId: "context.purpose", label: "Purpose", options: [{ label: "Brand awareness" }] },
    ]);
  });

  it("asks the post date even when the copilot proposed nothing, while it is the first thing open", () => {
    expect(answerGroupsFor(state(gappy, [msg("assistant", "Done.", [purpose])])).map((g) => g.label)).toEqual(["Post date", "Purpose"]);
    expect(answerGroupsFor(state(noDate))).toEqual([{ itemId: POST_DATE_ITEM_ID, label: "Post date", options: [giveDate] }]);
    const regionFirst = { ...noDate, header: { ...noDate.header, region: "" } };
    expect(answerGroupsFor(state(regionFirst))).toEqual([]);
  });

  it("drops a group the person has settled by hand since the reply", () => {
    const settled = { ...reel06, context: { ...reel06.context, purpose: "" } };
    expect(answerGroupsFor(state(settled, [msg("assistant", "Done.", [dates, purpose])])).map((g) => g.label)).toEqual(["Purpose"]);
  });

  it("looks back no further than the person's last message", () => {
    expect(answerGroupsFor(state(gappy, [msg("assistant", "Done.", [purpose]), msg("user", "Purpose: Brand awareness")])).map((g) => g.label)).toEqual(["Post date"]);
    expect(answerGroupsFor(state(gappy, [msg("assistant", "Done.", [purpose]), msg("assistant", "Applied.")])).map((g) => g.label)).toEqual(["Post date", "Purpose"]);
  });

  it("shows none at Visualise or before there is a draft", () => {
    expect(answerGroupsFor(state(gappy, [msg("assistant", "Done.", [purpose])], "visualise"))).toEqual([]);
    expect(answerGroupsFor(state(null))).toEqual([]);
  });
});
