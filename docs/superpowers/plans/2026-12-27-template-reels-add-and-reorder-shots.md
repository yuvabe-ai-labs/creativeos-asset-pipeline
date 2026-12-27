# Template reels: add, remove and reorder shots — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a ready board a person can add a shot from a note, remove a shot, move a shot one place earlier or later, and press "Rewrite the lines to fit".

**Architecture:** A reel's shots stay rows of `template_reel_shots`. One new SQL function sets a reel's shots to a given list of ids in order (and deletes the ones not named), so reorder and remove are each one atomic write; add is an insert at the end followed by that function. Two new writers (one model call each, same model as the script) write a new shot and rewrite the lines; they reuse the script's input. Four routes, one service function and one query hook each, then the board's controls.

**Tech Stack:** Next.js route handlers (`withClient`, `withTryCatch`, `apiOk`, `apiError`), Supabase (service role, `rpc`), zod, `generateStructured` (Gemini), TanStack Query v5, shadcn/Base UI controls, vitest.

**Spec:** `docs/superpowers/specs/2026-12-27-template-reels-add-and-reorder-shots-design.md`

## Global Constraints

- Work only in this worktree, branch `feat/template-reels`. Start shell commands with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"` (a lower-case `c:` cwd breaks vitest).
- Never run SQL, connect to a database or apply a migration. Never edit migrations 0127 or 0128. Load the `database-schema` skill before Task 1.
- Never commit `.env.example` or `.env.local`. Add files by path; never `git commit -a`. Never push.
- Read `node_modules/next/dist/docs/` for route handlers before writing one (AGENTS.md).
- Routes: `apiError` / `apiOk`, `withClient`, `withTryCatch`. Controls: shadcn primitives from `src/components/ui/*` only; `GatedButton` for a permissioned action. One component per file, named export. Lucide icons, 1.5 stroke.
- A screen file never imports a server-only module.
- Data: service → query file → consumer. Keys only through `reelKeys`.
- Screen words: "shot", "board", "reel", "clip", "avatar". Never "job", "batch", "generation". No confirm step. Nothing blocks except a real limit.
- Add, remove, reorder and rewrite are allowed only when the reel's status is `ready` and no clip is being made.
- A new shot is charged as one sketch (`sketchPrice(reel.pictureCount)`), checked against the credits left before anything is written. Rewrite, reorder and remove charge nothing. A removed shot's sketch is not refunded.
- A reel keeps at least one shot.
- Adding, removing or moving a shot changes no other shot's words or seconds.
- The rewrite changes only `line`, `speaker` and `begins`. Never `seconds`, `happens`, `framing`, `movement`, `camera`, `light`, `product`, `sound`, `label`, `job`, or a sketch.
- Model calls pass `recordFor: { orgId, clientId, userId }`.
- ADR: one entry, **D721**, appended after D720 in `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7. Next migration is **0129**.

## Review Focus

1. A stale order (the browser's list misses a shot added since, or names a removed one) must be refused, never silently delete the unnamed shot. → Task 4 test "refuses an order that does not name every shot once".
2. Removing the reel's only shot is refused, in SQL as well as in the route. → Tasks 1 and 4.
3. The rewrite on a reel with music or nobody on screen must leave every `line` and `speaker` empty. → Task 3 test.
4. The model returning the wrong number of entries for the rewrite changes nothing and fails with the plain message. → Task 3 and Task 4 tests.
5. A new shot whose task cannot be started still exists on the board with no sketch and a working "Draw" button; the person is told. → Task 4 test.

---

### Task 1: The order function, the database layer, the ADR

**Files:**
- Create: `supabase/migrations/0129_reel_shot_order.sql`
- Create: `src/lib/reels/migration-0129.test.ts`
- Modify: `src/lib/db/reels.ts`, `src/lib/db/__tests__/reels.test.ts`
- Modify: `src/lib/reels/constants.ts`, `src/lib/reels/rules.ts`, `src/lib/reels/__tests__/rules.test.ts`
- Modify: `docs/database-schema.md` (bump "up to 0129"; a row in the Functions table), `docs/auth-production-migration.md` (a "Migration 0129" section in the style of 0128's), the roadmap §7 (D721), `docs/superpowers/specs/2026-12-16-template-reels-handoff.md` (a note for D721; "Next ADR **D722**", next migration 0130)

**Interfaces — Produces:**
- SQL: `set_template_reel_shots(p_reel_id uuid, p_ids uuid[]) returns void`
- `src/lib/db/reels.ts`:
  - `setReelShots(reelId: string, ids: string[]): Promise<void>` (the rpc; throws on error)
  - `insertReelShot(args: { orgId: string; reelId: string; at: number; text: ShotText; ids: string[] }): Promise<string>` — inserts the row at position `ids.length` with `details: text`, then calls `setReelShots` with the new id spliced into `ids` at `at`; returns the new id. If the second write throws, the shot stays last and the error is rethrown.
  - `saveShotsChanges(clientId: string, reelId: string, list: Array<{ shotId: string; changes: Partial<ShotText> }>): Promise<"saved" | "busy" | "missing">` — one read of the reel, one read of its shots, then the updates together; refused exactly as `saveShotChanges` is. An empty list is `"saved"` with no write.
- `src/lib/reels/rules.ts`: `canEditShots(reel: { status: ReelStatus; clips: readonly { status: ClipStatus }[] }): boolean` — `status === "ready"` and no clip `making`.
- `src/lib/reels/constants.ts`:
  - `BOARD_NOT_READY = "Wait until this board is ready."`
  - `SHOT_LAST = "A reel keeps at least one shot."`
  - `SHOTS_CHANGED = "The shots have changed. Look again."`
  - `SHOT_ADD_FAILED = "Could not add this shot. Try again."`
  - `FLOW_FAILED = "Could not rewrite the lines. Try again."`
  - `ADDED_SHOT_SECONDS = { min: 1, max: 5, fallback: 2 } as const`

- [ ] **Step 1: Write the migration test** (`migration-0129.test.ts`, in the style of `migration-0127.test.ts`):

```ts
expect(SQL).toContain("create or replace function set_template_reel_shots(p_reel_id uuid, p_ids uuid[]) returns void");
expect(SQL).toContain("for update");
expect(SQL).toContain("raise exception 'the order must name shots of this reel, each once, and at least one'");
expect(SQL).toContain("delete from template_reel_shots");
expect(SQL).toContain("revoke execute on function set_template_reel_shots(uuid, uuid[]) from public, anon, authenticated");
expect(SQL).toContain("grant execute on function set_template_reel_shots(uuid, uuid[]) to service_role");
expect(SQL).not.toMatch(/create table|alter table/i);
expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
```

- [ ] **Step 2: Run it** — `npx vitest run src/lib/reels/migration-0129.test.ts`. Expected: FAIL (file missing).

- [ ] **Step 3: Write the migration.** No table or column changes. The function, `language plpgsql`, in one transaction:
  1. `perform 1 from template_reel_shots where reel_id = p_reel_id for update;`
  2. Raise the exception above when `p_ids` is empty, has a duplicate, or names an id that is not a shot of this reel.
  3. `delete from template_reel_shots where reel_id = p_reel_id and id <> all(p_ids);`
  4. `update template_reel_shots set position = -1 - position where reel_id = p_reel_id;` (the `unique (reel_id, position)` check runs per row, so positions leave the way first)
  5. `update template_reel_shots s set position = (o.ord - 1)::int from unnest(p_ids) with ordinality as o(id, ord) where s.reel_id = p_reel_id and s.id = o.id;`

  Then the revoke, the grant, and `notify pgrst, 'reload schema';` as the last line. A header comment says what it is for and that it deletes shots not named.

- [ ] **Step 4: Run the migration test.** Expected: PASS.

- [ ] **Step 5: Write failing tests** in `src/lib/db/__tests__/reels.test.ts` (use that file's existing Supabase mock) and `rules.test.ts`:
  - `setReelShots` calls `rpc("set_template_reel_shots", { p_reel_id, p_ids })` and throws the rpc's error.
  - `insertReelShot` with `ids: [a, b]`, `at: 1` inserts `{ org_id, reel_id, position: 2, details: text }` and then orders `[a, <new>, b]`.
  - `saveShotsChanges`: `"missing"` for another brand's reel; `"busy"` while the reel is `writing`; lays each change over the stored words of its own shot; `[]` writes nothing.
  - `canEditShots`: true for `ready` with no clip or a ready clip; false for `writing`, `drawing`, `failed`, and for `ready` with a clip `making`.

- [ ] **Step 6: Run them.** Expected: FAIL (not defined).

- [ ] **Step 7: Implement** the three db functions, `canEditShots` and the constants.

- [ ] **Step 8: Run** `npx vitest run src/lib/db/__tests__/reels.test.ts src/lib/reels src/lib/db/schema-map.test.ts`. Expected: PASS.

- [ ] **Step 9: Write the docs.** D721 in the ADR log's own form (Decision / Why / Rejected / Refines → spec): a board's shots can be added from a note, removed and moved; the rewrite to flow is a button, not automatic (Cyril, 2026-12-27); a new shot brings its own seconds and no other shot changes; removing is one press with no refund; reorder is arrows, as the models page does it. Rejected: automatic rewrite after every change (it replaces hand-edited lines); a shot started empty or copied from its neighbour; sharing the seconds out again. Refines D701, D703, D718.

- [ ] **Step 10: Commit** (the files above, by path): `feat(reels): one write sets a reel's shots and their order (0129, D721)`.

