import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { ApiError } from "@/services/read-json";

/** A refused press, as a person reads it: the credit wording for a refusal over credits, the
 *  server's own sentence otherwise (a board still being drawn, a clip still being made, a price not set). */
export function refusalMessage(e: Error): string {
  return e instanceof ApiError && e.status === 402 ? creditRefusalMessage(e.message) : e.message;
}
