# Clear a canvas's copilot chat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Clear chat" action in the canvas copilot panel deletes every message of that canvas's thread, after a confirm.

**Architecture:** A DB helper deletes the thread's rows (thread = 'canvas' and canvas_id). A lock-checked POST route calls it. A service method and a TanStack mutation empty the cached thread and then re-read it, so the opening line comes back. A small header button with an alert dialog calls the mutation.

**Tech Stack:** Next.js route handlers (`withCanvas`, `withTryCatch`, `apiOk`/`apiError`), Supabase service client, TanStack Query v5, Base UI shadcn (`AlertDialog`, `Button`, `Tooltip`), Lucide, vitest (node env, `renderToStaticMarkup`).

**Spec:** [docs/superpowers/specs/2026-12-01-canvas-copilot-clear-history-design.md](../specs/2026-12-01-canvas-copilot-clear-history-design.md)

## Global Constraints

- Label: **Clear chat**. Dialog text, verbatim: title "Clear this canvas's copilot chat?", description "It's cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay." Buttons: **Cancel**, **Clear chat** (destructive).
- Deletes **every** row of this canvas's thread (`thread = 'canvas'` and `canvas_id = <canvas>`), including the opening. It never touches `copilot_turn_traces`, nodes or edges.
- Only the session holding the canvas may clear: `lockRefusal(await getCanvasLockHolder(canvasId), sessionId)` gives a 409 "Someone else has this canvas open." Permission `need: "generate"`, as for the other copilot writes.
- Disabled while a turn runs (`turn.busy`), while a guided run is live (store `playbookRun` not null), and while a node detail panel is open (`useAnyFocusViewOpen()`). The panel's own dialogs sit under the raised dock (z-60, D577), so a dialog opened from the dock while a panel is open would be hidden. *(Builder's call, noted for Cyril.)*
- Shown only when `canAsk`. Anyone else has no composer either, so the action isn't offered to them.
- No new realtime channel and no polling (performance rule 1). Other open panels see the cleared thread on their next read.
- Controls are shadcn primitives only, Lucide icons at 1.5 stroke, no raw `<button>`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit vitest-rewritten ai-models snapshots.

## Review Focus

1. **A clear while someone else's turn is mid-flight** (another tab of the same session): the reply lands in an empty thread with no user message before it. Acceptable: the lock allows one session, and this browser disables the action. Covered by the disabled-while-busy test (Task 4).
2. **A failed delete must not look like a cleared thread** (performance rule 13). The helper throws, the route answers 500, and the mutation re-reads the thread rather than leaving it empty. Covered in Tasks 1 and 3.
3. **The opening comes back after a clear.** An empty thread's GET returns the opening, and the next turn re-stores it (the unique opening index allows that once the old one is deleted). Covered by the re-read in Task 3.
4. **The press doesn't send a turn.** A composer send while the clear is pending would land in the old thread, so the composer is busy while it runs (Task 4).
5. **The confirm says what's lost.** The verbatim copy is pinned in the Task 4 test.

---

### Task 1: Delete a canvas's thread rows

**Files:**
- Modify: `src/lib/db/canvas-copilot-messages.ts`
- Test: `src/lib/db/__tests__/canvas-copilot-messages.test.ts`

**Interfaces:**
- Produces: `deleteCanvasMessages(canvasId: string): Promise<void>`. Throws the Supabase error on failure.

- [ ] **Step 1: Write the failing tests.** Add `"delete"` to the mock builder's chained methods (it records `["delete", []]` and returns `b`), then:

```ts
it("deletes one canvas's thread only", async () => {
  await deleteCanvasMessages("cv1");
  expect(ops.map(([m]) => m)).toContain("delete");
  expect(eqs()).toEqual([["thread", "canvas"], ["canvas_id", "cv1"]]);
});

it("throws when the delete fails, so a failure never reads as cleared", async () => {
  result = { data: null, error: { message: "boom" } };
  await expect(deleteCanvasMessages("cv1")).rejects.toEqual({ message: "boom" });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/db/__tests__/canvas-copilot-messages.test.ts`. Expect a FAIL: `deleteCanvasMessages` is not exported.
