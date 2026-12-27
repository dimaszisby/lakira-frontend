"use client";

import { useDialogRoute } from "@/hooks/useDialogRoute";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

import type { MetricSettingsExtendedVM } from "../view-models";
import MetricSettingsForm from "./MetricSettingsForm";

const MetricSettingsFormDialog = ({
  metricId,
  initialSettings,
}: {
  metricId: string;
  initialSettings: MetricSettingsExtendedVM | null;
}) => {
  const { close, tellRefusal, isLeaving } = useDialogRoute();

  if (isLeaving) return <SkeletonLoader />;

  return (
    <MetricSettingsForm
      metricId={metricId}
      initialSettings={initialSettings}
      onClose={close}
      onRefused={tellRefusal}
    />
  );
};

export default MetricSettingsFormDialog;
