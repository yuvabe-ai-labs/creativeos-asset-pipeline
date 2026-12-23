import { createOpenAI } from "@/lib/openai/server";
import { resolveMultishotPromptInputs, buildMultishotUserTurn, type MultishotScript } from "@/lib/nodes/resolve-inputs";
import {
  asWriterNotes,
  parsePlan,
  renderPlan,
  mergeRefinedPlan,
  storePlanRefs,
  renderPlanRefs,
  withCamerasFrom,
  beatCameras,
} from "@/lib/nodes/multishot-plan";
import { refEntriesOf, resolveRefMentions } from "@/lib/nodes/ref-binding";
import { resolvePlanMentions } from "@/lib/nodes/plan-mentions";
import {
  beatSchemaFor,
  planSchemaForCuts,
  refineInstruction,
} from "@/prompts/multishot-prompt-generate";
import { refRolesFromReading } from "@/lib/nodes/ref-roles";
import { multishotPromptFor } from "@/prompts/multishot-prompt-for";
import { multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import { buildUserContent, isVisionAttachment } from "@/lib/nodes/compose-message";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { insertVersion } from "@/lib/db/versions";
import { rosterFor, applyMentions, sumUsage } from "@/lib/nodes/mentions/run";
import { checkMentions, retryFeedback, droppedNotes, dropKey, type MentionBeat } from "@/lib/nodes/mentions/check";
import { rosterLine } from "@/lib/nodes/mentions/roster";
import { withoutChips } from "@/lib/nodes/mentions/place";
import { NO_PRICE_MESSAGE, NoPriceError } from "@/lib/ai-models/run-price";
import { runPromptGeneration, CreditLimitError, type ModelUsage } from "@/lib/api/prompt-run";
import { describeModelRequest } from "@/lib/nodes/model-request";
import { apiError, apiOk, withNode } from "@/lib/api/route-helpers";
import { dialogueLines, sameLookNotes } from "@/lib/dialogue/lines";
import { scriptAddressees, scriptLineLabels } from "@/lib/dialogue/said-to";
import { clipPeople, lineCast, onScreenByCut } from "@/lib/dialogue/clip-people";
import { castPortraits, type Portrait } from "@/lib/dialogue/portraits";
import { checkSpeech, fixSpeech, speechRetryFeedback, type SpeechBeat } from "@/lib/dialogue/check";
import type { PlacedLine } from "@/lib/dialogue/types";
import type { ShotPersonWithAvatar } from "@/lib/avatars/presenter-server";
import type { ScriptPeople } from "@/lib/db/scripts";

// A returned plan that fails parsePlan must never become the node's output — it is thrown from
// inside `call()` below, BEFORE runPromptGeneration ever reaches its insertVersion step, so the
// credit/version envelope naturally never writes a bad plan as a version. The outer catch turns
// this into a 422 (a schema/parser disagreement, not a credit or infra failure).
class PlanValidationError extends Error {}

// POST /api/nodes/:id/multishot-prompt — the Multishot Prompt node's runAction: resolve inputs
// (KB + upstream + the upstream Multishot node's cut list), build the per-shot user turn, call
// the writer, validate the WHOLE plan against the node's cuts, then append a version. Reuses
// runPromptGeneration (Task 12) for the reserve -> generation row -> call -> settle/refund ->
// version -> activate envelope — this route supplies only the withNode wrapper, body parsing and
// the model call itself.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withNode(req, params, { need: "generate" }, async (nodeId, _node, caller, clientId, effectiveOrgId) => {
    const body = (await req.json().catch(() => null)) as {
      instruction?: unknown;
      slices?: unknown;
      cutInstructions?: unknown;
      /** "all" (default) rewrites everything; "cut" rewrites one shot. (D442: no "look".) */
      scope?: unknown;
      /** The operator's one-off steer. Never persisted on the node — see paramsUsed below. */
      note?: unknown;
      /** Required when scope is "cut". */
      cutId?: unknown;
      /** The plan being refined. Required when scope is "cut"; on "all" it carries the rules. */
      plan?: unknown;
    } | null;

    const instruction = typeof body?.instruction === "string" ? body.instruction : "";
    const cutInstructions = (
      typeof body?.cutInstructions === "object" && body?.cutInstructions !== null
        ? body.cutInstructions
        : {}
    ) as Record<string, string>;

    // D442 — an old client's "look" scope reads as a whole write: the look is the operator's now.
    const scope = body?.scope === "cut" ? ("cut" as const) : ("all" as const);
    const cutId = typeof body?.cutId === "string" ? body.cutId : null;
    const note = typeof body?.note === "string" ? body.note : "";

    // Capped so an accidental paste cannot silently dominate the turn and push the actual brief
    // out of the model's attention.
    if (note.length > 2000) return apiError("That note is too long.", 400);

    const resolved = await resolveMultishotPromptInputs(nodeId, body?.slices);
    if (!resolved) return apiError("Node not found", 404);
    if (resolved.cuts.length === 0) {
      return apiError("Connect a Multishot node with at least one shot", 400);
    }
    if (scope === "cut" && !cutId) {
      return apiError("No shot was named for this rewrite", 400);
    }
    // Scoped to "cut" only — a stale cutId riding along on a scope: "all" request is
    // irrelevant to that request and should not 400 it.
    if (scope === "cut" && !resolved.cuts.some((c) => c.id === cutId)) {
      return apiError("That shot is not on this node", 400);
    }

    // Parsed whenever the client sends one, for every scope. A narrow refine REQUIRES it — the
    // merge below writes it back out as the node's plan. A whole-sequence refine only wants it as
    // context, so the writer can see the beats a note like "change shots 5 and 6" is meant to
    // leave alone; without it there is nothing to copy from. Optional there, because the first
    // generate on a node has no plan yet.
    const previous = body?.plan === undefined ? null : parsePlan(body.plan, resolved.cuts);
    if (scope !== "all" && !previous?.ok) {
      return apiError("Generate the whole sequence first", 400);
    }
    // Narrowed once, right after the guard above proves it: whenever scope !== "all", `previous`
    // is guaranteed `{ ok: true }` — anything else already 400ed. Everything downstream (the
    // refineInstruction call and the merge inside call()) reads this instead of re-deriving
    // `previous?.ok` a second time.
    const previousPlan = previous?.ok ? previous.plan : null;

    // D236 — the writer is the target model's own. `resolved.targetModel` comes from the upstream
    // Multishot node, the single place the choice lives.
    const spec = multishotPromptFor(resolved.targetModel);

    // BUG-010 — the references the writer is sent, in the order it numbers them, and the model
    // whose dialect this plan is in: the node's for a whole write, the plan's own stamp for a
    // narrow refine (D236). Stored plans hold image IDS; the writer only ever sees positions.
    const refs = refEntriesOf(resolved.upstream);
    const refIds = refs.map((r) => r.id);

    const recordFor = { orgId: effectiveOrgId, clientId, userId: caller.userId, userEmail: caller.email, nodeId };

    // D687 — on a whole write from a saved script, the lines by id and the people who may say them.
    // A one-shot refine keeps every shot's speech, so it reads none of this.
    const savedScript = scope === "all" ? resolved.script ?? null : null;
    const shotPeople = resolved.people ?? [];
    const { lines, unlinked } = savedScript
      ? scriptedLines(savedScript, resolved.sequenceVoiceover, lineCast(savedScript.people.cast, shotPeople))
      : { lines: [], unlinked: [] };
    const speakers = lines.length > 0 ? portraitMembers(shotPeople, savedScript!.people.cast) : [];

    // D619 — who each attached picture is, as the writer will be told. Cards for pictures the canvas
    // does not know are read from the cache or written now, in parallel; a failed one falls back.
    // D688 — each speaker's look and voice, beside it: from the script, else written once now.
    const [roster, portraits] = await Promise.all([
      rosterFor(resolved.upstream, recordFor),
      speakers.length > 0
        ? castPortraits({ clientId, scriptId: savedScript!.scriptId, members: speakers, region: savedScript!.people.region, recordFor })
        : Promise.resolve(new Map<string, Portrait>()),
    ]);
    const handles = roster.map((r) => r.handle);
    const people = lines.length > 0 ? clipPeople({ people: shotPeople, roster, portraits }) : [];
    const onScreen = savedScript
      ? onScreenByCut({
          cutIds: resolved.cuts.map((c) => c.id),
          shotIndexes: savedScript.shotIndexes,
          onScreen: savedScript.people.onScreen,
          chosenOn: shotPeople.flatMap((p) => (p.chosen && p.inShot && p.castId ? [p.castId] : [])),
        })
      : {};
    const imageLabels = roster.map(rosterLine);
    const cutOrder = resolved.cuts.map((c) => c.id);
    const planCap = multishotCapabilityFor(
      scope === "all" ? resolved.targetModel : previousPlan?.targetModel,
    );

    const user =
      buildMultishotUserTurn({
        clientContext: resolved.clientContext,
        upstream: resolved.upstream,
        cuts: resolved.cuts,
        // D281 — the Direction's `@[Label](id)` image chips, resolved to "reference image N
        // (name)" over the SAME roster the images are labelled with below. The raw form is what
        // gets recorded (paramsUsed / snapshot), so a version still says which image was meant.
        instruction: resolveRefMentions(instruction, refs),
        // An older node's per-shot orders can carry the same chips; unresolved they reach the
        // writer as raw markup it cannot read.
        cutInstructions: Object.fromEntries(
          Object.entries(cutInstructions).map(([id, s]) => [id, typeof s === "string" ? resolveRefMentions(s, refs) : ""]),
        ),
        scriptNotes: resolved.scriptNotes,
        // D621 — who the shots follow: the reel, the script shots before, who is on screen in each.
        story: resolved.story,
        // D442 — the operator's rules for every shot, which the writer obeys and never writes.
        rules: previousPlan?.look ?? "",
        // D652 — the camera the operator chose per shot: code adds it, so the beat must not.
        cameras: beatCameras(previousPlan),
        // D286 — lines spanning every shot, stated once so the writer frames for them.
        sequenceVoiceover: resolved.sequenceVoiceover,
        // D687 — or, from a saved script, the lines by id for the writer to place shot by shot.
        ...(lines.length > 0 ? { dialogue: { people, lines } } : {}),
        // D267 (Task 5) — the same per-cut ceiling `checkPlanLimits` measures the rendered
        // voiceover against, so the "Room for your beat" hint agrees with what actually gets
        // rejected after generation. `planCap` is the model THIS write is for (D236): the node's
        // current target on a whole-sequence write, the plan's own stamp on a narrow refine.
        maxCutChars: planCap.maxCutChars,
      }) +
      refineInstruction({
        scope,
        cutId,
        // The note is authored in the chip editor, so it may carry `@[Shot 2](c2)` tokens. The
        // model has never seen that syntax — resolved here into "Shot 2 (cutId: c2)", which names
        // the same shot the turn's own shot list already names. Unresolved, it would reach the
        // writer as literal markup and be read as prose.
        note: resolvePlanMentions(note, resolved.cuts),
        // D619 — the writer reads the plan without chips; it re-links what it names.
        plan: previousPlan
          ? renderPlanRefs(
              { ...previousPlan, look: withoutChips(previousPlan.look), beats: previousPlan.beats.map((b) => ({ ...b, text: withoutChips(b.text) })) },
              planCap,
              refIds,
            )
          : { beats: [] },
      });

    const model = `openai:${spec.model}`;

    // Set inside `call()` as soon as the (real, billed) completion comes back — BEFORE the
    // parsePlan check below, which can throw. onFailure closes over this too, so a plan that
    // fails validation still writes the token usage of the call that actually happened, instead
    // of a refund with no accounting trail. See Finding 1: usage read after the throw meant a
    // rejected plan cost money nothing recorded.
    let usage: ModelUsage | null = null;

    try {
      const { output, versionId } = await runPromptGeneration({
        nodeId,
        orgId: effectiveOrgId,
        clientId,
        userId: caller.userId,
        userEmail: caller.email,
        operatorUserId: caller.userId, // R11.1: the maker
        type: "prompt",
        model,
        attachmentCount: resolved.upstream.filter(isVisionAttachment).length,
        // D618 — the writer's own model prices the recorded token cost (its catalog row, 0110/0111).
        tokenPriceModelId: model,
        generationParamsSnapshot: {
          model: spec.model,
          promptId: spec.id,
          targetModel: resolved.targetModel ?? null,
        },
        generationInputsSnapshot: { instruction, scope, cutId },
        inputsUsed: {
          upstream: resolved.upstream.map((u) => ({ nodeId: u.nodeId, versionId: u.versionId })),
          kbVersionId: resolved.kbVersionId,
          kbSlices: resolved.slices,
          cuts: resolved.cuts,
          scope,
          cutId,
          // Frozen provenance — the exact request this generation sent. Was missing, so the focus
          // view's "Sent to model" tab had nothing to render and always showed its empty state.
          request: describeModelRequest({
            system: spec.system,
            compiledUser: user,
            // This node has no separate "instruction" the way the Video Prompt node does; the
            // whole compiled user turn IS what was asked, so the sequence steer stands in.
            effectiveInstruction: instruction,
            upstream: resolved.upstream,
          }),
          imageLabels,
        },
        paramsUsed: {
          instruction,
          cutInstructions,
          scope,
          cutId,
          // Not persisted on the NODE, but a version that cannot say what was asked of it is
          // useless to the eval flywheel (D22), which is the whole reason these rows exist.
          note,
          promptId: spec.id,
          // The two models' beats are not comparable, so a plan whose provenance does not record
          // which one it was written for is unusable to the eval flywheel.
          targetModel: resolved.targetModel ?? null,
        },
        // A failed attempt is still a version — mirrors video-prompt/route.ts's onFailure, which
        // runs BEFORE the helper's own failGeneration/refundReservation cleanup.
        onFailure: async (e) => {
          const message = e instanceof Error ? e.message : "Generation failed";
          await insertVersion({
            nodeId,
            operatorUserId: caller.userId, // a failed attempt still has a maker
            inputsUsed: {
              kbVersionId: resolved.kbVersionId,
              kbSlices: resolved.slices,
              cuts: resolved.cuts,
              scope,
              cutId,
              imageLabels,
            },
            // Raw, un-narrowed (see prompt-run.ts's ModelUsage contract) — null only when the
            // call never returned a completion at all (e.g. a network failure before the
            // response), never when a returned plan simply failed validation.
            paramsUsed: { instruction, cutInstructions, scope, cutId, note, promptId: spec.id, tokensUsed: usage },
            modelUsed: model,
            error: message,
          });
        },
        call: async () => {
          const openai = createOpenAI();
          // A whole-sequence write asks against THIS NODE's cut ids, not the writer's static
          // schema: `planSchemaForCuts` enum-constrains `cutId` so the model selects an id instead
          // of transcribing a UUID it can slip a character of. That is what makes parsePlan's "The
          // writer referenced a shot that isn't in this node." unreachable rather than merely
          // caught — see that function's note for the failure it replaced.
          //
          // The one-shot refine schema needs no such treatment: it contains no `cutId` at all. A
          // "cut" refine names its shot in the INSTRUCTION and returns bare text, which is why that
          // path never produced this error in the first place.
          const schema = scope === "cut"
            ? beatSchemaFor(handles)
            : planSchemaForCuts(cutOrder, handles, lines.length > 0 ? { lineIds: lines.map((l) => l.id), people: people.map((p) => p.handle) } : undefined);
          const messages: ChatCompletionMessageParam[] = [
            { role: "system", content: spec.system },
            {
              role: "user",
              content: buildUserContent(user, resolved.upstream.filter(isVisionAttachment), {
                labelImages: true,
                imageLabels,
              }),
            },
          ];
          const ask = () =>
            openai.chat.completions.create({
              model: spec.model,
              response_format: {
                type: "json_schema",
                json_schema: { name: "multishot_plan", schema, strict: true },
              },
              messages,
            });

          const completion = await ask();
          let rawText = completion.choices[0]?.message?.content ?? "null";
          usage = (completion.usage ?? null) as ModelUsage | null;
          let raw = JSON.parse(rawText);

          // D619 — check every mention; one retry with the exact problems; what still fails is dropped
          // and noted. A refine returns one beat: check it as the beat being refined.
          const asBeats = (r: any): MentionBeat[] =>
            scope === "cut"
              ? [{ cutId: cutId!, text: String(r?.text ?? ""), mentions: Array.isArray(r?.mentions) ? r.mentions : [] }]
              : (Array.isArray(r?.beats) ? r.beats : []).map((b: any) => ({
                  cutId: String(b?.cutId ?? ""),
                  text: String(b?.text ?? ""),
                  mentions: Array.isArray(b?.mentions) ? b.mentions : [],
                }));
          let problems = checkMentions(asBeats(raw), roster);
          // D687 — the lines' placement is checked beside the mentions, in the same one retry.
          const speechOf = (r: unknown): SpeechBeat[] => {
            const beats = (r as { beats?: unknown } | null)?.beats;
            return (Array.isArray(beats) ? beats : []).map((b: { cutId?: unknown; speech?: unknown } | null) => ({
              cutId: String(b?.cutId ?? ""),
              speech: (Array.isArray(b?.speech) ? b.speech : []) as PlacedLine[],
            }));
          };
          const speechArgs = (r: unknown) => ({ beats: speechOf(r), lines, people, cuts: resolved.cuts, onScreen });
          const spoken = scope === "all" && lines.length > 0;
          let speechProblems = spoken ? checkSpeech(speechArgs(raw)) : [];
          if (problems.length > 0 || speechProblems.length > 0) {
            // The retry is a bonus: if it fails, the first answer stands, its problems are dropped and
            // noted, and the tokens already spent stay on the record.
            try {
              const feedback = [
                problems.length > 0 ? retryFeedback(problems, cutOrder, scope !== "cut") : "",
                speechProblems.length > 0 ? speechRetryFeedback(speechProblems, cutOrder) : "",
              ].filter(Boolean).join("\n\n");
              messages.push({ role: "assistant", content: rawText }, { role: "user", content: feedback });
              const second = await ask();
              const secondText = second.choices[0]?.message?.content ?? "null";
              usage = sumUsage(usage, (second.usage ?? null) as ModelUsage | null);
              const secondRaw = JSON.parse(secondText);
              // A reply that parses but holds no answer (`{}`, `[]`, `null`) is a failed retry too.
              const usable = secondRaw !== null && typeof secondRaw === "object" && !Array.isArray(secondRaw)
                && (scope === "cut" ? typeof secondRaw.text === "string" : Array.isArray(secondRaw.beats));
              if (!usable) throw new Error("the retry reply is not a usable answer");
              rawText = secondText;
              raw = secondRaw;
              problems = checkMentions(asBeats(raw), roster);
              speechProblems = spoken ? checkSpeech(speechArgs(raw)) : [];
            } catch (e) {
              console.error("[mentions]", "retry failed, keeping the first answer", e instanceof Error ? e.message : e);
            }
          }
          // D687 — what one retry left wrong in the lines' placement is fixed by code, with a note.
          const fixedSpeech = spoken ? fixSpeech(speechArgs(raw)) : null;
          const dropped = new Set(problems.map((p) => dropKey(p.cutId, p.handle)));
          const placed = applyMentions(asBeats(raw), roster, dropped);
          raw = scope === "cut" ? { ...raw, text: placed[0]?.text ?? raw?.text } : { ...raw, beats: placed };
          if (fixedSpeech) {
            const byCut = new Map(fixedSpeech.beats.map((b) => [b.cutId, b.speech]));
            raw = {
              ...raw,
              beats: (raw.beats as Array<Record<string, unknown>>).map((b) => ({
                ...b,
                speech: byCut.get(String(b.cutId)) ?? [],
                people: onScreen[String(b.cutId)] ?? null,
              })),
            };
          }
          const dropNotes = [
            ...droppedNotes(problems, cutOrder),
            ...(fixedSpeech?.notes ?? []),
            // D687 — a speaker the cast does not have is heard, never shown.
            ...(lines.length > 0
              ? unlinked.map((name) => `${name} is not in this script's cast, so their lines are said by an unseen voice. Pick who says them on the Multishot node.`)
              : []),
            ...(lines.length > 0 ? sameLookNotes(people) : []),
          ];

          // MERGED BEFORE VALIDATION, and validated WHOLE. The merge is what makes the version
          // row equal the plan the node ends up holding — the look re-run used to record a full
          // returned plan while the client kept only its `look`, so restoring that version
          // resurrected beats the operator never accepted.
          // `!previous?.ok` is unreachable here for a non-"all" scope: line ~79 already 400s that
          // case before `call()` ever runs. Checking only `scope === "all"` says that plainly,
          // instead of reading as if a narrow refine could fall back to a full-plan parse. The `!`
          // on previousPlan is a TS-only assertion (TS cannot correlate `scope` and
          // `previousPlan`'s nullability across two separate bindings) — not a re-check of `.ok`.
          const parsed =
            scope === "all"
              ? parsePlan(raw, resolved.cuts)
              : mergeRefinedPlan(
                  // Positional throughout, so the merged whole stores uniformly below.
                  renderPlanRefs(previousPlan!, planCap, refIds),
                  scope,
                  (raw ?? {}) as { text?: string },
                  cutId ?? undefined,
                  resolved.cuts,
                );
          if (!parsed.ok) {
            throw new PlanValidationError(parsed.reason);
          }

          // D236 — STAMP THE WRITER'S MODEL ONTO THE PLAN. Everything downstream (renderPlan's
          // format, refsCitedIn's token dialect, video-generate's model guard) now reads this
          // instead of the Multishot node's current `targetModel`, which the operator can flip at
          // any time while these beats stay exactly as written.
          //
          // Only on a WHOLE-sequence write. A "look" or "cut" refine replaces one fragment and
          // leaves every other beat as the original writer left it, so restamping it to whatever
          // the node now says would be the same silent reinterpretation this stamp exists to
          // prevent — `mergeRefinedPlan` carries the original stamp through instead. D239's way
          // out of a mismatch is a regenerate, and a regenerate is exactly scope "all".
          //
          // D442 — a whole write also carries the operator's rules forward (the writer returns no
          // look), and D443 keeps the writer's reading of each image as the plan's reference roles,
          // numbered over the same attachment order the images were labelled in. A one-shot refine
          // keeps both from the plan it merged into.
          const refRoles = scope === "all" ? refRolesFromReading(raw?.references, refIds) : [];
          // D615 — a whole write carries only the notes the writer just returned (its reply has
          // `notes`, never `writerNotes`, so no older note survives); a one-shot refine keeps the
          // notes of the plan it merged into.
          const writerNotes = [...dropNotes, ...(scope === "all" ? asWriterNotes(raw?.notes) : [])].slice(0, 10);
          // D652 — the writer's schema has no camera, so a whole write gets the operator's back
          // from the plan it replaces. A one-shot refine merged into that plan and kept them.
          const stamped =
            scope === "all"
              ? {
                  ...withCamerasFrom(parsed.plan, previousPlan),
                  look: previousPlan?.look ?? "",
                  ...(refRoles.length > 0 ? { refRoles } : {}),
                  ...(writerNotes.length > 0 ? { writerNotes } : {}),
                  // D687 — what each line id meant and who the people were, so the plan renders the
                  // same later and a change to the script's lines can be seen.
                  ...(lines.length > 0
                    ? {
                        lines: lines.map(({ id, castId, speaker, saidBy, narrator, text, delivery, language }) => ({ id, castId, speaker, saidBy, narrator, text, delivery, language })),
                        people: people.map(({ castId, handle, name, refId, look, voice }) => ({ castId, handle, name, refId, look, voice })),
                      }
                    : {}),
                  targetModel: multishotCapabilityFor(resolved.targetModel).id,
                }
              : dropNotes.length > 0
                ? { ...parsed.plan, writerNotes: [...dropNotes, ...(parsed.plan.writerNotes ?? [])].slice(0, 10) }
                : parsed.plan;

          // BUG-010 — stored by image id, so a later disconnect cannot re-point a citation.
          return { output: storePlanRefs(stamped, planCap, refs), usage };
        },
      });

      return apiOk({
        plan: output,
        // D236 — rendered against the PLAN's own stamp, the same value resolve-prompt.ts reads on
        // the money path. On a narrow refine of a plan written for the other model that stamp is
        // NOT the node's current one, and rendering against the node would show the operator a
        // prompt in a format nothing will ever send.
        prompt: renderPlan(
          output,
          resolved.cuts,
          multishotCapabilityFor(output.targetModel),
          refIds,
          resolved.sequenceVoiceover,
        ),
        versionId,
        // D620 — the card names this write used, so the canvas shows them without a refetch.
        pictureNames: Object.fromEntries(
          roster.filter((e) => e.cardKind && e.cardName).map((e) => [e.url, { kind: e.cardKind, name: e.cardName }]),
        ),
      });
    } catch (e) {
      if (e instanceof NoPriceError) return apiError(NO_PRICE_MESSAGE, 409);
      const message = e instanceof Error ? e.message : "Generation failed";
      const status =
        e instanceof PlanValidationError ? 422 : e instanceof CreditLimitError ? 402 : 500;
      return apiError(message, status);
    }
  });
}

