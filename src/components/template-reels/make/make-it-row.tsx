"use client";

import { Loader2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { GatedButton } from "@/components/permissions/gated-button";
import type { Avatar } from "@/lib/avatars/schema";
import { SEEDANCE_NO_PHOTO } from "@/lib/reels/clip/models";
import type { Reel } from "@/lib/reels/schema";
import { AvatarTile } from "./avatar-tile";
import { ChoiceGroup } from "./choice-group";
import { PictureChoices } from "./picture-choices";
import { UploadPhotoTile } from "./upload-photo-tile";
import { useMakeIt } from "./use-make-it";

const field = "flex flex-col gap-1.5";
const fieldLabel = "text-xs font-semibold text-muted-foreground";

/** Under a ready board: what the clip is made with, then Make it, pressed once. The same three titled
 *  groups on every video model, in two rows sized to what they hold (stacked on a narrow screen):
 *  - the video model and the shape, beside the product pictures to send;
 *  - the avatar, full width: its picture and the description it is created from, and beside them the
 *    other ways to set it (one of the brand's avatars; on the models that take a photo, also one of
 *    the product's pictures or an upload). A reel with nobody on screen has no avatar group.
 *  While the clip is made the section stays as it was sent, locked, and the button says so. */
export function MakeItRow({ reel, clientId, batchId, avatars, mayGenerate, making = false }: {
  reel: Reel;
  clientId: string;
  batchId: string;
  /** The brand's avatars, read once for the page; undefined while not known. */
  avatars: readonly Avatar[] | undefined;
  mayGenerate: boolean;
  /** The reel's clip is being made: every choice is locked until it is made or has failed. */
  making?: boolean;
}) {
  const m = useMakeIt(reel, clientId, batchId, avatars);
  // From the press itself, before the page has read that the clip started.
  const locked = making || m.making;
  const pictures = reel.pictures.map((url, i) => ({ key: url, url, n: i + 1 }));
  const hasOthers = m.takesPhoto || m.brandAvatars.length > 0;

  return (
    <div role="group" aria-label="Make this reel" className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-4">
      <h3 className="font-display text-base font-semibold text-foreground">Make it</h3>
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
        </ChoiceGroup>

        <ChoiceGroup title="Select product pictures">
          <PictureChoices
            note={m.takesPhoto ? "Untick any picture the clip should not be made from." : `${SEEDANCE_NO_PHOTO} Untick any picture that shows a person.`}
            kind="tick"
            pictures={pictures.map((p) => ({ ...p, name: `Send picture ${p.n}` }))}
            isOn={m.isSent}
            onPress={m.toggleSkipped}
            disabled={locked}
          />
        </ChoiceGroup>
      </div>

      {m.hasAvatarPart && (
        <ChoiceGroup title="Select an avatar">
          <div className="flex flex-wrap gap-x-6 gap-y-4">
            <AvatarTile
              key={m.avatarDescription}
              avatar={m.choice.avatar} mayGenerate={mayGenerate} again={m.createsAgain}
              description={m.avatarDescription} creating={m.creatingAvatar} locked={locked} onCreate={m.createAvatar}
            />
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
        </ChoiceGroup>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {/* A clip that failed says why here, where it was started, not only on the clips page. */}
        {!locked && m.lastFailure && <p role="alert" className="mr-auto text-sm font-medium text-destructive-text">{m.lastFailure}</p>}
        {locked ? (
          <GatedButton allowed={mayGenerate} disabled>
            <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />
            Making the clip…
          </GatedButton>
        ) : (
          <GatedButton allowed={mayGenerate} disabled={m.makeReason !== null} disabledReason={m.makeReason} onClick={m.make}>
            Make it
            {m.cost !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={m.cost} />
            {m.cost !== null && "credits"}
          </GatedButton>
        )}
      </div>
    </div>
  );
}
