# Storyboard Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reel's sketches are drawn as fine line art, and at Make it they are stitched into one sheet that is sent to Seedance and Happy Wan as the first picture.

**Architecture:** The sketch prompt swaps the colour house style for a line style with its own style picture. At the press, pure code decides whether a sheet goes (`sheetPlan`), server code stitches and stores it (`makeSheet`), and the existing builders (`clipReferences`, `clipPrompt`) take it as picture 1. What happened to the sheet is kept on the run under `sheet`, and the drawer reads it from there. No table, column or migration.

**Tech Stack:** TypeScript, Next.js route + server libs, `sharp` (already used by `sendable.ts`), Trigger.dev task `video-generate`, vitest.

**Spec:** `docs/superpowers/specs/2027-01-02-template-reels-storyboard-sheet-design.md`. Read it first. Decision number: D745.

## Global Constraints

- Work only in this worktree (`.claude/worktrees/storyboard-sheet`, branch `feat/storyboard-sheet`). Run `npm install` in it once before Task 1 (never link `node_modules`).
- Run vitest from the upper-case path: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/storyboard-sheet" && npx vitest run <file>`. A 5 s timeout on a cold first run is a known flake: run again before investigating.
- **No clip is made.** No step calls a video model. Nothing here needs a paid run; Task 9 uses a test (mock) clip only.
- Never run SQL or apply a migration. None is needed.
- Commit after each task. Never push: Cyril asks for that.
- A reel never stops for the sheet: every failure in the sheet's path ends in a clip made without it.
- No file bytes in a request or task payload: the sheet is stored, then sent by its address.
- The press still answers at once: the whole of making the sheet is bounded by `SHEET_TIMEOUT_MS`.
- A clip made before this change must read exactly as today: every new field is read as absent on old rows.
- Copy is fixed by the spec. The exact strings are in Task 1 and Task 5; do not reword them.
- shadcn primitives only in JSX; no new control is added anywhere.
- Keys in env files are never printed.

## Review Focus

1. **A board with a sketch mid-redraw while the reel is "ready".** Expected: no sheet, the clip is made, the drawer says a sketch is missing. Pinned in Task 2 (`sheetPlan`).
2. **A clip made before this change, opened in the drawer.** Expected: no storyboard label, no "not sent" line, avatar still marked last. Pinned in Task 6 (`readClipSent` on inputs with no `sheet` key).
3. **A sketch address that answers slowly or not at all.** Expected: the press returns inside the time limit and the clip is made without a sheet. Pinned in Task 3 (`makeSheet` with a fetch that never resolves).
4. **A number of shots that does not fill the grid (5, 7, 10, 11).** Expected: empty cells are white, the prompt says how many panels, never a panel for a shot that does not exist. Pinned in Task 2 (`sheetGrid`) and Task 5 (prompt line).
5. **Seedance refuses a picture that is not the sheet.** Expected: exactly today's behaviour, no second try. Pinned in Task 8.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/reels/board/line-style.ts` (new) | The line look: its words, its style picture, its style clause |
| `src/lib/reels/board/sketch-prompt.ts` | Uses the line look; clothes from the person's picture; blank label |
| `src/lib/reels/board/draw.ts` | Sends the line style picture in place of the house style one |
| `src/lib/reels/clip/sheet-plan.ts` (new) | Pure: whether a sheet goes, the grid, the sheet's pixel size |
| `src/lib/reels/clip/sheet.ts` (new) | Server: fetch the sketches, take the pen lines of a colour one, stitch, store |
| `src/lib/reels/clip/request.ts` | `clipReferences` puts the sheet first |
| `src/lib/reels/clip/prompt.ts` | The sheet's line, the look first, the keep-out list last, the clothes line |
| `src/lib/reels/clip/rewrite-check.ts` | A rewrite that drops the keep-out list is refused |
| `src/lib/reels/clip/start.ts` | Wires plan → sheet → references → prompt → record |
| `src/lib/reels/clip/rows.ts`, `src/lib/reels/schema.ts` | `ClipSent` carries where the sheet is, or why it was not sent |
| `src/lib/reels/clip/sheet-fallback.ts` (new) | What a run keeps when the sheet was refused and the clip is sent without it |
| `src/lib/video-gen/providers/seedance.ts`, `src/lib/generations/task-failure.ts`, `trigger/video-generate.ts` | One more try without the first picture when Seedance refuses it |
| `src/lib/storage/paths.ts`, `src/lib/storage/index.ts` | Where a sheet is stored |
| `src/lib/reels/constants.ts` | Every new string and number |
| `src/components/template-reels/board/rough-boards.tsx`, `make/clip-prompt-pictures.tsx`, `make/clip-prompt.tsx` | The grey line, the storyboard label, the "not sent" line |

---

### Task 1: The line look for a reel's sketches

