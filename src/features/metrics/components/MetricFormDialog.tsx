"use client";

import type { MetricFormInitial } from "@/features/metrics";
import { useDialogRoute } from "@/hooks/useDialogRoute";
import { metricRoutes } from "@/lib/routes";
import type { ModalTitleLevel } from "@/ui/Modal";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

import MetricForm from "./MetricForm";

type MetricFormDialogProps = {
  initialMetric: MetricFormInitial | null;
  /** The category a new metric starts in; see `MetricForm`. */
  initialCategory?: MetricFormInitial["category"];
  /** `h1` from a route that is only this dialog, `h2` from its intercept (ADR-0032). */
  titleAs?: ModalTitleLevel;
};

const MetricFormDialog = ({ initialMetric, initialCategory, titleAs }: MetricFormDialogProps) => {
  const { close, leaveDeleted, tellRefusal, isLeaving } = useDialogRoute();

  if (isLeaving) return <SkeletonLoader />;

  return (
    <MetricForm
      initialMetric={initialMetric}
      initialCategory={initialCategory}
      onClose={close}
      onRefused={tellRefusal}
      onDeleted={(metricId) => {
        leaveDeleted({
          ownPage: metricRoutes.detail(metricId),
          listHref: () => metricRoutes.list(),
        });
      }}
      titleAs={titleAs}
    />
  );
};

export default MetricFormDialog;
