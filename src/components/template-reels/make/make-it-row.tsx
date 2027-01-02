"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Avatar } from "@/lib/avatars/schema";
import { SEEDANCE_NO_PHOTO } from "@/lib/reels/clip/models";
import { TRANSITIONS, transitionsNote, type FinishAction } from "@/lib/reels/constants";
import type { CaptionStyle, ClipTransitions, EndCardKind, FinishSettings as Settings, HeardWord, Reel, TransitionKind } from "@/lib/reels/schema";
import { pickTransitions } from "../../../../public/reel-finish/transitions.mjs";
import { useFinishAction, useFinishPreview, useSaveFinishSettings } from "@/hooks/queries/reels";
import { AvatarTile } from "./avatar-tile";
import { ChoiceGroup } from "./choice-group";
import { ClipFinishNote } from "./clip-finish-note";
import { ClipMenu, ClipVersions } from "./clip-card-tools";
import { ClipLines } from "./clip-lines";
import { ClipPlayer } from "./clip-player";
import { ClipPromptButton, ClipPromptSheet } from "./clip-prompt";
import { FinishPreview } from "./finish-preview";
import { FinishSettings } from "./finish-settings";
import { PictureChoices } from "./picture-choices";
import { ResolutionChoice } from "./resolution-choice";
import { UploadPhotoTile } from "./upload-photo-tile";
import { clipChoices, clipView, endPreview, type ClipChoice } from "./use-clip-view";
import { useEndCard } from "./use-end-card";
import { useMakeIt } from "./use-make-it";

/** While another look is tried, which cut gets which transition with the tiles on: the same pick the
 *  preview page makes from the same words, so the line and the picture agree (D739). A clip not yet
 *  ranked gives no line (undefined), so the kept one stays: the next finish may add transitions. */
export function triedTransitionsLine(kept: ClipTransitions | null, allowed: readonly TransitionKind[], words: HeardWord[]): string | null | undefined {
  const picked = pickTransitions({ kept, allowed, words });
  if (picked.why === "no-cuts" || picked.why === "not-ranked") return undefined;
  return transitionsNote(picked.perCut, picked.why);
}

const field = "flex flex-col gap-1.5";
const fieldLabel = "text-xs font-semibold text-muted-foreground";

/** Under a ready board: what the clip is made with, then Make it, pressed once. The same on every
 *  video model. On the left (stacked on a narrow screen):
 *  - the video model, the shape and the resolution (1080p unless another is picked, D737);
 *  - the pictures the clip is made from, in two tabs: the product's pictures to send, and the main
 *    character: the reel's avatar with the description it is created from, and beside it the other
 *    ways to set it (one of the brand's avatars; on the models that take a photo, also one of the
 *    product's pictures or an upload). A reel with nobody on screen has the product's pictures only.
 *  On the right (under them on a narrow screen), the clip itself: empty until one is made, then the
 *  video, with its versions and three dots beside the title (D736); Make it sits under it. Once the newest
 *  clip is finished, its caption style, transitions and end card are chosen under the pictures (D734, D739, D742): the
 *  clip then plays with the tiles pressed, and Finish again makes the finished reel with them.
 *  While the clip is made the section stays as it was sent, locked, and the button says so. */
