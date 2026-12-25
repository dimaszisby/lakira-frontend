"use client";

import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";
import type { ModalTitleLevel } from "@/ui/Modal";

import { useMetricCategoryDetail } from "./MetricCategoryDetailContext";

/** The add-metric dialog of a category, which is already chosen in it (#344). */
const AddCategoryMetricDialog = ({ titleAs }: { titleAs: ModalTitleLevel }) => {
  const category = useMetricCategoryDetail();

  return <MetricFormDialog initialMetric={null} initialCategory={category} titleAs={titleAs} />;
};

export default AddCategoryMetricDialog;