/** D687 — the lines by id, with who the script says each is said to (D692), read from its labels. */
function scriptedLines(
  script: MultishotScript,
  voiceover: Parameters<typeof dialogueLines>[0],
  cast: ReturnType<typeof lineCast>,
): ReturnType<typeof dialogueLines> {
  const joined = dialogueLines(voiceover, cast);
  const labels = script.shotIndexes.flatMap((i) => scriptLineLabels(script.people.vo?.[i] ?? ""));
  const to = scriptAddressees(joined.lines, labels, cast);
  return { ...joined, lines: joined.lines.map((l) => (to[l.id] ? { ...l, to: to[l.id] } : l)) };
}

/** D688 — each cast member in the clip whose look and voice the prompt needs, once each. */
function portraitMembers(
  people: ShotPersonWithAvatar[],
  cast: ScriptPeople["cast"],
): Array<{ castId: string; description: string; look: string; voice: string; avatar: ShotPersonWithAvatar["avatar"] }> {
  const seen = new Set<string>();
  return people.flatMap((p) => {
    if (p.status !== "used" || !p.inShot || !p.castId || seen.has(p.castId)) return [];
    const member = cast.find((c) => c.id === p.castId);
    if (!member) return [];
    seen.add(p.castId);
    return [{ castId: p.castId, description: member.description, look: member.look, voice: member.voice, avatar: p.avatar }];
  });
}
