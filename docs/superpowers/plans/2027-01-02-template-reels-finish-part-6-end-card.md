# Template reels finish, part 6: the end card — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished reel ends on an end card with the brand's logo, one line, a button's words and where to buy. The app writes the words once per reel; a person can correct them, change the look, and add a logo or skip it when the brand has none.

**Architecture:** The reel's settings gain the end card's look and whether it shows the brand's name in place of a logo (no migration: `finish_settings` is jsonb). The reel gains one column, `end_card`, holding its three words, written once by the run and replaced by a person's corrections. One pure file, `public/reel-finish/end.mjs`, holds the end card's timing, field lengths and rules; the finish page (in the render and in the board's preview), the worker and the board all run it, so they cannot differ. The end card is one more layer of the finish page, not a second video. Each finish records what its end card was made with (`made_with.end`), which is how the board knows to offer Finish again, how the Reels list knows a reel waits for a logo, and how a new logo finds the reels to finish again.

**Tech Stack:** Trigger.dev 4.9.10 task `template-reel-finish` (unchanged file), ffmpeg (worker image), Gemini 3.8 Flash through `generateStructured` (`REEL_WRITE_MODEL`), HyperFrames 0.9.65 (worker image only), GSAP (vendored in the page), Supabase, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§4 "End card", "Everything set to None", "The Reels list", "Who decides what": the three end card rows and "Where each shot's captions sit"; §7 "Decided by Cyril (2027-01-01), for the end card" and "My calls for the end card"). Approved by Cyril on 2 January 2027 ("go ahead"), the seven calls included. The screens are board 3b, `https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bCaptions`, and "3b · The finished reel: a brand with no logo", `https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bNoLogo` (file `project/R2bNoLogo.dc.html`, which draws both): read it before Task 7. The test is `C:\tmp\hyperframes-spike\trans\end-over.html` and `end-after.html` (the `#end` block, its CSS and its timeline), with its renders in `C:\tmp\hyperframes-spike\out-end\` (outside the repo; a guide, nothing is copied unread).

ADR number: written as D740 when planned; recorded as D742, because D740 and D741 were taken on staging by then.

## Where this stands (for a new session)

- **Built, 2027-01-02.** Worktree `.claude/worktrees/reel-finish-end-card`, branch `feat/reel-finish-end-card`, commits `b3545100..HEAD`, local only. The record is ADR D742.
- `origin/staging` (1bc87968: D740, D741) is merged into the branch (`f261b2b8`).
- **Fix wave** after the whole-branch review (`b6cff7e0`): one rule for "waits for a logo"; true lines over Finish again; a prompt that keeps the button within its length; a render that fails with the end card is made again without it (end state `failed`); small fixes.
- **Owed to Cyril:** apply 0135 (then worker, then website; these two go out together); the staging check (each look, Add logo, Skip, a corrected word, a logo added while two reels wait, the board in the real app, the render on the worker); a yes to the skipped reel being offered Finish again once its brand has a logo; the wording of the new lines.
- Not merged to staging, not pushed until Cyril says. Staging deploys by itself on a push (Vercel and the Trigger worker).

## Global Constraints

- Never add `hyperframes` to the app's `package.json`. Add no image library either: nothing here needs one.
- Before any Trigger.dev code, load the `trigger-authoring-chat-agent` skill (the task file itself should not need a change). Before the migration, load the `database-schema` skill.
- Never run SQL or apply a migration. Cyril applies 0135 before the merge. Order on deploy: migration, then worker, then website.
- Never read values in `.env` files. Never deploy from the laptop. Never make a paid run to test: no test or local render asks a model or a speech service.
- **A finish never fails because of the end card.** Words that cannot be written, a logo that cannot be downloaded, a last frame that cannot be taken, a save that fails: each ends in a finished reel and a line that says so (D733). Nothing here stops a reel to ask, except the wait for a logo the spec asks for.
- A model only writes the line and the button's words; code checks them (D726). Nothing the model answers reaches the page without `cleanEndWords`. Where to buy is looked up by code, never written by the model.
- The words are asked for once per reel and kept. Finish again, Try again, a second attempt, a new clip and a tile press never ask again while the line or the button's words are there. The model is asked only when a finish starts with both empty.
- The looks and their tile order, exactly: `none`, `over`, `card`, `full`. Labels: None, On the last shot, Card, after the clip, Full page, after the clip. A reel starts on `over`. The "app picked" line above the tiles is not built (part 7).
- The timing, exactly: `over` shows for the last 3 seconds of the clip (the whole clip when it is shorter) and adds no length; `card` and `full` start when the clip ends and play for 2.6 seconds in silence.
- Field lengths, exactly: line 40 characters, button 24, where to buy 32. A person cannot type past them; model words past them count as not written.
- `over` shows the logo (or the brand's name) and the button only. `card` and `full` show all four. An empty word is left off; a missing place to buy never holds a reel.
- The logo is shown alone. The brand's name is drawn only after a skip, in place of the logo.
- "The brand has a logo" means `clients.logo_url` is set. Nothing else counts.
- A reel finished before this part keeps its file: it is not offered Finish again for the end card and does not move under Needs you until its next finish.
- Captions are never drawn on the end card. Parts 3 to 5 are not changed in what they decide: `transitions.mjs` is not touched, and `place.mjs` only learns one more thing to stay off.
- Every control is a shadcn primitive from `src/components/ui/*`. The end card tiles reuse the shared tile component the caption and transition tiles use (`choice-tiles.tsx`); the no-logo card's "Add logo" reuses `useUploadClientLogo` and the logo picker's file rules (`LOGO_EXTENSIONS`, `LOGO_TYPES_LABEL`). User-facing words are the board's, copied exactly.
- Nothing loads per reel on the board's open (performance rule 1): the logo's pixels and the preview's end data are read with the preview, never with the board.
- Tests first, watched failing. Run vitest from the upper-case path `/c/Users/cyril varghese/...`. After a full run, `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- Files are CRLF: edit with scripts that normalise and restore line endings.
- Local commits per task. No push, no merge.

## Review Focus

1. **A reel finished before this part.** Its settings have no `endCard` and its `made_with` has no `end`. It shows the On the last shot tile on, no Finish again, and stays under Done, also when its brand has no logo. Changing any tile then offers Finish again, and that finish gives it an end card (or the wait).
2. **A brand with no logo and a person who changes the end card to None.** The reel leaves Needs you in the list at once (the list reads the setting), the no-logo card goes, and Finish again is offered because the setting changed.
3. **A clip shorter than 3 seconds, and a clip with captions moved up in its last shot.** The pill shows for the whole clip, never before 0; a caption line never sits on the pill: the placing counts the pill as taken for the time it is up.
4. **The model answers nonsense:** an empty line, a line of 200 characters, a button with a line break, no answer, a timeout. All count as not written; the reel is finished without its end card and says so; nothing is kept, so the next finish asks again.
5. **A logo the page cannot use:** a transparent logo that is nearly white, an opaque JPG with a white background, an SVG with no size of its own, a logo address that answers 404. The first gets the dark plate; the second gets none (its own background shows it); the last two never fail the finish: the reel is finished with the brand's name and the line says the logo could not be used.

---

### Task 1: The column, the types, the words and the rules

**Files:**
- Create: `supabase/migrations/0135_reel_end_card.sql`, `src/lib/reels/__tests__/migration-0135.test.ts`
- Modify: `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/finish/rows.ts`, `src/lib/reels/rules.ts`, `src/lib/reels/rows.ts` (`REEL_COLUMNS` gains `end_card`; `REEL_ROW_COLUMNS` gains `finish_settings`), `src/lib/db/types.ts`, `docs/database-schema.md`, `docs/auth-production-migration.md`, `docs/superpowers/plans/MIGRATIONS-PENDING.md`
- Test: `src/lib/reels/finish/__tests__/rows.test.ts`, `src/lib/reels/__tests__/rules.test.ts`

**Interfaces — Produces:**

```ts
// schema.ts
export type EndCardKind = "none" | "over" | "card" | "full";
export type EndWords = { line: string; button: string; where: string };
/** What a finished file's end card was made with. "off": the look was None. "waiting": the brand had no
 *  logo. "no-words": the words could not be written. */
