# Script chips answer the open item — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The chips under a script copilot reply answer the open item that reply ends on, with two dated chips and an "I'll give a date" chip when that item is the post date.

**Architecture:** The model's `suggestions` instruction in the edit and draft tasks is re-aimed at the first item left open; both calls are given today's date so they can propose dates. One code-built chip is added in `suggestionsFor` when the first open item is the post date. No new model call, route, table or component.

**Tech Stack:** TypeScript, Vitest. Files under `src/prompts/` and `src/lib/scripts/copilot/`.

**Spec:** `docs/superpowers/specs/2026-12-01-script-chips-answer-open-item-design.md`

## Global Constraints

- Chips stay one tap each; `Suggestion` keeps its shape (`{ label, text, send, pick? }`).
- The checklist (`fillToFinal`) and `openItemsLine` are not changed in behaviour.
- Exact copy: chip label `I'll give a date`, chip text `Post date: ` (trailing space), `send: false`.
- Dated chips are written by the model as `Post date: Thu 3 Dec`, within the seven days after Today.
- The prompt version goes from 12 to 13.
- The Visualise stage keeps showing only the model's chips.

## Review Focus

- Post date is open but not first (the title is empty too): no "I'll give a date" chip, since the question asked is another one.
- A draft exists and nothing is open: chips are the model's edits only, as before.
- The import reply is the newest message and a character is unlinked: the avatar chip still comes first.
- At Visualise with the post date somehow empty: no code chip.
- The model returns no chips while the post date is first: "I'll give a date" still shows alone.

---

### Task 1: The edit and draft prompts aim chips at the first open item

**Files:**
- Modify: `src/prompts/script-copilot.ts` (the `draft` and `edit` task strings, the version)
- Modify: `src/lib/scripts/copilot/messages.ts` (`draftPrompt`, `editPrompt`)
- Test: `src/prompts/__tests__/script-copilot.test.ts`, `src/lib/scripts/copilot/__tests__/messages.test.ts` (create if absent)

- [ ] **Step 1: Write the failing tests**

```ts
// script-copilot.test.ts
it("is version 13", () => { expect(scriptCopilotPrompt.version).toBe(13); });

it("aims the edit and draft chips at the first item left open, with dates for a post date (D612)", () => {
  const { edit, draft } = scriptCopilotPrompt.tasks;
  expect(edit).toContain('answers to the first item under "Still open before Final" that your operations leave open');
  expect(draft).toContain("answers to the first thing your draft leaves empty or in [square brackets], reading the script from the top");
  for (const task of [edit, draft]) {
    expect(task).toContain('two dates within the seven days after Today that suit the occasion, each written like "Post date: Thu 3 Dec"');
    expect(task).toContain("When nothing is left open: edits they might ask for next.");
  }
});
```

```ts
// messages test: both prompts carry today's date
expect(editPrompt(base, { doc, notes, openItems: [], conversation: "", text: "x" }).user).toContain("## Today\nTue 1 Dec 2026");
expect(draftPrompt(base, { brief, card, conversation: "" }).user).toContain("## Today\nTue 1 Dec 2026");
```

- [ ] **Step 2: Run** `npx vitest run src/prompts/__tests__/script-copilot.test.ts src/lib/scripts/copilot/__tests__/messages.test.ts` — expected: the new tests FAIL.

- [ ] **Step 3: Implement.** In `script-copilot.ts` add one local helper `settleChips(open: string): string` that returns the whole `suggestions:` line (the existing first two sentences unchanged, then `Here: answers to ${open}, each a complete message that names what it answers ("Purpose: …"). When that is the post date: two dates within the seven days after Today that suit the occasion, each written like "Post date: Thu 3 Dec". When nothing is left open: edits they might ask for next.`) and use it in `draft` and `edit`. Add version comment `13 (D612)` and set `version: 13`. In `messages.ts` add `section("Today", base.today)` to the user message of `draftPrompt` and `editPrompt`.

- [ ] **Step 4: Run** the same command — expected: PASS.

- [ ] **Step 5: Commit** `fix(script-copilot): the chips answer the first item left open (D612)`

### Task 2: "I'll give a date" chip when the post date is asked

**Files:**
- Modify: `src/lib/scripts/copilot/fill-to-final.ts` (export the id), `src/lib/scripts/copilot/suggestions.ts`
- Test: `src/lib/scripts/copilot/__tests__/suggestions.test.ts`

**Interfaces:**
- Produces: `export const POST_DATE_ITEM_ID = "header.postDate"` in `fill-to-final.ts`.

- [ ] **Step 1: Write the failing tests** (in `describe("suggestionsFor")`; `noDate` = reel06 with `header.postDate: ""`, `noTitleNoDate` = also `header.title: ""`)

```ts
const giveDate = { label: "I'll give a date", text: "Post date: ", send: false };
it("names the open post date by the id the chip looks for", () => {
  expect(fillToFinal(scriptDocSchema.parse(noDate), EMPTY_NOTES)[0].id).toBe(POST_DATE_ITEM_ID);
});
it("asked for the post date: the copilot's dates, then a chip to type one (D612)", () => {
  const messages = [msg("assistant", "Done.", ["Post date: Thu 3 Dec", "Post date: Sat 5 Dec"])];
  expect(suggestionsFor(state({ doc: noDate, messages }))).toEqual([
    { label: "Post date: Thu 3 Dec", text: "Post date: Thu 3 Dec", send: true },
    { label: "Post date: Sat 5 Dec", text: "Post date: Sat 5 Dec", send: true },
    giveDate,
  ]);
  expect(suggestionsFor(state({ doc: noDate }))).toEqual([giveDate]);
});
it("offers no date chip when another question comes first, the date is set, or at Visualise", () => {
  expect(labels(state({ doc: noTitleNoDate }))).not.toContain(giveDate.label);
  expect(labels(state({ doc: reel06 }))).toEqual([]);
  expect(labels(state({ doc: noDate, stage: "visualise" }))).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/scripts/copilot/__tests__/suggestions.test.ts` — expected: FAIL.

- [ ] **Step 3: Implement.** Export `POST_DATE_ITEM_ID` from `fill-to-final.ts`. In `suggestionsFor`, after the model chips are pushed in the has-a-draft branch, push `{ label: "I'll give a date", text: "Post date: ", send: false }` when `state.openItems[0]?.id === POST_DATE_ITEM_ID`.

- [ ] **Step 4: Run** the same command — expected: PASS.

- [ ] **Step 5: Commit** `fix(script-copilot): an "I'll give a date" chip when the post date is asked (D612)`

### Task 3: Record D612 and verify

- [ ] **Step 1:** Append `### D612` to §7 of `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (Decision / Why / Rejected / Originated → the spec; refines the brand-neutral chips, D424).
- [ ] **Step 2: Run** `npx vitest run src/lib/scripts src/prompts` and `npx tsc --noEmit` — expected: all pass, no type errors.
- [ ] **Step 3: Commit** `docs(adr): D612 the script copilot's chips answer the open item`
