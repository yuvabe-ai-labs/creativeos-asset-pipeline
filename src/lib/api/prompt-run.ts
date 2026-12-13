import "server-only";
import { insertVersion, setActiveVersion } from "@/lib/db/versions";
import { insertGeneration, succeedGeneration, failGeneration } from "@/lib/db/generations";
import { NO_PRICE_MESSAGE, NoPriceError, priceForNewRun } from "@/lib/ai-models/run-price";
import { PROMPT_MODEL_ID } from "@/lib/ai-models/service-models";
import { promptFlatCredits, promptRunRecord } from "@/lib/ai-models/service-price";
import {
  reserveCredits,
  settleGeneration,
  refundReservation,
  CreditLimitError,
} from "@/lib/db/credit-transactions";
import type { GenerationRow } from "@/lib/db/types";
import { creditLimitError } from "@/lib/billing/credit-limit-error";

export { CreditLimitError };

/** The token counts every OpenAI chat response reports. */
export type TokenUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
};

// The shape a model call hands back: the canonical token counts (TokenUsage), plus whatever else
// the provider included (e.g. prompt_tokens_details, completion_tokens_details) passed through
// untouched. D559 - promptRunRecord prices the recorded token cost from these counts and the
// cached-token detail, and the raw object is what gets persisted. Callers must NOT narrow usage
// before returning it here: narrowing would drop fields a future pricing change might need.
export type ModelUsage = TokenUsage & Record<string, unknown>;

// The credit + version envelope around one text-model call — reserve → insert the generation
// row → invoke the model → settle (success) or refund (failure) → insert the version → move
// the active pointer. Moved out of video-prompt/route.ts (Task 12), whose own header comment
// records that it "previously logged a version but never joined the credit ledger at all" — a
// real shipped defect. Extracted before a second prompt-type route (multishot) exists, so
// that route is written against this helper instead of against a second copy of the same
// reserve/settle/refund flow, where the same defect could reappear.
//
// Deliberately NOT owned here: the shape of the FAILED version written on error.
// video-prompt/route.ts always logs a failed attempt as a version, but the fields it writes
// (targetProvider, promptId, promptVersion, the frozen request) are route-specific. The route
// supplies that write as `onFailure`, which this function calls before its own
// failGeneration/refundReservation cleanup — preserving the original call order
// (insertVersion(failed) → failGeneration → refundReservation) across the extraction — and
// then rethrows the original error regardless of what onFailure does.
export async function runPromptGeneration<T>(args: {
  nodeId: string;
  orgId: string;
  clientId?: string;
  userId?: string;
  userEmail?: string | null;
  // R11.1: the maker, as a real user reference — forwarded to insertVersion's operatorUserId.
  operatorUserId?: string | null;
  type: GenerationRow["type"];
  model: string;
  // D559 — the flat price is `request` + one `input_image` per attachment, read from the row.
  attachmentCount: number;
  // D618 — the catalog id of the model that writes this run ("openai:gpt-6-luna"), when it is not
  // the prompt row's own. Credits stay the prompt row's flat price; this model's token rates price
  // the recorded cost.
  tokenPriceModelId?: string;
  generationParamsSnapshot?: Record<string, unknown>;
  generationInputsSnapshot?: Record<string, unknown>;
  // Everything the success version's inputs_used/params_used should carry EXCEPT tokensUsed,
  // which this function fills in from the call's own usage figure.
  inputsUsed: Record<string, unknown>;
  paramsUsed: Record<string, unknown>;
  call: () => Promise<{ output: T; usage: ModelUsage | null }>;
  // Invoked on the error path, before failGeneration/refundReservation — mirrors the call
  // order this route had before the extraction (insertVersion(failed) → failGeneration →
  // refundReservation). Route-specific because the failed version's own fields
  // (targetProvider, promptId, promptVersion, the frozen request) aren't known here. A
  // throwing onFailure is swallowed so it can never mask the real error, which always
  // propagates regardless of what onFailure does.
  onFailure?: (error: unknown) => Promise<void> | void;
}): Promise<{ output: T; versionId: string; generationId: string; usage: ModelUsage | null }> {
  // D559 — the row is looked up before anything is recorded: no row, no run.
  const ownTokenPrice = !args.tokenPriceModelId || args.tokenPriceModelId === PROMPT_MODEL_ID;
  const [price, tokenPrice] = await Promise.all([
    priceForNewRun(PROMPT_MODEL_ID),
    ownTokenPrice ? Promise.resolve(undefined) : priceForNewRun(args.tokenPriceModelId!),
  ]);
  const estimate = price ? promptFlatCredits(price, args.attachmentCount) : null;
  if (!price || estimate === null) throw new NoPriceError(NO_PRICE_MESSAGE);

  const generation = await insertGeneration({
    nodeId: args.nodeId,
    orgId: args.orgId,
    clientId: args.clientId,
    userId: args.userId,
    userEmail: args.userEmail,
    type: args.type,
    modelUsed: args.model,
    paramsSnapshot: args.generationParamsSnapshot,
    inputsSnapshot: args.generationInputsSnapshot,
    modelPriceId: price.id,
  });

  try {
    const reservation = await reserveCredits(args.orgId, generation.id, estimate);
    if (!reservation.ok) {
      throw creditLimitError(reservation.reason);
    }

    const { output, usage } = await args.call();

    const version = await insertVersion({
      nodeId: args.nodeId,
      operatorUserId: args.operatorUserId,
      inputsUsed: args.inputsUsed,
      paramsUsed: { ...args.paramsUsed, tokensUsed: usage ?? null },
      modelUsed: args.model,
      output,
    });
    await setActiveVersion(args.nodeId, version.id);

    // D559 — a prompt run keeps its flat price, set in the database, for reserve and settle. The
    // token cost OpenAI billed is recorded for comparison and never drives credits_charged.
    const record = promptRunRecord(price, usage, args.attachmentCount, tokenPrice);
    const credits = record?.credits ?? estimate;
    await settleGeneration({ orgId: args.orgId, generationId: generation.id, actualAmount: credits });
    await succeedGeneration({
      generationId: generation.id,
      versionId: version.id,
      costUsd: record?.costUsd ?? undefined,
      creditsCharged: credits,
      tokensUsed: usage ? { ...usage } : null,
      providerBill: record?.bill ?? null,
      outputSnapshot: typeof output === "string" ? output : JSON.stringify(output),
    });

    return { output, versionId: version.id, generationId: generation.id, usage };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Generation failed";
    if (args.onFailure) {
      try {
        await args.onFailure(e);
      } catch {
        // A failing onFailure must not mask the original error below — swallow and continue
        // the same cleanup every other failure path gets.
      }
    }
    await failGeneration({ generationId: generation.id, error: message }).catch(() => null);
    await refundReservation({ orgId: args.orgId, generationId: generation.id }).catch(() => null);
    throw e;
  }
}
