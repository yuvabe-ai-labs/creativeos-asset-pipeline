# Who is who (plan 1 of 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Script node takes one avatar per cast member, and every prompt node gets a People list
whose "In this shot" switch defaults from the saved script, reliably, and matches what is sent.

**Architecture:** One pure function, `inShotDefault`, decides the default from the script's
on-screen lists by cast id; one pure function, `resolveShotPeople`, turns a script's avatars, its
cast and the node's stored choices into the people of a shot. The server (`getPromptUpstream`,
`presenterVoiceForSeedance`) and the browser (`useShotPeople`) both call them, fed the same data:
the server reads it per request, the browser reads it once per canvas through one TanStack query.

**Tech Stack:** Next.js route handlers, Supabase (read only, no migration), TanStack Query v5,
React, Base UI shadcn primitives, Vitest.

**Spec:** [2026-12-21-multi-character-dialogue-design.md](../specs/2026-12-21-multi-character-dialogue-design.md)
§4 ("Several avatars on one script", "In this shot, per person", "How the default is worked out"),
§11, §13. ADR D657. Plans 2 (the writer) and 3 (editing) follow; `VoLine.castId` belongs to plan 2,
where the writer first reads it.

## Global Constraints

- No migration. New stored data is JSON on node data only: `presenters` on a prompt node.
- The switch is **off only when certain**: every shot of the node is traced to a script shot, none
  has the person on screen, none names them. Anything unsure is **on**.
- The default is never stored; only a hand choice is (`presenters[avatarNodeId] = { inShot }`). The
  old `presenter` key is read as the lead's choice.
- The mention check matches the whole name as words, without bracketed notes: "Woman 1 (Lead)" →
  "woman 1", which never matches "Woman 3" or "Woman 10".
- The browser and the server call the same pure functions; never re-derive the rule in a component.
- Performance: no per-card request. The script people load once per canvas
  (`/api/canvases/:cid/script-people`); avatars load through the avatar query cache, one request
  per distinct avatar, never per node.
- A Seedance voice is sent only when exactly one person is in the shot (spec §12).
- Controls are shadcn primitives from `src/components/ui/*` only (`Switch`, `Button`, `Select`).
  Lucide icons at 1.5 stroke. No em dashes in user-facing copy.
- Copy shown to people, exactly:
  - "Not linked to anyone in the script"
  - "The script doesn't say who is in these shots"
  - "On screen in S1 and S3, from the script" (labels are the script's shot labels)
  - "Not in S1 and S2; the other shots aren't in the script"
  - "S2 mentions Ramya"
  - "Not on screen in these shots. Their lines are heard, not seen."
  - "Set by you" and a "Use the script's" button
  - "Ramya has a line on camera in S2. With her switched off, it is said off-screen." (uses the
    person's name; "them" is used instead of "her" since a name says nothing about pronouns:
    "With them switched off, it is said off-screen.")
  - "Connected to this node"
  - Script node: "Not in this script's cast", "Not used: Ramya already has an avatar",
    "This script has no saved cast, so only the newest avatar is used."
- Commits: no AI attribution lines.
- Small changes are verified with `npx tsc --noEmit` and the focused tests named in each task; the
  full suite only at the end.

## File map

| File | Change | Responsibility |
|---|---|---|
| `src/lib/avatars/in-shot.ts` | create | `inShotDefault`, `mentionsName`, `inShotWhyText` (pure) |
| `src/lib/scripts/script-people-map.ts` | create | `scriptPeopleMap`, `shotsForNode` (pure) |
| `src/lib/db/script-people.ts` | create | reads: per canvas, per Script node |
| `src/app/api/canvases/[cid]/script-people/route.ts` | create | GET, one per open canvas |
| `src/services/script-people.service.ts` | create | layer 1 |
| `src/hooks/queries/script-people.ts` | create | layer 2: keys, load once, read, refresh |
| `src/lib/avatars/people.ts` | create | `resolveShotPeople`, `readPeopleSwitches`, `peopleInShot`, `lineOffWarning` (pure) |
| `src/lib/avatars/canvas.ts` | modify | `scriptAvatarNodes` replaces `presenterEdge`/`presenterAvatarId`/`replacedPresenterEdges` |
| `src/lib/avatars/presenter.ts` | modify | `seededShots` beside `seedingScriptId` |
| `src/lib/db/presenter.ts` | modify | `getScriptAvatarSources` replaces `getScriptPresenterSource` |
| `src/lib/avatars/presenter-server.ts` | modify | `loadShotPeople`, `withPeopleRows`, Seedance voice for one person |
| `src/hooks/queries/avatars.ts` | modify | `useAvatarsById` |
| `src/hooks/use-shot-people.ts` | create | replaces `src/hooks/use-shot-presenter.ts` (deleted) |
| `src/components/nodes/shot-people.tsx` | create | People list; replaces `presenter-switch.tsx` (deleted) |
| `src/components/nodes/presenter-face.tsx`, `multishot-prompt-node.tsx`, `video-gen-focus-view.tsx`, `src/hooks/use-mention-upstream.ts`, `prompt-focus-shell.tsx`, `prompt-focus-view.tsx` | modify | read `useShotPeople` |
| `src/lib/canvas-store.ts` | modify | connecting an avatar to a script no longer removes the others |
| `src/hooks/use-add-avatar-node.ts`, `src/hooks/use-add-script-node.ts` | modify | cast avatars land connected |
| `src/components/nodes/script-presenter.tsx` | modify | several people on the Script node, link to cast |
| `src/components/canvas/canvas.tsx` | modify | `useLoadScriptPeople(canvasId)` |

---

### Task 1: The default rule

**Files:**
- Create: `src/lib/avatars/in-shot.ts`
- Test: `src/lib/avatars/__tests__/in-shot.test.ts`

**Interfaces:**
- Produces:
  - `type ShotOnScreen = { label: string | null; onScreen: string[] | null; speaker: string | null; text: string }`
  - `type InShotWhy = { kind: "unlinked" } | { kind: "unknown" } | { kind: "onScreen"; labels: string[] } | { kind: "someUnknown"; notIn: string[] } | { kind: "mentioned"; label: string } | { kind: "offScreen" }`
  - `inShotDefault(args: { castId: string | null; name: string; shots: ShotOnScreen[] }): { inShot: boolean; why: InShotWhy }`
  - `mentionsName(text: string, name: string): boolean`
  - `inShotWhyText(why: InShotWhy, name: string): string`
  - `listLabels(labels: string[]): string`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/avatars/__tests__/in-shot.test.ts
import { describe, it, expect } from "vitest";
import { inShotDefault, inShotWhyText, listLabels, mentionsName, type ShotOnScreen } from "../in-shot";

const shot = (label: string | null, onScreen: string[] | null, text = "", speaker: string | null = null): ShotOnScreen =>
  ({ label, onScreen, speaker, text });

describe("inShotDefault (D657)", () => {
  it("is on when the avatar is not linked to a cast member", () => {
    expect(inShotDefault({ castId: null, name: "Ramya", shots: [shot("S1", [])] }))
      .toEqual({ inShot: true, why: { kind: "unlinked" } });
  });
  it("is on when no shot is traced to the script", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot(null, null), shot(null, null)] }))
      .toEqual({ inShot: true, why: { kind: "unknown" } });
  });
  it("is on, naming the shots, when the script puts them on screen", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", ["ramya"]), shot("S2", []), shot("S3", ["ram", "ramya"])] }))
      .toEqual({ inShot: true, why: { kind: "onScreen", labels: ["S1", "S3"] } });
  });
  it("stays on when they are in no known shot but a shot was added by hand", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", []), shot("S2", ["ram"]), shot(null, null)] }))
      .toEqual({ inShot: true, why: { kind: "someUnknown", notIn: ["S1", "S2"] } });
  });
  it("stays on when a shot's text names them but its list leaves them out", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S1", ["ram"], "Ram hands Ramya the box")] }))
      .toEqual({ inShot: true, why: { kind: "mentioned", label: "S1" } });
  });
  it("is off only when every shot is known and none has or names them", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [shot("S4", [], "A stack of sarees"), shot("S5", ["ram"], "Ram smiles")] }))
      .toEqual({ inShot: false, why: { kind: "offScreen" } });
  });
  it("is on for a node with no shots at all", () => {
    expect(inShotDefault({ castId: "ramya", name: "Ramya", shots: [] }).inShot).toBe(true);
  });
});

describe("mentionsName", () => {
  it("matches the whole name, case aside", () => {
    expect(mentionsName("Close-up on RAMYA stopping", "Ramya")).toBe(true);
  });
  it("never matches a longer word or another number", () => {
    expect(mentionsName("Ramyas bag", "Ramya")).toBe(false);
    expect(mentionsName("Woman 3 twirls", "Woman 1 (Lead)")).toBe(false);
    expect(mentionsName("Woman 10 twirls", "Woman 1 (Lead)")).toBe(false);
    expect(mentionsName("Woman 1 twirls", "Woman 1 (Lead)")).toBe(true);
  });
  it("works for names that are not in Latin letters", () => {
    expect(mentionsName("ரம்யா நிற்கிறாள்", "ரம்யா")).toBe(true);
  });
  it("never matches an empty name", () => {
    expect(mentionsName("anything", " (Lead) ")).toBe(false);
  });
});

