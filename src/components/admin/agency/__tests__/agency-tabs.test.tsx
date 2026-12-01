import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/admin/orgs/org" }));
vi.mock("@/lib/actions/billing-admin", () => ({ grantCreditsAction: vi.fn() }));

import { OverviewTab } from "../overview-tab";
import { ClientsTable } from "../clients-table";
import { AgencyHeaderLine } from "../agency-header-line";
import { UsageDashboard } from "@/components/billing/owner/usage/usage-dashboard";
import { plansStanding } from "@/lib/billing/usage-standing";
import { usageRange } from "@/lib/billing/usage-period";
import type { UsageOverview } from "@/lib/billing/usage-overview";

const usage = (over: Partial<UsageOverview> = {}): UsageOverview => ({
  period: "this_month",
  ...usageRange("this_month"),
  total: 18_150,
  runs: 142,
  previousTotal: 9_600,
  last7: 4_550,
  prev7: 3_000,
  days: [],
  groups: { kind: [], model: [], member: [], client: [], canvas: [] },
  ...over,
});
const render = (node: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
const plan = { kind: "plan" as const, id: "g", credits: 80_000, used: 18_150, left: 61_850, endsAt: "2099-01-01T00:00:00Z" };
const active = { status: "active" as const, planName: "Growth", amountMinor: 999_900, paymentDueSince: null, currentPeriodEnd: "2099-01-01T00:00:00Z" };
const overview = (props: Partial<Parameters<typeof OverviewTab>[0]> = {}) =>
  render(
    <OverviewTab
      orgId="org"
      standing={plansStanding([plan], active)}
      status={{ label: "Active", tone: "ok" }}
      usage={usage()}
      people={3}
      invites={1}
      clients={2}
      activity={[{ id: "run:1", kind: "run", runType: "video", title: "Meera S made a video for Buta-8", detail: "Seedance 2.5 · 1,240 credits", at: "2026-11-28T10:00:00Z" }]}
      owner={{ name: "Adarsh Kumar", email: "adarsh@studio.in", joinedAt: "2026-08-10T00:00:00Z" }}
      onOpenTab={() => {}}
      {...props}
    />,
  );

describe("Admin agency page, direction A", () => {
  it("Overview: credits, this month, people and clients, activity, the plan and the owner", () => {
    const html = overview();
    for (const text of ["Credits left", "61,850", "People", "1 invite waiting", "Clients", "142 AI runs this month", "Recent activity", "Meera S made a video for Buta-8", "Growth", "Add credits", "Adarsh Kumar"]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('role="alert"');
  });

  it("Overview: a due payment leads with a notice; a managed agency offers its limit instead of credits", () => {
    const due = overview({ standing: plansStanding([plan], { ...active, status: "payment_due", paymentDueSince: "2026-11-26T06:00:00Z" }), status: { label: "Payment due", tone: "bad" } });
    expect(due).toContain("The last payment didn&#x27;t go through");
    const managed = overview({ standing: { mode: "managed", limit: 50_000 }, status: { label: "Managed by Yuvabe", tone: "brand" } });
    expect(managed).toContain("Change limit");
    expect(managed).not.toContain("Add credits");
    expect(managed).toContain("Monthly limit 50,000");
  });

  it("Overview: an empty agency and a missing owner say so", () => {
    const html = overview({ activity: [], owner: null });
    expect(html).toContain("Nothing has happened in this agency yet.");
    expect(html).toContain("The owner hasn&#x27;t signed up yet.");
  });

  it("Usage: the owner's dashboard without the owner's heading, notice or side column", () => {
    const html = render(<UsageDashboard initial={usage({ total: 0 })} standing={{ mode: "managed", limit: null }} approval={null} side={null} orgId="org" />);
    expect(html).not.toContain("Only you can see this page.");
    expect(html).toContain("this agency makes shows here");
    expect(html).not.toContain("<aside");
  });

  it("Clients: who can work on each client, canvases, this month's credits, last worked on", () => {
    const html = render(
      <ClientsTable
        rows={[{ client: { id: "c1", name: "Topsel Toyota", slug: "topsel", logo_url: null } as never, people: [{ name: "Adarsh Kumar", owner: true }, { name: "Meera S", owner: false }], canvases: 6, credits: 10_200, lastAt: null }]}
        onOpen={() => {}}
      />,
    );
    for (const text of ["Topsel Toyota", "2 people", ">6<", "10,200", "Not yet", "Access"]) expect(html).toContain(text);
  });

  it("Header line: how it stands, the owner, when it was added and last active", () => {
    const html = renderToStaticMarkup(<AgencyHeaderLine status={{ label: "Active", tone: "ok" }} ownerName="Adarsh Kumar" createdAt="2026-08-10T00:00:00Z" lastActiveAt={null} />);
    expect(html).toContain("Active");
    expect(html).toContain("Owner Adarsh Kumar · added 10 Aug 2026 · nothing made yet");
    expect(html).not.toContain("<div");
  });
});
