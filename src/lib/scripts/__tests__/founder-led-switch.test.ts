import { describe, it, expect, vi } from "vitest";

// D643 — the real switch, which is off in the app (vitest.setup.ts turns it on for other tests).
vi.unmock("@/lib/scripts/script-types");

import { FOUNDER_LED_ENABLED, liveScriptType } from "../script-types";
import { writeField } from "../copilot/fields";
import { EMPTY_NOTES } from "../copilot/schema";
import { storyForCuts } from "@/lib/nodes/multishot-story";
import { scriptCopilotPrompt } from "@/prompts/script-copilot";
import { reel01Doc } from "../visualise/__tests__/fixtures";

describe("founder-led switched off (D643)", () => {
  it("is off in the app", () => {
    expect(FOUNDER_LED_ENABLED).toBe(false);
    expect(liveScriptType("founder-led")).toBeNull();
  });

  it("refuses to set a script type", () => {
    const r = writeField(reel01Doc(), EMPTY_NOTES, { kind: "scriptType" }, "Founder-led");
    expect(r).toEqual({ error: "Script types aren't available yet." });
  });

  it("gives the multishot writer no type rules and no manners for a script already typed", () => {
    const people = { cast: [{ id: "a", name: "Asha", isLead: true, manner: "Calm.", description: "", avatarId: null, look: "", voice: "" }], onScreen: [["a"]], scriptType: "founder-led" as const };
    const story = storyForCuts({ cutIds: ["c1"], shotIndexes: [0], scriptShots: [{ label: "S1", text: "x" }], purpose: "", people });
    expect(story.scriptType).toBeNull();
    expect(story.manners).toEqual([]);
  });

  it("leaves the founder-led rules out of the copilot's draft and edits", () => {
    expect(scriptCopilotPrompt.tasks.draft).not.toContain("A Founder-led reel");
    expect(scriptCopilotPrompt.tasks.edit).not.toContain("When the script type is founder-led");
  });
});
