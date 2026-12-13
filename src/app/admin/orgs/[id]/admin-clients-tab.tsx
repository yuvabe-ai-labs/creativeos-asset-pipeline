"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { usePeople } from "@/hooks/queries/people";
import { ClientsTable, type ClientTableRow } from "@/components/admin/agency/clients-table";
import { PageCrumbs } from "@/components/shared/page-crumbs";
import { ClientMembers } from "@/components/team/client-members";
import { InviteDialog } from "@/components/team/invite-dialog";
import type { ClientBrief } from "@/lib/db/types";
import type { AgencyPeople } from "@/lib/people/types";
import type { ClientCanvasActivity } from "@/lib/db/canvases";
import { adminClientCrumbs, orgTabUrl } from "./org-tabs";

const push = (href: string) => window.history.pushState(null, "", href);

// Spec §6.6 "Clients": the agency's clients; one opens the same Members component the owner uses,
// so the super admin invites into a client the same way. "Set permissions" goes to this page's
// People tab. The open client is ?client=<id> (also the People tab's client links); opening one
// is a history entry, so Back, or All clients in its trail, returns to the list. The list says who
// can work on each client, its canvases, this month's credits and when it was last worked on.
export function AdminClientsTab({
  orgId,
  clients,
  initial,
  canvases,
  credits,
}: {
  orgId: string;
  clients: ClientBrief[];
  initial: AgencyPeople;
  canvases: ClientCanvasActivity[];
  /** This month's credits by client id (the Usage overview's client group). */
  credits: Map<string, number>;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // The same people resource the People tab uses, so access changes show here at once.
  const { data: team } = usePeople(orgId, initial);
  const open = clients.find((c) => c.id === searchParams.get("client")) ?? null;
  if (clients.length === 0) return <p className="text-sm text-muted-foreground">This agency has no clients yet.</p>;
  if (!open) {
    const people = (team ?? initial).people;
    const activity = new Map(canvases.map((c) => [c.clientId, c]));
    const rows: ClientTableRow[] = clients.map((client) => ({
      client,
      people: people.filter((p) => p.status === "owner" || p.clientIds.includes(client.id)).map((p) => ({ name: p.name, owner: p.status === "owner" })),
      canvases: activity.get(client.id)?.canvases ?? 0,
      credits: credits.get(client.id) ?? 0,
      lastAt: activity.get(client.id)?.lastAt ?? null,
    }));
    return <ClientsTable rows={rows} onOpen={(c) => push(orgTabUrl(pathname, searchParams, { tab: "clients", client: c.id }))} />;
  }
  return (
    <ClientMembers
      orgId={orgId}
      client={open}
      initial={initial}
      breadcrumb={<PageCrumbs items={adminClientCrumbs(orgId, open)} onNavigate={push} />}
      teamHref={(userId) => `/admin/orgs/${orgId}?tab=people&person=${userId}`}
      canManage
      // Keyed so a half-filled invite never carries over to another client.
      inviteSlot={<InviteDialog key={open.id} orgId={orgId} client={open} canManage />}
    />
  );
}
