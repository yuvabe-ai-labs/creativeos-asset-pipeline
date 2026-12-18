import type { JobStatus } from "@/lib/jobs/types";
import type { ConceptSource } from "../schema";
import type { ConceptDraft } from "./clean";

// Reading one video into a concept draft (D650). Pure: the browser and the server both use these.

export type DraftJobInput = { categoryId: string; clipUrl: string; source: ConceptSource | null };

/** What the concept page polls. `phase` is the line saying what the reading is doing now. */
/** `clipUrl` and `source` are the video being read and where it came from, so a page opened again mid-reading still has them. */
export type DraftStatus = { status: JobStatus; phase: string | null; error: string | null; draft: ConceptDraft | null; clipUrl: string | null; source: ConceptSource | null };
