import type { JobStatus } from "@/lib/jobs/types";
import type { ProductRead } from "../schema";

// Reading a product's pictures and the brand KB into its details. Pure: browser and server share these.

export type ReadJobInput = { clientId: string; pictures: string[] };

/** What the Add product page polls. `phase` is the line saying what the reading is doing now.
 *  `pictures` are the ones being read, so a page opened again mid-reading still has them. */
export type ReadStatus = { status: JobStatus; phase: string | null; error: string | null; read: ProductRead | null; pictures: string[] };
