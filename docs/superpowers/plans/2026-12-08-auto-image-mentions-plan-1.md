# Automatic @mentions in the multishot writer, plan 1 of 2

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The multishot writer links each person, product and place it names to the right attached picture, as chips placed by code; pictures the canvas knows nothing about get an automatic name and description the first time a prompt needs them.

**Architecture:** Each attached picture gets a handle and a label (what the canvas knows, else its saved name and description). The writer returns `mentions: [{ ref, phrase }]` per beat, `ref` held to the attached handles by a schema enum. Code checks every mention, retries once with the problems, drops what still fails (noted in the writer notes), and inserts the stored `@[Label](id)` chip after each surviving phrase, so everything downstream (rendering per model, the beat editor, the roles line) works unchanged. A picture's name and description (its "card") is written by one vision call and kept in a new URL-keyed cache table, `media_cards`, like `media_facts` and `media_transcripts`.

**Tech Stack:** Next.js route handlers, OpenAI chat completions with strict `json_schema`, Supabase (service role), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-08-auto-image-mentions-design.md](../specs/2026-12-08-auto-image-mentions-design.md) (D619).

**Plan 2 (later, separate):** names and descriptions written ahead of time (after upload, after a Composite or Image Gen output, with the prompt where a Prompt node writes it, with storyboard panel prompts) and the name shown as the node's editable title. Plan 1 alone already covers every picture, because a picture without a name and description gets one at its first write.

## Global constraints

- The writer never writes a token, a handle or "reference image N" into beat text; numbering stays at the send boundary (D272, D308).
- What the canvas knows always beats a card: avatar front and sheet, script product and its angles, script location, storyboard panel and still never get a card.
- A person on a card is always "unnamed person"; code refuses to link an unnamed person to a personal name.
- A card call is recorded as cost (`recordProviderCost`, type `image_analysis`), never charged in credits. Model `gpt-6-luna` (already registered and priced, 0110/0111).
- A failed card call never fails a write: the picture falls back to its canvas label.
- No SQL is run and no migration is applied by the implementer: the user applies `0112`.
- Database changes follow the `database-schema` skill: schema map, migration doc and migration text test in the same change.
- Performance: card lookups are one query for all pictures of a write (`in (...)`), missing cards are written in parallel, and a generation prompt lookup is one query.
- Commits: no Claude/AI attribution lines of any kind.
- Testing: `npx tsc --noEmit` plus the focused test files named in each task; the full suite only before merging.

## File map

| File | New/changed | Responsibility |
|---|---|---|
| `supabase/migrations/0112_media_cards.sql` | new | The `media_cards` cache table |
| `src/lib/db/media-cards.ts` | new | Read and save cards by URL |
| `src/lib/permissions/migration-0112.test.ts` | new | Pins the migration text |
| `docs/database-schema.md`, `docs/auth-production-migration.md` | changed | Schema map and apply notes |
| `src/lib/pictures/card.ts` | new | The card prompt, schema and one card call |
| `src/lib/pictures/ensure-cards.ts` | new | Cards for a write: read cached, write missing in parallel, save |
| `src/lib/nodes/resolve-inputs.ts` | changed | `mapUpstreamForVideo` adds `picture` (source and canvas name) |
| `src/lib/nodes/mentions/roster.ts` | new | Handles and labels for the attached pictures |
| `src/lib/nodes/mentions/check.ts` | new | The four checks, retry feedback, dropped-mention notes |
| `src/lib/nodes/mentions/place.ts` | new | Insert chips after phrases; strip chips for the writer |
| `src/prompts/multishot-prompt-generate.ts` | changed | MENTIONS and SEVERAL PICTURES OF ONE THING blocks; schemas take handles |
| `src/prompts/multishot-prompt-kling.ts`, `multishot-prompt-seedance.ts` | changed | Prompt id bumps |
| `src/lib/nodes/compose-message.ts` | changed | `buildUserContent` takes per-image labels |
| `src/app/api/nodes/[id]/multishot-prompt/route.ts` | changed | Wires cards, roster, checks, retry and placement |

---

### Task 1: The `media_cards` cache table

**Files:**
- Create: `supabase/migrations/0112_media_cards.sql`
- Create: `src/lib/db/media-cards.ts`
- Create: `src/lib/permissions/migration-0112.test.ts`
- Modify: `docs/database-schema.md` (Media caches section, "up to" line)
- Modify: `docs/auth-production-migration.md` (new section at the end)

**Interfaces:**
- Produces: `type PictureCard = { kind: CardKind; name: string; about: string }`, `type CardKind = "person" | "product" | "place" | "storyboard" | "logo" | "style" | "scene"`, `listMediaCards(urls: string[]): Promise<Map<string, PictureCard>>`, `saveMediaCards(rows: Array<{ url: string; card: PictureCard; model: string }>): Promise<void>`.

Why a new table (write this reasoning into the migration header and the PR): the browser's autosave upserts each node's whole `data` (`saveCanvasNodes`, `src/lib/db/nodes.ts`), so a card the server wrote into node data would be overwritten. A card is a fact about one picture URL, shared by every node that shows that picture; the existing global caches keyed by media URL (`media_facts` 0059, `media_transcripts` 0060) are this exact shape.

- [ ] **Step 1: Write the migration test**

```ts
// src/lib/permissions/migration-0112.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SQL is checked by hand on staging (docs/auth-production-migration.md); this pins what the code reads.
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0112_media_cards.sql"), "utf8");

describe("migration 0112", () => {
  it("keeps one card per picture URL, like the other media caches", () => {
    expect(SQL).toMatch(/create table if not exists media_cards \(\s*url\s+text primary key/);
  });
  it("holds the kind, name and description the writer reads, and the model that wrote them", () => {
    for (const col of ["kind ", "name ", "about ", "model "]) expect(SQL).toContain(col);
    expect(SQL).toContain("check (kind in ('person', 'product', 'place', 'storyboard', 'logo', 'style', 'scene'))");
  });
  it("is reached only through the service role", () => {
    expect(SQL).toContain("alter table media_cards enable row level security;");
    expect(SQL).not.toContain("create policy");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/permissions/migration-0112.test.ts`
Expected: FAIL, `ENOENT ... 0112_media_cards.sql`.

- [ ] **Step 3: Write the migration**

```sql
-- Picture names and descriptions for the multishot writer (D619).
-- Spec: docs/superpowers/specs/2026-12-08-auto-image-mentions-design.md
--
-- media_cards: what a picture is (kind), a 2-5 word name and a one-line description, written once
-- per picture URL by a model looking at the picture. Keyed by URL like media_facts (0059) and
-- media_transcripts (0060): a stored file never changes, so its card never goes stale, and a node
-- whose picture changes points at a new URL and gets a new card. Not node data: the canvas autosave
-- upserts each node's whole `data`, so a card the server wrote there would be overwritten.

create table if not exists media_cards (
  url        text primary key,
  kind       text not null check (kind in ('person', 'product', 'place', 'storyboard', 'logo', 'style', 'scene')),
  name       text not null,
  about      text not null,
  model      text not null,
  created_at timestamptz not null default now()
);

-- The app reads and writes through the service-role client.
alter table media_cards enable row level security;
```

- [ ] **Step 4: Write the db module**

```ts
// src/lib/db/media-cards.ts
// A picture's name and description, kept once per picture URL (D619, migration 0112).
import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";

export const CARD_KINDS = ["person", "product", "place", "storyboard", "logo", "style", "scene"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export type PictureCard = { kind: CardKind; name: string; about: string };

type CardRow = { url: string; kind: CardKind; name: string; about: string };

export async function listMediaCards(urls: string[]): Promise<Map<string, PictureCard>> {
  const out = new Map<string, PictureCard>();
  if (urls.length === 0) return out;
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from("media_cards").select("url, kind, name, about").in("url", urls);
  if (error) throw error;
  for (const row of (data ?? []) as CardRow[]) out.set(row.url, { kind: row.kind, name: row.name, about: row.about });
  return out;
}

export async function saveMediaCards(rows: Array<{ url: string; card: PictureCard; model: string }>): Promise<void> {
  if (rows.length === 0) return;
  const supabase = createServerSupabase();
  const { error } = await supabase.from("media_cards").upsert(
    rows.map((r) => ({ url: r.url, kind: r.card.kind, name: r.card.name, about: r.card.about, model: r.model })),
    { onConflict: "url" },
  );
  if (error) throw error;
}
```

- [ ] **Step 5: Update the schema map**

In `docs/database-schema.md`: change the "up to **0111**" line to "up to **0112**", adding "`0112_media_cards.sql`" as the last file and "then the multishot writer's picture cards 0112 (D619)" to the sentence listing recent migrations. Under `## Media caches`, after `### media_transcripts`, add:

```markdown
### media_cards
A picture's kind, short name and one-line description, written once by a model looking at it, for the multishot writer's picture labels (D619). *0112*
- `url` text PK · `kind` check person/product/place/storyboard/logo/style/scene · `name` · `about` · `model`
- RLS: service role only.
```

- [ ] **Step 6: Add the apply notes**

At the end of `docs/auth-production-migration.md`:

