import { describe, it, expect, vi } from "vitest";
import { scriptDocSchema } from "@/lib/scripts/schema";
import { totalSeconds } from "@/lib/scripts/timeline";
import { acceptProposal, prepareTurn } from "../turn";
import { applyOps } from "../ops";
import { fillToFinal } from "../fill-to-final";
import { writeField } from "../fields";
import { suggestionsFor } from "../suggestions";
import { openItemsLine } from "../brief";
import { editProblems } from "../edit-check";
import { shotChanges } from "../shot-changes";
import { EMPTY_BRIEF, EMPTY_NOTES, type GenerateScript, type GenerateState, type ProposalCard, type ScriptMessage } from "../schema";
import type { CopilotContext } from "../context";
import type { EditOp } from "../output";
import type { StructuredCall } from "../model";

// D687 — a script a team worked on in production (Dec 2026): "trim it to 15 seconds" came back with
// the same lengths before and after, and "remove the VO" failed or was asked for again.

const LINES = ["Humid day. Skin feels oily but still needs moisture", "Meet Peach Milk Gel Moisturiser.", "2% Pro-Ceramide. Hydrates without feeling heavy or sticky.", "Apply after every wash. Peach Milk."];
const docOf = (lengths: number[], vos = LINES) => scriptDocSchema.parse({
  header: { reelNumber: 1, title: "The Gel", format: "product video", region: "India", postDate: "TBD", theme: "", aspect: "vertical", targetLength: "15 seconds", production: "Studio" },
  context: { purpose: "p", settingAndCamera: "s", disclaimers: "None apply.", watchOuts: ["w"] },
  cast: [{ id: "narrator", name: "Narrator", description: "A voice", avatarId: null, isLead: true }],
  shots: lengths.map((lengthSeconds, i) => ({ id: `s0${i + 1}`, beat: ["HOOK", "INTRO", "PROOF", "OUTRO"][i], lengthSeconds, visual: `v${i}`, vo: vos[i], onScreenText: `t${i}`, onScreen: [] })),
});
const doc = docOf([6, 5, 5, 5]);
const op = (o: Partial<EditOp> & Pick<EditOp, "op">): EditOp => ({
  path: null, value: null, shotId: null, afterShotId: null, shot: null, second: null, list: null, cast: null, itemId: null, product: null, location: null, ...o,
});
const set = (id: string, field: string, value: string | null) => op({ op: "set_field", path: `shots.${id}.${field}`, value });
const lengths = (...ls: number[]) => ls.map((l, i) => set(`s0${i + 1}`, "lengthSeconds", String(l)));
const gen = { newShotId: (() => { let n = 0; return () => `new${++n}`; })(), avatarIds: new Set<string>() };
const written = (d = doc): GenerateScript => ({ id: "s", clientId: "c", stage: "generate", doc: d, brief: { ...EMPTY_BRIEF, phase: "written" }, notes: EMPTY_NOTES, docVersion: 1, createdAt: "t", updatedAt: "t" });
const ctx: CopilotContext = { clientName: "Brand", kbText: "KB", hasKb: true, library: [], avatars: [], today: "Tue 22 Dec 2026", signals: { brief: "", digest: "", list: [], all: [] } };
const msg = (role: "user" | "assistant", content: string): ScriptMessage => ({ id: content, role, content, card: null, suggestions: [], createdAt: "t" });

async function turn(answers: object[], script = written(), history: ScriptMessage[] = []) {
  const call = vi.fn(async () => {
    const next = answers.shift();
    if (!next) throw new Error("no answer left");
    return { reply: "Trimmed it.", suggestions: [], answers: [], research: null, lengthAsk: null, ...next };
  });
  const apply = await prepareTurn({ script, ctx, text: "trim it", history }, { call: call as unknown as StructuredCall, newShotId: gen.newShotId });
  const out = apply(script);
  if ("error" in out) throw new Error(out.error);
  return { call, reply: out.result[0], patch: out.patch };
}

