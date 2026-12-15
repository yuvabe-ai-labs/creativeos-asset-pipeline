"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ScriptContextCard } from "@/components/scripts/script-context-card";
import { ScriptSheetFrame } from "@/components/scripts/script-sheet-frame";
import { usePickTake, useReopenScript, useSetVisualiseField } from "@/hooks/queries/visualise";
import { ScriptEditProvider, type ScriptEdit } from "@/components/scripts/script-edit-context";
import { useImageModels } from "@/hooks/queries/ai-models";
import { errorMessage } from "@/lib/avatars/utils";
import { formatRange, timeShots } from "@/lib/scripts/timeline";
import { Label } from "@/components/ui/label";
import { AvatarAdvancedSettings } from "@/components/avatars/avatar-advanced-settings";
import { AvatarModelSelect } from "@/components/avatars/avatar-model-select";
import { panelModelIds } from "@/lib/scripts/visualise/constants";
import { BoardChips } from "./board-chips";
import { GenerateAllDialog } from "./generate-all-dialog";
import { StoryboardStyleToggle } from "./storyboard-style-toggle";
import { panelStyle } from "@/lib/scripts/visualise/panel-prompt";
import { PanelDialog } from "./panel-dialog";
import { PanelTile } from "./panel-tile";
import { StoryboardGrid } from "./storyboard-grid";
import { VisualiseReadiness } from "./visualise-readiness";
import { useCan } from "@/components/permissions/use-can";
import { useVisualiseBoardActions } from "./visualise-board-context";
import { FollowTarget } from "./script-follow-context";

// Spec 3 §4, laid out as a storyboard sheet (D465): the readiness line across the top; the summary
// card with the cast, locations and products as chips; then every shot's panel at full width, each
// with its shot written underneath. Spec 4 adds its review through `review` (MP4).

/** Spec 4's layer on the board (merge point MP4): its actions on the readiness line, a comment
 *  marker on each part, and the Comments column. Left out, the view is exactly spec 3's. */
export type VisualiseReview = {
  actions: ReactNode;
  contextMarker: ReactNode;
  shotMarker: (shotId: string) => ReactNode;
  castMarker: (castId: string) => ReactNode;
  /** Absent until something has been shared, so the board keeps its two panes. */
  column?: ReactNode;
};

/** The board, the panel model, the draws and the asset actions come from VisualiseBoardProvider
 *  (piece 5.1), which the copilot's panel shares. */
