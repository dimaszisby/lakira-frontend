"use client";

import MetricLogFormDialog from "@/features/metric-logs/components/MetricLogFormDialog";
import type { MetricLogVM } from "@/features/metric-logs/view-models";

import { useMetricDetail } from "../../_components/MetricDetailContext";

type MetricLogDialogProps = {
  initialLog?: MetricLogVM | null;
};

/** The log form for the metric whose page is open, which the metric's layout has already loaded. */
const MetricLogDialog = ({ initialLog }: MetricLogDialogProps) => {
  const { metricId, header } = useMetricDetail();

  return (
    <MetricLogFormDialog metricId={metricId} unit={header.defaultUnit} initialLog={initialLog} />
  );
};

export default MetricLogDialog;
