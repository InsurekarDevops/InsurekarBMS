import { PageSkeleton } from "@/components/shared/PageSkeleton";

/**
 * Default pending state for every route inside the dashboard shell. Deals,
 * Dashboard and Activity have their own tailored skeletons; everything else
 * inherits this one, so navigating never leaves the previous screen frozen.
 */
export default function DashboardLoading() {
  return <PageSkeleton variant="table" />;
}
