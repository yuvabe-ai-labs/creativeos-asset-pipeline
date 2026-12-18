import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { hasAudioStream, measureVideo, saveStream } from "@/lib/media/ffmpeg";
import type { uploadTemplateClip } from "@/lib/storage";
import { PULL_FAILED, PULL_NO_VIDEO, PULL_NOT_A_PIN, PULL_STEPS, PULL_TOO_BIG, PULL_UNREACHABLE } from "../../constants";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/media/ffmpeg", () => ({ measureVideo: vi.fn(), hasAudioStream: vi.fn(), saveStream: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  isTemplateClipUrl: (url: string) => url.startsWith("https://storage.example/templates/clips/"),
  uploadTemplateClip: vi.fn(),
}));

import { runClipPull } from "../run";

// Every outside call is a stand-in: nothing here reaches Pinterest, pinimg or storage.
const STORED = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const PIN = "https://in.pinterest.com/pin/1/";
const MP4 = "https://v1.pinimg.com/videos/mc/720p/ab/cd/abc123.mp4";
const M3U8 = "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123.m3u8";
const META = `<meta property="og:title" content="Ghan Magic Face Wash"><meta property="og:description" content="Saffron"><meta name="pinterestapp:pinner" content="RMS_Studiozz">`;
const PAGE = `${META}"${M3U8.replace(/\//g, "\\u002F")}" "${MP4.replace(/\//g, "\\/")}"`;
const SOURCE = { url: PIN, by: "RMS_Studiozz", title: "Ghan Magic Face Wash", description: "Saffron" };
const measured = { lengthSeconds: 20, cuts: [3, 6] };
const MB = 1024 * 1024;

type Route = () => Response;
const page = (html = PAGE): Route => () => new Response(html, { status: 200, headers: { "content-type": "text/html" } });
const video = (bytes = 1000, headers: Record<string, string> = {}): Route => () => new Response(new Uint8Array(bytes), { status: 200, headers });
const status = (code: number): Route => () => new Response("", { status: code });
const redirect = (location: string, code = 302): Route => () => new Response(null, { status: code, headers: { location } });

/** A fetch stand-in that answers each address from `routes`, and anything else with a 404. */
function fetchFrom(routes: Record<string, Route>) {
  return vi.fn<typeof fetch>(async (url) => (routes[String(url)] ?? status(404))());
}

const calls = (fetchImpl: Mock<typeof fetch>) => fetchImpl.mock.calls.map((c) => String(c[0]));

