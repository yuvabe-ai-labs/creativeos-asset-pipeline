# Grounded history and Clear chat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (A) The canvas copilot reads each of its earlier replies alongside whether that turn sent anything. (B) A **Clear chat** action marks a canvas's thread as cleared, so it is never shown or read again but is kept for evals.

**Architecture:**
- **A** is a pure change to how `runCanvasTurn` turns stored messages into model messages.
- **B** adds a nullable `cleared_at` column (migration 0091). Every canvas-thread read skips cleared rows, and a lock-checked route sets `cleared_at`. A TanStack mutation empties the cached thread and re-reads it, and a header button with an alert dialog calls the mutation.

**Tech Stack:** Next.js route handlers (`withCanvas`, `withTryCatch`, `apiOk`/`apiError`), Supabase service client, TanStack Query v5, Base UI shadcn (`AlertDialog`, `Button`, `Tooltip`), Lucide, vitest (node env, `renderToStaticMarkup`).

**Spec:** [docs/superpowers/specs/2026-12-01-canvas-copilot-clear-history-design.md](../specs/2026-12-01-canvas-copilot-clear-history-design.md)

## Global Constraints

- **The grounding line, verbatim:** `(No change was sent to the canvas in this turn.)`. It goes after an assistant reply that has words, no card, isn't the opening, and isn't followed **at once** by an assistant message with a `canvas` card.
- **Clear copy, verbatim:** label "Clear chat". Title "Clear this canvas's copilot chat?". Description "It's cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay." Buttons "Cancel" and "Clear chat" (destructive).
- **Clearing never deletes a row.** It sets `cleared_at = now()` on rows with `thread = 'canvas'`, `canvas_id = <canvas>` and `cleared_at is null`. It doesn't touch traces, nodes or edges.
- **Every canvas-thread read and write in `src/lib/db/canvas-copilot-messages.ts` filters `cleared_at is null`.** Onboarding-thread code is unchanged, since nothing ever clears that thread.
- **Lock:** `lockRefusal(await getCanvasLockHolder(canvasId), sessionId)` gives a 409. Permission is `need: "generate"`.
- **Disabled** while `turn.busy`, while store `playbookRun !== null`, while `useAnyFocusViewOpen()` is true, and while the clear is pending. **Shown** only when `canAsk`.
- No new realtime channel, no polling. Only shadcn primitives, Lucide at 1.5 stroke.
- Never apply the migration or run SQL; Cyril applies 0091. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit vitest-rewritten ai-models snapshots.

## Review Focus

1. **Shipping code before migration 0091 is applied:** every read would fail on the unknown column `cleared_at`. The apply section says to apply 0091 first (Task 2).
2. **A failed clear must never read as cleared** (performance rule 13). The helper throws, and the mutation re-reads (Tasks 3 and 5).
3. **The fresh opening after a clear:** the opening unique index must ignore cleared rows, or the next turn's insert hits a unique violation and is silently dropped (Task 2 test).
4. **A late `applied` or `undo` call for a card that has since been cleared** must find nothing (404), not write to a hidden row (Task 3 test).
5. **A reply with its card just outside the 12-message window:** the card always comes *after* its reply, so it's in the window whenever the reply is. The lookahead must use the full history (Task 1 test).

---

### Task 1: Grounded history (A, D579)

**Files:**
- Modify: `src/lib/canvas-copilot/turn.ts` (the `storedWords` mapping)
- Test: `src/lib/canvas-copilot/__tests__/turn.test.ts`

**Interfaces:**
- Produces: `export const NOTHING_SENT = "(No change was sent to the canvas in this turn.)"` and `export function modelHistory(history: ThreadMessage[], window: number): AgentMessage[]`. `modelHistory` takes the last `window` messages, maps each with `storedWords`, appends `\n${NOTHING_SENT}` per the rule above (looking ahead in the **full** `history`), and drops empty messages. `runCanvasTurn` uses it.

