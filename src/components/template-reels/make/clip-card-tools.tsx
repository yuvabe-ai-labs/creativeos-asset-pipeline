"use client";

import { ExternalLink, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ClipChoice, ClipView } from "./use-clip-view";

/** A clip's versions, beside its title (D736): one small toggle each, oldest first, the one on
 *  screen pressed. Nothing for a clip with one version, or while a clip is made. */
export function ClipVersions({ view, onView }: { view: ClipView; onView: (id: string) => void }) {
  const { ready, shown } = view;
  if (view.state === "making" || !shown || ready.length < 2) return null;
  return (
    <ToggleGroup aria-label="Versions of this clip" variant="outline" size="sm" spacing={0} className="flex-wrap"
      value={[shown.id]} onValueChange={(v: string[]) => v[0] && v[0] !== shown.id && onView(v[0])}>
      {ready.map((c) => (
        <ToggleGroupItem key={c.id} value={c.id} aria-label={`Version ${c.version}`} className="tabular-nums">V{c.version}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** The three dots on a clip: what `clipChoices` lists. Nothing when it lists nothing. */
export function ClipMenu({ choices, onPress }: { choices: ClipChoice[]; onPress: (key: ClipChoice["key"]) => void }) {
  if (choices.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More about this clip" />}>
        <MoreHorizontal strokeWidth={1.5} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-56">
        {choices.map((c) => c.href ? (
          <DropdownMenuItem key={c.key} className="justify-between" render={<a href={c.href} target="_blank" rel="noreferrer" />}>
            {c.label}
            <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem key={c.key} onClick={() => onPress(c.key)}>{c.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
