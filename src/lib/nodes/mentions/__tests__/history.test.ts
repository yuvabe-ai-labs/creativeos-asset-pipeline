import { describe, it, expect } from "vitest";
import { pictureHistory, historyLabel, plainInstruction } from "../history";

describe("pictureHistory (D620)", () => {
  it("reads what a picture was made from, from the chips in its first instruction", () => {
    const h = pictureHistory([
      "Create a real scene using the storyboard @[Composite: S3 · PAYOFF — storyboard](s3) kiran @[Avatar: Kiran](a1) @[Product: Buta-8 pack](p1) at @[Location: Kitchen](l1) like @[File: ref.png](f1)",
    ])!;
    expect(h.madeFrom).toEqual(["storyboard S3 · PAYOFF", "Kiran (avatar)", "Buta-8 pack (product)", "Kitchen (location)", 'a picture "ref.png"']);
    expect(h.asked).toBe("Create a real scene using the storyboard S3 · PAYOFF — storyboard kiran Kiran Buta-8 pack at Kitchen like ref.png");
    expect(h.avatars).toEqual(["Kiran"]);
  });

  it("keeps the first instruction that names a picture, then the last two edits", () => {
    const h = pictureHistory(["a plain first try", "rina @[Avatar: Rina](a1) runs backstage", "brighter", "remove the bangles", "remove the bangles", "wider frame"])!;
    expect(h.asked).toBe("rina Rina runs backstage Then edited: remove the bangles; wider frame");
    expect(h.avatars).toEqual(["Rina"]);
  });

  it("folds an avatar's sheet into its person and lists two avatars apart", () => {
    expect(pictureHistory(["@[Avatar sheet: Ajai sheet](a1:sheet) beside @[Avatar: Swetha](a2)"])!.avatars).toEqual(["Ajai", "Swetha"]);
  });

  it("is null with no instruction, and cuts a long one", () => {
    expect(pictureHistory([])).toBeNull();
    expect(pictureHistory(["  "])).toBeNull();
    expect(pictureHistory(["x".repeat(400)])!.asked.length).toBe(220);
  });

  it("writes the label's tail", () => {
    expect(historyLabel(pictureHistory(["@[Avatar: Kiran](a1) picks the pack"]))).toBe(' · made from: Kiran (avatar) · asked for: "Kiran picks the pack"');
    expect(historyLabel(pictureHistory(["recolor the background"]))).toBe(' · asked for: "recolor the background"');
    expect(historyLabel(null)).toBe("");
    expect(plainInstruction("a@[Product: Jar](p1)b")).toBe("a Jar b");
  });
});
