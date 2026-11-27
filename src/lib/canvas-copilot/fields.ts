/** The two text fields the copilot may change. */
export type ChangeableField = "shot.action" | "prompt.text";

type ShotData = {
  script?: { visual_script?: { shots?: { description?: string }[] } } & Record<string, unknown>;
};

/** A shot node's action: the description of its one row. */
export function shotAction(data: Record<string, unknown>): string {
  return (data as ShotData).script?.visual_script?.shots?.[0]?.description ?? "";
}

/** The data patch that sets a shot's action. Only the first row changes. */
export function shotActionPatch(data: Record<string, unknown>, value: string): Record<string, unknown> {
  const d = data as { script?: { visual_script?: { shots?: Record<string, unknown>[] } } & Record<string, unknown> };
  const base = d.script ?? {};
  const vs = base.visual_script ?? {};
  const next = (vs.shots?.length ? vs.shots : [{}]).map((s, i) =>
    i === 0 ? { ...s, description: value } : s,
  );
  return { script: { ...base, visual_script: { ...vs, shots: next } } };
}

/** A prompt node's text: a string output as-is, anything else is not text. */
export function promptText(parsed: unknown): string | null {
  return typeof parsed === "string" ? parsed : null;
}

/** Which field the copilot may change on a node of this type, or null. */
export function fieldOf(type: string | undefined): ChangeableField | null {
  if (type === "shot") return "shot.action";
  if (type === "prompt" || type === "video-prompt") return "prompt.text";
  return null;
}