export type EndMade =
  | { state: "made"; words: EndWords; mark: "logo" | "name" }
  | { state: "waiting" } | { state: "no-words" } | { state: "off" };
export type FinishSettings = { captionStyle: CaptionStyle; transitions: TransitionKind[]; endCard: EndCardKind; useName: boolean };
// FinishStepKey gains "end" (between "transitions" and "render"); FinishNote["key"] gains "end-card".
// ClipFinish gains  end: EndMade | null   (null: finished before end cards)
// Reel gains        endWords: EndWords | null;  brand: { name: string; hasLogo: boolean }
// ReelRow gains     waits: boolean   (its newest finish waits for a logo, and its end card is not None)

// constants.ts
export const END_CARDS = ["none", "over", "card", "full"] as const;
export const END_CARD_LABEL: Record<EndCardKind, string>; // None | On the last shot | Card, after the clip | Full page, after the clip
export const DEFAULT_END_CARD: EndCardKind = "over";
export const END_WORDS_FAILED = "Could not save the end card's words. Try again.";
export const endWaiting = (brand: string) => `No end card yet: it is waiting for ${brand}'s logo.`;
export const END_NO_WORDS = "The end card's words could not be written, so this reel has no end card. Type them below, then finish again.";
export const END_LOGO_UNUSABLE = "The logo could not be used, so the end card shows the brand's name.";
// FINISH_STEP_LABEL.end = { now: "Writing the end card…", done: "End card" }; results: "End card ready",
// "Waiting for the logo", "Could not write the end card's words".
// reelRowLabel: a row with waits reads "Needs a logo".

// finish/rows.ts
export function readEndWords(value: unknown): EndWords | null;   // null unless an object; each field a trimmed string, "" when missing
export function readEndMade(madeWith: unknown): EndMade | null;  // from made_with.end; null when the key is absent or unreadable
// readFinishSettings: endCard defaults to DEFAULT_END_CARD, useName to false. toClipFinish fills `end`.

// rules.ts
export function sameFinishSettings(a, b): boolean;               // now also endCard and useName
export function expectedEnd(now: { settings: FinishSettings; words: EndWords | null; hasLogo: boolean }): EndMade;
export function finishIsCurrent(made: { settings: FinishSettings; end: EndMade | null },
  now: { settings: FinishSettings; words: EndWords | null; hasLogo: boolean }): boolean;
