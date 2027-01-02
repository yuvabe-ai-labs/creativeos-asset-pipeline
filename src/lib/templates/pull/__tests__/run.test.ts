import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { fetchPostMedia } from "@/lib/market/apify";
import type { hasAudioStream, measureVideo, saveStream } from "@/lib/media/ffmpeg";
import type { uploadTemplateClip } from "@/lib/storage";
import {
  PULL_FAILED, PULL_NO_VIDEO, PULL_NOT_A_LINK, PULL_REEL_NO_VIDEO, PULL_REEL_TOO_BIG, PULL_REEL_UNREACHABLE, PULL_STEPS, PULL_TOO_BIG, PULL_UNREACHABLE, REEL_PULL_STEPS,
} from "../../constants";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn() }));
const ff = vi.hoisted(() => ({ StreamTooBigError: class StreamTooBigError extends Error {} }));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/media/ffmpeg", () => ({ measureVideo: vi.fn(), hasAudioStream: vi.fn(), saveStream: vi.fn(), StreamTooBigError: ff.StreamTooBigError }));
// The paid provider call is always a stand-in here: no test starts a run.
vi.mock("@/lib/market/apify", () => ({ fetchPostMedia: vi.fn(async () => { throw new Error("the provider was called with no stand-in"); }) }));
vi.mock("@/lib/storage", () => ({
  isTemplateClipUrl: (url: string) => url.startsWith("https://storage.example/templates/clips/"),
  uploadTemplateClip: vi.fn(),
}));

import { runClipPull } from "../run";

// Every outside call is a stand-in: nothing here reaches Pinterest, pinimg, Instagram, the provider or storage.
const STORED = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const PIN = "https://in.pinterest.com/pin/1/";
const MP4 = "https://v1.pinimg.com/videos/mc/720p/ab/cd/abc123.mp4";
const M3U8 = "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123.m3u8";
const META = `<meta property="og:title" content="Ghan Magic Face Wash"><meta property="og:description" content="Saffron"><meta name="pinterestapp:pinner" content="RMS_Studiozz">`;
const PAGE = `${META}"${M3U8.replace(/\//g, "\\u002F")}" "${MP4.replace(/\//g, "\\/")}"`;
const HLS = "https://v1.pinimg.com/videos/mc/hls/ab/cd/";
const VARIANT = `${HLS}abc123_720w.m3u8`;
/** A master naming one variant, and the variant naming its key and segments, all on v1.pinimg.com. */
const MASTER = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nabc123_720w.m3u8\n`;
const MEDIA = `#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="abc123.key"\n#EXTINF:4,\nabc123_0.ts\n#EXTINF:4,\n${HLS}abc123_1.ts\n#EXT-X-ENDLIST\n`;
const SOURCE = { url: PIN, by: "RMS_Studiozz", title: "Ghan Magic Face Wash", description: "Saffron" };
const measured = { lengthSeconds: 20, cuts: [3, 6] };
const REEL = "https://www.instagram.com/reel/DZF-BbBxWJl/";
const REEL_MP4 = "https://scontent-ams2-1.cdninstagram.com/o1/v/t2/f2/m86/AQP7.mp4?_nc_cat=109&oe=6AC5048E";
const POST = { videoUrl: REEL_MP4, displayUrl: "https://scontent-ams2-1.cdninstagram.com/v/cover.jpg", caption: "Night routine\n#glow", ownerUsername: "some.brand" };
const REEL_SOURCE = { url: REEL, by: "some.brand", title: "", description: "Night routine #glow" };
const MB = 1024 * 1024;

type Route = () => Response;
const page = (html = PAGE): Route => () => new Response(html, { status: 200, headers: { "content-type": "text/html" } });
const video = (bytes = 1000, headers: Record<string, string> = {}): Route => () => new Response(new Uint8Array(bytes), { status: 200, headers });
const status = (code: number): Route => () => new Response("", { status: code });
const text = (body: string): Route => () => new Response(body, { status: 200 });
const timesOut: Route = () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };
/** The stream's playlists, answered as v1.pinimg.com would. */
const stream = { [M3U8]: text(MASTER), [VARIANT]: text(MEDIA) };
/** A master whose variant's address has no .m3u8 ending: ffmpeg still opens it as a playlist. */
const BARE_VARIANT = `${HLS}variant_720`;
const BARE_MASTER = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nvariant_720\n";
const redirect = (location: string, code = 302): Route => () => new Response(null, { status: code, headers: { location } });

