"use client";

import { toast } from "sonner";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { useSetStoryboardStyle } from "@/hooks/queries/visualise";
import { errorMessage } from "@/lib/avatars/utils";
import type { StoryboardStyle } from "@/lib/scripts/schema";

/** D630 — how the whole storyboard is drawn: marker sketches or real pictures. */
export const STORYBOARD_STYLE_LABEL: Record<StoryboardStyle, string> = { sketch: "Sketch", real: "Real" };

const OPTIONS = (["sketch", "real"] as const).map((value) => ({ value, label: STORYBOARD_STYLE_LABEL[value], available: true }));

/** D630 — the storyboard's style, for every panel drawn after it changes. Saved on the script, so
 *  everyone drawing this storyboard draws it the same way. */
export function StoryboardStyleToggle({ clientId, scriptId, value, disabled }: {
  clientId: string;
  scriptId: string;
  value: StoryboardStyle;
  disabled?: boolean;
}) {
  const setStyle = useSetStoryboardStyle(clientId, scriptId);
  return (
    <EditorChoiceToggle
      label="Storyboard style"
      value={value}
      options={OPTIONS}
      disabled={disabled || setStyle.isPending}
      className="w-40"
      onChange={(next) => setStyle.mutate(next, { onError: (e) => toast.error(errorMessage(e, "Could not change the storyboard style")) })}
    />
  );
}
