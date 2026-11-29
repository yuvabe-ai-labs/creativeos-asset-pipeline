import { formatRelativeTime } from "@/lib/format/relative-time";
import type { AgencyStatus } from "@/lib/admin/agency-overview";
import { AgencyStatusBadge } from "./agency-status-badge";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// Under the agency's name on its Admin page (direction A): how it stands, then its owner, when it
// was added and when anyone last made something.
export function AgencyHeaderLine({ status, ownerName, createdAt, lastActiveAt }: { status: AgencyStatus; ownerName: string | null; createdAt: string; lastActiveAt: string | null }) {
  const line = [
    ownerName ? `Owner ${ownerName}` : "No owner yet",
    `added ${day(createdAt)}`,
    lastActiveAt ? `last active ${formatRelativeTime(lastActiveAt)}` : "nothing made yet",
  ].join(" · ");
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <AgencyStatusBadge status={status} />
      <span>{line}</span>
    </span>
  );
}