export function VisualiseView({ clientId, review }: { clientId: string; review?: VisualiseReview }) {
  const router = useRouter();
  const { data: { script, board }, panelModelId, setPanelModelId, draws, model } = useVisualiseBoardActions();
  const images = useImageModels();
  const reopen = useReopenScript(clientId, script.id);
  const canReopen = useCan("approve", clientId);
  // Typing the script's text is an edit: it needs Generate (D538), like every other change by hand.
  const canEditText = useCan("edit", clientId);
  const setField = useSetVisualiseField(clientId, script.id);
  // D489 — the script's text is typed here while it is in Visualise; In review it is read-only,
  // as the client was sent it. Adding or removing shots stays with the copilot (Reopen).
  const edit: ScriptEdit | null = script.stage === "visualise" && canEditText
    ? {
        commit: (path, value) => setField.mutate({ path, value }, { onError: (e) => toast.error(errorMessage(e, "Could not save that change")) }),
        busyPath: null,
      }
    : null;
  const pick = usePickTake(clientId, script.id);
  const [openShot, setOpenShot] = useState<string | null>(null);
  const timed = useMemo(() => timeShots(script.doc.shots), [script.doc.shots]);
  const shotLabel = (shotId: string) => `S${script.doc.shots.findIndex((s) => s.id === shotId) + 1}`;
  const openTimed = openShot ? timed.find((t) => t.shot.id === openShot) : undefined;
  const castNames = (ids: string[]) => ids.map((id) => script.doc.cast.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n));

  const onReopen = async () => {
    try {
      await reopen.mutateAsync();
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e, "Could not reopen the script"));
    }
  };

  return (
    <MaybeScriptEdit edit={edit}>
    <div className="flex flex-col gap-6">
      <VisualiseReadiness
        canReopen={canReopen}
        stage={script.stage}
        readiness={model.readiness}
        kitsFound={board.kits.length > 0}
        reopening={reopen.isPending}
        onReopen={() => void onReopen()}
        extra={review?.actions}
      />
      <ScriptSheetFrame column={review?.column}>
        <ScriptContextCard
          doc={script.doc}
          stage={script.stage}
          after={review?.contextMarker}
          side={
            <BoardChips
              clientId={clientId}
              scriptId={script.id}
              doc={script.doc}
              avatars={model.avatars}
              faces={model.avatarFaces}
              castMarker={review?.castMarker}
            />
          }
        />
        <StoryboardGrid
          settings={
            <AvatarAdvancedSettings className="max-w-sm">
              <Label htmlFor="panel-model" className="text-xs text-muted-foreground">Image model for panels</Label>
              <AvatarModelSelect id="panel-model" value={panelModelId} onChange={setPanelModelId} modelIds={panelModelIds(images, null)} />
            </AvatarAdvancedSettings>
          }
          action={
            <div className="flex items-center gap-3">
              {/* D630 — the style for the whole storyboard, beside the button that draws it. */}
              <StoryboardStyleToggle
                clientId={clientId}
                scriptId={script.id}
                value={panelStyle(script.doc)}
                disabled={!canEditText || draws.drawingAll}
              />
              <GenerateAllDialog
                plan={model.plan}
                busy={draws.drawingAll}
                style={panelStyle(script.doc)}
                onConfirm={() => void draws.drawAll(model.plan.shotIds)}
              />
            </div>
          }
        >
          {timed.map((t) => (
            <FollowTarget key={t.shot.id} id={`shot:${t.shot.id}`}>
            <PanelTile
              shot={t.shot}
              doc={script.doc}
              label={`S${t.index + 1}`}
              time={formatRange(t.start, t.end)}
              view={model.views.get(t.shot.id)!}
              aspect={model.aspect}
              credits={model.credits.get(t.shot.id) ?? null}
              onDraw={() => void draws.draw(t.shot.id)}
              onRedraw={(body) => void draws.draw(t.shot.id, body)}
              onVersions={() => setOpenShot(t.shot.id)}
              shotMarker={review?.shotMarker(t.shot.id)}
            />
            </FollowTarget>
          ))}
        </StoryboardGrid>
      </ScriptSheetFrame>
      {openShot && openTimed && model.views.get(openShot) && (
        <PanelDialog
          open
          onOpenChange={(o) => { if (!o) setOpenShot(null); }}
          label={shotLabel(openShot)}
          time={formatRange(openTimed.start, openTimed.end)}
          view={model.views.get(openShot)!}
          inputs={model.inputs.get(openShot)!}
          aspect={model.aspect}
          credits={model.credits.get(openShot) ?? null}
          picking={pick.isPending}
          onPick={(takeId) => pick.mutate(
            { shotId: openShot, takeId },
            { onError: (e) => toast.error(errorMessage(e, "Could not set this version")) },
          )}
          onDraw={(body) => void draws.draw(openShot, body)}
          shot={openTimed.shot}
          castNames={castNames(openTimed.shot.onScreen)}
          onGenerate={() => void draws.draw(openShot)}
        />
      )}
    </div>
    </MaybeScriptEdit>
  );
}

/** Without a ScriptEditProvider every ScriptText renders as plain text. */
function MaybeScriptEdit({ edit, children }: { edit: ScriptEdit | null; children: ReactNode }) {
  return edit ? <ScriptEditProvider value={edit}>{children}</ScriptEditProvider> : <>{children}</>;
}
