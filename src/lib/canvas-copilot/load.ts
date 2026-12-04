import "server-only";
import type { CanvasRow } from "@/lib/db/types";
import { listNodes } from "@/lib/db/nodes";
import { listEdges } from "@/lib/db/edges";
import { getActiveKBVersion } from "@/lib/db/kb";
import { getScript } from "@/lib/db/scripts";
import { listCopilotAvatars } from "@/lib/db/script-generate";
import type { TraceableBrandKB } from "@/lib/kb/schema";
import { renderAvatars, renderKbText } from "@/lib/scripts/copilot/prompt-context";
import { renderScriptText, type CanvasSnapshot } from "./context";

/** Everything a canvas turn reads (spec §5.3), in one round of parallel reads. The brand KB, the
 *  script and the avatars are read only, never changed from the canvas. */
export async function loadCanvasTurnContext(canvas: CanvasRow, clientId: string): Promise<{
  snap: CanvasSnapshot; kb: string; script: { id: string; title: string; text: string } | null; avatars: string;
}> {
  const [nodes, edges, version, script, avatars] = await Promise.all([
    listNodes(canvas.id),
    listEdges(canvas.id),
    getActiveKBVersion(clientId),
    canvas.source_script_id ? getScript(clientId, canvas.source_script_id) : Promise.resolve(null),
    // One line each and bounded: read on every turn, so "the avatar holds the cup" can be written well.
    listCopilotAvatars(clientId),
  ]);
  return {
    snap: { nodes, edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })) },
    // Empty without a KB: the context says so in its own words (renderKbText's are the script page's).
    kb: version ? renderKbText(version.output as unknown as TraceableBrandKB) : "",
    script: script ? { id: script.id, title: script.doc.header.title, text: renderScriptText(script.doc) } : null,
    avatars: renderAvatars(avatars),
  };
}
