import { Skeleton } from "@/components/ui/skeleton";
import { adminPageClass } from "@/components/admin/admin-page";

export default function TemplatesLoading() {
  return (
    <main className={adminPageClass("wide")} aria-busy="true">
      <div className="mb-5 flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-20 w-full rounded-xl" />
    </main>
  );
}
