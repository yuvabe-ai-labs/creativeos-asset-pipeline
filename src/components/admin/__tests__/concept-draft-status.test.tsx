import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDraftStatus } from "../templates/concept-draft-status";

describe("ConceptDraftStatus", () => {
  it("says what the reading is doing, live, with a way to carry on by hand", () => {
    const status = renderToStaticMarkup(<ConceptDraftStatus lines={[{ text: "Opened the video", state: "done" }, { text: "Watching the video…", state: "running" }]} live onFillByHand={() => {}} />);
    expect(status).toContain("Opened the video");
    expect(status).toContain("Watching the video…");
    expect(status).toContain('aria-live="polite"');
    expect(status).toContain("Fill it in by hand");
    expect(status).toContain("You can leave this page; the draft will be here when you come back.");
  });
  it("keeps a failed line and offers another try instead", () => {
    const failed = renderToStaticMarkup(<ConceptDraftStatus lines={[{ text: "Couldn't read the video. Fill the concept in by hand, or try again.", state: "failed" }]} live={false} onFillByHand={() => {}} onTryAgain={() => {}} />);
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("You can leave this page");
  });
});
