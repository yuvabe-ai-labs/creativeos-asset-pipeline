import { describe, expect, it } from "vitest";
import { connectionRefusal, handDrawnRefusal } from "../connection-rules";
import { CONNECT_WHILE_GENERATING, CONNECT_WITHOUT_TAKE } from "@/lib/editor/rules";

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
  it("refuses a loop with the exact sentence", () => {
    const nodes = [n("a", "prompt"), n("b", "prompt"), n("c", "prompt")];
    const edges = [{ source: "a", target: "b" }, { source: "b", target: "c" }];
    expect(connectionRefusal(nodes[2], nodes[0], nodes, edges)).toBe("That connection would create a loop.");
  });
  it("leaves the cycle to connectionRefusal: the drag check stays permissive", () => {
    const nodes = [n("a", "prompt"), n("b", "prompt"), n("c", "prompt")];
    const edges = [{ source: "a", target: "b" }, { source: "b", target: "c" }];
    expect(handDrawnRefusal(nodes[2], nodes[0], nodes, edges)).toBeNull();
  });
  it("refuses an Editor connection from a clip with no take, or one still generating", () => {
    const nodes = [n("v", "video-gen"), n("e", "editor")];
    expect(connectionRefusal(nodes[0], nodes[1], nodes, [])).toBe(CONNECT_WITHOUT_TAKE);
    const done = [{ id: "v", type: "video-gen", data: { parsed: "https://s/a.mp4" } }, nodes[1]];
    expect(connectionRefusal(done[0], done[1], done, [])).toBeNull();
    expect(connectionRefusal(done[0], done[1], done, [], () => true)).toBe(CONNECT_WHILE_GENERATING);
  });
});
