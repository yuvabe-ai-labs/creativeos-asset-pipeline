"use client";

import { ON_SCREEN_LABELS, SOUND_LABELS } from "@/lib/admin/templates-page";
import { LIMITS, ON_SCREEN, SOUND, type ConceptForm } from "@/lib/templates/schema";
import { EditorChoiceToggle } from "@/components/editor/editor-choice-toggle";
import { EditableField } from "@/components/nodes/editable-field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConceptTypeChips } from "./concept-type-chips";

type About = Pick<ConceptForm, "name" | "idea" | "cameraStory" | "feel" | "lengthSeconds" | "onScreen" | "sound" | "productTypes" | "active">;

const label = "text-[0.8125rem] font-semibold text-foreground/80";
const field = "flex flex-col gap-1";

/** What a concept is, apart from its shots. The two paragraphs are edited in place. */
export function ConceptAboutFields({ form, categoryTypes, onChange }: {
  form: About;
  categoryTypes: string[];
  onChange: (patch: Partial<About>) => void;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className={field}>
        <Label htmlFor="concept-name" className={label}>Name</Label>
        <Input id="concept-name" value={form.name} maxLength={LIMITS.conceptName} onChange={(e) => onChange({ name: e.target.value })} />
      </div>
      <div className={field}>
        <Label htmlFor="concept-idea" className={label}>One-line idea</Label>
        <Input id="concept-idea" value={form.idea} maxLength={LIMITS.idea} onChange={(e) => onChange({ idea: e.target.value })} />
      </div>
      <div className={field}>
        <span className={label}>How the camera tells it</span>
        <EditableField multiline className="-mx-1.5" ariaLabel="How the camera tells it" value={form.cameraStory} placeholder="Needed" onCommit={(v) => onChange({ cameraStory: v.slice(0, LIMITS.cameraStory) })} />
      </div>
      <div className={field}>
        <span className={label}>Pace and look</span>
        <EditableField multiline className="-mx-1.5" ariaLabel="Pace and look" value={form.feel} placeholder="Needed" onCommit={(v) => onChange({ feel: v.slice(0, LIMITS.feel) })} />
      </div>
      <div className="flex flex-wrap gap-6">
        <div className={field}>
          <Label htmlFor="concept-length" className={label}>Length</Label>
          <InputGroup className="w-24">
            <InputGroupInput
              id="concept-length" type="number" min={LIMITS.minSeconds} max={LIMITS.maxSeconds}
              value={Number.isFinite(form.lengthSeconds) ? form.lengthSeconds : ""}
              onChange={(e) => onChange({ lengthSeconds: e.target.value === "" ? Number.NaN : Math.round(Number(e.target.value)) })}
            />
            <InputGroupAddon align="inline-end">s</InputGroupAddon>
          </InputGroup>
        </div>
        <div className={field}>
          <span className={label}>On screen</span>
          <EditorChoiceToggle label="On screen" className="w-auto" value={form.onScreen} options={ON_SCREEN.map((o) => ({ value: o, label: ON_SCREEN_LABELS[o], available: true }))} onChange={(onScreen) => onChange({ onScreen })} />
        </div>
        <div className={field}>
          <span className={label}>Sound</span>
          <EditorChoiceToggle label="Sound" className="w-auto" value={form.sound} options={SOUND.map((s) => ({ value: s, label: SOUND_LABELS[s], available: true }))} onChange={(sound) => onChange({ sound })} />
        </div>
      </div>
      <span className="text-xs text-muted-foreground">Reels made from this concept are about 20 s, whatever its video&apos;s length.</span>
      {categoryTypes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className={label}>
            Product types it suits <span className="font-normal text-muted-foreground">· you set this; the app can&apos;t tell from the video. Leave it empty for every type.</span>
          </span>
          <ConceptTypeChips chosen={form.productTypes} categoryTypes={categoryTypes} onChange={(productTypes) => onChange({ productTypes })} />
        </div>
      )}
      <Label className="flex items-center gap-2 text-sm font-normal">
        <Switch checked={form.active} onCheckedChange={(on) => onChange({ active: Boolean(on) })} />
        {form.active ? "On: the team can pick this concept" : "Off: the team doesn't see this concept"}
      </Label>
    </div>
  );
}