---

### Task 2: The writer of a new shot

**Files:**
- Modify: `src/prompts/reel-script.ts` (export two helpers; its own output must not change)
- Create: `src/prompts/reel-shot-add.ts`, `src/prompts/__tests__/reel-shot-add.test.ts`
- Create: `src/lib/reels/board/add.ts`, `src/lib/reels/board/__tests__/add.test.ts`

**Interfaces — Produces:**
- `src/prompts/reel-script.ts`:
  - `reelLines(reel: Reel): string[]` — the lines `buildScriptUser` opens with, from `The reel:` to the story lines.
  - `productLines(input: Pick<ScriptInput, "reel" | "maySay" | "rules" | "details">): string[]` — from `The product:` to the last rule.
  - `buildScriptUser` is rebuilt from them; `reel-script.test.ts` must pass unchanged.
- `src/prompts/reel-shot-add.ts`: `REEL_SHOT_ADD_SYSTEM`, `rawShotAddSchema`, `type RawShotAdd`, `buildAddUser(input: ScriptInput & { at: number; note: string }): string`, `reelShotAddPrompt = { id: "reel-shot-add", version: "1.0.0", model: REEL_WRITE_MODEL }`.
- `src/lib/reels/board/add.ts`:
  - `type AddedShot = { text: ShotText } | { refused: string }`
  - `cleanAdded(raw: RawShotAdd, reel: Pick<Reel, "sound" | "onScreen">, note: string): AddedShot`
  - `writeShot(input: ScriptInput, at: number, note: string, deps?: { generate?: typeof generateStructured; recordFor?: RecordFor }): Promise<AddedShot>`

