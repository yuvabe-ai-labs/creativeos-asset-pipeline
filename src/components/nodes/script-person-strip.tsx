"use client";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useLinkCast } from "@/hooks/queries/visualise";
import { useRefreshScriptPeople } from "@/hooks/queries/script-people";
import { avatarVoiceLine } from "@/lib/avatars/canvas";
import type { ShotPersonView } from "@/hooks/use-shot-people";
import type { ScriptCast } from "@/hooks/use-script-cast";
import { AvatarFace } from "./avatar-face";

/** Who this avatar is in the script, in a few words. Null when there is nothing to say. */
function roleLine(person: ShotPersonView, hasCast: boolean): string | null {
  if (person.status === "duplicate") return `Not used: ${person.castName ?? "this person"} already has an avatar`;
  if (person.status === "notInCast") return "Not used: everyone in the cast already has an avatar";
  if (person.status === "noCast") return "This script has no saved cast, so only the newest avatar is used.";
  if (person.castId) return person.isLead ? `${person.castName} · Lead` : person.castName;
  return hasCast ? "Not in this script's cast" : null;
}

// D686 — one person connected to the script, in its focus view: face, name and voice, who they are
// in the script, and for an avatar outside the cast, a picker that links it to a cast member.
export function ScriptPersonStrip({ scriptId, person, cast }: { scriptId: string; person: ShotPersonView; cast: ScriptCast }) {
  const clientId = useClientId();
  const canEdit = useCanvasEditable();
  const disconnectNodes = useCanvasStore((s) => s.disconnectNodes);
  const refreshScriptPeople = useRefreshScriptPeople(useCanvasId());
  const linkCast = useLinkCast(clientId, cast.savedScriptId ?? "");
  const { avatar } = person;
  const role = roleLine(person, cast.cast.length > 0);
  const canLink = canEdit && !person.castId && person.status === "used" && cast.savedScriptId !== null && cast.missing.length > 0;

  return (
    <div className="flex max-w-full items-center gap-4 rounded-xl bg-muted/60 py-2.5 pl-2.5 pr-4">
      <AvatarFace avatar={avatar} size="md" />
      <div className="flex min-w-0 flex-col">
        <span className="whitespace-nowrap text-sm font-medium">
          {avatar.name}
          <span className="font-normal text-muted-foreground"> · {avatarVoiceLine(avatar.voice)}</span>
        </span>
        {role && <span className="text-xs text-muted-foreground">{role}</span>}
      </div>
      {canLink && (
        <Select
          value={null}
          disabled={linkCast.isPending}
          onValueChange={(castId) => {
            if (!castId) return;
            linkCast.mutate({ castId: String(castId), avatarId: person.avatarId }, { onSettled: () => void refreshScriptPeople() });
          }}
        >
          <SelectTrigger size="sm" className="w-44 bg-card" aria-label={`Link ${avatar.name} to someone in the cast`}>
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
          size="sm"
          className="ml-auto shrink-0 text-muted-foreground"
          onClick={() => disconnectNodes(person.avatarNodeId, scriptId)}
        >
          Remove
        </Button>
      )}
    </div>
  );
}
