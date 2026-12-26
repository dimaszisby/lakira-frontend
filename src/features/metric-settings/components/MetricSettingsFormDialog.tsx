"use client";

import { useDialogRoute } from "@/hooks/useDialogRoute";

import type { MetricSettingsExtendedVM } from "../view-models";
import MetricSettingsForm from "./MetricSettingsForm";

const MetricSettingsFormDialog = ({
  metricId,
  initialSettings,
}: {
  metricId: string;
  initialSettings: MetricSettingsExtendedVM | null;
}) => {
  const { close } = useDialogRoute();

  return (
    <MetricSettingsForm metricId={metricId} initialSettings={initialSettings} onClose={close} />
  );
};

export default MetricSettingsFormDialog;