**Files:**
- Create: `src/lib/reels/board/line-style.ts`
- Modify: `src/lib/reels/board/sketch-prompt.ts`, `src/lib/reels/board/draw.ts`
- Test: `src/lib/reels/board/__tests__/sketch-prompt.test.ts`, `src/lib/reels/board/__tests__/draw.test.ts`

**Interfaces:**
- Produces: `LINE_STYLE_BLOCK: string`, `LINE_STYLE_REF: { id: string; dataUrl: string }` (id `"reel-line-style-v1"`), `lineStyleReferenceClause(n: number): string`. `buildSketchPrompt` keeps its signature.

The Visualise storyboard (`src/lib/scripts/visualise/*`) is not touched: it keeps `PANEL_STYLE_BLOCK` and `HOUSE_STYLE_REF`.

- [ ] **Step 1: Make the style picture.** Source: the approved sample `c:\tmp\reel-quality-path\refs\sketches-line-fine\line-02.jpg` (Cyril may name another of the nine; ask if he has not said). With `sharp`: resize to 512 px wide, JPEG quality 80, base64. Write it into `line-style.ts` the way `src/lib/scripts/visualise/house-style.ts` holds its picture (string chunks joined, `dataUrl` = `data:image/jpeg;base64,…`). Header comment: what it is, that it was approved by Cyril on 2027-01-02, and "Change the image: bump the id."

- [ ] **Step 2: Write the failing tests** in `sketch-prompt.test.ts` (replace the assertions that expect the colour style):

```ts
it("draws in the line look: fine pen, no colour, no fills", () => {
  const p = buildSketchPrompt({ reel, shot, pictureCount: 2, hasPerson: true });
  expect(p.startsWith(LINE_STYLE_BLOCK)).toBe(true);
  expect(p).toContain("Never heavy or bold");
  expect(p).toContain("No colour at all");
  expect(p).not.toContain("marker-and-wash");
});
it("the style picture is named last, after the product and the person", () => {
  expect(buildSketchPrompt({ reel, shot, pictureCount: 2, hasPerson: true })).toContain("Reference image 4 shows the drawing style only");
});
it("the person wears what their picture shows, unless the shot's words name other clothes", () => {
  expect(buildSketchPrompt({ reel, shot, pictureCount: 2, hasPerson: true }))
    .toContain("Draw them in the clothes this picture shows, the same in every shot, unless the shot's words name other clothes.");
});
it("the pack is an outline with a blank label, and no words are drawn anywhere", () => {
  const p = buildSketchPrompt({ reel, shot, pictureCount: 1 });
  expect(p).toContain("leave its label blank");
  expect(p).toContain("No words, letters, captions, labels or logos anywhere in the frame, the product's own label included.");
  expect(p).not.toContain("except what is printed on the product itself");
});
it("hands only and nobody on screen are drawn as before, in the line look", () => { /* the two existing onScreen cases still hold */ });
```

In `draw.test.ts`: the last reference sent is `LINE_STYLE_REF.dataUrl`, and `inputsSnapshot.referenceUrls` ends with `LINE_STYLE_REF.id`.

- [ ] **Step 3: Run them.** `npx vitest run src/lib/reels/board/__tests__/sketch-prompt.test.ts src/lib/reels/board/__tests__/draw.test.ts`. Expected: FAIL (`LINE_STYLE_BLOCK` not defined).

- [ ] **Step 4: Implement.** Exact words (these drew the approved samples; see `c:\tmp\reel-quality-path\refs\sketches-line-fine\line-02.prompt.txt`):

```ts
export const LINE_STYLE_BLOCK = [
  "STYLE (the same in every panel; it never varies):",
  "- A storyboard frame drawn as plain line art: a fine black pen on off-white paper, nothing else. It reads as a plan of the shot, not a finished picture.",
  "- Lines: fine, thin, light and even, like a 0.1 mm technical pen. Never heavy or bold. No sketchy construction lines.",
  "- No colour at all. No grey, no wash, no marker, no shading, no hatching and no solid black fills: hair and dark objects are drawn as outlines, left white inside.",
  "- Detail: enough to read the action, who and what is in frame, and the setting. Faces simple. The background is a few lines.",
  "- Framing: full bleed. The drawing fills the whole frame edge to edge. No drawn border, frame line, margin, paper edge, tape or vignette.",
].join("\n");

export function lineStyleReferenceClause(n: number): string {
  return `Reference image ${n} shows the drawing style only: match its fine line weight, its off-white paper and how much detail it draws; never copy its people, objects, room or layout.`;
}
```

In `sketch-prompt.ts`:
- product clause ends: `draw its pack's shape and proportions in outline, and leave its label blank, with no words, logo or colour; never copy their background or lighting.`
- person clause: `…draw this same person in every shot, with their face, hair, skin tone and build, as a line drawing, never as a photo. Draw them in the clothes this picture shows, the same in every shot, unless the shot's words name other clothes. Their pose comes from the shot; never copy the picture's background.`
- last line: `No words, letters, captions, labels or logos anywhere in the frame, the product's own label included.`
- `draw.ts`: `HOUSE_STYLE_REF` → `LINE_STYLE_REF` in both places.

