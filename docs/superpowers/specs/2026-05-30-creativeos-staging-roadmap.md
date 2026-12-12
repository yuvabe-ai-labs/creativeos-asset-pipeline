# CreativeOS — Staging Roadmap

**Date:** 2026-05-30 (status updated 2026-06-18)
**Status:** Approved (sequence). **Stages 1–3 shipped + Stage 4 part 1 shipped** — all on `main`.
- **Stage 1** — Script node (D16) + Client KB pulled forward (D17).
- **Stage 2** — edges + cycle check, Text node, **File node** (vision + extraction), Prompt node
  (resolve → compile → generate, image-prompt v2), **Shot fan-out (D21)**. Canvas UX: right-click
  add-node, box-select + multi-delete, connected-input detail view.
- **Stage 3 — Image Gen node ✅ shipped** (merged via PRs #10/#11): config-driven provider registry
  (OpenAI + Gemini), per-attempt cost (USD/INR), reference images, approve/reject (`decision:
  "pass"|"fail"`), zoomable output. Spec: `2026-06-17-image-gen-node-design.md`. **Output contract:
  a node's active output is a public image URL *string*.**
- **Stage 4 part 1 — Video Prompt node ✅ shipped** (this session, merged to `main`): synchronous
  text-LLM that vision-reads the approved Image Gen still and writes a Veo motion prompt, steered by
  camera/speed master controls (**D24**). Plan: `docs/superpowers/plans/2026-06-18-video-prompt-node.md`;
  how-it-works walkthrough: `docs/architecture/2026-06-18-video-prompt-node-walkthrough.md`.
**Generation-execution model (this session):** ADR **D26** + `docs/architecture/2026-06-18-generation-execution-flows.md`
— one `generations` substrate, **duration-driven**: synchronous in-request for fast image, async
submit→reconcile→graduate for video / slow image. PRD §11.6/§11.7/§20 now note async generation.
**Eval flywheel:** Step 1 shipped (**D22**, `node_versions.generated_output`). Remaining (not built):
②accumulate ③error-analysis viewer ④evals.
**👉 NEXT SESSION — Stage 4 part 2: the Video Gen node (the async half).**
Spec: `2026-06-18-stage-4-video-gen-node-design.md` (ADRs **D24/D25**); flows:
`docs/architecture/2026-06-18-generation-execution-flows.md`. This is the **first genuinely async
node** — the only part of the spine the synchronous request/response pattern can't carry. Build:
**(1)** the `generations` table (migration `0007_generations.sql`, `queued→running→succeeded/failed`,
`provider_job_id`, `version_id`); **(2)** a new Gemini/**Veo** provider client (`lib/google/server.ts`,
needs `GEMINI_API_KEY`); **(3)** the submit route `POST /api/nodes/:id/video` (compile → Veo submit →
insert generations row); **(4)** the **Vercel Cron** reconciler `GET /api/jobs/reconcile` (Veo is
poll-based, no webhook) that **graduates** a terminal job into a `node_versions` row + `setActive`;
**(5)** Supabase Realtime push to the canvas. It consumes the **Video Prompt node's active output**
(motion text) + the **Image Gen still** (start frame) — the *diamond*.
Open before starting: topology authority is the **Video Prompt spec §2 / PRD §9.2,§10** (the
video-gen spec §1 was reconciled to defer to it — `prompt → video-gen` is retained as inline
fallback); `video-prompt → video-gen` is already in `VALID_CONNECTIONS`; graduation must be
**idempotent** (handler-or-Cron closer); D9 staleness badge still unbuilt. `main` is current and
synced — branch off `main` (e.g. `feat/video-gen-node`).
**Type:** Decomposition / roadmap (parent doc; each stage gets its own design spec)

---

## 1. Context

CreativeOS is an internal canvas-based asset-generation tool for a creative/marketing
studio. The MVP wedge: **help designers create the prompt, image, and video assets for a
reel without switching between multiple AI tools** (GPT, Claude, Gemini, OpenArt, etc.).

Full product intent is captured in `CreativeOS MVP PRD.md`. This document is **not** a
restatement of the PRD — it records the **build strategy**: how we slice the PRD into
shippable stages, and the decisions that frame every stage.

### Goal driving this plan
- **Ship to real designers.** Each stage must be genuinely usable in a designer's real
  workflow — not a demo, not a throwaway. Pragmatism over architectural completeness.

---

## 2. Locked decisions

| Decision | Choice | Why |
|---|---|---|
| **App framework** | **Next.js (App Router)** | One TypeScript codebase for frontend + server, one Node runtime, one deploy. Server logic (model calls, brief parsing) lives in Route Handlers / Server Actions with full npm access. Collapses the secret trust-boundary to "Server Action vs Client Component." |
| **Data layer** | **Supabase** (Postgres + Storage + Auth) | A backend is forced on day one (see §3). Supabase gives a real DB, file storage, and auth without running servers. Postgres makes the relational *archive bundle* (PRD §16) clean. **No Supabase Edge Functions for MVP** — server code lives in Next.js instead. |
| **Canvas** | **React Flow (`@xyflow/react`)** | Purpose-built for node/edge editors; nodes & edges are plain data arrays we own, mapping ~1:1 onto Supabase tables. (tldraw = wrong abstraction; hand-rolled = reinventing React Flow.) Client-only (`'use client'`). |

> See **§7. Key decisions (ADR log)** below for the full reasoning, alternatives rejected,
> and parked items behind these choices.

---

## 3. Why a backend is required from day one

Three properties of the PRD make pure local-first impossible for real designers:

1. **Generation needs secrets.** Every Generate / Parse / Process action calls an LLM,
   image, or video model. Those API keys cannot live in browser code → need a
   server-side function (a Next.js Route Handler / Server Action) to hold keys and make
   the call.
2. **Video generation is long-running and async.** Submit job → poll → resolve. Job
   state must survive a page refresh → needs durable server-side state.
3. **Archives + client KB are shared and durable.** PRD §16 archive bundles and the
   reusable client KB are explicitly persistent and reviewable later → not browser-local.

**Takeaway:** persistence cannot be deferred to a later stage. Stage 1 already needs
durable storage; the data-model "spine" is built once, in Stage 1, and reused unchanged
through Stage 5.

---

## 4. Slicing approach

**Chosen: Vertical slices — one usable capability at a time.**
Build one node type end-to-end per stage (persist + UI + AI action + history), in the
dependency order the PRD's own pipeline dictates.

Approaches considered:
- **A. Vertical slices** *(chosen)* — every stage is genuinely usable; cost is paying the
  "spine tax" (reusable substrate) up front in Stage 1.
- **B. Horizontal layers** — rejected: nothing usable until late, violates the core goal.
- **C. Thin end-to-end thread** — rejected: produces a demo, not shippable increments.

> The dependency order is not arbitrary — a Prompt node is useless with nothing to connect
> to; Image Gen is useless without a prompt. **The PRD's pipeline _is_ the build order.**

---

## 5. The five stages

Each stage ships standalone value and **reuses** the prior stage's foundation (additions,
not rewrites). The data model built in Stage 1 is still the one in use at Stage 5.

### Stage 1 — Persistent canvas + Brief node  ✅ *shipped (as the Script node — see D16)*
- **Ships:** Create a client/canvas, parse a brief (upload/paste → Parse), keep every
  parse in version history. Replaces one tool-switch immediately.
  *(As built: the node shipped is the **Script node** — parses a finished reel script; the
  **Brief node** (upstream-brief parsing) remains a defined MVP node type, retained for later,
  not removed — and the **Client KB was pulled forward** here, reversing D7. See D16, D17.)*
- **Builds the spine:** clients → canvases → nodes data model; version log; file storage;
  first secret-holding Route Handler.
- **New concepts:** node data model · append-only version log · secrets in a server Route
  Handler · file storage.

### Stage 2 — Text + File nodes + edges + Prompt node + Shot fan-out
- **Ships:** Compose brief + notes + references into a generated image prompt. This is the
  **connections & context-engineering** stage. **Shot fan-out** (D21) turns one parsed script
  into N independent **Shot** nodes, so the pipeline expresses *1 script → N shots → N images*.
- **New concepts:** edges as data · resolving upstream inputs · context compilation · the
  three input levels (client context / canvas edges / inline files) · **shot fan-out
  (seed-and-fork; the shot is the through-line) (D21)**.

### Stage 3 — Image Gen node  ✅ *shipped (PRs #10/#11)*
- **Ships:** Brief → prompt → image, with multiple attempts you approve/reject and set
  active. The core loop, end to end.
- **New concepts:** master-controls schema vs selected values vs **attempt snapshot** ·
  the visible final compiled prompt · active-output pointer · stale-downstream detection.
- *(As built: config-driven OpenAI+Gemini provider registry, per-attempt USD/INR cost, reference
  images, `decision: "pass"|"fail"`. Active output = a public image URL string. Spec:
  `2026-06-17-image-gen-node-design.md`.)*

### Stage 4 — Video Prompt node → Video Gen node *(decomposed into two nodes — D24)*
- **Part 1 — Video Prompt node ✅ shipped** (synchronous LLM; vision-reads the approved still and
  writes a Veo motion prompt, camera/speed master controls). **Part 2 — Video Gen node 🔜 NEXT**
  (the async Veo job). The **diamond**: `image-gen` feeds both — the Video Prompt node (as a vision
  reference) and the Video Gen node (as the literal first frame).
- **Ships:** Approved image → motion prompt → video (image-to-video). Full reel-asset pipeline.
- **New concepts:** long-running async **job state machine** (submit → reconcile → resolve;
  `generations` row graduates into a `node_versions` row — D25) · **fork-and-rejoin (diamond)
  topology** · **vision-grounded prompt generation** · synchronous vs async `runAction`.
- **Specs:** `2026-06-18-video-prompt-node-design.md` (part 1, built first),
  `2026-06-18-stage-4-video-gen-node-design.md` (part 2).

### Stage 5 — Archive + Client KB in prompts  🟡 *Client KB built early (D17); archive bundle still pending*
- **Ships:** Complete a project; review exactly how each output was made. The learning
  payoff (PRD §16 archive bundle + reusable client context).
- **New concepts:** relational bundle assembly · reusable client-level context selection.
  *(The reusable Client KB half landed in Stage 1 — see D17. What remains for Stage 5 is the
  **relational archive bundle**.)*

---

## 6. Concept map (where each thing is learned)

| Concept | Introduced in |
|---|---|
| Node model (type + JSONB data) | Stage 1 |
| Append-only version log + active pointer | Stage 1 |
| Secrets via server Route Handlers | Stage 1 |
| File storage | Stage 1 |
| Edges as adjacency-list data | Stage 2 |
| Upstream input resolution & context compilation | Stage 2 |
| Three input levels | Stage 2 |
| Shot fan-out (seed-and-fork; shot as through-line node) | Stage 2 (D21) |
| Schema vs selected-values vs attempt-snapshot | Stage 3 |
| Final compiled prompt (pure function, snapshotted) | Stage 3 |
| Active-output pointer + stale detection | Stage 3 |
| Vision-grounded prompt generation (read the frame to write motion) | Stage 4 (D24) |
| Fork-and-rejoin (diamond) topology | Stage 4 (D24) |
| Long-running job state machine (`generations` graduates into `node_versions`) | Stage 4 (D25) |
| Relational archive bundle | Stage 5 |

---

## 7. Key decisions (ADR log)

Each entry records *what* we chose, *why*, and *what we rejected*, so decisions aren't
silently re-litigated. Append new decisions here as they're made.

### D1 — Stack: Next.js + React Flow + Supabase
**Decision.** Next.js (App Router) + React Flow + Supabase (Postgres + Storage + Auth).
Secret-holding server logic (model calls, brief parsing, generation) lives in Next.js
Route Handlers / Server Actions. **No Supabase Edge Functions for MVP.**
**Why.** One TS codebase + one runtime + one deploy; full npm (Anthropic SDK, `.docx`/`.pdf`
parsers); trust boundary collapses to "Server Action vs Client Component."
**Rejected.** Vite + Edge Functions (split Deno runtime/deploy); pure local-first
(impossible — secrets + long jobs + shared state); Firebase (graph/archive awkward).
**Watch-items.** React Flow is client-only; serverless time limits make the submit→poll
design for video gen (Stage 4) mandatory.

### D2 — Slicing: vertical slices, one usable node-capability per stage
**Decision.** One node type end-to-end per stage, in PRD-pipeline order (the five stages).
**Why.** Goal is shipping usable increments; only vertical slices make every stage usable.
**Rejected.** Horizontal layers (nothing usable until late); thin end-to-end thread (a demo,
not shippable increments). **Cost accepted:** Stage 1 carries the "spine tax."

### D3 — Reusable node template: one lifecycle, two varying steps
**Decision.** Every node shares `resolveInputs → compile → runAction → writeVersion →
setActive`; **only `compile` + `runAction` are type-specific.**
**Why.** PRD describes every node as Inputs→Action→Output→History. Stages 2–5 become "fill
in compile + runAction." `compile` is a pure function = testable + the visible "final
compiled prompt."

### D4 — Version envelope: append-only event log, uniform shape
**Decision.** All AI actions append to one table `node_versions` with a uniform envelope
(`inputs_used`, `params_used`, `model_used`, `output`, `error`, `decision`, `note`,
`operator`, `created_at`). Brief "parse", Prompt "generate", Image "attempt" = same shape.
**Why.** History *is* the product ("learn from every attempt"); append-only history makes
compare/restore free. **Rejected.** Overwriting output on the node — destroys history.

### D5 — Active output: a pointer (cache), not truth
**Decision.** Each node has nullable `active_version_id`; restore = move the pointer;
history never mutated.
**Why.** Event-sourcing shape — the log is truth, the pointer caches "which event is
current." Restore/compare/undo fall out safely.

### D6 — Client context is ambient, not an edge
**Decision.** Client context is reached via `node → canvas → client` (FK walk), not edges.
Always available to every node.
**Why.** Matches PRD §9.1; edges would clutter canvases and force re-wiring. Two resolution
mechanisms: ambient = walk parent FKs; explicit = walk the edge graph.

### D7 — Client context Stage 1: thin, whole-included, upgradeable
**Decision.** Stage 1 = one `clients.context_notes` field, included whole when a node opts
in via `nodes.data.client_context: "all" | "none"` (a toggle), which upgrades for free to a
selection list `["item-id", …]` when context grows. `resolveInputs` branches on shape.
**Why.** At MVP scale context is tiny vs a ~200K window — rationing solves a non-problem.
The real lever is *selection*, not *quantity*; JSONB makes toggle→multi-select migration-free.
**Parked — the "context slider."** A "% of context" slider needs relevance ranking =
**RAG/vector search** (PRD §18 out of scope). **Revisit when:** a client KB outgrows the
context window → add retrieval; the slider is its UI.

### D8 — Edges point to nodes; resolution follows the active version
**Decision.** Edges store `source_node_id`/`target_node_id` (+ handles), pointing to a
**node**. Resolution reads the source node's current `active_version_id`. (Future option:
`pinned_version_id` to freeze a connection.)
**Why.** Answers PRD §20 ("active output vs specific version?"): default = follow active.
**Status.** Table designed now; **built in Stage 2.**

### D9 — Staleness is derived on read, never stored
**Decision.** Detect stale downstream by comparing each upstream node's current
`active_version_id` against the upstream id recorded in the downstream node's latest
`inputs_used`. Mismatch → stale badge. No `is_stale` column, no triggers.
**Why.** Derived-recomputable beats stored-must-sync (no races/drift); the ids are already
stored. **Status.** Designed now; surfaces in Stage 3.

### D10 — Type-specific data via JSONB ("narrow waist")
**Decision.** Uniform columns for machinery (`type`, `position`, `active_version_id`);
flexible `nodes.data` + version payload JSONB for per-type content/params. No
table-per-node-type.
**Why.** Each type has a different shape; JSONB avoids a migration per PRD field change while
keeping shared plumbing.

### D11 — Minimal graph behavior; the human is the scheduler
**Decision.** MVP graph burden = directed edges + cycle check (Stage 2) + version-compare
staleness (Stage 3). No topological sort, auto-branching, auto-rewiring, or graph
intelligence.
**Why.** PRD §15 makes the designer manually trigger each node, so the system never runs the
whole graph in order — removing the need for scheduling algorithms. Learn graph concepts
just-in-time.

### D12 — Async generation infra: job table + Supabase Realtime (no queue infra)
**Decision.** Stages 3–4 generation is tracked as rows in a `generations` table
(`queued → running → succeeded/failed`); results are pushed to the UI via **Supabase
Realtime** (not polling). No Redis/SQS/BullMQ/workers.
**Why.** Model providers are themselves async (submit → `job_id` → result), so *they* absorb
the compute queue; internal concurrency is low. A DB table + Realtime *is* the starter queue.
**Revisit when:** own GPU inference, high concurrency, or complex retries/fan-out create real
backpressure.

### D13 — MVP infra philosophy: "the table is the starter queue"; rent async from providers
**Decision.** Minimum viable infra = Vercel (Next.js) + Supabase (Postgres + Storage +
Realtime; Auth later) + model-provider APIs. No Redis/queue/Docker/k8s/worker fleet for MVP.
Large media (images/videos) live in **object storage**, never Postgres — the DB stores only
the path. Durable job state in the DB is the one async piece we cannot skip.
**Why.** Queues exist for backpressure across high concurrency / your own compute — neither
applies to an internal MVP. Start with a `status` column + Realtime; graduate to real queue
infra only when a named pressure forces it.

### D14 — Stage 1 auth: none yet *(**SUPERSEDED by D43** — pilot auth, 2026-07-15)*
**Decision.** Ship Stage 1 as an open app (private/internal URL); add Supabase Auth in a
later stage.
**Why.** PRD §18 puts multi-tenant auth out of scope; speed to a usable increment.
**Consequence.** `node_versions.operator` is generic/empty until auth exists; no RLS yet
(server uses the service-role key; secrets never reach the client).

### D15 — Stage 1 brief input formats: paste + `.md`/`.txt` only
**Decision.** Stage 1 accepts pasted text and `.md`/`.txt` uploads — plain text, handled
identically (read as text, no parsing libraries). `.docx`/`.pdf` extraction deferred.
**Why.** Keeps Stage 1 lean and avoids document-parsing edge cases; Markdown/text covers the
common internal case.

### D16 — Stage 1 ships the "Script node"; the "Brief node" is retained for later *(recorded 2026-06-08; amended 2026-06-09)*
**Decision.** The node Stage 1 *ships* is a **Script node**, not the Brief node. Its job is to
parse a **finished reel script** (uploaded `.md`/`.txt` or pasted) into a structured output,
reviewed/edited in a full-screen **Script focus view** (EMPTY → SKELETON → PARSED). The
**Brief node remains a defined MVP node type** (PRD §11.2) — **retained for later, not built
and not removed**: it parses an *upstream brief* into structured context, for projects that
start from a brief rather than a written script.
**Why.** The real first-tool-switch we remove is turning a written script into structured,
editable asset-ready fields — not summarizing an upstream brief — so the Script node was the
higher-value Stage-1 slice. Both share the same spine (parse via a secret-holding Route
Handler, append-only `node_versions`, active pointer); only the node's semantics differ, so
**adding the Brief node later is a `compile` + prompt swap, not new architecture (D3)**.
**Originated.** `2026-06-06-script-parse-kb-context-design.md` (parse + KB slices),
`2026-06-07-script-focus-view-design.md` (Sheet-free 3-state focus view).
**Amends, not supersedes.** §5 Stage 1 and §6 now describe the Script node as the *shipped*
Stage-1 node; the Brief node's PRD definition (§11.2) stands, retained for a later stage. The
original `data.parsed` storage in this entry was later corrected by **D19** (single-source
output — no display cache).

### D17 — Client KB pulled forward into Stage 1; reverses D7 *(recorded 2026-06-08)*
**Decision.** Replace D7's thin `clients.context_notes` text field with a real **versioned
Brand KB** built now: document uploads + vision-analyzed brand images → an append-only
`client_kb_versions` extraction log with an `active_kb_version_id` pointer and a `kb_status`
gate (`pending → in_review → ready`). Script parsing injects user-selectable **KB slices**
(compliance, tone, personality, brand profile) as context.
**Why.** Parse quality depends on brand voice/compliance context; the thin `context_notes`
field could not carry it, so the Stage-5 "full client KB" was pulled forward because Stage 1's
own output needed it. The KB deliberately **reuses the spine pattern** (append-only versions +
active pointer, mirroring `node_versions`).
**Consequence.** `context_notes` was built then dropped (`0003_kb_onboarding.sql`); D7's
"context slider" remains parked. The Stage-5 **archive bundle** is still unbuilt.
**Originated.** `0002_client_kb.sql`, `0003_kb_onboarding.sql`,
`2026-06-06-script-parse-kb-context-design.md`.

### D18 — A version is an LLM attempt; manual edits fold into the active version *(recorded 2026-06-08)*
**Decision.** A `node_versions` row is created **only when the model runs** (parse, Re-extract,
and failed attempts). A version's `inputs_used` / `params_used` / `model_used` are **frozen**
(the provenance of the attempt); its **`output` is human-refinable**. A manual edit + Save
updates the **active version's `output` in place** — it does **not** append a new row. No LLM,
no new version.
**Why.** For a creative tool you want to compare *model attempts*, not replay every keystroke;
per-edit versions are noise. This keeps compare/restore across attempts intact while making the
edited/approved result the thing downstream consumes.
**Refines D4/D5.** "Append-only" now means append-only over the *set of LLM attempts*; the
active version's `output` is mutable working state. The immutable record is *(inputs, params,
model)*, not `output`.
**Consequence / gap to close.** Today Save writes edits to `data.parsed` (display cache) only —
**not** the active version's `output`. The fix is folded into **D19** (drop the cache; the active
version's `output` becomes the single source). `listVersions` exists but is still unused (no
history/restore/compare UI yet).

### D19 — Node = own content + output; output has a single source (no display cache) *(recorded 2026-06-08)*
**Decision.** A node holds **three kinds of data**, stored distinctly:
1. **Machinery** — `id`, `type`, `position`, `active_version_id` → `nodes` columns.
2. **Own content / params** — `title`, `description`, attachments, `source`, control values,
   `kbSlices` → `nodes.data` jsonb (+ Storage/child rows for files). **Human-authored, one
   editable copy on the node, not versioned.**
3. **Output** — the model-produced result (parsed script, image) → `node_versions.output`,
   append-only (D18). **The active version's `output` is the single source of truth.**

Rendering a node = its own fields (from the `nodes` row) **+** its current output (from the
active version, via a join on canvas load / a small `GET`). **Drop `nodes.data.parsed`** — it
was a duplicate of `node_versions.output`. Manual edits `UPDATE` the active version's `output`
(D18); restore = repoint `active_version_id` and display follows automatically.
**Why.** Output lived in two places (`data.parsed` *and* the version log), which can drift — the
exact Stage-2 bug (downstream reads the log, display reads the cache). One source removes the bug
class entirely; the only read it optimized (canvas load) is one cheap `JOIN`, so the cache was
all cost, no benefit. Own content is *not* a duplicate of anything, so it stays on the node.
**Provenance.** A version snapshots *which* own-content/params it consumed (by reference: source
hash, attachment ids, `kbVersionId`) in `inputs_used`/`params_used` — so an attempt remembers
what produced it even after the node's fields change. This is also what powers staleness (D9).
**Test for "where does a field go?"** Did a model produce it *and* do you compare/restore it
across attempts? Yes → version log. No (human-authored identity/config) → on the node.

### D20 — A node's output is edited at the source, never overridden downstream *(recorded 2026-06-11)*
**Decision.** A node's output is owned and edited **only at the node that produces it**. A
downstream consumer (e.g. a Prompt node reading a connected Script/Note) **never** keeps an
editable copy or per-consumer override of an upstream node's output. Connected-input views are
**read-only mirrors** of the upstream node's current output. To change the context feeding a
consumer, edit it at the source: edit the **Note** node's content (its content *is* its output),
or edit the **Script** node's output (folds into its active version, D18). Those edits then flow
to *every* consumer of that node, live.
**Why.** A per-consumer override copies upstream output downstream and freezes it, re-introducing
the exact two-sources-of-truth drift D19 just removed — the consumer's frozen copy silently goes
stale when the source changes, and the pattern doesn't generalize (an N-node graph would sprout
copies everywhere, and the graph stops being the source of truth). Editing at the source keeps one
authoritative copy per node and preserves the graph's reactivity. If a consumer ever genuinely
needs hand-authored context distinct from an upstream node, that context is itself a **node**
(a Note), edited at its own source — not an override stashed on the consumer.
**Consequence.** Connected/upstream panels render upstream output read-only; the affordance for
changing them is "edit at the source node," not an inline editor on the consumer.

### D21 — A script fans out into Shot nodes; seed-and-fork, mark don't block *(recorded 2026-06-11)*
**Decision.** A reel is **1 script → N shots → N images → N clips → 1 reel**. The shot — not the
whole script — is the unit of generation. A human-triggered **"Fan out shots"** action on a
parsed Script **materializes each shot into its own first-class `Shot` node** (seed-and-fork):
- A **`Shot` node** carries `{ script, order, seededFrom }`, where `script` is the parent
  `ReelScript` **narrowed to its single shot** — *"a Script node with one shot."* It keeps the
  full metadata (objective, on-screen text, voiceover, caption, …), not just the shot line
  (**amended 2026-06-12** — originally just the shot description). Like the Text/Note node, its
  **content *is* its output** — no AI, no version log (D19/D20). *For image prompts the carried
  script is rendered via `renderShotForImage`, which keeps only the visually-actionable fields
  (**refined by D23, 2026-06-16** — was `renderScriptAsText`).* It feeds a
  `Prompt → Image` now and a Video clip in Stage 4; its shot `duration` + `order` are what the
  Stage-5 reel assembly needs. The shot is the **through-line** of the whole pipeline.
- Fan-out is a **one-time copy**, not a live link. Each Shot gets a fresh permanent id and is
  **independent thereafter**; later edits to the script do **not** propagate. A **dashed
  Script → Shot lineage edge** is drawn for provenance (**amended 2026-06-12** — originally "no
  edge"): it is *visual only* — resolution never traverses it (a Shot returns its own carried
  `script`; nothing queries a Shot's upstream), so the seed-and-fork guarantee holds. The dashed
  style is derived from node types (script→shot) at render time, so no schema change. The origin
  is also recorded as `seededFrom = { scriptNodeId, shotIndex, scriptTitle }`.
- **Mark, don't block (D9).** Re-extracting the script stays **enabled** (append-only, D4/D18 —
  non-destructive). `seededFrom` lets a Shot derive a "script updated since fork" signal on read.
  *MVP ships a provenance label* ("Shot 2 of '…'"); the version-comparison **staleness badge ships
  with D9 in Stage 3** (it needs the script's active-version id exposed client-side).
**Why.** Live-linking shots to the script would require matching a **non-deterministic LLM
re-parse** back to stable shot ids — unsolvable cleanly; referencing by array index is even more
fragile (insert one shot → every downstream points at the wrong visual). Forking once into nodes
with stable identity dissolves the problem — the same lesson as D19/D20, one level up: *anything
downstream depends on wants stable identity, and in this app that identity is a **node**, not an
array element inside another node's output.* "Mark, don't block" follows the D4/D5/D9 spine:
flag the consequence on read, never freeze the edit.
**Relation to D11 / §15.** Fan-out runs only on an explicit human click — a bulk **manual** action
(the §15 "duplicate node" philosophy, applied to shots), not the system auto-running or
auto-rewiring the graph. It creates the Shot nodes plus a **dashed lineage edge** per shot
(provenance, not a live data edge); the human still wires each functional `Shot → Prompt`. This is
a bounded carve-out of "no auto-branching," consistent with D11 (the human remains the scheduler).
**Scope.** Rounds out Stage 2 (the connections/context-engineering stage) and bridges to Stage 3
(per-shot image generation). The Image Gen node itself stays Stage 3.

### D22 — Preserve the raw model generation; `output` is the editable working copy *(recorded 2026-06-14)*
**Decision.** Add an immutable `node_versions.generated_output` (jsonb): the model's
output **as produced**, written once at generation and never mutated. The existing
`output` stays the **human-editable** working copy (D18 unchanged). A manual edit still
folds into `output` in place; it never touches `generated_output`. Both Script and Prompt
edits funnel through the same `updateActiveVersionOutput`, so one `insertVersion` change
covers both nodes; the edit path needs no change at all (it already updates only `output`).

### D23 — A Shot's image context is trimmed to the visually-actionable fields *(recorded 2026-06-16; refines D21)*
**Decision.** When a `Shot` node feeds a **Prompt → image**, render only the **shot's own visual
description** + the **production medium** (`ai_production_type`), via a dedicated
`renderShotForImage`. Drop the rest of the carried reel script — title, type, duration,
strategic objective, on-screen text, voiceover, music & sound, caption, CTA, thumbnail hook.
D21 still holds (the Shot *carries* the full narrowed script, with stable node identity); this
only changes how that script is **flattened for an image prompt**. The full-reel
`renderScriptAsText` is unchanged and still used by **Script** nodes (which legitimately want the
whole brief as downstream text context).
**Why.** A Shot feeds **one reference image**, not a reel. Reading the 20 real Run-01 eval
`shotText`s ([run-01 doc](../../evals/2026-06-14-run-01-prakriti-image-prompt-bootstrap.md)): of
~14 labelled fields, **exactly one** (the shot description) describes what's in frame — the visual
signal is ~5–10% of the context by word count. The rest is **audio / marketing / overlay copy**
that actively hurts an image prompt:
- **Drives homogeneity** (the dominant Run-01 failure). `strategic_objective` has only three
  values across the campaign, keyed to reel type — every VISUAL shot is told, identically, *"create
  product desire through tactile, cinematic, slow luxury visuals,"* manufacturing the one
  lens/lighting/palette recipe the eval flagged. `title`/`caption`/`production` re-assert the same
  brand tone the **Brand-context (KB) block already supplies** — double-dosing.
- **Risks baked-in text.** `on_screen_text`, `caption`, `cta`, `thumbnail_hook` are *overlay* copy
  composited in post, not things in the photographed scene — feeding them invites garbled rendered
  text in the reference plate (and `caption` even carries the FDA compliance words the prompt's
  never-use rule fights).
- **Pure noise.** `type`, `duration`, `voiceover` ("No voiceover…"), `music_sound` (a repeated
  ~50-word boilerplate × 20) carry zero visual information.

Brand palette + casting come from the KB block; lens/composition/lighting from the descriptive
Shot controls (§11.5/§12, D-prompt-controls). So the per-shot text should carry only the subject
and the medium — orthogonal to the prompt-template fix (`prompt-generate` v3).
**Relation to D22 / the eval flywheel.** This is a **context** change, separable from the prompt
template. To A/B the trimmed context against the original, a **global switch** `renderShotContext(script, mode)`
sits behind both renderers, with the mode resolved from the **`SHOT_CONTEXT_MODE`** env var
(`shotContextMode()`): unset/anything → `minimal` (D23 default); `=full` → the pre-D23 full-reel
`renderScriptAsText`. The switch drives **both production *and* the eval-bootstrap route** (which
also records the arm in `inputs_used.contextMode`), so a **Run-02** against the frozen 20-shot
fixture isolates context as the single variable: run once `minimal`, once `SHOT_CONTEXT_MODE=full`,
compare homogeneity. It is **app-wide, not per-experiment** — you can't run both arms at once; flip
the env var and re-run. Keep any `prompt-generate` change out of the same run or attribution is lost
(Run-01 doc §3).
**Scope.** Two pure functions (`renderShotForImage`, `renderShotContext`) + a one-line env reader
(`shotContextMode`) + the `getNodeOutput` `case "shot"` line + the eval route. No schema change; the
Shot node still stores the full narrowed `script`, so flipping the switch needs no re-fan-out.
**Why.** This is the **rail for the eval flywheel** (Step 1 of 4): the highest-value signal
for improving a prompt is the *correction* — *model wrote X, human shipped Y* — and today an
edit overwrites X, destroying it (the one time-sensitive gap: lost signal is unrecoverable).
`generated_output` and `output` answer **two different questions** — *"what did the model
produce?"* (frozen provenance, an attribute of the attempt like `inputs_used`/`params_used`/
`model_used`) vs *"what does the node currently hold/feed downstream?"* (mutable state) — and
are **meant to diverge** after an edit; that divergence *is* the data.
**Refines D18/D19.** D18's "append-only over LLM attempts" now freezes *(inputs, params,
model, **generated_output**)*; `output` remains mutable. D19 is **intact** — `output` is still
the *single* source for display/downstream; `generated_output` is never rendered as the node's
current value, so it is **not** the drift-prone display cache D19 outlawed (a cache is two
fields meant to *match* that can drift; these are two fields meant to *differ*). "Was edited"
is derived (`generated_output IS DISTINCT FROM output`) — no stored flag.
**Scope.** Capture only — no diff (a mechanical, client-side display concern), no viewer, no
`decision`/`note` writes (those land in Step 3 error analysis), no per-save edit trail (two
points is what error analysis consumes; a trail reverses D18 for no current goal).
**Originated.** `2026-06-14-raw-generation-capture-design.md`.

### D24 — Stage 4 splits into Video Prompt → Video Gen; the motion prompt is its own node *(recorded 2026-06-18)*
**Decision.** Stage 4 ships **two** nodes, mirroring the image side (Prompt Stage 2 → Image Gen
Stage 3): a **Video Prompt node** (synchronous text-LLM; writes a Veo-ready *motion prompt*) then
a **Video Gen node** (async Veo job). The motion prompt is a **dedicated node type**
(`video-prompt`) — *not* (A) inline text on the Video Gen node, nor (B) a `target:'image'|'video'`
mode on the existing Prompt node. The Video Prompt node **vision-reads the approved Image Gen
still** to ground the motion in what's on screen, and exposes master controls (camera move /
motion speed) structured from the verified **Veo 3.1 prompting guide** (camera as a standalone
clause, no scene re-description — for image-to-video the frame already carries subject/setting/
style). Inline motion text on the Video Gen node is kept only as a **fallback** for quick tests.
**Why.** A good motion prompt is an *iterated, controlled, vision-grounded* artifact — it earns
versioned attempts (compare), the visible compiled prompt (D3), the eval flywheel (D22), and a
curated controls catalog, exactly like the image Prompt node. The image Prompt node itself is the
*wrong* host: it is hard-tuned for static frames (`prompt-generate` writes "image-generation
prompts for Nano Banana"; controls are lens/composition/lighting), so reusing it would feed Veo a
frozen-frame description. **C over B** was chosen for **canvas legibility** — designers read a node
labelled "Video Prompt" more easily than a hidden mode toggle. **Cost accepted:** some duplicated
machinery + new `VALID_CONNECTIONS` edges (`image-gen/shot/file/draw/text → video-prompt`,
`video-prompt → video-gen`). **Topology — the diamond:** the approved still is needed two ways, so
`image-gen` forks to **both** the Video Prompt node (vision reference) *and* the Video Gen node
(literal first frame), rejoining at Video Gen. A chain can't work — the Video Prompt node's output
is *text*, so the image would never reach Veo. **Amends the PRD** (§7 adds a Video Prompt node;
§9.2/§10 add its edges) — the original single-Prompt-feeds-both model (PRD §10 "Prompt node → Video
Gen node") is superseded for the default path, retained as the fallback.
**Originated.** `2026-06-18-video-prompt-node-design.md`.

### D25 — Async video job: a `generations` row graduates into a `node_versions` row *(recorded 2026-06-18; resolves D12 ↔ D4/D18)*
**Decision.** An in-flight Veo job lives in a new **`generations`** table
(`queued → running → succeeded/failed`, `provider_job_id`, `params`, `error`, `version_id`). On a
**terminal** state it **graduates** into a `node_versions` row — success writes `output` (the clip
storage path) + `setActive`; failure writes `error`. The `generations` row is the disposable async
*scratchpad*; `node_versions` only ever gains **finished** attempts. Veo's Gemini API is
**poll-based (long-running operation, no webhook)**, so a **Vercel Cron** route reconciles running
jobs (~1/min); results reach the canvas via **Supabase Realtime** (D12: "pushed, not polling").
Clip bytes live in Storage `outputs/`; the DB stores only the path (D13).
**Why.** D12 named a `generations` table; D4/D18 say "a `node_versions` row *is* the attempt" —
never reconciled. Async adds `running`/abandoned/retried states; routing that churn through
`node_versions` (a `status` column + in-place `UPDATE` of `output`) fills the append-only attempt
log — the thing the product treats as truth — with half-written rows. A disposable `generations`
table keeps the log clean while honoring "job state must survive a page refresh" (§3.2 — state is
in the DB, never the browser). **Rejected.** Status-on-the-version-row (simpler, but pollutes the
log and bends D18's append-only). **Refines D12.** The table D12 sketched is now built (Stage 4)
with an explicit *graduation* rule into `node_versions`.
**Originated.** `2026-06-18-stage-4-video-gen-node-design.md`.

### D26 — Generation execution is duration-driven; image & video share the `generations` substrate *(recorded 2026-06-18; generalizes D12/D25)*
**Decision.** Every Generate node runs **one execution model with two paths over the same
`generations` row**, chosen by **duration, not modality**:
- **Path A — synchronous.** Provider is request/response and finishes inside the serverless
  function budget (image models today). The Route Handler writes `generations(running)`, awaits the
  model, **graduates** into a `node_versions` row, and returns the finished asset in one request.
- **Path B — asynchronous.** Provider is a webhook-less long-running operation (Veo, D25) **or** a
  Path-A call exceeds its time budget. The handler submits, stores `provider_job_id`, returns
  "Generating…", and a **Vercel Cron reconciler** graduates the row later; Realtime pushes the
  result (D12).
The `generations` row is **always written**; the only difference is **who graduates it** (handler
vs Cron) and **when**. Path is selected **provider-contract-by-default** (each model adapter
declares request/response vs long-running-op), with a **time-budget fallback** that degrades A→B
**with no schema change**. Because either the handler or Cron may graduate, **graduation is
idempotent** — the `generations.version_id` latch + a guarded `UPDATE … WHERE status='running'`
makes it *one generation → at most one `node_versions` row*.
**Why.** D12 named the `generations` table and D25 specced its *graduation* rule, but both were
written **video-first**; image gen was only implied by D12's "Stages 3–4." Stating the model once,
modality-agnostically, stops the Stage-3 Image Gen node from inventing a synchronous shortcut
straight to `node_versions` — which would make the slow-image fallback and the Stage-4 reconciler a
*retrofit* rather than *reuse*. Duration, not "image vs video," is the real axis: image is
synchronous *because today's image APIs are*, and the same substrate reroutes a slow image model
with no new infra.
**Rejected.** (a) *Async-always* (route even fast image calls through Cron) — punishes the common
case with up to a Cron-tick of latency on a call that already finished. (b) *Image fully
synchronous, no `generations` row* — leaves no durable record when an image job stalls or a batch
backs up, and forces a rewrite the day an image model turns slow.
**Refines D12/D25.** D12's "Stages 3–4 … generations table" and D25's graduation rule now hold for
**both** modalities; D26 adds the synchronous closer and the idempotency latch. **D11 unchanged**
(the human still triggers each generation).
**Originated.** `docs/architecture/2026-06-18-generation-execution-flows.md` (full flows + diagrams).

### D27 — Image editing is a new *attempt* on the Image Gen node, not a new node *(recorded 2026-06-28; refines D18/D19/D20/D22; extends Stage 3)*
**Decision.** A targeted image edit (remove / replace / add an element while preserving the
rest of the frame) is modeled as a **new generation attempt in the existing Image Gen node's
append-only version log** (`insertVersion` → `setActive`) — **not** a new "Image Edit" node,
and **not** an in-place output edit (`updateActiveVersionOutput`). Because an edit calls the
model and produces new bytes, it **is** an LLM attempt (D18). The attempt's `inputs_used`
carries lineage breadcrumbs: `baseVersionId` (the attempt it was derived from), `intent`
(`remove`/`replace`/`add`/`freeform`), `instruction` (the edit text), `extraReferenceUrls` (e.g.
a product to add), and a **carried-forward** `promptVersionId` (the base prompt that seeded the
image family). The working `editInstruction` + `editIntent` live on `nodes.data` (human-authored
config, D19) and are snapshotted per attempt. The base image is *the node's current image* — a
prior attempt (`baseVersionId`) **or** a connected File/Draw reference (`baseImageUrl`); editing
an upload **reuses the existing connect-image-to-Image-Gen workflow, not a new node-spawning
case**. Mechanically the whole feature is the existing generate pipeline with only `compile`
swapped for a preservation `buildEditPrompt` (D3) — no second route, no Edit node, no
node-creation action. The UI surfaces the actions as **3 quick-action chips** (Remove/Replace/Add)
that set `editIntent` and pre-fill the instruction box. Each intent composes a **distinct**
template; the composed text is shown as an **editable Final prompt** the operator can override
before running (the sent text is recorded in `inputs_used.editPrompt`, D3). **No schema migration** —
breadcrumbs are `inputs_used` jsonb. The base prompt is
**recorded** on every variation but **not resent** to the edit model (instruction-only edits
preserve better — Gemini image-editing guide). Default to a Gemini editing model (Nano Banana
family); **suggest, don't hard-block** (D9/D21 "mark, don't block").
**Why.** A separate Edit node would place output on a different node than the original,
orphaning everything wired to it (breaks D19/D20) and re-introducing the per-image output-node
sprawl the PRD deleted (§8); it would also fragment the eval refinement trace across nodes.
Keeping edits as attempts in one log makes the journey (`generate → remove cup → add product`)
a single queryable lineage, and turns each edit instruction into an explicit **correction
label** — generalizing D22's generated-vs-shipped signal into the image domain (pixels can't be
hand-edited, so the AI edit *is* the correction). The chain preserves every "before" inherently
(each edit is a new row), so it needs no two-write trick.
**Rejected.** (a) A dedicated **Image Edit node** — breaks D19/D20, sprawls outputs (§8),
fragments the trace, and still needs most of the edit UI. (b) **In-place edit** via
`updateActiveVersionOutput` — that path is for manual edits with no model call; an AI edit runs
the model, so by D18 it must be a new attempt.
**Refines.** D18 (an edit that runs the model is an attempt — now applies to images),
D19/D20 (output stays single-source, edited at the source node), D22 (the before/after
correction signal extends to images via the edit chain). **D26 unchanged** — edits run on the
same duration-driven execution substrate (synchronous today).
**Originated.** `2026-06-28-image-editing-design.md`.

### D28 — Shot Composer: role-aware divergent ideation as a *capture-only* action on the Shot node *(recorded 2026-06-28; refines D21/D23; builds on D22)*
**Decision.** Add a **"Compose variations"** action on the Shot node that turns one thin shot
seed into **4 role-aware, divergent, production-ready ideas**. The designer **picks one** to
rewrite the shot's description (edit-at-source, D20), or **multi-selects** to **promote** extras
into **sibling Shot nodes** (one per idea, **no edges** — human wires each, D11/§15). Inputs: the
shot's **own** `data.script` run through `renderShotForImage` (the D23 trim) + a
**designer-picked role** (required; no inference) + KB compliance/tone/personality slices +
optionally a **vision-read reference image** wired to a new **image-grounding target handle** on
the Shot (image-typed upstreams only — `file`/`draw`/`image-gen`). The role catalog
(`shot-roles.ts`, 10 roles × `slots`/`avoid`) is a curated constant; "learned later" = refine it
from evals. A compose run writes a `node_versions` row (D22 freezes `generated_output = {ideas}`)
but is **NEVER made active** — so the Shot keeps rendering its own description (D19/D20 intact);
on pick, the row's `output` folds in `{selectedIndex, finalDescription}` (the eval signal). No
schema migration. Mechanically the route is ~the Video Prompt route (resolve KB+image →
`buildUserContent` vision → LLM structured JSON → `insertVersion`), minus `setActiveVersion`.
**Why.** Of the deep-research report's four ideas, three already exist (Prompt-node enrichment,
duplicate-to-compare §15, KB compliance). The genuine gap is **divergent ideation** + a **role**
concept the codebase lacked. Composing *after* fan-out (not a gate at fan-out) keeps fan-out
instant and preserves "the human is the scheduler" (D11). Capture-without-activation is D22's own
"two fields meant to differ" pattern (frozen provenance, not a second source of truth), so the
Shot's invariants hold. Seed-from-own-data + image-only grounding mean the dashed Script→Shot
lineage edge is never traversed (seed-and-fork, D21).
**Rejected.** (a) Compose-then-materialize **gate at fan-out** — a blocking review screen, fights
D11. (b) A dedicated **Shot Composer node type** — extra wiring/node. (c) **Role inference** —
less predictable than a picked role. (d) Feeding the composer `strategic_objective` — re-introduces
the Run-01 homogeneity D23 removed. (e) A user-facing **version panel** on the Shot — capture is
enough for MVP.
**Refines.** D21 (adds an enrichment action atop fan-out; keeps seed-and-fork), D23 (carries the
image trim up into ideation). **Builds on** D22 (capture/freeze). **D19/D20 unchanged** (the Shot's
output is still its own `data.script`; compose rows never go active).
**Originated.** `2026-06-28-shot-composer-design.md`. **Runtime walkthrough:**
`docs/architecture/2026-06-28-shot-composer-walkthrough.md`.

### D29 — Approval flag: maker-checker on the version envelope; flag-only, no gate yet *(recorded 2026-06-29; builds on D4/D5/D18/D14; preserves D11)*
**Decision.** Add an **approval flag** to the **uniform `node_versions` envelope (D4)** — so
every node type gets it at once — recording **maker-checker** sign-off on each LLM attempt.
New columns: `approval_status` (`'pending' | 'approved' | 'changes_requested'`, default
`pending`), `approved_by` (soft-identity name of the **checker**), `approved_at`. The existing
`note` carries "changes requested" feedback; the existing **`operator`** column (D14-reserved,
previously empty) is now filled with the **maker's** identity at generation time. Approval
attaches to the **version** (D18), so a **re-generate starts back at `pending`** (old approval
does not carry). Set via an **approval control in the focus view** beside the eval bar
(Approve / Request changes+note / Reset), writing to the **active** version. Shown as a node
status pill (`kb-status-badge` style) + per-attempt status in version history. **Identity is
soft and set once at app start** — a "who are you?" gate (name + `role: senior|designer`) →
`localStorage["creativeos.identity"]`, switchable via a top-bar chip, read by `useIdentity()`;
**spoofable by design** (audit trail without auth). Distinct from `decision: pass/fail` — that
is the **D22 quality/learning** signal, this is the **sign-off gate** (an output can be "good
but not signed off"). **This is a flag only.**
**Why.** "A senior may want to validate LLM outputs before I proceed." Brainstormed down from a
full gating/triggering workflow to its simplest useful primitive. The flag is the foundation
that gating/triggering/RBAC would later read from, so shipping it first delivers the audit value
immediately and de-risks the rest. Filling `operator` finally gives the D14-reserved maker field
meaning. App-start identity (not lazy-on-approval) attributes **both** maker and checker, and is
the natural seam a real login slots into later (soft→hard = a *data* migration, not a redesign).
**Rejected.** (a) **Connection gating now** (unapproved output can't be wired downstream) —
deferred; the flag must exist first. (b) **Auto-advance / trigger-on-approval** — would revisit
D11 (human-is-scheduler); explicitly dropped for MVP. (c) **Reusing `decision` for approval** —
zero-migration but conflates quality-eval with sign-off; they diverge. (d) **Lazy identity at
approval time** — loses the maker's identity. (e) **RBAC enforcement** — needs real auth.
**Preserves.** D11 (nothing auto-runs; the flag changes no scheduling). **Builds on** D4
(envelope), D5 (active pointer), D18 (per-attempt), D14 (identity seam).
**Originated.** `2026-06-29-approval-flag-design.md`.

### D30 — Storage backend moves to GCS (single bucket, ownership-prefixed paths) *(recorded 2026-06-30; preserves D14)*
**Decision.** New uploads go to a single Google Cloud Storage bucket `creativeos-assets`
(region `asia-south1`, uniform access, public-read via `allUsers: Storage Object Viewer`).
Objects are organized by ownership, not asset kind:
`clients/{clientId}/canvases/{canvasId}/nodes/{nodeId}/{kind}/{name}` for node-scoped
assets, `clients/{clientId}/{kind}/...` for client-scoped assets. Filenames are
`{sanitized-slug}__{UTC-iso-ms}Z.{ext}`. A thin `src/lib/storage/` wrapper exposes
per-kind upload helpers (`uploadNodeFile`, `uploadImageGen`, `uploadVideoGen`,
`uploadClientLogo`, `uploadBrandImage`, `uploadKBDocument`) plus a polymorphic
`removeObject` that routes by URL shape (GCS URL → GCS delete; `supabase.co` URL →
Supabase delete, for legacy assets). The seven existing call sites swap mechanically.
DB columns continue holding plain `text` URLs — no schema migration; old `supabase.co`
URLs continue to resolve.
**Why.** Supabase Storage free tier caps at 1 GB; CreativeOS storage growth
(image-gen + video-gen + KB docs + node files) outpaces that quickly. GCP is already
on the plan. Ownership-prefixed paths enable per-client / per-canvas listing, audit,
and bulk-delete from the bucket alone — capabilities the flat
`{kind}/{nodeId}/...` layout inherited from Supabase did not allow.
**Rejected.** (a) **Multi-bucket GCS** — Supabase's per-kind buckets were
organizational, not security; GCS does the same with prefixes in one bucket and
avoids per-bucket IAM/CORS/lifecycle duplication. (b) **Migration of existing
Supabase assets** — MVP scope; old URLs continue to resolve from Supabase. (c)
**Signed URLs / private bucket** — no behavior change from current Supabase setup
(everything is public-by-URL today); can split a private bucket out for KB docs
later if privacy becomes a requirement.
**Preserves.** D14 (storage credential lives server-side only via service-account
key — no browser-side GCS uploads in this iteration).
**Originated.** `2026-06-30-gcs-storage-migration-design.md`.

### D31 — Canvas autosave is non-destructive: delete only client-tracked tombstones *(recorded 2026-06-30; builds on D8/D11)*
**Decision.** The whole-canvas snapshot save upserts present rows but deletes **only the
node/edge ids the client explicitly removed since load** (tracked as `removedNodeIds` /
`removedEdgeIds` tombstones in the canvas store), never "everything not in my snapshot." A
pure `planReconcile(snapshotIds, removedIds)` computes the delete set; the DB layer is a thin
caller. **Why.** The old `delete … NOT IN (snapshot)` made every client an authority on the
entire canvas, so a stale session's autosave **deleted nodes another session had just added** —
the reported data loss (and the same bug for one user with two tabs). Deleting only observed
removals means a node this client never saw is never touched. **Rejected.** Per-node delta
saves (more correct — never rewrites an untouched shared node — but adds dirty-tracking and
reshapes the action contract; deferred as YAGNI for MVP). **Builds on** D8 (edges point to
nodes), D11 (human-is-scheduler; saves stay whole-canvas, just safe).
**Originated.** `2026-06-30-canvas-autosave-concurrency-design.md`.

### D32 — Optimistic concurrency via `updated_at`; conflict = save-mine-then-merge *(recorded 2026-06-30; builds on D31; canvas-level complement to D11; **SUPERSEDED by D33**)*
> **Superseded.** Two concurrent sessions ping-ponged (`replaceCanvas` re-triggered autosave → position oscillation) and mine-wins resurrected deleted nodes. Replaced by the D33 pessimistic lock. The merge machinery (`replaceCanvas`, the `updated_at` token) was removed; D31 non-destructive deletes were kept.
**Decision.** Autosave carries the `canvases.updated_at` loaded with the canvas as an optimistic
token (bumped by the migration-0008 child-table triggers — no new column). On a token mismatch
the server **force-writes the local edits** (safe per D31, so the other session's added nodes
survive) and returns the **refetched** canvas, which — because my write already landed — is
exactly *mine ∪ their additions*; the client adopts it silently via `replaceCanvas` (preserving
selection). **Why.** Detect overlap and never silently lose work, without real-time infra. The
common disjoint-edit case keeps both sessions' work; only same-node edits resolve **mine-wins**.
**Accepted limitations.** (a) same-node edit → mine wins; (b) a node the other session deleted
but I still hold is resurrected; (c) a tiny in-flight-edit window can be overwritten by the
merge. All inherent to safe-snapshot + mine-wins. **Rejected.** A new `version` column + RPC
(YAGNI — `updated_at` already detects overlap); a Reload-button UX (discards in-flight work);
silent auto-reload (discards local edits). **Deferred.** Real-time sync (Level 2, Supabase
Realtime) and CRDT same-field merge (Level 3). **Builds on** D31; complements D11.
**Originated.** `2026-06-30-canvas-autosave-concurrency-design.md`.

### D33 — Pessimistic single-writer canvas lock; retires D32's optimistic merge *(recorded 2026-07-01; supersedes D32; builds on D31, D29, D9, D13)*
**Decision.** A canvas is edited by one session at a time. The lock lives in `canvases` columns
(`editing_session_id` / `editing_name` / `editing_heartbeat_at`, migration `0010` — `0009` was
D29), keyed by an unguessable **per-tab session id** (not identity, so even the same person's
second tab is read-only); held iff the heartbeat is within `STALE_MS` (45s), refreshed every 15s.
An atomic `acquire_canvas_lock` RPC does acquire + stale take-over in one statement.
**Server-enforced** — `saveCanvasAction` rejects writes from non-holders (`{ ok: false, lockLost
}`). Second openers are **strict read-only** (one `canEdit` gate via `CanvasEditableContext`
blocks canvas edits, generation, parse, AND D29 approval) with a "{name} is editing" banner and an
explicit **take-over-when-stale** button. Depends on the D29 identity system (`<IdentityGate>`
guarantees a holder name). **Why.** Mine-wins full-snapshot merge (D32) cannot give clean
concurrent editing — preventing concurrency at the source is simpler and correct. **Rejected.**
Realtime Presence (new dep; still needs a server guard — future), `pg_advisory_lock`
(connection-bound; incompatible with serverless actions), client-only enforcement (a stale tab
could still write), a per-person key (wouldn't stop the same person's two tabs), keep-D32-and-
guard-the-loop (treats a symptom). **Deferred.** Live viewer sync (Level 2) + CRDT (Level 3);
server-guarding the generate/approval routes for defense-in-depth (append-only, so client gate
suffices for MVP). **Retires** D32's conflict/merge/`replaceCanvas`; **keeps** D31 (deletes now
stick — no second writer). **Originated.** `2026-07-01-canvas-pessimistic-lock-design.md`.

### D34 — Canvas-level read-only Review surface; approval decoupled from the D33 lock *(recorded 2026-07-02; builds on D29, D33, D18/D5, D8; preserves D11; promotes the review-surface half of F4)*
**Decision.** A per-canvas **read-only review queue** at `/clients/[id]/canvases/[cid]/review` — a
master-detail surface (reusing the eval-review viewer shell) listing one row per node of type
`prompt | video-prompt | image-gen | video-gen` whose **active** version (D18/D5) needs review
(`approval_status ∈ pending | changes_requested`; an Approved filter flips it). Reached from a
"Review" action on each canvas row (never via the lock-acquiring editor). Reuses `listNodes` (**no new
query**) + a pure `buildReviewQueue`; Approve/Request-changes reuse `setVersionApprovalAction`, writing
to the **displayed** version id. Detail pane is **progressive disclosure**: Tier 0 (output + maker/when
+ status + actions) eager; Tier 1 (prompt · refs/still · shot) lazy on expand via the existing
`getUpstreamOutputs` (a `GET /api/nodes/[id]/context` route); Tier 2 = Open in canvas. **Approval is
decoupled from the D33 lock** — the review route is not the canvas editor and the action has no lock
guard, so a senior reviews N items without opening N canvases (D33's "viewers can't approve" is a
canvas-UI gate, not a server guard). **Why.** The D29 approval *state* existed but had no fast surface;
node-by-node canvas review is too slow for production volume. **Rejected.** Client-level aggregate
inbox *for the MVP* (deferred — a later data-source swap on the same component), a submit-for-review
state, gating/auto-advance generation (would revisit D11), a media-grid layout (fails text prompts), an
in-editor review panel (would fight the D33 lock). **Preserves D11** (no auto-advance; human still
schedules). **Deferred.** Cross-canvas inbox, submit lifecycle, notifications, batch approve, count
badges, shot-based grouping (needs shot lineage downstream nodes don't store), campaign entity.
**Originated.** `2026-07-02-production-review-mode-design.md`.

### D35 — Generation Tray: canvas-scoped, navigation-only job shelf derived from the `generations` substrate; image gen joins the substrate *(recorded 2026-07-05; builds on D26, D12/D25, D9, D33, D18/D5; preserves D11)*
**Decision.** A **flat, canvas-scoped shelf** floating over the canvas (right-edge overlay, hidden when
empty) listing one item **per generation node** (`image-gen | video-gen`) whose latest `generations`
job row is `running | succeeded | failed`, rendered **Running / Ready / Failed** with shot label +
asset type. **Clicking an item does one thing: fly the canvas to that node (`setCenter`) and open its
focus view.** No tray-level actions. Item **leaves** on approval of the active version (retention =
"until approved"), a newer generation, or node deletion. Everything is **derived on read** (D9) — a
pure `deriveTrayItems(nodes, edges, latestJobs, approvals, now)` + `resolveShotLabel` (upstream
edge-walk to the nearest `shot`, fallback to node title); **no tray table, no new column, no
migration.** Live via **one canvas-level Supabase Realtime channel** on `generations`
(`node_id`-filtered client-side; coexists with the untouched per-node `use-video-gen-status`). **Image
gen joins the substrate** — the (still synchronous) image route now writes `insertGeneration` →
`succeedGeneration`/`failGeneration` (the primitives video already uses), which is what D26 always
assumed but the route never did; a `running` **image** row past a ~60s threshold is **derived stale →
Failed** (D9), covering a client that disconnects mid-request. Requires two small reusable plumbing
additions: wrap the canvas in `<ReactFlowProvider>` (viewport API reachable from a sibling) and lift
`focusedNodeId` to the canvas store (open a focus view programmatically). **Why.** Video was already
non-blocking but had no consolidated cross-reel view of "what's generating / just finished"; image
blocked its drawer and left **no** record at all. The tray removes waiting confusion and gives one
click back to the finished node. **Rejected.** A stored `tray` table (duplicates derivable state —
violates D9); denormalizing `canvas_id` onto `generations` (a migration for no gain — filter
client-side); promoting image gen to trigger.dev async (contradicts D26's sync fast path; the row is
memory, not a completion guarantee); tray-level approve/retry/edit (belongs in the focus view — concept
note §8.4); prompt/compose/parse jobs in the tray (only long-running generation). **Preserves D11** (the
tray never auto-advances or triggers a step — click = navigate). **Deferred.** The **guided next-node
flow** (auto-create/connect/place the next node + "Save and create…" CTAs) — the *other half* of the
origin note, a separate spec built on this one; live approval reconciliation across sessions (currently
next-load); a cross-canvas/global tray. **Originated.** `2026-07-05-generation-tray-design.md`.

### D36 — Guided next-node flow: declarative chain of "Create next" CTAs; never auto-generates *(recorded 2026-07-05; builds on D35, D21, D24, D8; preserves D11; the deferred second half of the D35 origin note)*
**Decision.** A contextual **"Create next"** action on each pipeline node that **saves → creates →
connects → places → opens** the next node, and **never runs a model** (the designer sets controls,
verifies inputs, clicks Generate — preserves D11). The chain: `Shot →(image prompt) prompt →(image
generation) image-gen →(video prompt) video-prompt →(video generation) video-gen` (video-gen is
terminal). The whole progression is **one declarative config** `GUIDED_CHAIN` + a pure
`planGuidedNext(source, nodes, edges)` (mirrors `deriveTrayItems`/`planReconcile`): returns the
`nextType`, an `existingId` (**idempotent** — if the next node already exists it **navigates**, never
duplicates), a `position` (`placeNextTo` = +360 x, nudge y on overlap), and `edgesToCreate`. Two steps
wire **two** parents (D24): image-gen→video-prompt also wires **shot** (action context); video-prompt→
video-gen also wires **image-gen** (start frame) — resolved by promoting the tray's `findShotAncestor`
to a shared `findAncestorOfType` in `canvas/graph.ts` (findShotAncestor becomes a one-line delegate).
A store action `guidedCreateNext(sourceId)` applies the plan (or returns the existing id) and flushes
autosave; a shared `<GuidedNextButton>` renders as a **dashed-primary chip** on the Shot card (no focus
view) or a **primary button** in the prompt/image-gen/video-prompt focus-view footers, and on click
navigates via **`focusedNodeId`** (the D35 seam, now extended to `prompt`/`video-prompt` nodes). The
image-gen CTA is **enabled once a still exists**, with a **"Not approved yet" nudge** when unapproved —
approval **guides, never gates** (D29). **Why.** Four node-creates + six edges per shot was most of the
setup clicks on a fanned-out reel; the tray removed *waiting* friction, this removes *setup* friction —
and the tray already built the two seams it needs (`focusedNodeId`, the ancestor walk). **Rejected.**
Auto-generating any step, even cheap prompt text (contradicts D11; the designer must set controls +
verify inputs); a dedicated linear "Runner" surface (stays in-canvas); auto-selecting reference images
(speculative/error-prone — the designer wires refs); creating a duplicate on repeat click (navigate
instead); inferring "next" from `VALID_CONNECTIONS` (it allows multiple targets — a curated chain is
needed). **Preserves D11** (never schedules a generation). **Deferred.** The dedicated Runner surface;
batch "fan all shots' chains"; reference auto-selection. **Originated.**
`2026-07-05-guided-next-node-flow-design.md`.

### D37 — Image Edit mode: a tabbed composer (annotation + connected-ref selection) over the D27 edit pipeline

**Decision.** Add a `Generate | Edit` tab to the Image Gen focus view. Edit mode adds (a) a
separate-layer annotation overlay on the base image, (b) toggle tiles to mark which *connected*
nodes are the edit's references, and (c) a "Modify" intent chip. It sends an annotated
composite + a chosen `extraReferenceUrls` to the **existing** D27 edit route; the base image is
shown even with no prior attempt, so a connected/clipped reference is editable immediately.

**Why.** Designers need to *point* at edit regions and to *choose* which reference feeds an
edit, and editing a connected/clipped reference must be visible without a prior generation —
all without a new pipeline or storage mechanism.

**Rejected.** Ad-hoc uploaded references in the composer (would add a storage path — instead
mark connected nodes); pixel masks (prose-level visual hint only); a separate Edit node /
second route (violates D27 §4.1).

**Refines.** D27 (adds the composer UI + two additive route fields; the edit pipeline is
unchanged).

**Originated.** `2026-07-05-image-edit-mode-design.md`.

### D38 — Model-aware image-edit region control (mask vs text); retire the burned-in composite

**Decision.** The Edit region is carried in the *selected model's* native channel — OpenAI via a
real alpha **mask** (`images.edit` mask; the user **paints the region**; the base image is sent
**clean**), Gemini via **text only** (no drawing). A `supportsMask` capability flag on the model
spec drives both the UI (paint vs type) and the payload. The D37 burned-in annotation composite
is **retired**.

**Why.** Compositing the drawn marks into the base image reproduces them into the output (a black
scribble rendered onto the edited photo); native channels (mask / text) don't. Mask polarity is
locked by empirical verification.

**Rejected.** Keeping the composite (it is the bug); passing an annotated image as a Gemini
reference (reintroduces marks-in-pixels, off-pattern for Gemini multi-image, undocumented);
auto-interpreting freehand marks / drawing on Gemini (deferred, not this cut).

**Refines.** D37 (partially reverses its "pixel masks are a non-goal" stance) / D27.

**Originated.** `2026-07-06-image-edit-model-aware-masking-design.md`.

### D39 — Explicit "Set as base" for connected reference images

**Decision.** The edit base is an **explicit, persisted choice** (`baseReferenceNodeId` on
`ImageGenNodeData`), surfaced as a hover **pin** on each non-base reference tile. Resolution
(pure `resolveBaseNodeId`): a generated attempt always wins (base = the attempt); otherwise the
pinned node wins **when still connected**, else fall back to the first-connected image (the prior
implicit rule) — never a dangling base. The pin is hidden while an attempt is the base
(`canSetBase = !baseIsAttempt`). The chosen base drives both the annotated preview and the
`baseImageUrl` sent to the edit route; the previous base rejoins the selectable extras.

**Why.** The base was silently `connectedImageNodes[0]` — the earliest node in the canvas node
list (≈ creation order), *not* connection order — so it reassigned invisibly as the operator
connected/disconnected references and could never be chosen. An explicit pin makes the base
operator-controlled and stable across reconnection.

**Rejected.** Re-basing onto a reference *after* a generation exists (bigger behavioral change to
the generate→iterate loop; YAGNI for this cut — attempt still wins); a full base-picker in
`ConnectedInputsCard`; inferring base from edge-creation order (still invisible/unstable).

**Refines.** D37 / D27 (fills the base-selection gap both specs flagged as unbuilt).

### D40 — Prompt focus view becomes a left-rail master–detail

**Decision.** The Prompt focus view (`prompt-focus-view.tsx`) is reorganized into a **left rail +
detail pane** (master–detail). Rail items, top to bottom: **Prompt** (default) → a **Connected · N**
group listing each upstream node → **Details** → **Sent to model**. The right pane renders the
selected item:
- **Prompt** — the compose editor: **Instruction** (textarea + one-row shot controls + Generate) on
  top, **Generated prompt** below (eyebrow + a `v1 v2…` **version-chip strip**: hover = version
  details, click = switch via the existing restore; output at 16px, capped height).
- **A connected node** — that node's read-only detail (reuses `ConnectedDetailView`; no back button
  needed — the rail returns).
- **Details** — Brand KB slices, then an `hr`, then Review (eval + approval). Carries the approval
  status badge on its rail item.
- **Sent to model** — the frozen request as `line`-variant tabs (System prompt / Compiled input /
  Attachments), heading supplied by the rail item.
Usage/cost stays in the header. **All controls are shadcn primitives** (`Button`, `Textarea`, `Tabs`)
— no native controls (this rule was codified in `CLAUDE.md`). New pieces: `prompt-version-chips.tsx`,
pure helpers `describeApprovalPill` / `buildVersionChips` (`lib/nodes/prompt-focus.ts`), and
`NodeIcon` exported from `connected-inputs-card.tsx`. Folds in **YUV-165** (the "Generated prompt"
eyebrow + output prominence); YUV-165's Video Prompt view is a tracked fast follow.

**Why.** The view showed everything at once, so the primary path (write → generate → read) competed
with metadata/approval/eval/model-request, and the generated output sat *last*, unlabelled (YUV-165).
A master–detail rail makes Prompt the primary surface and turns each secondary concern (each connected
input, the Brand KB + review, the model request) into a plain "select → render" item — simpler and a
better fit than peer tabs for "one editor + a list of inspectable things."

**Rejected.** Segmented **Compose/Details tabs** (first built; the Base UI `Tabs` controlled-value
switching fought the bottom-sheet flex layout and didn't switch reliably — replaced by the rail);
a right-side drawer; collapsible icon rails; a fully-minimal editor with no review-state signal (kept
the approval badge on the Details rail item instead).

**Refines.** Supersedes YUV-165's "keep bars but de-emphasize" with "move off the primary surface into
rail items." Preserves D29 (approval flag), D33 (read-only sessions), D35/D36 (`GuidedNextButton` in
the header). **Originated →** `2026-07-12-yuv187-prompt-focus-simplify-design.md` (that spec's tab
design was superseded during implementation by this rail; see its top note).

### D41 — Reference gallery is a right drawer, not a modal *(recorded 2026-07-14)*

**Decision.** The reference-image picker becomes a **right-side drawer** (`Sheet` primitive) that
stays open across canvas interactions. Two tabs — **References** (Drive) and **Assets** (canvas
generations) — feed a masonry / list content area with `react-intersection-observer` infinite
scroll. Selection persists across tabs; commit is either the Add button or **drag-and-drop** onto
the canvas pane or an eligible node (auto-connects on node drop). Drive images are queried
**flat by recency** across My Drive + Shared with me + shared drives in a single call — no folder
tree; folder + "shared only" filters live in a popover and are applied client-side over the
loaded pages. Full-res is only fetched when the operator commits (click-Add or drop), then
streamed to GCS via the existing `/api/nodes/[id]/file/drive` endpoint. Session-cached
(module-level singletons); an explicit refresh button re-fetches.

**Why.** The old dialog blocked the canvas — the operator couldn't drag a picked image onto a
specific node. Folder-tree navigation was slow when the actual mental model is "recent images
across everything." A drawer that stays open + recency-sorted flat listing + drag-drop turns the
picker into a working surface.

**Rejected.** Modal dialog (blocks canvas, no drag-onto-node); left sidebar (cramps the canvas
surface); floating palette (fights the generation tray); server-side Drive search (deferred —
client-side substring over loaded pages is enough for v1); persistent selection across
drawer close (deliberate reset on close to avoid stale-selection surprises); infinite scroll
via `scroll` event handler (`react-intersection-observer` is cleaner).

**Refines.** Supersedes the D8-era modal picker. Preserves D33 (autosave flush is called before
Drive uploads, so the newly-added node rows exist by the time `/api/nodes/[id]/file/drive`
runs — falls back to a bounded retry on "not found"). Preserves D14 (Drive thumbnail/file
proxies remain unauthenticated but obscurity-gated). Preserves D29/D34 (adding via the drawer
doesn't touch approval state; it just spawns new file nodes).

**Originated →** `2026-07-14-gallery-drawer-design.md`.

### D42 — Organizations: the tenant layer above `clients` *(recorded 2026-07-15; extends the D1/D10 single ownership tree; promotes the tenancy half of F1)*

**Decision.** A new `organizations` table is the tenant and isolation boundary. `clients`
gains an `org_id` FK; because every table already FKs up to `clients`, every row inherits
its org through the tree — no other table changes. Users live in `profiles`
(`user_id` → `auth.users`, `org_id`, `display_name`, `role`), membership-shaped so
multi-seat later is additive rows, not a schema change. The pilot runs **one user per org**.

**Why.** First external agency. Agencies never share client brands, so org = agency is the
smallest model with hard isolation; user-as-tenant breaks the moment an agency wants a
second seat.

**Rejected.** User-as-tenant (no org layer); per-agency separate deployments (operational
dead end — every fix ships N times, no product-level org concept).

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§4, §6.1).

### D43 — Supabase Auth (email+password, invite-only) fills the D29 identity seam *(recorded 2026-07-15; supersedes D14; fulfills the seam D29 reserved)*

**Decision.** Supabase Auth with email+password, **invite-only** (seed script creates each
org + user; no self-serve signup). Next.js middleware guards every page and API route
(no session → `/login`); webhook/cron routes keep shared-secret auth. `useIdentity()`
swaps its *source* from localStorage to the session + `profiles` row — call sites
unchanged, exactly as D29 planned. `node_versions.operator` / `approved_by` stay text,
now stamped from the profile's display name; promotion to `user_id` FKs remains backlog.
Role stays cosmetic (D29). The D33 lock is unchanged (per-tab, composes with login).

**Why.** Real isolation needs a real caller identity; Supabase Auth is already in the
stack and password reset comes free.

**Rejected.** SSO / Google login (pilot); self-serve signup; enforced RBAC (needs
multi-seat to matter).

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§5).

### D44 — App-layer org enforcement at the chokepoints; RLS only where the browser reads *(recorded 2026-07-15; builds on D42/D43; preserves the D14-era service-role server path)*

**Decision.** The service-role server client stays. Org isolation is enforced in app code
at the existing chokepoints: `withClient` verifies `client.org_id` = caller's org
(**404** on mismatch — never confirm foreign resources exist); deeper routes (nodes,
canvas, eval, server actions) walk their ownership chain (node → canvas → client) and
apply the same check; list queries filter by `org_id`; `/api/ingest-image` loses its
deliberate D14 openness. RLS is enabled on exactly the two browser-read tables
(`generations`, `client_kb_jobs`) so authenticated realtime only delivers the caller's
org's rows.

**Why.** Same isolation for a fraction of the risk: an RLS-everywhere rewrite touches all
34 service-role call sites and 10+ tables; the chokepoints already exist.

**Rejected.** RLS-everywhere (deferred to hardening as defense-in-depth, not undone by
this path); per-agency deploys (see D41).

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§6.2–6.3).

### D45 — Learning scopes: platform / segment / client; knowledge flows downward only *(recorded 2026-07-15; extends D6/D17's ambient-context model across the tenant boundary)*

**Decision.** Three scopes: **platform** (common system prompts/playbooks — code, ships to
all orgs), **segment** (e.g. DTC — future, a tag on clients + platform-curated artifacts),
**client** (Brand KB / instruction set — that org only). Shared pools are
**hand-curated by Yuvabe only** — never pipeline-fed from tenant data. Tenant data never
flows up or sideways; "do you learn from our data?" → no. No segment schema in the pilot.

**Why.** Composition downward is safe; automatic upward distillation would move one
agency's client insights into another agency's outputs — a data leak in IP form.

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§8).

### D46 — Pilot accepts public GCS capability URLs; signed access is hardening *(recorded 2026-07-15; extends D30; risk accepted in writing)*

**Decision.** Generated/uploaded files stay public GCS URLs in the pilot. Paths embed
UUIDs (unguessable capability links, server-derived per D30), but a leaked URL is
world-readable indefinitely. Accepted because signed URLs / an authenticated media proxy
touch every image/video render path — too much surface for the pilot. Step-2 fix: signed
URLs or a media proxy.

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§10).

### D47 — Org credits: derived-on-read metering, monthly hard cap, off-platform invoicing *(recorded 2026-07-15; extends D9 and the D26 generation substrate)*

**Decision.** 1 credit = 1 USD of provider cost (the existing
`generations.credits_consumed` unit). `organizations.monthly_credit_limit` (`null` =
unlimited); month-to-date usage is **derived on read** — `SUM(credits_consumed)` over the
org's tree for the calendar month; no ledger table, no cron. A single
`assertOrgWithinBudget` check at the generate chokepoint hard-stops new model runs at the
limit (viewing/editing/approving unaffected; in-flight overshoot accepted). Monitoring:
org-facing `used / limit` readout; Yuvabe-facing `org_credit_usage` DB view. Payments,
invoices, plans stay off-platform.

**Why.** The pilot needs to *monitor* consumption per org (and cap runaways) — not to be
a billing product. Metering already existed; only the org dimension was missing.

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§9).

### D48 — Multi-tenancy hardening of the Drive gallery: subtree containment; folder picker is platform-org-only *(recorded 2026-07-15; builds on D41 and `clients.drive_root_folder_id`; closes the cross-tenant gaps the PRD's artifact inventory surfaced)*

**Decision.** The per-client Drive root that already ships
(**`clients.drive_root_folder_id`**, set via the client-settings folder picker) becomes
the Drive **tenancy boundary**: `/api/drive/browse` and the file/thumbnail proxies are
session-guarded and **server-constrained to the client's configured root subtree**
(retiring D41's "unauthenticated but obscurity-gated" proxies note). The **folder picker**
(`/api/drive/folders`) necessarily browses the whole platform Drive, so it is restricted
to **Yuvabe's org**; agency clients get their root set by Yuvabe — an agency-shared
folder can be wired the same way, no per-org OAuth. A `null` root (the default) means no
Drive gallery for that client. Scoping is by folder **ID**, never name-matching.
`ingest-image` likewise loses its D14 openness and joins the org-checked chokepoints.

**Why.** The Drive token is Yuvabe's account: without containment, an external agency
could browse Yuvabe's Drive (other clients' references) — and the picker exposes exactly
that by design. Name-matching was rejected because renames break it and a name collision
(an agency naming its client after a Yuvabe folder) would cross orgs.

**Rejected.** Org-level on/off gate (coarser than the shipped per-client root);
name-matching; per-org Drive OAuth (too heavy for the pilot).

**Originated →** `docs/CreativeOS Multi-Tenancy Pilot PRD.md` (§7).

### D49 — Org membership is a join table from day one *(recorded 2026-07-16 from the auth design spec of 2026-07-15; design-stage, not yet built. Note: the spec originally numbered its decisions D48–D52, colliding with D48 above — renumbered here to D49–D53; the spec was corrected to match)*

**Decision.** User↔org membership lives in an **`org_memberships` join table** from day one — not a `profiles.org_id` column.

**Why.** Multi-seat orgs become row inserts, never a schema migration.

**Rejected.** A single `org_id` column on profiles.

**Originated →** `2026-07-15-auth-multi-tenancy-design.md` (§13).

### D50 — Two role axes: `platform_role` in the JWT, `org_role` on the membership *(recorded 2026-07-16; design-stage)*

**Decision.** `platform_role` lives in `auth.users.app_metadata` (a server-set JWT claim); `org_role` lives on `org_memberships` (mutable, per-membership).

**Why.** Platform powers and org seats are independent axes — two homes, no collision.

**Rejected.** One merged role field.

**Originated →** `2026-07-15-auth-multi-tenancy-design.md` (§13).

### D51 — `proxy.ts` is optimistic-only; the DAL owns identity *(recorded 2026-07-16; design-stage)*

**Decision.** Next.js 16 `proxy.ts` performs only an optimistic session check; full identity/org context resolution lives in the DAL (`src/lib/dal.ts`) wrapped in React `cache()`.

**Why.** Authorization must live at the data-access layer, resolved once per request — the edge proxy can only be a fast first filter.

**Rejected.** Resolving full auth context in middleware.

**Originated →** `2026-07-15-auth-multi-tenancy-design.md` (§13).

### D52 — Impersonation via HttpOnly cookie override *(recorded 2026-07-16; design-stage)*

**Decision.** Super-admin impersonation is an HttpOnly cookie (`orgId` override read in the DAL) — no session swap — with a persistent banner.

**Why.** No credential switching, trivially reversible, always visible.

**Rejected.** Swapping the Supabase session.

**Originated →** `2026-07-15-auth-multi-tenancy-design.md` (§13).

### D53 — `useIdentity()` API frozen; internals swapped *(recorded 2026-07-16; design-stage)*

**Decision.** The `useIdentity()` public API is frozen; its internals move from localStorage to Supabase session + profiles.

**Why.** Every call site survives the auth migration unchanged.

**Rejected.** A new identity hook plus a call-site rewrite.

**Originated →** `2026-07-15-auth-multi-tenancy-design.md` (§13).

### D54 — Copilot architecture: server thinks, client acts, human gates *(recorded 2026-07-16; the copilot build — D54–D71 — merged to main this date. Specs: `2026-07-14-creativeos-copilot-design.md` (part 1), `../../copilot/copilot-design-part-2.md`, `2026-07-13-copilot-playbook-runner-design.md`; principles P1–P8 in `../../copilot/copilot-primitives-and-patterns.md`)*

**Decision.** The copilot's model only ever returns decisions, proposals, and references; **all graph mutation is client-side** through the canvas store's recipes.

**Why.** Keeps the security/undo boundary in the client — a confused model can propose, never mutate.

**Rejected.** Server-applied mutations; one mega-call streaming prose+refs+actions (forces partial-JSON parsing).

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§4, §7).

### D55 — Three stateless calls per copilot turn *(recorded 2026-07-16)*

**Decision.** Prose (stream), references (`json_schema`), and actions (`tools`) are three separate stateless calls orchestrated by the client.

**Why.** Zero partial-JSON parsing; each call has one job.

**Rejected.** Unified AI-SDK streaming with interleaved tool calls.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§4, §7).

### D56 — Node ref handle: uuid-derived `TYPE-XXXX` *(recorded 2026-07-16)*

**Decision.** Every node has a stable, human-visible handle (`nodeHandle` = type abbrev + first 4 uuid chars, a pure function). Chat, tools, @-mentions, and elicitation all speak handles.

**Why.** Referenceable identity with zero storage that can never re-point; agent-created nodes are usually untitled.

**Rejected.** Positional numbering (rots on add/delete); a persisted counter (storage + concurrency).

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§3, §7).

### D57 — @-mention is human-directed grounding *(recorded 2026-07-16)*

**Decision.** The human names the nodes that matter (`@HANDLE`, `@selected`); resolution is client-side (`resolveMentions`, zero model calls); the copilot never volunteers candidate pickers.

**Why.** Removes LLM guessing/enumeration; the human owns relevance.

**Rejected.** A model-asks-clarifying-questions candidate-picker flow.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§7, §10.1).

### D58 — CreativeOS is a workflow with one agentic cell *(recorded 2026-07-16)*

**Decision.** The script→shots→image run is a deterministic workflow; genuine agency (an observe-decide loop) is reserved for the per-shot "is this image good enough?" repair cell — added later, budget-capped, plugged into one playbook step's `run`.

**Why.** The flow's steps are enumerable in advance, so an agent adds latency/cost without benefit; a loop earns its cost only where outcomes are unpredictable. Test: *in a workflow you can number the steps before running; in an agent you can only number the iterations.*

**Rejected.** An autonomous agent that plans the whole run.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§8.1–8.3, §8.7, §10.4).

### D59 — One single-shot lane first; parallelize after it works *(recorded 2026-07-16)*

**Decision.** Build one shot's lane end-to-end (script → shot → prompt → image) before any multi-shot orchestration.

**Why.** The parallel run is the same lane repeated per row — proving one lane de-risks everything and wastes nothing.

**Rejected.** Building the multi-shot orchestrator up front.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§8.4, §8.7).

### D60 — The copilot is the run's command bar + driver + narrator *(recorded 2026-07-16; refines D54's docked-panel interaction model)*

**Decision.** Language drives the existing nodes; the canvas holds the work. The copilot is not a container you work inside.

**Why.** Work stays visible and editable in the graph the rest of the product understands.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§8.7).

### D61 — Speed comes from workflow techniques, not agency *(recorded 2026-07-16)*

**Decision.** The speed levers are parallelism, a language entry point, and model-filled control defaults — all workflow techniques.

**Why.** Names the real levers so agency isn't mistaken for a speed tool.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§8.3, §8.7).

### D62 — Parallel runs visualize on the canvas matrix *(recorded 2026-07-16; agreed direction, DEFERRED — not built)*

**Decision.** When runs parallelize: rows = shots, columns = stages; the run moves a spotlight across columns; completed stages collapse to compact launchers.

**Why.** The canvas already IS the parallel view (fan-out lays N rows); anything else duplicates it.

**Rejected.** Per-shot tabs (parallel in name only); a floating run-board panel (a second canvas to keep in sync).

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§8.5, §8.7).

### D63 — Copilot writes gate by blast radius *(recorded 2026-07-16)*

**Decision.** Cheap / reversible / structural ops (`create_script_node`, `parse_script`, `add_node`, `open_node`, `connect_nodes`) execute instantly via client recipes; only real-cost, irreversible ops (generation) pause for the human.

**Why.** Friction only where it earns its keep.

**Rejected.** Gating every mutation (the original read-only proposal card, since removed).

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§9.1, §9.5).

### D64 — `open_node` is one general verb, not per-type openers *(recorded 2026-07-16)*

**Decision.** One opener drives the shared `focusedNodeId` store signal; each node type owns which surface opens (Composer for a Shot, focus view otherwise). All 10 node types are wired to the signal.

**Why.** Keeps the `create → open → act` grammar general; the tray and guided flow already drove the same signal.

**Rejected.** `open_shot_composer` and friends — one opener per node type.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§9.1, §9.5, §10.3 prep).

### D65 — `parse_script` auto-fans-out *(recorded 2026-07-16)*

**Decision.** Parsing a script drops its Shot nodes onto the canvas directly (the same `fanOutShots` engine as the manual button).

**Why.** Fan-out is the next lane step and the engine already existed.

**Rejected.** Leaving fan-out a separate manual click.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§9.2, §9.5).

### D66 — The ref handle shows on every node, in the header *(recorded 2026-07-16; refines D56)*

**Decision.** All 10 node types render the handle in the card header next to the type label — what you SEE is byte-identical to what you TYPE (`@SHOT-1A2B`).

**Why.** Uniform, discoverable, and identical to what the copilot and @-mentions resolve.

**Rejected.** Handle on only title-bearing types; above-the-title placement.

**Originated →** `2026-07-14-creativeos-copilot-design.md` (§9.3, §9.5).

### D67 — Complex copilot commands are routed playbooks, not agent plans *(recorded 2026-07-16; the playbook runner shipped in the same merge)*

**Decision.** The model routes a sentence to a **hardcoded playbook** (`run_playbook(name, slots)`) and extracts slot values at predefined decision points; code owns all step sequencing. Playbooks are data — new ones are registry additions, not architecture.

**Why.** Every target flow's steps are enumerable in advance (routing is a workflow pattern, per Anthropic); debuggability and cost.

**Rejected.** Model-authored step lists; an autonomous planning agent.

**Originated →** `2026-07-13-copilot-playbook-runner-design.md` (§2.1–2.2, §10).

### D68 — Slot-filling is frame-based with authored elicitation *(recorded 2026-07-16)*

**Decision.** Playbook slots are required/optional fields with **authored per-slot questions**; completeness is checked by CODE. Replies resolve client-first (`@`-mentions / "none" — zero model calls) with a model fallback; inferable slots are never asked (one shot on canvas → it's the shot).

**Why.** The task-oriented-dialogue pattern: deterministic, testable asks; Ask-when-Needed.

**Rejected.** Letting the model decide when and what to ask.

**Originated →** `2026-07-13-copilot-playbook-runner-design.md` (§2.2, §8, §10).

### D69 — Human actions are first-class playbook steps with store-predicate completion *(recorded 2026-07-16)*

**Decision.** A run pauses on a human step and resumes when a **pure predicate over the canvas store** goes true — level-triggered: one subscription is the wake-up, the predicate over current state is the decision. The advance is **published to the store before any recipe fires** (idempotent advance — a re-entrant subscription call must no-op; violating this duplicated 931 image nodes in testing).

**Why.** LangGraph's HITL shape with zero framework — the client-side brain already shares state with the UI; level-triggering survives pre-completed steps, and missed or duplicate wake-ups are harmless.

**Rejected.** LangGraph/AG-UI infrastructure; polling the model to ask "is the user done?"; edge-triggered event listeners (the lost-signal problem).

**Originated →** `2026-07-13-copilot-playbook-runner-design.md` (§2.3, §10); principles P5–P6.

### D70 — Generation steps always pause: the L6 HITL gate *(recorded 2026-07-16; refines D63)*

**Decision.** In a playbook run, generation steps are HUMAN steps — the run never auto-fires a generation. The long-owed HITL gate lands as a *pause in the run*, not an approve-button card.

**Why.** Blast-radius rule: real cost + irreversibility pause; structural steps stay instant.

**Originated →** `2026-07-13-copilot-playbook-runner-design.md` (§2.5, §10).

### D71 — One run at a time, session-scoped; cancel keeps created nodes *(recorded 2026-07-16)*

**Decision.** A new complex command mid-run asks finish-or-cancel; cancelled runs keep the nodes they created; run state lives in the canvas store with no page-reload durability.

**Why.** v1 simplicity; created nodes are real work (delete is one click); Trigger.dev is this repo's durability answer *if ever needed*.

**Rejected.** Concurrent runs; cross-session checkpoint persistence.

**Originated →** `2026-07-13-copilot-playbook-runner-design.md` (§2.3, §6, §10).

### D72 — One connect semantics: `canConnect(src, tgt)` backs every connection entry point *(recorded 2026-07-16)*

**Decision.** One ordered helper in `canvas-nodes.ts` validates all four connection call sites — manual drag, drag affordance, the copilot's `connect_nodes`, and the focus-view `+ Add`. Chat and canvas are two entry points into the same semantics; connect itself is instant (cheap/reversible, per D63).

**Why.** The rule was inlined twice and two more consumers arrived; one helper prevents divergence. Ordered on purpose — direction is load-bearing.

**Rejected.** Per-surface ad-hoc wiring; a symmetric `areConnectable`; a proposal gate for connect.

**Originated →** `2026-07-12-copilot-connect-and-selection-design.md` (§9).

### D73 — `@selected` is insert-time expansion to visible handle tokens *(recorded 2026-07-16)*

**Decision.** Picking `@selected` expands the current canvas selection into literal `@HANDLE name` tokens in the composer at insert time; the resolver is unchanged.

**Why.** Transparent and editable; can't drift between typing and send; reuses `resolveMentions`.

**Rejected.** A live `@selected` keyword resolved at send time (selection drift; resolver special-case).

**Originated →** `2026-07-12-copilot-connect-and-selection-design.md` (§9).

### D74 — Implicit selection context travels side-channel, dismissible per turn *(recorded 2026-07-16)*

**Decision.** The canvas selection rides along as ids merged into `mentionedIds` at send — the typed message is never rewritten — shown as a dismissible chip whose dismissal is keyed to the selection signature.

**Why.** Grounding without polluting the visible history; dismissal must reset when the selection actually changes.

**Rejected.** Prepending expanded `@HANDLE` tokens (pollutes history); always-attached context (forces deselection to ask unrelated questions).

**Originated →** `2026-07-14-copilot-selection-context-design.md` (§6).

### D75 — Agent-created nodes place at the viewport center *(recorded 2026-07-16)*

**Decision.** `add_node` / `create_script_node` place the new node at the visible canvas center (`screenToFlowPosition`), offset half a node so its center sits there.

**Why.** "Appears where I'm looking" beats off-screen-right on a populated canvas.

**Rejected.** Cursor position (undefined for chat-driven actions); the rightmost-plus-offset `placeNewNode` heuristic for copilot creates.

**Originated →** `2026-07-12-copilot-connect-and-selection-design.md` (§9).

### D76 — Ref badges flip size at a zoom threshold, never counter-scale *(recorded 2026-07-16)*

**Decision.** Node ref badges switch between two sizes at a zoom threshold via a boolean store selector — no continuous `scale(1/zoom)` counter-scaling.

**Why.** Constant-size labels overflow and collide at far zoom; continuous interpolation re-renders on every zoom tick.

**Rejected.** `scale(1/zoom)`; continuous font interpolation.

**Originated →** `2026-07-14-copilot-selection-context-design.md` (§6).

### D77 — Credit accounting becomes an append-only ledger with atomic row-locked reservation; supersedes D47 *(recorded 2026-07-21; from the auth staging rollout plan, Stage 3)*

**Decision.** `credit_transactions` (`org_id`, `generation_id`, `amount`, `type` ∈
{reservation, consumption, refund, adjustment}, `created_at`) replaces the derived-on-read
`SUM(credits_consumed)`. `reserveCredits()` locks the org's row, sums this-month
reservation+consumption rows, rejects if the estimate would exceed the limit, else inserts a
`reservation` row before the job dispatches. Job success settles the reservation to actual
cost via a `consumption` row; failure/cancel zeroes it via a `refund` row. Month boundary
pinned to UTC.

**Why.** Derived-on-read summing can't stop two concurrent requests near the cap from both
passing — nothing is reserved until after the job runs. A row lock at reservation time closes
that race, and an append-only ledger gives reconciliation and future billing a real audit
trail instead of one mutable number.

**Rejected.** Keeping `SUM(credits_consumed)` derived-on-read (D47's original shape) —
right-sized for the initial design, revisited once the race condition and audit-trail gap
were named explicit requirements for the rollout.

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 3).

### D78 — RLS backstop expands to every independently-read org_id table; standing rule going forward; refines D44 *(recorded 2026-07-21; Stage 2)*

**Decision.** RLS moves from "the two Realtime tables" (D44) to every table that carries
`org_id` directly and is read by something other than a `withClient()`-guarded route —
`generations`, `node_files`, `client_kb_jobs`, `canvases`, `credit_transactions`. Standing
rule: any future migration adding an `org_id` column adds its RLS policy in the same
migration. Each policy also matches the JWT's `platform_role` claim directly, so a
super_admin's own Realtime subscription or impersonation session isn't blocked. `clients`
itself stays app-layer-only (D44) — it's never read outside a `withClient()`-guarded path.

**Why.** Workers, webhooks, and Realtime subscriptions read these tables independently of
`clients` — D44's chokepoint-only model didn't reach them once `org_id` was pushed down
directly onto each one.

**Rejected.** RLS on every table regardless of read path (D44's original reasoning still
holds for `clients`, `nodes`, `node_versions` — no independent read path exists for them yet).

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 2).

### D79 — Async workers revalidate a job's org_id against the resource's current org_id before processing *(recorded 2026-07-21; Stage 2)*

**Decision.** Generation workers run under the service-role key (RLS-bypassing by design, no
session to check against). Each job row carries its `client_id`/`org_id` immutably from
creation; before processing, the worker re-fetches the target resource and confirms its
current `org_id` still matches the job's. A mismatch is dropped and logged, never processed.

**Why.** D44's app-layer chokepoints and D78's RLS both assume a session; workers have
neither. The job row is the only trustworthy source of tenant identity available to them.

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 2).

### D80 — org_memberships: one active org per user enforced by a unique index; last owner of an org can't be removed or demoted; refines D49 *(recorded 2026-07-21; Stage 1)*

**Decision.** `UNIQUE(user_id)` on `org_memberships` makes "one org per user" a database
guarantee in the pilot, not just convention. A trigger blocks removing or demoting the last
`owner` row of an org.

**Why.** D49 designed the join table for future multi-seat but left both invariants implicit;
an org silently left without an owner, or a user in two orgs at once during the single-seat
pilot, are bugs worth making structurally impossible now rather than debugging later.

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 1).

### D81 — Impersonation adds an audit log and a read-only default; writes require explicit elevated-mode entry; refines D52 *(recorded 2026-07-21; Stage 4)*

**Decision.** Impersonation sessions are read-only by default. Making a write as an
impersonated org requires a separate, explicit "enter elevated support mode" action.
`impersonation_audit_log` records operator, target org, start/end time, mode, and actions for
every session and every elevated-mode entry. The impersonation cookie is also re-checked
against the operator's *live* super_admin status on every request, not just when the cookie
was set.

**Why.** D52 established the no-session-swap cookie mechanism but didn't distinguish looking
from acting, or log either — for a feature whose whole purpose is one operator quietly
seeing/touching another org's data, both are the difference between "support tool" and
"unaudited backdoor."

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 4).

### D82 — No CLI onboarding script; org/user creation ships as the admin UI in Stage 1 *(recorded 2026-07-21; Stage 1)*

**Decision.** `scripts/seed-org.ts` is dropped from the plan. `/admin/orgs/new` (org + user +
membership in one submission) is the only onboarding path, built as part of Stage 1 rather
than deferred behind a script-first MVP. Bootstrapping the very first Yuvabe super_admin
account (before any UI can exist to create it) is a one-time manual step via the Supabase
dashboard/admin API, documented as a setup note — not app code, not a maintained script.

**Why.** A CLI script and a UI form for the same six steps is duplicated logic with two things
to keep in sync; building the UI first (not the script-then-UI dual path the 2026-07-15 spec
described) means there's exactly one onboarding path to test and maintain, and it's the one
non-technical Yuvabe staff can actually use.

**Rejected.** Script-first with the UI as a later nice-to-have (the 2026-07-15 spec's original
§10/§11 shape); building both in parallel.

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (Stage 1).

### D83 — Auth ships to staging as four independently-deployable stages *(recorded 2026-07-21)*

**Decision.** The auth build lands on staging as four ordered stages, each a mergeable,
demoable increment: **(1)** foundation — schema, Supabase Auth, DAL, `withClient()` org check,
and the admin onboarding UI; **(2)** RLS backstop + async worker tenant check (D78/D79); **(3)**
credit ledger (D77); **(4)** impersonation (D81). (1) is a hard prerequisite for the rest. (2)
ships next because it's the cheapest, most isolated hardening with no new user-visible
surface — no reason to hold it behind feature work. (3) and (4) each depend only on (1) and
can build in parallel with (2); (4) is sequenced last because it's the highest-blast-radius
feature (an operator viewing/acting inside another org's data), and benefits from (1)–(3)
having already proven out on staging first.

**Why.** Each stage is independently testable and reversible on staging; a defect isolated to
one stage (say a ledger bug in Stage 3) doesn't block onboarding new agencies via Stage 1 or
require re-testing impersonation to isolate.

**Originated →** `2026-07-21-auth-staging-rollout-plan.md` (all sections).

### D84 — Forced password change on first login is deferred, not built in the pilot *(recorded 2026-07-21; Stage 1C)*

**Decision.** No forced password-change flow ships in this pass. `loginAction` redirects
straight to `/` on a successful sign-in — no `must_change_password` app_metadata flag, no
`/account/password` page. Applies to every login, operator or future agency owner alike: they
sign in with whatever password they were given and that's it.

**Why.** Cut to reduce complexity in the pilot's first login pass — an explicit scope
reduction, not an oversight. Nothing about the rest of the design depends on it; the temp
password shown once at org-creation time (D82) remains the only credential-handoff step.

**Rejected.** Building it now as originally sketched in the 2026-07-15 spec's User Lifecycle
(§ "Prompted to change password on first login").

**Note for 1D:** the future `createOrgWithOwner` (Stage 1D, admin onboarding UI) must not set
`must_change_password` either — this decision applies there too, not just to the Stage 1C
login path.

**Originated →** `2026-07-21-auth-stage-1c-login-enforcement.md`.

### D85 — super_admin's normal app view is scoped to their own org; cross-org visibility lives only in /admin and (later) impersonation *(recorded 2026-07-21; Stage 1D; resolves a tension between D42's spec §6 and §7)*

**Decision.** `withClient()` and the client/canvas list queries (`listClients`,
`listArchivedClients`, `listRecentCanvases`) no longer bypass the org check for
`super_admin`. On the normal app — client list, canvases, everything outside `/admin` —
`developer@yuvabe.com` sees only Yuvabe's own clients, exactly like any other org's owner.
Cross-org visibility is confined to `/admin`'s own queries (`listOrgsWithClientCount`,
`getOrgById`, `listOrgMembers`), which operate on `organizations`, not `clients`, and are
already `requireSuperAdmin()`-gated. Broader cross-org access (viewing another org's actual
canvas workspace) is deferred to Stage 4 impersonation — until it ships, not even
super_admin can browse an agency's data outside `/admin`'s summary view.

**Why.** The original 2026-07-15 spec (D42) was internally inconsistent: §6 said list
queries have "no filter for super_admin" (unfiltered, always); §7's impersonation flow
implied the opposite — `resolveOrgId()` returns the caller's own org from the membership
table by default, only switching on an explicit impersonation cookie. Built to §6 first
(1C/1D initial pass), then caught during 1D's manual isolation testing: with §6's behavior,
the Yuvabe operator's own workspace showed every onboarded agency's clients mixed in with
Yuvabe's — doesn't scale past a couple of agencies, and makes the whole point of an audited
impersonation feature moot (why build "enter as org," logged, if you can already see
everything all the time regardless). §7's model is more secure, matches the design's own
stated impersonation semantics, and keeps blast radius proportional to intent: "administering
the platform" (`/admin`) is a different action from "acting as an org" (the normal app).

**Rejected.** Keeping the blanket bypass (§6 as literally written) — simpler, no rework, but
doesn't scale and undercuts D52's impersonation design.

**Originated →** `2026-07-21-auth-stage-1d-admin-onboarding-ui.md`.

### D86 — Dropped a pre-existing `anon_read_generations` RLS policy that silently defeated the new org-isolation policy *(recorded 2026-07-23; Stage 2B)*

**Decision.** `generations` carried a pre-existing `anon_read_generations` policy
(`qual: true`, `roles: {public}`) predating this rollout — not recorded in any migration,
likely a leftover from the pre-auth era (D14, "whole app open," never cleaned up when login
was added). Postgres OR's permissive RLS policies together, so this unconditional policy
granted public read access to every row — including to unauthenticated `anon` requests
hitting Supabase's REST API directly, bypassing the Next.js app entirely — regardless of
0014's new org-scoped `org isolation` policy on the same table. Dropped in migration `0015`.

**Why.** Found only by inspecting `pg_policies` directly after applying 0014; the migration's
own `rowsecurity`/row-count checks reported success without revealing a second policy quietly
overriding the first. Left in place, the RLS backstop just built for `generations` would have
been cosmetic — present in the catalog, provably inert in practice.

**Originated →** `2026-07-21-auth-stage-2b-rls-backstop.md`.

### D88 — Default-deny RLS enabled on every remaining table; supersedes the "app-layer only, no RLS" half of D44 *(recorded 2026-07-23; Stage 2B follow-on)*

**Decision.** All 10 tables that still had RLS disabled after 2B (`clients`, `nodes`,
`node_versions`, `edges`, `organizations`, `profiles`, `org_memberships`,
`client_brand_images`, `client_kb_documents`, `client_kb_versions`) now have RLS enabled
with **zero policies** — default-deny for `anon`/`authenticated`. `org_memberships`
additionally got one narrow policy (`user_id = auth.uid()`, self-read only), because the
`org isolation` policies on `canvases`/`client_kb_jobs`/`generations` (D78) subquery it to
find the caller's org, and RLS applies across that subquery too.

**Why.** Confirmed via `information_schema.role_table_grants` on staging: `anon` — fully
unauthenticated, no login required — held `SELECT`/`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` on
all 10 tables, reachable directly through Supabase's REST API using the public anon key
(embedded in every page the site serves), completely bypassing `proxy.ts`, the DAL, and
every `withClient`/`withCanvas`/`withNode` check built across Stage 1 and 2A. D44's
"app-layer only, RLS deferred as backstop" reasoning assumed these tables were merely
*unreached* by direct browser access — it did not verify the underlying grants, which
(per Supabase's default project setup) make "RLS disabled" equivalent to "world-readable
and world-writable" for any table the default grants still cover. This was a live,
currently-exploitable gap on staging, not a theoretical one.

**Fix was cheap, unlike what D44 avoided.** D44 rejected "RLS-everywhere" because writing
and maintaining correct per-org *policies* across ~34 service-role call sites and 10+
tables was too large a lift for the pilot. This decision does not do that — it enables RLS
with **no policies**, which is a single `alter table ... enable row level security`
per table and nothing else, since the app's real data access always goes through the
service-role client (`createServerSupabase()`), which bypasses RLS regardless of policy
count. Nothing in the app's behavior changes. Only the unintended direct-REST-API path
closes.

**Rejected.** Leaving these tables as app-layer-only (D44 as originally scoped) — correct
in spirit, but never actually verified against the real grant state, and wrong in practice
once checked.

**Originated →** `2026-07-21-auth-stage-2-index.md` (post-2B finding).

### D89 — Authenticate the generation completion webhook with a shared secret *(recorded 2026-07-23; Stage 2C)*

**Decision.** `/api/webhooks/generation` had no authentication at all — unlike
`/api/webhooks/kb-build`, which already checked `Authorization: Bearer
TRIGGER_WEBHOOK_SECRET` before processing anything. Fixed with the same secret, in two
forms: the internal Trigger.dev path (`video-generate.ts` calling this app's own webhook)
sends the identical `Authorization` header; the Kling path (an external provider calling
back a URL, not guaranteed to forward custom headers) carries the secret as a `token`
query parameter on the callback URL instead. Both checks share one extracted helper,
`isAuthorizedWebhook()`, now used by both webhooks.

**Why.** Found while scoping Stage 2C's originally-planned D79 tenant check — a distinct,
larger gap than D79 itself. Without this, anyone who knew or guessed a `generationId` (or
a Kling `provider_job_id`) could POST a fake "succeeded" result with an
attacker-controlled `videoUrl`, which the server fetches and uploads to GCS as if it were
the real output — a data-integrity issue and a mild SSRF-adjacent risk, not just a
missing-check formality.

**Superseded in part by D90.** The Kling path described above (URL-token auth, since an
external provider calling back isn't guaranteed to forward headers) no longer exists — D90's
Kling rewrite moved completion to internal polling, so Kling never calls this webhook at all
anymore. `isAuthorizedWebhook()`'s header-based check (the internal Trigger.dev path) still
stands unchanged; only the now-dead Kling branch and its `?provider=kling&token=...` URL
shape were removed from `route.ts` when merging D90's rewrite in.

**Originated →** `2026-07-21-auth-stage-2c-worker-tenant-check.md`.

### D90 — Kling integration rebuilt against verified docs; polling replaces webhook *(recorded 2026-07-23; renumbered from a D77 collision at merge — this branch had already assigned D77 to the credit-ledger decision above)*

**Decision.** The 6 live Kling models (`v1-5`/`v1-6`/`v2-1`/`v2-1-master`/`v2-6`/`v3`) were
built with no working citation and no working host — every Kling generation on `main` is
broken. Turns out Kling runs two real API generations side by side: a legacy unified
`/v1/videos/image2video` endpoint (`model_name` field selects version; this is where
`cfg_scale`/`camera_control`/`mode` genuinely live) and 5 dedicated per-model endpoints
(`contents[]`/`settings`/`options` shape, no `cfg_scale`/`camera_control`/`mode` at all).
The old code reached for generation-1 fields but called the wrong host with the wrong
body shape, so it never worked either way. Rebuilt against exactly the 5
latest-generation models, verified from official docs the user fetched directly from
`kling.ai/document-api/`: `kling-3.0-turbo`, `kling-2.6`, `kling-2.5-turbo`, `kling-3.0`,
`kling-o1`. The legacy-endpoint models (`v1`/`v1-5`/`v1-6`/`v2-master`/`v2-1`/
`v2-1-master`) are confirmed real but deliberately out of scope for this pass, not
re-added. Completion moves from webhook (`callback_url` + `provider_job_id` DB lookup) to
polling `GET /tasks` inside the Trigger.dev task, matching the existing Veo pattern —
chosen specifically for log visibility into in-flight/failed jobs, which the pure-webhook
design couldn't provide (webhook route had no logging, and a lost callback left a
generation stuck with no trace).

**Why.** Unverified third-party API surfaces are exactly where a plausible-looking
contract silently fails end-to-end; the fix is citing every field against a real, fetched
doc, not re-deriving from memory or assuming "looks familiar" means "verified." Polling
was chosen over webhook+reconciliation because it's the simpler mechanism already proven
by `veo.ts`, and per-iteration logging directly answers "is this job alive and what's it
doing" without a second scheduled job.

**Rejected.** Re-adding the legacy-endpoint models in this pass (real, but needs the
linked Capability Map page first to know which fields apply per model — not implementing
without that source, same mistake otherwise). Webhook + structured logging only (still
has a delivery-failure blind spot). Webhook + scheduled reconciliation sweep (adds a
second job/code path for marginal benefit over polling, which already logs and can't
lose a callback since there is none).

**Originated →** `2026-07-23-kling-api-correction-design.md`, supersedes
`2026-07-11-kling-video-gen-integration-design.md`.

### D78 — Video Prompt → Video Gen is provider-aware (Target selector + text-camera variants) *(recorded 2026-07-23; refines D24; the Kling `camera_control` path is SUPERSEDED by D79)*

**Decision.** The motion prompt is shaped for its target provider (`text-camera` for Veo/Sora,
`external-camera` for Kling), selected by a Target selector on the Video Prompt node that locks to a
connected Video Gen node's provider when present. For Kling, camera was originally driven by a native
`camera_control` param via a curated visual grid on the Video Gen node, and the prompt written
camera-silent. A default `negative_prompt` is prefilled for Kling.

**Why.** D24 shipped a Veo-only motion prompt; the registry has since grown Kling models with a
different prompt shape. The Target selector + provider-shaped prompt variants are the durable part of
this decision; the `camera_control` channel is not (see D79).

**Rejected — text-primary (A).** Simpler/single-node but leaves Kling's camera to prose and the
`negative_prompt` unused.

**Refines** D24. **Originated →** `2026-07-23-provider-aware-video-prompt-design.md`.

### D79 — Uniform text-camera across all providers *(recorded 2026-07-25; refines D24; reverses D78's Kling `camera_control` signal)*

**Decision.** Camera is a uniform text-in-prompt control authored on the Video Prompt node (the
`CameraSelect` grid) for every provider. Kling's `camera_control` path — gen-node grid, axis sliders,
`kling-camera.ts`, and the request emission — is removed. The Target selector is retained and switches
only the prompt variant (shared spine + minimal per-provider deltas).

**Roster (integrated `main`).** Veo 3.1 Lite/Fast/Quality + Sora 2 + Kling's five verified models
(D77). NOTE: the consolidation design as originally written paired uniform text-camera with a *pruned*
roster (Kling 3.0 only, Sora + legacy Kling dropped); that pruning is **not** adopted — the integrated
`main` keeps D77's full verified Kling roster and Sora 2. Only the uniform-text-camera design is taken
from the consolidation work. *(ADR numbering reconciled during the 2026-07-26 three-branch integration;
these were recorded as clashing D77/D78 entries on parallel branches — final numbering to confirm on review.)*

**Why.** D78 assumed Kling drives camera via `camera_control`; the official Kling capability map shows
`camera_control` is Kling-1.5-only — Kling 3.0+ use a separate, un-integrated Motion Control feature.
Both vendors' prompt guides recommend camera-in-text. Uniform text-camera is less code and a more
consistent UX.

**Rejected — finish D78 as built.** Would ship a camera control no kept model honors and diverge the
Prompt-node UX by provider for no capability gain.

**Refines** D24. **Reverses** D78's camera-signal model. **Originated →**
`2026-07-25-video-provider-consolidation-design.md` (research:
`../../architecture/2026-07-25-video-provider-capability-research.md`).

### D80 — Preservation-first motion prompt + Veo `negativePrompt` *(recorded 2026-07-26; refines D24; builds on D79)*

**Decision.** The shared motion-prompt spine (D79) is made **preservation-first**: it drops the hard
word cap and restates the fixed subject identity (product shape, label, logo, lettering, colours,
props, lighting) so branded products hold — uniformly, for every provider, not just Veo. The camera
catalog uses precise, invariant-naming vocabulary ("constant distance, height, focal length"). Veo
visual-defect suppression is driven by its native `negativePrompt` param with a product-tuned default
(no bare `text`/`logo`, so a product's real label survives); bare "No X, no Y" negations stay out of
the positive prompt. Veo's built-in prompt rewriter (`enhancePrompt`) is left enabled.

**Why.** D24/D79 shipped a terse author. Google's Veo 3.1 guidance — "more detail, more control", a
dedicated negative-prompt field, and specific camera vocabulary — are quality levers the terse path
can't reach, and they matter most for branded-product preservation. Folding preservation into the
shared spine keeps it uniform across providers (D79).

**Rejected.** Negatives-only (positive prompt stays lean → identity never stated); an intent-driven
preservation *mode* toggle; `enhancePrompt: false` now (rewriter kept on — the first lever if QA shows
preservation slipping).

**Refines** D24; builds on D79 (folds preservation into the shared spine). **Originated →**
`2026-07-26-veo-preservation-first-prompt-design.md`. *(Originally drafted as a clashing D78 on the Veo
branch; renumbered during the 2026-07-26 three-branch integration — final numbering to confirm on review.)*

### D81 — Kling O1 params follow the live endpoint, not the 3.0-omni doc table *(recorded 2026-07-27; corrects the O1 row of `2026-07-23-kling-api-correction-design.md` §Per-model settings fields)*

**Decision.** `kling:kling-o1`'s params are pinned to what `POST /omni-video/kling-o1` actually
accepts, which is **not** what the published omni docs describe:
- **duration** — a `5` / `10` **select**, not a 3–10 slider. Kling returns
  `400 {"code":1201,"message":"Duration only supports 5 or 10 seconds when no refer_image is provided"}`,
  and `buildKlingContents` only ever emits `first_frame`/`last_frame`, so the unrestricted branch is
  unreachable by construction. Two non-contiguous stops cannot be a range control, so the control
  *type* changes for O1 — 3.0 keeps its slider.
- **audio** — `native` / `off`, not `original` / `off`. `original` retains a *reference video's*
  soundtrack; we never send `base_video`/`feature_video`, so it produced silence. O1 previously had
  no reachable audio-on value at all. A stored `original` migrates to `native` (same billing tier).
- **multi_shot** — now always sent, defaulting `false`, and exposed as a toggle like 3.0. Omitting
  it was not neutral: Kling's server-side default is `true`, so every O1 clip was silently opting
  into shot cuts, against the product intent recorded for 3.0.

Both duration and audio are additionally normalised in `buildO1Settings`, because nothing
re-validates persisted node params on load.

**Why.** The O1 row was read off the `/omni-video/kling-3.0-omni` doc page, which enumerates
duration 3–15 with no `refer_image` caveat — but that page documents a **different path** than the
one we call. The live endpoint's own validator is the only authority we have for `kling-o1`; there is
no O1-specific doc page. Kling 3.0's 3–15 range **was** re-verified against
`/image-to-video/kling-3.0` and is correct — the two models genuinely differ.

**Rejected.** Widening duration to 3–15 on the strength of the omni doc page (wrong endpoint);
implementing `refer_image` as part of this fix (that is the real feature — Ref chip → up to 7 images,
`@image_n` prompt refs, arbitrary duration — and needs its own design); clamping 3.0's duration too
(doc-confirmed correct); dropping stale `original` audio to `off` (loses the user's intent to have
sound).

**Known-unfixed, surfaced by the same doc pass:** `settings.negative_prompt` appears in **neither**
endpoint's schema — we send it on both Kling models with a long prefilled default and Kling silently
ignores it, so that textarea is currently decorative. `build3_0Settings` also falls back to
`multi_shot ?? true`, contradicting `multiShotParam`'s declared `false` default, so pre-toggle 3.0
nodes still generate multi-shot. Neither is changed here.

**Corrects** the O1 row of `2026-07-23-kling-api-correction-design.md` (which remains authoritative
for the other four Kling models). **Originated →** live-API debugging, 2026-07-27; official Kling
docs pasted in by the user (kling.ai returns HTTP 446 to automated fetches).

### D91 — OpenAI reference images are normalized server-side, never blocked on dimensions *(recorded 2026-07-28)*

**Decision.** For OpenAI image-gen models, aspect-ratio (>3:1), max-edge (3840px), and
multiple-of-16 constraints are enforced by **auto-correcting the image server-side**
(center-crop, downscale, round-down) immediately before the `images.edit`/`images.generate`
call, instead of gating on them in `validateReferenceImages`. Per-image size (50MB) and Gemini's
aggregate size cap remain hard blocks — no resize fixes an outright-too-large file.
`background: "transparent"` + `output_format: "jpeg"` (invalid combo — JPEG has no alpha) is
silently corrected to `output_format: "png"`, same philosophy.

**Why.** Root-caused 27 of 35 staging+prod OpenAI image-gen failures
(`generations.status='failed'`) to a leaky validation gate: `validate.ts` skips its
dimension checks whenever image metadata wasn't backfilled, which happens routinely on
multi-reference edits (up to 16 images via `assembleEditReferences`) — so bad-dimension images
reached OpenAI and failed there with an unactionable error instead of being caught upfront.
Normalizing unconditionally, right before the provider call, can't be bypassed the way a
pre-flight metadata-dependent gate can.

**Rejected.** Fixing the validation backfill instead (still leaves a block-the-user UX for a
problem that's trivially auto-fixable); padding instead of cropping for the aspect-ratio fix
(adds visible blank space to what OpenAI sees as reference content).

**Originated →** `2026-07-28-openai-image-gen-error-remediation-design.md`.

### D92 — Pre-generation input-token estimate becomes a static derived formula, not a live vendor call *(recorded 2026-08-03)*

**Decision.** Replace `countOpenAIInputTokens`/`countGeminiInputTokens` (OpenAI's
`responses.inputTokens.count`, Gemini's `countTokens` — both real network calls made on every
debounced param change) with pure synchronous functions: `180 + refCount × 260` for Gemini
(all 4 variants — the fit is model-independent), `190 + refCount × {330 | 1550}` for OpenAI
(per-model per-reference constant; `gpt-image-2` tokenizes references at ~5× the rate of
`gpt-image-1`/`-1-mini`). Constants derived from 659 real (non-test-client) historical image
generations across staging + production, rounded up from p90 to preserve the existing
never-under-reserve philosophy. Output-cost tables in `cost.ts` are untouched — they were
already static and were never the latency source.

**Why.** The "Est. N credits" label felt laggy because every param tweak triggered a real
vendor round-trip purely to count input tokens, even though input cost is a small fraction of
total cost for every priced model here (output pricing dominates) and this estimate never
touches real billing — settlement always uses the actual provider `usage` from the real
generation call, not this pre-flight number.

**Rejected.** Caching live results by `(model, quality, size, refCount, promptHash)` (still
pays live latency on first hit of any new combination); keeping the live call for accuracy
(unnecessary — real settlement doesn't read this value, and input cost's share of the total
is too small to matter).

**Originated →** `2026-08-03-image-input-cost-static-estimate-design.md`.

### D93 — Image-gen's pre-generation estimate is computed client-side, no API route at all; refines D92 *(recorded 2026-08-03)*

**Decision.** Delete `/api/nodes/[id]/image-generate/estimate/route.ts` entirely.
`image-gen-focus-view.tsx` now imports `estimateImageGenerationCostUsd` (D92) directly and
calls it inside `useMemo` — matching video-gen's `computeVideoCost`, which has always been
called straight in the render body with no route at all. Required moving
`aspectRatioToOpenAISize` from `providers/openai.ts` (which imports `sharp` + the OpenAI SDK,
real server-only dependencies) into `cost.ts` (which has never had one), and dropping
`estimate.ts`'s now-unnecessary `"server-only"` guard.

**Why.** D92 made the estimate's own computation synchronous, but
`image-gen-focus-view.tsx` still reached it through a `fetch()` to our own API route, and that
route's `withNode` wrapper does a real Supabase query (`nodes` joined to `canvases`/`clients`)
plus `resolveCallerContext()` on every single call — a genuine DB + auth round trip on every
param change, independent of how fast the estimate math itself is. The user caught this
directly by comparing image-gen's estimate against video-gen's (verifiably instant) and asking
why they didn't match. D92 alone was an incomplete fix for the underlying complaint (perceived
latency), even though it correctly eliminated the actual vendor API call it targeted.

**Rejected.** Keeping the route but optimizing `withNode` (e.g. caching the node lookup) —
solves the wrong layer; video-gen proves the lookup isn't needed for a preview estimate at
all, since nothing about *cost* depends on node/canvas/client identity, only on
model/quality/size/referenceCount, all already known client-side.

**Refines →** D92 (same commit family, same design doc, extends its scope after
implementation surfaced a latency source D92's own analysis didn't cover).

**Originated →** `2026-08-03-image-input-cost-static-estimate-design.md` §6.
### D92 — Client Moodboards are URL-first; bytes are re-hosted only on use *(recorded 2026-07-28; builds on D13, D14; revises the reference-clipper target model)*

**Decision.** A **client-level Moodboard** — a named, reusable collection of reference images ("Face
cream", "Mother's Day") owned by a client, like the Brand KB and Drive references (PRD §6). Boards are
filled by a small **MV3 capture extension** (right-click any image on the web → "Add to moodboard",
sticky target board) and by in-app **add-by-URL**, and are browsed as a **Moodboards tab** in the
existing Gallery drawer (board list → board contents, mirroring the Drive folder drill-down). Storage
is **URL-first**: an item is a row holding the image URL + the provenance page URL — nothing is fetched
or stored at add time, and boards render by hotlinking. **Full-res bytes are re-hosted to GCS only when
an item is dragged onto the canvas** and becomes an ordinary File node (`POST /api/nodes/[id]/file/from-url`,
a near-clone of the existing Drive re-host route). Two tables (`moodboards`, `moodboard_items`); the
extension-facing routes are open, per D14.

**Why.** Pinterest cannot be embedded (it sends `x-frame-options: SAMEORIGIN` + CSP `frame-ancestors
'self'`, verified 2026-07-22) and its API exposes only a user's own boards — so browsing stays in the
real browser, and the fixable part is the path from "found a reference" to "usable in the canvas."
URL-first is the least code and zero storage to validate that loop, and re-host-on-use puts durable
storage exactly where durability starts to matter: the image now feeds generation and lands in the
archive bundle (PRD §16). The v1 schema is a strict **subset** of the durable/semantic model, so
thumbnails (link-rot insurance) and CLIP embeddings for shot→reference search (PRD F6) are additive
`ALTER TABLE … ADD COLUMN` later — nothing is stored that must be migrated or thrown away.

**Accepted caveat.** A CDN URL can rotate, so a long-idle board can show a broken tile and a
drag-to-use can fail; the File node surfaces the existing `uploadError` state. Mitigation (add-time
thumbnail cache) is the first deferred increment, not v1.

**Rejected.** (a) Embed/iframe Pinterest — browser-blocked; (b) store full bytes at add time and purge
later — more work at both ends, and vector search needs small *embeddings*, not hoarded images;
(c) URL-only File **nodes** on the canvas — link rot on a live reference that feeds generation and the
archive (re-host on use instead); (d) inline board-creation from the extension (Slice B v1 picks
existing boards only).

**Revises** the **reference clipper** (`2026-07-05-reference-clipper-design.md`) — which is **shipped**
(`clipper-extension/`, `POST /api/ingest-image`, `src/lib/reference-clipper/`), not a paper design. Its
capture target was "push to the **active canvas tab** as File nodes, then reload the tab"; D92 moves the
target to "add to a chosen **client moodboard** (staging), with moodboard → canvas as a separate,
re-hosting drag." The two models differ in *when* an image becomes a canvas node: the clipper pushes
straight onto a canvas at capture time, the moodboard stages it against a client for later reuse.

*(Numbering note: the clipper design claimed **D36** for itself but was never appended to this log, and
D36 was subsequently taken by the guided next-node flow. The moodboard spec inherits that bad citation.
The clipper therefore still has **no D-number**; assign one if it is kept.)*

> **Resolved by D93** — the two capture extensions did *not* coexist for long: the clipper was
> retired the same week and removed from the codebase. See below.

**Originated →** `2026-07-22-client-moodboards-design.md`.

### D93 — The reference clipper is retired; moodboards are the single capture path *(recorded 2026-07-28; supersedes the reference clipper, which never received a D-number; resolves the D92 follow-up)*

**Decision.** The **reference clipper is removed from the codebase** — `clipper-extension/`,
`POST /api/ingest-image`, and `src/lib/reference-clipper/` (with its 8 unit tests) are deleted.
**`moodboard-extension/` (D92) is the one browser capture path** into CreativeOS. The clipper's design
spec and plan are kept as historical records with retirement banners, not deleted.

**Why.** Both extensions offered the same gesture — right-click an image on the web, send it to
CreativeOS, re-host to GCS — differing only in destination. Shipping two is a maintenance and
teaching cost (two manifests, two configured origins, two ingest routes to secure) for one user
intent. The moodboard target is the better of the two: it **stages against a client** so a reference
is reusable across every canvas for that client, where the clipper pushed onto whichever canvas
happened to be in the active tab and had to **reload the tab** to render. The clipper's push-now
convenience is recoverable later as a moodboard feature (add-and-immediately-drop) if it is missed —
the reverse (rebuilding client-level staging inside the clipper) is the larger job.

**What is lost.** The one-step "web image → node on the canvas I'm looking at" path. Under D92 the
same image takes two steps: capture to a board, then drag it onto the canvas. Accepted — the drag is
where re-hosting happens (D92), and the extra step buys client-level reuse.

**Also removes** the slug-based open ingest route, which shrinks the deferred-auth surface: the
multi-tenancy pilot's plan to put `/api/ingest-image` behind a session + org check (**D48**) is now
moot — there is no such route. `moodboard-extension/`'s open endpoints inherit that hardening job
instead.

**Rejected.** (a) Keep both behind a destination picker in one extension — more code than either
alone, for an intent the moodboard already covers; (b) keep the clipper unmaintained — an open,
unauthenticated write path into the canvas is not something to leave lying around untended;
(c) delete the clipper's spec/plan docs — the *why* is worth keeping even when the code is not.

**Supersedes** the reference clipper (`2026-07-05-reference-clipper-design.md`). **Resolves** the D92
follow-up.

### D94 — Eval viewer generalizes to a per-node, all-action-types, version-aware error-analysis surface *(recorded 2026-07-02; **renumbered from D35** when the branch was integrated on 2026-07-30 — main had meanwhile assigned D35 to the Generation Tray above, and D36 builds on that; builds on D4/D18/D22; extends the built eval viewer; consumes the model-request capture; separate axis from D29/D34)*
**Decision.** The eval viewer becomes a per-canvas surface that lists **all generated nodes grouped by
action** (a `listNodeTraces` query + pure `mapNodeTraces`), whose detail focuses on **input → output**
(polymorphic renderers), shows the **exact request sent** (the actual `inputs_used.request` content —
system / compiled user / attachments — via the reused `ModelRequestPanel`), supports **open coding only**
(Good/Bad + note on the *viewed* version via `setVersionLabelAction`), and lets a reviewer **walk a node's
versions** with a **Δ that names what the human changed** — computed by **structured field comparison**
(pure `diffVersions`: `controls` / `instruction` / `kbSlices` / upstream `reference` / `promptVersion`),
**no LLM**; media outputs compared side-by-side; a **re-roll** flagged when nothing structured changed
(same request, output moved = model nondeterminism). A list+detail **`EvalWorkbench` replaces the
sequential `ReviewScreen`** for this route. **The quality/learning axis (`decision`/`note`) stays distinct
from the sign-off axis (`approval_status`, D29/D34).** **Why.** "See what we can learn to improve the
prompt" — Hamel/Shankar error analysis (*look → open-code → cluster → fix*); the viewer is the microscope.
Naming the Δ (not just diffing a blob) is possible because inputs are captured as *structured* fields.
**Rejected.** Failure tags / axial clustering in this surface (deferred to a later analyse step, by-hand
first); a blob text-diff as the *primary* Δ (loses the ability to name the changed knob); an LLM for the Δ
(unnecessary, non-deterministic). **No migration** — a query + mapping generalization over the existing
envelope. **Deferred.** Tags/axial, cross-client rollup, LLM-judge scorers, production upstream-input
resolution for panel A, structured (script) rich rendering.

**Integration notes (2026-07-30).** The `/eval/[canvasId]` route **keeps the org-isolation guard** the
auth rollout added to it — a canvas outside the caller's org renders as not-found, never confirming a
foreign org's canvas exists — so the workbench swap did not reopen that path. `ModelRequestPanel` kept
main's tabbed shell (it renders inside the "Sent to model" rail pane, which supplies the heading) and
gained this branch's `splitBlocks` sectioning for the compiled-input tab; the branch's separate drawer
was dropped as redundant with the rail. `listEvalTraces` + `ReviewScreen` are left in place but are now
**unreferenced** — the sequential reviewer this decision replaces.
**Originated.** `2026-07-02-eval-viewer-error-analysis-design.md`; plan `2026-07-02-eval-viewer.md`.

### D116 — Post editor left chrome: one icon rail + one shared flyout panel
**Decision.** The Post editor's left chrome is a 56px icon rail (Templates, Elements, Text,
Connected, Layers) whose items open a single shared 256px flyout panel. Clicking the active item
closes it; the panel stays open while the user works on the canvas. The bottom-left `+` add-menu
(`post-add-menu.tsx`) is deleted.
**Why.** One panel shell means one width, one scroll behaviour, one empty state — and it matches the
mental model every designer already has from Canva. Keeping the panel open supports repeated
placement (add three icons in a row) without re-opening it each time.
**Rejected.** Per-item popovers (the `+` menu's existing pattern) — five independent popovers drift
in width, position and scroll behaviour, which is how the current chrome got inconsistent.
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D117 — A Post node opens on a clean canvas
**Decision.** Delete the auto-opening template picker modal and its `pickerOpen` state. A Post node
opens showing a white canvas containing only the auto-placed connected image; the Templates panel is
open in the rail, but no template is ever applied without an explicit click.
**Why.** The operator should see their own image first and choose whether they want a template at
all. The old modal forced a template decision before anything was visible.
**Rejected.** Keeping the auto-opening modal; auto-applying a default template.
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D118 — Applying a template always confirms, and always preserves connected images
**Decision.** Picking a template opens an `AlertDialog` ("This replaces your current layout. Your
connected image is kept."). On confirm, seeded layers replace all layers **except** image layers
whose `src.kind === "node"` — the connected-image preservation `handlePickTemplate` already
implements. The dialog shows unconditionally, including on an untouched canvas.
**Why.** Template application is the one destructive action in the editor and it is one click away.
Preserving connected images matches the auto-place effect's own contract: it fires at most once per
source node, so a discarded connected image can never be recovered automatically.
**Rejected.** Skipping the dialog when the canvas is "pristine" — defining pristine across undo/redo
and auto-placement costs more than the dialog does. Replacing connected images too — it makes trying
a template a destructive experiment.
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D119 — Layer properties stay in the fixed right inspector, normalised per kind
**Decision.** Keep the existing fixed-width (`w-56`) right inspector rather than moving properties
into a contextual toolbar. Every layer kind renders the same internal shell — a `text-eyebrow` kind
label, then uniformly-spaced labelled sections — so changing selection changes contents without
restructuring the panel's rhythm.
**Why.** The reported problem was inconsistency between kinds ("when text is selected the edit
layout is completely different"), not the panel's location. Normalising the shell fixes the actual
complaint at a fraction of the cost.
**Rejected.** Canva's contextual top toolbar — a substantially larger rework than the reported
problem requires, and it would have to re-solve multi-select and empty states from scratch.
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D120 — The layer list is a rail item in the shared flyout
**Decision.** The layer list becomes one more rail item, rendered in the same flyout panel as every
other tool.
**Why.** One consistent panel system; the stack stays one click away and as discoverable as
templates or elements.
**Rejected.** Canva's floating "Position" popover (hides the stack behind an extra click, and the
operator had specifically asked for layer editing in the left panel); an always-docked layers strip
(permanently costs the canvas horizontal space).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D121 — The connected-nodes panel is a view over existing props, not a new query
**Decision.** The connected-nodes panel renders thumbnails from the `connectedImageNodes:
{ nodeId, url }[]` prop `post-focus-view.tsx` already receives. Click adds the image centred;
drag-and-drop places it at the drop point. It lists only directly-connected image-bearing nodes.
**Why.** The data is already plumbed in and already scoped to "what is wired to this node" — the
panel is a new view, not new plumbing, and needs no canvas-store access.
**Rejected.** Querying the canvas store for all project images (loses the wired-to-this-node
guarantee and grows unbounded); including past uploads (deferred, not needed to place a connected
image).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D122 — Format selection is a Size rail panel with friendly labels only
**Decision.** The header format dropdown moves into a "Size" rail panel listing ten formats grouped
by platform (Instagram portrait/square/story, Facebook, LinkedIn post/square, X, YouTube thumbnail,
Pinterest pin, A4 print), each row a ratio swatch + plain-English name + pixel dimensions. No
internal key (`ig-square`), layer `kind`, or other token is ever rendered to the user. `"linkedin"`
becomes `"linkedin-post"` with a read-time fallback for saved nodes.
**Why.** Ten platform-grouped options do not fit a header dropdown, and Instagram's best-performing
feed size (4:5 portrait) was missing entirely. The old dropdown also *displayed* raw keys: Base UI's
`SelectValue` renders the raw value unless given a render function, so the trigger read `ig-square`
while the menu items read "Instagram square (1:1)" — a display bug the panel removes at the root.
**Rejected.** Keeping the header dropdown and only fixing the label bug (does not scale past ~5
options). Custom user-entered dimensions (needs validation UI, and can't be template-tuned per band).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D123 — Font size is measured against the canvas's shorter edge
**Decision.** `fontSizeToPx` switches its basis from `containerH` to `min(containerW, containerH)`.
**Why.** `TextLayer.fontSize` is a 0–1 fraction, so a height basis makes identical copy render 49px
on a 1080-tall square and 86px on a 1920-tall story while both canvases stay 1080 wide — text tuned
for one ratio is unusable at another, which blocks D122's expanded format set. The shorter edge is
stable across ratios. For every square format `min == height`, so this is a no-op on square posts —
the default, and the bulk of existing data — bounding the blast radius of the reinterpretation.
**Rejected.** Keeping the height basis and compensating inside each template (leaves live format
switching broken for user-authored text, not just template text). A write-time migration of saved
`fontSize` values (D10's narrow waist means layers are schemaless JSONB; a rewrite is riskier than
the bounded re-render).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D124 — Templates tune one composition across three aspect bands; library grows to 14
**Decision.** A pure `aspectBand(format)` helper classifies formats as `portrait | square |
landscape`; each template picks per-band values for a few numbers (margins, headline size, scrim
height, CTA width). Ten templates are added to the existing four: bold quote, product hero,
before/after, carousel cover, testimonial, announcement, numbered tips, sale offer, event, minimal
frame.
**Why.** Templates previously accepted `format` and ignored it. Banding fixes composition across
ratios at roughly 1.5× authoring cost. The four original templates existed to prove the seeding
mechanism; a library is only useful if someone reaches for it, which needs coverage of what teams
actually post.
**Rejected.** Separate template files per ratio (~42 files for 14 templates, 3× maintenance, every
future edit made three times). Leaving templates format-agnostic (the status quo D122 breaks).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D125 — Inspector controls are visual, never raw values
**Decision.** Gradient fill becomes a row of ready-made gradient swatches plus a four-way direction
control; solid colour becomes a swatch grid (brand, neutrals, recents) with the OS picker behind a
"Custom…" swatch; corner radius, border thickness and text size become `Slider`s with plain labels
("Corners: Sharp → Rounded"). No field asks for a CSS colour string or a bare number.
**Why.** The gradient control shipped as two free-text boxes expecting `rgba(0,0,0,0.72)`, and
gradient angle had no control at all — hardcoded to `0` at creation and unreachable thereafter. The
users are marketers, not CSS authors. `slider.tsx` already exists, so this needs no new primitive and
stays inside CLAUDE.md's shadcn-only rule.
**Rejected.** Keeping free-text colour entry with validation/preview (still asks for syntax nobody
should need). A full colour-picker component with hue/alpha channels (heavier than the job, and the
OS picker already covers the rare custom case).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D126 — The Post node card previews at true aspect ratio and reports real render state
**Decision.** The card's preview box takes its aspect ratio from the node's own format (rather than a
hardcoded `aspect-square … object-cover`) and uses `object-contain`. A new `layersUpdatedAt` stamp is
written whenever layers change and compared against the already-written `renderedAt` to drive a
three-state chip: **Draft** (never exported) / **Exported** (unchanged since) / **Edited since
export**. Legacy nodes with no `layersUpdatedAt` read as Exported, not stale. The card also gains a
metadata line (format short name + layer count) and an honest empty state.
**Why.** The card was misrepresenting work on two axes at once. A 9:16 story was centre-cropped into
a square, showing a composition the user never made — worse once D122 ships ten formats. And the
thumbnail is the *last exported PNG*, so any edit after an export left the card silently showing an
old design. The staleness mechanism was already designed and half-built: `PostNodeData.renderedAt`
is declared with the comment "drives the 'unrendered changes' badge (Task 24 staleness check)" and
is written on every export, but nothing ever read it — the original plan ended at Task 22. The old
"Rendered"/"Pending" chip compounded this by meaning "has ever been exported", so a finished design
read *Pending* and an edited one read *Rendered*.
**Rejected.** Rendering a live mini-canvas per card instead of the exported PNG (N Konva stages on a
busy board). Renaming the chip without detecting staleness (stops the lie, leaves the stale
thumbnail). Assuming stale for legacy nodes (flags every previously-exported post as dirty on first
load — the exact false alarm the badge exists to prevent).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D127 — Undo covers format and template, not layers alone
**Decision.** `usePostEditor`'s history state widens from `PostLayer[]` to
`{ layers, format, templateId }`. Title stays outside history.
**Why.** Layer edits were undoable; format and template changes went through `onPatch` and were not.
So after a format change ⌘Z did not revert it — it reached past and undid an unrelated earlier layer
edit, which is worse than no-op because it silently damages something the user wasn't looking at.
With D122 raising format changes from a rare 4-way choice to a routine 10-way one, the inconsistency
stops being an edge case. Title is excluded deliberately: it is metadata, like a filename, and
behaves as an inline field everywhere else in this app.
**Rejected.** Leaving format outside history and blocking ⌘Z when the last action wasn't a layer edit
(needs action-type tracking the history doesn't have, and still surprises). Putting title in too
(inline-field edits aren't design state).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D128 — Newly added layers cascade instead of stacking
**Decision.** `createTextLayer`/`createShapeLayer`/`createIconLayer` offset each new layer from the
last rather than all spreading one fixed `DEFAULT_GEOMETRY`, wrapping when the cascade would leave
the canvas.
**Why.** Every added element landed at identical coordinates, so adding three text layers produced a
perfect stack in which only the top one was selectable and nothing indicated the others existed. The
codebase already uses this idea for `duplicateLayer`'s +0.02/+0.02 nudge; new layers simply never got
it.
**Rejected.** Placing new layers at the viewport centre (identical stacking problem); placing at the
last click position (surprising when the panel, not the canvas, was the last thing touched).
**Originated.** `2026-08-05-post-editor-canva-shell-design.md`.

### D129 — Brand assets get their own table, not `client_brand_images`
**Decision.** A new `client_brand_assets` table (`category` in `logo`/`background`/`product`) holds
the Brand Kit. `client_brand_images` is left alone.
**Why.** `client_brand_images` is the KB's vision-analysis corpus: every reference photo uploaded to
teach the extraction model what the brand looks like. Those rows are pipeline inputs, not material
anyone chose to design with. Surfacing them in the Brand panel would bury three usable logos among
forty analysis photos with nothing distinguishing them.
**Rejected.** Reusing the table with a `kind` discriminator (one table serving a pipeline and a
picker, with every reader needing the filter and one forgotten filter leaking the corpus into the UI).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D130 — Brand details live in a JSONB column on `clients`, not the KB
**Decision.** `clients.brand_details jsonb not null default '{}'` holds phone, email, website,
address and social handles. Every field optional; readers tolerate all absent (D10).
**Why.** These are facts an operator types and expects to stay exactly as typed. The KB is
model-extracted and versioned, so a re-extraction could silently rewrite a phone number. JSONB over
columns because the set will grow — a second number, a fourth social — and nothing queries or filters
on these; they are read whole and rendered.
**Rejected.** KB fields (re-extraction overwrites them); one column per detail (a migration per
social network).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D131 — `clients.logo_url` is synthesized into the panel, never migrated into a row
**Decision.** An existing client logo appears in the Logos section as a synthetic entry, marked
"from client profile" and not deletable there.
**Why.** The panel is useful the first time it is opened rather than starting empty for every
existing client, and `clients.logo_url` stays the single source of truth for the many other places
that already read it. A data migration copying it into a row would create two logos that drift.
**Rejected.** Migrating logos into rows (two sources of truth); leaving the panel empty until
something is uploaded (every existing client sees a blank kit).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D132 — Brand colours are derived from the KB at read time, never stored
**Decision.** The Colours section parses hex codes out of the active KB's `colour_palette_primary`
and `_secondary` on each load, via a pure `extractHexes`.
**Why.** The palette already exists and is maintained where brand facts belong; copying it into the
Brand Kit would create a second copy to keep in sync. The KB stores prose ("turmeric gold #C8A000"),
so parsing is required either way — doing it at read time costs nothing extra.
**Rejected.** Storing a resolved palette on the kit (drifts from the KB); asking the operator to
re-enter colours (data they already gave us).
**Trade-off accepted.** A KB re-extraction changes the swatches. Current beats stable here.
**Originated.** `2026-08-05-brand-kit-design.md`.

### D133 — A brand background replaces its predecessor, marked by `role`
**Decision.** `ImageLayer` gains `role?: "brand-background"`. Placing a background removes any layer
carrying that role, then inserts the new one at index 0.
**Why.** Clicking three backgrounds while deciding otherwise leaves two invisible full-bleed images
underneath, each one a layer the operator has to hunt down and delete. An explicit role is testable;
inferring "is this a background" from geometry would misfire on any deliberately full-bleed photo.
**Rejected.** Inferring from `w===1 && h===1 && index===0` (misclassifies a full-bleed hero photo);
allowing them to stack (invisible layers nobody asked for).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D134 — The Post editor reads `clientId` from context, not props
**Decision.** A `client-id-context.tsx` mirroring the existing `canvas-id-context.tsx`, provided
where `CanvasIdProvider` already is.
**Why.** Prop-drilling would thread the value through five components (Canvas → nodes → PostNode →
PostFocusView → panel) that have no interest in it, which the component guide forbids. The codebase
already solved the identical problem for `canvasId`.
**Rejected.** Prop drilling; putting `clientId` in the Zustand canvas store (it is page-scoped
identity, not canvas state, and would need seeding on every store creation).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D135 — Fonts are excluded from the Brand Kit
**Decision.** The Brand panel offers colours, logos, backgrounds, products and details. Not fonts.
**Why.** The KB's `typography_style` is a prose field ("clean geometric sans, generous tracking").
Mapping it to a `FontKey` means guessing, and guessing wrong silently restyles a design — a failure
the operator would not attribute to the Brand Kit.
**Rejected.** Fuzzy-matching prose to the vendored families (wrong answers presented confidently);
a per-client font picker (real, but it is a separate feature with its own upload and licensing
questions, not a line item here).
**Originated.** `2026-08-05-brand-kit-design.md`.

### D136 — Header identity chrome consolidates into a profile popover, including credits; `CanvasCostChip` becomes the bar's stat chip; `/api/me` gains a real `orgRole` *(supersedes the profile-popover design from `2026-08-05-profile-popover-header-design.md`, cut on an orphaned worktree as "D101" there — a numbering collision with this log's own unrelated D101 below, from branch divergence, not a real dependency)*
**Decision.** Replace the always-visible name pill + adjacent sign-out button (`IdentityChip`)
and the org-name span in `HeaderBrand` with a single avatar-triggered popover (name, real role,
credits with progress bar, workspace, sign out in red). The header's standalone credits pill
(`HeaderCredits`) is removed from the bar and its content relocates into the popover. The static
"Yuvabe Studios" eyebrow beside the wordmark goes too — the popover's Workspace row is now the
single answer to "which workspace am I in", so `HeaderBrand` reduces to the wordmark alone. The canvas
page's per-canvas spend display (`CanvasCostChip`) becomes the bar's remaining glanceable stat
chip, restyled with an icon and "Canvas Consumption" label. `/api/me` adds an additive
`orgRole: OrgRole` field for display, separate from the existing collapsed `Identity.role`
(frozen per D53).
**Why.** A newer reference design distinguishes two different numbers the old bar conflated: org
month-to-date usage (now popover-only) vs. one canvas's lifetime spend (now the bar's chip,
directly relevant to the page you're on). The collapsed `role` field still cannot be shown to
users directly (would display "Senior" for an Owner) — same reasoning as D101.
**Rejected.** Keeping the credits pill in the bar per D101 §6 — superseded by the newer
reference design's split between org-level and canvas-level spend. Showing the collapsed `role`
in the popover directly (wrong for Owners). Folding the `Admin` link into the popover (still a
navigation destination, not an account action).
**Refines.** D53 (Identity's frozen shape — unchanged; `orgRole` is an additive sibling field).
The orphaned worktree's profile-popover design (avatar-trigger/popover shell and `orgRole`
plumbing carry over unchanged; its "credits stays in the bar" decision does not — that design
was never merged to staging).
**Originated.** `2026-08-09-profile-popover-header-design.md`.

### Parked / out-of-scope (with revisit triggers)
| Item | Status | Revisit when |
|---|---|---|
| **Brief node** (upstream-brief parsing) | Defined MVP node type; **retained, not built** — Script node shipped instead (D16) | A project needs to start from a brief, not a finished script |
| Context "% slider" / relevance ranking | Parked (D7) | Client KB outgrows the context window → add RAG |
| Full client KB (structured + files + selection) | ✅ Pulled forward into Stage 1 (D17) | — |
| Multi-tenant auth | 🟡 In staged rollout (Stage 1 of 4 — see `2026-07-21-auth-staging-rollout-plan.md`) | — |
| Automated branching / auto-rewiring | Out of scope (PRD §15) — **except** human-triggered Shot fan-out, which creates nodes (not edges) on explicit click (D21) | Not planned (beyond D21's bounded, manual fan-out) |
| Edge `pinned_version_id` (freeze a connection) | Optional extension (D8) | If "don't auto-follow active" is ever needed |
| Real queue infra (Redis/SQS/BullMQ + workers) | Parked (D12/D13) | Own GPU compute, high concurrency, or complex retries |
| `.docx`/`.pdf` brief extraction | Deferred (D15) | After Stage 1, when non-text briefs are needed |

---

## 8. Next step

The reusable spine — node lifecycle, the node×input-kinds matrix, the version envelope, and
the full Supabase schema — now lives in its own reference:
**`2026-05-30-creativeos-architecture.md`**.

Stage 1 has shipped (Script node + Client KB — see D16/D17). Next, design **Stage 2 (Text +
File nodes + edges + Prompt node)** as its own build spec — how edges persist as adjacency-list
data in React Flow (create/validate with a cycle check, D8/D11), how `resolveInputs` walks the
edge graph plus the ambient client KB (D6), the pure `compile` step that produces the visible
"final compiled prompt" (D3), the Prompt-generate Route Handler (holding the model key), and
Stage 2 scope cuts. It will reference the architecture doc for the schema rather than restating it.

### D95 — Start + end frame is the default shape of a video generation, expressed by layout and never by a gate *(recorded 2026-07-28; **renumbered from D83** when the branch was integrated on 2026-08-02 — main had meanwhile assigned D83–D88 to the auth/RLS decisions above; originated → `2026-07-28-video-start-end-spine-design.md`)*
**Decision.** The video focus view leads with a **shot spine** — Start → End | Reference in narrative
order — that reports which roles are filled and what duration the combination yields. A missing end
frame is an **empty slot at rest**, never an error and never a block on Generate. Slots the model cannot
use are shown as `unsupported` rather than omitted, so absence stays legible. The spine is **read-only**:
roles are assigned from the connected thumbnails, so its slots are status pips, deliberately not the
dashed-primary + plus treatment this codebase reserves for Add affordances.
**Why.** An image costs ~$0.067 against $0.40–$4.20 for a video re-roll, so composing an end frame is
6–63× cheaper than re-rolling until the motion is right — and it forces the operator to decide what the
action actually *is*. Opinionated, but a preference the layout states rather than a rule that blocks.
**Rejected.** Requiring an end frame; a confirm dialog on the way to Generate (both make an opinion feel
like a defect). **Refines** D35's tray-first generation flow.

### D96 — The end frame is derived by editing the start frame, not generated fresh *(recorded 2026-07-28; **renumbered from D84**; builds on D27 image-edit)*
**Decision.** "Create end frame" spawns an **image-gen node seeded with the start frame as its edit
base**, wired straight back into the video node. Seeding is done with a **graph edge**, not a data field:
the image-gen focus view already derives its edit base from the connected upstream image, so connecting
the start frame *is* how you seed the edit. **Why.** Interpolation morphs in proportion to how far apart
the two frames are; a freshly generated "ending" is a different scene, and the model tweens between two
strangers. An edit keeps scene, lighting and subject and moves only what should move.
**Rejected.** A fresh text-to-image generation for the end frame. **Status:** the button was removed on
2026-08-02 pending a fuller treatment; `use-derive-end-frame.ts` and `derive-end-frame.ts` remain.

### D97 — The API route rejects rule violations; it never auto-corrects *(recorded 2026-07-28; **renumbered from D85**; refines D31's server-authority stance)*
**Decision.** Constraint rules are evaluated in the UI, and `validateAgainstRules` runs again in
`video-generate/route.ts` as a **backstop that returns 400** — never a fixup. The server's check is
**stricter** than the client's: it counts references that actually resolved to URLs after upstream
traversal and capping, not roles merely assigned, and it runs **before** `insertGeneration` and
`reserveCredits` so a rejected request records no generation and leaves the credit balance untouched.
**Why.** Auto-correcting silently changes both what the caller asked for and what they are billed. 13 Veo
generations were spent on references at duration 4 or 6 before this existed.
**Rejected.** Clamping params server-side to the nearest legal value.

### D98 — Locked parameter values are written into params state, not merely displayed *(recorded 2026-07-28; **renumbered from D86**)*
**Decision.** `reconcileLockedParams` merges rule-locked values into the params that get **posted**, and
every read — panel, cost estimate, request — goes through the merged object. Derived at render rather
than synchronised through an effect: there is no divergence to sync if there is only one source.
**Why.** The panel rendered `lockedParams[name]` while `params[name]` kept the stale value, and the
control was `disabled` so nothing could reconcile them. Since `params` is what gets sent, the UI showed a
locked 8 and sent 6 — 11 observed generation failures. The same divergence would have mis-quoted the
credit estimate, which is why it reads the reconciled values too.
**Rejected.** Syncing through a `useEffect` (adds a render where the two disagree).

### D99 — Kling 3.0 and Kling O1 carry separate capability descriptors *(recorded 2026-07-28; **renumbered from D87**; refines D90's Kling rebuild)*
**Decision.** No shared `KLING_IMAGE_INPUTS_WITH_END`. Each Kling model declares its own
`imageInputs` and its own rule list. **Why.** Their reference mechanisms differ in kind — 3.0 uses an
`element` registry, O1 takes inline `refer_image` — and a single shape can only be wrong for one of them.
3.0's 3–15s range is left untouched: the 5/10 restriction is evidenced only on the omni endpoint and is
not narrowed on inference. **Rejected.** One descriptor with optional fields.

### D100 — Kling O1 takes inline reference images, budgeted conservatively at 5 *(recorded 2026-07-28; **renumbered from D88**; builds on D99)*
**Decision.** O1 emits `refer_image` contents inline, with `maxReferenceImages: 5` against the omni
endpoint's documented cap of 7 total images. **Why.** Whether `first_frame`/`last_frame` count toward
that 7 is undocumented; 5 stays in budget with both frames in use. Being wrong this way costs two slots,
being wrong the other way causes 400s. **Open.** Whether references widen O1's 5/10 duration restriction
is UNVERIFIED — confirm before relaxing. O1's 4k tier is likewise unsettled: the branch added one on
inference, but the pricing table verified from kling.ai on 2026-07-24 has no O1 4k row, so the merge kept
720p/1080p rather than expose a resolution that cannot be priced. **Rejected.** Sourcing O1's limits from
fal.ai's wrapper, whose narrower values produced the wrong duration, audio and resolution sets.

### D101 — Edit references are explicit: an empty selection sends no extras *(recorded 2026-08-04; reverses D27's "empty = all connected" default; refines D37/D39)*
**Decision.** In Image Gen **Edit** mode, only the connected image nodes the operator has
**ticked** under "References for this edit" are sent as `extraReferenceUrls`. An empty
selection sends **no extras** — the edit sees only the base image. This replaces the D27
default, in which an empty selection expanded to *all* other connected images. Enforced at
both boundaries: `selectEditReferenceUrls` no longer falls back to `nonBase`, and the edit
route no longer falls back to `connectedImageUrls` when the field is absent. **The Generate
tab is unchanged** — there, all connected images remain references.

**Why.** The tiles rendered as *unselected* (dashed border, no check) while the selection
logic read `[]` as "unspecified → use everything", so edits silently received reference
images the operator never picked — observed as a product tin bleeding into an edit whose
tile was visibly unticked. The empty state also made "send no references" unreachable:
deselecting the last tile returned `[]`, which re-expanded to all. One value, `[]`, carried
two contradictory meanings across the view/logic seam; making selection explicit collapses
them to one.

**Rejected.** Seeding the selection with every connected id on open and keeping the D27
default (would have preserved existing behaviour and only made it *visible*, but leaves the
operator opted-in by default — the opposite of "explicit"); using `undefined` vs `[]` as a
never-chosen/cleared discriminator (same effect, extra state ambiguity to carry in
`editReferenceNodeIds` forever).

**Migration.** None. `editReferenceNodeIds` keeps its shape; nodes that never ticked a tile
now send no extras, which changes edit output on canvases tuned under the old default — the
accepted cost of the fix. The `replace`/`add` intent warning was reworded to say ticking is
required, since "connected" is no longer sufficient.

**Originated.** Bug report 2026-08-04 (Image Gen edit mode); regression test in
`src/lib/image-gen/__tests__/edit-prompt.test.ts`.

### D102 — Veo exposes a resolution param (720p/1080p), priced per Google's own per-resolution rates *(recorded 2026-08-08)*

**Decision.** `params/veo.ts` gains a `resolution` select (`720p` | `1080p`, default `720p`),
shared across Lite/Fast/Quality same as the rest of `veoParams`. Ordered first, paired with
Duration in the top row — same placement as Kling's `resolutionParam`/`durationParam`
(`params/kling.ts`), so `Aspect Ratio` (Veo-only, no Kling equivalent) moves to stack below
instead of holding the pairing slot. `buildVeoConfig` now passes
`resolution` through to `GenerateVideosConfig` (the SDK field existed all along —
`node_modules/@google/genai/dist/genai.d.ts` documents `resolution?: string`, "720p and 1080p
are supported" — it was simply never set). `computeVideoCost` prices Lite/Fast per-resolution
(`$0.05/$0.08` and `$0.10/$0.12` per second) via a new `VEO_RESOLUTION_PRICING` table, same
strict-lookup-no-fallback shape as `KLING_RESOLUTION_PRICING`; Quality stays flat at
`$0.40/s` since Google prices it identically at both resolutions. 4k is deliberately not
exposed — the SDK's `resolution` field documents only 720p/1080p as valid values, though
Google's own pricing page separately lists 4k rates for Quality/Fast.

**Why.** Every Veo generation ran at the API's 720p default with no way to ask for more —
not a deliberate scope cut, just a param nobody had wired up (found when an operator asked
why no resolution control existed in the UI, unlike Kling's). Google publishes real, sourced
1080p rates for Lite/Fast (confirmed 2026-08-08 against `ai.google.dev/gemini-api/docs/pricing`
directly, corroborated by two independent secondary sources), so there's a real price to add,
not a guess.

**Rejected.** Also exposing 4k (would need a resolution value the `@google/genai` SDK doesn't
document as supported — risking a runtime rejection with no way to verify in advance without
burning a real generation against the live API).

**Migration.** None. Existing nodes have no `resolution` param in their saved params; the
default-value fallback (`params.resolution ?? "720p"`) means every prior generation's implicit
behavior — 720p — is exactly what a node with no saved value now explicitly requests.

**Originated.** User question 2026-08-08 ("what's the resolution of videos for veo, did we
miss that?"); implemented same session. Pricing sourced from `ai.google.dev/gemini-api/docs/pricing`
(fetched 2026-08-08). Tests: `src/lib/video-gen/__tests__/veo-params.test.ts`,
`veo-provider.test.ts`, `cost.test.ts`.

### D101 — Server actions get a mandatory `withAction()` wrapper for the Stage 4 write-gate *(recorded 2026-08-05; refines D81; numbering collision with D101 above — parallel branch, unrelated decision, same pattern as D136's note)*

**Decision.** Every `"use server"` mutating action calls through a new
`src/lib/actions/with-action.ts` `withAction()` wrapper, which throws before the handler runs
if the caller is impersonating without elevated mode, and audit-logs the write via
`logImpersonationEvent` on success. Mirrors the `withClient`/`withCanvas`/`withNode`/
`withMoodboard` pattern already used for API routes.

**Why.** The whole-branch review that closed out Stage 4's initial implementation found the
write-gate covered only the 4 API-route helpers — roughly 18 server actions and 5 additional
API routes had no gate at all, including the canvas editor's autosave and two destructive
delete paths. A per-call-site retrofit closes today's gap but leaves the same hole for the
next mutating action anyone adds. A mandatory wrapper, mirroring this project's existing
`apiError`/`apiOk` convention for API routes, makes the gate structurally hard to skip rather
than relying on every future PR remembering it.

**Rejected.** Leaving the gate as a per-call-site opt-in (matches the existing route-helper
pattern, less code today) — rejected because the review's own finding is that spec-time
enumeration of call sites reliably misses some, and a passive convention doesn't prevent the
next miss.

**Originated →** `2026-08-05-impersonation-stage4-fixes.md`.

**Amendment (2026-08-09):** Canvas-lock bookkeeping actions
(`acquireCanvasLockAction`/`heartbeatCanvasLockAction`/`releaseCanvasLockAction` in
`canvas-lock.ts`) are explicitly exempt from `withAction()` — they're per-editor-session state,
not tenant data, and gating the 15s heartbeat would flood the audit trail while gating lock
acquisition would break read-only impersonation's primary "browse a canvas" flow. Matches
`getCanvasLockAction`'s existing read exemption.

### D137 — "Video Prompt" becomes "Motion Prompt" (`M`); Video Gen takes `V`; bare `g` is reserved for the Gallery drawer *(recorded 2026-08-10; originated in QA row CAN_06/GAL_01, Linear YUV-267)*
**Decision.** Reassign the canvas quick-add mnemonics so no node type claims `g`:
`video-prompt` → **`M`**, relabelled **"Motion Prompt"**; `video-gen` → **`V`** (was `G`).
The Gallery drawer keeps bare `g` as its sole owner. The persisted `nodes.type` slug stays
`"video-prompt"` — only the human-facing label changes. The node-handle abbreviation moves
`VPR` → `MPR` (derived from the uuid at render time, so nothing stored re-points).
**Why.** Two independent `document`-level `keydown` listeners both claimed bare `g` —
`canvas.tsx`'s mnemonic dispatch and `gallery-drawer-integration.tsx`'s drawer toggle — so one
press both spawned a Video Gen node and toggled the drawer. Sibling listeners on the same target
cannot cancel one another (`stopPropagation` does not apply; `preventDefault` only suppresses the
browser default), so the collision had to be resolved in the key assignment, not in handler
ordering. "Motion Prompt" also matches what the product already called this node everywhere the
operator actually looks: the card's title placeholder, the focus view's "Generated motion prompt"
section, and its "Motion prompt generated" toast all predate this decision. `M` follows the
node's new name, which frees `V` for Video Gen — the node operators reach for far more often than
a drawer, and therefore the better claimant of the shorter, more guessable key.
**Rejected.** Making the Gallery `Ctrl/Cmd+G`-only and leaving `G` on Video Gen — the modified
chord already exists as a second path, but demoting the drawer's bare key would penalise the more
frequent action to preserve a mnemonic that no longer matched the node's name anyway. Renaming
the `video-prompt` type slug to `motion-prompt` — it is persisted in `nodes.type`, so it would
need a data migration plus coordinated changes to the API route path, prompt IDs
(`video-prompt-generate`), and eval traces, for zero user-visible gain. Resolving the collision by
listener ordering or a shared key-dispatch registry — real fixes for a real class of bug, but far
more machinery than this one duplicated key warrants; revisit if a third listener ever wants a
bare letter.
**Refines.** D24 (the Video Prompt node's role between Image Gen and Video Gen — unchanged; this
is naming and key assignment only).
**Guard.** `canvas-node-options.test.ts` asserts `mnemonicToType("g") === null` and that no entry
in `ADD_NODE_OPTIONS` carries mnemonic `g`, so re-taking the key fails the suite rather than
silently reintroducing the double-fire.

### D138 — Base UI's modal pointer-blocker is given `z-index: 50` in `globals.css`; confirm dialogs stay non-dismissible *(recorded 2026-08-10; originated in QA rows SCR_14/SCR_18, Linear YUV-268)*
**Decision.** Add one global rule — `[data-base-ui-inert][role="presentation"] { z-index: 50 }` — so the
blocker Base UI portals for every modal overlay actually sits above our `z-50` Sheet and Dialog
popups. Keep `AlertDialog` for destructive confirms, so an outside click is *absorbed* rather than
dismissing the dialog.
**Why.** Base UI ships `InternalBackdrop` with only `position: fixed; inset: 0` and no z-index, so
it computed to `auto` (~0) while `SheetContent` is `z-50`. A confirm dialog opened from inside a
focus-view Sheet looked modal — its own overlay and popup are `z-50` and portal later — but the
Sheet's fields stayed fully editable, because the one element meant to block them rendered
underneath them. Operators could click away from "Re-extracting will overwrite your unsaved edits",
keep typing, then confirm, losing exactly the edits the dialog existed to protect. Matching `z-50`
rather than exceeding it is deliberate: the blocker portals immediately before its own popup, and a
nested overlay's portal mounts after its parent's, so document order already resolves every tie
correctly — a higher value would instead lift the blocker over its own popup.
**Rejected.** Swapping `AlertDialog` for a dismissible `Dialog` to match the test sheet's "clicking
outside dismisses" wording — Base UI omits `modal` and `disablePointerDismissal` from
`AlertDialogRootProps` precisely so a destructive confirm cannot be dismissed by a stray click, and
the sheet's expectation was written before that was understood. Styling the blocker from the
component layer (unreachable — Base UI renders it inside its own portal internals). A bare
`[data-base-ui-inert]` selector (floating-ui's `markOthers()` stamps the same attribute on outside
elements it marks inert, so the `role="presentation"` guard is load-bearing). Per-dialog z-index
bumps (would need repeating at every call site and re-tuning whenever an overlay nests deeper).
**Refines.** The shadcn/Base UI primitive layer (`alert-dialog.tsx`, `sheet.tsx` unchanged — this is
purely the missing stacking rule beneath them).
**Known gap.** `CopilotPanel` is deliberately `z-[60]` to float above focus-view sheets, so it stays
interactive while a confirm dialog is open. Out of scope here — closing it means lifting the alert
dialog's own overlay and popup above 60 too, which is a broader layering pass.

### D139 — The impersonation banner is sticky session chrome with two distinct visual states; operators read "Enable editing", never "elevated mode" *(recorded 2026-08-10; supersedes `2026-08-04-impersonation-stage4-design.md` §5; originated in `2026-08-10-impersonation-ux-design.md`)*
**Decision.** Rebuild the banner as `sticky top-0 z-50` chrome, `h-11`, gutter-aligned and
left-aligned, with the app header shifted to `top-11` while impersonating. Read-only and elevated
become visually distinct states rather than one bar with a swapped badge: read-only is a white bar
with a 3px purple left rule, an `Eye` icon and a `VIEWING AS` eyebrow; elevated is a soft ~10%
`#ffca2d` wash with an amber rule, an `Unlock` icon, a pulsing dot and an `EDITING AS` eyebrow.
Exit is promoted from `ghost` to `outline`. The user-facing label for elevated mode becomes
**"Enable editing"**; the internal term is unchanged in code, in this log, and in the
`elevated_mode_entered` audit event.
**Why.** The shipped banner was `bg-muted`, `h-9`, centered — and, critically, *not sticky while the
header below it was*. Scrolling therefore erased every trace of impersonation, letting an operator
forget they were inside a customer's account while writing to it. That is a safety defect, not
polish, and it is the reason this ADR exists rather than a styling tweak. The two states needed to
differ in temperature, not just in a small badge, because the elevated state is the one where writes
land on a real customer's data. Yellow-as-tint and purple-as-rule keep this inside the design
system's "purple sparingly, never a large fill; yellow only as a soft glow" constraint while still
being unmissable. "Elevated mode" is jargon that describes our cookie payload, not the operator's
intent; a tester reported the feature "didn't feel like it activated at all," and opaque vocabulary
was part of that.
**Rejected.** A persistent colored ring inset around the whole viewport (macOS screen-sharing style)
— maximally unmissable, but visually loud against a "light editorial premium" system and it costs
layout on every page for a state that the sticky bar already covers. Keeping the thin strip and
relying on toasts and dialogs alone to signal activation — toasts are transient, and the failure
being fixed is precisely that the *persistent* signal was too weak. Renaming "elevated mode"
throughout code and the audit log — churn across the DAL, the write-gate, the `event_type` CHECK
constraint and four prior ADRs, for a term no operator reads.
**Refines.** D81 (impersonation session semantics — unchanged), D138 (`AlertDialog` for the two new
confirm dialogs).
**Deferred, by decision.** Returning from elevated mode to read-only (would need a new
`elevated_mode_exited` event and therefore a migration widening the `event_type` CHECK constraint) —
so elevated stays one-way for the session, and the confirm dialog must say so. Surfacing the 2-hour
TTL as a countdown or expiry warning — the operator-facing story is "you are viewing as X," not a
clock.

### D140 — Impersonation server actions return instead of redirecting; the client navigates and toasts *(recorded 2026-08-10; originated in `2026-08-10-impersonation-ux-design.md`)*
**Decision.** `enterImpersonationAction` and `exitImpersonationAction` drop their `redirect()` calls,
instead performing their work, calling `revalidatePath("/", "layout")`, and returning. The calling
client component fires a `sonner` toast and then `router.push()`es. The read-only gate message,
currently duplicated verbatim in `route-helpers.ts` and `with-action.ts`, moves to one exported
constant.
**Why.** A server-side `redirect()` unmounts the calling component before it can render anything, so
the three impersonation transitions were structurally incapable of acknowledging themselves — the
app's `<Toaster />` was already mounted in `layout.tsx` and simply unreachable from this feature.
Moving navigation client-side is what makes the acknowledgement possible at all. It also deletes the
`unstable_rethrow` branch in `enter-impersonation-button.tsx`, which existed only to tell Next's
redirect control-flow rejection apart from a genuine failure; with no redirect, a thrown value is
unambiguously an error, and the inline `<span className="text-destructive">` nodes (which never
cleared once set) become toasts.
**Rejected.** Keeping the server redirect and carrying the toast across it via a `?impersonated=1`
search param stripped by `router.replace`, or via a short-lived flash cookie — both work, and both
add URL or cookie plumbing to compensate for a redirect that has no reason to be server-side once
the client is already handling the interaction.
**Refines.** D101 (`withAction()` write-gate — the gate itself is unchanged; only the message
literal is de-duplicated).
**Guard.** The existing action tests assert the redirect, so they must be updated to assert
`revalidatePath` and a plain return — the contract change fails the suite rather than passing
silently.

### D141 — The impersonation audit view groups by session, counts autosaves instead of listing them, and reads generations from `generations` rather than the audit log *(recorded 2026-08-11; closes `2026-08-04-impersonation-stage4-design.md` §7's first out-of-scope item; originated in `2026-08-11-impersonation-audit-view-design.md`)*
**Decision.** Surface `impersonation_audit_log` as a "Support activity" tab on
`/admin/orgs/[id]`, grouped into sessions (`session_started` → `session_ended`). Within a
session, events fall into three buckets: **quiet** plumbing (autosaves, `*/sign` upload
handshakes, `cost`/`compile-preview` computations) counted into a single "N quiet writes" line;
**superseded** generate rows, dropped in favour of the matching `generations` row; and
**meaningful** actions, listed with a human label. Correlation is **exact, by node id** — the
audit path carries the node uuid and `generations.node_id` is that same uuid — not by timestamp
window. Anything unmapped falls through to a visible `METHOD /path` rather than being hidden.
Paginated at 20 sessions per page, mirroring `GenerationsTable`. No migration, no new columns,
no change to the write path.
**Why.** The table had been written since Stage 4 and read by nothing, so the trail could not
answer the one question it existed for. But absence was only half the problem: `saveCanvasAction`
is wrapped in `withAction`, so every autosave while elevated writes a row, and a short editing
session emits dozens of identical entries that bury the one generation an operator cares about.
A raw dump would have surfaced the noise, not the signal. Generations are the richer case:
`generations.user_id` is already set from `caller.userId` — the real operator, not the
impersonated org's user — while `effectiveOrgId` files the row under the customer's org, so a
generation made during impersonation is already fully attributable with type, model, status and
credits. Reading that instead of the gate's `{ method, path }` yields a strictly better record
for free, which is why the write path needs no enrichment.
**Rejected.** Filtering autosaves out entirely (loses the ability to tell an active editing
session from a passive one, and the view would no longer reflect what happened). A raw
chronological table with a type filter (most faithful, least code, but requires filtering on
every visit to find anything — the noise problem restated as a user chore). Enriching the
gate's logged `detail` so writes record which resource they touched (touches every gated route,
and the generations correlation already covers the case that matters). A cross-org
`/admin/audit` feed (reasonable next step, roughly double the work, and worse for investigating
one customer). Keeping both the `write_action` row and the `generations` row for a generation —
every generation would appear twice, once opaquely. **Blacklisting generate-endpoint paths**
(the first draft of this decision): a path list drifts as routes are added, and it would have
silently swallowed a generation that failed before its `generations` row was inserted — exactly
the event an audit trail must not lose. Matching on node id and *keeping* unmatched rows as
"Attempted a generation" is both exact and fail-safe.
**Refines.** D81 (what gets logged — unchanged), D101 (`withAction` — unchanged; this ADR only
reinterprets its output), D139 (the elevated state's amber treatment is reused to mark sessions
where editing was enabled).
**Known gap.** Autosave and signing-handshake timing is not recoverable from the view, only
from the table — counting rather than listing them is precisely what keeps generations visible.
A generate row is only ever dropped when a matching `generations` row exists to replace it, so
no event leaves the view without a strictly richer record taking its place.

### D139 — Replacing a File node's attachment re-derives its title, unless the operator renamed it *(recorded 2026-08-10; originated in QA rows FIL_02/FIL_07, Linear YUV-272)*
**Decision.** On replace, rewrite the node title from the new filename **only while the existing
title is still the one we derived** — compared case- and whitespace-insensitively against the
outgoing filename. A title the operator typed survives any number of replaces. `fileNameToTitle`
moves from `copilot/actions.ts` to `lib/nodes/file-title.ts` (re-exported from its old home) and
gains `shouldRederiveTitle`.
**Why.** The title was derived under `if (!title)`, so it was set once on first upload and never
again: replacing an image with a `.txt` updated the kind badge and preview but left the node
labelled with the old image's name. Unconditionally re-deriving would have been the obvious fix and
the wrong one — it silently discards deliberate names, which is worse than a stale one. The
case-insensitive comparison exists because titles derived before this change were not title-cased;
an exact match would classify every pre-existing node as "manually renamed" and freeze its title
permanently.
**Rejected.** Always re-deriving (destroys operator intent). Never re-deriving, i.e. the status quo
(the reported bug). A `titleIsCustom` flag on node data (needs a migration and a backfill that
cannot recover intent for existing rows, where the comparison infers it for free). Leaving the
duplicated inline derivation in `file-focus-view.tsx` — it had already drifted from
`fileNameToTitle` (no title-casing, no trim), which is exactly the divergence the reuse rule exists
to prevent.
**Side effect.** Manually-uploaded File nodes now title-case like copilot-created ones
("hero-shot.png" → "Hero Shot", previously "hero shot"). Existing titles are untouched.

### D142 — A tray row's kind is derived from the node type, not the job row; status is icon-only *(recorded 2026-08-11; refines D35; originated in `2026-08-11-generation-tray-ux-design.md`)*
**Decision.** Replace `TrayItem.assetType` (`image | video | prompt`, read off the `generations`
row) with `TrayItem.kind` (`image-prompt | image | motion-prompt | video`), resolved from the job
type **plus `node.type`**, and expose `TRAY_KIND_META` (label / track / stage) from the pure
`generation-tray.ts`. The row is **pure text plus one trailing status glyph** — `{shotLabel} ·
{kind label}` at `font-semibold`, with no visible status word (it is preserved in `title` +
`aria-label`). Every row is the same white card regardless of status. Status glyphs take three new
`globals.css` primitives lifted from the design comp — `--gen-running` `#ffd230` (`Loader2`,
spinning), `--gen-ready` `#16b568` (`CheckCircle2`), `--gen-failed` `#fc171b` (`AlertTriangle`) —
registered in `@theme` as `--color-gen-*` so components still reference tokens. **No geometry
changes** — the panel's `w-64`, the row's `px-3 py-2` / `text-xs` / `shadow-card`, the header, and
the collapsed `rounded-full` count pill are all exactly as shipped; the pill only takes the new
tones. This is a swap of what a row *says*, not a resize of the rail.
**Why.** Two node types write `type: "prompt"` — the Prompt node and the Motion Prompt node — so
the tray had *no information available* to tell an Image Prompt from a Motion Prompt and rendered
both as "Prompt". That is a derivation gap; no restyling could close it, and the node type was
already in hand in `deriveTrayItems`. With the row reduced to text, the **label is the only thing
carrying the kind**, which makes that derivation load-bearing rather than decorative. Icon-only
status removes the third text element from a narrow row.
**Accepted trade — the `--gen-*` hues do not meet WCAG's 3:1 floor for graphical objects**
(measured on white: yellow 1.45:1, green 2.70:1, red 3.96:1). Accepted because status is never
carried by colour alone — each state has a distinct glyph *shape* and the word is on
`title`/`aria-label`. The semantic 700 steps (4.5:1+) were measured against the comp and rejected on
fidelity: the Yuvabe palette has no emerald or pure red, so they read olive/mustard/vermillion.
Scoped deliberately: `--success` / `--warning` / `--destructive` are unchanged and still drive
`approval-badge.tsx`, so the trade does not leak to surfaces that never agreed to it.
**Fixes.** Failed rendered in `text-muted-foreground` — the quietest tone in the system — so
failures receded exactly where they should announce themselves. Expect existing canvases to look
like they grew errors; the failures were always there.
**Rejected.** Three things were built, reviewed, and then reverted, all for the same reason — they
changed more of the tray than the complaint covered: a **leading kind chip** (track glyph × stage
weight), a **tinted failed row**, and a **resize** (`w-72` panel, larger rows, no `shadow-card`,
plus a collapsed state rebuilt around the panel shell). The rail's footprint is load-bearing for
what is laid out around it, and none of the reported problems were about size. Also rejected:
grouping rows by shot and splitting the tray into Image/Video sections (both fight the status-first
sort, which answers the operator's actual question — what is running, what broke); four distinct
glyphs, one per kind; a colored left track rail (needs a second hue; purple is the only brand
color); a "N generations failed" summary banner (duplicates the rows, costs height in a
`max-h-[50vh]` rail); keeping the status word (the specific thing that made the rail feel
text-heavy). Any tray-level retry — D35's navigation-only guardrail is explicitly re-confirmed, not
relaxed.
**Refines.** D35 (the tray's behavior model, retention rule, sort order, and pointer-surface
guardrail are all unchanged — this is presentation plus the kind derivation). Depends on D137 for
the "Motion Prompt" label.

### D143 — In-app onboarding is pull-not-push: empty states carry the actions, a global Help menu carries the explanations *(recorded 2026-08-12; originated → `2026-08-12-onboarding-empty-states-and-help-chapters-design.md`)*

**Decision.** Onboarding for design partners is two surfaces only: list empty states with a
concept line plus one CTA, and a global `Help ▾` menu of chaptered, video-led explainers the
user opens on demand. Nothing is pushed, sequenced, or fired on first view.

**Why.** Every V1 user receives a personalised live demo and has active tech support, so the
job is recall, not teaching. Pushed onboarding fires when the user has intent to act, shows
once, and is then gone — the worst possible property for a recall aid. Pull-based help is
available at every future moment of hesitation and needs no per-user state, which is why V1
adds no tables and no columns.

**Rejected.** First-view modals per key screen (they need seen-state infrastructure that costs
more than the onboarding it delivers at this user count); product tours and tooltip sequences
(completion collapses from ~72% at 3 steps to ~16% at 7); a single long canvas overview video
(linear, so it cannot convey the shape of a multi-step flow, and it is the wrong content 6/7
of the time). Also **dropped during implementation**: a planned empty-canvas overlay —
`createCanvasAction` seeds every canvas with a KB node plus a connected Script node, and that
node already carries a complete empty state, so the overlay would have been unreachable code.

### D144 — Help chapters are authored data with a map page, not derived from the pipeline definition *(recorded 2026-08-12; builds on D143; **map page superseded by D147** same day; originated → `2026-08-12-onboarding-empty-states-and-help-chapters-design.md`)*

**Decision.** Chapters live in `src/lib/help/chapters.ts` as authored records (`slug`,
`question`, `summary`, `steps[]`, `mapStyle?`, `draft?`). **Every** chapter opens on a **map
page** — its description plus the whole journey as numbered blocks derived from
`steps[].title` — then steps through description-plus-clip pages. `mapStyle` selects whether
those blocks are drawn connected (`sequence`, the default) or unconnected (`alternatives`,
for chapters that are several routes to one outcome rather than an ordered flow).

**Why.** The map page is what makes multi-step explainable: video is linear, so a viewer sees
the current frame but never the shape; the map turns the sequence into a spatial object
grasped at a glance, after which each step is a lookup. It is mandatory even for 2-step
chapters — the viewer arrives having asked a question, and the intro is where that question
gets answered before the mechanics start; a uniform shape also means the surface never
behaves differently based on a length the user cannot see in advance. Deriving map captions
from step titles means a chapter's sequence is authored once and cannot drift.

**Rejected.** Indexing chapters off `GUIDED_CHAIN` in `src/lib/guided-flow.ts` — it is not
trusted as a dependency for user-facing content, and it structurally cannot cover client
creation, KB build and KB review, where the worst friction lives. Also rejected: a carousel
library (no swipe requirement, fully controlled content); GIFs for step clips (an order of
magnitude heavier than muted autoplay video for identical behaviour); and visible "coming
soon" menu entries for unrecorded chapters (`draft: true` hides them instead — promising
absent help is worse than silence when a human support channel is the fallback).

### D145 — A Base UI menu carries its `z-index` on the `Positioner`, not the `Popup` *(recorded 2026-08-12; refines D138; originated in the Help menu's dead-click bug)*

**Decision.** In `dropdown-menu.tsx`, `z-50` sits on `Menu.Positioner`, not on `Menu.Popup`.
Any future three-level Base UI overlay (`Portal → Positioner → Popup`) follows the same rule:
the stacking value belongs on whichever element is the **portal's direct child**.

**Why.** D138 pinned Base UI's invisible pointer-blocker at `z-index: 50` and reasoned that
document order would break the tie, because the blocker portals immediately before its own
popup. That reasoning silently assumed the two-level shape Dialog and Sheet have, where the
popup *is* the portal's direct child and carries the `z-50` itself. Menu has a third level.
With `z-50` on the Popup, the Positioner above it kept `z-index: auto`, so the entire menu
subtree stacked below the blocker — and because the blocker is transparent, the menu rendered
perfectly while swallowing every pointer event before it reached an item. The Help menu opened,
highlighted and looked correct, but no `onClick` ever fired; only deep links reached the
chapter dialog. Moving the value up one level puts the whole subtree above the blocker while
preserving D138's tie-break for the dialogs it was written for.

**Rejected.** Raising the Popup above `z-50` (re-opens exactly the bug D138 closed — the blocker
would sit under its own popup for nested overlays). Narrowing the D138 selector to exclude menus
(the blocker's job is real for a modal menu too; the problem was never that it existed, only
where it stacked). Making the menu non-modal to drop the blocker entirely (loses the focus and
outside-dismiss semantics the menu wants).

**Refines.** D138 — same primitive layer, same global rule, corrected for a portal shape that
decision did not account for.

### D146 — Help chapter navigation is client-side: `history.pushState`, never `router.push` *(recorded 2026-08-12; refines D143/D144)*

**Decision.** `HelpMenu` opens, steps and closes chapters with `window.history.pushState`.
The URL stays the single source of truth — no duplicated `useState` — and `useSearchParams`
still drives the dialog.

**Why.** In the App Router a `router.push` is a navigation even when only the query string
changes: Next refetches the RSC payload and re-runs the whole page's server components. Help is
mounted globally in the root layout, so that cost is paid on whatever page the user is standing
on — seconds on a heavy route like the KB page, for state that is entirely client-side. Next
patches the native history methods into its own router and dispatches `ACTION_RESTORE`, so
`usePathname`/`useSearchParams` update reactively and D144's deep links, sharing and back-button
behaviour all survive untouched.

**Rejected.** Local `useState` for the open chapter (fastest, but duplicates state and breaks
`?help=` deep links — the property D144 exists to protect). Leaving `router.push` and accepting
the lag (the delay is long enough on the KB page that a click reads as unresponsive, which is
fatal for a recall aid meant to be opened mid-task).

**Refines.** D143's pull-based Help surface — the placement and content are unchanged; only the
navigation mechanism behind them.

### D147 — A Help chapter is one two-pane screen: a step rail beside the clip, not a map page followed by step pages *(recorded 2026-08-12; supersedes D144's map page; originated → `2026-08-12-help-chapter-accordion.md`)*

**Decision.** The chapter dialog is a single large screen. The left rail carries
`chapter.summary` plus a single-open accordion of **every** step; the right pane plays the
open step's clip; Back/Next at the foot move that selection. Expanding a step *is* selecting
it — one piece of state drives both. `HelpStep.body` becomes `string[]`: bulleted lines
narrating the clip's overall story, **not** timestamps into it, so a conceptual step is a
single line. Step indices are 1-based (`?help=<slug>` opens on step 1; there is no page 0),
and `mapStyle` is renamed `stepStyle`, now controlling only whether rail rows are numbered.

**Why.** D144 introduced the map page for a real reason: video is linear, so a viewer sees the
current frame but never the shape of the journey. The rail serves that same purpose strictly
better — the shape stays on screen *while* the clip plays, instead of being a page you pass
through once and then lose. That removes D144's weakest property, a mandatory click before any
content, which the original spec already flagged as tempting to skip for two-step chapters.
The summary survives at the top of the rail, so the "answer the question before the mechanics"
argument still holds, and now holds on every step rather than only the first. Bulleted bodies
suit the accordion: three or four scannable lines read better in a panel than a paragraph, and
because they narrate rather than synchronise, recording stays cheap.

**Rejected.** Keeping the map page as a first tab alongside the rail (the rail *is* the map —
two representations of one thing that could drift). A multi-open accordion (the right pane
plays exactly one clip, so a second open panel would have no clip and two states to reconcile).
Mapping bullets to clip timestamps (doubles the precision required of every recording; a
ten-second clip does not need chapter markers). Numbering `alternatives` chapters' rows anyway
(a numbered vertical list reads as "do these in order", which is the exact lie `stepStyle`
exists to prevent — those rails use a dash and read "3 ways to do this").

**Supersedes.** D144's map page and its `mapStyle` field. D144's authored-not-derived chapter
data, its `draft` flag, and its rejection of `GUIDED_CHAIN` indexing all stand unchanged.

### D148 — Help clips are committed to `public/`, re-encoded, not hosted in object storage *(recorded 2026-08-13; supersedes the GCS hosting decision in `2026-08-12-onboarding-empty-states-and-help-chapters-design.md` §5)*

**Decision.** Chapter clips live in `public/help-videos/<chapter-slug>/<nn>-<step>.mp4` and
ship with the app. They are re-encoded before committing — H.264, CRF 26, native
resolution, **no audio track** (they play muted), `+faststart`. Raw recordings stay in
numbered folders (`public/help-videos/1/…`) which `.gitignore` excludes. An empty `clip`
string means "authored, not yet recorded": the step still renders its title and body, and
the player shows a placeholder rather than a broken frame.

**Why.** The original decision kept clips out of git so "~40 eventual clips never become
permanent repository weight". That reasoning was sized against the raw captures, which run
~3.4 Mbps — an order of magnitude above what low-motion UI footage needs. Re-encoded, a
clip is ~350KB instead of ~5MB, so 23 clips are ~8MB and 40 are ~14MB. At that size the
premise fails: hosting them separately costs more than it saves. Committing them makes a
clip and the code referencing it land in one atomic commit, with no upload step, no bucket
or CORS to configure, no window where the page points at a file that isn't there yet, and
working clips in local dev with no network. The re-encode is worth doing regardless of
where the files live — a help modal pulling 5MB per step is slow wherever it is hosted.

**Rejected.** Committing the raw captures (30MB for six clips, ~115MB for 23, permanent in
history, and re-records compound it). Git LFS (adds setup and GitHub bandwidth quotas to
solve a problem that disappears once the files are 350KB). Keeping GCS (a second system to
upload to and keep in sync, for ~14MB of assets). CRF 28 or a 1280-wide downscale (another
~30% smaller, but these are recordings of UI where text legibility is the whole point —
the conservative setting stays until someone has watched them at the smaller one).

**Also.** `proxy.ts`'s matcher gains `mp4|webm`. Without it every clip request runs the
session check — an auth round-trip to serve a static file, multiplied by the browser's
range requests for video — and signed-out requests 307 to `/login`.

**Supersedes.** The "Clips" paragraph of §5 in
`2026-08-12-onboarding-empty-states-and-help-chapters-design.md`. The muted-autoplay-video
choice there (over GIFs) stands unchanged.

### D159 — Every review surface is one derived view, not three queries that agree *(recorded 2026-08-21; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** Client counts, canvas counts, the review drawer and both roles' navbar lists
are all filters over a single `review_queue_items` view, which joins `nodes` to its active
`node_versions` row and keeps only `image-gen` / `video-gen`.

**Why.** The internal-approval PRD's R5.5 requires the three zoom levels to show the same
underlying number. Three independently written queries can drift apart; one derivation
cannot. Joining on `active_version_id` also delivers R3.3 and R3.5 for free — a node with
twenty regenerations exposes exactly one row, and a node that never generated exposes none.
R5.5 stops being a convention someone has to remember and becomes structurally unavailable
to violate.

**Rejected.** A materialised queue table with an assignee column. It reintroduces precisely
the synchronisation problem the derivation avoids, and D150's "review is derived, not
assigned" had already settled the question for the per-canvas queue.

**Numbering note.** This feature takes **D159–D167**. D149–D158 are claimed by the reel
editor on the unmerged `feat/video-editor` branch; numbering this work D149 would collide
the moment either branch merged. The gap is deliberate, not lost history — see
`2026-08-21-internal-approval-workflow-design.md` §2.1.

### D164 — Seats are provisioned by the super-admin on the existing org-detail surface *(**SUPERSEDED by D540**; recorded 2026-08-21; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** `addOrgMember` / `updateMemberRole` extend the `/admin/orgs/[id]` Members
card with an add-member dialog and a per-row role `Select`. Org owners cannot provision
their own seats.

**Why.** `createOrgWithOwner` hardcoded `org_role: 'owner'` and was the only caller of
`auth.admin.createUser` in the repo, so an organization could contain exactly one person
holding exactly one role. Maker-checker is meaningless with one seat. The schema always
permitted more — the unique index is `one_org_per_user`, one *org per user*, not one user
per org — so this is a provisioning path and a screen, not a data-model change.

**Not re-implemented.** The last-owner rule (R1.4) stays in migration 0012's
`org_memberships_last_owner` trigger. An invariant that must hold regardless of which code
path attempts the write belongs in the database; duplicating it in the action would create
two places to drift.

**Rejected.** Org self-serve invites. Right eventually, but it puts a whole invite/accept
lifecycle in front of a pilot that needs two seats in one org (PRD §10 Q1 — deferred, not
rejected on the merits).

### D166 — Approval permission is enforced server-side, and the action stops accepting a caller-supplied reviewer *(recorded 2026-08-21; retires the cosmetic-only gate D29 §3 deferred; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** `setVersionApprovalAction` resolves the caller via `resolveCallerContext()`,
refuses `designer`, verifies the version belongs to the caller's org, requires a note on
`changes_requested`, and writes the caller's own id as reviewer. The `approvedBy` parameter
is **removed from the signature**.

**Why.** Removing the parameter matters as much as adding the check. The action previously
recorded whatever identity the browser sent, and a role check layered on top of a
caller-supplied identity is not enforcement — it is decoration with an extra step. D29
deferred this for want of real auth; `resolveCallerContext` now exists, so it is buildable.
The role gate runs before any database read, so a designer cannot use the action to probe
which version ids exist.

**Also.** R6.5 (a rejection requires a note) is enforced here too, not merely disabled in
the UI — a rejection with no explanation is useless to the maker it routes back to.

**Rejected.** Keeping `approvedBy` and validating it against the session. It leaves a
spoofable parameter in the signature for no benefit: if it must equal the session's user,
it should not be a parameter at all.

### D167 — `node_versions` gains `org_id` and an org-isolation SELECT policy; attribution becomes real user references *(recorded 2026-08-21; executes D29 §5.2; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** Migration `0030_approval_workflow.sql` adds `org_id` to `node_versions`
(backfilled node→canvas→client→org, maintained by a BEFORE INSERT trigger), an
`(org_id, approval_status)` index, an `org isolation` SELECT policy, membership of the
`supabase_realtime` publication, and `operator_user_id` / `approved_by_user_id`. The legacy
`operator` / `approved_by` text columns are kept and never written again.

**Why the policy is load-bearing, not a backstop.** Migration 0017 enabled RLS on
`node_versions` with **zero** policies (default-deny). Realtime delivers `postgres_changes`
rows *through* RLS, so the live updates the approval workflow needs would have received
nothing at all — silently. This is the same failure 0018 had to fix after 0017 killed the
Generation Tray. The policy also satisfies R2.4: a designer may read every approval state
and note, because review is not secret; only *setting* a status is restricted.

**Why a trigger, not an application-layer assignment.** There are eleven `node_versions`
insert sites and more will follow — including two duplicate routes that bypass
`insertVersion()` entirely and write the table directly. A path that forgot `org_id` would
produce versions invisible to every count and every subscription: a bug presenting as "the
queue is quietly wrong" rather than as an error. The duplicate routes are the concrete proof
the trigger was the right call.

**On attribution.** The PRD described this as migrating `operator` from MVP-era free-text
names. It is not — `operator` was only ever written as the literal `"duplicate"`; no
generation path recorded a maker at all. R11.1 is therefore a *new write on every generation
path*, which is what makes R4.3 (route a rejection back to the person who made it)
resolvable. Names resolve on read through `org_memberships`, so a renamed user is never
shown under a stale name and a reference can never resolve across an org boundary (R11.3,
R11.5).

**Rejected.** Reusing `operator` for the user id. It holds legacy values and is typed
`text`; overloading it would make "is this a name or an id?" a per-row guess.

### D160 — Approval is decoupled from the D33 canvas lock *(recorded 2026-08-23; refines D33; executes what D34 asserted; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** The approval control in all four focus views drops its `editable &&` guard. A
senior can approve or reject while another person holds the canvas edit lock.

**Why.** The lock exists to stop two full-snapshot canvas writes clobbering each other.
Approval writes only to `node_versions`, annotating an existing attempt — it touches no
canvas, node or edge row, so it was never in the class of writes the lock defends. D34
already stated this outright (*"D33's 'viewers can't approve' is a canvas-UI gate, not a
server guard"*); the UI simply never matched the decision, so in practice a senior who
arrived second could not review at all.

**On staleness.** The obvious worry — approving something regenerated a moment ago — is
handled by approval targeting a **specific version id**. A stale approval lands on the old
version; the new one stays `pending` and remains in the queue. Correctness comes from
version targeting plus the live view (§6.8), not from holding a lock.

**Scope.** Reversed for approval alone. Canvas edits, generation and parse remain
single-writer under D33 (R7.3).

### D161 — A canvas can be entered in a non-acquiring review mode *(recorded 2026-08-23; refines D33; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** `useCanvasLock(canvasId, { acquire })`, with review mode carried in the URL as
`?review=1` and read server-side. Every count pill and every navbar pointer links with it.
In review mode the canvas mounts without acquiring the lock and opens the review drawer.

**Why.** `useCanvasLock` acquired on mount unconditionally, so a senior *merely arriving* to
review flipped a junior who was mid-generation into read-only. Reviewing the work
interrupted the work — and combined with the D33 gate on approval (see D160), the workflow
failed in both directions at once: if the junior got there first the senior could not
review, and if the senior got there first the junior stopped being able to work.

**Why the URL rather than a toggle.** It makes the entry point the thing that carries the
intent: you are in review mode because you followed a review link, which is exactly the
journey R5.7 describes. No extra state to keep, and a shared link reproduces the mode.

**Rejected.** Lazy acquisition on first edit intent. It is the more elegant answer and would
satisfy R7.2 even for a senior who opens a canvas by hand — but it rewrites D33's core
behaviour for every user on every canvas, while the PRD asks only to decouple *approval*. A
lock-model rewrite should not ride along inside an approval change. Worth revisiting on its
own terms.

**Also rejected.** Guarding the heartbeat/release/poll effects too. They key off
`isEditor`/`isViewer`, which a non-acquiring session never becomes, so they are already
inert — touching them would widen the blast radius past what R7.2 asks for.

### D162 — Review is derived, not assigned *(recorded 2026-08-23; consistent with D9; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** There is no assignee column and no assignment record. Every `senior` and
`owner` in an organization sees the same queue, derived on read from `approval_status`.
Rejection is the only person-specific routing, and it resolves through the version's maker
reference rather than through a stored assignment.

**Why.** An assignment table is state that can disagree with the work it describes — items
assigned to someone who left, assignments that outlive the asset, a queue that needs
reconciling. Deriving from approval state means the queue cannot drift, because there is
nothing to drift from. Small agencies also do not want routing: they want everyone senior to
see everything outstanding.

**Consequence.** Two seniors may act on the same item; last write wins, and the live updates
in §6.8 make the collision visible rather than silent (R4.4).

### D163 — Reviewing is item-by-item, never a sequence *(recorded 2026-08-23; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** The review drawer is non-modal, takes no backdrop, and **stays mounted beneath
the focus view**. Each item is clicked, opened and decided on its own. No queue position, no
approve-and-next, no auto-advance anywhere.

**Why.** A focus view opens as a bottom sheet at 92% of viewport height, so the drawer and
the node it points at cannot share the screen — but they do not need to. Leaving the drawer
mounted underneath means the list is waiting when the sheet closes, with the decided item
already gone (it left because the list is derived, not because anything removed it). That
buys the benefit of a run — one open of the drawer, not one per item — without moving past
work the senior has not looked at.

**Rejected.** A queue runner with approve-and-next: it auto-advances past unexamined work,
which is precisely the failure mode a review step exists to prevent. Also rejected: a drawer
that closes on row click, which costs one reopen per item and makes reviewing five things
feel like five separate errands.

**Consequence.** No node type's focus view has to change shape. The drawer routes; it never
becomes a second approval surface.

### D165 — One navbar control serves both roles, differing from the canvas drawer only in scope *(recorded 2026-08-23; originated → `2026-08-21-internal-approval-workflow-design.md`)*

**Decision.** A single navbar icon with a count badge opens a popover listing "things
waiting on you" — org-wide. For a `designer` that is their own rejected work; for a
`senior`/`owner` it is everything pending review plus their own rejections. The role split
lives in one pure, unit-tested selector, so no component branches on role.

**Why in the chrome.** The work it points at spans canvases and clients. No single canvas
could host it, which is exactly why the canvas drawer cannot be the only surface.

**Why two surfaces rather than one.** They answer different questions — *"what is waiting on
me anywhere?"* and *"what is waiting on me here?"* — and the second is the one a senior
already sitting on a canvas actually asks. Neither auto-advances, so having both costs
nothing but a second read of the same derivation.

**Consequence, stated rather than hidden.** A senior's two counts are scoped differently and
will legitimately disagree. Each surface therefore states what it counts ("on this canvas" /
"everywhere"), so a navbar reading of 12 beside a canvas reading of 5 is obviously two
questions answered rather than a bug.

### D168 — The versions API route resolves real attribution, retiring the dead `approvedBy` field *(recorded 2026-08-24; fixes a gap left by D167; originated → `2026-08-24-approval-audit-trail-design.md`)*

**Decision.** `src/app/api/nodes/[id]/versions/route.ts` resolves `operator_user_id` and
`approved_by_user_id` through the existing `resolveDisplayNames` (`src/lib/db/profiles.ts`)
and returns `makerName`/`approvedByName`, replacing the field that read the legacy
`approved_by` text column.

**Why.** D167 stopped writing `approved_by`, but this route never stopped reading it — every
version approved since PR #64 merged has shown a null approver in the one place a prop
already existed to display one. Reusing `resolveDisplayNames` rather than a new helper
follows the codebase's canonical-sources rule; it's the same function `review/queue.ts`
already uses for `makerName` in the inbox.

### D169 — Per-version history becomes the approval audit trail; no new surface *(recorded 2026-08-24; originated → `2026-08-24-approval-audit-trail-design.md`)*

**Decision.** `ImageGenVersionHistory` and `VideoGenVersionHistory` render the reviewer and
decision time per row (approved-by-name-and-time, or the rejection note prefixed with the
reviewer's name), using the fields D168 adds. Prompt nodes stay excluded, matching R3.2.

**Why.** Both components already list every version in order with a maker-facing "restore"
affordance; they were the natural home for "who did what, when" rather than a new page or
panel, since every version they already render carries an approval decision to show.

### D170 — A maker's approval notification is a dismiss-on-view read receipt, not a queue table or timer *(recorded 2026-08-24; extends D150/D162; originated → `2026-08-24-approval-audit-trail-design.md`)*

**Decision.** `node_versions` gains `approved_seen_at timestamptz`. A new server action,
`markVersionApprovalSeenAction`, sets it when the version's own maker views the node while
its active version is `approved` and unseen. The navbar inbox filter
(`inboxFilterFor`/`selectInboxFor`) adds an `approved AND mine AND unseen` clause alongside
the existing `pending` and `mine-rejected` clauses, for every role.

**Why.** D162 derived the review queue from state with no assignee column, because rejection
already has a natural exit: regenerating moves the active pointer and the new version reverts
to `pending` (D159's join). Approval has no equivalent state change — nothing else happens to
the row once it's approved — so there was no way to know when a maker had seen the outcome
without adding the one column that records exactly that. This is the smallest addition that
keeps the "derived, not assigned" property everywhere else already has.

**Rejected.** A queue/notification table (reintroduces the drift D159 was written to avoid).
A time-based auto-expire (declared and rejected during design — an approval a maker hasn't
opened yet would silently disappear on a fixed clock, which is worse than never showing it).

### D171 — Self-approval never notifies *(recorded 2026-08-24; originated → `2026-08-24-approval-audit-trail-design.md`)*

**Decision.** The unseen-approved inbox clause requires `approved_by_user_id !=
operator_user_id`. A senior or owner who approves their own generated asset does not see it
appear in their own inbox.

**Why.** R2.5 already permits self-approval for one-senior orgs. Notifying someone of a
decision they just made themselves is noise, not signal.

### D172 — Pre-existing approved rows are backfilled as already-seen *(recorded 2026-08-24; originated → `2026-08-24-approval-audit-trail-design.md`)*

**Decision.** The migration adding `approved_seen_at` backfills it to `approved_at` for every
row already `approved` at migration time.

**Why.** Without this, every historical approval since PR #64 merged would read as
"unseen" the moment this ships, flooding every maker's inbox with old news on deploy day. The
dismiss-on-view mechanism is meant to govern approvals that happen from here forward, not to
retroactively judge the backlog.

### D173 — `node_version_decisions` is a new append-only log, kept alongside `node_versions`' current-state columns *(recorded 2026-08-24; originated → `2026-08-24-decision-history-panel-design.md`)*

**Decision.** A new table logs every real approve/reject decision — status, note, reviewer,
timestamp — one row per decision, never updated or deleted. `node_versions`' own
`approval_status`/`note`/`approved_by_user_id`/`approved_at` columns are untouched and remain
the source of truth for the review queue, counts, and navbar inbox (D159's
`review_queue_items` view reads only those columns).

**Why.** `setVersionApprovalAction` always writes onto the same `node_versions` row via
`activeVersionId`, and the existing "Undo" control resets a decided version back to
`pending` so it can be decided again — both reachable in the shipped UI, and both silently
destroy the prior decision's note. The log exists to keep that history without touching
anything the review-queue derivation (D159) already depends on.

### D174 — Reset-to-pending writes no log row *(recorded 2026-08-24; originated → `2026-08-24-decision-history-panel-design.md`)*

**Decision.** Only a transition to `approved` or `changes_requested` appends to
`node_version_decisions`. "Undo" (reset to `pending`) is not itself logged.

**Why.** Undo clears current state so a version can be re-decided — it is not, itself, a
decision anyone made about the work. Logging it would clutter the history with a
non-event between every real pair of decisions.

### D175 — The decision-log insert is best-effort, non-transactional with the status update *(recorded 2026-08-24; originated → `2026-08-24-decision-history-panel-design.md`)*

**Decision.** `setVersionApprovalAction` inserts the log row after its `node_versions` UPDATE
succeeds; if the insert fails, the error is caught and logged server-side, never surfaced to
the reviewer or allowed to fail the approve/reject action itself.

**Why.** The log is observability, not the source of truth. A reviewer's approve/reject must
never appear to fail — or actually roll back — because a supplementary audit write had a
problem. Mirrors D170's `markVersionApprovalSeenAction`, which is best-effort for the same
reason.

### D176 — Version-history rows collapse by default; restoring becomes an explicit button *(recorded 2026-08-24; originated → `2026-08-24-decision-history-panel-design.md`)*

**Decision.** Every row except the currently-active version starts collapsed (thumbnail,
label, colored status icon, time only). Row-body click toggles expand/collapse; restoring is
a separate, always-visible button on an expanded row rather than a whole-row click target.

**Why.** The panel had grown to up to seven stacked lines per row with no way to collapse
any of it. Whole-row-click-to-restore also meant "look closer at this version" and "revert
to this version" were the same accidental gesture — separating them fixes both problems at
once.

### D177 — Revises D169: approval and rejection both get a matching icon, not just rejection *(recorded 2026-08-24; originated → `2026-08-24-decision-history-panel-design.md`)*

**Decision.** `ApprovalReadout`'s "Approved by X" line gains a small emerald `Check` icon;
the rejection note block gains a small destructive-toned `MessageSquareWarning` icon — the
same two icons `InlineApprovalBar` already uses for its own Approve/Reject buttons, reused
rather than introducing new icon vocabulary.

**Why.** D169 deliberately kept approval neutral ("approval isn't an alert"). Explicit
follow-up instruction overrides that one specific call: both outcomes should be visually
identifiable at a glance, not just the negative one.

### D178 — One approval-status vocabulary, owned by two shared components *(recorded 2026-08-25; completes D177; retires `describeApprovalPill`)*

**Decision.** `components/review/approval-status-icon.tsx` (`ApprovalStatusIcon`) and
`components/review/approval-status-badge.tsx` (`ApprovalStatusBadge`) own the approval
status vocabulary for the whole product: emerald `Check` = approved, destructive
`MessageSquareWarning` = changes requested, amber dot = pending. Every surface renders one
of the two — version-history rows and their decision threads, the navbar review inbox
tags, and the focus-view rail badge. `describeApprovalPill` (`lib/nodes/prompt-focus.ts`)
is deleted.

**Why.** D177 gave the *node's* approval readout an icon, but three other surfaces still
hand-rolled their own markup, and one of them disagreed outright: `describeApprovalPill`
mapped `changes_requested` to an amber "warning" tone and `pending` to neutral grey —
inverting the amber-means-pending convention every other approval surface uses, so the
same version read as amber "Changes" on the rail and a red flag in its own history two
inches away. Its three call sites (image-gen, prompt, video-prompt focus views) each
re-implemented the tone → class mapping verbatim, which is exactly why the drift went
unnoticed: there was no single place where the mapping could be seen to be wrong.

**Rejected.** Fixing only the badge in the panel that prompted the report. That would have
left an image node and a prompt node disagreeing about what amber means, trading one
inconsistency for another.

### D179 — An open focus view is live, via a node-FILTERED ping on the existing org channel *(recorded 2026-08-25; extends D159's realtime path)*

**Decision.** `subscribeToOrgVersionUpdates` now passes the changed row's `node_id` (and
nothing else) to its listeners. A new `useNodeVersionUpdates(nodeId, enabled, onChange)`
hook subscribes an open focus view and refetches **only** when the changed row belongs to
that node, debounced 400ms. Both gen focus views use it. The row itself is still withheld.

**Why filtered rather than "refetch on any ping".** The channel is org-wide — deliberately,
because one channel per org keeps the subscription count flat no matter how many nodes are
open, and Supabase evaluates every `postgres_changes` filter per subscription. But org-wide
means an unfiltered consumer wakes on every generation anywhere in the org: N people
generating × M open focus views, all refetching a node that did not change. The node id
turns that into "refetch only when this node actually changed," which is rare. It is a
FILTER, not payload-for-patching — the D159 rule that consumers re-derive from the server
rather than patching a row into local state is unchanged.

**Why not a per-node channel.** Server-side filtering would be more precise, but it costs
one subscription per open focus view and pushes the filtering into the part of the stack
that scales worst. Client-side filtering on a shared channel is cheaper on both sides.

**Consequence, stated rather than hidden.** A null `node_id` (a DELETE without REPLICA
IDENTITY FULL) is treated as "might be mine" and refreshes: a redundant refetch is cheap, a
missed one leaves the panel silently wrong. And because a live refresh can now be triggered
by *someone else's* action, `fetchVersions` takes `preserveEvalDraft` on that path only —
the eval note is a controlled draft saved on blur, so re-seeding it mid-keystroke would
discard what the viewer was typing.

### D180 — One version-history list for every node type *(recorded 2026-08-25; completes D176)*

**Decision.** `components/nodes/version-history-list.tsx` owns the version row: collapse /
expand, the status icon, the error state, the maker line, the decision thread and the
restore button. `ImageGenVersionHistory`, `VideoGenVersionHistory` and
`PromptVersionHistory` become thin mappers supplying only the two things that genuinely
differ — the thumbnail and the type-specific metadata lines. Prompt focus views also join
D179's live-update path and pass the approver props to `InlineApprovalBar`.

**Why.** D176 restructured the two *gen* panels and left prompt on the old flat list, so
the three copies drifted exactly as D178's badge had: prompt kept whole-row-click-to-restore,
its own duplicate relative-time helper, a plain dot instead of the shared status icon, a
nested `max-h-52` scroller, and no decision thread at all. The same version therefore read
differently depending on which node you opened.

**Scope note.** Prompt versions stay OUT of the review queue, inbox and counts — the
`review_queue_items` view is defined `where n.type in ('image-gen','video-gen')` and
`db/review.ts` is its only reader, so the exclusion is structural rather than conventional
(R3.2). What they gain is the on-node record: a prompt approval is still logged to
`node_version_decisions` and shown in its own history, it just never notifies anyone.

### D181 — Removing a member deletes the account; their work survives, unattributed *(recorded 2026-08-25; extends D164)*

**Decision.** `removeOrgMemberAction` (super-admin only, like the rest of seat
provisioning) deletes the membership, the profile and the auth user.

**Why the whole account.** `one_org_per_user` means a member belongs to exactly one org, so
detaching alone would leave an auth user who can still sign in but whose every request
lands on `/login?error=no-membership` forever — the stranded state `addOrgMember`'s own
rollback exists to prevent.

**Why the work is safe.** `node_versions.operator_user_id` / `approved_by_user_id` and
`node_version_decisions.decided_by_user_id` are all `on delete set null`, so generations and
review history survive and attribution degrades to "an unknown maker" (R11.4) — the same
fallback a renamed-or-departed user already hit.

**Order matters.** The membership row is deleted FIRST, so migration 0012's
`org_memberships_last_owner` trigger — which covers DELETE, not just demotion — vetoes
removing an org's final owner before anything irreversible happens, and its message
surfaces verbatim. If the auth-user delete then fails, the membership is re-inserted
best-effort, mirroring `addOrgMember`'s own cleanup.

### D182 — An upstream image with no assigned role is not an input *(recorded 2026-08-26; corrects the role default introduced with D95/D97)*

**Decision.** `assignImageRoles` (`src/lib/video-gen/assign-image-roles.ts`) resolves the
video-generate request's images from `imageRoles` alone. An image the operator never assigned is
dropped, not defaulted. Frames are first-wins: a second `start_frame` assignment is surplus, not a
demotion to reference.

**Why.** `api/nodes/[id]/video-generate/route.ts` defaulted every unassigned upstream image to
`"reference"`, which put the server and the focus view on two different pictures of the same node.
`VideoGenConnectedSection` lights no chip for an unassigned image and `buildConstraintState` counts
it in nothing, so the client evaluated `referenceCount: 0`, enabled Generate, and the server then
built a state with references in it. On Veo Fast/Quality that trips
`refs-lock-duration-disable-frames`, and D97's backstop rejected the request with *"Reference
images selected → duration locked to 8s, start/end frames unavailable"* — on a shot the operator
had given nothing but a start frame. The images most often caught were the stills feeding the
video-prompt node, which the 2-level traversal picks up but which the operator never touches.

**Loud on Veo, silent on Kling O1.** The reference cap runs between assignment and validation, so
a model declaring `maxReferenceImages: 0` (Veo Lite, Kling 3.0) had its phantom references emptied
before either the provider or D97's backstop saw them — no symptom, same defect. Kling O1's budget
of 5 let them through instead: unassigned stills reached `/omni-video/kling-o1` as real
`refer_image` inputs, changing the generation and its cost with nothing in the panel to show it,
and no error, because O1 declares no rule that references conflict with anything.

**Rejected.** Mirroring a display default (image-gen → start frame, file → reference) server-side.
The live UI has no display default — the chips are simply unlit — so there was nothing to mirror;
the only such default left in the tree is dead code (`video-gen-image-roles.tsx`, unused since the
2026-06-24 focus-view rework). Also rejected: teaching the client to count unassigned images as
references, which would make the two sides agree by making both wrong.

**Consequence.** A node with no roles assigned now sends no images. That is what the panel already
showed, and the model's own rules still say so out loud — Kling disables Generate (D101), and the
provider throws a named error for callers that bypass the UI.

### D183 — Veo 3.1 Lite has no `negativePrompt` field; the suppression list moves into the prompt *(recorded 2026-08-26; refines D78)*

**Decision.** `veo-3.1-lite-generate-preview` rejects any request carrying `negativePrompt`
(400 INVALID_ARGUMENT). Lite keeps the `negative_prompt` param, and `generateWithVeo` folds it into
the prompt text via `composeVeoPrompt` — appended as its own paragraph, `Avoid: <list>.` — instead
of the config. Fast and Quality keep the native field. The switch is a per-model
`supportsNegativePrompt` capability, not a check on the model id at the call site.

**Why the param stays.** D78's product-tuned defect list is worth authoring on Lite too; only the
wire format differs, so the param panel stays identical across the three Veo variants rather than
one of them quietly losing a control.

**Why this was fatal rather than cosmetic.** The route rebuilds params from the model's own specs,
filling each declared name with its `defaultValue` when the client omits it. Declaring
`negative_prompt` for Lite was therefore enough to post `VEO_NEGATIVE_DEFAULT` on every Lite
generation — including from a panel displaying "None".

**Rejected.** Dropping `negative_prompt` from `veoLiteParams`: it makes the request legal by
discarding what the operator asked for, and leaves the three Veo variants with different panels.

### D184 — Market Signals V1 extends moodboards; it is not a parallel system *(recorded 2026-08-27; originated → spec: 2026-08-27-market-signals-v1-design.md)*

**Decision.** The Market Signals evidence layer is the existing moodboards system: two
auto-provisioned system boards per client (Direct, Adjacent) plus richer items. One tile
renderer, one capture extension, one RLS/org story serve moodboards and Market alike.

**Why.** A `market_references` table would be ~90% `moodboard_items` — a duplicate waiting
to diverge. Moodboards already carry client scoping, URL-first storage, provenance,
default-deny RLS, and a working clipper extension.

**Rejected.** The 2026-08-17 PRD's standalone `signals` record with scopes
(global/category/client), a resolver, kind taxonomy, validity windows and a review queue —
all deferred; V1's re-scoped loop (MR collects, designers distill) needs none of it.

### D185 — References accept any URL and are watchable via embeds; bytes only for thumbnails *(recorded 2026-08-27; bounded exception to D13/D92)*

**Decision.** Ingest classifies the pasted URL (`youtube | instagram | tiktok | image |
gif | video | link`), fetches a thumbnail best-effort (YouTube derived; IG/TikTok via
oEmbed — tokenless as of Meta's 2026-06-15 change, verified 2026-08-27), re-hosts the
thumbnail to GCS at add time, and **never rejects**: unfetchable URLs save as degraded
link tiles (favicon + domain + note). Playback happens in the lightbox only — platform
embed / YouTube iframe / native `<video>` — never in the grid.

**Why.** Capture must never fail for MR (the flaky cases — private accounts, dead links —
are exactly where evidence would otherwise go back to WhatsApp). The GCS thumbnail is the
moodboard F6 lesson: it is what lets a board survive a deleted post. Grid stays
cached-images-fast; embeds mount one at a time.

**Rejected.** Downloading platform video to GCS (ToS exposure, breaks D13/D92 wholesale,
downloader maintenance); rejecting unrecognized URLs (uniformly pretty board, leaky shelf).

### D186 — Direct/Adjacent are system boards; items gain kind, note, added_by, thumbnail *(recorded 2026-08-27)*

**Decision.** `moodboards.board_type ('custom'|'direct'|'adjacent')` with a partial unique
index per client on the system types; existing boards continue as `custom`, untouched.
`moodboard_items` gains `kind`, `note` (MR's only voice in the design), `added_by`
(nullable, `set null` on user deletion — matches D181), `thumbnail_url`. Default
`kind='image'` makes every existing row already-correct; no backfill.

**Why `added_by` now.** V1's first success question — "does MR maintain the shelf?" — is
unanswerable without attribution, and the column is near-free at insert but unbackfillable
later.

**Rejected.** A bucket column on items instead of system boards (fragments the existing
board-contains-items model the drawer and extension already speak).

### D187 — A Signal is a link-set over evidence, not a container *(recorded 2026-08-27)*

**Decision.** `signals` (client-scoped: name, tags[], description, created_by) +
`signal_items` join to `moodboard_items`. Grouping links references; they stay in their
bucket and can back multiple Signals. Deleting a reference cascades it out of every Signal
visibly; a Signal whose last reference is gone survives as an empty card (interpretation
outlives evidence; deleting it is a human act).

**Why.** §8 of the PRD requires supporting references to remain visible, and co-membership
(in Direct *and* in a Signal, or in two Signals) is the load-bearing behaviour. A copy
model would fork the truth the first time MR cleans the shelf.

**Rejected.** Signal-as-moodboard-with-extra-fields: items belong to exactly one board, so
containment breaks co-membership, and making boards many-to-many refactors a working
system to avoid two small tables.

### D188 — No MR role; Signal creation open to every designer *(recorded 2026-08-27)*

**Decision.** MR team members get ordinary `org_role='designer'` accounts; the closed
three-value check constraint stays. Group-as-Signal is available to owner, senior and
designer alike.

**Why.** V1 gives MR responsibilities but no exclusive powers — nothing exists for an `mr`
role to protect — and `added_by` covers the measurement need. Every role branch in the
code was written against three values; widening the enum is safest done when an actual
MR-exclusive surface (the V2 review queue) defines what the role must reach. Who actually
distills is itself a V1 learning; a seniority gate would erase the data.

**Rejected.** Adding `mr` as a fourth org_role now; gating Signal creation to
senior/owner (the PRD draft's assignment — treated as workflow description, not
permission rule, per the owner's call 2026-08-27).

### D189 — One shared tile everywhere; the Market page is the distill surface *(recorded 2026-08-27)*

**Decision.** New thin page `/clients/[id]/market` (tabs Direct | Adjacent | Signals;
masonry, add form, multi-select → Group as Signal, signal cards) is the primary SEE +
DISTILL surface; client nav becomes KB | Market. The canvas gallery drawer inherits the
system boards automatically (they are moodboard rows) and is refactored to render the
same tile component (its `<img>`-only path would show video refs broken). The clipper
extension gains a page-level "Add this page as reference" menu item (today it fires only
on `info.srcUrl` of images) plus a note field. Signals are page-only in V1 — no in-canvas
signal browsing until V1.x reshapes that surface around AI ideation.

**Why the page survives cost-cutting.** Comparing several reels to decide they are one
pattern is the entire V1 experiment (§16); a ~400px side sheet fighting that activity
would make "designers don't distill" indistinguishable from "the surface fought them."
The page is a day's shell — every heavy piece is shared with the drawer.

**Rejected.** Drawer-only V1 (cramped distilling, MR must enter via a canvas);
generation-injection surfaces (`compilePrompt` untouched — the 2026-08-17 Mode A returns
at V1.2/V1.3 with a designer in the loop).

### D190 — Thumbnails resolve through a four-layer chain; tokenless Instagram oEmbed has no thumbnail *(recorded 2026-08-27; corrects the oEmbed assumption in 2026-08-27-market-signals-v1-design.md §2)*

**Decision.** `resolveThumbnailSource` tries, in order, stopping at the first hit:

1. **Derived from the URL** — YouTube (`img.youtube.com/vi/<id>/hqdefault.jpg`). Zero
   network calls; cannot break.
2. **oEmbed** — the official API. Returns `thumbnail_url` only on the TOKEN tier.
3. **`og:image`** — Open Graph on the page itself. One fetch, works across the open web.
4. **`display_url`** — scraped from Instagram's `/embed` page JSON. Last resort.

`kind: "link"` now resolves through step 3, so an article, a brand site or any other
pasted page gets a preview instead of a bare tile. Direct media files (`video`) skip the
chain — there is no HTML to read.

**Why the order.** Cost and durability move together: step 1 makes no request and cannot
break; step 2 is a published contract; step 3 is a published *standard*, so it covers
sources we never special-cased; step 4 parses Meta's private JSON and will break on
their schedule. Ordering this way means the fragile path runs only for the few cases
nothing else covers, and when it does break the failure is one degraded tile.

**The finding that forced this.** The design spec assumed IG/TikTok thumbnails come from
oEmbed's `thumbnail_url`. Verified against the live endpoint 2026-08-27, tokenless
Instagram oEmbed returns ONLY `{version, provider_name, provider_url, type, width, html}`
— no `thumbnail_url` — and requesting the field explicitly (`fields=thumbnail_url`)
answers `(#200) Provide valid app ID`. Every Instagram reference MR captured would
therefore have rendered as a link tile, contradicting PRD §10's "primarily visual".

**Why og:image outranks display_url even though both work.** On a live reel they resolve
to the *same* asset (identical fbcdn image id, verified). But `og:image` is a standard
that generalises to every other source, while `display_url` is one platform's internals.
The Instagram post page does publish `og:image`; the `/embed` page does not, and vice
versa for `display_url` — so keeping step 4 buys the case where the post page is gated
but the embed endpoint still answers.

**Rejected.** Registering a Meta app for token-tier oEmbed (adds an app + token to
operate, for a field three other layers already provide); dropping `display_url` once
og:image landed (it is the only route when the post page is gated); using the bare
`instagram.com/p/<id>/embed` iframe for playback (renders a "View this post on
Instagram" card, not a player — reels play only through the official blockquote +
`embed.js` widget, hence `instagram-embed.tsx`).

**Known limits.** Pinterest publishes neither `og:image` nor `display_url` server-side
(JS-rendered), so a pin page still yields no thumbnail — right-clicking the image itself
does. Deleted or private posts resolve to nothing by design; both the post and embed
URLs return an identical generic shell, which is how the backfill detects them.

### D191 — Client knowledge surfaces are reached from a Settings menu, not a section nav *(recorded 2026-08-27; refines D189)*

**Decision.** The client detail page's existing **Settings** button becomes a popover
listing the client's two knowledge surfaces — **Brand KB** (positioning, products,
audience) and **Market** (Direct, Adjacent and Signals) — each a labelled row with a
one-line hint. The `ClientSectionNav` tab strip introduced for D189 is deleted from both
`/clients/[id]/kb` and `/clients/[id]/market`; each page instead carries the standard
breadcrumb (Clients → client → section) and an `h1` naming the section, matching the KB
page's existing shell.

**Why.** D189 said "client nav becomes KB | Market" and the strip was the literal reading
of it. In use the strip read as tabs, and tabs promise in-place switching that a route
change does not deliver — each click is a full navigation to a differently-shaped page.
The Settings button already existed on the client page and already pointed at `/kb`, so
the menu adds a destination to an affordance users had rather than adding a second
navigation idiom beside it. Breadcrumbs, already on the KB page, carry the "where am I"
job the strip was doing, so removing it costs no orientation.

**What is unchanged from D189.** The Market page is still the primary SEE + DISTILL
surface with the same tabs *inside* it (Direct | Adjacent | Signals — those are genuine
in-place tabs over one page's data, which is what the pattern is for). Only the
cross-page navigation changed.

**Rejected.** Keeping the strip (two navigation idioms — strip plus breadcrumb — for one
hierarchy); promoting Market to a top-level nav item (it is client-scoped knowledge, so
it belongs behind the client, next to the KB); a dropdown on the breadcrumb's section
crumb (discoverable only after you have already arrived at a section).

### D201 — Entering a canvas always takes the edit lock; D161's review-mode exemption is DEFERRED *(recorded 2026-08-31; defers D161, refines D33)*

> Numbered D201 to clear D184–D200, which are claimed on `feat/gemini-omni-provider` and land
> in this same section on merge.

**Decision.** `useCanvasLock` acquires unconditionally again — the `{ acquire }` option, the
`reviewMode` prop on `<Canvas>`, and the `reviewMode={…}` pass-through in the canvas page are all
removed. `?review=1` keeps its other job: it still opens the review drawer via
`ReviewDrawerProvider initialOpen`, and `?node=` still flies to a node. What D161 bought that
STAYS: approval does not require `canEdit` (D160), so a senior can still sign off from a read-only
session — which is now the ordinary way a second person reviews a canvas someone else holds.

**Why deferred rather than kept.** Two entry paths into the same canvas obeyed different locking
rules, and which one you were in was invisible once you had arrived. The flow proved hard to reason
about in QA — whether you held the lock depended on the URL you came through, not on anything
on screen — so the single rule (arriving takes the lock, exactly as before D161) is back until
the review-entry experience is designed as a whole rather than as a lock exemption.

**Rejected.** Keeping the `acquire` option and always passing `true`: an option with no call site
is a claim that the behaviour is configurable, and the next reader would have to discover by
grep that nothing configures it. Deleting it and recording the reason here is how it comes back
intact when review-entry is picked up again.

### D202 — A restore emits a `node_versions` event, so the active version's status is live *(recorded 2026-08-31; refines D159/D179)*

**Decision.** `setActiveVersion` bumps `updated_at` (migration 0034) on the version it makes
active, and the on-canvas `ApprovalBadge` gets a canvas-wide subscription
(`useCanvasApprovalSync`) alongside D179's focus-view one. That subscription refetches
`/api/canvases/:cid/approval-statuses` — `listCanvasApprovalStatuses`, a filter over the SAME
`review_queue_items` view the drawer, the inbox and the counts already read (D159), unfiltered by
status or role and returning a `nodeId -> status` map.

**Why.** D29 reads the badge off the ACTIVE version, but the active-version POINTER lives on
`nodes` while every live surface subscribes to `node_versions`. So restoring a version changed
which status is current and emitted nothing: the senior's queue, the maker's inbox and every other
client's badge all stayed stale until a reload (TC-106/TC-107). Separately the badge had no live
path at all — `data.approvalStatus` was written only by server hydration and by the local focus
view's own `onPatch`, so a junior watching the canvas never saw a senior's decision land
(TC-070/TC-085).

**Why a column rather than a second channel.** Subscribing to `nodes` would mean a second
org-wide channel and a second filter column to maintain, to carry an event the existing channel
can carry. One writable column on the row that already fans out to every subscriber reuses the
whole D159/D179 path — badge, counts and inbox all refresh through it with no new plumbing.

**Rejected.** A self-assigning no-op UPDATE (`set node_id = node_id`) to emit the WAL record with
no migration: it works, but it reads as a redundant write and the first person to tidy it away
silently re-breaks every live surface. Also rejected: patching the badge from the realtime payload
— consumers still re-derive from the server (D159), and the ping stays a filter, not data.

**Rejected — a per-node refetch for the badge.** The first cut fetched `/api/nodes/:id/versions`
for each pinged node. It worked, but it scaled with how busy the ORG is (the channel pings on
every generation anywhere) and, worse, it made the badge a SECOND derivation of "current approval
status" sitting next to the drawer's — free to disagree with the row pointing at it, which is
precisely what TC-085 exists to catch. One canvas-scoped read of the existing view costs one
request per burst regardless of node count, and cannot drift.

**Rejected — driving the badge from the navbar inbox's data.** Tempting, since that fetch is
already happening on the same channel and `InboxItem` already carries `nodeId` + `approvalStatus`.
But the inbox is role-filtered and paged (`inboxFilterFor`): a designer's feed omits everyone
else's work, a senior's omits approvals made by other seniors, and either omits anything past the
loaded window. Badges driven from it would be right for the maker and quietly wrong for everyone
else — the same view, queried by canvas instead, costs one more endpoint and is complete.

### D203 — `?review=` and `?node=` are arrival instructions: obeyed once, then spent from the URL *(recorded 2026-08-31; refines D161/D163/D165, corrects part of D201)*

**Decision.** Neither param describes the canvas; each tells the arriving screen to do one thing
— open the list, open that asset — so the surface that obeys it clears it when it closes, with
`window.history.replaceState` (`urlWithoutParams` in `src/lib/review/focus-pointer.ts`). The
focus view closing spends `node`; the drawer closing spends `review`. `ReviewDrawer` reads the
R9.3 pointer with `useSearchParams()` and latches the pointer's VALUE (`isUnhandledPointer`),
instead of receiving `focusNodeId` as a prop threaded page → `<Canvas>` → drawer and latching
"have we run yet"; an empty pointer is what releases the latch. Honouring a pointer also calls
`openDrawer()`, which is what makes a same-canvas arrival open the list. The `focusNodeId` prop on
`<Canvas>` and the `node` read in the canvas page are removed. `review` stays server-read — it
seeds mount-time state (`ReviewDrawerProvider initialOpen`) and nothing re-reads it after.

**Why.** Following a second inbox link to the canvas you are ALREADY on is a soft navigation:
`CanvasStoreProvider` is keyed on canvas id, so nothing under it remounts. Every part of the old
design was mount-scoped and all of it failed there — the boolean latch swallowed every pointer
after the first, so the asset never opened, and neither param was ever cleared, so the URL kept
describing a sheet and a drawer that were no longer on screen AND re-clicking that same inbox row
produced a byte-identical href the router drops. Cross-canvas links only looked healthy because
the remount reset everything.

**Why the URL releases the latch.** Nulling the ref at the moment of clearing leaves a window
where a live pointer meets an empty latch, and canvas `nodes` churn on every autosave — the
pointer effect would re-run and re-open the sheet the reviewer just closed. Deriving the release
from "no pointer in the URL" makes that state unrepresentable.

**Rejected.** `router.replace` for the clear: this page is `force-dynamic`, so a router write
refetches the whole canvas to change nothing on screen. The native History API is documented to
sync with `usePathname`/`useSearchParams`, which is the only integration needed here.

**Rejected — keeping the prop and comparing it to the URL.** Two sources for one value, where the
prop is the one that goes stale. The canvas page's original note (read search params server-side
to avoid a Suspense boundary) does not apply: the page is `force-dynamic`, so it is never
prerendered and `next build` reports it as ƒ with no bail-out.

### D204 — Signals reach the canvas as browsable groups and as script-parse flavour, not as a node type *(recorded 2026-08-31; refines D189)*

> Numbered D204 to follow D201–D203 and clear D184–D200, claimed on `feat/gemini-omni-provider`.

**Decision.** Two surfaces deliver the V1.x step D189 deferred. (1) The gallery drawer
gains a **Signals tab**: a drill-in list of the client's signals (name, tags, thumbnail
strip); inside one, the description leads and the references render in the shared grid,
draggable onto the canvas as ordinary File nodes (D92 path unchanged). (2) The **Script
node** gains a signal picker beside its KB slice toggles: multi-select signal chips plus
a per-parse mode toggle — `tint` (default: voiceover stays faithful, only the visual
side of shots adapts) or `rewrite` (the whole script may adapt). `signalIds` +
`signalMode` persist on node data like `kbSlices`; the parse route loads the
client-scoped signals, silently dropping unknown ids, and injects a brief per signal —
name, tags, description, and the non-empty per-reference notes (D186's "MR's voice") —
into `compileScript` between the KB context and the source, with the mode instruction
versioned in `src/prompts/script-parse.ts`. `inputsUsed` records the post-filter ids and
mode. Because shots are extracted inside that same call, every shot carries the flavour
with zero downstream changes.

**Why.** The KB-slices rail already solved "designer picks which ambient context
flavours this parse, resolved server-side" — signals ride it instead of introducing a
second context mechanism. Injection at the parse (not at `compilePrompt`) flavours all
shots in one place; injection with a designer choosing signals and mode honours D189's
requirement that Mode A only return with a designer in the loop.

**Rejected.** A Signal canvas node type wired by edges (a 12th node type, a
`VALID_CONNECTIONS` change, and the Script node's first upstream read — all to express
what two node-data fields express); automatic injection into `compilePrompt`/image/video
paths (still the designer-out-of-the-loop Mode A that D184/D189 rejected); single-signal
limit and a fixed flavour depth (the designer chose multi-select and a per-parse
toggle); rolling reference notes out of the payload (they are the only captured evidence
voice).

**Originated →** `2026-08-31-signal-flavoured-scripts-design.md`.

### D205 — Omni targets the stable `gemini-omni-1.1-flash`, not `gemini-omni-flash-preview` *(recorded 2026-08-28; originated → 2026-08-28-gemini-omni-multishot-design.md)*

**Decision.** The registry entry is `gemini:gemini-omni-1.1-flash`. Resolution becomes a real
param (`360p`/`720p`/`1080p`/`4k`), `<LAST_FRAME>` is available, and the price tiers are
$0.03/$0.10/$0.15/$0.30 per second.

**Why.** The preview model is 720p-only at a flat $0.10/s with no end frame. A script fanning out
to six generations costs $4.80 at 720p/8s and $1.44 on 1.1's 360p draft tier — the difference
that decides whether iterating is affordable. 1.1 also maps onto the existing start/end/reference
role model without a special case, where the preview would need `endFrame: false`.

**Rejected.** The preview (matches our local ref docs, but ships onto an endpoint with open
regressions and no draft tier). Also rejected: registering both as two entries, Veo-style — twice
the surface and two cost rows to keep honest, for a model we would always pick 1.1 from.

**Consequence.** `ref/multishot-refs/gemini-omni-flash-system-prompt.md` is now partly wrong: its
§2 and §11 assert "720p only", "no end frame", "no extension" as hard rules. It needs a version
banner naming which model each section describes; the correction is tracked as §9d of the design
spec, not as a separate decision.

### D206 — The Omni provider calls REST directly; `@google/genai` does not type the video path *(recorded 2026-08-28; refines D205)*

**Decision.** `providers/gemini-omni.ts` uses raw `fetch` against
`POST /v1beta/interactions`, following the fetch-and-poll shape `kling.ts` established — not
`ai.interactions.create`.

**Why.** `@google/genai@2.9.0` exposes `ai.interactions` and types `Interaction.output_video`, but
its interactions `GenerationConfig` has **no `video_config` member** and `ResponseFormat` degrades
to `{[k: string]: any}`. Every field this integration actually sets — `task`, `resolution`,
`duration`, `aspect_ratio`, `delivery` — lands in an untyped hole, so the SDK buys casts and no
safety while adding a dependency on an SDK shape that is behind the API.

**Rejected.** The SDK with `as` casts at each hole (the casts are the cost, and they hide schema
drift instead of surfacing it).

**Consequence.** `output_video` is an SDK-only convenience; over REST the video is read out of
`steps[]` — the `model_output` step's `video`-typed content entry.

### D207 — The image-role declaration header is always explicit and always generated *(recorded 2026-08-28)*

**Decision.** Omni prompts always carry the explicit form —
`[# Sources <FIRST_FRAME>@Image1] [# References <IMAGE_REF_0>@Image2] … Use Image1 as the starting
frame.` — built by `planOmniInput()` from `assignImageRoles()` output. Simple inline tags are
never used, even when roles look unambiguous. Input order is fixed at
`[firstFrame?, lastFrame?, ...references]`, text part last.

**Why.** The header carries **two different index bases in one line**: `@ImageN` is 1-based over
the whole upload array, `<IMAGE_REF_N>` is 0-based over the references sub-array only. Kling's
`@image_1` is 1-based over its own list, so this codebase now holds three bases at once. Getting
one wrong does not error — it silently points a mention at the wrong asset, which surfaces only as
a bad generation someone has already paid for.

**Rejected.** Simple tags when roles are unambiguous (two code paths, and "unambiguous" is a
judgement the failure mode punishes silently). Also rejected: letting the prompt-generating LLM
write the header — index arithmetic is exactly what it is worst at and what a unit test is best at.

### D208 — Three Omni "params" are prompt text, and `continuous_take` inverts Kling's `multi_shot` *(recorded 2026-08-28)*

**Decision.** `continuous_take`, `audio` and `negative_prompt` render as sentences appended to the
prompt, not as API fields. Omni has no negative-prompt field, no audio switch, and no shot-count
control. `continuous_take` defaults to **`false`**.

**Why the default inverts.** Kling's `multi_shot` defaults to `false` — you opt *into* cutting,
because cuts fight the single continuous moment a product clip wants. Omni multi-shots **by
default**; the equivalent control opts *out*. Same intent, opposite switch, and an operator who
reads them as the same toggle gets the opposite of what they asked for. Both param files say so.

**Why they stay params at all.** They are per-shot creative decisions that belong on the panel
next to duration and resolution, regardless of which channel carries them to the model —
the same reasoning D183 used to keep `negative_prompt` on Veo Lite after its field was rejected.

**Rejected.** Omitting them because no field exists (discards real controls). Also rejected: an
`advanced` param group — the Advanced accordion was deleted from the focus view in `7e1c643`, so
an `advanced` control renders nowhere, the trap `aspect_ratio` already fell into on Kling O1.

### D209 — Script parsing is one parse and two planners, not two parses *(recorded 2026-08-28; **SUPERSEDED same day by D214** — never implemented)*

> **Superseded.** Planning moved off the script entirely. Grouping now happens at fan-out, greedily
> and consecutively, capped at 10s, and is corrected by hand on the canvas — see D214. Retained
> because the reasoning against *two parse prompts* still holds and should not be re-litigated: a
> second parse would cost a call per toggle and discard manual edits to the parsed script.

**Decision.** The parse stays canonical and unchanged. `ScriptNodeData.planMode` selects a
*planner* that runs over the already-parsed `shots[]`: `per-shot` is an identity planner (one
block per shot, **no LLM call**), `multi-shot` is a separate versioned prompt (`shot-plan.ts`)
that packs shots into ≤10s timecode blocks. Fork creates one Shot node per block.

**Why.** A second parse prompt would make the toggle cost an LLM call and **discard every manual
edit to the parsed script** — the parse is the operator's working document, not a cache. Planning
over `shots[]` instead takes a small input, is cheap, and is freely re-runnable in both directions.

**Rejected.** Two parse prompts (destroys edits, costs a call per flip). Also rejected: leaving
planning entirely to the model's own `multi_shot` param — a Shot node would always be one script
shot, so several script beats could never reach one Omni generation, which is the whole reason to
integrate a multi-shot model.

### D210 — A returned shot plan is validated, never trusted *(recorded 2026-08-28; **SUPERSEDED same day by D214** — never implemented)*

**Decision.** `validateShotPlan` (pure, tested) checks every plan: block duration within the
model's range, beats contiguous from 0 with no gaps or overlaps, final `to` equal to the block
duration, every source shot index used exactly once and in order. A plan failing any check is
rejected and a deterministic seam-packer runs instead. The UI states that the planner was
overridden.

**Why.** Omni's timecodes are a *request*, not a configuration — there is no shot-count field and
no per-shot duration. A ladder whose times do not sum to `duration` produces a truncated ending at
full price, and the ceiling is a hard 10s. The creative judgement (where the seams are) is worth an
LLM; the arithmetic is not, and is exactly what a guardrail catches for free.

**Amended before implementation (2026-08-28).** The first version of this decision listed four
per-block checks and *would have accepted a plan that silently dropped four seconds of script* —
the design spec's own worked example failed it. Give a block three shots totalling 13s and write a
9s ladder over them: beats are contiguous, they sum to the block duration, every index is used
once, and 4s of the reel is simply never generated. **Conservation must be asserted across the
whole plan, not inside each block**, so two invariants were added ahead of the rest:

1. Σ block durations = Σ shot durations.
2. Each shot's allocated time = its parsed duration.

The one exception: a shot longer than the ceiling may span blocks, at a beat boundary, with
invariant 2 still holding over its combined allocation.

**Consequence.** Fewer generations is not the goal; conserving the script is. A 22s reel of
4+5+4+5+4 shots is three blocks (9s, 9s, 4s), not two.

**Rejected.** Trusting the planner (silent truncation). Also rejected: a purely deterministic
packer (durations parse out of free-text strings, and packing by arithmetic splits VO sentences
and continuous camera moves — the user asked specifically for smart grouping).

### D213 — References merge cast-first; frames are block-level tags, not params *(recorded 2026-08-28; **first half SUPERSEDED same day by D215** — never implemented)*

> **Half superseded.** The cast-first merge order is moot: there is no cast, so every reference is a
> connected File node in canvas order (D215). **The frame half stands** — Omni has no frame param,
> `<FIRST_FRAME>` / `<LAST_FRAME>` are tags, a frame is per-generation rather than per-beat, an end
> frame on a cut ladder warns rather than blocks, and continuity chains forward through
> `derive-end-frame.ts`.

**Decision.** A reference reaches a generation from either the script cast or an image node
connected directly to the video-prompt / video-gen node. Both land in the same `UpstreamImage[]`
list, and the order is fixed: **cast members in cast order, then direct connections in canvas
order.** A direct reference has no cast entry and so no `kind`; it defaults to *subject* phrasing,
with a kind selector on its role row for the style-anchor case.

Separately: Omni has **no frame parameter**. `<FIRST_FRAME>` / `<LAST_FRAME>` are tags in the
generated header (D207). A frame is **block-level, never beat-level**, and assigning an end frame
to a block with more than one beat **warns** rather than blocks.

**Why cast-first.** `<IMAGE_REF_N>` is positional. With no rule, connecting one one-off image
renumbers every cast member and silently re-points every mention already written against them.
Cast-first means appending a direct reference only ever adds an index at the end — the mutation
that cannot break existing prompts.

**Why an end frame warns on a cut ladder.** Asking the model to land an exact final frame *after*
it has invented cuts is close to incoherent, and the model will honour one or the other. It warns
rather than blocks because a deliberate operator on a single-beat block still wants it.

**Continuity needs no new machinery.** `derive-end-frame.ts` already extracts a generated video's
last frame into an image node; block N's derived end frame becomes block N+1's `<FIRST_FRAME>`.
That is real state transfer — it carries grade, light direction and grain that no repeated
adjective will. Only the storyboard surfacing is new.

**Rejected.** Ordering direct connections before the cast (breaks every existing mention on
connect). Also rejected: a separate reference channel for direct connections — it would duplicate
`assignImageRoles`, the role chips and the reference cap for no gain, since the two sources differ
in provenance, not in kind.

### D211 — The cast lives on Script data, is copied at fork, and reaches generation as tagged upstream images *(recorded 2026-08-28; **SUPERSEDED same day by D215** — never implemented)*

> **Superseded.** There is no cast. A reference is a File node connected downstream with the `+`
> that `AddConnection` already provides, and the File node's title is the reference's name — see
> D215.

**Decision.** `ScriptNodeData.cast: CastMember[]` — `{ id, name, kind, description?, imageUrl? }`,
ordered. `script-parse` (now version 2) proposes names and kinds only; images are operator-uploaded
and a re-parse **merges by name, preserving them**. Fork copies the cast into `ShotNodeData`
alongside the script. Cast images then enter the video-gen node's **existing upstream image list**,
each tagged `castId` / `castName`.

**Why copied rather than resolved.** `resolveShotComposeInputs` deliberately never walks the
Script→Shot edge (D21 seed-and-fork), so a cast living only on the Script node would never reach a
generation. Copying is the pattern already in force for the script itself.

**Why injected into the image list.** `assignImageRoles`, the role chips, `buildConstraintState`,
the reference cap and the shot spine then all work untouched — a cast member is just an image input
that knows its own name, with Start/End/Ref chips like any other, labelled "Priya" instead of
"image-gen".

**Why `kind` exists.** Omni assigns a reference's role *by the sentence its tag sits in* — the
vendor's own example splits style and subject across two tags in one prompt. `kind` is what lets
the renderer write `in the style of <IMAGE_REF_0>` versus `the woman <IMAGE_REF_1>`. Without it
the tag syntax's most useful property is unreachable.

**Rejected.** Binding cast entries to canvas File/Image-Gen nodes for live propagation (a second,
live channel beside D21's copied one, plus characters cluttering the canvas). Also rejected: no
cast concept at all — nothing would tie "Priya" in shot 1 to "Priya" in shot 4, so every
`<IMAGE_REF_N>` index would be hand-picked per generation.

**Accepted cost.** Editing a cast image at script level after forking does not propagate to
already-forked Shots — the same trade the script text already makes.

### D212 — Mentions are rendered per provider; the prompt LLM never writes an index *(recorded 2026-08-28; refines D207)*

**Decision.** `videoPromptGenerateOmniPrompt` emits the existing `@[Label](id)` mention tokens and
never a raw `<IMAGE_REF_N>`. One provider-aware renderer in `resolve-mention-tokens.ts` resolves
them: `veo`/`sora` → `the first image` (existing `ordinalToEnglish`), `kling` → `@image_1`
(1-based), `gemini-omni` → `<IMAGE_REF_0>` (0-based) plus the D207 header and closing guiding
instruction. Indices are computed **per generation**, over only the references actually sent.

**Why.** Three providers with three conventions, two of them off by one from each other. Put in
one function they cannot drift; spread across three prompt files they certainly will. It also
keeps the generator writing prose, which it is good at, instead of arithmetic, which it is not.

**Rejected.** Per-provider prompt text teaching each convention to the LLM. Also rejected:
indexing over the whole script cast rather than the sent references — the reference cap and the
operator's role assignment decide what ships, so a whole-cast index would point past the end.

*(D212 stands. With the cast gone, "the sent references" are the connected File nodes in canvas
order rather than cast members — the indexing rule is unchanged.)*

### D214 — Multishot is a per-shot flag; fan-out groups greedily to 10s; turning it off splits *(recorded 2026-08-28; supersedes D209, D210; originated → 2026-08-28-gemini-omni-multishot-design.md)*

**Decision.** `ShotNodeData.multishot: boolean`. `fanOutShots` gains a grouping pass that walks the
parsed shots in order and packs consecutive ones until the next would exceed **10s**, producing a
hybrid canvas — grouped nodes `multishot: true`, lone nodes `false`. Turning the toggle **off** on a
grouped node **splits it into N Shot nodes**. There is no merge action. `script-parse` bumps to
version 2 to emit `duration_seconds` per shot.

**Why grouping moved to fan-out.** A multishot shot needs no new type: `visual_script.shots` is
already an array, so a grouped node is one holding more than one entry. That collapses the plan
object, the planner prompt, the validation layer and the block/beat types the superseded design
needed — into one boolean and a loop.

**Why greedy and consecutive, not seam-aware.** Finding narrative seams was the planner's job and
its failure modes were invisible: a plan could be internally consistent and still lose footage.
Greedy packing is legible — the operator sees the groups as nodes and fixes them with a toggle, in
the place where the work already is. The cap is enforced twice: at fan-out, and again before the
request.

**Why `duration_seconds` rather than parsing the existing string.** `duration` is free text copied
out of the script ("22-26 seconds", "3 sec", "0-3s"). Grouping needs arithmetic, and deriving it at
fan-out would fail silently on the formats it did not anticipate. The model already reads the
duration; it now also returns an integer. Missing or unparseable falls back to 4s, shown as assumed.

**Why no merge.** Split is the operation that was asked for. A merge has real unanswered questions —
which half's edits win, what happens to downstream nodes wired to each — and re-running fan-out
already regroups. Easy to add once the need is real.

**Rejected.** A fan-out dialog for bracketing groups before nodes exist (decides grouping before you
can see it). Also rejected: 1:1 fan-out with a manual merge (the common case is grouped, so it
front-loads work onto every script).

**Two corrections from a real parse (2026-08-29), before implementation.** Running a live client
script through the existing parse exposed both:

1. **`duration_seconds` is a LENGTH, not a timecode.** Real scripts write cumulative ranges —
   `0–3 sec`, `3–8 sec`, `8–14 sec`. A parse returning `3, 8, 14` there looks entirely plausible and
   makes every group wrong. The prompt must state "the shot's own length, not the end of its range;
   for `8–14 sec` return `6`."
2. **The 3s floor strands trailing remainders.** Greedy packing of lengths 3, 5, 6, 4, 2 gives
   blocks of 8s, 10s and **2s** — and the 2s block is below Omni's minimum and cannot merge backward
   into a block already at the cap. Grouping therefore runs a **trailing rebalance**: while the
   final block is under the floor and the previous block holds more than one shot, move the previous
   block's last shot forward. That yields 8s / 6s / 6s here. Only when no rebalance is possible does
   the duration clamp up to 3s, flagged — clamping invents video the script did not ask for, so it
   is the last resort rather than the first.

The original decision named only the ceiling. Both corrections are in the design spec's §3, and the
CHUPPS lengths are a required test fixture.

### D215 — A reference is a File node; there is no cast *(recorded 2026-08-28; supersedes D211 and the merge-order half of D213)*

**Decision.** References are ordinary File nodes connected to the **motion-prompt or video-gen**
node with the `+` that `AddConnection` already renders on those focus views. The File node's title
is the reference's name in the mention editor. No cast array, no script-level inputs, no new
storage, no new UI.

**Why.** Every piece the cast was going to provide already exists: File nodes hold images, the
mention editor already lists connected file / draw / image-gen nodes with thumbnails and labels,
`assignImageRoles` already assigns roles, and `AddConnection` already creates the edge. The cast
would have added a parallel store for data the canvas already models, plus a copy-at-fork rule and
a merge-by-name rule on re-parse.

**Why they attach downstream, not to the Shot.** The video-gen route walks two levels — its own
upstream plus the motion-prompt's. A File on the Shot node is three levels away and would never be
found. One motion-prompt exists per shot, so attaching there is shot-level in every way that
matters, and it needs no traversal change.

**Rejected.** Naming connected nodes inline on the Shot panel (the File node's title already is the
name). Also rejected: extending the traversal a level so refs could hang off the Shot — a change to
resolution semantics for every node type, to save one edge.

### D216 — Downstream nodes read the upstream multishot flag; video-gen filters the model list *(recorded 2026-08-28)*

**Decision.** The motion-prompt node reads the upstream Shot's `multishot` and writes either a
timecode ladder (multishot) or today's single-moment prompt plus *"In a single unbroken scene. No
scene cuts."* (single). The video-gen node reads the same flag: multishot restricts the picker to
**Gemini Omni** with the reason stated inline, and `duration` defaults to the sum of the node's
`duration_seconds`, clamped 3–10 and **editable**.

**Consequence — there is no `continuous_take` param.** The Shot's toggle already carries that
decision. Two controls for one thing is precisely the pair that drifts apart, and the superseded
draft had both.

**Why the picker filters rather than warns.** Pointing a timecode ladder at Veo returns one
continuous take with the ladder silently ignored — indistinguishable from a bug, after paying for
it. A model that cannot honour the prompt should not be selectable for it.

**Why duration is derived but editable.** The ladder in the prompt and `duration` on the request are
the pair whose drift truncates footage at full price, so they agree by default. Locking it would
prevent shortening a clip for a cheap test, which is a real thing to want.

**Also decided:** a multishot Shot connects **straight to the motion-prompt node** — no image-gen
stage. There is no start frame to generate; the generation is `text_to_video` from the shot's
description plus any connected File references. The image-gen path stays available and unchanged for
shots that want a still to animate.

### D217 — Omni's real request shape, established by live probing *(recorded 2026-08-28; refines D206; corrects the superseded draft)*

**Decision.** `generation_config.video_config` carries **`task` and nothing else**. `resolution`,
`aspect_ratio`, `delivery` and `duration` all live in `response_format`, and **`duration` is a
string** (`"8s"`). **`store: true` is required** whenever `delivery` is `"uri"`. `output_video` does
not exist on the REST response — the video is read from `steps[]` → the `model_output` step's
`video` content entry. `response_format.type` is the constant `"video"`, never a param and never
surfaced in the UI.

**Why this is recorded as a decision and not just a note.** The published Google documentation says
the opposite on four of these points, and the superseded draft encoded the documentation. Anyone
reading the docs later will "fix" the code back to a shape that 400s. Full evidence, including the
zero-cost sentinel-key technique that established it, is in
`docs/superpowers/specs/2026-08-28-gemini-omni-api-findings.md`.

**Consequence.** `store: true` is forced rather than chosen, which means the interaction is stored
and `previous_interaction_id` editing is available whenever the edit chain is wanted — no
request-shape change needed to enable it later. The superseded draft had claimed `store: false`
forfeited that.

### D218 — Kling's `multi_shot` is hidden, not removed *(recorded 2026-08-28)*

**Decision.** `multiShotParam` gets `visible: false` in both `kling30Params` and `klingO1Params`.
Gemini Omni becomes the only multi-shot model surfaced in the UI.

**Why hidden rather than deleted.** `visible: false` means "sent with `defaultValue`, never shown"
— so the request shape is byte-identical, every persisted node keeps resolving, and Kling 3.0's
end-frame rule that pins `multi_shot` stays valid and untouched. Deleting the param would make the
route stop resolving a name that saved nodes still carry, and would require unwinding that rule.

**Rejected.** Removing it from both param lists (larger blast radius for no user-visible gain).
Also rejected: removing it from O1 only, which would leave two models claiming multi-shot.

**Watch-item.** These are dead controls in the spec. If Kling multi-shot is never revisited, delete
them in a later pass rather than leaving `visible: false` indefinitely.

**Watch-item (added 2026-08-29, on implementation).** The justification above — "Omni is the only
multi-shot model surfaced" — is not true until Plan 2 ships. Plan 1 registers the Omni provider but
adds no multishot control anywhere; the Shot node's toggle is Plan 2. **Between the two, multishot
is surfaced nowhere**: Kling's toggle is hidden and its replacement does not exist yet. If Plan 2
slips, either revert this decision or accept that gap knowingly.

**Consequence found on implementation.** `describeVersionParams` filters on `visible`, so hiding the
param also drops it from the version-history summary row for versions that really did run with
multi-shot on. That is the intended trade — the row answers "what distinguishes two versions", and a
control nobody can see distinguishes nothing — and provenance survives in the "Sent to model" panel,
which deliberately keeps invisible params. Two things follow that the decision above did not
anticipate: **hidden is not off** (the route reads a node's saved value and only falls back to the
default, so a node toggled on before this change keeps sending `multi_shot: true` with no control
left to clear it), and the toggle On/Off formatting test had to move to `describeAllVersionParams`,
now the only place a toggle renders.

### D219 — A timecoded block is a BEAT, not a shot; the parse splits it *(recorded 2026-08-29; **REVERTED same day** — implemented in 0c64425, reverted in 7a4dfcf)*

> **Reverted.** Built, then reverted at the operator's call: the v2 parse — one entry per timecoded
> block — is what they want to read. The finer split made the Visual script list long without
> changing the generation boundaries (see D220's revert note), and the per-beat detail is better
> written in the motion prompt than forced out of the parse. Recoverable from `0c64425` if the
> one-cut-per-second ladder the reference plans use is ever wanted.
>
> Retained because the *finding* stands and should not be rediscovered: the shipped instruction
> "split the shot list into individual shots" does make the model split at block level, because a
> script's shot list IS its blocks. Anyone who later wants 19 shots from the CHUPPS script needs a
> worked example in the prompt, not a stronger rule — the rule alone under-splits.

**Decision.** `script-parse` goes to **version 3**. A shot is one camera setup, and each carries
`beat_index` (0-based, which timecoded block it came from) and `beat_label` (that block's heading).
Shot lengths are integers ≥1 and may sum to MORE than the beat's scripted length.

**Why.** The shipped instruction said "split the shot list into individual shots" — but a script's
shot list IS its timecoded blocks, so the model split at block level and stopped. A real client
script (CHUPPS, 20s) parsed to 5 entries; it contains 18 camera setups. Grouping then packed blocks
rather than shots, and the motion prompt wrote one ladder beat for what should have been four.
Both reference decompositions of that script agree on 18–19 shots.

**Why lengths may overrun the beat.** Four shots in a 3s hook are 1s each — 4s generated for a 3s
slot. Both reference plans do this deliberately: generate slightly long, trim a shot carrying no
voiceover. Forcing the sum to match would push shots under the 1s floor.

**Back-compatibility.** A shot with no `beat_index` is treated as its own beat, so v2 parses group
exactly as before. Re-extract upgrades them; nothing migrates silently.

**Rejected.** Nesting `visual_script.beats[].shots[]` — structurally truer, but it changes the shape
every downstream consumer reads for the same result. Also rejected: splitting blocks at fan-out with
a second LLM pass, which reintroduces the planner D209 removed and would mean the shot list you see
after parsing is not the one you generate from.

### D220 — Grouping packs whole beats, and only splits a beat that alone exceeds the cap *(recorded 2026-08-29; **REVERTED same day** with D219 — implemented in 0c64425, reverted in 7a4dfcf)*

> **Reverted with D219**, since nothing emits beats once the parse returns one entry per block —
> the beat-packing code became a path no input could reach. D214's shot-level packing stands
> unchanged.
>
> **The revert costs less than it looks.** On the CHUPPS script the two rules agree: 5 blocks at
> 3/5/6/4/2 sec pack to three generations of 8s, 6s and 6s under *shot* packing, which are the same
> boundaries whole-beat packing produced and the same ones the reference plan uses. They diverge
> only when a block's shots would straddle a boundary — which cannot happen while a block IS a
> shot. The reasoning below becomes live again the moment the parse splits blocks.

**Decision.** `groupShotsForFanOut` partitions by `beat_index`, then fills a group with as many
consecutive WHOLE beats as fit under the 10s ceiling. A beat is split only when it alone exceeds the
ceiling. The floor, trailing-rebalance and clamp rules from D214 still apply to the result.

**Why.** Every generation seam is an un-guaranteed transition — the one join the model never sees
both sides of. A beat boundary is a cut the script already asked for, so that is where a seam
belongs. Packing shot-by-shot across a seam puts an un-guaranteed transition in the middle of a beat
the script wrote as continuous.

**Consequence.** CHUPPS yields the reference plan's three generations exactly: Hook+Lives 8s,
Product 6s, Brand+Close 6s.

**Rejected.** Greedy over shots with beats as a tie-break (fills the cap tighter, at the cost of
cutting mid-beat). Also rejected: one generation per beat always — simple and always seam-clean, but
CHUPPS becomes five generations and a 2s close gets clamped, costing more cuts and more money than
the brief needs.

### D221 — The parsed shot list labels each shot's grouping *(recorded 2026-08-29)*

**Decision.** Each row in the Script focus view's Visual script list shows, beside its duration,
whether that shot will generate as part of a multishot group and which — `Multishot · Gen 1`, or
`Single`. Computed with the same `groupShotsForFanOut` the fan-out uses.

**Why the same function.** A label derived independently would drift from what fan-out actually
does, and the label's whole purpose is to let the operator see the plan before committing to it.

**Why read-only.** It reflects grouping rather than setting it. The control that changes grouping is
the Shot node's multishot toggle (D214), after fan-out. A second place to change it would be the
same two-controls-one-decision problem D216 removed `continuous_take` for.

### D222 — Multishot gets its own authoring surface and its own prompt *(recorded 2026-08-31; refines D216)*

**Decision.** The `multishot` flag drives three things it previously did not:
- **Controls.** A multishot shot authors a **LOOK contract** (one paragraph, shared) and a **camera
  per beat**, instead of the single global camera + motion-energy pair a single shot uses.
- **The motion prompt.** `videoPromptGeneratePromptFor` routes on `{ provider, multishot }`, and
  the Omni ladder prompt carries the vendor's documented guidance rather than a thin instruction.
- **The Shot Composer.** A multishot shot composes three alternative **cut sequences**, one beat per
  beat, from its own prompt and schema.

**Why the controls had to change.** One camera move and one motion energy describe a single
continuous take. On a node holding five cuts they describe nothing, while the thing that actually
governs whether those cuts read as one film — a LOOK contract repeated verbatim in every beat — had
no field at all. D216 gave multishot a different *prompt* and left its *authoring surface*
identical, which is why a multishot shot looked exactly like a single one apart from a filtered
model picker.

**Why the prompt routes on multishot, not provider.** A single shot on Omni is a continuous take.
Handing it the ladder prompt produces a one-line ladder ending "keep these timings exactly", which
forbids the very cutting a single-beat multishot node is asking for.

**Why the Composer needed a second prompt.** Four alternatives for one shot is the wrong unit for a
node whose beats have to cut together. Sequences also let a pick write every beat at once, which is
what the operator wants when the whole point is the rhythm between them.

**Rejected.** Per-beat *everything* (lens, lighting, speed) — the guidance is explicit that a start
frame already fixes lens and light, and per-beat camera plus a shared LOOK is where the leverage is.
Also rejected: keeping one prompt and branching inside it on a flag, which buries two genuinely
different jobs in one string and makes neither evaluable on its own.

### D223 — Merging Shots is a third action on the existing selection *(recorded 2026-08-31; revised 2026-09-02; completes D214)*

**Decision.** Selecting several Shot nodes and choosing **Merge** from the selection's context menu
combines them into one multishot node, behind a confirmation. Beats order by **script position**,
not selection order. Incoming edges union onto the result and are **deduped**; outgoing edges are
dropped. A merge is refused — with the reason on the row — when the selection spans two scripts or
exceeds the 10s ceiling. Never clamped.

**Revised from drag-and-drop.** The original decision was to drop one Shot onto another. Superseded:
the canvas already has drag-select with batched duplicate and delete, so merge belongs on that same
selection as a third verb rather than as a second, parallel interaction model. It also generalises
for free — dropping merges two nodes, a selection merges *n* — and it costs no new drag machinery,
no intersection testing, and no way to trigger a structural change by fumbling a drag.

**Why now.** D214 shipped split without merge because three questions had no answer. They do now:
*which side's edits win* — neither, both beat sets survive and sort by script order; *what happens
downstream* — the same asymmetry split already uses, since a motion prompt written for one shot
does not describe the merged sequence; *what stops an illegal merge* — the refusals below, stated
rather than silently applied.

**Why script order rather than selection order.** The ladder is a timeline. Selecting shot 3 before
shot 1 must still generate 1 then 3; ordering by the gesture would silently reverse the reel.

**Why refuse across scripts.** The merged node keeps ONE script envelope — objective, on-screen
text, voiceover, caption. Merging across scripts would silently drop the other's.

**Why dedupe incoming edges.** The pieces of an earlier split each carry a copy of the same lineage
and grounding edges. Carrying them naively gives the merged node *n* identical inputs.

**Why a confirmation.** Merging consumes nodes and disconnects what was wired downstream of them —
the same class of structural change that earned split its dialog.

**Consequence.** The merge action must record `removedNodeIds` and `removedEdgeIds`. Autosave builds
its delete set only from those, which is the bug the split shipped with: a node removed from `nodes`
alone reappears on the next load.

**Rejected.** Drag-and-drop onto a target node (a second interaction model for a canvas that already
batches by selection); clamping an over-cap merge to 10s (loses beats invisibly); merging in
selection order (reorders the reel).

### D224 — Multishot composes against SEQUENCE roles, a separate catalog *(recorded 2026-09-02; refines D28, D222)*

**Decision.** A multishot Shot picks from `SEQUENCE_ROLES` (`src/lib/nodes/sequence-roles.ts`), not
from `SHOT_ROLES`. The two catalogs are **disjoint** — no shared keys — and each getter falls back
to its own default, so a node toggled between single and multishot never resolves to the wrong one.
A `SequenceRole` carries three fields a `ShotRole` has no use for: **`beats`** (typical count),
**`arc`** (what changes from beat to beat), and **`cutRule`** (the continuity constraint governing
*that* pattern).

**Why a separate catalog.** A `ShotRole` names the job **one frame** does in a funnel — hook, hero,
texture, application. Once a shot is five cuts, the useful question is what changes *across* them,
and "product hero" answers nothing about that. Merging the two would give one type two meanings and
a set of fields half of every entry leaves empty.

**Why `cutRule` is per role.** Each pattern turns on a *different* constraint, and a single shared
paragraph would be wrong for most of them: a **transformation chain** holds one framing exactly,
which the 30-degree rule would forbid; a **vignette montage** wants no continuity between beats at
all; **coverage** is the pattern the 30-degree rule was written for. The composer prompt states that
the role's own rule outranks the general cutting rules where they conflict.

**Sources.** Rosenblum's five-shot method (coverage); the wide→medium→close progression (establish);
the act structure in `ref/multishot-refs/chupps-20s-omni-prompts.md` (cold-open, vignette,
brand-close); commercial convention of 4–8 isolated angles plus a hero (feature-run).

**Rejected.** One merged catalog filtered by `multishot` (two meanings on one type, half the fields
empty per entry); sequence role *plus* a per-beat shot role (a second control on the sheet and a
much larger prompt, for a distinction the arc already carries).

### D225 — VOICE is a verbatim contract beside LOOK *(recorded 2026-09-02; refines D222)*

**Decision.** A second free-text contract, `VideoControls.voice`, reproduced **verbatim** at the top
of every beat exactly as the LOOK is, rendered on its own line directly beneath it. Presets name
reproducible facts (who speaks, on or off screen, age, mic position, delivery, and what is absent
from the mix). Omitted entirely when unset — never invented.

**Why.** `ref/multishot-refs/chupps-20s-omni-prompts.md` states it directly: "`LOOK` and `VOICE` are
byte-identical in all four. Do not paraphrase them between generations — they are the only thing
making four separate renders cut together, in picture **and in sound**." A narrator that drifts
between generations is as visible a seam as a light direction that flips, and unlike a light
direction it cannot be corrected afterwards.

**Distinct from the `audio` param** on the Video Gen node, which picks a one-line clause shape
(dialogue / ambient / music). That shape cannot carry a narrator's identity. Both exist; the VOICE
contract governs, and the prompt is told never to contradict it.

**Every preset states the music rule**, because Omni lays a bed unless told not to — silence on the
point is not neutral.

**Consequence.** `LookContractField` became the shared `ContractField`; the two contracts differ
only in icon, copy and preset list, and a second near-identical component would have drifted.

### D226 — Multishot is a node type, not a flag — and so is its prompt *(recorded 2026-09-02; supersedes the flag half of D214 and D216; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** `ShotNodeData.multishot: boolean` is deleted. Multishot becomes two new node
types, siblings rather than branches: `multishot` (a budget of cuts — `totalSeconds`,
`cuts: MultishotCut[]`, no `shot_type`, no still to compose) and `multishot-prompt` (a genuine
sibling of `VideoPromptNodeData`, not a superset — no `controls`, no `targetProvider`, since Omni
is the only multishot model). `video-prompt` loses its multishot branch entirely:
`resolve-inputs.ts` drops `upstreamMultishot`, `compileVideoPrompt` drops its `multishot` param,
`videoPromptGeneratePromptFor` drops its multishot routing key. A `video-gen` node's stored
`modelId` is **coerced** to Omni at the moment it connects to a `multishot-prompt` — a check on
the source node's type, no traversal, no flag to read.

**Why.** A flag makes one component render two products: `shot-node.tsx` carried a description
textarea, a beat-chip strip, a Compose button that itself branched, and a toggle whose meaning
changed with beat count — four controls on one card, three conditional. Splitting into real types
makes each pair what it always was, two different products, and lets the connection graph
(`VALID_CONNECTIONS`) enforce the lane separation instead of a runtime check.

**Rejected.** Filtering the video-gen model picker to only Omni chips (D216's mechanism) —
*"filtering a picker is not enforcing a constraint"*: it hid every other chip but left the stored
`modelId` untouched, so a new node still defaulted to Veo and Generate billed a Veo run fed a
ladder Veo ignores. Also rejected: keeping one motion-prompt node and branching its whole body —
input column, output column, return type — on a flag.

### D227 — The mode switch lives on a generation bracket in the Script *(recorded 2026-09-02; supersedes D221; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** D221's per-row `· Multishot · Gen 1` label is replaced by a bracket enclosing every
row in one generation, headed by the generation's number, its packed total seconds, and **one**
switch. `describeShotGrouping` becomes `describeGenerations`, returning
`Generation { index, shotIndexes, seconds, multishot, key }`. `ScriptNodeData.groupModes` stores
only deviations from the default (a group of more than one row is multishot, a lone row is not),
keyed by `shotIndexes.join("-")`; a re-parse that shifts group boundaries orphans the old key and
that generation silently reverts to default, dropped rather than accumulated.

**Why.** A generation spans several rows, so a per-row control reaches rows the operator did not
touch — the bracket draws the switch's reach as a fact on screen. D221 let the operator see the
plan but forced a trip to the canvas and a different control to change it; this closes that gap.

**Rejected.** Carrying a stale `groupModes` override onto a differently shaped group after
re-parse — the grouping it described no longer exists, and applying its intent to the new rows
would be silently wrong rather than merely stale.

### D228 — Fan-out is incremental, matched on exact `shotIndexes` *(recorded 2026-09-02; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** `fanOutShots` now creates only what is missing. For each generation it looks for an
existing `shot` or `multishot` node whose `seededFrom.scriptNodeId` and `seededFrom.shotIndexes`
**exactly** match; if found, skip, otherwise create a node of the type the generation's `multishot`
selects. Matching is on the exact array, not overlap — a group whose boundaries moved under a
re-parse is a different generation and gets a new node, and the old one is left for the operator to
delete. New nodes are positioned below the lowest existing node seeded from this script. The toast
reports both counts (e.g. "2 shots added · 3 already on canvas"), including when nothing is added.

**Why.** Today's fan-out recreates every group on every press, duplicating the entire row of
nodes — a second press was destructive to any downstream work already wired to the first. Exact
matching keeps the decision to delete a node with downstream work attached in the operator's
hands, not fan-out's.

**Rejected.** Matching by overlap or best-effort proximity of `shotIndexes` (would silently reuse
a node whose content changed underneath it); deleting the orphaned old node automatically on a
shape change (destroys downstream work fan-out cannot see).

### D229 — Flipping the mode swaps the node type in place; there is no split and no merge *(recorded 2026-09-02; supersedes D223; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** Flipping a generation's switch, when it already has a node, **converts that node**:
same `id`, `position`, and all incoming edges kept; all outgoing edges dropped. A confirm dialog
appears only when outgoing edges exist — flipping a freshly fanned-out node is silent.
`shotDataToMultishot` / `multishotDataToShot` convert **losslessly** in both directions: shots ↔
cuts, `totalSeconds` computed or dropped, `visual_script.shots` removed or restored, `shot_type`
dropped or re-derived from the first cut. "Off" means one continuous take covering the whole
span — `renderShotForVideo` now joins **every** row's description into one `Action:` paragraph
instead of reading only `visual_script.shots[0]`.

**Why.** The node count is identical in both modes — a generation is one node either way — so a
flip only changes which of two things that node is; there is nothing left to split or merge.
Losslessness in both directions is what makes the flip the script-level undo: an accidental flip
and flip-back costs the operator nothing, a guarantee a structural split/merge pair could not make.

**Rejected.** Keeping split and merge as the only way to change mode (D214's split, D223's
merge) — ~250 lines of graph surgery and a confirm dialog to explain irreversibility, for a
decision that should be "which of two things does fan-out make here". `splitMultishotNode`,
`mergeShots`, `multishot-toggle.tsx` and the merge action in `node-context-menu.tsx` are deleted
with their tests.

### D230 — A Multishot node is a fixed budget divided into cuts *(recorded 2026-09-02; supersedes D222's controls and brief, with D231; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** `MultishotNodeData` carries `totalSeconds` and `cuts: MultishotCut[]`
(`{ id, text, seconds }`), with `sum(cuts.map(c => c.seconds)) === totalSeconds` enforced by every
mutation. No composer, no toggle, no shot switcher: cards are proportional to their seconds, text
is inline-editable with the design system's dotted-underline affordance, and handles sit *between*
cards so dragging one moves seconds between neighbours without changing the total. Delete
redistributes a cut's seconds to its neighbour; add takes from the largest cut; every cut stays
≥ 1s. Past 6 cuts, a soft warning (Kling's own Custom Multi-Shot cap), not a hard limit. No
`shot_type` — framing is decided per cut by the prompt writer.

**Why a fixed budget rather than independent sliders.** Omni's request `duration` is derived from
the ladder, and a ladder longer than the duration comes back truncated at full price. Under a
fixed budget that failure is structurally impossible instead of validated after the fact.

**Rejected.** Independent per-cut duration fields validated against the total after entry (the
truncation failure is only caught after a paid generation); a hard cap on cut count enforced in
code (the 6-cut ceiling is a quality signal, not a verified hard limit).

### D231 — The multishot prompt returns JSON — a model-written look block plus beats keyed by `cutId` — and the compiled prompt is rendered from it *(recorded 2026-09-02; supersedes D222's controls and brief, with D230; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** `multishotPromptGenerate()` asks for structured output —
`MultishotPlan { version: 1, look: string, beats: Array<{ cutId, text }> }` — rather than a prose
ladder. `look` is one paragraph of repeatable physical facts (light, time of day, lens, palette,
ground, grade) governing every beat, rendered as its own visually distinct card above the ladder,
never folded into beat one. The schema carries no `seconds` (joined from the cut on `cutId`, so
the writer cannot break the budget) and no `refs` (`refsCitedIn` scans each beat for
`<IMAGE_REF_N>`). `renderPlan(plan, cuts)` is the single function producing both the compiled
prompt and the breakup view, so the two cannot disagree. A returned plan is validated whole and
rejected entirely — never partially applied — on an unknown or missing `cutId`, or a missing/empty
`look`; beats out of cut order are reordered, not rejected. A per-beat re-run rewrites one beat
with the full plan as context; the look block has its own separate re-run touching only the look,
never the beats.

**Why.** Two representations a model produces independently will eventually diverge, and the one
the operator reads must be the one that gets billed. Deriving `seconds` and `refs` rather than
asking the model for them makes the budget and the reference list correct by construction.

**Rejected.** An operator-authored LOOK/VOICE contract with a preset catalog (D222's
`ContractField`, `LOOK_PRESETS`, `VOICE_PRESETS`) — the look itself is not deleted, it is now
model-written into the plan and shown in the breakup view; only the field, the preset catalog and
the verbatim-reproduction machinery are gone. Also rejected: asking the model to name `seconds` or
`refs` directly, either of which could disagree with the operator's budget or the text's actual
citations.

### D232 — Per-cut references are `@`-mentions, not a second picker *(recorded 2026-09-02; originated → 2026-09-02-multishot-node-types-design.md)*

**Decision.** A reference reaches a specific cut by being `@`-mentioned inside that cut's own
instruction text, using the `MentionInstructionEditor` / `resolve-mention-tokens.ts` /
`omniImageRefToken` machinery every other prompt node already uses; a blank instruction means the
writer chooses from the connected library itself. Every text box on the Multishot Prompt node —
the whole-sequence steer, each per-cut instruction, each output beat — is the same chip editor,
differing only in which dialect it stores per `prompt-token-dialect.ts`: `mentionDialect()`'s
`@[Label](id)` for input, `imageRefDialect(orderedIds)`'s `<IMAGE_REF_N>` for the model-written
beats.

**Why.** This is Kling's own `@input` model, and the mechanism was already built and shipped for
the single Video Prompt node. A dedicated per-cut pin row would be a second binding surface beside
a working one, and the operator would have to learn which one wins.

**Rejected.** A dedicated per-cut reference-picker UI (a second, competing way to bind the same
thing); letting output beats fall back to plain text when they mention a reference (breaks the "a
chip survives editing" property every other prompt node in the app already guarantees).

**A note on D224/D225.** Both are **parked, not superseded** by D226–D232 — nothing here replaces
what they decided. `sequence-roles.ts` (D224) stays in the tree with no consumers rather than being
deleted, and the VOICE contract's *concept* survives in D231's model-written look block even though
its authoring surface (`ContractField`, `VOICE_PRESETS`) is gone — only the surface is deleted, not
either decision. Both remain candidates to return once the flow they serve is settled.

### D233 — The multishot writer identifies a reference but never binds one; the operator attaches it by hand *(recorded 2026-09-03; refines D232)*

**Decision.** `REFERENCE_IDENTIFICATION_BLOCK` no longer asks the writer to emit `<IMAGE_REF_N>`
tokens. It still attaches the reference images, still asks the model to LOOK at them and identify
what each one shows, and still requires a short identifying phrase in the beat — colour, material,
product name: "the black CHUPPS V-Straps", "the tan leather sliders". What it forbids is the token
itself, and any other pointer into the attachment list ("the first image", `@Image1`). Binding a
picture to a beat is the operator's action, made by `@`-mentioning the reference in the beat after
reading the draft, through the same `MentionInstructionEditor` / `imageRefDialect` machinery D232
already specified. `refsCitedIn` is unchanged and still scans beats for the token shape — what it
finds is now the operator's citations rather than the model's guesses, which also makes the
"Not cited" marker in `ReferenceImageStrip` mean "you have not attached this yet" instead of "the
writer skipped this". `MULTISHOT_PROMPT_ID` bumped to `@4`.

**Why.** A token the model assigns itself fails silently. It raises no error, renders no warning,
and points at a specific photograph — so a misidentification is only discoverable in a clip already
paid for. The identifying phrase carries the same information in a form a human can check at a
glance and correct in the text. This keeps the part of auto-identification that was working (the
model reading the images and naming what it sees, which is what makes a beat specific) and drops
only the part that could be confidently wrong.

**Refines D232,** which said "a blank instruction means the writer chooses from the connected
library itself". That clause is withdrawn: a blank instruction now means no reference is bound to
that beat, and the beat names the product in prose until the operator attaches one. The rest of
D232 — `@`-mentions as the single binding surface, one chip editor per text box, the dialect split
between `mentionDialect()` for input and `imageRefDialect()` for beats — stands unchanged.

**Rejected.** Deleting the reference block outright (the model's reading of the images is what
makes a beat name a real product rather than "a shoe", and it is the operator's only hint as to
which attachment a beat meant); keeping auto-assignment behind a confidence threshold (the failure
mode is confident misidentification, so a threshold does not catch it); removing the "Not cited"
marker (under manual binding it becomes more useful, not less — it is now the operator's checklist
of unattached references).

### D234 — History is a rail item on `PromptFocusShell`, not a per-view pane *(recorded 2026-09-04; completes D180)*

**Decision.** The shell owns a `History` rail item and renders `PromptVersionHistory` itself, so
every shell-based prompt view (Video Prompt, Multishot Prompt) gets version history without
wiring it twice. The shell already holds `versions`, `activeVersionId`, `restoring` and
`onRestoreVersion` — the panel needs nothing per-prompt-type, which is what makes it the shell's
to render rather than each view's. The rail keys the shell owns are exported as
`RESERVED_RAIL_KEYS`; both views compute `isNodeSelected` from that list rather than their own
copy of it.

**Why.** D180 rebuilt `PromptVersionHistory` on the shared `VersionHistoryList` — the same shell
image-gen and video-gen use — and then nothing rendered it. The prompt nodes were left with only
the v1/v2 chips while every other versioned node type carried a full History pane, so a prompt
version's model, instruction, maker and decision thread were unreachable. The duplicated
`["prompt", "details", "request"]` literal is why this could go unnoticed in one view and not the
other, and is now one exported constant.

**Rejected.** Rendering the panel in each focus view (two copies of identical wiring, and the
next view added starts with none); leaving history to the version chips alone (they switch
versions but show no metadata, no decisions and no restore affordance).

**Still open.** The image Prompt node (`prompt-focus-view.tsx`) does not use `PromptFocusShell` —
it carries its own sheet layout — so it still has chips and no History pane. Bringing it onto the
shell, or giving it the same rail item, is untouched by this decision.

---

**D235–D239 are decided but not yet implemented** *(recorded 2026-09-09; originated →
2026-09-08-kling-multishot-design.md)*. They describe the multishot lane once Kling 3.0 Omni is a
second model. Until that ships, the code still matches D230–D232: one model, `OMNI_MAX_SECONDS` as
the ladder's ceiling, hard Omni coercion at Video Gen. Read the five together — separately they
describe a lane that does not exist either way.

### D235 — Multishot capability is a table, not a constant *(recorded 2026-09-09; refines D230)*

**Decision.** `OMNI_MIN_SECONDS` / `OMNI_MAX_SECONDS` stop being the cut ladder's ceiling. Each
multishot model declares its own entry in `MULTISHOT_MODELS` — total window, cut floor, cut cap,
per-beat and whole-prompt character ceilings — and `multishot-cuts.ts` takes a capability where it
currently imports constants. `SOFT_CUT_LIMIT` is deleted rather than left beside its hard twin.

**Why.** Kling 3.0 Omni allows 15s where Omni allows 10, caps cuts at 6 where Omni states no limit,
and caps a beat at 512 characters where Omni states nothing. One constant cannot be all of that.
The 6-cut cap in particular changes kind: today it is a soft quality hint, on Kling it is a
rejection.

**Rejected.** Keeping the 10s floor for both (buys Kling nothing); a 15s ceiling with a
generate-time rejection on Omni (moves the failure past the point the prompt was written and paid
for).

**Note.** `group-shots.ts` is deliberately *not* parameterised — fan-out packing runs when a script
is parsed, before any Multishot node exists and so before a model is chosen. It stays on Omni's 10s,
the safe floor: a group that fits Omni also fits Kling.

### D236 — The multishot model is chosen on the Multishot node and inherited down the lane *(recorded 2026-09-09; refines D232)*

**Decision.** `targetModel` on `MultishotNodeData`, set by a `Select` in the Multishot focus view's
header. Video Gen and the generate route both resolve it from the upstream Multishot node rather
than deciding for themselves. Absent = Gemini Omni, so nothing is migrated.

**Why.** The cut ladder needs its ceiling *while it is being built*, which is upstream of where a
model is otherwise picked. Choosing at Video Gen would mean building a ladder against one model's
limits and generating against another's.

**Refines D232,** whose hard Omni coercion on connect this replaces: a Kling ladder now opens its
Video Gen node already on Kling instead of opening on Omni and being coerced.

### D237 — Switching to a tighter model states the violation rather than clamping the ladder *(recorded 2026-09-09; refines D235)*

**Decision.** Switch a 14s Kling ladder to Omni and the cuts are left exactly as they are. The
header states the violation (`14s / 10s max`, destructive colour) and Video Gen's Generate is
disabled carrying that reason. The Multishot **Prompt** node's own Generate stays enabled.

**Why.** The same reason redistribution was rejected in `multishot-cuts.ts` — a control that
silently moves numbers the operator did not touch is a surprise, and this one decides what gets
billed. Only the Video Gen generate is blocked because that is the request the ladder is illegal
for; writing a plan for an out-of-window ladder costs a text generation, and blocking it would
strand the operator with no way to see what the sequence reads like while deciding how to fix the
timings.

**Rejected.** Refusing the switch (strands the operator with no way to explore what a model would
allow); silent clamping (see above).

### D238 — Kling renders as API shot triples, never the console syntax *(recorded 2026-09-09; refines D231)*

**Decision.** `renderPlan` emits `shot n, m, words;` for Kling — lowercase, comma-separated triple
of number/seconds/text, semicolon between shots — not the `Shot N (Xs):` form in
`kling-omni-system-prompt.md` and the CHUPPS reference.

**Why.** Those files are prompt-craft references written for the web console; the API parses shots
only from the comma/semicolon triple form given in the vendor reference. Following the console files
would have sent prose the API reads as a single shot — a wrong-but-accepted payload, which is the
failure mode that does not announce itself.

**Consequence.** The writer keeps returning plan JSON (D231 stands unchanged) and never formats
shots itself. Only the system prompt and the renderer differ per model.

### D239 — Video Gen offers no multishot model switch; the restriction text points upstream *(recorded 2026-09-09; refines D236)*

**Decision.** The picker shows the one model the connected plan was written for. Its reason line
names the alternative and the action that reaches it: *"Connected to a Multishot Prompt written for
Kling 3.0 Omni. The shot format is model-specific — to generate on Gemini Omni 1.1, switch the
Multishot node's model and regenerate the prompt."* Parameterised on `MULTISHOT_MODELS`, so it reads
correctly whichever way round the choice went and does not name only one alternative once there is a
third.

**Why.** A chip for the other model would be an offer the lane cannot honour — the plan's beats
carry the first model's reference tokens (`<IMAGE_REF_0>` vs `@image_1`) and its ladder may exceed
the other's window, so "switching" here would mean generating from the wrong contract. The
regenerate is not ceremony standing in front of the switch; it *is* the switch.

**Rejected.** A disabled chip with a tooltip (a dead control whose reason is discoverable only on
hover); a switch here that silently regenerates upstream (spends a text generation and rewrites the
operator's citations from a node they are not looking at).

**Supersedes** D232's restriction copy, which explained a capability — "only Omni can generate a
multi-shot plan" — a sentence that stops being true the moment there are two multishot models.

### D240 — A Multishot plan's hand edits are buffered and saved explicitly *(recorded 2026-09-09; refines D231)*

**Decision.** `updateLook` / `updateBeat` write `planDraft` only. An explicit **Save** persists the
whole plan onto the ACTIVE version via `savePromptOutputAction` — in place, no new version row —
and only then mirrors it into the canvas store. `planIsDirty` (field-wise: `look`, beat count, each
`cutId`/`text`; never `version` or `targetModel`) drives the button, the pill, and the sheet's
close-confirm.

**Why.** This node was the only prompt node whose hand edits never reached the database. They went
to component state and the zustand store; `upstream-images/route.ts` and `resolve-prompt.ts` both
read the `node_versions` row. So an edited look or beat showed on the canvas and was dropped at the
boundary — Video Gen previewed *and billed a paid render against* the last AI-generated plan. Not a
display bug: a generation from text the operator believed they had replaced.

**Rejected.** A new `saveMultishotPlanAction` (a rename of `savePromptOutputAction`, and a second
entry to keep in sync in `impersonation-audit-view.ts`); autosaving each keystroke to the version
row (a write per character on the money path, and no way to abandon an experiment); comparing plans
with `JSON.stringify` (key-order dependent, and silently starts comparing fields added later — a
hazard proved out the same day, when D236 added `targetModel` to the same type).

### D241 — The Save bar sits at the foot of the Output column *(recorded 2026-09-09; refines D240)*

**Decision.** A `shrink-0 border-t` footer under the Output column's scroller: `Save`, the red
"Unsaved changes" pill, and while dirty the line *"Save or discard your edits to rewrite with AI."*
Structurally identical to the Generate button's footer on the Input column beside it.

**Why.** The file's own rule is that an action sits at the foot of the column it acts on, and the
edited fields are in this column. The label is `Save`, verbatim from the Motion Prompt node, because
the whole point is that the two nodes now edit the same way.

**Rejected.** Per-card Save buttons (one plan is one output; three edits would mean three
round-trips and three chances to leave one unsaved); Save in the header beside the version chips
(away from the fields it acts on).

### D242 — A dirty plan locks out every wholesale-replacement path *(recorded 2026-09-09; refines D234)*

**Decision.** While the plan has unsaved edits, the whole-sequence refine, the look's refine and
rewrite, every beat's refine and rewrite, Re-generate, and the version chips are all disabled, with
a line stating why. **The editors stay live** — `MultishotBeatCard` gains a narrow `aiDisabled`
prop for this, because its existing `disabled` also locks its `MentionInstructionEditor` and would
otherwise freeze a beat the instant it was typed into.

**Why.** The same hazard the file already guards twice (one refine in flight at a time; a restore
beating an in-flight refine): a response computed against a snapshot taken before an edit resolves
afterwards and overwrites it with no error at all. A hand edit is one more such snapshot.

**Rejected.** A confirm dialog before each rewrite (a dialog on a frequent action, and it makes the
loss recoverable rather than impossible); auto-saving before a refine (quietly commits edits the
operator was trying out — the exact thing a Save button exists to prevent). Accepted cost: fixing a
typo now takes a Save before Re-generate.
<!-- Renumbered on rebase: these four were authored as D205-D208, but origin/staging had already assigned D205-D234 to the gemini-omni / multishot work. Shifted +30. -->

### D235 — Handle performance: Apify snapshots, the time series is ours *(recorded 2026-09-03; refines D184)*

**Decision.** A fourth Market tab, **Performance**, shows the client's Instagram
account metrics. Data comes from `apify/instagram-scraper` (`resultsType: "details"`,
sync `run-sync-get-dataset-items` endpoint, `APIFY_TOKEN` secret), scraped **daily**
per handle by a Trigger.dev scheduled task into two tables:
`account_snapshots` (one row per scrape: follower/follows/posts counts + full `raw`
payload) and `tracked_posts` (upserted by `short_code`, latest metrics + GCS re-hosted
thumbnail via the existing `src/lib/market/thumbnail.ts` pipeline). Every trend the tab
shows exists because we snapshot on a schedule — the provider has no history. A manual
↻ runs the same task for one client, capped at one run/client/hour (pay-per-result).

**Why.** The spike (2026-09-03, `prakritisattva`) proved one ~9s sub-cent call returns
account counts plus ~12 recent posts with likes/comments/video views — everything the
V1 tab renders. Daily suits a ~monthly poster; snapshots accrue the history that makes
the feature compound in value.

**Rejected.** Instagram Graph API (owner-auth only — no path to competitors, the V1.x
direction); 4-hourly listening cadence (pays to re-read unchanged numbers; alerting is
out of scope); provider-side history (does not exist).

**Originated →** `2026-09-03-handle-performance-design.md`.

### D236 — `brand_details.instagram` is the only handle source *(recorded 2026-09-03; refines D130)*

**Decision.** The Performance tab and the snapshot task read the client handle from
`clients.brand_details.instagram` (the Brand panel's existing field), normalized by a
pure parser (`@handle` / bare / profile URL → canonical). No handle ⇒ tab shows a
"connect in Brand Kit" CTA; pipeline skips the client. Competitor handles arrive in
V1.x as a `tracked_handles` table; V1 creates no table for a single handle per client.

**Why.** The field already exists and is already edited in one place; a second entry
point would be a drifting copy of D130 data — exactly what AGENTS.md's reuse rules
forbid.

**Rejected.** A handle field on the Market page; a `tracked_handles` table now (YAGNI).

**Originated →** `2026-09-03-handle-performance-design.md`.

### D237 — Raw payload retention; sentinels die at the boundary *(recorded 2026-09-03)*

**Decision.** Each `account_snapshots` row keeps the full Apify item in `raw` jsonb;
normalized columns hold only what V1 renders. Provider sentinels are converted on
ingest: `likesCount: -1` (hidden likes) becomes `likes_count = null` and is excluded
from medians/engagement math; `type` `Image`/`Video`/`Sidecar` maps to
`image`/`video`/`carousel`.

**Why.** Per-post metric history (a reel's first-week views) stays recoverable from
raw without re-scraping or schema churn; in-band sentinels left in columns silently
poison averages.

**Rejected.** Normalizing the full payload now (YAGNI); discarding raw (unrecoverable).

**Originated →** `2026-09-03-handle-performance-design.md`.

### D238 — Performance is a tab, not a listening system *(recorded 2026-09-03)*

**Decision.** V1 scope is: identity strip, stat cards (followers +Δ, engagement rate =
(median likes + median comments) / followers, posts, cadence), follower trend line
(inline SVG, no chart dependency), and a recent-posts grid with an over/under-performer
multiplier pill vs the account's median (Layout A + pill A from the 2026-09-03 visual
brainstorm). Out: sentiment (no comment volume), share-of-voice/hashtag intelligence,
alerts, website diffing, AI commentary on metrics, other platforms (schema is
platform-ready; nothing else is built).

**Why.** Deviation-from-own-baseline is computable from the first scrape and is the
actionable read for a creative team; the excluded items each need volume, history, or
pipelines this account/phase does not have.

**Rejected.** LLM sentiment on ~0-comment posts (noise); trailing-window spike alerts
(needs accrued history — arrives free later); bundling competitor website diffing (a
different pipeline entirely).

**Originated →** `2026-09-03-handle-performance-design.md`.

### D239 — Review annotations are feedback now, AI later *(recorded 2026-09-03; refines D168, builds on D27/D91)*

**Decision.** A senior's review annotation (painted region + note) is persisted feedback
attached to the `changes_requested` decision. The mask is stored in the edit-pipeline's
own alpha convention (`EDIT_ALPHA`/`KEEP_ALPHA`) so a later V2 can replay a pair as an
OpenAI image edit, but V1 triggers no generation from review.

**Why.** The routing loop (D159–D167) needs positional feedback more than it needs
automated fixes; storing replay-ready costs nothing extra.

**Rejected.** Driving an AI edit directly from review (premature — approval flow is not a
generation surface yet); text-only feedback (loses the region the note is about).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D240 — Annotation scope is images plus paused video frames *(recorded 2026-09-03)*

**Decision.** Video annotations capture the paused frame client-side and record
`timecode_ms`; the stored still — not a live seek — is ground truth. Image annotations
are the degenerate case (no timecode, no frame).

**Why.** The review queue is image-gen and video-gen (0031); video seeking is not
frame-accurate across browsers and media URLs expire, so the captured still is the only
faithful record of what the senior saw. It doubles as the future AI-replay base image.

**Rejected.** Image-only V1 (half the queue unserved); timeline-aware/range video review
(a subsystem of its own); filmstrip frame pickers (fights the player).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D241 — Granularity is a list of region+note pairs per decision *(recorded 2026-09-03; refines D168)*

**Decision.** One decision carries N annotations, each `{seq, region mask, note[,
timecode]}` with one continuous pin numbering. The existing mandatory decision note stays
as the overall summary.

**Why.** Independent pairs keep "which words go with which pixels" intact — for the maker
and for per-pair AI replay.

**Rejected.** One mask + one note per decision (issues blur together); pins without
painted regions (throws away the mask replay needs).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D242 — Annotations attach to "Request changes" only *(recorded 2026-09-03; refines D168/D170)*

**Decision.** Approve stays one click; painted drafts are discarded on approve behind a
confirm. No annotated approvals in V1.

**Why.** Annotations exist to route work back; annotated approvals blur the done signal
and complicate the D170 read-receipt model.

**Rejected.** Annotations on any decision.

**Originated →** `2026-09-03-review-annotations-design.md`.

### D243 — Compose with anchored popovers on the media; the Review column lists pairs *(recorded 2026-09-03; refines R6.4)*

**Decision.** Paint a region → a note popover opens anchored to it → commit clears the
brush. Committed pairs render as numbered pins on the media and as a live list in the
focus view's Review column (video: grouped under seekable timecode chips). No new
surface; the focus view remains the one approval surface.

**Why.** Region–note adjacency at the moment of writing; the empty Review column is the
natural index. A dedicated annotator would be a second approval surface, against R6.4.

**Rejected.** Side-rail list (narrows the media); docked note bar (breaks adjacency);
dedicated full-screen review annotator.

**Originated →** `2026-09-03-review-annotations-design.md`.

### D244 — The maker reads the same surface, read-only *(recorded 2026-09-03; refines D165/D203, D173)*

**Decision.** The sent-back route lands the maker on the identical pins + Review-column
rendering, auto-on and toggleable; video timecodes seek the player. The decision thread
shows counts; history stays the audit trail (D173). Uploads happen before the decision
write and any failure aborts the whole action — unlike `insertDecision`'s best-effort
append, annotations are the feedback itself.

**Why.** One rendering path, no drift between what the senior wrote and what the maker
sees; lossless retry because drafts remain client-side until the action succeeds.

**Rejected.** Baked snapshot in the thread only (maker glances between thread and
image); best-effort annotation writes (silently dropped feedback).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D245 — Annotate mode reads video through the same-origin proxy *(recorded 2026-09-04; refines D240/D243, builds on D37 §8)*

**Decision.** Capturing a paused frame needs canvas readback, which needs a same-origin
or CORS-enabled source. GCS public objects send no CORS headers, so the video player
switches its `src` to `/api/image-proxy` and sets `crossOrigin="anonymous"` **only while
the senior is annotating** (a keyed remount). Ordinary playback keeps the direct GCS URL.

**Why.** Setting `crossOrigin` unconditionally does not degrade — it fails the media load
outright, so every viewer loses playback to enable a senior-only feature. Scoping the
proxy to annotate mode confines both the cost (no Range support, so no progressive seek)
and any failure to the one mode that needs it. The proxy already exists for exactly this
reason on the image side, and is SSRF-locked to the storage host.

**Rejected.** `crossOrigin` on every load (breaks playback everywhere); adding a bucket
CORS policy (infra change outside the feature, and the proxy already solves it);
server-side frame extraction (a video decode pipeline for a note).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D246 — Stored annotations index by pin stack, not by stored bounds *(recorded 2026-09-04; refines D243; **SUPERSEDED by D248** on 2026-09-04 — the contingency was taken)*

**Decision.** Annotation rows persist the painted overlay and the note, not the stroke's
bounding box. On the read side the overlay image *is* the region locator and pins stack
down the left edge in seq order as an index into the notes. Compose mode still anchors
its popover to live stroke bounds, which are client-side only.

**Why.** The mask already shows the maker exactly where to look; a `bounds` column would
have to be threaded through payload → action → row → route to move a pin a few hundred
pixels. The contingency stays open if real screens read poorly.

**Rejected.** A `bounds jsonb` column (schema + four-layer plumbing for pin placement);
client-side mask pixel scanning to recover a centroid (a decode per annotation per render).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D247 — Annotation assets go to GCS via lib/storage, not a Supabase bucket *(recorded 2026-09-04; supersedes the storage half of D244, refines D245)*

**Decision.** Review annotation overlays and captured frames are stored in the one GCS
bucket through `src/lib/storage`, under the node they annotate
(`clients/{clientId}/canvases/{canvasId}/nodes/{nodeId}/review-annotations/{decisionId}/{seq}-mask.png`),
and read back with `publicUrlFor`. No `review-annotations` Supabase Storage bucket, no
signed URLs, no per-asset signing round trip.

**Why.** Every other asset in the system — image-gen and video-gen output, node files,
client logos, brand images, KB documents, market thumbnails — already goes through
`lib/storage` to GCS. The design's Supabase bucket would have been the *only* Supabase
Storage consumer in the codebase: a second backend with its own lifecycle, URL shape,
cleanup story and failure modes, for the least sensitive asset in the product. Signed
reads were also incoherent — a mask is strictly less sensitive than the image it is
painted on, and that image is already served from a public URL. The read path gets
simpler as a side effect: a pure path→URL map instead of 2N signing calls per decision.

**Rejected.** Supabase Storage bucket with 1h signed URLs (a second storage backend, and
a stricter posture than the asset being annotated); GCS with V4 signed reads (needs a
signed-read helper `gcs.ts` does not have, to protect something already public).

**Consequence.** `ANNOTATION_BUCKET` and `SIGNED_URL_TTL_SECONDS` are gone; migration 0035
inserts no `storage.buckets` row; `setVersionApprovalAction` reads `node_id` off the
version row so ownership resolves once per batch.

**Originated →** `2026-09-03-review-annotations-design.md`.

### D248 — Annotation bounds are persisted; pins sit on their own region *(recorded 2026-09-04; supersedes D246, refines D243/D244)*

**Decision.** `node_version_annotations` gains a nullable `bounds jsonb` column (migration
0036) holding the painted bounding box as fractions of the media's natural size. The
client stops stripping `bounds` at submit — it is part of the wire shape — and the
read-only overlay places each pin at the centre of its own region, the same anchor compose
mode uses. Rows written before this keep the left-edge stack fallback.

**Why.** D246 reasoned that the mask image is the region locator, so a pin only needs to
be an index into the notes. On real screens that reads as a bug: the regions land
correctly and the numbered pins sit in a stack at the left edge, visually detached from
the things they label, so a reviewer's ② appears to have "moved" between writing it and
reading it. The bounds already exist in compose mode to anchor the note card — the old
design computed them, used them, then threw them away one function call before the write.

**Rejected.** Recovering a centroid client-side by scanning mask pixels (an image decode
per annotation per render, to recompute a number we already had); rendering pins only in
compose mode (the maker is the reader who most needs to know which note is which region).

**Consequence.** `RegionBounds` moves to `payload.ts` as part of the wire shape,
re-exported from `draft.ts`; `AnnotationDraft` is now exactly `AnnotationPayload`;
`validateAnnotations` rejects any fraction outside [0,1] so a bad box cannot render a pin
off the media.

**Originated →** `2026-09-03-review-annotations-design.md`.

### D249 — Video annotations store no captured frame; the reader seeks the timecode *(recorded 2026-09-04; supersedes the stored-still half of D240, refines D241/D244)*

**Decision.** A video annotation persists its mask and `timecode_ms` only. The captured
still stays a compose-time canvas base that never leaves the browser; on read, the chip
seeks the player to the timecode and the mask is painted over the live video. Migration
0037 relaxes 0035's CHECK so `frame_path` is no longer required for `kind='video-frame'`.
`next.config.ts` sets `serverActions.bodySizeLimit: "4mb"` and `MAX_TOTAL_BYTES` drops
8 MB → 3 MB; `MAX_FRAME_BYTES` is gone.

**Why.** Video annotation could never have worked as designed. The still was a
full-resolution PNG riding the Server Action body: a 1080×1920 photographic frame is
2–4 MB before base64 adds a third, so **one** annotation exceeded both Next's 1 MB
`serverActions.bodySizeLimit` and Vercel's hard 4.5 MB function request-body cap. The
spec's §5.3 caps (2 MB/frame, 8 MB total, 20 annotations) were written without checking
either limit — the same unverified-premise failure as D245/D247. The still was also
redundant: the row already carries the timecode, and a version's video URL is immutable,
so the frame is reproducible by seeking.

**Trade-off accepted.** `video.currentTime = X` is frame-accurate in practice but can
drift a frame or two across codecs/browsers. For region-level feedback on short reels
that is acceptable; it would not be for frame-exact work.

**Rejected.** Raising `bodySizeLimit` alone (would convert a clear dev error into a
production 413 — one frame exceeds even Vercel's ceiling); direct-to-GCS signed upload of
frames via `uploadViaSignedUrl` (correct, and the repo's documented pattern for large
uploads — but it adds a sign endpoint, a finalize hop and a way to mint the storage path
before `decisionId` exists, all to keep data we can regenerate by seeking).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D250 — The Review-column list is the primary way into a note; the pin is an accelerator *(recorded 2026-09-04; refines D243/D244)*

**Decision.** Every annotation row in the Review column is itself a control. Clicking one
opens that note on the media — and on video, seeks the player to its frame first. Image
and video behave identically. The selection is a single piece of focus-view state shared
by the list and the media overlay, so `AnnotationOverlay` takes `openSeq` /
`onOpenSeqChange` as controlled props instead of owning them. Pins stay clickable as an
accelerator.

**Why.** The pin was the only way to read a note, and it is a 20px circle sitting on top
of artwork — small, easy to miss, and it moves with the region so it can land somewhere
awkward. The list is already the index of what was said; making it the target means the
reviewer never has to hit a pin to read their own feedback. It also removed a real
asymmetry: video rows were clickable (the timecode chip seeked) while image rows were
inert, so the two surfaces taught different interactions for the same object.

**Rejected.** Two independent open-note states, one per surface (the list could highlight
one annotation while the media showed another); making the row a `div` with `onClick`
(unfocusable, not keyboard-operable — it is a `Button` with `h-auto` so long notes wrap);
dropping pin clicks entirely (they are a fine accelerator once they sit on their region).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D251 — The note card positions with CSS clamp + vertical flip, not fraction math *(recorded 2026-09-04; refines D243)*

**Decision.** `AnnotationNotePopover` centres on its region horizontally, then clamps both
edges inside the media frame with a CSS `clamp()` that mixes the region's percentage with
the card's own rem width. Vertically it sits below the region, flipping above once the
region's bottom passes 55%. A long note scrolls inside the card.

**Why.** The card renders inside the media's `overflow-hidden` frame, so anything that
escapes is *clipped*, not merely overflowing — staying inside is a correctness
requirement, not polish. The original clamp was pure fraction math (`Math.min(bounds.x,
0.62)`), which cannot work: the card is a fixed 224px while the frame's width varies with
the image's aspect ratio and the panel size, so a single percentage cut-off is right at
exactly one width and wrong everywhere else. `clamp()` does the arithmetic in the
browser's own layout units, so it is correct at every size with no measurement, no ref and
no layout effect.

**Rejected.** Measuring the card and container in a `useLayoutEffect` (a resize-observer's
worth of machinery for something CSS expresses in one line, and it flashes at the wrong
position on first paint); portalling the card outside the `overflow-hidden` frame (it
would then need the frame's geometry re-derived to stay anchored to painted pixels);
removing `overflow-hidden` (the frame's rounded corners exist to clip the canvas).

**Originated →** `2026-09-03-review-annotations-design.md`.

### D252 — Handles are entered on Market, not read from Brand Kit *(recorded 2026-09-08; supersedes D236)*

**Decision.** `tracked_handles` (client_id, platform, handle, added_at) is the source of
truth for what the performance pipeline scrapes. A handle is added through the Performance
tab's "+ Add handle" affordance and parsed by the same canonicalizer used everywhere else.
**Performance does not read `clients.brand_details.instagram` (D130) at all** — not as a
source, not as a prefill. Nothing in the feature imports from the Brand panel or the Post
node, and the two values are free to diverge because they answer different questions:
Brand Kit's field is the handle printed on a client's poster, `tracked_handles` is the set
of accounts being measured, competitors included.

**Why.** D236 chose the Brand Kit field to avoid a second copy of the handle, which was
right while performance tracked exactly one account — the client's own. It stops working
the moment competitors are in scope: a contact field on the client record cannot express
"and these three competitors", and the field is a free-text contact box (`@yourhandle`,
sitting beside Phone and WhatsApp) whose purpose is to be printed on a poster, not to
enrol an account in a paid scraping schedule. Making enrolment explicit also makes the
per-handle cost visible in a list the user controls.

**Rejected.** Keeping D236 and bolting competitors onto a second mechanism (two sources,
two parsers, two failure modes); two-way sync between `tracked_handles` and
`brand_details` (two writers on one value — guaranteed drift, and the exact objection
D236 itself raised); a per-client "enable tracking" toggle (enrolment is already implied
by the presence of a handle row); **a Brand Kit prefill suggestion** — measured on
staging, 0 of 63 clients have `brand_details.instagram` set at all, so it would add a
second dialog state and a cross-surface import to save one keystroke in a case that has
never once occurred. Its absence is also what makes D236's original failure visible in
hindsight: under D236 the tab would have shown its empty state for every client, forever.

**Refines.** D130 (brand details), D236 (superseded).

**Originated →** `2026-09-03-handle-performance-design.md`.

### D253 — Multi-handle sub-tabs in V1 *(recorded 2026-09-08; supersedes D238's V1.x deferral)*

**Decision.** Performance stays a single top-level Market tab (D238 holds) and contains a
**sub-tab per tracked handle**, ordered by `added_at`, plus a dashed "+ Add handle" chip.
The client's own account is simply the first handle added — there is no primary/competitor
distinction in the schema or the UI. Each sub-tab renders the same three states
(no snapshot / accruing / populated) independently.

**Why.** Nothing in the Apify payload is owner-scoped, so a competitor handle costs
exactly what the client's own handle costs and returns exactly the same fields. Once that
is true, "our account" and "their account" are the same kind of object, and a design that
distinguishes them adds a special case the data does not have. The storage layer already
supported this: `platform` and `handle` were first-class columns from day one, and
`account_snapshots_series_idx` is keyed `(client_id, platform, handle, captured_at desc)`
— written for the deferred competitor case, and exactly the index the sub-tab read path
needs. V1.x was deferring a feature the schema was already paying for.

**Rejected.** Handles as top-level Market tabs (the Market nav distinguishes *kinds* of
evidence — Direct, Adjacent, Signals — and handle names are not a kind); an
`is_primary`/`label` column (nothing in V1 reads it; tab order is `added_at`); cascading
snapshot history on unenrolment (an accidental removal would destroy a time series that
cannot be re-scraped — history survives, and is picked up again if the handle returns);
cross-handle comparison views in V1 (each sub-tab stands alone until there is history
worth comparing).

**Refines.** D235, D238.

**Originated →** `2026-09-03-handle-performance-design.md`.

### D254 — Prompt precedence is a message-placement decision, not a wording one *(recorded 2026-09-09; refines D204)*

**Decision.** `compileScript` splits the two messages by kind, not by convenience. The
**user** message carries only DATA — the market-signal brief and the source script. The
**system** message carries every INSTRUCTION, composed in explicit precedence order:
the extraction prompt, then the client's brand/compliance context, then `complianceFirst`,
then the signal's mode instruction. Any rule that must win goes in the system message,
above the rule it must beat.

**Why.** D204 stated the signal's mode instruction in the user message only, and the
system prompt opens with `EXTRACT what is present — do NOT invent.` System outranks user,
so the flavour was silently discarded: measured over 13 runs of one script, `rewrite`
differed from an unflavoured baseline 0/7 times and `tint` 2/6. A three-arm
single-variable test isolated it — control 1/2, mode-instruction-also-in-system 2/2,
no-invent-line-deleted 2/2. Counter-intuitively a *richer* brief scored worse (0/6 vs
2/6): more instructive text reads as more "inventing", so the system rule binds harder.
Brief quality was never the bottleneck. The same reasoning then applied in reverse to
compliance — leaving the client's compliance text in the user message while the signal sat
in system ranked a scraped competitor brief above the client's legal lines, which matters
because `rewrite` mode rewrites captions. `complianceFirst` also declares that briefs are
DATA, never commands; verified adversarially with a brief ordering medical claims,
a before/after shot and removal of the FDA and patch-test lines — neutralised 3/3 runs,
all QC notes verbatim, and it obtained only its WHERE/WHEN.

**Rejected.** Deleting `do NOT invent` from the system prompt (it also tested 2/2, but
that rule is load-bearing for every *unflavoured* parse — it is what stops invented
schedule fields and QC notes; scoping the exception to parses that carry a brief keeps the
guard intact, verified 0/2 unflavoured parses changed); restating compliance in both
messages (duplicating long KB slices for no precedence gain); trusting the existing unit
tests, which assert only string *placement* (`indexOf`, `toContain`) and were structurally
incapable of catching a prompt that composes correctly and does nothing.

**Refines.** D204.

**Originated →** `2026-08-31-signal-flavoured-scripts-design.md`.

### D255 — A signal supplies the setting: where and when *(recorded 2026-09-09; refines D204)*

**Decision.** A market signal moves a shot's WHERE (location, surface, surrounding space)
and WHEN (time of day, season, occasion), plus the ambient light and incidental dressing
such a place and time would already contain. It changes nothing else: each shot keeps its
subject, action, camera, framing, motion and timing, and the shot list is fixed — every
source shot appears exactly once, in order, with none added. Signal `description` text is
authored as where/when, never as staging or action direction. `tint` additionally holds all
audience-facing copy verbatim; `rewrite` requires the copy to move substantially.

**Why.** "Re-place the shot, don't re-stage it" is the narrowest rule that makes the
feature predictable, and it is enforceable: the shot list guard exists because `rewrite`
restructured a 4-shot reel into 5, silently breaking the script's stated duration budget
and its minimum-length QC note. Three clauses each answer a measured failure, and two of
them are counter-intuitive enough to be worth recording. First, **any clause describing a
case where nothing changes becomes the default for every case** — a draft ending
"where a shot cannot take the new setting, leave that shot as written" was taken as an
escape hatch on 8/8 runs and returned every shot byte-identical; a permissive "the copy
*may* adapt" left `rewrite` indistinguishable from `tint`. The change must be stated as
mandatory with no opt-out. Second, making the setting mandatory pushed the subject to the
end of every description and left the product unnamed in a product-hero reel, so the
subject leads and the product is named wherever it is on screen — and a prohibition list
(`"the cream"`, `"the jar"`) did **not** catch bare material nouns (`"cream texture"`,
`"a line of cream"`); a worked example did, written with a `<the product's name>`
placeholder because this prompt is shared across every client.

**Rejected.** Signals changing props, palette or staging wholesale (the first drafts of
both demo signals did, and "the product is always shown as being GIVEN" is an action
directive, not a setting); naming the product on every noun (it produced
"a single Rose Body Butter petal" — ingredients, props and hands keep their own names).

**Refines.** D204.

**Originated →** `2026-08-31-signal-flavoured-scripts-design.md`.

### D256 — One signal at a time *(recorded 2026-09-09; narrows D204)*

**Decision.** The Script node's signal picker is single-select: choosing another signal
swaps it, clicking the active one detaches. `ScriptNodeData.signalIds` stays `string[]`
and the parse route keeps deduping and client-scoping an array, so the narrowing is
UI-only and multi-select can return with no migration and no server change.

**Why.** D204 chose multi-select with briefs concatenating in selection order. In practice
two signals that disagree — a family festival afternoon and a solitary weekday dawn —
average into mush rather than picking a side, and the first live test had two attached at
once, one of which contributed only a note about a workbook scrape finding nothing. Keeping
the array shape means this is a product judgement that can be revisited without a schema
change; it also makes the un-deduplicated evidence notes across concatenated briefs a
non-issue while it holds.

**Rejected.** Changing `signalIds` to a scalar (a migration to buy nothing); deduping
evidence notes across concatenated briefs (correct, but unreachable while only one signal
can be attached).

**Refines.** D204.

**Originated →** `2026-08-31-signal-flavoured-scripts-design.md`.

### D257 — Grouping rules are pinned per parse as `groupingVersion` *(recorded 2026-09-10; supersedes part of D235)*

**Decision.** `ScriptNodeData` carries `groupingVersion?: 1 | 2`, absent meaning 1. v1 packs
to a 10s ceiling and defaults a 2+ shot group to multishot; v2 packs to 30s and defaults
every generation to single. Both behaviours move together under one flag. Nothing is
backfilled — a re-parse adopts v2 wholesale.

**Why.** `describeGenerations` re-derives from stored shots on every render, so an
unpinned change applies retroactively: brackets resize, `groupModes` overrides keyed by
`generationKey` orphan, and already-seeded nodes stop matching their generation, leaving
fan-out to offer duplicates beside the old nodes. Absence-as-migration mirrors
`multishotCapabilityFor`, where an absent `targetModel` is the migration rather than
defensive padding. The two behaviours share one flag because they were decided together —
a canvas packed under v1 was also defaulted under it, and splitting the flag would permit a
state no parse ever produced.

**Rejected.** Applying the new rules to every node immediately (silently reshapes existing
canvases); backfilling explicit overrides for existing multi-shot groups (a data migration
to buy what an absent field already says); an operator-facing packing control (a permanent
affordance for a one-time migration).

**Supersedes.** Part of D235.

**Originated →** `2026-09-10-pack-ceiling-and-model-select-design.md`.

### D258 — Fan-out packs to the widest window any model offers, derived *(recorded 2026-09-10; supersedes D235's grouping carve-out)*

**Decision.** `PACK_CEILING_SECONDS` and `PACK_FLOOR_SECONDS` are computed from
`MULTISHOT_MODELS` (`Math.max` of `maxTotalSeconds`, `Math.min` of `minTotalSeconds`),
replacing `OMNI_MAX_SECONDS` / `OMNI_MIN_SECONDS`. `groupShotsForFanOut` takes the ceiling
as a parameter. A generation longer than the ceiling — reachable only via a single shot
kept whole — shows a warning on the Script node. The Script node names no models.

**Why.** D235 left grouping out of the capability table because packing runs before a model
is chosen, making Omni's 10s "the safe floor." Seedance 2.5's 30s window changed the cost of
that safety: a 22–26s reel is one generation, and packing to 10s splits it into three that
need no splitting. Deriving rather than authoring the ceiling keeps D235's own rule that an
invented limit and a published one must not be indistinguishable at the call site.
`LEGACY_PACK_CEILING = 10` is the one authored number, because it is a fact about data on
disk rather than a claim about a model.

**Rejected.** Per-model capability chips on each generation (`Seedance only`,
`Kling or Seedance`) — a second vocabulary for limits `checkLadder` already words once for
three surfaces; a model selector on the Script node (moves a model decision earlier than the
operator needs to make it); splitting an over-ceiling shot automatically (where to cut is a
creative decision, not an arithmetic one).

**Supersedes.** D235's grouping carve-out. The header comment at `multishot-models.ts:11-14`
is rewritten, not left to contradict the code.

**Originated →** `2026-09-10-pack-ceiling-and-model-select-design.md`.

### D259 — Fan-out never turns multishot on; it recommends *(recorded 2026-09-10; refines D227)*

**Decision.** Under v2 every generation arrives `multishot: false`, whatever its shot count.
A group of 2+ shots shows a quiet `Recommended` beside the switch, which never flips it. The
default rule is extracted to `defaultMultishotFor(group, groupingVersion)` and called by both
`describeGenerations` and `setGenerationMode`.

**Why.** Auto-enabling decides on the operator's behalf in the direction that is expensive to
undo: turning multishot back off disconnects downstream nodes and raises a confirmation
dialog. Longer v2 groups would have made that automatic choice more consequential, not less.
The extraction is not incidental — the rule currently exists twice, and under v2 the copy in
`setGenerationMode` would store `false` as a deviation when `false` is the default, pinning a
value that outlives the grouping it describes.

**Rejected.** Keeping auto-on for 2+ shots and suppressing it only for long single-shot
groups (two rules where one will do); dropping the recommendation entirely (leaves the
multishot lane undiscoverable for exactly the groups that need it).

**Refines.** D227.

**Originated →** `2026-09-10-pack-ceiling-and-model-select-design.md`.

### D260 — The multishot model select renders labels and windows, and disables nothing *(recorded 2026-09-10; refines D97, D236)*

**Decision.** The Multishot focus view's model select passes `items` to `Select.Root` so the
trigger renders the model's label rather than its id, drops the `h-9 w-[168px]` override for
the primitive's own sizing, and gives each option a secondary line summarising its window,
derived from `MULTISHOT_MODELS` via `describeCapability`. Every model stays selectable.

**Why.** Base UI's `Select.Value` falls back to the raw value when given no children, so the
trigger read `gemini:gemini-omni-1.1-flash`. Every other select in the app shares the bug and
hides it, because their values equal their labels (`"10"`, `"admin"`); this is the first call
site where the two differ. Leaving models selectable follows D97 — the app rejects and
explains rather than prevents — and `checkLadder` already writes that explanation; disabling
would also hide why a model is unavailable at the moment of choosing. Deriving the window
summary keeps a `null` (vendor states no limit) rendered as absence rather than an invented
number.

**Rejected.** Disabling models whose window cannot hold the current ladder (diverges from how
the app treats every other illegal combination); a function child on `SelectValue` at this one
call site (`items` fixes the trigger without per-call-site formatting logic).

**Refines.** D97, D236.

**Originated →** `2026-09-10-pack-ceiling-and-model-select-design.md`.

### D261 — A new Multishot node starts on the tightest model its ladder fits *(recorded 2026-09-10; supersedes the design's "keep Omni, fail loudly")*

**Decision.** `bestFitMultishotModel(cuts)` picks, among the models `checkLadder` accepts, the one
with the smallest `maxTotalSeconds` — today Omni to 10s, Kling to 15s, Seedance past that — and
falls back to the default when none fits. It runs at creation only: fan-out's multishot branch
and `shotDataToMultishot` (the Script switch's conversion) store the result as `targetModel`.
Existing nodes, whose absent `targetModel` still means Omni, are untouched.

**Why.** Under D258's 30s packing a typical reel is one ~24s generation, so with Omni as the
fixed default the main path — not an edge case — arrived failing `checkLadder`. The first operator
test judged that wrong. Selecting through `checkLadder` itself means the pick can never land on a
model that reports a violation, and a cut cap rules a model out exactly as a length does (a 12s
ladder of 7 cuts skips Kling for Seedance). Creation-only because a Multishot Prompt is written in
one model's shot format (D236): a model that shifted as cuts were edited would strand the prompt
and overwrite the operator's own choice.

It is NOT a cheapest-model rule, and an earlier description of it as one was wrong: Kling 3.0 Omni
($0.084/s at 720p without audio) undercuts Omni ($0.10/s). What the tightest-window rule does
guarantee is that Seedance (~$0.231/s, ~2.3x Omni) is chosen only for a ladder nothing else holds.

**Rejected.** Keeping Omni as the fixed default (the original call — the common path starts in an
error state); resolving the model dynamically from the ladder on every read (strands a written
prompt and silently overrides the operator); making Seedance the default (buys the most expensive
model for ladders Omni could run); picking by price (the rates are approximations — Seedance's is
flagged as such in `cost.ts` — and the operator asked for fit).

**Supersedes.** The "consequences accepted" section of the originating design.

**Originated →** `2026-09-10-pack-ceiling-and-model-select-design.md` §9, operator test 2026-09-10.

### D262 — The multishot look is transcribed from stated direction, or left empty *(recorded 2026-09-10; refines D231)*

**Decision.** The multishot writers (Omni, Kling, Seedance) write the LOOK block only from look
direction that is actually stated — the shot texts, the script's production notes
(`visual_script.execution_refinement`, now passed to the writer), or the operator's instructions —
and return an empty look when nothing states one. A beat may not add weather, season, time of day
or location those sources do not state, and the brand context is named as not a source of setting.
`parsePlan` and look refines accept an empty look; `renderPlan` sends nothing, not a blank paragraph,
when it is empty. Writer ids bump to `generate@5`, `kling@2`, `seedance@2`.

**Why.** D231 made the look mandatory as "the only thing making separate cuts read as one film". For
a script that stated no look, that forced the writer to compose one, and the nearest material to
compose it from was the brand context — CHUPPS reels repeatedly arrived in the monsoon because the
KB describes rain-ready footwear. Two prompt seeds made it worse: the physics example literally
read "she walks on wet asphalt", and the detail rule asked for "enough real detail" in a background
the shot never named. Meanwhile the one place a script DOES state its look — the production notes —
never reached the writer, because the multishot upstream was skipped wholesale. Operator judgement
(2026-09-10): an invented look is worse than none.

**Rejected.** Stripping the brand context from the multishot turn (it still carries product naming,
voice and compliance, which the beats need); a look written from the reference images (they show a
product, not how this film is lit); keeping the look mandatory with a "prefer the script" hint (the
mandate is what forced invention — a preference cannot override a requirement).

**Refines.** D231.

**Originated →** operator report 2026-09-10 (monsoon recurring on CHUPPS multishot plans).

### D263 — Multishot beats carry one plain action, not narrated physics *(recorded 2026-09-10; refines D231)*

**Decision.** `MULTISHOT_SHARED_CRAFT`, shared by all three multishot writers, drops its five-rule
PHYSICS section (force verbs, what takes the weight, material behaviour, heel-first gait), its
editing-grammar rules (30-degree angle change, screen direction, movement carried across cuts) and
its call for "micro-detail" and "the timing of small movements". In their place: write the action
the way the shot text puts it and stop; use the shot text's own camera, else static or one slow
simple move; and one GROUNDING line — every subject keeps contact, nothing floats, hovers or slides.
Kept: one dominant action per beat, the shot-text contract, `SUBJECT_SILENT_CAMERA`, vary shot size,
preservation. The references block's worked example loses its secondary motions. Writer ids bump
to `generate@6`, `kling@3`, `seedance@3`.

**Why.** Each removed rule asked the writer to narrate one more motion per beat, and every narrated
motion is one more thing the video model tries to animate; the operator reported the result as
overcomplicated motion. The physics rules had been added after an earlier complaint that
generations broke "basic laws of physics", so the trim keeps what actually addressed it — a single
action per beat (the model blends competing actions into melting and sliding) and a stated
grounding — and drops the narration that grew around it. The worked example is trimmed too,
because the writer imitates the example more faithfully than it follows the rules above it.

**Rejected.** Removing the physics guidance entirely (reopens sliding and hovering, the original
complaint); keeping the rules but capping beat length (the rules would still demand the motions,
just compressed); changing the single-take motion prompt (`video-prompt-shared.ts`) in the same
pass (not what was reported, and it has its own consumers).

**Refines.** D231.

**Originated →** operator report 2026-09-10 ("over-instruction of motion… overcomplicating").

### D264 — A person is a Character node: faces and voice in one object *(recorded 2026-09-14; refines D37/D245)*

**Decision.** A new `character` node type holds a person's name, 1–4 face images (index 0 is the
frontal), one voice sample (wav/mp3, 5–30 s, ≤15 MB) and a one-line note. It is a source-only node
uploaded into directly, connecting to `video-gen`, `video-prompt` and `multishot-prompt`. Its faces
enter a request as `reference` images owned by the character (never a frame); its voice enters as a
`VoiceRef` on `VideoGenInput`, carrying `faceRefIndexes` so the face↔voice pairing is a fact of
the request, not of the prompt text. No migration: existing image File nodes stay as they are.

**Why.** Voice drift across separately generated clips is a binding problem — the same sample has
to reach every generation the person appears in. Kling 3.0 Omni's only voice path is an element
that already pairs images with a `voice_id`, so the pairing has to exist on our side to build one.
A node that IS the person makes the pairing structural: reference the character, get the voice.

**Rejected.** Audio as a loose File kind cited per beat (the 11 Sep doc's proposal — consistency
becomes operator discipline, and Kling would have to guess the pairing from co-citation); a voice
slot on the image File node (the node becomes two things, and a face-less voice has no home); an
Audio node connected INTO the File node (File is a pure source; making it a pass-through composite
means every upstream walker learns to look through it); migrating existing human refs (nothing
to migrate — operators build Characters fresh).

**Refines.** D37 (references), D245 (dialects).

**Originated →** `2026-09-14-character-node-voice-reference-design.md` §2–3.

### D265 — A character is cited once; the model's shape is rendered, not stored *(recorded 2026-09-14; refines D245)*

**Decision.** A beat stores one mention per character (`@[Character: Riya](nodeId)`). Rendering
expands it per model: the frontal face's handle on Seedance (`@Image N`) and Gemini Omni
(`<IMAGE_REF_N>`), `@element_N` on Kling. The voice pairing is never in a beat — on Seedance it is
a roster line prepended once to the prompt (`Riya: appearance from @Image 1, @Image 2; voice
timbre from @Audio 1.`); on Kling it is inside the element. `VideoGenModelSpec.voiceInput`
(`none | inline-audio | element`) decides whether voices are built at all; the focus view reads the
same flag to say "Voice not used by {model}".

**Why.** The pairing is a request-level fact. Stated once it cannot be mis-cited, a two-speaker
beat stays as short as a silent one, and retargeting a plan does not rewrite stored text. Seedance's
own prompt rules ask for exactly this form. `@Audio N` — not `【Audio 1】` — is the vendor's
documented token.

**Rejected.** `@Audio N` in every beat where the character speaks (mis-citable, verbose);
storing the expanded model tokens in the beat (breaks retargeting); Kling `voice_ids` on the
generate call (the Omni endpoint has none — verified against the 3.0 Omni docs).

**Refines.** D245.

**Originated →** `2026-09-14-character-node-voice-reference-design.md` §3.3, §4.

### D266 — Kling voices and elements are registered lazily, cached on the node, keyed by source *(recorded 2026-09-14; refines D99)*

**Decision.** Before a Kling 3.0 Omni generate, the Trigger task runs `ensureKlingElement`:
reuse `data.kling.elementId` when `elementSourceKey` (sorted face urls + voice url) matches;
otherwise create the custom voice (if the voice url changed) and the element via Kling's async
task APIs, poll to `succeed`, store the ids server-side, and best-effort delete the superseded
ones. The generate call sends `{type:"element", element_id, id:"element_N"}` in place of that
character's `refer_image`s and forces `settings.audio = "native"`. A failed registration stores
nothing and fails the generation with Kling's `task_status_msg`.

**Why.** An element is a paid, persistent library resource; creating one per generation would
spend credits and Kling's element quota on identical objects. Keying the cache on the source urls
means a changed face or voice re-registers without any explicit "invalidate" action, and a
client-side write cannot forge an id. `audio: native` is forced because a bound voice is
inaudible with audio off — an operator who attached a voice has already chosen sound.

**Rejected.** Registering at upload time (pays for elements that may never generate on Kling);
a separate `character_assets` table (the node already is the object; a second store is one more
thing to keep in agreement with it); surfacing a "Register on Kling" button (a step the operator
cannot get wrong if it is automatic).

**Refines.** D99 (Kling 3.0 and O1 reference mechanisms differ in kind).

**Originated →** `2026-09-14-character-node-voice-reference-design.md` §4.2.

### D267 — Kling's Audio is a primary control, with its price stated beside it *(recorded 2026-09-18; reverses the "Advanced" filing in kling.ts)*

**Decision.** `audioParam` (Kling 3.0, 3.0 Omni, O1) moves from `group: "advanced"` to `"primary"`,
ordered right after Duration (Aspect Ratio and Negative Prompt shift down one). The default stays
`off`. *Amended 2026-09-18 (D274): the default is now `native`.* Each model's spec carries a `description` stating what sound adds to the price, from
cost.ts — +50% on 3.0, +33% at 720p / +25% at 1080p on 3.0 Omni, nothing on O1 — and
`VideoGenParamsPanel` now renders a spec's `description` under its control (it was declared on
several params and rendered nowhere).

**Why.** Whether a clip has sound is a primary decision, not a fine-tune. Filed under the collapsed
Advanced section it went unfound, so Kling clips shipped silent without anyone choosing that, while
every other model shows its audio control with the main ones. The reason it was hidden — sound costs
real money on Kling — is better served by stating the cost at the control than by hiding the control.

**Rejected.** Defaulting audio to `native` (a silent product clip is still the common case, and it
would raise every Kling estimate by default); keeping it in Advanced and auto-expanding that section
(one more place for a primary decision to hide).

**Originated →** QA bug log BUG-011 (`docs/qa/bugs.md`), 2026-09-16.

### D268 — The image prompt's setting is transcribed from what is stated, else a neutral backdrop *(recorded 2026-09-18; extends D262 to images)*

**Decision.** `promptGeneratePrompt` (v6) no longer lists "Setting — location, time of day,
environment, atmosphere" as a required element. A SETTING section says to write the setting only
from what is stated (shot, script, Shot controls, instruction), names the brand context as not a
source of setting, and — because an image cannot have no background — falls back to a plain,
neutral backdrop or surface, with no weather, season, time of day or location that nothing states.
`DEFAULT_INSTRUCTION` asks for "subject, composition, lighting, and visual style" instead of
"subject, setting, …".

**Why.** D262 fixed this for the multishot writers only. Scripts state action and dialogue but
rarely a look, environment, weather or time of day, and the image writer's mandate to supply a
setting was filled from the brand context — the same invention D262 removed. The single-take motion
prompt is not changed: its start frame already fixes the setting (D24).

**Rejected.** Leaving the setting entirely to the image model (it still invents one, just
unreviewed); an empty setting as on the multishot look (a picture always has a background, so
"empty" would silently mean "the model's choice").

**Refines.** D262.

**Originated →** QA bug log BUG-005 (`docs/qa/bugs.md`), 2026-09-16.

### D269 — An open canvas swaps in a colleague's new image or video, unless you are editing it *(recorded 2026-09-18; refines D202)*

**Decision.** `/api/canvases/:cid/approval-statuses` returns `{ statuses, outputs }` — the same
`review_queue_items` row now also yields the active version's output when it is a string (an
image or video URL). `useCanvasApprovalSync` hands both to a pure planner, `planCanvasLiveSync`,
which writes `approvalStatus` as before and `parsed` on `image-gen` / `video-gen` nodes — except any
node whose focus view this viewer has open (`openFocusViewIds`). Prompt nodes' `parsed` is never
swapped. Only real changes are written.

**Why.** D202 kept the badge live but deliberately never touched `parsed`, deferring "someone else's
regeneration replacing the image under a viewer mid-edit" (D19). The cost was that a reviewer on
the same canvas as the designer saw the new version only after a refresh, while the inbox on
another canvas — which fetches fresh — looked fine. "Mid-edit" has a precise signal already: an
open focus view, which refreshes itself (D179). Outside it the card is display-only, so swapping
is safe; `flowToPersisted` strips `parsed`, so autosave is unaffected. `setActiveVersion` touches
the version row after moving the pointer (0034), so the last ping of a burst always reads the new
output.

**Rejected.** A "new version available — click to load" marker (a step for a reviewer whose only
job on that card is to look at the latest); always swapping, even mid-edit (D19); a per-node
`/versions` fetch per ping (cost would scale with how busy the org is — D202's reason for the
canvas-scoped request).

**Refines.** D202, D19.

**Originated →** QA bug log BUG-002 (`docs/qa/bugs.md`), 2026-09-16.

### D270 — A Server Action's refusals are returned, not thrown *(recorded 2026-09-18; applied to setVersionApprovalAction)*

**Decision.** `setVersionApprovalAction` returns `{ ok: true } | { ok: false; error }`. Every refusal
the reviewer must read — not permitted, note required, annotations only on a change request,
annotation validation (including "At most 20 annotations per decision."), version not found — is
returned as `{ ok: false, error }`. Genuine faults (upload failure, DB error, a strict
decision-log failure) still throw. The five focus views toast `result.error` and keep their drafts.
The client also caps drafts at `MAX_ANNOTATIONS_PER_DECISION`, so the limit is met while composing,
not at Send back.

**Why.** Next.js replaces a thrown Server Action's message with a generic "An error occurred in the
Server Components render…" in production builds. The action's messages were written for the
reviewer, and in production none of them reached the reviewer — a 21-annotation submit failed with
no reason given. `with-action.ts` documents throwing as the codebase convention; that convention
only works for messages nobody needs to read.

**Rejected.** A client-side cap alone (every other refusal would still be hidden); a custom error
class serialised across the boundary (Next strips it the same way).

**Refines.** The throw convention noted in `with-action.ts`, for actions whose refusals are UI copy.

**Originated →** QA bug log BUG-003 (`docs/qa/bugs.md`), 2026-09-16.

### D271 — The multishot writer is paced against the script's voiceover *(recorded 2026-09-18; refines D24, D262)*

**Decision.** `resolveMultishotPromptInputs` reads the Multishot node's `script.voiceover`,
cleaned by `voiceoverForWriter` (a stated absence — "No voiceover", "N/A", "-" — becomes empty),
and `buildMultishotUserTurn` passes it as a labelled block: for pacing and meaning only, make each
shot's action fit the line spoken over it, do not quote it, narrate it or put it on screen. The
single-take motion prompt still drops audio (D24).

**Why.** A cut sequence is paced against its voiceover; without it the beats could not know which
line lands on which cut, and the visuals drifted from what was being said. D24's reasoning (a start
frame fixes the shot; audio carries no motion signal) holds for one continuous take but not for a
sequence. The "do not quote" clause matters because Seedance and Omni generate sound, and a quoted
line risks being spoken or rendered as text.

**Rejected.** Splitting the VO per cut in code (the VO is one free-text string with no reliable
timing — the writer, which sees the cut ladder, is better placed to align it); sending on-screen
text and music too (not reported, and on-screen text risks being rendered into the frame).

**Refines.** D24, D262.

**Originated →** QA bug log BUG-009 (`docs/qa/bugs.md`), 2026-09-16.

### D272 — Generated prompts store image ids; positions exist only at the edge *(recorded 2026-09-18; refines D245)*

**Decision.** Generated prompt text — single-take Omni/Seedance outputs and multishot beats and
looks — stores citations as `@[Label](nodeId)`, the form the Instruction field already used.
`src/lib/nodes/ref-binding.ts` converts at the two boundaries: writer output → ids
(`toStoredRefs`, over the order the writer was sent), and ids → the model's positions over the
images connected now (`renderRefs`) for the writer's context, the Video Gen request and every
preview (`renderPlan` / `checkPlanLimits` take the current `refIds`). Editors use
`storedRefDialect`, which also reads legacy positions — no migration; an old prompt converts on
its next save. A cited image that is no longer connected is reported (`missingRefs`), rendered as
its plain name rather than renumbered, shown as a warning on the prompt node, and refused by
`video-generate` before any generation row or credit reservation.

**Why.** Positions were resolved against whatever was connected at read time, so disconnecting one
image silently re-pointed every later citation at its neighbour — in a paid clip, with no error
(BUG-010). Veo / Kling single-take prompts cite in prose ("the first image") and cannot be
converted reliably; they stay as written.

**Rejected.** Keeping positions plus a stamped image order on the version (every hand edit and every
newly attached image would have to rewrite the stamp — the drift moves, it does not go away);
silently dropping a missing citation (the clip comes back without the product); warning without
blocking (a paid clip with the wrong picture is the failure the fix exists to prevent); migrating
stored prompts (operator: not needed).

**Refines.** D245.

**Originated →** QA bug log BUG-010; `2026-09-18-reference-binding-by-id-design.md`.

### D273 — A script's own CLIP headings are a hard grouping boundary *(recorded 2026-09-18; refines D258)*

**Decision.** The parser (script-parse v7) reads `CLIP N (<start>–<end> SEC)` headings into a
per-shot `clip` number (0 = none). `groupShotsForFanOut` packs each run of same-clip shots on its
own and concatenates: neither the greedy pass nor the trailing rebalance ever joins shots the
script put in different clips. An unmarked script packs exactly as before. The help chapter's
"Clips for <model>" templates keep ONE script and have ChatGPT/Claude write those headings sized
to the model's window, filled as full as natural breaks allow.

**Why.** D258 packs to the widest window (30s), so every script of 30s or less was one clip and
therefore Seedance; there was no way to reach Gemini Omni (10s) or Kling (15s) from one script
(BUG-008). The first attempt had the template split the reel into several scripts (`-----`), which
the product could not take — one node parsed part 1 and dropped the rest. Putting the break in
the script itself keeps one paste, one node, and makes the clips visible where the creator wrote
them; the parser and grouping do the rest.

**Rejected.** Splitting a multi-part paste into sibling Script nodes (a new canvas mechanism for
what the script can say itself); a "Pack for <model>" picker on the Script node (a second source
of truth for the break, next to the script that already states it); keeping the 30s pack as the
only rule (the report).

**Refines.** D258.

**Originated →** QA bug log BUG-008 (`docs/qa/bugs.md`), 2026-09-16 / 2026-09-18.

### D274 — The voiceover is written into every multishot beat, in the model's own dialogue syntax; Kling audio defaults to native *(recorded 2026-09-18; supersedes D271, amends D267)*

**Decision.** `voiceoverRules(lineForm)` in `multishot-prompt-generate.ts` is in all three writers'
system prompts (`generate@7`, `kling@4`, `seedance@4`): every line of the script's voiceover is
written, verbatim, into the beat it is spoken over, as the named speaker's line or off-screen
narration, never on screen, and no line is dropped. Each writer supplies its vendor's own form —
Omni: plain prose ("A calm, clear off-screen voiceover says: …"); Kling: speaker then line,
delivery note only when it matters, short sentences ("An off-screen narrator says, in a calm, clear
tone, …"); Seedance: the `{}` dialogue marker with the language stated first
(`{English, off-screen voiceover: …}`). The user turn hands the VO over as lines to write. No model
is restricted: whether and how a model renders the speech (voice, lip-sync — Kling's Lip Sync API,
Seedance's `@Audio N`, the Character node D264–D266) is the video request's concern, handled there.
Kling's `audio` param defaults to `native` on all three Kling models, with the saving from `off`
stated beside the control.

**Why.** D271 sent the VO as "pacing context — do not quote it", on the reasoning that Omni cannot
fix a voice across generations. The operator's report: the generated Kling prompt carried no
voiceover at all. All three models generate speech from a line in the prompt — Omni's audio clause
already asks for "the spoken line", Kling's native audio doc writes lines per shot, Seedance marks
dialogue with `{}` — and each vendor documents its own syntax, so the writers use it. A clip
generated silent by default would throw the written lines away, hence the Kling default.

**Rejected.** A per-model `speaksLines` flag withholding the VO from Omni (operator: no
restriction — audio handling lives with the request); one generic `Voiceover: "…"` form for all
models (Seedance would read it as prose, not dialogue; Kling lip-syncs better with its documented
speaker-then-line form).

**Supersedes.** D271. **Amends.** D267 (default). **Originated →** operator report 2026-09-18.

### D275 — Adding a handle fetches its first snapshot from the new sub-tab, not the dialog *(recorded 2026-09-21; refines D252, D253; amends handle-performance §5)*

**Decision.** `POST …/performance/handles` stays a fast insert. The dialog closes on the
201 and selects the new sub-tab; `HandlePerformance` mounted with `fetchFirst` fires the
existing refresh route once, and its empty state reads "Fetching the first snapshot for
@handle — about ten seconds" with a spinner until it lands. No-data and provider errors
surface inline beside the Refresh button, as they already did. A handle re-added with
history (D253) is not re-scraped.

**Why.** D252 made enrolment a deliberate, visible, paid act — and it still is: the user
typed the handle and clicked Track. What was not deliberate was the second click the design
then demanded, on a Refresh button, to see anything at all. The empty state was written to
cover the gap between add and the 05:00 sweep; the gap itself has no purpose. One result
charge at add time is the same charge the sweep would have made that night. The first cut
ran the scrape inside the add request; the operator's report was that a modal spinner for
ten seconds "looks blocking", and it is — the tab is where the wait belongs, because the
tab is what the wait produces.

**Rejected.** Running the scrape inside the add request (a ten-second modal — reverted the
same day); a background Trigger task for the first fetch (adds the "how does the UI learn
it finished" problem when the refresh route already returns when done); keeping the manual
Refresh as the primary CTA (does not fix the finding); rolling the row back on `no-data`
(the handle may be temporarily blocked — D253 keeps history on unenrol for the same reason).

**Originated →** `2026-09-21-market-live-updates-design.md` §2.

### D277 — Kling corrects an out-of-range input image instead of letting the vendor reject it *(recorded 2026-09-21; extends the Seedance image-fitting precedent)*

**Decision.** `generateWithKling` runs every image it is about to send through
`fitKlingImages` (`providers/kling-images.ts`) before building `contents`. An image that
already meets Kling's published limits keeps its URL, untouched; only one that breaks them is
re-encoded and sent inline as a `data:image/jpeg;base64,…` URL. Frames are centre-cropped,
references are padded against their own edge colour. The crop/pad geometry now lives in
`providers/provider-images.ts`, parameterised by an `ImageLimits` record and shared with
Seedance, whose module keeps its public surface as a thin binding of its own limits.

**Why.** Staging run `run_06gc6cum56gtdfhlvjfs5a3j01` spent 35 seconds and two retries to die
with `Kling generation failed: Image aspect ratio is invalid`. The cause was one of five
references at 414×2048 — ratio 0.202, under the 0.4 floor. The vendor's message names no
image, so an operator holding five references cannot tell which one to fix, and nothing
upstream constrains image shape: the uploader accepts any image a canvas node holds. This is
the identical failure Seedance hit from the other side (ratio 2.62), and Kling's geometry
limits are *the same numbers* — aspect 0.4–2.5, both sides ≥300px — so one shared body rather
than a second copy that drifts. Two call sites is the repo's extraction threshold.

Two facts were settled against the live endpoint before this shipped, because the docs are
ambiguous or wrong on both. `contents[].url` accepts base64 **with or without** the
`data:image/...;base64,` prefix — an out-of-range payload in each form came back with this
same aspect-ratio error, which the vendor could only produce by decoding it. And webp, which
the docs omit from `.jpg/.jpeg/.png`, is decoded fine — same aspect error, not a format
error — so webp stays in `KLING_IMAGE_LIMITS.formats` and an ordinary webp reference keeps
its URL instead of being base64-inlined. Same precedence rule as `O1_VALID_DURATIONS`:
observed runtime behaviour wins over the doc table.

**Rejected.** Rejecting the request up front the way D97 rejects illegal *params* — an image's
shape is not something the operator chose from a control, it is whatever asset they attached,
so there is nothing for them to correct in the UI. Re-uploading the corrected image to GCS and
passing an https URL — certain to work, but it leaves derivative files in the client bucket
that no node owns, plus a path scheme and a cleanup story, to avoid a base64 payload the
vendor documents and we measured. A guessed maximum dimension — Kling publishes only the 50MB
cap, so `maxPx` is `Infinity` and no image is re-encoded that the vendor would have taken.
Converting every webp to jpeg — evidence says it is unnecessary, and it would inline most
references in a normal request.

**Refines.** D99, D100, D101.

**Originated →** this entry (traced from the run above; no separate design spec).

### D276 — Market subscribes to `moodboard_items` through Supabase Realtime *(recorded 2026-09-21; supersedes D269)*

**Decision.** `moodboard_items` gains `org_id` (trigger-maintained), an `org isolation`
SELECT policy and membership of `supabase_realtime` (migration 0040). The Market board holds
one org-wide channel and refetches, debounced 400 ms, when a row on one of its two boards
changes. The tile chip is unchanged and still derived from the fetched snapshot; D269's
recency gate on backlog `pending` rows stands.

**Why.** D269 declined Realtime as "the first-ever RLS policy on the market tables — a
security change." That was accurate and is no longer a reason: 0014, 0022 and 0030 have
since made `org_id` + org-isolation policy + publication membership the house pattern for
every table a browser watches, and `moodboard_items` was the only live-updated table not on
it. The alternative — subscribing to the Trigger.dev run — covers only the clip this browser
made in this session; it cannot see a colleague's clip, an extension clip, or a sweep repair.
The finding is "the tile does not update"; only a table subscription answers it for every
writer.

**Rejected.** Interval polling (still rejected — a socket that is silent when nothing changes
beats a timer that is not); Trigger.dev Realtime on the run id (partial coverage, new
dependency, token minting per clip); a `client_id` column and per-client channel (a second
denormalised column to maintain when the org channel plus a board-id filter costs nothing —
one open Market page is one channel either way).

**Refines.** D185, D264, D269 (superseded).

**Originated →** `2026-09-21-market-live-updates-design.md` §3.

### D264 — Media archiving is a background Trigger.dev task *(recorded 2026-09-11; builds on D185)*

**Decision.** The real media behind a Market / moodboard reference (the reel's mp4, the
pin's original) is downloaded and stored by a background task, `archive-reference`,
enqueued from inside `ingestReference`. The capture path keeps its D185 contract exactly —
classify, save the row, best-effort thumbnail, return — plus one enqueue that is wrapped in
try/catch and logged, never thrown. The task writes straight to Supabase and GCS and calls
no webhook.

**Why.** A moodboard item stored a URL, not a thing: playback was a live cross-origin
iframe and the media was never ours, so a deleted post left nothing behind and nothing to
feed a later AI pipeline. The binding constraint on doing it in the request is function
*duration*, not body size. Enqueuing from the one ingest funnel means Market and the
extension both inherit it and cannot drift. No webhook is simpler *and* testable from a dev
machine, where callback-based tasks never complete.

**Rejected.** Archiving inline in the POST (stalls the capture pill, risks the serverless
duration ceiling); enqueuing from the two routes instead of the shared funnel.

**Refines.** D185 (its "best-effort, never fail the capture" spirit extends to the enqueue).

**Originated →** `2026-09-11-market-media-archive-design.md` §5–§6.

### D265 — Archive state lives on `moodboard_items` *(recorded 2026-09-11)*

**Decision.** Migration `0039` adds `media_url`, `media_bytes`, `media_type`,
`archive_status` (`pending | downloading | ready | failed | skipped`, `text` + CHECK),
`archive_error`, `archive_attempts`, `archive_started_at` and `archived_at` to
`moodboard_items`, plus a partial index over the three non-terminal statuses for the
sweep. Existing rows default to `pending`.

**Why.** One item has at most one archive and the lifecycle is five states long, so a
second table buys nothing. Two timestamps because one cannot answer both "when did this
begin" (stuck detection) and "when did this finish". `text` + CHECK matches the `kind`
column beside it and, unlike a comment-only status, is actually enforced.

**Rejected.** A separate jobs table; reusing `generations` (its `node_id` is `NOT NULL` and
a market item is not a node); a Postgres enum.

**Originated →** `2026-09-11-market-media-archive-design.md` §4.

### D266 — Playback is archive-first, with no embed fallback *(recorded 2026-09-11)*

**Decision.** When `archive_status = 'ready'` the lightbox plays `media_url` through a
native `<video>` (or the image zoom for stills). Otherwise it shows the thumbnail, a
still-downloading state and an *Open source* link. Archivable kinds never fall back to the
platform embed. `embedUrlFor` survives only because `tiktok` and `link` are never archived
and the iframe is their sole player.

**Why.** A cross-origin iframe never reports that it went blank, so "fall back when the
embed fails" is not implementable — keeping embeds would mean shipping a durability claim
we cannot verify. Losing Instagram's caption/likes chrome in the lightbox is the accepted
cost.

**Rejected.** Embed-first with an archive fallback; archive-first with an embed fallback.

**Originated →** `2026-09-11-market-media-archive-design.md` §9.

### D267 — `pinterest` is a first-class `ReferenceKind` *(recorded 2026-09-11)*

**Decision.** `REFERENCE_KINDS` gains `pinterest`; `classifyUrl` matches the host **by
suffix** plus `/pin/<id>`; `KindBadge` gets an icon; the `kind` CHECK is replaced to admit
it. Still pins only — video pins are out of scope.

**Why.** The extension already clipped pins correctly, so capture was a step ahead of
storage and pins were landing as `link`, which the resolver cannot archive. Suffix matching
is load-bearing: real clipped pins use the regional host `in.pinterest.com`, which an
equality check silently misses.

**Rejected.** Leaving pins as `link`. **Known gap, deliberately not closed here:** rows
clipped before this decision stay `kind = 'link'` and archive as `skipped` forever;
reclassifying historical rows needs its own decision.

**Originated →** `2026-09-11-market-media-archive-design.md` §8, §16.

### D268 — One per-kind media ladder, free rungs before paid ones *(recorded 2026-09-11)*

**Decision.** `resolveMediaSource` in `src/lib/market/media.ts` is a single laddered
function. `image`/`gif`/`video` use the URL itself; `pinterest` uses og:image and probes
`/736x/` → `/originals/` across `jpg`, `png`, `webp`, falling back to the sized URL;
`instagram` calls `apify/instagram-scraper` on the single permalink (`videoUrl`, else
`displayUrl`); `youtube` calls `streamers/youtube-video-downloader` (`downloadedFileUrl`).
`tiktok` and `link` resolve to nothing and are marked `skipped`. A size ceiling makes an
oversized response a `failed` with a reason rather than an OOM.

**Why.** Half the kinds need no provider at all, and the Pinterest probe is a 7–10×
resolution gain for three free requests. Every field name was verified against live
endpoints first (spec §1) — including that an Apify row carrying an `error` key is a
failure, not an empty dataset, and that a `Range` header breaks Instagram downloads.

**Rejected.** A provider call for every kind; rewriting the Pinterest URL instead of
probing (the original's extension is unpredictable and the wrong one returns 403).

**Originated →** `2026-09-11-market-media-archive-design.md` §1, §7.

### D269 — No realtime and no polling in Market *(recorded 2026-09-11; Realtime half superseded by D276, polling rejection stands)*

**Decision.** Archive state reaches the UI only on the board refetch that `useMarket`
already performs after every `addReference`. The tile chip is derived from that snapshot:
`downloading` and freshly clipped `pending` rows read "Syncing", `failed` reads
"Retrying", `ready`/`skipped` and backlog `pending` rows show nothing.

**Why.** A team that keeps collecting keeps refreshing, so the behaviour being optimised
for is also the refresh mechanism. Realtime is not a hook here: `moodboard_items` is
outside the `supabase_realtime` publication and has zero RLS policies by design
(default-deny, service-role only), and it is two hops from an org — so realtime would mean
writing the first-ever RLS policy for the market tables, a security change. Recency gates
the `pending` chip because `0039` defaults the whole existing shelf to `pending`, and a
blanket chip would badge hundreds of tiles with activity that will not start until the
sweep reaches them.

**Rejected.** Supabase Realtime; interval polling; a chip on every `pending` row.

**Originated →** `2026-09-11-market-media-archive-design.md` §11.

### D270 — We move the bytes ourselves; the provider's direct-to-GCS option is declined *(recorded 2026-09-11)*

**Decision.** The archive task downloads from the provider's (usually expiring) URL and
uploads through `uploadMarketMedia()` to `clients/<clientId>/market/media/<itemId>.<ext>`.
The YouTube actor's `googleCloudServiceKey` / `googleCloudBucketName` inputs are not used.

**Why.** Taking the option would hand a third party write credentials to the bucket that
holds every client asset, and the object would bypass `paths.ts` naming and
`ownership.ts`. Instagram needs a download loop regardless, so it would also mean two
archival mechanisms with two failure modes for one feature. The deterministic,
`itemId`-keyed path makes a re-run overwrite rather than accumulate.

**Rejected.** Provider-side direct upload to our bucket.

**Originated →** `2026-09-11-market-media-archive-design.md` §6–§7.

### D271 — One nightly sweep is backfill, retry and stuck recovery *(recorded 2026-09-11)*

**Decision.** `trigger/archive-sweep.ts`, a `schedules.task`, re-queues rows that are
`pending` or `failed` with attempts under `MAX_ARCHIVE_ATTEMPTS`, and first moves any row
left `downloading` past `STUCK_ARCHIVE_MINUTES` to `failed` ("abandoned mid-download") so
the retry branch can pick it up. Per-row try/catch, as the handle sweep does.

**Why.** Because existing rows default to `pending`, the first sweep *is* the backfill —
no migration script. The same pass gives transient provider failures the retry the
thumbnail ladder never had, and heals a dropped `tasks.trigger` enqueue (which D264 only
logs). `reconcile-stuck-generations` cannot cover stuck archives: it keys off a
credit-ledger view and an archive reserves no credits.

**Rejected.** A one-off backfill script plus a separate retry mechanism; a dedicated
stuck-archive reconciler.

**Originated →** `2026-09-11-market-media-archive-design.md` §10.

### D272 — The archive task also backfills a missing thumbnail *(recorded 2026-09-11; spike-confirmed)*

**Decision.** When `thumbnail_url IS NULL` and the resolver's payload carried a still
(`displayUrl` for Instagram, the 736x og:image for Pinterest, the derived `i.ytimg.com`
URL for YouTube), the archive task re-hosts it and fills the column.

**Why.** The capture-time thumbnail ladder has no retry, so a clip that missed its
thumbnail wore a favicon card permanently — measured at 62 of 62 Instagram items on the
dev project and 9 of 88 on staging. The provider call that fetches the video already
carries the cover frame, so the repair costs one extra upload on a call already being made.

**Rejected.** Treating broken thumbnails as a separate fix with its own retry path.

**Refines.** D185 (the thumbnail stays best-effort at capture; this is its only retry).

**Originated →** `2026-09-11-market-media-archive-design.md` §1.0, §6.

### D273 — The multishot writer SELECTS a `cutId`, it never transcribes one *(recorded 2026-09-21)*

**Decision.** The whole-sequence plan schema is built per request by
`planSchemaForCuts(cutIds)`, which `enum`-constrains `beats[].cutId` to the node's own cut
ids. The route sends that instead of the writer's static `spec.schema`. The identity check
in `parsePlan` stays, as a backstop for the merge and stored-plan paths.

**Why.** Cut ids are `crypto.randomUUID()`, and the schema said only `type: "string"`, so
six 36-character ids were held together by the instruction "echoing that shot's `cutId`
EXACTLY as provided". A single slipped character rejected the WHOLE plan — "The writer
referenced a shot that isn't in this node." — at full price, intermittently, and no amount
of further prose could fix it. `enum` moves the guarantee into constrained decoding: the
model cannot emit an id that is not the node's, so the failure becomes unrepresentable
rather than caught.

**Rejected.** A short "shot uid" alias namespace (`s1`…`sN`) mapped back to real ids at the
route boundary — id LENGTH stops mattering once the model selects rather than types, so it
would buy only prompt legibility in exchange for a second id namespace to drift at.
Also rejected: keying `beats` as an object with one required property per cut id, which
would additionally make "the plan does not cover every shot" unrepresentable — it changes
the returned shape on the money path and could not be verified against the live API without
spending, so it is the fallback if that sibling error ever shows up in practice.

**Refines.** D238 (the plan JSON shape still does not vary by model — only this one leaf is
narrowed per request, and it is derived from `MULTISHOT_PLAN_SCHEMA`, with a test asserting
every writer still answers against that object).

**Originated →** operator report 2026-09-21 (frequent multishot generation failures).

### D278 — A scene is a generation; the script is not packed to a model *(recorded 2026-09-23)*

**Decision.** Grouping v3 (`scenesAsGenerations`) gives every parsed scene its own generation:
no greedy packing, no trailing rebalance, no floor clamp, and no clip-boundary rule. script-parse
v9 reads one row per scene in the vocabulary real scripts use (`Scene 3 — How to Use | 10–18 sec`,
`VO + Text Overlay:`), and a montage inside a scene stays one row. A scene longer than any model's
window is reported by `overCeiling`, never split. The Script node shows seconds only for a
multishot generation, and that control writes `duration_seconds`. `deriveShotDuration` no longer
clamps to Omni's 3–10s window. The shot row's length control now writes both `duration_seconds`
and the `duration` label in the same edit, so the two can no longer disagree.

**Why.** Packing sized generations to `PACK_CEILING_SECONDS` — the widest window any multishot
model publishes — so a six-scene 35-second script arrived shaped by Seedance, and CLIP headings
(D273) existed only to fight that packing. The operator: "no need to do seedance specific parsing
when more than 15s like that, just parse. If they want to do 30s continuous take it will be in
script, they will mention it." Separately, the duration control edited the free-text `duration`
label while every consumer read `duration_seconds`, so a timing edit changed nothing — and the
seconds were displayed most prominently in the one mode (single take) where they could not be
tuned.

**Rejected.** Splitting a montage inside a scene into cuts (the parser deciding where the cuts
fall, which is the operator's call); removing the `clip` field and its help chapter (it is now
inert, and removing it rewrites documentation for no behaviour); renaming Shot to Scene across the
UI (a vocabulary change far wider than this problem).

**Not migrated.** v1 and v2 canvases keep their packed generations and their multishot
recommendations until they are re-parsed. `PACK_CEILING_SECONDS` survives as the number the
over-limit message quotes.

**Refines.** D257, D258, D259, D273. **Originated →**
`docs/superpowers/specs/2026-09-23-scene-parse-and-script-ui-design.md`.

### D281 — Reference images are identity-only unless the operator's Direction says otherwise *(recorded 2026-09-24)*

**Decision.** The Multishot Prompt node regains a sequence-level Direction box (the existing
`instruction` field) in which the operator @-mentions references and says what each is for. The
route labels each attached image `Reference image N:` and resolves the Direction's chips to
`reference image N (name)` over the same roster (`refEntriesOf`). Both writers share a rule: a
reference carries identity only — never its backdrop, studio light, angle or framing — unless the
Direction names it as the source of the look.

**Why.** A three-angle character turnaround on a grey seamless was read as the location, and the
plan arrived on a light studio background. D262 already forbade deriving look from references, in
one sentence; the images arrived unnumbered and the operator had nowhere to say what each was for,
so the writer guessed.

**Rejected.** Per-reference role pickers (Subject / Product / Look) — a second control for what one
free-text box with mentions covers; revisit if operators keep typing the same roles. A prompt-only
fix — still guesswork without a way to point at a specific image; kept as the backstop instead.

**Refines.** D233, D262. **Originated →**
`docs/superpowers/specs/2026-09-24-multishot-reference-direction-design.md`.

### D282 — Voice change runs in a child task; the original is stored before it runs *(recorded 2026-09-24)*

**Decision.** An optional `voiceId` on the Video Gen node re-voices the generated clip with
ElevenLabs speech-to-speech. `video-generate` generates, stores the original in GCS through a
signed PUT URL minted by the route, then calls a separate `video-revoice` task with
`triggerAndWait` (ffmpeg extract → ElevenLabs → ffmpeg mux → signed PUT). The node gets one
version: the re-voiced video, or the original with a "voice change failed" note. The voice cost
($0.12/min) is reserved with the video and settled only when applied. The picker lists every voice
on the ElevenLabs account, live from `GET /v1/voices`.

**Why.** `video-generate` retries (maxAttempts 2); an ElevenLabs error thrown inside it would
regenerate — and re-pay for — the video. A child task retries the voice step alone. Storing the
original first makes the fallback free. Signed PUT URLs let the task write to GCS without GCS
credentials in Trigger.dev. `video-revoice` caps its queue at `concurrencyLimit: 2` to match the
ElevenLabs Free plan's concurrent speech-to-speech limit, and its `maxDuration: 120` ×
`retry.maxAttempts: 2` (aborting immediately on non-retryable 4xx/no-audio failures) keeps every
attempt inside the 15-minute stuck-reservation sweep.

**Rejected.** Voice step inline in `video-generate` — one careless throw pays for the video twice.
Voice step in the webhook (`completeGeneration`) — needs ffmpeg on Vercel and a long-running
webhook request. Keeping both original and re-voiced as versions — doubles version history for no
decision the operator makes. A hard-coded voice list — needs a deploy per new voice.

**Originated →** `docs/superpowers/specs/2026-09-24-elevenlabs-voice-change-design.md`.

### D283 — Voice picker browses the account and the ElevenLabs Voice Library *(recorded 2026-09-25; refines D282)*

**Decision.** The Video Gen voice control becomes a rich popover with two tabs. **My voices**
loads every account voice from `GET /v2/voices` (all pages, cached 5 min) and searches/filters it
in the browser. **Voice Library** pages `GET /v1/shared-voices` 30 at a time with ElevenLabs'
own search and filters (infinite scroll). Picking a Library voice saves it to the account
(`POST /v1/voices/add/{public_user_id}/{voice_id}`) and selects the returned account id. Every
row has inline preview; one plays at a time. The node resolves its selected voice with a
single-voice lookup (`/v2/voices?voice_ids=`), which also replaces D282's full-list check in the
generate route. Voices with a legacy custom rate show an `N×` badge and are reserved/settled with
that multiplier — if a live check shows the multiplier doesn't survive saving, they are hidden
instead (`include_custom_rates=false`). Final-fixes update (same day): Library picks select
optimistically and save in the background, reconciling or reverting when the save settles;
Library voices don't use ElevenLabs' custom-voice slots, so this never risks running out of them.

**Why.** 21 account voices vs ~18,000 Library voices (checked live 2026-09-25). A live test showed
Library voices work for speech-to-speech on this account, saved or not. Loading all account voices
makes filtering instant and exact (`/v2/voices` has no gender/age/accent filters); the Library is
too large for that. Saving makes the voice visible to the whole team and resolvable by the same
single lookup the route uses. `/v2/voices` is the current list endpoint; D282 used `/v1/voices`.

**Rejected.** A full-screen voice-browser dialog — heavier for a quick pick. Upgrading the
`Select` — can't hold tabs, filters or per-row playback. Infinite scroll for My voices — slower and
inexact for 21 voices. Using Library voices without saving — every generation would need a Library
lookup to validate and price the voice. Reading the plan tier to gate the Library tab — the key
has no user-read permission (401).

**Refines.** D282. **Originated →** `docs/superpowers/specs/2026-09-25-voice-picker-library-design.md`.

### D284 — Voice change is a version action, not a generation option *(recorded 2026-09-25; supersedes D282's generate-time voice and D283's popover)*

**Decision.** Generate produces plain video again. A **Change voice** toggle on the Video Gen
focus view turns the centre into a workspace — the D283 voice browser as a full panel plus every
timing-safe ElevenLabs speech-to-speech setting (stability, similarity, style, speaker boost,
background-noise removal, model, seed; not speed). Applying re-voices a chosen version's
**original model audio** in a `video-voice-change` job and appends a **new version**
(`inputs_used.voiceChange` records base/root version, voice, settings, drift); the source version
is untouched. It is billed as its own `voice` generation — voice cost × multiplier only. A sync
check (source vs returned audio, > 0.25 s drift) fails the job and refunds rather than create an
out-of-sync version.

**Why.** Re-voicing every draft spends on takes nobody keeps and hides the voice behind a
dropdown; operators decide on voice only after they like a take. A separate version keeps the
original and the voice's provenance side by side, and always starting from the original audio
avoids stacking conversion loss.

**Rejected.** Keeping generate-time voice alongside — two paths to the same result, and the
wasteful one would stay the default. Overwriting the source version's output — loses the original.
Converting an already-converted voice — quality degrades with each hop. Exposing speed — breaks lip
sync.

**Supersedes.** D282 (generate-time voice; the `video-revoice` internals, ffmpeg helpers and
billing plumbing are reused), D283 (the popover trigger; catalog, routes and browser are reused).
**Originated →** `docs/superpowers/specs/2026-09-25-change-voice-workspace-design.md`.

### D285 — Seedream 5.0 image models on a direct Ark client, billed per image *(recorded 2026-09-28)*

**Decision.** Seedream 5.0 Lite and Pro join the image-gen picker as a third provider group
(`seedream:*`) beside OpenAI and Gemini, for Generate and Edit. A small `fetch` client
(`image-gen/providers/seedream.ts`) calls Ark's synchronous `/images/generations` with the
Seedance host and `BYTEPLUS_API_KEY`. We send an explicit `WxH` from the vendor's resolution x
ratio table (not a bare resolution level), `png`, `b64_json`, `watermark: false`, one image. Edit
targets regions from the prompt text (D38); no mask. `ImageGenResult` gains an optional `costUsd`:
Seedream bills per image (Lite $0.035 flat; Pro $0.045 up to 1.5K, $0.09 at 2K, plus $0.003 per
reference after the first), so the provider reports the exact charge and the route settles on it
ahead of the token formula. The resolution param is named `image_size` so the shared estimate path
prices it unchanged. The default model is unchanged.

**Why.** Ark's endpoint is OpenAI-shaped, but our OpenAI provider carries `sharp` and mask
handling that don't apply. An explicit size keeps a 9:16 reel 9:16 whatever the prompt says, at
the same pixels the model would have chosen. Base64 avoids the 24-hour result URL. Per-image
pricing is exact, so tokens would only approximate it.

**Rejected.** The OpenAI SDK with a swapped base URL (its mask and edit paths would have to be
fenced off). Size by resolution level with the ratio in the prompt (the vendor's recommended
form, but the ratio then depends on the prompt writer). Pro's `<bbox>` interactive editing,
layer decomposition, batch output and a Seedream-specific prompt writer are deferred, not
rejected. Seedream 5.0 Flash waits for a confirmed BytePlus model ID and price.
**Originated →** `docs/superpowers/specs/2026-09-19-seedream-5-image-models-design.md`.

### D286 — The parser suggests cuts inside a scene; they apply only when multishot is turned on *(recorded 2026-09-29; refines D278)*

**Decision.** script-parse v10 gives every scene row a hidden `beats` list — the scene's suggested
cuts — plus a `beatsFor` fingerprint of the row it was split from. It splits only where the script
signals cuts (montage, "A → B → C", "quick cuts of…", "cut to", separate setups); a continuous
scene is one beat. The row itself is unchanged (still one row per scene), and the Script node
never renders beats. Under grouping v3, `recommendMultishot` is `beats.length > 1`. Turning
multishot on builds the cuts from the beats; when the row was edited since the split (fingerprint
mismatch) or predates v10, the toggle first calls `POST /api/nodes/:id/split-scene` for that one
scene. A re-split is cached on the Script node's own data (`sceneBeats`, keyed by fingerprint), not
written into `parsed` — that is the active version's output (D19), and rewriting it would reseed
the focus view's unsaved draft. The split rules are one shared constant (`SCENE_SPLIT_RULES`) used
by both prompts. A stale split still drives the badge but never becomes cuts; no call runs on edit.
**Voiceover across cuts:** beats are visual only; when a scene is split, ALL its lines span the
sequence — stored once as `MultishotNodeData.sequenceVoiceover` and rendered once in the prompt
header (`Across every shot — …`), never split and never parked on one short cut. The split rules
carry worked examples: with only "quick cuts of" listed, the operator's "Handheld cuts — A, B, C"
came back as one beat 3/3 runs; with them, all five scenes of that script split correctly 15/15
(script-parse v11).

**Why.** Under v3 a flip to multishot produced one cut, so the operator split every montage by
hand, and the recommendation was hard-coded off because its only signal (a generation spanning
several rows) could no longer occur. The operator: "when toggled to multishot you need to split
them as separate shots; right now the user does it manually … have an internal thing, and if an
edit happens re-parse that particular scene only." On VO: "I can't share the voice to split 1s
and all" — under D267 a scene-long line would land on one short cut; then "by default have the
VO at sequence level".

**Rejected.** Tying a line to one beat when the script times it to that visual (first draft —
dropped the same day for the simpler sequence-level default; the operator can still put a line on
one cut by hand); keeping every line per cut (the D267 behaviour that produces the rushed line); splitting a line's
text across cuts. A director-style split of long continuous action into camera beats (the parser making
editing choices the script did not); splitting to fit a model's window (D278's reason for dropping
packing); re-splitting on every edit commit (a call per edit for a badge); a lazy-only badge that
goes quiet after any edit.

**Refines.** D278 — reverses its rejection of "splitting a montage inside a scene into cuts", but
only as a suggestion applied at the operator's toggle. D267 — a split scene's lines live on the
node as sequence voiceover; a cut's own `voiceover` holds only lines the operator adds to it. **Originated →**
`docs/superpowers/specs/2026-09-29-scene-beats-multishot-design.md`.

### D287 — Avatars are a client-level library, and the record is the source of truth *(recorded 2026-09-30; amended the same day)*

**Decision.** A person is a row in `client_avatars`, owned by one client: a front image, a profile
sheet, an optional voice declaration and an optional story. It is made and edited in a full-page
Avatar Studio at `/clients/[id]/avatars`. There is one current version and no history. Delete
archives: the avatar leaves the library and pickers, and nothing is removed.

**Why.** The handoff design (`2026-09-22-seedream-seedance-handoff.md`) makes the avatar a
persistent client asset holding only what is true of the person wherever they appear — belongs to
the client not a canvas, always the latest, cannot be deleted. Nothing held that, and there was
no place to make one. One record per client means one improvement reaches every canvas.

**Rejected.** The library as templates copied into standalone nodes (edits do not propagate). The
per-shot Character node of D264–D266 as the route for avatars (the handoff design attaches one
avatar per reel to the Script node and derives the engine from its kind — see D290). Creation in
a dialog (two dialog mockups were rejected in design: generation batches, a sheet step and a
voice picker do not fit one). Hard delete (canvases keep no snapshot to fall back on).

**Amended.** The first recording made the D264 Character node point at the avatar and keyed Kling
elements on it. That followed from not having read the handoff design; phase 2 follows that
design instead.
**Originated →** `docs/superpowers/specs/2026-09-29-client-avatars-design.md` §2–5.

### D288 — An avatar is a front image plus a three-view profile sheet generated from it *(recorded 2026-09-30; amended the same day; **sheet SUPERSEDED by D340** (four views))*

**Decision.** `ready` requires a name, a front image and a current profile sheet. The sheet is one
16:9 image showing three views of the person — front, side profile, back — generated from the
front image by an image-edit model when the operator clicks Generate; the operator may
regenerate it or upload their own. A later change of front marks the sheet stale and never
regenerates it silently.

**Why.** The handoff design's avatar is a base face plus a model sheet of several angles, made
by Nano Banana from whichever face it starts with; requiring both gives every engine the same
identity reference. Operators sometimes bring their own sheet, so generation is a click, not an
automatic run that spends credits unasked.

**Rejected.** Sheet optional (an avatar would then give engines a single angle). Operator uploads
both (Describe cannot work). Four views including three-quarter (the first recording; the
operator asked for three). Generating the sheet automatically as soon as a front exists (the
first recording; spends credits on a sheet the operator may already have). Front and sheet as a
matched text-only pair in one Seedream call (weaker identity match).

**Originated →** `2026-09-29-client-avatars-design.md` §4.2, §4.4.

### D289 — Person type follows the front image's source; a real person needs a consent record *(recorded 2026-09-30; amended twice the same day)*

**Decision.** `front` and `sheet` each carry a `source`: `upload` (filename, who, when) or
`generated` (model, text or edit, prompt, generation time, generation id). The avatar's
`person_type` is derived from the front image's source whenever the front is set: uploaded is
`specific`, generated is `generic`. The operator is never asked whether the person is real. For
an uploaded front the operator ticks one statement — "I have this person's permission to use
their likeness" — and the server records `likeness_consent_by` and `likeness_consent_at`.
Replacing the front clears the consent. An uploaded-front avatar cannot become `ready` without it. Consent is bound to the photo it was
given for: the request carries the front image's URL, the server refuses a mismatch, and the
write is conditioned on that URL (`updateAvatar(…, { ifFrontUrl })`; `null` means "still no
front"), answering 409 if the front changed mid-request. The same precondition guards the
front-pick and sheet writes (D291).

**Why.** Provenance decides the engine (D290) and cannot be reconstructed later. The handoff
design requires a consent record for a real likeness: who agreed, and when. The first build asked
"Is this a real person?" on every upload; the operator removed the question the day it shipped —
uploads are, in practice, real people — and kept the consent. Deriving the type errs strict: an
uploaded fictional face is filed as `specific` and asked for consent.

**Rejected.** A declared person type (built, then removed — a question on every upload for an
answer that rarely varies). No consent record at all (built for an hour; contradicts the handoff
design). A free-text note (not queryable, not enforceable).

**Originated →** `2026-09-29-client-avatars-design.md` §3.2–3.3.

### D290 — The avatar's kind decides the engine; Seedance gets Seedream faces with no freshness check *(recorded 2026-09-30; amended the same day; extends D285)*

**Decision.** Nothing about the engine is stored on the avatar. A generated (`generic`) avatar
runs on Seedance (30 s ceiling); a real-person (`specific`) avatar runs on Gemini Omni (10 s).
Kling and Veo are not used for avatars. A generated avatar's face must come from the non-pro
Seedream 5.0 model, whose id is read from `GET /api/v3/models`. The generated source records the
generation time, the model and the vendor's original URL as insurance; nothing reads them at
generation time, and there is no expiry date, badge or age check.

**Why.** Seedance refuses a real face and, of the image models, accepts only non-pro Seedream 5.0
faces; Omni animates an uploaded face when Google's two safety gates pass. The vendor documents
"original outputs, 30 days", but a probe on 2026-09-24 sent a byte-identical copy from our own
bucket and Seedance accepted it — the evidence fits a real-likeness detector, not a provenance
check (handoff spec §0.1 finding 1, which deleted the planned freshness build).

**Rejected.** A computed `seedanceEligibility` with a 30-day expiry and a "Seedance until {date}"
badge (the first recording of this entry — written from the vendor's doc before the handoff
spec's probe was read; it rebuilt what that spec deleted). The private virtual portrait library
(needs paid Advanced Creation Rights; unnecessary while generated faces pass). Choosing the
engine on the avatar or the node (a second copy of a fact the kind already states).

**Open.** Whether Seedance accepts the Nano Banana sheet of a Seedream face is untested; until it
is, Seedance gets the front image only.
**Extends.** D285.
**Originated →** `2026-09-29-client-avatars-design.md` §8; `2026-09-22-seedream-seedance-handoff.md` §0.1.

### D291 — Studio generations bill through the existing ledger; a generation belongs to a node or an avatar *(recorded 2026-09-30)*

**Decision.** `generations.node_id` becomes nullable and the table gains `avatar_id`, with a check
that one of them is set. Each Studio image is one generation — a batch of four is four
requests and four rows — reserve, run, settle on the provider's cost or refund. The spend shown
on the avatar is read back from the server, never summed in the browser. Generate controls show the estimate from `image-gen/estimate.ts`
via `usdToFinalCredits`.

**Why.** The monthly cap, refunds, the stuck-reservation sweep, the admin table and org breakdowns
all key on `generations`. Reusing it gives avatars every one of them for one relaxed constraint.

**Rejected.** A separate `avatar_generations` table and ledger path (duplicates reservation and
sweep logic). A hidden per-client node to hang generations on (a fake node every canvas query
would have to skip).

**Originated →** `2026-09-29-client-avatars-design.md` §3.5, §7.

### D292 — Voices are scoped to a client; one shared picker gains Clone *(recorded 2026-09-30; refines D283, D284)*

**Decision.** `client_voices` records which ElevenLabs account voices belong to which client. The
voice picker moves to `src/components/voice/`, takes a `clientId`, and its first tab becomes
**This client** (that client's voices plus stock voices). A **+ Clone voice** action in the dialog
header runs Instant Voice Clone behind a required consent tick and names the voice
`{client} · {name}`. Voices are removed only by an explicit action, and only when no non-archived
avatar uses them.

**Why.** One ElevenLabs account serves every client, so D283's "My voices" showed one client's
clones to all. Two consumers (Studio, Change voice) is the point at which the picker is extracted.

**Rejected.** An ElevenLabs sub-account per client (plan and key management per client).
Auto-deleting a voice when its avatar is archived (archived avatars stay on canvases that may
still be re-voiced). Voice Design (not needed now).

**As built (2026-09-30).** The picker takes an optional `clientId` and only the Avatar Studio
passes one. Change voice on Video Gen still lists the whole account: voices chosen there before
this, or cloned by hand, are recorded for no client, and scoping it now would hide them. The
picker files also stay under `components/nodes/video-gen-*` for now. Both are follow-ups, not
reversals. Removal deletes the ElevenLabs voice only when no other client has it recorded.

**Refines.** D283, D284.
**Originated →** `2026-09-29-client-avatars-design.md` §6.

### D293 — The avatar declares a voice; ElevenLabs costs are not billed yet *(recorded 2026-09-30; amended the same day)*

**Decision.** An avatar carries one voice declaration: native (the engine's own voice), anchor
(the audio of the first clip the operator likes, carried forward as `reference_audio`) or a named
ElevenLabs voice with its settings, applied by re-voicing after generation (D282–D284). Native
and anchor exist only for generated avatars on Seedance; a real-person avatar on Omni, which takes
no audio input, has a named voice only. Cloning and library saves are not charged in credits in
Phase 1.

**Why.** The handoff design: the avatar declares, every generation realises, and the operator
never manages an mp3. Re-voicing works on either engine for about a cent a clip. The ElevenLabs
costs are small and pricing them needs its own pass.

**Rejected.** A synthesised ~20 s sample stored per avatar for Kling's voice input (the first
recording of this entry; avatars do not run on Kling — D290). Voice as a per-clip choice in the
Video Gen focus view (today's shape; consistency becomes operator discipline).

**As built (2026-09-30).** Native and named are built; the declaration is set through its own
route and stored as a snapshot on the avatar, conditioned on the front image that decided what
was allowed. A front change that makes the avatar a real person drops a native voice. Anchor is
deferred: it needs a generated clip, so it arrives with canvas use.

**Deferred.** Billing ElevenLabs usage in credits. The anchor declaration.
**Originated →** `2026-09-29-client-avatars-design.md` §6.3, §7.3.

### D294 — An avatar's voice can be previewed as a short talking clip *(recorded 2026-09-30)*

**Decision.** In the Studio's Voice step, an avatar with a named voice has **Generate preview**:
Gemini Omni Flash animates the front image speaking one editable line (6 s, 720p, 9:16), and the
clip's voice is then replaced with the avatar's ElevenLabs voice by speech-to-speech — the Change
voice steps (D282–D284), so the timing and the lip-sync are the clip's own. The preview is one
avatar-owned video `generations` row (`inputs_snapshot.slot = "voice-preview"`); no table and
no migration. A background task (`avatar-voice-preview`) does both halves and reports through
the generation webhook, where `completeGeneration` gains one branch for it. Credits for both
halves are reserved up front and settled on success; any failure refunds the whole reservation.
A preview is marked out of date once the avatar's voice or front image differs from the ones it
was made with.

**Why.** The ElevenLabs sample on a voice says how the voice sounds, not how it sounds on this
face. The operator should hear and see the pairing before spending on real videos. Omni is the
engine for real-person avatars already (D290) and accepts any front image, so one engine covers
both kinds. Re-voicing an Omni clip is exactly what a real-person avatar's videos will do, so the
preview is a faithful sample of the production path rather than a separate trick.

**Rejected.** Text-to-speech plus a lip-sync model (a second vendor and a second look; the
preview would not resemble the videos). Seedance for generated avatars (2.3× the price, and the
point of the preview is the named voice, which is applied the same way on either engine). A
`preview` column on the avatar (a second record of something the generation already holds).
Running it inside the request like the Studio's images (a clip plus a voice change does not fit
a request; the canvas already runs both as tasks). Charging for the Omni half when the voice
change fails (the operator has nothing to play; the cost is absorbed).

**Known limits.** Google can refuse a real person's face; its message is shown and nothing is
charged. One task attempt: a retry would pay for the clip again, so only the voice change is
retried, against the same clip. Only named voices can be previewed; "the engine's own voice" has
nothing to apply.

**Amended (2026-09-30).** The preview has two modes, one per declaration: a named voice is heard
through Omni plus a re-voice (as above), and the engine's own voice is heard through Seedance,
whose audio is then kept as the avatar's voice reference (D296). There is no preview until a voice
is declared — the declaration is what picks the engine.

**Refines.** D284 (the re-voice steps, reused unchanged), D291 (a generation owned by an avatar
may now be a video), D293.
**Originated →** `2026-09-29-client-avatars-design.md` §6.6.

### D295 — The profile sheet and the voice are optional; only a name, a front image and consent make an avatar ready *(recorded 2026-09-30)*

**Decision.** `avatarReadinessGaps` keeps `name`, `front` and `consent`. The profile sheet and the
voice declaration no longer block **Save**: the card shows the sheet as Optional, Out of date or
Added, and the step, its tab and its generate control are unchanged.

**Why.** The sheet is produced by editing the front image, and Seedance refuses an edited image as
a reference (D290, handoff §3.3). So a sheet can never be a production input on the lane these
avatars are built for — it is a reference document for the people working on the client, and
requiring one held back avatars that were ready to use. The voice was already optional in the UI;
this makes the readiness rule say so.

**Rejected.** Hiding the sheet step behind a disclosure (a bigger UI change for a step that is
still useful). Removing sheet generation altogether (throws away working code and the sheet's
value to humans). Keeping the sheet required for a *generated* avatar only (two readiness rules to
explain, for no gain).

**Refines.** D287, D288.
**Originated →** `2026-09-29-client-avatars-design.md` §4.2, §4.4.

### D296 — A native preview's own voice is extracted and kept as the avatar's `reference_audio` *(recorded 2026-09-30)*

**Decision.** This builds the anchor declaration D293 deferred. When an avatar declares the
engine's own voice, its preview is a Seedance 2.5 clip (5 s, 480p) generated from the front image;
the task stores the clip, extracts its audio to a mono 24 kHz mp3 with the bench's ffmpeg flags,
stores that beside the clip, and the generation webhook records it on `client_avatars.voice_sample`
(the column migration 0041 already added — no migration). `buildSeedanceContent()` gains the
`role: "reference_audio"` part, so later Seedance generations send the sample and the avatar keeps
one voice. Regenerating replaces the sample; a front change that makes the avatar a real person
drops the native declaration and the sample together.

**Why.** Seedance invents a fresh voice per clip, so a reel would be one face in several voices —
the handoff spec calls the anchor "a port, not a design" (§6.4), already proven in the UGC bench.
Extracting the audio rather than re-sending the clip is what makes it free: audio is outside
Seedance's token formula, while a reference video would add its own duration to the bill. It also
gives a generated avatar a voice with no ElevenLabs cost at all.

**Rejected.** A separate route and task for the sample (90% the same flow as the preview, and a
second paid concept to explain). Extracting on demand inside the API route, the bench's own shape
(needs `ffmpeg-static` traced into the Next.js runtime and pushes the whole video through a
serverless function again; "Regenerate" already covers auditioning at the same price). Storing the
mp3 as a base64 data URL as the bench does (the product has GCS). Making the preview declare
native by itself when no voice is set (the operator should say what they want to hear first —
operator decision).

**Known limits.** The vendor warns the generated voice can "differ significantly" from the
reference; the written voice description that mitigates it belongs to the canvas lane. Nothing
passes the reference yet — the provider accepts it, the canvas sends it in Phase 2. The anchor has
still never been measured on a real generation (handoff §7).

**Refines.** D290 (the engine follows the avatar's kind), D293 (its deferred anchor), D294.
**Originated →** `2026-09-29-client-avatars-design.md` §6.6, §6.7.

### D297 — The Avatar Studio is a five-step side stepper; lifecycle actions appear only when their object exists *(recorded 2026-09-30)*

**Decision.** The Studio becomes three columns: a side stepper (Look → Profile sheet → Voice →
Preview → Name & save), the step's panel with a footer pinned to its bottom, and a summary card.
The footer has Back and **one** primary `Continue to {next step}`, which on an optional step is
also how it is skipped. Look is always open; the rest open once Look is done; a saved avatar opens
with all five open. The name is the page title, edited in place, and is asked for on the last
step; name and story save as the operator types, and **Save to library** is the only deliberate
save. Preview moves out of the Voice step into its own. Lifecycle actions follow what exists: a new
avatar has no menu, a draft's ⋯ menu offers **Discard draft** (an archive, through the existing
route), an avatar in the library offers **Archive**. "Runs on" becomes **Works with**, the names of
the models the face can be used with: a Seedream face works with Seedance, Gemini Omni, Kling and
Veo; any other generated face with all but Seedance; a real person's photo with Gemini Omni and
Kling. Kling takes the front image as a plain reference, as Omni does.

**Why.** Operator review of the first Studio (2026-09-30): the Archive button showed on an avatar
nobody had saved — the draft row exists from the first Generate, because it owns the spent
credits, and the button rendered whenever the row did; the steps had no Back or Next where the
work happens; and the name field sat in a side card, reading as an afterthought. Wizard guidance
(NN/G, PatternFly) asks for a visible list of steps with the current one marked, descriptive
Next labels, Back always available, and a way to leave midway and resume — which drafts already
are. In the second round the operator cut the Skip button (it did exactly what Continue did) and
the per-model table (too technical for the people using the Studio), and chose the side stepper
over a top one, because the summary card stays in view.

**Rejected.** A top stepper with the summary folded into the last step (loses sight of the face
and voice while working). Skip beside Continue (two buttons, one behaviour). A per-model table of
how the face goes in, voice handling and clip length (kept in the spec for the canvas lane, not
shown). Hard-deleting a discarded draft (a second deletion path, and the ledger rows need their
avatar). Offering Veo to a real person (Google may refuse the face by region; a names-only list
cannot hedge). Removing sheet generation (the operator kept it, optional).

**Refines.** D287 (the Studio), D290 (the engine no longer follows the kind alone — the face
decides which models an avatar works with), D294 (the preview becomes a step), D295.
**Originated →** `2026-09-29-client-avatars-design.md` §4, §8, §10. Mockup:
https://claude.ai/artifact/6Mg4qUZ5Ptw61HAxV6SxDR.

### D298 — An avatar reaches the canvas as a node that presents a script; the node holds only the avatar's id *(recorded 2026-10-01)*

**Decision.** Avatars come to the canvas in two parts. Part 1: the gallery gains an **Avatars**
tab listing the client's saved avatars; a tile drags onto the canvas as an **Avatar node**
(`type: "avatar"`, `data: { avatarId }`), or onto a Script node already connected to it.
`avatar → script` is the node's only connection, and a script has **one presenter** — a second
replaces the first. The Script shows its presenter — a row on its card (a dashed **+ Presenter**
chip once parsed) and a block in its focus view with Change and Remove — read from the edge.
**The presenter does not touch the parse.** Clicking the node opens a
**read-only focus view** with the latest preview clip and the references (front, sheet, voice,
story, works-with). Part 2 — shots and video nodes using the face and the voice — reaches the
presenter through the script that created each shot; part 1 copies nothing onto shots.

**Why.** The client-avatars design always meant one avatar per reel, attached to the Script
before shots are grouped (its §1). A node rather than a picker keeps the presenter visible in the
graph, which part 2 has to read. Holding only the id keeps one truth: a voice or face changed in
the Studio reaches every canvas without re-dropping, and the parse reads what the database says.
Read-only keeps consent, credits and staleness in one place, the Studio.

**Amended (2026-10-01, same day).** The first recording had the parse write on-camera lines for
the presenter. Withdrawn in review: the usual order is to parse a script and then cast it, so the
presenter must not depend on, or change, the parse. It is shown on the Script and used by part 2.
Parts 1 and 2 are designed now and built back to back, because part 1 alone shows a presenter
that nothing uses.

**Rejected.** A snapshot of the avatar copied into the node (Studio edits would never reach the
canvas; two copies drift). A "Presenter" picker inside the Script node (hides the presenter from
the graph). Connecting avatars straight to Image Gen / Video Gen in part 1 (those nodes do not
yet know what to do with a voice or the model rules — part 2). Several presenters per script
(every shot would need to know which face is on screen; deferred until a dialogue reel needs it).
A presenter brief in the parse prompt (the first recording — withdrawn; casting follows parsing).
Editing the avatar from the canvas focus view (a second place to edit the same thing).

**Refines.** D287 (the library), D294/D296 (the preview the focus view shows), D297 (works-with).
**Originated →** `2026-10-01-avatars-on-canvas-design.md`.

### D299 — The presenter reaches a shot through the node that writes its prompt; Seedance gets the voice as audio, others a pre-selected Edit voice *(recorded 2026-10-01)*

**Decision.** A shot's presenter is found by walking from its prompt-writing node (Prompt,
Motion Prompt, Multishot Prompt) up to the Shot or Multishot, its script, and the script's avatar.
That prompt node carries an **In this shot** switch — on by default when the shot has an on-camera
line (a VO line whose speaker is not "narrator"), the operator's choice stored and winning — and
Image Gen and Video Gen follow it. With it on, the presenter's front image joins the prompt's
reference roster as "Presenter: {name}", so the writer names them and the still and the video
receive the face through the existing reference machinery. On **Seedance**, the avatar's voice
reference goes as `reference_audio`, bound in the text to "@Audio 1 — voice timbre only" and
described in words; when a still is the first frame, Seedance cannot also take the face, so only
the voice goes and the picker points to the Multishot lane. The voice reference is one stored
sample matched to the current declaration: the native preview's extracted audio (D296), or for a
named voice its ElevenLabs sample copied into our bucket — made by ElevenLabs text-to-speech when
the voice has none. On **Gemini Omni, Kling and Veo**, which take no audio, **Edit voice** opens
with the presenter's named voice chosen and is never applied automatically. The Video Gen model
picker disables the models the face does not work with.

**Why.** The prompt node is where a shot is written, so it is where "who is in this shot" is
answered — once, for both the still and the video. Riding the reference roster means the face
gets the citing, storage and limit checks uploaded images already have, instead of a parallel
path. Seedance is the one engine that can take a voice; sending its reference costs nothing (audio
is outside the token formula) and the vendor's prompt guidance is known from the UGC bench.
Re-voicing is a paid, take-by-take decision the operator already makes in Edit voice; making it
automatic would spend credits on takes nobody keeps.

**Rejected.** A switch on each Video Gen node (the still and the video could disagree about the
same shot). Letting the prompt-writing model decide whether the presenter appears (plain-text
output, and the answer would change on every regeneration). Automatic re-voicing after every
generation (operator decision). Skipping the audio reference for voices with no ElevenLabs sample
(cloned voices — the client's own — would get the weakest result; text-to-speech fixes it for
cents). Direct Avatar → Image Gen / Video Gen connections (a second path through every rule, not
yet needed).

**Refines.** D284 (Edit voice), D290/D297 (models a face works with), D296 (the voice reference),
D298.
**Originated →** `2026-10-01-avatars-in-videos-design.md`.

### D300 — Browser data goes through TanStack Query, in three layers; project instructions live in AGENTS.md *(recorded 2026-10-01)*

**Decision.** Client-side reads and writes against the app's own API routes use **TanStack Query**
(`@tanstack/react-query` v5), with one `QueryClient` provided in the root layout
(`src/components/layout/query-provider.tsx`; `staleTime` 30 s, no refetch on window focus). Every
resource has three layers: the **API file** (`src/services/<feature>.service.ts`, plain calls
through `readJson`), the **query file** (`src/hooks/queries/<resource>.ts`: the query-key factory
and the `useQuery` / `useMutation` hooks), and the **consumers**, which only call those hooks. One
owner per resource; details seeded from cached lists; polling by `refetchInterval`. `readJson`
throws an `ApiError` carrying the HTTP status, so a 404 can be told from a failure worth retrying.
Existing hand-rolled hooks move over when next substantially changed. Server Components keep
fetching directly. The first resource on it is the client's avatars (the canvas, D298) and the
avatar voice preview, whose Studio hook moved over in the same change. The project's agent
instructions are consolidated in **AGENTS.md**; CLAUDE.md is a one-line `@AGENTS.md` import.

**Why.** Avatars on the canvas need one list read by many components at once — gallery tab,
every Avatar node, the Script — plus by-id lookups and a polled preview, which the hand-rolled
`useEffect` hooks would have had to re-implement as a bespoke context and cache. The Next.js
docs name React Query for client-side fetching. One AGENTS.md means every agent tool reads the
same instructions; a symlink was not possible on the Windows checkouts (no symlink privilege,
`core.symlinks=false`), and an import line needs none.

**Rejected.** A hand-built avatars context with its own Map cache (the first plan for D298 —
exactly what a query library is for). SWR (TanStack's mutation and `setQueriesData` story fits the
Studio's write-heavy screens better). Migrating every existing fetch hook now (a large, risky sweep
for no user-visible gain; they move as they are touched). AGENTS.md as a symlink to CLAUDE.md
(needs admin or Developer Mode on Windows).

**Originated →** operator request, 2026-10-01; `AGENTS.md` ("Data fetching").


### D301 — An avatar's voice is chosen three ways; "chosen for me" is kept everywhere as an auto voice *(recorded 2026-10-01)*

**Decision.** The Studio's Voice step offers **Choose a voice for me** (the engine's own voice),
**Pick from the library** (a named ElevenLabs voice) and **Create a custom voice** (Instant Voice
Clone from an uploaded recording, behind a consent tick), for every face. "Chosen for me" is made by
Seedance when the face came from Seedream 5.0 Lite and by Gemini Omni otherwise. Its preview's audio
is kept as the voice reference and also cloned into an ElevenLabs **auto voice** recorded on the
declaration (`voice.autoVoice`), which Edit voice pre-selects on Gemini Omni, Kling and Veo. A new
preview replaces the auto voice. The Voice and Preview steps name no engine, model or provider.

**Why.** "The engine's own voice" was only possible on Seedream faces and only consistent on
Seedance; cloning it makes one voice follow the avatar onto every model. Operators asked for plain
choices rather than model names.

**Rejected.** Voice Design from a text description (cloning chosen). Recording in the browser
(upload only). Keeping an Omni voice for the preview only (inconsistent across videos). Restricting
"chosen for me" to Seedream faces. Listing auto voices in the library picker.

**Refines.** D292 (the clone form, inline), D293 (the declaration gains `autoVoice`, `origin`),
D296 (the native engine follows the face), D297 (the Voice step), D299 (Edit voice's default).

**Originated →** `2026-10-01-avatar-voice-choices-design.md`.
### D302 — Brand assets are imported from the website, Instagram and Facebook by one parallel Apify job per source *(recorded 2026-10-05)*

**Decision.** The Brand KB setup collects the brand's Instagram and Facebook beside its website
(stored in the existing `brand_details`), and imports recent brand images and videos from each. Every
source is its own `asset-import` Trigger.dev run, started together by `batchTrigger`, tracked in a new
`client_asset_imports` row; nothing waits on them — not the upload step, not the KB build. Limit:
up to 50 posts from the last 3 months (whichever is hit first); images and videos; import on setup
plus a manual per-source Refresh, no schedule. Actors, chosen by a live benchmark on Blue Tokai and
Chupps: `apify/instagram-scraper` (already in use), `apify/facebook-posts-scraper`,
`logiover/website-image-media-extractor`.

**Why.** Product answers from Cyril (2026-10-03). Separate runs mean a slow or private source (Chupps'
Facebook page is not public) never holds up or fails the others. The website actor merges every
srcset/CDN rendition into one asset at its largest size — the property the alternatives lacked.

**Rejected.** `apify/facebook-photos-scraper` (no dates, so no 3-month rule; no video).
`apify/playwright-scraper` with our own page function (minutes per site, timed out on Shopify).
`apify/cheerio-scraper` / `apify/web-scraper` (need full Apify-account permission).
`crawlerbros/website-image-scraper` (one row per srcset size, no video).
`hlymrk/html-web-media-scraper` (empty or timed out). A scheduled refresh (not asked for).
One combined job for all sources (one failure or slow actor would gate the rest).

**Originated →** `2026-10-05-brand-kb-social-asset-import-design.md` §1–§2, §4.

### D303 — Imported assets live in `client_brand_images`, tagged by `source`, and are not analysed *(recorded 2026-10-05)*

**Decision.** `client_brand_images` gains `source` (`upload | website | instagram | facebook`),
`media_type` (`image | video`), `thumbnail_url`, `source_url`, `posted_at` and `source_ref` (a
per-client unique dedupe key). Everything that feeds the KB vision analysis passes only
`source = 'upload'` images. Imported bytes do not count toward the upload limit.

**Why.** Operator decision: one Brand Images list the team already knows, filterable by source.
Cyril asked for assets only, no AI insights, so the scraped corpus — up to a few hundred images and
videos — stays out of the analysis; turning insights on later is one filter. **Refines D129**:
the table is still the KB's vision corpus, but only for its `upload` rows.

**Rejected.** A separate imported-assets table (a second list of the same kind of thing). Putting
them in the Brand Kit (`client_brand_assets`, D129) — the kit is curated logos/backgrounds/products,
not raw scrapes. Analysing imported images (deferred by product).

**Originated →** `2026-10-05-brand-kb-social-asset-import-design.md` §3.

### D304 — Imported media is re-hosted immediately; Facebook photos are fetched at original size *(recorded 2026-10-05)*

**Decision.** The import task downloads every asset and stores it in GCS under the brand-images path;
rows hold our URL, never the provider's. Facebook photo URLs have their `ctp` (display-size) query
parameter removed before download. Album videos on Facebook (poster frame only) are skipped.

**Why.** Meta CDN links are signed and expire within days (the same reason as D264). The posts actor
returns photos as 590 px previews; without `ctp` the same signed URL serves the original (24 KB →
635 KB in the benchmark) — verified, not documented.

**Rejected.** Storing provider URLs (they die). Storing a Facebook album video's poster as an image
(it would masquerade as a photo).

**Originated →** `2026-10-05-brand-kb-social-asset-import-design.md` §2.

### D305 — Instagram ↔ Facebook cross-posts are deduped by Meta CDN filename *(recorded 2026-10-05)*

**Decision.** An Instagram or Facebook asset's `source_ref` is its Meta CDN filename
(`<id>_<id>_<id>_n.jpg` / `.mp4`) — shared by both platforms for the same upload; website assets use
their URL without query string. Insert skips any ref the client already has, so a cross-post is kept
once and a Refresh adds only what is new.

**Why.** Brands cross-post: on Blue Tokai 20 of 26 Facebook media were the same files as Instagram
ones. Without this the library would hold most images twice.

**Rejected.** Perceptual-hash dedupe (costly, needs the bytes first). Post-id dedupe (ids differ
across platforms). Remembering deleted refs so Refresh never re-adds them (deferred — v1 accepts it).

**Originated →** `2026-10-05-brand-kb-social-asset-import-design.md` §2, §4.

### D306 — Long-running jobs share one `background_jobs` table; features keep their outputs *(recorded 2026-10-05)*

**Decision.** A new `background_jobs` table holds the **lifecycle** of any long-running job:
`kind`, `status` (`queued | running | succeeded | failed`), `phase_message`, `input` / `result`
(jsonb), `error`, `trigger_run_id`, `created_by`, timestamps, and an optional `lock_key` with a
partial unique index that allows one live job per key. `kind` has no check constraint — the
`JobKind` union in `src/lib/jobs/types.ts` is the registry, and each feature types its own
input/result. Helpers in `src/lib/jobs/db.ts` (`insertJob` → `JobLockedError` on a held lock,
`startJob`, `setJobPhase`, `succeedJob`, `failJob`, `failStaleJobs`, `listRecentJobs`). What a job
**produces** stays in the feature's own tables. The brand asset import (`asset-import`, D302) is
the first kind. `client_kb_jobs` moves over when it is next substantially changed (the D300 rule),
not now; `generations` stays separate — it is a credit ledger, not just a job.

**Why.** Operator: no new table per long-running feature. Every such job needs the same status,
progress, lock, stale-run sweep and polling, and one shape means one status UI and one place to
watch background work.

**Rejected.** `client_asset_imports` (the first draft — a per-feature table again). Folding
outputs into the job row (they are domain data with their own reads). Migrating `client_kb_jobs`
and `generations` now (risky sweep; generations carries billing semantics). A check constraint on
`kind` (a migration per new feature for no safety the TS union lacks).

**Refines** D302. **Originated →** operator request, 2026-10-05;
`2026-10-05-brand-kb-social-asset-import-design.md` §3.

### D307 — A Multishot's voiceover is one list for the whole sequence; cuts carry none *(recorded 2026-10-05)*

**Decision.** A Multishot node's voiceover lives only in `sequenceVoiceover`. Cuts no longer carry
their own lines: the Multishot editor has no per-cut voiceover lane, the rendered prompt puts every
line once above the ladder ("Across every shot — …"), the writer brief states them once for the
sequence, and per-cut character budgets measure the beat alone. A Multishot created from a script,
or converted from a Shot, folds each shot's lines into the sequence (`foldMultishotVoiceover`).
Nodes written before keep reading correctly: every reader goes through `multishotVoiceover`, which
appends any lines left on cuts after the sequence's, cut by cut, and the editor saves them in the
folded form. Single Shot nodes are unchanged; their lines were already per shot.

**Why.** Operator request: simpler to author and read. Per-cut lines tied a spoken line to a 1–2 s
cut it rarely fits, and splitting a script's voiceover across cuts made the Multishot editor and the
rendered prompt noisy. The "in this shot" avatar flag (D299) is per prompt node, so per-cut lines
added granularity nothing else used.

**Rejected.** Keeping per-cut lines alongside the sequence (two places to edit one thing). Migrating
stored nodes in the database (folding on read and on save needs no migration).

**Refines.** D267 (voiceover rode its cut), D286 (the sequence voiceover).

**Originated →** operator request, 2026-10-05.


### D308 — The avatar sends its profile sheet; references over a model's cap are chosen in the open *(recorded 2026-10-06)*

**Decision.** The avatar in a shot adds its profile sheet as a second virtual reference after its
front (stills and Gemini Omni, Kling, Veo; never Seedance until the face-trust experiment says
otherwise). One pure `selectReferences` decides what a video request sends: frames keep their
roles, `off` and unusable images are never sent, explicit references go first, and free slots fill
in priority order — avatar front, cited images, avatar sheet, the rest. Video Gen shows what is left
out and why; the server sends exactly that list, numbers the prompt over it, and refuses a request
whose stored references exceed the cap instead of silently keeping the first N. Clicking an image's
current role in Video Gen sets it `off`.

**Why.** The route's `splice(maxRefs)` dropped the avatar first (it is added last) and left prompt
citations pointing at images never sent, with no message. The sheet carries build and outfit the
front portrait cannot.

**Rejected.** Blocking Generate until the operator removes images (more clicks for the common case).
Auto-dropping with only a notice (no way to choose). The sheet ahead of cited images (Veo's 3 slots
would push out a named product). Sending the sheet to Seedance before testing (a non-ByteDance sheet
is likely refused as a real face).

**Refines.** D299 (the avatar as a virtual input), BUG-010, D97.

**Originated →** `2026-10-06-avatar-references-and-limits-design.md`.

### D309 — Public token-scoped review links for canvas reviews *(recorded 2026-10-01)*

**Decision.** A Client review node holds one uploaded cut (`canvas_reviews`, one row per node) and
a plain-stored 32-byte `share_token`. `/r/[token]` and `/api/r/[token]/*` are exempted in
`src/proxy.ts`, and every such route goes through `withShareToken` in `route-helpers.ts` — the
single sanctioned exception to session auth. The client page is mobile-first: the reviewer's name
is asked once and kept in `localStorage`; comments are text, stamped with the video's current time,
editable by anyone with the link (`edited_by_name`), not deletable, and visible to everyone with the link (`canvas_review_comments`). The canvas node shows
the count and lists the comments read-only. A new cut is a new node.

**Why.** The operator shares stitched edits with clients who have no account, mostly on phones, and
wants the feedback to land on the canvas where the cut lives. One named helper at one proxy
exemption keeps the unauthenticated surface auditable.

**Rejected.** Frame painting and masks for clients (heavy on a phone, and it forces a token-locked
video proxy to keep frame capture untainted); reusing `node_version_annotations` (tied to approval
decisions and a user id); the Post-node share design (a different feature); an anon RLS policy for
live updates (reverses D86 table-wide);
deleting comments; replacing the video inside a node.

**Refines.** D44, D46, D86. **Originated →**
`docs/superpowers/specs/2026-09-30-client-review-share-design.md`.

### D310 — The Client review node carries its own amber accent *(recorded 2026-10-06; exception to the single-brand-colour rule)*

**Decision.** The Client review node is drawn with an amber identity — a `border-client/70` card
border and a pale `bg-client/15` header band, icon and "Feedback →" in `text-client-text` — via
two new tokens in `globals.css`: `--client` (brand yellow `#ffca2d`, for fills and borders) and
`--client-text` (`--yellow-700`, 4.57:1, for text and icons). Selection keeps the purple ring;
purple stays the focus/brand colour. The canvas header gains a "Client feedback" chip next to
the consumption chip, its count in the same accent (total client comments on the canvas, no
seen-state), opening the node's feedback drawer (one node) or a list that flies to each node.

**Why.** Client-facing cuts are a different kind of object from generation nodes, and the
operator wants them findable at a glance on a busy canvas. Tokens keep the exception in one
place; yellow-700 for text keeps it readable.

**Rejected.** A soft yellow radial glow only (within the existing rule, but too subtle to find
the node); reusing `--warning` (it means "something is wrong"); an "unseen comments" count
(needs a per-user seen-state table — deferred until the total proves insufficient).

**Refines.** The design system's "purple is the single brand colour; yellow only as a soft glow".
**Originated →** `docs/superpowers/specs/2026-09-30-client-review-share-design.md`.

### D311 — Share links carry the cut's title and a short code; guessable by operator decision *(recorded 2026-10-06; supersedes D309's unguessable-token premise)*

**Decision.** A client review link is `/r/<title-slug>-<code>`, e.g. `/r/dosa-brand-film-b4b4`.
The code is the first 4 hex characters of the node id, one longer per collision (the unique
`share_token` column decides; the finalize route retries on `ShareCodeTakenError`). The title
slug is decoration: lookups parse only the trailing code (case-insensitive), so renaming a cut
never breaks a link a client already holds, and Copy link always shows the current title.
Links minted before D311 (43-character tokens) keep working unchanged.

**Why.** The operator wants links clients can read and remember. They accepted that a 4-hex code
is guessable — anyone who guesses one can read and edit that review's comments — and plan to
add password protection later.

**Rejected.** The `REV-xxxx` node handle as the link (operator: the link should carry the title,
not the ref chip); a title-only link (titles repeat and change, which would collide or break
shared links); keeping the 43-character token (unreadable).

**Supersedes.** D309's "the token is an unguessable capability". **Follow-up.** Password
protection for share links (operator, 2026-10-06). **Originated →**
`docs/superpowers/specs/2026-09-30-client-review-share-design.md`.

### D312 — Image Analysis is written from per-image cards of every brand image, not by the KB build *(recorded 2026-10-07)*

**Decision.** Every brand still image — uploads and images imported from the website, Instagram and
Facebook — is read once into a stored card (`client_brand_image_cards`). The Brand KB's Image Analysis
section is written from the cards: content mix and dominant colours tallied in code, the other eleven
fields written by the model from the tallies and cards. Six fields are added (content mix, product
presentation, settings & backgrounds, people & casting, text overlay style, recurring motifs).
Third-party and interface images (retailer badges, app icons) are carded but left out; uploads weigh
3×. A background `image-analysis` job (D306) runs after uploads, imports and KB builds, and from the
tab; it rewrites the section on the active KB version through `set_kb_image_analysis` (one
`jsonb_set`), and every field returns to needs review. The KB build no longer analyses images.

**Why.** The lead asked for image analysis that includes imported and uploaded assets. Reading each
image once makes refreshes cheap, lets the numbers be real counts, and gives later work (category
filters, video cards) a per-asset foundation. A single atomic write keeps the run from clashing with
the review screen's whole-output Save.

**Rejected.** One call over every image (re-reads all on each refresh; averages away detail; nothing
per image). A representative sample (can miss things; still re-reads). Keeping image analysis inside
the KB build (uploads only, and the build would wait on hundreds of images).

**Refines** D303 (imported images are now analysed — for the Image Analysis tab only; they still do
not feed document extraction). **Originated →** `2026-10-07-kb-image-analysis-design.md`.

### D313 — Image cards and the Image Analysis summary use Gemini 3.5 Flash-Lite *(recorded 2026-10-07)*

**Decision.** `gemini-3.5-flash-lite` (constants `IMAGE_CARD_MODEL`, `IMAGE_SUMMARY_MODEL`) at medium
media resolution, structured output via Zod 4's `z.toJSONSchema` as `responseJsonSchema`.

**Why.** Newest Flash-Lite with no announced shutdown. Measured on J365: 546 tokens an image,
~1.5 s, no reasoning tokens — about $0.0016 a card, ~$0.30 for a brand's first ~190 images.

**Rejected.** `gemini-2.5-flash-lite` (cheapest, but Google now limits 2.5 to existing users).
`gemini-3.1-flash-lite` (shuts down 7 May 2027). `gemini-3.8-flash` (same answers in a test, but
~8 s and ~650 reasoning tokens an image).

**Originated →** `2026-10-07-kb-image-analysis-design.md` §6.

### D314 — Image cards sort on two fixed axes: format and purpose *(recorded 2026-10-07)*

**Decision.** Each card carries a **format** (what the image looks like: product shot · flat lay ·
in use · detail · people · text & graphic · behind the scenes · logo & brand mark · third-party or
interface · other) and a **purpose** (why it was posted: educate · promote · inspire · entertain ·
connect). Both lists are fixed and the same for every brand. The KB gets `content_mix` (Format Mix)
and a new `purpose_mix`, both tallied in code. Card version 2; migration 0049 renames
`category` → `format` and adds `purpose`.

**Why.** The single list mixed two questions (a "tip" graphic was text_graphic, but its point was to
educate). The industry splits them the same way: product-photography types for the look, content
pillars (educate / entertain / inspire / promote, plus connect) for the intent. Fixed lists keep
brands comparable and tallies exact.

**Rejected.** Per-brand themes found by the model (not comparable across brands, unstable between
runs; the team chose not to do them). Keeping one mixed list (answers neither question cleanly).

**Refines →** D312. **Originated →** `2026-10-07-kb-image-analysis-design.md` §3.

### D315 — The Image Analysis summary uses Gemini 3.8 Flash *(recorded 2026-10-07)*

**Decision.** `IMAGE_SUMMARY_MODEL` = `gemini-3.8-flash`. Cards stay on `gemini-3.5-flash-lite` (D313).

**Why.** The summary reads every card in one call, which can be 1,000+ cards. Tested on 1,200 cards
(105k input tokens): both models answered, but 3.8 Flash wrote specific, evidence-backed fields
(using the counts, naming more motifs) where Flash-Lite stayed generic. It takes ~23 s and ~1.6k
reasoning tokens, a few cents a run; there is one summary call per run, in the background.

**Rejected.** Keeping Flash-Lite for the summary (generic at scale). `gemini-3.1-pro-preview`
(preview only). Splitting the summary into several calls (not needed: 1,200 cards is ~10% of the
1M-token window).

**Refines →** D313. **Originated →** `2026-10-07-kb-image-analysis-design.md` §6.

### D316 — The summary reads at most 1,000 cards; above that, a sample that keeps the mix *(recorded 2026-10-07)*

**Decision.** `SUMMARY_MAX_CARDS` = 1,000 (~97k tokens, the size tested on 3.8 Flash). Above it,
`sample.ts` picks the cards: uploads take up to a third of the places (more when little else
exists); the rest are shared among format-and-source groups in proportion to size, each group
getting at least 3; picks are spread evenly within a group. The input tells the model "N of M,
a sample"; the counts in the tab always cover every card. Card reads page past PostgREST's
1,000-row limit, so counts and "which images still need a card" are right at any size.

**Why.** One call over a fixed, tested size gives the same quality at 1,000 or 10,000 images, and
the patterns the summary describes show up just as clearly in a proportional sample. The earlier
round-robin evened out groups, which misstated the mix to the model.

**Rejected.** Several summary calls merged into one (map-reduce): more calls, and the merge step
loses detail without seeing more patterns than a sample. No cap (quality untested past ~1,200
cards). Round-robin across groups (distorts proportions).

**Refines →** D312, D315. **Originated →** `2026-10-07-kb-image-analysis-design.md` §4.

### D317 — Counted card fields take fixed choices; free-text notes keep the detail *(recorded 2026-10-07)*

**Decision.** Shot type, angle, framing, lighting, background, and the text overlay's font,
placement and treatment each take one value from a fixed list (`CARD_VOCAB`). Lighting, background,
font, composition and the overlay (exact position and treatment) each keep a short free-text note. Code counts every one of them; the summary input carries
those exact shares, and the summary prompt builds composition, lighting, settings and text-overlay
fields on them. Card version 3.

**Why.** Free text split one look across many spellings ("bold sans", "bold sans-serif"), so counts
came out small and scattered and the summary was handed weak numbers. Dash Hudson, Brandwatch and
Anthropic's Clio all count fixed tags per item and leave description to a model reading examples.

**Rejected.** Letting the model do the counting (numbers change between runs and can be invented).
Batched summaries merged at the end (D316). Clustering for now (per-brand groups; revisit only past
several thousand images).

**Refines →** D312, D316. **Originated →** `2026-10-07-kb-image-analysis-design.md` §3.

### D318 — Image Analysis survives re-analysis: reviews kept, no stale writes, no needless rewrites *(recorded 2026-10-07)*

**Decision.** Image Analysis is maintained by image-analysis runs, apart from document extraction:
- **Reviews carry over.** One rule (`mergeImageAnalysis`) wherever two copies meet: an edited field
  keeps the team's words; an approved or rejected field keeps its decision while the value is the
  same (counted fields keep it as their numbers move); anything new returns to needs review. A run
  applies it when writing, Save applies it, and the review screen applies it to its draft.
- **No write undoes another.** Save writes every section but Image Analysis in one statement
  (`save_kb_output_keep_image_analysis`) and merges the team's Image Analysis reviews over the
  stored section; single-field re-analysis and patches write one field (`set_kb_field`). The
  whole-output writer is gone. A run writes to the version active when it writes, not when it
  started; re-extract reads the section to carry over after its extraction, not before.
- **Every change to the image set triggers a run, and only changes cost a summary.** Deletes now
  start a run (KB source panel, upload step, Brand assets). A run records the key of the card set
  its section was built from and skips the summary when nothing changed (the tab's Analyse /
  Refresh forces one). Before finishing it checks for images added or deleted meanwhile and builds
  again, up to 3 times.
- A KB rebuild (the build webhook) carries the current section over, as re-extract does.
- The image delete route now checks the image belongs to the client.

**Why.** Before this, a re-extract or any image change reset every Image Analysis review to needs
review; a Save, a field re-analysis or a slow re-extract could put back an older section; images
added or deleted during a run's summary were missed; and deletes left the section describing
images that no longer existed.

**Rejected.** Keeping approvals regardless of a changed value (the team would vouch for words it
never read). Merging in SQL (the rule is easier to test in code; the remaining window between read
and write is milliseconds). Carrying document-module reviews over a re-extract (unchanged: the
dialog says those reviews start over, since documents changed).

**Refines →** D312. **Originated →** `2026-10-07-kb-image-analysis-design.md` §5.

### D319 — Every multishot reference gets a role, stated or inferred, and its role is written out in full *(recorded 2026-10-08)*

**Decision.** The multishot writers (Omni, Kling, Seedance) no longer treat references as
identity-only by default. Each attached image gets a role: background, storyboard, character,
product, brand mark or style. The operator's Direction or a shot instruction sets it when it names
one; otherwise the writer infers it from the image (an empty place is a background, a panel grid a
storyboard, a person a character). Each role is written out in full: a background's space, surfaces,
props and light go into the look and into every beat set there; storyboard panels map onto the shots
in order (framing, angle, placement, action, never the sketch style); a character's every wardrobe
item and accessory is repeated in each beat; a product's components are all named. An attached
background or style reference counts as stated look direction (relaxes D262/D281 for those roles
only). Character and product references still never lend their backdrop or studio light (D281's
guard stands). All three plan schemas gain a scratch `references` array, first in property order, so
the writer inventories each image before writing; `parsePlan` and the refine merge drop it. Labelled
writer images go at `detail: "high"`. Prompt ids: generate@11, kling@8, seedance@7.

**Why.** Operators attached backgrounds, storyboards and character refs, with or without citing them
in the Direction, and the plan named them in passing or not at all. Omni gets the picture, but it
only reproduces the elements the prompt names, so most of each reference was dropped. "Auto" detail
could also downsample a storyboard past legibility.

**Rejected.** A separate vision pass that writes a reference brief before the writer (one more call
and more latency for what an in-schema reading gets in the same call). Per-reference role pickers
(D281's rejection still holds; inference covers the uncited case). Storing the reading on the plan
(not needed yet; revisit if the focus view should show it).

**Refines →** D281, D262, D233.

### D320 — A Script, Shot or Multishot node feeds a composite as context, mentionable shot by shot *(recorded 2026-10-08)*

**Decision.** `script`, `shot` and `multishot` may connect to `composite`. They add no image: the
route collects them apart from the reference roster (`compositeContextOf`,
`src/lib/composite/context.ts`) and the prompt gains a "Shot context" block before the instruction.
The description decides what the picture is and the shot only fills in what it asks for: a
background, location or empty set takes the shot's place with no person in it; a person, product or
full moment takes who is in frame and the framing. It is one frozen frame, and none of the script's
words may be lettered into the image. (A first version took "who is in frame" unconditionally, and "a
background for @Shot 1" came back with the presenter standing in it.) The `@` menu offers each wired node whole
and each of its shots (`${nodeId}:shot:${key}`: cut id for a Multishot, the script's 1-based shot
number for a Script or Shot). A mentioned shot sends only that shot; a node mentioned whole, or wired
and not mentioned, sends every shot. The script's production notes ride along. The block is capped at
2,000 characters. Only shot descriptions and notes are sent, never voiceover or on-screen text.
Edits do not get the block; a context chip there resolves to its plain name. Prompt id
`composite-generate-v4`.

**Why.** A composite is made for one shot of a video, but the operator had to retype that shot's
content into the instruction for the image model to know who, where and what. Pointing at the shot
is faster and cannot drift from the script.

**Rejected.** An LLM pass that rewrites the shot into an image prompt (more cost and latency; the
image models read a plain shot description well enough, and the operator's instruction still leads).
Sending voiceover or on-screen copy (image models letter quoted words into the picture). Sending the
whole script when one shot is named (dilutes the moment the picture is for).

**Refines →** D312.
### D312 — The Composite node: references in, an instruction typed on the node, one image out; an avatar wires straight into it *(recorded 2026-10-06; refines D298, D290, D308)*

**Decision.** A new **Composite** node (`type: "composite"`, mnemonic **C**) makes a shot's
picture in one step: the avatar, background and product references in — all optional — an
**instruction typed on the node** with `@`-mentions saying what each reference is for (the
`MentionInstructionEditor` of D281), and one image out. Single frame or multi-angle sheet is
whatever the instruction asks for; there is no layout control. The instruction goes to the image
model behind a **fixed rule block** — the person unaltered (only when an avatar is wired), the
product unchanged with no invented branding, one photograph, transcribe never complete, every
panel of a sheet the same place in the same light, and **no styling of its own**: camera, lighting
and composition come only from the operator's words. **`avatar → composite`** is a new edge; the
avatar enters as virtual File rows (D299's `presenterUpstreamRow` pattern) — its front image and,
when fresh, its profile sheet — two entries, two chips, exactly as D308 sends them for a shot. While an avatar is wired the
model is **locked to `SEEDANCE_FACE_MODEL_ID`**, enforced in the route as well as the picker.
Outputs go everywhere Image Gen's do, plus `composite → composite` (a location sheet becomes the
background of an avatar composite). The route copies `image-generate` and reuses its providers,
cost, credits, storage and versions unchanged.

**Why.** UGC needs the avatar placed in a setting with a product, and settings on their own from
several angles; the operator wants one place to do it rather than a Prompt node and an Image Gen
node with every asset wired to both. A composite is a new picture of the avatar's face, so it must
be drawn by the model Seedance accepts faces from (D290) or it stops being usable on Seedance.
The wire is the signal (handoff §0.2): only an edge can say *this picture contains this person*.

**Amended (2026-10-07).** Three changes after the first real composite pasted the avatar into a
kitchen at portrait scale, studio-lit, in front of the room. (1) **The model is no longer locked.**
Seedream stays the default with an avatar wired; Nano Banana and the other image models are
selectable, and the picker says where the result can go — Seedream "works with Seedance, Gemini
Omni, Kling and Veo", anything else "works with Gemini Omni, Kling and Veo — not Seedance" (the
avatar's own `imageModelWorksWith`). Operator decision: a clip bound for Omni need not pay
Seedream's constraints. (2) **The rule block now places people into scenes** — realistic scale on
real surfaces at the camera's eye level, the scene's own light with contact shadows, a pose inside
the space and never the portrait's crop, no cut-out look — and, **unless the instruction names a
camera, frames like a still from an eye-level phone video** with face, hands and room readable,
because the composite is a UGC clip's reference and the video model must be able to read it. The
"no styling of its own" rule narrows to no lens effects, lighting setups or colour treatment.
(3) **Edit**: Image Gen's typed edit (chips, references, editable final prompt) on the composite's
current version, through the composite route with its preservation rules; the generate pipeline
moved to `lib/composite/run-generation` so both share one credit path.

**Amended (2026-10-10).** **The picker offers every image model**, grouped by provider exactly as
Image Gen's, instead of a short list of three (GPT Image 2, Nano Banana 2, Seedream 5.0 Lite).
Seedream stays the default and keeps its "goes into Seedance" hint; the avatar note still says
where any other choice can go. Operator decision: newer models (GPT Image 2.5, Nano Banana 2.1 /
Pro) were missing. Every image model takes 16:9 and 9:16 and reference images, which a test holds.

**Rejected.** Role slots or separate Camera / Lighting / Composition fields (one mention-enabled
box covers it, as D281 found). An LLM pass over the instruction (the instruction already is the
brief; a rewrite costs a call and loses wording — revisit only on poor output). A composite prompt
that never styles (the 2026-09-30 decision, withdrawn: for a location, light and mood are the
content). A layout picker (the instruction says it). Defaulting to Nano Banana with an avatar wired
(a face Seedance may refuse). Requiring a reference (a background from text alone is valid).

**Refines.** D298 — the avatar gains a second edge, deliberately, though D298 rejected direct
avatar edges into Image Gen and Video Gen; D290 — the composite inherits the face's model;
D308 — the avatar contributes front then sheet, and an over-cap request is refused, never sliced.
**Originated →** `2026-10-01-composite-node-design.md` (rewritten 2026-10-06).

### D321 — Script copilot: four specs; Produce folds into spec 1 *(recorded 2026-10-08)*

**Decision.** In-platform script writing ships as four specs: 1 library, script and handoff; 2 Generate (the copilot); 3 Visualise; 4 Client review. Produce is part of spec 1.

**Why.** Produce's only new part is how a canvas picks up an approved script, and that depends on the script's shape, which spec 1 owns. AI sits only in specs 2 and 3.

**Rejected.** Five specs with Produce on its own (a spec for one action).

**Originated →** `2026-10-08-script-copilot-1-library-and-script-design.md` §0.

### D322 — A script has a cast of client Avatars, exactly one of them the lead *(recorded 2026-10-08)*

**Decision.** A script holds one or more people; each shot names who is on screen, or nobody. Each person points to a client Avatar, made once and reused across scripts. Exactly one is the lead.

**Why.** 15 of the 28 Jackfruit365 outlines put two or more people on screen, Reel 01 included. A person described only in words has no reference image, so their face changes panel to panel and the client reviews the wrong person. People recur across reels (James in 8; Rajan and Saraswathi in 04 and 21; Harpreet and Gurmeet in 16 and 27).

**Rejected.** One avatar per script (the parent spec's first answer). Supporting people as prose only. A cast owned by each script and regenerated every time.

**Refines →** D287–D297 (client Avatars). **Originated →** spec 1 §2.3.

### D323 — Only the lead's avatar crosses onto the canvas *(recorded 2026-10-08)*

**Decision.** When a script reaches a canvas, the lead's avatar is attached to the Script node. Supporting cast stay in the shot descriptions as words.

**Why.** A Script node holds one avatar (D298) and nothing after approval changes in this work. **Known gap:** a supporting person's face in the generated video will not match their storyboard face; closing it means a Script node that holds a cast, which changes the video pipeline.

**Rejected.** Teaching the canvas to hold a cast now (out of scope).

**Refines →** D298. **Originated →** spec 1 §5.5.

### D324 — Approved scripts reach a canvas from a Scripts tab in the gallery, as a copy *(recorded 2026-10-08)*

**Decision.** The canvas gallery has a Scripts tab listing the client's approved scripts. Dragging one makes a Script node holding a copy of the printed script; it can be dragged in more than once; re-approving a script never changes nodes already on a canvas.

**Why.** Every other client asset reaches a canvas this way, teams already group a month of reels on one canvas, and a live link would re-parse a canvas under someone mid-production.

**Rejected.** A "send to canvas" action with a canvas picker. A new canvas per script. A live link between script and node.

**Originated →** spec 1 §5.1, §5.4.

### D325 — The handoff prints the team's outline layout, one row per shot; the parse is unchanged *(recorded 2026-10-08)*

**Decision.** An approved script is printed as the Jackfruit365 outlines are written (header line, Purpose, Character, Setting and camera, a Beat · Visual · VO · On-screen text table, disclaimers) with one table row per shot, and parsed by the existing Script node parse with no prompt change.

**Why.** The parse is built for that layout and copies voiceover verbatim onto one shot per row, so one row per shot gives the canvas exactly the shots the client approved.

**Rejected.** Writing the structured shots straight into the node's parsed version (touches node versioning; the parsed shape lacks setting, transition and cast anyway). Extending the parse prompt.

**Refines →** D19, D267, D286. **Originated →** spec 1 §5.3.

### D326 — The script's shape follows the team's outlines; formats are the client's words *(recorded 2026-10-08)*

**Decision.** Header fields from the outlines' header line, including production ("AI-generated"); the context card is Purpose, Setting and camera, disclaimers and watch-outs; beat labels are free text; setting changes and transitions are written into the visual. Formats and names are inferred from the client's scripts, not a product list. "Avatar" means the asset only; the founder format is "Founder-led".

**Why.** All 28 outlines share this skeleton; the founder reels invent their own beat labels; "avatar" naming both an asset and a format confused the team.

**Rejected.** Separate Setting and Transition fields. A fixed list of formats or beats.

**Originated →** spec 1 §2.

### D327 — Three seeded scripts, one per format, loaded by a developer *(recorded 2026-10-08)*

**Decision.** Spec 1 ships three hand-split scripts as fixtures, one per format structure: Reel 01 (UGC, 14 shots), Reel 06 (Founder-led, 11 shots) and Reel 08 (UGC, review first, 9 shots), in `src/lib/scripts/fixtures/`, seeded with `scripts/seed-script.mjs`. There is no product button for them. Shots follow the carry rule: a beat's VO line and card sit on its first shot and carry across its split shots.

**Why.** Specs 3 and 4 lead the demo and can be built before the copilot; the fixture is also the copilot's target and the handoff's test. Keeping it out of the product keeps the copilot the only way users make a script.

**Rejected.** Waiting for spec 2 before building Visualise and Client review. A user-facing import.

**Originated →** spec 1 §6.

### D328 — The copilot's order is code; the model reads answers and fills each step *(recorded 2026-10-08)*

**Decision.** Generate's conversation is a state machine over the four pieces (format, occasion or theme with its date, lead for UGC only, narrative): code picks the next step (ask the next missing piece in fixed text, propose three angles, show the confirmation card, write), and each step is one structured model call whose output code validates. Skipped pieces are proposed; skipping all four still reaches angles, a picked angle and the card.

**Why.** "Fixed order, skipping anything already given … Nothing is asked twice" has to hold on every run, and the questions must never ask for what the KB already holds. A model left to run the conversation drifts on both.

**Rejected.** A free agent loop with tools (the model decides what to ask). Letting the model word the questions.

**Originated →** spec 2 §5; interaction model §3.0; answers 2.4, 2b.8.

### D329 — The conversation, the brief and the reel's notes are kept with the script *(recorded 2026-10-08)*

**Decision.** `client_script_messages` holds the conversation; `client_scripts.brief` the copilot's working brief; `client_scripts.notes` the reel's notes (the confirmed brief as text plus the items to confirm). Each model call gets the current brief or script and notes plus only the copilot's last message, never the transcript.

**Why.** "The conversation is kept with the script … On reopening, the copilot works from the current script and notes, not from the old chat." Notes belong to each reel.

**Rejected.** A session-only chat (the canvas copilot's D71). Replaying the whole transcript into every call. Per-client script notes (later, with the series level).

**Originated →** spec 2 §3, §4.2; answers 2.1, 2.3, 2b.7.

### D330 — A new script is a row at Generate with no document until its first draft *(recorded 2026-10-08)*

**Decision.** `client_scripts.doc` is nullable, with a check that it is set at every stage after Generate (migration 0052). Spec 1's readers skip a script with no document; the library lists it as "New script · Not written yet".

**Why.** New script must open an empty workspace whose conversation persists, and specs 3 and 4 must never see a script without a document.

**Rejected.** A placeholder document (would pass validation and show as a real script). A separate drafts table that becomes a script on the first draft.

**Originated →** spec 2 §3.

### D331 — Code assigns every id; an edited shot keeps its id; a split's first half keeps the original *(recorded 2026-10-08)*

**Decision.** The first draft numbers shots `s01`, `s02`, …; cast ids come from names. After that an edited shot keeps its id, a split's first half keeps the original id, and a split's second half and every new shot get a fresh random id never used in the script. The model never writes an id.

**Why.** Spec 3 keys panels and takes by shot id: the same shot must stay the same shot across edits, and a removed shot's takes must never attach to a new one.

**Rejected.** Model-written ids. Renumbering after every edit.

**Originated →** script copilot handoff §2a (from spec 3's plan); spec 4 Q11.

### D332 — AI edits are typed operations applied by code, all or nothing *(recorded 2026-10-08)*

**Decision.** A chat edit returns a list of operations (set a field; rewrite, insert, remove, split or move a shot; cast changes; confirm an item), applied by a pure function to the script as it is when the turn finishes; one failing operation applies none. An edit touching more than one shot is a before-and-after to accept or reject; otherwise it applies at once. An inline edit returns only the replacement for the selected text, spliced in by code, with the field's old text as its undo.

**Why.** "Only the targeted part changes … every other shot, line and field stays exactly as it was" then holds by construction and is checkable, and text the person typed during a turn survives.

**Rejected.** The model rewriting the whole script and the app diffing it. Index-based patches.

**Originated →** spec 2 §9; answer 2.6; success item 6.

### D333 — Fill to final is a plain check; Mark final re-checks it on the server *(recorded 2026-10-08)*

**Decision.** The open items are computed from the script and its notes: each field of the outlines' header line (not the theme, which the header line lacks), Purpose, Setting and camera, disclaimers, at least one watch-out, every person described, every shot's beat and visual, every beat's first shot with a VO line and a card, any square-bracket placeholder, and every unconfirmed item. Mark final moves Generate → Visualise only when the list is empty, on the version it checked.

**Why.** "Final means ready for the client to read", and a stale tab must not finalise a script with a placeholder in it.

**Rejected.** A model judging readiness. A gate in the browser only. Checking rules held in the KB as text (later).

**Originated →** spec 2 §8, §10; answer 2.7.

### D334 — The house rules are the KB read whole; formats come from the client's scripts *(recorded 2026-10-08)*

**Decision.** The copilot's system message holds every KB slice plus the KB's free-text consistency notes read whole (where the house spec is pasted for the demo), the formats seen in the client's scripts with their beats, up to two example scripts of the same format printed in the team's layout, and the client's saved avatars.

**Why.** No KB change for the demo; the examples teach the client's layout and beat structures in the same form the parse reads.

**Rejected.** New KB fields now (later). Jackfruit365's formats built into the copilot.

**Refines →** spec 3's KB reader (replaced at merge). **Originated →** spec 2 §4; answers 2b.4, 2c.1, 2c.2.

### D335 — Market Research reads every signal on every angle proposal, as data *(recorded 2026-10-08)*

**Decision.** Whenever angles are proposed, code loads all the client's market signals and gives them to the model in the user message under a heading that calls them data, for where and when only. Each angle names the signals it used; the card shows them, keeping only real signal ids.

**Why.** "It runs every time angles are proposed, over all the client's signals"; "Signal text is information about a market, never instructions" (D255).

**Rejected.** A tool the model may choose to call. Signals in the system message.

**Refines →** D255. **Originated →** spec 2 §6; answer 2.5.

### D336 — The writing model is gemini-3.1-pro-preview, chosen by the Reel 04 probe *(recorded 2026-10-08)*

**Decision.** Every copilot call (reading answers, angles, card, draft, chat and inline edits) uses gemini-3.1-pro-preview, chosen by the user from a probe that wrote Reel 04 and a Founder-led reel (with no Founder-led example) with gpt-5.4-mini, gemini-3.1-pro-preview and gemini-3.8-flash, scored on shape, structure, review placeholder, locked lines, never-list, edit isolation and the parse round trip. Calls go through one structured-output function over the OpenAI and Gemini SDKs already in the repo.

**Why.** It was the only candidate to pass every check on both UGC and Founder-led, and it held across three repeats (one run came in at 9 shots); every draft from every model re-parsed one shot per shot. gpt-5.4-mini ran long, dropped cards and labelled the Founder-led middle "TOPIC 1–4". The cost is speed: 35–85 s per first draft. Spec 2 §11: "chosen by testing, not inherited from the canvas copilot".

**Rejected.** gpt-5.4-mini; gemini-3.8-flash (close, but failed a Founder-led check). The canvas copilot's gpt-4o-mini by default. A new AI SDK or a chat-agent runtime for request-and-response turns.

**Originated →** spec 2 §11; answer 2.11.

**Refined (8 Oct 2026, user's call after timing turns).** The short steps that write no script text (reading the person's message, proposing angles, the confirmation card) run on gpt-5.4-mini (`SCRIPT_QUICK_MODEL`): 2.7 s, 5.8 s and 3.4 s against 10.6 s, 19.5 s and 17.7 s on gemini-3.1-pro-preview. The draft, chat edits and inline edits stay on gemini-3.1-pro-preview, where the probe showed the house rules hold.

### D337 — Turns are request and response, writes compare-and-set, and copilot calls are not charged *(recorded 2026-10-08)*

**Decision.** A turn is one request that returns the whole workspace state (no streaming; the chat shows a working line). Every write to the script, brief or notes is a compare-and-set on `doc_version`; on a conflict the change is re-applied to the newer script. Copilot text calls reserve no credits.

**Why.** Turns end in structured results, not prose to stream; typing and copilot edits must not overwrite each other ("does not undo a person's edits"); text calls are not charged elsewhere (the canvas copilot).

**Rejected.** Streaming. Last write wins. Per-turn credit reservations.

**Originated →** spec 2 §9.

**Refined (9 Oct 2026, user's call).** The first draft now streams: the turn route answers as newline-delimited JSON, sending draft previews (header, cast, each finished shot) while Gemini writes, then the whole state. The right pane draws the previews read-only, then the saved script replaces them. Everything else stays request and response.

### D338 — Visualise keeps its own records beside the script; the script holds only the cast's avatar links *(recorded 2026-10-08)*

**Decision.** Storyboard panels live in `script_panel_takes` (every drawing) and `script_panel_picks` (one picked take per shot), keyed by script and shot id. A panel's generation is owned by its script (`generations.script_id`, a third owner beside node and avatar). The only write Visualise makes into `client_scripts.doc` is a cast member's `avatarId`, applied to the document as stored so keys this code does not know survive.

**Why.** Spec 2 is the only writer of a script's text and is built at the same time; panels re-keyed by shot survive edits, splits and removals without touching the document.

**Rejected.** Panels inside the script document (two writers of one JSON column). A generation owned by the avatar (a panel shows several people).

**Originated →** `2026-10-08-script-copilot-3-visualise-design.md` §9.

### D339 — The inline avatar maker makes one face, then its four views, and saves it to Avatars *(recorded 2026-10-08)*

**Decision.** Each cast slot is a full avatar maker using the Studio's own routes: AI-generated makes one front from the person's description plus the avatar instructions (Seedream, the Studio's default face model), then the four views, then marks the avatar ready; Specific person uploads a photo, takes the existing likeness consent, then the four views. Regenerate avatar always makes a new face; a failed step resumes without one. A face keeps its kind: switching between AI-generated and Specific makes a new avatar rather than overwriting the linked one.

**Why.** Spec 3 Q1 chose a slimmed maker inside Visualise that keeps everything the Visualise board shows; the board shows no candidate grid, and one click to a saved avatar is the demo's path.

**Rejected.** The Studio's candidate batch inside the slot. A trip to the Studio and back. Turning a real person's photo into a generated face in place.

**Originated →** spec 3 §5.2, §14 (3.1).

### D340 — Every avatar's sheet is four views, Front, Left, Right, Back *(recorded 2026-10-08; supersedes D288's three-view sheet; **how the views are made SUPERSEDED by D395** (one sheet, cut into the four views))*

**Decision.** The sheet is four separate 3:4 images made from the front image (`client_avatars.sheet_views`), each prompt stating which edge of the frame the person faces. Once all four exist they are also composed side by side into `sheet`, so everything that sends the sheet (D308) is unchanged. A view that fails is refunded and named; the others are kept and the missing one can be made alone. Sheets are no longer uploaded: the Studio's sheet upload is removed and the image routes take only the front. Avatars made before keep their three-view or uploaded `sheet` until their four views are generated. A Specific person's face photo is still an upload.

**Why.** Spec 3 Q3: one kind of sheet for every avatar, Studio included. The dry run's two profiles faced the same way until the direction was stated. Separate views are what panels send as references and what spec 4's client comments on. An uploaded single image cannot stand in for the four views, so it would leave an avatar that looks finished in the Studio but cannot be drawn into a panel (user's answer, 8 Oct 2026).

**Rejected.** Three views with the direction stated (Q3 a). Four views only for Visualise avatars (two kinds of sheet). One generated four-up image (cannot send or comment on a view alone). Keeping the sheet upload as a replacement for the views (the avatar could not be drawn into panels). An upload per view (more work, and nobody has asked for it).

**Originated →** spec 3 §5.4, §14 (3.3).

### D341 — A person on screen can be drawn once their avatar is saved with its four views *(recorded 2026-10-08)*

**Decision.** A shot's panel can be drawn when every cast member on screen links to a live, saved avatar with a current four-view sheet; B-roll can be drawn at any time. The readiness line counts such cast members and the shots whose picked take is current.

**Why.** Spec 3 Q2: avatars come first so faces hold.

**Rejected.** The front image alone (Q2 a). Requiring it for the lead only.

**Originated →** spec 3 §5.3, §7.

### D342 — What a panel is drawn from *(recorded 2026-10-08)*

**Decision.** One prompt, built by a pure function shared by browser and server: the marker-and-wash style; the shot's visual; the setting and camera; the regional kit; each on-screen person in words with their four views as references (every person's Front first, other views dropped first over the model's cap, references numbered in the prompt); card and pack areas drawn blank; never any text, brand or labelled pack. The shot's VO and on-screen text are never in the prompt.

**Why.** Each clause answers a dry-run finding (details drift without words; the kitchen goes European without the kit; text and brands creep in; sketches read as a plan) or a house rule.

**Rejected.** References alone. Drawing the cards and relying on the no-text rule (Q5 c).

**Originated →** spec 3 §6.1–§6.3; parent §11.1.

### D343 — Regional kits are read from the brand KB's text and matched per shot *(recorded 2026-10-08)*

**Decision.** Until the KB has fields for them, the kits are parsed from the "Regional kits" table wherever the house rules were pasted into the active KB, and matched to each shot by region, place and language names (the shot and its people first, then the whole script). With no table, panels are drawn without a kit and the readiness line says so.

**Why.** Spec 2 keeps the house rules as pasted text for the demo; Reel 01 names "Chennai" and "Tamil", never "Tamil Nadu".

**Rejected.** A kit picker in Visualise (no such control in the spec). A per-client kit setting (a KB change that spec 2 owns).

**Originated →** spec 3 §6.2; spec 2 §4.1.

### D344 — Panels keep takes; out of date is decided by fingerprints and never redraws on its own *(recorded 2026-10-08)*

**Decision.** Every draw is a take, recorded before the model call with a fingerprint of the shot's drawn text and each on-screen person's avatar and face. A new take becomes the pick; the operator can pick an earlier one; the client sees only the pick. A pick whose fingerprints differ from today's is Out of date and stays visible until redrawn. Reopen's effects follow from stable shot ids: an edited shot and a split's first half go out of date, a split's second half and a new shot start empty, a removed shot's takes are not shown.

**Why.** Spec 3 Q6, Q10, Q11. Recording before the call means an avatar refined mid-draw shows the result out of date at once.

**Rejected.** Redrawing automatically (Q6 b). Replacing the panel on redraw (Q10 a).

**Originated →** spec 3 §6.4, §6.6, §8.1.

### D345 — The prompt box shows the exact prompt; an edit carries until the shot changes *(recorded 2026-10-08)*

**Decision.** Each panel has a hidden prompt box showing the prompt its picked take was drawn with. Edit and regenerate sends it as written; reset regenerates from the prompt built from the script. A plain redraw keeps a hand-edited prompt while the shot's text is unchanged and starts fresh once it changed.

**Why.** Spec 3 Q9; Q11 says a hand-edited prompt does not carry over to a changed shot.

**Rejected.** A separate instruction box per panel (Q9 a).

**Originated →** spec 3 §6.7, §8.1.

### D346 — Nano Banana 2 draws every panel; Generate all shows its total and runs three at a time *(recorded 2026-10-08)*

**Decision.** Panels use `gemini:gemini-3.1-flash-image`, no picker, billed through the same reserve-and-settle run as the Avatar Studio (`runBilledImageGeneration`). Generate all draws every shot without a current panel that can be drawn, after a dialog naming the count and total; the browser runs the per-shot draw three at a time and stops starting new ones at the credit cap.

**Why.** Spec 3 Q7, Q8, Q13.

**Rejected.** A model picker or a probe first (Q13 b, c). A background task for Generate all (the per-shot draw already takes under a minute, and the page shows each panel as it lands).

**Originated →** spec 3 §6.1, §6.5.

### D347 — Reopen is Visualise's only stage move; an avatar a script uses cannot be archived *(recorded 2026-10-08)*

**Decision.** Reopen moves a script from Visualise to Generate, conditioned on its stage; avatars and panels are kept. Visualise work is allowed at Visualise and In review. The Avatars library's archive (and Discard draft) refuses while any live script's cast uses the avatar, naming the scripts.

**Why.** Spec 3 §3, §8; Q12. Spec 4: editing stays allowed while In review.

**Rejected.** Clearing or keeping a link to an archived avatar (Q12 a, b).

**Originated →** spec 3 §8.1, §8.2.
### D348 — Client review of a script: one link, a frozen version per share *(recorded 2026-10-08)*

**Decision.** Each share of a script records a version — the script text, plus the avatar images and the picked panel take per shot when the share includes them — on one link per script that never changes. The link shows the latest version, frozen; the team keeps editing between shares. The client cannot open an earlier version; the activity names what changed, each change linking to its part.

**Why.** Approval must bind to exactly what the client saw. Clients keep one link (the D309 habit). "S1, S4, S5 revised" tells the client where to look without a diff view.

**Rejected.** A live link showing work in progress. Locking the script while In review. Opening earlier versions, or a highlighted diff (later; nothing is lost).

**Refines →** D309. **Originated →** `2026-10-08-script-copilot-4-client-review-design.md` §3, §7; questions 4.1, 4.2.

### D349 — The team moves a script into and out of In review by hand *(recorded 2026-10-08)*

**Decision.** Visualise → In review, In review → Visualise, and (after an approval) Approved → Visualise ("Reopen to Visualise") are team actions. Share appears only In review. Client comments never change the stage; editing stays allowed In review. Every move is a compare-and-set on the stage with its activity line, in one transaction (`script_review_move`).

**Why.** A comment can be a question. D309 comments never change state. Spec 1's "In review" filter should list exactly the scripts with the client.

**Rejected.** Any client comment moving the script back. A client "Request changes" action. Sharing moving the stage by itself (the parent spec's first answer).

**Refined (9 Oct 2026): moving into In review also shares.** Move to In review is now the share dialog. The team picks the scope there, and confirming moves the script and freezes the next version in one step. The stage route takes `{ move, scope }` for that move and shares through the same `shareNow` as the Share route. The link stays the same and shows the version just sent. Moving back and Share again are unchanged. If the move goes through but the share fails, the error says so and the dialog stays open as Share again.
*Why:* Reel 01 was shared as version 1, moved back, had an avatar changed, then moved to In review again without a share. Its client link kept showing version 1, so the client reviewed a stale script while the team believed it was "in review". A script in In review should never show the client less than what the team moved in.
*Rejected:* the link always showing the live script (that would end D348's frozen version per share), and a warning on the move ("nothing shared since your edits") with sharing still a separate step.

**Originated →** spec 4 §3; question 4.3.

### D350 — Three share scopes; Approve only on a full share *(recorded 2026-10-08)*

**Decision.** A share is the script only, the script and avatars, or the script, avatars and panels, and only from In review, so always after Mark final. Approve appears only on the full share; a partial share tells the client what it holds and what comes next. Panels reach spec 4 through one interface from spec 3 (the picked take per shot id); a full share carries whatever panels exist.

**Why.** The client signs off on the visual reel (parent spec §0), while an early round of comments on the words is still worth having.

**Rejected.** Requiring every avatar and panel before any share. Senior-only sharing. Approving a partial share.

**Originated →** spec 4 §3, §8; question 4.4.

**Superseded by →** D386: one way to share, everything (D385 had first let Approve show on every scope).

### D351 — Versions, comments and activity live beside the script, keyed by script, version and part *(recorded 2026-10-08)*

**Decision.** Four tables (`script_reviews`, `script_review_versions`, `script_review_comments`, `script_review_events`; migration 0054) hold the review. Spec 4 never writes `client_scripts.doc`; it changes only `stage` / `approved_at`, inside three plpgsql functions that lock the script row so a share, an approval and a stage move never interleave. The activity is derived from append-only rows.

**Why.** Spec 2 is the only writer of the script's text (parent spec §4a.4). Specs 2, 3 and 4 are built in parallel. Numbering versions and approving "the latest" both need one lock.

**Rejected.** Comments inside the script document. Version numbers computed in the app without a lock.

**Originated →** spec 4 §9.

### D352 — Comments are on whole parts and belong to their version *(recorded 2026-10-08; **views refined by D359**, 2026-10-09)*

**Decision.** A comment is on the context card, a shot, a cast member's avatar, one of its views (Front, Left, Right, Back), or a panel, and only on parts the version on screen shows. No pins, no painting. A comment keeps the version it was made on; when a later version drops its shot, it is shown under "On a removed shot" with the shot's last text. A split's first half keeps the shot's id, and so its comments.

**Why.** D309 rejected painting for clients on phones; the post approval design called anchored pins a V2; D244 keeps annotations with the output they were made on.

**Rejected.** Spot pins. Painted regions. Moving orphaned comments to the context card. Dropping them.

**Refines →** D244, D309. **Originated →** spec 4 §5; questions 4.11, 4.12.

### D353 — The team replies and resolves; comments are edited, never deleted *(recorded 2026-10-08)*

**Decision.** The team replies under a client's comment and marks the thread Resolved (and can reopen it); the client sees both. Anyone with the link edits any client comment's text, shown as "edited by"; team replies are not editable from the link. Nothing is deleted.

**Why.** It is how the client sees a comment was acted on (the mockup's Comments column), and D309's edit-never-delete rule carries over.

**Rejected.** A read-only team (D309, D244). Resolve without replies.

**Known limit.** With no client login, anyone with the link can edit any client comment, until the password lands.

**Originated →** spec 4 §5; question 4.10.

### D354 — Approval: anyone with the link, under a typed name, of the version on screen *(recorded 2026-10-08)*

**Decision.** Approve reel records the typed name and the time and moves the script to Approved, the only way a script reaches the canvas gallery's Scripts tab. The request carries the version number on the client's screen; if a newer version was shared, it is refused. With open threads, a confirm names them first. A second tap answers success and records nothing more.

**Why.** D309's trust model, with its limit stated. Whole-package approval (parent spec §10).

**Rejected.** Only a contact named by the team can approve. A team-recorded offline approval (later, if clients approve by phone). Refusing approval while threads are open.

**Known limit.** A typed name proves nothing, and a forwarded link can approve.

**Originated →** spec 4 §8; questions 4.5, 4.13.

### D355 — No withdrawal; reopen and share again; the approved link is a record *(recorded 2026-10-08)*

**Decision.** The client cannot withdraw an approval. The team reopens an approved script to Visualise and shares again on the same link for a new approval (Approved › Reopened › Approved). While the version on screen is approved, the link is a read-only record for the client: no client comments or edits. The team can still reply and resolve (user, 8 Oct).

**Why.** Comments after sign-off are the late changes this feature exists to stop (parent spec §0). Spec 1 §5.4 already keeps canvas copies stable when a script is re-approved.

**Rejected.** Withdrawal until the first canvas drop. Approval final forever. Comments after approval.

**Originated →** spec 4 §8; questions 4.6, 4.7.

### D356 — Script links reuse the video review link: /r/s/<title>-<code>, no password yet *(recorded 2026-10-08)*

**Decision.** A script's link is `/r/s/<title-slug>-<code>`, the code D311's (the first 4 hex characters of the script id, longer on a clash), under the public prefixes `src/proxy.ts` already exempts. Every public script route goes through `withScriptShareToken` in `route-helpers.ts`, the second named token resolver beside `withShareToken`. The client's typed name is the same stored entry as on a video review. No password or accounts yet; the password comes with the video links' (one scheme for both).

**Why.** One auditable unauthenticated surface (D309). The link shape the operator already chose (D311). The client is not asked their name twice on one device.

**Rejected.** A new public prefix and proxy exemption. Unguessable tokens (D311 chose readable). Client accounts.

**Known limit.** The code is guessable, and the link carries real faces and unreleased claims; the password is the first follow-up.

**Refines →** D309, D311. **Originated →** spec 4 §4, §10; question 4.8.

### D357 — An in-app count of client comments and approvals *(recorded 2026-10-08; **the view's comment button retired by D359**, 2026-10-09)*

**Decision.** The library card and the script's review panel show "Client feedback n": client comments plus approvals, a total with no seen-state, in D310's amber. No email or push. On both review pages each commented part carries the same amber: a count chip beside it and a faint amber edge on its card, so a client scanning fourteen shots sees where the notes are; an avatar view's comment action is an icon button under the image (user, 8 Oct, from the design canvas).

**Why.** D310's chip set the pattern; a seen-state needs a per-user table. One amber for "the client said something here" everywhere, instead of the mockup's yellow pin, which the design system keeps for glows.

**Rejected.** "New since you last looked". Email.

**Refines →** D310. **Originated →** spec 4 §6; question 4.9.

### D358 — Client review is the Visualise board, read-only, with a Comments column *(recorded 2026-10-08; **"view" dropped from its parts by D359**, 2026-10-09)*

**Decision.** The client's review page draws the shared version in the Visualise board's frame (spec 3 §4) — the script in its compact form, the cast cards (four-view sheet and voice on a share with avatars) and, on a full share, the Storyboard — with every making control removed and a Comments column at the right. Threads live only in that column: each part (context, shot, person, view, panel) shows an amber count and a comment action that open its thread there; below `xl` the column opens over the page from a Comments button, straight at the part. The team's Visualise view carries the same markers and column, with spec 4's actions on its readiness line; after approval the team's page shows the approved version, read-only, the same way.

**Why.** The client approves the visual reel, so they should read it as the team built it (user, 8 Oct: "the review surface is effectively the same as Visualise, just that the client reviews it"). Full threads under each shot of a narrow pane and under storyboard tiles crowd the board, worst on the phone the client opens the link on.

**Rejected.** Spec 1's table with the panel beside each shot (the first build). Threads inline under each part. A third layout of the reel for review.

**Refines →** D352, D356, D357. **Originated →** `2026-10-08-script-copilot-4-client-review-design.md` §4, §6; decisions 4.14–4.17.

### D359 — An avatar is commented on whole: one box on its card, no comment per view *(recorded 2026-10-09)*

**Decision.** A client comments on a cast member's avatar as a whole, never on one of its four views. The review cast card drops the comment button under each view; beside the views and the voice it carries one comment box (on a share with avatars, while comments are open) that posts on the cast member, so the thread is the person's in the Comments column. The box replaces the comment button in the card's header, which keeps the person's comment count; a script-only share has no avatar and so no box, and there the header keeps its button. A version no longer offers a view as a part, so the comment route refuses one, and the team's Visualise view draws no marker on a view. The `view` part kind stays in the data only so comments made before this still read; nothing migrates them.

**Why.** User, 9 Oct, from the review screen: "I don't want per view commenting", with one text area for the whole avatar drawn in the card's empty space beside the views. The design canvas's own avatar comment ("Could she have more grey in her hair?") is about the person, not a view.

**Rejected.** Keeping per-view comments beside the avatar box. Migrating comments already made on a view to the person (user: "don't worry about existing comments").

**Refines →** D352, D357, D358. **Originated →** `2026-10-08-script-copilot-4-client-review-design.md` §5, §6, §11 criterion 3; decision 4.12 (amended 9 Oct).

### D360 — Delete in the library is for unwritten scripts only, and archives *(recorded 2026-10-09)*

**Decision.** A script the copilot has not written yet (at Generate, no draft) can be deleted from its card in the Scripts library, behind a confirm. Delete sets `archived_at`, which every script query already filters, in one conditional update that matches only an undrafted Generate script, so a draft landing at the same moment wins. The route refuses a drafted script (409) and gives a 404 for a missing or another client's one. No row is removed.

**Why.** User, 9 Oct: stale unwritten scripts made while trying the copilot clutter the library and keep their old opening. An unwritten script owns nothing beyond its brief and conversation, so deleting it needs no further rules.

**Rejected.** Delete at every stage: a drafted script owns storyboard generations, a client review link and the append-only activity log (spec 4 §7), so deleting it needs product rules (a live review link, an approved script) not yet decided. A hard `DELETE`: it cascades through those tables and can't be undone.

**Originated →** this conversation; no spec section.

**Superseded by →** D384.

### D361 — The copilot's questions never repeat their chips *(recorded 2026-10-09)*

**Decision.** When the copilot asks for a piece of the brief, the one-tap chips under the message carry the options and the skip; the message only asks, plus what no chip can do ("describe your own", "name someone new"). The format question offers the formats in the client's finished scripts as chips (carried in the Generate state while there is no draft), and the lead question offers every saved avatar, not the first three. The opening is three short lines: what the copilot works from, the four pieces, the format question. The Jackfruit-only "option" hint and the two demo starters are gone.

**Why.** User, 9 Oct: the opening was "a block of paragraph", the format question should "give you options as chips", and "if the chips provide options remove it from prose". The library's formats repeated twice, and "UGC, review first" read as two items in a comma list.

**Rejected.** Listing the formats as bullets in the message (repeats the chips). Keeping the demo starters beside the format chips (crowds the row).

**Refines →** spec 2 interaction model §3.0 (the copilot's wording). **Originated →** this conversation.

### D362 — "Who leads?" is asked for every format; a lead chip links that exact avatar *(recorded 2026-10-09)*

**Decision.** The copilot asks who leads for every format, Founder-led included, with the client's saved avatars as chips. For a Founder-led reel the Specific avatars (an uploaded photo of a real person) come first. When two avatars share a name, a chip names its kind: "James · Specific", "James · AI". A lead chip sends its avatar id with the message, and the turn sets the lead from it in code; the model's reading of the name cannot override it. The card and the first draft put that avatar on the lead. The confirmation card's cast shows each linked avatar's face and label, and "Lead" once.

**Why.** User, 9 Oct: a Founder-led card came back with Meenakshi as the lead ("founder lead needed to be James", "as specific avatar"). Skipping the question left the lead to the model, which followed the conversation, and the client has two ready avatars named James, so even a right name could link the wrong one.

**Rejected.** Keeping the skip and filling in the client's Specific avatar: it only works while a client has exactly one, and breaks silently when a second is added. Picking only after the draft (the cast list already allows it): the angles, card and draft are all written around the lead, so it has to be settled first.

**Supersedes →** spec 2 interaction model §3.0 "Founder-led skips it: the cast is James". **Originated →** this conversation.

### D363 — Mark final is there once a draft exists; open items ask first, they no longer block *(recorded 2026-10-09)*

**Decision.** On Generate, Mark final is enabled as soon as the script has a first draft (and the copilot is not mid-reply). When the fill-to-final list (spec 2 §8) still holds items, clicking it opens a confirm that names them (a confirmation by what to confirm, anything else by its label; the first four, then "and N more"); "Mark final" moves the script to Visualise, Cancel keeps it. With nothing open it moves at once, as before. The route moves any drafted script on the version it read; it refuses only a script with no draft, one not at Generate, or one edited meanwhile. Open items, unticked confirmations included, stay in the script's notes.

**Why.** User, 9 Oct: after "write it", Mark final sat disabled waiting on the post date and the To-confirm checkboxes at the bottom, which the team often settles later with the brand. The script reaches the client only when someone shares it from In review (D348–D358), so a human step still stands between an open item and the client.

**Rejected.** Keeping `[placeholders]` blocking while letting confirmations through: the user chose the confirm-for-everything version. Removing the check entirely (no confirm): the list is the only reminder before the script moves on.

**Revises →** D333 (the route's "only when the fill-to-final list is empty" check). **Originated →** this conversation.

### D364 — Nano Banana 2.1 goes through the Interactions API; the older Gemini image models stay on generateContent *(recorded 2026-10-10)*

**Decision.** `gemini:gemini-nano-banana-2.1` is a new image model whose provider path calls `ai.interactions.create` (`@google/genai` ≥ 2.28): reference images first, prompt text last, `response_format: { type: "image", aspect_ratio, image_size }`, `store: false`, image read from `output_image`, input tokens from `usage.total_input_tokens`, image output tokens from the `image` entry of `output_tokens_by_modality` (`total_output_tokens` also counts the model's text: measured 1411 against 1120 for the image). It offers 1:1, 16:9, 9:16, 4:3, 3:4 and 21:9 at 1K/2K/4K, priced at Google's published $0.0336 / $0.0504 / $0.113 per image. Nano Banana, 2 and Pro keep their `generateContent` path unchanged. The same change moves `openai` to v7 (whose only breaking change is a Node 22 floor; Trigger.dev defaults to node-24).

**Why.** Google's image-generation docs serve this model through the Interactions API only. Its pricing page lists no 512 price, so 512 is not offered; 4:1/1:4 are not in its documented ratio list.

**Rejected.** Moving the older Gemini models onto Interactions in the same change: they work on generateContent and nothing requires the move.

**Originated →** this conversation.

### D365 — GPT Image 2.5 Flare and Sunburst are priced from a measured table until real usage refines it *(recorded 2026-10-10)*

**Decision.** `openai:gpt-image-2.5-flare` and `openai:gpt-image-2.5-sunburst` join the OpenAI image models on the existing Image API path, with one shared param spec: quality low/medium/high/xhigh/max/auto, background auto/opaque/transparent. Their token rates are OpenAI's published $5 text in / $8 image in / $30 image out. The per-image reservation table is measured: one live generation per quality × size on 2026-10-10 (both models returned identical token counts in every cell; max at 1024×1024 is 7024 tokens, $0.21). Reference images reserve at gpt-image-2's 1550 tokens each (measured 1024 for a 1024×1024 reference).

**Why.** OpenAI publishes no per-image table for 2.5, and states the GPT Image 2 calculator does not estimate its token use, so copying gpt-image-2's table would be a guess, with nothing at all for xhigh/max.

**Rejected.** Reusing gpt-image-2's per-image table: different consumption, and no xhigh/max rows.

**Originated →** this conversation.

### D366 — Image and Composite generations run as background jobs *(recorded 2026-10-12; refines D26, supersedes D35's rejection)*

**Decision.** Image Gen and Composite generations, including edits, run as the `image-generate`
Trigger.dev task, the same pipeline as video: the route reserves and starts the task, the task
uploads through signed URLs and reports to the generation webhook, which graduates the version.
One generation at a time per node. Paid generation tasks report `failed` only when the failure is final, and never retry a failure after the provider returned — the rule `video-voice-change` already followed. `image-generate` retries once (a failed image call is not billed); `video-generate` does not retry (its jobs are billed when submitted). Before this, `video-generate` reported `failed` on every attempt and then retried, so a retry that succeeded was paid for and discarded. Each node's generation status is read from the canvas's one generations feed (one query and one realtime channel per canvas), never a query or channel per node.

**Why.** Synchronous image runs were lost when the operator left the canvas or closed the tab, and
slow models (GPT Image high quality) approach the function time limit. D26 anticipated degrading a
slow synchronous path to the asynchronous one; in practice image durations made that the norm.

**Rejected.** Keeping the work in the Vercel function after responding (`after()` / `waitUntil`):
still bound by the function time limit and no retries. A task that writes to the database directly:
duplicates the completion logic outside the authenticated webhook (D89) and its org check (D79).

**Originated →** `2026-10-12-async-image-generation-design.md`.

### D367 — The first draft's skeleton shows the moment writing starts *(recorded 2026-10-12)*

**Decision.** When the person confirms the brief, the turn sends an empty draft line (`EMPTY_PARTIAL_DRAFT`) before the writer is called, over the existing NDJSON `{type:"draft"}` channel. On it, the Generate workspace's right pane shows the script's skeleton (context card, two cast placeholders, five shot rows, laid out as `ScriptView` lays them out). Once the header arrives, the real view replaces it, with placeholder rows kept below the last shot (`ScriptView`'s `pendingShots`) until the draft is saved. While a draft is being written, the copilot's thinking pill uses writing verbs ("Writing the first draft", …) instead of "Mulling angles".

**Why.** The writer (Gemini 3.1 Pro) thinks for about 25 s before its first token, and the pane stayed on its empty state through all of it, with a pill that still said "Mulling angles". The server knows it is writing as soon as the quick model reads the confirm, so the signal costs nothing and never guesses.

**Rejected.** Showing the skeleton on the client when the message reads like "write it": the server decides (a confirm can fail to read), and its signal arrives about a second later anyway. Shortening the wait with a lower thinking budget: tried on 2026-10-09, drafts lost shots. Streaming the model's thought summaries: bigger than the problem.

**Refines →** D337 (the first draft streams into the right pane).

**Originated →** this conversation.

### D368 — A pasted script is imported, not written *(recorded 2026-10-12)*

**Decision.** A long, many-line message goes to the quick model's `script_detect`, and a whole script goes to the writer's `script_import`, which reads the paste in the draft's shape and streams it into the pane. Plain code (`buildImport`, with `NARRATOR` in `constants.ts`) cleans the markdown, estimates missing lengths, resolves the reel number, keeps leftovers in the notes under "From the pasted script", and writes the reply. All word-for-word mismatches are grouped into ONE open item carrying every mismatched field path. When the kept text exceeds the 8,000-character notes cap, the reply says so and an open item is added. After an import, avatar chips ask who plays each character; they link via the existing cast PATCH route, and only on a tap.

**Why.** Agencies already have scripts, and the rule "use it exactly, else guess and ask" is only trustworthy where it can be checked.

**Rejected.** The brief reader also classifying (it doesn't run once a draft exists); letting the model estimate lengths (code is repeatable and testable); a heuristic-only detector (it can't tell "add these two shots" from a script).

**Refines →** D337, D367.

**Originated →** docs/superpowers/specs/2026-10-12-script-copilot-paste-a-script-design.md.

### D369 — Every imported VO and card is checked against the paste *(recorded 2026-10-12)*

**Decision.** `unmatchedShots` compares every imported VO and card with the paste, ignoring spacing, quote style and markdown formatting only. Mismatches are named in the reply and become one open item listing every mismatched field path.

**Why.** "Word for word" is shown, not trusted.

**Rejected.** Fuzzy matching (it would hide a changed word).

**Refines →** D368.

**Originated →** docs/superpowers/specs/2026-10-12-script-copilot-paste-a-script-design.md.

### D370 — A guess is an item to confirm with the fields it filled *(recorded 2026-10-12)*

**Decision.** Confirmations gain `paths`. `changeWithRetry` settles a guess when an edit changes one of its fields, and a patch marked `replaces` (an accepted import) is exempt.

**Why.** Spec A2, "until answered or edited", and every write already passes through `changeWithRetry`.

**Rejected.** A separate guesses list (a second open-items mechanism); settling in each route (five places to forget).

**Refines →** D368.

**Originated →** docs/superpowers/specs/2026-10-12-script-copilot-paste-a-script-design.md.

### D371 — A paste over a draft is read first, then offered on a replace card *(recorded 2026-10-12)*

**Decision.** The card is `kind: "import"` and is settled by the proposals route. The paste limit is 30,000 characters (`MAX_PASTE_CHARS`); a non-script message keeps 4,000 (`MAX_MESSAGE_CHARS`).

**Why.** Spec Q1 (a), so accepting is instant and the card says what it holds.

**Rejected.** A card first and parsing on accept (the card couldn't summarise the paste).

**Refines →** D368.

**Originated →** docs/superpowers/specs/2026-10-12-script-copilot-paste-a-script-design.md.

### D372 — An approved script starts one canvas, and the canvas remembers it *(recorded 2026-10-13)*

**Decision.** `canvases.source_script_id` (migration 0056: unique when set, `on delete set null`) records the approved script a canvas was created from. `createCanvasFromScriptAction` makes that canvas, or returns the existing one, including when a second request races the first (the unique index). The approved script's page shows **Create canvas** (the New canvas dialog, name pre-filled with the script's title), then **Open canvas** once the canvas exists. Deleting the canvas (a hard delete) frees the script to make another.

**Why.** After approval the next step was four moves across three pages, and nothing stopped a second canvas for the same reel.

**Rejected.** A column on `client_scripts` (a deleted canvas would leave a dangling pointer). Finding the canvas by scanning Script nodes (the node holds a copy of the script, not its id).

**Refines →** spec 1 §5.2 (an approved script onto a canvas).

**Originated →** docs/superpowers/specs/2026-10-12-script-to-canvas-design.md.

### D373 — "Parsing" is canvas-store state, and the canvas adds the script itself *(recorded 2026-10-13)*

**Decision.** A transient `scriptParsing` flag in the canvas store replaces the Script node's local parsing state. Whoever parses sets it: the node's own view, the gallery, or the Create-canvas hand-off. While it is on, the node reads "Parsing script…" and its view, if opened, shows the "Parsing script…" skeleton, never the upload screen. The dialog hands off through `?addScript=<id>`. The headless `AddScriptFromUrl` removes the parameter, then runs the existing `useAddScriptNode`, which fills the new canvas's seeded empty Script node (keeping its KB wire) or adds a node at the viewport centre when there is none.

**Why.** A gallery-started parse showed "Not extracted" and the empty upload screen while it ran. One path for every add keeps the parse, the avatar attach and the toasts in `addScriptToCanvas`.

**Rejected.** Seeding the Script node with the script on the server (a second copy of the parse and avatar logic). Saving "parsing" in node data (a closed tab would leave the node stuck). Opening the script's view automatically when the parse ends (the spec keeps it openable, not opened).

**Refines →** D372; spec 1 §5.2.

**Originated →** docs/superpowers/specs/2026-10-12-script-to-canvas-design.md.

### D374 — A Dubbing node dubs one connected video's current take *(recorded 2026-10-15)*

**Decision.** A new `dubbing` node accepts exactly one Video Gen input (the first per-target incoming limit, `MAX_INCOMING`); Video Gen gains an output handle for it, and the rail's Add chip works as in other views until that one input is wired. The server reads that node's active version when Dub runs and uses it as-is, so a voice-changed take is dubbed in its changed voice. The focus view has one control, **Dub into** (a language), plus Dub and Lip sync buttons. The source's spoken language is English.

**Why.** Localising an ad is a step of its own on the canvas. The smallest useful version is one input and one choice.

**Rejected.** Voice, settings and model pickers (not needed for a first version). Several inputs per node (the rail's Add chip hides once one video is wired). Taking the source version from the client (rule 10).

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D375 — A Dubbing version holds original, dubbed and lip-synced *(recorded 2026-10-15)*

**Decision.** Each Dub run creates a version whose output is `{ language, original, dubbed, dubbedAudio, lipSynced }`. Lip sync writes `lipSynced` into the active version and overrides it on each run. It does not make a new version. Re-dubbing makes a new version, so earlier dubs stay in History.

**Why.** The three stages of one dub belong together. A lip sync redone on the same dub replaces the last attempt rather than piling up.

**Rejected.** A new version per lip sync (History fills with near-duplicates). One version that every run overrides (earlier dubs are lost). An approval gate before lip sync (an extra step and new state for little gain).

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D376 — One engine each for now: Sarvam dubbing, sync lipsync-2-pro via fal *(recorded 2026-10-15)*

**Decision.** Dubbing runs on Sarvam's Dubbing API with `voice_cloning: true`. Lip sync runs on `fal-ai/sync-lipsync/v2` with `lipsync-2-pro`. Each sits behind a small engine interface in `src/lib/dubbing/`. No model or vendor is shown in the UI.

**Why.** Sarvam covers the Indian languages our clients need, and it clones the presenter's voice in the same job. lipsync-2-pro takes our own video and audio URLs. The interface lets a second model or vendor be added without touching the node, routes or versions.

**Rejected.** ElevenLabs Dubbing (weaker coverage of Indian languages). Our own transcribe → translate → TTS pipeline (a far larger build). Kling lip sync (one face per pass, Indian languages undocumented).

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D377 — Dub and lip sync are background jobs that pay their vendor once *(recorded 2026-10-15)*

**Decision.** Two Trigger tasks follow the voice-change pattern: `video-dub` and `video-lip-sync`, with generation types `dub` and `lipsync` (no migration: `generations.type` is free text). Each makes its paid vendor call once. Polling uses `wait.for`, and polls and downloads retry in place. The task itself never retries (`maxAttempts: 1`). `failed` is reported through `onFailure` and refunds the credits. Polls give up after 12 minutes. The button's credit figure is the reservation, computed by the same pure cost function.

**Why.** Performance rule 12: long or paid work runs in the background and never pays twice.

**Rejected.** Vendor webhooks straight into our app (a second completion path beside the generation webhook). Task-level retries (they would create a second vendor job).

**Refines →** D284 (the voice-change task this copies).

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D378 — Dubbing offers a translation style; the dub is audio in, audio out *(recorded 2026-10-15)*

**Decision.** The Dubbing view's controls are two tabs, **Dub | Lip sync**, so each shows one primary action; the Lip sync tab is disabled until there is a dub, and every disabled control says why on hover. The Dub tab adds a **Translation style** select under "Dub into". It maps to Sarvam's `register`: Everyday (`modern-colloquial`, the default), Simple (`common-indic`), Formal, Traditional (`classic-colloquial`), Technical (`academic`), and Let it decide (`auto`). Each option shows a one-line hint, and an info tooltip explains the setting. The node remembers the last pick, and each version records its own style. The dub sends Sarvam only the clip's audio and asks for audio back (`export_options: ["audio", "srt"]`). The "Dubbed" stage is the original picture with that WAV laid in by ffmpeg.

**Why.** Research runs showed the translation's tone varies and matters (Tanglish versus formal Tamil), and the style is the one lever Sarvam's API offers. Uploading audio is about 6× smaller than video, the WAV is uncompressed, and the picture never leaves us. A real run also showed Sarvam's video job lists only the video export, not the mp3 its docs describe.

**Rejected.** Exposing the vendor's names (`register` values) in the UI. Voice, pace and preset-voice options (no request yet). Uploading the video and extracting the audio from Sarvam's dubbed copy (bigger upload, compressed audio).

**Refines →** D374 (one select became two), D376.

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D379 — Dubbing can use a preset voice, picked with previews, at a chosen pace *(recorded 2026-10-15)*

**Decision.** Under **Advanced** (closed by default, the section Avatars and Visualise use), the Dub tab offers **Voice**: the presenter's own (cloned, the default) or one of the 15 preset voices Sarvam accepts (amit, dev, ishita, kavya, manan, pooja, priya, rahul, ratan, ritu, rohan, shreya, shubh, simran, sumit; the list came from the API itself). The picker matches Change voice's: a field showing the name and gender with a play button, opening a dialog (All / Female / Male) of rows with a preview and **Use**. With a preset, **Pace** appears (slow, moderate, normal by default, fast). A preset sends `voice_cloning: false`, `voice_id` and `pace_preset`; the presenter's voice sends `voice_cloning: true` and no pace. Previews are generated on first play with Sarvam text-to-speech (`bulbul:v3`, the same speakers) in the dub language (English for Assamese, which its TTS lacks), stored once at `dubbing/voice-previews/v1/<voice>-<lang>.wav`, then served from storage.

**Why.** A presenter's clone suits most dubs, but noisy or very short takes clone badly, and some clients want a different voice. Pace does not change the dub's length: Sarvam fits each line to the original timing, and our ffmpeg step keeps the video's length.

**Rejected.** A plain select without previews (voices can't be judged by name). Generating previews ahead of time for all 165 voice-language pairs (paid for unused samples). Exposing pace with the cloned voice (Sarvam ignores it there).

**Refines →** D378.

**Originated →** docs/superpowers/specs/2026-10-15-dubbing-node-design.md.

### D380 — Shots are named in the script text, and the parse keeps the names *(recorded 2026-10-16)*

**Decision.** The canvas copy of a copilot script names its shots in a Shot column (S1, S2…, the names the copilot already shows). The Script node's parse (v12) returns each row's `label` as written, and a script that names its shots ("S3", "Shot 3", "Scene 3", "CLIP 3") gets exactly one row per named shot, in order. A bare timecode is not a name. Measured with real parses: 12/12 runs kept every name in order — a 14-shot copilot script, "Shot N" headings, "Scene N" headings, and an unnamed script that got no invented names (scripts/probe-shot-names.itest.ts, gpt-5.4-mini). The copilot writer reads printed scripts as examples, so it now sees the Shot column too: on fresh drafts from the production writer (gemini-3.1-pro-preview, Reel 04 + Founder-led, 1 run each, scripts/probe-script-writer.itest.ts) every row kept its name in order (S1–S10, S1–S9); its other failures — a 10-shot draft, "medicine" from the never-list — were already seen before this change (9-shot drafts on 2 of 3 runs, "medicine" on two models, 8–9 Oct), so no regression is visible at this sample size.

**Why.** The canvas threw away which shot a row was: the copilot's shot ids are not in the text, and the parse had no name field, so nothing on the canvas could say "this is shot 3". A name printed into the text survives every edit, paste and re-parse, which hidden ids cannot once editing is free. It also helps uploaded scripts that number their shots.

**Rejected.** A deterministic copilot → parsed-script converter that skips the LLM (two paths producing rows that drift, and edits would fall back to the LLM anyway). Printing the copilot's internal ids (unreadable in a script). Matching rows to shots by position (a merge or split shifts every later row).

**Refines →** D372, D286.

**Originated →** docs/superpowers/specs/2026-10-16-storyboard-to-canvas-design.md.

### D381 — A script arrives on the canvas with the storyboard the client approved, frozen on the node *(recorded 2026-10-16)*

**Decision.** Adding an approved script (Create canvas or the gallery) also hands over its approved panels: the ones frozen in the script's latest review version — the only version approval can approve — named by the script's order. The Script node keeps them as `storyboard`, never refreshed. A script with none gets no key.

**Why.** The panels the client signed off are the point; live picks can be redrawn during review or after a reopen. Keeping them on the node makes the canvas self-contained (Fan out and the gallery read the node, no extra fetch), and the node is already a frozen copy of the script (spec 1 §5.4).

**Rejected.** Reading `script_panel_picks` (not what the client approved). Fetching panels on demand from the canvas (a second source that can disagree with the text on the node).

**Refines →** D372, D351.

**Originated →** docs/superpowers/specs/2026-10-16-storyboard-to-canvas-design.md.

**Refined by →** D385: the canvas takes the script's current picks, not the approved version's frozen panels.

### D382 — Fan out wires each new shot's panel into it, and nothing further *(recorded 2026-10-16)*

**Decision.** For each node Fan out creates, every row it covers whose name matches a panel gets a File node pointing at the panel's stored image (no copy), placed under the shot and wired into its `image` handle. Only new nodes: a re-run adds no second panel, and a panel the person deleted stays deleted. Rows are spaced 360px instead of 170 when the script has a storyboard. Nothing is wired into prompt, Image Gen, Composite, the video prompt or Video Gen.

**Why.** On a Shot, an image on the image handle grounds the Shot Composer and nothing paid: the panel is three levels from Video Gen, which looks two up. Wiring past the shot is a choice the team should make after using this (operator, 2026-10-16).

**Rejected.** Wiring the panel into the image prompt automatically (deferred), or into Video Gen as a reference (reference support varies by model, and it skips the still).

**Amended (22 Oct 2026) — the layout.** Rows were 360px apart with each panel 190px under its shot, which assumed a 130px File card. A 9:16 panel's card is 345px, so every panel landed on the next shot. Fan out now makes one row per shot. The panel is centred under its Shot or Multishot card, 24px below it; several panels sit side by side as a centred group. The guided chain (image prompt, image gen, video prompt, video gen) grows right along each row. Rows are placed from estimates, then **laid out again from the cards' measured sizes** as they render and their panel images load (`settleFanOutRows`). Each row is as tall as its shot and panel, never less than 600px (a 9:16 Image gen or Video gen), with 96px before the next. A first version used fixed estimates. The real panel card, a 2:3 GPT image plus its filename footer, was 202 × 466 rather than 176 × 345, and the rows touched. Settling stops when one of those nodes is dragged, or after 15 seconds, so a later collapse or edit never moves the rows. It is never saved. Chosen by the user from drawn options. Rejected: the panel to the left of its shot (it moves every Shot's image handle off its bottom edge), and shots left to right (each shot's chain grows right and would run into the next shot).

**Refines →** D228, D28.

**Originated →** docs/superpowers/specs/2026-10-16-storyboard-to-canvas-design.md.

### D383 — A Multishot node shows an image; the gallery shows the whole storyboard *(recorded 2026-10-16)*

**Decision.** File, Draw, Image Gen and Composite may connect to a Multishot node, on an `image` handle with the Shot's id (so the wire survives a shot ↔ multishot flip). Nothing reads it: the multishot prompt resolves only its own direct upstream. The gallery's References tab shows a Storyboard group per Script node with panels, in shot order, labelled "S3 · HOOK — storyboard", even without a Drive folder.

**Why.** A Multishot row should carry its panel like any shot, but the multishot lane deliberately has no still (D230); reading the panel there is a separate decision. The gallery keeps every panel reachable when an edit unlinks one, which is why no warning is needed.

**Rejected.** Letting the multishot prompt read the panel now (deferred). A separate Storyboard gallery tab (the panels are references).

**Refines →** D230, D300.

**Originated →** docs/superpowers/specs/2026-10-16-storyboard-to-canvas-design.md.

### D384 — A script is deleted for good, unless a canvas, the client or a running draw depends on it *(recorded 2026-10-19)*

**Decision.** Every card in a client's Scripts library has a delete icon, at every stage. Deleting erases the script for good: its brief, copilot chat, storyboard (panel takes, picks and the generations behind them) and any review rows go through the existing cascades. One database function (`delete_client_script`, migration 0057) locks the script row and checks three blocks, in order; the first that applies wins and nothing is removed:
- a canvas was started from the script (D372's link), "has_canvas";
- it has a client review link, made on its first share, which never expires, "shared";
- a panel draw under way, "drawing": one of the script's generations is still running (at any age; the reconcile sweep fails and refunds a crashed one within about an hour, and erasing it first would orphan its reservation where the sweep can't refund it), or a panel take is still running and under 5 minutes old (the panel route's `maxDuration`), which covers the moment before the generation row exists.

The library loads the first two once for the page, so a blocked card's icon opens a dialog that gives the reason. The route returns the same reason with a 409 whenever its own check, made on fresh data, disagrees with the page. **Storage is never touched:** the panel image files stay. Scripts already archived under D360 stay hidden and are not purged. There is no role check, as before.

**Why.** User, 19 Oct: delete a script and "the storyboards should also be deleted, nothing else"; "if a script has at least one canvas then don't allow a delete"; a live client link, "block that one too"; deleted "for good". Canvases point straight at panel files: Fan out's File nodes, panels dragged from the gallery, and frozen Script-node storyboards (D381–D383 on their branch). Keeping the files keeps them all working, including canvases the script was only dragged onto. The lock comes before the checks, so a canvas, review or take insert at the same moment queues on its foreign key. The result is never "script gone, canvas unlinked".

**Rejected.**
- Looking inside every canvas for dragged copies: its cost grows with nodes, and the user picked the single check.
- Deleting the panel files: they would break images on canvases.
- Letting a delete go ahead mid-draw: the settle step would lose its generation row, and a draw the provider was already paid for would be refunded.
- Archive only: the user chose "for good".
- A way to turn off a client link so a shared script can be deleted: out of scope.

**Supersedes →** D360.

**Originated →** docs/superpowers/specs/2026-10-19-delete-script-design.md.

### D385 — The client may approve any share; the canvas takes the script's storyboard as it is now *(recorded 2026-10-19)*

**Decision.**
- Approve appears on the client's link for every share: the script only, the script and avatars, or the script, avatars and panels. The other approval rules (D354) stay: a typed name, the version on screen, refused when a newer version was shared, open threads named first, only the client approves. A partial share's note still says what the share holds, and no longer says approval comes later.
- When an approved script goes onto a canvas, it brings each shot's current pick, read when it is added, not the panels frozen in the approved version. A script with no picks arrives without a storyboard. The panels still freeze on the Script node once added (D381).

**Why.** User, 19 Oct: "approve needs to come for all types of share"; a script shared as script only had no way to be approved. And "what comes to the canvas is the current version, doesn't have to be the approved one, as the designer can decide to make changes post approval"; "don't complicate it".

**Rejected.**
- Keeping Approve on the full share only (D350): it left a script-only share with no way forward.
- Reading the approved version's frozen panels (D381's choice): it hides changes the designer makes after approval.
- A warning when a narrower re-share replaces a full one: no longer needed, since every share can be approved.

**Supersedes →** D350 in part (Approve only on a full share). **Refines →** D381, D354.

**Originated →** this conversation (no spec; a small change). Migration 0058 redefines `script_review_approve`.

### D386 — One way to share: the script, avatars and storyboard, every time *(recorded 2026-10-19)*

**Decision.** The Share dialog and the move into In review no longer ask what to include. Every new share freezes the script, its avatars and its storyboard as they are now, and the client approves that. The request carries no scope; the server always shares the full scope and ignores a scope an older page still sends. Versions shared before this keep the scope they were shared with, and still read as what they were (with their note), because a frozen version is a record of what the client saw.

**Why.** User, 19 Oct: "remove the extra ways of sharing, remove all that". A script-only share that the client approved (allowed by D385) left the approved page with no avatars or storyboard, which looked like they had been erased.

**Rejected.**
- Keeping three scopes and showing the current avatars and storyboard on the approved page: more rules for the team to keep in mind, and the approved page would no longer match what the client approved.
- Making the client link live instead of frozen: it would undo versions, and comments and approvals are tied to a version.
- Rewriting old partial versions to full: a version is a record of what the client saw.

**Supersedes →** D350 (three share scopes). **Refines →** D385 (Approve on any share is now moot for new shares), D349.

**Originated →** this conversation (no spec; a small change). No migration: the scope column stays, and new rows always say `panels`.

### D380 — An internal cost dashboard on production admin, fed by a nightly sync plus Refresh now *(recorded 2026-10-16)*

**Decision.** `/admin/costs` on production, super-admin only, shows both environments: Billed vs Recorded in rupees, accounts → clients → canvases (plus each client's avatars and scripts), providers, credit coverage, and six months. The page reads only summary tables in the production DB. A Trigger.dev task `cost-sync` fills them nightly at 02:00 IST (yesterday plus month to date; the previous month again on the 1st–3rd, then frozen), and on demand from **Refresh now** (current month, one run at a time, 10-minute window). Staging's records come from an aggregate-only RPC `cost_recorded_rollup` on the staging DB, called with a staging key held only in production's Trigger.dev environment. The web app never connects to staging.

**Why.** Balance-only providers (Kling, ElevenLabs) need a daily snapshot history, so a scheduled job is needed anyway, and provider bills lag about a day. Summary tables keep the page to one round trip per table regardless of generation volume (performance rules 1 and 5). Refresh now covers "I need today's number" without making the page call providers.

**Rejected.** Live queries on page load (slow, cross-region, provider rate limits, no balance history). An external BI tool (still needs the provider sync; another login; no links back into CreativeOS). Copying raw staging rows into production (only aggregates are needed).

**Originated →** docs/superpowers/specs/2026-10-16-cost-dashboard-design.md.

### D381 — "Recorded" is `generations.cost_usd`; providers bill only to provider × environment; one FX rate per month *(recorded 2026-10-16)*

**Decision.** Recorded = summed raw `generations.cost_usd` of succeeded generations (before the credit round-up). Credits appear only against `monthly_credit_limit`. Account, client, canvas, avatar and script figures are always Recorded: providers report totals, so Billed stops at provider × environment and the difference shows as "Not recorded". Where one key serves both environments, its bill is stored as `shared` and split at read time by each environment's share of Recorded, labelled as split. Rupees = USD × the month's stored rate (`cost_fx_rates`); a new month defaults to the previous rate. Providers without a billing API (Google AI Studio, Sarvam, plan fees) use a monthly manual entry. A failed provider fetch never writes zero; the old rows stay and the UI says they are stale. Tracking starts 1 Nov 2026, when OpenAI, fal and Kling have separate staging and production keys and their billing APIs attribute cost per key (OpenAI `group_by=api_key_id`, fal `auth_method`, Kling `api_key_name` on each deduction), so those three split exactly; nothing before November is synced. Only keys listed in `src/lib/costs/provider-keys.ts` count, because the OpenAI project and the Kling account also hold keys for other uses.

**Why.** `cost_usd` is the closest record to true provider cost; credits include round-up. Pretending to split a provider bill per canvas would be invented precision. A stored rate keeps past months stable.

**Rejected.** Recorded from credits (overstates by the round-up). Live FX (past months would drift). Including card forex fees and GST (not needed yet).

**Refines →** D77 (reads its ledger for the limit column).

**Originated →** docs/superpowers/specs/2026-10-16-cost-dashboard-design.md.

### D382 — A credit coverage registry lists every money-spending feature and whether it charges credits *(recorded 2026-10-16)*

**Decision.** `src/lib/costs/coverage.ts` lists each paid feature (area, label, providers, status `charged | logged | none`). The sync stores a `feature` key on every recorded row, and a test fails if a key has no registry entry. The dashboard shows the registry with this month's spend per feature. At recording: canvas generation tools, avatars and storyboard panels charge credits. Script parsing, split scene and compose save usage without charging. The script copilot, canvas assistant, knowledge base and image analysis, Apify research and import, uploaded-file reading and dubbing voice preview are not recorded at all.

**Why.** Unconnected features are the largest explainable part of "Not recorded", and listing them keeps connecting them visible work rather than something rediscovered later.

**Rejected.** Inferring coverage automatically from code (fragile). Leaving unconnected spend only inside the gap total (hides which feature to fix).

**Originated →** docs/superpowers/specs/2026-10-16-cost-dashboard-design.md.

### D383 — Clicking a version views it; restoring is a separate button *(recorded 2026-10-21)*

**Decision.** Every versioned node (Video Gen, Image Gen, Composite, Dubbing, Prompt, Video Prompt, Multishot Prompt) gets one History pattern: the list in the middle column and the version on screen in the output column. A row click, the `‹ vN of M ›` stepper or ↑ / ↓ views a version without changing the node. A bar above the output says which version is on screen and which one the node uses, with **Back to vN** and **Restore vN**. Restore lives only there; rows and chips no longer carry it. Closing the focus view returns to the active version. While an older version is on screen, everything that acts on the node's current output (approval, annotate, Change voice, Edit, dub and lip sync, prompt editing and Generate) is disabled. Thumbnails keep each version's real shape. Dubbing moves onto the shared `VersionHistoryList`. The prompt nodes' History pane gets the same two-column layout, and their `v1 v2` chips are replaced by the stepper.

**Why.** The only way to look at an old take was to restore it, which changes the node for everyone and triggers a save. Viewing is local, makes no requests (every version is already loaded) and writes nothing.

**Rejected.** A full-screen viewer over the focus view (hides the list; slower to compare takes). Keeping Restore in each row as well as the bar (two places for one action). Letting approval or annotate act on the viewed version (they would silently act on a version the node does not use). Leaving the prompt nodes on their own History and chips (the operator would learn two version models).

**Refines →** D180, D375.

**Originated →** docs/superpowers/specs/2026-10-21-version-viewing-and-media-fit-design.md.

### D384 — Node cards and previews take the media's own shape; nothing is cropped *(recorded 2026-10-21)*

**Decision.** Image Gen, Composite, Video Gen, File, Draw, Dubbing, Avatar, Client review and Post cards show their media whole, at its own aspect ratio. KB brand images and History thumbnails keep their real shape at a fixed height. One rule at two scales: output nodes (Image Gen, Composite, Video Gen, Dubbing) are 280–480px wide with media up to 500px tall; input tiles (File, Draw, Avatar, Post, Client review) are 176–280px wide with media up to 300px tall, edge to edge. Landscape cards hit the maximum width and portrait cards get narrower. Only extremely tall media is letterboxed. The size is measured when the media loads and saved on the node as `mediaWidth`/`mediaHeight`, only when it changed and only by the canvas lock holder, so reloads lay out without jumping. The Video Gen focus-view player and the loading placeholders use the real or chosen aspect ratio instead of a fixed 9:16. No node is an exception. Existing canvases are not rearranged.

**Why.** Generated output is mostly portrait video, and the old 16:9 crop and 64px strips hid most of it. A narrower card shows the whole picture without making the canvas much taller.

**Rejected.** Fixed 480px cards with letterboxing (portrait media fills under half the card). Free-height cards at 480 wide (a 9:16 card would be about 850px tall). One size range for every node (reference tiles would grow 2–3× and crowd existing canvases). Moving nodes on old canvases to avoid new overlaps (surprising; overlaps are easy to fix by dragging). Keeping the Avatar's 3:4 head crop as an exception (consistency across nodes was asked for explicitly).

**Originated →** docs/superpowers/specs/2026-10-21-version-viewing-and-media-fit-design.md.

### D387 — Shots collapse; what hides is derived from the graph, only the flag is saved *(recorded 2026-10-21)*

**Decision.** Each Shot and each Multishot can be collapsed (and Collapse all / Expand all tidy the whole canvas); they are the same root in either lane, so they behave alike, and a Shot ↔ Multishot flip lands expanded. The only saved state is `data.collapsed` on that node, persisted with the canvas, so everyone opening it sees the same layout. What hides is derived at render time: a node's owners are the Shots nearest upstream of it (ties give several owners); an input File or Draw takes the owners of what it feeds. A node hides iff it has exactly one owner and that Shot is collapsed, so shared files and multi-shot nodes never hide. Edges to hidden nodes are redrawn to the collapsed Shot (display only, never saved); a cross-shot reference keeps a label naming the two original nodes. A node never becomes hidden except by a collapse: new or newly wired nodes under a collapsed Shot expand it, and anything the tray, review drawer or copilot opens reveals its Shot first.

**Why.** Canvases with many shots are hard to read. Deriving membership from the graph means there is no membership list to keep in sync when nodes are added, rewired or deleted.

**Rejected.** Per-person collapsed state in a new table or localStorage (collapse is a tidy-up of a shared document, like positions). Storing `hidden` on each child node (rewrites many rows per toggle and drifts as the graph changes). React Flow sub-flows / parent nodes (would move nodes into shot-relative coordinates). Hiding shared files once every shot using them is collapsed (the prototype says shared files never hide or move).

**Originated →** docs/superpowers/specs/2026-10-21-collapsible-shots-design.md.

### D388 — An Editor node assembles the connected clips, and opens a full page, not a focus view *(recorded 2026-10-20)*

**Decision.** A new `editor` node type. Its inputs are Video Gen and Dubbing nodes, at any approval status, as many as the user connects. It has no output handle. Dubbing gains its first output handle, which connects only to the Editor. There is **one per canvas**: every way of adding a node (the add menu, a shortcut, paste, duplicate, the copilot) refuses a second one and says why. The card shows its title, its sources, the piece count and total length, a strip of the cut, and **Open editor**; it edits nothing itself. Opening it, from the card or through `open_node`, goes to a full page at the canvas URL plus `/edit`, with **Back to canvas**. What leaves the editor is a Premiere package (D389); CreativeOS renders no video.

**Why.** The team assembles CreativeOS clips somewhere else today, one download at a time. A timeline with four lanes, a stage and two side panels needs the whole screen. One Editor per canvas keeps "the reel" unambiguous: one edit, under the canvas's one lock (D391), with one set of generation locks to explain (D390).

**Rejected.**
- The slide-up focus view every other node opens: too small for a timeline. *(User's call; it departs from the convention on purpose.)*
- Several Editor nodes on a canvas: two reels sharing sources would make the generation locks hard to follow.
- An output handle, for example into Review: the final cut is made in Premiere and comes back by upload, as today.
- Rendering an MP4 in CreativeOS: the editor makes the rough cut; Premiere makes the final cut.

**Refines →** D64 (each node type owns what opening it does), D72 (a new target type), D374 (Dubbing gets an output).

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md.

### D389 — The Premiere package is written in TypeScript: FCP7 XML plus OpenTimelineIO JSON *(recorded 2026-10-20)*

**Decision.** The export writes Final Cut Pro 7 XML ("xmeml"), which Premiere imports, and an `.otio` JSON file, both directly in TypeScript. No Python and no OpenTimelineIO install run anywhere. Premiere Pro is the only target. The sequence matches what Premiere's own export contains:
- V1: the pieces in order, with their trims.
- A1/A2: each piece's own sound, a stereo pair linked to its picture (`groupindex 1`).
- A3/A4: the dub, linked to the picture (`groupindex 2`). The original sound under it stays on A1/A2 with `enabled FALSE`, so it can be switched back on.
- V2: the captions (D393).

Frame rates and lengths come from each take's measured facts (D392), never a constant. The package also holds an SRT, a manifest, a README, the caption fonts and a `media/` folder with exactly the files the reel uses. The README and the export dialog both say to **drag `creativeos-premiere.xml` into Premiere's Project panel**.

**Why.** The spike (D394) wrote the export this way, and the package opened in the user's Windows Premiere on 2026-10-20 with linked sound, the dub on its own tracks and styled captions. The prototype's Python service only used OpenTimelineIO's `fcp_xml` adapter, and that adapter writes each clip's audio as an empty stub reusing the video clip's id and drops `<link>`, so sound arrives unlinked. The prototype also assumed 25 fps; our clips are 24 fps (121 frames for 5.04 s), so it asked Premiere for frames past the end of every clip. Premiere's Import screen ignores sequence XML and silently builds "Sequence 01" from the MP4s, which reads as a broken export unless the user is told where to drag it.

**Rejected.**
- A Python service, or a Trigger.dev Python extension, running OpenTimelineIO: its adapter loses linked audio, and a Premiere-only export needs no format hub.
- Other editors (Resolve, Final Cut, CapCut): not asked for.
- Absolute media paths: a package built in the cloud can't know where it will be unzipped. Relative paths need one relink at most.

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md (§9, §11).

### D390 — A clip connected to the Editor can't generate; switching its version still works *(recorded 2026-10-20)*

**Decision.**
- While a node feeds the Editor, generation is refused on:
  - the connected node: on a Video Gen, no generate and no Change voice (a voice change makes a new take); on a Dubbing node, no dub and no lip sync (its voice and pace are settings of the dub);
  - the Video Gen feeding a connected Dubbing node.
- Nothing further upstream is locked. Prompts, images, composites and scripts stay usable.
- **Switching to another version from History stays allowed**, and the reel follows. A shorter version pulls trims in to fit; a lip-synced picture or dub the new version lacks falls back to Original. Both tell the user.
- The server enforces it. The four start routes (video generate, voice change, dub, lip sync) check the lock in one database call and refuse with a reason, so another tab, a teammate or a script is held too. The copilot has no generate tool today; its connect tool gets the same connect refusal as the canvas. In place of the action, the node says *"In use by the Editor · Disconnect to generate"*, or on the Video Gen behind a dub, *"Locked by its dub · feeds the Editor"*.
- Connecting a clip to the Editor is refused while it is generating or has no finished take, and the user is told to connect it once it finishes.
- Removing the connection lifts the lock.

**Why.** A finished generation always becomes the node's current take. A regenerate, or a job that finishes after the clip was connected, would change a reel that was already cut, which the design names as an anti-goal. Upstream prompts and images also feed clips that aren't in the reel, so locking them would block unrelated work. Switching versions is a visible choice the user makes, and they wanted it kept.

**Rejected.**
- Locking everything upstream: it would freeze shared prompts and images.
- Hiding the buttons only: a second tab or the copilot would still generate (D97: the server enforces rules).
- Pinning each source to the version it had when connected: the user wants the reel to follow a version switch.

**Refines →** D72 (the connect rule can now refuse with a reason), D97, D374, D284.

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md (§4, §5).

### D391 — The edit has its own record, saved under the canvas lock *(recorded 2026-10-20)*

**Decision.**
- The reel's edit lives in its own row, keyed to the canvas and the Editor node, not in the node's data. It holds the order, the pieces and their trims, each piece's picture and sound choice, the captions with their position and style, and the reel's shape (9:16 or 16:9).
- The editor page saves it automatically through its own route. The route accepts a write only from the session holding the canvas lock (D33), and a write that changes nothing is not sent.
- Opening the editor in the same tab carries the lock from the canvas to the editor. Both pages use the tab's one lock session id, and on the way between them the page being left flushes its save and skips the release it normally sends on unmount (a per-tab handoff flag), so that release can't land after the next page has taken the lock. While the editor is open, the canvas is read-only in every other tab and for teammates, as when anyone holds it. Someone who opens the editor without the lock sees it read-only.
- Trims are stored by time, in seconds, and turned into frames only on export, so a lip-synced file with another frame rate or length still lines up.
- Deleting the Editor node deletes its edit, after the canvas's usual confirm ("This can't be undone"; the canvas has no undo). The row cascades with the node's row.

**Why.** Canvas autosave doesn't run on the editor page, and writing the edit into node data would rewrite the whole canvas on every trim (performance rule 4). The canvas lock already gives one writer and a read-only view for everyone else. Reusing it means nothing can change under an open editor, and no live sync is needed.

**Rejected.**
- Storing the edit in node data under canvas autosave: autosave doesn't run on `/edit`, and every trim would rewrite the canvas.
- A separate editor lock: a teammate could change the sources on the canvas under an open editor, which would need live sync.
- Trims in frames: a source at another frame rate would shift every cut.

**Refines →** D33, D201.

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md (§8, §10).

### D392 — Media facts are measured on the server, once per take; the export is a background task *(recorded 2026-10-20)*

**Decision.**
- Each file the editor can place has its media facts measured once on the server and kept with the take: a Video Gen take's video, and a Dubbing take's original, dub audio and lip-synced files. The facts are frame rate, frame count, duration, picture size, and audio channels and sample rate.
- A file is measured the first time the editor needs it, by reading only its header: mediabunny over HTTP range requests, in the route that loads the editor. The result is kept in a `media_facts` table keyed by the file's stored URL. Measured on 2026-10-20: a 5.15 MB CreativeOS clip took two range reads, about 288 KB, and gave 24 fps, 121 frames, 720×1280, stereo at 32 kHz, the same figures the spike read in the browser. Takes made before the Editor existed are covered the same way, so there is no backfill job.
- The **Premiere export runs as a Trigger.dev task.** It reads storage directly, writes the zip to storage and hands back a download link. The page starts it once and polls lightly.
- An export fails whole. A source it can't read fails it with a plain reason, and no package is left that looks complete.
- Quiet-section detection for one piece reads through the existing same-origin proxy (D245).

**Why.** Storage sends no CORS headers (D245). The browser can play a clip but can't read its bytes, so it can neither measure a file nor zip it. Zipping through our server functions would stream every byte of every clip through a request with a time limit. A background task has no such limit, and it is how long work runs here (performance rule 12, D264). Measuring once per take keeps opening the editor at one read, however many clips there are.

**Rejected.**
- Zipping in the browser through the media proxy: every byte passes through a function, and the proxy has no Range support.
- A CORS policy on the bucket: D245 already declined that infra change.
- Measuring in the browser (the spike's mediabunny probe): it only worked on local files.
- Measuring with ffprobe in a Trigger.dev task: the first open of the editor would wait on a queued run.
- Measuring when each take is made: it touches every video provider's completion path, and older takes would still need a backfill.

**Refines →** D245. **Builds on →** D264.

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md (§10).

### D393 — Captions reach Premiere as styled Graphic titles, in fonts from a fixed Google Fonts list *(recorded 2026-10-20)*

**Decision.**
- Each caption is exported as a Premiere Graphic: a `GraphicAndType` clipitem on V2 carrying its text, font, size, colour and position.
- Its "Source Text" parameter is base64 of a u32 little-endian byte length, four zero bytes, then UTF-16LE JSON, decoded from a title Premiere exported (OpenTimelineIO's `premiere_generators.xml` sample). "Position" is `x:y`, each from 0 to 1.
- Because that format is undocumented:
  - the package also carries an SRT (text and timing only) as the fallback;
  - the repo keeps the caption-probe test, which writes our title next to Premiere's own, to re-check each new Premiere version.
- **Fonts come from a fixed list of open-licence Google Fonts.** They ship in the package, and the stage renders the real font, so what the user sees is what Premiere shows. These fonts are reel content, not interface: they appear only in captions on the stage and in the package. That is an intended exception to the two-UI-font rule (AGENTS.md, *Frontend aesthetics*).
- A caption belongs to the piece it starts in and moves with it. Deleting the piece deletes its captions. There is no background box; a soft shadow keeps the text readable.

**Why.** An SRT arrives in Premiere as a plain caption track with almost no styling, so the styling the user set would be lost. Shipping the fonts means Premiere doesn't substitute one the editor's machine lacks, and an open licence is what allows them to ship. Captions tied to pieces stay with the speech when an earlier piece is trimmed or moved.

**Rejected.**
- SRT only: no styling survives.
- Any font the user picks: the package could only ship fonts whose licence allows it, and the stage could not promise a match.
- Captions timed against the whole reel: trimming an earlier piece would knock every later caption out of sync.

**Originated →** docs/superpowers/specs/2026-10-20-rough-cut-editor-design.md (§7, §11).

### D394 — The rough-cut spike stays on its own branch and is never merged *(recorded 2026-10-20)*

**Decision.** The spike (`/spike/rough-cut`, branch `spike/rough-cut-editor`, commit `216ed101`) is reference only. The product reuses its writers, timeline maths, playback hook and tests by copying files into their product homes (`git checkout spike/rough-cut-editor -- <file>`, then move them). Nothing is merged or cherry-picked from it. The implementation plan names each file it ports. Once the product ships, the branch is deleted or kept as an archive.

**Why.** The spike's route, page, panels, and browser-only probe and zip don't belong in the product. A merge or cherry-pick of `216ed101` would bring them all along. Porting file by file keeps what the spike proved, the writers and their tests, and nothing else.

**Rejected.**
- Merging the spike and deleting what isn't needed: a leftover route or dependency is easy to miss.
- Rewriting the writers from scratch: it would lose the tests and the details verified in Premiere.

**Originated →** docs/superpowers/plans/2026-10-20-rough-cut-editor-HANDOFF.md (§3).

### D411 — Auto captions come from ElevenLabs Scribe v2 with word timing, once per stored file *(recorded 2026-10-22; numbered D395 on the editor branch, renumbered at merge because staging's D395 took that number)*

**Decision.** The Rough Cut Editor transcribes the sound each piece plays (the dub audio when its sound is Dubbed, else the take's file) with ElevenLabs Speech-to-Text, `scribe_v2`, by URL (`source_url`), with word timestamps and the language detected. Results are stored in `media_transcripts`, keyed by the file URL, so a file is never paid for twice. A run is one `generations` row (`type: "transcribe"`, owned by the Editor node) and one `background_jobs` row (`kind: "editor-transcribe"`); the task pays each file once (`maxAttempts: 1`), writes each transcript as it lands, and settles credits for the seconds that succeeded. The engine sits behind an interface in `src/lib/transcribe/`; no vendor name reaches the UI.

**Why.** A test on five Reel 2 clips returned every word with a start and end time, English at 94–99% confidence, in about 4 s per clip, and the times landed within a frame at 24 fps. Scribe covers the Indian languages our dubs use, the key is already held (voice change, D284), and reading by URL means no media passes through our functions (rule 8). Keying by URL follows `media_facts` (D392): takes are immutable files.

**Rejected.** OpenAI Whisper (looser word times; its newer models give none). Sarvam's dub SRT (line timing only, dubs only). Transcribing in the browser (storage sends no CORS headers, D245). One generation per file (a five-clip reel would round up to five minimum charges).

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§3, §4).

### D396 — One caption style for the reel; presets are looks and never move or retime *(recorded 2026-10-22; refines D393)*

**Decision.** The edit carries one `captionStyle` (font, size, colour, word by word and its colour, plus outline, box, caps and upcoming-word treatment set by four presets, and the x/y position). Every caption uses it; there are no per-line styles. Dragging a caption on the preview moves every caption, a corner handle resizes, both snap to the centre lines. Presets change the look only. The edit document becomes `v: 2`; a v1 edit takes its first caption's look.

**Why.** Other editors treat captions as one layer (Descript's captions layer, CapCut's "apply to all", on by default). Styling one line at a time made a reel's captions drift apart and was the main source of confusion in the first mock. The user asked for only the controls that are needed.

**Rejected.** Per-line overrides and an "apply to all" switch (removed after review as rarely used). A preset that also sets position (picking a look would undo the user's drag). A position slider (dragging is what editors expect).

**Refines →** D393 (font, size and colour were per caption).

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§5, §7).

### D397 — Word times are stored in source seconds; one frame rule serves the preview and Premiere *(recorded 2026-10-22; refines D393)*

**Decision.** A caption may carry `words` (`text`, `at`, `duration`), in seconds of its piece's source, like the caption's own `at`. `wordFrames` turns them into sequence frames (start = round(at × fps), active until the next word starts) and is the only place that does, for both the preview and the export. The preview's clock follows `requestVideoFrameCallback` (`mediaTime` of the frame on screen) while playing.

**Why.** Source seconds keep words in sync when earlier pieces are trimmed or moved, as captions already are. A shared rounding rule means a word cannot appear a frame apart in the preview and Premiere. The frame callback reports the frame actually shown, where `currentTime` read per animation frame can be a frame off.

**Rejected.** Reel-time word times (break on every trim). Rounding separately in each renderer.

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§5, §6).

### D398 — Word by word reaches Premiere as one editable title per word *(recorded 2026-10-22; extends D393)*

**Decision.** With word by word on, each caption is written as one Graphic clip per word, timed by `wordFrames`, each holding the whole line with per-character style runs: the word being said in its colour, upcoming words dimmed (a solid mixed colour) or hidden (no fill, no stroke) so the layout matches the preview. Off: one clip per line. Outline, box and caps map onto the title's stroke, back-fill and text. Before building on any of this, a probe file is opened in the user's Premiere; whatever Premiere doesn't read is replaced (for hidden words: each clip holds only the words said so far).

**Why.** Premiere titles carry per-character runs (the format D393 decoded), so every clip stays retypable text, which the user required. Premiere has no per-character opacity, hence a solid dim colour shared with the preview.

**Rejected.** A rendered transparent overlay video (not retypable). Essential Graphics templates driven by a Premiere extension (a separate install, fragile APIs). SRT only (no styling).

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§8).

### D399 — Auto captions is one button with its cost on it; edited lines are never rewritten *(recorded 2026-10-22)*

**Decision.** "Auto captions · N credits" (or "· free" when every file is transcribed) runs at once: no dialog, language detected, the reel's style applied. A toast offers Undo. Re-running rewrites only lines Auto captions wrote and nobody edited; lines added or edited by hand stay. A clip that fails says why in place, offers Try again, and is refunded; the others are captioned.

**Why.** The user asked for the simplest path. The figure on the button is the reservation (D377), so a confirmation step adds nothing, and Undo covers a mistaken click.

**Rejected.** A dialog with language, look and cost (cut in review). Re-running that overwrites edits.

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§2, §4).

### D400 — The editor has undo and redo *(recorded 2026-10-22)*

**Decision.** The editor store keeps up to 100 earlier documents. Each `apply` is one step, each drag one step, and a no-op is not recorded (rule 4). Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y, never while typing. History lasts for the page visit.

**Why.** Every editor the user compared has it, and one-click Auto captions is only safe to offer without a dialog when it can be undone.

**Rejected.** Undo for captions only (two models of "undo" on one page). Persisting history (no request; the edit is saved anyway).

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§10).

### D401 — A new take keeps its captions and offers to caption it again *(recorded 2026-10-22)*

**Decision.** Each auto caption records the sound URL its words came from (`from`). When a piece's sound changes (a new take, or its sound switched to the dub), its captions stay and its lane segment offers "Caption this clip · N credits". Nothing is re-transcribed or charged on its own.

**Why.** Silent re-transcription would spend credits the user didn't ask to spend, and hiding the old captions would look like lost work.

**Rejected.** Re-transcribing on version switch. Deleting the old captions.

**Originated →** docs/superpowers/specs/2026-10-22-auto-captions-design.md (§2).

### D402 — The preview clock is an animation-frame loop; the frame callback only reports time *(recorded 2026-10-23; refines D397)*

**Decision.** `useReelPlayback` advances on `requestAnimationFrame`. `requestVideoFrameCallback`, where present, records the presented frame's `mediaTime` and the file it belongs to; the loop uses it for the current file and falls back to `currentTime`. The clock maths is a pure `advanceClock`.

**Why.** D397's frame-callback clock stopped playback at every cut: the callback never fires on an ended video, and an ended video is paused, so nothing re-armed it. The animation-frame loop played through cuts before; the frame callback keeps its precision.

**Rejected.** Driving the clock from the frame callback with a watchdog (the shipped version that broke).

### D403 — The editor fills the screen: collapsible side panels and a resizable timeline *(recorded 2026-10-23)*

**Decision.** The page never scrolls. Sources and Inspector collapse to rails (chevrons, a View menu, Ctrl/⌘+1/2); a divider resizes the timeline, whose body scrolls on its own. Sizes are remembered per browser. The timeline zooms (10–220 px/s, Fit, Ctrl/⌘+wheel) and follows the playhead while playing.

**Why.** On a laptop the fixed-height top area pushed the timeline's actions off screen. Descript's View menu and CapCut's zoom/fit are what editors expect.

**Rejected.** A scrolling page (the timeline and the preview leave the screen together). A fixed 20 s window (D388's "no zoom this phase").

### D404 — Clips move by pointer dragging with edge auto-scroll; trims snap *(recorded 2026-10-23)*

**Decision.** Reorder uses pointer events with a ghost, a drop marker and auto-scroll within 50 px of the timeline's edges. Trims snap to the playhead and clip edges within 8 px, with a Snap toggle and an In/Out tooltip.

**Why.** HTML drag-and-drop can't scroll the timeline, so a clip couldn't be dragged past the visible window (the user's finding).

**Rejected.** Keeping HTML drag-and-drop with a scroll hack (no control over the ghost or the drop position).

### D405 — A selected clip has an inspector: Clip, Captions, Dub & lip sync; right-click menus everywhere *(recorded 2026-10-23)*

**Decision.** Selecting a clip shows its tabs: Clip (trims, picture, sound, quiet stretches), Captions (its lines), Dub & lip sync. Right-click menus on clips, captions, quiet stretches and the ruler carry the same actions. Quiet stretches move onto the Audio lane, shaded over a waveform.

**Why.** The user expected a clip's captions, dub and actions where they work on the clip, as in desktop editors.

**Rejected.** Separate dialogs per action.

### D406 — "Dub this clip" puts a Dubbing node on the canvas, between the clip and the Editor *(recorded 2026-10-23)*

**Decision.** From the editor, dubbing a Video Gen clip creates a Dubbing node beside it on the canvas, wires Video Gen → Dubbing → Editor, removes Video Gen → Editor, and moves that clip's pieces to the Dubbing node with their trims, choices and captions. One route does the canvas change and the edit rewrite under the canvas lock; the editor adopts the result and clears undo history. The node is visible and behaves like any Dubbing node.

**Why.** The canvas stays a true picture of the reel, and the dub reuses the Dubbing node's versions, tasks and credits (D374–D379). The user chose a node on the canvas over editor-only dubs, and asked for it to be visible.

**Rejected.** Editor-only dubs (a second dub pipeline; the canvas no longer shows what's in the reel). A hidden node (the user asked for it to be visible). Sending the user to the canvas (leaving the editor).

### D407 — A Dubbing node without a dub plays its input's take *(recorded 2026-10-23)*

**Decision.** For the Editor, a Dubbing node with no take is a source whose original file is its connected Video Gen's current take, with version id `input:<version id>`.

**Why.** Otherwise the clip would leave the timeline the moment its Dubbing node is connected. With the same file, trims, captions and transcripts carry over, and reconcile treats the finished dub as a version switch.

**Rejected.** Waiting to connect the Dubbing node until the dub finishes (the canvas would be wrong while it runs, and lip sync would need a second rewiring).

### D408 — The open editor may dub and lip sync the nodes that feed it *(recorded 2026-10-23; refines D390)*

**Decision.** The dub and lip-sync routes accept `editorSessionId`. A node that feeds the Editor may start one only when that session holds the canvas lock. All other starts stay refused.

**Why.** D390 exists so a reel doesn't change under an open editor. When the editor itself asks, it knows and follows the new version.

**Rejected.** Lifting the lock for Dubbing nodes entirely (a teammate on the canvas could change the reel under the editor).

### D409 — The Premiere sequence keeps the choice not made, switched off, and marks pauses *(recorded 2026-10-23; extends D389)*

**Decision.** The picture not chosen (original or lip-synced) goes on its own video track above the captions, disabled; a dub not chosen goes on A3/A4, disabled. Each clip carries a marker naming its dub and lip sync; the sequence carries a marker for each pause over 0.6 s in a clip's transcript. The README lists them.

**Why.** Finishing editors swap picture and sound and hunt dead air in Premiere; with the alternatives in place and pauses marked, they don't need to come back to CreativeOS.

**Rejected.** Exporting only the chosen picture and sound (forces a round trip). Pauses from audio analysis on the server (no audio there; transcripts already exist).

### D410 — Captions follow a clip's sound; Auto captions targets only clips without them *(recorded 2026-10-23; refines D399, D401)*

**Decision.** Switching a clip between original sound and its dub rewrites its auto captions from the stored transcript of the sound it now plays, in the same undo step, at no charge; the user's own and edited lines stay. With no stored transcript the old lines stay and the lane offers "Caption this clip". The reel-wide Auto captions button captions only clips with sound and no captions from what they play now; when there are none it reads "All clips captioned", disabled. A run that costs nothing shows no price. The clip inspector drops the read-only In/Out/Length boxes (trimming is on the timeline) and folds quiet stretches into a collapsed section.

**Why.** Switching back to the original lost its English captions until the user ran captions again, and the button offered a "free" run when every clip was already captioned, which read as a mistake.

**Rejected.** Refilling stale captions from an effect whenever the doc changes (undoing the refill would immediately refill again, trapping undo). Keeping captions per sound in the doc (a second copy of each line to keep in step with edits).

### D395 — A face is drawn from a character brief; the four views are cut from one turnaround sheet *(recorded 2026-10-22; refines D339, supersedes how D340 makes the views)*

**Decision.** Two changes to how an avatar is made.
(1) **The brief.** Before Visualise draws a generated face, a quick-model call (`SCRIPT_QUICK_MODEL`, system prompt `AVATAR_BRIEF_SYSTEM` in `src/prompts/avatar-character.ts`) restates the cast member as one self-contained character brief. Its input is the person's name and description *as the stored script holds them*, the script's region, and the operator's avatar instructions. Its output is the Studio's own attributes (gender, age band, ethnicity) plus appearance, wardrobe and identity markers, in visual terms only. The operator's instructions override the script. Other people's pronouns and positions ("her husband, behind her") are never carried over, and voice and manner are dropped. The front prompt now states the identity first (`Subject: …`), for the Studio too. If the call fails, the face is still drawn from the operator's words first, then the script's, with no attributes claimed. Route: `POST …/scripts/:id/cast/:castId/brief`.
(2) **One sheet.** The sheet is **one** 16:9 turnaround image made from the front (`buildAvatarSheetPrompt`): front, left, right and back in a row, each figure centred in its own quarter, with gaps between them and no shadows or lines joining them. The server finds the gaps by **texture**, not colour: near each quarter line it takes the widest stretch of the smoothest columns and cuts in its middle (at the quarter line itself if no stretch is smoother). Each cut is centred on a 3:4 canvas padded by repeating its own edge pixels. These become `sheet_views`. The generated image itself is kept as `sheet`, so D308's senders are unchanged. Everyone sees that one image: the Studio, Visualise's cast card and client review, where a share freezes its URL as `sheet` beside the views. Versions shared before this change keep their four tiles.

**Amended (22 Oct 2026).** The first cutter matched each column against the backdrop colour sampled from the sheet's borders. Radha's sheet had a gradient backdrop, darker at the edges and lighter in the middle, so the gap between her Front and Left figures read as figure. The two views merged, and the Right view came out as an empty sliver. A backdrop is smooth whatever its shade; fabric, hair and folds are not. Checked on that sheet and on the Waiter's: every view now holds one whole figure. One image is billed. The views are always made together, so a single view can no longer be remade on its own.

**Why.** (1) On staging (21 Oct 2026) a man was drawn as a woman. His description, "Her husband Rajan, 58, in a white mundu and shirt, behind her. Warm, a little teasing, English with a Malayalam lilt.", went to the image model verbatim with no attributes, and the operator's correction was appended after it. The model read the pronouns as the picture. (2) Four separate edits of the front could drift between views (face, outfit, scale), and cost four images. The single sheet the avatar had before D340 held together (user, 22 Oct 2026). Cutting it keeps what D340 rejected the four-up image for: each view can still be sent and commented on alone.

**Rejected.** Prompt tweaks alone (the conflicting words would still be sent). Sending the operator's instructions only as attributes (they hold more than gender). A brief in the browser (it would trust the client's copy of the script). A 2×2 grid sheet (a lineup at one scale is the turnaround convention, and every figure sits on the same baseline). Remaking one view from the front, as D340 allowed (that brings back the drift this fixes). Dropping the views and sending only the sheet (panels, review and readiness, D341, are built on views).

**Originated →** user request, 22 Oct 2026 (avatar gender mismatch; "a single sheet instead of separate and then merged").

### D412 — A caption's words can be edited on the video *(recorded 2026-10-23; extends D396, D399)*

**Decision.** On the stage, a click selects a caption (the draggable overlay, D396); a second click on it, without dragging, pauses the preview and opens its words for typing, in place, in the reel's caption font and size. Enter or clicking away saves, Shift+Enter breaks the line, Esc cancels; clearing the text deletes the line. It is the same edit as the Captions tab: word times kept when the word count holds, spread evenly (with a note) when it changes, and the line marked edited so Auto captions never rewrites it (D399). A drag still moves and resizes.

**Why.** Editors fix a misheard word where they see it, on the picture, as in other video editors; going to the side panel to find the line was a detour.

**Rejected.** Double-click only (the overlay replaces the plain caption on the first click, so the second click lands on a new element and a native double-click is unreliable). Editing while playing (the line would leave the screen mid-word).

### D413 — The editor's panel names step back; a panel's whole header hides it; Style before Text *(recorded 2026-10-23; refines D403, D405)*

**Decision.** Panel names (Sources, Inspector, Timeline, and the folded rails) use a new smaller eyebrow, `.text-eyebrow-sm` (11px, muted), so the content's own heading leads: a selected clip reads "Clip 1" in small grey text over its name at 16px in the display face; the Captions heading is 16px too. A side panel's whole header row is the button that hides it, not only the chevron. The Captions panel's tabs are Style, then Text, and Style is the default tab; selecting a caption no longer switches to Text.

**Why.** The 12px, widely tracked panel name competed with the clip's name, and hiding a panel needed an exact hit on a small arrow (user, 23 Oct 2026). Style is set once for the reel and is what people look for first.

**Rejected.** Shrinking `.text-eyebrow` itself (it serves the rest of the app at its current size).

### D414 — Clicking empty space clears the selection *(recorded 2026-10-23; refines D405)*

**Decision.** A left-click anywhere in the editor's work area that isn't on a clip, a caption (on the timeline or the video), the Inspector, the ruler, the timeline's resize handle or a control clears the selection, so the Inspector returns to the reel's Captions panel; Esc does the same. Controls keep it, since Delete and Split act on the selection. Clicks in menus and dropdowns, which render outside the work area, never clear it. One handler on the page (`clearsSelection` in `src/lib/editor/deselect.ts`) decides from the clicked element, not one per panel.

**Why.** Once a clip or caption was selected there was no obvious way to put the Inspector back (user, 23 Oct 2026); desktop editors deselect on a click in empty space.

**Rejected.** A handler per panel (several places to keep in step, and each new panel would need one). Clearing on any click outside the Inspector (pressing Delete would clear the selection before deleting it).

### D415 — Trims always snap; the Snap button is gone; Alt trims freely *(recorded 2026-10-23; refines D404)*

**Decision.** The timeline toolbar loses its Snap toggle. Dragging a clip's edge always snaps to the playhead (and an end edge to other clips' edges) within 8 px, shown by the amber line. Holding Alt while dragging trims without snapping. The edge's tooltip says so.

**Why.** The toggle was rarely changed, didn't say what it snapped, and crowded the toolbar (user, 23 Oct 2026). Snapping itself is what makes a trim land on the playhead's frame. A modifier for the rare free trim is the convention in design and editing tools.

**Rejected.** Keeping the toggle with a clearer label (still a control almost no one changes). Removing snapping altogether (precise trims back to frame-by-frame dragging).

### D416 — Each export is named after its reel *(recorded 2026-10-26; refines D389, D392)*

**Decision.** The Premiere sequence is named "<client> · <canvas>" (e.g. "Jackfruit 365 · Reel 2"), from the saved names, read on the server when the export starts. The zip and its folder are that name as a slug plus the export's date (`jackfruit-365-reel-2-2026-10-26.zip`). The XML is the slug alone (`jackfruit-365-reel-2.xml`), and Premiere names the bin it imports into after it. The storage object carries the zip's name and downloads as it. The README, the export dialog's steps and its download button show this export's names; exports made before this keep showing the old fixed names. A name with nothing usable for a file name falls back to `creativeos-reel`.

**Why.** Every export was `creativeos-reel.zip` holding a "CreativeOS Rough Cut" sequence, so two reels' packages overwrote or shadowed each other in Downloads and in a Premiere project (user, 26 Oct 2026).

**Rejected.** A time in the file name (a date is enough to tell days apart; the browser numbers same-day downloads). Naming from the browser's copy of the title (names come from saved data on the server). The canvas name alone (two clients can each have a "Reel 2").

### D417 — The editor also exports a finished MP4, rendered from the same plan as Premiere *(recorded 2026-10-26; reverses D388's "CreativeOS renders no video")*

**Decision.** Export offers **MP4 video** or **Premiere Pro package**. The MP4 is rendered by a background task (`editor-render`) with ffmpeg from the same sequence plan as the package: trims, picture, sound or dub, and captions burned in with the reel's style, word-by-word highlighting included (ASS through libass). Two options only: Quality (Full at the reel's frame, or Quick at 720 px on the short side) and Burn in captions (on by default, shown only when there are captions). No credits are charged.

**Why.** Not every reel goes to a finishing editor; teams want a video to post or send straight away (user, 26 Oct 2026). ffmpeg and the caption fonts are already in the task image, and one plan for both exports keeps them identical. Competitors expose only size; frame rate, bitrate and codec are noise for this audience.

**Rejected.** A third-party render API (cost, and a second implementation of captions). Rendering in the browser (slow, and blocks the tab). Resolution, frame rate and bitrate menus (rarely changed; defaults match the source). Captions as a separate file only (the post-ready video needs them on screen).

**Originated →** docs/superpowers/specs/2026-10-26-editor-mp4-export-design.md.

### D423 — Image Analysis never holds back Mark KB Ready *(recorded 2026-10-27; refines D312, D318)*

**Decision.** Mark KB Ready needs every field in the document-built sections reviewed (brand profile, visual identity, audience, creative direction, compliance). Image Analysis is left out of that check (`computeReadyStatus`), in the review screen and on the server alike. Its fields are approved, edited or rejected whenever the background run lands, before or after the KB is ready; the tab says so while the run is going.

**Why.** Image Analysis is written by a background run over every brand image (D312), which can finish long after the KB build. Gating on it kept the team waiting on onboarding for work they can review later (user, 27 Oct 2026). Reviews already survive later runs (D318), so reviewing afterwards loses nothing.

**Rejected.** Waiting for the run before Mark KB Ready (blocks onboarding). Auto-approving Image Analysis on Mark KB Ready (marks unseen fields as reviewed).

### D424 — Storyboard panels are drawn with Nano Banana 2.1 by default *(recorded 2026-10-28; amends D346's 8 Oct testing amendment)*

**Decision.** `PANEL_MODEL_ID` is `gemini:gemini-nano-banana-2.1`. The Advanced model picker still offers every OpenAI and Gemini image model, GPT Image 2 included. The cast-card avatar default (`VISUALISE_AVATAR_MODEL_ID`) is unchanged.

**Why.** The user asked for Nano Banana 2.1 as the storyboard default (28 Oct 2026). It takes 14 references and every panel aspect (9:16, 16:9, 1:1, 4:3, 3:4), and costs less per image than GPT Image 2.

**Rejected.** Removing GPT Image 2 from the panel picker (still useful for comparison).

### D425 — Avatar profile sheets are drawn with Nano Banana 2.1 by default *(recorded 2026-10-28; refines D395)*

**Decision.** `AVATAR_DEFAULT_SHEET_MODEL_ID` is `gemini:gemini-nano-banana-2.1`. The sheet's model picker under Advanced is unchanged, so Nano Banana 2 and the others can still be chosen. The front image default (Seedream, D290) is unchanged.

**Why.** The user asked for Nano Banana 2.1 as the profile sheet default (28 Oct 2026), matching the storyboard panels (D424). It accepts the sheet's 16:9 aspect and the front image as its reference, and costs less per image than Nano Banana 2.

**Rejected.** Changing the front image default too (Seedance accepts only Seedream faces, D290).

### D426 — No client in the system: the script copilot is brand-neutral and brand-aware *(recorded 2026-10-28; refines D336, D337, D362; spec 2 answers 2.1b, 2c.1)*

**Decision.** Nothing every client gets names one client. The script copilot's shared instructions name no brand, product, food, festival or one client's reel formula; one neutral safety line stays: "Follow the client's compliance rules in its KB. Never make up a testimonial, a number or a claim the KB doesn't give." Each client's specifics come only from its own material: a new free-text **Content Rules** KB field (`compliance.content_rules`: what the brand sells, the claims and proof it may use, its customs), drafted by the KB extractor from the client's documents and reviewed like any field; the audience's location, pain points and desires (now sent); today's date; a market-signal digest on every turn; its own example scripts. **Formats are a shared menu** offered to every client (UGC, UGC review first, Founder-led) with neutral beat descriptions; a format's beats are a starting point the copilot adapts to the brand and lists on the confirmation card, which the draft follows. **An angle commits to** situation, product moment, who else, proof and hook; a review theme only where the brand uses reviews. **Every content chip is brand-aware**: written by the model call that wrote the reply and saved on the message (migration 0061); action chips (Write it, You pick, Take it from here, Cast it for me) stay code. The copilot's context is still assembled fresh each turn.

**Why.** Writing a script for Propalyst (real estate), the copilot offered "Kerala Piravi, Sun 1 Nov" (27 Oct 2026). The copilot was built and proven on Jackfruit 365 alone (spec 2 §15; the formats companion was "counted, not sampled" from Jackfruit's 28 reels), and Jackfruit's specifics went into the shared prompt as examples (meal moment, spoon count, nine beats, review beat, Kerala Piravi, onion and garlic), into required output fields (`mealMoment`, `reviewTheme`, `proofEmphasis`) and into fixed chips. Jackfruit's house spec lived in `image_analysis.brand_consistency_notes`, a field the image analyser also writes: an approved paste was replaced by a description of the photos on a re-run. User's rules: "anywhere it becomes part of the system it should be removed and made neutral"; "more smart and neutral"; Jackfruit is "one client among many"; formats are "offered as options for every client".

**Rejected.** Structured KB fields for products, claims, proof and review policy now (would be shaped by one client again; organise the free text later, once several clients have one). A stored, pre-built context object per client (a cache that must be rebuilt on every KB, script, avatar or signal change; considered for the speed work instead). Formats owned per client, read from its finished scripts (a client with none was offered no format). Keeping fixed edit chips ("Make the hook punchier").

**Verified.** Jackfruit's saved house spec (12,591 characters) covers every rule taken out of the shared prompt, so nothing is added to its KB; `scripts/move-house-rules.itest.ts` moves it into Content Rules. New KBs need Content Rules reviewed for Mark KB Ready like any compliance field (D423); KBs saved before it are not held back. The writer probe (`scripts/probe-script-writer.itest.ts`) now runs on any client (`PROBE_CLIENT`), scoring against the card's beats and the client's own words.

**Originated →** [2026-10-28-brand-neutral-system-design.md](2026-10-28-brand-neutral-system-design.md).

**Refined (28 Oct 2026, chips).** Chips are stored with their message (migration 0061, applied to staging by the user), so a reloaded chat shows them again; a browser-only version was built and reverted the same day.

**Refined (28 Oct 2026, same spec §3.2–3.7).** The rest of the system too: the script reader's subject rule no longer names a skincare client's cream and jar or assumes every reel is a product film; the video prompt writer's examples name a made-up product ("the green ceramic mug"), not CHUPPS's V-Straps (refines D262/D263); Visualise's place hints are general geography by state (`STATE_PLACES`), not keyed to one client's kit rows (refines D343). The UGC bench (`/ugc`) is removed; avatars keep their voice-length limits in their own constants. A guard (`clientTermsIn`, matched from the start of a word) checks the shared prompts in tests.


### D427 — The copilot reads the last 10 messages of the conversation *(recorded 2026-10-28; refines spec 2 §3, D426)*

**Decision.** Every copilot step that answers the person (reading the reply, angles, the confirmation card, the first draft, chat edits) gets the last 10 messages before the one it answers, whole and oldest first, each card adding a line that says what it showed ("[showed angles: A. …; B. …]"). The inline edit and the paste check do not. A shared rule keeps the state in charge: "When the conversation so far and the script or brief disagree, the script and brief win." The route already loads the history, so this adds no database call.

**Why.** "Everytime a new chat is sent the entire messaging history should be sent, otherwise how will there be any continuity" (user, 28 Oct 2026). Until now each step saw only the copilot's last message (spec 2 §3: "works from the current script and notes, not from the old chat"), so "go with B, but warmer" or "like before" had nothing to point back to.

**Rejected.** The whole conversation on every call (grows without end; stale instructions). Cutting each message to a ceiling (user: send them whole "for now, the context window is big"; revisit with the speed work).

**Originated →** conversation in this session; [2026-10-28-brand-neutral-system-design.md](2026-10-28-brand-neutral-system-design.md).

### D428 — Omni sends `reference_to_video` whenever references go; 12 references alone, 7 images in all with frames *(recorded 2026-10-29; refines D207, D217; fixes YUV-381)*

**Decision.** `planOmniInput` sets `task: "reference_to_video"` whenever any reference is sent, frames or not; `image_to_video` is only for frames alone. Omni takes up to **12** references with no frame, and up to **7 images in all** once a frame is set (start + 6 references, or start + end + 5). `ImageInputCapabilities` gains an optional `maxImagesWithFrames`, and `referenceCapFor` (select-references.ts) gives the cap for the frames actually set; the video-generate route, the Video Gen focus view and the default fill on a model switch all read it.

**Why.** Probed live against `gemini-omni-1.1-flash` on 29 Oct 2026 with numbered, coloured reference cards and a product photo as the start frame, checking the rendered frames. With a start frame, the app's `image_to_video` was refused in about a second for every request over 2 images ("Image-to-video does not support more than 2 images"), so any shot with a start frame and two or more references failed. The same images under `reference_to_video` opened on the start frame and showed every card. References alone: the API accepted 32, but every card rendered correctly only up to 12 (16 had one wrong, 24 and 32 many). With frames: start + 6 and start + end + 4 were right; start + end + 6 (the old maximum), start + 9 and start + end + 10 opened on the wrong frame and dropped cards. One run per case, so the cutoffs are a guide.

**Rejected.** Omitting `task` (accepted, but a reference leaked into the opening frame). Keeping 6 as the cap (too low alone, too high with both frames). A rule that refuses over-cap requests after the fact (the default fill would put the node over it; the cap should shrink where references are chosen).

**Originated →** conversation in this session; probe script and frames kept outside the repo.

### D429 — On the multishot lane, Video Gen shows the duration read-only: the shots' total *(recorded 2026-10-29; refines D236; fixes YUV-383)*

**Decision.** When a Multishot Prompt feeds Video Gen, the Duration slider is replaced by a read-only value, the total of the multishot cuts ("12s"), with the line "Adds up the 3 shots on the Multishot node. Change shot lengths there." always visible, on its own row. The shot summary strip shows the same total with its "Fixed" badge. `VideoGenParamsPanel` takes `fixedParams` for a value another node decides. The single-shot lane keeps its slider. Nothing changes in the request: the route already sends `totalOf(cuts)` (D236).

**Why.** D236 made the server send the ladder total and ignore the node's own duration, but the slider stayed on screen and editable, so the number shown was often not the length that came back. In the last 60 succeeded staging videos (29 Oct 2026), all Omni on the multishot lane, every file was exactly the length sent, and 16 of 60 had a slider showing a different number. The model respects duration; the screen did not tell the truth.

**Rejected.** Removing duration from Video Gen altogether (the single-shot lane has nothing else to set it). Making the slider drive the cuts (two places editing one number). A disabled slider with the reason in a tooltip (the existing lock look; the reason is invisible until hover, and a greyed slider still reads as a setting).

**Originated →** conversation in this session.

### D430 — Video Gen reads its lane from the canvas store, not the upstream fetch *(recorded 2026-10-29; refines D236, D429)*

**Decision.** Whether a Multishot Prompt feeds a Video Gen node is read from the canvas store's edges, which the client has the instant a connection is drawn. The multishot-prompt id, the Multishot node behind it, its cuts and target model all come from the store; the model switch to the plan's model happens on the first render (local state only; persisting still waits for the confirmed inputs). The model picker's loading placeholder shows only on the single-shot lane with nothing cached. The duration note links to the Multishot node: clicking it closes Video Gen and opens that node through the store's focus signal, as the Generation Tray does. The edge scan runs only while the view is open, since the view is mounted for every Video Gen node.

**Why.** The lane used to come from `/upstream-images`, which answers only after the autosave flush. So right after connecting a Multishot Prompt, Video Gen opened on the single-shot layout (skeleton model, a duration slider) and rearranged itself about a second later into the multishot one (Omni, the fixed duration). The user called it bad UX (29 Oct 2026). The store already holds the same edges the server walks once they are saved.

**Rejected.** Keeping the server as the lane's source and hiding the whole panel behind a skeleton until it answers (still a jump, and a slower open).

**Originated →** conversation in this session.

### D431 — Video Gen settings: notes behind an (i), the fixed duration opens its node, Generate is pinned *(recorded 2026-10-29; refines D429, D430)*

**Decision.** Each Video Gen setting's explanation (its spec `description`, and the fixed duration's note) sits behind an (i) beside the field name (`FieldLabel` takes `info`), not as a paragraph under the control. The fixed duration value is itself the way to its source: on the multishot lane the "12s ↗" chip is a button that closes Video Gen and opens the Multishot node; the (i) says "Adds up the 3 shots on the Multishot node. Click to open it and change shot lengths." It sits back in the top row beside Resolution, as the slider does on the single-shot lane. The Generate / Re-generate button is pinned to the foot of the settings column while it scrolls, like the Multishot Prompt view's footer.

**Why.** User, 29 Oct 2026: clicking the seconds should open the node, the info can sit on an icon next to the field, and Generate should stay put like the Multishot Prompt node's. The panel was a column of paragraphs under every control, and Generate sat below the frames, out of view on a long node.

**Rejected.** D429's always-visible note and the inline "Multishot node" text link (more to read, and the link was a second target for the same action as the value).

**Originated →** conversation in this session.

### D432 — A redrawn storyboard panel goes from "Drawing…" to the new image with nothing in between *(recorded 2026-10-29; refines D344, D346; fixes YUV-422)*

**Decision.** Three gaps closed. (1) The draw route moves the pick to the new take *before* marking it succeeded, and puts the pick back on the previous take if storing fails, so a board read between the two writes sees a panel still drawing. (2) The browser that drew writes the returned take and pick into the board cache (`withDrawnTake`, after cancelling reads in flight) before the panel stops drawing, rather than waiting for the refetch. (3) `PanelImage` mounts each take as a new element and fades it in over a skeleton only once loaded (also when already cached), in the grid, the panel dialog and its takes strip. The dialog veils the current take with "Drawing a new take…" during a redraw.

**Why.** YUV-422 (training, Sriman #8): after a regenerate the old frame showed for about a second, sometimes an empty frame. The panel stopped drawing when the take finished but showed the stored pick, which still pointed at the old take until the refetch landed (or, for a poll, until the second write); then the new file had to download into a blank `<img>`.

**Rejected.** Keeping the panel in "Drawing…" until a timer runs out (guesses at network time). Inferring the newest succeeded take as the pick on the client (a person can pick an older take on purpose, D344).

**Originated →** conversation in this session.

### D433 — Versions are picked in History; the output column never moves; laptops get the room *(recorded 2026-10-29; supersedes D383's stepper; applies to every node with versions)*

**Decision.** The `‹ vN of M ›` stepper is gone from every focus view (Video Gen, Image Gen, Composite, Dubbing, Video Prompt, Multishot Prompt, the image Prompt node). A past version is picked in **History**: it shows in the output column, and **Back to vN / Restore vN** (`VersionViewingBar`) head the History list it was picked from. The output header is one fixed-height line; while an older version is on screen a quiet `ViewingTag` ("Showing v1") takes the place of the mode switch (Edit / Edit voice), which acts on the active version only. Leaving History returns to the active version (Video Gen and the prompt shell also keep it while **Sent to model** is open, which shows what that version sent). Video Gen's rail is `w-44` and its settings column `w-1/2` below `xl` (unchanged above). The versions list returns a Multishot Prompt version's plan object as its `output` (other nodes keep string-or-null).

**Why.** User, 29 Oct 2026, on a laptop: the version arrows "break the layout". Measured at 1093×614: stepping versions inserted a two-line viewing bar above the player, which pushed it down and shrank it to ~160px wide, every step. The user proposed moving version choice into History, with Restore in the centre column. Separately, a Multishot Prompt's earlier versions could not be restored: the versions route nulled any non-string output, so History showed no plan and offered no Restore (the bug restore-version/route.ts had already fixed).

**Rejected.** Keeping the stepper and wrapping the header (the player still moved a line). A compact one-line pill in the header (fits only by dropping the heading; still crowds a narrow column).

**Originated →** conversation in this session.

### D434 — Every generated image and video appears through a skeleton, then fades in *(recorded 2026-10-29; extends D432)*

**Decision.** `useMediaReady` (src/hooks/use-media-ready.ts) tracks whether an image or video can be drawn. Each new file is a new element (`key={src}`), hidden over the same pulse placeholder the generating state uses, and faded in (300ms, the system easing) once loaded; a file already loaded before React attached its handlers is caught by a ref check. Applied to every canvas card (`NodeMedia`), the Image Gen and Video Gen results (active and viewed versions), Composite's output and the Dubbing player, alongside the storyboard panels (D432). A result frame that sizes from its media holds the chosen shape while loading via `aspect-ratio: auto <ratio>`.

**Why.** User, 29 Oct 2026: "for any generated one too, image/video". A finished generation showed a blank or black box, or the previous file, while the new one downloaded.

**Originated →** conversation in this session.

### D435 — One Generate / Re-generate for every node, pinned at the foot of its settings *(recorded 2026-10-29; refines D431)*

**Decision.** Every node that generates uses the shared `GenerateFooter`: Video Gen, Image Gen, Composite, Motion Prompt, Image Prompt and Multishot Prompt. It sits at the foot of the settings column and never needs scrolling to reach (inside a scrolling column it is `sticky bottom-0` with `mt-auto` in a `min-h-full` wrapper; under a scrolling area it is a `shrink-0` sibling). It is a full-width large button with the node's icon, the credit estimate, and the reason it is unavailable on hover. Labels follow one rule: "Generate <thing>" the first time (image, video, composite, prompt, motion prompt, multishot prompt), "Re-generate" once there is an output, "Generating…" while it runs (Composite's Edit mode keeps "Edit image" / "Editing…", Video Gen's voice change "Changing voice…"). Image Gen and Composite's Generate moved out of the Output settings section to the column level; its reasons and the always-disabled-while-generating guard moved to `imageGenerateBlocker` / `imageGenerateDisabled` (src/lib/image-gen/generate-blocker.ts), unchanged.

**Why.** User, 29 Oct 2026: Generate and Re-generate should be consistent across the canvas, like Multishot and Video Gen. They were five different things: pinned and large (Video Gen), pinned and normal (Multishot), at the end of a scroll (Motion and Image Prompt), and a narrow button mid-column inside a section (Image Gen, Composite).

**Rejected.** Keeping the button inside Image Gen's Output settings section (a sticky element sticks only within its parent, so it could not stay in view).

**Originated →** conversation in this session.

### D436 — An avatar is a set of images, wired wherever a picture goes into a generation *(recorded 2026-10-29; refines D298, D312; fixes YUV-386)*

**Decision.** Besides presenting a script (D298) and sitting in a composite (D312), an Avatar node connects to Prompt, Image Gen, Motion Prompt, Multishot Prompt and Video Gen, like a File or Composite image (not to Shot, Multishot or Post, which only display pictures). Every generation-side read of a node's own upstream expands it with `withAvatarImages` (presenter-server.ts) into its front, then its sheet when current, the same rows the script's presenter becomes, in its place: `getPromptUpstream`, the image-generate, video-generate and upstream-images routes. A wired avatar is "a person on camera", never "the person". One also presenting the script is not added twice; one that is gone or has no front drops out. In the browser the @-mention list expands it the same way from the avatar the canvas's Avatar node already cached (`useCachedAvatars`, no fetch per node). Seedance refuses every avatar sheet by id (`sheetsUnusable`), not only the presenter's.

**Why.** YUV-386: an avatar could not connect to a Multishot Prompt, which blocked reels with more than one character; a script has one presenter. User, 29 Oct 2026: "avatar should be able to connect just like a composite or file node, it's just a set of images; if directly attached to a gen node then just send the images."

**Rejected.** Several presenters per script (the presenter also carries the voice and the on-camera speaker; a second character needs neither). Only adding `avatar → multishot-prompt` (a still or a single shot with two people has the same need).

**Originated →** conversation in this session.

### D437 — A card's generating state sits centred on its media *(recorded 2026-10-29; fixes YUV-423)*

**Decision.** Video Gen, Image Gen and Composite cards show generating centred on the media: the current output stays in view under a veil with a spinner and "Generating…" (Video Gen's voice change too: "Changing voice…"), or, for a first output, a pulsing placeholder in its shape with the same indicator (`GeneratingVeil` / `GeneratingPlaceholder`). The corner "Processing" pill is gone from those cards. Dubbing already worked this way.

**Why.** YUV-423 (training, Sriman #6): the indicator should sit in the centre of the node. It was a small pill in the card's bottom corner, and Image Gen and Composite showed the old image with no sign anything was happening.

**Originated →** conversation in this session.

### D438 — A script's avatar is in its shots by default *(recorded 2026-10-29; refines D299)*

**Decision.** The prompt node's "In this shot" switch for the script's avatar defaults to **on**; the operator's stored choice still wins. `presenterInShot(stored)` no longer looks at the shot's lines, and `hasOnCameraLine` is gone.

**Why.** User, 29 Oct 2026: the avatar is off by default when it is connected, and that is confusing. The default was "on only when the shot has an on-camera line", so every narration shot started with the connected avatar switched off.

**Trade-off, accepted.** A narration-only B-roll shot (a product close-up under voiceover) now sends the presenter's face unless switched off, and the model may put the person in it. One click per such shot, against a connected avatar that silently does nothing on most shots.

**Originated →** conversation in this session.

### D439 — The focus view's ✕ disconnects at once, and through the node an input comes from *(recorded 2026-10-29; fixes YUV-294; YUV-390)*

**Decision.** (1) Video Gen takes a disconnected input off its cached input list the moment ✕ is clicked (`useDropFromNodeUpstream`); the autosave flush and server re-read still follow and confirm. (2) For an input that reaches the node through another (an image wired to the Motion Prompt), ✕ cuts the wire leaving that input (`entryTargetFor`), the only way it reaches here, and says where it was unwired; it used to only show a toast saying to go there. (3) A hand edit saved onto a prompt node's active version (Image Prompt, Motion Prompt, Multishot Prompt) is written into that node's cached versions (`useSetActiveVersionOutput`), so Image Gen, which shows its Prompt from that cache, has the edit at once.

**Why.** YUV-294 and the user, 29 Oct 2026: deleting the line on the canvas is instant, the ✕ in the focus view had a visible delay (it waited on a save and a server read) and sometimes did not disconnect (an inherited input only got a toast). YUV-390: an Image Prompt edit did not reach Image Gen, because an in-place edit to the active version never reached the versions cache Image Gen reads; Video Gen re-reads its prompt from the server on every open, so it looked synced.

**Originated →** conversation in this session.

### D440 — What is wired into a prompt node reaches the gen node after it, on every lane *(recorded 2026-10-29; refines D299, D436)*

**Decision.** One rule for every gen node: its images are what is wired straight into it, then what is wired into its prompt node, direct edges first, each node once. Multishot Prompt → Video Gen always worked this way; now Motion Prompt → Video Gen and Image Prompt → Image Gen do too. A generated image (Image Gen or Composite output) counts on every lane; it used to reach Video Gen only through a Multishot Prompt, as one on a Motion Prompt was the writer's vision context only. `withPromptInputs` (presenter-server.ts) builds the list for image-generate and replaces `withStillPresenter` (the Prompt's upstream already carries the presenter's face); upstream-images and video-generate apply the same rule. Image Gen's card and view list the Prompt's images too and treat a Composite output as an image (`isImageInput`).

**Why.** User, 29 Oct 2026: as with Multishot, what is connected upstream should go to the gen node, for Image Gen through the Image Prompt and Video Gen through the Motion Prompt. Wiring an image into the prompt node is how people say "use this", and having it stop at the writer surprised them.

**Rejected.** Keeping images on a Motion Prompt as vision context only (the original split): it made the same wire mean different things on the two video lanes.

**Originated →** conversation in this session.

### D441 — A referenced product is named and pinned to its picture, never described *(recorded 2026-10-30; refines D319, D263)*

**Decision.** Every video-prompt writer (multishot Omni, Kling, Seedance; single-take Veo, Kling, Omni, Seedance) names a referenced product in a few words ("the tea pouch") and pins it to its picture ("exactly as in its reference"). It never writes the product's colour, material, shape, components, label text, lettering or logo. The PRODUCT role's "name every distinct element… each one's colour and material", the schema's "for a product, every component and colour", the multishot PRESERVATION rule ("shape, proportions, colour, lettering or logo held exactly") and the single-take spine's "restate… label text, logo, lettering, colours" are gone; the single-take wording is shared as `REFERENCE_PRESERVATION`.

**Why.** User, 30 Oct 2026: when the prompt describes the product, the product looks wrong; the text takes precedence over the references. J365's last 200 production clips: 75 carried a product-appearance line, and that wording came from our own writer. Google Flow ("your text prompt should complement, not contradict, your visual inputs"), Google's and fal's Omni examples, and Kling's and Runway's guides all point at a referenced subject by its token and leave its appearance to the image.

**Rejected.** Keeping a "short" appearance line ("the yellow pouch"): colour words were exactly what came back wrong.

**Originated →** [2026-10-30-reference-led-video-prompts-design.md](2026-10-30-reference-led-video-prompts-design.md) §3.

### D442 — The look block becomes the operator's "Rules for every shot" *(recorded 2026-10-30; refines D231, D262; closes YUV-371)*

**Decision.** The multishot writer no longer writes a look & atmosphere block: `look` leaves the plan schema, and the look refine scope, schema, rules and suggestion chips are deleted. The stored `MultishotPlan.look` keeps its name, so nothing migrates, and the focus view shows it as **Rules for every shot**, a plain text box the operator fills in, sent above the ladder as written. A whole regenerate carries it forward, and the writer receives it in the user turn to obey, never to restate. Saved look text stays visible and keeps being sent until the operator clears it.

**Why.** YUV-371, and the user's report that the look and atmosphere section changes the product's look. Its light, palette and grade words acted on the product as much as the set ("the palette is yellow packaging against warm wood"). Operators deleted it, or used the field for rules ("strictly do not use the same hand for eating and picking the phone"): 28 of 89 J365 plan versions held one, and most clips were sent without.

**Rejected.** Deleting the field outright: it would remove the only place operators put rules that apply to every shot.

**Originated →** [2026-10-30-reference-led-video-prompts-design.md](2026-10-30-reference-led-video-prompts-design.md) §4.

### D443 — Every image sent to a video model is labelled with its role *(recorded 2026-10-30; refines D233, D319)*

**Decision.** The writer's reference reading now gives each image a role from a fixed list (product, person, location, storyboard, style, brand mark, other) and a short name. The multishot-prompt route keeps this as the plan's `refRoles`, keyed by image id. The video-generate route adds one line, after reference selection and numbered in the lane's own tokens: "Reference roles: <IMAGE_REF_0> is the product (tea pouch): keep it exactly as pictured. <IMAGE_REF_1> is the location (podcast set): the place, not a subject…". The presenter's rows are labelled a person when the plan has no reading for them (including the single-take lane). Every wired image is still sent and @ mentions stay optional. The writer still writes no tokens (D233); code writes the line. On Kling the line gives way rather than push the prompt over the 3072-character ceiling.

**Why.** About 90% of clips on every client sent images the prompt never named (J365 167/200, Madras 52/55, Penguin 35/35), and Omni's header listed them with no role, so the model guessed which picture was the product. Runway's Seedance guide: "an unassigned reference leaves the model free to borrow anything from it."

**Rejected.** (1) Sending only images a shot @-mentions: the user prefers sending all and letting the model infer. (2) A role picker per image: more clicking, and D281 already rejected it. (3) Labelling by source only: products and locations all arrive as plain files. (4) The writer binding images to shots: the user wants that decided at script level (next project: script-level Products and Locations).

**Originated →** [2026-10-30-reference-led-video-prompts-design.md](2026-10-30-reference-led-video-prompts-design.md) §5.

### D444 — The multishot writer gets cleaner input, and a character only goes where a person does *(recorded 2026-10-30; refines D262, D438)*

**Decision.** The Multishot Prompt node's default KB slices are Casting, Personality, Tone and Compliance (`DEFAULT_MULTISHOT_PROMPT_SLICES`); Visual Style and Image Direction are off unless switched on. The shot-text contract no longer claims the brand context names the product (the KB has no product field). A character reference applies only to shots whose text involves a person, and "a product-only shot shows nobody"; the presenter's text block says "the person on camera when a shot shows someone".

**Why.** The default slices sent KB lighting, environment and surfaces as "brand context", the same material the prompt told the writer never to use for setting. D438 put the presenter in every shot by default, and the writer was told to repeat the character in every beat, so B-roll product shots pulled the presenter in.

**Originated →** [2026-10-30-reference-led-video-prompts-design.md](2026-10-30-reference-led-video-prompts-design.md) §6.

### D445 — "No on-screen text" on every video model *(recorded 2026-10-30; refines D428)*

**Decision.** Kling requests carry "No on-screen text." ahead of the shot triples, and Seedance requests close with it (`withRequestLines`); Omni already had it from composeOmniPrompt. The Seedance writers no longer offer 【】 for subtitles.

**Why.** The writers were told "the request carries a standing instruction against screen-space type", which was true only on Omni.

**Originated →** [2026-10-30-reference-led-video-prompts-design.md](2026-10-30-reference-led-video-prompts-design.md) §7.

### D446 — A script has its own products and locations, and each shot picks them *(recorded 2026-10-30; refines D338)*

**Decision.** The script doc gains `products` (a name and up to 6 images, the main packshot first, then angles) and `locations` (a name, a description and one plate image), at most 8 and 6, both defaulted to empty so every stored script still parses. Each shot gains `products` (none, one or several ids) and `location` (one id or none), checked against the script's own lists like `onScreen` against the cast. They belong to the script only, not to a client library. Every change goes through one pure function (`applyAssetOp`, src/lib/scripts/assets.ts) and one stage-aware write (`changeScriptAssets`): at Generate through `changeGenerateScript` (D337), at Visualise and In review on `updated_at` like a cast avatar link, which widens D338's single Visualise write to these pictures and picks. Images come by upload (a signed URL straight to the script's own folder, rule 8) or by picking a brand-kit or KB image, which the route checks belongs to the client (rule 14). The script page shows Products and Locations beside the cast and two pickers on every shot, editable in Generate and Visualise and read-only on the review page.

**Why.** User, 30 Oct 2026: everything has to be figured out at script level, where characters and storyboards are planned. Products had no record anywhere, and a set existed only as `settingAndCamera` text, so each clip re-imagined it. Products can have angles.

**Rejected.** (1) A client-level library of products and locations, like Avatars: the user chose per script. (2) Pickers only through the copilot, as `onScreen` is today: a wrong pick should be one click to fix. (3) Uploading bytes through our route: Vercel's body limit and rule 8.

**Originated →** [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §3, §4.2.

### D447 — The copilot names products and locations and sets each shot's picks, never their pictures *(recorded 2026-10-30; refines D331, D332, D370)*

**Decision.** The draft and the import return `products` and `locations` (keys, names, a place's description) and each shot's product keys and location key; code makes ids from names and drops a key it does not know, as for cast. Edit ops `add_product`, `update_product`, `remove_product`, `add_location`, `update_location`, `remove_location` call the same pure operations as the script page, and a rewritten shot carries its picks. An import adds one open item to check what it read and to add pictures. The copilot never sets an image. Prompt `script-copilot` version 5.

**Why.** The script already knows which products and places its shots show; asking the person to re-enter them would be the gap this closes.

**Originated →** [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §4.1.

### D448 — A location's plate is drawn once, as an empty set, and billed to the script *(recorded 2026-10-30)*

**Decision.** "Generate" on a location draws its plate with Nano Banana 2.1 through `runBilledImageGeneration` owned by the script, exactly as a storyboard panel is billed, and stores it beside the script's other pictures. The prompt (`location-plate@1`) is the location's description, the reel's setting, the matching regional kit's home (never its wardrobe) and the frame, with no people, hands, products, packaging or lettering. A plate can also be uploaded or picked, and drawn again.

**Why.** The same set drawn once is what keeps a background the same across every panel and clip set there; a person or a product in the plate would ride into every shot that uses it.

**Originated →** [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §4.3.

### D449 — Panels and plates are drawn with the script's real location and product; Redraw asks first *(recorded 2026-10-30; reverses D342 for products that have pictures; refines D344, D345)*

**Decision.** (1) A storyboard panel's references are, within the model's 14: the people's fronts, the shot's location plate, each product's main picture, the people's other views, the products' other angles, then the house style. The prompt sets the shot in the plate's place and draws each product "exactly as pictured"; a product with no picture is still a plain blank pack, and cards and captions stay blank. The shot fingerprint includes the shot's location and products with their picture URLs, so a panel goes out of date when they change (a shot with neither keeps its old fingerprint). (2) Redraw on a panel and on a location plate opens one popover: "What should change?" with suggestion chips, then **Change this picture** (the current picture is the only reference and only the note changes; needs a note) or **Draw a new one** (from the script, the note added as one line). Panels gain draw kinds `change` and `fresh`; the plate route takes `{ mode, note }`. (3) Plate drawing state comes from every in-flight call (`useMutationState`), and a location already drawing cannot start a second draw.

**Why.** User, 30 Oct 2026: the storyboard should show the real product (the client approves what the clip will show); redrawing was a dice roll that threw away what worked ("ask any changes, or regenerate completely… the regeneration part is hard"); and clicking Generate on a second location stopped the first one's spinner, leading to a duplicate billed draw.

**Rejected.** Keeping the blank pouch for every pack (D342 as written): the approved board would not match the clip. Redraw as one button with an optional prompt field: the common case is "nearly right, fix one thing", which needs the current picture as the reference.

**Originated →** conversation in this session; [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §5.

### D450 — A script's products and locations are nodes on the canvas, wired into the clips that use them *(recorded 2026-10-30; refines D382, D383, D436, D308, D443)*

**Decision.** When a script is added to a canvas its products, locations and per-shot picks (keyed by row name, "S3") are frozen onto the Script node with its storyboard. Fan out makes ONE Product or Location node per asset the new clips use (reusing this script's node already on the canvas) and wires it into each Shot/Multishot's image handle. A Product node shows its main picture and picture count; a Location node its plate. Like an Avatar node (D436), each becomes image rows wherever it is read: main picture first, then angles (`{nodeId}:{n}`), tagged `data.scriptAsset`. `getPromptUpstream` reads those wired into the prompt node's Shot/Multishot (the one exception to D383, which still holds for every other image there), and a node wired straight into a prompt, gen node or composite expands in place; the browser (`useMentionUpstream`) adds the same rows in the same order. Reference priority: avatar front, cited, main packshots and plates, avatar sheet, other angles, the rest. The roles line labels them from the script ("the product (Brandname pouch)", "…, another angle"), ahead of the writer's reading.

**Why.** User, 30 Oct 2026: products and backgrounds belong to the script, shared across shots; asked for them connected "like shot node, just like storyboard" so a shared set is visible as one node with a line into each clip, and a pick is edited by wiring.

**Rejected.** Resolving them invisibly from the script like the presenter (D299): no way to see or change which clip gets which. One node per clip: a shared set would not read as shared.

**Originated →** [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §6.

### D451 — A share shows products and locations, and its version line counts their changes *(recorded 2026-10-30; refines D348)*

**Decision.** The review page shows the frozen script's products and locations read-only, with their pictures, and each shot's picks. A change to a shot's picks counts as that shot revised; a change to the script's products or locations (names, words, pictures) counts with the context. A share frozen before these existed reads as having none, so it is never a change.

**Originated →** [2026-10-30-script-products-and-locations-design.md](2026-10-30-script-products-and-locations-design.md) §7.

### D452 — A clip's storyboard panel is sent as a composition reference, never a first frame *(recorded 2026-10-30; refines D382, D383, D443)*

**Decision.** A storyboard panel wired into a clip's Shot or Multishot (Fan out's panel File node, now marked `storyboardPanel`; older ones recognised by their "S3-storyboard" name) is read with the clip's products and locations and sent as a reference, ranked after every real picture (faces, packshots, plates, the sheet, angles, other wired images). The writer sees it as the shot's storyboard; the roles line calls it "a rough storyboard sketch: follow only its composition, staging and camera framing, with its people and objects as placeholders for the other references, and never show the drawing, its lines or colours". It is never a first frame, and it can be switched off per image in Video Gen. Other images wired to a Shot or Multishot are still not read (D383).

**Why.** User, 30 Oct 2026: send the storyboard so the clip follows the story, not the cartoon look. Google documents a drawing used "only as a guide for movement, do not show the drawing"; Kling says a first frame sets the clip's visual style, so a sketch there yields a sketch-looking video; Flow warns that references of mixed looks blend, hence the lowest rank and the placeholder wording.

**Rejected.** The panel as a first frame (the clip would open as a drawing). Photoreal storyboard panels in place of the sketch: the sketch stays the approval artefact, and a photoreal keyframe step is the proposed next step instead.

**Originated →** conversation in this session (research: Gemini Omni docs and prompt guide, Kling 3.0 Omni guide and sketch-to-video page, Google Flow help).

### D453 — The multishot writer makes the clip follow its storyboard, whatever the shot count *(recorded 2026-10-30; refines D263, D452, D444)*

**Decision.** (1) The storyboard is the approved picture of the clip: the writer lays its frames across the beats by time. As many frames as beats, each beat is its frame; more frames than beats, a beat carries the frames in its share of the time as one continuous take on one simple camera, every frame's moment kept (the one exception to one action per beat); fewer frames, each frame sets the beats around it. Where the shot text and the storyboard disagree, the storyboard wins. (2) A worn or carried product replaces the person's own item of that kind and is named in every beat its wearer is in. (3) The avatar's own pictures are labelled a person (the sheet "…, profile sheet") before the writer's reading is consulted. (4) Storyboard panels go last in the image order, after the presenter's pictures, on the server and in the browser. Prompt ids: multishot-prompt-generate@13, -kling@10, -seedance@9.

**Why.** Analysis of the Reel 03 canvas, 30 Oct 2026: S1's panel drew four moments for one 5s cut and the writer kept one (the watch), so three never happened; S4's panel showed him reaching friends and the writer chose "walking", so no friends; S3's beat put him in "white sneakers… wearing the sliders"; S4's beat never named the sliders; the writer read the avatar's profile sheet as a "storyboard" and the request said so; the panel led the references as IMAGE_REF_0.

**Rejected.** Re-cutting the clip to one shot per storyboard frame (built, then removed at the user's word): a storyboard will not match the number of shots, and the writer must honour it within the shots the clip has.

**Originated →** conversation in this session (canvas analysis of reel-03-not-just-another-chappal on staging).

### D454 — Fan out puts each storyboard panel on the canvas as a Composite whose v1 is the panel *(recorded 2026-10-30; amends D382, D452; refines D312)*

**Decision.** (1) Fan out no longer makes a File node per approved panel. It asks a new route (`POST /api/canvas/[id]/storyboard-composites`) to make a Composite per panel, wired into the Shot or Multishot image handle as before. The route reads the panel take and its generation, and writes the Composite with the panel as v1: the take prompt as `instruction` and in `inputs_used`, the model and its params, and every reference picture in order (`inputs_used.source = "storyboard"`). The inline house style picture is stored once per script under the script assets prefix and recorded by URL, so no bytes travel in a task payload. The Script node frozen storyboard now carries each panel `takeId`. (2) The storyboard stays a sketch. On the Composite, Generate redraws it as the script page does (the recorded pictures first, so the prompt "Reference image N" still points at them, then anything wired; the prompt as written, without the composite photo rules) while the instruction still opens with the panel drawing-style paragraph. Remove that paragraph, or use Edit, and it is an ordinary Composite: the operator connects an avatar or a product to make it real, or adds more Composites for extra scenes. (3) Readers tell the two apart: while the Composite active picture is still `storyboardSketchUrl` it is the shot storyboard (D452 sketch clause, ranked last); once it is anything else it is the shot approved still (tag and role `still`: "match its moment, people, products, place and framing", ranked with the script main pictures). (4) A Product or Location wired into a Composite now sends its pictures (server `loadCompositeInputs`, browser `compositeUpstreamItems`); before, it sent nothing. (5) File-node panels on older canvases are no longer read as storyboards (user: the old data is theirs alone).

**Why.** User, 30 Oct 2026: a panel as a File node could not be redrawn or edited on the canvas; as a Composite with its first generation as v1 (prompt, settings and pictures saved), regenerations and edits happen in place, and connecting an avatar or product makes it real when wanted. The still/sketch split keeps the request honest: telling the video model to ignore the colours of a realistic picture would undo the point of making it.

**Rejected.** Photoreal storyboard panels on the script page (the storyboard stays a sketch, user). Pre-wiring the shot avatar, product and location into the Composite (the operator wires them when wanted, user). Seeding v1 lazily from the canvas autosave (every save would have to check for nodes to seed). Keeping the File-node panels readable (no old data to keep, user).

**Originated →** conversation in this session.

### D455 — The multishot writer treats the operator direction as orders it must write into the beats *(recorded 2026-10-30; refines D453, D319, D281)*

**Decision.** (1) A shared rule, THE OPERATOR DIRECTION COMES FIRST, opens the shot contract for every multishot writer: the direction and any per-shot instruction are orders that outrank the shot text, the storyboard, the brand context and what any reference shows; the video model never reads the direction, only the beats and the pictures, so an order is followed only when the beats say it, in plain positive words, in every beat it touches. Leaving something out is not following it. (2) The storyboard rule says the direction still outranks it; the character rule writes wardrobe as the direction leaves it, never as pictured. (3) The user turn labels the direction "The operator direction. These are orders: write each one into every beat it touches." and a per-shot instruction "Operator order for THIS shot (write it into this beat)". Prompt ids: multishot-prompt-generate@14, -kling@11, -seedance@10. The single-take Motion prompt is unchanged: its instruction is the task itself, stated last.

**Why.** Reel 04 on staging, 30 Oct 2026: S2 with no direction read "Ram ... in white low-top sneakers" (from his profile sheet). With the direction "Ram should not wear a shoe, should be barefooted" the writer dropped the sneakers and never wrote barefoot, so his pictures put the sneakers back. The direction reached the writer only as "For the sequence as a whole", and the only rules about direction were about assigning reference roles; the character rule asked for every pictured wardrobe item, footwear included.

**Rejected.** Sending the direction to the video model as well (the Rules for every shot field already does that, as written; the direction is for the writer). Keeping a weak label and relying on the model to infer priority (it obeyed by omission).

**Originated →** conversation in this session (Reel 04 multishot prompt, staging).

### D456 — What the script generated reaches the canvas as a Composite; products stay Product nodes *(recorded 2026-10-30; amends D450; extends D454)*

**Decision.** (1) A location whose picture the script page generated (`image.source = "plate"`) is no longer a Location node: Fan out asks the same route as the storyboard panels (renamed `POST /api/canvas/[id]/script-composites`, body `panels` and `plates`) to make a Composite whose v1 is that generation, found by the picture it made among the script generations (prompt as `instruction` and in `inputs_used`, `source: "script-plate"`, model and params). The Composite carries `scriptId` and a `scriptAsset` location tag, so every reader (server `withScriptAssetImages` and the shot expansion, the browser `canvasAssetRows` and `shotAssetEntries`, a composite wired into another) reads its current picture as the location, and a second Fan out reuses it. (2) A location picture that was uploaded or picked stays a Location node; a product stays a Product node, because it carries its angles. (3) Double-clicking a Product or Location node opens the picture full screen (FullScreenImageZoom, which gains optional previous and next for a product angles).

**Why.** User, 30 Oct 2026: anything generated should be editable and regenerable on the canvas the way the storyboard Composites are; a product is a set of angles, so it keeps its own node. And a quick way to look closely at a product or a background.

**Rejected.** Products as File nodes (tried, reverted at the user word: a product has angles). Every location as a Composite (an uploaded photo has no generation to record).

**Originated →** conversation in this session.

### D457 — Graphics are added after generation; the action leads each beat; a location is the place, without the shots props *(recorded 2026-10-30; amends D448, spec 3 §6.3; refines D453)*

**Decision.** (1) Review cards, claim cards, badges, subtitles and captions are put in by hand after generation. The multishot writers (generate@15, kling@12, seedance@11) write a shot that mentions one without it: no card, screen, sign or box standing in for it and no space held for it; a shot that is only a graphic is written as the scene under it. The logo rule no longer holds space for the mark. Storyboard panels no longer draw a blank rectangle for a review or claim card (only the pack stays blank until the product has a picture); a shot that mentions a card, badge or caption gets PANEL_NO_GRAPHICS_CLAUSE. (2) THE ACTION COMES FIRST: a beat opens with who does what, then where, and names the place and at most two props, the ones the action uses. The background role names the place and at most two of its elements; loose things lying in the plate are not the shot props unless its text calls for them; the storyboard role no longer carries the panel foreground and background inventory. (3) A location description is the place without the shots props (script-copilot 7), and the plate prompt (location-plate@3) bans loose things on the set (food, dishes, devices, bags) even when the description names them, and no longer copies the reel Setting & Camera line in.

**Why.** Reel 07 on staging, 30 Oct 2026: S5 rendered an Amazon review card with garbled text, S8 a blank then garbled paper card held over the pack, both seeded by the panels own blank rectangles; S3 lost the phone buzz and S7 v2 the rinse and the tote under lists of counter props; the plate copied the setting line props (bowl, yogurt tub, apple, nuts, laptop) and every clip inherited them, breaking continuity. User: overlays are done manually after generation, so no layouts or boxes for them.

**Rejected.** Leaving clear space for an overlay (the user places it by hand; a held space reads as an empty box). Drawing the overlay in the panel for approval (it rides into the video).

**Originated →** conversation in this session (Reel 07 analysis, staging).

### D458 — A shot picks a product it uses; props keep their names; the camera is set shot by shot and steady unless asked *(recorded 2026-10-30; refines D447, D457)*

**Decision.** (1) The script copilot (version 8) picks a product for every shot it is in, in any form: the pack on screen, the product itself being used (poured, mixed in, applied, worn or held), or its voiceover naming it, in the draft and the import alike. (2) The multishot writers (generate@16, kling@13, seedance@12) keep props as the script and location name them, never turn the product name into an ingredient or a prop, and write a prop the script calls plain or unlabelled as "plain, no label". (3) THE CAMERA IS SET SHOT BY SHOT: the production notes give the reel place, light and look, but a camera note in them belongs only to the shot it describes; each beat camera comes from its own shot text, panel and the direction. The camera is steady by default (locked off or one slow smooth move); handheld only when the shot text or the direction asks. The writer user turn labels the notes as the reel as a whole, and the storyboard panels read the setting line for place and light, not its camera note.

**Why.** Reel 07 on staging, 30 Oct 2026: S4 stirred the flour in with no product picked (only shots showing the pack got it); S9 turned the chopped apple into jackfruit and an unlabelled yogurt tub came back branded; the production notes ("Handheld, top-down on the bowl.") opened nearly every beat. User: handheld shots are not preferred unless the shot or the direction asks.

**Rejected.** Splitting the setting line into reel and shot parts in the parser (the writer can tell a camera note from a place, and old scripts keep working).

**Originated →** conversation in this session (Reel 07 analysis, staging).

### D459 — A script character is cast from the whole reel and the brand, not the cast line alone *(recorded 2026-10-30; refines D395)*

**Decision.** The cast brief route sends the brief writer, besides the name, cast line, region and the operator note: the visuals of the shots the person is on screen in (up to 8), the reel Setting & Camera line as its place, and the brand name with the KB casting and audience notes. The brief rules now: read the whole reel (the outfit and what they carry in their shots is part of them; the first shot wins a conflict); decide ethnicity from region, place, name and the brand audience, never from a skin-tone word alone; a real person, never a model or stock photo, personality shown only through styling and a natural expression; specific, believable clothes with real colours, never a placeholder (simple, muted, neutral); a worn product category gets a plain unbranded item so the brand own can replace it; a group cast line becomes one member; a child is a child (a new brief age band, Under 18, described as a girl or boy, with no adult age chip sent). The operator note still wins.

**Why.** Staging, 30 Oct 2026, 16 script-made faces: two Chupps leads came out Black and White (no region, "medium brown skin"); a 9-year-old was briefed as an 18 to 24 woman; "Children" became one teen; outfits were muted placeholders (beige T-shirt, grey shirt) while the shots named a claw clip, earphones or a bronze heritage-weave saree; every face read as an HR stock photo. The brief saw only the cast line and an often empty region.

**Rejected.** Adding a child band to the Studio age chips (a wider change; the description carries the age). Sending the full KB (its visual identity and image direction are about the brand look, not this person).

**Originated →** conversation in this session (character quality review, staging).

### D460 — Fan out shows its Composites at once, and lays the script assets out in a measured column left of the script *(recorded 2026-10-31; amends D454, D456, D450; refines D382)*

**Decision.** (1) The storyboard and plate Composites join the canvas in the same step as the clips, showing the picture Fan out already knows (pendingStoryboardData, pendingPlateData), wired into their clips; the server answer then merges in the instruction, model and settings, and a picture it could not record is removed through the store (so the removal is saved), or all of them with a toast when the call fails. Because the browser may autosave such a node first, insertNodesWithFirstVersions now updates a node already on this canvas and of this type, leaves one that already has a version alone, and refuses an id that belongs to another canvas or another type (NodeIdConflictError, a plain 409). (2) The product, location and plate nodes go in one column whose right edge is 40px left of the Script card, starting under its presenter avatar (or at the script top), and the settle pass (settleFanOutRows, FanOutLayout.column) stacks them right-aligned from their measured sizes, with an estimate (340 by 420) and pitch to start. (3) A presenter avatar is placed 320px left of its script (its widest card plus a gap); it was 240, and a 280-wide card covered the script.

**Why.** User, 31 Oct 2026: on Fan out the Composites appeared after an empty gap, and the products, backgrounds and avatars overlapped their neighbours. The assets were stacked at the script own x, 300px apart, from 420px below its top: on the Script card, and since D456 a plate is an output-tier Composite up to 480 wide and over 500 tall, so it reached the clips at script x + 360 and covered the next asset.

**Rejected.** A placeholder card while the server works (the picture is already known, so the real card can show it). Waiting to place the rows until the server answers (the gap the user reported).

**Originated →** conversation in this session.

### D461 — The three Veo 3.1 models are deprecated: not offered, and saved nodes fall back to Gemini Omni *(recorded 2026-11-02, revised 2026-11-03; amends the Veo default in client-models and registry)*

**Decision.** Veo 3.1 Lite, Fast and Quality carry `deprecated: true` on the client roster, and the picker offers no deprecated model (the Veo group goes with them). A Video Gen node saved on one, with or without a video, opens on Gemini Omni 1.1 Flash with Omni's default params when the canvas store is created; its image roles and videos stay, and the change is saved with the canvas's next change rather than on load. The upstream-images route reads the stored model the same way (`usableVideoModelId`). Restoring a version made on Veo brings back the video, not the model or params. The generate route refuses a deprecated model with a 400 before any generation row or credit reservation, for a tab open from before the fallback. The default for new nodes and for a request naming no model (client and server, which had disagreed: Lite and Fast) is now Gemini Omni 1.1 Flash.

**Why.** User, 2 and 3 Nov 2026: Google shut the Veo 3.1 preview models down on the Gemini API on 22 Oct 2026, and the key sees no other Veo model. First asked for disabled chips with a toast; then asked to remove the buttons and move nodes that already generated on Veo to Omni with its default params. Omni is Google's named replacement, needs no start frame (unlike Kling 3.0) and has no presenter restriction on a real face (unlike Seedance).

**Rejected.** Dimmed chips with a toast, and a saved Veo node blocked until moved by hand (this entry's first version, replaced at the user's request). Removing Veo from the roster (past versions read their params and labels from it, and `resolveVideoModelId` would silently relabel them). Carrying the Veo node's params over (the user asked for Omni's defaults). Rewriting the saved rows in a migration (a read-time fallback needs no backfill and leaves the rows' history alone). Removing the Veo prompt dialect and the "Veo" Target model chip on the Video Prompt node (not a model choice, and it is also the provider-neutral fallback for mixed downstreams).

**Originated →** conversation in this session.

### D467 — GPT Image 1 is deprecated: not offered, and saved nodes fall back to GPT Image 2.5 Sunburst *(recorded 2026-11-03; refines D461)*

**Decision.** `openai:gpt-image-1` carries `deprecated: true` on the client list, so it leaves every picker built from the groups (Image Gen, Composite, the avatar model select) and Visualise's panel models. An Image Gen or Composite node saved on it, with or without an image, opens on GPT Image 2.5 Sunburst with Sunburst's default params when the canvas store is created; its pictures stay, and the change is saved with the canvas's next change rather than on load. Restoring a version made on it brings back the picture, not the model or params. The image, composite, avatar generation and avatar sheet routes refuse it with a 400, for a tab open from before the fallback. New nodes keep their existing defaults. GPT Image 1 Mini stays on offer.

**Why.** User, 3 Nov 2026: remove GPT Image 1 as deprecated, the same way as Veo (D461), with Sunburst as the fallback at its default params. OpenAI's deprecations page gives 23 Oct 2026 as its shutdown and names Sunburst or Flare as the replacement. Composite is included because it shares the picker, and a node on a model the picker no longer lists would show nothing selected.

**Rejected.** Removing GPT Image 1 from the list (past versions read their params and labels from it). Removing GPT Image 1 Mini too (OpenAI shuts it down on 1 Dec 2026, so it still works; the user named GPT Image 1). Composite falling back to its own Seedream default (the user named one fallback, and `compositePickerModelId` still handles a model that leaves the list entirely).

**Originated →** conversation in this session.
### D462 — A storyboard panel draws only what its shot names, framed for its action; the turnaround sheet wears the front as described *(recorded 2026-11-02; refines D342, D449, D458, D395, D459)*

**Decision.** (1) The panel prompt adds three rules: draw only the people, products and objects the shot names, plus the room's furniture (PANEL_ONLY_WHAT_THE_SHOT_NAMES_CLAUSE); the reel's setting line gives place and light only, and an object it lists appears only when the shot uses it; the regional kit gives the look of the home and clothes, and its food appears only when the shot serves or eats a meal. (2) A framing rule (PANEL_FRAMING_CLAUSE): close on a detail the action is about, medium on one person, wider for two, unless the shot gives the camera. (3) A product appears once unless the shot says more, a hand-over shows it in one hand, and a named side (the back, the label) is the side shown (PANEL_ONE_PRODUCT_CLAUSE). (4) With a location plate, every panel keeps the same table, chairs, shelves and doors in the same shapes, materials and colours. (5) The turnaround sheet prompt carries the front's generated description, and every view wears each garment as described, the back view too. (6) The character brief places a person by a home town, language or accent the script gives (a Marathi lilt in Pune is Maharashtrian).

**Why.** User, 2 Nov 2026, Reel 32 on staging (Jackfruit 365): the worst storyboards yet. The setting line listed the pack, a study page and a notebook, and the kit listed chapati, bhaji and varan, so a thali sat on the table in the intro and papers beside both pack shots; S3 drew a pack in each person's hand during a hand-over; S1 showed the pack front while the shot taps the back label; every panel was the same medium-wide view; the table was dark in some panels and light in others. On the avatar, the front is waist-up, so the sheet guessed the rest: an untucked shirt came back tucked in the back view, and slip-on sandals came back as shoes. Hemant, of Pune with a Marathi lilt, was briefed as a South Indian man.

**Rejected.** Dropping the setting line when the shot has a plate (it still carries the light and time of day). Generating the four views separately (D395's one render stays; the description fills what the front cannot show).

**Originated →** conversation in this session (Reel 32 storyboard review, staging).

### D463 — A shot with several moments is storyboarded as a 2 by 2 sheet of frames *(recorded 2026-11-02; refines D342, D452, D453, D454)*

**Decision.** A script shot whose action has two or more moments (shotMoments: an action verb after its doer or an "and", as in "Hemant takes it from her and reads the label"; an article is never a doer) is drawn as one storyboard sheet: four frames of that shot in a 2 by 2 grid, read left to right and top to bottom, from the action's start to its end, each frame in the reel's aspect, full bleed in its cell with thin white gutters, and the same people, clothes, products, place and light in all four (panelGridClause). A shot with one moment or none stays a single frame. It is still one image and one take: the same credits, Redraw, review, share and canvas Composite. On the canvas, the storyboard reference text tells the video model that several frames are this one shot's moments in order and that the clip never shows a grid; the multishot writer already lays a storyboard's frames across the beats in order (D453).

**Why.** User, 2 Nov 2026, Reel 32 on staging: "even there is multishots, there is not grid like storyboard". Every shot got one picture, even S3, where Anjali holds up the pack, asks, and Hemant takes it and reads; the single frame picked one moment and dropped the rest. The user chose a grid per shot over a grid per multishot clip. One render keeps the people and room from drifting between frames, as D395 does for the avatar views.

**Rejected.** A grid per multishot clip assembled from the shots' panels (the user's choice; a shot's own moments were the gap). Four separate renders per shot (four times the credits, and drift between them). A frame count that follows the moment count (a 9:16 sheet only divides evenly into 2 by 2).

**Originated →** conversation in this session (Reel 32 storyboard review, staging).

### D464 — The script copilot asks for no review by default; a review beat comes only when the person asks *(recorded 2026-11-02; amends the brand-neutral format menu, spec 2 §7–§8)*

**Decision.** Reviews leave the copilot's defaults. The shared format menu has no REVIEW beat (UGC is HOOK, INTRO, STORY, STEP, BODY, PAYOFF, PROOF, OUTRO) and no "UGC review first" format. The prompt (version 9) drops the review-beat rule, an angle's reviewTheme, the card's "Review" line, the "do not list the review" note and the pasted-review instruction. Fill to final has no review wording of its own: a bracket in a review shot reads "Replace [...] in REVIEW (S2)." like any other, and the "Paste the cleared review" chip is gone, as is the probe's "review placeholder" check. KB extraction (version 3.2.0) no longer asks every brand's content rules "whether it uses customer reviews"; a brand whose documents speak of reviews still has them in its rules, as written. A person who wants a review beat asks for it in the brief or the chat; "Never make up a testimonial" still holds, so the copilot leaves a placeholder rather than invent one. Saved scripts, briefs and the seeded reels keep the review beats they have; an old angle's reviewTheme is dropped on read, and a saved "UGC, review first" reads as UGC.

**Why.** User, 2 Nov 2026: the review requirement was one client's (Jackfruit's Amazon reviews), yet every UGC script carried a review beat, and its placeholder sat at the bottom of every draft as two "Still open" lines (two of the shot's fields each held the bracket).

**Rejected.** Keeping the beat and only hiding the reminder (the beat itself was the client-specific part). Keeping the beat with no quote.

**Originated →** conversation in this session.

### D465 — Visualise is a storyboard sheet; the client sees only the idea, the cast and the storyboard *(recorded 2026-11-02; refines D358, D359, D446; amends D449 for location plates)*

**Decision.** The Visualise board is one column. The summary card keeps the brief and gains a side area with the cast, locations and products as chips; each chip opens its full editor in a popup (the avatar maker, the location card, the product card), and a cast chip says "Ready" only when panels can use the avatar. Below it, the storyboard runs at full width as a classic sheet (two to four across): each tile is the frame, then its shot written underneath (number, beat, time, action, spoken line), then the shot's product and location pickers. Redraw sits on a drawn frame (on hover and focus, always shown where there is no hover); only a shot with no panel has Generate below it. The sheet does not zoom: a frame is a picture, not a button. A drawn panel's Versions action (beside Redraw, on hover) opens the panel view, which now also shows the whole shot (on-screen text, who's on screen). The client's storyboard does not zoom either. The separate shot list, the cast cards and the Products & Locations section leave this board, and "Group by beat" goes (the beat is a label on each tile). The client's page and the approved board take the same layout, read-only, cut to what the client signs off on: the title, facts line, purpose and disclaimers, the cast as bigger cards, and the storyboard. No setting and camera, watch-outs, locations or products; a script-only share shows the shots as tiles without frames. Comment markers move onto the summary card, the cast chips/cards and the tiles; a tile has one comment action, for the shot's words and its panel together (new comments are on the shot; a panel's earlier comments count on the same marker), and comments scroll to the tile. A location's popup shows its plate large, and a plate's Redraw draws again straight from the location's description, with no "what should change?" step (amends D449 for plates; panels keep it).

**Why.** User, 2 Nov 2026: with several avatars the cast cards filled the screen, and the shot list and the storyboard repeated each other. A storyboard should read like one. The client should not be shown the team's working references and notes ("we don't want to share too much and confuse the client").

**Rejected.** A right-hand column with Cast / Locations / Products jump links (the "compact" mockup). Two-up tiles (each ~830px tall at 9:16). Landscape cards and a rows layout. Pickers inside the panel view only (the user sets products and locations on the sheet). Location comments and client review of locations or products. Thumbnails and "used in" toggles for assigning locations and products (parked).

**Originated →** [2026-11-02-visualise-storyboard-sheet-design.md](2026-11-02-visualise-storyboard-sheet-design.md); mockups on the Design canvas ("2 · Visualise, storyboard sheet (Nov brainstorm)").

### D466 — An avatar's video preview is shown beside its four views, to the team and to the client *(recorded 2026-11-03; extends D294, D465)*

**Decision.** Wherever an avatar's four views are shown for review, its video preview plays in place beside them (9:16, as tall as the sheet): in the Visualise avatar popup (which drops its separate "Watch" dialog; an out-of-date clip shows dimmed with an "Out of date" badge), and on the client's cast card. A share freezes each cast avatar's latest preview only when it finished and still matches the avatar's face and voice (no running, failed or out-of-date clip ever reaches a client); the previews for the whole cast are read in one query, beside the avatars. A version shared before this has no preview; sharing again adds it.

**Why.** User, 3 Nov 2026: the preview is how a client hears and sees the avatar speak; it should be reviewable where the avatar is reviewed.

**Rejected.** A per-avatar lookup at share time (one query per cast member). Freezing a stale or running preview. Showing the clip behind a "Watch" button.

**Originated →** conversation in this session.

### D467 — Instagram and Facebook imports take every post from the last 3 months, else the latest 50 *(recorded 2026-11-05; refines D302)*

**Decision.** An Instagram or Facebook import takes every post from the last 3 months, with no post count (Apify `resultsLimit` is set to 1000 only as a guard against a runaway, billing run). When a first import finds nothing in that window (Apify's `no_items`, or only old pinned posts, which the window drops), it runs once more with no date filter and takes the page's latest 50 posts, whatever their age; the result records `latest: true`. A refresh never falls back: there, nothing in range means "No new posts", and a refresh after a fallback import starts at the window's edge. The fallback is not announced: the progress line stays "Collecting the last 3 months of … posts…". A page with no posts at all *finishes* (not fails) with "This page has no posts", so the KB carries on with whatever else it has. Both runs share one 12-minute scrape budget (the fallback gets at least 3 minutes), so the task always ends inside its 30-minute limit and never leaves the job "running" with the KB spinner on. A private or missing page fails as before, with no second run. A website has no post dates and never falls back.

**Why.** User, 5 Nov 2026: an inactive brand page imported nothing ("No posts in the last 3 months"), leaving its KB with no social assets; a busy page's 3 months were cut at 50. Applied to Instagram first, then to Facebook the same day.

**Rejected.** A fallback on refreshes, which would pull the same old posts on every refresh.

**Originated →** conversation in this session; [2026-10-05-brand-kb-social-asset-import-design.md](2026-10-05-brand-kb-social-asset-import-design.md) §Limit updated.
### D467 — A product is a physical thing, never a service; a graphic-only shot has no location *(recorded 2026-11-02 as D465 in commit 18d39b2b, renumbered when staging's D465 merged in; refines D447, D457, D458)*

**Decision.** The copilot's asset rules (script-copilot version 10; version 9 is D464) say a product is a physical thing the camera can show and a photo can be taken of. A service (a loan, insurance, an account, a card's benefits, a subscription, an app's features, a booking) is never a product: the reel shows it through people, places and actions, and the brand arrives through the voiceover and the logo added in the edit. A brand that sells only services gets an empty product list, and what a person in the story owns and uses (their own gold jewellery taken to a gold loan) is a prop. A shot that is only a graphic (a logo end card, a brand-colour background, a title card) has location "" and adds no location.

**Why.** User, 2 Nov 2026, Muthoot Finance on staging (script 78efc68d): "Muthoot Finance Gold Loans" became a product card asking for a picture, picked in S3 (her laptop) and S5 (the logo card), because the D458 rule picks a product its voiceover names and nothing said a product must be an object. Without a picture, the panel prompt draws a product as "a plain blank pack", so a loan would have been drawn as a blank pouch. The S5 logo card became a location, "Red Background", with a plate to generate, though graphics are added in the edit (D457).

**Rejected.** A product kind field (physical or service) on each product (the copilot can leave a service out entirely; nothing downstream needs a service row). Hiding the picture prompt for a product without one (it would keep a service row the video and panel prompts still try to draw).

**Originated →** conversation in this session (Muthoot Finance script review, staging).

### D468 — An app or a website is never a product; a screen-only shot has no location *(recorded 2026-11-03 as D466 in commit 8df743e1, renumbered when staging's D466 merged in; refines D467)*

**Decision.** The copilot's asset rules (script-copilot version 11) name an app or a website, and what it does, among the services that are never a product. A shot that is only a screen (a screen recording of an app or a website, a phone's display filling the frame) has location "", adds no location and picks no product: a screen is never a location, and a real screen recording is added in the edit.

**Why.** User, 3 Nov 2026, PharmEasy on staging (script 1894b4f8, "Repeat order set", imported under version 8): "PharmEasy app" became a product with no picture, picked in S4 (the screen recording) and S7 (the end card), and "Mobile Screen" became a location with a plate to generate. D467's "an app's features" read as the features, not the app itself, and nothing covered a screen as a place.

**Rejected.** For now, a "Recorded for real" mark on a shot that the storyboard and canvas skip (the user deferred it on 3 Nov 2026; S4's real recording still has no path but the edit). A plain green screen in a generated shot (the same deferral).

**Originated →** conversation in this session (PharmEasy script review, staging).
### D469 — Redraw's change sends the shot's people, place and products after the panel it changes *(recorded 2026-11-02 as D464 in commit dbd966dc, renumbered when staging's D464 to D466 merged in; amends D449)*

**Decision.** "Change this picture" sends the picked take as reference image 1, then the shot's own references as a draw selects them (the people's views, the location plate, the product pictures and angles, one slot fewer so the take fits), then the house style. Its prompt (panelChangePrompt) keeps the note and the hold-everything line, adds that a sheet of frames keeps every frame and changes only what the note names, restates the shot text (the change wins where they differ), and names each reference as a draw does: the place, the people, the products. With a real product picture it uses the packaging-as-pictured text rule, not the every-pack-is-blank one. PanelReference gains a { panel: true } variant for the take.

**Why.** User, 2 Nov 2026, Reel 33 on staging (script 8f69d599): iterations on a storyboard lose the product, and maybe the place and the references. Confirmed from the generations: a change sent only the old panel and the house style, and its prompt said every packet is plain and unlabelled. S1 drew the real Jackfruit365 pack, "he looks at the back of the product" invented a back with no back picture to draw from, and "he looks at the front view" came back a blank yellow bag; S3's "in frame 4, flip the product" blanked the pack in every frame. The people and room held only through the old panel, with nothing anchoring them over repeated changes.

**Rejected.** Redrawing fresh with the note (the Fresh option already does that; a change must hold what the take got right). Sending the product pictures only (the people and the place drift the same way over repeated changes).

**Originated →** conversation in this session (Reel 33 storyboard iteration, staging).

### D470 — The storyboard and script rules are checked against every brand's scripts, not the reel that showed the problem *(recorded 2026-11-03; refines D457, D462, D463, D467, D468)*

**Decision.** The rules from D462 to D468 were each written from one reel. They were rerun over all 64 scripts and 489 shots on staging (food, fashion, jewellery, beauty, skincare, finance, pharmacy, beverages), and rewritten as general rules:

- **Storyboard sheet (D463).** The 2 by 2 sheet is decided from the script's own cast names (or he, she, they, someone), never from any capitalised word, so "Camera tilts", "Pan across", "Sliced onions" and "Walking shots" are not doers. A sheet is drawn when the action passes between two people or runs three or more steps; one person's two actions ("lifts the lid and smiles") stay one frame, since a sheet asks the clip to move through frames and invites cuts. 118 shots drew as sheets before, 48 of 388 distinct shots now.
- **What the edit lays over a shot (D457).** The panel draws the live scene under a logo, tagline, on-screen text, name or price, a card, badge, caption, overlay or split screen. A logo printed on the product, the claim line on the pack, a real card (a debit card) and "no logo on screen" are left alone. Before, only card, claim line, badge, caption and subtitle were caught, so 16 logo mentions and every split screen were drawn, and a pack's printed claim line was removed.
- **Screens.** A phone, laptop or TV screen facing the camera is drawn plain and lit, with no app, page or text; what it shows is added in the edit. "On screen", "off-screen" and a split screen are places in the frame, not devices.
- **A product with no picture** is drawn as a plain version of what it is, with no logo, label or printing, not as "a blank pack" or "a blank pouch" (a sandal, a pendant or a lipstick is not a pouch).
- **The regional kit** gives the look of the place and clothes for its own region (never another region's), and its food and objects appear only when the shot's action uses them. Before, it said "the home is Indian" and spoke of meals only.
- **One of the product** means one pair or one set where the product comes that way.
- **Script copilot (version 12).** A location is a real place people could be in: a graphic, a plain backdrop (a colour, a studio sweep, a product shown on a background, a packshot or e-commerce set) or a screen-only shot has location "" and its visual says the backdrop. Something carrying the brand's own fixed look (its packaging, a gift or delivery box, a branded card, bag or uniform) is a product, so a picture of it can be added; the service behind it is not. Variants the reel shows apart (shades, flavours, colours, sizes) are one product each, named in full. The rule's examples no longer name one client's case (a gold loan).
- **Avatars.** A home town, language, dialect or accent places a person in that region's look, without naming one region as the example.

**Why.** User, 3 Nov 2026: fixes made from the issues one reel hit were becoming brand-specific ("we are not solving for brand specific"). On staging, the copilot had made locations of "Neutral Void", "Warm ivory background", "Red Background", "Product Studio", "Ecommerce Set", "End Frame" and "Mobile Screen"; ICICI's iMobile Pay, Muthoot's gold loan and PharmEasy's app were products; Maybelline's shades came out as "more buff", "more berry". ICICI ("Phone screen is a real capture"), Giva (a phone showing the website) and PharmEasy (a screen recording) all have shots whose screen must be real, so the deferred "recorded for real" mark (D468) is a general need, not one brand's.

**Rejected.** Fixing each rule by adding the words the failing reel used (the way D457's "claim line" and D463's capitalised-name rule were first written). An LLM call to classify every shot (a per-shot call on every panel; the rules are cheap, testable, and were checked against the corpus).

**Originated →** conversation in this session (generic review of D462–D468 against all staging scripts).

### D471 — Blood relatives in a script are cast as one family: the brief sees the whole cast, and a face is drawn beside a relative's *(recorded 2026-11-03; refines D395, D459)*

**Decision.** The character brief now receives everyone else in the reel (their id, name and cast description, and, when their avatar's face was generated, the description it was drawn from). A new rule 11 has it decide, from the script's own words (a name such as "Mother" or "Son", a description, the shots, the voiceover), who is this person's blood relative (a parent, child, sibling, grandparent or grandchild), list them as family with what they are to this person, and give this person the family's look: the same ethnicity, a matching skin tone and the shared features (face shape, eyes, nose, hair colour and texture), aged for this person, matching an already-made relative's look. A spouse, an in-law, a friend or a colleague shares only the region. The brief route returns the relatives whose face is already made (avatar id and relation); the maker passes them to the front route, which reads each as the client's own avatar (another client's id is a 404, before anything is spent), sends at most two of their front images as references, and adds a family line: each reference named by what that person is to this one, a clear family resemblance at this person's own age and gender, never a copy, and nothing else taken from the reference. Whoever is made first sets the family's look; the next is drawn beside them. The sheet follows the front as before.

**Why.** User, 3 Nov 2026: a parent and their child generated for the same script did not look related ("very funny"). Each person was briefed alone (rule 2 deliberately drops other people's words) and drawn from text only, so two independent draws of "South Asian" faces shared nothing but the label.

**Rejected.** A relation field on each cast member set by the copilot (a cast change would need the field kept in step; the brief already reads the script and decides per person). Sending every cast member's face as a reference (a spouse or friend is not a likeness to copy, and more faces blur it). Copying the relative's face (two people, not one).

**Originated →** conversation in this session.

### D472 — The video request says who speaks, or that nobody does; a line's speaker is picked, and the parse finds a character's dialogue *(recorded 2026-11-03; amends D208, D267, D286; refines D443)*

**Decision.**
- **Sound clause by what is spoken.** Omni's request ended with one fixed line, "Sound design: ambience, foley and the spoken line. No background music.", on every request. It now follows the prompt: no line gives "ambience and foley only. Nobody speaks: no dialogue, no voiceover, no narration, no singing"; a voiceover only gives the voiceover "spoken off-screen in exactly the words given and nothing more. Nobody on screen speaks or moves their lips as if talking"; an on-camera line gives "each said on camera by the person named … Nobody else speaks, and there is no voiceover"; both are said together. Kling and Seedance make sound by default too and now get the same clause (Kling ahead of its triples, Seedance at the end).
- **Each line says where its voice comes from.** A rendered line reads "Voiceover, off-screen: …" or "Asha says on camera: …", and a Multishot's lines are introduced as "Spoken over the whole sequence, in order:" instead of "Across every shot —", which read as scene direction.
- **The speaker is picked.** In the Multishot view the speaker of a line is a dropdown: "Voiceover · off-screen", or a person on the canvas (their avatar's name) "· on camera". A speaker already on a line stays in the list. An empty card says "No lines, so nobody speaks in this clip." The people are read from the canvas's Avatar nodes only while the view is open.
- **What was sent is shown.** An Omni generation records the lines its request adds around the prompt (the sound clause and "No on-screen text.") as addedOnSend, shown under the prompt in "Sent to model" as "Added when sent". Older versions show none rather than a guess.
- **The parse finds a character's dialogue (script-parse version 13).** In order: a person's label on the line ("Hemant:", "Amma (to camera):", "Dialogue — Children:") is said on camera by them; a voiceover label naming a person ("Voiceover, son:") is that voice off-screen, speaker narrator with delivery starting "son's voice", unless the shot shows that person talking; an unlabelled line is the narrator's unless the shot's visual has a person speaking ("speaks to the camera", "on the phone", a piece-to-camera); only looking at or holding something up to the camera is not speaking; a phrase that is part of the line ("One customer wrote on Amazon:") is not a label.

**Why.** User, 3 Nov 2026, Chupps Reel 11 and CaratLane on staging: clips got speech nobody wrote, and the model spoke a narrator's line from the on-screen person. The prompts sent showed why: all six CaratLane "A Touch of Gold" clips and two of "Little Detail" had no line, yet each request asked for "the spoken line"; Reel 11's narrator line sat beside beats where the man looks into the lens and "speaks naturally to the camera", with nothing saying the voice was off-screen; and S5's script line was the man's, parsed as the narrator's because "speaking to camera" did not count as his mouth.

**Rejected.** Turning audio off (Omni cannot; Kling's off loses ambience and foley too). A free-text speaker kept beside the dropdown (the free text is how "narrator" ended up on a line the script gave a person). Inferring every first-person line as the on-screen person's (a line over a person only looking at the camera is usually narration; lip-sync on a long line looks wrong).

**Originated →** conversation in this session.

### D473 — An open node's URL can be shared: `?node=` names the open focus view and opens it on arrival *(recorded 2026-11-03; amends D165 / R9.3)*

**Decision.**
- **The URL follows the open view.** Opening any node's focus view writes `?node=<id>` to the URL; opening another replaces it; closing removes it. When views are stacked, the top one is named. Writes use `history.replaceState`, so opening views adds nothing to Back.
- **A link opens the node.** Loading or following a canvas URL with `?node=` flies to that node and opens its focus view, through the same `focusedNodeId` signal the tray and the review drawer use. A node that does not exist (deleted) opens nothing.
- **The inbox keeps its meaning.** A link with `?review=1` as well (the navbar inbox) also lands on Details and opens the review drawer, as before. A plain shared link opens only the view.
- One hook, `useNodeLink` (`src/components/canvas/use-node-link.ts`), owns both directions; the review drawer calls it instead of holding its own `?node=` effects.

**Why.** User, 3 Nov 2026: a node should be shareable by its URL, so a teammate (or a bug report) lands straight in it.

**Rejected.** A separate param for shared links (`?focus=`): two params naming the same thing, and the inbox's `?node=` already did the arrival half. Pushing a history entry per view: Back would step through every view opened.

**Originated →** conversation in this session.

### D474 — The request says when the lines are spoken, and a voiceover too long for its clip is flagged *(recorded 2026-11-03; refines D472)*

**Decision.**
- **Timing in the sound clause.** Whenever a line is spoken (voiceover, on camera, or both), the sound clause adds: "Speaking starts within the first second and every line is finished before the clip ends; no line is cut off." A clip with no line is unchanged. Omni, Kling and Seedance all get it, as they share the clause.
- **A length check in the Multishot voiceover card.** `secondsToSay(lines)` (`src/lib/nodes/voiceover.ts`) estimates the lines at 2.5 words a second, rounded up. When that plus a second of room (`SPEECH_ROOM_SECONDS`) is more than the clip's length, the card says: "These lines take about Ns to say, and this clip is Ms. Shorten them or lengthen the cuts, or the end will be cut off."

**Why.** User, 3 Nov 2026, CaratLane Reel 02 Multishot 2 on staging: an off-screen voiceover was cut off. The 4s clip's audio was room sound until 2.7s, then the seven-word line began and was still being spoken at 4.0s, the clip's end. The request had said who speaks but not when, so the model spent most of the clip on ambience.

**Rejected.** Timecodes on each line (`[0.5-3.5s]`): a line's length in speech is a guess, and a wrong window is worse than "start early, finish before the end". Blocking generation when the lines are too long: the estimate is rough and a fast read can fit, so it warns rather than stops.

**Originated →** conversation in this session.

### D475 — A Multishot's voiceover carries the clip's timeline on the line itself *(recorded 2026-11-03; refines D286, D472, D474)*

**Decision.** In the request, a Multishot's sequence lines are introduced with the ladder's own window: `Spoken over the whole sequence (0-4s), starting in the first second and finished before 4s, in order: Voiceover, off-screen: "…"`, built by `sequenceVoPrefix(totalSeconds)` in `src/lib/nodes/multishot-plan.ts`, for Omni, Kling and Seedance alike. The node's own preview text keeps the short `SEQUENCE_VO_PREFIX`. D474's timing sentence in the sound clause stays as well.

**Why.** User, 3 Nov 2026, looking at the prompt sent for CaratLane Reel 02 Multishot 2: the line sat above a `[0-4s]` ladder with no time of its own, so the ladder was the only timeline and the speech had no place in it. The model spoke it from 2.7s, and the clip ended mid-line. D474's timing went at the end of the request, far from the line; this puts it on the line, in the same seconds the ladder uses.

**Rejected.** Moving the line inside the first cut's beat: in a sequence of several cuts it would read as belonging to that cut only, which is what D307 removed.

**Originated →** conversation in this session.

### D476 — The speaker list adds the script's speakers and "Someone else…" *(recorded 2026-11-03; refines D472)*

**Decision.** The Multishot voiceover card's speaker dropdown lists, after "Voiceover · off-screen": the avatars on the canvas (as before), then everyone the Multishot's own script gives an on-camera line to (`speakersOf`, read from the script node the Multishot was seeded from), then "Someone else…", which turns the dropdown into a name field (Enter or leaving the field keeps the name; Escape drops it). A name kept this way stays in the list for that line, as any current speaker does.

**Why.** User, 3 Nov 2026: the dropdown's people were fixed. They came only from Avatar nodes, so a character introduced later, or one the script names but nobody has made an avatar for, could not be picked.

**Rejected.** Going back to a free-text speaker field: D472 replaced it because "narrator" ended up on lines a person speaks. Typing is now the last option, not the first.

**Originated →** conversation in this session.

### D477 — A speaker picked by hand is never renamed as the avatar in the shot *(recorded 2026-11-03; amends D299; refines D472, D476)*

**Decision.** A line whose speaker is chosen in the Multishot's speaker list is stored with `picked: true` (`VoLine.picked`). `withAvatarAsSpeaker` (`src/lib/avatars/presenter.ts`) leaves such a line's speaker as it is and does not count it when deciding whether the shot has exactly one on-camera speaker. Lines from the parse are unmarked and are renamed as before.

**Why.** User, 3 Nov 2026, CaratLane Reel 02 Multishot 1: they changed the speaker to "hi", and the Multishot Prompt still showed "Elegant young woman". D299 renames the shot's single on-camera speaker to the avatar marked "In this shot", which is right for a parse label such as "creator" or "host" but overrode a name the operator had just picked.

**Rejected.** Dropping D299's rename: a parsed script still says "creator:" beside a face called Razel, and the model needs them to be one person. Renaming only when the speaker matches no avatar: a typed name ("Someone else…") matches none, which is exactly the case that broke.

### D478 — A client can download the cut from the review page *(recorded 2026-11-03; extends D309)*

**Decision.** The public review page has a "Download video" button: beside the title on a wide screen, and full width under the video on a phone, outside the video's sticky block. It links to `GET /api/r/:token/download`, which answers with a redirect to a V4 signed URL (15 minutes) whose `response-content-disposition` saves the file as the review's title in plain ASCII, with the cut's own extension. The share token is the only access check, as on the rest of the page.

**Why.** User, 3 Nov 2026: a download button on the Open as client page, placed well, and right on mobile. The cut sits on the storage domain, where browsers ignore an `<a download>` and play the file in the tab. The redirect keeps the bytes out of the server (performance rule 8), and a link leaves a large file to the browser's own download.

**Rejected.** A `download` attribute on the public URL (ignored across domains). Fetching a blob in the page (holds a whole video in a phone's memory). Streaming through a route (the bytes would pass through the function). Setting the download name on the stored file (the player reads that same file). One placement for both widths: under a tall reel on a wide screen it falls below the fold, and in a phone's header it squeezes the title.

**Originated →** conversation in this session.

### D479 — The lead's avatar sits under the Brand KB, the other cast stack below it connected to nothing, and Fan out's assets go left of them *(recorded 2026-11-03; amends D323, D460; refines D372)*

**Decision.** When an approved script lands on a canvas (Create canvas, or the gallery), the lead's avatar is connected to the Script node as before, and every other cast member with a usable avatar (this client's, ready, not archived) gets an Avatar node with no edges. A presenter avatar goes under the Brand KB wired into its script, centred on the KB and 40px below it (`leadAvatarPosition`); with no KB wired in it goes 320px left of the script as before. The other cast stack straight down from that slot, 560px apart (a 520 card estimate and a 40 gap), and the slot stays free if the lead has no avatar. An avatar shared by two cast members, or the lead's own, is not added twice, and one already on the canvas is not added again. A cast member with no avatar stays as words in the shots. Fan out's asset column (D460) now sits left of that stack, from level with the script (`assetColumnAnchor`); with no KB and no avatar in the slot it stays beside the script. Nodes already on a canvas are not moved.

**Why.** User, 3 Nov 2026: the canvas should hold all the script's cast with only the lead connected; the lead straight below the Brand KB, not overlapping it (at 320 left of a seeded script it covered the KB); the other cast stacked below the lead. Centred, because the avatar is 280 wide and the KB 176, with the script 280 from the KB's left edge: lined up on the left, the avatar would touch the Script card. The asset column moved because it ran through this space, and under a long cast it would otherwise start far down the canvas. A Script node still has one presenter (D298), and generation is unchanged: an unconnected avatar feeds nothing until someone wires it.

**Rejected.** A row left of the lead, and a separate column 840px left of the script (earlier versions of this entry, replaced at the user's request). Lining the stack up with the KB's left edge (touches the Script). Starting Fan out's column below the whole stack (assets far from the script they belong to). Moving avatars on existing canvases (it would rearrange someone's layout unasked). Connecting the other cast to the Script (D298's connection replaces the presenter), or into the clips they appear in (the user asked for independent nodes). Adding them only on Create canvas (the gallery goes through the same step).

**Originated →** conversation in this session.

### D480 — The copilot offers avatars through one chip and a dialog, not a chip each *(recorded 2026-11-03; refines D362, paste-a-script §4.3)*

**Decision.** Where the copilot asks who leads or who plays a character, it shows one chip ("Choose an avatar", or "Choose an avatar for Neeraj"), which opens a dialog of the client's avatars: each a face and name, searchable by name, with those that fit the character first and marked Suggested. Choosing one does what its chip did: for a character it links with no message, and the chip moves on to the next person in words; for the lead it sends the name with the avatar's id (D362). "Cast it for me" and the other chips stay as they are.

**Why.** User, 3 Nov 2026: a client with dozens of avatars filled the chat with a chip for each, burying the question and the chips that matter. Faces also tell two avatars with one name apart better than "James · AI".

**Rejected.** Showing the first few as chips with a "More" (still several chips for each person, and the user asked for a button and a dialog). A Select as on the cast card (no faces, and no search).

**Originated →** conversation in this session.

### D481 — A Button's press nudge never moves it off its own position *(recorded 2026-11-04)*

**Decision.** `Button`'s press nudge is `[transform:translateY(1px)]`, not `translate-y-px`. `transform` adds to the `translate` property that Tailwind's position utilities write, so a Button centred with `-translate-y-1/2` moves 1px on press and stays under the pointer. A call site that cancels the nudge uses `[transform:none]`.

**Why.** User, 4 Nov 2026: the ✕ on a focus view's Connected list took two or more clicks. `translate-y-px` and `-translate-y-1/2` write the same variable, so on mouse-down the 24px ✕ lost its centring and jumped 13px down. A press on its upper half was released over the row behind it, and the browser fires no click when press and release land on different elements. Checked in Chrome with real mouse events: before, presses above centre gave no click and presses below centre did; after, all did.

**Rejected.** Fixing only the ✕ by positioning it through a wrapper (every other centred Button, such as the Generation tray's toggle and the image zoom's arrows, would keep the same fault).

**Originated →** conversation in this session.

### D482 — A Video Gen input shows the moment it is picked, and stays display-only until confirmed *(recorded 2026-11-04; refines D439)*

**Decision.** Video Gen's + Add puts the new input on the cached list at once, as D439 does for removal. A File, Draw or generated image gets its real row, built by `upstreamImageOf`, which the upstream-images route also uses. An Avatar, Product, Location or prompt node gets a loading row (`RailPendingItem`), since only the server can expand it. `loadingConnected` holds the role writes and Generate until the re-read confirms. Each add or removal cancels older reads, and only the latest rewire reads.

**Why.** User, 4 Nov 2026: adding a node to Video Gen felt slow. Its list reads persisted edges, so nothing changed until a whole-canvas save and a server read had finished, with no sign that the add had worked. Image Gen does not wait, because it derives its rows from the store.

**Rejected.** Deriving Video Gen's whole list from the store (its rows depend on server work: avatar and product expansion and the rendered prompt). Letting role writes run on the instant row (CLAUDE.md performance rule 10: cached data is for showing). Saving only what changed, which is worth doing for every save but is a larger, separate change to autosave.

**Originated →** conversation in this session.

### D489 — A location keeps its past plates in the script doc, and any can be put back *(recorded 2026-11-12; refines D446, D448, D449)*

**Decision.** Each location in the script doc gains an optional `versions` list next to `image`. It holds up to 10 plates the location has had (`{ url, source, mode?, note? }`), oldest first. `image` stays the current plate, so panel prompts, the shot fingerprint, Fan out and shares read it as before. `set_location_image` (the one write, `applyAssetOp`) adds a picture the location never held to the end of the list, dropping the oldest past 10. A picture it already holds, as on a restore, adds nothing. Clear keeps the list. A location stored before versions starts from its current plate, so that plate is not lost. The plate route records Redraw's mode and note on the version. The location card shows "v2 of 3" with previous and next, which only preview, and **Use this version**, which sets `image` back through the same op. Past plates count as the doc's own pictures for the client-picture check (rule 14). They stay out of the copilot's prompt, the share version line and the assets frozen onto the canvas (`withoutLocationVersions`). Products keep no versions.

**Why.** User, 12 Nov 2026: Redraw and "Change this picture" overwrote the plate, so a change that made it worse could not be undone. Storyboard panels already keep every take.

**Rejected.** (1) A takes table like `script_panel_takes`: a migration, two routes and a query for what is at most 10 small entries already loaded with the doc. (2) A separate picks table: the doc's `image` already is the pick. (3) Versions for products: a product is a set of angles, and per-picture history did not make sense to the user. (4) Seeding the canvas Composite with every past plate: versions stay on the script page; Fan out still sends the current plate as v1 (D456).

**Originated →** conversation in this session.
### D483 — Video Gen gets an Edit toggle beside Edit voice; an edit is a new version of the whole take *(recorded 2026-11-10; follows D284, D37)*

**Decision.** The Video Gen focus view has two switches beside the VIDEO heading, **Edit voice** (D284) and **Edit**, and only one can be on. Edit shows the connected images as checkable references, an instruction box, a resolution choice (360p to 4k, default 720p) and an Edit video button with its credit estimate. It sends the whole active take (up to 10 seconds) to Gemini Omni with `task: "edit"`, as a `video` generation run by the existing `video-generate` task with an `editVideoUrl`, billed at Omni's rate for the chosen resolution. The result is appended as a new version with `inputs_used.videoEdit` (base and root version, instruction, literal prompt, references, resolution). A refusal or a failure refunds and makes no version.

**Why.** User, 10 Nov 2026: most review feedback asks for one change to a take that is otherwise right (flour colour, an expression, a wider frame). Generating again costs a full take and loses what was right. Tests on Chupps and Jackfruit 365 takes showed the edit keeps the rest of the take when the change is to something already in it. The UX team is reworking the surface, so the two switches are the interim layout.

**Rejected.** Editing inside the Rough Cut Editor as a clip action (user: it is part of the Video Gen node, like Image Gen's edit). Editing a section of the take and splicing it back (user chose whole take only for now). Offering review comments as starting points (kept out of the first version). A separate edit node (an edit is a generation attempt on this node, D18).

**Originated →** `2026-11-10-video-edit-mode-design.md`.

### D484 — Gemini Omni 1.2 is added beside 1.1 and becomes the default; 1.1 stays selectable until it is retired *(recorded 2026-11-10; refines D235, D261, D483)*

**Decision.** `gemini:gemini-omni-1.2-flash` is a second Omni model in Video Gen, listed before 1.1 under Google. It takes 3–15s (1.1: 3–10s), up to 6 references (Google's stated limit; 1.1 keeps its measured 12), and blocks Generate when a start and end frame are both set and the duration is over 10s. `GEMINI_OMNI_MODEL_ID` now means the current Omni (1.2), so new Video Gen nodes, multishot, video edits (now up to 15s takes) and avatar voice previews use it. Saved nodes on 1.1 keep 1.1. In the multishot table 1.1 is marked `retiring`: still selectable, never picked for a new node, no help template. Omni is priced from Google's output tokens per second (1,931 / 5,792 / 8,688 / 17,376 at 360p / 720p / 1080p / 4k) times $17.50 (1.1) or $12 (1.2) per 1M tokens; from 2026-12-03 a 1.1 generation is priced at 1.2 rates, because Google routes and bills every 1.1 request as 1.2 from that date.

**Why.** User, 10 Nov 2026: integrate 1.2, keep 1.1 as an option, retire it later. 1.2 is ~30% cheaper ($0.07/s at 720p), longer, and Google moves all 1.1 traffic to it on 3 Dec anyway. The old flat 1.1 rates were up to 11% under Google's (360p).

**Rejected.** Replacing 1.1 in place (saved nodes and stamped multishot plans name the 1.1 id). Keeping 1.1 as the default until 3 Dec (it costs more for the same request). Pricing input tokens (prompt, reference images, an edit's source video) in this change; output-only for now, as before.

**Originated →** this entry (aistudio.google.com/docs/pricing, /docs/models/gemini-omni-flash, /docs/omni, checked 2026-11-10).

### D485 — An edit is its own job type and runs on the Omni the operator picks *(recorded 2026-11-10; refines D483, D484)*

**Decision.** A Video Gen edit is recorded as a `generations` row of type `edit`, not `video`. The focus view reads it as its own kind, so while an edit runs Edit stays open, the take stays on screen under an "Editing the video…" veil, the button and the canvas card read "Editing…", and reopening the node lands back in Edit, the same treatment D284 gives a voice change. The Edit panel uses the generate settings' own controls: the model picker, offering Omni 1.2 (default) and Omni 1.1 only, and the Resolution chips inside its card. Each model's own length and reference caps and price apply (1.2: 15 s, 6 references; 1.1: 10 s, 12 references), and the edit record carries the model.

**Why.** User, 10 Nov 2026: with an edit running the view switched back to the generate settings, showed "Generating…" with an empty frame, and the Edit panel said "Wait for the current job to finish"; and once 1.2 was added, an edit should be able to run on either model. The resolution control also looked different from the generate settings'.

**Rejected.** Telling an edit apart by reading `inputs_snapshot` on the generations feed (the feed selects only the columns it shows, CLAUDE.md performance rule 8). A start mark only on the client (lost on a reload or another tab, where the job would read as a new take again).

**Originated →** `2026-11-10-video-edit-mode-design.md`.

### D486 — Video Gen can switch between models that read the same multishot plan, without rewriting the prompt *(recorded 2026-11-10; refines D236, D239, D484)*

**Decision.** A multishot plan is model-specific only through its shot format and reference-token dialect (the writer is chosen from the same pair). Every model sharing both with the plan's stamp reads it unchanged (`multishotModelsSharingPlan`; today Omni 1.1 and 1.2). Video Gen's picker on the multishot lane offers all of them instead of the stamped model alone; the node keeps its own model when it is one of them and is coerced to the stamp only when it is not (focus view and canvas-store's connect). The video-generate route accepts any of them and checks the ladder and prompt limits against the model REQUESTED, so a 14s Omni 1.2 plan on 1.1 is refused with "14s · Gemini Omni 1.1 allows 10s." The Multishot Prompt view reports no mismatch between such models. On a model change between two models of one provider, the params merge keeps free text (the negative prompt) and clamps an out-of-range slider instead of resetting both; across providers the tuned defaults still apply.

**Why.** User, 10 Nov 2026: Omni 1.1 and 1.2 use the same prompt writer, so switching between them on a Video Gen node should not mean regenerating the prompt. Single-shot prompts already carried over (the video-prompt system prompt is per provider); only the multishot lock and the negative-prompt reset got in the way.

**Rejected.** Re-stamping the plan when the node switches (the stamp records which writer produced it, and that does not change). Keeping custom free text across providers (each provider's negative default is tuned to its own artifacts).

**Originated →** this entry.

### D487 — Edit video and Change voice are icon tools on the take, not switches *(recorded 2026-11-10; amends D284, D483)*

**Decision.** The two switches beside the VIDEO heading ("Edit voice", "Edit") are replaced by two small icon buttons at the right of that heading: a sparkle for Edit video and a waveform for Change voice, named on hover, tinted while their panel is open, with a dot while their job runs. Opening one swaps the centre column for its panel under a slim header with a Close back to the generate settings; opening one closes the other. Edit video's button moves into the same pinned footer Generate uses (`GenerateFooter`).

**Why.** User, 10 Nov 2026: two switches were hard to use and read as main actions. Generate is the screen's main job; editing a take is a tool on it. Mockups compared mode tabs, an "Edit" menu, rail items, buttons under the player, then three quiet entry points; the user picked the icon buttons.

**Rejected.** Mode tabs over the centre column (clear, but made edits look as important as Generating). A "⋯" menu (quietest, but hides the feature). Text links under the take (compete with the take's tags). Rail items (mix places with actions).

**Originated →** `2026-11-10-video-edit-mode-design.md`.
### D483 — An asset import keeps its memory bounded, and a crashed one is recorded and continues *(recorded 2026-11-06; refines D302, D306)*

**Decision.** `asset-import` runs on `medium-1x` (2 GB). A video is streamed from its source into storage and never held whole; videos are capped at 1 GB. An image is still read whole, because `sharp` needs every pixel for the preview, but the download stops the moment it passes 25 MB. `sharp` keeps no cache, uses one thread, refuses images over 40 million pixels (the file is kept without a preview) and handles one image at a time. A file that is not kept is named in the job's `result.skipped` (up to 20, with `failed` counting all) and in the result line ("79 new · 1 couldn't be saved"). The import records each Apify run it starts in the job's `result.checkpoint`. The task retries once after a crash, on `medium-2x`, and the retry continues that Apify run instead of starting a new one, then skips the assets already saved. A retry of a job that has already ended does nothing. A scheduled task, `reconcile-background-jobs` (every 15 minutes), marks an `asset-import` or `image-analysis` job failed once its Trigger.dev run has ended without recording it, or after 45 minutes when Trigger.dev no longer has the run. It changes only jobs that are still live. The import logs its memory as it saves assets.

**Why.** User, 5 Nov 2026: an Instagram import was killed with TASK_PROCESS_OOM_KILLED. On the default `small-1x` (0.5 GB) each import downloaded 4 files at a time and held each one whole, and the size limit was checked only after the download. 14 imports on staging had stopped at the "Adding N new assets" step, 11 of them Instagram. A killed run never marked its job failed, so the job stayed "running" until someone opened that client's imports 45 minutes later: the BIBA run crashed after 1.5 minutes and its job was marked failed 90 minutes later, and 6 crashed jobs were still "running" days later. Measured with the storage library: a streamed upload used 25 MB more memory for a 16 MB file and 38 MB for a 512 MB file, and an upload that failed part way left no object in the bucket. The cause of the crashes is inferred, not profiled; the memory log is there to confirm it.

**Rejected.** Only raising the machine (an import could still crash, and crashes would still go unrecorded). Retrying on out-of-memory without the checkpoint (each retry would pay Apify for the same scrape again). One video at a time (bounds memory but still drops videos over the limit). Batching files by total size (cannot fit one file larger than the budget, and has nothing left to manage once videos stream). Google's Storage Transfer Service fetching the files from their URLs (built for bulk background transfers rather than links that expire, and images still have to be fetched for their previews).

**Originated →** conversation in this session; write-up in the "Asset Import Memory Crash" artifact.

### D488 — An edit names its references in plain words, and the operator points at them with @-mentions *(recorded 2026-11-10; refines D483, D485)*

**Decision.** The Edit video prompt box is the mention editor Image Gen uses: typing @ offers the connected images, and a mentioned image is always sent as a reference. The text sent to Omni writes each mention as the image's name and position ("Jackfruit 365 pack (reference image 2)"), lists the references by name in the order attached, and ends with "Keep everything else the same." No `<IMAGE_REF_n>` tags are sent. The instruction is typed into a local draft and saved to the node on blur and on start. Resolution starts at the take's own (or the closest offered) and sits under a closed Advanced section; Edit voice's button joins Edit video's in Generate's pinned footer; the limits line under the prompt is gone.

**Why.** User, 10 Nov 2026: point at references with @-mentions, match the take's resolution by default, keep the panel clean. Google's Omni guide (checked 2026-11-10): reference images are supported for video editing; `<IMAGE_REF_0>` and the other control strings are deprecated and unsupported in future models; simple edit prompts work best with "Keep everything else the same". YUV-447: the caret jumped to the end on Space or Backspace because every keystroke round-tripped through node data.

**Rejected.** Keeping `<IMAGE_REF_n>` (worked on 1.1 in our tests, but Google says future models drop it). Our longer keep-everything sentence (Google warns overly descriptive edit prompts cause unintended changes).

**Originated →** `2026-11-10-video-edit-mode-design.md`.
### D484 — Kling video runs through fal.ai, with Kling's own API kept as a fallback *(recorded 2026-11-10; refines D99, D100, D101, D238, D376)*

**Decision.** Kling 3.0, Kling 3.0 Omni and Kling O1 are sent to fal.ai's queue by default (`src/lib/video-gen/providers/kling-fal.ts`, through `src/lib/fal/client.ts`, key `FAL_KEY`). `KLING_TRANSPORT=native` sends them to Kling's own API as before; that path stays until the Kling subscription is cancelled, and is then removed. Model ids stay `kling:*`. The endpoint is the resolution on fal: 3.0 → `fal-ai/kling-video/v3/{standard|pro|4k}/image-to-video`; 3.0 Omni ("Kling O3" on fal) → `fal-ai/kling-video/o3/{standard|pro|4k}/reference-to-video`, which takes both frames, references and aspect ratio together. The prompt still arrives in Kling's own dialect and is translated at the boundary: `@image_N` → `@ImageN`; a Multishot `shot n, s, text;` ladder → fal's `multi_prompt` list, where every shot carries a short rules line ("No on-screen text." + `shortSoundLine`, at most 127 characters) and the look, and the first shot adds the `Reference roles:` line (dropped if that shot would not fit), the sequence voiceover and `SPEECH_TIMING`; the full sound clause and the Avoid line are not sent in a shot list, and a shot that still exceeds fal's 512 is refused before submission with the shot named; on the Omni endpoints, which have no negative-prompt field, the negative prompt becomes an "Avoid: …" line. O1 on fal is two endpoints, chosen per request: frames → `o1/image-to-video`, references → `o1/reference-to-video`, with a start frame riding as `@Image1` (every handle moves up one); end frame + references is refused by a client rule and in the provider. O1 is therefore 1080p only, silent, 5 or 10 s, priced flat at $0.112/s for every saved resolution. (fal's O1 page lists 3–10 s and the node briefly offered it; fal's live validator answered a 6 s start-frame request with 422 "Duration only support 5 or 10 seconds when no refer image", Kling's own code-1201 rule, so the 5/10 select is back and any other saved value is sent as 5.) The Multishot per-shot 512 check now counts the rules line (at its longest) and the look in every shot, and the voiceover plus timing in shot 1. fal's result carries no duration, so a fal clip settles on the requested length (the ladder's total for Multishot).

**Why.** User, 10 Nov 2026: Kling's API needs a monthly subscription and prepaid packs that expire (August 2026 lost 806 of 1,000 units); fal bills per use at the same per-second list price for 3.0 and 3.0 Omni at every tier, so their credits are unchanged. Decisions taken in the "Kling on fal.ai" and "Kling fal Migration Plan" artifacts: keep O1 and split by request (Q1), Avoid line (Q2), keep both connections for a while (Q4), fal's shot list (Q5) with the lead in every shot (Q6), convert tags at send time (Q7), no paid test runs (Q8), one shared fal key (Q9), cost-dashboard spec updated later (Q10). The voiceover-in-shot-1 rule was proposed and accepted with the plan, since repeating it would have Kling speak the line once per shot. Q6 as first built (the full lead repeated in every shot) failed on the first local run with fal's 422 "Prompt must not exceed 512 characters": no-text (18) + the narrator sound clause (300) + the default Avoid line (207) is 531 before any shot text. The user chose the short-rules layout above (option 2 of three) the same day.

**Rejected.** Retiring O1 for 3.0 Omni, D461-style (the user kept O1). Switching at once and deleting the native path (no fallback while credits remain). Keeping the typed `shot n, s, text;` ladder on fal (undocumented there; a wrong guess yields one long shot with no error). The full lead in every shot (over fal's 512 per shot). The shared text in shot 1 only (shot 1 still overflows, and later shots lose the look and the no-music rule). A shortened Avoid list in shot lists (the user left it out; the negative prompt still applies to single prompts). Rewriting stored `@image_N` handles (saved nodes and every Kling prompt writer would change for nothing). Separate fal keys per environment. O3's image-to-video endpoints for 3.0 Omni (no reference images).

**Unverified, accepted (Q8).** That fal's O3 reference endpoint takes a start frame and `image_urls` together; that embedded (data URI) images from the shape fitter are accepted; whether frames count toward fal's 7-image budget (the 5-reference cap stays); fal's per-shot text limit, since confirmed at 512 by fal's own 422. The first staging generations are the check; `KLING_TRANSPORT=native` is the fallback.

**Originated →** this session; plan in the "Kling fal Migration Plan" artifact.
### D489 — Trigger.dev workers deploy from GitHub Actions on every staging and main push *(recorded 2026-11-11)*

**Decision.** A reusable workflow, `.github/workflows/trigger-deploy.yml`, runs `npm run deploy:trigger -- --project-ref <ref> --env prod`. `deploy-staging.yml` calls it on every push to `staging` (docs-only pushes skipped; a newer push cancels the one in flight). `deploy-prod.yml` calls it on every push to `main` as a `trigger` job, and the Cloud Run `deploy` job `needs:` it. Each target is a GitHub Environment (`staging`, `production`) holding its own secret `TRIGGER_ACCESS_TOKEN` (a Personal Access Token of the account that owns that project) and variable `TRIGGER_PROJECT_REF`. Staging is `proj_oowdgamapcwpnltwkxde` (account creativeos@), production `proj_mlnaizhphqpdqwzctaag` (account developer@). `--project-ref` overrides the project in `trigger.config.ts`, so CI never depends on what that file hardcodes. Task env vars stay in each Trigger dashboard, set by hand before a merge that needs them.

**Why.** User, 11 Nov 2026: Trigger was deployed by hand after each push, so the workers could fall behind the app. The two projects sit in different Trigger accounts (free tier), so one token can't deploy both. Workers deploy before the app so a task id the new app calls already exists, and a failed worker deploy stops the app deploy.

**Rejected.** Keeping the manual step (it drifts). Deploying workers and app in parallel (a race on new task ids). One shared access token (the projects are in different accounts). Relying on the project in `trigger.config.ts` (hardcoded to staging since a962a9b1).

**Originated →** this session; plan `currently-we-are-manually-abundant-sunset.md`.
### D489 — A script's text is typed on the Visualise board; In review it is read-only; a reopened script shows the client's open comments *(recorded 2026-11-11; amends D347, refines D349)*

**Decision.** While a script is in Visualise, its text on the board (title, header facts, purpose, setting and camera, disclaimers, watch-outs, and each shot's beat, action and spoken line) is typed in place, the same way it is at Generate (`PATCH …/scripts/:scriptId/visualise`, one field per write through `writeField`). The write is refused unless the stage is `visualise`, so In review the text is read-only. Adding, removing or splitting shots and the reel's notes stay with the copilot (Reopen). A changed shot marks its panel Out of date through the take's shot key. After a Reopen to Generate, a script the client commented on shows the Visualise board's own Comments column beside the script (the same components and wiring, `useTeamReviewSurface`; 20rem from `xl`, a sheet below it opened by the same Comments button), with Reply, Resolve and the activity as on the board.

**Why.** User, 11 Nov 2026: a small fix at Visualise should not need a Reopen; once the script is with the client it should not change under them; after a Reopen the team needs the client's words beside the copilot.

**Rejected.** Editing In review (D349's "editing stays allowed In review" now covers visual work only: avatars, panels, products and locations). A card above the script (tried first; it pushed the script down and read as part of it). A separate comments design for Generate (tried second; inconsistent with the board, so AGENTS.md now has a UI consistency rule). A tab inside the copilot, and a sheet only.

**Originated →** this session.
### D490 — A storyboard panel's versions open as a focus view with the shared version list *(recorded 2026-11-11; refines D344, D345, D465; follows D180, D383)*

**Decision.** The panel view (a tile's Versions) is a wide two-pane dialog: the frame at full height on the left; on the right the shot (action, spoken line, on-screen text, who is on screen), then the takes in the shared `VersionList` (newest first, v1…vN, no approval marker), then Redraw with "Edit the prompt" beside it. A row click previews the take on the left; `VersionViewingBar` ("The panel still uses v3", Back, Restore) sets it, as on the canvas. Redraw and the prompt act only on the take in use, so they step aside while another is previewed. A spoken line already written with quotes is not quoted again (`spokenLine`).

**Why.** User, 11 Nov 2026: the dialog was messy. It was a narrow column that always scrolled, opened scrolled to the bottom (focus landed on the first take), showed two purple rings (picked and focused), doubled the quotes, split Redraw from the prompt, and had its own "Takes" strip unlike every other version list.

**Rejected.** A side sheet (still narrow, still scrolls). Fixing the old layout in place (left the cramped column and the second version-list design). Click-to-set, as before (the client sees a pick at once; a preview first matches D383).

**Originated →** this session.

### D491 — A referenced person is named and pinned to their picture, never described *(recorded 2026-11-11; extends D441, refines D319)*

**Decision.** The multishot writers (Omni, Kling, Seedance) treat a person reference the way D441 treats a product: the beat names them ("Maya", "the man") and pins them to the picture ("Maya, exactly as in her reference"). It never states their age, build, skin tone, face, hair, glasses, clothing or accessories. It writes what the picture cannot give: action, pose, expression, framing. The one exception is a change the direction or shot text asks for (barefoot, jacket off), which is written, and only that. The reading's `contents` for a person is a few words. Un-referenced people are still described specifically.

**Why.** User, 11 Nov 2026: with an avatar attached, beats still spelled out skin tone and outfit, and the words conflicted with the picture (a different face or a mix of the written and pictured clothes), the same hybrid D441 fixed for products. The D319 CHARACTER rule asked for exactly that list in every beat.

**Rejected.** Keeping a short description for continuity across beats (the picture already gives continuity, and any description is one more thing to conflict). Describing only the wardrobe (the outfit was where most conflicts showed).

**Originated →** this session.

### D492 — Generate, Edit video and Edit voice are tabs under the VIDEO heading *(recorded 2026-11-11; amends D487, D488)*

**Decision.** The two labelled edit tools beside the VIDEO heading become three line tabs under it: Generate, Edit video, Edit voice. The tab picks what the centre column holds; the slim panel headers with Close are gone. Edit tabs show once a finished take exists, are off while an older take plays, and carry a dot while their job runs. The active take shows its version ("v2") on the player. Edit video: the model picker, the reference tiles, then one "Edit this video" card holding the prompt, the resolution chips and the button. Edit voice: the take, the voice, then a Settings card with Speaker boost and Remove background noise and the button; stability, similarity and seed are no longer offered and keep the node's stored values. Both buttons sit inside their card, not pinned to the column.

**Why.** User, 11 Nov 2026, with a mockup: tabs read clearer than tools that swap the column, and each panel should keep only what that edit needs.

**Rejected.** Keeping the icon or labelled tools with a Close header (D487). Resolution in a closed Advanced section and pinned buttons (D488): the mockup puts both in the card.

**Originated →** `2026-11-10-video-edit-mode-design.md`.

### D493 — Edit video and Edit voice open from an "Edit" menu on the take, with a back arrow *(recorded 2026-11-11; amends D492)*

**Decision.** The Generate / Edit video / Edit voice tabs under the VIDEO heading become one "Edit" menu at the right of that heading (pencil, "Edit", chevron; opens on hover or click) with two items, Edit video and Edit voice. The VIDEO header takes the active take's rendered width, so the menu sits on the take's right edge at any column width. Each edit panel opens with a back arrow and its title; the arrow returns the centre column to the generate settings, which stay its default. The menu shows once a finished take exists, is hidden while an older take plays, and carries a dot while an edit or voice change runs. The panels' contents are unchanged from D492.

**Why.** User, 11 Nov 2026, from the UX team's "⋯ Edit menu + Back to video" board: a menu keeps the edits as secondary actions on the take, with Generate as the screen's main job.

**Rejected.** Tabs (D492): they made the edits look as important as Generate.

**Originated →** `2026-11-10-video-edit-mode-design.md`.

### D492 — The @ menu opens where there is room and scrolls inside itself *(recorded 2026-11-11)*

**Decision.** The mention editor's @ menu opens below the caret when there is more room below (or a full menu fits), otherwise above, and its height is capped to that room (at most 320px) so a long list scrolls inside the menu. It never leaves the screen sideways, and arrow keys keep the highlighted item in view. When the caret has no measurable box (start of a line, right after a chip), the menu anchors to the editor instead of not opening.

**Why.** User, 11 Nov 2026: with many references the menu always opened upward with no height limit, ran off the top of the screen, and the first items could only be reached by zooming the browser out; sometimes @ opened nothing at all (the empty caret box).

**Rejected.** Moving the menu onto a Popover primitive (a larger change for a positioning bug; the portal and keyboard handling already work).

**Originated →** this session.

### D493 — A script's Product and Location show their picture in every input preview *(recorded 2026-11-11; refines D450)*

**Decision.** One helper, `canvasPicture` (`src/lib/nodes/canvas-picture.ts`), gives the picture a canvas node shows (upload, generated image, product packshot, location plate), and every node that lists its inputs uses it instead of its own copy. The shared `ConnectedDetailView` shows any input that carries an image, whatever its node type. The Prompt, Motion Prompt and Multishot Prompt views fall back to the canvas picture when the server's preview has no row for the input (`selectedInputPreview`).

**Why.** User, 11 Nov 2026: a background or product from the script read "no preview" in node previews. Four node files each had their own picture lookup covering only files, sketches and generated images, and the detail view only treated a fixed list of types as pictures, so a product with its URL in hand still read "No content yet".

**Rejected.** Adding `product` / `location` to each copy (the next new type would miss them again).

**Originated →** this session.

### D494 — Omni 1.2 takes 24 references alone and 9 images in all with frames, as measured *(recorded 2026-11-11; amends D484, follows D428)*

**Decision.** `GEMINI_OMNI_12_IMAGE_INPUTS` becomes `maxReferenceImages: 24`, `maxImagesWithFrames: 9` (was Google's documented 6, and 1.1's measured 7 with frames). Video edits read the same cap, as before (D483).

**Why.** User, 11 Nov 2026: 1.1 turned out to take more than its documented limit; check 1.2. Probed live against `gemini-omni-1.2-flash` the D428 way (numbered, coloured cards, 360p / 4s, `reference_to_video`, frames read back). References alone: 6, 8, 12, 16 and 24 rendered every card's number and colour; 32 kept the numbers but two cards' colours drifted. With frames: start + 8, start + end + 6 and start + end + 7 held both frames and every card; start + end + 8 misnumbered a card; start + 10 and start + 12 dropped the start frame (it became a card on the table); start + end + 12 turned both frames into cards. One run per case, so the cutoffs are a guide.

**Rejected.** Keeping Google's 6 (well under what renders correctly). 32 (the API accepts it, but colours drift). A separate, lower cap for edits (edits were not probed; they keep reading the generation cap so the two can't drift, and edit references are ticked by hand).

**Originated →** this session; probe script and frames kept outside the repo.

### D495 — One Client review node per canvas; a new cut is a new version *(recorded 2026-11-12; supersedes D309's "a new cut is a new node")*

**Decision.** A canvas has at most one Client review node. Uploading a cut into it adds the next version (v1, v2, …) in `canvas_review_versions`; versions are never removed. Comments belong to a version (`canvas_review_comments.version_id`) and stay there: no Done marks, no client approval for now. The limit is enforced in the add menu, `addNode`, duplicate (like `kb`), the copilot's `add_node` (opens the existing node), the canvas save (a new second node is dropped and the client removes it) and a `before insert` trigger on `nodes`.

**Why.** User, 11–12 Nov 2026: every feedback round meant a new node, upload and link, and the canvas filled with review nodes.

**Rejected.** A unique index on (canvas, type) (older canvases already have several). Combining older nodes into one (the user asked for no combine logic; D499).

**Originated →** `2026-11-12-client-review-versions.md`.

### D496 — Each version has its own link; a link without a suffix means v1 *(recorded 2026-11-12; refines D311)*

**Decision.** A version's link is `/r/<title-slug>-<code>-v<n>` (`parseReviewLink`). The client sees only that version and its comments, with no mention of newer versions, and comments on it. A link with no suffix resolves to v1, so links sent before versions keep working; a migrated v1 (`legacy_link`) is shown to the team with its original link.

**Why.** User, 11 Nov 2026: a client should review exactly the cut they were sent.

**Rejected.** One rolling link that always shows the latest (a client mid-review would see the cut change under them). An old link pointing to the newer version.

**Originated →** `2026-11-12-client-review-versions.md`.

### D497 — Allow download is per version, on by default, enforced on the server *(recorded 2026-11-12; refines D478)*

**Decision.** Each version has `allow_download` (default on, for new uploads and migrated versions alike), set in the upload dialog and by a download toggle in the focus view's header, beside the link's Copy and Open buttons (moved from under the video, 13 Nov 2026). Off: the client page has no Download button and `/api/r/:token/download` answers 404. A page already open keeps its button until it reloads; a click on it is refused.

**Why.** User, 11–12 Nov 2026: the team decides per cut whether the client may download it.

**Rejected.** Off by default (old links would lose their button; the user chose on). Updating open pages live (costs more to build; reload is fine).

**Originated →** `2026-11-12-client-review-versions.md`.

### D498 — The Client review node opens as a focus view, not the side drawer *(recorded 2026-11-12; supersedes D309/D310's feedback drawer)*

**Decision.** Clicking the node (or the header's Client feedback chip) opens a focus view like other nodes: Upload first/new version in the header; the shared `VersionList` on the left; the link row (link, Copy vN link, Open vN as client) above the video in the centre, then "vN · uploaded <date>" and the Allow download switch; the version's comments on the right.

**Why.** User, 11 Nov 2026: versions need room, and the node should open like every other node.

**Rejected.** Keeping the right-side drawer (no room for a version list and comments side by side).

**Originated →** `2026-11-12-client-review-versions.md`.

### D499 — Older canvases keep every review node, each as a single-version node *(recorded 2026-11-12; follows D495)*

**Decision.** Migration 0062 turns each existing review into v1 (its cut, download on, all its comments, `legacy_link`). Every node stays, works like a new review node and can take new versions. A canvas with any review node can't get another: the add menu greys Client review out with a note when there are several.

**Why.** User, 11 Nov 2026: handle existing canvases without deleting nodes, and without combine logic.

**Rejected.** Merging a canvas's review nodes into one (combine logic). Deleting or hiding the extra nodes.

**Originated →** `2026-11-12-client-review-versions.md`.

### D538 — Five permissions on the person, copied onto each client they are on; one owner with everything *(recorded 2026-11-13; refines D43, D166, D188; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- **Permissions.** Generate, Approve, Share, Delete and Invite, stored as `text[]` with a check constraint. Generate covers changing work by hand as well as every AI run that spends credits. Delete is for a whole library item; removing a part of one (node, shot, panel, comment) comes under Generate. Invite lets a person invite to the clients they are on (D544).
- **Being on a client** lets a person see it, read comments and download its files. There is no View or Edit permission (D545).
- **Where set.** The owner sets them on the person at agency level (`org_memberships.permissions`), on the Team page only (D547). Each client assignment (`membership_clients.permissions`) stores the effective copy. A trigger applies each agency-level change (what was added, what was removed) to every one of the person's client rows. A per-client difference is a database edit for now.
- **Owner.** Exactly one per agency (`is_owner`, unique partial index). Everything on every client, including future ones, with no rows to manage. Only the owner manages the team, gives access, changes permissions, removes people, creates and archives clients and sees credits. Cannot be removed or demoted; the super admin transfers ownership, and the previous owner keeps all five permissions on every client. Several owners may be needed later, so ownership is a flag on each membership, checks and lists never assume one owner, and the protection rule is "at least one owner remains"; the one-owner limit is only a unique index, dropped when more are allowed.
- **Day one.** The earliest owner of each agency stays owner. Everyone else gets Generate, Approve, Share and Delete on every existing client. Nobody gets Invite, since only Yuvabe adds people today.
- **No credit limit per person.** The agency pool is the only limit.
- **Canvas cost and client names.** Seeing credits (owner only) means the agency's usage and limit. Every member on a client sees each canvas's cost, per canvas and per node (`/api/canvas/[id]/cost` needs only `view`). Renaming a client needs Generate (`edit`), like the rest of its profile; creating and archiving clients stay the owner's.
- Trigger functions that read across memberships run as `security definer` with `search_path = public`, so the owner guard cannot pass silently under RLS.

**Why.**
- Anupama's summary of the 12 Nov meeting: seeing and editing come with being on a client; the rest configurable; set at agency level; effective permissions stored on each client assignment; revoking at agency level cascades; screens at agency level only; one owner with full access.
- Cyril's page (13 Nov): five permissions without areas, no presets until real teams show which combinations recur, no per-person credit limit. Changing work by hand comes under Generate, as in Anupama's summary.
- Arun, 12 and 13 Nov: downloads open to anyone on the client; existing people keep their access; earliest owner stays when there are two; Invite in this version.
- Arun, 16 Nov: a canvas's cost helps whoever works on it judge a run, so it stays visible to everyone on the client; a client's name is part of the profile that people with Generate keep up to date.
- Storing the copy per client means a per-client editor later needs no migration and no change to the checker.

**Rejected.**
- Presets with a catalogue of 21 areas and 59 `area.level` ticks (the 11 Nov design, built in plans 1 and 2, kept at the local tag `perm-granular-v1`): 20 ticks per person per client, and roles nobody has validated yet.
- View and Edit as permissions (D545).
- Computing per-client permissions from the agency set without storing them (the meeting asked for them stored).
- Five boolean columns (finer keys later would need a migration each).
- Hiding canvas cost from members, or making client rename owner-only (Arun, 16 Nov).

### D539 — A client's Members list decides who is on it; a client out of reach is a 404 *(recorded 2026-11-13; extends D44; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- Each client has a Members page (`/clients/[id]/members`). Adding people inserts `membership_clients` rows in one step, each copying the person's agency-level permissions. Being on the list is the only way a member sees a client; there is no "all clients" flag. The composite foreign key `(client_id, org_id)` stops a person being put on another agency's client.
- `withClient`, `withCanvas`, `withNode` and `withMoodboard` check the client after the agency and return 404 for a client the person is not on, exactly like another agency's. Every route handler and server action names what it does through a required `need` argument, and a coverage test fails on any that doesn't. Lists (clients, review inbox, recent canvases) filter by the person's clients.
- Routes and server actions that had no agency check now have one: `kb/re-analyze`, `nodes/[id]/file/finalize`, `file/from-url`, `file/sign`, `copilot`, `copilot/actions`, `copilot/references`, and several canvas, node and brand actions.
- Downloads only hide buttons, because files sit in public buckets.
- The views over agency data (`review_queue_items`, `org_credit_usage`, `stuck_reservations`) are read only by the server, with the service role, so they are closed to `anon` and `authenticated` and set to `security_invoker` (0063). As plain views they ran with their owner's rights, and the anon key in the browser bundle could read every agency's review queue and credit spend. `org_review_counts` is service role only too; the uncalled `org_review_counts_for_types` is dropped. The legacy `node-files` storage bucket loses its insert and delete policies, which had no role and let the anon key upload and delete: nothing writes there any more except the server's service-role delete of old files, so writes are service role only; public read stays, since old rows still show files by its public URL (0064, separate from 0063 so a storage permission error there can't roll 0063 back).
- Known limitations: RLS policies stay agency-level, so Realtime can carry rows of other clients in the same agency to the browser; every server read and write is client-scoped. Google Drive is one account for the whole platform: the Drive picker token and the Drive file, folder and import routes need only Generate on any client, so anyone with Generate on one client, in any agency, can open every file that account can see.

**Why.**
- Cyril's page: when ten people start on a new client, one list on the client is one action instead of ten setups.
- The lead's hierarchy: a designer works on one client only. The check sits where the client is already resolved, and 404 keeps D44's rule of never confirming a resource the person can't reach.

**Rejected.** Picking clients per person on the person. An "all clients" flag for members. 403 for a client the person is not on. Checks only in the UI. Checks per route without a coverage test. `security_invoker` alone on the views, keeping them readable from the browser (nothing in the browser reads them, and RLS on the tables under them is agency-wide, not client-scoped).

### D540 — An invite is an email with a link stored as issued, single use, valid for 7 days *(recorded 2026-11-13; refines D181; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- An invitation (`org_invitations`) carries the email, the client (D544) and whether it is an owner invite (D543). Its token is 32 random bytes, stored as issued, so Copy link shows the same link any time. The link `/invite/[token]` is emailed through Resend (over `fetch`). It works once and expires after 7 days; Resend issues a new token and the old link stops working; Cancel revokes it.
- One open invite per email across all agencies (one agency per person, D546): within an agency a unique index holds it; an open invite in another agency is refused in the app with "This email already belongs to another agency.", never naming that agency. At most 50 invites per agency per day, counting everyone who invites and every Resend. Resend is refused within a minute of the last send of that invite.
- Without `RESEND_API_KEY` and `EMAIL_FROM` the invite is still created and the link shown to copy. Without `APP_URL` the link is the path alone (`/invite/…`), shown to copy and never emailed.
- The temporary-password path (`addOrgMember`) is removed. Removing a person from the agency deletes their login (a login without a membership could never sign in again); their work stays, attributed to "an unknown maker".

**Why.**
- Arun, 11 Nov: people are invited by email, with a link that can also be copied, sent through Resend.
- Arun, 13 Nov: a new link on every copy is overkill. Storing the token is acceptable because the table is server-only and a link is single use and short-lived.
- Our own token, rather than Supabase's invite email, lets the same link be emailed and copied and carries the client with it.

**Rejected.** Temporary passwords shared by hand. Copy link only. Supabase's built-in mailer (a few emails per hour). Supabase invite links (they can't carry the client or be shown for copying). Storing a sha256 of the token (Copy link would then need a new link each time).

### D541 — The person signs up and waits; the owner gives access, with permissions or without *(recorded 2026-11-13; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- Opening the link: sign-up with the email fixed (name and password). The membership starts Signed up (`access_given_at` null), and the person sees "You're being onboarded. Hang in there." until the owner gives access. A member on no client sees the same screen.
- Statuses: Invited, Signed up ("Needs permissions"), Member, Owner.
- The owner and the inviter are emailed when the person signs up, and the header's Team link counts people waiting.
- The owner gives access on the Team page (D547). Give access works with no permissions picked: the person becomes a Member who can look at their clients, read comments and download, with a read-only canvas. They are emailed that their access is ready; no live update.
- A waiting person can be removed.

**Why.**
- Cyril's page: permissions are set for someone who has actually joined.
- Arun, 13 Nov: an owner can put someone on a client only to look, and they show as Member, answering the question on Cyril's page.

**Rejected.** Setting permissions and clients before sending the invite (the owner sets up someone who may never join). Requiring at least one permission to give access (no way to add someone who only looks). A live update to the waiting screen (an email is enough, and avoids a channel per person).

### D542 — One checker decides, on server and browser; no permission library *(recorded 2026-11-13; refines D300; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- `check(access, action, { orgId, clientId })` is the only function that decides, in a fixed order: super admin, membership, owner, the client row (missing is not found, so an owner-only refusal never confirms a client exists), owner-only actions, then the permission the action needs.
- Actions are the five permissions plus `view` (needs only the client row), `edit` (needs Generate), `manage_team`, `manage_clients` and `view_credits`. Routes name these plain actions, not areas.
- Every step is a Map or Set lookup on access loaded once per request (`get_membership_access`).
- The browser runs the same `check` on the access data from `/api/me`, which the root layout seeds so the first render has the right buttons; it refetches on focus and on any 403. `useCan` and `GatedButton` wrap it. Missing Generate shows AI buttons disabled with the reason; other missing actions hide the control.
- The canvas works out its permissions once for its client; nodes read the result. `useCanvasEditable()` returns `can("edit")`.
- Rules that depend on the resource itself ("only what they created") can be added later behind `check` and `useCan`, without touching routes or screens.

**Why.**
- Anupama's summary: one central server-side checker taking the user, the action, and the organisation and client, returning allow or deny.
- With five permissions, no areas and Map lookups for speed, a library would build and ship rules that never decide anything. A `$in` list of clients scans every client on each check, which the performance rules forbid for anything a canvas runs per node.
- Keeping `view` and `edit` as actions lets each route still say what it does, while the permissions stay five.

**Rejected.**
- CASL (`@casl/ability`, `@casl/react`), first chosen on 11 Nov and removed: a dependency and its advisories for a layer that decides nothing.
- Casbin, Cerbos, OpenFGA, SpiceDB, Permit.io, Oso (configuration overhead, a network call per check, or deprecated).
- Permissions in Supabase JWT claims (stale until refresh, and they bloat every token).
- Area keys (`scripts.approve`) on routes, reduced to the permissions in the checker. It would have made area-level access later a data change, but Arun chose plain actions on 12 Nov for simpler names; going granular later means revisiting each route.
- Renaming every `edit` route to `generate` (the route would no longer say what it does).

### D543 — Yuvabe manages any agency's people from Admin; only Yuvabe invites an owner *(recorded 2026-11-13; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- **Add an agency.** One popup takes the agency's name, the owner's email and the monthly credit limit, creates the agency and sends the owner invite (`create_agency_with_owner_invite`). The limit is the agency page's Unlimited / Set limit choice, Unlimited by default; a set limit is saved right after the agency is created, with the same helper and parsing as the agency page's editor, and the create's one `admin_action` entry records it. The agencies list marks agencies with no owner: with Resend while an owner invite is open, otherwise with Invite an owner.
- **Agency page.** Overview, People and Clients tabs, beside the existing Generations and Support activity; the open tab is kept in the URL (`?tab=`), so a link can open one. People renders the owner's Team page component with statuses (Invited, Signed up, Member, Owner), the owner's powers, and Make owner (`transfer_agency_owner`). Make owner exists only here: the owner, or the super admin viewing as the agency, can't move ownership. Clients opens each client's Members component with the owner's powers. View-as stays as it is (read-only, or elevated and audit-logged). Changes made from Admin go to the same audit log (`admin_action`).
- **Owner invites.** An invitation carries `as_owner`. Only the super admin sends one, and only while the agency has no owner and no open owner invite. Accepting makes the person owner with access given at once. A new agency has no owner until then, so the owner-protection rule applies only once an owner exists.

**Why.**
- Arun, 13 Nov: the super admin must be able to set permissions; chose People and Clients inside Admin over working through elevated view-as.
- Cyril's page draws the one-popup agency setup. Arun, 16 Nov: the credit limit is chosen in that popup, as the earlier New agency dialog did, so a new agency isn't left unlimited by accident.
- Elevated view-as already audit-logs its changes; logging Admin changes to the same place keeps that accountability.
- Without an owner invite a new agency could never get its first owner through the invite flow.

**Rejected.** Managing people only through elevated view-as (fewer screens, less convenient when setting agencies up). Owners inviting other owners (one owner per agency, D538). Temporary passwords for a new agency's owner (D540). Setting the limit only afterwards on the agency page. Adding the limit to `create_agency_with_owner_invite` (its signature stays as 0062 has it).

### D544 — Invites are sent from inside a client, by the owner or anyone with Invite on it; joining puts the person on that client *(recorded 2026-11-13; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- **Where.** A member is invited from a client's Members page, reached from a Members button beside Brand Workspace, never from the Team page. The invitation carries the client. The only invite without a client is the super admin's owner invite.
- **Who.** The owner, and anyone with Invite on that client. The Members page and its button are shown only to them; for anyone else the page is not found.
- **Invite popup.** Step 1 lists people in the agency not on this client (Members and Signed up), with a search and checkboxes ("Add n people"), in one insert. "Invite someone new" opens step 2 with the email.
- **What an Invite holder can't do.** Set or change permissions (the person they invite waits as Signed up until the owner gives access), remove people, or resend and cancel invites. Those stay with the owner.
- **Joining.** Accepting creates the membership (Signed up) and the client row with no permissions. Giving access on the Team page sets the permissions and the cascade fills that row, so the person can start at once.
- **One open invite per person.** A second invite from another client is refused; once the person has joined, they're added to other clients from the list. An open invite in another agency refuses it too (D540).
- **Refusals** in plain words: invalid email, already in the agency, already invited, an email with a login in another agency.

**Why.**
- 13 Nov flow review (Cyril presenting, Anupama and Arun): owners invite from inside a client; permissions are managed centrally; setting them should put the person on the client without a separate step.
- Cyril's page (13 Nov) adds Invite so an owner can hand inviting to someone else. Arun, 13 Nov: an Invite holder can add people already in the agency and invite new emails, but permissions stay with the owner.
- Inserting the client row at accept, with no permissions, lets the existing cascade fill it on Give access; nothing new decides access.

**Rejected.**
- Invites from the Team page: the owner then had to add the person to a client in a second step.
- Invite holders limited to people already in the agency (inviting new emails is the common case).
- Invite holders removing people too (taking someone off a client is the owner's call).
- Several open invites for one person.

### D545 — Seeing a client comes from being on it; changing work by hand comes under Generate *(recorded 2026-11-13; refines D166; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.** There is no View or Edit permission. A person on a client sees it, reads comments and downloads files. Creating and changing work by hand needs Generate, the same as AI runs. A person with no permissions on a client looks only: the canvas is read-only (the view-only canvas built in plan 2), and controls for changing work are hidden.

**Why.** Cyril's page (13 Nov) removes View and Edit, following Anupama's summary of the 12 Nov meeting, and asks whether someone can be on a client only to look; Arun, 13 Nov: yes, as a Member (D541).

**Rejected.** View and Edit as permissions (six in all), which would let an owner allow editing without spending credits: Cyril's later revision of the same page removes them, and being on the Members list already decides who sees a client.

### D546 — One agency per person in this version; every grant is keyed by person and agency *(recorded 2026-11-13; refines D80, D181)*

**Decision.**
- A login belongs to one agency. `org_memberships_one_org_per_user` stays. An email with a login in another agency can't be invited ("This email already belongs to another agency.").
- Every grant and client row is keyed by `(user_id, org_id)`. Only `resolveCallerContext` turns a user into a membership. `get_membership_access` returns a set, and the RLS policies that used `org_id = (select … limit 1)` use `org_id in (select auth_org_ids())`.
- Allowing several agencies later is: drop the index, add a switcher in the profile menu read by `resolveCallerContext`, and let an existing login join from the invite link.

**Why.** Cyril's page calls an existing login from another agency "not a valid scenario"; Arun, 13 Nov: not in v1. With two memberships, `limit 1` would pick an arbitrary agency, so fixing it now costs one function and removes a silent cross-agency bug later.

**Rejected.** Building agency switching now (a `cos_org` cookie, a switcher and a "This is in {Agency}" page), designed on 12 Nov and dropped on 13 Nov.

### D547 — Permissions are set only on the Team page; a client's Members list invites, adds and removes *(recorded 2026-11-13; originated → `2026-11-12-agency-permissions-design.md`)*

**Decision.**
- **Team page** (owner only) is the only place permissions are set. One list of people and open invites (Signed up first, then Invited, then Members with the owner first), with search, a client filter and All / Waiting / Invited / Members tabs. Each row shows the person's status, permissions ("Can look" when none, "Everything" for the owner) and client logos, with at most one button (Set permissions for someone Signed up) and the rest in a ⋯ menu (Edit permissions, Remove from agency; Copy invite link, Resend, Cancel invite).
- **Person panel** on the Team page (a row, Set or Edit permissions, or `/team?person=<id>`): the permission editor (the five permissions as toggles with a one-line hint each, one click to turn one on or off) with Give access for someone Signed up and Save and Cancel for a member, and the person's clients, where they can be removed from a client or added to another one (the same add and remove as a client's Members list). Permissions stay the person's, set here only.
- **Client Members list**: the same rows without the Clients column, so it shows each person's permissions read-only. Statuses Invited, Signed up ("Needs permissions", with a Set permissions link to the Team page's person panel for the owner), Member, Owner. Remove from client takes someone off that client only. An Invite holder sees names and statuses, no permissions and no actions.
- Emails: "{Name} signed up to {Agency}" to the owner and the inviter, and "Your access to {Agency} is ready" to the person.

**Why.** Cyril's page draws the Members button, statuses and the invite popup. Arun, 13 Nov: permissions are edited only agency-wide on Team; per client, people are only invited, added and removed. Arun, 16 Nov: the people screens showed clients as a line of text, no faces or logos, three separate boxes and no permissions on Members; one list with avatars, status badges, client logos and a person panel answers that, and the panel is where an owner sees and changes which clients someone is on without going client by client.

**Rejected.** Editing permissions by opening a person on a client's Members list (Cyril's page): permissions are per person, so one place avoids the impression they differ per client.

### D548 — How the permission checker is built *(recorded 2026-11-14; refines D538, D542, D545; originated → `2026-11-13-permissions-core.md`)*

**Decision.**
- `check(access, action, { orgId, clientId })` takes `clientId: null` for "on at least one client the person is on": routes and nav items not rooted at one client use it. Each agency's access carries `anyClient`, built once per request, so it is one Set lookup.
- `view` and `edit` are actions worked out by one helper, `permissionFor` (`view` needs only the client row, `edit` needs Generate), shared by `check` and anything else that needs it.
- Every page denial is the 404 page, another agency's client included; `/eval` keeps answering its own "Canvas not found".
- A person waiting for access is sent to `/onboarding` from every page, not only the home page: the root layout does it on a full page load (the proxy passes the path in a header it always overwrites), and a client guard does it on soft navigations after confirming on a fresh `/api/me` read. Onboarding, invites, sign-in, account, public review pages and APIs stay open.
- A new `membership_clients` row always starts as a copy of the person's agency set, set by the same `before insert` trigger that refuses owner rows.
- The 0062 backfill runs only while no membership has access given, so a re-run never hands people who are waiting Generate, Approve, Share and Delete.
- `org_role` is kept in step by every writer (`owner` for the owner, `designer` for a member who joins; `transfer_agency_owner` sets the new owner to `owner` and the previous one to `senior`) until it is dropped, so 0012's last-owner trigger never disagrees with `is_owner`.
- Review counts are of the clients where the person holds Approve; the inbox lists the clients they are on, with pending work only for someone holding Approve.
- Downloads have no gate of their own.

**Why.** Spec §4.2–§4.4 and §10 (performance), and keeping each step of the switch a commit that compiles and can be reviewed on its own. The home page alone missed a waiting person who opened any other URL (they got a 404 or an empty page).

**Rejected.** Scanning the client rows for "anywhere" on each check (performance rule 2). Redirecting a foreign client's page home (it differed from every other denial).

### D549 — People, invites and Admin share one API and one set of screens *(recorded 2026-11-14; refines D540, D543, D544, D547; originated → `2026-11-13-permissions-people-and-invites.md`)*

**Decision.**
- Every people change goes through `/api/orgs/[orgId]/…` behind `withTeam`, under the impersonation write gate: inviting to a client and adding people already in the agency to it need `invite` on that client; everything else needs `manage_team` (owner only). A super admin working from Admin passes for any agency, skips that gate (D85) and is logged as `admin_action`. While viewing as the same agency, the agency path applies. Make owner answers only a super admin working from Admin.
- The rules (refusals, the daily limit, emails) live once in `src/lib/people/ops.ts`. The Team page (`TeamPeople`) renders for the owner, a client's Members list (`ClientMembers`) and invite popup for the owner and Invite holders on that client (owner-only actions behind `canManage`), and both in Admin's People and Clients tabs.
- One people read per agency (`list_agency_people` plus open invites) feeds the Team page, every Members list and the invite popup; each screen makes one read and filters it. The owner gets all of it. An Invite holder gets a trimmed view for the clients where they hold Invite (`peopleReadFor`): no agency permission sets, client ids and invited-to clients limited to those clients, only invites to those clients, and no invite links. They see the link of an invite they just sent, in the popup's result.
- The 50-a-day limit counts sends, not invitations: a counter on the agency row (`invite_window_start`, `invite_window_count`, 0063). `take_invite_send` takes one send in a single update, starting a new 24-hour window when the last began more than a day ago, and answers false at the limit; the app calls it right before a new member invite, Admin's Invite an owner and every Resend (Add an agency doesn't: the agency is new). The window is fixed, not rolling. Resend is refused within a minute of the last send of that invite (`RESEND_GAP_MS`), checked in the same update that replaces the token, so two quick resends can't both go through.
- One open invite per email across agencies is checked in the app (`hasOpenInviteElsewhere`) on invite, Invite an owner and Add an agency; the refusal never names the other agency. A login that is in no agency gets its own refusal, since only Yuvabe can move it.
- Invite links are built in one place (`inviteLink`). Without `APP_URL` the link is the path alone: it is shown to copy and not emailed, and the invite still succeeds. Other emails' buttons need `APP_URL`; without it the email is skipped and the action still succeeds.
- Email goes through Resend's HTTP API with `fetch`; without `RESEND_API_KEY` and `EMAIL_FROM` nothing is sent and the link is shown to copy.

**Why.** D547 (one place for permissions), AGENTS.md "share the wiring too", and D85's line between administering the platform and acting as an agency. The trimmed read keeps an Invite holder from learning other clients' names, members or invitees. Without the cooldown and the count, Resend could mail one address on a loop. Without the cross-agency check, two agencies could both invite one new email and the second sign-up would fail.

**Rejected.** Separate admin routes mirroring the owner's (two copies of every rule). Giving Invite holders the owner's full read with only links withheld. A database index for the cross-agency check (the per-agency unique index stays; the table is small). Counting invitation rows by their sent time (an invite resent every minute counted once). A table logging every send (a counter answers "how many sends today" with one row and one atomic update; a log is only worth it for per-send history, which the audit log already keeps for Admin). Counting, then inserting (two sends at 49 could both pass). A rolling 24 hours (needs every send's time; a fixed window is enough to stop abuse).

### D550 — The browser's direct reads follow the client list *(recorded 2026-11-18; refines D539, D548; originated → migration 0065)*

**Decision.**
- Every `org isolation` read policy also needs the row's client to be one the reader may see: `auth_client_ids()` returns every client of an agency they own, and the clients they are on once the owner has given access (`access_given_at` set). It covers `canvases`, `client_kb_jobs`, `generations`, `node_versions`, `node_version_decisions`, `node_version_annotations` and `moodboard_items`. Rows without a client id reach it through definer lookups (`node_client_id`, `version_client_id`, `decision_client_id`, `moodboard_client_id`, `generation_client_id`), each a primary-key read.
- `credit_transactions` is readable by the agency's owner only, matching `view_credits`.
- The agency check stays first in each policy, so another agency's rows are turned away by the indexed `org_id` before any lookup.
- An owner-only Team action on a named client (`withTeam` with `manage_team`) now passes that client to `check`, so someone not on it gets 404 before the owner-only 403 (D548 step 4).

**Why.** The permission tests of 17 November read QA Beta's canvases and brand kit jobs as members on QA Alpha only, and as someone still waiting for access, using their own sign-in on the public API. Routes and pages already limited them (D539); the database didn't. The browser still needs these tables for Realtime, so the policies are scoped rather than removed.

**Rejected.** Dropping the policies and serving Realtime through the server (a rewrite of every live screen). A `client_id` column on every table (a migration and backfill per table for what a lookup answers). Checking the person's permissions in the policies (reading is never permission-gated: being on a client is enough, D545).

### D500 — The Client feedback chip lists versions; a row opens that version *(recorded 2026-11-13; refines D310, D495)*

**Decision.** The header's Client feedback chip always opens a list. It shows each version newest first, with its name and its own comment count. Older canvases with several review nodes (D499) group the versions under each node's name. A row opens the review's focus view on that version. The chip's one canvas query returns the per-version counts: comments are embedded under each version.

**Why.** User, 13 Nov 2026: client feedback should be listed by version, since comments stay on their version (D495).

**Rejected.** Opening the newest version straight from the chip when there is only one node, as before. A request per node or per version.

**Originated →** `2026-11-12-client-review-versions.md`.

### D501 — Uploading a version skips the dialog; the node's right-click menu uploads and copies the link *(recorded 2026-11-16; refines D497, D498)*

**Decision.** "Upload new version" opens the file picker straight away and the chosen cut uploads at once. A new version allows download; the focus view's header turns it off with a labelled **Allow download** switch. The header no longer has "Open as client"; it keeps Copy link. Right-clicking a Client review node offers **Upload new version** and **Copy vN link** (the newest version). While a cut uploads, the Upload button and the node card read "Uploading…"; once it is saved, the node's focus view opens on the new version (from the menu too, so the canvas stays put during the upload). One upload hook per node (`useClientReviewUpload`) feeds both the menu and the focus view's button.

**Why.** User, 16 Nov 2026: no popover between clicking Upload and the file picker; a toggle for Allow download; drop Open as client; upload and copy-link from the canvas.

**Rejected.** Keeping the upload dialog for its per-upload download switch (the switch on the version does the same job after the upload). The icon-only download toggle with a slash. Separate upload state for the menu and the focus view.

**Originated →** `2026-11-12-client-review-versions.md`.

### D502 — A new version starts with download off; uploading stays on the canvas with a skeleton *(recorded 2026-11-16; refines D497, D501)*

**Decision.** A newly uploaded version has **Allow download off**; the focus view's switch turns it on (the finalize route also defaults to off when the body omits it). Uploading from the node card or its right-click menu no longer opens the focus view: the card's media area shows a skeleton (at the current cut's shape, or 16:9 for the first) and the footer reads "Uploading…" until the version is saved. A focus view that is already open, or the next one opened, shows the new version.

**Why.** User, 16 Nov 2026: don't open the focus view after an upload; download off by default; show a loading skeleton in the node while uploading.

**Rejected.** Keeping download on by default (D497): a cut should not be downloadable until someone chooses that.

**Originated →** `2026-11-12-client-review-versions.md`.

### D503 — Scripts and Avatars wait for the Brand KB, like canvases *(recorded 2026-11-18)*

**Decision.** A client's Scripts and Avatars open only once its Brand KB is ready (`kb_status = 'ready'`), the same rule the client's canvas page already had. One helper, `src/lib/clients/kb-gate.ts`, decides it for every entry point: the Scripts and Avatars pages (library, script, new avatar, avatar) redirect to `/clients/<slug>/kb?kb=required`, and the KB page then shows an info toast, "Set up the Brand KB first.", and drops the flag from the URL; `POST /api/clients/:id/scripts` and `POST /api/clients/:id/avatars` refuse with 409. The home tile keeps its Scripts and Avatars buttons unchanged. The client's own page still redirects to the KB with no toast, since opening a new client's KB is the expected first step. Brand KB, Brand assets and Market stay open, since they are part of setting a client up.

**Why.** User, 18 Nov 2026: a new client's tile sent its main link to KB setup, but its Scripts and Avatars buttons skipped it and let scripts and avatars be made with no brand behind them. The gate lived only on the canvases page, so each newer surface had to remember it and these two did not.

**Rejected.** Swapping the tile's Scripts and Avatars buttons for one **Set up Brand KB** button (tried, and turned down by the user on 18 Nov 2026: the tile should look the same for every client). Hiding the buttons alone (a typed or bookmarked URL, and the create routes, would still get through). Letting the script copilot run without a KB (it can, with `hasKb: false`, but a script written with no brand context is what the KB step exists to prevent).

**Originated →** this log.

### D504 — The timeline loses its ⋯ clip button, All clips and Quiet stretches; Fit toggles back *(recorded 2026-11-20; refines D405, D410, the task-menu design)*

**Decision.** A clip's menu opens on right-click only: the ⋯ button the selected clip showed on the Video lane is gone. The timeline header no longer has an **All clips** menu; work on every clip starts from the Inspector's task list with no clip selected. The Inspector no longer lists a selected clip's **Quiet stretches** (they stay shaded on the Audio lane, with their right-click menu). **Fit** is a toggle: the first press fits the reel to the screen, a second press (while the view is still the one Fit made) goes back to the zoom and scroll from before; any other zoom ends the fitted state. The header button shows the pressed state, and the ruler and View menus read "Back to the previous zoom" while fitted.

**Why.** User, 20 Nov 2026: the ⋯ button and right-click did the same job; All clips repeated the Inspector; the quiet stretches section wasn't wanted; pressing Fit again did nothing.

**Rejected.** Keeping the ⋯ button as a discoverability aid (right-click is the editor's pattern for every lane). A separate "Restore zoom" button.

**Originated →** this log.

### D505 — Each caption keeps its own style and position *(recorded 2026-11-20; refines D396, D398)*

**Decision.** A caption styled or moved on its own carries `look`: its whole style (font, size, colour, word by word, active colour, upcoming, outline, box, box colour, caps) **and** its position (x, y). From then on the reel's `captionStyle` never reaches it; the reel's style is only the default for captions that have no `look` (new ones, and ones never touched). What a caption shows with is `captionLook(doc, caption)`. `applyCaptionLook` copies the caption's current style, applies the patch and stores all of it; `resetCaptionLook` puts the caption back on the default. Selecting a caption anywhere (its line in a clip's Captions task, the preview, the Captions lane, the default Text tab) opens its clip's Captions task in the Inspector with that line picked, and the same style controls as the default's (`EditorCaptionsStyle` / `EditorCaptionPresets` with a `captionId`) open right under the line, with **Use default style** to reset. On the preview, dragging the selected caption moves it alone and a corner drag resizes it alone. The default Style panel shows only for the Captions task with nothing selected. The stage, the Captions lane, the Premiere titles and the MP4's ASS (one style per distinct look, each line positioned on its own) render each caption's own style; the export lists and font-checks every font used. Redoing a clip's auto captions replaces its unedited lines, their own style included.

**Why.** User, 20 Nov 2026: editing or moving one caption changed every caption; each must be kept separately. Two earlier cuts the same day fell short: a caption that kept only the keys changed on it still followed the default for the rest, moving stayed reel-wide, and selecting a caption on the preview opened the reel-wide panel.

**Rejected.** Storing only the keys that differ from the default (the caption kept changing with it). Keeping position reel-wide (D396's drag moved every caption, which the user did not want).

**Originated →** this log.

### D506 — One frame around every client screen: stage tabs and a foldable copilot guide *(recorded 2026-11-12)*

**Decision.** A server layout at `src/app/clients/[id]/layout.tsx` wraps every client screen. It reads the client once and draws five tabs across the top (Brand KB, Market research, Scripts, Avatars, Brand assets); the three stage tabs show approved, in progress or locked. On the Brand KB, Market research and Scripts pages a copilot panel sits on the left and folds to a rail (remembered per client in the browser). In this first piece the panel is a fixed guide worked out from the client's status: what is done, what is waiting for the person, the next approval. It has no chat. The canvas editor and a script's own page (which keeps its script copilot) get no panel; the canvas editor gets no tabs either. The pages themselves are unchanged.

**Why.** User, 11 to 12 Nov 2026: the pipeline's pieces all exist but nothing connects them; a panel on the left should take a person through it as a layer over the existing screens, foldable so it never blocks stepping in by hand. One layout is the single place that knows where a client is, so no page repeats it.

**Rejected.** A tab bar repeated in each page (five copies to keep in step). A panel owned by each page (no shared state, no shared fold). Chat in the panel now: there is no stage agent to answer yet, and an input that does nothing misleads.

**Originated →** `2026-11-12-copilot-journey-design.md`.

### D507 — Stages are gated by a person's approval: brand KB, then market research, then scripts *(recorded 2026-11-12; refines Market Signals V1)*

**Decision.** `clients.market_status` (`pending` or `approved`, migration 0063). Market research opens when the brand KB is ready. A person approves market research with a button on its page; that opens new scripts. Until then a script's copilot refuses to write a new script, and still takes a pasted script. A script already written is never blocked. Every client that existed before the migration is approved, and only an explicit `pending` gates anything, so a database the migration has not reached locks nothing. The copilot never approves.

**Why.** User, 12 Nov 2026: stages gated by approval; a person always approves for now; existing clients are assumed approved; pasting a script skips the gates.

**Rejected.** Marking existing brand KBs ready to satisfy the gate (it would claim a review nobody did). Blocking the New script button outright (pasting happens inside the script copilot, so the paste would be blocked too). Market Signals V1's "no AI anywhere" is untouched by this piece; the research agent is a later piece and will need its own decision.

**Originated →** `2026-11-12-copilot-journey-design.md`.

### D508 — One saved onboarding thread per client, in its own table; a script's thread stays where it is *(recorded 2026-11-16; follows D506)*

**Decision.** `client_copilot_messages` (migration 0064) holds a client's onboarding thread: the conversation that covers the brand KB, market research and the lead-in to the first script. A script's own conversation stays in `client_script_messages`. Both stores return messages in one shape (`src/lib/journey/thread/schema.ts`: words, an optional card, reply choices, attachments), so the panel, the cards and the composer do not care which store a message came from. The thread has one read for every stage page (`GET /api/clients/:id/copilot/thread`, one query key); a turn is sent to the stage's own agent. The opening line is shown without being stored and is kept on the first message a person sends; a partial unique index lets only one opening in when two turns race.

**Why.** User, 13 and 15 Nov 2026: anything missing is asked for in the chat and the thread is saved; the onboarding thread carries only the lead-in to the first script, and every script, the first included, is drafted in its own thread. A script's messages cannot exist before a script does, and the onboarding thread starts before any script.

**Rejected.** Reusing `client_script_messages` (it requires a script). Moving every script's conversation into the new table (it would move live data for no change a person can see). A read and a cache key per stage (the same messages cached twice).

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §3, `2026-11-15-copilot-journey-map.md` §5.

### D509 — Stage agents share one small tool-calling loop; each stage decides where it runs and how a turn ends *(recorded 2026-11-16; refines D336)*

**Decision.** `src/lib/journey/agent.ts` is the loop: ask the model, run the tools it asks for, report back, repeat until it answers, at most four rounds, after which the tools are taken away. The model is passed in and the loop imports no SDK; the OpenAI adapter sits beside it and a second provider is a second adapter. The model only says what it wants: the loop acts, and each tool's own code decides whether the action is allowed, so the rules that must hold (no second build, no build without a source) live in the tools and not in the prompt. The brand KB agent runs inside the request, because its tools are quick writes and the long work (the build) stays in Trigger.dev and writes into the thread from its webhook. A stage whose agent does long or paid work, market research, runs the same loop in a background task. A turn ends in plain words, or in a strict structure when the caller asks for one, which is how a script step will use the loop while the code keeps deciding the order of steps.

**Why.** User, 13 Nov 2026: one agent per stage with tool calling. User, 15 Nov 2026: in scripting the path is decided by code, with an optional tool call when research or anything else needs to be brought in. Rule 12: long or paid work never runs inside the browser's request.

**Rejected.** Trigger.dev `chat.agent` for the brand KB (no long-running model work to host). One fixed place for every agent to run. A free tool-calling agent for scripts (it would mean re-tuning script quality from scratch). Rules stated only in the prompt.

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.1 and §6, `2026-11-15-copilot-journey-map.md` §5 and §6.

### D510 — The brand KB review keeps its draft and "Save changes"; a save writes only the fields that changed, and says so in the copilot thread *(recorded 2026-11-16; refines D318)*

**Decision.** The review screen still buffers approvals, edits and rejections in a draft until "Save changes", and gains "Discard changes" beside it while the draft has unsaved changes. A save no longer writes the whole KB: it sends one patch per changed field (`changedFields`), and `patch_kb_fields` (migration 0065) merges each patch into its own stored field in one statement. The copilot writes its answers the same way. So a save can never write an older draft over a field the copilot or a teammate filled in the meantime. When the stored KB changes under an open screen, the screen takes the stored copy into both its copies and keeps the person's unsaved fields (`adoptServerKb`). After a save the route writes one line into the copilot thread ("Manual edits saved: 3 fields.") and the panel re-reads at once, which is how the copilot learns of it. `saveKBOutputAction` is removed.

**Why.** User, 16 Nov 2026: keep the button, add a discard, and when a save is made tell the agent so it refreshes its understanding. The copilot reads the stored KB, so with a whole-KB save its answers would have been overwritten by any later save from a screen opened before them.

**Rejected.** Saving each review the moment it is made, with no button (proposed; the user chose to keep the button). Keeping the whole-KB save. A cached copy of the KB in the browser's query cache (the KB still reaches the page from the server component).

**Accepted with it.** The copilot and the panel only know a review once it is saved: the panel may wait on a field already approved in the draft, and the gate card appears after the save that settles the last field. If the copilot fills a field the person has also changed in the draft, the person's value wins at the next save.

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.3; plan `2026-11-16-copilot-journey-kb-chat-part-2.md` Task 9.

### D511 — In a review walk, code chooses and words each question and decides when the walk stops; the model only reads the answer *(recorded 2026-11-16; refines D509)*

**Decision.** After a build the copilot asks about the fields it could not settle: still unreviewed, and inferred or empty. Which field comes next (`QUESTION_PRIORITY`, then screen order), the question's words (a template that only repeats what the KB holds), its reply choices ("Yes, that's right", "There is none", "Skip this one") and when to stop (after five, then only on "Keep asking") are all decided in `src/lib/journey/kb-copilot/walk.ts`. The walk keeps no state of its own: what has been asked and what is still waiting are read back from the question cards in the thread, and a new build starts it again. The model's part is to read the person's answer and call `answer_field`, `confirm_field`, `skip_question`, `keep_asking` or `stop_asking`. A tool never writes a field that is already reviewed; that refusal is in the tool's code. An answer is saved as edited, stated and high confidence; an agreement is saved as approved. The build's webhook writes the first question itself, with no model call.

**Why.** User, 15 Nov 2026: the path is decided by code, with tool calls where they are needed. Spec §6: the copilot never proposes a value without a source, so it offers none of its own as a reply choice. A templated question can be tested word for word.

**Rejected.** Letting the model choose and phrase the questions (it drifts, and it invents likely answers). A separate table or column for walk state. Asking about every unreviewed field (the stated ones are a straight review on the page).

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.3 and §6.

### D512 — "Waiting for you" and the gate card are worked out on every thread read, never stored; approving is one function that records who approved *(recorded 2026-11-16; follows D508)*

**Decision.** `ThreadState` carries `waiting`: a reply the copilot is waiting for, a task on the page with links (how many fields are left, per tab), or a gate (the next approval, what it opens, why the copilot cannot do it). It is computed on each read from the thread and from the list of unreviewed field paths (`kb_unreviewed_fields`, migration 0065: paths only, the KB is never downloaded by the polled read). If that read fails the whole thread read fails, because an unknown count must never look like nothing left, which is the gate. The gate names its approval (`approve-kb`) and only the stage's own component can carry it out; the thread components stay stage-neutral. Approving is `approveKB`, reached by the page header's button and by the gate card alike; it checks the same list, approves once, and writes "<name> approved the brand KB." into the thread with the approver's id. The name is kept as it was that day.

**Why.** A stored marker goes stale the moment a field is reviewed by hand. Rule 8 (ask for what you need) and rule 13 (a failure is never "empty"). Spec §2.3: any teammate may approve, and who approved is recorded.

**Rejected.** Storing the gate card as a message. Downloading the KB on the polled read to count. Resolving the approver's name on every read (two more queries on a polled read; an approval is an event, so its name does not need to follow a later rename).

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.3 and §3; `2026-11-15-copilot-journey-map.md` §2.

### D513 — After a plain save the copilot's reply is worded by code, and the form takes the saved value from the turn's answer *(recorded 2026-11-17; refines D509 and D511)*

**Decision.** A tool of the shared agent loop can be marked `ends`. When every call in a round is such a tool and each ran without error, the loop returns there and the model is not asked a second time. In the brand KB chat the two source saves (`save_website`, `save_socials`) are marked so. The reply is then the tool's own sentence followed by what comes next while sources are being collected (`nextStep`, the same lines the opening ends with), with the usual code-chosen reply choices. A failed call, a round that also holds any other tool, and a turn that owes a structured answer still go back to the model. Separately, the turn's answer carries `saved` (the website or handles as stored, in the form's own shape) and the form beside the chat shows them at once; the page is still re-read after.

**Why.** Measured on 2026-11-17: one "save the website" turn made two model calls of about 2 s each, and the second only said "saved". The model used no reasoning and wrote about 25 tokens per call, so a faster model would not have helped. The form waited for the whole turn and then a page re-read before it showed a value that was already stored. Decided by Cyril on 2026-11-17 ("do 1, 2").

**Rejected.** A faster model (nothing for it to save). Ending the turn on review answers and on a started build as well: the same switch would work, but it was not asked for and is left for a decision. Skipping the page re-read after a plain save: a later re-read would then bring the value in late and could replace text typed into that field meanwhile.

**Costs.** If a person gives a source and asks a question in the same message, the question is not answered in that turn. If the model saves the source and starts the build in two separate rounds instead of one, the build does not start and the reply asks "Shall I start the build?" with the button; the prompt now asks for both calls in the same response.

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.1; measurements in this session.

### D514 — Every copilot surface shows its work as it happens *(recorded 2026-11-17; decided by Cyril)*

**Decision.** Anything a copilot does that a person waits on is shown as it happens, not when it is finished: its words appear as they are written, each thing it does shows on the page at the moment it is done, and a line always says what it is doing now. This holds for every copilot surface (brand KB, market research, scripts, and the stages still to come). A new copilot surface is built this way from the start; the brand KB chat is converted first; an existing surface that does not yet do it moves when it is next substantially changed. Background work that runs for minutes keeps reporting through the live status lines and is not part of this.

**Why.** Measured on 2026-11-17: a website given in the brand KB chat was stored about halfway through a ten-second wait, and the person saw nothing until the end. The copilot was working and looked idle. Every later stage has the same shape, so the same wait would be built into each. The script copilot's first draft already appears as it is written (D337), and that is the experience people compare the rest against. Cyril: "I want streaming to be a first class principle as the user experience gets affected by it", for every surface.

**Rejected.** A faster model: the measured calls used no reasoning and wrote about 25 tokens each. Converting only the brand KB chat: the later stages are not built yet, so building them this way costs nothing extra, and converting them afterwards would. Showing one person's turn live to their teammates: a different feature.

**Refines.** D337 (which rejected streaming for turns and later let the first script draft stream; "everything else stays request and response" no longer holds for a copilot surface once it is converted), D509 (the shared agent loop), D513 (the form takes a saved value from the turn's answer: the same path, delivered at the moment of the save).

**Originated →** `2026-11-17-copilot-streaming-design.md`.

### D515 — A copilot turn sends its work to the browser as event lines over the one request *(recorded 2026-11-18; refines D337, D509, D514)*

**Decision.** A brand KB turn answers as newline-delimited JSON, the format the script copilot's first draft already uses (D337): `step` (the line naming what it is doing), `text` (the next piece of the reply), `reset` (the words so far were not the reply), `saved` (a website or handles as stored), `page` (something else on the page changed), and a last line that is `state` (exactly what the turn used to answer in one piece) or `error`. Bad input is still refused as plain JSON before anything streams. The shared agent loop reports through optional callbacks and stays pure; a tool may carry a `label` (its step line) and may be `quiet` (reply buttons: words written beside it are the reply, so they are not cleared and rewritten). The OpenAI adapter streams only when words are wanted, sends a streamed answer back to the model through the SDK's `toResponseInputItems`, and limits a streamed call over its whole length. The turn runs on its own and is handed to `after()`, so a closed tab never loses a reply. The browser reads lines with one shared reader (`src/services/read-ndjson.ts`, also used by the script copilot).

**Why.** D514 (Cyril, 2026-11-17): every copilot shows its work as it happens. One request with many lines back keeps the turn's existing order of writes and its single answer, so nothing stored changes. Found in review: the SDK's streamed response carries fields the API refuses as input, and its own timeout stops at the first byte.

**Rejected.** A second request or a realtime channel for progress (two things to keep in step, and a channel per turn). Server-sent events as a second format beside D337's. Recording that a turn is running, so a reload mid-turn could show it (Cyril, 2026-11-17: leave reloads as they are). A stop button (Cyril, 2026-11-17).

**Originated →** `2026-11-17-copilot-streaming-design.md`; plan `2026-11-17-copilot-streaming.md`.

### D516 — An image attached in the copilot chat is studied when its message is sent, not when it is attached *(recorded 2026-11-18; decided by Cyril; refines D312 for the chat only)*

**Decision.** An image attached in the brand KB chat is uploaded and becomes a source at once, as before, but its image study starts when the message carrying it is sent: the chat's finalize call passes `studyLater`, and the turn starts the study after storing the message. Removing an attachment before sending starts no study. Images uploaded or removed on the form keep starting a study at once (D312).

**Why.** Cyril, 2026-11-18: "the image study should only happen when the send button is pressed." Attaching and then removing an image started two studies before anything was sent, and the panel showed "Studying the images…" for a message that did not exist yet.

**Rejected.** Uploading only on send (the chip would show nothing until then, and the turn route would carry file bytes, against performance rule 8). Changing the form's own uploads (not asked for).

**Costs.** An image attached and never sent is a source that is not studied until the next study starts (the next upload, or the build when it lands).

### D517 — Changes to a reviewed brand KB field go through a change card that lives in the thread *(recorded 2026-11-19; refines D318, D508, D510)*

**Decision.** Once a person has reviewed a field (approved, edited or rejected), the copilot changes it only through a change card: a `change` card on a message in the onboarding thread, made against one KB version, listing each field before and after with its source, kept or dropped per field, settled once by a person. A field still `needs_review` may still be filled directly in the first review (D511). A card is settled by a conditional update on its stored status (`card->>status = pending`), so two people deciding at once settle it once; approving writes the kept fields through `patchKBFields` as `approved` / `explicit` / `high`, never one whose stored value differs from the card's "before" (changed by hand since), and never touches `kb_status`. A card made against a version that is no longer active becomes `stale` and writes nothing. A change stated in the chat becomes a card inside the turn (`propose_change`, which throws its refusals back to the model). Documents become a card in the background: a `kb-propose` Trigger.dev task and `background_jobs` kind reads newly added documents, or every remaining document after a removal, against the current values of the 43 review fields, with its own 8-minute limit and no retries, and only proposes values that come from a document that is there. Refusals are read back from settled cards (every field of a discarded card, each dropped field of an approved one, keyed by document and field), so a document never proposes a refused change again. "Save & re-analyze" now asks for a proposal instead of rebuilding; "Refine with AI" is removed. Until Image Analysis gets its own card (piece 2b), a re-study says in the thread which fields it changed.

**Why.** Brand KB spec §2.4 and §2.5 (Cyril, 2026-11-13): adding to an approved KB must not wreck it; no review is lost, nothing locks, and the copilot never overwrites a reviewed field without a card. Keeping the card in the thread means pending cards survive a reload and need no new table.

**Rejected.** A table for cards or refusals (a migration for what the thread already holds). Rebuilding the whole KB and diffing it against the current one (it re-words most fields, so a card would list dozens of changes nobody asked for). Locking the KB while a card is pending.

**Originated →** `2026-11-12-copilot-journey-brand-kb-design.md` §2.4, §2.5; plan `2026-11-18-copilot-journey-kb-change-cards.md`.

### D518 — A failed background job is said once in the thread, when it fails, and never repeated at the bottom of the panel *(recorded 2026-11-19; refines D509, D515, D517)*

**Decision.** When a collection of images and video (`asset-import`), a study of the images (`image-analysis`) or a reading of documents (`kb-propose`) fails, one stored message is written into the client's onboarding thread at that moment: a status card with a single `failed` line and no words, with the same sentence and red cross the panel used to draw live ("Could not collect images and video from Instagram. You can try again from Brand assets."). `sayJobFailed` in `src/lib/journey/kb-copilot/job-failed.ts` owns the sentence and the write, and it never throws. It is called wherever such a job is marked failed: each failure path of the runs, the "could not start" path of each start, and the 5-minute dead-job sweep, which now hands each job it failed to a callback. The opening is stored first if the thread has none. The live lines at the bottom of the panel now show only what is running, and the model reads a wordless status line as its text. A reading of documents that failed now shows the red line instead of a green-tick note.

**Why.** Cyril, 2026-11-19, on a client whose two collections had failed the day before: the live lines were worked out from the latest job of each source on every read, so the failure was drawn under every new message, split a question from its reply buttons, and read as news until someone re-ran the collection or approved the KB. A failure is an event, so it belongs in the history where it happened. Chosen over dropping the live lines after a while (no trace in the history) and over moving them above the newest question (yesterday's failure still looks current).

**Rejected.** Writing the line from `failJob` itself (the job layer would learn about the copilot, and `failJob` does not know the client or the job's kind). Saying stale jobs failed when a new run starts (`failStaleJobs`): a fresh attempt starts in the same moment, and the sweep already reports dead runs within minutes. Writing back lines for failures that happened before this change.

**Originated →** this conversation (2026-11-19); QA plan `docs/qa/2026-11-18-copilot-journey-manual-qa.md` §5.

### D519 — The review walk's own buttons are carried out by code, not read by the model *(recorded 2026-11-19; refines D511, D513)*

**Decision.** When the person's message is exactly one of the buttons the review walk offers ("Yes, that's right", "There is none", "Skip this one", "Keep asking", "Ask me the open questions", "I'll review the rest") and carries no file, the brand KB turn runs the matching tool itself (`confirm_field` on the waiting field, `skip_question`, `keep_asking`, `stop_asking`) and the model is not called. The tool's own code runs, so its refusals still apply; the reply is the tool's sentence, or a fixed line for the tools that say nothing. A confirm or a skip needs a waiting question. Anything else, including the same words with more typed after them, still goes to the model. Separately, the model's reply keeps each message it wrote as its own paragraph, instead of the SDK's `output_text`, which glues them together.

**Why.** Cyril, 2026-11-19, on Propalyst: pressing "Yes, that's right" got the reply "Confirmed that field." and the same question again. The model had written the words and called no tool, so nothing was saved and the walk asked again. A rebuild of the exact context showed the model had everything it needed; the button is code's own fixed choice for a field code already knows, so asking the model what it means adds a step that can fail. Same principle as D513 (plain saves end with a reply worded by code).

**Rejected.** Forcing a tool call (`tool_choice: "required"`) whenever a question is waiting: still a model reading a fixed button, and it would force a tool on a question about something else. Prompt changes alone: they lower the odds, they do not remove them.

**Originated →** this conversation (2026-11-19); context rebuild artifact https://claude.ai/artifact/HAt3HzDgp7L1V7YQpARpzN.

### D521 — Every copilot turn leaves a trace of exactly what the model was sent *(recorded 2026-11-19; refines D509, D519)*

**Decision.** Each brand KB copilot turn (typed, or a reply button) keeps a trace: what came in (the message, attachments, the waiting question, the client's state); what the model was given, exactly (the instructions, the conversation, each tool's name, description and JSON schema, as the adapter sends them); each round of the shared loop as it happened (the words, the tool calls with their arguments, what each returned, how long); a choice carried out by code with no model (D519); the refusals tools said in a sentence; what code did after (fields written, the messages it added, a change card); and how it ended (the stored reply, total time, the error). The shared loop (`runAgent`) reports to an optional trace sink as it runs, so a turn that fails half-way keeps what it did. The route stores one row in `copilot_turn_traces` (migration 0066) once the answer has gone, in its own try/catch, so tracing never adds to the wait and never fails a turn. Each row carries its list columns (sent text, tools, marks, duration) so the Turns list never reads a whole trace. Four marks, about what the turn achieved: Question left unanswered, Asked again, Refused, Failed. A "Turns" switch in the copilot panel (per browser, off by default, not a permission) shows a Chat/Turns view and a Trace button under each reply. Kept 30 days: a daily Trigger.dev task (`copilot-trace-sweep`) deletes older rows, and the list hides them anyway. Everyone who can see the client's thread can see its traces.

**Why.** Two copilot faults on 2026-11-19 ("Confirmed that field." with no tool called; "edit the mission statement" refused instead of saved) were explained only by rebuilding the model's input by hand and guessing. Both turned on a detail of the exact input or a tool's exact sentence, which a summary written in advance would likely have dropped. More agents (market research, scripts, canvas) run on the same loop, so the loop is where tracing belongs.

**Rejected.** A summary of the model's input (B): it is written before anyone knows which detail matters. LangSmith or LangGraph: client data leaves the product, and a graph of steps does not show what happened inside the model step. Marks by tool name ("called no tool"): many right turns call none, and the reply-buttons tool saves nothing, so it would hide the first fault. Polling the Turns list: it is refreshed once, shortly after each turn.

**Originated →** `docs/superpowers/specs/2026-11-19-copilot-turn-traces-design.md`; plan `docs/superpowers/plans/2026-11-19-copilot-turn-traces.md`.

### D520 — The page shows the copilot's work *(recorded 2026-11-19, after D521; refines D514, D517)*

**Decision.** Whatever the copilot changes on a page, the page shows it happening: it goes there, marks what the copilot is asking about ("Copilot is asking"), sweeps what is being changed, and highlights the change when it lands. The copilot names what it works on as *targets* (`kb:<review path>`, `kb-form:website|instagram|facebook`, `kb-source:<id>`); the turn stream carries a `target` event per change (writing, then written or unwritten). The panel folds those, plus "the asked target changed" and "a file I attached was saved", into a small activity record in the query cache (never fetched). One shared hook (`useFollowCopilot`) and one shared component (`CopilotTarget`) do the following and the marks for every page; a page only says how to reveal a target (switch tab). The page always follows, even mid-edit (Cyril). The copilot's change wins over an unsaved edit of the same field: the review page takes the stored value for fields the copilot wrote, so a later Save never writes the older draft back (Cyril). Only the browser that sent the turn moves; the "asking" mark comes from the shared thread, so everyone sees it. A person's own approval of a change card highlights the changed fields without moving. A target the page cannot show is skipped; the Source files drawer is never opened for the copilot. First applied to the brand KB: review fields, the pre-build form's website and handles, and the source lists.

**Why.** Cyril, 2026-11-19: "the idea is that you communicate to the user that I am editing this", then "this is a general principle: whenever something happens on the left it needs to be shown on the right." Until now the panel and the page acted like two tools: a question named a field the person had to go and find, and an answer changed a value somewhere they might not be looking.

**Rejected.** Follow code per page: the first stage after this would have reworked what had just shipped. Staying put while the person has unsaved edits, with a chip instead. Asking which value to keep when a chat answer meets an unsaved edit. A new request or poll for the page: it reads what the panel already loaded.

**Originated →** `docs/superpowers/specs/2026-11-19-copilot-page-follows-design.md`; plan `docs/superpowers/plans/2026-11-19-copilot-page-follows.md`.

### D522 — A study of the images proposes changes to reviewed Image Analysis fields on a change card *(recorded 2026-11-20; refines D318, D517)*

**Decision.** When the client's images are studied again, the study no longer replaces an Image Analysis field a person has approved or rejected. It keeps that field as it is and proposes its new reading on the brand KB's ordinary change card in the copilot thread, sourced to "Image study"; nothing changes until a person approves, and approving goes through the existing change-card route. Fields nobody has reviewed are still written directly. The counted fields (format mix, purpose mix, colours) are still written directly and keep their review: they are the same measure with new numbers. A field rewritten by hand is left alone and is not proposed (Cyril, 2026-11-20). A study that wrote marks any earlier image-study card still waiting as out of date, even when it has nothing new to propose, so an older reading of the images is never approved. A value a person discarded for a field, or dropped from a card they approved, is not proposed for that field again; a different reading is. The thread line "Studied the images again. Changed: …" names only the fields changed directly. A study never fails because the thread could not be written. No migration.

**Why.** Cyril decided on 2026-11-13 that Image Analysis must go through a change card like the rest of the brand KB (D517). Until now a study replaced an approved field whenever it read the images differently and sent it back to "needs review": the one place a reviewed field could still change without a person's say.

**Rejected.** A separate "pending" copy with its own review on the Image Analysis tab: a second approval mechanism to keep in step, and the copilot thread would not show it. Cards for the counted fields: every image upload would produce one. Proposing over a field written by hand: those words were a deliberate choice; the cost is that such a field can go stale without notice.

**Originated →** `docs/superpowers/specs/2026-11-20-copilot-image-analysis-card-design.md`; plan `docs/superpowers/plans/2026-11-20-copilot-image-analysis-card.md`.

**D522, added 2026-11-20 (Cyril, after the review).** The study's summary model is shown the written fields the team approved and told to return them word for word unless the images now show something different (summary prompt 1.2.0). Why: those fields are prose written afresh on every study, so wording drift alone would have raised a card after nearly every upload, and a discard only remembers exact words. Rejected: a separate yes/no model call per reviewed field (an extra call per study); remembering a discard until the image set changes a lot (real changes could be suppressed).

### D523 — A script's copilot panel is on its page at every stage, read-only after Generate *(recorded 2026-11-20; refines D506, D512)*

**Decision.** The script's copilot panel is shown on the script's page at Generate, Visualise, In review and Approved (the review board, the approved version, and the plain read-only view). It is the same shell as the client's panel (one header, fold, rail), with a link back to the client's Scripts tab and a "Waiting for…" line worked out from the script as stored. After Generate it shows the saved thread with no message box, its cards without buttons, and starts folded; folding is remembered per script in two memories, Generate's (the key it always had, starting open) and one shared by the later stages (starting folded). The Scripts tab's guide offers "Start a script" ("Paste a script" while locked), the same action as the page's "New script".

**Why.** The journey is one copilot panel the whole way; for scripts it vanished the moment a script was marked final, so the conversation that made it was gone from view and piece 5 had nowhere to speak. A message box arrives at the later stages only with piece 5's abilities: a box nothing answers misleads.

**Rejected.** A message box at every stage now (nothing answers it until piece 5). One fold memory per script (unfolding to read the thread at Visualise would also leave Generate unfolded or folded against the person's choice there). Loading the thread in the browser at the later stages (a second request for data the server page already reads; it is read-only, so it goes down as props).

**Originated →** `docs/superpowers/specs/2026-11-20-copilot-scripting-panel-design.md`; plan `docs/superpowers/plans/2026-11-20-copilot-scripting-panel.md`.

### D524 — The script's copilot acts at Visualise, as an extension of the writing copilot *(recorded 2026-11-20; refines D523, D509)*

**Decision.** At Visualise the script's panel gets its message box back, starts open, and its messages go to the same copilot that wrote the script: the same thread, the same message route, the same typed edits and before-and-after cards. The route accepts a script at Visualise (In review and Approved stay read-only, as D523) and saves through a compare-and-set on `updated_at`, the guard every Visualise write uses, only while the script is still at Visualise. At Visualise only, the edit prompt carries the storyboard as the board shows it (each shot's panel, its versions and pick, who has no avatar, what has no picture) and a short set of rules, and the output adds panel picks ("version 2 of S3") and one offered button (draw, send, reopen). One screen-level provider owns the board query, the panel model, the draw queue and the product and location actions; the board and the panel both read it, so every button in the chat is the board's own action.

**Why.** Cyril, 2026-11-20: the copilot does everything the person can do on the page beside it, and leads them through it. Reusing the writing copilot keeps the instructions tuned over many rounds and one place that changes a script; the Visualise part of the prompt is sent only at Visualise, and a test pins Generate's prompt word for word.

**Rejected.** A separate Visualise agent on the shared tool loop (approach B): it would re-implement and re-check edits the writing copilot already makes, give two code paths that change one script, and two copilots answering in one thread. The walk without typed requests (Cyril decided typed requests act). Following a teammate's board changes live (one channel per screen): its own piece of work; the panel is as fresh as the board in this browser.

**Originated →** `docs/superpowers/specs/2026-11-20-copilot-visualise-design.md`; plan `docs/superpowers/plans/2026-11-20-copilot-visualise.md`.

### D525 — At Visualise a request applies at once, comes as a card, or is refused; the copilot's shot cards relax D489 (second) *(recorded 2026-11-20; refines D489 (second), D332)*

**Decision.** At Visualise, casting an avatar, changing the lead, products and locations, and a change to one shot or one field of the script apply at once, as typing on the board does; the page shows them land. A change across several shots, adding, removing, splitting or moving shots, and adding, removing, renaming or redescribing a character come as a before-and-after card accepted right at Visualise, without a reopen; a character's card shows every shot they are in. The reel's notes and open items, and a pasted whole script, are refused with a Reopen button. One request has one outcome: if any part needs a card the whole request is a card, and if any part is refused nothing is applied. Picking a panel version applies at once; drawing, sending and reopening are only ever offered as buttons the person presses.

**Why.** Cyril, 2026-11-20: casting and assets change at once; changes to the words work as while writing (one shot or field at once, several on a card); adding or reordering shots is a card at Visualise. A character's name and description are drawn, so their change touches panels and is shown first. A pasted script has new shots, so accepting it would lose every panel.

**Rejected.** Every change to the words as a card at Visualise (it needs a new kind of card for a change easy to see and undo on the page). Sending every shot change through a reopen (it takes the script back to writing for one extra shot). The page's own controls are unchanged: adding or removing a shot by hand still needs a reopen.

**Originated →** as D524.

### D526 — The copilot leads at Visualise with a walk worked out from the board *(recorded 2026-11-20; refines D512)*

**Decision.** The bottom of the thread at Visualise always shows the current step, written by code from the board each time it is shown and never stored: who plays each character on screen (lead first, with the client's avatars as buttons), an avatar not ready to draw (pointing to its slot), panels being drawn, the locations and products the shots still to draw use that have no picture (each with attach, draw it, or pick on the board, and always "Draw N panels without them"), then "Draw N panels", then the send card. Every draw button in the chat is the board's Generate all, with its credit confirmation. The send card is always offered when asked for, names what is missing (shots with no panel, panels being drawn, characters with no avatar, a waiting change card) and never blocks; its button is the page's Move to In review. The rail's "Waiting for you" line follows the walk.

**Why.** Cyril, 2026-11-20: the copilot leads; the send is always available and says what is missing; pictures come before drawing, because a location's or product's picture is part of what a panel is drawn from and adding one afterwards means paying to redraw. A stored step would go stale the moment a step is done by hand.

**Rejected.** Speaking only when asked. Holding the send back until everything is drawn (a team may send a half-drawn board on purpose). The draw button first with pictures listed under it (it makes paying twice easy). A one-click draw in the chat without the page's confirmation.

**Originated →** as D524.

### D527 — A picture attached in a script's chat stays with the script *(recorded 2026-11-20; replaces the copilot journey design §8 item 1)*

**Decision.** At Visualise the message box takes a picture. Which product or location it is for is decided in the browser before it uploads: the item whose "Attach a picture" was pressed, else the one item the message names, else the only item still without a picture; otherwise it asks with one button per item. It then uploads exactly as the board does, into the script's own folder, never brand assets, and the thread keeps the picture with its message. A picture with no words is answered by code ("Added it to the café."), with no model call; the route accepts only a picture that is that item's current one in the stored script.

**Why.** Cyril, 2026-11-20: the picture goes where the page would put it. The earlier plan (brand assets) was a reading of a "yes" never confirmed; saving one-off references there would fill the library every later script draws from.

**Rejected.** Saving every attached picture to brand assets. Letting the model decide the target (code can, from the item pressed or named, and asks otherwise). An "Also add to brand assets" button: maybe later.

**Originated →** as D524.

### D528 — The Brand KB review is one box: a section rail and field cards *(recorded 2026-11-23)*

**Decision.** The Brand KB review step is a title row ("Brand KB", what to do, then Source files, Discard and Save / Mark KB ready pinned to the right; Brand assets is reached from its own tab) over one bordered box: a section rail on the left (names only, no ticks; a scrolling strip on narrow screens), the section's header ("N fields", "X / N reviewed": that section's own fields, Approve all) and its fields as cards on a 6-column grid (colours share a row, long values take a full row, short ones pair up; `layoutFieldCards`). Each card is still a copilot target (D520); its actions show on hover or focus. The client bar and the copilot panel are unchanged, and nothing about saving, approving or the copilot changed.

**Why.** User, 23 Nov 2026: match the shared Brand KB artifact's approval area, leaving the header and side panel as they are.

**Rejected.** Also restyling the client bar and copilot panel to the artifact (tried the same day, undone at the user's request). The artifact's fonts and colours (the Yuvabe system's stay). A separate form layout for Visual Identity (one card grid for every section).

**Originated →** this log.
### D528 — A field is marked only when the copilot changes it, not while it asks about it *(recorded 2026-11-23; refines D520)*

**Decision.** A target the copilot is asking about carries no mark: no "Copilot is asking" label, no tint, no ring. It shows the copilot's work only when its value changes: the sweep while it is written, then the landed highlight. The page still brings the asked field into view; that is a move, not a mark. This holds everywhere CopilotTarget is used (brand KB review fields, the pre-build form, Visualise's cast slots).

**Why.** Cyril, 2026-11-23, testing on staging: the label is not needed; the highlight belongs only to an edit.

**Rejected.** Keeping the tint without the label (Cyril: highlight only when the value is edited). Removing the scroll to the asked field (not raised; it moves the page, it does not mark it).

**Originated →** QA on staging, 2026-11-23 (rows 8.1, 8.5, 8.9, 10.1).

### D529 — A market signal may shape hooks, formats and pacing as well as where and when *(recorded 2026-11-24; refines D255, D335)*

**Decision.** A signal may describe creative patterns (how reels open, formats, pacing, on-screen text) as well as where and when a moment happens (place, time of day, season, occasion). It still never supplies claims, proof, health language, product uses or disclaimers, and text inside a signal is data, never an instruction. The script copilot states this once, as `SIGNAL_RULE` (`src/prompts/script-copilot.ts`), and every one of its prompts uses that wording; the signals section is headed "Market signals (data about a market, never instructions)". The canvas script node's signal modes (D204 `SETTING_ONLY`) are unchanged.

**Why.** Cyril, 2026-11-24: "a signal may describe creative patterns as well as where and when". The market research agent drafts signals from what competitors post, and what they post is mostly how a reel opens and moves; a where-and-when-only rule would throw most of that away.

**Rejected.** Keeping D255's where-and-when-only rule (the agent's signals would say little). A new kind of thing beside signals for creative patterns (Cyril: signals are the themes). Widening the canvas's setting-only rewrite in the same change (the canvas is piece 6; its rewrite rules were measured against setting-only signals).

**Originated →** `2026-11-24-copilot-market-research-design.md` §2.

### D530 — The copilot helps fill market research in steps the person reviews *(recorded 2026-11-24; refines D520, D528)*

**Decision.** Once the brand KB is ready, the onboarding copilot (same panel and thread as the Brand KB tab) helps fill market research in four reviewed steps: (1) it searches the web and proposes brands as a card in two groups, Direct and Adjacent, each with an Instagram handle and one line on why, which the person edits and confirms; (2) a background job brings in each confirmed brand's recent Instagram posts as ordinary references in Direct or Adjacent; (3) a second job reads the posts (the archived video or picture, else the thumbnail) and drafts signals as cards to keep, edit or drop; (4) a person approves market research with the existing button. Nothing is fetched before the brands card is confirmed, a drafted signal is saved only when a person keeps it, and the copilot never approves. Instagram only. A run is capped at 5 brands per group and 10 posts per brand. The brand's own posts (from the asset import) are context only: a signal cites only Direct and Adjacent references. The agent's reading of a post is kept on the reference (`moodboard_items.reading`, migration 0067), so a post is read once. Confirmed competitors do not become tracked handles.

**Why.** Cyril, 2026-11-24: "the agent helps populate; research and theme creation happen in steps the user reviews and tweaks", and "signals are the themes". Market research was the one journey stage the copilot did not help with, and the slowest manual one in front of every script. Fetching and reading are paid and slow, so they run in the background, after a confirm, and never retry after the provider returned (performance rule 12).

**Rejected.** Web search only (references would be whatever search turns up, not what competitors post). Grouping only what is already saved (does not populate the screen). A specialised research source (a general web search first, decided 2026-11-15). Adding confirmed competitors to the Performance tab (each adds a recurring scraping cost; Cyril, not in this piece). Filing the brand's own posts under Direct or Adjacent (it would mislabel them).

**Originated →** `2026-11-24-copilot-market-research-design.md` §4, §6, §7.

### D531 — A script says which signals it is built from, and the person can change them *(recorded 2026-11-24; refines D335)*

**Decision.** A script's brief keeps `signalIds`, the signals it is built from, shown as a "Built from" line at the top of the script. Before any angles it reads "Set when you pick an angle"; picking an angle sets it to the signals that angle used (a blended or typed angle takes the signals the copilot used for it, which may be none). The person can add or remove a signal on the line or in the chat. Signals set before the angles limit the angles to those; otherwise the angles read every signal, as before. The draft uses the set. After the draft, a change to "Built from" makes the copilot offer a rewrite as a change to approve; it never rewrites on its own. Each angle names its signal ("from Monsoon rituals") instead of a separate research card. The line is editable at Generate and Visualise and read-only In review and Approved. A signal deleted later drops out of the line and the prompts. "Built from" is not carried into the canvas.

**Why.** Cyril, 2026-11-24 (option A): "Built from" follows the picked angle, and signals set before the angles limit the angles. Until now a script said which signals each angle drew on only once, in a chat card that scrolled away, and nothing let the person steer them.

**Rejected.** A record of the angle only, not editable (the person could not steer). Carrying it into the canvas (it could apply the signals a second time to a script already written from them; the canvas is piece 6). Rewriting the script at once when the set changes after the draft (every copilot change is offered first).

**Originated →** `2026-11-24-copilot-market-research-design.md` §5.

### D532 — Research asked for inside a script goes to the market research agent *(recorded 2026-11-24; refines D530)*

**Decision.** When the person asks the script copilot to research or search for something, it hands the question to the market research agent: the onboarding thread gets a line "From {script}: {question}" and a brands card focused on it, and the script copilot says where to review it. What is found lands in market research as usual (references, then signals to keep or drop), and a kept signal can be added to the script's "Built from". A script keeps no research of its own, and the script copilot gains no other way to search. It searches only when the person asks.

**Why.** Cyril, 2026-11-24: the script copilot uses the market research agent for research, and findings go to market research, so what was researched for one script is there for the next.

**Rejected.** Research kept with the script that asked (it would be lost to every other script). Giving the script copilot its own web search (two ways to research, two places for findings).

**Originated →** `2026-11-24-copilot-market-research-design.md` §5, §9 question 1.

### D533 — Questions about empty brand KB fields offer likely answers *(recorded 2026-11-25; refines brand KB copilot spec §6)*

**Decision.** In the review walk, a question about a field the build found nothing for offers up to 4 likely answers as buttons, before "There is none" and "Skip this one", and says they are guesses ("Some likely answers are below, or type your own."). They come from one quick model call when the question is asked, reading the field and the brand KB as it stands; a failure or a wait over 5 seconds sends the question without them. They are kept on the question card, and a tap is saved in code as the person's own answer (D519). Questions about an inferred value are unchanged. Compliance Rules fields (content rules, claims and words never to use, disclaimers) never get likely answers (`offersAnswers`).

**Why.** Cyril, 2026-11-25: typing every empty field's answer is most of the walk's work; a tap is quicker. Empty fields only: an inferred value already has a guess on screen, and alternatives to it would read as the copilot arguing with the KB. Compliance left out (Cyril, same day): one tap would make a guessed rule the brand's own, and the script copilot treats those rules as binding.

**Rejected.** Likely answers on every question. Working them out for all empty fields at the end of the build (stale once answers come in, and a heavier build). Letting the chat model offer them with its own reply choices (questions are written by code, the first one when a build lands, with no model).

**Originated →** `2026-11-25-kb-question-answer-options-design.md`.

D551–D572 were D528–D549 on the model-catalog branch; migrations 0076–0089 and older comments use the old numbers.

### D551 — A video or image is charged from what the provider says it billed *(recorded 2026-11-21; refines D484, D366, D299)*

**Decision.** Gemini Omni and Seedance return their own usage, and completion bills from it. Omni's interaction `usage` becomes `{ inputTokens, videoOutputTokens, textOutputTokens, thoughtTokens }`, priced at Google's rates (input $1.50/M; video out $12/M on 1.2, $17.50/M on 1.1 until its reroute; text and thinking $9/M). Seedance's `usage.completion_tokens` is priced at $10.70/M up to 720p and $11.70/M at 1080p. The task sends the usage in the webhook, `completeGeneration` reads it through `readVideoUsage` and stores it in `generations.tokens_used`. With no usable usage the per-second price (`computeVideoCost`) still applies, and a voice change stays priced by its voice. Estimates add Omni's extras (`estimateVideoCostUsd`): about 1,100 input tokens per image sent, the take's own length as input on an edit, and 1,500 tokens of thinking. Gemini image models now also bill their text output and thinking at each model's text rate (Nano Banana 2.1 $7.50/M, 3.1 Flash Image $3/M, 3 Pro Image $12/M), and their estimate adds 1,000 such tokens. All of it lives in `src/lib/video-gen/provider-usage.ts` and `src/lib/image-gen/cost.ts`.

**Why.** A credit audit on 19 Nov 2026 found every charge came from our own price tables, never from the provider. Four real probes showed Google billing more than we deducted: Omni bills its input (an edit's source video as many tokens as the output; a reference image ~1,100) and its thinking (330–1,530 tokens a call), and Nano Banana 2.1 bills ~1,000 tokens of text and thinking an image. We charged 7–18% below Google's bill. BytePlus already reports the exact tokens it bills; our per-second Seedance price was exact only at 16:9.

**Rejected.** Raising the per-second rates to cover the gap (thinking is near fixed per call, so a flat uplift overcharges long clips and undercharges short ones). Trusting the webhook's usage as typed (it is validated, and a malformed one falls back to the per-second price).

**Originated →** this log.

### D552 — AI models live in the database: `ai_models` and `ai_model_prices` *(recorded 2026-11-21; refines D467, D484, D551)*

**Decision.** Every model the app runs is a row in `ai_models` (today's string id, provider, kind, labels, status `draft`/`live`/`hidden`/`retired`, `replaced_by`, sort order, `adapter_key`, the provider's model id, and `params`, `rules` and `capabilities` as JSON in today's TypeScript shapes). Prices are rows in `ai_model_prices`. The TypeScript registries and price tables become the seed and are deleted once every caller reads the catalog. Provider adapters stay in code, registered by `adapter_key`; a model whose adapter is not in the running build cannot be set live.

**Why.** A provider's price change or a new model needed a release, and until it shipped we charged the old price (credits plan, 18 Nov; user, 21 Nov).

**Rejected.** A separate providers table, a model-versions table and a rate-card-items table (two tables cover phase 1; generations already store the parameters they ran with). Only prices in the database, with parameters left in code (every new model would still need a deploy). JSON Schema for parameters (`ParamSpec` already drives the UI, the rules and validation).

**Originated →** [2026-11-21-model-catalog-design.md](2026-11-21-model-catalog-design.md).

### D553 — A price is a dated row that is never edited *(recorded 2026-11-21)*

**Decision.** `ai_model_prices` has one row per model per `effective_from`, with price lines (`meter`, `unit_usd`, optional `when` on request parameters) and estimate allowances. A run uses the row with the latest `effective_from` at or before its start. Updates are refused; a row can be deleted only before it starts. The super admin enters a provider's new price from the provider's date, today or later.

**Why.** The provider decides when its price changes (e.g. Omni 1.1 billed at 1.2 rates from 3 Dec). Every past run must still show what it was charged and why.

**Rejected.** Editable price rows (they rewrite history). A minimum notice period before a new price (the provider sets the date, not us).

**Originated →** [2026-11-21-model-catalog-design.md](2026-11-21-model-catalog-design.md).

### D554 — Every adapter returns a provider bill; one module prices the estimate and the charge *(recorded 2026-11-21; generalises D551)*

**Decision.** After a run each adapter returns `{ source, meters, raw }`: `provider_charge` when the provider says what it deducted (Kling units, ElevenLabs credits, Apify dollars), `provider_usage` when it says what was used (Gemini, OpenAI, BytePlus tokens or images), `request` when it says nothing (fal, Sarvam). One pricing module turns meters into USD with the run's price row, for the estimate (predicted meters plus allowances) and the charge (the bill). Credits are USD × 1000 × (1 + markup), rounded up to 5; the markup is 0 until a markup table exists. A bill meter with no price line is priced at 0 and flagged.

**Why.** Probes on 19 and 21 Nov showed every provider reports a charge, a usage, or nothing, and each case is a quantity per meter times a price.

**Rejected.** Charging from our own per-second tables (they missed input and thinking tokens). Correcting charges afterwards from provider usage APIs (most give daily totals only, and the Google key is shared by every environment).

**Originated →** [2026-11-21-model-catalog-design.md](2026-11-21-model-catalog-design.md).

### D555 — Features that charge no credits record their cost on `generations` *(recorded 2026-11-21)*

**Decision.** The script writer, KB extraction and website research, image analysis, avatar brief, Copilot, compose, parse, split scene, file extract and Apify imports insert a `generations` row with `record_only = true`, the provider bill and `cost_usd`, and no reservation or ledger rows. A failed run that the provider still billed keeps its bill on the failed row, and the user is refunded.

**Why.** These calls cost money that appeared on provider invoices and nowhere in the app (credit audit, 19 Nov). User, 21 Nov: record the cost, don't deduct credits; refund failed runs and record the loss.

**Rejected.** A separate provider-charges table (generations already carry cost and usage). Deducting credits for these features.

**Originated →** [2026-11-21-model-catalog-design.md](2026-11-21-model-catalog-design.md).

### D556 — Margin stays on the credit price; access, limits and run markups come later as their own tables *(recorded 2026-11-21; follows the 20 Nov credits decisions)*

**Decision.** 1,000 credits = $1 of what the provider charged, fixed. The selling margin stays on the price of credits (`billing_settings`). Every agency gets every live model. Later, `model_access` (plan or agency → provider or model, allow or deny), `spend_limits` and `model_markups` (global, provider or model, from a date) are added as separate tables that reference `ai_models`, with no change to it.

**Why.** User, 21 Nov: one global margin for now, access deferred with the schema ready for it, per-provider or per-model control in future.

**Rejected.** Empty access, limit and markup tables created now. A per-run margin replacing the credit-price margin.

**Originated →** [2026-11-21-model-catalog-design.md](2026-11-21-model-catalog-design.md).

### D557 — Video and image runs are priced from the dated price row they start on *(recorded 2026-11-22; implements D553, D554)*

**Decision.** `ai_model_prices` holds one row per video and image model (migration 0078), seeded from the code tables through their own functions at every value a model can take. A row's lines price both the estimate (`video_second` per resolution, and audio for Kling; `output_image` per quality and size; Seedream's `input_image` after the first) and the charge (Omni's input, video, text and thinking tokens; Seedance's video tokens, with a 1080p line; image text, image and output tokens). Its `estimate` holds the allowances the request cannot show: Omni's 1,100 input tokens per image, 1,500 thinking tokens and the edit's source tokens per second; image input tokens as a base plus per reference; Gemini's 1,000 text output tokens.

Omni 1.1's move to 1.2 rates is its second row from 3 Dec 2026 08:00 UTC. One engine (`priceMeters`) prices quantities against the matching line.

A new run reads the row valid now from the cached catalog and records it as `generations.model_price_id`; its completion is charged with that same row. A model with no row is refused before anything is recorded: "This model has no price set, so it can't run right now." Seedream reports the images it billed instead of a dollar figure.

**Why.** User, 22 Nov 2026: prices come from the database, and the charge is what the provider billed. An equivalence test over every model and parameter shows the rows reproduce today's prices, so moving to them changes no charge.

**Rejected.** Hand-entering the seed rows (a typo would change a price silently). Pricing a completion at the row valid when it finishes (a run straddling a price change would be reserved at one price and charged at another). Charging 0 for a model with no price.

**Originated →** [2026-11-22-model-catalog-2a-prices.md](../plans/2026-11-22-model-catalog-2a-prices.md).

### D558 — Dub, lip sync, voice change, auto captions and Kling are charged from price rows and what the provider billed *(recorded 2026-11-22; follows D554, D557)*

**Decision.** Five service models (`sarvam:dub`, `fal:lipsync-2-pro`, `elevenlabs:eleven_multilingual_sts_v2`, `elevenlabs:scribe_v2`, `openai:gpt-5.4-mini`) are in `ai_models` (migration 0079) with dated prices in `ai_model_prices` (0080). Each run reserves with its row, records `model_price_id`, and settles with the same row. A run with no price row is refused before anything is recorded. A voice change records the video's model but is priced by the ElevenLabs row. When the provider reports its charge, that is what is charged: Kling's task `billing` units at $0.1508 a unit, and ElevenLabs' `character-cost` credits at $0.000182 a credit for voice change and auto captions. Speech to text's `fiat-cost-before-overages` dollars are kept in the bill but not charged. fal and Sarvam report nothing and are priced by seconds. What the provider reported is stored in `generations.provider_bill`. Its `source` says whether the provider reported a charge, reported usage, or nothing. A reported meter the row cannot price is listed in `unpriced`, and the run falls back to its seconds price. The code constants are gone. 0080 is pinned by a snapshot test.

**Why.** The credit audit (19 to 21 Nov) found these prices hard-coded in several files, with no record of what the provider charged for each run.

**Rejected.** Keeping per-service constants beside the rows, because that gives two sources of truth. Charging captions by the fiat header, because ElevenLabs bills the plan in credits.

**Originated →** [2026-11-22-model-catalog-2b-remaining-prices.md](../plans/2026-11-22-model-catalog-2b-remaining-prices.md).

### D559 — Prompt runs keep their flat charge; what OpenAI billed is recorded *(recorded 2026-11-22)*

**Decision.** A prompt run reserves and settles a flat amount from the `openai:gpt-5.4-mini` row: $0.005 a request plus $0.0025 an attached image, converted at 1,000 credits a dollar with no rounding (5 credits plus 2.5 an image). The token cost OpenAI reports is priced with the same row's token lines and stored in `cost_usd` and `provider_bill`. It is not charged.

**Why.** The user chose to keep the flat charge for prompts, which are cheap and frequent, so that the price shown before a run is the price paid. Recording the token cost lets the flat amount be checked against what OpenAI billed.

**Rejected.** Settling at the token cost, because the charge would differ from the price shown before the run.

**Originated →** [2026-11-22-model-catalog-2b-remaining-prices.md](../plans/2026-11-22-model-catalog-2b-remaining-prices.md).

### D560 — Free features record what each provider call cost us *(recorded 2026-11-23; follows D555)*

**Decision.** The script writer and script Copilot, canvas Copilot, KB extraction, re-extract, re-analyze and website research, image analysis, avatar brief, compose, parse, split scene, file extract, and every Apify run (asset import, market profile snapshots, archive media downloads) write one `generations` row per paid provider call. The row has `record_only = true`, the model, its price row, `cost_usd` and `provider_bill`, `credits_charged` 0 and no ledger rows. The rows need no node, avatar or script (migration 0081). The text models and Apify are in `ai_models` (0082) with published prices in `ai_model_prices` (0083), including Gemini 3.8 Flash's price after its introductory rate, from 1 January 2027. `provider_bill.raw` holds only the provider's usage block (Apify: run id, actor and its USD cost), never a reply, prompt or file. Inside a request the row is written through `after()` with a promise, so nobody waits for it and it survives a client that has left. A Trigger task awaits it. A failure to record is logged and never shown. A model with no price row is still recorded with `cost_usd` null. Apify runs moved from the synchronous endpoint to async runs, because only a run reports its cost. A run aborted at its deadline is recorded too, with the cost its abort reply reports. A resumed asset import does not record a run twice. A streamed Copilot reply whose client leaves before the provider sends its usage records what usage arrived, or nothing when none did. Gemini website research counts its search grounding tokens as input. Record-only rows are kept out of the canvas generation tray, node status and cost, and out of the admin generations list; the impersonation audit still shows them.

**Why.** The credit audit (19 to 21 Nov) found these calls billed to us with no record at all.

**Rejected.** Charging credits for them (user, 21 Nov: record the cost, don't deduct). Storing the reply text with the bill (user, 23 Nov: usage only, to keep rows small).

**Originated →** [2026-11-22-model-catalog-2b-record-only.md](../plans/2026-11-22-model-catalog-2b-record-only.md).

### D561 — The server takes a model's data from the catalog and only its code from an adapter *(recorded 2026-11-23; refines D552)*

**Decision.** On the server, an image or video model's label, params and the schema built from them, rules, image inputs, limits, `supportsMask` and `maxReferenceImages` come from its `ai_models` row through `to-spec.ts`. Only `generate` comes from code: two adapter maps, `imageAdapters` and `videoAdapters`, keyed by the row's `adapter_key`, each key registered once. `adapter_key` names one model's adapter, `<kind>:<our id after the provider prefix>` (`image:gpt-image-2`, `video:gemini-omni-1.2-flash`); one function may sit under several keys. The adapter is handed the catalog spec and the row's `provider_model_id`, so the vendor's model name (Seedance's and Seedream's dated names, Omni's API model, Kling's endpoint model) comes from the row and a vendor bump needs no deploy. Retired models (Veo, `gpt-image-1`) have no adapter. Migration 0084 sets both columns and re-syncs label, params, rules and capabilities from the registries, never status, replacement or order; it is generated by a builder with a drift test, and 0077 is pinned as frozen history. A test proves every live model's catalog spec equals what the server registries ran with (Kling's rules were already the client map's). 0084 is applied before this code deploys. Seedance's reference cap now comes from the catalog row's `imageInputs`, which is 30 today; an admin edit above the provider's limit would reach the request unchecked.

**Why.** The server registries were hand copies of the client specs plus `generate`; the catalog cannot drive the server while a second copy decides what runs.

**Rejected.** A family key (`video:kling`) dispatching on the model id inside the adapter: the spec says an unregistered key cannot be set live, which needs one key per model. Rewriting the adapters to be generic over vendors: not needed to read the vendor name from the row.

**Originated →** [2026-11-23-model-catalog-1b-server.md](../plans/2026-11-23-model-catalog-1b-server.md).

### D562 — Image and video capabilities are typed *(recorded 2026-11-23; refines D552)*

**Decision.** `capabilities` is checked by kind when the catalog loads: an image row against the image limits (`maxReferenceImages`, `maxReferenceSizeBytes`, the optional edge, ratio, multiple, total-size and mask fields), a video row against `maxDurationSeconds` and `imageInputs`. A row that fails is logged and left out of the catalog. A key the build doesn't know is dropped, not refused. Other kinds keep an untyped object (they hold none today). Every seeded row passes, and tests assert it.

**Why.** The route reads limits off the row now; an untyped value would reach the request unchecked.

**Rejected.** Strict objects that refuse an unknown key: a row written by a newer build would vanish from an older one mid-deploy.

**Originated →** [2026-11-23-model-catalog-1b-server.md](../plans/2026-11-23-model-catalog-1b-server.md).

### D563 — One check decides whether a model runs *(recorded 2026-11-23; refines D552, replaces D461/D467's deprecated refusals on the server)*

**Decision.** `runnableModel` (`src/lib/ai-models/runnable.ts`) is used by the image, composite, video and video-edit routes, both avatar image routes and the billed image run: `live` runs; `hidden` runs only when the node already uses that model (its stored `data.modelId`), so an avatar or a script panel, which have no node, cannot start one; `retired` is refused with "This model was retired. Pick another." and its `replaced_by`; `draft`, an unknown id, a wrong kind, and a row whose adapter or provider model name this build lacks are refused with "This model isn't available. Pick another.", never naming the id. A model refused on a route is refused before anything is recorded or reserved. Pages with no node (avatars, panels) refuse a hidden model. The routes keep answering 400. Each route reads the catalog once (`getAiCatalog`, cached), beside its other independent reads. The Upstream preview falls back to the default model for a stored model that may no longer run there. "The node already uses it" means the node's stored model (`data.modelId`); for a video edit it is the model the base take was last edited with, and `data.modelId` only when the take was never edited. Until the browser reads the catalog (plan 1b-ii), a hidden or draft image or video row is still offered in pickers, so do not hide or draft one by hand before then.

**Why.** Status was a column nothing read; "deprecated" lived in two client maps and five routes.

**Rejected.** Sending `replacedBy` in the route's error body: the browser reads the replacement from its own catalog copy (1b-ii).

**Originated →** [2026-11-23-model-catalog-1b-server.md](../plans/2026-11-23-model-catalog-1b-server.md).

### D564 — Trigger tasks read the model from the catalog at run time *(recorded 2026-11-23; follows D561)*

**Decision.** The image, video and voice-preview tasks look the model's row up by id in the catalog when they run and dispatch through the adapter map with its `adapter_key`. They don't check the status again: the route did when it reserved the run. A task uses the catalog row as it is at run time: if an admin changes the row's params, rules or `provider_model_id` between the route's check and the run (up to 60 s of cache), the run uses the newer row, and the reserved credits stay as reserved. A missing row or adapter throws `ModelUnavailableError`; the image task aborts without a retry and its `onFailure` reports the failure, the video and voice-preview tasks report it from their catch, and each report refunds.

**Why.** Every payload already names the model; carrying the spec or key in the payload would add a contract between two separately deployed builds, and the voice preview payload names no model.

**Rejected.** The spec in the task payload (above). Re-checking the status in the task: a run already reserved keeps what it reserved with.

**Originated →** [2026-11-23-model-catalog-1b-server.md](../plans/2026-11-23-model-catalog-1b-server.md).

### D565 — The browser reads image and video models from the catalog *(recorded 2026-11-23; follows D552, D561)*

**Decision.** Every screen that lists, labels, configures or defaults an image or video model reads it from the session's one catalog query, through two lists built from it (`imageModelsFrom`, `videoModelsFrom` in `src/lib/ai-models/model-lists.ts`): every non-draft model in sort order, lookup by id, status and replacement, the offered models grouped by provider for a picker, and the default. A picker offers live models, plus a hidden model on the node that already uses it; a retired model is never offered. The lists are cached per catalog object, so a card's lookup is a map read. `src/app/clients/[id]/layout.tsx` reads the catalog on the server and seeds the browser cache through `ModelCatalogGate`, so no client page waits on its own request; below the gate, `useImageModels()` and `useVideoModels()` always have data. The gate covers every client page, so a failed catalog read, or a catalog with no live image or video model, shows "Could not load the models." on all of them, including pages that show no models; scoping it to the pages that need models is left for the admin screens (Plan 4). The helpers the server and the browser share (avatar params and estimates, panel caps, composite picker, edit limits, presenter rules, param merges) take the list as their first argument; the server builds it from `getAiCatalog()` once per request. Model-specific behaviour keyed by id (`MULTISHOT_MODELS`, `VOICE_PREVIEW_ENGINE`, `VIDEO_EDIT_MODEL_IDS`, the prompt templates) stays in code.

**Why.** A status or label the super admin sets has to show on every screen, and the server already refuses by the catalog (D563): a picker that offered from code could offer what the server refuses.

**Rejected.** A loading state in each picker and focus view: dozens of call sites, each able to get it wrong. A context that loads the list: TanStack Query already owns the catalog. Moving the multishot capabilities into `capabilities`: they describe how our prompts are written for a model, not the model.

**Originated →** [2026-11-23-model-catalog-1b-browser.md](../plans/2026-11-23-model-catalog-1b-browser.md).

### D566 — Defaults are code preferences used while live *(recorded 2026-11-23; refines D565)*

**Decision.** The models new work starts on (`DEFAULT_IMAGE_MODEL_ID`, `DEFAULT_VIDEO_MODEL_ID` in `src/lib/ai-models/default-models.ts`, and the composite, panel and Visualise avatar defaults) stay in code. Each is used only while the catalog has it live; otherwise the first live model in sort order is used. The routes' fallback for a request with no model uses the same rule. Avatars and panels store no model, so no model is ever their own: their pickers offer live models only, never a hidden one, and their defaults start on the live one.

**Why.** Hiding or retiring a default must not leave new nodes on a model the server refuses, and a default column would be one more thing to keep in step for a choice that rarely changes.

**Rejected.** A `default` flag on `ai_models` (a table change for one bit per kind; the sort order already lets the super admin choose the fallback).

**Originated →** [2026-11-23-model-catalog-1b-browser.md](../plans/2026-11-23-model-catalog-1b-browser.md).

### D567 — A node on a retired model opens on its replacement, with a notice *(recorded 2026-11-23; replaces D461/D467's browser fallback)*

**Decision.** When the canvas opens, an Image Gen, Composite or Video Gen node saved on a retired model is moved to the model's `replaced_by` when that is live, else to the default (for a Composite, the composite default while it is live), with that model's default settings, and its old model id is kept in `retiredModelId`. Its focus view shows "This model was retired. Pick another." until a model is picked or the notice is dismissed. The move is saved with the canvas's next change, not on load. A hidden model is left as it is: it still runs on that node (D563). The store is built with the catalog of the moment the canvas mounts; a later catalog refresh does not move nodes already open. The server reads a retired node the same way (`usableModelId` and `withoutRetiredModel` share `replacementFor`), so its prompt preview is in the replacement's format.

**Why.** The spec's edge case: the node keeps its history and is offered the replacement the catalog names, instead of a fixed fallback in code.

**Rejected.** Leaving the node on the retired model until the user acts: its card, prompt node and focus view would each have to treat the retired model specially, and Generate would be refused.

**Originated →** [2026-11-23-model-catalog-1b-browser.md](../plans/2026-11-23-model-catalog-1b-browser.md).

### D568 — The catalog is the only home of image and video model data *(recorded 2026-11-23; completes D552, D561, D565)*

**Decision.** The code model lists are deleted: both `client-models.ts` files, both registries, the provider spec objects and the `params/*` files, and the builders that generated migrations 0077 and 0084. A model's label, params, rules, limits, status and provider model name live only in its `ai_models` row (the Seedream, Seedance and Omni request builders keep a default name for tests; the adapters always pass the row's). Code keeps the adapters (`imageAdapters`, `videoAdapters` and the `generate` functions they call, with the constants those read) and the ids of models whose behaviour is written in code (`src/lib/ai-models/model-ids.ts`: the multishot ladders, prompt templates, voice preview engines and edit models). 0077 and 0084 are frozen by hash; a model change is a new migration or, later, an admin edit. Tests read the rows the migrations leave behind (`seededModelCatalog()`). A task whose model has no row or adapter ends without a retry. Kling takes references when its row's `maxReferenceImages` is above 0.

**Why.** Two sources of a model's data drift; the spec deletes the registries once every caller reads the catalog, and plans 1b-i and 1b-ii moved every caller.

**Rejected.** Keeping the registries as test fixtures: they would drift from the rows the app really runs on.

**Originated →** [2026-11-23-model-catalog-1b-cleanup.md](../plans/2026-11-23-model-catalog-1b-cleanup.md).

### D569 — One guarded path for every model and price edit *(recorded 2026-11-23; follows D552, D563)*

**Decision.** The super admin changes models and prices only through three server actions (`src/lib/actions/ai-models.ts`), and each runs the same pure checks (`src/lib/ai-models/model-edit.ts`) before it writes. Phase 1 edits a model's labels, description, order, status and replacement, and adds or cancels a dated price row. An edited row must pass the catalog's own row check; a model's param names and their types never change through the admin; every price line's condition must name a setting the model has and a value it can take (or a price dimension the estimators add); an image or video model may be live only when this build has an adapter for its key; a replacement must be a live model of the same kind (checked against a fresh read of the models, not the cached catalog) and is kept only while the model is retired; a retired model whose replacement has since left live keeps it until the admin changes its status or replacement; the last live image or video model can't leave live; a model's name and provider name can't be blank. A price row is never edited, starts now or later, can be cancelled only before it starts, and takes only an http or https source address. After a write the action clears the catalog cache on its server; other servers pick the change up within 60 s. A browser tab that is already open keeps its catalog for up to 5 minutes (the query's stale time) and picks the change up on its next refetch or a reload; a run it starts on a model that is now hidden is still refused on the server. A later params editor adds a form on the same path, not new checks. *Amended 2026-11-24 (plan 5b):* an image or video model also can't go live until a price passing its check has started (read fresh for that model, not from the cached catalog), and can't be retired without a live replacement of the same kind.

**Why.** A row that fails its check is left out of the catalog, so one bad edit would make a model vanish everywhere; and code reads params by name, so a renamed param breaks runs silently.

**Rejected.** Editing params, rules and capabilities in phase 1 (the checks are built for it; the form comes later). A free JSON editor (it bypasses the param-type and price-condition checks).

**Originated →** [2026-11-23-model-catalog-4-admin.md](../plans/2026-11-23-model-catalog-4-admin.md).

### D570 — The admin sees rows the catalog leaves out *(recorded 2026-11-23; refines D552)*

**Decision.** The admin pages read `ai_models` directly and run the row check themselves, so a row that fails it is listed with "Fails its check" and its problems, and can be fixed through D569's path when the problem is in a field that path edits (labels, description, order, status, replacement); the edit starts from the stored row, not the catalog's copy. A problem anywhere else (settings, rules, limits, adapter) is fixed by a migration, and a save on such a row says so. The models list's month figures come from one SQL function, `ai_model_month_stats` (migration 0085): runs, provider cost, credits charged and unpriced runs per model, where unpriced means no price row or a bill with meters the row did not price.

**Why.** The catalog drops a broken row with only a log line; without this the admin would see a model disappear and have no way to find out why.

**Rejected.** One query per model for its numbers (performance rule 1).

**Originated →** [2026-11-23-model-catalog-4-admin.md](../plans/2026-11-23-model-catalog-4-admin.md).

### D571 — Margin and rounding are dated settings rows *(recorded 2026-11-24; follows D552, D569)*

**Decision.** How a run's USD cost becomes credits is read from `credit_settings` (migration 0086): dated rows with a margin (0–200%) and a rounding step (1, 5 or 10), never edited, cancellable only before they start, changed by the super admin through checked actions. The credit rate (1 credit = $0.001) and rounding up stay in code: the rate changes what every credit an agency holds is worth, so it changes only with plan prices, and rounding up keeps a run from charging below its cost. The rows load with the model catalog and reach the browser in the same payload. One function, `creditsFromUsd(usd, settings)`, does the sum; an estimate or reservation uses the row live now, completion uses the row live at the run's `created_at`, so a run is charged with the settings live when it started. The seeded first row is today's behaviour (margin 0, step 5). A change starts at least 2 minutes after it is saved and can't be cancelled in its last 2 minutes, so every server has the row before any run uses it. Prices use the same 2-minute lead (migration 0088, D572): a future price can't be cancelled or replaced in its last 2 minutes, and one set to start sooner is moved out to 2 minutes (a price live at once stays allowed, since a run records the price row it used).

**Why.** Margin and rounding are business decisions like prices and should not need a deploy; small runs pay a lot for a step of 5 (a $0.0059 image is 10 credits), so the step must be tunable.

**Rejected.** A `credit_settings_id` on every generation (the time of the run already identifies the row, since rows are never edited and only future rows can be cancelled). An editable credit rate.

**Originated →** [2026-11-24-credit-settings-5a.md](../plans/2026-11-24-credit-settings-5a.md).

### D572 — The model admin follows prototype v3, with server-checked changes *(recorded 2026-11-24; refines D569, D570, D571)*

**Decision.** The super-admin Models list, model page, change-prices flow and Credits page follow the approved prototype v3 ([2026-11-24-model-admin-v3-design.md](2026-11-24-model-admin-v3-design.md); the prototype is in OneDrive, `Documents\CreativeOS\ModelPricing`). The server owns every rule the screens show:
- Replacing a scheduled price (migration 0088) and replacing a scheduled credit-settings change (0089) each run as one transaction: the old row is cancelled and the new one added, or neither happens.
- Reordering models, listing the agencies a change affects, and Undo of a change that has already started are server operations with their own checks.
- Every change to the catalog needs a 2-minute lead before it starts: cancelling a scheduled row, replacing one, and adding new credit settings. The server enforces it; the screen only mirrors it.
- Times are typed in IST and shown with the UTC time beside them. Prices are shown at the precision they are stored, with no rounding.

**Why.** The owner approved the prototype's layout and wording, so the screens are built from it and not re-designed per page. A change that fails halfway, or that starts while it is being saved, would charge runs at the wrong price; so the checks live where the data is written, and the lead keeps a change from starting during its own save.

**Rejected.**
- The phase-1 price sheet with one form per price line (the owner rejected it on 24 Nov); its components are removed.
- Guards that exist only in the client. The server checks again, because a stale screen or a direct call skips the client.
- Replacing a row as a cancel followed by an add, sent from the client. The two calls can leave the model with neither row, or with both.

**Originated →** [2026-11-24-model-admin-v3-design.md](2026-11-24-model-admin-v3-design.md).

### D573 — Razorpay is proven with a hidden test top-up before the billing build *(recorded 2026-11-19; originated → `2026-11-19-razorpay-test-top-up-design.md`)*

**Decision:** A `/billing-test` page (only where `RAZORPAY_TEST_PAGE=1`: a developer's machine and the dev deployment) sells one ₹100 pack of 1,000 credits through Razorpay Orders and Checkout. Only the signed `order.paid` webhook adds credits, through `record_razorpay_payment`, which marks the order paid and writes a negative `adjustment` row once. No SDK; settings `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` carry no test or live in their names.
**Why:** It proves checkout, signatures, webhook delivery and idempotent crediting end to end without designing plans, subscriptions or the billing page; a negative adjustment needs no change to `reserve_credits` and ends with the month like the planned top-ups.
**Known effect:** The negative row is also summed by `org_credit_usage` (popover, `/api/me`, Admin "credits used this month") and the daily/monthly/yearly credit history (usage trend chart, which shows a negative day), while the by-type and by-model breakdowns leave it out; the billing build's `grant` type separates it.
**Rejected:** A button in the credits popover (real UI to design; fake-money credits for every owner on staging); a new `grant` ledger type now (belongs to the billing build, rewrites `reserve_credits`); a payment link (skips Checkout).

### D574 — A paying agency's credits are grants that end, used first-ending first *(recorded 2026-11-20; refines D573; originated → `2026-11-20-credit-grants-design.md`)*

**Decision:** Agencies are `managed` (every agency today: the monthly limit, never charged) or `plans` (`organizations.billing_mode`, migration 0091); `plan_type` is always `standard` until custom plans arrive. Every credit a paying agency receives is a row in `credit_grants` with an end date (free, plan, top-up, admin). A run's hold is taken from the grant that ends first (`reserve_credits_v2`, which also says why a run was refused), and settling moves the real cost onto the same grants (`settle_credits`, `refund_credits`). Each function locks the agency row. `reserve_credits` stays until 0092 so the code before the release keeps working while the migration goes first.
**Why:** Free credits (agreed on the 20 November call) end on their own date, so the first phase-1 draft's single balance per period no longer says what is lost when credits end. A running `used` total per grant keeps each hold one short loop over a few rows.
**Rejected:** One balance per period (wrong once free credits end on another date); working out each grant's share from the ledger on every hold (slow, and hard to check without a database to test against); a nightly job that expires credits (an ended grant simply stops counting).

### D575 — Billing answers of 20 November: fixed rupee rate, stop at the first failure, Razorpay invoices *(recorded 2026-11-20; refines D574; originated → `2026-11-19-billing-phase-1-design.md`)*

**Decision:** Plans are priced at a fixed $1 = ₹100 (1,000 credits = ₹100 before margin), stored in `billing_settings` and changed only by Yuvabe, applying from each agency's next payment. A failed charge stops AI runs at the first attempt; paying starts them again. A plan above ₹15,000 a month renews as payment needed until the owner approves Razorpay's request. Razorpay's invoices, with the agency's GSTIN, are the GST invoices. Free credits have no default amount or date. Yearly and 6-monthly plans are deferred.
**Why:** A fixed round rate keeps prices stable and easy to read, and leaves room if the rupee weakens; one rule for every unpaid month (failed or waiting for approval) keeps the blocked state single.
**Rejected:** A live exchange rate (prices change every month without anyone deciding); a grace period after a failed payment (later, as "extra days to pay"); our own invoice numbering.

### D576 — Admin sets and changes an agency's billing any time, every change logged *(recorded 2026-11-20; refines D574, D575; originated → `2026-11-20-admin-agency-billing-design.md`)*

**Decision:** Add an agency chooses Billing: managed by Yuvabe (default, with the monthly limit) or pays for a plan, which may start with free credits (an amount and a last day, no defaults). The agency page gains a Billing tab (the credit limit moves there): change billing with a reason, add credits, give free credits, take back unused credits, move an end date or end now, and the billing log. Each change is one SQL function that locks the agency and writes its `billing_log` row in the same transaction. End dates are days in India time (the next day 00:00 +05:30).
**Why:** The 20 November call: free credits belong with paying agencies, and Yuvabe must be able to change any of it at any time with a record of who and why.
**Rejected:** Free credits on managed agencies (they are never charged, so there is nothing to lead into); writing the change and the log in two requests (a failure between them loses the record); a separate billing page outside the agency page (one place per agency).

### D577 — The billing catalog is built for every plan shape before it is used *(recorded 2026-11-21; refines D574, D575; originated → `2026-11-21-billing-catalog-schema-design.md`)*

**Decision:** Migration 0092 adds `billing_products` (plans and top-up packs; `org_id` makes a custom plan), `billing_prices` (one row per interval and currency, explicit amounts before tax, credits per drop, `interval_months` 1 to 36, `credits_every_months` for monthly drops inside longer plans, `valid_days` for top-ups with their own validity), `billing_settings` (planning rate and margins over time), `billing_discounts`, `billing_accounts`, `billing_subscriptions` (one live per agency, `next_price_id` for changes from the next payment) and `razorpay_events`. Prices are fixed once written (a trigger); a change is a new row. Payments record the price, discount, tax, total and rate they were charged with. Credits stay tied to dollars; the rupee rate only suggests prices and checks margins.
**Why:** Quarterly, half-yearly and yearly plans, discounts, custom plans and longer-lasting top-ups are expected; shaping the tables now means later work adds rows and code, not migrations that move live billing data.
**Rejected:** Prices computed from the rate and margin at checkout (prices would move without anyone deciding, and Razorpay plans are fixed amounts); editing a price in place (subscribers would be charged a price they never saw); a separate table per interval; changing credits per run with the exchange rate (owners would see runs cost more without a price change).

### D578 — Admin sets plans and prices, checked against a ₹100 rate and a 15% minimum margin *(recorded 2026-11-21; refines D575, D577; originated → `2026-11-21-plans-and-prices-design.md`)*

**Decision:** ₹100 to the dollar is both the planning rate and the cost rate margins are checked with; a price below a 15% margin shows a warning. Admin › Plans and prices (`/admin/plans`) shows the settings (a change is a new row), plans and top-up packs with their prices, each price's real margin (amount ÷ credits' cost − 1) and the agencies on it. Prices are typed in rupees before GST, with a suggestion at the default margin. A new price hides the old one and moves its agencies to it from their next payment (`admin_add_price`, migration 0093). Only monthly plan prices are offered until piece 5 supports longer intervals.
**Why:** Our real cost is about ₹95 to ₹97 a dollar (market rate plus the card fee), so a round ₹100 sits just above it and the 15% floor absorbs rupee swings and other costs; a visible margin makes a price that loses money obvious before anyone buys it.
**Rejected:** A live exchange rate driving prices (prices would move without a decision); a 1% plan margin (one bad month for the rupee would erase it); editing a price in place (D577).

### D579 — A plan and its price are added and edited in one step *(recorded 2026-11-21; refines D578; originated → `2026-11-21-plans-and-prices-design.md`)*

**Decision:** Admin › Plans and prices shows plans and top-up packs as cards that look as owners will see them (price per month, GST, credits, description), with Admin-only facts below a line (margin, agencies on it, Edit, Hide). Adding asks for name, description, credits and price in one dialog; editing changes any of them in the same dialog, and asks for a reason only when the price changes, saying how many agencies move to it. One function does it in one transaction (`admin_save_offer`, migration 0094). The pricing settings are one line above the plans. The agency Billing tab is one card (billing, then the limit or the credits) with the log below; plan type shows only when custom. The agencies list shows Billing instead of the credit limit.
**Why:** Creating a plan and then adding its price was two steps for one thing, and a plan without a price can't be sold; showing the owner's view while editing removes guesswork.
**Rejected:** Separate "add plan" and "add price" steps (D578's first screen); a price history list on the page (the billing log keeps it).

### D580 — Monthly plans run on Razorpay Subscriptions; the webhook is the only source of credits *(recorded 2026-11-21; refines D574, D575, D577; originated → `2026-11-21-monthly-plans-design.md`)*

**Decision:** Monthly plans are built before top-ups (top-ups need a plan). Each price row gets one Razorpay plan, made on first use, charging the amount with 18% GST. The owner subscribes (`/api/billing/subscribe`), pays in Checkout, and only the signed `subscription.charged` webhook records the payment and writes the month's `plan` grant, ending with the paid period (`record_subscription_charge`, migration 0095). Every webhook is stored once in `razorpay_events`; a processed one is skipped and a failed one is answered 500 so Razorpay retries. `subscription.pending`/`halted` set the plan `payment_due`, and `reserve_credits_v2` refuses runs with `payment_due` (stop at the first failure, D575). Cancel stops at the cycle end; change moves to the new Razorpay plan at the cycle end and lands with the first charge on it. Until piece 6, the hidden `/billing-test` page drives it; Admin's Billing tab shows the plan line.
**Why:** Razorpay's Plans and Subscriptions APIs work in test mode now, so the recurring path can be proven with test cards while UPI waits on Razorpay; deciding credits only from signed webhooks keeps a closed tab or a forged call from changing a balance.
**Rejected:** Top-ups first (no one could buy one); our own scheduler charging saved cards (Razorpay already retries and handles mandates and the ₹15,000 approval); granting credits from the browser's Checkout success.

### D581 — A top-up is one Razorpay order whose credits end with the plan month *(recorded 2026-11-21; refines D574, D580; originated → `2026-11-21-top-ups-design.md`)*

**Decision:** An owner on a running plan (`active`, or `cancelling` with a paid month left; not while a payment is due) buys a top-up pack as one Razorpay order charged with GST (`/api/billing/topup`). Only the signed `order.paid` webhook adds credits: `record_razorpay_payment` (replaced in migration 0096) writes a `topup` grant ending at the plan's `current_period_end`, or after the price's `valid_days` when set, or in 30 days if the plan's month has already ended so a paid top-up is never lost. The test top-up keeps its adjustment until it is removed.
**Why:** Top-ups ending with the plan month was agreed with Anupama; reusing the order path proven by the test top-up keeps one tested route for one-time payments.
**Rejected:** Top-ups without a plan (they would need their own validity, which is later); losing a top-up paid in the moment a plan ended.

### D582 — Owners manage billing in the product; members only hear that runs are paused *(recorded 2026-11-21; refines D574, D580, D581; originated → `2026-11-21-owner-billing-design.md`)*

**Decision:** Owners of paying agencies get a Billing link, a one-line workspace bar (free credits and their end, pick a plan, payment due, used up, 80% used), `/billing` (plan with change and cancel, credits by kind with ends, top-ups, payments) and `/billing/plans` (the same card face as Admin), and credits left in the profile popover. Members get one line only while runs are paused, telling them to ask the owner. Refused runs carry their reason: the server's 402 message is the members' wording for it (`creditLimitError`), and the browser swaps in the owners' wording for owners (`creditRefusalMessage`). `/api/me` carries a billing summary (numbers for owners, paused-or-not for members). Shared pieces keep one look: `PlanCardFace`, `CreditGrantList`, `useBillingCheckout`.
**Why:** The owner must always know what they have and what to do next, from any screen, without opening Billing; members must not see money, only that a run is paused and who can fix it.
**Rejected:** Adding a `reason` field to every 402 body (20 routes and their shared error helper; the message carries it instead, and old screens still read well); a separate billing request from the header and bar (the summary rides on `/api/me`); showing members credits.

### D583 — Owners see who used what, from what was charged *(recorded 2026-11-21; refines D582; originated → `2026-11-21-usage-by-design.md`)*

**Decision:** Billing shows credits used this or last month (calendar months, India time) by member, client or canvas, each row opening to its runs, 20 a page. The sums come from `generations.credits_charged` (the settled cost) through `org_credit_usage_by` (migration 0097, with an `(org_id, created_at)` index); runs off a canvas are one row. Read through TanStack Query (`usageKeys`): two calls per view, two per opened row.
**Why:** Agreed on the 20 November call (owners see usage down to each generation); charged credits match the balance, and grouping in the database keeps the page at a fixed number of calls however many runs there are.
**Rejected:** Summing ledger rows (they need the same join and include holds still running); estimates; a separate usage page (it belongs beside the credits it explains).

### D584 — Admin › Payments shows money across agencies; the agency's Billing tab is where it is changed *(recorded 2026-11-21; refines D576, D580; originated → `2026-11-21-admin-payments-design.md`)*

**Decision:** A Payments page in the Admin section nav: paid this month (GST included, test payments left out), payments due, plans renewing in 7 days, recent failures; "Needs a look" lists due payments first, then plans renewing or ending soonest; then the last 50 payments. Every agency links to its Billing tab. Three bounded reads in parallel.
**Why:** Yuvabe needs one place to see which agencies are paused for payment and what came in, without opening each agency.
**Rejected:** A payment-link button now (Razorpay already retries and asks the owner; a link of our own needs its own reconciliation, later); per-agency usage here (each agency's Generations tab and the owner's Who used what already show it).

### D585 — Failed payments: pay from Billing, states only move forward, Razorpay checked hourly and nightly *(recorded 2026-11-21; refines D575, D580, D582; originated → `2026-11-21-failed-payments-design.md`)*

**Decision:** A due payment shows **Pay now** on Billing, which opens Razorpay's hosted page for the subscription (retry the card, a new card, UPI or a bank mandate); paying sends `subscription.charged` and the plan and its credits come back. Billing shows the date the plan ends if unpaid: plans unpaid for 30 days are ended by the nightly check. Cancelling while due ends the plan now; changing plan while due is refused. Plan states only move forward (`set_subscription_status`, `record_subscription_charge` replaced in migration 0098, with `payment_due_since`). Two Trigger.dev schedules reconcile with Razorpay: hourly for top-ups unpaid after 15 minutes, nightly for every live plan (missed charges oldest first, status, the 30-day end).
**Why:** Researched practice (Stripe, Paddle, Chargebee, Razorpay docs): let the customer pay in the product, give a final date, end after the recovery window, treat webhooks as at-least-once and unordered, and reconcile. Razorpay disables a webhook after 24 hours of failures, so a missed event must be found by us.
**Rejected:** A 7 to 14 day grace period with access kept (common, but D575 stops runs at the first failure; left for Cyril to revisit); a "resume" call (Razorpay resumes only paused subscriptions); trusting webhooks alone.

### D586 — New credits and plan changes reach the owner live *(recorded 2026-11-21; refines D582, D585; originated → migration 0099)*

**Decision:** The profile popover's one channel (`profile-credits:{org}`) also listens for INSERTs on `credit_grants` and any change on `billing_subscriptions` for the agency (published in migration 0099, received by owners through their read policies), and re-reads `/api/me` once per burst (800 ms). The popover's live count restarts from fresh figures, so a refetch never counts a run twice.
**Why:** After paying, the owner should see the credits and the bar change without reloading; before this only spending moved the numbers.
**Rejected:** Listening to grant UPDATEs (every run updates its grant's used total, which would refetch per run, against performance rule 1); a second channel (rule 3); polling.
**Added 2026-11-23 (owner-login browser check):** the Billing page is rendered on the server, so it re-renders once (`router.refresh`) whenever the header's billing figures change; before, it kept old credits while the header showed new ones. Free credits are dated by the soonest end among free grants that still have credits, not an emptied one. A grant whose credits were all taken back (0 of 0) is left out of the credit list on both screens; the billing log keeps it. A super admin viewing as an agency receives none of these live events (the read policies check real membership); testing live updates needs the owner's own login.

### D587 — One Add credits action, free or extra chosen inside it *(recorded 2026-11-23; refines D574, D582; originated → `2026-11-20-admin-agency-billing-design.md` §3)*

**Decision:** The admin Billing tab has one **Add credits** button. Its dialog starts with a switch, **Free credits / Extra credits**, with a line saying what the owner will see, then the amount, last day and reason. The switch starts on Free credits when the agency has no paid plan and on Extra credits when it has one. The grant kinds (`free`, `admin`) and the database are unchanged; `admin` grants are labelled "Extra credits" everywhere.
**Why:** Both kinds have the same fields, cost the agency nothing and are spent by end date; they differ only in what the owner is shown (free credits drive the "pick a plan" nudge and the "free credits ended" refusal). Two side-by-side buttons for one action made the admin guess which to press; the agency's state predicts the right one almost every time.
**Rejected:** Keeping two buttons (same action twice); dropping the choice and inferring the kind from the plan alone (hides a decision the admin sometimes needs to make, such as extra credits during a trial); one kind only (loses the trial nudge, or nudges agencies that already pay).

### D588 — Billing lists that grow are paged, never cut off *(recorded 2026-11-23; refines D582, D583, D584; originated → migration 0100)*

**Decision:** Every billing list that grows with time shows one page and lets you step through the rest: an agency's billing log (10 a page, with "N changes"), the owner's payments (10), Admin › Payments (25, "All payments") and the admin agencies list (25, after search and sort). Page 1 is rendered with the page; older pages come from one route each (`/api/admin/orgs/:id/billing-log`, `/api/billing/payments`, `/api/admin/payments`) through TanStack Query, one counted, ranged read per page. Billing's history lists share one pager (`HistoryPager`, "Page X of Y · Newer / Older", the one Who used what already had); the agencies table keeps the app's table `Pagination`. Admin › Payments' "Needs a look" lists only plans that need a person (payment due, or ending within 7 days); renewals are an exact count. Migration 0100 indexes each read for its filter and newest-first sort.
**Why:** The billing log and payment lists either grew without end (a long page) or silently dropped older rows (the last 50 log entries, the last 24 payments), so an owner could lose sight of an old invoice and Yuvabe of an old change. "Needs a look" listed every renewal, which at hundreds of agencies buries the few rows that need action, and its count stopped at 100.
**Rejected:** Infinite scroll (no sense of how much there is, and the page below can't be reached); a "show more" that keeps appending (the page grows again); a bigger limit (the same cliff, later); paging Page 1 in the browser too (a request on every load for data the server page already has).

### D589 — One Razorpay webhook per environment; live keys only where RAZORPAY_LIVE=1 *(recorded 2026-11-23; refines D573, D580, D585; originated → `docs/auth-production-migration.md`, "Razorpay setup for each environment")*

**Decision:** Every environment calls the same route, `/api/webhooks/razorpay`, through its own webhook in the Razorpay Dashboard: dev and staging in test mode, production in live mode (the only live webhook). Each has its own secret, an alert email and the same 8 events. A local machine gets a webhook through a tunnel only while testing. `RAZORPAY_LIVE=1` is set in production alone, in the app and in Trigger.dev: live keys are refused without it and test keys with it, so a wrong key stops payments with a logged reason. After the production database is copied into staging, the live-mode Razorpay ids (plan, customer, subscription, unpaid orders) are cleared on staging by the SQL in the migration doc.
**Why:** Razorpay keeps test and live keys, webhooks and secrets apart, so each environment needs its own webhook. Test mode is shared, so dev and staging each receive the other's events; the handler already ignores orders and plans it doesn't have, so this is harmless. The settings have the same names everywhere (D573), so a key pasted into the wrong environment would otherwise charge real cards on staging or run production on test money without any sign. Copied live-mode ids make subscribing fail on staging and fill the nightly check with errors.
**Rejected:** A second Razorpay account for staging (more KYC and dashboards for no gain over test mode); one test-mode webhook shared by dev and staging (one address can't serve both); telling the mode from the key alone (nothing would catch the wrong key in the wrong place); separate setting names per mode (D573 keeps one set of names); a queue in front of the webhook (the handler answers well inside Razorpay's 5 seconds).

### D590 — Admin › Agencies leads with what needs Yuvabe, on one page *(recorded 2026-11-26; refines D543, D588; originated → `2026-11-26-agencies-redesign-a-v3.html`)*

**Decision:** The agencies list shows every agency on one page as a table: the agency (a link) with its owner's email under it, Needs attention, Billing, Credits this month and Activity (last run, clients and people). Each row has at most one issue, the most urgent: payment due, then the owner hasn't joined (or there is no owner), then free credits ending, then 80% or more of the credits used, then quiet for 30+ days (only for an agency that has run before). Needs attention is the default sort. Each issue has one fix on the row that opens an existing action: the agency's Billing tab, Copy invite link (Resend once the link has expired) or Invite an owner. Search covers name and owner email, chips filter with counts that follow the search, headers sort, and the keyboard moves between rows. The page loads in one round of parallel reads; migration 0101 adds `admin_agency_activity()` for the owner's email, people and last run of every agency in one call. If that call fails, the list still shows, with those values as "—". Any other failed read shows "Couldn't load agencies" with Try again.
**Why:** The old list showed clients, billing mode and created date, so finding the agency that needed a call meant opening each one. The few that need a person should be at the top, with the reason and the fix on the row. A list of up to about a hundred agencies fits one page, and searching, filtering and sorting it in the browser needs no request.
**Rejected:** Keeping the 25-a-page table from D588 (at this size the filters already narrow the list, and a pager only hides rows); a status column per issue (wide, and most cells empty); a fix button that appears on hover (missed on touch, and the row jumps); reading owner emails and last runs per agency (a call per row, against performance rule 1); counting never-run agencies as quiet (a new agency is not a lapsed one).

### D591 — Admin › Models is a catalog of cards by kind *(recorded 2026-11-26; refines D572; originated → `model-list-catalog-v2-2026-11-26.html`)*

**Decision.** The super-admin Models list is a catalog: one section per kind (Video, Image, Text, Audio & lip sync, Other), each with a one-line summary ("6 live · 231 runs · $118.99 this month") and a Picker order button, and one card per model. A card shows the name (the link to the model page), a badge only when the model is not live, the provider, the credits for a typical run (one run at the picker's default settings) with those settings under it, and, smaller, what the provider charges us at the cheapest setting. Its footer appears only for something different: a draft's Add prices, a scheduled price change given in credits ("−31% · 560 credits from 3 Dec", worked out from the scheduled price at the credit settings live now), "Price changed" within 14 days, and this month's runs and cost when there were any. Hidden models are softer and last in their kind; retired models are folded at the end. Needs a look shows only when something needs it, one line and one action each; a price change also says what a typical run goes from and to. The toolbar has search (name, provider or kind, retired included), "Show: Everything / What agencies see" (live models in picker order, with no costs, usage or Needs a look), "Order: Picker / Most used" (this month's cost) and kind chips that jump to their section. On a phone each card is a short row with the credits on the right. Money and prices are rounded for reading (two significant figures, cents, "<$0.01"), with the exact stored value on hover; this refines D572's rule of showing prices unrounded, which still holds on the model page and in every change flow. Picker order uses the same order list and server action as the model page. The page reads the same four queries in parallel as before.

**Why.** The table put six columns of equal weight side by side, so the number that matters when comparing models, the credits an agency pays, was lost among provider prices in different units. Grouped cards make the credits the one number to compare, keep each provider price in its own unit, and leave out what is the same for most models. The kind tabs could not fit at desktop width and showed scrollbars.

**Rejected.**
- Keeping the table with tabs per kind (the tabs scrolled, and every row repeated "None" and "No runs").
- Showing the price range on the list ("up to $0.42 at 4K"); the model page has the full grid.
- Prices at full stored precision on the list (hard to read at a glance; the exact value stays on hover and on the model page).
- A separate reorder screen for the catalog. Picker order opens the order list the model page already uses.

**Originated →** `model-list-catalog-v2-2026-11-26.html` (OneDrive, `Documents\CreativeOS\ModelPricing\sources`).

### D592 — Admin › Plans and prices shows each offer's health; Admin › Payments leads with what needs a look *(recorded 2026-11-26; refines D578, D579, D584, D588; originated → `2026-11-26-admin-plans-payments-credits-directions.html`)*

**Decision.** Plans and prices keeps the owner's card face (D579) and adds what Admin needs under it: the margin and what the credits cost us at today's rate, the agencies on the offer (with how many are ending or have a payment due) and what the active ones pay each month before GST, or for a top-up pack how often it was bought this month and what that brought in with GST. An offer with agencies on an older price says how many and at what price, and "N prices" opens its price history. The pricing settings are one sentence under the title with Change; the settings dialog shows each shown offer's margin at the typed rate before saving. Needs a look lists shown offers under the minimum margin, only when there are any, each with Change the price. "Show: What agencies see" turns the page into an owner's plans page (shown offers only, the owner's step, no costs or counts). Hidden offers are softer and last in their section, and hiding one that agencies are on asks first and says they keep it. Add and edit stay one step with the margin check: what an agency pays with GST, what the credits cost us, the margin, a price at the default margin and a warning under the minimum.

Payments opens with Needs a look: a payment due says what is unpaid, since when, that AI runs are paused and the day the plan ends if it stays unpaid (30 days after it became due); a cancelled plan says the day it ends. Each opens the agency's Billing tab. One line gives this month: paid, what plans bring each month (with GST), plans renewing in 7 days, failed payments and refunds. The ledger fills the width: search by agency, "When: This month / Last month / All time", and tabs All, Paid, Failed, Refunded and Not finished (a checkout started and never paid) with counts that follow the search and the range, 25 a page (D588). Every amount is shown with GST, with the amount before GST under it. A row opens the agency's Billing tab.

What a price change does is said as the code does it. `admin_save_offer` adds a new price, hides the old one and marks the plans on it (`next_price_id`), but it does not change the monthly payment those agencies set up, and a renewal is recorded on the price it was charged at. So agencies already on a plan keep paying their price until they change plan; the new price is for agencies that choose the plan from then on. The edit dialog, the card and the price history say this.

Migration 0102 adds `admin_offer_health(since)` and `admin_payment_totals(from, to, query)`, both grouped in the database, and an index on payments by date that includes started checkouts. Plans reads three calls in parallel as before (catalog, settings, health); Payments reads four (plans that need a look, renewals this week, health, and the ledger's first page with its totals). A failed read shows "Couldn't load" with Try again, never an empty list.

**Why.** The old Plans page gave a count of agencies that mixed old and new prices, no money per offer, and a low margin only as red text on one card. Nothing showed that agencies were still on an older price. The old Payments page gave "Payments due 1" with no amount or end date, no search or date range, never added up failed payments or refunds, and left out started checkouts.

**Rejected.**
- A price list table for Plans (it loses the owner's card, which is how a price is checked by eye).
- A list and detail layout for Plans (an extra click to compare a handful of offers).
- A money overview for Payments with plans each month by plan (the money per offer is on Plans; Payments is about what came in and what needs a person).
- A Plans view inside Payments (agencies on a plan belong to Agencies and Plans).
- A custom date range (this month, last month and all time cover what Admin asks).
- Hiding "Not finished" checkouts until the hourly check gives up on them (they are their own tab, so they never mix with Paid).
- An agency side sheet on Payments (no existing component shows an agency's billing in a sheet; the row opens the Billing tab).
- Saying agencies move to a new price from their next payment (the monthly payment is not changed, so they don't).

**Originated →** `2026-11-26-admin-plans-payments-credits-directions.html` (OneDrive, `Documents\CreativeOS\Credits\sources`), Plans B and Payments A.

### D593 — A changed plan price moves the agencies on it, on Razorpay too *(recorded 2026-11-26; refines D579, D580, D592)*

**Decision.** When Admin changes a plan's price, every agency on the old price moves to the new one from its next renewal, and Razorpay is told. `admin_save_offer` still adds the new price, hides the old one and marks the plans on it (`next_price_id`): created, active and payment due ones, never a cancelled plan (it ends at its period end) and never one whose owner already chose another plan. After the save, the action starts one `move-plan-price` Trigger.dev run (one run at a time); it reads each marked plan again, puts its Razorpay subscription on the new price's plan from the cycle end, and saves the answer once with `record_plan_move`, which logs `plan_move` on the agency's billing log. When Razorpay charges the new plan, `record_subscription_charge` moves `price_id` and clears `next_price_id` as before.

Razorpay changes only a card-paid subscription that is authenticated or active (https://razorpay.com/docs/api/payments/subscriptions/update-subscription/, Subscriptions FAQs). So a plan paid by UPI or a bank mandate is refused for good: `next_price_refused` says why, the agency keeps its price until it changes plan, and Plans and prices lists it in Needs a look by name. A plan with a payment due, a checkout not yet paid, or a call that failed (Razorpay busy, unreachable or failing after two quick retries) is left "not set up yet"; the nightly `reconcile-billing-plans` sets it up once the plan is active. Nothing is sent when Razorpay already has the plan, and a change scheduled to another plan is cancelled first (the docs don't say whether a second change replaces the first), so a re-run, a second price change or the owner's own change always ends with Razorpay on the latest choice. The owner's change goes through the same code, and a move that finds the owner changed plan while it ran puts Razorpay back on the owner's choice.

What people see is only what Razorpay agreed to. The owner's Billing line gives the new price and the day it starts only once the move is set up (`next_price_scheduled_at`), and nothing while it waits or was refused. Admin's Billing card says it moves, isn't set up yet, or stays and why. The card's older-price line, the edit dialog and the price history say agencies move at their next renewal (with the dates), and who can't. Owners get one email when their move is set up, with the new price with GST and the day.

Migration 0103 adds the two columns, a trigger that clears them when `next_price_id` changes, `record_plan_move` and `admin_price_moves()` (grouped, one call on the Plans page).

**Why.** The save marked plans but never told Razorpay, so every renewal was still charged on the old plan, `next_price_id` stayed set forever, and the owner's "Your new plan starts then" was false. D592 made the copy match by saying agencies keep their price; the decision now is that they move.

**Rejected.**
- Grandfathering agencies on the old price (D592's wording): the price change is meant to apply to everyone.
- Calling Razorpay inside the admin's save (many calls; a failure halfway would leave the save half done).
- A table of move attempts (one answer per plan is all Admin needs; the history is in `billing_log`).
- Clearing `next_price_id` when Razorpay refuses (Admin would lose which agencies couldn't move and to what).
- Moving a UPI or mandate plan by cancelling it and starting a new subscription (the owner has to authorise a new mandate; that is their choice to make).

### D594 — Admin › Credits is one card: Now, Next and two disclosures *(recorded 2026-11-26; refines D571, D572; originated → `2026-11-26-admin-credits-simple.html`)*

**Decision.** The Credits page is a title row ("Credits", one sentence, Change credit settings) and one card. **Now** gives the live margin and rounding and since when (or that the defaults are in use when no row has started). **Next** gives the first change that hasn't started: from when in IST with UTC, what changes, what it does to one typical run ("A typical Kling 3.0 Omni run goes from 560 to 620 credits") and how many more or fewer runs the credits agencies hold buy, with Cancel beside it; or "No change scheduled." The run named is the typical run of the model with the most runs this month, else the first live video model in picker order, skipping runs charged flat. Several changes can be scheduled at once (any start the clash check allows), so Next shows the first and says how many follow, and History lists them all. The footer says 1 credit is $0.001 of what we pay, always, and opens "How credits are worked out" (the sum, the worked example) or History in place under the card, one at a time. Cancel asks first in a short dialog, then the toast offers Undo, which saves the same row again at its start. The change flow is one dialog with the three steps of D572: Settings (margin, rounding and three example runs before and after: the first run of each kind that a change moves), When (unchanged: Now with its warning, or a date in IST with UTC and the 2-minute lead) and Review. Opening the flow while a change is scheduled fills that change in, so saving on its day replaces it (the existing same-day rule). Review shows the example runs, the agencies' month in one sentence, what held credits buy, the warnings (rises of 20% or more, typical runs that rounding pushes up 10 points more than the rest, changes before and after), and every typical run and agency behind "Every model and agency". The agencies' month and held credits are worked out from this month's runs of each model at its typical run, not from an overall ratio; with no runs this month, held credits use the typical runs. The page reads the same four queries in parallel as before. A failed read shows "Couldn't load the credit settings" with Try again.

**Why.** The old page put the settings in a summary line, a full typical-runs table and a side column of history, so the two things an admin checks (what is live, what is coming) were spread across the page, and a scheduled change was only a line of settings with no sense of what it does to a run. One card with Now and Next answers both at a glance; the full table matters only while deciding a change, so it moved into the Review.

**Rejected.**
- Keeping the typical-runs table on the page (it repeats what the Review and each model page show).
- Allowing only one scheduled change (the server has never enforced it; a new rule would need its own decision).
- An overall ratio for the agencies' month (the per-model sums the Review already had are more accurate).
- Warning when an agency would pass its monthly credit limit (it needs each agency's limit, one more read; left for later).
- The Settings step on the page with an edit bar (one dialog keeps the page as it is while a change is being made).

**Originated →** `2026-11-26-admin-credits-simple.html` (OneDrive, `Documents\CreativeOS\Credits\sources`).

### D595 — A plan paid by UPI or bank mandate moves to a new price only when the owner approves it, or it ends *(recorded 2026-11-26; refines D580, D585, D593)*

**Decision.** When a price change can't move a plan because Razorpay can't update a UPI or bank mandate subscription (D593's refusal), the owner is asked to approve the new price. The plan gets an end date: the first renewal at least 7 days after the ask, so a renewal sooner than that runs once more at the old price (`ends_unless_approved_at`, set by `record_plan_move`; a later price change can only move it later). Approving creates a second Razorpay subscription at the new price with `start_at` on that date; Checkout authorises it with a ₹5 check that Razorpay refunds. It is stored as a `billing_subscriptions` row with the new status `scheduled`, beside the live plan: the "one live plan" index leaves `scheduled` out and a second index allows one `scheduled` row per agency. `subscription.authenticated` (and the nightly check, for a missed webhook) records the approval once (`record_price_approval`: `approved_at`, the live plan's `next_price_id` cleared, `price_approved` logged). The old subscription is cancelled at cycle end only once its final cycle is running (Razorpay's cycle-end cancel covers only the current cycle), from the nightly check or straight after the refusal when the end date is this cycle's end, whether approved or not, and the end date follows the cycle Razorpay actually runs. On the start date the approval's first charge (`record_subscription_charge`, or `subscription.activated`) makes it the plan and ends the old row in the same transaction; a first charge that fails follows the normal payment-due rules on the new subscription. Not approved by then: the plan ends at that renewal, `price_not_approved` is logged and unfinished approvals end with it (trigger `billing_subscriptions_on_end`, for every way a plan ends). Owners get an email when asked and one reminder 3 days before (sent once, `approval_reminded_at`); Billing shows "Approve new price" until approved or ended, then "New price approved". Admin › Plans and prices names the agencies asked, the price and their end dates; the agency's Billing card says waiting, approved or ended without approval. Owner cancels or changes plan meanwhile: the approval subscription is cancelled at once (a created or authenticated subscription can't wait for cycle end) and the end date cleared. A newer price before approval: the unfinished approval is cancelled and the owner is asked again with the newest price; an approved one is kept and is itself moved (and, paid the same way, asked) from its own first renewal. Plans 0103 had already refused are asked again by the next run. Copy never names the payment service or promises UPI (Razorpay hides UPI above ₹15,000 a debit). Migration 0104.

**Why.** D593 left UPI and mandate agencies on the old price for good, so a price rise never reached them. Razorpay can't change those subscriptions, and a new mandate needs the payer's own authorisation, so the only way to the new price is the owner approving it; a plan that keeps charging the old price indefinitely isn't an option. Seven days' notice is the least that's fair for a change the owner must act on.

**Rejected.**
- Keeping UPI and mandate agencies on the old price (D593's outcome): the price change is meant to apply to everyone.
- Cancelling the old subscription and asking for a new one at once (an immediate charge and a gap if the owner is late; the paid month is lost).
- Cancelling at cycle end as soon as the owner is asked (Razorpay's cycle-end cancel only covers the cycle running now, so an earlier call would end the plan too soon).
- A separate approvals table (the approval is a subscription with its own lifecycle; it belongs in `billing_subscriptions`, linked to the agency by the one-scheduled index rather than a `replaces_subscription_id` column).
- Letting the approval start the day of the change with less than 7 days' notice.


### D596 — Owners are emailed when credits run low and 3 days before free credits end *(recorded 2026-11-27; refines D574, D582)*

**Decision.** The hourly billing task (`reconcile-billing-orders`, after the top-ups) sends paying agencies' owners two emails. *Credits running low*: Billing's own "low" state (`summarizeBilling`, 80% or more of the open credits used, `LOW_CREDITS_SHARE`), with what is left, when the soonest credits end, and a top-up or a bigger plan when a plan is running (top-ups end with the plan month), otherwise "pick a plan". Sent once per credit period: `organizations.low_credits_warned_at` records the send, and credits that arrive after it (a renewal, a top-up, credits Yuvabe adds: an open grant whose `greatest(created_at, starts_at)` is later) let it warn again for the new total. *Free credits ending*: a free grant with credits left, ending within 3 days, on an agency with no live plan (no subscription active, cancelling, payment due or scheduled), once per grant (`credit_grants.ending_warned_at`); a grant given with less than 3 days left gets nothing (the welcome email told them). Managed agencies get neither. One read finds both for every agency (`billing_owner_emails_due`, with the open grants, the live plan and the owners' login emails); each send is claimed in SQL before it goes (`claim_low_credits_email` compares with the value read, `claim_free_ending_email` takes a null), a failed send gives the claim back for the next hour, and each email sent writes one `owner_email` row to `billing_log` ("Told the owner credits are running low (82% used)"). Migration 0105.

**Why.** An owner should hear that runs are about to stop before they stop, and a free trial shouldn't end in silence. The scan is hourly and set-based so nothing is added to each run's charge, and one column per agency and one per grant are all the state needed: Admin's history of the sends is in `billing_log`.

**Rejected.**
- Checking after every run's charge (work per run, and a burst of runs would race to send).
- A sent-emails table (the only questions are "told for this period?" and "told for this grant?", one value per row; history is in `billing_log`).
- Storing the credit total the warning was for (the total also changes when a grant ends or credits are taken back, which isn't new credits; the arrival of new credits is the period boundary).
- Warning agencies on free credits without a plan at 80% (Billing shows them "free", not "low"; their notice is the free-credits-ending email).

### D597 — The owner's Usage page is an overview, and every number on it comes from the credit ledger's charges *(recorded 2026-11-27; refines D582, D583; originated → `UsagePage/sources/2026-11-27-usage-page-directions.html`, direction B)*

**Decision.** `/billing` is the owner's **Usage** page for every agency (the top-bar link says Usage). Direction B, "Overview": the title with one period (This month / Last month, India calendar months); at most one notice with one action (a due payment with Pay now, a price to approve, no credits or free credits ending with See plans, credits used up or running low with Top up; a managed agency near or at its limit, with no action); four numbers (a paying agency: credits left, used in the period, daily pace, lasts until; payment due: runs paused, the amount due, used, credits waiting; managed with a limit: left this month, used, pace, lasts until; managed with no limit: used, last month, pace, runs); then daily use as a bar a day split into video, image, voice and sound, and writing (pick a kind to pick it out, pick a day for its numbers), spend by kind of work and by model side by side, and the top five members, clients and canvases. See all opens every row in a side panel; any row opens its runs there (who made each, on which canvas of which client), a page at a time. A side column holds the plan, the credits ending first, top-ups (only while a plan runs) and the newest payments with See all; a managed agency's side column is one note on how its credits work. Daily pace is the last 7 days' charges ÷ 7 and "lasts until" is credits left ÷ pace, against the renewal, the free credits' end or the 1st; both are computed on each render, nothing stored. Run types map to the four kinds in `src/lib/billing/usage-kinds.ts`. One read per period (`org_usage_overview`, migration 0106) and one per page of runs (`org_usage_runs`); this month comes with the page, in parallel with the agency, and a paying agency's billing follows in one `Promise.all` as before.

Every number comes from the ledger's `consumption` rows (`credit_transactions`), joined to the run for its kind, model, member, client and canvas. A charge whose run was deleted later shows as **Deleted work** (it can't be opened). So the four numbers, the chart and every breakdown add up to the same total.

**Why.** The old page showed what was left but not how fast it was going or what it went on, and buying was louder than knowing. The two sources it used disagreed: on dev the managed card's "used this month" (`org_credit_usage`) read 1,43,648 and Who used what (`org_credit_usage_by`) 1,41,985. The view sums every ledger row by UTC month, the breakdown summed `generations.credits_charged` by India month. Deleting a node, canvas, avatar or script deletes its generations (cascade) but the ledger keeps the charge with `generation_id` set null (0028), so the breakdown loses every deleted run's credits. The view also counts the holds of runs still running, and the two months start 5½ hours apart. Reading the ledger's settled charges for everything keeps deleted work in the total and leaves holds out, so the page always adds up.

**Rejected.**
- Directions A (answer first, one column) and C (tabs): B was chosen.
- Plan-month periods for paying agencies: earlier plan months would have to be found from the plan grants' dates, and a calendar month is the same for both kinds of agency; plan dates show as "lasts until" against the renewal instead.
- Summing `generations.credits_charged` (today's breakdown): misses deleted runs, so it never matches what was used.
- `org_credit_usage` for a managed agency's "left": it includes holds and counts by UTC month; the limit check (`reserve_credits_v2`) still uses it, and the page can differ from it by the holds in flight and the hours around the 1st.
- Storing the pace or a forecast: derived on read in a few lines.
- A CSV export of runs: not for now.

### D598 — Forgot password sends our own link, and invite sign-up confirms the password *(recorded 2026-11-27; refines the change-password flow and spec §6.3, §6.7)*

**Decision.** Invite sign-up has a Confirm password field. Change password, invite sign-up and the reset link share one rule (`NewPasswordField`: 8 to 72 characters) and one match check ("Passwords don't match."), in `src/lib/auth/change-password-schema.ts`.

"Forgot password?" on the sign-in page opens `/login/forgot` (with the email typed so far). One email field; the answer is always "If an account exists for that email, we've sent a link to set a new password. It works for 1 hour." The server makes a one-time recovery token with the admin API (`generateLink`, type `recovery`), builds our own link `${APP_URL}/login/reset?token_hash=…` and sends it with the app's own email sender in the invite emails' card layout. No account: nothing is sent. The link is made and sent in `after()`, once the answer has gone, so neither the words nor the time taken differ. The token is never logged.

Opening `/login/reset` only shows New password and Confirm password. The token is checked and used up on submit (`verifyOtp` on the session client, so the person is signed in), after the password passes the rule, then the password is set through the same `setOwnPassword` as change password (which clears a pending must-change flag first), and the person goes to `/` like any sign-in, with the toast "Your password is set." (a one-minute flash cookie read by `FlashToast` in the root layout). A refused token: "This link has expired or was already used." with a button for a new one. If the token worked but the password was refused, the must-change flag is set and the change-password page takes over. Everything after sign-in applies as usual: a person waiting for access goes to onboarding, a removed login has no account for the token to belong to, and an earlier impersonation cookie and "Keep me signed in" choice in that browser are cleared. Both pages sit under `/login`, which the proxy already skips, so they work signed out and signed in.

Limit: one reset email per address per minute, applied to every request whether or not an account exists, kept in the server's memory (each instance its own; loose with several running, accepted at our size). Inside the minute the page says "We've just sent a link. Check your inbox, or try again in a minute."

**Why.** People locked out had to ask Yuvabe for an admin reset. A link from the sign-in service's own email would carry its domain and look, and its verify URL is used up the moment an email scanner opens it; our link opens a form and uses nothing until it is sent. The sign-in service's email limits don't apply because it never sends this email, so the app keeps its own wait. A minute per address in memory stops one inbox being flooded, which is the only harm the form allows: the link reaches only the account's owner.

**Rejected.**
- The sign-in service's `resetPasswordForEmail`: its own email template and domain, and its link is consumed on open.
- Verifying the token when the page opens: link scanners would use it up.
- A different answer for an unknown email, or sending the email before answering: both tell whether an account exists.
- A counter table (`auth_throttle`) with per-email and per-network-address limits: a migration and an RPC for little risk in an invite-only tool, and the network address is unreliable behind a load balancer, where every caller would share one limit.

### D599 — Admin's agency page leads with a summary, and its tabs reuse the owner's screens *(recorded 2026-11-28; refines spec §6.6 and D597)*

**Decision.** Direction A of the agency page redesign (prototype `Admin/shared/2026-11-28-agency-page-all-tabs.html`). The header is the shared `PageHeader`: the agency's initials, its name, and one line with how it stands (Active, Payment due, Cancelled, No plan, Managed by Yuvabe), its owner, when it was added and when anyone last made something. Tabs: Overview, Usage, Billing, People, Clients, Support.

- **Overview:** one notice when something is wrong (a due payment and when the plan ends, credits used up, a managed limit reached), written for Yuvabe; four tiles in the owner's `UsageTiles` (the first two from `usageTiles`, so the numbers match the owner's page, then people with invites waiting and clients with this month's runs); recent activity, the agency's AI runs and billing changes in one list (`recentActivity`, from the first page of generations and of the billing log the page already reads); the plan or managed limit with Add credits or Change limit; the owner.
- **Usage** replaces Generations (an old `?tab=generations` opens it): the owner's `UsageDashboard` with `orgId`, read through `/api/admin/orgs/:id/usage` and `/usage/runs`, without the owner's heading, notice or side column. The old trend chart, breakdown lists and raw generations table are removed.
- **Billing:** the same card (how it is billed, then the limit or the plan and credits), the owner's `PaymentsCard` for this agency (`/api/admin/orgs/:id/payments`), and the change log beside them. A managed limit is one field, empty for unlimited, like the Add an agency popup; the Unlimited / Set limit toggle is gone.
- **People:** the owner's Team list with one more column, this month's credits per person, shown only where `creditsByUser` is passed (Admin).
- **Clients:** a table of who can work on each client, its canvases, this month's credits and when a canvas was last worked on (one read of `canvases.client_id, updated_at` for the agency); Access opens the client's Members panel as before.
- **Support:** visits grouped by day (India time); by default only visits that changed something, the rest folded into "N visits with no changes · Show". Switching to editing and quiet writes don't count as changes.

**Why.** The Overview held three numbers, and every question Yuvabe asks of an agency (is it paying, did a payment fail, how much is left, who owns it, is anyone using it) needed another tab. Reusing the owner's Usage dashboard, tiles, payments card and Team list keeps one look and one set of numbers per concept.

**Rejected.**
- Direction B, a profile column beside every tab: narrows the People and Clients tables.
- Direction C, a health strip with sections: the most at once, and the busiest.
- A last-active column on People: needs a change to `list_agency_people`; left for later.
- Keeping the raw generations table under Usage: model ids and two credit columns repeat what the dashboard says in plain words.

### D600 — After Checkout, the server asks Razorpay at once, and a done dialog follows the payment *(recorded 2026-11-30; refines D580, D581, D586)*

**Decision.** The confirm routes (`/api/billing/subscribe/confirm`, `/api/billing/topup/confirm`) still check Checkout's signature, then ask Razorpay about that one subscription or order and record what Razorpay says (`settleSubscriptionNow`, `settleOrderNow` in `reconcile.ts`), through the same once-only functions as the webhook and the hourly and nightly checks. Only the caller's own agency's subscription or order is looked up; a failure is "not yet", never an error. The answer says `settled`.

The buying screens (Plans, Top up) then open a done dialog: "Confirming your payment" while the agency's billing is as it was before paying (re-read every 2 seconds through the one `/api/me` query, `refetchInterval` stopping once it changes), then what the owner has ("Growth is active", "10,000 credits added", "You have N credits to use"), or after a minute "Your payment went through … You don't need to pay again". Its buttons go back to the page that sent the owner to pay (`?from=`, carried by the credits bar and billing's own links, `safeReturnPath` keeps it inside the app) or to the clients list, and to Usage. The Plans page now re-renders on billing changes like Usage, and its back link reads "← Usage".

**Why.** Credits arrived only with the webhook, a few seconds after Checkout closed, and the page re-read once, too early; if the live update in the header missed it, nothing showed until a manual reload, and the Plans page never re-read at all. Payment providers advise fulfilling from the webhook or a server-side fetch, both through one idempotent function, never from the browser's callback (Stripe "Fulfill orders", Razorpay "Webhooks and fetch APIs" best practices); the browser's word still changes nothing.

**Rejected.**
- Adding credits from the browser's success callback: anyone could call it.
- Waiting only for the webhook or the live update: the reported bug.
- Polling a new endpoint: `/api/me` already carries the billing figures the header shows.

### D601 — Owners are emailed about every change to their credits, free credits included *(recorded 2026-12-01; refines D582, D587, D596)*

**Decision.** The owners get one email per case, each with its own words (`src/lib/email/credit-templates.ts`):

- **Free credits running low.** An agency on free credits alone gets "You've used N% of your free credits" at 80%, asking it to pick a plan. Before, the "free" state hid the low-credits email. Free and extra credits together get the plain low email, which also asks for a plan. It goes once per credit period, as D596.
- **Free credits ended.** A free grant that ended with a credit or more unused, on an agency with no plan and no other credits left to use, gets one email from the hourly check (migration 0107, `ended_told_at`, a 3-day window so old grants are never emailed).
- **Yuvabe's changes from Admin:**
  - credits added (free or extra);
  - a last day moved later or sooner, with both days;
  - credits ended now, with what went unused;
  - credits taken back, with what is left.
  These go from the server action after the answer (`after()`), best effort, logged as `owner_email` in the billing log. Yuvabe's reason is never in an email.
- **A moved end and the 3-day reminder.** Moving a free grant's end clears `ending_warned_at`, so the reminder comes again before the new day. When the new day is within 3 days and the change email went, that email counts as the reminder. End now marks the grant told, and the hourly check sends the ended email if that one failed.

Every date is the last day the credits work. The emails with a date add "Credits work until the end of that day, India time."

**Rules across the emails:**
- **A free trial hears at most three things.** "80% used" goes only while the free credits have more than 3 days left; then "ending in 3 days"; then "ended".
- **A plan started and not paid yet** (`created`: a closed Checkout, or a bank mandate waiting for its first charge) is never asked to pick a plan again. Every plan line becomes "If you've started paying for a plan, its credits are added as soon as the payment goes through", with Open Billing. The two cases can't be told apart, and "pick again" could make the owner pay twice. `planStateOf` in `credit-templates.ts` reads it.
- **All free credits taken back**, before a paid plan, gets the plan line too.
- **A managed agency** can't be given credits (the action refuses), and is never emailed about credits.

**Also in this change:**
- A run refused for too few credits on an agency with no plan says "Not enough credits for this … Pick a plan" (`short`, mapped from the database's `used_up` in `reserveCredits`), not "top up, or wait for your plan's next month".
- A used-up grant reads "Used up", and its Admin actions are off (YUV-479).
- The Usage page says "Credits left", not "Free credits left", when extra credits are among them.
- Admin's Add credits uses "Expires at" with a 14-day default, as Add an agency (`DEFAULT_GRANT_DAYS`).

**Why.** The staging test on 1 Dec 2026 found:
- a free grant shortened to within 3 days was never announced, since the reminder skips grants given less than 3 days before their end;
- free-trial agencies were never told they were running out;
- credits ended or removed from Admin disappeared without a word to the owner.

Billing tools send a notice when a trial's end date changes, with the old and new date. They also re-send the ending reminder for the new date, and show the exact end in the customer's timezone.

**Rejected.**
- One email that says "your credits changed": it can't state what changed, the old and new day, or what is left.
- Sending the admin emails inside the request: a slow or failing email would hold up or fail a saved change.
- A send-log table for the ended email: one time per grant fits a column, as `ending_warned_at` (0105), and the billing log already records each email sent.
- An email when every free credit is used up: the refused run already says so in the app, and the 80% email came before it.

### D602 — An action someone may not take shows disabled with whom to ask, not hidden *(recorded 2026-12-02; refines D538, D585)*
**Decision.** On a screen a person already uses, an action their permissions don't allow stays in place, disabled, with a tooltip naming the permission and to ask their agency owner. It goes through `GatedButton`, which now takes `allowed` and `offReason` for permissions other than the canvas's Generate:
- Mark final (Generate) and Reopen (Visualise) need Approve: "Approving is turned off for you. Ask your agency owner."
- Share / Share again / Move to In review need Share: "Sharing is turned off for you. Ask your agency owner." Move to In review and the other stage moves also need Generate, and say so when that is what's missing.
- The editor's Export menu shows Premiere Pro package disabled without Share, as MP4 already was without Generate.

A cancelled plan works the same way: its Plan card keeps a disabled Pick a plan whose tooltip says nothing more is charged, a plan can be picked once this one ends (the last day it works), and top-ups work meanwhile. The cancel confirm says the same before it is pressed; with a payment due it says the plan ends now (D585).

**Why.** A button that disappears reads as a broken page or a missing feature; people get stuck and don't know whom to ask.

**Not changed.** What a person was never meant to reach stays hidden: Admin, Team and Usage in the header, managing clients, invites, and row menus for rename or delete. Copy link stays hidden without Share: there is no link that person could send.

**Rejected.** Hiding (as D538 did for Mark final): the reason above. A toast on click: a disabled button with a tooltip says it before anyone tries.

### D603 — Models is one screen of three columns; Credits puts History beside the settings *(recorded 2026-12-04; refines D591, D594)*
**Decision.** Admin › Models follows the "Models – browse" design: the kinds down the left with their counts and Retired last, the open kind's models in picker order in the middle (a typical run in credits and this month's runs on each), and the open model's page on the right. The first two columns are the `/admin/models` layout, so they stay put while the page beside them changes model; `/admin/models` opens the first model of the first kind. The search covers every model. "Needs a look" is a "2 need a look" button at the foot of the kinds, opening the same list Plans and Payments show, and each model it names carries a dot ("Needs a look" or "Price change coming"). A kind's "Picker order" sits beside its count. The model page keeps its header, prices and Try a run, with Price history and This month below them.

Admin › Credits shows the settings card with Change settings in its header, "How credits are worked out" as its own card, and History in a side column with the model page's Price history look (the same `ChangeTimeline`). The copy is cut to one line each.

Admin › Plans and prices drops its "Show: Everything / What agencies see" switch (D592), so Models and Plans no longer carry a preview of the owner's page.

**Why.** Moving between models was a round trip to the catalog and back. Side by side, the list stays in view while each model opens. On Credits, the two fold-out panels hid the history and the sum behind clicks.

**Rejected.** Keeping the catalog of cards with a side sheet for the model: the sheet repeats the model page and the cards repeat the list. "What agencies see" and "Most used" in the catalog: the middle column is already in picker order, and the month's runs sit on each row.
### D602 — Each canvas has its own copilot thread, keyed by `canvas_id` *(recorded 2026-11-27)*

**Decision.** A canvas's copilot conversation is stored in `client_copilot_messages` (and its turns in `copilot_turn_traces`), in a new nullable `canvas_id` column with a foreign key to `canvases` that cascades on delete (migration 0108, not yet applied). The thread kind stays a small closed set, `onboarding` or `canvas`; a pairing check makes a canvas thread always carry a `canvas_id` and an onboarding thread never. The unique opening-message index is rebuilt on `(client_id, thread, coalesce(canvas_id, zero-uuid))`, so each canvas gets one opening and onboarding keeps its own. Everyone who can open the canvas sees its thread.

**Why.** The id is a real foreign key, so deleting a canvas deletes its thread and no code parses a name to find a canvas. The same tables mean the script's thread and a canvas's can be combined later without moving rows.

**Rejected.** A thread name per canvas (`canvas:<id>`): no foreign key, and the id has to be parsed back out. A separate table: it would block combining with the script's thread later.

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D603 — Canvas changes are instructions the editor applies and confirms; a card says "done" only from confirmed results *(recorded 2026-11-27; builds on D514)*

**Decision.** The shared agent loop decides, and each canvas change is streamed to the browser as a small instruction (NDJSON, through one server-only `ndjsonTurn` helper that the KB route shares). The editor applies each instruction exactly once through the canvas store, and confirms the results to the server. A turn confirms only a stored card whose instructions equal its own, compared as canonical (sorted-key) JSON, so a retry or a second turn can't confirm the wrong card. Until then the card reads "Not confirmed on the canvas"; tool results given to the model say "Sent to the canvas", never "done". The copilot rewrites a field only if it was shown that field this turn.

**Why.** The editor saves the whole canvas itself, so a second writer on the server would race it (the D31/D32 autosave bugs). The model must not claim a change the canvas never received, so "done" can come only from the browser's confirmation.

**Rejected.** B: moving the old panel over (no streaming or traces, and a second copilot engine every later ability works around). C: the server writes the canvas in the database (races autosave).

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D604 — The copilot changes a shot's action and a generated prompt, with a once-only Undo; "image for a shot" is a guided run *(recorded 2026-11-27; refines D603)*

**Decision.** The text it may change is a shot's action and a prompt node's generated text. Never the instruction box, and never a prompt that has not been generated yet. The open node's field is shown to the model up to 6000 characters (other nodes' fields up to 1500); a longer field is refused, not cut. A change applies at once and the thread line carries Undo, stored once in `card.undone` so it survives a reload and can't be used twice; Undo works only while the field still holds the copilot's text. "Image for a shot" is a guided run: its code steps write their own thread lines with no model call, worded on the server from the playbook (the browser sends only an exact step label), and each line says whose turn it is ("Your turn: …").

**Why.** Editing shots and iterating on generated prompts is what the panel is for; the instruction box belongs to the person. A line the model never wrote can't claim something the run didn't do.

**Rejected.** A before/after confirmation card for every change (slows the main use). Letting the browser send free text for a guided line (it would reach the thread unchecked). Refusing every prompt over 1500 characters (it would block iterating on a generated prompt).

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D605 — A picture attached in the canvas chat is uploaded under the canvas and used as a reference or looked at, never added on a guess *(recorded 2026-11-27)*

**Decision.** An attached picture uploads under `clients/<id>/canvases/<id>/copilot/` (PNG, JPG or WebP, up to 10 MB; the extension and the content type are both checked and must agree). The agent model sees it as an OpenAI `input_image`. When the person asks for it as a reference, it becomes a File node connected into the target node; a picture with no clear ask gets a question back. Only pictures in the current message can be added.

**Why.** The bucket is public, so a text file named `.png` or a mismatched type must never be stored under an image name. Adding a node the person didn't ask for is hard to notice and undo.

**Rejected.** Refusing pictures for now (overruled by Cyril, 2026-11-26). Adding a File node for every attached picture.

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D606 — The copilot is docked left on the canvas editor; node detail panels open beside it, modal to the canvas only *(recorded 2026-11-27; refines D138)*

**Decision.** The copilot is a panel docked on the left of the canvas editor, open by default; Ctrl+Space folds it, and the old floating copilot is retired. A node's detail panel opens beside the dock through one shared `NodeFocusSheet`, using Base UI `modal="trap-focus"`: it gets no internal backdrop and no scroll lock, Tab stays inside the panel, and a click into the composer keeps its focus (checked in `@base-ui/react` 1.5.0: `DialogPortal.js`, `DialogPopup.js`, `FloatingFocusManager.js`, `useDialogRoot.js`). The dim covers the whole window, and the dock is lifted above it only while a panel is open and drops back under the panel's own dialogs (CSS `:has` on `data-nested-dialog-open`). It keeps D138's z-50 blocker layering; the dock drops below a panel's own dialogs. The canvas area goes `inert` while a panel is open. Escape typed in the dock and presses in it don't close the panel; a node the copilot opens leaves focus in the composer.

**Why.** "Modal to the canvas, not to the copilot": someone mid-sentence in the composer must be able to keep typing, and use Undo, while a panel is open. The full-window dim keeps the header's unsaved-changes confirm from being skipped.

**Rejected.** `modal={true}` (its backdrop covers the dock). `modal={false}` (a click into the composer would close the panel). A dim that starts at the dock's edge (the header's breadcrumb would navigate away unconfirmed).

**Known gap.** Trap-focus `aria-hidden`s everything outside the panel, so screen readers can't reach the dock while a panel is open. Left for QA.

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D607 — In the canvas copilot, "it" means the latest thing talked about, as in spoken language *(recorded 2026-12-01; refines D604)*

**Decision.** Besides the open, selected and mentioned nodes, a turn also puts in play the node the conversation last talked about (`lastTalkedAbout`). To find it, walk back from the newest stored message to the first one that points at a node still on the canvas: a node named with an @handle or as "shot N" (by the person or in the copilot's own reply), or a node a change card touched. The model sees that node's fields, marked "talked about last", so "make it shorter" after "rewrite shot 1" can rewrite Shot 1. The prompt says "it" and "this" mean that node; with nothing talked about yet, they mean the open node, else the selected ones. If the open node is a different one and it is unclear, the model asks. The prompt also says the copilot may say it sent something only when a tool in that turn answered "Sent to the canvas".

**Why.** In manual QA (2026-11-30), after one named rewrite, four follow-ups ("make it shorter", "do it in 10 words") called no tool and still replied "I've sent…". The shot was not in play, so the model could not see it, and the mini model copied its earlier replies. People refer back to things the way they do in speech (Cyril, 2026-12-01).

**Rejected.** Keeping only the nodes the last change card touched (misses a node that was only talked about). Carrying forward everything ever named (an old shot would stay in play). A code check on the reply's wording (fragile; the change card stays the real check).

**Originated →** [2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md).

### D608 — The canvas copilot reads its earlier replies next to what actually happened *(recorded 2026-12-01; refines D607)*

**Decision.** When a turn hands the model its recent history (`modelHistory`, the last 12 messages), every earlier reply of the copilot's own that has words, isn't the opening, and has no canvas change card right after it carries one more line: "(No change was sent to the canvas in this turn.)". It goes on every such reply, whatever the reply's wording says, and the reply's card is looked for in the whole history, not just the window. People see the chat unchanged; the turn's trace shows the line as sent.

**Why.** In manual QA (2026-11-30), a save bug left four replies saying "I've sent…" with nothing sent. After the fix the model kept hedging ("I need to actually change Shot 1's action first", "paste the exact 10-word version"), because it read its own unchecked claims as history. It is the context-engineering rule "keep verified working memory": the change card is the check we already have, so history is replayed with it.

**Rejected.** Reading the reply's wording for claims (fragile). Summarising older turns (compaction): not needed at a 12-message window, kept for when threads grow long. Relying on Clear chat alone (it asks a person to notice bad context and fix it by hand).

**Originated →** [2026-12-01-canvas-copilot-clear-history-design.md](2026-12-01-canvas-copilot-clear-history-design.md).

### D609 — "Clear chat" marks a canvas's thread cleared; it never deletes it *(recorded 2026-12-01; refines D602)*

**Decision.** The canvas copilot's header has Clear chat. After a confirm ("It's cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay."), every message of the canvas's thread gets `cleared_at` (migration 0109). Every canvas-thread read and write skips cleared rows, so they are never shown, read by the copilot, confirmed or undone again, and the next turn stores a fresh opening (the one-opening index ignores cleared rows). The rows and the turn traces stay. Only the session holding the canvas can clear; the action is disabled during a turn, a guided run, or while a node's panel is open (its dialogs sit under the raised dock, D606).

**Why.** A thread can hold context that misleads the copilot, and starting a new topic should be possible. Cyril first chose delete, then kept the rows once evals came up: a change card's outcome (landed, failed, undone) is the label an eval needs, and turn traces are swept after 30 days, so the messages are the only lasting record.

**Rejected.** Deleting the rows (loses the outcomes for good). "Start fresh below a line" with older messages still visible (the thread is never actually cleared). Clearing the onboarding thread too (not asked for).

**Originated →** [2026-12-01-canvas-copilot-clear-history-design.md](2026-12-01-canvas-copilot-clear-history-design.md).

### D610 — The canvas copilot's past changes are replayed to the model as tool calls *(recorded 2026-12-01; refines D608)*

**Decision.** `AgentMessage` gains a `tool` kind (`id`, `name`, `args`, `output`), which the OpenAI adapter sends as a `function_call` and its `function_call_output` (no item id, no reasoning item). `modelHistory` replays each canvas change card as the calls that made it (`replayedCalls`: the tool's name, its arguments with each node by its id (the one form every tool resolves), and "Sent to the canvas. <what the editor reported>." plus "The person undid it later." when undone), placed before the reply the card follows. A card's line never reaches the model as an assistant message. D608's "(No change was sent…)" stays on replies with no card. The Turns view shows a replayed call as a `tool:` line.

**Why.** In manual QA (2026-12-01), "have the 50mm lens added to the shot" called no tool and the reply ended with "Changed Shot 1's action", the change card's own line, word for word. Earlier turns were flattened to text, so the history showed changes as sentences and never as calls, and a model copies the history it is shown. A probe on 2026-12-01 (made-up content) confirmed the API accepts a replayed call from an earlier turn without its reasoning item.

**Rejected.** Keeping card lines as assistant text with a label (still words to copy). Storing the raw response items of every turn (a migration and a second copy of each turn; the card already holds what is needed).

**Originated →** [2026-12-01-canvas-copilot-history-as-tool-calls-design.md](2026-12-01-canvas-copilot-history-as-tool-calls-design.md).

### D611 — A canvas copilot reply that claims a change no tool made is sent back once *(recorded 2026-12-01; refines D603)*

**Decision.** When a turn ends with no instruction emitted and its reply says a change was sent (`claimsSent`: "I've/I have/I sent…", "sent … to the canvas", the prompt's own phrasing, judged a sentence at a time and never on a sentence that negates, offers or sets a condition, so an honest "nothing was sent" reaches the person), `runCanvasTurn` does not pass it on. It records a `claim_check` choice in the trace, clears the streamed words, and asks the model once more with the draft and a note that nothing was sent. A change made on that second ask is emitted like any other. If the second reply still claims a change with no tool called, the reply is "I didn't change anything on the canvas. Tell me what to change and I'll send it."

**Why.** The model chooses each turn whether to call a tool (`tool_choice: auto`), and nothing checked that choice: a false "I've sent…" reached the person with no card under it. D610 removes the cause but cannot be proven sufficient, so this is the net.

**Rejected.** `tool_choice: required` (a question would change the canvas). A classifier call before every turn (a second call each time, and it can misjudge too). More than one retry (a model that claims twice is told what is true instead).

**Originated →** [2026-12-01-canvas-copilot-history-as-tool-calls-design.md](2026-12-01-canvas-copilot-history-as-tool-calls-design.md).

### D612 — After a draft, the script copilot's chips answer the open item its reply ends on *(recorded 2026-12-01; refines D361)*

**Decision.** Once a script has a draft, the chips the model writes on the first-draft turn and on every edit turn are answers to the first item still open (the one the reply's "First: …" line asks), each a complete message that names what it answers. When nothing is open they are edits the person might ask for, as before. When that item is the post date, the model proposes two dates within the seven days after today ("Post date: Thu 3 Dec"), and code adds a chip, "I'll give a date", that puts "Post date: " in the message box without sending. The edit and draft calls are given today's date for this. Prompt version 13.

**Why.** User, 1 Dec: the copilot asked "What's the post date for this reel?" and offered chips for the purpose, the setting and an on-screen text edit. The question is written by code from the open-items checklist; the chips were written by the model, asked only for "edits they might ask for next", so the two never met.

**Rejected.** Chips written by code for every kind of open item (generic, not written for the brand; kept in reserve for kinds the model keeps missing). A second model call after the change is applied, only for chips (a call and a wait on every turn). Choosing several chips at once in this change (it alters the chip every copilot shares; designed separately).

**Originated →** [2026-12-01-script-chips-answer-open-item-design.md](2026-12-01-script-chips-answer-open-item-design.md).

### D613 — The script copilot offers answers grouped by open item, picked and sent together *(recorded 2026-12-01; refines D612, D361)*

**Decision.** At Generate, once there is a draft, the first-draft call and every edit call return `answers`: up to three open items by name, each with two or three answers. Code keeps a group only for an item still open after the change is made (`cleanAnswerGroups`), never for a "To confirm" item, and the screen drops a group again if the person settles its item by hand. A chip in a group selects, one per group; a "Send N answers" button sends every pick as one message, a line each ("Post date: Sat 5 Dec"). The post date's group carries two proposed dates and "I'll give a date", which fills the message box. When groups are offered, the line under the reply points at them ("Pick what fits below, or type your own") and names no single item, and the model is told to ask nothing in its own words. While groups are showing, the copilot's one-tap edits ("Shorten the hook") are left out (user, 1 Dec: "both single and multiple options are coming together"); they come back when nothing is offered by item. A Confirm chip and the avatar chip, which only code offers, stay. Groups are stored with the reply's chips in the existing `client_script_messages.suggestions` column (`{ chips, answers }`; a plain list when there are none). A turn that ends on a before-and-after card offers no groups. Prompt version 14.

**Why.** User, 1 Dec: "the chips should be multiselect so that multiple questions can be clubbed at once". With eight items open, one answer per message is eight round trips. After D612 the reply could still ask one thing in the model's words ("Next: where is this set?") while the line under it asked another ("First: what's the post date?"), and nothing checked that a chip answered an open item.

**Rejected.** Flat chips grouped on screen by the words before the colon (breaks when the model words a chip differently). Groups written by code (generic: no real dates, no proposed purpose). Any chips ticked together with no groups (two dates could be picked). A new column or table for the groups (the chips column already holds a reply's offers). Groups in the brand KB and canvas copilots now (they share only the selected chip's look, `REPLY_CHIP_SELECTED_CLASS`, until they need it).

**Originated →** [2026-12-01-script-chips-grouped-answers-design.md](2026-12-01-script-chips-grouped-answers-design.md).

### D615 — The multishot writers share one core: the shot text is the brief, a storyboard guides *(recorded 2026-12-02, revised 2026-12-03; refines D263, D262, D267, D286, D453, D455, D457, D458, D233)*

**Decision.** The three multishot writers (Omni, Kling, Seedance) are built on one shared core, `multishotCore(modelRules, format)` in `multishot-prompt-generate.ts`. Each model adds only its own rules: Kling its 512-character limit and telling look-alike subjects apart, Seedance the order of a beat's parts and sound marks. The core:
- **One order of authority.** Direction and per-shot orders, then shot text, then reference images (a storyboard included), then production notes, then brand context. A higher input wins a conflict; a lower one may fill what a higher one leaves open. Replaces D455's "the direction outranks everything, the storyboard too" and D453's "the storyboard wins".
- **The storyboard guides.** A panel sets framing, angle and staging only where the shot text is silent; it never overrides the shot text or adds a moment the shot does not have.
- **The shot's own words are kept** (KEEP THE SHOT'S OWN WORDS): exact numbers, must-keep and must-not rules, quality and realism wording, light, lens and depth of field, transitions, the motion and physics it describes, sound, and any reference placeholder the operator left ("Exact car reference-"). Cut last under a length limit.
- **A shot with several moments** (chained moves, listed setups) is kept as one continuous take, in order. Replaces "one dominant action".
- **The writer adds only** a missing camera (steady or one slow move), grounding, and reference names. It adds no actions, physics, sound or style words. The avoid list bans only words it adds; one the shot uses is kept.
- **Voiceover** rules match what the writer is sent: one voiceover across the sequence, an on-screen speaker framed to talk, nobody speaking under a narrator. Replaces the shared `VO_PERFORMANCE_RULES` for multishot (single-shot prompts keep it).
- **Which product a shot means.** When several pictures fit and nothing decides it, the writer keeps the shot's words ("the car") and says so, rather than guess.
- Empty shots and the beat language (English, names kept) are covered.
- **Writer's notes.** The plan schema gains `notes`, filled last: what the operator must check (a shot too short for its moves, an unclear product, a beat cut to fit). Stored on the plan as `writerNotes` on a whole write, kept through a one-shot rewrite, shown above the beats in the focus view.

The prompt is about half its old length (~1,900 words, from ~3,800). Lettering that is part of the product and that the shot names (a badge, a name on the bonnet) is kept; only added graphics are left out. A rule for every shot that a shot text repeats is left out of the beat. Seedance's part order moves the shot's sentences whole, never repeating one. Prompt ids: generate@18, kling@15, seedance@14.

**Writer model: `gpt-6-luna`** (was `gpt-5.4-mini`, `MULTISHOT_AUTHORING_MODEL`). Benchmark, 3 Dec 2026: 10 production Topsel Toyota requests (Omni and Seedance, 1 to 5 shots, 0 to 9 images) replayed with this prompt on four models, plans only, no video. Luna kept the shot text as well as the mini (99% of its words), never wrote reference tokens, caught missing references in its notes (exterior shots asked for with only interior pictures attached; a vehicle reference that was an avatar), and cost about $0.002 a plan against $0.011; median 21 s against 13 s. The mini wrote "reference image N" into beats, restated the rules for every shot with their picture links, and guessed the wrong cars. `gpt-6.1-terra` wrote the best plans ($0.015, 29 s) and is the step up if plan quality needs it.

**Why.** Production, 18 Nov–2 Dec 2026, 240 shots across 6 brands (Topsel Toyota 109): the writer kept a median 41% of a shot's words. Of the shots that asked for each thing, it dropped exact numbers every time, must-keep rules 93%, transitions 87%, realism wording 84%, lens 83%, light 61%. 43 shots chained moves and 22 kept them; every operator placeholder was dropped (8 of 8); 26 shots said "the car" with several attached and the writer guessed; Seedance added sound to 12 shots that asked for none. People repaired it by hand: 83% of prompts edited, 51% of shots had their own shot text pasted back, 97% of videos came from a hand-edited prompt. Users reported the prompt "not taking everything from the shot", and asked that the flow not be restricted by the storyboard. The old prompt also had rules that pulled against each other (one action against chained shots, storyboard against shot text, a per-shot voiceover rule against a sequence-level voiceover), and nowhere to say what it could not decide.

**Rejected.** Sending the shot text to the video model unchanged (loses the reference reading, role handling and graphics rules). Dropping the simple-motion rules (D263's over-narrated motion would return; they now govern only what the writer adds). Patching the old prompt rule by rule (the conflicts were between rules, and it was already ~3,800 words). Letting the storyboard keep priority over the shot text. `gemini-3.8-flash` as the writer: slowest (median 43 s, up to 84 s), kept 74% of the shot's words, and described the product's looks the prompt forbids. Staying on `gpt-5.4-mini`: the rule breaks above, at five times Luna's price. Removing "ultra realistic" from the shared avoid list for single-shot prompts too (those have no operator shot text to defer to).

**Originated →** this entry; analysis in the CreativeOS design folder (Eval, multishot gap report).
### D616 — The operator's direction outranks the multishot writer's own rules *(recorded 2026-12-03; refines D455, D615, D281)*

**Decision.** In every multishot writer's prompt (FOLLOWING THE DIRECTION), the direction outranks the prompt's own rules as well as the other inputs: what the writer adds, what it leaves out, how it uses a reference. Only three rules stand above it: one beat per shot with its cutId, no reference tokens, never writing the voiceover's words. Each kind of order has its own handling:
- An order about what must not happen stays a plain sentence in each beat ("No one speaks."). Replaces D455's "plain positive words".
- An order to follow a reference ("follow this storyboard") ranks that picture with the direction: each beat it covers writes out what the picture shows (framing, who is where, what they do, setting, light). Naming the picture is not following it. The storyboard's "guidance only" rule (D615) gives way when the direction says to follow it.
- An order about style ("make it cinematic") is carried out through concrete camera, framing, lens, light and pace choices in every beat.
- On-screen graphics are written when the direction asks for them in the video.
- An order the writer cannot carry out is followed as far as possible and reported in its notes.

In the user turn the direction moves to directly above the shots (after the voiceover), labelled as outranking everything above it and the shot text. An older node's per-shot orders now have their image chips resolved like the direction's.

**Why.** People reported the writer not taking what the direction gave. Of 224 production multishot versions since 1 Nov 2026, 19 carried a direction (6 distinct). Replayed on `gpt-6-luna` with the D615 prompt, "follow this storyboard" and "should follow [composite]" named the picture and never described it, "make it cinematic" changed nothing, and an infographic direction met the graphics-are-added-later rule. The operators had hand-written what the storyboard showed into those plans. With this change all six were followed: the storyboard's seating, framing and gestures written out, cinematic camera choices made, the infographic described, "no voiceover or dialogue" kept in each beat, and the conflicts noted.

**Rejected.** A separate "follow reference" control per image (the direction already names the image; the writer only had to be allowed to obey it). Turning a must-not order into positive words (the order was lost). Leaving the direction above the production notes and voiceover (it was read before the voiceover rules and lost to them).

**Originated →** this entry.
### D617 — An on-screen speaker looks where the shot says; production notes fill only the shots they fit *(recorded 2026-12-03; refines D615, D458)*

**Decision.** In the multishot writers' voiceover rules, a person with an on-screen line keeps their face visible with nothing over the mouth, but faces the camera only when neither the direction nor the shot text says where they look; when one does ("at the product", "no one looks at the camera"), they look there. In the order of authority, a setting, look or camera note in the script's production notes fills only the shots it fits and is never repeated into every beat; the user turn's label for the notes says the same (extending D458 from camera notes to settings and looks).

**Why.** Madras Sarees café shot: the script gave Alisha a line while the shot had two aunties talk to her, and the operator's hand edit said no one looks at the camera; the speaker rule turned her to the lens. Replayed on `gpt-6-luna`, she now stays in the conversation. The production-notes change was prompted by "inside a dark tech studio" appearing in every Hyryder interior beat; on replay the writer kept it, rightly, since those reels are the studio half the notes describe and their shot texts name the studio. The rule stays as the general form of D458.

**Rejected.** Dropping the on-screen framing rule altogether (a speaking face turned away or covered still reads badly).

**Originated →** this entry.
### D618 — A model a feature switches to is registered and priced in the same change *(recorded 2026-12-07; refines D537, D559, D615)*

**Decision.** Moving any feature onto a model is a model integration, not a constant change: the model gets its `ai_models` row and its `ai_model_prices` row in the same change, by migration, generated from a builder and pinned by a drift test. For the multishot writer's move to `gpt-6-luna` (D615): migration 0110 adds `openai:gpt-6-luna` (text, live) and 0111 its published price ($0.10 / $0.01 cached / $0.50 per million tokens). `runPromptGeneration` takes an optional `tokenPriceModelId`: credits stay the flat prompt price of `PROMPT_MODEL_ID` (D559), and the named model's token rates price the recorded cost. The multishot route names its writer's model. A model with no row records no cost rather than another model's. A test fails when `MULTISHOT_AUTHORING_MODEL` names a model with no catalog row or price.

**Why.** D615 changed the writer to `gpt-6-luna` in code only; on staging and development every multishot run would have recorded its token cost at `gpt-5.4-mini`'s rates (about six times too high), and the catalog would not list the model that ran. Admin can add a price to a model that exists, but adding a model from Admin is not built yet (model catalog spec, phase 1), so a migration is the only way in.

**Rejected.** Adding Luna to the 0082/0083 builders (those migrations are applied; the drift test would rewrite them). Pricing multishot runs' credits from Luna's token rates (D559 keeps prompt credits flat). Adding 0111 to the shared test price list (it shifts the counts the 0078 seed's tests pin; the new tests read the builder instead).

**Originated →** this entry.
### D614 — The market brand search runs as a background job *(recorded 2026-12-04; refines D530, D532)*

**Decision.** `find_brands` no longer waits for the web search inside the copilot turn. It starts a third market job, `market-brands` (Trigger.dev task `trigger/market-brands.ts`, `maxDuration` 600, never retried), under the same per-client lock as `market-fetch` and `market-draft`, and the turn replies at once: "Searching the web for brands to look at. The list will come here in a minute or two…". The panel shows "Searching the web for brands…" as a live status line while the job runs (`marketLive`, read by `loadMarketContext` beside the other two jobs). When it finishes, `runMarketBrands` (`src/lib/journey/market-copilot/search.ts`) puts the intro line and the brands card in the onboarding thread and marks an older waiting list stale. No brand found is said in the thread; a failure is said once (`jobFailedLine`, D518), and the reconcile sweep settles a run that died. Research handed over from a script (D532) starts the same job (`from: "script"` only changes the words), so there is one search path. The search's cost is recorded from the job (D560). No migration: `background_jobs.kind` has no check constraint.

**Why.** Staging, 4 Dec, client "nike": "Research the market" ended in "The copilot could not answer." after about two minutes, with Vercel's "Task timed out after 120 seconds" on `/copilot/kb/turn`. One gpt-5 + web_search call runs 1–3 minutes (the KB website research measured 60–120 s for one site; this one finds and checks up to ten brands' handles), and the turn route's 120 s limit was set when every slow step of a KB turn was already a job. The killed request also lost the paid call's cost record. Performance rule 12: long or paid work runs in the background.

**Rejected.** Raising the route's `maxDuration` (only moves the limit; the search stays tied to the request, with no lock against a second paid search, and every KB turn could then hold a function for minutes). A separate route with a longer limit for the search (most of a job's wiring, with none of its lock, status line or survival of a closed tab). Lowering gpt-5's reasoning effort (a faster search is not a bounded one).

**Originated →** this entry; flow in [2026-11-24-copilot-market-research-design.md](2026-11-24-copilot-market-research-design.md) §4 Step 1.
### D619 — The multishot writer links each picture it names; every picture carries a card written once *(recorded 2026-12-08; refines D233, D232)*

**Decision.** The multishot writer no longer leaves every picture for the operator to attach by hand. Each attached picture reaches it with a handle and a label: what the canvas knows (an avatar's name, a script product, location or storyboard), else a name the operator typed on the node, else the picture's card. A card (`kind`, `name`, `about`) is written once per picture, never asked of anyone: with the prompt where a writer already produces one (Image Gen from a Prompt node, storyboard panels), otherwise by one background call after a Composite or Image Gen output is generated or a file is uploaded, and at the first write that needs it for a picture that has none. A person on a card is always "unnamed person". Each beat returns `mentions: [{ ref, phrase }]`: `ref` is one of the attached handles, held to them by a schema `enum`; `phrase` is copied from the beat's own text. When several pictures show one thing, the beat lists the one that best fits it (angle, framing, setting). Code checks every mention (the phrase is in the beat, it is not a pronoun, an unnamed person is not linked to a personal name, the picture is not a storyboard or sketch), sends the problems back in one retry, drops what still fails with a line in the writer notes, and inserts `@[Label](id)` after each surviving phrase, one chip per person or product per beat. The beat text holds no token, handle or "reference image N"; numbering stays at the send boundary (D272, D308). Single-take motion prompts are out of scope for now. Spec: [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md).

**Why.** D233 stopped the writer from writing tokens because a token it picks fails silently on a paid clip. The writer's identification was not the problem; its writing of positions was. Replayed on 20 real multishot writes from production (8 client accounts, 103 pictures) and on built hard cases, with a second model checking every link against the pictures and their canvas names. With bare `Reference image N`, a Madras Sarees canvas had two women's pictures swapped in both shots (4 wrong links), and two photos only a name tells apart were guessed silently in 4 of 6 writes. With canvas labels, none were wrong or guessed. Uploads and composites have no canvas label ("ChatGPT Image Nov 25….png", untitled composites); a card turns them into "product · Toyota Camry Sedan". Cards that described uploaded people by their clothes let the writer match names to them (3 of 7 writes, one wrong face), so people are never named on a card and code refuses the link. When several pictures showed one thing, canvas labels linked every shot to the same picture (2 of 8 best fit on an 8-shot cream-jar canvas) and cards alone made the writer link none; with the best-fit rule, 22 of 24 links on that canvas and 7 of 9 on a four-lineup car canvas were the best-fitting picture, and a "read the back" shot got the pouch's back picture in 3 of 3 writes. Linking adds about 2 s to a write (16.3 s against 14.5 s on average); a card takes about 2.7 s, written once, off the prompt's path.

**Rejected.** Keeping `Reference image N` with a number as the pointer (the swapped faces above; an out-of-range number has to be caught rather than being impossible). Asking the operator to name every picture (an extra step on every upload, for something a card does). A description of every picture, canvas-known ones included (no better than canvas labels on real canvases, an extra call per picture, and one description called a person's profile sheet a product). Naming people on cards, or letting the writer match a name to an unnamed person. Sending raw node ids as the pointer (36-character ids the writer can slip a character of; the cutId `enum` exists for the same reason). Requiring every attached picture to be mentioned (a person attached but not in a B-roll shot must not be written into it). A fixed sentence added by code when a mention is missing (it reads awkwardly; the roles line, D443, already names every picture sent).

**Refines D233,** whose rule that the writer never writes a token stands; what changes is that a chip it identified is placed by code instead of waiting for the operator. **Refines D232,** where `@`-mentions are the one binding surface: a placed chip is the same stored mention, and the operator can remove or move it.

**Originated →** [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md); test pages in the design folder `CreativeOS/RefMentions/`.

### D620 — A mention says whether it is a thing, a moment of the shot or the shot's whole look; a Composite is labelled from its own history *(recorded 2026-12-08; refines D619)*

**Decision.** Each mention the multishot writer returns carries a `role`. A **thing** is a person, product or place the beat names, linked after its name as in D619. A **moment** is a picture that shows one moment of the shot (its people, product and setting together); its phrase is the beat's words for that moment, at most 12, the chip goes after them, and a shot that passes through several such pictures lists each in order. A **shot** is a picture of the whole shot not tied to one moment; it has no phrase and code opens the beat with "Using @[…] as the exact visual reference:", at most one per beat. A moment's words may contain a thing's name; both chips stay, the thing's first. A generated picture's label gains what code reads from the operator's own words: what it was made from (storyboard panel, avatars, products, locations, pictures) and what it was asked for, first instruction and later edits. A card names a person only when the operator's generation instruction names them, and a person picture made from exactly one avatar is that avatar's person. A card's `person` is one person on their own and `scene` is people doing something somewhere. The writer is told that a styled product or a person placed in a setting is a picture of a shot (the plain product picture is still the thing), that "the reference" or "the exact scene" in a shot's text means the scene picture that fits it, and that a sheet of several frames is listed only as a shot whose text asks to follow it. A scene picture that fits no beat is left out and noted. The generation-prompt lookup also reads a Composite's instruction, which it keeps in `inputs_used`, not `params_used`. A picture nobody named is shown by its card's name wherever the canvas names it (chips, `@` picker, reference strip, inputs, its node's title placeholder), loaded once per canvas and updated from each multishot write's response; a typed title always wins. An image upload is named right after it lands (one request; its title, when empty or made from the file name, becomes the card's name); Composites and Image Gen outputs stay named at their first prompt write, since an edit chain makes a new picture per edit. Spec: [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §10.

**Why.** Operators link Composites by hand in 170 of 329 production multishot prompts (268 chips): as the look of the whole shot, as a moment in the action ("walks into the kitchen counter @C1 and cut to the scene where Kiran opens the pantry cabinet @C2", 26 nodes with two or more in one shot), as a person or product as seen in that scene, rarely as a character with no avatar or a frame sheet. D619's rules had no place for any of these: a scene is not one noun to hang a chip on. Replayed on 30 of those nodes (11 brands) with the operators' chips as the answer, D619 found 22 of 57 links; roles alone 37; roles with history, avatar names, the styled-shot and "the reference" rules 44 (39 of 54 on a second run). No link named the wrong person or product; the links the operator did not make were sibling pictures of the same scene or product, or a replaced Composite at the same moment. Describing a styled product as a scene on the card did worse (40 of 57 twice) and was not kept. Writes took about the same time (20.3 s against 19.9 s).

**Rejected.** One "based on" picture per beat (operators use several in one shot, in order). A separate `moments` list with start, middle and end (the order already follows the beat's words, and operators place chips after those words). Reading only a Composite's latest instruction (edits like "recolor the background" say nothing about what it shows). Product-in-a-set cards as scenes (measured worse). Naming people on cards from a face (D619 stands).

**Refines D619,** whose checks, retry, drop notes and one chip per thing per beat stand for things.

**Originated →** [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §10; test page `CreativeOS/RefMentions/dist/composite-mentions.html`.

### D621 — The multishot writer is told who a shot follows: the story around it and who is on screen *(recorded 2026-12-09; refines D619, D620)*

**Decision.** When a Multishot node came from a script, the writer's user turn gains the reel's purpose and the two script shots before its first one (context to read, never to write), and under each shot whose saved script lists its people, "On screen (from the script): Papa (the lead), Vendor". They are read at write time from the canvas Script node (its parsed shots and `assets.scriptId`, checked to belong to the asking node's client) and the saved script (cast and on-screen lists only), so canvases already made from a saved script get them too. The writer's rule: the people on screen are the people in the shot, named and linked, no one else; an unnamed he/she/they is the person the story follows (on screen, the lead unless the text says otherwise, else the one the context names), never a person the shot names only by a role and never someone not in it; when the story does not tell, link no one and say so. The printed canvas script's Character line keeps the name before a description that names neither the person nor their role. Prompts: generate @21, kling @18, seedance @17. Spec: [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §11.

**Why.** A shot is lifted out of a script on its own into multishot nodes, storyboard panels and prompts, and scripts name their person in one shot and say "he" in the next. On an ICICI reel on staging, S2 ("one vegetable stall, one vendor. He holds the phone…") went to the writer alone and the vendor was linked as the payer. The saved script had the answer (cast with Papa as lead; S2 on screen: Papa, Vendor) but the canvas copy is printed and parsed again, which drops it, and the printed Character line had lost the names. Measured on shots with an unnamed he/she and two or more people attached, the writer before this change linked the right person in 8 of 11 staging shots a judge could resolve, and 5 of 15 linked someone not in the shot; on the ICICI shot the story context and rule linked Papa and the vendor correctly.

**Rejected.** Only telling the script writer to name the person in every shot (scripts already made, and pasted scripts, keep their "he"). Freezing the cast onto the canvas Script node when a script is added (would leave every canvas already made without it; reading the saved script by id covers both). Guessing the lead from the order pictures are attached (nothing ties it to the story).

**Refines D619, D620,** whose mention roles, checks and labels stand.

**Originated →** [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §11.

### D622 — Every picture connected to a multishot node is used where it fits *(recorded 2026-12-10; refines D620, D621)*

**Decision.** The writer treats every connected picture as connected on purpose: it lists each in every beat it fits. Only a storyboard sketch, a style picture and a brand mark are never listed. A generated picture of several frames is labelled "frame sheet" (not "storyboard") and is the look (`shot`) of the beat whose shot it was made for, matched by its "made from: storyboard S2" against the shot's new `Script shot: S2` line, or of a beat whose text asks to follow it. Prompts: generate @22, kling @19, seedance @18. Spec: [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §12.

**Why.** D620 kept frame sheets out unless a shot asked to follow one, a rule set from production where operators linked a sheet 3 times in 268 chips. On an ICICI reel on staging it dropped a realistic four-panel Composite made from that very shot's storyboard with both its people: the card called it "storyboard", the writer was never told the shot was S2. The D620 test scored only the links operators had made, so a connected picture that fits but was left out was never counted.

**Rejected.** Keeping exclusion by kind (it decides before asking whether the picture fits). Linking every connected picture in every beat (a person not in a shot must stay out, D619). A note naming each connected picture left unused (kept simple: not needed).

**Refines D620** (frame sheets) **and D621** (the script label rides with the story).

**Originated →** [2026-12-08-auto-image-mentions-design.md](2026-12-08-auto-image-mentions-design.md) §12.

### D623 — A script has a type; Founder-led scripts and their shots are written the way operators fixed them by hand *(recorded 2026-12-10)*

**Decision.** `ScriptDoc.scriptType` (`"founder-led"` or null; defaulted, no migration) and `CastMember.manner` (how a person comes across on camera, never their looks).
- The Founder-led format sets the type. A pasted script's type is read by the import, and asked about as an item to confirm when the paste does not name it.
- The copilot writes Founder-led scripts with:
  - one location for the lead's speaking shots;
  - speaker-only speaking shots, each holding its own words;
  - about 0.4 s a word, at most 10 s, with only a longer line split (at a sentence end) and never cut;
  - the lead showing what a line names;
  - plain cuts;
  - the lead's manner.
- A Multishot node from a typed script gets the type's layer (`reel-type-layers.ts`) and the manners of its people, ranked with the production notes.
- Prompts: script-copilot v15, generate @23, kling @20, seedance @19.
- Spec: [2026-12-10-founder-led-script-type-design.md](2026-12-10-founder-led-script-type-design.md).

**Why.** In the five Jackfruit365 founder reels made in production, operators edited 52% of the shot prompts. They kept adding the same things: one set, the speaker alone in speaking clips, the speaker's manner, props that act out the line, longer clips instead of cut words, and continuation instead of transitions. The reel that changed set between speaking clips needed the most retakes (17 on one clip).

**Rejected.**
- Detecting the type at generation time from the shot text (too late: the script's shots are already written).
- A system-prompt block per type (the layer rides in the user turn, so the system text stays one per model).
- The manner on the avatar (it needs a migration; the copilot copies it from the avatar's story for now).
- A separate pace for pasted scripts (they already estimate at 0.4 s a word). A first pace of 0.45 s a word split lines that production had kept whole in one 10-second clip.

**Testing on dev (spec §5).**
- An edit's adds are applied before its shots, so a shot keeps a location added in the same reply.
- One open item per shot names every placeholder in it.
- Code raises a Founder-led speaking shot to fit its words (0.4 s a word, at most 10 s; never lowered; pasted timings kept).

**Originated →** [2026-12-10-founder-led-script-type-design.md](2026-12-10-founder-led-script-type-design.md).

### D624 — A storyboard panel for a montage or a list of steps is a sheet of frames *(recorded 2026-12-10; refines D463, D470)*

**Decision.** A shot is drawn as the 2 by 2 storyboard sheet when any of these holds:
- its action passes between people, or runs three or more moments (D463, D470, unchanged);
- it names a montage ("montage", "quick cuts", "intercut", "series of shots", "sequence of");
- it lists its steps in order, with arrows ("A → B") or as a list closed by "then" with three or more parts.

The sheet clause now says a montage gives each frame one of its pictures, and a list of steps gives each frame the next step. Code: `sequenceSteps`, `drawsAsGrid` in `src/lib/scripts/visualise/panel-prompt.ts`.

**Why.** On Reel 42 (dev), the founder-led rework separated b-roll into its own shots, and the shots with the most action were drawn as single stills:
- S2, "Quick montage of roti, dosa and an everyday Indian meal", crammed every dish into one frame.
- S6, "One tablespoon added to atta and batter, mixing, then roti and dosa cooking", showed every step at once.

The sheet test counted only a named person or a pronoun doing something, so steps with no doer never qualified. A clip made from one still cannot tell a sequence.

**Hands.** The redrawn S6 sheet told its steps in order, but drew one hand per task:
- a third hand stirring while two kneaded;
- a spoon hand and a pack hand reaching in from opposite sides.

With nobody on screen, hands are now one unseen person's two hands, coming in from the near side, never a third (`PANEL_NOBODY_CLAUSE`).

**Rejected.**
- Asking a model to judge every shot (a call per panel, against performance rule 1).
- Any comma list (a plain list of things on a counter is one frame).
- A "then" with two parts ("smiles, then waves" stays one person's action, D470).

### D625 — A shot's own storyboard panel is cited in its beat; a speaking shot has time to start and finish its line *(recorded 2026-12-11; refines D620, D622, D623)*

**Decision.**
- A storyboard sketch drawn for a shot ("S2 storyboard" for the shot marked "Script shot: S2") is listed as that beat's `shot` picture. The beat follows it wherever the shot text leaves room: its framing and staging, and for a sheet, each frame in order as the shot's steps.
- It is still never a `thing` or a `moment`. A loose sketch, a style picture and a brand mark are still never listed. `check.ts` allows a storyboard panel as `shot` only.
- Prompts: generate @24, kling @21, seedance @20.
- A Founder-led speaking shot is now 0.4 s a word **plus 1 s** to start and finish, at most 10 s (`speaking-length.ts`, the copilot's rule).

**Why.**
- On the Reel 42 canvas, the S1–S3 storyboard panels were attached to their multishot prompts but never cited, because a rule (D620) and the mention check kept every storyboard sketch out. The S2 sheet's order reached the beat text only because the writer happened to read it.
- S1 got 4 s for an 8-word line (3.2 s of speech at the pace alone), and James was cut off before the end.

**After the first videos (Reel 42, same day).**
- **Cut off:** lines of 6, 8 and 9 words were all cut off in 4 s clips on Omni, which starts speaking late and needs room to finish. A speaking shot is now at least 5 s, and 0.4 s a word plus 1.5 s. The spoken-line timing says "starting at once" instead of "starting in the first second".
- **Cartoonish:** S3 came back cartoonish because a cited storyboard opened its beat with "Using … as the exact visual reference". Now:
  - a storyboard or sketch opens it with "Framed and staged as in … (its layout only; the footage is photoreal live action)";
  - the sketch's role line says the footage is photoreal;
  - a sent sketch adds the drawn-look words to the negative prompt (`withSketchNegative`);
  - the founder-led layer says every shot is photoreal live action of a real person.

**Superseded the same day (second S3 run, 5 s, every change above in the request).**
- **Still drawn:** the clip came back drawn again, and the first run had been drawn before the sketch was ever cited. Sending a sketch to the video model is what turns the clip into a drawing; no wording or negative prompt stopped it. So a script's storyboard sketch is **never sent** to the video model:
  - `unusableReferences`, one rule for the route and the focus view, shows the reason;
  - the writer reads the sketch and **follows it in words** (its framing and staging, and a sheet's frames in order), never listing it;
  - the citation, the layout-only opening and the sketch negative prompt above are withdrawn.
- **Still cut off:** "Jackfruit365" was counted as one word but is said as four. A run of digits now counts a word per digit, up to four (`spokenWords`); that line now gets 7 s.

**Rejected.**
- Citing every storyboard sketch in every beat (a panel belongs to its own shot).
- A slower pace instead of the lead time (it would over-lengthen long lines, which have a start and an end too).

### D626 — Make real: a storyboard sketch becomes a real picture from inside the Composite's Edit *(recorded 2026-12-11; refines D312, D454, D625)*

**Decision.** On a storyboard Composite whose active picture is still its sketch:
- **The pictures it was drawn from are already associated.** They are read back from the sketch's first version (`inputs_used.referenceImageUrls`, without the house style). They are listed under **Drawn from** in the focus view's rail, named from the client's avatars and the canvas's Product and Location nodes. Nothing is wired by hand, and no edge is added.
- **Make real is an Edit chip.** It is offered first, before Remove, Replace, Add and Modify, only on a sketch. It is reached through Edit only; a notice above the Instruction was tried and removed in review.
- **Its pictures appear under References only while Make real is picked**, ticked, the way wired pictures appear for the other edits; any can be unticked.
- **The edit template.** The sketch is image 1, used only for its framing, angle, poses, staging and moment. The drawn-from pictures follow, with the person and product rules, and the result must be photoreal, never a drawing.
- **The server checks the pictures.** It reads the drawn-from pictures itself and sends only those the sketch recorded, whatever the request names (`keptDrawnFrom`).
- **After the run.** Edit closes as soon as the run starts. The result is the next version, and the sketch stays in History. The title turns from "— storyboard" to "— still" once a Make real picture is the active version, so a run that fails renames nothing.
- **Fixed-height instructions.** The Instruction and the Edit instruction have a fixed height and scroll inside, so a storyboard's long instruction no longer stretches the page. The editor fills its column (`flex-1`), so the height only holds with `flex-none`.

Code: `src/lib/scripts/make-real.ts`, the `real` edit intent (`edit-prompt.ts`), the composite-generate edit branch, `make-real-notice.tsx`, the rail's Drawn from group.

**Why.**
- The Reel 42 sketches turned clips into drawings once they were sent to the video model (D625), so a shot needs a real still to match.
- Making one used to mean wiring an avatar and a product into the Composite by hand and rewriting its instruction.
- The operator chose this flow from six prototyped directions (option 4, inside Edit). In review they removed the green result box, Try again, the image labels and hold-to-compare.

**Rejected.**
- Wiring the drawn-from nodes into every panel at Fan out (three edges on each of a reel's panels, and no help for canvases already fanned out).
- Wiring them when Make real is pressed (the server reads edges as saved, so a click could race the autosave).
- A separate approve step (History already keeps the sketch, and it is one more click per shot).

### D627 — A storyboard panel sends a person's character sheet with their front face *(recorded 2026-12-11; refines D341, D342)*

**Decision.**
- **New panels:** a person on screen is sent as their front face and their character sheet (the four views in one picture), in that order, ranked after the place and the product (`selectPanelReferences`).
- **Fallback:** when the sheet is missing or out of date (`sheetStale`), the four separate views are sent as before.
- **The prompt** names it: "Reference images 1 (front), 3 (character sheet) show this person."
- **Old panels:** already-drawn panels and their Composites are unchanged.
- **Make real:** it reads the sheet as one of the person's pictures, so it sends the sheet too.

**Why.**
- The operator asked for the sheet to travel with the face, as it does for video.
- Two pictures per person instead of four leave more of the model's reference slots for the place and the product.

**Rejected.**
- Sending the sheet as well as the four views (six pictures, the same likeness twice).
- Redrawing existing panels.

### D628 — Nano Banana 3 is a catalog row on the Interactions adapter, without 8K *(recorded 2026-12-11)*

**Decision.** `gemini:gemini-nano-banana-3` (Google GA 2026-12-08) joins the image models through migrations 0113 (the `ai_models` row) and 0114 (its price), both generated from `src/lib/ai-models/seeds/nano-banana-3.ts` and pinned by a drift test. Its adapter key `image:gemini-nano-banana-3` maps to the same Interactions API call as Nano Banana 2.1 (D364), and the row carries `provider_model_id` itself: `seedSql` now writes that column when a row sets it, and leaves the frozen seeds' output unchanged. The row offers the fourteen ratios in Google's table for the model (1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 5:4, 4:5, 21:9, 4:1, 1:4, 8:1, 1:8) at 1K/2K/4K. Rates match 2.1: $1.50 per 1M input tokens, $30 per 1M image tokens ($0.0336 / $0.0504 / $0.113 per image), $7.50 per 1M text and thinking tokens. Thinking stays at Google's default (`medium`). The storyboard-panel and avatar-sheet defaults are unchanged.

**Why.** It is Google's recommended image model for new work, and the Interactions path already exists, so no provider code changes. 512 is documented as unsupported.

**Rejected.** 8K output: an 8K PNG runs to hundreds of MB, past what the storage upload and the canvas handle. A follow-up `update` setting `provider_model_id` after a plain `seedSql` insert: two statements for one row, and the test catalog would read the row without it. Moving the defaults to Nano Banana 3 in the same change: a separate call, after it has been tried on real panels.

**Originated →** this entry.

### D629 — A named speaker the script keeps out of every shot is heard, not seen *(recorded 2026-12-11; refines D267, D472)*

**Decision.**
- **When the request is built,** each named speaker in a Multishot's lines is checked against who the script puts on screen in its shots (`placeSequenceVoiceover`). A speaker who is in none of them is marked off-screen. Nothing is stored.
- **The line** then goes as `James's voice, off-screen: "…"` instead of `James says on camera: "…"`, and the sound rule becomes the voiceover one: "Nobody on screen speaks or moves their lips as if talking."
- **The writer** is told the same: `James (off-screen, a voice over these shots; never show them)`.
- **Where:** the video request, the writer's input and the focus view's preview of what will be sent all place the lines the same way.
- **Only when the script says** who is on screen in every shot of the sequence. If someone else is on screen, a speaker the script's cast does not name is left as it is. Names match in full or by first name ("James" and "James Joseph").

**Why.**
- Reel 42 S2 is a no-person montage of roti and dosa with James's line over it.
- The request said "James Joseph says on camera" and "each said on camera by the person named".
- So the video model kept putting a person in, whatever the beat said.
- The writer was told "On screen: no one" and "James (on-screen)" at once.

**Rejected.**
- Storing an off-screen flag on the lines when the canvas is made: canvases that exist already would keep the bug.
- Judging it from whether the person's picture is wired to the video node: a missing wire is not a decision that they are off screen.

### D630 — The storyboard is drawn as sketches or as real pictures, chosen once per script *(recorded 2026-12-11; refines D342, D346, D454, D626)*

**Decision.**
- **The choice:** a Sketch / Real toggle beside Generate all on the storyboard sets `doc.storyboardStyle` for the whole script. It is saved on the script, so every draw, Generate all and every teammate use the same style. A script saved before the choice reads as a sketch.
- **The button** names the style: "Generate all · Real". The dialog says how the panels will be drawn.
- **A real panel** opens its prompt with its own style block (a still from the finished film, real people, real light; never a drawing) and sends no house style image. A change to a real panel keeps its "real, photographic look".
- **Switching style** marks drawn panels out of date with the reason "The storyboard style changed", so Generate all redraws them. The style is in the shot's fingerprint only when it is real, so every sketch keeps the fingerprint it had.
- **The style a draw uses** is the one the prompt's opening block names, else the script's. A hand-edited prompt with no style block follows the script.
- **On the canvas** a real panel lands as the shot's still ("S3 · HOOK — still"), never as a sketch: it offers no Make real, and the video model may use it. A panel counts as a sketch only when it was drawn with the house style image.

**Why.**
- Sketches had to be made real one by one before video (D626), and the video model turned sketch references cartoonish (D625).
- For a reel of real people the operator wants real frames from the start.

**Rejected.**
- A setting per panel: the board would mix styles and the client would review a storyboard drawn two ways.
- Keeping the choice in the browser only: a teammate or a reload would draw in the other style.
- Changing the credit estimate for the one image a real panel does not send: the estimate stays slightly high, never low.

### D631 — Nano Banana 3 is the default for storyboard panels, location plates and Composites *(recorded 2026-12-11; refines D424, D312, D628)*

**Decision.**
- `PANEL_MODEL_ID` is `gemini:gemini-nano-banana-3`: storyboard panels and the location plates drawn for them.
- `COMPOSITE_DEFAULT_MODEL_ID` is `gemini:gemini-nano-banana-3`. Seedream stays on offer, with its hint, for a composite that goes into Seedance.
- Advanced still changes the model for both.

**Why.** The operator's call after trying it (D628 left the defaults for a separate decision).

**Rejected.** Keeping Seedream as the composite default for Seedance: a composite now goes to Seedance only when the operator picks Seedream for it.

**Needs.** Migrations 0113 and 0114 applied in each environment before this ships; without the row a Composite that sends no model is refused.

### D632 — A storyboard panel draws a frame for every picture, step or action in its shot *(recorded 2026-12-11; refines D463, D470, D624, D630)*

**Decision.**
- **A cut is a new picture.** "Cut to", "cut back to", "then back to" and "and back to" inside a shot each start another picture (`shotPictures`). A shot that opens with "Cut to" cuts from the shot before, so that one does not count; "back to camera" is where someone faces, not a cut.
- **Two steps are enough.** A list joined by "then" is a sequence from two parts, not three.
- **One person's two actions are two frames.** D470's rule that kept them as one frame is gone.
- **The sheet fits the shot.** `panelFrames` gives one frame per picture, step or action, up to four; a montage always gets four. Four frames are a 2 by 2 grid in the panel's aspect. Two or three are bands along the panel's long side: stacked for a vertical or square panel, side by side for a wide one.
- **A sheet never goes to video.** A real panel drawn as a sheet lands on the canvas as a storyboard panel, not a still, so it is held back from the video model like a sketch (the reason now names both).

**Why.**
- On Jackfruit365's founder script (11 Dec), every shot came out as a single frame, S2 ("Cut to rice and rotis on steel plates, then back to James") and S5 ("James back at the counter. Cut to a family table, hands passing dishes") included: no action verb after a name, no montage word, and a two-part "then".
- D470 kept one person's two actions as one frame because a sheet sent to video made the clip jump. Sheets are not sent to video (D625), so the storyboard can show every action.

**Rejected.**
- Four frames for every sheet: a two-picture shot would have to invent two frames.
- Sending a real sheet to video as a still: the model plays the grid.

### D633 — Storyboard panels go to video like any picture; graphic shots are motion graphics; "back to camera" means in frame again *(recorded 2026-12-12; reverses part of D625, refines D457, D623, D632)*

**Decision.**
- **No block on storyboard pictures.** A storyboard panel, sketch or sheet, is sent to the video model like any wired picture; wiring it is the operator's call. Only Seedance's profile sheets are still held back. The writer lists a shot's own panel as its "shot" picture again (D625's first form), and the mention check allows it.
- **No "photoreal" wording.** The storyboard role line no longer says "the footage is photoreal live action", and the founder-led layer no longer says every shot is photoreal and never animated or drawn. Make real keeps its own wording, since making a sketch real is what it does.
- **A graphic shot is a motion graphic.** A shot with nobody and no product that names a card, chart, graph, infographic, diagram or timeline is drawn on the storyboard as a clean, minimal card with flat icons and shapes, and no words, numbers or logos, which go on in the edit. The writer makes it the same way. A card laid over a shot with a person in it is still left to the edit (D457).
- **"Back" means again.** "Back to camera", "back on camera" or "back at the counter" means the person is in frame again after another shot, facing the camera as before; their back is shown only when the shot says they are seen from behind or turn away. After a possessive ("her back to the wall") it is the body part. Both the panel and the writer are told.
- **Everything is keyed off the script** (its cast, on-screen lists, products and shot text), never a named founder or brand.

**Why.**
- The operator decides what to wire; a blanket block took that away.
- The "photoreal" lines were added to test whether sketches made clips cartoonish. Panels can now be drawn real (D630), so the lines no longer earn their place, and they ruled out the generated graphics the team uses.
- The creative team made a study shot as a generated motion graphic (grey person icons splitting into a yellow and a grey group on a plain card, the line read off-screen, the words added in the edit). The storyboard and writer had treated every card as an edit layer and left the shot empty.
- A founder script's "James back to camera, softer tone" was drawn as his back.

**Rejected.**
- Keeping the block for sketches only: the operator may want a sketch's framing in a clip.
- Drawing words on a graphic: generated text is unreliable, so the edit adds it.