describe("a length someone asks for is kept", () => {
  it("applies 4, 3, 4 and 4 seconds as asked, whatever the lines are", () => {
    const r = applyOps(doc, EMPTY_NOTES, lengths(4, 3, 4, 4), gen);
    expect(r.ok && r.doc.shots.map((s) => s.lengthSeconds)).toEqual([4, 3, 4, 4]);
  });

  it("never moves a length typed by hand when the copilot later changes something else in the shot", () => {
    const typed = writeField(doc, EMPTY_NOTES, { kind: "shot", shotId: "s01", field: "lengthSeconds" }, "3 sec");
    if ("error" in typed || !typed.doc) throw new Error("refused");
    const r = applyOps(typed.doc, EMPTY_NOTES, [set("s01", "onScreenText", "NEW")], gen);
    expect(r.ok && r.doc.shots[0].lengthSeconds).toBe(3);
  });

  it.each(["3", "3s", "3 s", "3 sec", "3 seconds"])("reads %s typed as a length", (value) => {
    expect(writeField(doc, EMPTY_NOTES, { kind: "shot", shotId: "s01", field: "lengthSeconds" }, value)).toMatchObject({ doc: { shots: [{ lengthSeconds: 3 }, {}, {}, {}] } });
  });

  it.each(["", "s", "3-4", "0"])("refuses %j as a length", (value) => {
    expect(writeField(doc, EMPTY_NOTES, { kind: "shot", shotId: "s01", field: "lengthSeconds" }, value)).toHaveProperty("error");
  });
});

describe("trimming a reel to a length", () => {
  const short = [set("s01", "vo", "Humid day? Skin still needs moisture."), set("s03", "vo", "2% Pro-Ceramide. Never heavy or sticky.")];

  it("shows the real before and after, and states the real total", async () => {
    const { call, reply } = await turn([{ ops: [...lengths(3, 4, 4, 4), ...short], lengthAsk: { seconds: 15, keepVo: false } }]);
    expect(call).toHaveBeenCalledTimes(1);
    const card = reply.card as ProposalCard;
    expect(card.before.map((s) => s.lengthSeconds)).toEqual([6, 5, 5, 5]);
    expect(card.after.map((s) => s.lengthSeconds)).toEqual([3, 4, 4, 4]);
    expect(reply.content).toBe("Trimmed it.\n\nThe shots add up to 15 s.\n\nIt changes 4 shots. Here they are before and after; nothing changes until you accept it.");
    const accepted = acceptProposal(written(), card, gen);
    expect("patch" in accepted && accepted.patch?.doc && totalSeconds(accepted.patch.doc.shots)).toBe(15);
  });

  it("sends the edit back once when the sum is wrong or a line no longer fits, saying what is wrong", async () => {
    const { call, reply } = await turn([
      { ops: lengths(3, 5, 5, 5), lengthAsk: { seconds: 15, keepVo: false } },
      { ops: [...lengths(3, 4, 4, 4), ...short], lengthAsk: { seconds: 15, keepVo: false } },
    ]);
    expect(call).toHaveBeenCalledTimes(2);
    const again = (vi.mocked(call).mock.calls as unknown as [{ user: string }][])[1][0].user;
    expect(again).toContain("The person asked for 15 s in all. After your operations the shots are 3 s + 5 s + 5 s + 5 s = 18 s.");
    expect(again).toContain("S1's vo is 9 words, but its 3 s hold about 7.");
    expect((reply.card as ProposalCard).after.map((s) => s.lengthSeconds)).toEqual([3, 4, 4, 4]);
  });

  it("keeps the VO when asked to, without sending the edit back, and names the lines that are tight", async () => {
    const { call, reply } = await turn([{ ops: lengths(3, 4, 4, 4), lengthAsk: { seconds: 15, keepVo: true } }]);
    expect(call).toHaveBeenCalledTimes(1);
    expect(reply.content).toContain("This line may be too long for its shot: S1 (9 words in 3 s). I kept the lengths as they are.");
  });

  it("says so when it still misses the length, instead of claiming it", async () => {
    const miss = { ops: lengths(5, 4, 5, 4), lengthAsk: { seconds: 15, keepVo: true } };
    const { reply } = await turn([miss, miss]);
    expect(reply.content).toContain("The shots add up to 18 s, not the 15 s you asked for.");
  });

  it("uses the first answer when the correction fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { patch, reply } = await turn([{ ops: lengths(3, 5, 5, 5), lengthAsk: { seconds: 15, keepVo: true } }]);
    expect(patch?.doc?.shots.map((s) => s.lengthSeconds)).toEqual([3, 5, 5, 5]);
    expect(reply.content).toContain("The shots add up to 18 s, not the 15 s you asked for.");
    log.mockRestore();
  });
});

describe("an edit that changes nothing", () => {
  it("is said plainly, with no card", async () => {
    const { reply, patch } = await turn([{ ops: lengths(6, 5, 5, 5) }]);
    expect(patch).toBeNull();
    expect(reply.card).toBeNull();
    expect(reply.content).toMatch(/^The script already reads that way, so nothing was changed\./);
  });

  it("counts and shows only the shots that differ", async () => {
    const { reply } = await turn([{ ops: lengths(6, 5, 4, 4) }]);
    expect((reply.card as ProposalCard).after.map((s) => s.id)).toEqual(["s03", "s04"]);
    expect(reply.content).toContain("It changes 2 shots.");
  });

  it("still counts a shot that only moved", () => {
    const r = applyOps(doc, EMPTY_NOTES, [op({ op: "move_shot", shotId: "s04", afterShotId: null })], gen);
    expect(r.ok && r.touchedShotIds).toEqual(["s04"]);
  });
});

