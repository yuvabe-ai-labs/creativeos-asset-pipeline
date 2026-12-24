"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REEL_LIMITS } from "@/lib/reels/constants";

/** Stories to build ideas around, one a line, and the button that writes the ideas. */
export function StoryBox({ stories, onStories, onWrite, writing, hasIdeas }: {
  stories: string;
  onStories: (v: string) => void;
  onWrite: () => void;
  writing: boolean;
  hasIdeas: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="reel-stories">Stories to build an idea around, one on each line (optional)</Label>
      <div className="flex flex-wrap items-end gap-3">
        <Textarea
          id="reel-stories"
          rows={2}
          value={stories}
          maxLength={REEL_LIMITS.stories * (REEL_LIMITS.storyChars + 1)}
          placeholder="One line about a real person or moment."
          onChange={(e) => onStories(e.target.value)}
          className="min-w-0 flex-1 basis-80"
        />
        <Button variant="outline" size="sm" disabled={writing} onClick={onWrite}>
          <Sparkles strokeWidth={1.5} />
          {writing ? "Writing…" : hasIdeas ? "More ideas" : "Write ideas"}
        </Button>
      </div>
    </div>
  );
}
