// D620 — what a generated picture was made from and asked for, read by code from the operator's own
// instructions: the first one that names a picture, then the last two edits.

const CHIP = /@\[([^\]:]+):\s*([^\]]*)\]\(([^)]+)\)/g;

export type PictureHistory = {
  /** The pictures its instructions name: "storyboard S3 · PAYOFF", "Kiran (avatar)", … */
  madeFrom: string[];
  /** Its first instruction, then "Then edited: …", chips written as their names. At most 220 characters. */
  asked: string;
  /** The avatars its instructions name, sheets folded into their person. */
  avatars: string[];
};

/** An instruction with each chip written as its name. */
export const plainInstruction = (text: string) =>
  text.replace(CHIP, (_m, _type: string, name: string) => ` ${name.trim()} `).replace(/\s+/g, " ").trim();

function partOf(type: string, name: string): string {
  if (type === "Composite" && /storyboard/i.test(name)) return `storyboard ${name.replace(/\s*[—-]\s*storyboard\s*$/i, "")}`;
  if (type === "Avatar" || type === "Avatar sheet") return `${name.replace(/\s+sheet$/i, "")} (avatar)`;
  if (type === "Product") return `${name} (product)`;
  if (type === "Location") return `${name} (location)`;
  if (type === "File") return `a picture "${name.slice(0, 40)}"`;
  return "another generated picture";
}

/** The instructions of one picture's versions, oldest first. Null when there are none. */
export function pictureHistory(steps: string[]): PictureHistory | null {
  const seen = new Set<string>();
  const uniq = steps.map((s) => s.trim()).filter((s) => s && !seen.has(s) && seen.add(s));
  if (uniq.length === 0) return null;
  const first = uniq.find((s) => /@\[/.test(s)) ?? uniq[0];
  const edits = uniq.filter((s) => s !== first).slice(-2);
  const chips = [first, ...edits].flatMap((s) => [...s.matchAll(CHIP)].map((m) => ({ type: m[1].trim(), name: m[2].trim() })));
  const asked = [plainInstruction(first), ...(edits.length ? [`Then edited: ${edits.map(plainInstruction).join("; ")}`] : [])].join(" ");
  return {
    madeFrom: [...new Set(chips.map((c) => partOf(c.type, c.name)))],
    asked: asked.length > 220 ? `${asked.slice(0, 219)}…` : asked,
    avatars: [...new Set(chips.filter((c) => c.type === "Avatar" || c.type === "Avatar sheet").map((c) => c.name.replace(/\s+sheet$/i, "")))],
  };
}

/** The label's tail for a generated picture: " · made from: … · asked for: "…"". */
export function historyLabel(h: PictureHistory | null | undefined): string {
  if (!h) return "";
  return `${h.madeFrom.length ? ` · made from: ${h.madeFrom.join(", ")}` : ""} · asked for: "${h.asked}"`;
}
