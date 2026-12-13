import type { TurnLine, TurnTrace } from "@/lib/journey/kb-copilot/trace";
import { readJson } from "./read-json";

/** Where a thread's traces are read: the client's onboarding thread, or one canvas's thread (D602). */
const tracesUrl = (clientId: string, canvasId?: string) =>
  canvasId ? `/api/canvases/${canvasId}/copilot/traces` : `/api/clients/${clientId}/copilot/traces`;

// Copilot turn traces (D521): the lines of a client's recent turns, and one turn's whole trace. With
// a canvas id, the turns of that canvas's thread instead.
class CopilotTracesService {
  async lines(clientId: string, canvasId?: string): Promise<TurnLine[]> {
    const res = await fetch(tracesUrl(clientId, canvasId));
    return (await readJson<{ lines: TurnLine[] }>(res, "The turns could not be loaded.")).lines;
  }

  async trace(clientId: string, traceId: string, canvasId?: string): Promise<TurnLine & { trace: TurnTrace }> {
    const res = await fetch(`${tracesUrl(clientId, canvasId)}/${traceId}`);
    return readJson<TurnLine & { trace: TurnTrace }>(res, "The trace could not be loaded.");
  }
}

export const copilotTracesService = new CopilotTracesService();
