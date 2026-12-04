import { Skeleton } from "@/components/ui/skeleton";
import { adminPageClass } from "@/components/admin/admin-page";

/** The page's shape while it loads (D603): title, the settings card and how credits are worked out, History beside them. */
export default function Loading() {
  return (
    <main className={adminPageClass()}>
      <div className="mb-6">
        <Skeleton className="mb-2 h-8 w-32" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid max-w-6xl grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-5">
          <div className="overflow-hidden rounded-xl border bg-card shadow-card">
            <div className="flex items-center gap-3 border-b border-border/60 px-4 py-3 md:px-5">
              <Skeleton className="h-5 w-28 flex-1 sm:flex-none" />
              <Skeleton className="ml-auto h-8 w-36" />
            </div>
            {[0, 1].map((i) => (
              <div key={i} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 border-b border-border/60 px-4 py-4 md:grid-cols-[200px_minmax(0,1fr)_auto] md:px-5">
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-5 w-full max-w-sm" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
            <div className="bg-muted/40 px-4 py-2.5 md:px-5">
              <Skeleton className="h-4 w-56" />
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-4 shadow-card md:px-5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full max-w-lg" />
            <div className="flex flex-col gap-2 md:flex-row">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[68px] rounded-xl md:flex-1" />
              ))}
            </div>
            <Skeleton className="h-3.5 w-64" />
          </div>
        </div>
        <div>
          <Skeleton className="mb-3 h-5 w-20" />
          <ul className="flex flex-col">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="relative flex flex-col gap-1.5 pb-5 pl-[22px] last:pb-0">
                <Skeleton className="absolute top-1 left-0 size-[11px] rounded-full" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-3 w-24" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}