export function reelGroup(row: { status; clip; finish?; waits?: boolean }): ReelGroup; // done + waits → "needs_you"
```

`expectedEnd`: `off` when the look is None; else `waiting` when `!useName && !hasLogo`; else `no-words` when the line and the button are both empty; else `made` with the words and `mark: useName || !hasLogo ? "name" : "logo"`. `finishIsCurrent`: false when the settings differ; true when `made.end` is null (before end cards); else the expected end equals the made one (state, and for `made` the three words and the mark).

- [ ] **Step 1: Write the failing tests.** `migration-0135.test.ts`, on the pattern of `migration-0134.test.ts`: `alter table template_reels add column if not exists end_card jsonb;`, no drop, no `alter column`, no index or policy, every `add column` guarded, ends with the `notify`. In `rows.test.ts`: `readFinishSettings({})` gives `endCard: "over", useName: false`; `readFinishSettings({ endCard: "banana", useName: "yes" })` the same; `readEndWords({ line: " Glow ", button: 3 })` gives `{ line: "Glow", button: "", where: "" }`; `readEndWords(null)` is null; `readEndMade({ captionStyle: "slam" })` is null; `readEndMade({ end: { state: "waiting" } })` is `{ state: "waiting" }`; an unknown state is null. In `rules.test.ts`: the `expectedEnd` table above, one case a row; `finishIsCurrent` is true for `end: null` with equal settings (Review Focus 1), false for a made `waiting` once `hasLogo` is true, false for a made `no-words` once a line is typed, true for a made `made/logo` when only the logo's file changed, false when one word differs; `reelGroup({ status: "ready", clip: "ready", finish: "done", waits: true })` is `"needs_you"`, and `"working"` still wins while the finish is working.
- [ ] **Step 2: Run them and watch them fail.** `npx vitest run src/lib/reels` from the upper-case path.
- [ ] **Step 3: Write the migration** (load `database-schema` first). Header comment in the style of 0134: what `end_card` holds (`{ "line", "button", "where" }`, null until written; asked once per reel and kept; a person's correction replaces it), that `finish_settings` gains `endCard` and `useName` and `reel_clip_finishes.made_with` gains `end` without a schema change, and "A column, not a table: one value of one reel, read whole. No index: it is never filtered on."
- [ ] **Step 4: Add the types, the words, the readers and the rules** so the tests pass. Fix every place the wider `FinishSettings` breaks the build by passing the two new fields through (the settings route and the board are done properly in Tasks 6 and 7).
- [ ] **Step 5: Update the schema docs**: `docs/database-schema.md` ("up to 0135", `template_reels.end_card`), a 0135 section in `docs/auth-production-migration.md` (apply order, a verify query, rollback), a line in `MIGRATIONS-PENDING.md`.
- [ ] **Step 6: Run** `npx vitest run src/lib/reels src/lib/db` and `npx tsc --noEmit`. Expected: pass, no type errors.
- [ ] **Step 7: Commit** `feat(reels): end card — the column, the types and the rules (D740)`.

### Task 2: The end card's rules (pure)

**Files:**
- Create: `public/reel-finish/end.mjs`, `public/reel-finish/end.d.mts`, `src/lib/reels/finish/__tests__/end-rules.test.ts`
- Modify: `public/reel-finish/place.mjs`, `public/reel-finish/place.d.mts`, `src/lib/reels/finish/__tests__/place.test.ts`

**Interfaces — Produces** (`end.mjs`, plain JavaScript, no imports but `place.mjs`'s `FRAME`):

```ts
export const END_KINDS: readonly ["over", "card", "full"];
export const END: { overSeconds: 3; afterSeconds: 2.6 };
export const END_LIMITS: { line: 40; button: 24; where: 32 };
/** Where the end card is on the page's clock. `total` is the finished reel's length. Anything that is
 *  not one of the three looks is none: start 0, seconds 0, total = clipSeconds. */
export function endSpan(kind: string, clipSeconds: number): { start: number; seconds: number; total: number };
/** Trimmed, inner white space collapsed to one space, line breaks gone. Null when any field is over its limit. */
export function cleanEndWords(value: unknown): { line: string; button: string; where: string } | null;
/** What a look draws: over → logo and button only. An empty word is left off. */
export function endParts(kind: string, words: { line: string; button: string; where: string }): { line: string; button: string; where: string };
/** The pill's place in the 1080 x 1920 frame while it is up, for the placing: the widest it can be. */
export const PILL: { x: number; y: number; w: number; h: number };  // x 60, y 250, w 960, h 132
/** Whether a logo needs the dark plate. `rgba` is the logo drawn small (any size), 4 bytes a pixel.
 *  The rule is below. */
