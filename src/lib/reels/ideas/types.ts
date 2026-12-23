import type { JobStatus } from "@/lib/jobs/types";
import type { ClientProduct } from "@/lib/products/schema";
import type { TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import type { AngleAnswer, IdeaPick, ReelIdea } from "../schema";

// Writing ideas for one product and one concept (D701). Pure: browser and server share these.

/** What the model is asked. `avoid` are the angles of the ideas the person has kept; `count` is how many new ones to write. */
export type IdeasInput = { category: TemplateCategory; concept: TemplateConcept; product: ClientProduct;
  stories: string[]; avoid: AngleAnswer[][]; count: number };
/** What a press of Write ideas sends. `keep` are the ticked ideas, which stay on the page. */
export type IdeasJobInput = { productId: string; conceptId: string; stories: string[]; keep: IdeaPick[] };
/** What the job leaves behind: the ideas, read back by id when Next is pressed. */
export type IdeasJobResult = { productId: string; conceptId: string; ideas: ReelIdea[] };
/** What the page polls. `phase` is the line saying what the writing is doing now. */
export type IdeasStatus = { status: JobStatus; phase: string | null; error: string | null; ideas: ReelIdea[] };
