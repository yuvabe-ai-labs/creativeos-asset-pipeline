import Link from "next/link";
import { openingParts } from "@/lib/canvas-copilot/opening";

/** The line a canvas thread opens with (spec §7), with its link to the script the canvas was made
 *  from drawn as a link. The same before the first turn (shown) and after it (stored). */
export function CanvasOpening({ line }: { line: string }) {
  const { before, link, after } = openingParts(line);
  return (
    <p className="max-w-[92%] whitespace-pre-wrap px-0.5 text-sm leading-relaxed">
      {before}
      {link && (
        <Link href={link.href} className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
          {link.label}
        </Link>
      )}
      {after}
    </p>
  );
}