- [ ] **Step 3: Implement** `.from("client_copilot_messages").delete().eq("thread", CANVAS).eq("canvas_id", canvasId)` and throw on `error`.
- [ ] **Step 4: Run** the same command. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): delete a canvas's thread rows`.

### Task 2: The clear route

**Files:**
- Create: `src/app/api/canvases/[cid]/copilot/clear/route.ts`
- Test: `src/app/api/canvases/[cid]/copilot/clear/route.test.ts` (copy the mocks of `notes/route.test.ts`; mock `deleteCanvasMessages`)

**Interfaces:**
- Consumes: `deleteCanvasMessages` (Task 1), `lockRefusal`, `getCanvasLockHolder`.
- Produces: `POST /api/canvases/:cid/copilot/clear`, body `{ sessionId: string }`, answers `{ messages: [] }`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("refuses a session that does not hold the canvas, and deletes nothing", async () => {
  vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
  expect((await send({ sessionId: "s1" })).status).toBe(409);
  expect(deleteCanvasMessages).not.toHaveBeenCalled();
});
it("deletes the canvas's thread once and answers with an empty thread", async () => {
  const res = await send({ sessionId: "s1" });
  expect(res.status).toBe(200);
  expect(deleteCanvasMessages).toHaveBeenCalledExactlyOnceWith("cv1");
  expect(await res.json()).toEqual({ messages: [] });
});
it("refuses a body without a session, without deleting", async () => {
  expect((await send({})).status).toBe(400);
  expect(deleteCanvasMessages).not.toHaveBeenCalled();
});
it("answers 500 when the delete fails", async () => {
  vi.mocked(deleteCanvasMessages).mockRejectedValue(new Error("boom"));
  expect((await send({ sessionId: "s1" })).status).toBe(500);
});
```

- [ ] **Step 2: Run** `npx vitest run "src/app/api/canvases/[cid]/copilot/clear"`. Expect a FAIL: there is no route module.
- [ ] **Step 3: Implement** it in the shape of `notes/route.ts`: `withCanvas(..., { need: "generate" })`, then `withTryCatch("Could not clear the chat.")`, a zod body `{ sessionId: z.string().min(1).max(200) }` (400 "That is not a request to clear."), the lock refusal, the delete, then `apiOk({ messages: [] })`. Header comment: D579.
- [ ] **Step 4: Run** the same command. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): a route that clears a canvas's chat (D579)`.

### Task 3: Service method and mutation

**Files:**
- Modify: `src/services/canvas-copilot.service.ts`, `src/hooks/queries/canvas-copilot.ts`
- Test: `src/hooks/queries/__tests__/canvas-copilot.test.ts`

**Interfaces:**
- Produces: `canvasCopilotService.clear(canvasId: string, body: { sessionId: string }): Promise<{ messages: ThreadMessage[] }>`, which POSTs to `${base}/clear` (error text "Could not clear the chat.").
- Produces: `useClearCanvasThread(canvasId: string)`, a `useMutation` whose `mutationFn: ({ sessionId }: { sessionId: string })` calls `clear`. On success it runs `updateCanvasThread(qc, canvasId, (t) => ({ messages: [], opening: t?.opening ?? null }))`, then invalidates `canvasCopilotKeys.thread(canvasId)` so the opening is re-read. On error it re-reads with the existing `reread`. Exported pure helper: `clearedThread(previous: CanvasThread | undefined): CanvasThread`.

- [ ] **Step 1: Write the failing test.**

```ts
describe("clearedThread", () => {
  it("empties the messages at once; the opening comes from the re-read", () => {
    expect(clearedThread({ messages: [message({})], opening: null })).toEqual({ messages: [], opening: null });
    expect(clearedThread(undefined)).toEqual({ messages: [], opening: null });
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/hooks/queries/__tests__/canvas-copilot.test.ts`. Expect a FAIL: `clearedThread` is not exported.
- [ ] **Step 3: Implement** the service method, `clearedThread` and `useClearCanvasThread` as above. `retry: false`, because a clear is never sent twice.
- [ ] **Step 4: Run** the same command. Expect a PASS.
- [ ] **Step 5: Commit** `feat(canvas-copilot): clear the chat from the browser`.

