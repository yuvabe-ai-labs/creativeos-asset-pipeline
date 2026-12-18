import { describe, it, expect } from "vitest";
import { isPinterestHost, parsePinUrl, pinSource, pinVideoLinks, playlistLinks } from "../pin";

describe("parsePinUrl", () => {
  it("accepts public pin links only", () => {
    for (const ok of ["https://www.pinterest.com/pin/1085156472747837666/", "https://in.pinterest.com/pin/1085156472747837666/", "https://pinterest.co.uk/pin/123/", "https://pin.it/4AbCdEf", "https://www.pinterest.com.au/pin/123/"])
      expect(parsePinUrl(ok)).not.toBeNull();
    for (const bad of ["", "not a link", "http://www.pinterest.com/pin/1/", "https://www.pinterest.com/someone/board/", "https://pinterest.com.evil.example/pin/1/",
      "https://example.com/pin/1/", "https://localhost/pin/1/", "https://169.254.169.254/pin/1/", "https://user:pw@www.pinterest.com/pin/1/",
      "https://pinterest.evil.com/pin/1/", "https://pinterest.com.evil/pin/1/", "https://x.pinterest.attacker.io/pin/1/", "https://www.pinterest.com:8443/pin/1/", "https://evilpinterest.com/pin/1/", "https://sub.pin.it/abc"])
      expect(parsePinUrl(bad)).toBeNull();
  });
  it("checks a host on its own", () => {
    for (const h of ["pin.it", "in.pinterest.com", "pinterest.co.uk"]) expect(isPinterestHost(h)).toBe(true);
    for (const h of ["pinterest.evil.com", "evilpinterest.com", "localhost"]) expect(isPinterestHost(h)).toBe(false);
  });
});

describe("pinVideoLinks", () => {
  it("finds the pin's own video: its 720p file and its stream, never a related pin's", () => {
    const html = `"url":"https:\\u002F\\u002Fv1.pinimg.com\\u002Fvideos\\u002Fmc\\u002Fhls\\u002Fab\\u002Fcd\\u002Fabc123.m3u8" ... "https:\\/\\/v1.pinimg.com\\/videos\\/mc\\/720p\\/ab\\/cd\\/abc123.mp4" ... "https://v1.pinimg.com/videos/mc/720p/zz/zz/other999.mp4"`;
    expect(pinVideoLinks(html)).toEqual({ mp4: "https://v1.pinimg.com/videos/mc/720p/ab/cd/abc123.mp4", stream: "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123.m3u8" });
    expect(pinVideoLinks("<html>no video</html>")).toEqual({ mp4: null, stream: null });
    expect(pinVideoLinks(`"https://evil.example/videos/x.mp4"`)).toEqual({ mp4: null, stream: null });
  });
  it("takes an mp4 that is not hevc when there is no 720p file", () => {
    const html = `"https://v1.pinimg.com/videos/mc/expMp4/ab/cd/abc123_t1_hevc.mp4" "https://v1.pinimg.com/videos/mc/expMp4/ab/cd/abc123_t1.mp4"`;
    expect(pinVideoLinks(html).mp4).toBe("https://v1.pinimg.com/videos/mc/expMp4/ab/cd/abc123_t1.mp4");
  });
  it("never takes an address on another host that only mentions pinimg", () => {
    expect(pinVideoLinks(`"https://v1.pinimg.com.evil.example/videos/a/720p/x.mp4" "https://evil.example/https://v1.pinimg.com/videos/a.mp4"`).mp4).not.toMatch(/evil/);
  });
});

describe("pinSource", () => {
  it("reads the pin's words from the page, decoded and capped", () => {
    const html = `<meta property="og:title" content="Ghan Magic Face Wash &amp; more"><meta property="og:description" content="Saffron"><meta name="pinterestapp:pinner" content="RMS_Studiozz">`;
    expect(pinSource(html, "https://in.pinterest.com/pin/1/")).toEqual({ url: "https://in.pinterest.com/pin/1/", by: "RMS_Studiozz", title: "Ghan Magic Face Wash & more", description: "Saffron" });
  });
  it("falls back to the page title, its description and the site name, and cuts long words", () => {
    const html = `<title>A &#39;reel&#x27; &quot;x&quot;</title><meta content="${"d".repeat(2500)}" name="description"><meta property="og:site_name" content="Pinterest">`;
    const source = pinSource(html, "https://www.pinterest.com/pin/2/");
    expect(source.title).toBe(`A 'reel' "x"`);
    expect(source.description).toHaveLength(2000);
    expect(source.by).toBe("Pinterest");
    expect(pinSource("", "https://www.pinterest.com/pin/2/")).toEqual({ url: "https://www.pinterest.com/pin/2/", by: "", title: "", description: "" });
  });
});

describe("playlistLinks", () => {
  const BASE = "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123.m3u8";
  it("lists a playlist's segments, resolved against its own address", () => {
    const text = "#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nabc123_0.ts\n\n#EXTINF:4.0,\n/videos/other/abc123_1.ts\n#EXT-X-ENDLIST\n";
    expect(playlistLinks(text, BASE)).toEqual(["https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123_0.ts", "https://v1.pinimg.com/videos/other/abc123_1.ts"]);
  });
  it("lists a master's variants and every URI in a tag line", () => {
    const text = [
      "#EXTM3U",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="abc123_audio.m3u8"',
      "#EXT-X-STREAM-INF:BANDWIDTH=1000,AUDIO=\"a\"",
      "abc123_720w.m3u8",
      '#EXT-X-KEY:METHOD=AES-128,URI="https://evil.example/key"',
    ].join("\r\n");
    expect(playlistLinks(text, BASE)).toEqual([
      "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123_audio.m3u8",
      "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123_720w.m3u8",
      "https://evil.example/key",
    ]);
  });
  it("is null when a named address can't be read as one", () => {
    expect(playlistLinks("#EXTM3U\nhttp://[bad\n", BASE)).toBeNull();
    expect(playlistLinks('#EXT-X-KEY:URI="http://[bad"', BASE)).toBeNull();
  });
});