/** A fetch stand-in that answers each address from `routes`, and anything else with a 404. */
function fetchFrom(routes: Record<string, Route>) {
  return vi.fn<typeof fetch>(async (url) => (routes[String(url)] ?? status(404))());
}

const calls = (fetchImpl: Mock<typeof fetch>) => fetchImpl.mock.calls.map((c) => String(c[0]));

let deps: {
  measure: Mock<typeof measureVideo>; hasAudio: Mock<typeof hasAudioStream>; saveStream: Mock<typeof saveStream>; store: Mock<typeof uploadTemplateClip>;
  getPost: Mock<typeof fetchPostMedia>; token: string;
};

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue({ id: "j1", input: { pinUrl: PIN } });
  deps = {
    measure: vi.fn<typeof measureVideo>().mockResolvedValue(measured),
    hasAudio: vi.fn<typeof hasAudioStream>().mockResolvedValue(true),
    saveStream: vi.fn<typeof saveStream>().mockResolvedValue(Buffer.alloc(500)),
    store: vi.fn<typeof uploadTemplateClip>().mockResolvedValue(STORED),
    getPost: vi.fn<typeof fetchPostMedia>().mockResolvedValue(POST),
    token: "tok",
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runClipPull", () => {
  it("a pin: opens the page, downloads the 720p file, stores it, measures it", async () => {
    const fetchImpl = fetchFrom({ [PIN]: page(), [MP4]: video() });
    const pulled = await runClipPull("j1", { fetchImpl, ...deps });
    expect(pulled).toEqual({ clipUrl: STORED, source: SOURCE, measured });
    expect(m.startJob).toHaveBeenCalledWith("j1", PULL_STEPS[0].now);
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual([PULL_STEPS[1].now, PULL_STEPS[2].now]);
    expect(m.succeedJob).toHaveBeenCalledWith("j1", pulled, expect.any(String));
    expect(deps.store).toHaveBeenCalledWith({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), ext: "mp4", body: expect.any(Buffer), contentType: "video/mp4" });
    expect(deps.measure).toHaveBeenCalledWith(expect.any(Buffer), "mp4");
    expect(calls(fetchImpl)).toEqual([PIN, MP4]);
    expect(deps.saveStream).not.toHaveBeenCalled();
    expect(deps.getPost).not.toHaveBeenCalled(); // a pin never costs anything
  });
  it("an Instagram reel: asks the provider once for the post, downloads its video, stores it, measures it", async () => {
    m.getJob.mockResolvedValue({ id: "j1", org_id: "org-1", created_by: "admin-1", input: { instagramUrl: REEL } });
    const fetchImpl = fetchFrom({ [REEL_MP4]: video() });
    const pulled = await runClipPull("j1", { fetchImpl, ...deps });
    expect(pulled).toEqual({ clipUrl: STORED, source: REEL_SOURCE, measured });
    expect(m.startJob).toHaveBeenCalledWith("j1", REEL_PULL_STEPS[0].now);
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual([REEL_PULL_STEPS[1].now, REEL_PULL_STEPS[2].now]);
    expect(m.succeedJob).toHaveBeenCalledWith("j1", pulled, expect.any(String));
    expect(deps.getPost).toHaveBeenCalledTimes(1);
    expect(deps.getPost).toHaveBeenCalledWith(REEL, { token: "tok", fetchImpl, deadlineMs: expect.any(Number) }); // no recordFor: platform work, like the reading
    expect(calls(fetchImpl)).toEqual([REEL_MP4]); // Instagram's own page is never asked for
    expect((fetchImpl.mock.calls[0][1] as RequestInit).redirect).toBe("manual");
    expect(deps.store).toHaveBeenCalledWith({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), ext: "mp4", body: expect.any(Buffer), contentType: "video/mp4" });
  });
  it("a reel with no caption or account keeps its link alone", async () => {
    m.getJob.mockResolvedValue({ id: "j1", input: { instagramUrl: REEL } });
    deps.getPost.mockResolvedValue({ videoUrl: REEL_MP4 });
    const pulled = await runClipPull("j1", { fetchImpl: fetchFrom({ [REEL_MP4]: video() }), ...deps });
    expect(pulled?.source).toEqual({ url: REEL, by: "", title: "", description: "" });
  });
  it("asks for the page as a browser would, and follows no redirect on its own", async () => {
    const fetchImpl = fetchFrom({ [PIN]: page(), [MP4]: video() });
    await runClipPull("j1", { fetchImpl, ...deps });
    const [pageInit, videoInit] = fetchImpl.mock.calls.map((c) => c[1] as RequestInit);
    expect(pageInit.redirect).toBe("manual");
    expect(videoInit.redirect).toBe("manual");
    const headers = new Headers(pageInit.headers);
    expect(headers.get("user-agent")).toMatch(/^Mozilla\/5\.0 /);
    expect(headers.get("accept-language")).toBe("en");
    expect([...headers.keys()].sort()).toEqual(["accept-language", "user-agent"]);
  });
  it("an uploaded video: no request to Pinterest, measured only, no source", async () => {
    m.getJob.mockResolvedValue({ id: "j1", input: { clipUrl: STORED } });
    const fetchImpl = fetchFrom({ [STORED]: video() });
    expect(await runClipPull("j1", { fetchImpl, ...deps })).toEqual({ clipUrl: STORED, source: null, measured });
    expect(calls(fetchImpl)).toEqual([STORED]);
    expect(m.startJob).toHaveBeenCalledWith("j1", PULL_STEPS[2].now);
    expect(deps.store).not.toHaveBeenCalled();
  });
  it("uses the stream when the 720p file has no sound, once its playlists are checked", async () => {
    deps.hasAudio.mockResolvedValue(false);
    const saved = Buffer.alloc(700);
    deps.saveStream.mockResolvedValue(saved);
    const fetchImpl = fetchFrom({ [PIN]: page(), [MP4]: video(), ...stream });
    await runClipPull("j1", { fetchImpl, ...deps });
    expect(calls(fetchImpl)).toEqual([PIN, MP4, M3U8, VARIANT]);
    expect(deps.saveStream).toHaveBeenCalledTimes(1);
    expect(deps.saveStream).toHaveBeenCalledWith(M3U8, 20 * MB);
    expect(deps.store.mock.calls[0][0].body).toBe(saved);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("fetches and checks a master's variant whatever its address ends with", async () => {
    const fetchImpl = fetchFrom({ [PIN]: page(`${META}"${M3U8}"`), [M3U8]: text(BARE_MASTER), [BARE_VARIANT]: text(MEDIA) });
    await runClipPull("j1", { fetchImpl, ...deps });
    expect(calls(fetchImpl)).toEqual([PIN, M3U8, BARE_VARIANT]);
    expect(deps.saveStream).toHaveBeenCalledTimes(1);
    expect(deps.saveStream).toHaveBeenCalledWith(M3U8, 20 * MB);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("uses the stream when the pin has no file", async () => {
    const fetchImpl = fetchFrom({ [PIN]: page(`${META}"${M3U8}"`), [M3U8]: text(MEDIA) });
    await runClipPull("j1", { fetchImpl, ...deps });
    expect(deps.saveStream).toHaveBeenCalledWith(M3U8, 20 * MB);
    expect(calls(fetchImpl)).toEqual([PIN, M3U8]);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("gives every request of its own a time limit", async () => {
    deps.hasAudio.mockResolvedValue(false);
    const fetchImpl = fetchFrom({ [PIN]: page(), [MP4]: video(), ...stream });
    await runClipPull("j1", { fetchImpl, ...deps });
    for (const [, init] of fetchImpl.mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
  it("still succeeds when the video can't be measured", async () => {
    deps.measure.mockRejectedValue(new Error("ffmpeg could not measure the video"));
    expect(await runClipPull("j1", { fetchImpl: fetchFrom({ [PIN]: page(), [MP4]: video() }), ...deps })).toEqual({ clipUrl: STORED, source: SOURCE, measured: null });
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("follows a pin.it link through Pinterest's own hosts to the pin page, and keeps the pin's address without its query", async () => {
    const SHORT = "https://pin.it/4AbCdEf";
    const HOP = "https://api.pinterest.com/url_shortener/4AbCdEf/redirect/";
    const LANDED = "https://in.pinterest.com/pin/1/?invite_code=x#top";
    m.getJob.mockResolvedValue({ id: "j1", input: { pinUrl: SHORT } });
    const fetchImpl = fetchFrom({ [SHORT]: redirect(HOP, 301), [HOP]: redirect("/pin/9/"), "https://api.pinterest.com/pin/9/": redirect(LANDED), [LANDED]: page(), [MP4]: video() });
    const pulled = await runClipPull("j1", { fetchImpl, ...deps });
    expect(calls(fetchImpl)).toEqual([SHORT, HOP, "https://api.pinterest.com/pin/9/", LANDED, MP4]);
    expect(pulled?.source?.url).toBe("https://in.pinterest.com/pin/1/");
  });
  it("does nothing for a job that isn't there", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await runClipPull("nope", {})).toBeNull();
    expect(m.startJob).not.toHaveBeenCalled();
  });

  const pinJob = { pinUrl: PIN };
  const reelJob = { instagramUrl: REEL };
  const post = (p: Awaited<ReturnType<typeof fetchPostMedia>>) => () => { deps.getPost.mockResolvedValue(p); };
  const streamOnly = page(`${META}"${M3U8}"`);
  const hops = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${PIN}?n=${i}`, redirect(`${PIN}?n=${i + 1}`)]));
  const manyVariants = `#EXTM3U\n${Array.from({ length: 25 }, (_, i) => `#EXT-X-STREAM-INF:BANDWIDTH=${i}\nv${i}.m3u8`).join("\n")}`;
  type Case = { name: string; input: object; routes: Record<string, Route>; sentence: string; fetches: number; stores?: number; arrange?: () => void };
  it.each<Case>([
    { name: "a link that is not a pin", input: { pinUrl: "https://example.com/pin/1/" }, routes: {}, sentence: PULL_NOT_A_LINK, fetches: 0 },
    { name: "a page that answers 404", input: pinJob, routes: { [PIN]: status(404) }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a page that takes too long", input: pinJob, routes: { [PIN]: timesOut }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a page that redirected off Pinterest", input: pinJob, routes: { [PIN]: redirect("https://evil.example/") }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a page that redirected to plain http", input: pinJob, routes: { [PIN]: redirect("http://www.pinterest.com/pin/1/") }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a page that redirected to a port", input: pinJob, routes: { [PIN]: redirect("https://www.pinterest.com:8443/pin/1/") }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a page that redirected with a login in it", input: pinJob, routes: { [PIN]: redirect("https://u:p@www.pinterest.com/pin/1/") }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a redirect with no address", input: pinJob, routes: { [PIN]: () => new Response(null, { status: 302 }) }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "more than 5 redirects", input: { pinUrl: `${PIN}?n=0` }, routes: hops, sentence: PULL_UNREACHABLE, fetches: 6 },
    { name: "a Pinterest page that is not a pin", input: pinJob, routes: { [PIN]: redirect("https://www.pinterest.com/login/"), "https://www.pinterest.com/login/": page() }, sentence: PULL_UNREACHABLE, fetches: 2 },
    { name: "a short link that answers itself instead of landing on a pin", input: { pinUrl: "https://pin.it/4AbCdEf" }, routes: { "https://pin.it/4AbCdEf": page() }, sentence: PULL_UNREACHABLE, fetches: 1 },
    { name: "a pin with no video", input: pinJob, routes: { [PIN]: page("<html>no video</html>") }, sentence: PULL_NO_VIDEO, fetches: 1 },
    { name: "a video over 20 MB", input: pinJob, routes: { [PIN]: page(), [MP4]: video(21 * MB) }, sentence: PULL_TOO_BIG, fetches: 2 },
    { name: "a video that says it is over 20 MB", input: pinJob, routes: { [PIN]: page(), [MP4]: video(10, { "content-length": String(21 * MB) }) }, sentence: PULL_TOO_BIG, fetches: 2 },
    { name: "a video file that takes too long", input: pinJob, routes: { [PIN]: page(), [MP4]: timesOut }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a stream over 20 MB", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MEDIA) }, sentence: PULL_TOO_BIG, fetches: 2, arrange: () => deps.saveStream.mockResolvedValue(Buffer.alloc(21 * MB)) },
    { name: "a stream ffmpeg stopped at the limit", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MEDIA) }, sentence: PULL_TOO_BIG, fetches: 2, arrange: () => deps.saveStream.mockRejectedValue(new ff.StreamTooBigError()) },
    { name: "a stream ffmpeg can't save", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MEDIA) }, sentence: PULL_FAILED, fetches: 2, arrange: () => deps.saveStream.mockRejectedValue(new Error("ffmpeg exited with 1")) },
    { name: "a stream whose playlist names a segment on another host", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text("#EXTM3U\n#EXTINF:4,\nhttps://evil.example/seg.ts\n#EXT-X-ENDLIST\n") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a stream whose key is on another host", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="https://evil.example/k"\nabc123_0.ts\n#EXT-X-ENDLIST\n') }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a master whose variant names another host", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MASTER), [VARIANT]: text("#EXTM3U\nhttps://evil.example/seg.ts\n#EXT-X-ENDLIST\n") }, sentence: PULL_FAILED, fetches: 3 },
    { name: "a variant that is itself a master", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MASTER), [VARIANT]: text("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\ndeeper.m3u8\n") }, sentence: PULL_FAILED, fetches: 3 },
    { name: "a master whose variant, named without .m3u8, names another host", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(BARE_MASTER), [BARE_VARIANT]: text("#EXTM3U\nhttps://evil.example/seg.ts\n#EXT-X-ENDLIST\n") }, sentence: PULL_FAILED, fetches: 3 },
    { name: "a master whose audio rendition names another host", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(`#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="audio"\n#EXT-X-STREAM-INF:BANDWIDTH=1\nabc123_720w.m3u8\n`), [`${HLS}audio`]: text("#EXTM3U\nhttps://evil.example/a.aac\n#EXT-X-ENDLIST\n"), [VARIANT]: text(MEDIA) }, sentence: PULL_FAILED, fetches: 3 },
    { name: "a playlist with an unquoted key address", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text("#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=https://evil.example/k\nabc123_0.ts\n#EXT-X-ENDLIST\n") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a playlist broken by lone carriage returns", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text("#EXTM3U\r#EXTINF:4,\rhttps://evil.example/s.ts\r") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a stream whose playlist is not finished (no #EXT-X-ENDLIST)", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MEDIA.replace("#EXT-X-ENDLIST\n", "")) }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a master whose variant is not finished", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(MASTER), [VARIANT]: text(MEDIA.replace("#EXT-X-ENDLIST\n", "")) }, sentence: PULL_FAILED, fetches: 3 },
    { name: "a master with more than 24 variants", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(manyVariants) }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a playlist that redirects", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: redirect("https://evil.example/a.m3u8") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a playlist over 1 MB", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text(`#EXTM3U\n#${"x".repeat(MB)}\n`) }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a playlist naming something that is not an address", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: text("#EXTM3U\nhttp://[bad\n") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a playlist that takes too long", input: pinJob, routes: { [PIN]: streamOnly, [M3U8]: timesOut }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a video file that redirects", input: pinJob, routes: { [PIN]: page(), [MP4]: redirect("https://evil.example/x.mp4") }, sentence: PULL_FAILED, fetches: 2 },
    { name: "a video file that answers 403", input: pinJob, routes: { [PIN]: page(), [MP4]: status(403) }, sentence: PULL_FAILED, fetches: 2 },
    { name: "an uploaded address that is not this app's", input: { clipUrl: "https://example.com/a.mp4" }, routes: {}, sentence: PULL_FAILED, fetches: 0 },
    { name: "an upload that can't be fetched", input: { clipUrl: STORED }, routes: { [STORED]: status(404) }, sentence: PULL_FAILED, fetches: 1 },
    { name: "an upload that takes too long", input: { clipUrl: STORED }, routes: { [STORED]: timesOut }, sentence: PULL_FAILED, fetches: 1 },
    { name: "a reel link that is not one", input: { instagramUrl: "https://www.instagram.com/some.brand/" }, routes: {}, sentence: PULL_NOT_A_LINK, fetches: 0 },
    { name: "a reel the provider can't open (private or removed)", input: reelJob, routes: {}, sentence: PULL_REEL_UNREACHABLE, fetches: 0, arrange: post(null) },
    { name: "a post that is a picture, not a video", input: reelJob, routes: {}, sentence: PULL_REEL_NO_VIDEO, fetches: 0, arrange: post({ displayUrl: "https://scontent-ams2-1.cdninstagram.com/v/cover.jpg" }) },
    { name: "a provider run that fails or takes too long", input: reelJob, routes: {}, sentence: PULL_FAILED, fetches: 0, arrange: () => { deps.getPost.mockRejectedValue(new Error("Apify request failed: HTTP 408")); } },
    { name: "a reel whose video is on a host that is not Instagram's", input: reelJob, routes: {}, sentence: PULL_FAILED, fetches: 0, arrange: post({ videoUrl: "https://evil.example/v.mp4" }) },
    { name: "a reel whose video address is plain http", input: reelJob, routes: {}, sentence: PULL_FAILED, fetches: 0, arrange: post({ videoUrl: REEL_MP4.replace("https:", "http:") }) },
    { name: "a reel's video that redirects", input: reelJob, routes: { [REEL_MP4]: redirect("https://evil.example/x.mp4") }, sentence: PULL_FAILED, fetches: 1, arrange: post(POST) },
    { name: "a reel's video that answers 403 (the signed address ran out)", input: reelJob, routes: { [REEL_MP4]: status(403) }, sentence: PULL_FAILED, fetches: 1, arrange: post(POST) },
    { name: "a reel's video over 20 MB", input: reelJob, routes: { [REEL_MP4]: video(21 * MB) }, sentence: PULL_REEL_TOO_BIG, fetches: 1, arrange: post(POST) },
    { name: "a reel's video that says it is over 20 MB", input: reelJob, routes: { [REEL_MP4]: video(10, { "content-length": String(21 * MB) }) }, sentence: PULL_REEL_TOO_BIG, fetches: 1, arrange: post(POST) },
    { name: "a reel when the provider's token is not set", input: reelJob, routes: {}, sentence: PULL_FAILED, fetches: 0, arrange: () => { deps.token = ""; vi.stubEnv("APIFY_TOKEN", ""); } },
    { name: "a pin whose video can't be stored", input: pinJob, routes: { [PIN]: page(), [MP4]: video() }, sentence: PULL_FAILED, fetches: 2, stores: 1, arrange: () => deps.store.mockRejectedValue(new Error("bucket")) },
  ])("$name ends as a sentence and keeps nothing", async ({ input, routes, sentence, fetches, stores = 0, arrange }) => {
    m.getJob.mockResolvedValue({ id: "j1", input });
    arrange?.();
    const fetchImpl = fetchFrom(routes);
    expect(await runClipPull("j1", { fetchImpl, ...deps })).toBeNull();
    expect(m.failJob).toHaveBeenCalledWith("j1", sentence);
    expect(m.succeedJob).not.toHaveBeenCalled();
    expect(deps.store).toHaveBeenCalledTimes(stores);
    expect(fetchImpl).toHaveBeenCalledTimes(fetches);
    if (!arrange) expect(deps.saveStream).not.toHaveBeenCalled();
  });
});