```markdown
## Migration 0112 — picture names and descriptions (D619, 2026-12-08)

`supabase/migrations/0112_media_cards.sql`. Paste into the Supabase SQL editor → Run, after 0111. Adds the `media_cards` cache table (one row per picture URL). Nothing reads it until the multishot writer change ships; an empty table is valid.

**Verify:** `select count(*) from media_cards;` returns 0 right after applying, and `select relrowsecurity from pg_class where relname = 'media_cards';` returns true.

**Rollback:** `drop table if exists media_cards;` (the writer then writes a card for every picture again on first use).
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/lib/permissions/migration-0112.test.ts src/lib/db/schema-map.test.ts`
Expected: PASS (both).

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0112_media_cards.sql src/lib/db/media-cards.ts src/lib/permissions/migration-0112.test.ts docs/database-schema.md docs/auth-production-migration.md
git commit -m "feat(db): media_cards, a picture's name and description kept per URL (0112, D619)"
```

---

### Task 2: Writing a picture's name and description

**Files:**
- Create: `src/lib/pictures/card.ts`
- Create: `src/lib/pictures/ensure-cards.ts`
- Test: `src/lib/pictures/__tests__/card.test.ts`, `src/lib/pictures/__tests__/ensure-cards.test.ts`

**Interfaces:**
- Consumes: `PictureCard`, `CardKind`, `CARD_KINDS`, `listMediaCards`, `saveMediaCards` (Task 1); `createOpenAI` (`src/lib/openai/server.ts`); `openAiCost`, `recordAfterResponse`, `type RecordFor` (`src/lib/generations/record-for.ts`).
- Produces: `CARD_MODEL = "gpt-6-luna"`, `CARD_SYSTEM`, `CARD_SCHEMA`, `cardHint(ctx: CardContext): string`, `type CardContext = { filename?: string; prompt?: string }`, `parseCard(raw: unknown): PictureCard | null`, `writeCard(url: string, ctx: CardContext, recordFor?: RecordFor): Promise<PictureCard | null>`, `ensureCards(pictures: Array<{ url: string; ctx: CardContext }>, recordFor?: RecordFor, deps?: EnsureDeps): Promise<Map<string, PictureCard>>`.

- [ ] **Step 1: Write the failing tests for the pure parts**

```ts
// src/lib/pictures/__tests__/card.test.ts
import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cardHint, parseCard, CARD_SYSTEM } from "../card";

describe("cardHint", () => {
  it("passes an upload's file name and a generated picture's prompt", () => {
    expect(cardHint({ filename: "Black Toyota Vellfire Model Sheet.png" })).toBe("File name: Black Toyota Vellfire Model Sheet.png");
    expect(cardHint({ prompt: "Ananya holds the slides" })).toBe("It was generated from this prompt: Ananya holds the slides");
    expect(cardHint({})).toBe("No other context.");
  });
  it("cuts a long prompt to 600 characters", () => {
    expect(cardHint({ prompt: "x".repeat(900) }).length).toBe("It was generated from this prompt: ".length + 600);
  });
});