- [ ] **Step 1: Write the failing tests** (using `turn.test.ts`'s `msg`/card helpers):

```ts
it("tells the model a reply sent nothing when no change card follows it", () => {
  const h = [user("rewrite shot 1"), reply("I've sent Shot 1's action."), user("shorter")];
  expect(modelHistory(h, 12).map((m) => m.content)).toEqual(["rewrite shot 1", `I've sent Shot 1's action.\n${NOTHING_SENT}`, "shorter"]);
});
it("leaves a reply its change card follows, the opening, and a guided note alone", () => {
  const h = [opening("Hi"), user("rewrite shot 1"), reply("Sent."), canvasCard(), guidedNoteMsg()];
  expect(modelHistory(h, 12).map((m) => m.content).join("|")).not.toContain(NOTHING_SENT);
});
it("looks ahead past the window's edge", () => {
  const h = [user("a"), reply("Sent."), canvasCard()];
  expect(modelHistory(h, 2)[0].content).toBe("Sent.");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/canvas-copilot/__tests__/turn.test.ts`. Expect a FAIL: `modelHistory` is not exported.
- [ ] **Step 3: Implement** `modelHistory` and use it in `runCanvasTurn` in place of the inline `slice().map().filter()`.
- [ ] **Step 4: Run** the same command. Expect a PASS, with the existing window and card-line tests still green.
- [ ] **Step 5: Commit** `fix(canvas-copilot): the copilot reads its replies next to what was sent (D579)`.

### Task 2: Migration 0091 and its docs

**Files:**
- Create: `supabase/migrations/0091_canvas_copilot_cleared.sql`
- Create: `src/lib/canvas-copilot/migration-0091.test.ts` (in the shape of `src/lib/permissions/migration-0065.test.ts`)
- Modify: `docs/database-schema.md` ("up to **0091**", plus the `client_copilot_messages` entry), `docs/auth-production-migration.md` (a "Migration 0091" section after 0090: apply before the code, verify queries, safe to re-run)

**Interfaces:**
- Produces: the column `client_copilot_messages.cleared_at timestamptz null`. The unique index `client_copilot_messages_opening_idx` is recreated `where is_opening and cleared_at is null`.

- [ ] **Step 1: Write the failing test.** It asserts the SQL contains `add column if not exists cleared_at timestamptz`, `drop index if exists client_copilot_messages_opening_idx`, a `create unique index` on the same key as 0090 (`(client_id, thread, coalesce(canvas_id, '00000000-0000-0000-0000-000000000000'::uuid))`) with `where is_opening and cleared_at is null`, and `notify pgrst, 'reload schema';`.
- [ ] **Step 2: Run** `npx vitest run src/lib/canvas-copilot/migration-0091.test.ts`. Expect a FAIL: there is no file.
- [ ] **Step 3: Write the migration** (idempotent, with a header comment naming D580 and saying Cyril applies it), and update both docs.
- [ ] **Step 4: Run** the migration test and `npx vitest run src/lib/db/schema-map.test.ts`. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): migration 0091 marks cleared canvas messages (D580)`.

### Task 3: The thread's DB reads skip cleared rows, and a clear helper

**Files:**
- Modify: `src/lib/db/canvas-copilot-messages.ts`
- Test: `src/lib/db/__tests__/canvas-copilot-messages.test.ts` (add `is` and `"update"` returning the builder; `update` is already there)

**Interfaces:**
- Produces: `clearCanvasMessages(canvasId: string): Promise<void>`. Every existing function (`listCanvasMessages`, `insertCanvasOpeningIfEmpty`'s existence check, `getCanvasMessage`, `setCanvasMessageCard`) adds `.is("cleared_at", null)`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("never reads, finds or changes a cleared message", async () => {
  await listCanvasMessages("cv1");
  await getCanvasMessage("cv1", "m1");
  await setCanvasMessageCard("cv1", "m1", {} as never);
  expect(ops.filter(([m]) => m === "is").map(([, a]) => a)).toEqual([["cleared_at", null], ["cleared_at", null], ["cleared_at", null]]);
});
it("counts only uncleared messages when deciding the thread is empty", async () => {
  await insertCanvasOpeningIfEmpty("c1", "cv1", "hi");
  expect(ops).toContainEqual(["is", ["cleared_at", null]]);
});
it("clears by marking, scoped to the canvas, and never deletes", async () => {
  await clearCanvasMessages("cv1");
  const update = ops.find(([m]) => m === "update")![1][0] as { cleared_at: string };
  expect(typeof update.cleared_at).toBe("string");
  expect(eqs()).toEqual([["thread", "canvas"], ["canvas_id", "cv1"]]);
  expect(ops).toContainEqual(["is", ["cleared_at", null]]);
  expect(ops.map(([m]) => m)).not.toContain("delete");
});
it("throws when the clear fails", async () => {
  result = { data: null, error: { message: "boom" } };
  await expect(clearCanvasMessages("cv1")).rejects.toEqual({ message: "boom" });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/db/__tests__/canvas-copilot-messages.test.ts`. Expect a FAIL.
- [ ] **Step 3: Implement.** `clearCanvasMessages` sets `cleared_at: new Date().toISOString()`. The server sets the time from the call; one timestamp per clear is enough.
- [ ] **Step 4: Run** it again, plus `npx vitest run "src/app/api/canvases"`. Expect a PASS (the routes mock the helpers).
- [ ] **Step 5: Commit** `feat(canvas-copilot): a canvas thread's reads skip cleared messages`.

### Task 4: The clear route

**Files:**
- Create: `src/app/api/canvases/[cid]/copilot/clear/route.ts` and `route.test.ts` (copy the mocks of `notes/route.test.ts`; mock `clearCanvasMessages`)

**Interfaces:**
- Produces: `POST /api/canvases/:cid/copilot/clear`, body `{ sessionId }`, answers `{ messages: [] }`.

