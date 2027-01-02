# Reel transitions on the clip's real cuts: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished reel gets transitions on the cuts that are really in its clip, also when the number of cuts is not the number the script expects.

**Architecture:** D739 left every cut plain when `cuts.length !== shots - 1`. That check is removed in the two places it lives (the shared rules file and the run's "ask the model" gate). The request to the model keeps the pairing "cut `i` is from shot `i + 1` to shot `i + 2`" for as many cuts as the script has shot changes. Cuts past that are not sent to the model: code gives each of them all five transitions as its list, and puts them last in importance. Everything else (mid-sentence, neighbours, at most half, the tiles, the kept value, the preview) is unchanged.

**Tech Stack:** TypeScript, vitest, the pure file `public/reel-finish/transitions.mjs`, Gemini through `generateStructured` (faked in tests). No migration. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` ("Transitions", "Who decides what"). Task 3 changes its wording to this decision. Decided by Cyril on 2027-01-02: "imagine the cuts from ffmpeg are accurate and match the script for now, and add transitions to the final clip as it is rendered and not as it was planned. We will fix that mismatch later."

## Global Constraints

- Work only in `.claude/worktrees/reel-transitions-real-cuts` (branch `feat/reel-transitions-real-cuts`, cut from origin/staging b3545100). Run `npm install` there before the first test. Never junction `node_modules`.
- Never run SQL or apply a migration. Never deploy from the laptop. Never a paid run to test. Never add hyperframes to the app's `package.json`.
- No test asks a model or a speech service: the model is faked, as in the existing tests.
- Never read values in `.env` files.
- A finish never fails because of transitions (D733): every failure still ends in plain cuts and a line that says so.
- The limits that stay, exactly: plain where the voice is mid-sentence; never the same transition on two neighbouring cuts; at most `Math.ceil(cuts.length / 2)` cuts with one, most important first; only kinds from the allowed tiles.
- `public/reel-finish/transitions.mjs` stays plain JavaScript with no imports.
- Run vitest from the upper-case path: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/reel-transitions-real-cuts"`. After a full vitest run: `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- Files are CRLF. Keep each file's line endings.
- Local commits per task. No merge and no push until Cyril says.
- The next ADR number is **D740**. (The end card, not yet planned, then takes D741.)

## Review Focus

1. **More cuts than the script has shot changes** (3 shots, 5 cuts): the two paired cuts are ranked by the model, the three extra cuts can still get a transition, and the limits hold. Tests: Task 1 step 1, Task 2 step 1.
2. **A clip kept without its shots, or with one shot** (0 or 1 shots, 3 cuts): the model is not asked, nothing is charged, and the cuts can still get transitions. Tests: Task 1 step 1, Task 2 step 3.
3. **Fewer cuts than expected** (5 shots, 2 cuts): both cuts are sent, paired with shots 1→2 and 2→3, and the other shots are still in the request. Test: Task 1 step 1.
4. **A clip finished before this change that was left plain for a mismatch** (`ranked: null` kept): its next finish asks the model once and keeps the answer. Test: Task 2 step 3.
5. **Many extra cuts in a row, all with the same five-kind list:** two neighbouring cuts never get the same kind. Test: Task 2 step 1.

---

### Task 1: The request handles a clip whose cuts are not one fewer than its shots

**Files:**
- Modify: `src/prompts/reel-transitions.ts` (`transitionsUser`)
- Modify: `src/lib/reels/finish/transitions.ts` (`rankTransitions`)
- Test: `src/lib/reels/finish/__tests__/transitions.test.ts`

**Interfaces:**
- Produces: `rankTransitions(args, deps)` keeps its signature and return type `{ ranked: TransitionKind[][]; order: number[] }`. New behaviour: `ranked` and `order` always cover **every** cut in `args.cuts`. With `paired = Math.min(args.cuts.length, Math.max(args.shots.length - 1, 0))`: cuts `0 .. paired - 1` are asked about; each cut from `paired` on gets `[...KINDS]` (`["flash","leak","zoom","whip","dip"]`) and comes after all paired cuts in `order`, in clip order. When `paired === 0` the model is not asked at all.
- Produces: `transitionsUser({ shots, cuts, product })` writes a `Cut` line only for the first `shots.length - 1` cuts. Its shot lines are unchanged.

- [ ] **Step 1: Write the failing tests** in `transitions.test.ts`, using the file's `shot`, `shots`, `fake` and `run` helpers (`shots` has 3 shots):

```ts
describe("a clip whose cuts are not one fewer than its shots", () => {
  const ALL = ["flash", "leak", "zoom", "whip", "dip"];
  it("more cuts than shot changes: the extra cuts are not sent, get every kind, and come last", async () => {
    const ask = fake({ cuts: [{ suits: ["dip"] }, { suits: [] }], order: [2, 1] });
    const got = await run({ shots, cuts: [2, 4, 6, 8, 10], product: "x" }, ask);
    expect(got).toEqual({ ranked: [["dip"], [], ALL, ALL, ALL], order: [1, 0, 2, 3, 4] });
    const text = (ask.mock.calls[0] as unknown as [{ parts: [{ text: string }] }])[0].parts[0].text;
    expect(text).toContain("Cut 2 at 4 s: from shot 2 to shot 3");
    expect(text).not.toContain("Cut 3");
  });
  it("fewer cuts than shot changes: every cut is sent, paired from the first shot", async () => {
    const five = [...shots, shot("Use", ""), shot("End", "Bye.")];
    const ask = fake({ cuts: [{ suits: ["zoom"] }, { suits: ["whip"] }], order: [1, 2] });
    expect(await run({ shots: five, cuts: [3, 9], product: "x" }, ask)).toEqual({ ranked: [["zoom"], ["whip"]], order: [0, 1] });
    const text = (ask.mock.calls[0] as unknown as [{ parts: [{ text: string }] }])[0].parts[0].text;
    expect(text).toContain("Shot 5 (End)");
    expect(text).toContain("Cut 2 at 9 s: from shot 2 to shot 3");
  });
  it.each([[[] as typeof shots], [[shots[0]]]])("no shot change in the script: the model is not asked", async (few) => {
    const ask = fake({ cuts: [], order: [] });
    expect(await run({ shots: few, cuts: [2, 4, 6], product: "x" }, ask)).toEqual({ ranked: [ALL, ALL, ALL], order: [0, 1, 2] });
    expect(ask).not.toHaveBeenCalled();
  });
  it("an order number that names an extra cut is dropped", async () => {
    const ask = fake({ cuts: [{ suits: ["dip"] }, { suits: ["flash"] }], order: [4, 2, 1] });
    expect((await run({ shots, cuts: [2, 4, 6, 8], product: "x" }, ask)).order).toEqual([1, 0, 2, 3]);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/lib/reels/finish/__tests__/transitions.test.ts`
Expected: the five new cases FAIL (today the extra cuts come back as `[]` and are sent as `Cut 3 … from shot 3 to shot 4`); the existing cases pass.

- [ ] **Step 3: Change `transitionsUser`** so the `Cut` lines are written for `args.cuts.slice(0, Math.max(args.shots.length - 1, 0))` only. Update its doc comment: "The clip's shots, then the cuts the script has a shot change for."

- [ ] **Step 4: Change `rankTransitions`** to the behaviour in Interfaces. Clean the model's answer with `cleanTransitions` over the paired cuts only (so an order number past them is dropped), then append the extra cuts. Import `KINDS` from the same `.mjs` file `cleanTransitions` comes from. Rewrite the function's doc comment: it is no longer "called only when the clip has one cut fewer than it has shots".

- [ ] **Step 5: Run the file's tests**

Run: `npx vitest run src/lib/reels/finish/__tests__/transitions.test.ts`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add src/prompts/reel-transitions.ts src/lib/reels/finish/transitions.ts src/lib/reels/finish/__tests__/transitions.test.ts
git commit -m "feat(reels): the transitions request covers every cut in the clip, paired with the script as far as it goes (D740)"
```

---

### Task 2: No clip is left plain for a cut count that differs from its script

**Files:**
- Modify: `public/reel-finish/transitions.mjs` (`pickTransitions`), `public/reel-finish/transitions.d.mts` (`TransitionWhy`)
- Modify: `src/lib/reels/finish/kept.ts` (`transitionsFor`)
- Modify: `src/lib/reels/constants.ts` (`TransitionWhy`, `transitionsResult`, `transitionsNote`)
- Test: `src/lib/reels/finish/__tests__/transitions-rules.test.ts`, `rows.test.ts`, `run.test.ts`

**Interfaces:**
- Consumes: Task 1's `rankTransitions`, which returns a list for every cut.
- Produces: `TransitionWhy = "ok" | "no-cuts" | "none-allowed" | "not-ranked"` in both files. `"no-match"` and its two sentences ("Plain cuts only: the clip's cuts don't match the script's shots", "Its cuts don't match the script's shots.") no longer exist.
- Produces: `pickTransitions` no longer reads `kept.shots`. `transitionsFor` asks whenever `kept.ranked === null` and the clip has at least one cut.
- `kept.shots` is still measured, stored and cleaned as before. Nothing reads it to decide; it stays for the later fix of the mismatch.

- [ ] **Step 1: Rules tests.** In `transitions-rules.test.ts` replace the case `"shots 5 with three cuts is no-match, all plain"` with these two, using the file's `pick` and `kept` helpers (read their signatures at the top of the file; `kept(cuts, shots, ranked, order)`):

```ts
it("shots 5 with three cuts still gets transitions", () =>
  expect(pick(kept([1, 2, 3], 5, [["flash"], ["dip"], ["zoom"]], [0, 1, 2]))).toEqual({ perCut: ["flash", "dip", null], used: 2, why: "ok" }));
it("extra cuts that all list every kind never repeat a kind on neighbours", () => {
  const ALL = ["flash", "leak", "zoom", "whip", "dip"];
  const got = pick(kept([1, 2, 3, 4, 5, 6], 1, [ALL, ALL, ALL, ALL, ALL, ALL], [0, 1, 2, 3, 4, 5]));
  expect(got.used).toBe(3);
  got.perCut.forEach((k, i) => { if (k && got.perCut[i + 1]) expect(k).not.toBe(got.perCut[i + 1]); });
});
```

If `pick` passes words or an allowed set that makes `["flash", "dip", null]` wrong (for example a mid-sentence word list), use the helper's arguments for "every kind allowed, no words"; the point of the first case is `why: "ok"` and `used: 2` (the limit for three cuts).

- [ ] **Step 2: Words tests.** In `rows.test.ts` delete the two `"no-match"` assertions (lines 131 and 144 today).

- [ ] **Step 3: Run tests.** In `run.test.ts`:
  - Change the case that today expects `transitionsResult(0, 3, "no-match")` (about line 520): with the same clip (cuts that are not one fewer than the shots) it now expects `deps.rankTransitions` to have been called once, `deps.saveTransitions` to have been called with a value whose `ranked` is not null, and the transitions step not to read "Plain cuts only: the clip's cuts don't match the script's shots". Rename it: "cuts that differ from the script's shot count: the model is asked and the clip gets transitions".
  - Rename the case at about line 504 to drop "with one cut fewer than shots" from its title; its body is unchanged.
  - Add: "a finish kept before, left plain for a mismatch, is asked at its next finish": the row's `transitions` is `{ cuts: [2, 5, 8], shots: 6, ranked: null, order: [] }`; expect `rankTransitions` called once with `cuts: [2, 5, 8]`.
  - Add: "a clip kept without its shots": `getShots` resolves `[]`, the measured clip has three cuts, the fake `rankTransitions` returns `{ ranked: [ALL, ALL, ALL], order: [0, 1, 2] }`; expect the built page's `transitions.perCut` to hold at least one kind.

- [ ] **Step 4: Run and see them fail**

Run: `npx vitest run src/lib/reels/finish`
Expected: the new and changed cases FAIL with `why: "no-match"` or `rankTransitions` not called.

- [ ] **Step 5: Remove the check.** In `pickTransitions` delete the line `if (cuts.length !== kept.shots - 1) return plain("no-match");`. In `transitionsFor` the early return becomes `if (kept.ranked !== null || kept.cuts.length === 0) return { kept, failed: false };` and its doc comment drops "only when the clip has one cut fewer than its script has shots". Remove `"no-match"` from both `TransitionWhy` types and its branch from `transitionsResult` and `transitionsNote` (the note becomes plain `"In this reel: plain cuts only."`).

- [ ] **Step 6: Run everything that can see the change**

Run: `npx vitest run src/lib/reels src/components/template-reels && npx tsc --noEmit && npx eslint public/reel-finish src/lib/reels src/prompts/reel-transitions.ts`
Expected: all tests PASS, tsc prints nothing, eslint has no errors. Then `git grep -n "no-match" -- src public` prints nothing.

- [ ] **Step 7: Commit**

```bash
git add public/reel-finish src/lib/reels
git commit -m "feat(reels): transitions go on the clip's real cuts, whatever the script's shot count (D740)"
```

---

### Task 3: The decision is written down where people read it

**Files:**
- Modify: `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md`
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7, append D740)
- Modify: `docs/database-schema.md` (the `reel_clip_finishes.transitions` line, only if it says the model is asked "only when" the counts match)

- [ ] **Step 1: The finish spec.** Replace the bullet that starts "**When the clip's cuts do not match the script's shots, every cut stays plain**" with:

```markdown
- **Transitions go on the cuts that are really in the clip** (Cyril, 2027-01-02; this replaces
  "every cut stays plain when the cuts do not match the script's shots"). The clip's cuts are
  taken as they are. The model is told that the first cut is from shot 1 to shot 2, the second
  from shot 2 to shot 3, and so on, for as many cuts as the script has shot changes. A cut past
  those is not put to the model: it may take any allowed transition, and it counts as less
  important than the cuts the model ranked. A clip kept without its shots is not put to the model
  at all. Where the clip drifted from its script, a transition may suit the plan more than the
  picture; working out which shots a cut really sits between is for later.
```

  In "Who decides what": in the model's row, "Asked only when the clip's cuts match the script's shots." becomes "Asked about as many cuts as the script has shot changes."; in the code's row, delete the sentence "Every cut plain when the cuts do not match the script's shots." In §7 under Cyril's decisions for transitions, replace "When the clip's cuts do not match the script's shots, every cut stays plain." with "Transitions go on the cuts really in the clip, also when their number differs from the script's (2027-01-02)." Leave the open-questions line about the mismatch (about line 562) and add to it: "Still open: which shots a cut really sits between."

- [ ] **Step 2: ADR D740**, appended to §7 of the roadmap in the log's usual form:
  - **Decision:** a reel's transitions are chosen for the cuts measured in its clip, whatever the script's shot count. Cuts are paired with the script's shot changes in order; cuts past them are given every kind by code and ranked last; with no shot change in the script the model is not asked.
  - **Why:** a clip whose cuts differ from its script by one was left with no transitions at all, though its cuts are real and every other limit already keeps a transition from looking wrong.
  - **Rejected:** showing the model a frame from each side of every cut (the proper fix, a larger piece of work, kept for when the mismatch is fixed); leaving the extra cuts plain (they are real cuts of the reel).
  - **Refines:** D739, point 3. **Originated:** the finish spec, "Transitions".

- [ ] **Step 3: Check the wording is gone**

Run: `git grep -n "every cut stays plain\|Asked only when the clip's cuts match" -- docs/superpowers/specs/2026-12-30-template-reels-finish-design.md docs/database-schema.md`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add docs
git commit -m "docs(reels): transitions on the clip's real cuts (D740)"
```

---

## After the build (not a task for a subagent)

- The workflow page (`C:\tmp\reel-flow\gen.mjs`, public): the transitions step loses "plain when the cuts don't match the script" and the tags "On staging · not checked yet" on steps 15 and 19 are cleared. Published only after Cyril says to push, since the page says what is on staging.
- Cyril's check on staging: finish again a reel whose clip was left with plain cuts for a mismatch, and see transitions on it.

## Calls made in this plan, for Cyril to check

1. An extra cut may take **any** allowed transition; code picks the first allowed one that its neighbours do not have. It is not left plain.
2. Extra cuts count as less important than the cuts the model ranked, so when more than half could take one, the ranked cuts keep theirs first.
3. The board says nothing new about a mismatch. The old line ("Its cuts don't match the script's shots") goes, because nothing is held back any more.
4. A clip already finished keeps its file. It gets its transitions the next time it is finished; its preview shows plain cuts until then.
5. Caption placement (part 4) still treats a mismatched clip as one shot. That rule is not touched here.

## Not in this plan

- Showing the model the real frames around each cut.
- Working out which shots a cut sits between when the counts differ.
- Any change to the tiles, the limits, the five looks, or the kept column.
