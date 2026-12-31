# A reel's clip shows the prompt it was made from — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Under a reel's clip on the board, a Prompt button opens a dialog with the exact prompt, the pictures as sent and the model, shape and length of the version being viewed; a failed clip has the same.

**Architecture:** Every clip already keeps `{ prompt, referenceUrls, clip }` in its run's `inputs_snapshot`, copied to the version's `inputs_used`; the board's read (`listBatch`) already selects both columns. So the only data change is one more field on `ReelClip`, filled by a pure reader beside `readClipRecord`. It travels with the board the page already loads: no route, no service, no query hook, no migration. The UI is one new file (a pure body and a button that opens it in a `Dialog`), placed twice in `MakeItRow`.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching a route or page; this plan touches neither), React, shadcn/Base UI primitives in `src/components/ui/`, Vitest with `renderToStaticMarkup`.

**Spec:** `docs/superpowers/specs/2026-12-31-template-reels-clip-prompt-design.md` (ADR D735).

## Global Constraints

- Work in the worktree `.claude/worktrees/reel-clip-prompt` (branch `feat/reel-clip-prompt`, from `origin/staging`). Run `npm install` there first; never link `node_modules`.
- Run Vitest from a path with a capital drive letter: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/reel-clip-prompt"`. A lower-case `c:\` fails every test with "reading 'config'".
- As sent, never rebuilt: nothing in this change calls `clipPrompt`, `clipReferences` or `sendablePictures`.
- The pictures shown are `referenceUrls` (what the model received), never `clip.pictures` or `reel.pictures`.
- Opening the board costs nothing more: no new request, query or channel; nothing fetched per reel or per clip.
- Controls are shadcn primitives only (`Button`, `Dialog`, `Textarea`, `Label`); no native `button`/`textarea`. Lucide icons, 1.5 stroke. No hardcoded colours. Field labels in sentence case; no eyebrow labels.
- User-facing words: "avatar", never "presenter"; "Prompt", "Image 1". No D-numbers or spec terms on screen.
- No new permission: the button is a plain `Button`, not `GatedButton`.

## Review Focus

1. **A clip made before this change, or with a damaged record** (no `prompt` string): no Prompt button for it, and the board renders as before. Pinned in Task 1 and Task 3.
2. **A reel with nobody on screen** (no avatar): no picture is marked as the avatar, even though there is a last picture. Pinned in Task 1.
3. **A failed newest clip above ready versions:** the button under the video opens the version on screen, and the failed clip's prompt opens from the failure line, never one in place of the other. Pinned in Task 3.
4. **A clip sent with no pictures at all** (words alone): the dialog shows the prompt and no empty pictures row. Pinned in Task 2.
5. **A clip still being made:** no Prompt button anywhere in the row. Pinned in Task 3.

---

### Task 1: A clip carries what it was sent

**Files:**
- Modify: `src/lib/reels/schema.ts` (the `ReelClip` type, and a new `ClipSent` type above it)
- Modify: `src/lib/reels/clip/rows.ts`
- Test: `src/lib/reels/clip/__tests__/rows.test.ts`
- Modify: every test fixture that builds a `ReelClip` by hand (found by `npx tsc --noEmit`; each gains `sent: null`)

**Interfaces:**
- Produces:
  - `export type ClipSent = { prompt: string; pictures: string[]; avatarAt: number | null }` in `schema.ts`. `pictures` are the addresses the model received, in order; `avatarAt` is the index in `pictures` of the avatar's picture, or null.
  - `ReelClip` gains `sent: ClipSent | null` (null: nothing kept, e.g. an old or damaged record).
  - `export function readClipSent(inputs: unknown): ClipSent | null` in `clip/rows.ts`.

- [ ] **Step 1: Write the failing tests** in `rows.test.ts`

