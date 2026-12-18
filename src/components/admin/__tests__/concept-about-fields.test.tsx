import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptAboutFields } from "../templates/concept-about-fields";
import { nightRoutine } from "@/lib/templates/__tests__/fixtures";

describe("ConceptAboutFields", () => {
  it("has the two paragraphs and says product types are the admin's to set", () => {
    const html = renderToStaticMarkup(<ConceptAboutFields form={nightRoutine} categoryTypes={["Serum", "Night cream"]} onChange={() => {}} />);
    expect(html).toContain("How the camera tells it");
    expect(html).toContain("Pace and look");
    expect(html).toContain(nightRoutine.cameraStory);
    expect(html).toContain(nightRoutine.feel);
    expect(html).toContain("You set this. The app can&#x27;t tell from the video. None ticked means it suits every type.");
  });
});