let deps: { measure: Mock<typeof measureVideo>; hasAudio: Mock<typeof hasAudioStream>; saveStream: Mock<typeof saveStream>; store: Mock<typeof uploadTemplateClip> };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue({ id: "j1", input: { pinUrl: PIN } });
  deps = {
    measure: vi.fn<typeof measureVideo>().mockResolvedValue(measured),
    hasAudio: vi.fn<typeof hasAudioStream>().mockResolvedValue(true),
    saveStream: vi.fn<typeof saveStream>().mockResolvedValue(Buffer.alloc(500)),
    store: vi.fn<typeof uploadTemplateClip>().mockResolvedValue(STORED),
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
  it("uses the stream when the 720p file has no sound", async () => {
    deps.hasAudio.mockResolvedValue(false);
    const saved = Buffer.alloc(700);
    deps.saveStream.mockResolvedValue(saved);
    await runClipPull("j1", { fetchImpl: fetchFrom({ [PIN]: page(), [MP4]: video() }), ...deps });
    expect(deps.saveStream).toHaveBeenCalledWith(M3U8);
    expect(deps.store.mock.calls[0][0].body).toBe(saved);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("uses the stream when the pin has no file", async () => {
    const fetchImpl = fetchFrom({ [PIN]: page(`${META}"${M3U8}"`) });
    await runClipPull("j1", { fetchImpl, ...deps });
    expect(deps.saveStream).toHaveBeenCalledWith(M3U8);
    expect(calls(fetchImpl)).toEqual([PIN]);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("still succeeds when the video can't be measured", async () => {
    deps.measure.mockRejectedValue(new Error("ffmpeg could not measure the video"));
    expect(await runClipPull("j1", { fetchImpl: fetchFrom({ [PIN]: page(), [MP4]: video() }), ...deps })).toEqual({ clipUrl: STORED, source: SOURCE, measured: null });
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("follows a pin.it link through Pinterest's own hosts to the pin page", async () => {
    const SHORT = "https://pin.it/4AbCdEf";
    const HOP = "https://api.pinterest.com/url_shortener/4AbCdEf/redirect/";
    const LANDED = "https://in.pinterest.com/pin/1/?invite_code=x";
    m.getJob.mockResolvedValue({ id: "j1", input: { pinUrl: SHORT } });
    const fetchImpl = fetchFrom({ [SHORT]: redirect(HOP, 301), [HOP]: redirect("/pin/9/"), "https://api.pinterest.com/pin/9/": redirect(LANDED), [LANDED]: page(), [MP4]: video() });
    const pulled = await runClipPull("j1", { fetchImpl, ...deps });
    expect(calls(fetchImpl)).toEqual([SHORT, HOP, "https://api.pinterest.com/pin/9/", LANDED, MP4]);
    expect(pulled?.source?.url).toBe(LANDED);
  });
  it("does nothing for a job that isn't there", async () => {
    m.getJob.mockResolvedValue(null);
    expect(await runClipPull("nope", {})).toBeNull();
    expect(m.startJob).not.toHaveBeenCalled();
  });

  const pinJob = { pinUrl: PIN };
  const hops = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${PIN}?n=${i}`, redirect(`${PIN}?n=${i + 1}`)]));
  it.each<[string, object, Record<string, Route>, string, number, (() => void)?]>([
    ["a link that is not a pin", { pinUrl: "https://example.com/pin/1/" }, {}, PULL_NOT_A_PIN, 0],
    ["a page that answers 404", pinJob, { [PIN]: status(404) }, PULL_UNREACHABLE, 1],
    ["a page that redirected off Pinterest", pinJob, { [PIN]: redirect("https://evil.example/") }, PULL_UNREACHABLE, 1],
    ["a page that redirected to plain http", pinJob, { [PIN]: redirect("http://www.pinterest.com/pin/1/") }, PULL_UNREACHABLE, 1],
    ["a page that redirected to a port", pinJob, { [PIN]: redirect("https://www.pinterest.com:8443/pin/1/") }, PULL_UNREACHABLE, 1],
    ["a page that redirected with a login in it", pinJob, { [PIN]: redirect("https://u:p@www.pinterest.com/pin/1/") }, PULL_UNREACHABLE, 1],
    ["a redirect with no address", pinJob, { [PIN]: () => new Response(null, { status: 302 }) }, PULL_UNREACHABLE, 1],
    ["more than 5 redirects", { pinUrl: `${PIN}?n=0` }, hops, PULL_UNREACHABLE, 6],
    ["a Pinterest page that is not a pin", pinJob, { [PIN]: redirect("https://www.pinterest.com/login/"), "https://www.pinterest.com/login/": page() }, PULL_UNREACHABLE, 2],
    ["a short link that answers itself instead of landing on a pin", { pinUrl: "https://pin.it/4AbCdEf" }, { "https://pin.it/4AbCdEf": page() }, PULL_UNREACHABLE, 1],
    ["a pin with no video", pinJob, { [PIN]: page("<html>no video</html>") }, PULL_NO_VIDEO, 1],
    ["a video over 20 MB", pinJob, { [PIN]: page(), [MP4]: video(21 * MB) }, PULL_TOO_BIG, 2],
    ["a video that says it is over 20 MB", pinJob, { [PIN]: page(), [MP4]: video(10, { "content-length": String(21 * MB) }) }, PULL_TOO_BIG, 2],
    ["a stream over 20 MB", pinJob, { [PIN]: page(`${META}"${M3U8}"`) }, PULL_TOO_BIG, 1, () => deps.saveStream.mockResolvedValue(Buffer.alloc(21 * MB))],
    ["a stream ffmpeg can't save", pinJob, { [PIN]: page(`${META}"${M3U8}"`) }, PULL_FAILED, 1, () => deps.saveStream.mockRejectedValue(new Error("ffmpeg exited with 1"))],
    ["a video file that redirects", pinJob, { [PIN]: page(), [MP4]: redirect("https://evil.example/x.mp4") }, PULL_FAILED, 2],
    ["a video file that answers 403", pinJob, { [PIN]: page(), [MP4]: status(403) }, PULL_FAILED, 2],
    ["an uploaded address that is not this app's", { clipUrl: "https://example.com/a.mp4" }, {}, PULL_FAILED, 0],
    ["an upload that can't be fetched", { clipUrl: STORED }, { [STORED]: status(404) }, PULL_FAILED, 1],
    ["a pin whose video can't be stored", pinJob, { [PIN]: page(), [MP4]: video() }, PULL_FAILED, 2, () => deps.store.mockRejectedValue(new Error("bucket"))],
  ])("%s ends as a sentence and keeps nothing", async (_name, input, routes, sentence, fetches, arrange) => {
    m.getJob.mockResolvedValue({ id: "j1", input });
    arrange?.();
    const fetchImpl = fetchFrom(routes);
    expect(await runClipPull("j1", { fetchImpl, ...deps })).toBeNull();
    expect(m.failJob).toHaveBeenCalledWith("j1", sentence);
    expect(m.succeedJob).not.toHaveBeenCalled();
    if (_name !== "a pin whose video can't be stored") expect(deps.store).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(fetches);
  });
});
