import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let pathname = "/admin/models/gemini%3Agemini-omni-1.1-flash";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/actions/ai-models", () => ({}));

import type { AttentionItem, ModelListRow } from "@/lib/admin/models-list";
import { BrowseRow } from "../browse-row";
import { ModelsBrowse } from "../models-browse";
import { NeedsALookButton } from "../needs-a-look-button";
import { NeedsALookCard } from "../needs-a-look-card";

const base: ModelListRow = {
  id: "gemini:gemini-omni-1.1-flash",
  label: "Gemini Omni 1.1 Flash",
  provider: "Google",
  kind: "video",
  group: "Video",
  status: "live",
  broken: false,
  order: 0,
  price: { kind: "price", usd: 0.0337925, unit: "a second", varies: true },
  typical: { credits: 815, label: "8 s, 720p" },
  atCost: false,
  next: { chip: "−31%", tone: "down", date: "3 Dec", when: "Starts 3 Dec 2026, 13:30 IST.", credits: 560 },
  changed: null,
  month: { runs: 174, costUsd: 101.0808 },
};
const rows: ModelListRow[] = [
  base,
  { ...base, id: "kling:kling-3-0", label: "Kling 3.0", provider: "Kling", order: 1, next: null, changed: "23 Nov", month: null },
  { ...base, id: "kling:kling-3-1-omni", label: "Kling 3.1 Omni", provider: "Kling", status: "draft", order: 2, price: null, typical: null, next: null, month: null },
  { ...base, id: "openai:gpt-5", label: "GPT-5", provider: "OpenAI", kind: "text", group: "Text", order: 3, next: null, month: null },
  { ...base, id: "veo:veo-3-1-fast", label: "Veo 3.1 Fast", provider: "Veo", status: "retired", order: 4, next: null, month: null },
];
const row = (r: ModelListRow, over: { selected?: boolean; flag?: string | null } = {}) =>
  renderToStaticMarkup(<ul><BrowseRow row={r} selected={over.selected ?? false} flag={over.flag ?? null} /></ul>);
const attention: AttentionItem[] = [
  { key: "a", modelId: "kling:kling-3-1-omni", tone: "warn", name: "Kling 3.1 Omni", text: "has no price, so agencies can't use it yet", detail: "", action: "Add prices", href: "/admin/models/kling%3Akling-3-1-omni?change=1" },
  { key: "b", modelId: base.id, tone: "next", name: base.label, text: "prices drop 31% on 3 Dec, in 7 days", detail: "A typical run goes from 815 to 560 credits.", action: "Review", href: "/admin/models/x?change=1" },
];

describe("BrowseRow", () => {
  it("shows name, maker, a typical run in credits and this month's runs, and links to the model", () => {
    const out = row(base);
    expect(out).toContain('href="/admin/models/gemini%3Agemini-omni-1.1-flash"');
    for (const t of ["Gemini Omni 1.1 Flash", "Google", "815 credits", "174 runs · "]) expect(out).toContain(t);
    expect(out).toContain('title="A typical run: 8 s, 720p"');
    expect(out).not.toContain(">gemini:gemini-omni-1.1-flash<");
  });

  it("marks the open model, and names its dot", () => {
    expect(row(base, { selected: true })).toContain('aria-current="page"');
    expect(row(base)).not.toContain("aria-current");
    expect(row(base, { flag: "Price change coming" })).toContain('aria-label="Price change coming"');
  });

  it("words a draft with no price, an at-cost model and one that fails its check", () => {
    const draft = row(rows[2]);
    for (const t of ["No price yet", "Kling · Draft", "No runs"]) expect(draft).toContain(t);
    expect(row({ ...base, typical: null, atCost: true })).toContain("Charged at cost");
    expect(row({ ...base, broken: true, price: null, typical: null })).toContain("Fails its check");
  });
});

describe("ModelsBrowse", () => {
  it("lists every kind with its count, Retired last, and the open model's kind in picker order", () => {
    pathname = "/admin/models/gemini%3Agemini-omni-1.1-flash";
    const out = renderToStaticMarkup(<ModelsBrowse rows={rows} attention={attention} />);
    for (const t of ["Video", "Image", "Text", "Audio &amp; lip sync", "Other", "Retired", 'placeholder="Search models or providers"']) expect(out).toContain(t);
    expect(out.indexOf(">Other<")).toBeLessThan(out.indexOf(">Retired<"));
    expect(out).toContain(">2 live<");
    expect(out.indexOf("Gemini Omni 1.1 Flash")).toBeLessThan(out.indexOf("Kling 3.1 Omni"));
    expect(out).not.toContain("GPT-5");
    expect(out).not.toContain("Veo 3.1 Fast");
    expect(out).toContain("Picker order");
  });

  it("dots the models under Needs a look, a problem before a price change", () => {
    pathname = "/admin/models/gemini%3Agemini-omni-1.1-flash";
    const out = renderToStaticMarkup(<ModelsBrowse rows={rows} attention={attention} />);
    expect(out).toContain('aria-label="Price change coming"');
    expect(out).toContain('aria-label="Needs a look"');
  });

  it("follows the open model to its kind", () => {
    pathname = "/admin/models/openai%3Agpt-5";
    const out = renderToStaticMarkup(<ModelsBrowse rows={rows} attention={[]} />);
    expect(out).toContain("GPT-5");
    expect(out).not.toContain("Gemini Omni 1.1 Flash");
  });

  it("says so when a kind has no models", () => {
    expect(renderToStaticMarkup(<ModelsBrowse rows={[]} attention={[]} />)).toContain("No models here yet.");
  });
});

describe("NeedsALookButton", () => {
  it("counts what needs a look, and is not there when nothing does", () => {
    expect(renderToStaticMarkup(<NeedsALookButton items={attention} />)).toMatch(/>2<\/span> need a look/);
    expect(renderToStaticMarkup(<NeedsALookButton items={attention.slice(1)} />)).toMatch(/>1<\/span> needs a look/);
    expect(renderToStaticMarkup(<NeedsALookButton items={[]} />)).toBe("");
  });
});

describe("NeedsALookCard", () => {
  const items: AttentionItem[] = [
    { key: "a", modelId: "kling:kling-3-1-omni", tone: "warn", name: "Kling 3.1 Omni", text: "has no price, so agencies can't use it yet", detail: "", action: "Add prices", href: "/admin/models/kling%3Akling-3-1-omni?change=1" },
    { key: "b", modelId: base.id, tone: "next", name: base.label, text: "prices drop 31% on 3 Dec, in 7 days", detail: "A typical run goes from 815 to 560 credits.", action: "Review", href: "/admin/models/x?change=1" },
  ];

  it("lists each item on one line with its one action", () => {
    const out = renderToStaticMarkup(<NeedsALookCard items={items} />);
    expect(out).toContain("Needs a look");
    expect(out).toContain("Kling 3.1 Omni </span><span class=\"\">has no price, so agencies can&#x27;t use it yet.</span>");
    expect(out).toContain("Gemini Omni 1.1 Flash: ");
    expect(out).toContain("A typical run goes from 815 to 560 credits.");
    expect(out).toContain('aria-label="Add prices: Kling 3.1 Omni"');
    expect(out).toContain('aria-label="Review: Gemini Omni 1.1 Flash"');
  });

  it("is nothing when nothing needs a look", () => {
    expect(renderToStaticMarkup(<NeedsALookCard items={[]} />)).toBe("");
  });
});
