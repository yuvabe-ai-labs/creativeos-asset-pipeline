import type { GuidedNote, InstructionResult } from "@/lib/canvas-copilot/instructions";
import type { Attachment, ThreadMessage } from "@/lib/journey/thread/schema";
import type { CanvasTurnEvent } from "@/lib/journey/thread/turn-events";
import { contentTypeForExt } from "@/lib/storage/paths";
import { uploadViaSignedUrl } from "@/lib/uploads/client";
import { readJson } from "./read-json";
import { readNdjson } from "./read-ndjson";

const COULD_NOT_ANSWER = "The copilot could not answer.";

/** A canvas's copilot thread (D602). `opening` is the line shown on an empty thread; it is null once
 *  the thread has messages, since the first turn stores it. */
export type CanvasThread = { messages: ThreadMessage[]; opening: string | null };

/** One message to the canvas copilot, as the turn route takes it. */
export type CanvasTurnBody = {
  text: string;
  sessionId: string;
  openNodeId: string | null;
  selectedIds: string[];
  mentionedIds: string[];
  images: { id: string; name: string; url: string }[];
  scriptFile: { name: string; text: string } | null;
};

const base = (canvasId: string) => `/api/canvases/${canvasId}/copilot`;
const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// The canvas copilot's routes (D602–D605). Every write names the session that holds the canvas:
// only it may act (spec §11).
class CanvasCopilotService {
  async thread(canvasId: string): Promise<CanvasThread> {
    return readJson<CanvasThread>(await fetch(`${base(canvasId)}/thread`), "The copilot could not be loaded.");
  }

  /** One message to the canvas copilot (D603). Each event line goes to `onEvent` as it arrives; the
   *  last is the stored thread, which this resolves with. A refusal is plain JSON and is thrown. */
  async turn(canvasId: string, body: CanvasTurnBody, onEvent: (event: CanvasTurnEvent) => void): Promise<ThreadMessage[]> {
    const res = await post(`${base(canvasId)}/turn`, body);
    if (!res.ok || !res.body) {
      await readJson(res, COULD_NOT_ANSWER); // throws the refusal's own words
      throw new Error(COULD_NOT_ANSWER);
    }
    const got: { messages: ThreadMessage[] | null } = { messages: null };
    await readNdjson<CanvasTurnEvent>(res.body, (event) => {
      onEvent(event);
      if (event.type === "state") got.messages = event.messages;
      else if (event.type === "error") throw new Error(event.message || COULD_NOT_ANSWER);
    });
    if (!got.messages) throw new Error(COULD_NOT_ANSWER);
    return got.messages;
  }

  /** What the editor did with a canvas card's instructions, one result each, in order. */
  async applied(canvasId: string, messageId: string, body: { sessionId: string; results: InstructionResult[] }): Promise<{ message: ThreadMessage }> {
    return readJson(await post(`${base(canvasId)}/messages/${messageId}/applied`, body), "Could not record what happened.");
  }

  /** The editor has put a field back; this records it, so Undo is offered once. */
  async undo(canvasId: string, messageId: string, body: { sessionId: string; index: number }): Promise<{ message: ThreadMessage }> {
    return readJson(await post(`${base(canvasId)}/messages/${messageId}/undo`, body), "Could not record the undo.");
  }

  /** "Clear chat" (D609): the canvas's thread is marked cleared for everyone, kept for evals. */
  async clear(canvasId: string, body: { sessionId: string }): Promise<{ messages: ThreadMessage[] }> {
    return readJson(await post(`${base(canvasId)}/clear`, body), "Could not clear the chat.");
  }

  /** A guided run's step, worded by the server (D604). */
  async note(canvasId: string, body: { sessionId: string; note: GuidedNote }): Promise<{ messages: ThreadMessage[] }> {
    return readJson(await post(`${base(canvasId)}/notes`, body), "Could not save the note.");
  }

  /** A picture attached in the chat, straight to storage under the canvas (D605). A browser that gave
   *  the file no type sends its extension's, which the sign route checks against (R17). */
  async uploadImage(canvasId: string, sessionId: string, file: File): Promise<Attachment> {
    const ext = file.name.split(".").pop() ?? "";
    return uploadViaSignedUrl<Attachment>(file, {
      signEndpoint: `${base(canvasId)}/attachments/sign`,
      finalizeEndpoint: `${base(canvasId)}/attachments/finalize`,
      signBody: { sessionId },
      // The route reads the id from the path, and the name falls back to `filename`.
      finalizeBody: { sessionId },
      contentType: file.type ? undefined : contentTypeForExt(ext),
    });
  }

  /** A picture taken off the composer before sending. Nothing is deleted: an unsent upload stays in
   *  storage, as a KB source does before it is sent. */
  async discardImage(): Promise<void> {}
}

export const canvasCopilotService = new CanvasCopilotService();
