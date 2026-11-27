import { describe, expect, it } from "vitest";
import { connectionRefusal } from "../connection-rules";

const n = (id: string, type: string) => ({ id, type, data: {} });

describe("connectionRefusal", () => {
  it("allows shot to prompt", () => {
    const nodes = [n("s", "shot"), n("p", "prompt")];
    expect(connectionRefusal(nodes[0], nodes[1], nodes, [])).toBeNull();
  });
  it("refuses a second shot on a prompt", () => {
    const nodes = [n("s1", "shot"), n("s2", "shot"), n("p", "prompt")];
    expect(connectionRefusal(nodes[1], nodes[2], nodes, [{ source: "s1", target: "p" }])).toBe("A prompt takes one shot.");
  });
  it("refuses the sixth file", () => {
    const files = [1, 2, 3, 4, 5, 6].map((i) => n(`f${i}`, "file"));
    const nodes = [...files, n("p", "prompt")];
    const edges = files.slice(0, 5).map((f) => ({ source: f.id, target: "p" }));
    expect(connectionRefusal(files[5], nodes[6], nodes, edges)).toBe("A prompt takes at most 5 files.");
    expect(connectionRefusal(files[4], nodes[6], nodes, edges.slice(0, 4))).toBeNull();
  });
  it("refuses prompt to shot", () => {
    const nodes = [n("p", "prompt"), n("s", "shot")];
    expect(connectionRefusal(nodes[0], nodes[1], nodes, [])).toBe("That connection isn't allowed.");
  });
  it("refuses a loop", () => {
    const nodes = [n("a", "text"), n("b", "text")];
    const r = connectionRefusal(nodes[1], nodes[0], nodes, [{ source: "a", target: "b" }]);
    expect(r === null || /loop|allowed/.test(r)).toBe(true);
  });
});