export function MakeItRow({ reel, clientId, batchId, avatars, mayGenerate, making = false, locked: held = false }: {
  reel: Reel;
  clientId: string;
  batchId: string;
  /** The brand's avatars, read once for the page; undefined while not known. */
  avatars: readonly Avatar[] | undefined;
  mayGenerate: boolean;
  /** The reel's clip is being made: every choice is locked until it is made or has failed. */
  making?: boolean;
  /** The board is being changed (a shot added, the lines rewritten): every choice and the button are off, and the
   *  button keeps its words; no clip is being made. */
  locked?: boolean;
}) {
  const m = useMakeIt(reel, clientId, batchId, avatars);
  // From the press itself, before the page has read that the clip started.
  const locked = making || m.making || held;
  const pictures = reel.pictures.map((url, i) => ({ key: url, url, n: i + 1 }));
  const hasOthers = m.takesPhoto || m.brandAvatars.length > 0;
  const productPictures = (
    <PictureChoices
      note={m.takesPhoto ? "Untick any picture the clip should not be made from." : `${SEEDANCE_NO_PHOTO} Untick any picture that shows a person.`}
      kind="tick"
      pictures={pictures.map((p) => ({ ...p, name: `Send picture ${p.n}` }))}
      isOn={m.isSent}
      onPress={m.toggleSkipped}
      disabled={locked}
    />
  );
  // The version viewed, kept with the clip it was chosen under: a new clip shows the newest again.
  const newestId = reel.clips[reel.clips.length - 1]?.id ?? null;
  const [viewed, setViewed] = useState<{ under: string | null; id: string | null; asMade: boolean }>({ under: newestId, id: null, asMade: false });
  const current = viewed.under === newestId;
  const end = useEndCard(reel, clientId, batchId);
  // Compared with the end card's words as typed, so the preview follows each key.
  const view = clipView({ ...reel, endWords: end.clean }, current ? viewed.id : null);
  const asMade = current && viewed.asMade;
  const retry = useFinishAction(clientId, batchId);
  const shown = view.state === "ready" ? view.shown : null;
  const { captions } = view;
  // A clip names its model by id: the name is the one the model choice shows.
  const labelOf = (modelId: string) => m.modelOptions.find((o) => o.value === modelId)?.label ?? modelId;
  const failedClip = view.state === "failed" ? view.newest : null;
  // What the clip on screen was sent (D735), opened from its three dots. The player keeps an earlier
  // version on screen when the newest clip failed, so this follows the player's clip, not `shown`.
  const [promptOpen, setPromptOpen] = useState(false);
  const setAsMade = (next: boolean) => setViewed({ under: newestId, id: current ? viewed.id : null, asMade: next });
  const pressChoice = (key: ClipChoice["key"]) => {
    if (key === "prompt") setPromptOpen(true);
    if (key === "as-made") setAsMade(!asMade);
  };
  const saveStyle = useSaveFinishSettings(clientId, batchId, reel.id);
  // The clip's words are read only once another style is tried and this row is used (a board of
  // many reels reads nothing for them when it opens, rule 1), and once for each finished reel.
  const [used, setUsed] = useState(false);
  const markUsed = () => { if (!used) setUsed(true); };
  const trying = shown !== null && captions.offered && captions.changed;
  const previewed = useFinishPreview(clientId, reel.id, shown?.id ?? "", view.finish?.url ?? "", trying && used);
  const preview = trying && !asMade && previewed.data?.versionId === shown.id ? previewed.data : null;
  // A tile pressed saves the reel's whole settings: the other rows' tiles stay as the reel has them.
  const save = (settings: Settings) => {
    markUsed();
    saveStyle.mutate({ reelId: reel.id, settings });
    // The settings pressed are what plays, not the clip as made.
    setAsMade(false);
  };
  const typeEndWord: typeof end.type = (key, value) => {
    setAsMade(false);
    end.type(key, value);
  };
  const pickStyle = (captionStyle: CaptionStyle) => {
    if (captionStyle !== captions.chosen) save({ ...reel.finishSettings, captionStyle, transitions: captions.transitions });
  };
  const toggleTransition = (kind: TransitionKind) => {
    const on = captions.transitions;
    save({ ...reel.finishSettings, captionStyle: captions.chosen, transitions: TRANSITIONS.filter((k) => (k === kind ? !on.includes(k) : on.includes(k))) });
  };
  const pickEndCard = (kind: EndCardKind) => {
    if (kind !== captions.endCard) save({ ...reel.finishSettings, captionStyle: captions.chosen, transitions: captions.transitions, endCard: kind });
  };
  // The words typed are saved first: the finish reads them from the reel.
  const finish = async (action: FinishAction) => {
    if (await end.settle()) retry.mutate({ reelId: reel.id, action });
  };
  const transitionsLine = preview ? triedTransitionsLine(preview.transitions, captions.transitions, preview.words) : undefined;

  return (
    <div role="group" aria-label="Make this reel" onPointerEnter={markUsed} onFocus={markUsed} className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-4">
      <h3 className="font-display text-base font-semibold text-foreground">Make it</h3>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="flex min-w-0 flex-col gap-3">
      <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)]">
        <ChoiceGroup title="Select a model and aspect ratio">
          <div className={field}>
            <span className={fieldLabel}>Video model</span>
            <EditorChoiceToggle fit label="Video model" className="w-auto max-w-full flex-wrap self-start" value={m.choice.modelId} options={m.modelOptions} disabled={locked} onChange={m.setModel} />
          </div>
          <div className={field}>
            <span className={fieldLabel}>Shape</span>
            <EditorChoiceToggle fit label="Shape" className="w-auto max-w-full flex-wrap self-start" value={m.choice.shape} options={m.shapeOptions} disabled={locked} onChange={m.setShape} />
          </div>
          {m.resolution && (
            <div className={field}>
              <span className={fieldLabel}>Resolution</span>
              <ResolutionChoice value={m.resolution} others={m.otherResolutions} disabled={locked} onChange={m.setResolution} />
            </div>
          )}
        </ChoiceGroup>

        {m.hasAvatarPart ? (
          <ChoiceGroup title="Select pictures">
            <Tabs defaultValue="product" className="gap-3.5">
              <TabsList>
                <TabsTrigger value="product" className="px-3">Product pictures</TabsTrigger>
                <TabsTrigger value="character" className="px-3">Main character</TabsTrigger>
              </TabsList>
              {/* Both stay in the page: words typed for the avatar are kept while the other tab is open. */}
              <TabsContent value="product" keepMounted>{productPictures}</TabsContent>
              <TabsContent value="character" keepMounted>
                <div className="flex flex-wrap gap-x-6 gap-y-4">
                  <div className="flex min-w-0 flex-1 basis-[420px] flex-col gap-2">
                    <AvatarTile
                      key={m.avatarDescription}
                      avatar={m.choice.avatar} mayGenerate={mayGenerate} again={m.createsAgain}
                      description={m.avatarDescription} creating={m.creatingAvatar} locked={locked} onCreate={m.createAvatar}
                    />
                    {/* After another avatar was picked: the way back to the one made for this reel. */}
                    {m.person && !m.personChosen && (
                      <Button variant="link" size="sm" className="self-start px-0" disabled={locked} onClick={m.pickPerson}>{"Use this reel's avatar"}</Button>
                    )}
                  </div>
                  {hasOthers && (
                    <div className="flex min-w-0 flex-1 basis-64 flex-col gap-4 lg:border-l lg:pl-6">
                      {m.takesPhoto && (
                        <PictureChoices
                          label="Or use a photo: one of the product's pictures, or your own" kind="pick"
                          pictures={pictures.map((p) => ({ ...p, name: `Use picture ${p.n} for the avatar` }))}
                          isOn={(url) => m.chosenPicture === url}
                          onPress={m.pickPicture}
                          disabled={locked}
                          extra={<UploadPhotoTile uploading={m.uploading} disabled={locked} onUpload={m.upload} />}
                        />
                      )}
                      <PictureChoices
                        label="Or use one of the brand's avatars" kind="pick"
                        pictures={m.brandAvatars.map((a) => ({ key: a.id, url: a.url, name: a.name, caption: a.name }))}
                        isOn={(id) => m.chosenBrandAvatar === id}
                        onPress={m.pickBrandAvatar}
                        disabled={locked}
                      />
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </ChoiceGroup>
        ) : (
          <ChoiceGroup title="Select product pictures">{productPictures}</ChoiceGroup>
        )}
      </div>
      {shown && captions.offered && (
        <FinishSettings
          chosen={captions.chosen} onPick={pickStyle} transitions={captions.transitions} onToggleTransition={toggleTransition}
          endCard={captions.endCard} onEndCard={pickEndCard} logo={captions.logo} endMark={captions.endMark} brand={reel.brand.name} end={{ ...end, type: typeEndWord }}
          disabled={!mayGenerate || locked || captions.busy || end.running !== null}
          error={saveStyle.error instanceof Error ? saveStyle.error.message : trying && previewed.error instanceof Error ? previewed.error.message : null}
        />
      )}
      </div>

      <ChoiceGroup
        title={shown ? `Clip · version ${shown.version}` : "Clip"} className="xl:sticky xl:top-4"
        aside={<>
          {/* Another version goes back to the finished reel. */}
          <ClipVersions view={view} onView={(id) => setViewed({ under: newestId, id, asMade: false })} />
          <ClipMenu choices={clipChoices(view, asMade, reel.conceptClipUrl)} onPress={pressChoice} />
        </>}
      >
        {view.shown && <ClipPromptSheet clip={view.shown} modelLabel={labelOf(view.shown.modelId)} open={promptOpen} onOpenChange={setPromptOpen} />}
        <ClipPlayer
          view={view} emptyShape={m.choice.shape} className="min-h-[340px]"
          asMade={asMade}
          making={view.newest && <ClipLines steps={view.newest.steps} />}
          preview={preview && <FinishPreview clipUrl={preview.clipUrl} words={preview.words} ranked={preview.ranked} look={preview.look} transitions={preview.transitions} allowed={captions.transitions} end={endPreview(captions, end.words, reel.brand.hasLogo, preview.end)} style={captions.chosen} className="size-full" />}
          under={
            <ClipFinishNote
              view={view}
              mayGenerate={mayGenerate} retrying={retry.isPending} retryError={retry.error?.message ?? null} onRetry={() => finish("retry")}
              onAgain={() => finish("again")} againHeld={saveStyle.isPending || end.held || end.running !== null} transitionsLine={transitionsLine}
            />
          }
        />
        {/* A clip that failed says why here, where it was started, not only on the clips page. */}
        {!locked && m.lastFailure && (
          <div className="flex flex-wrap items-baseline gap-x-2">
            <p role="alert" className="text-sm font-medium text-destructive-text">{m.lastFailure}</p>
            {failedClip && <ClipPromptButton clip={failedClip} modelLabel={labelOf(failedClip.modelId)} className="px-0">See what was sent</ClipPromptButton>}
          </div>
        )}
        {making || m.making ? (
          <GatedButton allowed={mayGenerate} disabled className="w-full">
            <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />
            Making the clip…
          </GatedButton>
        ) : (
          <GatedButton allowed={mayGenerate} className="w-full" disabled={held || m.makeReason !== null} disabledReason={held ? null : m.makeReason} onClick={m.make}>
            {view.ready.length > 0 ? "Make it again" : "Make it"}
            {m.cost !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={m.cost} />
            {m.cost !== null && "credits"}
          </GatedButton>
        )}
      </ChoiceGroup>
      </div>
    </div>
  );
}