- [ ] **Step 5: Run the tests.** Expected: PASS. Also run `npx vitest run src/lib/scripts/visualise` to prove the script storyboard is unchanged.

- [ ] **Step 6: Commit.** `feat(reels): a reel's sketches are drawn as fine line art (D745)`

---

### Task 2: Whether a sheet goes, its grid and its size (pure)

**Files:**
- Create: `src/lib/reels/clip/sheet-plan.ts`
- Modify: `src/lib/reels/constants.ts`
- Test: `src/lib/reels/clip/__tests__/sheet-plan.test.ts`

**Interfaces:**
- Produces:

```ts
// constants.ts
export const SHEET_MAX_PANELS = 15;
export const SHEET_NOT_SENT = "The storyboard was not sent.";
export const SHEET_MISS = {
  missing: "A sketch is missing.",
  failed: "It could not be made.",
  tooMany: "The reel has more than 15 shots.",
  noRoom: "The model had no room for one more picture.",
  wide: "The sketches are upright and this clip is wide.",
  refused: "The video model refused it.",
} as const;
export type SheetMiss = keyof typeof SHEET_MISS;

// sheet-plan.ts
export type SheetGrid = { panels: number; across: number; down: number };
export function sheetGrid(panels: number): SheetGrid;
/** The clip's own pixels for an upright clip: the sheet is never larger. */
export function sheetPixels(resolution: string | undefined): { width: number; height: number };
export function sheetPlan(args: {
  shots: readonly { sketch: { status: string; url: string | null } }[];
  shape: ClipShape; room: number;
}): { ok: true; urls: string[]; grid: SheetGrid } | { ok: false; miss: SheetMiss };
```

- [ ] **Step 1: Write the failing tests.**

```ts
it.each([[1,1,1],[2,2,1],[4,2,2],[5,3,2],[9,3,3],[10,4,3],[12,4,3],[15,4,4]])("%i shots: %i across, %i down", (n, across, down) => {
  expect(sheetGrid(n)).toEqual({ panels: n, across, down });
});
it("the sheet is the clip's own size", () => {
  expect(sheetPixels("480p")).toEqual({ width: 480, height: 854 });
  expect(sheetPixels("720p")).toEqual({ width: 720, height: 1280 });
  expect(sheetPixels("1080p")).toEqual({ width: 1080, height: 1920 });
  expect(sheetPixels(undefined)).toEqual({ width: 720, height: 1280 });
});
it("goes when every shot has a ready sketch, in shot order", () => {
  expect(sheetPlan({ shots: ready(9), shape: "9:16", room: 1 })).toEqual({ ok: true, urls: urls(9), grid: { panels: 9, across: 3, down: 3 } });
});
it.each([["drawing"], ["failed"], ["none"]])("a %s sketch: no sheet, a sketch is missing", (status) => {
  expect(sheetPlan({ shots: [...ready(2), { sketch: { status, url: null } }], shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "missing" });
});
it("a ready sketch with no address counts as missing", …);
it("a wide clip gets no sheet", () => expect(sheetPlan({ shots: ready(3), shape: "16:9", room: 1 })).toEqual({ ok: false, miss: "wide" }));
it("more than 15 shots: no sheet", () => expect(sheetPlan({ shots: ready(16), shape: "9:16", room: 1 })).toEqual({ ok: false, miss: "tooMany" }));
it("no room for one more picture: no sheet", () => expect(sheetPlan({ shots: ready(3), shape: "9:16", room: 0 })).toEqual({ ok: false, miss: "noRoom" }));
it("no shots: no sheet, missing", …);
```

Order of the checks when several hold: `wide`, `tooMany`, `missing`, `noRoom`.

- [ ] **Step 2: Run.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** `across = Math.ceil(Math.sqrt(n))`, `down = Math.ceil(n / across)`. Use the sketch's "ready" status value from `SketchStatus` in `schema.ts`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(reels): decide whether a clip gets a storyboard sheet, and its grid`

---

### Task 3: Stitch and store the sheet (server)

**Files:**
- Create: `src/lib/reels/clip/sheet.ts`
- Modify: `src/lib/storage/paths.ts`, `src/lib/storage/index.ts`, `src/lib/reels/constants.ts`
- Test: `src/lib/reels/clip/__tests__/sheet.test.ts`

**Interfaces:**
- Consumes: `SheetGrid`, `sheetPixels` (Task 2).
- Produces:

