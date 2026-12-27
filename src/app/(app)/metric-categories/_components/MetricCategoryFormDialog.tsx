"use client";

import MetricCategoryForm from "@/features/metric-categories/components/MetricCategoryForm";
import {
  decodeCategoryReturnParams,
  serializeCategoryListSearchParams,
} from "@/features/metric-categories/listSearchParams";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { useDialogRoute } from "@/hooks/useDialogRoute";
import { metricCategoryRoutes } from "@/lib/routes";
import type { ModalTitleLevel } from "@/ui/Modal";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

/** The list as the user left it, which the category's page keeps in its address. */
const listHref = (query: URLSearchParams) => {
  const returnParams = decodeCategoryReturnParams(query.get("returnParams"));
  return metricCategoryRoutes.list(
    returnParams ? serializeCategoryListSearchParams(returnParams) : undefined,
  );
};

const MetricCategoryFormDialog = ({
  initialCategory,
  titleAs,
}: {
  initialCategory: MetricCategoryVM | null;
  /** `h1` from a route that is only this dialog, `h2` from its intercept (ADR-0032). */
  titleAs?: ModalTitleLevel;
}) => {
  const { close, leaveDeleted, tellRefusal, isLeaving } = useDialogRoute();

  if (isLeaving) return <SkeletonLoader />;

  return (
    <MetricCategoryForm
      initialCategory={initialCategory}
      titleAs={titleAs}
      onClose={close}
      onRefused={tellRefusal}
      onDeleted={(categoryId) => {
        leaveDeleted({ ownPage: metricCategoryRoutes.detail(categoryId), listHref });
      }}
    />
  );
};

export default MetricCategoryFormDialog;
