"use client";

import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { GatedButton } from "@/components/permissions/gated-button";
import type { Avatar } from "@/lib/avatars/schema";
import { CLIP_SHAPES, SEEDANCE_NO_PHOTO, takesPhoto } from "@/lib/reels/clip/models";
import { needsAvatar } from "@/lib/reels/clip/request";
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
  /** The brand's avatars, read once for the page. */
  avatars: readonly Avatar[];
  mayGenerate: boolean;
}) {
  const m = useMakeIt(reel, clientId, batchId, avatars);
  const { modelId, shape, avatar, skipped } = m.choice;
  const photo = takesPhoto(modelId);
  const withAvatar = needsAvatar(reel.onScreen);
  const offered = m.models.find((o) => o.id === modelId)?.shapes;
  const pictures = reel.pictures.map((url, i) => ({ key: url, url, name: `Picture ${i + 1}` }));

  return (
    <div role="group" aria-label="Make this reel" className="grid gap-5 border-t pt-4 sm:grid-cols-[150px_minmax(0,1fr)]">
      {withAvatar ? (
        <AvatarTile
          avatar={avatar} takesPhoto={photo} mayGenerate={mayGenerate}
          creating={m.creatingAvatar} uploading={m.uploading} onCreate={m.createAvatar} onUpload={m.upload}
        />
      ) : <div aria-hidden />}
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Make it</p>
        <div className="flex flex-wrap gap-7">
          <div className={field}>
            <span className={fieldLabel}>Video model</span>
            <EditorChoiceToggle label="Video model" className="w-auto" value={modelId} onChange={m.setModel}
              options={m.models.map((o) => ({ value: o.id, label: o.label, available: true }))} />
          </div>
          <div className={field}>
            <span className={fieldLabel}>Shape</span>
            <EditorChoiceToggle label="Shape" className="w-auto" value={shape} onChange={m.setShape}
              options={CLIP_SHAPES.map((s) => ({ value: s.id, label: s.label, available: offered?.includes(s.id) ?? true }))} />
          </div>
        </div>
        {photo ? (
          withAvatar && (
            <PictureChoices
              label="Choose one of the product's pictures for the avatar" kind="pick"
              pictures={pictures.map((p) => ({ ...p, name: `Use ${p.name.toLowerCase()} for the avatar` }))}
              isOn={(url) => avatar?.kind === "picture" && avatar.url === url}
              onPress={(url) => m.setAvatar({ kind: "picture", url })}
            />
          )
        ) : (
          <PictureChoices
            label="Product pictures to send" note={`${SEEDANCE_NO_PHOTO} Untick any picture that shows a person.`} kind="tick"
            pictures={pictures.map((p) => ({ ...p, name: `Send ${p.name.toLowerCase()}` }))}
            isOn={(url) => !skipped.includes(url)}
            onPress={m.toggleSkipped}
          />
        )}
        {withAvatar && (
          <PictureChoices
            label={photo ? "Or one of the brand's avatars" : "Or use one of the brand's avatars"} kind="pick"
            pictures={m.brandAvatars.map((a) => ({ key: a.id, url: a.url, name: a.name, caption: a.name }))}
            isOn={(id) => avatar?.kind === "avatar" && avatar.avatarId === id}
            onPress={(id) => {
              const picked = m.brandAvatars.find((a) => a.id === id);
              if (picked) m.setAvatar({ kind: "avatar", avatarId: picked.id, url: picked.url });
            }}
          />
        )}
        <div className="flex justify-end">
          <GatedButton
            allowed={mayGenerate}
            disabled={m.refusal !== null || m.cost === null || m.making}
            disabledReason={m.refusal}
            onClick={m.make}
          >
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
