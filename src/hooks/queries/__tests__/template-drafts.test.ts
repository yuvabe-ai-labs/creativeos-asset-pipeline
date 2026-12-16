import { describe, expect, it } from "vitest";
import { ApiError } from "@/services/read-json";
import type { DraftStatus } from "@/lib/templates/draft/types";
import { draftPollMs, isDraftLost, retryDraftStatus } from "../template-drafts";

const running = { status: "running" } as DraftStatus;
const done = { status: "succeeded" } as DraftStatus;
const gone = new ApiError("Not found", 404);
const blip = new ApiError("Server error", 500);

describe("following a reading", () => {
  it("polls while the reading runs", () => expect(draftPollMs(running, null)).toBe(1500));
  it("stops when it ends", () => expect(draftPollMs(done, null)).toBe(false));
  it("keeps polling through a failed check: the reading itself is still running", () => {
    expect(draftPollMs(running, blip)).toBe(1500);
    expect(draftPollMs(undefined, new Error("Failed to fetch"))).toBe(1500);
  });
  it("stops only when the reading can no longer be found", () => expect(draftPollMs(undefined, gone)).toBe(false));
  it("calls a reading lost only on not-found, never on a failed check", () => {
    expect(isDraftLost(gone)).toBe(true);
    expect(isDraftLost(blip)).toBe(false);
    expect(isDraftLost(null)).toBe(false);
  });
  it("does not ask again for a reading that is not there", () => {
    expect(retryDraftStatus(0, gone)).toBe(false);
    expect(retryDraftStatus(0, blip)).toBe(true);
    expect(retryDraftStatus(1, blip)).toBe(false);
  });
});