describe("inShotWhyText", () => {
  it("says each reason in plain words", () => {
    expect(inShotWhyText({ kind: "unlinked" }, "Ramya")).toBe("Not linked to anyone in the script");
    expect(inShotWhyText({ kind: "unknown" }, "Ramya")).toBe("The script doesn't say who is in these shots");
    expect(inShotWhyText({ kind: "onScreen", labels: ["S1", "S3"] }, "Ramya")).toBe("On screen in S1 and S3, from the script");
    expect(inShotWhyText({ kind: "someUnknown", notIn: ["S1", "S2"] }, "Ramya")).toBe("Not in S1 and S2; the other shots aren't in the script");
    expect(inShotWhyText({ kind: "mentioned", label: "S2" }, "Ramya")).toBe("S2 mentions Ramya");
    expect(inShotWhyText({ kind: "offScreen" }, "Ramya")).toBe("Not on screen in these shots. Their lines are heard, not seen.");
  });
  it("lists labels once each", () => {
    expect(listLabels(["S1", "S1", "S2", "S3"])).toBe("S1, S2 and S3");
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/avatars/__tests__/in-shot.test.ts`
Expected: FAIL, "Failed to resolve import ../in-shot".

- [ ] **Step 3: Write the module**

```ts
// src/lib/avatars/in-shot.ts
// D657 — whether a person is in a prompt node's shot by default, from the saved script, by cast id.
// Pure and browser-safe: the People list and the request both call it, so the switch shows what is
// sent. Off ONLY when certain; anything unsure is on, because a face missing from a shot the person
// is in gives the wrong person, which is worse than an extra face.

/** One shot of the prompt node as the script knows it. `onScreen` is null when the shot is not
 *  traced to a script shot with an on-screen list (a cut added by hand, a pasted script).
 *  `speaker` is the script shot's `voSpeaker` (a cast id, "narrator", or null). `text` is the
 *  script shot's visual and vo, for the mention check. */
export type ShotOnScreen = { label: string | null; onScreen: string[] | null; speaker: string | null; text: string };

export type InShotWhy =
  | { kind: "unlinked" }
  | { kind: "unknown" }
  | { kind: "onScreen"; labels: string[] }
  | { kind: "someUnknown"; notIn: string[] }
  | { kind: "mentioned"; label: string }
  | { kind: "offScreen" };

export type InShotDefault = { inShot: boolean; why: InShotWhy };

const WORD = "\\p{L}\\p{M}\\p{N}";
const labelOf = (s: ShotOnScreen) => s.label ?? "this shot";

/** The cast name as words: bracketed notes dropped ("Woman 1 (Lead)" → "woman 1"). */
export function nameForMatch(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, " ").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whether `text` names the person as whole words. */
export function mentionsName(text: string, name: string): boolean {
  const n = nameForMatch(name);
  if (!n) return false;
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  return new RegExp(`(^|[^${WORD}])${escaped}($|[^${WORD}])`, "iu").test(text);
}

export function inShotDefault(args: { castId: string | null; name: string; shots: ShotOnScreen[] }): InShotDefault {
  const { castId } = args;
  if (!castId) return { inShot: true, why: { kind: "unlinked" } };
  const known = args.shots.filter((s): s is ShotOnScreen & { onScreen: string[] } => s.onScreen !== null);
  if (known.length === 0) return { inShot: true, why: { kind: "unknown" } };
  const on = known.filter((s) => s.onScreen.includes(castId));
  if (on.length > 0) return { inShot: true, why: { kind: "onScreen", labels: on.map(labelOf) } };
  if (known.length < args.shots.length) return { inShot: true, why: { kind: "someUnknown", notIn: known.map(labelOf) } };
  const named = known.find((s) => mentionsName(s.text, args.name));
  if (named) return { inShot: true, why: { kind: "mentioned", label: labelOf(named) } };
  return { inShot: false, why: { kind: "offScreen" } };
}

/** "S1", "S1 and S2", "S1, S2 and S3"; each label once. */
export function listLabels(labels: string[]): string {
  const u = [...new Set(labels)];
  return u.length <= 1 ? (u[0] ?? "") : `${u.slice(0, -1).join(", ")} and ${u[u.length - 1]}`;
}

/** The line under a person in the People list. */
export function inShotWhyText(why: InShotWhy, name: string): string {
  switch (why.kind) {
    case "unlinked": return "Not linked to anyone in the script";
    case "unknown": return "The script doesn't say who is in these shots";
    case "onScreen": return `On screen in ${listLabels(why.labels)}, from the script`;
    case "someUnknown": return `Not in ${listLabels(why.notIn)}; the other shots aren't in the script`;
    case "mentioned": return `${why.label} mentions ${name}`;
    case "offScreen": return "Not on screen in these shots. Their lines are heard, not seen.";
  }
}
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/lib/avatars/__tests__/in-shot.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/avatars/in-shot.ts src/lib/avatars/__tests__/in-shot.test.ts
git commit -m "feat(avatars): In this shot default from the script's on-screen lists (D657)"
```

---

### Task 2: Script people, once per canvas

**Files:**
- Create: `src/lib/scripts/script-people-map.ts`
- Create: `src/lib/db/script-people.ts`
- Create: `src/app/api/canvases/[cid]/script-people/route.ts`
- Create: `src/services/script-people.service.ts`
- Create: `src/hooks/queries/script-people.ts`
- Modify: `src/components/canvas/canvas.tsx:198` (load once)
- Test: `src/lib/scripts/__tests__/script-people-map.test.ts`

**Interfaces:**
- Consumes: `ShotOnScreen` (Task 1); `shotLabel` from `@/lib/scripts/storyboard`.
- Produces:
  - `type ScriptCastEntry = { id: string; name: string; avatarId: string | null; isLead: boolean }`
  - `type ScriptPeopleMap = { cast: ScriptCastEntry[]; shots: ShotOnScreen[] }`, `shots` indexed by
    the **canvas Script node's** shot index (the index `seededFrom.shotIndexes` holds).
  - `scriptPeopleMap(canvasLabels: string[], doc: { cast: unknown; shots: unknown } | null): ScriptPeopleMap | null`
  - `shotsForNode(map: ScriptPeopleMap | null, seeded: { shotIndexes: number[]; positions: number }): ShotOnScreen[]`
  - `listScriptPeopleForCanvas(canvasId: string, clientId: string): Promise<Record<string, ScriptPeopleMap>>` (key: Script node id)
  - `getScriptNodePeople(scriptNodeId: string, clientId: string): Promise<ScriptPeopleMap | null>`
  - `GET /api/canvases/:cid/script-people` → `{ people: Record<string, ScriptPeopleMap> }`
  - `scriptPeopleKeys.canvas(canvasId)`, `useLoadScriptPeople(canvasId)`, `useScriptPeople(canvasId): Record<string, ScriptPeopleMap> | undefined`, `useRefreshScriptPeople(canvasId): () => Promise<void>`

- [ ] **Step 1: Write the failing tests for the pure mapping**

```ts
// src/lib/scripts/__tests__/script-people-map.test.ts
import { describe, it, expect } from "vitest";
import { scriptPeopleMap, shotsForNode } from "../script-people-map";

const doc = {
  cast: [
    { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
    { id: "ram", name: "Ram", avatarId: null, isLead: false },
    { id: 7, name: "broken" },
  ],
  shots: [
    { visual: "Ramya at the machine", vo: "Hi", onScreen: ["ramya"], voSpeaker: "ramya" },
    { visual: "Close-up of the machine", vo: "", onScreen: [] },
    { visual: "Both laugh", vo: "Wow" },
  ],
};

describe("scriptPeopleMap (D657)", () => {
  it("keeps valid cast entries and maps canvas shots to script shots by label", () => {
    const map = scriptPeopleMap(["S1", "S2", "S3"], doc)!;
    expect(map.cast).toEqual([
      { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
      { id: "ram", name: "Ram", avatarId: null, isLead: false },
    ]);
    expect(map.shots[0]).toEqual({ label: "S1", onScreen: ["ramya"], speaker: "ramya", text: "Ramya at the machine Hi" });
    expect(map.shots[1].onScreen).toEqual([]);
    // A script shot with no on-screen list is not known.
    expect(map.shots[2].onScreen).toBeNull();
  });
  it("leaves a canvas shot whose label has no script shot unknown", () => {
    const map = scriptPeopleMap(["S1", "HOOK"], doc)!;
    expect(map.shots[1]).toEqual({ label: "HOOK", onScreen: null, speaker: null, text: "" });
  });
  it("is null without a saved script", () => {
    expect(scriptPeopleMap(["S1"], null)).toBeNull();
  });
});

describe("shotsForNode", () => {
  const map = scriptPeopleMap(["S1", "S2", "S3"], doc)!;
  it("gives one entry per node shot, from the script shot each came from", () => {
    expect(shotsForNode(map, { shotIndexes: [1, 0], positions: 2 }).map((s) => s.label)).toEqual(["S2", "S1"]);
  });
  it("leaves cuts added by hand unknown", () => {
    const shots = shotsForNode(map, { shotIndexes: [0], positions: 3 });
    expect(shots.map((s) => s.onScreen)).toEqual([["ramya"], null, null]);
  });
  it("is every shot unknown without a map", () => {
    expect(shotsForNode(null, { shotIndexes: [0, 1], positions: 2 }).every((s) => s.onScreen === null)).toBe(true);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/scripts/__tests__/script-people-map.test.ts`
Expected: FAIL, "Failed to resolve import ../script-people-map".

- [ ] **Step 3: Write the pure mapping**

```ts
// src/lib/scripts/script-people-map.ts
// D657 — who the saved script puts in each shot, by cast id, keyed to the CANVAS Script node's shot
// index (the index a Shot's or Multishot's `seededFrom.shotIndexes` holds). Pure: the canvas-wide
// read (browser) and the per-node read (server) both build it here, so they cannot disagree.
import { shotLabel } from "@/lib/scripts/storyboard";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";

export type ScriptCastEntry = { id: string; name: string; avatarId: string | null; isLead: boolean };
export type ScriptPeopleMap = { cast: ScriptCastEntry[]; shots: ShotOnScreen[] };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const UNKNOWN = (label: string | null): ShotOnScreen => ({ label, onScreen: null, speaker: null, text: "" });

export function scriptPeopleMap(canvasLabels: string[], doc: { cast: unknown; shots: unknown } | null): ScriptPeopleMap | null {
  if (!doc) return null;
  const cast = (Array.isArray(doc.cast) ? doc.cast : []).flatMap((c: any): ScriptCastEntry[] =>
    typeof c?.id === "string" && typeof c?.name === "string"
      ? [{ id: c.id, name: c.name, avatarId: typeof c.avatarId === "string" && c.avatarId ? c.avatarId : null, isLead: c.isLead === true }]
      : []);
  const docShots = Array.isArray(doc.shots) ? (doc.shots as any[]) : [];
  const shots = canvasLabels.map((label): ShotOnScreen => {
    const i = docShots.findIndex((_, k) => shotLabel(k) === label);
    const s = i >= 0 ? docShots[i] : undefined;
    if (!s) return UNKNOWN(label);
    return {
      label,
      onScreen: Array.isArray(s.onScreen) ? s.onScreen.filter((id: unknown): id is string => typeof id === "string") : null,
      speaker: str(s.voSpeaker) || null,
      text: [str(s.visual), str(s.vo)].filter(Boolean).join(" "),
    };
  });
  return { cast, shots };
}

/** One entry per shot of the prompt node's Shot or Multishot. `positions` is the Multishot's cut
 *  count, or the Shot's own `shotIndexes.length`; a position with no script shot is unknown. */
export function shotsForNode(map: ScriptPeopleMap | null, seeded: { shotIndexes: number[]; positions: number }): ShotOnScreen[] {
  return Array.from({ length: seeded.positions }, (_, k) => {
    const index = seeded.shotIndexes[k];
    const shot = map && Number.isInteger(index) ? map.shots[index] : undefined;
    return shot ?? UNKNOWN(null);
  });
}
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/lib/scripts/__tests__/script-people-map.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Write the reads**

Two queries per call, whatever the canvas size: the Script nodes with their active version's shot
labels, then their saved scripts. Same select shape as `getScriptNodeShots` (`src/lib/db/nodes.ts:188`).

```ts
// src/lib/db/script-people.ts
import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { scriptPeopleMap, type ScriptPeopleMap } from "@/lib/scripts/script-people-map";

type Row = { id: string; script_id: string | null; active: { shots: unknown } | { shots: unknown }[] | null };

function labelsOf(row: Row): string[] {
  const active = Array.isArray(row.active) ? row.active[0] : row.active;
  const shots = Array.isArray(active?.shots) ? (active!.shots as unknown[]) : [];
  return shots.map((s: any, i) => (typeof s?.label === "string" && s.label.trim() ? s.label.trim() : `S${i + 1}`));
}

async function load(clientId: string, filter: { canvasId: string } | { scriptNodeId: string }): Promise<Record<string, ScriptPeopleMap>> {
  const supabase = createServerSupabase();
  let q = supabase
    .from("nodes")
    .select("id, script_id:data->assets->>scriptId, active:node_versions!nodes_active_version_fk(shots:output->visual_script->shots), canvases!inner(client_id)")
    .eq("type", "script")
    .eq("canvases.client_id", clientId);
  q = "canvasId" in filter ? q.eq("canvas_id", filter.canvasId) : q.eq("id", filter.scriptNodeId);
  const { data: nodes, error } = await q;
  if (error) throw error;
  const rows = (nodes ?? []) as unknown as Row[];
  const scriptIds = [...new Set(rows.map((r) => r.script_id).filter((x): x is string => typeof x === "string" && !!x))];
  if (scriptIds.length === 0) return {};
  // Only the cast and the shots: never the whole doc.
  const { data: scripts, error: sErr } = await supabase
    .from("client_scripts")
    .select("id, cast:doc->cast, shots:doc->shots")
    .in("id", scriptIds)
    .eq("client_id", clientId);
  if (sErr) throw sErr;
  const docOf = new Map(((scripts ?? []) as Array<{ id: string; cast: unknown; shots: unknown }>).map((s) => [s.id, s]));
  const out: Record<string, ScriptPeopleMap> = {};
  for (const r of rows) {
    const map = scriptPeopleMap(labelsOf(r), r.script_id ? docOf.get(r.script_id) ?? null : null);
    if (map) out[r.id] = map;
  }
  return out;
}

/** D657 — every Script node on the canvas that came from a saved script: its cast and who is on screen. */
export function listScriptPeopleForCanvas(canvasId: string, clientId: string): Promise<Record<string, ScriptPeopleMap>> {
  return load(clientId, { canvasId });
}

/** D657 — the same for one Script node, for a request. Null when it did not come from a saved script. */
export async function getScriptNodePeople(scriptNodeId: string, clientId: string): Promise<ScriptPeopleMap | null> {
  return (await load(clientId, { scriptNodeId }))[scriptNodeId] ?? null;
}
```

Check the import path of `createServerSupabase` against `src/lib/db/scripts.ts` and use the same.

- [ ] **Step 6: Write the route, the service and the query file**

```ts
// src/app/api/canvases/[cid]/script-people/route.ts
import { listScriptPeopleForCanvas } from "@/lib/db/script-people";
import { apiOk, withCanvas, withTryCatch } from "@/lib/api/route-helpers";

// D657 — who each script on this canvas puts in each shot, and its cast's avatars. One request per
// open canvas, whatever its size; refreshed only when a script lands or a cast member is linked.
export async function GET(req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "view" }, async (canvasId, canvas) =>
    withTryCatch("Failed to load the script's people", async () =>
      apiOk({ people: await listScriptPeopleForCanvas(canvasId, canvas.client_id) })),
  );
}
```

```ts
// src/services/script-people.service.ts
import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";
import { readJson } from "./read-json";

class ScriptPeopleService {
  /** GET /api/canvases/:cid/script-people — by Script node id. */
  async list(canvasId: string): Promise<Record<string, ScriptPeopleMap>> {
    const res = await fetch(`/api/canvases/${canvasId}/script-people`);
    const json = await readJson<{ people?: Record<string, ScriptPeopleMap> }>(res, "Could not load who is in the shots.");
    return json.people ?? {};
  }
}

export const scriptPeopleService = new ScriptPeopleService();
```

```ts
// src/hooks/queries/script-people.ts
"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { scriptPeopleService } from "@/services/script-people.service";

// D657 — loaded ONCE per canvas by the canvas itself; every prompt node reads the cache. A failed
// read leaves the switches on their unsure default (on), never off.
export const scriptPeopleKeys = {
  canvas: (canvasId: string) => ["script-people", canvasId] as const,
};

const query = (canvasId: string) => ({
  queryKey: scriptPeopleKeys.canvas(canvasId),
  queryFn: () => scriptPeopleService.list(canvasId),
  staleTime: Infinity,
});

export function useLoadScriptPeople(canvasId: string) {
  return useQuery({ ...query(canvasId), enabled: !!canvasId, retry: 1 });
}

/** Read the cache: never fetches. */
export function useScriptPeople(canvasId: string) {
  return useQuery({ ...query(canvasId), enabled: false }).data;
}

/** After a script lands on the canvas or a cast member is linked to an avatar. */
export function useRefreshScriptPeople(canvasId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: scriptPeopleKeys.canvas(canvasId) }),
    [queryClient, canvasId],
  );
}
```

In `src/components/canvas/canvas.tsx`, under `useLoadPictureNames(canvasId);`:

```tsx
  // D657 — who each script puts in each shot: one request for the whole canvas.
  useLoadScriptPeople(canvasId);
```

and add `import { useLoadScriptPeople } from "@/hooks/queries/script-people";`.

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/scripts/script-people-map.ts src/lib/scripts/__tests__/script-people-map.test.ts src/lib/db/script-people.ts "src/app/api/canvases/[cid]/script-people/route.ts" src/services/script-people.service.ts src/hooks/queries/script-people.ts src/components/canvas/canvas.tsx
git commit -m "feat(scripts): who each script puts in each shot, read once per canvas (D657)"
```

---

### Task 3: The people of a shot

**Files:**
- Create: `src/lib/avatars/people.ts`
- Modify: `src/lib/avatars/presenter.ts` (add `seededShots`)
- Modify: `src/lib/avatars/canvas.ts` (add `scriptAvatarNodes`)
- Test: `src/lib/avatars/__tests__/people.test.ts`, `src/lib/avatars/__tests__/canvas.test.ts`, `src/lib/avatars/__tests__/presenter.test.ts`

**Interfaces:**
- Consumes: `inShotDefault`, `InShotWhy`, `ShotOnScreen` (Task 1); `ScriptPeopleMap` (Task 2); `readPresenterSwitch` (existing, `presenter.ts`).
- Produces:
  - `type ScriptAvatar = { avatarNodeId: string; avatarId: string; name: string }` (newest edge first)
  - `type PersonStatus = "used" | "duplicate" | "noCast"`
  - `type ShotPerson = { avatarNodeId: string; avatarId: string; name: string; castId: string | null; castName: string | null; isLead: boolean; status: PersonStatus; inShot: boolean; chosen: boolean; why: InShotWhy }`
  - `readPeopleSwitches(data: Record<string, unknown>): Record<string, { inShot: boolean }>`
  - `resolveShotPeople(args: { avatars: ScriptAvatar[]; people: ScriptPeopleMap | null; shots: ShotOnScreen[]; promptData: Record<string, unknown> }): ShotPerson[]` (lead first, then newest first)
  - `peopleInShot(people: ShotPerson[]): ShotPerson[]` (status "used" and in the shot)
  - `lineOffWarning(person: ShotPerson, shots: ShotOnScreen[]): string | null`
  - `seededShots(rows: readonly PresenterRowInput[]): { scriptNodeId: string; shotIndexes: number[]; positions: number } | null`
  - `scriptAvatarNodes(scriptId: string, nodes: readonly AppNode[], edges: readonly Edge[]): Array<{ avatarNodeId: string; avatarId: string }>` (newest edge first)

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/avatars/__tests__/people.test.ts
import { describe, it, expect } from "vitest";
import { lineOffWarning, peopleInShot, readPeopleSwitches, resolveShotPeople, type ScriptAvatar } from "../people";
import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";
import type { ShotOnScreen } from "../in-shot";

const people: ScriptPeopleMap = {
  cast: [
    { id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true },
    { id: "ram", name: "Ram", avatarId: "a-ram", isLead: false },
  ],
  shots: [],
};
const shots: ShotOnScreen[] = [
  { label: "S5", onScreen: ["ram"], speaker: "ram", text: "Ram points at the machine" },
  { label: "S6", onScreen: [], speaker: "ram", text: "Close-up of the machine" },
];
const ram: ScriptAvatar = { avatarNodeId: "n-ram", avatarId: "a-ram", name: "Ram" };
const ramya: ScriptAvatar = { avatarNodeId: "n-ramya", avatarId: "a-ramya", name: "Ramya" };

describe("resolveShotPeople (D657)", () => {
  it("gives each script avatar its cast member and default, lead first", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: {} });
    expect(out.map((p) => [p.avatarNodeId, p.castId, p.isLead, p.status, p.inShot])).toEqual([
      ["n-ramya", "ramya", true, "used", false],
      ["n-ram", "ram", false, "used", true],
    ]);
  });
  it("keeps the newest avatar of a cast member and marks the older one not used", () => {
    const older: ScriptAvatar = { avatarNodeId: "n-ram-old", avatarId: "a-ram", name: "Ram" };
    const out = resolveShotPeople({ avatars: [ram, older], people, shots, promptData: {} });
    expect(out.find((p) => p.avatarNodeId === "n-ram-old")!.status).toBe("duplicate");
    expect(peopleInShot(out).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
  it("leaves an avatar the cast does not have on, as not linked", () => {
    const stranger: ScriptAvatar = { avatarNodeId: "n-x", avatarId: "a-x", name: "Priya" };
    const p = resolveShotPeople({ avatars: [stranger], people, shots, promptData: {} })[0];
    expect([p.castId, p.status, p.inShot, p.why.kind]).toEqual([null, "used", true, "unlinked"]);
  });
  it("uses only the newest avatar when the script has no saved cast, as before", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people: null, shots, promptData: {} });
    expect(out.map((p) => [p.avatarNodeId, p.status, p.inShot])).toEqual([["n-ram", "used", true], ["n-ramya", "noCast", true]]);
    expect(peopleInShot(out).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
  it("lets a hand choice win, per person", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: { presenters: { "n-ramya": { inShot: true } } } });
    expect(out.find((p) => p.avatarNodeId === "n-ramya")).toMatchObject({ inShot: true, chosen: true });
    expect(out.find((p) => p.avatarNodeId === "n-ram")).toMatchObject({ inShot: true, chosen: false });
  });
  it("reads an old node's single switch as the lead's choice", () => {
    const out = resolveShotPeople({ avatars: [ram, ramya], people, shots, promptData: { presenter: { inShot: true } } });
    expect(out.find((p) => p.isLead)).toMatchObject({ avatarNodeId: "n-ramya", inShot: true, chosen: true });
    expect(out.find((p) => !p.isLead)!.chosen).toBe(false);
  });
});

describe("readPeopleSwitches", () => {
  it("keeps only well-formed choices", () => {
    expect(readPeopleSwitches({ presenters: { a: { inShot: false }, b: { inShot: "yes" }, c: null } })).toEqual({ a: { inShot: false } });
    expect(readPeopleSwitches({})).toEqual({});
  });
});

describe("lineOffWarning", () => {
  it("warns when a person switched off has a line on camera in these shots", () => {
    const [ramP] = resolveShotPeople({ avatars: [ram], people, shots, promptData: { presenters: { "n-ram": { inShot: false } } } });
    expect(lineOffWarning(ramP, shots)).toBe("Ram has a line on camera in S5. With them switched off, it is said off-screen.");
  });
  it("says nothing when the person is in the shot or only speaks off-screen", () => {
    const [ramP] = resolveShotPeople({ avatars: [ram], people, shots, promptData: {} });
    expect(lineOffWarning(ramP, shots)).toBeNull();
    const offOnly = [{ label: "S6", onScreen: [], speaker: "ram", text: "" }];
    const [off] = resolveShotPeople({ avatars: [ram], people, shots: offOnly, promptData: { presenters: { "n-ram": { inShot: false } } } });
    expect(lineOffWarning(off, offOnly)).toBeNull();
  });
});
```

Append to `src/lib/avatars/__tests__/presenter.test.ts`:

```ts
import { seededShots } from "../presenter";

describe("seededShots (D657)", () => {
  it("reads a Multishot's script, shot indexes and cut count", () => {
    expect(seededShots([{ nodeId: "m", type: "multishot", data: { seededFrom: { scriptNodeId: "s", shotIndexes: [4, 5] }, cuts: [{}, {}, {}] } }]))
      .toEqual({ scriptNodeId: "s", shotIndexes: [4, 5], positions: 3 });
  });
  it("reads a Shot's shot indexes as its positions", () => {
    expect(seededShots([{ nodeId: "x", type: "shot", data: { seededFrom: { scriptNodeId: "s", shotIndexes: [2, 3] } } }]))
      .toEqual({ scriptNodeId: "s", shotIndexes: [2, 3], positions: 2 });
  });
  it("is null when nothing was seeded from a script", () => {
    expect(seededShots([{ nodeId: "f", type: "file", data: {} }])).toBeNull();
  });
});
```

Append to `src/lib/avatars/__tests__/canvas.test.ts` (use the node and edge builders already in that
file; if it has none, build plain `{ id, type, position: { x: 0, y: 0 }, data }` nodes and
`{ id, source, target }` edges cast `as never`):

```ts
import { scriptAvatarNodes } from "../canvas";

describe("scriptAvatarNodes (D657)", () => {
  it("lists every avatar connected to the script, newest edge first", () => {
    const nodes = [
      { id: "s", type: "script", position: { x: 0, y: 0 }, data: {} },
      { id: "n1", type: "avatar", position: { x: 0, y: 0 }, data: { avatarId: "a1" } },
      { id: "n2", type: "avatar", position: { x: 0, y: 0 }, data: { avatarId: "a2" } },
      { id: "f", type: "file", position: { x: 0, y: 0 }, data: {} },
    ] as never;
    const edges = [{ id: "e1", source: "n1", target: "s" }, { id: "e2", source: "f", target: "s" }, { id: "e3", source: "n2", target: "s" }] as never;
    expect(scriptAvatarNodes("s", nodes, edges)).toEqual([{ avatarNodeId: "n2", avatarId: "a2" }, { avatarNodeId: "n1", avatarId: "a1" }]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/avatars/__tests__/people.test.ts src/lib/avatars/__tests__/presenter.test.ts src/lib/avatars/__tests__/canvas.test.ts`
Expected: FAIL, missing `../people`, `seededShots` and `scriptAvatarNodes`.

- [ ] **Step 3: Write `people.ts`**

```ts
// src/lib/avatars/people.ts
// D657 — the people of a prompt node's shot: every avatar the script brings, each joined to its cast
// member by avatar id, with the In this shot default and the operator's choice. Pure: the server
// (getPromptUpstream, the Seedance voice) and the browser (useShotPeople) call it with the same data.
import { inShotDefault, listLabels, type InShotWhy, type ShotOnScreen } from "./in-shot";
import { readPresenterSwitch } from "./presenter";
import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";

export type ScriptAvatar = { avatarNodeId: string; avatarId: string; name: string };
/** used: sent when in the shot. duplicate: another avatar of the same cast member is newer.
 *  noCast: the script has no saved cast, so only its newest avatar is used (as before D657). */
export type PersonStatus = "used" | "duplicate" | "noCast";
export type ShotPerson = {
  avatarNodeId: string;
  avatarId: string;
  name: string;
  castId: string | null;
  castName: string | null;
  isLead: boolean;
  status: PersonStatus;
  inShot: boolean;
  /** The operator set the switch; otherwise `inShot` is the script's default. */
  chosen: boolean;
  why: InShotWhy;
};

export function readPeopleSwitches(data: Record<string, unknown>): Record<string, { inShot: boolean }> {
  const raw = data.presenters;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, { inShot: boolean }> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const inShot = (v as { inShot?: unknown } | null)?.inShot;
    if (typeof inShot === "boolean") out[id] = { inShot };
  }
  return out;
}

export function resolveShotPeople(args: {
  avatars: ScriptAvatar[];
  people: ScriptPeopleMap | null;
  shots: ShotOnScreen[];
  promptData: Record<string, unknown>;
}): ShotPerson[] {
  const { avatars, people, shots, promptData } = args;
  const hasCast = !!people && people.cast.length > 0;
  const switches = readPeopleSwitches(promptData);
  const legacy = readPresenterSwitch(promptData.presenter);
  const seen = new Set<string>();

  const rows = avatars.map((a, i) => {
    const member = hasCast ? people!.cast.find((c) => c.avatarId === a.avatarId) ?? null : null;
    const status: PersonStatus = !hasCast ? (i === 0 ? "used" : "noCast") : member && seen.has(member.id) ? "duplicate" : "used";
    if (member) seen.add(member.id);
    const d = inShotDefault({ castId: member?.id ?? null, name: member?.name ?? a.name, shots });
    return { a, member, status, d };
  });
  const leadIndex = Math.max(0, rows.findIndex((r) => r.member?.isLead && r.status === "used"));

  const out = rows.map(({ a, member, status, d }, i): ShotPerson => {
    const isLead = i === leadIndex;
    const stored = switches[a.avatarNodeId] ?? (isLead ? legacy : undefined);
    return {
      avatarNodeId: a.avatarNodeId,
      avatarId: a.avatarId,
      name: a.name,
      castId: member?.id ?? null,
      castName: member?.name ?? null,
      isLead,
      status,
      inShot: stored ? stored.inShot : d.inShot,
      chosen: Boolean(stored),
      why: d.why,
    };
  });
  return [...out.filter((p) => p.isLead), ...out.filter((p) => !p.isLead)];
}

export function peopleInShot(people: ShotPerson[]): ShotPerson[] {
  return people.filter((p) => p.status === "used" && p.inShot);
}

/** D657 — a person switched off who has a line on camera in these shots: the line goes off-screen. */
export function lineOffWarning(person: ShotPerson, shots: ShotOnScreen[]): string | null {
  if (person.inShot || !person.castId) return null;
  const labels = shots
    .filter((s) => s.speaker === person.castId && s.onScreen?.includes(person.castId!))
    .map((s) => s.label ?? "this shot");
  if (labels.length === 0) return null;
  return `${person.name} has a line on camera in ${listLabels(labels)}. With them switched off, it is said off-screen.`;
}
```

- [ ] **Step 4: Add `seededShots` to `presenter.ts`**

Below `seedingScriptId` (`src/lib/avatars/presenter.ts:18-25`):

```ts
/** D657 — the script shots the prompt node's Shot or Multishot came from, and how many shots the
 *  node has: a Multishot's cut count (cuts added by hand have no script shot), a Shot's indexes. */
export function seededShots(rows: readonly PresenterRowInput[]): { scriptNodeId: string; shotIndexes: number[]; positions: number } | null {
  for (const row of rows) {
    if (!SEEDED_TYPES.has(row.type)) continue;
    const seeded = row.data.seededFrom as { scriptNodeId?: unknown; shotIndexes?: unknown } | undefined;
    if (typeof seeded?.scriptNodeId !== "string" || !seeded.scriptNodeId) continue;
    const shotIndexes = Array.isArray(seeded.shotIndexes) ? seeded.shotIndexes.filter((i): i is number => Number.isInteger(i)) : [];
    const cuts = Array.isArray(row.data.cuts) ? row.data.cuts.length : 0;
    return { scriptNodeId: seeded.scriptNodeId, shotIndexes, positions: row.type === "multishot" ? cuts : shotIndexes.length };
  }
  return null;
}
```

- [ ] **Step 5: Add `scriptAvatarNodes` to `canvas.ts`**

Beside `presenterEdge` (`src/lib/avatars/canvas.ts:81`); Task 6 removes the old helpers once nothing uses them.

```ts
/** D657 — every avatar connected to the script, newest edge first. A script has one avatar per cast
 *  member; which avatar is whom is decided by `resolveShotPeople`, not here. */
export function scriptAvatarNodes(scriptId: string, nodes: readonly AppNode[], edges: readonly Edge[]): Array<{ avatarNodeId: string; avatarId: string }> {
  const byId = new Map(nodes.filter((n) => n.type === "avatar").map((n) => [n.id, n]));
  const out: Array<{ avatarNodeId: string; avatarId: string }> = [];
  for (let i = edges.length - 1; i >= 0; i -= 1) {
    const e = edges[i];
    if (e.target !== scriptId) continue;
    const avatarId = (byId.get(e.source)?.data as { avatarId?: unknown } | undefined)?.avatarId;
    if (typeof avatarId === "string" && avatarId && !out.some((o) => o.avatarNodeId === e.source)) out.push({ avatarNodeId: e.source, avatarId });
  }
  return out;
}
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run src/lib/avatars/__tests__/people.test.ts src/lib/avatars/__tests__/presenter.test.ts src/lib/avatars/__tests__/canvas.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/avatars/people.ts src/lib/avatars/presenter.ts src/lib/avatars/canvas.ts src/lib/avatars/__tests__/people.test.ts src/lib/avatars/__tests__/presenter.test.ts src/lib/avatars/__tests__/canvas.test.ts
git commit -m "feat(avatars): the people of a shot, one per cast member, with a choice each (D657)"
```

---

### Task 4: The request sends every person in the shot

**Files:**
- Modify: `src/lib/db/presenter.ts:33-59` (`getScriptAvatarSources` replaces `getScriptPresenterSource`)
- Modify: `src/lib/avatars/presenter-server.ts:15-52, 79, 147-167`
- Test: `src/lib/avatars/__tests__/presenter-server.test.ts`

**Interfaces:**
- Consumes: `resolveShotPeople`, `peopleInShot`, `ShotPerson`, `seededShots` (Task 3); `getScriptNodePeople`, `shotsForNode` (Task 2).
- Produces:
  - `getScriptAvatarSources(scriptNodeId: string): Promise<Array<{ avatarNodeId: string; avatarId: string }>>` (newest first)
  - `type ShotPersonWithAvatar = ShotPerson & { avatar: Avatar }`
  - `loadShotPeople(promptNodeId: string, ups: readonly UpstreamOutput[]): Promise<ShotPersonWithAvatar[]>`
  - `withPeopleRows(ups: UpstreamOutput[], people: ShotPersonWithAvatar[]): UpstreamOutput[]`
  - `presenterVoiceForSeedance` keeps its signature; returns null unless exactly one person is in the shot.
  - Removed: `ShotPresenter`, `loadPresenterForPromptNode`, `withPresenterRow`, `getScriptPresenterSource`.

- [ ] **Step 1: Update the existing test mocks, then write the failing tests**

In `src/lib/avatars/__tests__/presenter-server.test.ts`:
- Replace the `@/lib/db/presenter` mock with
  `vi.mock("@/lib/db/presenter", () => ({ getNodeClientAndData: vi.fn(), getScriptAvatarSources: vi.fn() }));`
- Add `vi.mock("@/lib/db/script-people", () => ({ getScriptNodePeople: vi.fn() }));` and import it.
- In `beforeEach`: `vi.mocked(getScriptAvatarSources).mockResolvedValue([{ avatarNodeId: "avatar-node-1", avatarId: "a1" }]);`
  and `vi.mocked(getScriptNodePeople).mockResolvedValue(null);` (no saved cast: exactly today's behaviour).
- Every `getScriptPresenterSource).mockResolvedValue(null)` becomes `getScriptAvatarSources).mockResolvedValue([])`.
- Tests that import `loadPresenterForPromptNode` switch to `loadShotPeople`, reading `people[0].inShot` and
  `people[0].avatar` where they read `presenter.inShot` and `presenter.avatar`.

Then add:

```ts
describe("several people from one script (D657)", () => {
  const ram = makeAvatar({ id: "a-ram", name: "Ram" });
  const ramya = makeAvatar({ id: "a-ramya", name: "Ramya" });
  const multishot = {
    nodeId: "ms-1", type: "multishot", activeOutput: null, versionId: null,
    data: { seededFrom: { scriptNodeId: "script-1", shotIndexes: [0, 1] }, cuts: [{}, {}] },
  };
  beforeEach(() => {
    vi.mocked(getScriptAvatarSources).mockResolvedValue([
      { avatarNodeId: "n-ram", avatarId: "a-ram" },
      { avatarNodeId: "n-ramya", avatarId: "a-ramya" },
    ]);
    vi.mocked(getAvatar).mockImplementation(async (_c: string, id: string) => (id === "a-ram" ? ram : ramya) as never);
    // Only the prompt node has the Multishot upstream; the Multishot itself has no inputs.
    vi.mocked(getUpstreamOutputs).mockImplementation(async (id: string) => (id === "prompt-1" ? [multishot] : []) as never);
  });

  it("sends everyone the script puts on screen, lead first", async () => {
    vi.mocked(getScriptNodePeople).mockResolvedValue({
      cast: [{ id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true }, { id: "ram", name: "Ram", avatarId: "a-ram", isLead: false }],
      shots: [
        { label: "S5", onScreen: ["ramya", "ram"], speaker: "ram", text: "" },
        { label: "S6", onScreen: ["ram"], speaker: "ram", text: "" },
      ],
    });
    const ups = await getPromptUpstream("prompt-1");
    expect(ups.filter((u) => u.data.presenter === true).map((u) => u.nodeId)).toEqual(["n-ramya", "n-ram"]);
  });

  it("leaves out someone the script keeps out of every shot", async () => {
    vi.mocked(getScriptNodePeople).mockResolvedValue({
      cast: [{ id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true }, { id: "ram", name: "Ram", avatarId: "a-ram", isLead: false }],
      shots: [{ label: "S5", onScreen: ["ram"], speaker: "ram", text: "" }, { label: "S6", onScreen: [], speaker: "ram", text: "" }],
    });
    const ups = await getPromptUpstream("prompt-1");
    expect(ups.filter((u) => u.data.presenter === true).map((u) => u.nodeId)).toEqual(["n-ram"]);
  });

  it("gives Seedance a voice only when exactly one person is in the shot", async () => {
    vi.mocked(getScriptNodePeople).mockResolvedValue({
      cast: [{ id: "ramya", name: "Ramya", avatarId: "a-ramya", isLead: true }, { id: "ram", name: "Ram", avatarId: "a-ram", isLead: false }],
      shots: [{ label: "S5", onScreen: ["ramya", "ram"], speaker: "ram", text: "" }, { label: "S6", onScreen: [], speaker: null, text: "" }],
    });
    expect(await presenterVoiceForSeedance("prompt-1", [multishot] as never)).toBeNull();
  });

  it("treats a failed script read as unsure: the newest avatar, in the shot", async () => {
    vi.mocked(getScriptNodePeople).mockRejectedValue(new Error("down"));
    const people = await loadShotPeople("prompt-1", [multishot] as never);
    expect(people.filter((p) => p.status === "used" && p.inShot).map((p) => p.avatarNodeId)).toEqual(["n-ram"]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/avatars/__tests__/presenter-server.test.ts`
Expected: FAIL (missing exports `getScriptAvatarSources`, `loadShotPeople`).

- [ ] **Step 3: Replace `getScriptPresenterSource` in `src/lib/db/presenter.ts`**

```ts
/** D657 — every avatar connected to the Script node, newest edge first. Which one is whom is the
 *  cast's call (`resolveShotPeople`); a script with no saved cast still uses only the first. */
export async function getScriptAvatarSources(scriptNodeId: string): Promise<Array<{ avatarNodeId: string; avatarId: string }>> {
  const supabase = createServerSupabase();
  const { data: edges, error: edgeErr } = await supabase
    .from("edges")
    .select("source_node_id")
    .eq("target_node_id", scriptNodeId)
    .order("created_at", { ascending: false });
  if (edgeErr) throw edgeErr;
  const sourceIds = ((edges ?? []) as { source_node_id: string }[]).map((e) => e.source_node_id);
  if (sourceIds.length === 0) return [];
  const { data: nodes, error: nodeErr } = await supabase.from("nodes").select("id, data").in("id", sourceIds).eq("type", "avatar");
  if (nodeErr) throw nodeErr;
  const byId = new Map(((nodes ?? []) as { id: string; data: Record<string, unknown> | null }[]).map((n) => [n.id, n]));
  return [...new Set(sourceIds)].flatMap((id) => {
    const avatarId = byId.get(id)?.data?.avatarId;
    return typeof avatarId === "string" && avatarId ? [{ avatarNodeId: id, avatarId }] : [];
  });
}
```

- [ ] **Step 4: Replace the presenter in `presenter-server.ts`**

Replace `ShotPresenter`, `loadPresenterForPromptNode` and `withPresenterRow` (lines 15-52) with:

```ts
export type ShotPersonWithAvatar = ShotPerson & { avatar: Avatar };

/** D657 — the people the script that seeded this prompt node's Shot or Multishot brings, with the
 *  In this shot default and the operator's choice. A failed read of the script's people is unsure,
 *  never "nobody": it falls back to the newest avatar, in the shot (as before D657). */
export async function loadShotPeople(promptNodeId: string, ups: readonly UpstreamOutput[]): Promise<ShotPersonWithAvatar[]> {
  const seeded = seededShots(ups);
  if (!seeded) return [];
  const owner = await getNodeClientAndData(promptNodeId);
  if (!owner) return [];
  const [sources, people] = await Promise.all([
    getScriptAvatarSources(seeded.scriptNodeId),
    getScriptNodePeople(seeded.scriptNodeId, owner.clientId).catch((e) => {
      console.error("[shot-people]", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  if (sources.length === 0) return [];
  const avatars = await Promise.all(sources.map((s) => getAvatar(owner.clientId, s.avatarId)));
  const found = sources.flatMap((s, i) => (avatars[i] ? [{ ...s, avatar: avatars[i]! }] : []));
  const resolved = resolveShotPeople({
    avatars: found.map((f) => ({ avatarNodeId: f.avatarNodeId, avatarId: f.avatarId, name: f.avatar.name })),
    people,
    shots: shotsForNode(people, seeded),
    promptData: owner.data,
  });
  return resolved.map((p) => ({ ...p, avatar: found.find((f) => f.avatarNodeId === p.avatarNodeId)!.avatar }));
}

/** The upstream with a virtual row (front, then sheet) for each person in the shot not already wired
 *  in. With one person, the script's on-camera speaker is renamed as them (`withAvatarAsSpeaker`),
 *  as before; with two or more, names stay as the script has them. */
export function withPeopleRows(ups: UpstreamOutput[], people: ShotPersonWithAvatar[]): UpstreamOutput[] {
  const inShot = peopleInShot(people).filter((p) => !ups.some((u) => u.nodeId === p.avatarNodeId)) as ShotPersonWithAvatar[];
  if (inShot.length === 0) return ups;
  const alone = inShot.length === 1;
  // D308 — the front, then the profile sheet when there is one.
  const rows = inShot.flatMap((p) => presenterUpstreamRows(p.avatarNodeId, p.avatar, alone || p.isLead));
  if (rows.length === 0) return ups;
  return [...(alone ? withAvatarAsSpeaker(ups, inShot[0].avatar.name) : ups), ...rows];
}
```

In `getPromptUpstream` (line 79):

```ts
  const withPresenter = withPeopleRows(ups, await loadShotPeople(nodeId, ups));
```

In `presenterVoiceForSeedance` (lines 155-157):

```ts
  // D657 §12 — a voice is applied for one speaker only: with two people in the shot, the model's own
  // voices are kept until applying several is decided.
  const inShot = peopleInShot(await loadShotPeople(promptNodeId, promptUps)) as ShotPersonWithAvatar[];
  if (inShot.length !== 1) return null;
  const { avatar } = inShot[0];
```

Imports: drop `getScriptPresenterSource`, `presenterInShot`, `readPresenterSwitch`, `seedingScriptId`;
add `getScriptAvatarSources` from `@/lib/db/presenter`, `getScriptNodePeople` from
`@/lib/db/script-people`, `shotsForNode` from `@/lib/scripts/script-people-map`, `seededShots` from
`./presenter`, and `resolveShotPeople`, `peopleInShot`, `type ShotPerson` from `./people`.

- [ ] **Step 5: Run the tests to see them pass, then type-check**

Run: `npx vitest run src/lib/avatars/__tests__/presenter-server.test.ts src/app/api/nodes`
Expected: PASS. (The second path catches routes that mock the presenter module.)

Run: `npx tsc --noEmit`
Expected: errors only in the browser files Task 5 changes (`use-shot-presenter` consumers still
compile, since nothing there changed yet). If a route still imports `loadPresenterForPromptNode`,
switch it to `loadShotPeople` in this task.

- [ ] **Step 6: Commit**

```bash
git add src/lib/db/presenter.ts src/lib/avatars/presenter-server.ts src/lib/avatars/__tests__/presenter-server.test.ts
git commit -m "feat(avatars): a prompt sends every person the script puts in its shot (D657)"
```

---

### Task 5: The browser reads the same people

**Files:**
- Modify: `src/hooks/queries/avatars.ts` (add `useAvatarsById`)
- Create: `src/hooks/use-shot-people.ts`
- Delete: `src/hooks/use-shot-presenter.ts`
- Modify: `src/components/nodes/presenter-face.tsx`, `src/components/nodes/multishot-prompt-node.tsx:69-70`,
  `src/hooks/use-mention-upstream.ts:55-73`, `src/components/nodes/video-gen-focus-view.tsx:574-575, 1488-1497`

**Interfaces:**
- Consumes: `resolveShotPeople`, `peopleInShot`, `ShotPerson`, `seededShots`, `scriptAvatarNodes` (Task 3);
  `useScriptPeople`, `shotsForNode` (Task 2).
- Produces:
  - `useAvatarsById(clientId: string, ids: string[]): Map<string, Avatar>` (same keys and fetcher as `useAvatar`)
  - `type ShotPersonView = ShotPerson & { avatar: Avatar }`
  - `useShotPeople(promptNodeId: string | null | undefined): { people: ShotPersonView[]; shots: ShotOnScreen[] }`

- [ ] **Step 1: Add `useAvatarsById`**

In `src/hooks/queries/avatars.ts`, beside `useAvatar`:

```ts
/** D657 — several avatars by id, each its own cached detail (the same key as `useAvatar`), so a
 *  canvas makes one request per distinct avatar, never one per node. Missing ones are left out. */
export function useAvatarsById(clientId: string, ids: string[]): Map<string, Avatar> {
  const queryClient = useQueryClient();
  const results = useQueries({
    queries: ids.map((avatarId) => ({
      queryKey: avatarKeys.detail(clientId, avatarId),
      queryFn: () => avatarsService.get(clientId, avatarId),
      enabled: Boolean(clientId && avatarId),
      initialData: () => queryClient.getQueryData<Avatar[]>(avatarKeys.list(clientId))?.find((a) => a.id === avatarId),
      initialDataUpdatedAt: () => queryClient.getQueryState(avatarKeys.list(clientId))?.dataUpdatedAt,
      retry: (failures: number, error: unknown) => !isNotFound(error) && failures < 1,
    })),
  });
  return useMemo(() => new Map(results.flatMap((r, i) => (r.data ? [[ids[i], r.data] as const] : []))), [results, ids]);
}
```

Add `useQueries` to the `@tanstack/react-query` import and `useMemo` from `react`.

- [ ] **Step 2: Write `useShotPeople`**

```ts
// src/hooks/use-shot-people.ts
"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useAvatarsById } from "@/hooks/queries/avatars";
import { useScriptPeople } from "@/hooks/queries/script-people";
import { scriptAvatarNodes } from "@/lib/avatars/canvas";
import { seededShots, type PresenterRowInput } from "@/lib/avatars/presenter";
import { resolveShotPeople, type ShotPerson } from "@/lib/avatars/people";
import { shotsForNode } from "@/lib/scripts/script-people-map";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";
import type { Avatar } from "@/lib/avatars/schema";

export type ShotPersonView = ShotPerson & { avatar: Avatar };

const EMPTY = { people: [] as ShotPersonView[], shots: [] as ShotOnScreen[] };

// D657 — the people of a prompt node's shot, read from the canvas and the canvas-wide script people
// query, through the same pure rules the request uses (`resolveShotPeople`), so the People list and
// the faces show what generation sends. Makes no request of its own.
export function useShotPeople(promptNodeId: string | null | undefined): { people: ShotPersonView[]; shots: ShotOnScreen[] } {
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const clientId = useClientId();
  const maps = useScriptPeople(useCanvasId());

  const found = useMemo(() => {
    if (!promptNodeId) return null;
    const node = nodes.find((n) => n.id === promptNodeId);
    if (!node) return null;
    const sources = new Set(edges.filter((e) => e.target === promptNodeId).map((e) => e.source));
    const rows: PresenterRowInput[] = nodes
      .filter((n) => sources.has(n.id))
      .map((n) => ({ nodeId: n.id, type: n.type ?? "", data: n.data as Record<string, unknown> }));
    const seeded = seededShots(rows);
    if (!seeded) return null;
    const avatarNodes = scriptAvatarNodes(seeded.scriptNodeId, nodes, edges);
    if (avatarNodes.length === 0) return null;
    return { seeded, avatarNodes, data: node.data as Record<string, unknown> };
  }, [promptNodeId, nodes, edges]);

  const ids = useMemo(() => found?.avatarNodes.map((a) => a.avatarId) ?? [], [found]);
  const avatars = useAvatarsById(clientId, ids);

  return useMemo(() => {
    if (!found) return EMPTY;
    const map = maps?.[found.seeded.scriptNodeId] ?? null;
    const shots = shotsForNode(map, found.seeded);
    const ready = found.avatarNodes.flatMap((a) => {
      const avatar = avatars.get(a.avatarId);
      return avatar ? [{ ...a, avatar }] : [];
    });
    const people = resolveShotPeople({
      avatars: ready.map((r) => ({ avatarNodeId: r.avatarNodeId, avatarId: r.avatarId, name: r.avatar.name })),
      people: map,
      shots,
      promptData: found.data,
    }).map((p) => ({ ...p, avatar: ready.find((r) => r.avatarNodeId === p.avatarNodeId)!.avatar }));
    return { people, shots };
  }, [found, maps, avatars]);
}
```

- [ ] **Step 3: Move every consumer to it, then delete the old hook**

`src/components/nodes/presenter-face.tsx` (one face per person in the shot):

```tsx
"use client";

import { useShotPeople } from "@/hooks/use-shot-people";
import { peopleInShot } from "@/lib/avatars/people";

// D299, D657 — on a prompt card, a small face for each person in this shot, so the canvas shows who
// each shot carries without opening it.
export function PresenterFace({ promptNodeId }: { promptNodeId: string }) {
  const { people } = useShotPeople(promptNodeId);
  const shown = peopleInShot(people).filter((p) => p.avatar.front);
  if (shown.length === 0) return null;
  return (
    <span className="flex -space-x-1">
      {shown.map((p) => {
        const label = `${p.avatar.name || "Unnamed"}, in this shot`;
        return (
          // eslint-disable-next-line @next/next/no-img-element -- a storage URL, sized by CSS
          <img key={p.avatarNodeId} src={p.avatar.front!.url} alt={label} title={label}
            className="size-4 shrink-0 rounded-full object-cover ring-1 ring-border" />
        );
      })}
    </span>
  );
}
```

`src/components/nodes/multishot-prompt-node.tsx:69-70` (rename only with one person, as the server):

```tsx
  const { people } = useShotPeople(id);
  const inShot = peopleInShot(people);
  const avatarName = inShot.length === 1 ? inShot[0].avatar.name : "";
```

`src/hooks/use-mention-upstream.ts:55-73`: replace the single presenter with every person in the shot,
lead first, in the order `withPeopleRows` adds them:

```ts
  const { people } = useShotPeople(promptNodeId);
  const inShot = useMemo(() => peopleInShot(people), [people]);

  return useMemo(() => {
    // D453 — storyboard panels last, after the people (getPromptUpstream's order).
    const panelsLast = (rows: UpstreamNode[]) => {
      const seen = new Set(rows.map((r) => r.id));
      return [...rows, ...assets.panels.filter((p) => !seen.has(p.id))];
    };
    const rows: UpstreamNode[] = [];
    for (const p of inShot) {
      if (!p.avatar.front || withAssets.some((u) => u.id === p.avatarNodeId)) continue;
      const name = p.avatar.name.trim() || "Avatar";
      rows.push({ id: p.avatarNodeId, label: name, type: "avatar", fileUrl: p.avatar.front.url, fileKind: "image" });
      if (p.avatar.sheet && !p.avatar.sheetStale) {
        rows.push({ id: avatarSheetId(p.avatarNodeId), label: `${name} sheet`, type: "avatar", fileUrl: p.avatar.sheet.url, fileKind: "image" });
      }
    }
    return panelsLast([...withAssets, ...rows]);
  }, [withAssets, assets, inShot]);
```

`src/components/nodes/video-gen-focus-view.tsx:574-575` and `1488-1497`: models must work with every
person in the shot; the default voice is offered for one person only.

```tsx
  const { people: shotPeople } = useShotPeople(promptNode?.id);
  const inShotAvatars = useMemo(() => peopleInShot(shotPeople).map((p) => p.avatar), [shotPeople]);
  const presenterAvatar = inShotAvatars.length === 1 ? inShotAvatars[0] : null;
```

and where `presenterUnavailable` is computed, union it over `inShotAvatars`:

```tsx
  const presenterUnavailable = inShotAvatars.length > 0
    ? Object.assign({}, ...inShotAvatars.map((a) => unavailableModelsFor(videos, a)))
    : undefined;
```

Read `unavailableModelsFor`'s return type first: if it is a `Set` or an array rather than a record,
merge with the matching union (`new Set(inShotAvatars.flatMap((a) => [...unavailableModelsFor(videos, a)]))`)
so a model is unavailable when it is unavailable for any person in the shot. Leave `presenterNotes`
and `presenterVoiceId` on `presenterAvatar`.

Then delete `src/hooks/use-shot-presenter.ts` and fix every remaining import of it
(`grep -rn "use-shot-presenter" src`; `presenter-switch.tsx` goes in Task 6).

- [ ] **Step 4: Type-check and run the nearby tests**

Run: `npx tsc --noEmit`
Expected: errors only from `presenter-switch.tsx` (Task 6 replaces it).

Run: `npx vitest run src/hooks src/components/nodes`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/queries/avatars.ts src/hooks/use-shot-people.ts src/hooks/use-shot-presenter.ts src/components/nodes/presenter-face.tsx src/components/nodes/multishot-prompt-node.tsx src/hooks/use-mention-upstream.ts src/components/nodes/video-gen-focus-view.tsx
git commit -m "feat(canvas): prompt cards and mentions show every person in the shot (D657)"
```

---

### Task 6: The People list

**Files:**
- Create: `src/components/nodes/shot-people.tsx`
- Delete: `src/components/nodes/presenter-switch.tsx`
- Modify: `src/components/nodes/prompt-focus-shell.tsx:25, 372`, `src/components/nodes/prompt-focus-view.tsx:101, 699`

**Interfaces:**
- Consumes: `useShotPeople`, `ShotPersonView` (Task 5); `inShotWhyText` (Task 1); `lineOffWarning`, `readPeopleSwitches` (Task 3).
- Produces: `ShotPeople({ promptNodeId }: { promptNodeId: string })`.

- [ ] **Step 1: Write the component**

```tsx
// src/components/nodes/shot-people.tsx
"use client";

import { useId } from "react";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useShotPeople, type ShotPersonView } from "@/hooks/use-shot-people";
import { inShotWhyText } from "@/lib/avatars/in-shot";
import { lineOffWarning, readPeopleSwitches } from "@/lib/avatars/people";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";

// D657 — who is in this shot: one row per person the script brings, each with its own switch. The
// default comes from the script (inShotWhyText says why); a hand choice is stored per person and
// "Use the script's" clears it. Replaces the single presenter switch (D299, D438) on every screen.
export function ShotPeople({ promptNodeId }: { promptNodeId: string }) {
  const { people, shots } = useShotPeople(promptNodeId);
  const used = people.filter((p) => p.status === "used");
  if (used.length === 0) return null;
  return (
    <div className="mx-2.5 mt-3 flex flex-col gap-1 rounded-lg border border-border bg-card px-2.5 py-2">
      <p className="text-xs font-medium text-foreground">People</p>
      {used.map((p) => <PersonRow key={p.avatarNodeId} promptNodeId={promptNodeId} person={p} shots={shots} />)}
    </div>
  );
}

function PersonRow({ promptNodeId, person, shots }: { promptNodeId: string; person: ShotPersonView; shots: ShotOnScreen[] }) {
  const id = useId();
  const editable = useCanvasEditable();
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const storeApi = useCanvasStoreApi();
  const name = person.avatar.name || "Unnamed";
  const warning = lineOffWarning(person, shots);

  const write = (next: { inShot: boolean } | null) => {
    const data = storeApi.getState().nodes.find((n) => n.id === promptNodeId)?.data as Record<string, unknown> | undefined;
    const switches = { ...readPeopleSwitches(data ?? {}) };
    if (next) switches[person.avatarNodeId] = next;
    else delete switches[person.avatarNodeId];
    // The old single switch was the lead's choice: once the lead is set or reset here, it goes.
    updateNodeData(promptNodeId, { presenters: switches, ...(person.isLead ? { presenter: undefined } : {}) });
  };

  return (
    <div className="flex items-start gap-2.5 py-1">
      {person.avatar.front ? (
        // eslint-disable-next-line @next/next/no-img-element -- a storage URL, sized by CSS
        <img src={person.avatar.front.url} alt="" className="size-8 shrink-0 rounded-md object-cover object-top" />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted">
          <UserRound className="size-4 text-muted-foreground/60" strokeWidth={1.5} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block truncate text-xs font-medium text-foreground">{name}</label>
        <p className="text-[0.7rem] leading-snug text-muted-foreground">
          {person.chosen ? "Set by you" : inShotWhyText(person.why, person.castName ?? name)}
        </p>
        {person.chosen && editable ? (
          <Button variant="link" size="sm" className="h-auto p-0 text-[0.7rem]" onClick={() => write(null)}>
            Use the script&apos;s
          </Button>
        ) : null}
        {warning ? <p className="mt-0.5 text-[0.7rem] leading-snug text-foreground">{warning}</p> : null}
      </div>
      <Switch
        id={id}
        size="sm"
        checked={person.inShot}
        disabled={!editable}
        onCheckedChange={(checked) => write({ inShot: checked })}
        aria-label={`${name} in this shot`}
      />
    </div>
  );
}
```

Avatars wired straight into the prompt node already show in the rail's input list above this block,
with their own remove control; the People list covers the script's people only. (Spec §4 lists them
in People "marked Connected to this node"; the rail entry is that marking. If review wants them
repeated inside People, add a row with the face, the name and "Connected to this node", no switch.)

Check `updateNodeData` with `presenter: undefined`: the store merges shallowly, so the key holds
`undefined` and the saved JSON drops it. If the save path rejects `undefined`, write `presenter: null`
and make `readPresenterSwitch` ignore `null` (it already reads `inShot` off it safely).

- [ ] **Step 2: Swap it in on both screens, delete the old switch**

In `prompt-focus-shell.tsx` and `prompt-focus-view.tsx`:
`import { ShotPeople } from "./shot-people";` and `<ShotPeople promptNodeId={nodeId} />` in place of
`<PresenterSwitch promptNodeId={nodeId} />`. Delete `src/components/nodes/presenter-switch.tsx`.

- [ ] **Step 3: Type-check and look at it**

Run: `npx tsc --noEmit`
Expected: no errors.

Run the app on dev (`run` skill) and open a Multishot prompt from the Madras Sarees Vending machine
canvas, or any canvas whose script has two people. Check: one row per person, the line under each
name matches the table in the spec, switching one off shows "Set by you" and "Use the script's", and
the face chips on the card follow.

- [ ] **Step 4: Commit**

```bash
git add src/components/nodes/shot-people.tsx src/components/nodes/presenter-switch.tsx src/components/nodes/prompt-focus-shell.tsx src/components/nodes/prompt-focus-view.tsx
git commit -m "feat(canvas): a People list with an In this shot switch per person (D657)"
```

---

### Task 7: Several avatars on the Script node

**Files:**
- Modify: `src/lib/avatars/canvas.ts` (drop `presenterEdge`, `presenterAvatarId`, `replacedPresenterEdges`, `PRESENTER_REPLACED_MESSAGE`)
- Modify: `src/lib/canvas-store.ts:21, 355-366, 413-421`
- Modify: `src/hooks/use-add-avatar-node.ts`, `src/hooks/use-add-script-node.ts:38-45`
- Modify: `src/components/nodes/script-presenter.tsx`
- Test: `src/lib/canvas-store.test.ts`, `src/lib/avatars/__tests__/canvas.test.ts`

**Interfaces:**
- Consumes: `scriptAvatarNodes` (Task 3); `useScriptPeople`, `useRefreshScriptPeople` (Task 2); `useAvatarsById` (Task 5); `useLinkCast` (`src/hooks/queries/visualise.ts:33`).
- Produces: `useAddAvatarNode()` takes `{ position; presenterOf?: string; connectTo?: string }`.

- [ ] **Step 1: Write the failing store test**

In `src/lib/canvas-store.test.ts`, replace the test(s) asserting that a second avatar replaces the
first (search `PRESENTER_REPLACED_MESSAGE` / `replaced`) with:

```ts
it("keeps every avatar connected to a script (D657)", () => {
  // build a store with a script node "s" and avatar nodes "n1" and "n2", as the neighbouring tests do
  store.getState().connectNodes("n1", "s");
  store.getState().connectNodes("n2", "s");
  const into = store.getState().edges.filter((e) => e.target === "s").map((e) => e.source);
  expect(into).toEqual(["n1", "n2"]);
  expect(store.getState().removedEdgeIds).toEqual([]);
});
```

Run: `npx vitest run src/lib/canvas-store.test.ts`
Expected: FAIL (the second connection still removes the first).

- [ ] **Step 2: Stop replacing, and land cast avatars connected**

`canvas-store.ts`: in `onConnect` (355-366) and `connectNodes` (413-421) drop `replaced`, `kept`,
`removedEdgeIds` and the toast; add the edge as is:

```ts
      set({ edges: addEdge({ ...connection, id: crypto.randomUUID() }, get().edges) });
```
```ts
      set({ edges: addEdge({ source: sourceId, target: targetId, id: crypto.randomUUID() }, get().edges) });
```

and remove the import of `PRESENTER_REPLACED_MESSAGE, replacedPresenterEdges` at line 21.

`use-add-avatar-node.ts`: the no-op check becomes "this avatar is already connected to the script",
and `connectTo` connects without moving the card:

```ts
    (avatarId: string, opts: { position: XYPosition; presenterOf?: string; connectTo?: string }) => {
      if (!canEdit) return;
      const { nodes, edges } = storeApi.getState();
      let position = opts.position;
      const scriptId = opts.presenterOf ?? opts.connectTo;
      if (scriptId && scriptAvatarNodes(scriptId, nodes, edges).some((a) => a.avatarId === avatarId)) return;
      if (opts.presenterOf) {
        const script = nodes.find((n) => n.id === opts.presenterOf);
        if (script) position = leadAvatarPosition(script.position, scriptKbNode(script.id, nodes, edges));
      }
      const nodeId = crypto.randomUUID();
      addNode("avatar", position, nodeId);
      updateNodeData(nodeId, { avatarId });
      if (scriptId) connectNodes(nodeId, scriptId);
    },
```

`use-add-script-node.ts:38-45`: the rest of the cast lands in the stack, connected (refines D479),
and the canvas re-reads who each script puts in each shot once the script has landed:

```ts
        addCastAvatar: (avatarId, nodeId, index) => {
          const { nodes, edges } = storeApi.getState();
          const script = nodes.find((n) => n.id === nodeId);
          if (!script) return;
          addAvatarNode(avatarId, { position: castAvatarPosition(script.position, scriptKbNode(nodeId, nodes, edges), index), connectTo: nodeId });
        },
```

`avatarOnCanvas` no longer guards here: an avatar already on the canvas but not connected gets
connected through `connectTo`'s check, so drop it from this call (keep the helper; other callers use
it). Then, with `const refreshScriptPeople = useRefreshScriptPeople(useCanvasId());` in the hook:

```ts
      const out = await addScriptToCanvas(scriptId, position, { /* …as before… */ }, opts);
      void refreshScriptPeople();
      return out;
```

`canvas.ts`: delete `presenterEdge`, `presenterAvatarId`, `replacedPresenterEdges` and
`PRESENTER_REPLACED_MESSAGE`, and their tests in `__tests__/canvas.test.ts`. Fix any import left
(`grep -rn "presenterEdge\|presenterAvatarId\|replacedPresenterEdges" src`).

- [ ] **Step 3: Run the store and canvas tests**

Run: `npx vitest run src/lib/canvas-store.test.ts src/lib/avatars/__tests__/canvas.test.ts`
Expected: PASS.

- [ ] **Step 4: Show several people on the Script node**

Rewrite `src/components/nodes/script-presenter.tsx` around one hook that resolves the script's
people the same way prompt nodes do (no shots: the Script node only needs who is whom):

```tsx
/** D657 — every avatar connected to the script, joined to its cast. No request of its own. */
function useScriptCast(scriptId: string) {
  const clientId = useClientId();
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const map = useScriptPeople(useCanvasId())?.[scriptId] ?? null;
  const avatarNodes = useMemo(() => scriptAvatarNodes(scriptId, nodes, edges), [scriptId, nodes, edges]);
  const ids = useMemo(() => avatarNodes.map((a) => a.avatarId), [avatarNodes]);
  const avatars = useAvatarsById(clientId, ids);
  const people = useMemo(() => {
    const ready = avatarNodes.flatMap((a) => (avatars.get(a.avatarId) ? [{ ...a, avatar: avatars.get(a.avatarId)! }] : []));
    return resolveShotPeople({
      avatars: ready.map((r) => ({ avatarNodeId: r.avatarNodeId, avatarId: r.avatarId, name: r.avatar.name })),
      people: map, shots: [], promptData: {},
    }).map((p) => ({ ...p, avatar: ready.find((r) => r.avatarNodeId === p.avatarNodeId)!.avatar }));
  }, [avatarNodes, avatars, map]);
  return { people, map };
}
```

- `ScriptPresenterRow` (card): with people, a row of their faces (`Face size="sm"`, overlapping)
  and their names joined with ", " ("Ramya, Ram"), clicking a face focuses that avatar node; without
  people, the existing "+ Avatar" chip. The chip stays after the first avatar while the cast has a
  member with no avatar connected, so the rest can be added.
- `ScriptPresenterBlock` (focus view): one strip per person, as the strip it has today (face, name ·
  voice line, the description), with a line under the name:
  - `status === "used"` and `castId`: the cast member's name, "Lead" for the lead.
  - `status === "used"`, no `castId`, `map` with a cast: "Not in this script's cast", and a `Select`
    of the cast members whose `avatarId` is null ("Link to…"). Picking one calls
    `useLinkCast(clientId, savedScriptId).mutate({ castId, avatarId: person.avatarId }, { onSettled: refreshScriptPeople })`,
    where `savedScriptId` is the Script node's `data.assets.scriptId`.
  - `status === "duplicate"`: "Not used: {castName} already has an avatar".
  - `status === "noCast"`: "This script has no saved cast, so only the newest avatar is used."
  - Each strip keeps "Remove" (`disconnectNodes(person.avatarNodeId, scriptId)`). "Change" goes:
    with several people, Remove and "Add an avatar" do what it did.
- The description sentence becomes "On-camera shots from this script use each person's face and
  voice when they're made into stills and videos."

Use `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem` from
`@/components/ui/select` (Base UI: read the file for the exact part names before writing).

- [ ] **Step 5: Type-check, run the tests, look at it**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npx vitest run src/lib/avatars src/lib/scripts src/lib/canvas-store.test.ts src/hooks src/components/nodes`
Expected: PASS.

On dev: add an approved two-person script to a canvas. Both avatars land connected; the Script node
shows both faces; each prompt node's People list shows both people with the script's defaults.
Connect a third avatar that is not in the cast: it shows "Not in this script's cast" with the link
picker, and linking it moves it into the cast.

- [ ] **Step 6: Commit**

```bash
git add src/lib/avatars/canvas.ts src/lib/avatars/__tests__/canvas.test.ts src/lib/canvas-store.ts src/lib/canvas-store.test.ts src/hooks/use-add-avatar-node.ts src/hooks/use-add-script-node.ts src/components/nodes/script-presenter.tsx
git commit -m "feat(canvas): a script keeps one avatar per cast member (D657)"
```

---

### Task 8: Measure, record, finish

**Files:**
- Modify: `docs/superpowers/specs/2026-12-21-multi-character-dialogue-design.md` (the shot-label wording)
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (D657: D479 and D298 refined)

- [ ] **Step 1: Check the rule against production, as code now has it**

The read-only survey in the design folder's scratch (`inshot-survey.mjs`, `analyse-inshot.mjs`) used a
copy of the rule. Run `analyse-inshot.mjs` again with its `rule()` replaced by an import of
`inShotDefault` from the built module (or a copy of Task 1's code), on the saved
`prod-inshot.json`. Expected: 70 of 101 hand choices matched, 34 of 41 "off" defaults matched. Any
other number means the code and the measured rule differ: find out why before going on. Do not
query production again without asking.

- [ ] **Step 2: Bring the spec and the ADR in line with what was built**

- Spec §4 "In this shot, per person" table: shot numbers are the script's labels ("On screen in S1
  and S3, from the script"), as in the Global Constraints.
- Spec §4: directly wired avatars show in the rail's input list, not repeated in People (Task 6).
- D657: add "Refines D298 and D479: connecting an avatar to a script no longer replaces another, and
  the rest of the cast lands connected." and to **Rejected**: "Keeping 'Change' on the Script node's
  avatar: with several people, Remove and Add do it."

- [ ] **Step 3: Full checks**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npx vitest run`
Expected: PASS, apart from the known API-route timeout flakes that pass on their own
(`npx vitest run src/app/api/<dir>` for any that fail).

Run: `npx eslint src/lib/avatars src/lib/scripts src/hooks src/components/nodes src/lib/canvas-store.ts`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-21-multi-character-dialogue-design.md docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md
git commit -m "docs(spec): plan 1 as built: labels, rail inputs, D298 and D479 refined (D657)"
```

---

## Self-review notes

- Spec coverage (plan 1's part): several avatars (Tasks 3, 4, 7), joined by `avatarId` (3), the
  avatar the cast lacks and its link (7), duplicates (3, 7), flat reads (2, 5), People list on every
  screen (5, 6), every row of the default table (1), hand choice per person and the legacy key (3, 6),
  the on-camera-line warning (3, 6), what switching changes (4: no picture sent), fresh reads (2: the
  default is never stored), measured before release (8). Out of plan 1: `castId` on lines, the cast
  `look`, the writer, the plan editing, the voiceover card (plans 2 and 3).
- The Video Gen screen never showed the switch; it shows the people's effect (models, voice). The
  spec's "Video Gen" in the replace list is met by Task 5's change there.