```ts
// constants.ts
export const SHEET_TIMEOUT_MS = 10_000;
// storage
export function pathForReelSheet(args: { clientId: string; reelId: string }): string; // clients/<c>/reels/<r>/sheets/<own name>.jpg, a new name each time
export async function uploadReelSheet(args: { clientId: string; reelId: string; body: Buffer }): Promise<UploadResult>;
// sheet.ts
/** True when a sketch is a colour one (drawn before D745). */
export async function isColourSketch(bytes: Buffer): Promise<boolean>;
/** One JPEG, no larger than `size`: panels touching, one black line between them, empty cells white. */
export async function stitchSheet(panels: readonly Buffer[], grid: SheetGrid, size: { width: number; height: number }): Promise<Buffer>;
/** The stored sheet's address, or null when it could not be made in time. Never throws. */
export async function makeSheet(
  args: { urls: readonly string[]; grid: SheetGrid; size: { width: number; height: number }; clientId: string; reelId: string },
  deps?: { fetchImpl?: typeof fetch; upload?: typeof uploadReelSheet },
): Promise<string | null>;
```

- [ ] **Step 1: Write the failing tests.** Build test pictures with `sharp` (`create` a solid or a two-colour image); no fixture files.

```ts
it("a line drawing is not a colour sketch; a colour wash is", async () => {
  expect(await isColourSketch(await blackLinesOnOffWhite())).toBe(false);
  expect(await isColourSketch(await skinToneWash())).toBe(true);
});
it("nine panels: the clip's width, never taller than the clip, a black line between panels", async () => {
  const out = await stitchSheet(nineWhite, { panels: 9, across: 3, down: 3 }, { width: 720, height: 1280 });
  const { width, height } = await sharp(out).metadata();
  expect(width).toBeLessThanOrEqual(720); expect(height).toBeLessThanOrEqual(1280);
  // a pixel on the first divider is black, a pixel in the middle of panel 1 is white
});
it("five panels in a 3 by 2 grid: the sixth cell is white, not black", …);
it("twelve panels (4 by 3) still fit inside 720 by 1280", …);
it("a colour sketch goes in as pen lines only: its panel has no colour left", async () => { /* mean chroma of the output ≈ 0 */ });
it("makeSheet stores one jpg and returns its address", async () => { /* upload called once with contentType image/jpeg */ });
it("makeSheet returns null when a sketch answers 404", …);
it("makeSheet returns null when a sketch never answers, inside the time limit", async () => { /* vi.useFakeTimers; fetch never resolves; advance SHEET_TIMEOUT_MS */ });
it("makeSheet returns null when the upload throws", …);
```

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement.** The layout and the colour rule are not determined by the signatures, so they are fixed here:

```ts
// Layout. line = max(2, round(size.width / 240)).
// panelW = floor((size.width - line * (across - 1)) / across); panelH = round(panelW * 16 / 9).
// If panelH * down + line * (down - 1) > size.height: panelH = floor((size.height - line * (down - 1)) / down), panelW = round(panelH * 9 / 16).
// Canvas = across * panelW + line * (across - 1) by down * panelH + line * (down - 1), black.
// Each panel: resize(panelW, panelH, { fit: "cover" }), placed at (col * (panelW + line), row * (panelH + line)).
// Each empty cell: a white rectangle of the same size. JPEG quality 90.

// Colour rule. Resize to 64 px wide, raw RGB. chroma = mean over pixels of (max(r,g,b) - min(r,g,b)).
// Colour when chroma > 14. (Off-white paper with black lines measures under 8; the colour sketches measure over 30.)

// Pen lines of a colour sketch: greyscale().normalise().threshold(95). Tried on the lotion reel
// (c:\tmp\reel-quality-path\tools\line-sheet.cjs, output a-ink-only.jpg).
```

`makeSheet`: fetch every address in parallel with `AbortSignal.timeout(SHEET_TIMEOUT_MS)`; the whole function races one `SHEET_TIMEOUT_MS` timer; any throw, bad status or timeout logs with `logClip` and returns null. Import `sharp` dynamically, as `sendable.ts` does.

- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(reels): stitch a reel's sketches into one stored sheet`

---

### Task 4: The sheet is the first picture sent

**Files:**
- Modify: `src/lib/reels/clip/request.ts`
- Test: `src/lib/reels/clip/__tests__/clip-logic.test.ts` (`describe("clipReferences")`)

**Interfaces:**
- Produces: `clipReferences(args: { modelId; pictures; skipped; avatar; sheet?: string | null }): { urls: string[]; avatarIndex: number | null; sheetIndex: 0 | null }`.

- [ ] **Step 1: Failing tests.**

```ts
it("a sheet goes first; the product's pictures and the avatar each move one later", () => {
  expect(clipReferences({ modelId: SEEDANCE, pictures: ["a", "b"], skipped: [], avatar, sheet: "s" }))
    .toEqual({ urls: ["s", "a", "b", avatar.url], avatarIndex: 3, sheetIndex: 0 });
});
it("no sheet: exactly as before", () => {
  expect(clipReferences({ modelId: SEEDANCE, pictures: ["a", "b"], skipped: [], avatar }))
    .toEqual({ urls: ["a", "b", avatar.url], avatarIndex: 2, sheetIndex: null });
});
it("a sheet and no avatar", …); // urls ["s","a"], avatarIndex null, sheetIndex 0
```