- [ ] **Step 1: Write the failing tests.**
  - A session that doesn't hold the canvas gets 409, with no clear.
  - The canvas is cleared once with `"cv1"` and the route answers 200 `{ messages: [] }`.
  - `{}` gets 400, with no clear.
  - A rejected clear gets 500.
- [ ] **Step 2: Run** `npx vitest run "src/app/api/canvases/[cid]/copilot/clear"`. Expect a FAIL.
- [ ] **Step 3: Implement** in the shape of `notes/route.ts`: `withTryCatch("Could not clear the chat.")`, and a 400 "That is not a request to clear." Comment: D580.
- [ ] **Step 4: Run** the same command. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): a route that clears a canvas's chat (D580)`.

### Task 5: Service method and mutation

**Files:**
- Modify: `src/services/canvas-copilot.service.ts`, `src/hooks/queries/canvas-copilot.ts`
- Test: `src/hooks/queries/__tests__/canvas-copilot.test.ts`

**Interfaces:**
- Produces: `canvasCopilotService.clear(canvasId, { sessionId }): Promise<{ messages: ThreadMessage[] }>` (POSTs to `/clear`, error "Could not clear the chat."). `export function clearedThread(previous: CanvasThread | undefined): CanvasThread` returns `{ messages: [], opening: previous?.opening ?? null }`. `useClearCanvasThread(canvasId)` is a mutation with `retry: false`; on success it runs `updateCanvasThread(…, clearedThread)` and then invalidates the thread key, so the opening is re-read. On error it re-reads.

- [ ] **Step 1: Write the failing test.** `clearedThread({ messages: [m], opening: null })` equals `{ messages: [], opening: null }`, and `clearedThread(undefined)` equals the same.
- [ ] **Step 2: Run** `npx vitest run src/hooks/queries/__tests__/canvas-copilot.test.ts`. Expect a FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): clear the chat from the browser`.

### Task 6: The Clear chat button, wired in, plus ADRs and QA

**Files:**
- Create: `src/components/canvas/copilot/clear-chat-button.tsx`, `src/components/canvas/copilot/__tests__/clear-chat-button.test.tsx`
- Modify: `src/components/canvas/copilot/canvas-copilot.tsx` and its test (add `useClearCanvasThread` to the hooks mock and `playbookRun` to the store mock)
- Docs: roadmap §7 (D579 after D578, then D580, in the D578 format), and `2026-11-26-copilot-canvas-handoff.md` (QA lines)

**Interfaces:**
- Produces: `ClearChatButton({ disabled, onConfirm, open }: { disabled: boolean; onConfirm: () => void; open?: boolean })`. `open` is for tests only. It's a ghost icon `Button` (Lucide `Eraser`, `strokeWidth={1.5}`, `aria-label="Clear chat"`) in a `Tooltip` ("Clear chat"), opening an `AlertDialog` with the copy from Global Constraints.

- [ ] **Step 1: Write the failing tests.**
  - The dialog copy is rendered verbatim (HTML-escaped apostrophes).
  - `aria-label="Clear chat"` sits on a disabled control when `disabled`.
  - In the panel test, Clear chat appears for `canAsk` true and not for false, and is disabled when the turn mock is busy.
- [ ] **Step 2: Run** `npx vitest run src/components/canvas/copilot`. Expect a FAIL.
- [ ] **Step 3: Implement and wire.**
  - `const clear = useClearCanvasThread(canvasId)` and `const running = useCanvasStore((s) => s.playbookRun) !== null`.
  - `actions` renders `{canAsk && <ClearChatButton disabled={turn.busy || running || nodeOpen || clear.isPending} onConfirm={…mutate({ sessionId }, { onError: toast })} />}` before `DeveloperSwitch`.
  - The composer's `busy` also includes `clear.isPending`.
- [ ] **Step 4: Run** `npx vitest run src/components/canvas/copilot src/hooks/queries src/lib/db src/lib/canvas-copilot "src/app/api/canvases"` and `npx tsc --noEmit -p .`. Expect a PASS. A `vi.waitFor` timeout in `applied`/`undo` under parallel load is a known flake: re-run those files alone.
- [ ] **Step 5: Docs.**
  - Write the ADRs: D579 (A) and D580 (B), each with Decision, Why (2026-11-30 QA, then evals), Rejected (from the design's Approaches) and Originated → the design.
  - Add QA lines:
    1. After a reply that sent nothing, the next turn's trace shows the grounding line.
    2. Clear chat asks first and empties the thread for everyone; the opening comes back.
    3. Turns still lists earlier turns.
    4. Clear chat is disabled during a turn, a guided run, or while a node panel is open.
    5. Migration 0091 is applied before the code.
- [ ] **Step 6: Commit** `feat(canvas-copilot): Clear chat in the copilot panel (D580)`.
