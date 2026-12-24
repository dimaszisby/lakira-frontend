"use client";

import { Eye, EyeSlash, PencilSimple } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { memo } from "react";

import CategoryChip from "@/features/metric-categories/components/CategoryChip";
import { toCategoryUI } from "@/features/metric-categories/presenters/toCategoryUI";
import { fromDetail } from "@/features/metrics";
import { metricRoutes } from "@/lib/routes";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { DataLabel } from "@/ui/DataLabel";
import { IconLabel } from "@/ui/IconLabel";
import { formatHuman } from "@/utils/date-io";
import { safeLabel } from "@/utils/label";

import { useMetricDetail } from "./MetricDetailContext";

const MetricHeaderSectionBase = () => {
  const router = useRouter();
  const { header } = useMetricDetail();

  const initialMetric = fromDetail(header);
  const category = toCategoryUI(initialMetric.category);
  const name = safeLabel(header.name, "Not Set");

  const handleEditClick = () => {
    router.push(metricRoutes.modal.edit(header.id));
  };

  return (
    <Card className="w-full">
      {/* Side by side, so a long name wraps before the button instead of running under it (#338). */}
      <div className="mb-4 flex items-start gap-4">
        {/* The name is the page's h1. `data-label-text` keeps the label's size and weight, and
            `font-sans` the body font, over the base h1 rule's. */}
        <DataLabel
          title="Metric Name"
          value={name}
          renderValue={<h1 className="data-label-text break-words font-sans">{name}</h1>}
          size="lg"
          className="min-w-0 flex-1"
        />
        <Button
          className="shrink-0"
          variant="tertiary"
          aria-label="Edit Metric"
          onClick={handleEditClick}
        >
          <PencilSimple size={22} />
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap content-start items-start justify-start gap-8 sm:gap-8 lg:gap-12">
        <DataLabel title="Default Unit" value={safeLabel(header.defaultUnit, "Not Set")} />
        <DataLabel
          title="Category"
          value={safeLabel(header.category?.name, "Not Set")}
          renderValue={<CategoryChip category={category} className="whitespace-normal" />}
        />
        <DataLabel
          title="Visibility"
          value={safeLabel(header.isPublic, "Not Set")}
          renderValue={
            <IconLabel
              icon={header.isPublic ? Eye : EyeSlash}
              label={header.isPublic ? "Public" : "Private"}
              tone={header.isPublic ? "success" : "danger"}
              size="md"
            />
          }
        />
      </div>

      <DataLabel
        title="Description"
        value={safeLabel(header.description, "No Description Provided")}
        size="sm"
      />

      <div className="flex flex-row gap-4 text-caption">
        <span>
          Created at&nbsp;
          {formatHuman(header.createdAt)}
        </span>
        <span>
          Updated at&nbsp;
          {formatHuman(header.updatedAt)}
        </span>
      </div>
    </Card>
  );
};
MetricHeaderSectionBase.displayName = "MetricHeaderSection";

const MetricHeaderSection = memo(MetricHeaderSectionBase);
MetricHeaderSection.displayName = "MetricHeaderSection";

export default MetricHeaderSection;
