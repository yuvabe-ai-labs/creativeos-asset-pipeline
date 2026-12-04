import { Skeleton } from "@/components/ui/skeleton";

/** The open model's shape while it loads: header strip, the price sheet, then history and this month. */
export function ModelDetailSkeleton() {
  return (
    <div>
      <div className="mb-3 flex items-center gap-4">
        <Skeleton className="h-8 w-64 flex-1 sm:flex-none" />
        <Skeleton className="ml-auto h-10 w-36" />
      </div>
      <Skeleton className="mb-6 h-4 w-80 max-w-full" />
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
        <Skeleton className="h-20 w-full" />
      </div>
      <Skeleton className="mt-8 mb-3 h-5 w-28" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