- [ ] **Step 2: Run (FAIL). Step 3: Implement. Step 4: Run (PASS).** The browser's call in `use-make-it.ts` passes no sheet and is not changed: the cost is counted without the sheet on both sides (neither model is priced by pictures).
- [ ] **Step 5: Commit.** `feat(reels): the storyboard sheet is the first picture a clip is sent`

---

### Task 5: The clip's prompt

**Files:**
- Modify: `src/lib/reels/clip/prompt.ts`, `src/lib/reels/clip/rewrite-check.ts`
- Test: `src/lib/reels/clip/__tests__/clip-logic.test.ts` (`describe("clipPrompt")`), `src/lib/reels/clip/__tests__/rewrite-check.test.ts`, `src/lib/reels/clip/__tests__/prompt-parts.test.ts`

**Interfaces:**
- Consumes: `SheetGrid` (Task 2).
- Produces: `clipPrompt(args: { modelId; reel; pictureCount: number; avatarIndex: number | null; sheet?: SheetGrid | null })`. `pictureCount` stays the number of product pictures. Exported from `prompt.ts`: `REAL_LOOK_OPENING`, `KEEP_OUT_CLOSING`.

Exact copy (`N` is `@Image 1` on Seedance, `Image 1` on Happy Wan):

```ts
export const REAL_LOOK_OPENING = "Visual style: real, photographed live-action footage. Natural light, true skin texture, real materials.";
export const KEEP_OUT_CLOSING = "Keep out of the footage: hand-drawn, sketch, line art, illustration, storyboard frames or panels, and panel borders.";
// The sheet's line:
`${N} is the storyboard of this reel: a grid of ${panels} line-drawn panels, ${across} across and ${down} down, read left to right and top to bottom, one panel for each shot in order. Use it only for the order of the shots and the rough framing of each. Where a panel and its shot's words disagree, follow the words.`
// When across * down > panels, add: ` The last ${across * down - panels} cells are empty.` (singular "The last cell is empty.")
// Seedance's avatar line, with or without a sheet (replaces "Use the face and hair only, not the clothes or the background."):
`${name} shows the person on screen. Use the face, the hair and the clothes, not the background. The person wears these clothes in every shot, unless a shot's words name other clothes. Keep this person the same in every shot.`
```

Order with a sheet: `REAL_LOOK_OPENING` is line 1; then the lines as today (Seedance's no-music opening first among them); the sheet's line comes straight after the opening lines and before the product's line; `KEEP_OUT_CLOSING` is the very last line. Without a sheet neither the opening nor the closing is written. With a sheet the product's pictures are named from picture 2.

- [ ] **Step 1: Failing tests.**

```ts
it("Seedance with a sheet: the look first, the sheet as @Image 1, the product from @Image 2, keep-out last", () => {
  const p = clipPrompt({ modelId: SEEDANCE, reel, pictureCount: 2, avatarIndex: 3, sheet: { panels: 9, across: 3, down: 3 } }).split("\n");
  expect(p[0]).toBe(REAL_LOOK_OPENING);
  expect(p.at(-1)).toBe(KEEP_OUT_CLOSING);
  expect(p.join("\n")).toContain("@Image 1 is the storyboard of this reel: a grid of 9 line-drawn panels, 3 across and 3 down");
  expect(p.join("\n")).toContain("@Image 2 and @Image 3 are pictures of one and the same product");
  expect(p.join("\n")).toContain("@Image 4 shows the person on screen.");
});
it("a grid with empty cells says so", () => { /* panels 10, 4 by 3 → "The last 2 cells are empty." */ });
it("Seedance: the person wears the clothes of their picture, with or without a sheet", () => {
  const p = clipPrompt({ modelId: SEEDANCE, reel, pictureCount: 1, avatarIndex: 1 });
  expect(p).toContain("Use the face, the hair and the clothes, not the background.");
  expect(p).not.toContain("not the clothes");
});
it("Seedance without a sheet: no look line, no keep-out line, pictures numbered as before", …);
it("Happy Wan with a sheet: Image 1 is the storyboard, the look first, keep-out last, none of Seedance's marks", …);
it("Happy Wan without a sheet is written exactly as before", …); // the existing snapshot-style test must still pass unchanged
```

In `rewrite-check.test.ts`:

```ts
it("a rewrite of a prompt with a storyboard must still keep sketch and line art out", () => {
  expect(checkRewrite({ builderPrompt: withSheet, rewrite: goodRewriteWithoutKeepOut, pictureCount: 4 })).toMatchObject({ ok: false, reason: "storyboard-look" });
  expect(checkRewrite({ builderPrompt: withSheet, rewrite: goodRewriteNamingSketchAndLineArt, pictureCount: 4 })).toMatchObject({ ok: true });
});
it("a prompt with no storyboard is checked as before", …);
```

Use the result shape `checkRewrite` already returns; read the file for its failure form and add `"storyboard-look"` to its reasons. The rule: when `builderPrompt` contains `KEEP_OUT_CLOSING`, the rewrite must contain both `sketch` and `line art` (case-insensitive).

In `prompt-parts.test.ts`: a prompt with the opening and closing lines still reads its shots By shot, and `pictureLines` still ends after the last picture-naming line.

- [ ] **Step 2: Run (FAIL). Step 3: Implement. Step 4: Run (PASS)** — all three test files, plus `rewrite.test.ts`.
- [ ] **Step 5: Commit.** `feat(reels): the clip's prompt names the storyboard, states the real look, and gives the clothes to the avatar's picture`

---

### Task 6: What a clip keeps and shows about its sheet

**Files:**
- Modify: `src/lib/reels/schema.ts`, `src/lib/reels/clip/rows.ts`
- Test: `src/lib/reels/clip/__tests__/rows.test.ts`

**Interfaces:**
- Produces:

```ts
// schema.ts — kept under `sheet` in a run's inputs_snapshot (and so in a version's inputs_used)
export type ClipSheetRecord = { sent: true } | { sent: false; miss: SheetMiss };
export type ClipSent = { prompt: string; pictures: string[]; avatarAt: number | null; writer: ClipWriter | null;
  /** Where the storyboard is among `pictures` (always 0), or null when none was sent. */
  sheetAt: number | null;
  /** Why no storyboard was sent; null when one was, and on a clip made before D745. */
  sheetMiss: SheetMiss | null };
