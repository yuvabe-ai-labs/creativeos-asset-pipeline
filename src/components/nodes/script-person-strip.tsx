"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useLinkCast } from "@/hooks/queries/visualise";
import { useRefreshScriptPeople } from "@/hooks/queries/script-people";
import { useStoreAvatar } from "@/hooks/queries/avatars";
import { CastSlotVoice } from "@/components/visualise/cast-slot-voice";
import { cn } from "@/lib/utils";
import { avatarVoiceLine } from "@/lib/avatars/canvas";
import type { ShotPersonView } from "@/hooks/use-shot-people";
import type { ScriptCast } from "@/hooks/use-script-cast";
import { AvatarFace } from "./avatar-face";

/** Who this avatar is in the script, in a few words. Null when there is nothing to say. */
function roleLine(person: ShotPersonView, hasCast: boolean): string | null {
  if (person.status === "duplicate") return `Not used: ${person.castName ?? "this person"} already has an avatar`;
  if (person.status === "notInCast") return "Not used: everyone in the cast already has an avatar";
  if (person.status === "noCast") return "This script has no saved cast, so only the newest avatar is used.";
  if (person.castId) {
    // The cast name usually is the avatar's own name, already on the pill: show it only when it differs.
    const named = person.castName && person.castName !== person.avatar.name ? person.castName : null;
    return [named, person.isLead ? "Lead" : null].filter(Boolean).join(" · ") || null;
  }
  return hasCast ? "Not in this script's cast" : null;
}

// D687, D694 — one person connected to the script, in its focus view, as a pill in one row: face,
// name, who they are in the script, and their voice picker (the cast card's own picker). An avatar
// outside the cast gets a picker that links it to a cast member. Remove shows on hover or focus.
export function ScriptPersonStrip({ scriptId, person, cast }: { scriptId: string; person: ShotPersonView; cast: ScriptCast }) {
  const clientId = useClientId();
  const canEdit = useCanvasEditable();
  const disconnectNodes = useCanvasStore((s) => s.disconnectNodes);
  const refreshScriptPeople = useRefreshScriptPeople(useCanvasId());
  const linkCast = useLinkCast(clientId, cast.savedScriptId ?? "");
  const storeAvatar = useStoreAvatar(clientId);
  const { avatar } = person;
  const role = roleLine(person, cast.cast.length > 0);
  const unused = person.status !== "used";
  const canLink = canEdit && !person.castId && person.status === "used" && cast.savedScriptId !== null && cast.missing.length > 0;

  return (
    <div
      className={cn(
        "group flex max-w-full items-center gap-2 rounded-full bg-muted/60 py-1 pl-1 pr-1.5",
        unused && "border border-dashed border-border bg-transparent",
      )}
    >
      <AvatarFace avatar={avatar} size="chip" />
      <span className="whitespace-nowrap text-sm font-medium">{avatar.name}</span>
      {role && (
        <span className={cn("max-w-56 truncate text-xs", unused ? "text-warning-text" : "text-muted-foreground")} title={role}>
          {role}
        </span>
      )}
      {canEdit ? (
        <CastSlotVoice clientId={clientId} castId={person.avatarNodeId} avatar={avatar} onChanged={storeAvatar} compact />
      ) : (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{avatarVoiceLine(avatar.voice)}</span>
      )}
      {canLink && (
        <Select
          value={null}
          disabled={linkCast.isPending}
          onValueChange={(castId) => {
            if (!castId) return;
            linkCast.mutate({ castId: String(castId), avatarId: person.avatarId }, { onSettled: () => void refreshScriptPeople() });
          }}
        >
          <SelectTrigger size="sm" className="h-6 w-36 rounded-full bg-card text-xs" aria-label={`Link ${avatar.name} to someone in the cast`}>
            <SelectValue>{linkCast.isPending ? "Linking…" : "Link to…"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {cast.missing.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {canEdit && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove ${avatar.name} from this script`}
          title="Remove from this script"
          className="shrink-0 rounded-full text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => disconnectNodes(person.avatarNodeId, scriptId)}
        >
          <X className="size-3" strokeWidth={1.5} />
        </Button>
      )}
    </div>
  );
}
