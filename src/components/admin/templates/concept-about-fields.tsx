"use client";

import { ON_SCREEN_LABELS, SOUND_LABELS } from "@/lib/admin/templates-page";
import { LIMITS, ON_SCREEN, SOUND, type ConceptForm, type OnScreen, type Sound } from "@/lib/templates/schema";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type About = Pick<ConceptForm, "name" | "idea" | "cameraStory" | "feel" | "lengthSeconds" | "onScreen" | "sound" | "productTypes" | "active">;

/** What a concept is, apart from its shots. */
export function ConceptAboutFields({ form, categoryTypes, onChange }: {
  form: About;
  categoryTypes: string[];
  onChange: (patch: Partial<About>) => void;
}) {
  const toggleType = (type: string, on: boolean) =>
    onChange({ productTypes: on ? categoryTypes.filter((t) => t === type || form.productTypes.includes(t)) : form.productTypes.filter((t) => t !== type) });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="concept-name">Name</Label>
          <Input id="concept-name" value={form.name} maxLength={LIMITS.conceptName} onChange={(e) => onChange({ name: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="concept-length">Length of the video, in seconds</Label>
          <Input
            id="concept-length" type="number" min={LIMITS.minSeconds} max={LIMITS.maxSeconds} className="max-w-28"
            value={Number.isFinite(form.lengthSeconds) ? form.lengthSeconds : ""}
            onChange={(e) => onChange({ lengthSeconds: e.target.value === "" ? Number.NaN : Math.round(Number(e.target.value)) })}
          />
          <span className="text-xs text-muted-foreground">Reels made from this concept are about 20 s, whatever its video&apos;s length.</span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="concept-idea">One-line idea</Label>
        <Textarea id="concept-idea" rows={2} value={form.idea} maxLength={LIMITS.idea} onChange={(e) => onChange({ idea: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="concept-camera-story">How the camera tells it</Label>
        <Textarea id="concept-camera-story" rows={4} value={form.cameraStory} maxLength={LIMITS.cameraStory} onChange={(e) => onChange({ cameraStory: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="concept-feel">Pace and look</Label>
        <Textarea id="concept-feel" rows={3} value={form.feel} maxLength={LIMITS.feel} onChange={(e) => onChange({ feel: e.target.value })} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label>On screen</Label>
          <Select value={form.onScreen} onValueChange={(v) => v && onChange({ onScreen: v as OnScreen })}>
            <SelectTrigger className="w-full" aria-label="On screen"><SelectValue>{ON_SCREEN_LABELS[form.onScreen]}</SelectValue></SelectTrigger>
            <SelectContent>{ON_SCREEN.map((o) => <SelectItem key={o} value={o}>{ON_SCREEN_LABELS[o]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Sound</Label>
          <Select value={form.sound} onValueChange={(v) => v && onChange({ sound: v as Sound })}>
            <SelectTrigger className="w-full" aria-label="Sound"><SelectValue>{SOUND_LABELS[form.sound]}</SelectValue></SelectTrigger>
            <SelectContent>{SOUND.map((s) => <SelectItem key={s} value={s}>{SOUND_LABELS[s]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {categoryTypes.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Product types it suits</span>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {categoryTypes.map((type) => (
              <Label key={type} className="flex items-center gap-2 text-sm font-normal">
                <Checkbox checked={form.productTypes.includes(type)} onCheckedChange={(on) => toggleType(type, on === true)} />
                {type}
              </Label>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">You set this. The app can&apos;t tell from the video. None ticked means it suits every type.</span>
        </div>
      )}
      <Label className="flex items-center gap-2 text-sm font-normal">
        <Switch checked={form.active} onCheckedChange={(on) => onChange({ active: Boolean(on) })} />
        {form.active ? "On: the team can pick this concept" : "Off: the team doesn't see this concept"}
      </Label>
    </div>
  );
}
