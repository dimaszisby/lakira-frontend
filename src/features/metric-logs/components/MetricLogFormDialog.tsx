"use client";

import type { MetricLogVM } from "@/features/metric-logs/view-models";
import { useDialogRoute } from "@/hooks/useDialogRoute";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

import MetricLogForm from "./LogForm";

type MetricLogFormDialogProps = {
  metricId: string;
  unit: string;
  initialLog?: MetricLogVM | null;
};

const MetricLogFormDialog = ({ metricId, unit, initialLog }: MetricLogFormDialogProps) => {
  const { close, isLeaving } = useDialogRoute();

  if (isLeaving) return <SkeletonLoader />;

  return <MetricLogForm metricId={metricId} unit={unit} initialLog={initialLog} onClose={close} />;
};

export default MetricLogFormDialog;
