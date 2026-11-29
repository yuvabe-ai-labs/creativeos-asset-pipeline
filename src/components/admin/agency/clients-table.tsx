"use client";

import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClientMark } from "@/components/shared/client-mark";
import { PersonAvatar } from "@/components/shared/person-avatar";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { ClientBrief } from "@/lib/db/types";

const TH = "h-10 border-b bg-muted px-3.5 text-left text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground first:rounded-tl-xl last:rounded-tr-xl max-md:px-3";
const TD = "border-b border-border px-3.5 py-3 align-middle text-sm group-last:border-b-0 max-md:px-3";
const n = (v: number) => Math.round(v).toLocaleString("en-IN");

export type ClientTableRow = {
  client: ClientBrief;
  people: { name: string; owner: boolean }[];
  canvases: number;
  credits: number;
  lastAt: string | null;
};

/** How many faces show before the rest fold into "+n". */
const FACES = 3;

// Admin's agency Clients tab: each client with who can work on it, its canvases, this month's
// credits and when it was last worked on. Access opens the client's Members panel, as before.
export function ClientsTable({ rows, onOpen }: { rows: ClientTableRow[]; onOpen: (client: ClientBrief) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
      <table className="w-full min-w-[40rem] border-separate border-spacing-0">
        <thead>
          <tr>
            <th className={TH}>Client</th>
            <th className={TH}>Who can work on it</th>
            <th className={`${TH} text-right`}>Canvases</th>
            <th className={`${TH} text-right`}>Credits this month</th>
            <th className={TH}>Last worked on</th>
            <th className={`${TH} w-px`}><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.client.id} className="group transition-colors duration-200 hover:bg-muted/40">
              <td className={TD}>
                <span className="flex items-center gap-2.5">
                  <ClientMark name={r.client.name} logoUrl={r.client.logo_url} size="sm" />
                  <span className="font-medium">{r.client.name}</span>
                </span>
              </td>
              <td className={TD}>
                <span className="flex items-center gap-2">
                  <span className="flex -space-x-1.5">
                    {r.people.slice(0, FACES).map((p) => <PersonAvatar key={p.name} name={p.name} owner={p.owner} />)}
                  </span>
                  <span className="text-muted-foreground">{r.people.length === 1 ? "1 person" : `${r.people.length} people`}</span>
                </span>
              </td>
              <td className={`${TD} text-right tabular-nums`}>{n(r.canvases)}</td>
              <td className={`${TD} text-right tabular-nums`}>{n(r.credits)}</td>
              <td className={`${TD} text-muted-foreground`}>{r.lastAt ? formatRelativeTime(r.lastAt) : "Not yet"}</td>
              <td className={TD}>
                <Button variant="ghost" size="sm" onClick={() => onOpen(r.client)}>
                  Access
                  <ChevronRight className="size-4" strokeWidth={1.5} />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
