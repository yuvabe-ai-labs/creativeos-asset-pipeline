import type { JobStatus } from "@/lib/jobs/types";
import type { ProductRead } from "../schema";

// Reading a product's page and pictures into its details (D681). Pure: browser and server share these.

/** `pageJobId` is the page read whose words are used; null (or missing, on an older job) for pictures alone. */
export type ReadJobInput = { clientId: string; pictures: string[]; pageJobId?: string | null };

/** What the Add product page polls. `phase` is the line saying what the reading is doing now.
 *  `pictures` are the ones being read, so a page opened again mid-reading still has them. */
export type ReadStatus = { status: JobStatus; phase: string | null; error: string | null; read: ProductRead | null; pictures: string[]; hasPage: boolean };
