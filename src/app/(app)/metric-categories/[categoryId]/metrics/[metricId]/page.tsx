import CategoryMetricDialogRoute from "@/app/(app)/metric-categories/_components/CategoryMetricDialogRoute";

/**
 * Serves both "add a metric to this category" and "edit one of its metrics".
 *
 * Collapsed into one route for the same reason as
 * `metrics/[metricId]/logs/[logId]/page.tsx`: a parallel slot cannot hold two
 * interceptors that match the same segment.
 *
 * Its intercept is in the category's own slot, `[categoryId]/@modal/(.)metrics/[metricId]`, because
 * the category's page is where it is opened from. In a slot of this folder, which has no layout,
 * it never opened over that page (#344).
 */
// Opened directly, the dialog is the whole page, so its title is the page's h1 (ADR-0032).
const CategoryMetricDialogPage = async ({ params }: { params: Promise<{ metricId: string }> }) => {
  const { metricId } = await params;
  return <CategoryMetricDialogRoute metricId={metricId} titleAs="h1" />;
};

export default CategoryMetricDialogPage;
