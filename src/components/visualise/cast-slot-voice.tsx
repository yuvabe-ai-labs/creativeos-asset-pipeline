"use client";

import { Loader2, Mic } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAvatarVoice } from "@/hooks/use-avatar-voice";
import { useClientVoices } from "@/hooks/queries/client-voices";
import { avatarVoiceLabel } from "@/lib/avatars/voice";
import { cn } from "@/lib/utils";
import type { Avatar } from "@/lib/avatars/schema";

const NONE = "none";
const NATIVE = "native";

// Spec §5.5 — each person's voice, chosen here from the Avatars feature's own voices: none, the
// engine's own ("Choose a voice for me"), or one of this client's voices. The storyboard does not
// use it; the package and the lead's avatar on the canvas do. `compact` is the same picker as a
// small pill with no label, for the script's row of people (D693).
export function CastSlotVoice({ clientId, castId, avatar, onChanged, compact = false }: {
  clientId: string;
  castId: string;
  avatar: Avatar | null;
  onChanged: (avatar: Avatar) => void;
  compact?: boolean;
}) {
  const voices = useClientVoices(clientId);
  const voice = useAvatarVoice({ clientId, avatarId: avatar?.id ?? null, onAvatar: onChanged });
  const list = voices.data ?? [];
  const declared = avatar?.voice ?? null;
  const named = declared?.mode === "named" ? declared : null;
  const value = named ? named.voiceId : declared?.mode === "native" ? NATIVE : NONE;
  const id = `voice-${castId}`;

  const onChange = (next: string) => {
    if (next === NONE) void voice.clear();
    else if (next === NATIVE) void voice.chooseNative();
    else {
      const picked = list.find((v) => v.voiceId === next);
      if (picked) void voice.chooseNamed(picked);
    }
  };

  const options = (
    <SelectContent>
      <SelectItem value={NONE}>No voice</SelectItem>
      <SelectItem value={NATIVE}>Choose a voice for me</SelectItem>
      {named && !list.some((v) => v.voiceId === named.voiceId) && (
        <SelectItem value={named.voiceId}>{named.name}</SelectItem>
      )}
      {list.map((v) => <SelectItem key={v.voiceId} value={v.voiceId}>{v.name}</SelectItem>)}
    </SelectContent>
  );
  const pick = (v: unknown) => { if (typeof v === "string") onChange(v); };

  if (compact) {
    return (
      <Select value={value} onValueChange={pick} disabled={!avatar || voice.saving}>
        <SelectTrigger
          size="sm"
          aria-label={`Voice for ${avatar?.name ?? "this person"}`}
          className={cn("nodrag h-6 gap-1 rounded-full bg-card px-2 text-xs", !declared && "border-dashed text-muted-foreground")}
        >
          {voice.saving
            ? <Loader2 className="size-3 animate-spin text-primary" strokeWidth={1.5} />
            : <Mic className="size-3" strokeWidth={1.5} />}
          <SelectValue>{avatarVoiceLabel(declared) ?? "No voice"}</SelectValue>
        </SelectTrigger>
        {options}
      </Select>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
        Voice
        {voice.saving && (
          <span role="status" className="flex items-center gap-1 text-foreground">
            <Loader2 className="size-3 animate-spin text-primary" strokeWidth={1.5} />
            Saving…
          </span>
        )}
      </Label>
      <Select value={value} onValueChange={pick} disabled={!avatar || voice.saving}>
        <SelectTrigger id={id} size="sm" className="w-full">
          <SelectValue>{avatarVoiceLabel(declared) ?? "No voice"}</SelectValue>
        </SelectTrigger>
        {options}
      </Select>
    </div>
  );
}
