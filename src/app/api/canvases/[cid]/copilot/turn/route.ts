import { after, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, withCanvas, withTryCatch } from "@/lib/api/route-helpers";
import {
  CANVAS_COPILOT_MODEL, CANVAS_SCRIPT_FILE_MAX_CHARS, CANVAS_TURN_FAILED_AFTER_CHANGE_REPLY, CANVAS_TURN_FAILED_REPLY,
  CANVAS_TURN_MAX_CHARS, CANVAS_TURN_MAX_IMAGES,
} from "@/lib/canvas-copilot/constants";
import { cardLabels, inPlayIds, nodeLabels, renderCanvasContext, type InPlay } from "@/lib/canvas-copilot/context";
import type { CanvasInstruction } from "@/lib/canvas-copilot/instructions";
import { loadCanvasTurnContext } from "@/lib/canvas-copilot/load";
import { canvasOpening } from "@/lib/canvas-copilot/opening";
import { runCanvasTurn } from "@/lib/canvas-copilot/turn";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { insertCanvasMessages, insertCanvasOpeningIfEmpty, listCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { getClientById } from "@/lib/db/clients";
import { insertTurnTrace } from "@/lib/db/copilot-traces";
import { openaiAgentModel } from "@/lib/journey/agent-model";
import { kbTraceRow, kbTurnMarks } from "@/lib/journey/kb-copilot/trace";
import { VIRTUAL_OPENING_ID, type Attachment, type ThreadMessage } from "@/lib/journey/thread/schema";
import { NDJSON_HEADERS, type CanvasTurnEvent } from "@/lib/journey/thread/turn-events";
import { traceRecorder } from "@/lib/journey/trace/recorder";
import { nodeHandle, resolveMentions } from "@/lib/nodes/describe-node";
import { publicUrlFor } from "@/lib/storage/gcs";
import { canvasCopilotPrefix } from "@/lib/storage/paths";

// A turn is a few short model calls; nothing paid runs here.
export const maxDuration = 120;

type Ctx = { params: Promise<{ cid: string }> };

const MAX_IDS = 50;
const bodySchema = z.object({
  text: z.string(),
  sessionId: z.string().min(1).max(200),
  openNodeId: z.string().max(200).nullable(),
  selectedIds: z.array(z.string().max(200)).max(MAX_IDS),
  mentionedIds: z.array(z.string().max(200)).max(MAX_IDS),
  images: z.array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(300), url: z.string().max(2000) })),
  scriptFile: z.object({ name: z.string().trim().min(1).max(300), text: z.string() }).nullable(),
});

/** The picture's address as the browser would fetch it, or null when it is not a URL. */
function normalized(url: string): string | null {
  try {
    return new URL(url).href;
  } catch {
    return null;
  }
}

