import { describe, expect, it } from "vitest";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { REEL_FLOW_SYSTEM, buildFlowUser, rawFlowSchema, reelFlowPrompt } from "../reel-flow";

const r = reel({ shots: [shot(2, { position: 1 }, { seconds: 4, begins: "Begin two", line: "Line two" }), shot(1, { position: 0 }, { seconds: 2, begins: "Begin one", line: "Line one" })] });
const input = { reel: r, maySay: ["Dermatologist tested"], rules: ["Show the face."], details: [{ name: "What it is", value: "A night cream" }] };

describe("the flow prompt", () => {
  it("lists the shots by position with seconds, word limit, begins and line", () => {
    const user = buildFlowUser(input);
    expect(user).toContain("Its 2 shots, in their order now:");
    expect(user.indexOf("1. 2 s (at most 5 words)")).toBeGreaterThan(-1);
    expect(user.indexOf("2. 4 s (at most 10 words)")).toBeGreaterThan(user.indexOf("1. 2 s"));
    expect(user).toContain("begins: Begin one");
    expect(user).toContain("line: Line two");
    expect(user).toContain("Dermatologist tested");
    expect(user).toContain("Show the face.");
  });
  it("states the pace and names its prompt", () => {
    expect(REEL_FLOW_SYSTEM).toContain("about 2.5 words a second");
    expect(reelFlowPrompt.id).toBe("reel-flow");
    expect(rawFlowSchema.safeParse({}).success).toBe(false);
  });
});
