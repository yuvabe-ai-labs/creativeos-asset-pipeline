import { describe, expect, it } from "vitest";
import { ideasLines, isIdeasLive } from "../view";
import type { IdeasStatus } from "../types";

const status = (over: Partial<IdeasStatus>): IdeasStatus => ({ status: "running", phase: null, error: null, ideas: [], ...over });

describe("ideasLines", () => {
  it("shows the first step from the moment of the press", () => {
    expect(ideasLines(undefined, true)).toEqual([{ text: "Reading the concept and the product…", state: "running" }]);
  });
  it("shows nothing before anything was asked", () => {
    expect(ideasLines(undefined, false)).toEqual([]);
  });
  it("keeps the finished step and moves the current one", () => {
    expect(ideasLines(status({ phase: "Writing ideas…" }), false)).toEqual([
      { text: "Read the concept and the product", state: "done" }, { text: "Writing ideas…", state: "running" }]);
  });
  it("shows the job's own sentence when it failed, and nothing once the ideas are on the page", () => {
    expect(ideasLines(status({ status: "failed", error: 'Add more answers to "Concern" on the product to get ideas.' }), false))
      .toEqual([{ text: 'Add more answers to "Concern" on the product to get ideas.', state: "failed" }]);
    expect(ideasLines(status({ status: "succeeded" }), false)).toEqual([]);
  });
  it("is live only while queued or running", () => {
    expect([isIdeasLive(status({ status: "queued" })), isIdeasLive(status({ status: "succeeded" })), isIdeasLive(undefined)]).toEqual([true, false, false]);
  });
});
