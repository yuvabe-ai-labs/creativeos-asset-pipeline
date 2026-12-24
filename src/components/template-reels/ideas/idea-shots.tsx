import type { IdeaShot } from "@/lib/reels/schema";

const PARTS: Array<{ key: keyof IdeaShot; name: string }> = [
  { key: "framing", name: "Framing" }, { key: "movement", name: "Movement" }, { key: "product", name: "Product" },
  { key: "begins", name: "Begins" }, { key: "camera", name: "Camera" }, { key: "light", name: "Light" },
];

/** Every shot of an idea, in full: what happens, then how it is filmed. */
export function IdeaShots({ shots }: { shots: IdeaShot[] }) {
  return (
    <ol className="flex flex-col divide-y rounded-lg border bg-muted/30">
      {shots.map((shot, i) => (
        <li key={i} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
          <span className="text-xs font-semibold tracking-[0.08em] text-muted-foreground tabular-nums">{i + 1} · {shot.label}</span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm">{shot.happens}</p>
            <dl className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
              {PARTS.filter((p) => shot[p.key]).map((p) => (
                <div key={p.key} className="flex gap-1.5">
                  <dt className="font-semibold">{p.name}</dt>
                  <dd className="min-w-0">{shot[p.key]}</dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ol>
  );
}
