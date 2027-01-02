import { describe, expect, it } from "vitest";
import { usableLogo } from "../logo";

const text = (s: string) => new TextEncoder().encode(s);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = new Uint8Array([...text("RIFF"), 0x24, 0, 0, 0, ...text("WEBPVP8 ")]);
const HTML = text('<!doctype html><html><body>Not found <svg viewBox="0 0 24 24"></svg></body></html>');
const svg = (attributes: string, before = "") => usableLogo(text(`${before}<svg xmlns="http://www.w3.org/2000/svg"${attributes}><path d="M0 0h9"/></svg>`), "svg");

describe("whether a downloaded logo is a picture the page can draw (D742)", () => {
  it("a PNG, a JPG and a WebP are", () => {
    expect(usableLogo(PNG, "png")).toBe(true);
    expect(usableLogo(JPG, "jpg")).toBe(true);
    expect(usableLogo(JPG, "jpeg")).toBe(true);
    expect(usableLogo(WEBP, "webp")).toBe(true);
  });
  it("the bytes are judged, not the name: a .png address with a JPG behind it is", () => expect(usableLogo(JPG, "png")).toBe(true));
  it("an SVG is, when it says its size: a viewBox, or a width and a height", () => {
    expect(svg(' viewBox="0 0 120 40"')).toBe(true);
    expect(svg(" viewBox='0,0,120.5,40'")).toBe(true);
    expect(svg(' width="120" height="40px"')).toBe(true);
    expect(svg('\n  width="100%"\n  height="100%"\n  viewBox="0 0 120 40"')).toBe(true);
  });
  it("what an SVG opens with does not matter: a byte mark, the XML line, comments, a doctype", () => {
    const doctype = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/x.dtd" [ <!ENTITY a "b"> ]>';
    expect(svg(' viewBox="0 0 9 9"', `\uFEFF<?xml version="1.0"?>\n<!-- made <svg> by hand -->\n${doctype}\n`)).toBe(true);
  });
  it("an SVG with no size of its own is not", () => {
    for (const attributes of ["", ' width="120"', ' width="100%" height="100%"', ' width="0" height="40"', ' viewBox="0 0 0 0"', ' viewBox="none"', ' data-viewBox="0 0 9 9"']) expect(svg(attributes)).toBe(false);
    // A size further in is not the picture's own.
    expect(usableLogo(text('<svg><svg viewBox="0 0 9 9"/></svg>'), "svg")).toBe(false);
  });
  it("a web page answered in its place, an empty file and a cut one are not", () => {
    for (const ext of ["png", "jpg", "webp", "svg"]) {
      expect(usableLogo(HTML, ext)).toBe(false);
      expect(usableLogo(new Uint8Array(), ext)).toBe(false);
      expect(usableLogo(PNG.slice(0, 4), ext)).toBe(false);
    }
  });
  it("a drawing under a photo's name, or a photo under a drawing's, is not: the page reads the file by its name", () => {
    expect(usableLogo(text('<svg viewBox="0 0 9 9"/>'), "png")).toBe(false);
    expect(usableLogo(PNG, "svg")).toBe(false);
  });
});
