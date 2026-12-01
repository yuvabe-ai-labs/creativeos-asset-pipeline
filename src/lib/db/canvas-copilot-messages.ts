import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { rowToThreadMessage, type CopilotMessageRow } from "@/lib/journey/thread/rows";
import { CANVAS, type ThreadCard, type ThreadMessage } from "@/lib/journey/thread/schema";
import { COLUMNS, toRow, UNIQUE_VIOLATION, type NewCopilotMessage } from "@/lib/db/copilot-messages";

// A canvas's copilot thread (D573): rows of client_copilot_messages with thread='canvas' and a
// canvas_id. Every query filters on BOTH, so a canvas never reads another canvas's or the onboarding thread.
// And on `cleared_at is null` (D580): "Clear chat" marks rows instead of deleting them, so they stay
// for evals, and nothing here reads or changes a cleared row again.

const THREAD_READ_LIMIT = 200;

const canvasRow = (clientId: string, canvasId: string, userId: string | null, m: NewCopilotMessage) =>
  ({ ...toRow(clientId, CANVAS, userId, m), canvas_id: canvasId });

/** The canvas thread in order, oldest first. Throws when the read fails: never "empty". */
export async function listCanvasMessages(canvasId: string): Promise<ThreadMessage[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("client_copilot_messages").select(COLUMNS)
    .eq("thread", CANVAS).eq("canvas_id", canvasId).is("cleared_at", null)
    .order("seq", { ascending: false })
    .limit(THREAD_READ_LIMIT);
  if (error) throw error;
  return ((data ?? []) as CopilotMessageRow[]).reverse().map(rowToThreadMessage);
}

export async function insertCanvasMessages(
  clientId: string, canvasId: string, userId: string | null, messages: NewCopilotMessage[],
): Promise<void> {
  if (messages.length === 0) return;
  const supabase = createServerSupabase();
  // defaultToNull: false — a reply carries its id and the card after it does not; without it a bulk
  // insert writes NULL for the card's id instead of the column's default, and the insert fails.
  const { error } = await supabase.from("client_copilot_messages")
    .insert(messages.map((m) => canvasRow(clientId, canvasId, userId, m)), { defaultToNull: false });
  if (error) throw error;
}

/** Stores the opening only when the canvas thread is empty; the loser of a race gets false. */
export async function insertCanvasOpeningIfEmpty(clientId: string, canvasId: string, content: string): Promise<boolean> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("client_copilot_messages").select("id")
    .eq("thread", CANVAS).eq("canvas_id", canvasId).is("cleared_at", null)
    .limit(1);
  if (error) throw error;
  if ((data ?? []).length > 0) return false;
  const { error: insertError } = await supabase.from("client_copilot_messages").insert({
    ...canvasRow(clientId, canvasId, null, { role: "assistant", content }),
    is_opening: true,
  });
  if (insertError) {
    if (insertError.code === UNIQUE_VIOLATION) return false;
    throw insertError;
  }
  return true;
}

/** One message of this canvas's thread, or null when it is not there. */
export async function getCanvasMessage(canvasId: string, messageId: string): Promise<ThreadMessage | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("client_copilot_messages").select(COLUMNS)
    .eq("id", messageId).eq("canvas_id", canvasId).eq("thread", CANVAS).is("cleared_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToThreadMessage(data as CopilotMessageRow) : null;
}

export async function setCanvasMessageCard(canvasId: string, messageId: string, card: ThreadCard): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("client_copilot_messages").update({ card })
    .eq("id", messageId).eq("canvas_id", canvasId).eq("thread", CANVAS).is("cleared_at", null);
  if (error) throw error;
}

/** "Clear chat" (D580): marks every live message of this canvas's thread as cleared, now. Never
 *  deletes: a cleared row is kept for evals. Throws when the write fails, never "cleared". */
export async function clearCanvasMessages(canvasId: string): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("client_copilot_messages").update({ cleared_at: new Date().toISOString() })
    .eq("thread", CANVAS).eq("canvas_id", canvasId).is("cleared_at", null);
  if (error) throw error;
}