// rows.ts
export function readClipSheet(inputs: unknown): ClipSheetRecord | null;
```

- [ ] **Step 1: Failing tests.**

```ts
it("a clip sent with a sheet: the sheet is picture 1, the avatar still the last", () => {
  expect(readClipSent({ prompt: "p", referenceUrls: ["s", "a", "av"], clip: withAvatar, sheet: { sent: true } }))
    .toMatchObject({ sheetAt: 0, sheetMiss: null, avatarAt: 2 });
});
it("a clip whose sheet was not sent keeps why", () => {
  expect(readClipSent({ prompt: "p", referenceUrls: ["a"], clip, sheet: { sent: false, miss: "missing" } })).toMatchObject({ sheetAt: null, sheetMiss: "missing" });
});
it("a clip made before D745 has neither", () => {
  expect(readClipSent({ prompt: "p", referenceUrls: ["a"], clip })).toMatchObject({ sheetAt: null, sheetMiss: null });
});
it("a sheet record of the wrong shape, or an unknown reason, reads as none", …);
it("a sheet marked sent with no pictures reads as none", …);
```

- [ ] **Step 2: Run (FAIL). Step 3: Implement. Step 4: Run (PASS).** Fix every other place that builds a `ClipSent` literal (TypeScript will name them: test fixtures and component stories).
- [ ] **Step 5: Commit.** `feat(reels): a clip keeps whether its storyboard was sent, and why not`

---

### Task 7: Make it makes and sends the sheet

**Files:**
- Modify: `src/lib/reels/clip/start.ts`, `src/lib/reels/clip/price.ts`
- Test: `src/lib/reels/clip/__tests__/start.test.ts`, `src/lib/reels/clip/__tests__/price.test.ts`

**Interfaces:**
- Consumes: `sheetPlan`, `sheetPixels` (Task 2); `makeSheet` (Task 3); `clipReferences` (Task 4); `clipPrompt` (Task 5); `ClipSheetRecord` (Task 6).
- Produces: `ClipPrice` gains `maxPictures: number` (the model row's `imageInputs.maxReferenceImages`). `startClip`'s `Deps` gains `sheet?: typeof makeSheet`. The `video-generate` payload gains `withoutFirst?: { prompt: string; referenceUrls: string[] }` (used by Task 8).

The order inside `startClip`, after every existing refusal and before `sendablePictures`:

1. `const base = clipReferences({ …, sheet: null })` — priced from `base.urls.length`, as today.
2. `const plan = sheetPlan({ shots: reel.shots, shape: body.shape, room: priced.maxPictures - base.urls.length })`.
3. When `plan.ok`: `const url = await makeSheet({ urls: plan.urls, grid: plan.grid, size: sheetPixels(made), clientId, reelId })`. A null is the miss `"failed"`.
4. `const refs = clipReferences({ …, sheet: url })`; `sendablePictures(refs.urls, clientId)`.
5. `clipPrompt({ …, avatarIndex: refs.avatarIndex, sheet: url ? plan.grid : null })`.
6. `inputsSnapshot` gains `sheet: url ? { sent: true } : { sent: false, miss }`. `ClipRecord.pictures` stays the product's pictures only.
7. When a sheet was sent, both payloads (`video-generate` and the rewrite's) carry `withoutFirst: { prompt: <clipPrompt with sheet: null and the base avatar index>, referenceUrls: <the sendable list without its first> }`.

A test clip (`args.mock === true`) runs steps 1 to 6 like any other.

- [ ] **Step 1: Failing tests** (inject `deps.sheet`; follow the file's existing fakes for the database and trigger).

```ts
it("a ready upright board: the sheet is made once, sent first, and named in the prompt", async () => {
  // deps.sheet resolves "https://…/sheet.jpg"
  // insertGeneration got referenceUrls[0] === sheet url, prompt containing "is the storyboard of this reel", inputsSnapshot.sheet = { sent: true }
  // the trigger payload's referenceUrls[0] is the sheet, and withoutFirst.referenceUrls is the same list without it
});
it("the sheet is made at the clip's own size", …); // 1080p → { width: 1080, height: 1920 }
it("a sketch still being drawn: the clip is made, no sheet, miss 'missing', makeSheet never called", …);
it("a wide clip: no sheet, miss 'wide'", …);
it("the sheet could not be made: the clip is made, miss 'failed', prompt and pictures exactly as without a sheet", …); // deps.sheet resolves null
it("no room: a model whose limit is already reached gets no sheet, miss 'noRoom', and no picture is dropped", …);
it("the price is the same with and without a sheet", …); // clipPrice called with images = pictures + avatar
it("a refused press makes no sheet", …); // reel not ready → deps.sheet not called
it("a test clip gets its sheet too, and is still never rewritten", …);
it("Seedance with a sheet: the rewrite task is started with the sheet first among its pictures", …);
```

In `price.test.ts`: `clipPrice` returns the row's `maxPictures`.

- [ ] **Step 2: Run (FAIL). Step 3: Implement. Step 4: Run (PASS)** — `start.test.ts`, `price.test.ts`, `prompt-run.test.ts`.
- [ ] **Step 5: Commit.** `feat(reels): Make it stitches the board's sketches and sends the sheet`

