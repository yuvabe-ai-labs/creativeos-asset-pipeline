import type { AppNode } from "@/lib/canvas-nodes";

// The action the copilot's `/api/copilot/actions` call may return — a DECISION the
// model made, NOT the work itself. Each variant is one tool the model could call;
// code (not the model) owns the recipe that running each decision executes.
//
// - add_node          → "drop a bare node of this type" (Lesson 5)
// - create_script_node → "turn the reel script the user pasted into a Script node"
// - parse_script       → "extract an existing Script node into shots"
// - open_node          → "open a node's editor/focus view (for a Shot, its Composer)"
// - connect_nodes      → "wire each `from` handle as a source edge into the `to` handle"
// - run_playbook       → "route this sentence to a multi-step playbook, slots as extracted"
export type CopilotAction =
  | { name: "add_node"; args: { type: string; title?: string } }
  | { name: "create_script_node"; args: { title?: string } }
  | { name: "parse_script"; args: { handle?: string } }
  | { name: "open_node"; args: { handle: string } }
  | { name: "connect_nodes"; args: { from: string[]; to: string } }
  | { name: "run_playbook"; args: { name: string; slots: Record<string, string | string[]> } };

// One short line for a person who may chat with the copilot but cannot change this canvas.
export const COPILOT_VIEW_ONLY_REPLY = "This canvas is view only for you, so I can't change it.";

// Whether running this decision adds or changes nodes or edges. Only opening a node's editor is
// navigation; everything else writes to the canvas, so it is skipped on a view-only canvas.
export function copilotActionChangesCanvas(name: CopilotAction["name"]): boolean {
  return name !== "open_node";
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

// The conversation window sent to the model: prior turns + the new user message, as plain
// {role, content} pairs. Drops empty-content turns (e.g. the streaming placeholder) and any
// UI-only fields a panel message carries. The MODEL — not client code — interprets "yes".
export function buildHistory(
  prior: ReadonlyArray<{ role: "user" | "assistant"; content: string }>,
  text: string,
): ChatTurn[] {
  const turns = prior
    .filter((m) => m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }));
  return [...turns, { role: "user", content: text }];
}

// The copilot's confirmation after creating a Script node. It MUST include the node's
// handle: on a follow-up "yes", the model reads this message from the conversation and
// passes that handle to parse_script — so the parse targets THIS node, not a stale one.
export function scriptCreatedMessage(handle: string, title?: string): string {
  return title
    ? `Created a Script node ${handle} — “${title}”. Want me to parse it into shots?`
    : `Created a Script node ${handle}. Want me to parse it into shots?`;
}

// Union of the @HANDLE mentions the human typed and the ids attached implicitly by
// the selection chip — typed mentions first, deduped. This is the turn's grounding set.
export function mergeMentionedIds(typed: string[], context: string[]): string[] {
  return [...new Set([...typed, ...context])];
}

// Stable fingerprint of the current selection (sorted ids). The composer keys its
// per-turn chip dismissal to this: dismissal holds while the signature is unchanged
// and resets the moment the selection differs. "" when nothing is selected.
export function selectionSignature(nodes: AppNode[]): string {
  return nodes
    .filter((n) => n.selected)
    .map((n) => n.id)
    .sort()
    .join(",");
}

// Derive a readable node title from an uploaded file's name: drop the extension, turn
// dashes/underscores into spaces, and title-case each word ("prakriti-reel.md" → "Prakriti Reel").
export function fileNameToTitle(name: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  return base
    .replace(/[-_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