describe("no VO and no on-screen text", () => {
  it("removes a line or a card when the value comes back empty or missing, and asks for neither", () => {
    const r = applyOps(doc, EMPTY_NOTES, [set("s01", "vo", null), set("s02", "onScreenText", null), set("s03", "vo", "")], gen);
    if (!r.ok) throw new Error(r.error);
    expect([r.doc.shots[0].vo, r.doc.shots[1].onScreenText, r.doc.shots[2].vo]).toEqual(["", "", ""]);
    expect(fillToFinal(r.doc, EMPTY_NOTES).map((o) => o.id)).toEqual(["length"]);
  });

  it("still refuses a missing value anywhere else, so nothing is wiped by accident", () => {
    expect(applyOps(doc, EMPTY_NOTES, [set("s01", "visual", null)], gen)).toMatchObject({ ok: false });
  });
});

describe("shots added in one edit", () => {
  const shot = { beat: "STEP", lengthSeconds: 2, visual: "New.", vo: "", onScreenText: "", onScreen: [], voSpeaker: "", products: [], location: "" };
  it("can follow one another by the names the copilot gave them", () => {
    const r = applyOps(doc, EMPTY_NOTES, [
      op({ op: "insert_shot", shotId: "a", afterShotId: "s01", shot: { ...shot, visual: "A" } }),
      op({ op: "insert_shot", shotId: "b", afterShotId: "a", shot: { ...shot, visual: "B" } }),
      set("b", "onScreenText", "Card"),
    ], gen);
    if (!r.ok) throw new Error(r.error);
    expect(r.doc.shots.map((s) => s.visual)).toEqual(["v0", "A", "B", "v1", "v2", "v3"]);
    expect(r.doc.shots[2].onScreenText).toBe("Card");
  });
});

describe("nothing is asked twice in a thread", () => {
  const noDate = { ...docOf([4, 3, 4, 4]), header: { ...doc.header, postDate: "", region: "" } };
  const open = fillToFinal(noDate, EMPTY_NOTES);

  it("moves on to the next item, then points at the list", () => {
    const region = msg("assistant", "Imported. First: What's the region for this reel?");
    const date = msg("assistant", "Next: What's the post date for this reel?");
    expect(openItemsLine(open, false, [region, msg("user", "shorter hook")])).toBe("2 things to settle before it's final. Next: What's the post date for this reel?");
    expect(openItemsLine(open, false, [region, date])).toBe("2 things are still open, listed under the script.");
  });

  it("offers the confirm chip after the import and while the person confirms, not under every later reply", () => {
    const state = (messages: ScriptMessage[]): GenerateState => ({
      script: { ...written(), notes: { brief: "", confirmations: [{ id: "g1", text: "Check it.", confirmed: false }] } }, messages, openItems: [], avatars: [], formats: [],
    });
    const labels = (...m: ScriptMessage[]) => suggestionsFor(state(m)).map((s) => s.label);
    expect(labels(msg("user", "paste"), msg("assistant", "Imported Reel 01."))).toEqual(["Confirm: Check it."]);
    expect(labels(msg("user", "Yes, confirmed: another"), msg("assistant", "Confirmed."))).toEqual(["Confirm: Check it."]);
    expect(labels(msg("user", "trim it to 15 s"), msg("assistant", "Trimmed."))).toEqual([]);
  });
});

describe("shotChanges", () => {
  it("marks what changed, and names a change the card has no line for", () => {
    const [before] = doc.shots;
    const c = shotChanges(before, { ...before, lengthSeconds: 3, vo: "", products: ["gel"], voSpeaker: "narrator" });
    expect([...c.fields]).toEqual(["lengthSeconds", "vo"]);
    expect(c.others).toEqual(["products"]);
    expect(shotChanges(undefined, before).fields.size).toBe(0);
  });
});

describe("a line with a number in it", () => {
  it("tells the copilot its digits count as words, so it can shorten the line enough", () => {
    const d = docOf([6, 5, 5, 5], ["Add one tablespoon of Brand365 per person.", "", "", ""]);
    const [problem] = editProblems({ ops: lengths(3), lengthAsk: { seconds: 18, keepVo: false } }, d, EMPTY_NOTES, gen);
    expect(problem).toContain("S1's vo is 10 words as said (each digit counts as a word), but its 3 s hold about 7.");
  });
});