`rawShotAddSchema`: `{ refused: string, label: z.enum(BEAT_LABELS), seconds: number, happens, framing, movement, product, begins, camera, light, sound, line, speaker: string }`.

`REEL_SHOT_ADD_SYSTEM` (exact text):

```
You write one new shot for a short product reel that already has its shots, following a note from the person making it. The note says what the new shot is for.

- Write the shot the way the reel's other shots are written: plain, concrete, what the camera sees. One or two short sentences a word. Match their camera, light and place unless the note asks otherwise.
- It is one shot with one action. It sits between the shot before it and the shot after it: begins says how it picks up from the shot before.
- label: the kind of beat it is.
- seconds: how long it runs, a whole number from 1 to 5.
- The product is the real one described. Never invent an ingredient, a result or a claim.
- line is what is said in this shot, in the reel's own voice. A voice says about ${WORDS_PER_SECOND} words a second: a 1-second shot holds at most ${wordsThatFit(1)} words, a 2-second shot ${wordsThatFit(2)}, a 3-second shot ${wordsThatFit(3)}. It claims only what a "may say" line says. Leave it empty when the shot is better silent, when the reel's sound is music, or when nobody is on screen. speaker is who says it; empty when line is.
- Follow every rule listed.
- refused: leave it empty when you wrote the shot. When the note can't be followed (it breaks a rule, or asks for a claim the product may not make), say why in one short plain sentence, addressed to the person, and leave the rest empty.
```