export function needsPlate(rgba: ArrayLike<number>): boolean;
```

`needsPlate`, exactly: count the visible pixels (alpha ≥ 128). None visible: false. Every pixel visible (an opaque picture, its own background shows it): false. Otherwise true when the visible pixels' mean relative luminance (sRGB, 0 to 1) is 0.75 or more.

`place.mjs`: `placeLines` takes one more optional argument, `own: Array<{ from: number; to: number; x: number; y: number; w: number; h: number }>` (default none). A line up at any time between `from` and `to` pays `PLACE.weight.face` times the share of an own box it covers, and covering 10% or more of one counts as covered (the shot's captions are then left off, as for a face). No other behaviour of `placeLines` changes: with no `own`, every existing test passes untouched.

- [ ] **Step 1: Write the failing tests.** `endSpan("over", 20)` is `{ start: 17, seconds: 3, total: 20 }`; `endSpan("over", 2)` is `{ start: 0, seconds: 2, total: 2 }`; `endSpan("card", 20)` and `("full", 20)` are `{ start: 20, seconds: 2.6, total: 22.6 }`; `endSpan("none", 20)` and `("banana", 20)` are `{ start: 0, seconds: 0, total: 20 }`. `cleanEndWords({ line: " Glow  starts\ntonight ", button: "Shop now", where: "" })` gives `"Glow starts tonight"`; a 41-character line gives null; a non-object gives null; exactly 40, 24 and 32 pass. `endParts("over", w)` has empty `line` and `where`. `needsPlate`: all-transparent false; opaque white false; white strokes on transparent true; black strokes on transparent false; luminance just under and just over 0.75. In `place.test.ts`: a line moved up into the pill's box with `own: [{ from: 17, to: 20, ...PILL }]` is placed elsewhere or left off, and the same input without `own` gives the old answer; a line that ends before 17 ignores it.
- [ ] **Step 2: Run and watch fail.** `npx vitest run src/lib/reels/finish/__tests__/end-rules.test.ts src/lib/reels/finish/__tests__/place.test.ts`
- [ ] **Step 3: Write `end.mjs`, `end.d.mts` and the `own` argument.**
- [ ] **Step 4: Run and watch pass**, then the whole `src/lib/reels/finish` folder (parts 3 to 5 must not move).
- [ ] **Step 5: Commit** `feat(reels): end card — timing, field lengths and the logo rule, one pure file`.

### Task 3: The words: asking the model, and where to buy

**Files:**
- Create: `src/prompts/reel-end-words.ts`, `src/lib/reels/finish/end-words.ts`, `src/lib/reels/finish/where.ts`, `src/lib/reels/finish/__tests__/end-words.test.ts`, `src/lib/reels/finish/__tests__/where.test.ts`
- Modify: the prompts registry and its snapshot test, as `reel-transitions.ts` was registered in part 5 (find it with `git grep -n "reel-transitions"`)

**Interfaces — Consumes:** `cleanEndWords`, `END_LIMITS` (Task 2); `generateStructured`, `within` and `REEL_WRITE_MODEL` as `src/lib/reels/finish/transitions.ts` uses them; `answerAsLine` from `src/lib/products/answers.ts`.

**Produces:**

```ts
// where.ts — pure
/** The product's "where to buy" detail (key "where_to_buy") when it has one of at most END_LIMITS.where
 *  characters; else the site's name from its page link (the host without "www."); else "". */
export function whereToBuy(details: ProductDetails | null, pageUrl: string | null): string;

// end-words.ts
/** Asks for the line and the button's words. Throws when the request fails, does not answer in
 *  END_WORDS_TIMEOUT_MS (30 s), or answers words cleanEndWords refuses. Never returns `where`. */
export async function writeEndWords(
  args: { shots: ShotText[]; product: string; where: string; recordFor?: RecordFor },
  deps?: { ask?: typeof generateStructured; timeoutMs?: number },
): Promise<{ line: string; button: string }>;

