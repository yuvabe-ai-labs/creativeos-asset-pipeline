import { z } from "zod";
import { scriptDocSchema, type ScriptDoc } from "../schema";
import { isScriptStage } from "../constants";
import type { ScriptRow } from "../rows";
import {
  briefSchema, EMPTY_BRIEF, EMPTY_NOTES, messageCardSchema, scriptNotesSchema,
  type AnswerGroup, type GenerateScript, type ScriptMessage,
} from "./schema";

export type GenerateScriptRow = ScriptRow & { brief: unknown; notes: unknown; doc_version: number };
export type ScriptMessageRow = { id: string; role: string; content: string; card: unknown; suggestions?: unknown; created_at: string };

const chipsSchema = z.array(z.string());
/** D613 — a reply with answers by item stores them beside its chips, in the same column. */
const groupedSchema = z.object({
  chips: chipsSchema,
  answers: z.array(z.object({ itemId: z.string(), label: z.string(), options: z.array(z.string()) })),
});

/** What a reply's `suggestions` column holds: its chips as a list, as it always was, or with
 *  answers by item, the two together; null for none. */
export function toStoredChips(m: { suggestions?: string[]; answers?: AnswerGroup[] }): unknown {
  if (m.answers?.length) return { chips: m.suggestions ?? [], answers: m.answers };
  return m.suggestions?.length ? m.suggestions : null;
}

function fromStoredChips(stored: unknown): { suggestions: string[]; answers: AnswerGroup[] } {
  const grouped = groupedSchema.safeParse(stored);
  if (grouped.success) return { suggestions: grouped.data.chips, answers: grouped.data.answers };
  return { suggestions: chipsSchema.safeParse(stored).data ?? [], answers: [] };
}

export function rowToGenerateScript(row: GenerateScriptRow): GenerateScript | null {
  if (!isScriptStage(row.stage)) return null;
  let doc: ScriptDoc | null = null;
  if (row.doc !== null && row.doc !== undefined) {
    const parsed = scriptDocSchema.safeParse(row.doc);
    if (!parsed.success) {
      console.warn(`[scripts] skipping script ${row.id}: ${parsed.error.message}`);
      return null;
    }
    doc = parsed.data;
  }
  const brief = briefSchema.safeParse(row.brief);
  const notes = scriptNotesSchema.safeParse(row.notes);
  const storedBrief = brief.success ? brief.data : EMPTY_BRIEF;
  return {
    id: row.id,
    clientId: row.client_id,
    stage: row.stage,
    doc,
    // A draft means the brief is done, whatever was stored (seeded scripts have no brief at all).
    brief: doc ? { ...storedBrief, phase: "written" } : storedBrief,
    notes: notes.success ? notes.data : EMPTY_NOTES,
    docVersion: row.doc_version ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function rowToMessage(row: ScriptMessageRow): ScriptMessage {
  const card = messageCardSchema.safeParse(row.card);
  return {
    id: row.id,
    role: row.role === "user" ? "user" : "assistant",
    content: row.content,
    card: row.card && card.success ? card.data : null,
    ...fromStoredChips(row.suggestions),
    createdAt: row.created_at,
  };
}