`buildAddUser`: `reelLines(reel)`, a blank line, `Its ${n} shots, in order:` with one line per shot — `${i + 1}. ${label} (${seconds} s) — what happens: … | framing: … | movement: … | camera: … | light: … | product: … | line: …` — then `The new shot goes ${at === 0 ? "first, before shot 1" : at === n ? `last, after shot ${n}` : `between shot ${at} and shot ${at + 1}`}.`, `The note:`, the note, a blank line, `productLines(input)`.

- [ ] **Step 1: Write failing tests.**
  - `reel-shot-add.test.ts`: `buildAddUser` says `between shot 2 and shot 3` for `at: 2` of 5, `first, before shot 1` for 0, `last, after shot 5` for 5; contains the note, every shot's `line`, the may-say lines and the rules; the system text contains `about 2.5 words a second`.
  - `add.test.ts`, `cleanAdded`:
    - a refusal (`refused: "That would claim a cure."`) → `{ refused: "That would claim a cure." }`; `"none"`, `""`, `"N/A."` are not refusals (same set as `change.ts`; export `NOT_REFUSED` from `change.ts` and import it).
    - `job` is the note; every word trimmed and cut to `SHOT_TEXT_MAX`.
    - seconds: `2.6 → 3`, `0 → 1`, `9 → 5`, `NaN → 2`.
    - music reel or `onScreen: "none"` → `line: ""`, `speaker: ""` whatever the model wrote; an empty line empties the speaker.
    - an empty `happens` → `{ refused: NOTE_NOT_FOLLOWED }`.
  - `writeShot` calls `generate` once with `reelShotAddPrompt.model`, the system, the schema and `recordFor`.

- [ ] **Step 2: Run** `npx vitest run src/prompts/__tests__/reel-shot-add.test.ts src/lib/reels/board/__tests__/add.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `add.ts` starts with `import "server-only"`; the prompt file is pure.
- [ ] **Step 4: Run** those two files and `src/prompts/__tests__/reel-script.test.ts src/lib/reels/board/__tests__/change.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(reels): a new shot is written from a note`.

---

### Task 3: The rewrite to flow

**Files:**
- Create: `src/prompts/reel-flow.ts`, `src/prompts/__tests__/reel-flow.test.ts`
- Create: `src/lib/reels/board/flow.ts`, `src/lib/reels/board/__tests__/flow.test.ts`

**Interfaces — Consumes:** `reelLines`, `productLines` (Task 2).

**Produces:**
- `src/prompts/reel-flow.ts`: `REEL_FLOW_SYSTEM`, `rawFlowSchema = z.object({ shots: z.array(z.object({ begins: z.string(), line: z.string(), speaker: z.string() })) })`, `type RawFlow`, `buildFlowUser(input: ScriptInput): string`, `reelFlowPrompt = { id: "reel-flow", version: "1.0.0", model: REEL_WRITE_MODEL }`.
- `src/lib/reels/board/flow.ts`:
  - `type FlowChange = { shotId: string; changes: Partial<Pick<ShotText, "begins" | "line" | "speaker">> }`
  - `cleanFlow(raw: RawFlow, reel: Reel): FlowChange[]` — only shots with a real change; throws when the entries are not one per shot.
  - `flowReel(input: ScriptInput, deps?): Promise<FlowChange[]>`

`REEL_FLOW_SYSTEM` (exact text):

```
The shots of a short product reel have been put in a new order, or one was added or taken out. You rewrite only what joins them, so the reel reads as one story again. You return one entry per shot, in the order given.

- begins: how the shot picks up from the shot before it. Keep it when it still fits.
- line: what is said in the shot. The lines together tell the reel's story in order, in the person's own voice: one voice-over that runs across the shots, never a list of separate facts about the product. Keep a line that still fits where it now sits; rewrite one that no longer does.
- A voice says about ${WORDS_PER_SECOND} words a second. Each shot's seconds are given and never change: count the words of every line against them. Leave a short shot silent, or let one sentence run over neighbouring shots, a few words in each. Say less, never faster.
- A line claims only what a "may say" line says. When the reel's sound is music, or nobody is on screen, every line stays empty.
- speaker: who says the line; empty when the line is.
- Never change what happens in a shot, its framing, movement, camera, light or product. They are given so you know what is on screen.
- Follow every rule listed.
```

`buildFlowUser`: `reelLines(reel)`, blank, `Its ${n} shots, in their order now:`, per shot `${i + 1}. ${seconds} s (at most ${wordsThatFit(seconds)} words) — what happens: … | begins: … | line: … | speaker: …`, blank, `productLines(input)`.

- [ ] **Step 1: Write failing tests.**
  - `buildFlowUser` lists the shots sorted by position, each with its seconds and `at most N words`, its current `begins` and `line`.
  - `cleanFlow`: returns only the shots whose `begins`, `line` or `speaker` really changed, with only the changed words; an empty `begins` keeps the old one; an emptied line empties its speaker; on a music reel and on `onScreen: "none"` no `line` or `speaker` change is ever returned; values trimmed and cut to `SHOT_TEXT_MAX`; `raw.shots.length !== reel.shots.length` throws.
  - `flowReel` calls `generate` once with `reelFlowPrompt.model` and `recordFor`.
- [ ] **Step 2: Run** the two files. Expected: FAIL.
- [ ] **Step 3: Implement.** `flow.ts` starts with `import "server-only"`.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(reels): the lines are rewritten to fit the shots' order`.

