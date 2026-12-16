import { Skeleton } from "@/components/ui/skeleton";
import { adminPageClass } from "@/components/admin/admin-page";

export default function TemplateCategoryLoading() {
  return (
    <main className={adminPageClass("wide")} aria-busy="true">
      <div className="mb-5 flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </main>
  );
}
