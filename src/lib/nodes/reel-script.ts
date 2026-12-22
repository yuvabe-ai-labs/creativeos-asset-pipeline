// Shared shape of a parsed reel SCRIPT (the output of the Script node's parse).
// Mirrors the reelSchema in src/prompts/script-parse.ts. All fields optional
// because a parse may legitimately leave a field empty.

/**
 * D267 — one voiceover line, mapped by the script parse to the shot it plays over.
 * `speaker: "narrator"` is off-screen; any other value is the on-screen person as the script names
 * them. `delivery` / `language` are present only when the script states them — an empty string
 * (strict-mode structured outputs return "") means absent everywhere.
 */
export type VoLine = {
  text: string;
  speaker: "narrator" | (string & {});
  delivery?: string;
  language?: string;
  /** D477 — the speaker was chosen by hand (the Multishot's speaker list), so nothing renames it. */
  picked?: true;
  /** D629 — the line is this named speaker's voice over the picture, not said on camera. Worked out
   *  from the script's on-screen lists (placeSequenceVoiceover), or chosen by hand (D640, `placed`). */
  offScreen?: true;
  /** D640 — the operator chose on camera or off-screen in the speaker list: nothing changes it. */
  placed?: true;
  /** D686 — the cast member who says it, by id, once linked by hand. Without it the speaker is joined
   *  to the cast by exact name when the Multishot prompt is written. */
  castId?: string;
};

/**
 * D286 — one suggested cut inside a scene. The parse splits a scene only where the script itself
 * signals cuts; a continuous scene is exactly one beat. Never rendered on the Script node — beats
 * become cuts only when the operator turns multishot on.
 *
 * Visual only — no voiceover. A split scene's lines play over the WHOLE multishot sequence
 * (`MultishotNodeData.sequenceVoiceover`): never split, never parked on one short cut.
 */
export type SceneBeat = {
  description: string;
  duration_seconds: number;
};

export type ReelShot = {
  /**
   * D380 — the shot's own name as the script writes it ("S3", "Shot 3", "Scene 3"). "" or absent =
   * the script names none. A copilot script's names are S1, S2…, which is how a row finds its
   * approved storyboard panel; they live in the text, so they survive edits and re-parses.
   */
  label?: string;
  description?: string;
  /** Timing exactly as written in the script — "0-3 sec". Display only. */
  duration?: string;
  /**
   * The shot's own LENGTH in seconds — not the end of its timecode range. Grouping needs
   * arithmetic and `duration` is free text ("0-3 sec", "3 sec", "22-26 seconds"), so the model
   * returns the number directly rather than the fan-out guessing at prose it did not anticipate.
   */
  duration_seconds?: number;
  /**
   * BUG-008 — the clip this shot belongs to, from a "CLIP N" heading in the script (1-based).
   * 0 or absent = the script marks no clips. Grouping never merges shots across a clip
   * boundary, so a script can size its clips for a shorter model (Omni 10s, Kling 15s) itself.
   */
  clip?: number;
  /**
   * D267 — the VO lines that play over THIS shot, verbatim. Absent on scripts parsed before the
   * field existed (nothing is rendered for them); `[]` means the script gives this shot no line.
   *
   * The reel-level `ReelScript.voiceover` below is deliberately KEPT beside this: it is the copy
   * the operator authored and the market signals rewrite, and `voiceoverMappingIssue`
   * (src/lib/nodes/voiceover.ts) checks these mapped lines against it, so the duplication is a
   * checked invariant rather than silent drift.
   */
  voiceover?: VoLine[];
  /** D286 — the parser's suggested cuts for this scene. Absent on a pre-v10 parse. */
  beats?: SceneBeat[];
  /** D286 — `sceneFingerprint` of this row when `beats` were split; a mismatch marks them stale. */
  beatsFor?: string;
};

export type ReelScript = {
  title?: string;
  type?: string;
  duration?: string;
  schedule?: {
    date?: string;
    post_time?: string;
    category?: string;
    theme?: string;
  };
  strategic_objective?: string;
  ai_production_type?: string;
  visual_script?: { shots?: ReelShot[]; execution_refinement?: string };
  on_screen_text?: { intro?: string; body?: string[]; outro?: string };
  voiceover?: string;
  music_sound?: string;
  caption?: string;
  cta?: string;
  thumbnail_hook?: string;
  qc_notes?: string[];
  product_links?: string[];
};

// True when the object looks like a parsed reel script (vs an older/odd parse).
// Used to decide between the structured renderer and a raw-JSON fallback.
export function looksLikeReelScript(data: Record<string, unknown>): boolean {
  const r = data as ReelScript;
  return (
    r.strategic_objective !== undefined ||
    r.visual_script !== undefined ||
    r.on_screen_text !== undefined
  );
}