---

### Task 4: The routes

**Files:**
- Create: `src/app/api/clients/[id]/reels/[reelId]/shots/route.ts` + `route.test.ts` (POST add, PUT order)
- Modify: `src/app/api/clients/[id]/reels/[reelId]/shots/[shotId]/route.ts` + `route.test.ts` (add DELETE)
- Create: `src/app/api/clients/[id]/reels/[reelId]/flow/route.ts` + `route.test.ts`

**Interfaces — Consumes:** Task 1's db functions, `canEditShots` and constants; `writeShot` (Task 2); `flowReel` (Task 3); existing `getReelForRun`, `availableCredits`, `sketchPrice`, `scriptInput`, `startDraw`, `ReelBusyError`, `creditLimitError`, `NO_PRICE_MESSAGE`.

**Produces (each route reads the reel once with `getReelForRun`, answers 404 when it is not this client's, and 409 `BOARD_NOT_READY` when `!canEditShots(reel)`):**

| Route | Permission | Body | Answers |
|---|---|---|---|
| `POST …/shots` | `generate` | `{ at: int ≥ 0, note: string 1..NOTE_MAX, trimmed }` | 202 `{ ok: true, shotId }` |
| `PUT …/shots` | `edit` | `{ order: uuid[] min 1 }` | 200 `{ ok: true }` |
| `DELETE …/shots/:shotId` | `edit` | none | 200 `{ ok: true }` |
| `POST …/flow` | `generate` | none | 200 `{ ok: true, changed: Record<string, ShotTextKey[]> }` |

- **POST add**, in this order: the reel and `availableCredits(orgId)` together; `at > reel.shots.length` → 400; price null → 502 `NO_PRICE_MESSAGE`; price over what is left → 402 `creditLimitError("short").message`; `scriptInput(reel)` null → 502 `SHOT_ADD_FAILED`; `writeShot`; a refusal → 422 with its sentence and nothing written; `insertReelShot` with the reel's ids in position order; `startDraw({ shotIds: [shotId] })`. When `startDraw` throws (busy or not started) the shot is kept and the answer is still 202 with `shotId` (the board shows it with a "Draw" button). Wrapper message: `SHOT_ADD_FAILED`.
- **PUT order:** `order` must hold exactly the reel's shot ids, each once; otherwise 409 `SHOTS_CHANGED` and nothing is written. The same order as now → 200 with no write. Else `setReelShots`.
- **DELETE:** unknown shot → 404; the reel's only shot → 409 `SHOT_LAST`; else `setReelShots(reelId, the other ids in order)`.
- **POST flow:** `scriptInput` null → 502 `FLOW_FAILED`; `flowReel` throwing → 502 `FLOW_FAILED`; `saveShotsChanges` `"busy"` → 409 `REEL_BUSY`, `"missing"` → 404; `changed` maps each changed shot's id to the keys that changed (`{}` when nothing did).

- [ ] **Step 1: Write failing route tests**, mocked like `shots/[shotId]/route.test.ts`. One test per line above, plus:
  - add: a member without `generate` → 403; `note: ""` or `at: -1` → 400; a refusal writes and draws nothing; the happy path calls `insertReelShot` with `at`, the written text and the ids in order, then `startDraw` with `[shotId]`; **`startDraw` throwing still answers 202 with the shot's id**.
  - order: **"refuses an order that does not name every shot once"** — a missing id, an extra id, a duplicate each → 409 and `setReelShots` not called; a reel with a clip being made → 409.
  - delete: the only shot → 409 `SHOT_LAST`, `setReelShots` not called; removing the middle of three calls `setReelShots` with the other two in order.
  - flow: **the writer throwing → 502 and `saveShotsChanges` not called**; no changes → `{ ok: true, changed: {} }` and no write.
- [ ] **Step 2: Run** `npx vitest run "src/app/api/clients/[id]/reels/[reelId]"`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the handlers. Each file's header comment states the route, its body and its answers, as the neighbouring routes do.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(reels): routes to add, remove and reorder a board's shots and rewrite its lines`.

---

### Task 5: Service and query hooks

**Files:**
- Modify: `src/services/reels.service.ts`
- Modify: `src/hooks/queries/reels.ts`, `src/hooks/queries/reels.test.ts`

**Produces:**
- `reelsService.addShot(clientId, reelId, body: { at: number; note: string }): Promise<{ ok: true; shotId: string }>` (fallback message `"Could not add this shot. Try again."`)
- `reelsService.orderShots(clientId, reelId, order: string[]): Promise<{ ok: true }>` (`"Could not move this shot. Try again."`)
- `reelsService.removeShot(clientId, reelId, shotId): Promise<{ ok: true }>` (`"Could not remove this shot. Try again."`)
- `reelsService.flow(clientId, reelId): Promise<{ ok: true; changed: Record<string, ShotTextKey[]> }>` (`"Could not rewrite the lines. Try again."`)
- `src/hooks/queries/reels.ts`:
  - `withShotOrder(reels: Reel[], reelId: string, order: string[]): Reel[]` — that reel's shots in `order`, each `position` its index, and any shot not named dropped. `order` must name shots of the reel, each once, at least one; otherwise, or when nothing would change, the same array back.
  - `useAddShot(clientId, batchId)` — variables `{ reelId, at, note }`; invalidates the batch on settle.
  - `useOrderShots(clientId, batchId)` — variables `{ reelId, order }`; optimistic through `withShotOrder` (cancel, set, put back on error, as `useSaveShotText` does); invalidates the batch on settle.
  - `useRemoveShot(clientId, batchId)` — variables `{ reelId, shotId }`; on success sets the cache through `withShotOrder` with the remaining ids, then invalidates.
  - `useFlowReel(clientId, batchId)` — variable `reelId`; invalidates the batch on settle.

- [ ] **Step 1: Write failing tests** for `withShotOrder`: reorders and renumbers positions from 0; given the ids without one shot, drops that shot and renumbers; the same array (`toBe`) for an unchanged order, an empty order, a duplicate id, an id that is not the reel's, and an unknown reel.
- [ ] **Step 2: Run** `npx vitest run src/hooks/queries/reels.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the service functions and hooks.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(reels): query hooks for a board's shots`.

---

### Task 6: The board's controls

**Files:**
- Create: `src/components/template-reels/board/add-shot.tsx` (+ test)
- Create: `src/components/template-reels/board/shot-tools.tsx` (+ test)
- Create: `src/components/template-reels/board/use-shot-edits.ts`
- Modify: `reel-board.tsx`, `reel-board-header.tsx`, `shot-row.tsx`, `shot-text.tsx`, and `__tests__/reel-board.test.tsx`, `__tests__/shot-row.test.tsx`

**Interfaces — Consumes:** Task 5's hooks; `canEditShots`; `moveInOrder` from `@/lib/admin/model-page` (import it, do not copy it); `refusalMessage` from `../refusal-message`.

**Produces:**
- `useShotEdits(reel: Reel, clientId: string, batchId: string)` → `{ can: boolean; adding: boolean; rewriting: boolean; add(at: number, note: string, done: () => void): void; move(shotId: string, delta: -1 | 1): void; remove(shotId: string): void; rewrite(): void; rewritten: Record<string, ShotTextKey[]> }`. `can` is `canEditShots(reel)` and nothing of its own is pending. Every failure is a `toast.error(refusalMessage(e))`. `move` does nothing while a move is saving. `rewrite` success with no change toasts `"The lines already fit."`; `remove` success toasts `"Shot removed"`.
- `AddShot({ at, perSketch, mayGenerate, disabled, adding, onAdd })` — a dashed primary chip (`border border-dashed border-primary/40 hover:bg-primary/5`, a `Plus` icon, text "Add a shot") that opens a `Popover` holding a `Textarea` (label "What is this shot for?", `maxLength={NOTE_MAX}`) and a `GatedButton` "Add shot · N credits" (the same cost layout as Redraw: `AvatarCreditCost`), disabled while the note is empty, the price is unknown or `adding`. While adding the button reads "Writing the shot…". The popover closes when `onAdd`'s `done` is called; a refused note stays in the box.
- `ShotTools({ number, first, last, onlyShot, disabled, onMove, onRemove })` — three `Button variant="ghost" size="icon-xs"`: `ArrowUp` "Move shot N earlier" (disabled when `first`), `ArrowDown` "Move shot N later" (disabled when `last`), `Trash2` "Remove shot N" (disabled when `onlyShot`). In the row of sketches (details hidden) the arrows are `ArrowLeft` / `ArrowRight`: take a prop `across?: boolean`.

**Placement:**
- Details shown: an `AddShot` row before the first shot, between every two shots and after the last (inside the `<ol>`, as `<li>`s with no divider of their own); `ShotTools` at the right end of each shot's heading line ("Shot 2 · STORY · 3 s").
- Details hidden: the same `AddShot` chip once, after the last sketch (adds at the end); `ShotTools across` under each sketch.
- Header: a `GatedButton allowed={mayGenerate} variant="outline" size="sm"` "Rewrite the lines to fit" before "Redraw board", disabled when `!can`; it reads "Rewriting the lines…" while pending. Shown only when `reel.status === "ready"`.
- While rewriting, the "How it begins", "Spoken line" and "Who says it" fields of every shot carry `animate-shimmer` and are read-only. After it, the rewritten words are marked as a note's changes are, with the label "Rewritten to fit": `ShotText` gains `changedLabel?: string` (default `"Changed by your note"`), `ShotRow` gains `rewritten?: readonly ShotTextKey[]` and `rewriting?: boolean`. The marks clear on the next rewrite, add, move or remove.
- A shot's heading shows its number from its place in the list; nothing else about a shot's look changes, added or not.
- `reel-board.tsx` must stay under about 200 lines: the shot list with its add chips moves to the new hook plus, if needed, a `shot-list.tsx` component in the same folder.

- [ ] **Step 1: Write failing tests** (Testing Library, as the folder's existing tests):
  - `add-shot.test.tsx`: the chip opens the box; "Add shot" is disabled with an empty note; pressing it calls `onAdd(at, "the note", done)`; without `generate` the button is gated.
  - `shot-tools.test.tsx`: "earlier" disabled on the first, "later" on the last, "Remove" on the only shot; presses call `onMove(-1)`, `onMove(1)`, `onRemove()` once each, with no confirm.
  - `shot-row.test.tsx`: `rewritten={["line"]}` shows "Rewritten to fit" on the Spoken line; `rewriting` makes that field read-only.
  - `reel-board.test.tsx`: a ready reel shows "Rewrite the lines to fit", an add chip between shots and tools on each shot; a reel whose clip is being made shows them disabled; a `drawing` reel shows no rewrite button; pressing "Move shot 2 earlier" calls the order mutation with shot 2's id first.
- [ ] **Step 2: Run** `npx vitest run src/components/template-reels`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(reels): add, remove and move a shot on the board; rewrite the lines to fit`.

---

### Task 7: Whole-change checks

- [ ] **Step 1:** `npx tsc --noEmit`. Expected: 0 errors.
- [ ] **Step 2:** `npx eslint` on every file this plan created or changed. Expected: clean.
- [ ] **Step 3:** `npx vitest run src/prompts src/lib/reels src/lib/db src/hooks/queries src/components/template-reels "src/app/api/clients/[id]/reels"`. Expected: all pass (a 5 s timeout on a cold cache is a known flake: run again before investigating).
- [ ] **Step 4:** Grep the new screen files for an import of anything that starts with `import "server-only"` (`src/lib/db/*`, `src/lib/reels/board/*`). Expected: none. `npm run build` is not run here: Cyril's dev server uses the folder.
- [ ] **Step 5:** Report what was and was not verified. Not verified by this plan: the two new prompts against the model, anything in a browser, and migration 0129, which Cyril applies before the feature works on staging.
