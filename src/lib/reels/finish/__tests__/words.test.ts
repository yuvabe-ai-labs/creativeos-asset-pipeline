import { describe, expect, it } from "vitest";
import { captionWords } from "../words";

// From the heard words to the words drawn (D732, D733): the run and the board's preview share this.
const said = (text: string) => text.split(" ").map((t, i) => ({ text: t, start: i * 0.4, end: i * 0.4 + 0.3 }));
const SCRIPT = ["Try DermDoc today"];

describe("the caption words of a clip", () => {
  it("take the script's spelling, and keep their own times", () => {
    expect(captionWords(said("try dermdoc today"), SCRIPT, 20)).toEqual({ shown: said("Try DermDoc today"), leftOut: [] });
  });
  it("leave out a word the script does not have, and name it", () => {
    const { shown, leftOut } = captionWords(said("try um dermdoc today"), SCRIPT, 20);
    expect(shown.map((w) => w.text)).toEqual(["Try", "DermDoc", "today"]);
    expect(shown.map((w) => w.start)).toEqual([0, 0.8, 1.2000000000000002]);
    expect(leftOut).toEqual(["um"]);
  });
  it("drop a word timed at or after the clip's end, without naming it", () => {
    const late = [...said("try dermdoc today"), { text: "bye", start: 20, end: 20.3 }];
    expect(captionWords(late, SCRIPT, 20)).toEqual({ shown: said("Try DermDoc today"), leftOut: [] });
  });
  it("with no script kept, are the words as heard", () => {
    expect(captionWords(said("anything um at all"), [], 20)).toEqual({ shown: said("anything um at all"), leftOut: [] });
  });
});
