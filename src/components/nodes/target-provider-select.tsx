"use client";

import { Cpu } from "lucide-react";
import { FieldLabel } from "./field-label";
import { ParamChipGroup } from "./param-chip-group";
import type { VideoProvider } from "@/prompts/video-prompt-generate";
import { useVideoModels } from "@/hooks/queries/ai-models";
import { promptTargetOf } from "@/lib/video-gen/prompt-provider";

// Every member of VideoProvider must appear here. The chips match on value, so a provider missing
// from this list renders the field with NOTHING selected — and because a connected Video Gen node
// locks the control, the operator cannot correct it. That is what happened when `provider` gained
// "gemini" and providerOf cast it away; it recurs the moment a fourth model family is added.
const OPTIONS: { value: VideoProvider; label: string }[] = [
  { value: "veo", label: "Veo" },
  { value: "kling", label: "Kling" },
  { value: "gemini-omni", label: "Omni" },
  { value: "seedance", label: "Seedance" },
  { value: "kling-4", label: "Kling 4.0" },
  { value: "happy-wan", label: "HappyWan" },
  { value: "h3", label: "H3 Max" },
];

// D77: which video model family this motion prompt is written for. Locks to a connected
// Video Gen node's provider when present (single source of truth); editable otherwise.
export function TargetProviderSelect({
  value,
  onChange,
  lockedLabel,
}: {
  value: VideoProvider;
  onChange: (value: VideoProvider) => void;
  lockedLabel?: string; // set → disabled, shows the reason (e.g. "set by connected video node")
}) {
  // A target is offered only while one of its video models is live, so a model hidden in Admin
  // leaves this row too. The current value always stays, or the field would show nothing selected.
  const videos = useVideoModels();
  const liveTargets = new Set(
    videos.all.filter((m) => videos.status(m.id) === "live").map((m) => promptTargetOf(m)),
  );
  const options = OPTIONS.filter((o) => o.value === value || liveTargets.has(o.value));
  return (
    // The lock reason rides on `title` instead of a caption line: as a paragraph it
    // was both visual noise and — being wider than the two chips above it — the thing
    // forcing this column wide enough to wrap Speed onto a second row beside it.
    <div className="space-y-2" title={lockedLabel}>
      <FieldLabel icon={Cpu} label="Target model" />
      <ParamChipGroup
        options={options}
        value={value}
        onValueChange={(v) => onChange(v as VideoProvider)}
        disabled={Boolean(lockedLabel)}
      />
    </div>
  );
}