---

### Task 8: One more try without the sheet when Seedance refuses it

**Files:**
- Create: `src/lib/reels/clip/sheet-fallback.ts`
- Modify: `src/lib/generations/task-failure.ts`, `src/lib/video-gen/providers/seedance.ts`, `trigger/video-generate.ts`, `src/lib/reels/clip/prompt-run.ts` (passes `withoutFirst` through to `startVideo`), `trigger/template-reel-clip-prompt.ts`
- Test: `src/lib/reels/clip/__tests__/sheet-fallback.test.ts`, `src/lib/video-gen/providers/__tests__/` (beside the existing Seedance tests), `src/lib/reels/clip/__tests__/prompt-run.test.ts`

Before editing `trigger/*`, load the `trigger-authoring-chat-agent` skill as `CLAUDE.md` asks (these are plain tasks, so only its general rules apply).

**Interfaces:**
- Produces:

```ts
// task-failure.ts
/** A provider refused named reference pictures when the job was submitted: nothing was made or billed. Positions count from 1. */
export class ReferenceRefusedError extends Error { constructor(message: string, readonly positions: number[]); }
// seedance.ts
export function refusedReferencePositions(body: string): number[]; // the content[N] numbers of an InputImageSensitiveContentDetected answer, N > 0
// sheet-fallback.ts
/** What the run keeps when its clip is sent again without the sheet. */
export function inputsWithoutSheet(inputs: Record<string, unknown>, fallback: { prompt: string; referenceUrls: string[] }): Record<string, unknown>;
```