```ts
describe("readClipSent", () => {
  const clip = { shape: "9:16", seconds: 12, skipped: [], pictures: ["https://x/p1.avif", "https://x/p2.jpg"], shots: [] };
  it("reads the prompt and the pictures as sent, the avatar last", () => {
    const sent = readClipSent({ prompt: "Image 1 shows…", referenceUrls: ["https://x/p1.jpg", "https://x/p2.jpg", "https://x/a.png"],
      clip: { ...clip, avatar: { kind: "picture", url: "https://x/a.png" } } });
    expect(sent).toEqual({ prompt: "Image 1 shows…", pictures: ["https://x/p1.jpg", "https://x/p2.jpg", "https://x/a.png"], avatarAt: 2 });
  });
  it("marks no avatar when the clip had none", () => {
    expect(readClipSent({ prompt: "p", referenceUrls: ["https://x/p1.jpg"], clip: { ...clip, avatar: null } })?.avatarAt).toBeNull();
  });
  it("reads a clip sent with words alone", () => {
    expect(readClipSent({ prompt: "p", clip: { ...clip, avatar: null } })).toEqual({ prompt: "p", pictures: [], avatarAt: null });
  });
  it("gives null with no prompt kept", () => {
    expect(readClipSent({ clip })).toBeNull();
    expect(readClipSent({ prompt: "  ", clip })).toBeNull();
    expect(readClipSent(null)).toBeNull();
  });
});

describe("toReelClips carries what each clip was sent", () => {
  it("on a ready clip from inputs_used, on a failed one from inputs_snapshot, and null when nothing was kept", () => {
    const v = version(1, { inputs_used: { prompt: "ready words", referenceUrls: ["https://x/p.jpg"], clip: { shape: "9:16", seconds: 12, avatar: null, skipped: [], pictures: [], shots: [] } } });
    const failedRun = run("failed", { inputs_snapshot: { prompt: "failed words", referenceUrls: [], clip: { shape: "9:16", seconds: 8, avatar: null, skipped: [] } } });
    const [ready, old, failed] = toReelClips([v, version(2)], failedRun, NOW);
    expect(ready.sent).toEqual({ prompt: "ready words", pictures: ["https://x/p.jpg"], avatarAt: null });
    expect(old.sent).toBeNull();
    expect(failed.sent?.prompt).toBe("failed words");
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/lib/reels/clip/__tests__/rows.test.ts`
Expected: FAIL, `readClipSent` is not exported.

- [ ] **Step 3: Add `ClipSent` and `ReelClip.sent` in `schema.ts`; implement `readClipSent` in `rows.ts`; set `sent` in both branches of `toReelClips`**

`readClipSent` reads loosely like `readClipRecord` (reuse the file's `isObj` and `strings`): `prompt` must be a string with non-blank content, else null; `pictures` is `strings(inputs.referenceUrls)`; `avatarAt` is `pictures.length - 1` only when `readClipRecord(inputs)?.avatar` is not null and there is at least one picture. In `toReelClips`: `readClipSent(v.inputs_used)` for a version, `readClipSent(run.inputs_snapshot)` for a run.

- [ ] **Step 4: Fix the fixtures**

Run: `npx tsc --noEmit`
Expected: errors only where a test builds a `ReelClip` without `sent`. Add `sent: null` to each. Run again: no errors.

- [ ] **Step 5: Run the reels tests**

Run: `npx vitest run src/lib/reels src/components/template-reels`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "feat(reels): a clip carries the prompt and pictures it was sent (D735)"
```

---

### Task 2: The prompt dialog

**Files:**
- Create: `src/components/template-reels/make/clip-prompt.tsx`
- Test: `src/components/template-reels/make/__tests__/clip-prompt.test.tsx`

**Interfaces:**
- Consumes: `ClipSent`, `ReelClip` (Task 1).
- Produces, both named exports of `clip-prompt.tsx`:
  - `ClipPromptBody({ clip, modelLabel }: { clip: ReelClip & { sent: ClipSent }; modelLabel: string })`: what the dialog shows. No state except the Copy button's "Copied".
  - `ClipPromptButton({ clip, modelLabel, children, className }: { clip: ReelClip; modelLabel: string; children: ReactNode; className?: string })`: renders nothing when `clip.sent` is null or `clip.status === "making"`; else a `Button variant="link" size="sm"` holding `children` that opens a `Dialog` whose title is `Prompt · version ${clip.version}` for a ready clip and `Prompt · the clip that failed` otherwise, with `ClipPromptBody` inside.

**What the body shows, top to bottom (exact copy):**
1. One line of facts: `${modelLabel} · ${clip.shape} · ${clip.seconds} s`, in `text-sm text-muted-foreground`.
2. Only when `sent.pictures.length > 0`: a wrapping row of thumbnails. Each is a link (`<a target="_blank" rel="noreferrer">`, a non-interactive-control element, fine as a plain anchor) around an `<img>` with `alt` `Image ${i + 1}` or, at `avatarAt`, `Image ${i + 1}, the avatar`; under it the caption `Image ${i + 1}` or `Image ${i + 1} · avatar`. Above the row the label `Pictures sent, in this order`.
3. `Label` `The exact prompt sent to make this clip` over a `Textarea` with `readOnly`, `value={sent.prompt}`, and the same classes as `PanelPromptBox`'s (`max-h-64 overflow-y-auto font-sans text-xs`), `rows={12}`.
4. A `Button variant="outline" size="sm"` reading `Copy`, then `Copied` for 2 s, only once `navigator.clipboard.writeText` has resolved (same behaviour as `src/components/shared/copy-row.tsx`; that component is a one-line value row and does not fit a long prompt, so the behaviour is repeated here and not the markup). `Copy` and `Check` icons from Lucide.

- [ ] **Step 1: Write the failing tests** in `clip-prompt.test.tsx` (static markup, like `make-it-row.test.tsx`)

```tsx
const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v2", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 12, videoUrl: "https://x/c.mp4",
  avatar: null, skipped: [], version: 2, createdAt: "2026-12-31T10:00:00.000Z", finish: null,
  sent: { prompt: "@Image 1 shows the product.\n0-4s: She opens the box.", pictures: ["https://x/p1.jpg", "https://x/a.png"], avatarAt: 1 }, ...over,
});
const body = (c: ReelClip) => renderToStaticMarkup(<ClipPromptBody clip={c as ReelClip & { sent: ClipSent }} modelLabel="Seedance 2.5" />);