// prompts/reel-end-words.ts — pure
export const REEL_END_WORDS_SYSTEM: string;
export function endWordsUser(args: { shots: ShotText[]; product: string; where: string }): string;
export const rawEndWordsSchema: z.ZodObject<{ line: z.ZodString; button: z.ZodString }>;
export const reelEndWordsPrompt = { id: "reel-end-words", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
```

The system prompt, in plain words: the reel's last moment shows one short line and a button; write both from the script; the line is the reel's promise in a few words, at most 40 characters, no full stop, no hashtags, no emoji, nothing the script does not say; the button is what to do next, at most 24 characters, and names the shop when one is given ("Shop on Purplle"), else "Shop now". The user text is the product, the shop if any, and each shot's job and spoken line (the `line` helper's fields in `reel-transitions.ts`).

- [ ] **Step 1: Write the failing tests.** `whereToBuy`: the detail wins; a 33-character detail falls to the link; `https://www.purplle.com/p/x` gives `purplle.com`; a broken link and no detail give `""`; null details do not throw. `writeEndWords` with a fake `ask`: a good answer is returned cleaned; a 41-character line throws; an empty line throws; an `ask` that rejects throws; an `ask` that never answers throws after `timeoutMs: 10`; the fake is called with `reelEndWordsPrompt.model` and text parts only.
- [ ] **Step 2: Run and watch fail.**
- [ ] **Step 3: Write the three files and register the prompt.**
- [ ] **Step 4: Run and watch pass**; update the prompts registry snapshot only for the new entry.
- [ ] **Step 5: Commit** `feat(reels): end card — the words are written by a model once, where to buy is looked up`.

### Task 4: The run makes the end card

**Files:**
- Create: `src/lib/reels/finish/end.ts`
- Modify: `src/lib/reels/finish/run.ts`, `src/lib/reels/finish/deps.ts`, `src/lib/reels/finish/page.ts`, `src/lib/db/reels.ts`, `src/lib/db/reel-finishes.ts` (`completeFinish` keeps `end` inside `made_with`), `scripts/reel-finish-local.mjs`
- Test: `src/lib/reels/finish/__tests__/run.test.ts`, `src/lib/reels/finish/__tests__/page.test.ts`, `src/lib/db/reels.test.ts`

**Interfaces — Consumes:** Tasks 1 to 3.

**Produces:**

```ts
// db/reels.ts
/** What a finish needs for its end card, read only when the look is not None: one read of the reel,
 *  then its brand and its product in parallel. */
export async function getReelEndInfo(reelId: string): Promise<{
  words: EndWords | null; brandName: string; logoUrl: string | null; where: string /* whereToBuy(...) */ }>;
/** Keeps the words a model wrote, only while the reel has none: `.is("end_card", null)`, or, when the
 *  stored line and button are both empty, over that row. False when a person's words got there first. */
export async function saveEndWordsIfEmpty(reelId: string, words: EndWords): Promise<boolean>;

// FinishDeps gains
getEndInfo: (reelId: string) => Promise<{ words: EndWords | null; brandName: string; logoUrl: string | null; where: string }>;
writeEndWords: (args: { shots: ShotText[]; product: string; where: string; recordFor?: RecordFor }) => Promise<{ line: string; button: string }>;
saveEndWords: (reelId: string, words: EndWords) => Promise<boolean>;
/** Puts the logo beside the page and returns its file name ("logo.png"). Throws when it cannot. */
fetchLogo: (url: string, dir: string) => Promise<string>;
/** The clip's last frame as a picture beside the page ("last.jpg"). Throws when it cannot. */
lastFrame: (clipFile: string, dir: string) => Promise<string>;
// buildPage args gain   end: { kind: "over" | "card" | "full"; words: EndWords; mark: "logo" | "name"; brandName: string; logo: string | null; last: string | null } | null
// complete's madeWith becomes  FinishSettings & { end: EndMade }

// finish/end.ts
/** Decides the reel's end card for this finish and says so. Never throws. `draw` null: no end card is laid. */
export async function endFor(payload: FinishPayload, deps: FinishDeps, row: ReelFinishRow, settings: FinishSettings, shots: ShotText[]): Promise<{
  made: EndMade; step: string; note: FinishNote | null;
  draw: { kind: "over" | "card" | "full"; words: EndWords; useLogo: string | null; brandName: string } | null }>;

// finish/page.ts
export function pageHtml(template: string, span: { clipSeconds: number; total: number; endStart: number; endSeconds: number }): string;
// tokens: __SECONDS__ (the clip), __TOTAL__, __END_START__, __END_SECONDS__; throws when any is missing from the template.
// A none span writes the end layer as start 0, duration = the clip's, so HyperFrames always reads a real duration.
export function renderVars(words, style, stressed, look, transitions, end?: object | null): { …; end: string };
```

`endFor`, in order: look None → `{ made: off }`, nothing read, no step. Else read `getEndInfo`. Words: use the kept ones when the line or the button is there; else ask `writeEndWords` and keep `{ line, button, where: info.where }` with `saveEndWords` (a person's words that got there first win: read what is kept and use that). A failed request → `no-words`, the `END_NO_WORDS` note, nothing kept. Then the logo: `!settings.useName && !info.logoUrl` → `waiting`, the `endWaiting(brand)` note. Else `made`, `mark: "name"` after a skip, `"logo"` otherwise. The words are written before the wait is decided, so a waiting reel already has words to correct.

`run.ts`, changed order: `carded = settings.endCard !== "none"`. The first early exit is taken only when `!captioned && !moving && !carded`. A reel with only an end card is not listened to. After the transitions step: `await working("end")`, `endFor`, push its step and note. Nothing is laid, and the old early completion is used, only when there is no caption line, no transition and no `draw`. Before `buildPage` (which moves the clip's file): for `card`, `lastFrame` (a failure → `last: null`, the page then dims plain dark); for a logo mark, `fetchLogo` (a failure → the mark becomes `"name"`, the note becomes `END_LOGO_UNUSABLE`, and `made.mark` says `"name"`). `fileFaults(made, endSpan(kind, clip.seconds).total)`. `complete(…, { ...settings, end: made })`. The pill's box goes to `placeLines` as `own` when the look drawn is `over`, in the run's own call, so the place step's count matches the page.

- [ ] **Step 1: Write the failing tests** in `run.test.ts`, with the file's existing fake deps: (a) look None: no `getEndInfo`, `made_with.end` is `{ state: "off" }`; (b) captions None, no tiles, look `over`, logo present, words kept: no `listen`, no `writeEndWords`, `buildPage` is called with `end.kind === "over"`, the file is kept, `end.state === "made"`; (c) no words kept: `writeEndWords` once, `saveEndWords` with `where` from the info; a second run with the words kept does not ask; (d) `writeEndWords` throws: the run ends "done", `buildPage`'s `end` is null, notes hold `END_NO_WORDS`, `saveEndWords` is not called; (e) no logo, `useName` false: words are still written and kept, `end` is `{ state: "waiting" }`, the note is `endWaiting("DermDoc")`, captions and transitions are still rendered; (f) `useName` true and no logo: `mark: "name"`, `fetchLogo` not called; (g) `fetchLogo` throws: the run ends "done" with `mark: "name"` and `END_LOGO_UNUSABLE`; (h) `lastFrame` throws: "done", `end.last` null; (i) look `card` on a 20 s clip: a finished file measured at 22.6 s is accepted and one at 20 s is refused; (j) look `over` with a caption line moved up in the last 3 seconds: `placeLines` gets the pill as `own`; (k) `saveEndWords` answers false: the run reads the words again and draws the person's. In `page.test.ts`: the four tokens are replaced; a template missing `__TOTAL__` throws; `renderVars(…, null).end === "null"`.
- [ ] **Step 2: Run and watch fail.** `npx vitest run src/lib/reels/finish/__tests__/run.test.ts src/lib/reels/finish/__tests__/page.test.ts`
- [ ] **Step 3: Write `end.ts`, the db functions and `page.ts`; change `run.ts` and `deps.ts`.** `fetchLogo`: `fetch`, refuse a non-200 or a body over 5 MB, write `assets/logo.<ext>` with the extension from the address (one of `LOGO_EXTENSIONS`). `lastFrame`: ffmpeg, `-sseof -0.1 -i clip -frames:v 1 -q:v 3 assets/last.jpg`, through the ffmpeg helper `measureVideoFile` uses (`src/lib/media/ffmpeg`), 20 s limit. Keep `run.ts` readable: the end card's decisions live in `end.ts`.
- [ ] **Step 4: Update `scripts/reel-finish-local.mjs`**: one more optional argument, `end.json` (`{ kind, words, mark, brandName, logo, last }`, `logo` and `last` paths copied into `assets/`), and the new `pageHtml` span. It asks no model.
- [ ] **Step 5: Run and watch pass**, then `npx vitest run src/lib/reels src/lib/db` and `npx tsc --noEmit`.
- [ ] **Step 6: Commit** `feat(reels): end card — the run writes the words once, waits for a logo, and never fails on it`.

### Task 5: The page draws it, in the render and in the preview

**Files:**
- Modify: `public/reel-finish/index.template.html`, `public/reel-finish/page.mjs`, `public/reel-finish/preview.mjs`, `public/reel-finish/preview.d.mts`, `src/lib/reels/finish/deps.ts` (`FONT_FILES` if a face is added)
- Test: `src/lib/reels/finish/__tests__/preview.test.ts`, `src/lib/reels/finish/__tests__/preview-page.test.ts`

**Interfaces — Consumes:** `endSpan`, `endParts`, `needsPlate`, `PILL` (Task 2); the `end` variable and the four tokens (Task 4).

**Produces:** `draw({ …, end })` where `end` is `{ kind, words, mark, brandName, logo, last } | null`; `previewInputs` returns one more field, `end`, cleaned the same way (`kind` one of the three or null; `words` through `cleanEndWords`; `mark` "logo" or "name"; `logo` a string that starts with `/` or null; `brandName` a string).

What is built, from the test's `#end` block and board 3b:
- **The markup:** one `<section id="end" class="clip" data-start="__END_START__" data-duration="__END_SECONDS__" data-track-index="5">` above the caption layer, holding a background, a veil and the card (logo picture or the name, line, button, where). The root's duration becomes `__TOTAL__`; the footage, the three effect layers and the caption layer keep `__SECONDS__`.
- **The three looks**, with the test's sizes: `over` is a white pill 250 px from the top, logo 76 px high, the button in brand purple beside it, entering from above in 0.55 s; `card` is a white card 800 px wide (radius 40, the card shadow) over the clip's last frame blurred 30 px under a 45% dark veil, entering from below in 0.6 s; `full` is a `#fbfbfc` page with the soft yellow glow, opening as a circle in 0.7 s, logo 170 px. Only the design system's easing. The name mark is the brand's name in Clash Display at the logo's height; the line is Clash Display, the button and where to buy Gilroy.
- **The dark plate:** once the logo picture has loaded, the page draws it into a 64 px canvas and asks `needsPlate`; true puts a `#0b0f19` rounded plate behind the logo. A canvas that cannot be read, or a logo that fails to load or has no size, is never an error: no plate in the first case, the brand's name in the other two.
- **The preview:** the message carries `end` (the look, the words as typed, the mark, the brand's name, the logo's address on the app's own origin). For `card` and `full` the clip has ended when the card plays: on the clip's `ended` event the preview runs its own clock for 2.6 s past the clip's length and holds there; a seek or a play puts the page's clock back on the clip's. Under the `card` look in the preview, the paused clip's last frame shows through a `backdrop-filter: blur(30px)` in place of `last.jpg`.
- **No end card** (`end` null, a waiting reel, look None): the section is hidden and nothing of it is on the timeline.

- [ ] **Step 1: Prove the page can read the logo's pixels in a render, before anything else.** With `scripts/reel-finish-local.mjs`, render a stub page that loads `assets/logo.png`, draws it to a canvas and writes the result of `getImageData` into a visible element. If it throws in the render, stop and report: the fallback is that the worker reads the pixels with ffmpeg and hands `plate` in as part of `end` (one more dep, same `needsPlate`), and the preview keeps the canvas.
- [ ] **Step 2: Write the failing tests.** `previewInputs` keeps a good `end`, drops a `kind` that is not one of the three to null, drops words over a limit to null, refuses a `logo` on another origin; a message without `end` gives `end: null`. In `preview-page.test.ts`, with the file's fake page: after `ended`, the timeline's time passes the clip's length and stops at `clip + 2.6`; a later `seeking` puts it back on the clip's time; with look `over` it never passes the clip's length.
- [ ] **Step 3: Run and watch fail.**
- [ ] **Step 4: Write the markup, the styles, `playEnd` in `page.mjs` and the preview's end.** `clear()` takes the end card off as well. The pill's drawn width must stay inside `PILL`: the button's text is one row, cut with an ellipsis if a wide face makes 24 characters overflow.
- [ ] **Step 5: Run and watch pass**, then the whole `src/lib/reels/finish` folder.
- [ ] **Step 6: Local renders, no model and no speech service.** With the test clip and words in `C:\tmp\hyperframes-spike`, render six files into `C:\tmp\reel-finish-end\`: each look with a logo; `over` with the name mark; `card` with a white-on-transparent logo; `full` with the longest allowed words (40, 24 and 32 characters). Check with ffprobe: `over` is the clip's length, `card` and `full` are 2.6 s longer, all 1080 x 1920 with sound. Take a frame 1.5 s into each end card and look at it beside `C:\tmp\hyperframes-spike\out-end\sheet.png`: nothing cut off, the plate only under the light logo, no caption on the pill. If the longest words do not fit a look, lower that limit in `END_LIMITS` (Task 2's tests follow) and say so in the report.
- [ ] **Step 7: Commit** `feat(reels): end card — the finish page draws the three looks, and the preview plays them`.

### Task 6: The server: settings, words, the logo, the list

**Files:**
- Create: `src/app/api/clients/[id]/reels/[reelId]/finish/end-card/route.ts` (+ `route.test.ts`), `src/app/api/clients/[id]/logo/file/route.ts` (+ `route.test.ts`), `src/lib/reels/finish/waiting.ts` (+ test)
- Modify: `src/app/api/clients/[id]/reels/[reelId]/finish/settings/route.ts` (+ test), `src/app/api/clients/[id]/logo/route.ts`, `src/app/api/clients/[id]/logo/finalize/route.ts`, `src/lib/reels/finish/start.ts` (+ test), `src/lib/reels/finish/preview.ts` (+ test), `src/app/api/clients/[id]/reels/[reelId]/finish/preview/route.ts`, `src/lib/db/reels.ts` (+ test), `src/lib/db/reel-finishes.ts`, `src/lib/reels/rows.ts`

**Interfaces — Produces:**

```ts
// PUT /api/clients/:id/reels/:reelId/finish/settings  body gains  endCard?: EndCardKind; useName?: boolean
//   (optional, so a page opened before the deploy cannot reset them; what is not sent is kept)
// PUT /api/clients/:id/reels/:reelId/finish/end-card  { line, button, where } → 200 { words }
//   need "generate"; zod max lengths from END_LIMITS; the words go through cleanEndWords; 400 past a limit;
//   END_WORDS_FAILED on a failed write. Nothing is made and nothing is charged.
export async function setReelEndWords(clientId: string, reelId: string, words: EndWords): Promise<EndWords | null>; // db/reels.ts; null: not this brand's
// GET /api/clients/:id/logo/file → the brand's logo bytes, same origin, for the preview's canvas
//   need "view"; 404 with no logo; only clients.logo_url is ever fetched; Content-Type from the answer,
//   refused unless it is an image; "Cache-Control: private, max-age=300".

// finish/waiting.ts
/** Finishes again every reel of this brand whose newest finish waits for a logo. Never throws: what
 *  could not be started is logged. Returns how many were started. */
export async function finishWaitingReels(args: { orgId: string; clientId: string }, deps?: { … }): Promise<number>;
// db: listWaitingReelIds(clientId): the brand's reels (removed_at null), then their finishes where
//   made_with->end->>state = 'waiting', two queries; distinct reel ids.

// finish/start.ts — "same" is now  finishIsCurrent(made, { settings, words: reel.endWords, hasLogo: reel.brand.hasLogo })
// finish/preview.ts — FinishPreviewData gains  end: { words: EndWords | null; brandName: string; logo: string | null }
//   (`logo` is `/api/clients/<id>/logo/file?v=<a short hash of logo_url>` when the brand has one)
//   previewOf no longer needs heard words when the only thing to preview is the end card: a clip never
//   listened to gives words [] and ranked [].
// db/reels.ts withShots — one more query in its Promise.all: the brands of these reels (id, name, logo_url);
//   listReels — `waits` from the newest finish's made_with and the row's finish_settings.
```

Both logo routes call `finishWaitingReels` after `updateClientLogoUrl`, awaited, inside their own try/catch: a logo save never fails because a reel could not be started.

- [ ] **Step 1: Write the failing tests.** Settings route: a body without `endCard` keeps the stored one; `endCard: "banana"` is 400. End-card route: saves cleaned words; a 41-character line is 400; another brand's reel is 404; a viewer is refused. Logo file route: 404 with no logo; the bytes and type of a fake fetch; a non-image answer is refused. `start.test.ts`: `again` on a reel whose finish waits and whose brand now has a logo starts; `again` with nothing changed is "same"; a reel finished before end cards is "same" (Review Focus 1). `waiting` test: two waiting reels start two finishes with `redo`; one that throws does not stop the other; no waiting reel makes no call. `preview.test.ts`: the `end` field with and without a logo; a clip with no heard words still previews when the look is not None. `reels.test.ts`: `waits` is true for a waiting finish with look `over`, false once the setting is `none` (Review Focus 2), false for a finish before end cards.
- [ ] **Step 2: Run and watch fail.**
- [ ] **Step 3: Write the routes, `waiting.ts` and the db changes.** Count the calls: the board's open gains one query for the whole batch (the brands), the list none (its brand query gains no column it needs; `waits` comes from rows it already reads).
- [ ] **Step 4: Run and watch pass**, then `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(reels): end card — words and look are saved, a new logo finishes every waiting reel`.

### Task 7: The board: tiles, words, the no-logo card

**Files:**
- Create: `src/components/template-reels/make/end-card-tiles.tsx`, `end-card-words.tsx`, `end-card-logo.tsx`, `use-end-card.ts` (+ tests beside the existing ones in `make/__tests__/`)
- Modify: `finish-settings.tsx`, `finish-preview.tsx`, `clip-finish-note.tsx`, `use-clip-view.ts`, `make-it-row.tsx`, `src/hooks/queries/reels.ts`, `src/services/reels.service.ts`, the reels list's row label if it is not already `reelRowLabel`

**Interfaces — Consumes:** Tasks 1, 2 and 6. Read `project/R2bNoLogo.dc.html` first: its End card section and the lines under the clip are the design. The "app picked" line above the tiles is left off.

**Produces:**

```ts
// services/reels.service.ts
saveEndWords(clientId, reelId, words: EndWords): Promise<{ words: EndWords }>;
// hooks/queries/reels.ts
export function useSaveEndWords(clientId: string, batchId: string, reelId: string); // optimistic on the batch's reels, like useSaveFinishSettings
// use-clip-view.ts — CaptionView gains
endCard: EndCardKind; useName: boolean;
/** "waiting": the reel's end card waits for a logo. "name": it shows the brand's name after a skip. */
logo: "has" | "waiting" | "name";
// `changed` is now  !finishIsCurrent(made, now)  for a finished reel.
// use-end-card.ts — the words as typed (shown in the preview at once), saved 600 ms after the last key
// through useSaveEndWords; `saving` holds Finish again; the presses below.
```

What the board shows, under Transition in `FinishSettings`:
- **End card**: four tiles through `ChoiceTiles`, labels from `END_CARD_LABEL`, samples as the board draws them. A press saves the whole settings, as the other tiles do.
- **The words**, when the look is not None: "The app wrote these words from the script. Fix anything that is wrong." and three `Input`s in a row, labelled Line, Button and Where to buy, `maxLength` from `END_LIMITS`. Empty when the words could not be written.
- **No logo, not skipped** (`logo === "waiting"`, look not None): the card "{brand} has no logo yet" / "This reel is finished with its captions and transitions. Its end card is waiting for the logo." with `Button` "Add logo" (the upload icon) and outline `Button` "Skip, use the brand's name", and under them "The logo is saved to {brand}, so its later reels don't wait. Either way this reel is finished again by itself." Under the clip: `endWaiting(brand)`, from the finish's notes.
- **After a skip**: "{brand} has no logo, so this end card shows the brand's name." and the dashed primary chip "Add logo and finish again".
- **After a logo was added here**, for this visit only: "Logo saved to {brand}. This reel was finished again with it."

The presses, one each, no confirm:
- **Add logo** opens the file picker; the file chosen is uploaded with `useUploadClientLogo`; the server then finishes every waiting reel of the brand, this one included; the batch's reels are invalidated so the finish's lines show.
- **Skip** saves the settings with `useName: true`, then starts `again`.
- **Add logo and finish again** uploads the logo, saves the settings with `useName: false`, then starts `again`.
- Each shows a spinner on its own button while it runs, and says why where the button is when it fails. All three are gated like the tiles (`mayGenerate`, not while the reel is being finished).

The preview: `previewMessage` gains `end` (`kind` from the tiles, words as typed, `mark` and `brandName` and `logo` from the preview's data and the view); it is null while the end card waits. The preview query now also runs when only the end card changed.

- [ ] **Step 1: Write the failing tests.** `use-clip-view.test.ts`: a reel finished before end cards is not `changed` and its `logo` is "has" or "waiting" from the brand alone (Review Focus 1: no card is shown for it until a finish says it waits — assert `logo === "has"` when `finish.end` is null); a waiting finish gives "waiting"; `useName` gives "name"; a typed word makes `changed` true; look None hides the words and the card (Review Focus 2). `make-it-row.test.tsx`: the four tiles and a press saves `endCard`; the three inputs refuse a 41st character; the waiting card's two buttons are there with the board's exact words; Skip calls save then again, once each; the skipped line and chip show after it; no "app picked" line.
- [ ] **Step 2: Run and watch fail.** `npx vitest run src/components/template-reels/make`
- [ ] **Step 3: Build the four files and the changes.** One component a file; no prop drilling past `FinishSettings` (the hook owns the presses).
- [ ] **Step 4: Run and watch pass**, then `npm run lint` on the changed files.
- [ ] **Step 5: Look at it** in `npm run dev` on a reel of a brand with a logo and one without, at a wide and a narrow window: the tiles, typing (the preview changes at once), the card, the skipped line. No finish can run on a laptop (`FinishNotHere`), so only the screens and the preview are looked at.
- [ ] **Step 6: Commit** `feat(reels): end card — tiles, words and the no-logo card on the board`.

### Task 8: Whole-branch checks and the record

- [ ] **Step 1:** `npx vitest run` from the upper-case path, then `git checkout -- src/lib/ai-models/__tests__/__snapshots__`; `npx tsc --noEmit`; `npm run lint`. Expected: nothing new failing (the known flakes are the kling and upstream-images timeouts: run those again before looking into them).
- [ ] **Step 2: A whole-branch review** (`superpowers:requesting-code-review`) against the spec's End card section and this plan's Review Focus; fix what it finds.
- [ ] **Step 3: The record.** ADR **D740** appended in place to `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7 (Decision / Why / Rejected / Refines / Originated): the end card is a layer of the finish page; its words are a column on the reel, asked once; what each finish made is kept in `made_with.end`; a new logo finishes waiting reels from the logo routes. Rejected: a second video joined on; the words inside `finish_settings` (a run and a tile press would overwrite each other); a table; deciding the plate on the server (no image library, and the page's own canvas serves the render and the preview alike). In the finish spec: the part 6 lines set to built, and what Task 5's renders proved. This plan's "Where this stands" set to built.
- [ ] **Step 4: The workflow page**, from `C:\tmp\reel-flow\gen.mjs` (artifact `J3FP44woSzjhfcsQbsRw9X`, slug `89fbb4f6-8739-4270-a65b-03a19a3ee366`, public: publish with `shared_live: "public"`): add the end card's steps (the words, the wait for a logo, the layer on the page) marked as waiting for Cyril's staging check; steps 15 and 19 lose "On staging · not checked yet"; the `later` row for part 6 is removed.
- [ ] **Step 5: Commit** `docs(reels): finish part 6 — D740, the schema map, and the plan set to built`. Report to Cyril: what is built, that 0135 is written and not applied, the order (migration, worker, website), and his staging check: a reel of a brand with a logo in each look, a brand with no logo through Add logo and through Skip, a corrected word, and a logo added on the brand's page while two reels wait.
