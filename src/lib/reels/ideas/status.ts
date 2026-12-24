import "server-only";
import { getJob } from "@/lib/jobs/db";
import { REEL_IDEAS_JOB_KIND } from "../constants";
import type { IdeaPick, ReelIdea } from "../schema";
import type { IdeasJobInput, IdeasJobResult, IdeasStatus } from "./types";

/** Where the writing stands, or null when the job is missing, is another kind, or is another brand's. */
export async function getReelIdeasStatus(jobId: string, clientId: string): Promise<IdeasStatus | null> {
  const job = await getJob<IdeasJobInput, IdeasJobResult>(jobId);
  if (!job || job.kind !== REEL_IDEAS_JOB_KIND || job.client_id !== clientId) return null;
  return { status: job.status, phase: job.phase_message, error: job.error, ideas: job.status === "succeeded" ? job.result?.ideas ?? [] : [] };
}

/** The ticked ideas, read back from the jobs that wrote them, in the order ticked: the browser
 *  names an idea, it never sends its words. Null when any pick is not an idea written for this
 *  brand, this product and this concept. One read per job. */
export async function ideasFromPicks(clientId: string, productId: string, conceptId: string, picks: IdeaPick[]): Promise<ReelIdea[] | null> {
  const jobIds = [...new Set(picks.map((p) => p.jobId))];
  const jobs = await Promise.all(jobIds.map((id) => getJob<IdeasJobInput, IdeasJobResult>(id)));
  const written = new Map<string, ReelIdea[]>();
  for (const [i, job] of jobs.entries()) {
    const result = job?.result;
    if (!job || job.kind !== REEL_IDEAS_JOB_KIND || job.client_id !== clientId || job.status !== "succeeded" || !result) return null;
    if (result.productId !== productId || result.conceptId !== conceptId) return null;
    written.set(jobIds[i], result.ideas ?? []);
  }
  const ideas: ReelIdea[] = [];
  for (const pick of picks) {
    const idea = written.get(pick.jobId)?.find((x) => x.id === pick.ideaId);
    if (!idea) return null;
    ideas.push(idea);
  }
  return ideas;
}