describe("parseCard", () => {
  it("keeps a well-formed card", () => {
    expect(parseCard({ kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" }))
      .toEqual({ kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" });
  });
  it("never keeps a person's name: a person is always unnamed", () => {
    expect(parseCard({ kind: "person", name: "Priya", about: "Woman in a mustard kurta" })?.name).toBe("unnamed person");
  });
  it("rejects an unknown kind or empty text", () => {
    expect(parseCard({ kind: "animal", name: "Dog", about: "A dog" })).toBeNull();
    expect(parseCard({ kind: "product", name: " ", about: "x" })).toBeNull();
    expect(parseCard(null)).toBeNull();
  });
});

describe("CARD_SYSTEM", () => {
  it("tells the model never to give a person a name", () => {
    expect(CARD_SYSTEM).toContain('Never give a person a personal name, even if the context has one: write "unnamed person".');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/pictures/__tests__/card.test.ts`
Expected: FAIL, cannot find module `../card`.

- [ ] **Step 3: Write `card.ts`**

```ts
// src/lib/pictures/card.ts
// D619 — a picture's kind, short name and one-line description, written by one vision call.
// Tested on 38 real production pictures: 2.6 s median, 2.8 s average.
import "server-only";
import { createOpenAI } from "@/lib/openai/server";
import { CARD_KINDS, type PictureCard } from "@/lib/db/media-cards";
import { openAiCost, recordAfterResponse, type RecordFor } from "@/lib/generations/record-for";

export const CARD_MODEL = "gpt-6-luna";
export type CardContext = { filename?: string; prompt?: string };

export const CARD_SYSTEM = `You label one picture for a video team that picks reference pictures.
kind: person (one person or the same person from several angles), product (an object or packshot, or one product from several angles), place (a location with no main subject), storyboard (sketch panels), logo (a brand mark), style (kept for colour or light only), scene (a full scene with people and things in it).
name: 2 to 5 words. Use a brand or model name only when it is readable in the picture or given in the context. Never give a person a personal name, even if the context has one: write "unnamed person".
about: at most 15 words on what tells it apart (colour, model, outfit, material, framing, setting).`;

export const CARD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "name", "about"],
  properties: {
    kind: { type: "string", enum: [...CARD_KINDS] },
    name: { type: "string", description: "2 to 5 words. A person is always \"unnamed person\"." },
    about: { type: "string", description: "At most 15 words: what tells it apart." },
  },
} as const;

export function cardHint(ctx: CardContext): string {
  const lines = [
    ctx.filename ? `File name: ${ctx.filename}` : "",
    ctx.prompt ? `It was generated from this prompt: ${ctx.prompt.slice(0, 600)}` : "",
  ].filter(Boolean);
  return lines.join("\n") || "No other context.";
}

export function parseCard(raw: unknown): PictureCard | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, name, about } = raw as Record<string, unknown>;
  if (typeof kind !== "string" || !(CARD_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof name !== "string" || !name.trim() || typeof about !== "string" || !about.trim()) return null;
  // The prompt says it; code makes sure of it. A name on a person is how a wrong face gets linked.
  const cleanName = kind === "person" ? "unnamed person" : name.trim().slice(0, 60);
  return { kind: kind as PictureCard["kind"], name: cleanName, about: about.trim().slice(0, 160) };
}

/** One card call. Null on any failure: a missing card never fails the write that wanted it. */
export async function writeCard(url: string, ctx: CardContext, recordFor?: RecordFor): Promise<PictureCard | null> {
  try {
    const openai = createOpenAI();
    const r = await openai.chat.completions.create({
      model: CARD_MODEL,
      response_format: { type: "json_schema", json_schema: { name: "picture_card", schema: CARD_SCHEMA as unknown as Record<string, unknown>, strict: true } },
      messages: [
        { role: "system", content: CARD_SYSTEM },
        { role: "user", content: [{ type: "text", text: cardHint(ctx) }, { type: "image_url", image_url: { url, detail: "low" } }] },
      ],
    });
    recordAfterResponse(openAiCost(recordFor, "image_analysis", CARD_MODEL, r.usage, "chat"));
    return parseCard(JSON.parse(r.choices[0]?.message?.content ?? "null"));
  } catch (e) {
    console.error("[picture-card]", url.slice(-60), e instanceof Error ? e.message : e);
    return null;
  }
}
```

- [ ] **Step 4: Write the failing test for `ensureCards`**

```ts
// src/lib/pictures/__tests__/ensure-cards.test.ts
import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { ensureCards } from "../ensure-cards";
import type { PictureCard } from "@/lib/db/media-cards";

const TUMBLER: PictureCard = { kind: "product", name: "Sage tumbler", about: "Sage-green insulated tumbler" };
const MUG: PictureCard = { kind: "product", name: "Green mug", about: "Matte sage-green mug" };

describe("ensureCards", () => {
  it("reads every card in one query and writes only the missing ones, then saves them", async () => {
    const list = vi.fn(async () => new Map([["u1", TUMBLER]]));
    const write = vi.fn(async () => MUG);
    const save = vi.fn(async () => {});
    const out = await ensureCards([{ url: "u1", ctx: {} }, { url: "u2", ctx: { filename: "IMG_1.jpg" } }], undefined, { list, write, save });
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(["u1", "u2"]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("u2", { filename: "IMG_1.jpg" }, undefined);
    expect(save).toHaveBeenCalledWith([{ url: "u2", card: MUG, model: "gpt-6-luna" }]);
    expect(out.get("u1")).toEqual(TUMBLER);
    expect(out.get("u2")).toEqual(MUG);
  });
  it("leaves a picture out when its card call fails, and still saves the others", async () => {
    const write = vi.fn(async (url: string) => (url === "u1" ? null : MUG));
    const save = vi.fn(async () => {});
    const out = await ensureCards([{ url: "u1", ctx: {} }, { url: "u2", ctx: {} }], undefined, { list: async () => new Map(), write, save });
    expect(out.has("u1")).toBe(false);
    expect(save).toHaveBeenCalledWith([{ url: "u2", card: MUG, model: "gpt-6-luna" }]);
  });
  it("never fails the write when the cache cannot be read or saved", async () => {
    const out = await ensureCards([{ url: "u1", ctx: {} }], undefined, {
      list: async () => { throw new Error("db down"); },
      write: async () => MUG,
      save: async () => { throw new Error("db down"); },
    });
    expect(out.get("u1")).toEqual(MUG);
  });
  it("asks for each URL once", async () => {
    const list = vi.fn(async () => new Map());
    const write = vi.fn(async () => MUG);
    await ensureCards([{ url: "u1", ctx: {} }, { url: "u1", ctx: {} }], undefined, { list, write, save: async () => {} });
    expect(list).toHaveBeenCalledWith(["u1"]);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 5: Write `ensure-cards.ts`**

```ts
// src/lib/pictures/ensure-cards.ts
// D619 — the cards one write needs: one read for all, the missing ones written in parallel, saved.
import "server-only";
import { listMediaCards, saveMediaCards, type PictureCard } from "@/lib/db/media-cards";
import { CARD_MODEL, writeCard, type CardContext } from "./card";
import type { RecordFor } from "@/lib/generations/record-for";

export type EnsureDeps = {
  list?: typeof listMediaCards;
  write?: typeof writeCard;
  save?: typeof saveMediaCards;
};

export async function ensureCards(
  pictures: Array<{ url: string; ctx: CardContext }>,
  recordFor?: RecordFor,
  deps: EnsureDeps = {},
): Promise<Map<string, PictureCard>> {
  const list = deps.list ?? listMediaCards;
  const write = deps.write ?? writeCard;
  const save = deps.save ?? saveMediaCards;

  const byUrl = new Map<string, CardContext>();
  for (const p of pictures) if (!byUrl.has(p.url)) byUrl.set(p.url, p.ctx);
  const urls = [...byUrl.keys()];

  let cards = new Map<string, PictureCard>();
  try {
    cards = await list(urls);
  } catch (e) {
    console.error("[picture-card]", "read failed", e instanceof Error ? e.message : e);
  }

  const missing = urls.filter((u) => !cards.has(u));
  const written = await Promise.all(missing.map(async (u) => ({ url: u, card: await write(u, byUrl.get(u)!, recordFor) })));
  const fresh = written.filter((w): w is { url: string; card: PictureCard } => w.card !== null);
  for (const w of fresh) cards.set(w.url, w.card);

  try {
    await save(fresh.map((w) => ({ ...w, model: CARD_MODEL })));
  } catch (e) {
    console.error("[picture-card]", "save failed", e instanceof Error ? e.message : e);
  }
  return cards;
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/pictures/__tests__`
Expected: PASS (all).

- [ ] **Step 7: Commit**

```bash
git add src/lib/pictures
git commit -m "feat(pictures): write a picture's name and description once and keep it (D619)"
```

---

### Task 3: What each attached picture is

**Files:**
- Modify: `src/lib/nodes/resolve-inputs.ts` (`UpstreamPreview` type and `mapUpstreamForVideo`)
- Test: `src/lib/nodes/__tests__/picture-source.test.ts`

**Interfaces:**
- Consumes: `scriptAssetTagOf` (`src/lib/scripts/asset-nodes.ts`), `isGeneratedImageType`.
- Produces: `type PictureSource = "avatar" | "avatar-sheet" | "product" | "product-angle" | "location" | "storyboard" | "still" | "generated" | "sketch" | "upload"`; `UpstreamPreview.picture?: { source: PictureSource; name: string | null }`; exported `pictureOf(u: RawUpstream): { source: PictureSource; name: string | null }`.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/nodes/__tests__/picture-source.test.ts
import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { pictureOf } from "../resolve-inputs";

const row = (type: string, data: Record<string, unknown>) => ({ nodeId: "n", versionId: null, type, data, activeOutput: null });

describe("pictureOf", () => {
  it("reads an avatar's front and sheet from the presenter mark", () => {
    expect(pictureOf(row("file", { presenter: true, title: "Ananya" }))).toEqual({ source: "avatar", name: "Ananya" });
    expect(pictureOf(row("file", { presenter: "sheet", title: "Ananya" }))).toEqual({ source: "avatar-sheet", name: "Ananya" });
  });
  it("reads a script product, its other angles and a location from the script tag", () => {
    expect(pictureOf(row("file", { scriptAsset: { kind: "product", id: "p", name: "Chai pouch", angle: 0 } }))).toEqual({ source: "product", name: "Chai pouch" });
    expect(pictureOf(row("file", { scriptAsset: { kind: "product", id: "p", name: "Chai pouch", angle: 2 } }))).toEqual({ source: "product-angle", name: "Chai pouch" });
    expect(pictureOf(row("file", { scriptAsset: { kind: "location", id: "l", name: "Kitchen", angle: 0 } }))).toEqual({ source: "location", name: "Kitchen" });
    expect(pictureOf(row("composite", { scriptAsset: { kind: "storyboard", id: "S3", name: "S3 storyboard", angle: 0 } }))).toEqual({ source: "storyboard", name: "S3 storyboard" });
    expect(pictureOf(row("composite", { scriptAsset: { kind: "still", id: "S3", name: "S3 still", angle: 0 } }))).toEqual({ source: "still", name: "S3 still" });
  });
  it("calls a generated picture generated, a drawing a sketch, anything else an upload", () => {
    expect(pictureOf(row("composite", { title: "Sofa still" }))).toEqual({ source: "generated", name: "Sofa still" });
    expect(pictureOf(row("image-gen", {}))).toEqual({ source: "generated", name: null });
    expect(pictureOf(row("draw", { title: "Layout" }))).toEqual({ source: "sketch", name: "Layout" });
    expect(pictureOf(row("file", { filename: "IMG_2034.jpg" }))).toEqual({ source: "upload", name: "IMG_2034.jpg" });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/nodes/__tests__/picture-source.test.ts`
Expected: FAIL, `pictureOf` is not exported.

- [ ] **Step 3: Implement**

In `src/lib/nodes/resolve-inputs.ts`, add `scriptAssetTagOf` to the imports from `@/lib/scripts/asset-nodes` (add the import if the file does not import from there yet), add the field to `UpstreamPreview`:

```ts
  /** D619 — what this picture is, for the multishot writer's labels. Set on picture rows only. */
  picture?: { source: PictureSource; name: string | null };
```

and add, above `mapUpstreamForVideo`:

```ts
export type PictureSource =
  | "avatar" | "avatar-sheet" | "product" | "product-angle" | "location"
  | "storyboard" | "still" | "generated" | "sketch" | "upload";

/** D619 — what the canvas knows about a picture row: its source, and its name when it has one. */
export function pictureOf(u: RawUpstream): { source: PictureSource; name: string | null } {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const title = text(u.data.title);
  if (u.data.presenter === "sheet") return { source: "avatar-sheet", name: title };
  if (u.data.presenter === true) return { source: "avatar", name: title };
  const tag = scriptAssetTagOf(u.data);
  if (tag?.kind === "product") return { source: tag.angle > 0 ? "product-angle" : "product", name: tag.name };
  if (tag?.kind === "location") return { source: "location", name: tag.name };
  if (tag?.kind === "storyboard") return { source: "storyboard", name: tag.name };
  if (tag?.kind === "still") return { source: "still", name: tag.name };
  if (isGeneratedImageType(u.type)) return { source: "generated", name: title };
  if (u.type === "draw") return { source: "sketch", name: title };
  return { source: "upload", name: title ?? text(u.data.filename) };
}
```

In `mapUpstreamForVideo`, add `picture: pictureOf(u)` to the two returns that carry a `fileUrl` (the generated-image branch and the `file`/`draw` branch).

- [ ] **Step 4: Run the test and the existing resolver tests**

Run: `npx vitest run src/lib/nodes/__tests__/picture-source.test.ts src/lib/nodes/resolve-inputs.test.ts`
Expected: PASS. If an existing test compares a whole `UpstreamPreview` with `toEqual`, add the `picture` field to its expected object.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nodes/resolve-inputs.ts src/lib/nodes/__tests__/picture-source.test.ts
git commit -m "feat(multishot): say what each attached picture is (D619)"
```

---

### Task 4: Handles and labels for the writer

**Files:**
- Create: `src/lib/nodes/mentions/roster.ts`
- Test: `src/lib/nodes/mentions/__tests__/roster.test.ts`

**Interfaces:**
- Consumes: `PictureSource`, `UpstreamPreview` (Task 3), `PictureCard` (Task 1).
- Produces:
  - `type RosterEntry = { id: string; url: string; handle: string; label: string; source: PictureSource; group: string; unnamedPerson: boolean; displayName: string }`
  - `CANVAS_KNOWN: ReadonlySet<PictureSource>` (avatar, avatar-sheet, product, product-angle, location, storyboard, still)
  - `needsCard(source: PictureSource): boolean`
  - `buildRoster(pictures: Array<{ id: string; url: string; source: PictureSource; name: string | null }>, cards: Map<string, PictureCard>): RosterEntry[]`
  - `rosterLine(entry: RosterEntry, index: number): string` → `Reference image N · ref: <handle> · <label>`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/nodes/mentions/__tests__/roster.test.ts
import { describe, it, expect } from "vitest";
import { buildRoster, rosterLine, needsCard } from "../roster";

const pic = (id: string, source: any, name: string | null, url = `https://x/${id}.png`) => ({ id, url, source, name });

describe("buildRoster", () => {
  it("labels what the canvas knows, and never asks for a card for it", () => {
    const r = buildRoster([
      pic("a1", "avatar", "Nirmala"), pic("a1:sheet", "avatar-sheet", "Nirmala"),
      pic("p1", "product", "Buta-8 bottle"), pic("p1:1", "product-angle", "Buta-8 bottle"),
      pic("l1", "location", "Clean kitchen counter"), pic("s1", "storyboard", "S3 storyboard"),
    ], new Map());
    expect(r.map((e) => e.label)).toEqual([
      "person · Nirmala (avatar)",
      "person · Nirmala (avatar profile sheet: the same person as Nirmala)",
      "product · Buta-8 bottle",
      "product · Buta-8 bottle (another angle of the same product)",
      "location · Clean kitchen counter",
      "storyboard sketch · S3 storyboard",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["nirmala", "nirmala-sheet", "buta-8-bottle", "buta-8-bottle-angle", "clean-kitchen-counter", "s3-storyboard"]);
    expect(["avatar", "avatar-sheet", "product", "product-angle", "location", "storyboard", "still"].some((s) => needsCard(s as any))).toBe(false);
  });

  it("uses the card for an upload or a generated picture, marked auto", () => {
    const r = buildRoster([pic("f1", "upload", "ChatGPT Image Nov 25.png", "u1"), pic("c1", "generated", null, "u2")], new Map([
      ["u1", { kind: "product", name: "Toyota Camry Sedan", about: "Silver-grey sedan from four angles" }],
      ["u2", { kind: "scene", name: "Silver sedan drift", about: "Sedan powerslides trailing smoke" }],
    ]));
    expect(r.map((e) => e.label)).toEqual([
      "product · Toyota Camry Sedan (auto: Silver-grey sedan from four angles)",
      "scene · Silver sedan drift (auto: Sedan powerslides trailing smoke)",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["toyota-camry-sedan", "silver-sedan-drift"]);
  });

  it("never names an uploaded person, and marks them for the name check", () => {
    const [e] = buildRoster([pic("f1", "upload", "photo_1.jpg", "u1")], new Map([["u1", { kind: "person", name: "unnamed person", about: "Woman in a mustard kurta" }]]));
    expect(e.label).toBe("person · unnamed (auto: Woman in a mustard kurta)");
    expect(e.handle).toBe("unnamed-person");
    expect(e.unnamedPerson).toBe(true);
  });

  it("falls back to the file name, or the kind, when a picture has no card", () => {
    const r = buildRoster([pic("f1", "upload", "IMG_2034.jpg"), pic("c1", "generated", null), pic("c2", "generated", null)], new Map());
    expect(r.map((e) => e.label)).toEqual([
      "upload · IMG_2034.jpg (nothing else is known about it)",
      "generated picture · untitled",
      "generated picture · untitled",
    ]);
    expect(r.map((e) => e.handle)).toEqual(["img-2034", "generated-picture", "generated-picture-2"]);
  });

  it("groups an avatar's front and sheet, and a product's angles, as one thing", () => {
    const r = buildRoster([pic("a1", "avatar", "Ananya"), pic("a1:sheet", "avatar-sheet", "Ananya"), pic("p1", "product", "Pouch"), pic("p1:2", "product-angle", "Pouch")], new Map());
    expect(r.map((e) => e.group)).toEqual(["a1", "a1", "p1", "p1"]);
  });

  it("writes the line the writer reads before each picture", () => {
    const [e] = buildRoster([pic("p1", "product", "Buta-8 bottle")], new Map());
    expect(rosterLine(e, 3)).toBe("Reference image 4 · ref: buta-8-bottle · product · Buta-8 bottle");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/nodes/mentions/__tests__/roster.test.ts`
Expected: FAIL, cannot find module `../roster`.

- [ ] **Step 3: Implement `roster.ts`**

```ts
// src/lib/nodes/mentions/roster.ts
// D619 — the attached pictures as the writer sees them: a handle each, and a label that is what the
// canvas knows, else the picture's card (marked auto), else its file name or kind.
import type { PictureSource } from "@/lib/nodes/resolve-inputs";
import type { PictureCard } from "@/lib/db/media-cards";

export type RosterEntry = {
  /** The upstream row id the stored chip points at (`@[Label](id)`). */
  id: string;
  url: string;
  handle: string;
  label: string;
  source: PictureSource;
  /** Pictures of one thing share a group: an avatar's front and sheet, a product's angles. */
  group: string;
  /** A person known only from a card: never linked to a personal name. */
  unnamedPerson: boolean;
  /** The chip's label name: the canvas name, else the card name, else the file name. */
  displayName: string;
};

export const CANVAS_KNOWN: ReadonlySet<PictureSource> = new Set(["avatar", "avatar-sheet", "product", "product-angle", "location", "storyboard", "still"]);
export const needsCard = (source: PictureSource) => !CANVAS_KNOWN.has(source);

const slug = (s: string) =>
  s.toLowerCase().replace(/\.(png|jpe?g|webp|gif)$/i, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);

function canvasLabel(source: PictureSource, name: string): string {
  switch (source) {
    case "avatar": return `person · ${name} (avatar)`;
    case "avatar-sheet": return `person · ${name} (avatar profile sheet: the same person as ${name})`;
    case "product": return `product · ${name}`;
    case "product-angle": return `product · ${name} (another angle of the same product)`;
    case "location": return `location · ${name}`;
    case "storyboard": return `storyboard sketch · ${name}`;
    case "still": return `approved still of a shot · ${name}`;
    default: return name;
  }
}

const FALLBACK: Record<PictureSource, string> = {
  avatar: "person", "avatar-sheet": "person", product: "product", "product-angle": "product", location: "location",
  storyboard: "storyboard sketch", still: "approved still of a shot", generated: "generated picture", sketch: "sketch", upload: "upload",
};

export function buildRoster(
  pictures: Array<{ id: string; url: string; source: PictureSource; name: string | null }>,
  cards: Map<string, PictureCard>,
): RosterEntry[] {
  const used = new Map<string, number>();
  return pictures.map((p) => {
    const card = needsCard(p.source) ? cards.get(p.url) : undefined;
    const unnamedPerson = card?.kind === "person";
    let label: string;
    let handleBase: string;
    let displayName: string;
    if (!needsCard(p.source)) {
      const name = p.name ?? FALLBACK[p.source];
      label = canvasLabel(p.source, name);
      handleBase = p.source === "avatar-sheet" ? `${name} sheet` : p.source === "product-angle" ? `${name} angle` : name;
      displayName = name;
    } else if (card) {
      label = unnamedPerson ? `person · unnamed (auto: ${card.about})` : `${card.kind} · ${card.name} (auto: ${card.about})`;
      handleBase = unnamedPerson ? "unnamed person" : card.name;
      displayName = unnamedPerson ? (p.name ?? "unnamed person") : card.name;
    } else if (p.source === "upload" && p.name) {
      label = `upload · ${p.name} (nothing else is known about it)`;
      handleBase = p.name;
      displayName = p.name;
    } else {
      label = `${FALLBACK[p.source]} · ${p.name ?? "untitled"}`;
      handleBase = p.name ?? FALLBACK[p.source];
      displayName = p.name ?? FALLBACK[p.source];
    }
    const base = slug(handleBase) || "picture";
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return {
      id: p.id, url: p.url, source: p.source, label, unnamedPerson, displayName,
      handle: n === 1 ? base : `${base}-${n}`,
      group: p.id.split(":")[0],
    };
  });
}

export const rosterLine = (e: RosterEntry, index: number) => `Reference image ${index + 1} · ref: ${e.handle} · ${e.label}`;
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/nodes/mentions/__tests__/roster.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nodes/mentions
git commit -m "feat(multishot): handles and labels for the attached pictures (D619)"
```

---

### Task 5: Checking and placing the mentions

**Files:**
- Create: `src/lib/nodes/mentions/check.ts`
- Create: `src/lib/nodes/mentions/place.ts`
- Test: `src/lib/nodes/mentions/__tests__/check.test.ts`, `src/lib/nodes/mentions/__tests__/place.test.ts`

**Interfaces:**
- Consumes: `RosterEntry` (Task 4).
- Produces:
  - `type Mention = { ref: string; phrase: string }`, `type MentionBeat = { cutId: string; text: string; mentions: Mention[] }`
  - `type MentionProblem = { cutId: string; kind: "phrase" | "pronoun" | "unnamed-person" | "guide"; handle: string; detail: string }`
  - `PERSONAL_NAME: RegExp`
  - `checkMentions(beats: MentionBeat[], roster: RosterEntry[]): MentionProblem[]`
  - `retryFeedback(problems: MentionProblem[], cutOrder: string[]): string`
  - `droppedNotes(problems: MentionProblem[], cutOrder: string[]): string[]`
  - `placeMentions(beat: MentionBeat, roster: RosterEntry[], dropped: Set<string>): string` (the beat text with chips)
  - `withoutChips(text: string): string`

- [ ] **Step 1: Write the failing check tests**

```ts
// src/lib/nodes/mentions/__tests__/check.test.ts
import { describe, it, expect } from "vitest";
import { checkMentions, retryFeedback, droppedNotes, PERSONAL_NAME } from "../check";
import { buildRoster } from "../roster";

const roster = buildRoster([
  { id: "a1", url: "u-a1", source: "avatar", name: "Ananya" },
  { id: "f1", url: "u-f1", source: "upload", name: "photo_1.jpg" },
  { id: "s1", url: "u-s1", source: "storyboard", name: "S1 storyboard" },
  { id: "p1", url: "u-p1", source: "product", name: "Red sliders" },
], new Map([["u-f1", { kind: "person" as const, name: "unnamed person", about: "Woman in a mustard kurta" }]]));

const beat = (text: string, mentions: Array<[string, string]>) => ({ cutId: "c1", text, mentions: mentions.map(([ref, phrase]) => ({ ref, phrase })) });

describe("checkMentions", () => {
  it("accepts a phrase in the beat, in any case", () => {
    expect(checkMentions([beat("Ananya lifts the Red Sliders.", [["ananya", "Ananya"], ["red-sliders", "the red sliders"]])], roster)).toEqual([]);
  });
  it("refuses a phrase that is not in the beat", () => {
    expect(checkMentions([beat("Ananya waves.", [["red-sliders", "the crimson slides"]])], roster).map((p) => p.kind)).toEqual(["phrase"]);
  });
  it("refuses a pronoun", () => {
    expect(checkMentions([beat("She waves.", [["ananya", "She"]])], roster).map((p) => p.kind)).toEqual(["pronoun"]);
  });
  it("refuses an unnamed person linked to a personal name, and keeps a description", () => {
    expect(checkMentions([beat("Priya waves.", [["unnamed-person", "Priya"]])], roster).map((p) => p.kind)).toEqual(["unnamed-person"]);
    expect(checkMentions([beat("The woman in the kurta waves.", [["unnamed-person", "The woman in the kurta"]])], roster)).toEqual([]);
  });
  it("refuses a storyboard", () => {
    expect(checkMentions([beat("Ananya on the sofa.", [["s1-storyboard", "the sofa"]])], roster).map((p) => p.kind)).toEqual(["phrase"]);
    expect(checkMentions([beat("Ananya on the sofa.", [["s1-storyboard", "Ananya"]])], roster).map((p) => p.kind)).toEqual(["guide"]);
  });
});

describe("PERSONAL_NAME", () => {
  it("matches names, not descriptions", () => {
    expect(["Priya", "Alya 2", "Mary Joseph"].every((s) => PERSONAL_NAME.test(s))).toBe(true);
    expect(["the Skincare Model's hand", "her friend", "a young woman", "The woman in the kurta"].some((s) => PERSONAL_NAME.test(s))).toBe(false);
  });
});

describe("retryFeedback and droppedNotes", () => {
  const problems = checkMentions([beat("She waves.", [["ananya", "She"]])], roster);
  it("names the shot and the handle, never the picture's label", () => {
    const f = retryFeedback(problems, ["c1"]);
    expect(f).toContain("Shot 1 (cutId c1):");
    expect(f).toContain("`ananya`");
    expect(f).not.toContain("avatar");
  });
  it("writes one plain note per dropped mention", () => {
    expect(droppedNotes(problems, ["c1"])).toEqual(["Shot 1: “She” could not be linked to a picture."]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/nodes/mentions/__tests__/check.test.ts`
Expected: FAIL, cannot find module `../check`.

- [ ] **Step 3: Implement `check.ts`**

```ts
// src/lib/nodes/mentions/check.ts
// D619 — every mention the writer returns is checked by code before a chip is placed.
import type { RosterEntry } from "./roster";

export type Mention = { ref: string; phrase: string };
export type MentionBeat = { cutId: string; text: string; mentions: Mention[] };
export type MentionProblem = { cutId: string; kind: "phrase" | "pronoun" | "unnamed-person" | "guide"; handle: string; phrase: string; detail: string };

const PRONOUN = /^(she|he|her|him|his|hers|they|them|their|it|its|this|that|these|those)$/i;
/** A phrase that is a personal name: capitalised words, not starting with an article or a possessive. */
export const PERSONAL_NAME = /^(?!(the|a|an|her|his|their|our|this|that)\b)[A-Z][\p{L}'-]+( [A-Z0-9][\p{L}0-9'-]*)*$/u;
const GUIDE = new Set(["storyboard", "sketch"]);

export function findPhrase(text: string, phrase: string): number {
  if (!phrase.trim()) return -1;
  const exact = text.indexOf(phrase);
  return exact >= 0 ? exact : text.toLowerCase().indexOf(phrase.toLowerCase());
}

export function checkMentions(beats: MentionBeat[], roster: RosterEntry[]): MentionProblem[] {
  const out: MentionProblem[] = [];
  for (const b of beats) {
    for (const m of b.mentions ?? []) {
      const e = roster.find((r) => r.handle === m.ref);
      if (!e) continue; // the schema enum makes this unreachable; an unknown handle is simply not placed
      const problem = (kind: MentionProblem["kind"], detail: string) => out.push({ cutId: b.cutId, kind, handle: e.handle, phrase: m.phrase, detail });
      const phrase = m.phrase.trim();
      if (findPhrase(b.text, phrase) < 0) { problem("phrase", `The phrase listed for \`${e.handle}\` is not in this beat's text; copy the beat's own words exactly.`); continue; }
      if (PRONOUN.test(phrase)) { problem("pronoun", `The phrase for \`${e.handle}\` is a pronoun; name it in the text and use that name.`); continue; }
      if (e.unnamedPerson && PERSONAL_NAME.test(phrase)) { problem("unnamed-person", `\`${e.handle}\` is a person with no known name; do not link it to a name.`); continue; }
      if (GUIDE.has(e.source)) problem("guide", `\`${e.handle}\` is a storyboard or sketch; never list it.`);
    }
  }
  return out;
}

const shotNo = (cutOrder: string[], cutId: string) => cutOrder.indexOf(cutId) + 1;

export function retryFeedback(problems: MentionProblem[], cutOrder: string[]): string {
  const lines = cutOrder
    .map((id) => {
      const ps = problems.filter((p) => p.cutId === id);
      return ps.length ? `Shot ${shotNo(cutOrder, id)} (cutId ${id}):\n${ps.map((p) => `- ${p.detail}`).join("\n")}` : "";
    })
    .filter(Boolean);
  return `Fix only these, keep everything else as it is, and return the whole plan again:\n${lines.join("\n")}`;
}

export function droppedNotes(problems: MentionProblem[], cutOrder: string[]): string[] {
  return problems.map((p) => `Shot ${shotNo(cutOrder, p.cutId)}: “${p.phrase}” could not be linked to a picture.`);
}

/** The key a dropped mention is remembered by: its beat and its picture. */
export const dropKey = (cutId: string, handle: string) => `${cutId}|${handle}`;
```

- [ ] **Step 4: Write the failing place tests**

```ts
// src/lib/nodes/mentions/__tests__/place.test.ts
import { describe, it, expect } from "vitest";
import { placeMentions, withoutChips } from "../place";
import { buildRoster } from "../roster";

const roster = buildRoster([
  { id: "a1", url: "u1", source: "avatar", name: "Ananya" },
  { id: "a1:sheet", url: "u2", source: "avatar-sheet", name: "Ananya" },
  { id: "p1", url: "u3", source: "product", name: "Red sliders" },
], new Map());
const beat = (text: string, mentions: Array<[string, string]>) => ({ cutId: "c1", text, mentions: mentions.map(([ref, phrase]) => ({ ref, phrase })) });

describe("placeMentions", () => {
  it("puts the stored chip right after each phrase", () => {
    expect(placeMentions(beat("Ananya lifts the red sliders.", [["ananya", "Ananya"], ["red-sliders", "the red sliders"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1) lifts the red sliders @[Product: Red sliders](p1).");
  });
  it("places one chip per thing: a front and a sheet of one person give one chip", () => {
    expect(placeMentions(beat("Ananya waves at Ananya's reflection.", [["ananya", "Ananya"], ["ananya-sheet", "Ananya's reflection"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1) waves at Ananya's reflection.");
  });
  it("uses the first match of a phrase that appears twice", () => {
    expect(placeMentions(beat("Ananya, then Ananya again.", [["ananya", "Ananya"]]), roster, new Set()))
      .toBe("Ananya @[Avatar: Ananya](a1), then Ananya again.");
  });
  it("skips overlapping phrases and dropped mentions", () => {
    expect(placeMentions(beat("the red sliders shine", [["red-sliders", "the red sliders"], ["ananya", "red"]]), roster, new Set()))
      .toBe("the red sliders @[Product: Red sliders](p1) shine");
    expect(placeMentions(beat("Ananya waves.", [["ananya", "Ananya"]]), roster, new Set(["c1|ananya"]))).toBe("Ananya waves.");
  });
});

describe("withoutChips", () => {
  it("leaves the phrase and removes the chip, for the writer to read", () => {
    expect(withoutChips("Ananya @[Avatar: Ananya](a1) lifts the red sliders @[Product: Red sliders](p1).")).toBe("Ananya lifts the red sliders.");
  });
});
```

- [ ] **Step 5: Implement `place.ts`**

The chip's type word comes from the row's canvas label in `refEntriesOf` ("Avatar", "Product", "Location", "File", "Composite"…): the route passes it in via `chipType`. To keep this module pure, `RosterEntry` does not carry it; `placeMentions` takes an optional map, and defaults from the source.

```ts
// src/lib/nodes/mentions/place.ts
// D619 — a checked mention becomes the same stored chip an operator's @-mention makes.
import type { RosterEntry } from "./roster";
import { findPhrase, dropKey, type MentionBeat } from "./check";
import type { PictureSource } from "@/lib/nodes/resolve-inputs";

const TYPE: Record<PictureSource, string> = {
  avatar: "Avatar", "avatar-sheet": "Avatar sheet", product: "Product", "product-angle": "Product", location: "Location",
  storyboard: "Storyboard", still: "Storyboard", generated: "Composite", sketch: "Sketch", upload: "File",
};

export function placeMentions(beat: MentionBeat, roster: RosterEntry[], dropped: Set<string>): string {
  const spots: { e: RosterEntry; at: number; end: number }[] = [];
  for (const m of beat.mentions ?? []) {
    const e = roster.find((r) => r.handle === m.ref);
    if (!e || dropped.has(dropKey(beat.cutId, e.handle))) continue;
    if (spots.some((s) => s.e.group === e.group)) continue; // one chip per thing per beat: the first listed wins
    const phrase = m.phrase.trim();
    const at = findPhrase(beat.text, phrase);
    if (at < 0) continue;
    const end = at + phrase.length;
    if (spots.some((s) => at < s.end && end > s.at)) continue; // overlapping phrases: keep the first
    spots.push({ e, at, end });
  }
  let text = beat.text;
  for (const s of [...spots].sort((a, z) => z.end - a.end)) {
    const label = `${TYPE[s.e.source]}: ${s.e.displayName}`.replace(/[\]\n]/g, " ");
    text = `${text.slice(0, s.end)} @[${label}](${s.e.id})${text.slice(s.end)}`;
  }
  return text;
}

/** Stored chips removed, their phrase kept: what the writer is shown of an earlier plan. */
export function withoutChips(text: string): string {
  return text.replace(/ ?@\[[^\]]+\]\([^)]+\)/g, "");
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/nodes/mentions/__tests__`
Expected: PASS (roster, check, place).

- [ ] **Step 7: Commit**

```bash
git add src/lib/nodes/mentions
git commit -m "feat(multishot): check each mention and place its chip (D619)"
```

---

### Task 6: The writer's instructions, schema and picture labels

**Files:**
- Modify: `src/prompts/multishot-prompt-generate.ts` (`referenceIdentificationBlock`, `MULTISHOT_PLAN_SCHEMA`, `planSchemaForCuts`, `MULTISHOT_BEAT_SCHEMA` → `beatSchemaFor`, `MULTISHOT_PROMPT_ID`)
- Modify: `src/prompts/multishot-prompt-kling.ts`, `src/prompts/multishot-prompt-seedance.ts` (prompt ids)
- Modify: `src/lib/nodes/compose-message.ts` (`buildUserContent` option `imageLabels`)
- Test: `src/prompts/__tests__/multishot-prompt-generate.test.ts`, `src/lib/nodes/__tests__/compose-message.test.ts` (add cases; create the second file if it does not exist)

**Interfaces:**
- Produces: `planSchemaForCuts(cutIds: string[], handles: string[]): Record<string, unknown>`; `beatSchemaFor(handles: string[]): Record<string, unknown>` (replaces direct use of `MULTISHOT_BEAT_SCHEMA` in the route; keep the constant exported for existing tests); `buildUserContent(text, upstream, { labelImages?: boolean; imageLabels?: string[] })`; prompt ids `multishot-prompt-generate@19`, `multishot-prompt-kling@16`, `multishot-prompt-seedance@15`.

- [ ] **Step 1: Write the failing tests**

Add to `src/prompts/__tests__/multishot-prompt-generate.test.ts`:

```ts
import { referenceIdentificationBlock, planSchemaForCuts, beatSchemaFor, MULTISHOT_PROMPT_ID } from "../multishot-prompt-generate";
import { multishotPromptFor } from "../multishot-prompt-for";
import { KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID, GEMINI_OMNI_MODEL_ID } from "@/lib/ai-models/model-ids";

describe("D619 mentions", () => {
  it("replaces the no-tokens block with MENTIONS and the best-fit rule, in every writer", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).not.toContain("DO NOT WRITE REFERENCE TOKENS");
      expect(s).toContain("MENTIONS");
      expect(s).toContain("SEVERAL PICTURES OF ONE THING");
      expect(s).toContain("never linked to the name of a person in the shot");
    }
    expect(referenceIdentificationBlock("timecode")).toContain("never a pronoun");
    expect(MULTISHOT_PROMPT_ID).toBe("multishot-prompt-generate@19");
  });

  it("holds each mention to the attached handles, after the text", () => {
    const s = planSchemaForCuts(["c1", "c2"], ["ananya", "red-sliders"]) as any;
    const item = s.properties.beats.items;
    expect(item.required).toEqual(["cutId", "text", "mentions"]);
    expect(Object.keys(item.properties)).toEqual(["cutId", "text", "mentions"]);
    expect(item.properties.mentions.items.properties.ref.enum).toEqual(["ananya", "red-sliders"]);
    expect(item.properties.cutId.enum).toEqual(["c1", "c2"]);
    const b = beatSchemaFor(["ananya"]) as any;
    expect(b.required).toEqual(["references", "text", "mentions"]);
    expect(b.properties.mentions.items.properties.ref.enum).toEqual(["ananya"]);
  });

  it("asks for no mentions when no picture is attached", () => {
    const s = planSchemaForCuts(["c1"], []) as any;
    expect(s.properties.beats.items.properties.mentions.maxItems).toBe(0);
  });
});
```

Add to `src/lib/nodes/__tests__/compose-message.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { buildUserContent } from "../compose-message";

const img = (id: string) => ({ nodeId: id, label: "File", type: "file", text: "", fileKind: "image", fileUrl: `https://x/${id}.png` });

describe("buildUserContent imageLabels (D619)", () => {
  it("puts each given label in front of its picture", () => {
    const c = buildUserContent("TURN", [img("a"), img("b")] as any, { labelImages: true, imageLabels: ["Reference image 1 · ref: a · product · A", "Reference image 2 · ref: b · location · B"] }) as any[];
    expect(c[1]).toEqual({ type: "text", text: "Reference image 1 · ref: a · product · A" });
    expect(c[3]).toEqual({ type: "text", text: "Reference image 2 · ref: b · location · B" });
  });
  it("keeps the old label when none is given", () => {
    const c = buildUserContent("TURN", [img("a")] as any, { labelImages: true }) as any[];
    expect(c[1]).toEqual({ type: "text", text: "Reference image 1:" });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/prompts/__tests__/multishot-prompt-generate.test.ts src/lib/nodes/__tests__/compose-message.test.ts`
Expected: FAIL (no MENTIONS, `beatSchemaFor` not exported, `imageLabels` ignored). Existing tests that pin the old "DO NOT WRITE REFERENCE TOKENS" text also fail; update them in step 3 to pin the new text instead (they assert D233's rule, which D619 refines).

- [ ] **Step 3: Implement the prompt and schema changes**

In `src/prompts/multishot-prompt-generate.ts`:

1. Bump `MULTISHOT_PROMPT_ID` to `"multishot-prompt-generate@19"` and add a line to the version comment above it: `// @19 (D619): MENTIONS — the writer lists which words mean which picture; code places the chips. Best-fit rule for several pictures of one thing.`
2. In `referenceIdentificationBlock`, replace the whole `DO NOT WRITE REFERENCE TOKENS` section (from that heading to "keep any\nplaceholder they left for it.") with:

```ts
MENTIONS
Never write a token or pointer into a beat's text: no <IMAGE_REF_0>, "reference image 2", @Image1,
"the first image" or a handle. The text names things in plain words. Then, in that beat's
\`mentions\`, list each reference that appears in the beat, so it can be attached to your words:
- \`ref\`: the handle shown with that picture (\`ref: maya\`). The text next to each picture says
  what is known about it. Text marked "auto" was written by a model looking at the picture: a good
  hint, not a fact. An "unnamed" person has no known name: never linked to the name of a person in
  the shot unless something else ties that name to this picture.
- \`phrase\`: the words in THIS beat's text that name it, copied character for character. Use a name
  or a noun ("Maya", "the red sliders"), never a pronoun ("she", "it", "them"). For a place, use
  the words naming the place itself ("the living room", "the wet street"), never an object in it.
List a PRODUCT or CHARACTER reference in every beat it is in, and only there. A reference that is
attached but not in this shot is not listed: a person who is not in the shot is never mentioned,
even to say they are absent. List a BACKGROUND reference only when the beat names its place. Never
list a STORYBOARD, STYLE or BRAND MARK reference. When you cannot tell which picture a shot means,
list none for it and say so in your notes.

SEVERAL PICTURES OF ONE THING
When several attached pictures show the same product, person or place (its angles, a profile sheet,
generated shots of it), list the ONE that best fits this beat: its angle, framing and setting (a
top-down shot gets the overhead picture, a shot of the back label gets the back, a shot on a stone gets
the picture on the stone). Different beats may list different pictures of the same thing. Never leave a
beat without a mention only because there are several pictures of it.
```

   Also update the function's doc comment: "Per D233 the writer never assigns reference tokens" becomes "Per D233 the writer never writes a token; per D619 it lists which words mean which picture and code places the chip."
3. Add the mentions schema and thread handles through the two schemas:

```ts
/** D619 — one beat's mentions, held to the attached handles; none when nothing is attached. */
function mentionsSchema(handles: string[]): Record<string, unknown> {
  if (handles.length === 0) {
    return { type: "array", maxItems: 0, description: "No pictures are attached: always empty.", items: { type: "object", additionalProperties: false, required: ["ref", "phrase"], properties: { ref: { type: "string" }, phrase: { type: "string" } } } };
  }
  return {
    type: "array",
    description: "Fill AFTER the text. One entry per reference that appears in this beat (see MENTIONS).",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["ref", "phrase"],
      properties: {
        ref: { type: "string", enum: handles, description: "The handle shown with the picture." },
        phrase: { type: "string", description: "The words in this beat's text naming it, copied exactly." },
      },
    },
  };
}
```

   Change `planSchemaForCuts(cutIds: string[])` to `planSchemaForCuts(cutIds: string[], handles: string[])`. In its body, replace the `items` spread with one that also sets `required: ["cutId", "text", "mentions"]` and adds `mentions: mentionsSchema(handles)` after `text` in `properties`. Do the same in the empty-`cutIds` early return (build the beat item with mentions even then). Add:

```ts
/** D619 — the one-shot refine schema with this request's handles. */
export function beatSchemaFor(handles: string[]): Record<string, unknown> {
  return {
    ...MULTISHOT_BEAT_SCHEMA,
    required: ["references", "text", "mentions"],
    properties: { ...MULTISHOT_BEAT_SCHEMA.properties, mentions: mentionsSchema(handles) },
  };
}
```

4. In `src/prompts/multishot-prompt-kling.ts` bump `MULTISHOT_KLING_PROMPT_ID` to `"multishot-prompt-kling@16"`, and in `src/prompts/multishot-prompt-seedance.ts` bump `MULTISHOT_SEEDANCE_PROMPT_ID` to `"multishot-prompt-seedance@15"`, each with a one-line `// @N (D619): MENTIONS and the best-fit rule via the shared core.` comment beside its history.

- [ ] **Step 4: Implement `imageLabels`**

In `src/lib/nodes/compose-message.ts`, change the `buildUserContent` options type to `{ labelImages?: boolean; imageLabels?: string[] }` and the label line to:

```ts
        ? [{ type: "text", text: opts.imageLabels?.[i] ?? `Reference image ${i + 1}:` }, toImagePart(u, "high")]
```

- [ ] **Step 5: Run the tests and the type check**

Run: `npx vitest run src/prompts src/lib/nodes/__tests__/compose-message.test.ts && npx tsc --noEmit`
Expected: tests PASS. `tsc` reports the route's `planSchemaForCuts(...)` call is missing an argument; Task 7 fixes it. Any other error: fix before committing.

- [ ] **Step 6: Commit**

```bash
git add src/prompts src/lib/nodes/compose-message.ts src/lib/nodes/__tests__/compose-message.test.ts
git commit -m "feat(multishot): the writer lists mentions held to the attached handles (D619)"
```

---

### Task 7: The route — cards, labels, checks, retry, chips

**Files:**
- Modify: `src/app/api/nodes/[id]/multishot-prompt/route.ts`
- Create: `src/lib/nodes/mentions/run.ts` (the route's per-write steps, pure where possible, so the route stays readable)
- Modify: `src/lib/db/versions.ts` or a nearby db file: add `listGenerationPrompts(versionIds: string[]): Promise<Map<string, string>>`
- Test: `src/lib/nodes/mentions/__tests__/run.test.ts`, `src/app/api/nodes/[id]/multishot-prompt/route.test.ts` (add cases)

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `rosterFor(upstream: UpstreamPreview[], recordFor: RecordFor, deps?): Promise<RosterEntry[]>` — vision attachments in order, cards ensured for the ones that need them, with generation prompts as context.
  - `applyMentions(beats: MentionBeat[], roster: RosterEntry[], dropped: Set<string>): Array<{ cutId: string; text: string }>`
  - `sumUsage(a: ModelUsage | null, b: ModelUsage | null): ModelUsage | null`

- [ ] **Step 1: Add the generation prompt lookup**

In `src/lib/db/versions.ts` (it already imports `createServerSupabase`; if not, import it):

```ts
/** D619 — the prompt or instruction each version was generated from, for picture cards. One query. */
export async function listGenerationPrompts(versionIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(versionIds.filter(Boolean))];
  if (ids.length === 0) return out;
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from("node_versions").select("id, params_used").in("id", ids);
  if (error) throw error;
  for (const row of (data ?? []) as Array<{ id: string; params_used: Record<string, unknown> | null }>) {
    const p = row.params_used ?? {};
    const text = [p.instruction, p.prompt].find((v) => typeof v === "string" && v.trim()) as string | undefined;
    if (text) out.set(row.id, text.trim());
  }
  return out;
}
```

- [ ] **Step 2: Write the failing test for `run.ts`**

```ts
// src/lib/nodes/mentions/__tests__/run.test.ts
import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { rosterFor, applyMentions, sumUsage } from "../run";

const up = (nodeId: string, type: string, picture: any, url: string, versionId: string | null = null) =>
  ({ nodeId, versionId, label: "File", type, text: "", fileKind: "image", fileUrl: url, picture });

describe("rosterFor", () => {
  it("asks for cards only for pictures the canvas does not know, with their context", async () => {
    const ensure = vi.fn(async () => new Map([["u2", { kind: "product" as const, name: "Toyota Camry Sedan", about: "Silver sedan" }]]));
    const prompts = vi.fn(async () => new Map([["v3", "Ananya on the sofa"]]));
    const roster = await rosterFor([
      up("a1", "file", { source: "avatar", name: "Ananya" }, "u1"),
      up("f1", "file", { source: "upload", name: "ChatGPT Image.png" }, "u2"),
      up("c1", "composite", { source: "generated", name: null }, "u3", "v3"),
    ] as any, { orgId: "o1" }, { ensure, prompts });
    expect(ensure).toHaveBeenCalledWith([
      { url: "u2", ctx: { filename: "ChatGPT Image.png" } },
      { url: "u3", ctx: { prompt: "Ananya on the sofa" } },
    ], { orgId: "o1" });
    expect(roster.map((r) => r.handle)).toEqual(["ananya", "toyota-camry-sedan", "generated-picture"]);
  });
  it("still builds labels when the prompt lookup fails", async () => {
    const roster = await rosterFor([up("c1", "composite", { source: "generated", name: null }, "u3", "v3")] as any, { orgId: "o1" }, {
      ensure: async () => new Map(), prompts: async () => { throw new Error("db down"); },
    });
    expect(roster[0].label).toBe("generated picture · untitled");
  });
});

describe("applyMentions", () => {
  it("returns each beat's text with its chips", async () => {
    const roster = await rosterFor([up("a1", "file", { source: "avatar", name: "Ananya" }, "u1")] as any, { orgId: "o1" }, { ensure: async () => new Map(), prompts: async () => new Map() });
    expect(applyMentions([{ cutId: "c1", text: "Ananya waves.", mentions: [{ ref: "ananya", phrase: "Ananya" }] }], roster, new Set()))
      .toEqual([{ cutId: "c1", text: "Ananya @[Avatar: Ananya](a1) waves." }]);
  });
});

describe("sumUsage", () => {
  it("adds the retry's tokens to the first call's", () => {
    expect(sumUsage({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } as any, { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 } as any))
      .toMatchObject({ prompt_tokens: 22, completion_tokens: 11, total_tokens: 33 });
    expect(sumUsage(null, { prompt_tokens: 1 } as any)).toEqual({ prompt_tokens: 1 });
  });
});
```

- [ ] **Step 3: Implement `run.ts`**

```ts
// src/lib/nodes/mentions/run.ts
// D619 — the multishot route's mention steps: who the pictures are, and the beats with chips.
import "server-only";
import { isVisionAttachment } from "@/lib/nodes/compose-message";
import type { UpstreamPreview } from "@/lib/nodes/resolve-inputs";
import { ensureCards } from "@/lib/pictures/ensure-cards";
import { listGenerationPrompts } from "@/lib/db/versions";
import type { RecordFor } from "@/lib/generations/record-for";
import type { ModelUsage } from "@/lib/api/prompt-run";
import { buildRoster, needsCard, type RosterEntry } from "./roster";
import { placeMentions } from "./place";
import type { MentionBeat } from "./check";

type Deps = { ensure?: typeof ensureCards; prompts?: typeof listGenerationPrompts };

export async function rosterFor(upstream: UpstreamPreview[], recordFor: RecordFor, deps: Deps = {}): Promise<RosterEntry[]> {
  const ensure = deps.ensure ?? ensureCards;
  const prompts = deps.prompts ?? listGenerationPrompts;
  const pics = upstream.filter(isVisionAttachment).map((u) => ({
    id: u.nodeId,
    url: u.fileUrl!,
    versionId: u.versionId,
    source: u.picture?.source ?? "upload",
    name: u.picture?.name ?? u.name ?? null,
  }));
  const wanting = pics.filter((p) => needsCard(p.source));
  let promptOf = new Map<string, string>();
  try {
    promptOf = await prompts(wanting.filter((p) => p.source === "generated" && p.versionId).map((p) => p.versionId!));
  } catch (e) {
    console.error("[mentions]", "prompt lookup failed", e instanceof Error ? e.message : e);
  }
  const cards = wanting.length
    ? await ensure(wanting.map((p) => ({
        url: p.url,
        ctx: p.source === "upload" && p.name ? { filename: p.name } : p.versionId && promptOf.has(p.versionId) ? { prompt: promptOf.get(p.versionId)! } : {},
      })), recordFor)
    : new Map();
  return buildRoster(pics, cards);
}

export function applyMentions(beats: MentionBeat[], roster: RosterEntry[], dropped: Set<string>) {
  return beats.map((b) => ({ cutId: b.cutId, text: placeMentions(b, roster, dropped) }));
}

export function sumUsage(a: ModelUsage | null, b: ModelUsage | null): ModelUsage | null {
  if (!a) return b;
  if (!b) return a;
  const out: Record<string, unknown> = { ...b };
  for (const k of ["prompt_tokens", "completion_tokens", "total_tokens"]) {
    const x = (a as Record<string, unknown>)[k], y = (b as Record<string, unknown>)[k];
    if (typeof x === "number" || typeof y === "number") out[k] = (typeof x === "number" ? x : 0) + (typeof y === "number" ? y : 0);
  }
  return out as ModelUsage;
}
```

- [ ] **Step 4: Run the unit test**

Run: `npx vitest run src/lib/nodes/mentions/__tests__/run.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing route tests**

Add to `src/app/api/nodes/[id]/multishot-prompt/route.test.ts`. Mock the roster so the route test stays about wiring:

```ts
vi.mock("@/lib/nodes/mentions/run", async () => {
  const actual = await vi.importActual<typeof import("@/lib/nodes/mentions/run")>("@/lib/nodes/mentions/run");
  const { buildRoster } = await vi.importActual<typeof import("@/lib/nodes/mentions/roster")>("@/lib/nodes/mentions/roster");
  return {
    ...actual,
    rosterFor: vi.fn(async () => buildRoster([{ id: "a1", url: "u1", source: "avatar", name: "Ananya" }], new Map())),
  };
});

describe("D619 mentions", () => {
  const reply = (beats: unknown) => ({ choices: [{ message: { content: JSON.stringify({ references: [], beats, notes: [] }) } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });

  it("places a chip after a checked phrase and holds mentions to the attached handles", async () => {
    create.mockResolvedValueOnce(reply([
      { cutId: "c1", text: "Ananya lifts the keys.", mentions: [{ ref: "ananya", phrase: "Ananya" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ]));
    const res = await post({ scope: "all" });
    expect(res.status).toBe(200);
    const sent = create.mock.calls.at(-1)![0];
    expect(sent.response_format.json_schema.schema.properties.beats.items.properties.mentions.items.properties.ref.enum).toEqual(["ananya"]);
    const output = (await runPromptGeneration.mock.results.at(-1)!.value).output;
    expect(output.beats[0].text).toBe("Ananya @[Avatar: Ananya](a1) lifts the keys.");
  });

  it("retries once with the problems, then drops what still fails and notes it", async () => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    create.mockResolvedValueOnce(reply(bad)).mockResolvedValueOnce(reply(bad));
    await post({ scope: "all" });
    const retry = create.mock.calls.at(-1)![0];
    expect(retry.messages.at(-1).content).toContain("is a pronoun");
    const output = (await runPromptGeneration.mock.results.at(-1)!.value).output;
    expect(output.beats[0].text).toBe("She lifts the keys.");
    expect(output.writerNotes).toContain("Shot 1: “She” could not be linked to a picture.");
  });

  it("makes no second call when every mention passes", async () => {
    create.mockClear();
    create.mockResolvedValueOnce(reply([
      { cutId: "c1", text: "Ananya lifts the keys.", mentions: [{ ref: "ananya", phrase: "Ananya" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ]));
    await post({ scope: "all" });
    expect(create).toHaveBeenCalledTimes(1);
  });
});
```

Existing tests in this file that build a reply without `mentions` keep passing: `mentions` is read as `[]` when absent.

- [ ] **Step 6: Run them to see them fail**

Run: `npx vitest run "src/app/api/nodes/[id]/multishot-prompt/route.test.ts"`
Expected: the three new tests FAIL (no chip, no retry, no enum).

- [ ] **Step 7: Wire the route**

In `src/app/api/nodes/[id]/multishot-prompt/route.ts`:

1. Imports: replace `MULTISHOT_BEAT_SCHEMA` with `beatSchemaFor`; add
   `import { rosterFor, applyMentions, sumUsage } from "@/lib/nodes/mentions/run";`,
   `import { checkMentions, retryFeedback, droppedNotes, dropKey, type MentionBeat } from "@/lib/nodes/mentions/check";`,
   `import { rosterLine } from "@/lib/nodes/mentions/roster";`,
   `import { withoutChips } from "@/lib/nodes/mentions/place";`.
2. After `const refIds = refs.map((r) => r.id);`, build the roster (before the user turn, so card calls run while nothing else waits on them):

```ts
    // D619 — who each attached picture is, as the writer will be told. Cards for pictures the canvas
    // does not know are read from the cache or written now, in parallel; a failed one falls back.
    const roster = await rosterFor(resolved.upstream, {
      orgId: effectiveOrgId, clientId, userId: caller.userId, userEmail: caller.email, nodeId,
    });
    const handles = roster.map((r) => r.handle);
    const imageLabels = roster.map(rosterLine);
    const cutOrder = resolved.cuts.map((c) => c.id);
```

3. In the `refineInstruction({...})` call, show the writer the previous plan without chips:

```ts
        plan: previousPlan
          ? (() => {
              const shown = renderPlanRefs(previousPlan, planCap, refIds);
              return { ...shown, look: withoutChips(shown.look), beats: shown.beats.map((b) => ({ ...b, text: withoutChips(b.text) })) };
            })()
          : { beats: [] },
```

   Note: `renderPlanRefs` turns stored chips into positional tokens; `withoutChips` only removes the stored `@[..](..)` form. Change the order instead: strip from `previousPlan` first, then render, so both forms are gone:

```ts
        plan: previousPlan
          ? renderPlanRefs(
              { ...previousPlan, look: withoutChips(previousPlan.look), beats: previousPlan.beats.map((b) => ({ ...b, text: withoutChips(b.text) })) },
              planCap,
              refIds,
            )
          : { beats: [] },
```

4. In `describeModelRequest({...})`, the labels are part of what was sent; record them next to the attachments by adding to `inputsUsed`: `imageLabels,` (beside `request:`).
5. In `call()`: the schema and the user content:

```ts
          const schema = scope === "cut" ? beatSchemaFor(handles) : planSchemaForCuts(cutOrder, handles);
          const messages = [
            { role: "system" as const, content: spec.system },
            { role: "user" as const, content: buildUserContent(user, resolved.upstream.filter(isVisionAttachment), { labelImages: true, imageLabels }) },
          ];
          const ask = () => openai.chat.completions.create({
            model: spec.model,
            response_format: { type: "json_schema", json_schema: { name: "multishot_plan", schema, strict: true } },
            messages,
          });
          const completion = await ask();
          let rawText = completion.choices[0]?.message?.content ?? "null";
          usage = (completion.usage ?? null) as ModelUsage | null;
          let raw = JSON.parse(rawText);
```

   then, right after, the checks and the one retry:

```ts
          // D619 — check every mention; one retry with the exact problems; what still fails is dropped
          // and noted. A refine returns one beat: check it as the beat being refined.
          const asBeats = (r: any): MentionBeat[] =>
            scope === "cut"
              ? [{ cutId: cutId!, text: String(r?.text ?? ""), mentions: Array.isArray(r?.mentions) ? r.mentions : [] }]
              : (Array.isArray(r?.beats) ? r.beats : []).map((b: any) => ({ cutId: String(b?.cutId ?? ""), text: String(b?.text ?? ""), mentions: Array.isArray(b?.mentions) ? b.mentions : [] }));
          let problems = checkMentions(asBeats(raw), roster);
          if (problems.length > 0) {
            messages.push({ role: "assistant" as never, content: rawText }, { role: "user", content: retryFeedback(problems, cutOrder) });
            const second = await ask();
            rawText = second.choices[0]?.message?.content ?? "null";
            usage = sumUsage(usage, (second.usage ?? null) as ModelUsage | null);
            raw = JSON.parse(rawText);
            problems = checkMentions(asBeats(raw), roster);
          }
          const dropped = new Set(problems.map((p) => dropKey(p.cutId, p.handle)));
          const placed = applyMentions(asBeats(raw), roster, dropped);
          raw = scope === "cut" ? { ...raw, text: placed[0]?.text ?? raw?.text } : { ...raw, beats: placed };
          const dropNotes = droppedNotes(problems, cutOrder);
```

   The rest of `call()` stays: `parsePlan` / `mergeRefinedPlan` read `raw` exactly as before (now with chips in the text), and `storePlanRefs` passes stored chips through unchanged.
6. Where `writerNotes` is built (`const writerNotes = scope === "all" ? asWriterNotes(raw?.notes) : [];`), add the dropped notes, also on a refine:

```ts
          const writerNotes = [...(scope === "all" ? asWriterNotes(raw?.notes) : []), ...dropNotes].slice(0, 10);
```

   and in the refine branch (`scope !== "all"`), when `dropNotes.length > 0`, set `writerNotes: [...(parsed.plan.writerNotes ?? []), ...dropNotes].slice(0, 10)` on the merged plan before `storePlanRefs`.

- [ ] **Step 8: Run the route tests, the mention tests and the type check**

Run: `npx vitest run "src/app/api/nodes/[id]/multishot-prompt/route.test.ts" src/lib/nodes/mentions src/lib/pictures src/prompts && npx tsc --noEmit`
Expected: PASS, and no type errors.

- [ ] **Step 9: Commit**

```bash
git add "src/app/api/nodes/[id]/multishot-prompt" src/lib/nodes/mentions src/lib/db/versions.ts
git commit -m "feat(multishot): the writer links each picture it names; code checks and places the chips (D619)"
```

---

### Task 8: Check it on a real canvas

**Files:** none changed unless something fails.

- [ ] **Step 1: Ask the user to apply migration 0112 on dev** (they apply it; never run it yourself). Wait for confirmation.
- [ ] **Step 2: Run the app** (`npm run dev`) and open a dev canvas with a Multishot fed by an avatar, a script product, one upload and one Composite. Generate the multishot prompt.
- [ ] **Step 3: Check, and report what you see**
  - Beats show chips after the names, on the right pictures.
  - The upload and the Composite appear in `media_cards` (ask the user to run `select url, kind, name from media_cards order by created_at desc limit 5;`, or read it with the db helper in a one-off script that only selects).
  - A second write of the same canvas makes no card calls (no new `image_analysis` rows in `generations` for that client).
  - The request sent (the node's "Sent to model" tab) shows the label lines.
  - Generate a video from the plan: the prompt sent shows `<IMAGE_REF_n>` / `@image_n` / `@Image n` after the names.
- [ ] **Step 4: Update the QA doc** if the project keeps one for the multishot writer (search `docs/` for "multishot" QA sections) with these checks, and commit.

---

## Self-review notes

- Spec §1 cards: Tasks 1, 2, 7 (first-use row). Rows written ahead of time (upload, generation, prompt-writer, storyboard) and the node title are Plan 2, stated in the header.
- Spec §2 labels and handles: Task 4; the `-sheet` / `-angle` suffixes and `-2` duplicates are tested.
- Spec §3 MENTIONS and best-fit rule, schema enum, prompt id bumps: Task 6.
- Spec §4 checks, retry wording without labels, dropped notes: Tasks 5 and 7.
- Spec §5 placement, one chip per thing, overlap, first match: Task 5.
- Spec §6 refine: Task 7 step 7.3 and 7.7.
- Spec §8 latency: measured in the tests; no task needed.
- Spec §9 traces: `imageLabels` recorded in `inputsUsed`; retry usage summed (Task 7).
- Decided items: no sure/unsure mark (nothing built); cost recorded not charged (`recordProviderCost` record-only, Task 2).
