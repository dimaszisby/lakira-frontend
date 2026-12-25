import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";

import { fetchUserProfile } from "@/api/auth.api";
import EmailVerificationNotice from "@/features/auth/components/EmailVerificationNotice";
import { authKeys } from "@/features/auth/keys";
import { getDashboardVisualizations } from "@/features/data-visualizations/api";
import { DASHBOARD_VIZ_LIMIT } from "@/features/data-visualizations/dashboardConfig";
import { parseDashboardFilters } from "@/features/data-visualizations/dashboardFilters";
import { vizKeys } from "@/features/data-visualizations/keys";
import {
  buildVizQuery,
  DEFAULT_FILL,
  DEFAULT_TZ,
} from "@/features/data-visualizations/viz-helpers";
import { getServerAuthHeaders, getServerOrganizationId } from "@/services/api/serverHeaders";
import DashboardContent from "@/src/app/(app)/dashboard/_components/DashboardContent";

export const metadata = {
  title: "Dashboard",
};

type DashboardPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const DashboardPage = async ({ searchParams }: DashboardPageProps) => {
  const resolvedSearchParams = (await searchParams) ?? {};
  const resolveValue = (value?: string | string[]) =>
    Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

  const filters = parseDashboardFilters({
    bucket: resolveValue(resolvedSearchParams.bucket),
    range: resolveValue(resolvedSearchParams.range),
    rangeStart: resolveValue(resolvedSearchParams.rangeStart),
    rangeEnd: resolveValue(resolvedSearchParams.rangeEnd),
  });

  const serverHeaders = await getServerAuthHeaders();
  const organizationId = await getServerOrganizationId();

  const queryClient = new QueryClient();
  const vizQuery = buildVizQuery(filters.range, filters.bucket, DEFAULT_TZ, DEFAULT_FILL);
  const dashboardQuery = { ...vizQuery, limit: DASHBOARD_VIZ_LIMIT };

  await Promise.all([
    // For the notice above the cards. Asked for from the browser, it came after the cards were on
    // screen and pushed them down (#372). `prefetchQuery` never throws: without a profile the page
    // opens all the same, and the browser asks again.
    queryClient.prefetchQuery({
      queryKey: authKeys.profile(),
      queryFn: () => fetchUserProfile({ headers: serverHeaders }),
    }),
    // Skip the prefetch rather than key it without a tenant. The layout already
    // redirects a session with no organization claim, so this is belt-and-braces:
    // the client query will fetch normally once mounted.
    organizationId
      ? queryClient.prefetchQuery({
          queryKey: vizKeys.dashboard(organizationId, dashboardQuery),
          queryFn: () => getDashboardVisualizations(dashboardQuery, { headers: serverHeaders }),
        })
      : undefined,
  ]);

  const dehydratedState = dehydrate(queryClient);

  return (
    <HydrationBoundary state={dehydratedState}>
      <EmailVerificationNotice dismissible />
      <div className="mt-6">
        <DashboardContent />
      </div>
    </HydrationBoundary>
  );
};

export default DashboardPage;
