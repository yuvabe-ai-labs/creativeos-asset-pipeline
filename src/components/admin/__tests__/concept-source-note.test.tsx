import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptSourceNote } from "../templates/concept-source-note";

const source = { url: "https://in.pinterest.com/pin/1/", by: "RMS_Studiozz", title: "Night routine", description: "Glow tips" };

describe("ConceptSourceNote", () => {
  it("shows where the clip is from, and the pin's own words marked Not used", () => {
    const html = renderToStaticMarkup(<ConceptSourceNote source={source} />);
    expect(html).toContain('href="https://in.pinterest.com/pin/1/"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Posted by RMS_Studiozz");
    expect(html).toContain("The pin&#x27;s own words");
    expect(html).toContain("Not used");
    expect(html).toContain("Night routine");
    expect(html).toContain("Glow tips");
    expect(html).toContain("Kept with the concept for reference. The app does not read them and no reel uses them.");
  });

  it("shows a reel's link, account and caption, as the reel's own words", () => {
    const reel = { url: "https://www.instagram.com/reel/DZF-BbBxWJl/", by: "some.brand", title: "", description: "Night routine #glow" };
    const html = renderToStaticMarkup(<ConceptSourceNote source={reel} />);
    expect(html).toContain('href="https://www.instagram.com/reel/DZF-BbBxWJl/"');
    expect(html).toContain("instagram.com/reel/DZF-BbBxWJl/</a>");
    expect(html).toContain("Posted by some.brand");
    expect(html).toContain("The reel&#x27;s own words");
    expect(html).toContain("Night routine #glow");
  });

  it("leaves out a line the pin did not have", () => {
    const html = renderToStaticMarkup(<ConceptSourceNote source={{ ...source, by: "" }} />);
    expect(html).not.toContain("Posted by");
  });

  it("never makes a link of a stored address that is not a pin or reel link", () => {
    const html = renderToStaticMarkup(<ConceptSourceNote source={{ ...source, url: "javascript:alert(1)" }} />);
    expect(html).not.toContain("href=");
  });

  it("leaves out the pin's words when it had none", () => {
    const html = renderToStaticMarkup(<ConceptSourceNote source={{ ...source, title: "", description: "" }} />);
    expect(html).not.toContain("Not used");
  });
});
