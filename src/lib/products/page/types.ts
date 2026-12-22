import type { JobStatus } from "@/lib/jobs/types";

// Reading a product's page (D685): what the background job is given, what it stores, and what the
// Add product screen is told of it.

export type PageJobInput = { clientId: string; url: string };
/** One picture from the page. `url` is this app's stored copy, never the shop's address. */
export type PagePicture = { url: string; gallery: boolean };
/** What a finished page read stores as its job's result. */
export type PageRead = { url: string; title: string; text: string; pictures: PagePicture[] };
/** Where a page read stands, for the screen. It never carries the page's words. */
export type PageStatus = { status: JobStatus; phase: string | null; error: string | null; url: string; pictures: PagePicture[] | null; hasWords: boolean };
