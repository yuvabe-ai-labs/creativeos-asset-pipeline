import { Skeleton } from "@/components/ui/skeleton";
import { adminPageClass } from "@/components/admin/admin-page";

export default function TemplateConceptLoading() {
  return (
    <main className={adminPageClass("wide")} aria-busy="true">
      <div className="mb-5 flex flex-col gap-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-56" />
      </div>
      <Skeleton className="h-80 w-full rounded-xl" />
    </main>
  );
}
