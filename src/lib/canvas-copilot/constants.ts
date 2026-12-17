import { KB_COPILOT_MODEL, KB_TURN_FAILED_REPLY } from "@/lib/journey/kb-copilot/constants";
import { MAX_PASTE_CHARS } from "@/lib/scripts/copilot/constants";
import { FILE_NODE_IMAGE_EXTENSIONS } from "@/lib/nodes/file-constants";

/** The model that drives the canvas copilot: the same quick model the KB chat uses. */
export const CANVAS_COPILOT_MODEL = KB_COPILOT_MODEL;

/** What a turn that failed before changing anything says. */
export const CANVAS_TURN_FAILED_REPLY = KB_TURN_FAILED_REPLY;
/** What a turn that failed after sending changes says: its card below says which ones landed. */
export const CANVAS_TURN_FAILED_AFTER_CHANGE_REPLY = "Something went wrong on my side partway through. The changes I sent to the canvas are below, with whether each one landed. Try again for the rest.";

/** The longest message a person can send in one turn. */
export const CANVAS_TURN_MAX_CHARS = 4000;
/** The longest script file a person can attach in one turn. */
export const CANVAS_SCRIPT_FILE_MAX_CHARS = MAX_PASTE_CHARS;
/** The most pictures one message can carry. */
export const CANVAS_TURN_MAX_IMAGES = 4;
/** How many earlier messages the model is given. */
export const CANVAS_CONVERSATION_WINDOW = 12;
/** The most nodes the canvas summary lists. */
export const CANVAS_SUMMARY_MAX_NODES = 150;
/** The longest text of one field the copilot may change. */
export const CANVAS_FIELD_MAX_CHARS = 1500;
/** The longest text of the OPEN node's field the copilot is shown, and so may rewrite whole. */
export const CANVAS_OPEN_FIELD_MAX_CHARS = 6000;
/** The most of the brand KB the model is shown. */
export const CANVAS_KB_MAX_CHARS = 8000;
/** The most of the script the model is shown. */
export const CANVAS_SCRIPT_MAX_CHARS = 6000;

// Node types the copilot may add. A curated, additive subset — the types whose
// creation is a plain addNode(type). file/draw open their editors on create, so the
// user lands in the upload/draw surface. kb/shot stay excluded (they need context —
// a client KB, a parsed script — a bare "add" can't supply).
export const ADDABLE_NODE_TYPES = [
  "text",
  "script",
  "prompt",
  "image-gen",
  "video-prompt",
  "video-gen",
  "file",
  "draw",
] as const;

/** Node types the copilot cannot change yet (D644): asked to, it says so and leaves the change to
 *  the person, on the node itself. */
export const CANVAS_MANUAL_ONLY_TYPES: readonly string[] = ["multishot", "multishot-prompt"];
/** What a tool answers when asked to change one of those nodes. */
export const CANVAS_MANUAL_ONLY_REFUSAL = "I can't change Multishot nodes yet. Tell the person to make this change on the node by hand.";

/** The most nodes a message's `pointed` card keeps (D647), as its schema allows. */
export const POINTED_MAX_NODES = 50;

/** The picture extensions a file node takes. */
export const CANVAS_IMAGE_EXTENSIONS = FILE_NODE_IMAGE_EXTENSIONS;
