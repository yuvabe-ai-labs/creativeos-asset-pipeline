import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDraftNotes } from "../templates/concept-draft-notes";
import { leftOutShotsLine, placesWarning } from "@/lib/templates/draft/view";

describe("ConceptDraftNotes", () => {
  it("warns when the video uses more than one place, and not otherwise", () => {
    const many = renderToStaticMarkup(<ConceptDraftNotes places={["a bathroom", "a bedroom"]} leftOutShots={0} busy={false} onDraftAgain={() => {}} />);
    expect(many).toContain("Drafted from the video.");
    expect(many).toContain(placesWarning(["a bathroom", "a bedroom"])!);
    const one = renderToStaticMarkup(<ConceptDraftNotes places={["a bathroom"]} leftOutShots={0} busy={false} onDraftAgain={() => {}} />);
    expect(one).toContain("Drafted from the video.");
    expect(one).not.toContain("This video uses");
    expect(one).not.toContain("more shots than a concept holds");
  });
  it("says when a long video had a shot left out", () => {
    const html = renderToStaticMarkup(<ConceptDraftNotes places={["a bathroom"]} leftOutShots={1} busy={false} onDraftAgain={() => {}} />);
    expect(html).toContain(leftOutShotsLine(1)!);
  });
});
