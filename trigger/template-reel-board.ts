// trigger/template-reel-board.ts
// Writes one template reel's script and draws its rough sketches (D691, D692): one Gemini call
// for the script when the reel has none, then one charged image per shot, three at a time. Each
// reel runs in its own task, so one failing never holds up another.
//
// Every @/lib import is dynamic — those modules carry `import "server-only"`, a Next.js sentinel
// Trigger.dev's separate build must not evaluate statically (see reconcile-stuck-generations.ts).
//
// One attempt: every sketch is paid, and a retry would draw and charge the finished ones again.
// The limit of 15 minutes is also how long a reel may read "drawing" with no change before the
// app shows it as stopped (REEL_STUCK_MS): keep the two the same.
import { task } from "@trigger.dev/sdk";

type Payload = { reelId: string; clientId: string; userId: string | null; shotIds: string[] | "missing" | "all"; token: string };

export const templateReelBoardTask = task({
  id: "template-reel-board",
  maxDuration: 900,
  retry: { maxAttempts: 1 },
  run: async (payload: Payload) => {
    const { runReelBoard } = await import("@/lib/reels/board/run");
    // runReelBoard settles the reel itself, ready or failed, and never throws for a bad sketch.
    await runReelBoard(payload);
  },
  // A timeout or out-of-memory never reaches runReelBoard's catch: settle the reel here.
  onFailure: async ({ payload }) => {
    const [{ failReelIfLive }, { REEL_STOPPED }] = await Promise.all([import("@/lib/db/reels"), import("@/lib/reels/constants")]);
    // Only the reel this run still holds: one started again since belongs to another run.
    await failReelIfLive(payload.reelId, REEL_STOPPED, payload.token);
  },
});
