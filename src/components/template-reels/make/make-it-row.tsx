"use client";

import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { GatedButton } from "@/components/permissions/gated-button";
import type { Avatar } from "@/lib/avatars/schema";
import { SEEDANCE_NO_PHOTO } from "@/lib/reels/clip/models";
import type { Reel } from "@/lib/reels/schema";
import { AvatarTile } from "./avatar-tile";
import { PictureChoices } from "./picture-choices";
import { useMakeIt } from "./use-make-it";

const field = "flex flex-col gap-1.5";
const fieldLabel = "text-xs font-semibold text-muted-foreground";

/** Under a ready board (board 3a), laid out like a shot row with the avatar where the sketch is:
 *  the video model, the shape, the pictures and the avatar, and Make it, pressed once. */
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

  return (
    <div role="group" aria-label="Make this reel" className="grid gap-5 border-t pt-4 sm:grid-cols-[150px_minmax(0,1fr)]">
      {m.hasAvatarPart ? (
        <AvatarTile
          avatar={m.choice.avatar} takesPhoto={m.takesPhoto} mayGenerate={mayGenerate}
          creating={m.creatingAvatar} uploading={m.uploading} onCreate={m.createAvatar} onUpload={m.upload}
        />
      ) : <div aria-hidden />}
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-[0.8125rem] font-semibold uppercase text-foreground">Make it</p>
        <div className="flex flex-wrap gap-7">
          <div className={field}>
            <span className={fieldLabel}>Video model</span>
            <EditorChoiceToggle label="Video model" className="w-auto" value={m.choice.modelId} options={m.modelOptions} onChange={m.setModel} />
          </div>
          <div className={field}>
            <span className={fieldLabel}>Shape</span>
            <EditorChoiceToggle label="Shape" className="w-auto" value={m.choice.shape} options={m.shapeOptions} onChange={m.setShape} />
          </div>
        </div>
        {m.takesPhoto ? (
          m.hasAvatarPart && (
            <PictureChoices
              label="Choose one of the product's pictures for the avatar" kind="pick"
              pictures={pictures.map((p) => ({ ...p, name: `Use picture ${p.n} for the avatar` }))}
              isOn={(url) => m.chosenPicture === url}
              onPress={m.pickPicture}
            />
          )
        ) : (
          <PictureChoices
            label="Product pictures to send" note={`${SEEDANCE_NO_PHOTO} Untick any picture that shows a person.`} kind="tick"
            pictures={pictures.map((p) => ({ ...p, name: `Send picture ${p.n}` }))}
            isOn={m.isSent}
            onPress={m.toggleSkipped}
          />
        )}
        {m.hasAvatarPart && (
          <PictureChoices
            label={m.takesPhoto ? "Or one of the brand's avatars" : "Or use one of the brand's avatars"} kind="pick"
            pictures={m.brandAvatars.map((a) => ({ key: a.id, url: a.url, name: a.name, caption: a.name }))}
            isOn={(id) => m.chosenBrandAvatar === id}
            onPress={m.pickBrandAvatar}
          />
        )}
        <div className="flex justify-end">
          <GatedButton allowed={mayGenerate} disabled={m.makeReason !== null || m.making} disabledReason={m.makeReason} onClick={m.make}>
            Make it
            {m.cost !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={m.cost} />
            {m.cost !== null && "credits"}
          </GatedButton>
        </div>
      </div>
    </div>
  );
}
