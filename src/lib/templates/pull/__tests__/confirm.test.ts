import { describe, it, expect } from "vitest";
import { emptyConceptForm } from "../../draft/view";
import { confirmedVideo, retriedVideo, shownVideo, videoOnRead, videoWithDraft } from "../view";
import type { PulledClip } from "../types";

const CAT = "11111111-1111-4111-8111-111111111111";
const src = (n: string) => ({ url: `https://in.pinterest.com/pin/${n}/`, by: n, title: n, description: n });
const clip = (n: string): PulledClip => ({ clipUrl: `https://x/${n}.mp4`, source: src(n), measured: null });
const video = (n: string) => ({ clipUrl: `https://x/${n}.mp4`, source: src(n) });
const none = { clipUrl: null, source: null };
const saved = { ...emptyConceptForm(CAT), clipUrl: "https://x/S.mp4", source: src("S") };
const held = (f: typeof saved) => ({ clipUrl: f.clipUrl, source: f.source });

describe("what the page shows of a video", () => {
  it("shows the pulled video while it awaits its check, and the form's own otherwise", () => {
    expect(shownVideo({ form: saved, pulled: clip("A"), reading: null })).toEqual(video("A"));
    expect(shownVideo({ form: saved, pulled: null, reading: null })).toEqual(video("S"));
  });
  it("shows the video being read while the reading runs, not the form's older one", () => {
    expect(shownVideo({ form: saved, pulled: null, reading: video("P") })).toEqual(video("P"));
    expect(shownVideo({ form: saved, pulled: null, reading: none })).toEqual(video("S")); // a reading whose video is not known yet
  });
  it("showing a video never changes the form", () => {
    const before = JSON.stringify(saved);
    shownVideo({ form: saved, pulled: clip("A"), reading: video("P") });
    expect(JSON.stringify(saved)).toBe(before);
  });
  it("Read this video / Fill it in by hand take the pulled clipUrl and source", () => {
    expect(confirmedVideo(clip("A"))).toEqual(video("A"));
    expect(confirmedVideo({ ...clip("A"), source: null })).toEqual({ clipUrl: "https://x/A.mp4", source: null });
  });
});

describe("videoOnRead: the form's video once Read this video is pressed", () => {
  it("a form with no video (a new concept) takes the video being read", () => {
    expect(videoOnRead({ form: none, read: video("P") })).toEqual(video("P"));
  });
  it("a form with a video keeps it: the new one comes in with its draft", () => {
    expect(videoOnRead({ form: saved, read: video("P") })).toEqual(video("S"));
  });
});

describe("videoWithDraft: the form's video once a draft lands", () => {
  it("is the video the draft was read from", () => {
    expect(videoWithDraft({ form: saved, from: video("P") })).toEqual(video("P"));
  });
  it("keeps the form's when the reading does not know its video", () => {
    expect(videoWithDraft({ form: saved, from: none })).toEqual(video("S"));
  });
});

describe("retriedVideo: what Try again reads", () => {
  it("reads the failed reading's own video again, else the form's", () => {
    expect(retriedVideo({ form: saved, reading: video("P") })).toEqual(video("P"));
    expect(retriedVideo({ form: saved, reading: none })).toEqual(video("S"));
  });
});

describe("a saved concept's video through a replacement", () => {
  const read = videoOnRead({ form: held(saved), read: confirmedVideo(clip("P")) });
  it("while P is read: the form still holds S, the page shows P", () => {
    expect(read).toEqual(video("S"));
    expect(shownVideo({ form: read, pulled: null, reading: video("P") })).toEqual(video("P"));
  });
  it("the reading fails: the form and the page hold S, so Save stores S with S's shot sheet; Try again reads P", () => {
    expect(shownVideo({ form: read, pulled: null, reading: null })).toEqual(video("S"));
    expect(retriedVideo({ form: read, reading: video("P") })).toEqual(video("P"));
  });
  it("the reading lands: P comes in with its draft", () => {
    expect(videoWithDraft({ form: read, from: video("P") })).toEqual(video("P"));
  });
  it("the landed draft is offered and the admin keeps the form: nothing changes, S stays", () => {
    expect(shownVideo({ form: read, pulled: null, reading: null })).toEqual(video("S"));
  });
  it("Use another video while B awaits its check: the form still holds S", () => {
    expect(shownVideo({ form: read, pulled: clip("B"), reading: null })).toEqual(video("B"));
    expect(shownVideo({ form: read, pulled: null, reading: null })).toEqual(video("S")); // the check is cleared
  });
});

describe("a new concept's video", () => {
  const read = videoOnRead({ form: none, read: confirmedVideo(clip("P")) });
  it("is in the form from Read this video, so a failed reading still leaves it to fill in by hand and save", () => {
    expect(read).toEqual(video("P"));
    expect(shownVideo({ form: read, pulled: null, reading: null })).toEqual(video("P"));
  });
});
