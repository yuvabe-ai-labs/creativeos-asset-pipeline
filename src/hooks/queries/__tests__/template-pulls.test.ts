import { describe, expect, it } from "vitest";
import { ApiError } from "@/services/read-json";
import type { PullStatus } from "@/lib/templates/pull/types";
import { pullPollMs, templatePullKeys } from "../template-pulls";

const running = { status: "running" } as PullStatus;
const done = { status: "succeeded" } as PullStatus;
const failed = { status: "failed" } as PullStatus;
const gone = new ApiError("Not found", 404);
const blip = new ApiError("Server error", 500);

describe("following a pull", () => {
  it("polls while the pull runs, and before its first answer", () => {
    expect(pullPollMs(running, null)).toBe(1500);
    expect(pullPollMs(undefined, null)).toBe(1500);
  });
  it("stops when it ends", () => {
    expect(pullPollMs(done, null)).toBe(false);
    expect(pullPollMs(failed, null)).toBe(false);
  });
  it("keeps polling through a failed check", () => expect(pullPollMs(running, blip)).toBe(1500));
  it("stops when the pull can no longer be found", () => expect(pullPollMs(undefined, gone)).toBe(false));
  it("keys a pull by its job", () => expect(templatePullKeys.status("j1")).toEqual(["template-pull", "j1"]));
});
