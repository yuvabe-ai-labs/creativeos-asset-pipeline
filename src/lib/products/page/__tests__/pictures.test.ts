import { describe, it, expect } from "vitest";
import { candidatePictures, PAGE_CANDIDATES_MAX } from "../pictures";

// Short strings written here, shaped like the page checked on 2026-12-22: the crawler's copy names
// one gallery picture and the reviewers' photos; the plain copy names the whole gallery, each
// picture in three sizes, inside a script.
const pageUrl = "https://www.shop.example/product/night-cream-17";
const gallery = (n: number, size: number, host = "media6") =>
  `https://${host}.shop-cdn.example/tr:h-${size},w-${size},c-at_max/static/img/product/403722/night-cream_${n}_display_17${n}.jpg`;
const review = (n: number) => `https://media4.shop-cdn.example/tr:h-750,w-750/mediafiles/reviews/images/403722/${n}/photo${n}.jpg`;
const main = gallery(1, 750);
const html = [
  `<img src="https://media6.shop-cdn.example/mediafiles/promo/shop-logo.svg" width="80">`,
  `<img src="https://media6.shop-cdn.example/mediafiles/promo/app-icon.png" width="30">`,
  `<img src="${gallery(1, 235)}">`, `<img src="${main}">`,
  ...[1, 2, 3, 4, 5].map((n) => `<img src="${review(n)}">`),
  `<img src="${review(1)}" width="50">`,
  `<img data-src="/static/banners/sale.webp" srcset="/static/banners/sale-2x.webp 2x">`,
  `<img src="http://plain.example/not-https.jpg">`,
  `<img src="data:image/png;base64,AAAA">`,
  `<img src="https://media6.shop-cdn.example/static/payment-badge.png">`,
].join("\n");
const plainHtml = `<script>window.__DATA__={"images":[${[3, 1, 10, 2, 5, 4, 7, 6, 9, 8]
  .flatMap((n) => [150, 750, 235].map((s) => `"${gallery(n, s, n % 2 ? "media6" : "media4").replace(/\//g, "\\/")}"`)) // slashes escaped, as JSON in a script has them
  .join(",")}]}</script>`;
const og = [{ property: "og:title", content: "Night cream" }, { property: "og:image", content: main }];
const page = { pageUrl, html, plainHtml, openGraph: og, jsonLd: [] as unknown[] };

describe("candidatePictures", () => {
  it("puts the product's gallery first, in the page's order, one size each", () => {
    const got = candidatePictures(page);
    const own = got.filter((c) => c.gallery);
    expect(own).toHaveLength(10);
    expect(got.slice(0, 10).every((c) => c.gallery)).toBe(true);
    expect(own.map((c) => Number(c.url.match(/_(\d+)_display/)?.[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(own.every((c) => c.url.includes("h-750"))).toBe(true); // the largest of the three sizes
  });
  it("offers the rest of the page's pictures after the gallery, each once", () => {
    const rest = candidatePictures(page).filter((c) => !c.gallery).map((c) => c.url);
    expect(rest).toEqual([...[1, 2, 3, 4, 5].map(review), "https://www.shop.example/static/banners/sale.webp"]);
  });
  it("leaves out icons, logos, svgs, small images, data addresses and anything not https", () => {
    const urls = candidatePictures(page).map((c) => c.url).join(" ");
    for (const gone of ["logo", "icon", "payment-badge", "data:", "plain.example", ".svg"]) expect(urls).not.toContain(gone);
  });
  it("ticks nothing when the page names no main picture", () => {
    const got = candidatePictures({ ...page, openGraph: [], jsonLd: [] });
    expect(got.length).toBeGreaterThan(0);
    expect(got.some((c) => c.gallery)).toBe(false);
  });
  it("takes the gallery from a Product entry's images, whatever folder they are in", () => {
    const a = "https://cdn.other.example/a/front.jpg", b = "https://cdn.other.example/b/back.jpg";
    const got = candidatePictures({ pageUrl, html: `<img src="${review(1)}">`, plainHtml: "", openGraph: [],
      jsonLd: [{ "@type": "BreadcrumbList" }, { "@type": "Product", image: [a, { url: b }] }] });
    expect(got).toEqual([{ url: a, gallery: true }, { url: b, gallery: true }, { url: review(1), gallery: false }]);
  });
  it("reads a Product entry whose image is one address", () => {
    const got = candidatePictures({ pageUrl, html: "", plainHtml: "", openGraph: [], jsonLd: [{ "@type": ["Product"], image: main }] });
    expect(got).toEqual([{ url: main, gallery: true }]);
  });
  it("never returns more than the limit, and never drops a gallery picture for another", () => {
    const many = Array.from({ length: 60 }, (_, i) => `<img src="https://cdn.example/other/pic-${i}/x.jpg">`).join("");
    const got = candidatePictures({ ...page, html: many + html });
    expect(got).toHaveLength(PAGE_CANDIDATES_MAX);
    expect(got.filter((c) => c.gallery)).toHaveLength(10);
  });
  it("survives a page with nothing in it", () => {
    expect(candidatePictures({ pageUrl, html: "", plainHtml: "", openGraph: [], jsonLd: [] })).toEqual([]);
    expect(candidatePictures({ pageUrl: "not a url", html, plainHtml, openGraph: og, jsonLd: [null, "x", 3] }).length).toBeGreaterThan(0);
  });
  it("keeps a full-size original over its own smaller copies (final review 1)", () => {
    const base = "https://shop.example/wp-content/uploads/2024/05/cream-1";
    const out = candidatePictures({ pageUrl: "https://shop.example/p/cream", plainHtml: "", jsonLd: [],
      html: `<img src="${base}-300x300.jpg"><img src="${base}.jpg"><img src="${base}-150x150.jpg">`,
      openGraph: [{ property: "og:image", content: `${base}.jpg` }] });
    expect(out).toEqual([{ url: `${base}.jpg`, gallery: true }]);
    const late = candidatePictures({ pageUrl: "https://shop.example/p/cream", plainHtml: "", jsonLd: [], openGraph: [],
      html: `<img src="${base}-300x300.jpg"><img src="${base}-600x600.jpg"><img src="${base}.jpg">` });
    expect(late.map((c) => c.url)).toEqual([`${base}.jpg`]);
  });
  it("when the page lists the product's own pictures, only those are its gallery (final review 2)", () => {
    const f = (name: string) => `https://shop.example/cdn/shop/files/${name}.jpg`;
    const out = candidatePictures({ pageUrl: "https://shop.example/products/cream", plainHtml: "", openGraph: [],
      jsonLd: [{ "@type": "Product", image: [f("cream-front"), f("cream-back")] }],
      html: [f("cream-front"), f("other-serum"), f("home-banner"), f("cream-back")].map((u) => `<img src="${u}">`).join("") });
    expect(out).toEqual([
      { url: f("cream-front"), gallery: true }, { url: f("cream-back"), gallery: true },
      { url: f("other-serum"), gallery: false }, { url: f("home-banner"), gallery: false },
    ]);
  });
});
