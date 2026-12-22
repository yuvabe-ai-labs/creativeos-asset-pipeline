import { describe, expect, it, vi } from "vitest";
import { buildChangeUser } from "@/prompts/reel-shot-change";
import { reel } from "../../__tests__/fixtures";
import { NOTE_NOT_FOLLOWED } from "../../constants";
import { changeShot, cleanChange } from "../change";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/image-analysis/gemini", () => ({ generateStructured: vi.fn() }));

const r = reel();
const s = r.shots[1];
/** What the model sends back when it changes nothing. */
const same = () => ({ refused: "", happens: s.text.happens, framing: s.text.framing, movement: s.text.movement, product: s.text.product,
  begins: s.text.begins, camera: s.text.camera, light: s.text.light, sound: s.text.sound, line: s.text.line });

describe("changing a shot from a note", () => {
  it("keeps only the words the note changed, trimmed", () => {
    const out = cleanChange({ ...same(), happens: "  She pumps it into her palm.  ", movement: "One press into the palm" }, r, s);
    expect(out).toEqual({ changes: { happens: "She pumps it into her palm.", movement: "One press into the palm" } });
  });
  it("never changes the shot's label, job, seconds or speaker, and an emptied word keeps what it had", () => {
    const out = cleanChange({ ...same(), framing: "   ", label: "OUTRO", job: "x", seconds: 9 } as never, r, s);
    expect(out).toEqual({ changes: {} });
  });
  it("cuts a word to what a shot keeps", () => {
    const out = cleanChange({ ...same(), happens: "x".repeat(900) }, r, s);
    expect("changes" in out && out.changes.happens).toHaveLength(600);
  });
  it("a line taken out takes its speaker with it; a silent reel never gains a line", () => {
    expect(cleanChange({ ...same(), line: "" }, r, s)).toEqual({ changes: { line: "", speaker: "" } });
    const quiet = reel({ sound: "music" });
    const q = { ...quiet.shots[1], text: { ...quiet.shots[1].text, line: "", speaker: "" } };
    expect(cleanChange({ ...same(), line: "Now she speaks" }, quiet, q)).toEqual({ changes: {} });
  });
  it("is refused with the model's reason, or a plain sentence when it gives none worth showing", () => {
    expect(cleanChange({ ...same(), refused: " That would claim a result the product may not claim. ", happens: "changed" }, r, s))
      .toEqual({ refused: "That would claim a result the product may not claim." });
    for (const none of ["none", "No", " n/a "]) expect(cleanChange({ ...same(), refused: none, happens: "changed" }, r, s)).toEqual({ changes: { happens: "changed" } });
    expect(NOTE_NOT_FOLLOWED).toBe("That change can't be made to this shot.");
  });
  it("asks the model with the note, this shot's words, the rules and what a reel may say", async () => {
    const generate = vi.fn(async () => ({ ...same(), happens: "New" }));
    const input = { reel: r, maySay: ["Dermatologist tested"], rules: ["No before and after"], details: [{ name: "What it is", value: "A cleanser" }] };
    const out = await changeShot(s, "Pump into the palm, not onto the face", input, { generate: generate as never });
    expect(out).toEqual({ changes: { happens: "New" } });
    const user = buildChangeUser({ ...input, shot: s, note: "Pump into the palm, not onto the face" });
    expect((generate.mock.calls[0] as never as [{ parts: Array<{ text: string }> }])[0].parts[0].text).toBe(user);
    for (const part of ["Pump into the palm, not onto the face", s.text.happens, s.text.movement, "No before and after", "Dermatologist tested", "A cleanser"]) expect(user).toContain(part);
  });
});