it("shows the prompt word for word, read-only", () => {
  const html = body(clip());
  expect(html).toContain("The exact prompt sent to make this clip");
  expect(html).toContain("0-4s: She opens the box.");
  expect(html).toMatch(/<textarea[^>]*readonly/i);
});
it("shows the model, shape and length", () => {
  expect(body(clip())).toContain("Seedance 2.5 · 9:16 · 12 s");
});
it("shows the pictures in the order sent, the avatar marked, each a link to the full picture", () => {
  const html = body(clip());
  expect(html.indexOf("https://x/p1.jpg")).toBeLessThan(html.indexOf("https://x/a.png"));
  expect(html).toContain("Image 2 · avatar");
  expect(html).not.toContain("Image 1 · avatar");
  expect(html).toContain('href="https://x/a.png"');
});
it("shows no pictures row for a clip sent with words alone", () => {
  expect(body(clip({ sent: { prompt: "p", pictures: [], avatarAt: null } }))).not.toContain("Pictures sent");
});
it("the button is absent with nothing kept, and while the clip is made", () => {
  const button = (c: ReelClip) => renderToStaticMarkup(<ClipPromptButton clip={c} modelLabel="Seedance 2.5">Prompt</ClipPromptButton>);
  expect(button(clip({ sent: null }))).toBe("");
  expect(button(clip({ status: "making", version: null }))).toBe("");
  expect(button(clip())).toContain("Prompt");
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/template-reels/make/__tests__/clip-prompt.test.tsx`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement `clip-prompt.tsx`**

Read `src/components/ui/dialog.tsx` first and compose it the way an existing dialog in `src/components/` does (Base UI: `render` prop, never `asChild`). The dialog is wide enough for the prompt (`sm:max-w-2xl`), and its content scrolls when taller than the screen. Thumbnails are a fixed small size (`size-20`, `object-cover`, `rounded-lg border`).

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/template-reels/make/__tests__/clip-prompt.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/template-reels/make
git commit -m "feat(reels): the dialog that shows what a clip was sent (D735)"
```

---

### Task 3: The button on the board

**Files:**
- Modify: `src/components/template-reels/make/make-it-row.tsx`
- Modify: `src/components/template-reels/make/clip-player.tsx` (one new optional prop)
- Test: `src/components/template-reels/make/__tests__/make-it-row.test.tsx`

**Interfaces:**
- Consumes: `ClipPromptButton` (Task 2); `m.modelOptions` (`{ value, label }[]`, already in `useMakeIt`).
- Produces: `ClipPlayer` gains `tools?: ReactNode`, rendered centred straight under the version stepper (or under `under` when there is no stepper), only when a video is on screen.

**Where the two buttons go:**
- **The version on screen:** `tools={shown && <ClipPromptButton clip={shown} modelLabel={labelOf(shown.modelId)}>Prompt</ClipPromptButton>}` on `ClipPlayer`. `shown` is already null while a clip is made.
- **The clip that failed:** in the failure paragraph (`!locked && m.lastFailure`), after the sentence, `<ClipPromptButton clip={view.newest} …>See what was sent</ClipPromptButton>`, only when `view.state === "failed"` and `view.newest` is not null. The paragraph becomes a wrapping flex row so the link sits beside the sentence; the sentence keeps `role="alert"`.
- `labelOf(id)` is `m.modelOptions.find((o) => o.value === id)?.label ?? id`, a local const in `MakeItRow`.

- [ ] **Step 1: Write the failing tests** in `make-it-row.test.tsx`, using its own `reel`, `failed` and `render` helpers (add `sent: null` to `failed`'s defaults in Task 1)

```tsx
const sent = { prompt: "0-4s: She opens the box.", pictures: ["https://x/p1.jpg"], avatarAt: null };
const ready = (over: Partial<ReelClip> = {}): ReelClip => ({ ...failed({}), id: "v1", status: "ready", error: null, videoUrl: "https://x/c.mp4", version: 1, sent, ...over });

it("a ready clip has a Prompt button under the video", () => {
  expect(render({ ...reel(), status: "ready", clips: [ready()] })).toContain(">Prompt<");
});
it("a clip with nothing kept has none", () => {
  expect(render({ ...reel(), status: "ready", clips: [ready({ sent: null })] })).not.toContain(">Prompt<");
});
it("a failed clip offers what it was sent beside why it failed, and the version on screen keeps its own", () => {
  const html = render({ ...reel(), status: "ready", clips: [ready(), failed({ sent })] });
  expect(html).toContain("See what was sent");
  expect(html).toContain(">Prompt<");
});
it("a clip being made has neither", () => {
  const html = render({ ...reel(), status: "ready", clips: [ready(), failed({ status: "making", error: null, sent })] });
  expect(html).not.toContain(">Prompt<");
  expect(html).not.toContain("See what was sent");
});
```

If `reel()` in `src/lib/reels/__tests__/fixtures.ts` takes overrides differently, follow how the file's existing tests build a reel with clips; the assertions stand.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/template-reels/make/__tests__/make-it-row.test.tsx`
Expected: the four new tests FAIL; the rest pass.

- [ ] **Step 3: Add `tools` to `ClipPlayer` and place the two buttons in `MakeItRow`**

- [ ] **Step 4: Run everything that could be touched**

Run: `npx vitest run src/lib/reels src/components/template-reels && npx tsc --noEmit && npx eslint src/components/template-reels src/lib/reels`
Expected: all pass, no type or lint errors.

- [ ] **Step 5: Look at it**

Run the app against staging data, open a board with a finished clip (the reel in the spec: client `https-propalyst-com-2`, batch `c7a0969d-1187-4c14-a441-cce6596ba351`), press Prompt, step to another version and press it again, and check the Network tab shows no request on opening the dialog. If the app can't be run here, say so plainly in the hand-off: this step is then Cyril's on staging.

- [ ] **Step 6: Commit**

```bash
git add src/components/template-reels
git commit -m "feat(reels): Prompt under a reel's clip, and beside a clip that failed (D735)"
```

---

## After the tasks

- Add a line for the dialog to `docs/superpowers/specs/2026-12-16-template-reels-handoff.md` under the clip section (where `src/lib/reels/clip/` is listed), in the same commit as Task 3 or its own.
- If the reel workflow page (`C:\tmp\reel-flow\gen.mjs`) lists what a person can see about a clip, regenerate it.
- No migration, no Trigger deploy.
