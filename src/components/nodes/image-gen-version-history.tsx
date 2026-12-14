"use client";

import type { ImageTokenUsage } from "@/lib/image-gen/types";
import { describeVersionParams } from "@/lib/generations/version-params";
import { useImageModels } from "@/hooks/queries/ai-models";
import type { VersionDecisionSummary } from "@/lib/approval";
import { versionLabelsById } from "@/lib/generations/version-labels";
import { VersionList } from "./version-list";
import { VersionThumb } from "./version-thumb";

export type ImageGenVersionSummary = {
  id: string;
  output: string | null;   // image URL
  error: string | null;
  modelUsed?: string | null;
  // The raw `node_versions.params_used` record: the model's own params plus the pipeline's
  // bookkeeping. `modelId`/`tokensUsed` are called out because callers read them by name;
  // everything else is read through the model's param specs (lib/generations/version-params).
  paramsUsed: Record<string, unknown> & {
    modelId?: string;
    tokensUsed?: ImageTokenUsage | null;
  };
  createdAt: string;
  decision: "pass" | "fail" | null;
  note: string | null;
  // D29 approval flag (distinct from decision).
  approvalStatus?: "pending" | "approved" | "changes_requested";
  // R11.3/R11.4: resolved display names, else the legacy fallback, else null (D168).
  makerName?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  // D173: every decision made on this version, newest first.
  decisions?: VersionDecisionSummary[];
  inputsUsed?: {
    baseVersionId?: string | null;
    instruction?: string;
    intent?: string;
    /** D454 — "storyboard" on a storyboard Composite's v1; D626 reads its pictures back. */
    source?: string;
    referenceImageUrls?: string[];
  };
  // Real settled credits — null for legacy versions predating the credit system.
  creditsCharged?: number | null;
};

type Props = {
  versions: ImageGenVersionSummary[];
  activeVersionId: string | null;
  viewedVersionId: string | null;
  onView: (versionId: string) => void;
};

// D180/D383: the row shell lives in VersionList. This file supplies only what is specific to an
// image version: the thumbnail, the summary line and the generation metadata.
export function ImageGenVersionHistory({ versions, activeVersionId, viewedVersionId, onView }: Props) {
  const images = useImageModels();
  // versionId → "vN" label, so an edit can name the version it was derived from.
  const labelById = versionLabelsById(versions);

  const rows = versions.map((v) => {
    const versionModelId = v.paramsUsed?.modelId ?? v.modelUsed ?? "";
    // The catalog's label; a model it doesn't hold shows none (never the id).
    const modelLabel = images.get(versionModelId)?.label ?? "";
    // YUV-295: what this version was actually generated with. Without it two rows for the
    // same prompt are indistinguishable — and since restoring one now also restores its
    // model and params, the row has to show what restoring would apply.
    const paramSummary = describeVersionParams(
      images.get(versionModelId)?.params,
      v.paramsUsed ?? {},
    )
      .map((p) => `${p.label}: ${p.value}`)
      .join(" · ");

    return {
      id: v.id,
      createdAt: v.createdAt,
      error: v.error,
      approvalStatus: v.approvalStatus,
      makerName: v.makerName,
      decisions: v.decisions,
      thumb: v.output ? <VersionThumb kind="image" src={v.output} /> : undefined,
      summary: modelLabel || undefined,
      meta: (
        <>
          {modelLabel && (
            <p className="line-clamp-1 text-[0.7rem] leading-snug text-muted-foreground">
              {modelLabel}
            </p>
          )}
          {paramSummary && (
            <p className="mt-0.5 line-clamp-2 text-[0.65rem] leading-snug text-muted-foreground/80">
              {paramSummary}
            </p>
          )}
          {v.inputsUsed?.baseVersionId && (
            <p className="mt-0.5 text-[0.65rem] leading-snug text-primary/70">
              edited from {labelById.get(v.inputsUsed.baseVersionId) ?? "an earlier version"}
            </p>
          )}
          {v.inputsUsed?.instruction && (
            <p className="mt-0.5 line-clamp-1 text-[0.7rem] leading-snug text-muted-foreground">
              “{v.inputsUsed.instruction}”
            </p>
          )}
        </>
      ),
    };
  });

  return <VersionList rows={rows} activeVersionId={activeVersionId} viewedVersionId={viewedVersionId} onView={onView} />;
}
