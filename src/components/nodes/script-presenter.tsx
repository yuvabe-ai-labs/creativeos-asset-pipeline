"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useGalleryDrawer } from "@/components/canvas/gallery-drawer-context";
import { useScriptCast } from "@/hooks/use-script-cast";
import { AvatarFace } from "./avatar-face";
import { ScriptPersonStrip } from "./script-person-strip";

const ADD_CHIP =
  "nodrag h-auto gap-1 border border-dashed border-primary/40 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5 hover:text-primary";

// D298, D686 — the people row on the Script card: each connected avatar's face (opening that
// avatar's focus view) and their names. The "+ Avatar" chip shows until every cast member has an
// avatar, once the script is parsed: casting comes after the script, so the chip waits for the parse.
export function ScriptPresenterRow({ scriptId, parsed }: { scriptId: string; parsed: boolean }) {
  const { people, missing } = useScriptCast(scriptId);
  const setFocusedNodeId = useCanvasStore((s) => s.setFocusedNodeId);
  const { openDrawer } = useGalleryDrawer();
  const canEdit = useCanvasEditable();
  const showAdd = parsed && canEdit && (people.length === 0 || missing.length > 0);

  return (
    <>
      {people.length > 0 && (
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0 -space-x-1.5">
            {people.map((p) => (
              <Button
                key={p.avatarNodeId}
                variant="ghost"
                onClick={() => setFocusedNodeId(p.avatarNodeId)}
                aria-label={`Open ${p.avatar.name}`}
                title={p.avatar.name}
                className="nodrag size-auto rounded-full p-0 ring-2 ring-card hover:bg-transparent"
              >
                <AvatarFace avatar={p.avatar} size="sm" />
              </Button>
            ))}
          </span>
          <span className="min-w-0 truncate text-xs font-medium">{people.map((p) => p.avatar.name).join(", ")}</span>
          <span className="ml-auto shrink-0 text-[0.65rem] text-muted-foreground">
            {people.length === 1 ? "Avatar" : "Avatars"}
          </span>
        </div>
      )}
      {showAdd && (
        <Button
          variant="ghost"
          onClick={() => openDrawer({ tab: "avatars", connectToNodeId: scriptId })}
          className={cn(ADD_CHIP, "self-start")}
        >
          <Plus className="size-3" strokeWidth={1.5} />
          Avatar
        </Button>
      )}
    </>
  );
}

// D298, D686 — the people block in the Script's focus view: one strip per connected avatar, then
// "Add an avatar". `onOpenGallery` is the focus view's own close path followed by opening the
// gallery: the gallery cannot sit over a modal sheet, and closing first keeps the focus view's
// guard against unsaved edits.
export function ScriptPresenterBlock({ scriptId, onOpenGallery }: { scriptId: string; onOpenGallery: () => void }) {
  const cast = useScriptCast(scriptId);
  const canEdit = useCanvasEditable();

  const help = cast.people.length === 0
    ? "Optional. The people whose faces and voices this script's stills and videos use."
    : "On-camera shots from this script use each person's face and voice when they're made into stills and videos.";

  // D693 — the people sit in one row of pills, wrapping only when there are many. With nobody yet,
  // the sentence explains the block; once people are in, it moves into the add chip's title.
  return (
    <div className="flex flex-wrap items-center gap-2">
      {cast.people.map((p) => (
        <ScriptPersonStrip key={p.avatarNodeId} scriptId={scriptId} person={p} cast={cast} />
      ))}
      {canEdit && (
        <Button variant="ghost" onClick={onOpenGallery} className={ADD_CHIP} title={cast.people.length > 0 ? help : undefined}>
          <Plus className="size-3" strokeWidth={1.5} />
          Add an avatar
        </Button>
      )}
      {(cast.people.length === 0 || !canEdit) && <span className="text-xs text-muted-foreground">{help}</span>}
    </div>
  );
}
