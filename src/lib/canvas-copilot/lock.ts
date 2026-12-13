import { apiError } from "@/lib/api/route-helpers";

/** Only the session that holds the canvas acts on it (spec §11); null when this one does. */
export function lockRefusal(holder: string | null, sessionId: string): ReturnType<typeof apiError> | null {
  return holder === sessionId ? null : apiError("Someone else has this canvas open.", 409);
}
