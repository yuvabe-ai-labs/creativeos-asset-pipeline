import { TEMPLATE_REEL_STEPS } from "@/lib/products/constants";
import { cn } from "@/lib/utils";

/** The five steps of a reel from a template, along the top, as pills. The current one is filled;
 *  none is a link, because each step needs the one before it. */
export function TemplateSteps({ current }: { current: 0 | 1 | 2 | 3 | 4 }) {
  return (
    <ol aria-label="Steps" className="flex flex-wrap gap-2">
      {TEMPLATE_REEL_STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === current ? "step" : undefined}
          className={cn(
            "rounded-full border px-3 py-1 text-[0.8125rem] font-semibold tabular-nums",
            i === current ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground",
          )}
        >
          {i + 1} · {step}
        </li>
      ))}
    </ol>
  );
}
