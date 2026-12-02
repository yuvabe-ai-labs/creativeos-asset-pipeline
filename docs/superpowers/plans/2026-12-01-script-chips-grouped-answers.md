# Script chips: grouped answers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Under a script copilot reply at Generate, offer answers grouped by open item; the person picks one per group and sends them as one message.

**Architecture:** The draft and edit calls return `answers` (item name + options) beside `suggestions`. A pure function keeps only groups whose item is still open after the change, and the reply stores them with its chips in the existing `suggestions` jsonb. The screen reads the groups from the newest reply, filters them again against the open list it already holds, and composes one message from the picks. No new route, table, column, query or model call.

**Tech Stack:** TypeScript, Zod, Vitest, React, shadcn `Button`.

**Spec:** `docs/superpowers/specs/2026-12-01-script-chips-grouped-answers-design.md`

## Global Constraints

- At most 3 groups, at most 3 options each, an option at most 80 characters (the existing chip limit).
- A group is shown and stored only for an item open after the change; "To confirm" items are never a group.
- Sent message: one line per pick, `${label}: ${option}`, lines in the groups' order.
- Exact copy: line with groups `N things to settle before it's final. Pick what fits below, or type your own.`; button `Send 1 answer` / `Send N answers`; fill option `I'll give a date` → box text `Post date: `.
- Generate with a draft only. Visualise and the brief steps are unchanged.
- Controls are shadcn `Button`s; colours through the CSS variables; no new font size.
- Prompt version 14. ADR D613.

## Review Focus

- The person edits a field by hand after the reply: its group disappears without a reload (filtered against `state.openItems`).
- A reply stored before this change (a plain array of strings): chips still load, no groups.
- The model names an item that is not open, or names one twice: dropped.
- A proposal card turn (several shots, nothing applied yet): no groups, so the card is the only thing asked.
- Picks made, then a new reply arrives: picks are cleared.

---

### Task 1: Groups that only answer open items

**Files:** Create `src/lib/scripts/copilot/answer-groups.ts`; test `__tests__/answer-groups.test.ts`. Modify `schema.ts` (types), `output.ts`.

**Interfaces — Produces:**
- `schema.ts`: `export type AnswerGroup = { itemId: string; label: string; options: string[] }`; `ScriptMessage.answers?: AnswerGroup[]`.
- `output.ts`: `answersSchema = z.array(z.object({ item: z.string(), options: z.array(z.string()) }))`, added as `answers` to `draftOutputSchema` and `editTurnSchema`.
- `answer-groups.ts`: `MAX_GROUPS = 3`, `MAX_OPTIONS = 3`; `cleanAnswerGroups(raw: unknown, open: readonly OpenItem[]): AnswerGroup[]`; `stillOpen(groups: readonly AnswerGroup[], open: readonly OpenItem[]): AnswerGroup[]`; `answersMessage(groups: readonly AnswerGroup[], picks: Readonly<Record<string, string>>): string`.

- [ ] Tests: matches an item by its label, case and spaces aside; drops an unknown item, a repeat, a `confirm.*` item, a group with no usable option; orders by the open list; caps at 3 groups and 3 options; non-array input gives `[]`; `stillOpen` drops a closed item; `answersMessage` gives `"Post date: Sat 5 Dec\nPurpose: Brand awareness"` in group order and skips unpicked groups.
- [ ] Run → fail. Implement (options go through `cleanSuggestions`). Run → pass. Commit.

### Task 2: The turn returns and stores groups; one voice for the question

**Files:** Modify `src/prompts/script-copilot.ts`, `brief.ts` (`openItemsLine`), `turn.ts`, `rows.ts`, `src/lib/db/script-generate.ts`, `docs/database-schema.md` if it describes the column. Tests: prompt test, `turn.test.ts`, `rows` test, the edit-prompt fixture.

**Interfaces — Produces:**
- `Reply.answers?: AnswerGroup[]`.
- `openItemsLine(items: OpenItem[], grouped = false): string`.
- Stored shape of `suggestions`: a string array when there are no groups (as today); `{ chips: string[], answers: AnswerGroup[] }` when there are. `rowToMessage` reads both.

- [ ] Tests: the edit and draft tasks contain an `answers:` instruction naming up to three items and the dates rule, `suggestions:` is back to "edits they might ask for next", and `reply:`/`summary:` say to ask no question; version 14. An edit turn whose model output carries answers for an item its op closes and one still open keeps only the open one, and the reply ends on the grouped line. A draft turn does the same. `rowToMessage` reads an array (chips, no answers) and the object form.
- [ ] Run → fail. Implement. Regenerate `fixtures/edit-prompt-generate.json`. Run → pass. Commit.

### Task 3: The screen: pick, then send together

**Files:** Modify `src/lib/scripts/copilot/suggestions.ts`, `src/components/copilot/reply-chip.ts`, `copilot-suggestions.tsx`, `copilot-chat.tsx`, `generate-workspace.tsx`. Create `src/components/scripts/generate/copilot-answer-groups.tsx`. Tests: `suggestions.test.ts`.

**Interfaces — Produces:**
- `suggestions.ts`: `export type AnswerOption = { label: string; fill?: string }`; `export type AnswerGroupView = { itemId: string; label: string; options: AnswerOption[] }`; `answerGroupsFor(state: GenerateState): AnswerGroupView[]` — Generate with a draft only; the newest reply's groups (no further back than the person's last message), filtered by `stillOpen(…, state.openItems)`; the post date group gains `{ label: "I'll give a date", fill: "Post date: " }`, and exists with only that option when the post date is the first open item and no group names it. `suggestionsFor` no longer adds the D612 standalone date chip.
- `reply-chip.ts`: `REPLY_CHIP_SELECTED_CLASS`.
- `CopilotAnswerGroups({ groups, onSend, onFill })`.

- [ ] Tests for `answerGroupsFor` (each line of Review Focus that lives here). Run → fail. Implement. Run → pass.
- [ ] Build the component: a group is its label and its chips (`aria-pressed`); one pick per group; the Send button appears with a pick; picks reset when the newest reply changes (key by its id).
- [ ] Run the whole scripts and prompts suites, `tsc`, `eslint`. Commit.

### Task 4: Record D613

- [ ] Append D613 to §7 of the roadmap ADR log (refines D612). Commit.
