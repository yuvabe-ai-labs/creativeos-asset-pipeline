import { describe, it, expect } from "vitest";
import { instagramSource, isInstagramVideoUrl, parseInstagramUrl } from "../instagram";
import { parseConceptLink } from "../link";

describe("parseInstagramUrl", () => {
  it("accepts a public reel or post link, and gives it back without its tracking", () => {
    const cases: Array<[string, string]> = [
      ["https://www.instagram.com/reel/DZF-BbBxWJl/", "https://www.instagram.com/reel/DZF-BbBxWJl/"],
      ["https://instagram.com/reel/DZF-BbBxWJl", "https://www.instagram.com/reel/DZF-BbBxWJl/"],
      ["  https://www.instagram.com/reel/DZF-BbBxWJl/?igsh=MWx0abc%3D%3D#top ", "https://www.instagram.com/reel/DZF-BbBxWJl/"],
      ["https://www.instagram.com/reels/DZF-BbBxWJl/", "https://www.instagram.com/reel/DZF-BbBxWJl/"],
      ["https://www.instagram.com/some.brand_1/reel/DZF-BbBxWJl/", "https://www.instagram.com/reel/DZF-BbBxWJl/"],
      ["https://www.instagram.com/p/DdyZlJYhx-6/", "https://www.instagram.com/p/DdyZlJYhx-6/"],
      ["https://www.instagram.com/tv/CAbc_12/", "https://www.instagram.com/p/CAbc_12/"],
    ];
    for (const [given, kept] of cases) expect(parseInstagramUrl(given)?.href).toBe(kept);
  });
  it("refuses everything else", () => {
    for (const bad of ["", "not a link", "http://www.instagram.com/reel/abc/", "https://www.instagram.com/", "https://www.instagram.com/some.brand/",
      "https://www.instagram.com/reels/", "https://www.instagram.com/reels/audio/123/", "https://www.instagram.com/stories/some.brand/123/",
      "https://www.instagram.com/explore/tags/skin/", "https://www.instagram.com/reel/abc/extra/", "https://www.instagram.com/reel/a%2Fb/",
      "https://instagram.com.evil.example/reel/abc/", "https://evilinstagram.com/reel/abc/", "https://x.instagram.com/reel/abc/",
      "https://user:pw@www.instagram.com/reel/abc/", "https://www.instagram.com:8443/reel/abc/", "https://169.254.169.254/reel/abc/", "https://localhost/reel/abc/"])
      expect(parseInstagramUrl(bad)).toBeNull();
  });
});

describe("isInstagramVideoUrl", () => {
  it("is true only for a plain https address on Instagram's own video hosts", () => {
    for (const ok of ["https://scontent-ams2-1.cdninstagram.com/o1/v/t2/f2/m86/AQP7.mp4?_nc_cat=109&oe=6AC5048E", "https://instagram.fflr4-2.fna.fbcdn.net/o1/v/t16/f2/m84/AQPh.mp4?x=1"])
      expect(isInstagramVideoUrl(ok)).toBe(true);
    for (const bad of ["", "not a link", "http://scontent-ams2-1.cdninstagram.com/a.mp4", "https://cdninstagram.com.evil.example/a.mp4", "https://evilcdninstagram.com/a.mp4",
      "https://fbcdn.net.evil.example/a.mp4", "https://evil.example/https://x.cdninstagram.com/a.mp4", "https://u:p@x.cdninstagram.com/a.mp4", "https://x.cdninstagram.com:8443/a.mp4",
      "https://169.254.169.254/a.mp4", "https://localhost/a.mp4"])
      expect(isInstagramVideoUrl(bad)).toBe(false);
  });
});

describe("instagramSource", () => {
  const url = "https://www.instagram.com/reel/DZF-BbBxWJl/";
  it("keeps who posted it and the caption, with no title", () => {
    expect(instagramSource({ ownerUsername: "some.brand", caption: "Night routine\n\n#glow   #skin" }, url))
      .toEqual({ url, by: "some.brand", title: "", description: "Night routine #glow #skin" });
  });
  it("leaves out what the post did not say, and cuts long words", () => {
    expect(instagramSource({}, url)).toEqual({ url, by: "", title: "", description: "" });
    const long = instagramSource({ ownerUsername: "n".repeat(500), caption: "c".repeat(5000) }, url);
    expect(long.by).toHaveLength(120);
    expect(long.description).toHaveLength(2000);
  });
});

describe("parseConceptLink", () => {
  it("says which kind of link it is", () => {
    expect(parseConceptLink("https://in.pinterest.com/pin/1/")).toEqual({ from: "pin", url: new URL("https://in.pinterest.com/pin/1/") });
    expect(parseConceptLink("https://pin.it/4AbCdEf")?.from).toBe("pin");
    expect(parseConceptLink(" https://instagram.com/reel/abc?igsh=x ")).toEqual({ from: "reel", url: new URL("https://www.instagram.com/reel/abc/") });
  });
  it("is null for anything else", () => {
    for (const bad of ["", "hello", "https://example.com/pin/1/", "https://www.instagram.com/some.brand/", "https://www.youtube.com/shorts/abc"])
      expect(parseConceptLink(bad)).toBeNull();
  });
});
