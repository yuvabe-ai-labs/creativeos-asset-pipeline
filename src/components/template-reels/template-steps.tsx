import { TEMPLATE_REEL_STEPS } from "@/lib/products/constants";
import { cn } from "@/lib/utils";

/** The five steps of a reel from a template, along the top. The current one stands out; none is a
 *  link, because each step needs the one before it. */
export function TemplateSteps({ current }: { current: 0 | 1 | 2 | 3 | 4 }) {
  return (
    <ol aria-label="Steps" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      {TEMPLATE_REEL_STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === current ? "step" : undefined}
          className={cn(i === current ? "font-medium text-foreground" : "text-muted-foreground")}
        >
          <span className={cn("tabular-nums", i === current && "text-primary")}>{i + 1}</span> · {step}
        </li>
      ))}
    </ol>
  );
}
