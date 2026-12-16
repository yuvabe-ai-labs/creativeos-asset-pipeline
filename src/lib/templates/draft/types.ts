import type { JobStatus } from "@/lib/jobs/types";
import type { ConceptDraft } from "./clean";

// Reading one video into a concept draft (D650). Pure: the browser and the server both use these.

export type DraftJobInput = { categoryId: string; clipUrl: string };

/** What the concept page polls. `phase` is the line saying what the reading is doing now. */
/** `clipUrl` is the video being read, so a page opened again mid-reading still has its video. */
export type DraftStatus = { status: JobStatus; phase: string | null; error: string | null; draft: ConceptDraft | null; clipUrl: string | null };