`inputsWithoutSheet` sets `prompt` and `referenceUrls` to the fallback's, `sheet` to `{ sent: false, miss: "refused" }`, and, when the run has a `rewrite` record, its `outcome` to `"refused"` and `reason` to `"storyboard-refused"`, and the prompt step's result to `CLIP_PROMPT_RESULT.own` (the prompt sent is now the app's own).

In `video-generate`: when `generate` throws a `ReferenceRefusedError` whose `positions` include `1`, and the payload has `withoutFirst`, the task saves `inputsWithoutSheet(…)` with `setRunningInputs` (dynamic import, as the other `@/lib` imports in this file) and calls `generate` once more with the fallback's prompt and pictures. A run that is no longer running (`setRunningInputs` returns false) is not tried again. Any other error, a refusal that does not name picture 1, a second refusal, or a payload with no `withoutFirst` goes down today's path unchanged. This happens inside the one attempt: `MAX_ATTEMPTS` stays 1.

This is Seedance only. Happy Wan's provider does not say which picture it refused, so a Happy Wan refusal fails the clip as today. Say so in the ADR (Task 10).

- [ ] **Step 1: Failing tests.**

```ts
// seedance
it("reads the refused pictures' positions from Seedance's answer", () => {
  expect(refusedReferencePositions(JSON.stringify({ error: { code: "InputImageSensitiveContentDetected.X", message: "content[1] and content[3]" } }))).toEqual([1, 3]);
  expect(refusedReferencePositions("not json")).toEqual([]);
  expect(refusedReferencePositions(JSON.stringify({ error: { code: "Other", message: "content[1]" } }))).toEqual([]);
});
it("a refused picture is thrown as ReferenceRefusedError with the same sentence as before", …);
// sheet-fallback
it("keeps the prompt and pictures that were sent the second time, and why the sheet was not", …);
it("a rewritten prompt reads as the app's own afterwards", …);
it("a run with no rewrite record gains none", …);
// prompt-run
it("passes withoutFirst on to the clip it starts", …);
```

The retry branch itself sits in the task file, which has no unit tests in this repo. Keep it to the few lines above and cover its two helpers.

- [ ] **Step 2: Run (FAIL). Step 3: Implement. Step 4: Run (PASS)**, then `npx tsc --noEmit` (the task files are type-checked, not unit-tested).
- [ ] **Step 5: Commit.** `feat(reels): a clip whose storyboard Seedance refuses is sent once more without it`

---

### Task 9: What a person sees

**Files:**
- Modify: `src/components/template-reels/board/rough-boards.tsx:29`, `src/components/template-reels/make/clip-prompt-pictures.tsx`, `src/components/template-reels/make/clip-prompt.tsx`
- Test: the component tests beside them if they exist (`git grep -l "ClipPromptPictures\|RoughBoards" -- "*.test.tsx"`); otherwise Step 3 is the check.

**Interfaces:**
- Consumes: `ClipSent.sheetAt`, `ClipSent.sheetMiss` (Task 6); `SHEET_NOT_SENT`, `SHEET_MISS` (Task 2).

- [ ] **Step 1: The grey line,** word for word: `Check each shot and change any word. Redraw a sketch when its words have changed. The clip follows the words, and uses the sketches for the order and rough framing of the shots. When a board is right, make its clip under it.`
- [ ] **Step 2: The drawer.** In `ClipPromptPictures`, the picture at `sent.sheetAt` is labelled `Image 1 · storyboard` with alt `Image 1, the storyboard`, the same way the avatar is labelled. In `clip-prompt.tsx`, when `sent.sheetMiss` is set, one line in the same place and style as the writer line (`text-base text-muted-foreground`): `` `${SHEET_NOT_SENT} ${SHEET_MISS[sent.sheetMiss]}` ``. No new component, no new control.
- [ ] **Step 3: Check it in the app with a test clip** (no paid clip). Use the `run` skill to start the app, open a reel whose board is ready, redraw its sketches so they are line art, and make a test clip the way the app's mock mode is switched on (read how the clip route sets `mock`). Confirm: the board's line, the sheet first in the drawer with its label, clicking it opens the stitched line sheet. Then make one for a wide clip and confirm the "not sent" line. Screenshot both for Cyril. If redrawing would cost credits on the environment in use, stop and ask Cyril first.
- [ ] **Step 4: Run** `npx tsc --noEmit` and `npx eslint src/components/template-reels src/lib/reels`. Expected: clean.
- [ ] **Step 5: Commit.** `feat(reels): the board and the prompt drawer say the sketches go to the clip`

---

### Task 10: The decision log, and the whole suite

**Files:**
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7, append D745)

- [ ] **Step 1: Append D745** in the form of D744 just above it (Decision / Why / Rejected / Known risks / Refines / Originated →). It must record: the line look and its own style picture; the sheet stitched by code, first among the pictures, no larger than the clip, one black line between panels; the prompt's look-first and keep-out-last lines and the rewrite check for them; the avatar's picture owning the clothes on Seedance (refines D743's "face and hair only"); each reason a sheet is not sent and that the clip is always made; colour sketches going in as pen lines; the one retry without the sheet, Seedance only; that Visualise is unchanged; that no clip has been made with a line sheet. Rejected: colour sketches as they are (the one clip), one drawn sheet, each sketch as its own picture, realistic sketches, a column to mark a sketch's look (read from the picture instead). Refines D700, D715, D733, D735, D743, D744. Originated: Cyril, 2027-01-02, with his words from the spec.
- [ ] **Step 2: Run everything.** `npx vitest run src/lib/reels src/lib/video-gen src/lib/scripts/visualise src/lib/storage` then `npx tsc --noEmit`. Expected: PASS and clean. Report real output; a Kling or cold-cache timeout is re-run once before it is called a failure.
- [ ] **Step 3: Commit.** `docs(adr): D745 — a reel's sketches are line art and go to the video model as one sheet`

---

## After the build (not code; each needs Cyril's word)

- The workflow page (J3FP44woSzjhfcsQbsRw9X, public) still says the sketches are not sent: regenerate it from `C:\tmp\reel-flow\gen.mjs`.
- The note under board 3a on the canvas (PQ99yagfc2yvXFiLa3uWnX, public) and that board's grey line need the same correction.
- Deploy order: the worker that has the new `video-generate` before the website (as D744 notes for its own task).
- One real Seedance clip with a line sheet is the only test of whether the look still leaks. It costs about $3.71 and needs Cyril's plain yes.
