"use client";

import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { GatedButton } from "@/components/permissions/gated-button";
import type { Avatar } from "@/lib/avatars/schema";
import { SEEDANCE_NO_PHOTO } from "@/lib/reels/clip/models";
import type { Reel } from "@/lib/reels/schema";
import { cn } from "@/lib/utils";
import { AvatarTile } from "./avatar-tile";
import { ChoiceGroup } from "./choice-group";
import { PictureChoices } from "./picture-choices";
import { useMakeIt } from "./use-make-it";

const field = "flex flex-col gap-1.5";
const fieldLabel = "text-xs font-semibold text-muted-foreground";

/** Under a ready board: what the clip is made with, in three titled groups side by side (stacked on
 *  a narrow screen), then Make it, pressed once.
 *  - the video model and the shape;
 *  - the product pictures to send (Seedance: a picture of a person is unticked);
 *  - the avatar: its picture, the description it is made from and the button that creates it, with
 *    the brand's avatars beside them. A reel with nobody on screen has no avatar group. */
export function MakeItRow({ reel, clientId, batchId, avatars, mayGenerate }: {
  reel: Reel;
  clientId: string;
  batchId: string;
  /** The brand's avatars, read once for the page; undefined while not known. */
  avatars: readonly Avatar[] | undefined;
  mayGenerate: boolean;
}) {
  const m = useMakeIt(reel, clientId, batchId, avatars);
  const pictures = reel.pictures.map((url, i) => ({ key: url, url, n: i + 1 }));
  // Seedance ticks which product pictures to send; the photo models pick the avatar from them instead.
  const sendsPictures = !m.takesPhoto && pictures.length > 0;
  const columns = [true, sendsPictures, m.hasAvatarPart].filter(Boolean).length;

  return (
    <div role="group" aria-label="Make this reel" className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-4">
      <h3 className="font-display text-base font-semibold text-foreground">Make it</h3>
      <div className={cn(
        "grid gap-3",
        columns === 3 && "xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.7fr)]",
        columns === 2 && "xl:grid-cols-[auto_minmax(0,1fr)]",
      )}>
        <ChoiceGroup title="Select a model and aspect ratio">
          <div className={field}>
            <span className={fieldLabel}>Video model</span>
            <EditorChoiceToggle fit label="Video model" className="w-auto max-w-full flex-wrap self-start" value={m.choice.modelId} options={m.modelOptions} onChange={m.setModel} />
          </div>
          <div className={field}>
            <span className={fieldLabel}>Shape</span>
            <EditorChoiceToggle fit label="Shape" className="w-auto max-w-full flex-wrap self-start" value={m.choice.shape} options={m.shapeOptions} onChange={m.setShape} />
          </div>
        </ChoiceGroup>

        {sendsPictures && (
          <ChoiceGroup title="Select product pictures">
            <PictureChoices
              note={`${SEEDANCE_NO_PHOTO} Untick any picture that shows a person.`} kind="tick"
              pictures={pictures.map((p) => ({ ...p, name: `Send picture ${p.n}` }))}
              isOn={m.isSent}
              onPress={m.toggleSkipped}
            />
          </ChoiceGroup>
        )}

        {m.hasAvatarPart && (
          <ChoiceGroup title="Select an avatar">
            <div className="flex flex-wrap gap-x-5 gap-y-4">
              <AvatarTile
                key={m.avatarDescription}
                avatar={m.choice.avatar} takesPhoto={m.takesPhoto} mayGenerate={mayGenerate}
                canCreate={m.canCreateAvatar} again={m.createsAgain} description={m.avatarDescription}
                creating={m.creatingAvatar} uploading={m.uploading} onCreate={m.createAvatar} onUpload={m.upload}
              />
              <div className="flex min-w-0 flex-1 basis-48 flex-col gap-4">
                {m.takesPhoto && (
                  <PictureChoices
                    label="Choose one of the product's pictures for the avatar" kind="pick"
                    pictures={pictures.map((p) => ({ ...p, name: `Use picture ${p.n} for the avatar` }))}
                    isOn={(url) => m.chosenPicture === url}
                    onPress={m.pickPicture}
                  />
                )}
                <PictureChoices
                  label={m.takesPhoto ? "Or one of the brand's avatars" : "Or use one of the brand's avatars"} kind="pick"
                  pictures={m.brandAvatars.map((a) => ({ key: a.id, url: a.url, name: a.name, caption: a.name }))}
                  isOn={(id) => m.chosenBrandAvatar === id}
                  onPress={m.pickBrandAvatar}
                />
              </div>
            </div>
          </ChoiceGroup>
        )}
      </div>
      <div className="flex justify-end">
        <GatedButton allowed={mayGenerate} disabled={m.makeReason !== null || m.making} disabledReason={m.makeReason} onClick={m.make}>
          Make it
          {m.cost !== null && <span aria-hidden>·</span>}
          <AvatarCreditCost credits={m.cost} />
          {m.cost !== null && "credits"}
        </GatedButton>
      </div>
    </div>
  );
}