// POST /api/canvases/:cid/copilot/turn — one message to the canvas copilot (D574, D575). The
// person's message is stored first so it is never lost; the reply is stored after. Bad input is
// refused as ordinary JSON before anything streams. A turn that starts answers as NDJSON events
// (turn-events.ts): each canvas change is an `instruction` for the editor to carry out, and the last
// line is the stored thread. Nothing here writes the canvas's nodes or edges (spec §11).
export async function POST(req: Request, { params }: Ctx) {
  const { cid } = await params;
  return withCanvas(req, Promise.resolve({ id: cid }), { need: "generate" }, async (canvasId, canvas, caller, effectiveOrgId) =>
    withTryCatch("The copilot could not answer.", async () => {
      const body = bodySchema.safeParse(await req.json().catch(() => null));
      if (!body.success) return apiError("Write a message first.", 400);
      const { sessionId, openNodeId, selectedIds, mentionedIds, scriptFile } = body.data;
      const text = body.data.text.trim();
      if (!text && body.data.images.length === 0 && !scriptFile) return apiError("Write a message first.", 400);
      if (text.length > CANVAS_TURN_MAX_CHARS) return apiError(`Keep a message under ${CANVAS_TURN_MAX_CHARS.toLocaleString("en")} characters.`, 400);
      if (body.data.images.length > CANVAS_TURN_MAX_IMAGES) return apiError(`Attach at most ${CANVAS_TURN_MAX_IMAGES} pictures to one message.`, 400);
      if (scriptFile && scriptFile.text.length > CANVAS_SCRIPT_FILE_MAX_CHARS) {
        return apiError(`Keep a script file under ${CANVAS_SCRIPT_FILE_MAX_CHARS.toLocaleString("en")} characters.`, 400);
      }

      // A picture is taken only from this canvas's own copilot folder (rule 14), as the browser
      // would resolve its address: "…/copilot/../../" cannot reach another canvas's files.
      const clientId = canvas.client_id;
      const folder = publicUrlFor(canvasCopilotPrefix(clientId, canvasId));
      const attachments: Attachment[] = [];
      for (const image of body.data.images) {
        const url = normalized(image.url);
        if (!url || !url.startsWith(folder)) return apiError("That picture does not belong to this canvas.", 400);
        attachments.push({ kind: "image", id: image.id, name: image.name, url });
      }

      // The caller is resolved once (withCanvas) and passed down. The lock, the context, the thread
      // and the client's slug do not depend on each other: one round of reads.
      const { userId } = caller;
      const [holder, loaded, stored, client] = await Promise.all([
        getCanvasLockHolder(canvasId),
        loadCanvasTurnContext(canvas, clientId),
        // A failed read fails the turn here: it must never look like an empty thread.
        listCanvasMessages(canvasId),
        getClientById(clientId),
      ]);
      // Only the session that holds the canvas acts (spec §11), and nothing is stored for any other.
      if (holder !== sessionId) return apiError("Someone else has this canvas open.", 409);
      const { snap, kb, script, avatars } = loaded;

      // The opening was only shown until now; keep it, so the thread reads the same later.
      const opening = canvasOpening(script, client?.slug ?? "");
      if (stored.length === 0) await insertCanvasOpeningIfEmpty(clientId, canvasId, opening);
      // The model must see the line the person is answering.
      const history: ThreadMessage[] = stored.length > 0
        ? stored
        : [{ id: VIRTUAL_OPENING_ID, role: "assistant", content: opening, card: null, attachments: [], suggestions: [], createdAt: "" }];
      await insertCanvasMessages(clientId, canvasId, userId, [{ role: "user", content: text, attachments }]);

      // Ids from the browser that are not on this canvas are dropped (inPlayIds); a typed @handle
      // counts as mentioned even when the browser did not resolve it.
      const inPlay: InPlay = { openNodeId, selectedIds, mentionedIds: [...mentionedIds, ...resolveMentions(text, snap.nodes)] };
      const context = renderCanvasContext({ snap, inPlay, kb, script, avatars });
      const labels = nodeLabels(snap);

      // From here the answer is a stream of event lines (D514). A line that cannot be sent (the
      // browser has gone) is dropped; it never stops the turn.
      const encoder = new TextEncoder();
      let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
      const emit = (event: CanvasTurnEvent) => {
        try {
          controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // Nobody is reading any more.
        }
      };

      // What this turn's trace keeps (D521): filled in as the turn runs, stored once it is over.
      const recorder = traceRecorder();
      const began = Date.now();
      // Every instruction sent to the browser, as it is sent: a turn that fails after one still
      // stores its card, so the browser can report what it did with it.
      const sent: CanvasInstruction[] = [];
      const kept: { replyId: string | null; reply: string; error: string | null } = { replyId: null, reply: "", error: null };

      const turn = async () => {
        try {
          let reply: { content: string; suggestions: string[] };
          try {
            const result = await runCanvasTurn({
              context, history, text, images: attachments,
              deps: { snap, labels, images: attachments, scriptFile, messageText: text, openNodeId, newId: () => crypto.randomUUID() },
              model: openaiAgentModel(CANVAS_COPILOT_MODEL, { orgId: effectiveOrgId, clientId, userId, userEmail: caller.email }),
              trace: recorder,
              on: {
                step: (line) => emit({ type: "step", text: line }),
                text: (delta) => emit({ type: "text", delta }),
                reset: () => emit({ type: "reset" }),
                instruction: (instruction) => {
                  sent.push(instruction);
                  emit({ type: "instruction", instruction });
                },
              },
            });
            reply = { content: result.reply, suggestions: result.suggestions };
          } catch (e) {
            console.error("[canvas-copilot] turn failed", e);
            kept.error = e instanceof Error ? e.message : String(e);
            reply = { content: sent.length > 0 ? CANVAS_TURN_FAILED_AFTER_CHANGE_REPLY : CANVAS_TURN_FAILED_REPLY, suggestions: [] };
          }
          // The reply's id is made here so the trace can name the reply this turn produced.
          const replyId = crypto.randomUUID();
          kept.reply = reply.content;
          // One insert, so the reply and the card after it are stored in order. The card claims
          // nothing until the browser reports back (results: null reads "Not confirmed").
          await insertCanvasMessages(clientId, canvasId, userId, [
            { id: replyId, role: "assistant", content: reply.content, suggestions: reply.suggestions },
            ...(sent.length > 0
              ? [{ role: "assistant" as const, content: "", card: { kind: "canvas" as const, instructions: sent, labels: cardLabels(labels, sent), results: null, undone: [] } }]
              : []),
          ]);
          kept.replyId = replyId;
          emit({ type: "state", messages: await listCanvasMessages(canvasId) });
        } catch (e) {
          // The person's message is stored; the browser re-reads the thread to see what else is.
          console.error("[canvas-copilot] turn could not finish", e);
          kept.error ??= e instanceof Error ? e.message : String(e);
          emit({ type: "error", message: "The copilot could not answer." });
        } finally {
          try {
            controller?.close();
          } catch {
            // Already closed by the browser going away.
          }
        }
      };

      // The trace is kept once the turn is over and its answer has gone: it never adds to the wait, and
      // a trace that cannot be kept never fails the turn.
      const keepTrace = async () => {
        try {
          const record = recorder.record();
          const open = openNodeId ? snap.nodes.find((n) => n.id === openNodeId) : undefined;
          const row = kbTraceRow({
            record, clientId, messageId: kept.replyId, createdBy: userId,
            marks: kbTurnMarks({ record, pending: null, settled: [], skipped: false, stopped: false, askedAgain: false, failed: kept.error !== null }),
            came: {
              text, attachments: attachments.map((a) => ({ kind: a.kind, name: a.name })), waiting: null,
              state: `canvas, ${snap.nodes.length} nodes, ${inPlayIds(snap, inPlay).length} in play${open ? `, ${nodeHandle(open)} open` : ""}`,
            },
            model: record.sent ? CANVAS_COPILOT_MODEL : null,
            code: { settled: [], added: [], card: sent.length > 0 },
            reply: kept.reply, ms: Date.now() - began, error: kept.error,
          });
          await insertTurnTrace({ ...row, canvasId });
        } catch (e) {
          console.error("[canvas-copilot] could not keep the trace", e);
        }
      };

      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
        },
      });
      // The turn is seen through even if the browser leaves in the middle of it: a reply is never
      // lost to a closed tab.
      const work = turn().then(keepTrace);
      after(() => work);
      return new NextResponse(stream, { headers: NDJSON_HEADERS });
    }),
  );
}
