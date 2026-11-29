"use client";

import { useEffect, useRef, useState } from "react";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ImpersonationSessionPage } from "@/lib/db/impersonation-audit";
import { sessionChanged, sessionsByDay, type ImpersonationSession } from "@/lib/auth/impersonation-audit-view";
import { Button } from "@/components/ui/button";
import { SegmentedChoice } from "@/components/admin/billing/segmented-choice";
import { SessionCard } from "./session-card";

const PAGE_SIZES = [10, 20, 50];

export function ImpersonationAudit({
  orgId,
  initial,
}: {
  orgId: string;
  initial: ImpersonationSessionPage;
}) {
  const [sessions, setSessions] = useState<ImpersonationSession[]>(initial.sessions);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  // Visits that changed nothing are most of the list; they fold away unless asked for.
  const [show, setShow] = useState<"changed" | "all">("changed");

  // Page 1 was already fetched server-side — skip the first effect pass so mount does
  // not immediately re-fetch what we already have.
  const isFirstRun = useRef(true);
  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    void fetch(`/api/admin/orgs/${orgId}/impersonation-sessions?${params}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ImpersonationSessionPage | null) => {
        if (cancelled || !data) return;
        setSessions(data.sessions);
        setTotal(data.total);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, page, pageSize]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const clampedPage = Math.min(page, pageCount);

  function handlePageSizeChange(next: string | null) {
    if (!next) return;
    setPageSize(Number(next));
    setPage(1);
  }

  if (total === 0) {
    return (
      <p className="py-14 text-center text-sm text-muted-foreground">
        No support sessions for this agency yet.
      </p>
    );
  }

  const changed = sessions.filter(sessionChanged).length;
  const days = sessionsByDay(sessions, show === "changed");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedChoice
          value={show}
          options={[{ value: "changed", label: `With changes (${changed})` }, { value: "all", label: `Every visit (${sessions.length})` }]}
          onChange={setShow}
        />
        <span className="text-sm text-muted-foreground">Each time Yuvabe entered this agency, and what changed.</span>
      </div>
      <div className="flex flex-col gap-6">
        {days.map((d) => (
          <section key={d.day} className="flex flex-col gap-3" aria-label={d.day}>
            <h3 className="text-sm font-medium text-muted-foreground">{d.day}</h3>
            {d.sessions.map((session) => (
              <SessionCard key={session.id} session={session} />
            ))}
            {d.hidden > 0 && (
              <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                {d.hidden} {d.sessions.length ? "more " : ""}visit{d.hidden === 1 ? "" : "s"} with no changes
                <Button variant="link" size="sm" className="h-auto px-1" onClick={() => setShow("all")}>Show</Button>
              </p>
            )}
          </section>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Sessions per page</span>
          <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
            <SelectTrigger size="sm" className="w-[68px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Pagination page={clampedPage} pageCount={pageCount} onPageChange={setPage} />
      </div>
    </div>
  );
}
