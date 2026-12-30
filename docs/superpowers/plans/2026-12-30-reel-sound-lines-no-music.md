# A reel's Sound lines never name music — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** What a reel's board says is heard in a shot is what the clip can really have: natural sound, never music.

**Architecture:** A clip is always asked for "No music" (D707). The three prompts that write a shot's `sound` line are told so, in one shared sentence, so the board stops promising music. Nothing else changes: no music is added anywhere, and the clip request stays as it is.

**Tech Stack:** The prompt files under `src/prompts/`, Vitest.

**Spec:** Cyril, 2026-12-30: "its should be consistent if it says music then there should be music" / "the board and output should match" / "A yes remove the music". Refines D707 (`docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7).

## Global Constraints

- The clip request is not changed: it still ends "No music." on every reel (D707).
- A concept's Sound setting keeps its two values, `voice` and `music`. `music` still means "nobody speaks".
- One sentence, written once and imported by all three prompts (reusability rule): never three copies.
- What a person types into a Sound line by hand is theirs and is not rewritten.
- Reels already written keep their lines. Nothing is migrated.

## Review Focus

- A person's note asks for music ("add upbeat music here"): the shot is still written, its sound line describes a natural sound, and nothing is refused.
- A voice reel: its sound lines name no music either (its clip is also told "No music").
- A music reel's lines stay empty, as today.

---

### Task 1: The three writers describe natural sound only

**Files:**
- Create: `src/prompts/reel-sound-rule.ts`
- Modify: `src/prompts/reel-script.ts` (the `- sound:` rule), `src/prompts/reel-shot-add.ts`, `src/prompts/reel-shot-change.ts`
- Test: `src/prompts/__tests__/reel-script.test.ts`, `reel-shot-add.test.ts`, `reel-shot-change.test.ts`
- Modify: the ADR log (append D731, in place)

**Interfaces:**
- Produces: `REEL_SOUND_RULE: string` in `src/prompts/reel-sound-rule.ts`, exactly:
  `- sound: what is really heard in the shot, in a few words: the room, an action, an object (a tap running, a lid twisting, keys). Never music, a song, a beat or a soundtrack, whatever the reel's sound is and whatever a note asks: the clip is made with no music.`

- [ ] **Step 1: Write the failing tests.** In each of the three test files: the system prompt contains `REEL_SOUND_RULE`. In `reel-script.test.ts` also: the system prompt does not contain `(room sound, music, an action)`.
- [ ] **Step 2:** Run `npx vitest run src/prompts/__tests__/reel-script.test.ts src/prompts/__tests__/reel-shot-add.test.ts src/prompts/__tests__/reel-shot-change.test.ts`. Expected: FAIL (no such export; the old wording is still there).
- [ ] **Step 3: Make the change.** Create the rule. In `reel-script.ts` it replaces the existing `- sound:` line. In `reel-shot-add.ts` and `reel-shot-change.ts` it is added as one more rule line in the list (neither has a sound rule today).
- [ ] **Step 4:** Run the same command, then `npx vitest run src/prompts src/lib/reels` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Record it.** Append D731 to the ADR log: Decision (a shot's Sound line never names music; the board and the clip match), Why (Cyril's words above; D707 keeps music out of clips), Rejected (asking the video model for music: the spike found models refuse; adding music when finishing: a part of its own, not decided), Refines D707.
- [ ] **Step 6: Commit.** `git commit -m "fix(reels): a shot's Sound line never names music, so the board matches the clip"`

### Task 2: See it on staging

- [ ] **Step 1:** Full suite, `tsc`, lint on the touched files. Then stop and ask Cyril before merging to `staging` and pushing.
- [ ] **Step 2:** On staging, write a new reel from a music concept. Expected: no shot's Sound line names music. If one still does, the wording is tightened and tried again; a prompt rule is a strong nudge, not a guarantee.