### Task 4: The Clear chat button, wired into the panel, plus the ADR

**Files:**
- Create: `src/components/canvas/copilot/clear-chat-button.tsx`
- Modify: `src/components/canvas/copilot/canvas-copilot.tsx`, plus its test (add `useClearCanvasThread` to the hooks mock and `playbookRun` to the store mock)
- Test: `src/components/canvas/copilot/__tests__/clear-chat-button.test.tsx`
- Docs: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7 (append D579 after D578), and `docs/superpowers/specs/2026-11-26-copilot-canvas-handoff.md` (add 3 QA lines under "Manual QA checklist")

**Interfaces:**
- Consumes: `useClearCanvasThread` (Task 3).
- Produces: `ClearChatButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void })`. It is a ghost icon `Button` (Lucide `Eraser`, `strokeWidth={1.5}`, `aria-label="Clear chat"`) inside a `Tooltip` ("Clear chat"). It opens an `AlertDialog` with the Global Constraints copy, and **Clear chat** calls `onConfirm`.

- [ ] **Step 1: Write the failing tests.** In `clear-chat-button.test.tsx`, render with the dialog open (pass `defaultOpen` through a test-only prop `open?: boolean`), then:

```ts
it("says what clearing loses, in the confirm", () => {
  const html = renderToStaticMarkup(<ClearChatButton disabled={false} onConfirm={() => {}} open />);
  expect(html).toContain("Clear this canvas&#x27;s copilot chat?");
  expect(html).toContain("It&#x27;s cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay.");
});
it("is a labelled control that can be disabled", () => {
  expect(renderToStaticMarkup(<ClearChatButton disabled onConfirm={() => {}} />)).toMatch(/aria-label="Clear chat"[^>]*disabled|disabled[^>]*aria-label="Clear chat"/);
});
```

In `canvas-copilot.test.tsx`:

```ts
it("offers Clear chat only to the session that holds the canvas", () => {
  expect(html(true)).toContain('aria-label="Clear chat"');
  expect(html(false)).not.toContain('aria-label="Clear chat"');
});
it("disables Clear chat while a turn runs", () => { /* turn mock busy: true → the button is disabled */ });
```

- [ ] **Step 2: Run** `npx vitest run src/components/canvas/copilot`. Expect a FAIL: there is no component module.
- [ ] **Step 3: Implement** the component, then wire it in. In `canvas-copilot.tsx`:
  - `const clear = useClearCanvasThread(canvasId)`
  - `const running = useCanvasStore((s) => s.playbookRun) !== null`
  - `actions={<>{canAsk && <ClearChatButton disabled={turn.busy || running || nodeOpen || clear.isPending} onConfirm={() => clear.mutate({ sessionId }, { onError: (e) => toast.error(e.message || "Could not clear the chat.") })} />}<DeveloperSwitch … /></>}`
  - The composer's `busy` also includes `clear.isPending`.
- [ ] **Step 4: Run** `npx vitest run src/components/canvas/copilot src/hooks/queries src/lib/db "src/app/api/canvases"` and `npx tsc --noEmit -p .`. Expect a PASS and no type errors. A `vi.waitFor` timeout in the `applied`/`undo` tests under parallel load is a known flake: re-run those files alone.
- [ ] **Step 5: Append D579** in the D575–D578 format: Decision (the spec's "What it does" and "Rules"), Why (the 2026-11-30 QA history), Rejected ("Start fresh below a line"), Originated → the design doc. **Add the QA lines:** (1) Clear chat asks first and empties the thread for everyone; the opening comes back. (2) The Turns view still lists earlier turns. (3) The action is disabled during a turn, a guided run, and while a node panel is open.
- [ ] **Step 6: Commit** `feat(canvas-copilot): Clear chat in the copilot panel (D579)`.
