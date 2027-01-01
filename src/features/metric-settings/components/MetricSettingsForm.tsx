"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FloppyDisk, Tag, TrendUp } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import type {
  MetricSettingsFormFields,
  MetricSettingsFormInputs,
} from "@/features/metric-settings/form";
import { metricSettingsFormSchema } from "@/features/metric-settings/form";
import { useCreateMetricSettings, useUpdateMetricSettings } from "@/features/metric-settings/hooks";
import type { MetricSettingsExtendedVM } from "@/features/metric-settings/view-models";
import { useFreshDefaults } from "@/hooks/useFreshDefaults";
import { cn } from "@/lib/cn";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ColorField } from "@/ui/ColorField";
import { DateTimePicker } from "@/ui/DateTimePicker";
import { FormField } from "@/ui/FormField";
import { FormRefusal } from "@/ui/FormRefusal";
import { Modal } from "@/ui/Modal";
import type { SegmentOption } from "@/ui/SegmentedControl";
import { SegmentedControl } from "@/ui/SegmentedControl";
import type { SelectOption } from "@/ui/Select";
import { Select } from "@/ui/Select";
import { Slider } from "@/ui/Slider";
import { TextField } from "@/ui/TextField";
import { Toggle } from "@/ui/Toggle";
import { parseDate, toISODateOnly } from "@/utils/date-io";

import type { ChartType, GoalType } from "../constants";
import { CHART_OPT, GOAL_TYPE_OPT, PRIORITY_OPT } from "../constants";

interface Props {
  onClose: () => void;
  /** What to say when a change is refused. The dialog tells it if the user has left (ADR-0087). */
  onRefused?: (message: string) => void;
  metricId: string; // non-nullable; ensure ownership
  initialSettings: MetricSettingsExtendedVM | null;
}

export const MetricSettingsForm = ({ onClose, onRefused, metricId, initialSettings }: Props) => {
  const isEditMode = !!initialSettings;
  const formTitle = isEditMode ? "Edit Metric Settings" : "Add Metric Settings";

  const makeDefaults = (
    set?: MetricSettingsExtendedVM | null,
    metricIdProp?: string | null,
  ): MetricSettingsFormInputs => ({
    metricId: set?.metricId ?? metricIdProp ?? "",
    goalEnabled: Boolean(set?.goalEnabled),
    goalType: set?.goalType ?? undefined,
    goalValue: set?.goalValue ?? undefined,
    timeFrameEnabled: Boolean(set?.timeFrameEnabled),
    startDate: set?.startDate ?? undefined,
    deadlineDate: set?.deadlineDate ?? undefined,
    alertEnabled: Boolean(set?.alertEnabled),
    alertThresholds: set?.alertThresholds ?? 0,
    displayOptions: {
      showOnDashboard: Boolean(set?.displayOptions?.showOnDashboard),
      priority: set?.displayOptions?.priority ?? null,
      chartType: set?.displayOptions?.chartType ?? null,
      color: set?.displayOptions?.color ?? null,
    },
  });

  const defaults = useMemo(
    () => makeDefaults(initialSettings, metricId),
    [initialSettings, metricId],
  );

  const form = useForm<MetricSettingsFormFields, unknown, MetricSettingsFormInputs>({
    resolver: zodResolver(metricSettingsFormSchema),
    mode: "onChange",
    defaultValues: defaults,
    shouldUnregister: true,
  });
  const {
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    formState: { errors, isSubmitting, isValid },
    control,
  } = form;

  useFreshDefaults(form, defaults);

  const goalEnabled = useWatch({ control, name: "goalEnabled" });
  const goalType = useWatch({ control, name: "goalType" });
  const timeFrameEnabled = useWatch({ control, name: "timeFrameEnabled" });
  const alertEnabled = useWatch({ control, name: "alertEnabled" });
  const showOnDashboard = useWatch({ control, name: "displayOptions.showOnDashboard" });
  const lastGoalTypeRef = useRef<GoalType>(initialSettings?.goalType ?? "incremental");

  useEffect(() => {
    if (!goalType) return;
    lastGoalTypeRef.current = goalType;
  }, [goalType]);

  useEffect(() => {
    if (!goalEnabled) return;
    if (getValues("goalType") != null) return;
    setValue("goalType", lastGoalTypeRef.current, { shouldValidate: true });
  }, [goalEnabled, getValues, setValue]);

  // Options
  const chartOptions: SelectOption<ChartType>[] = CHART_OPT;
  const goalTypeOptions: SegmentOption<GoalType>[] = GOAL_TYPE_OPT;
  const priorityOptions: SegmentOption<number>[] = PRIORITY_OPT;

  const { createMetricSettings, isPending: isCreating } = useCreateMetricSettings();

  const { updateMetricSettings, isPending: isUpdating } = useUpdateMetricSettings();

  // The error of the latest action. Each mutation keeps its own `error` until it runs again, so
  // picking among them could show a create refusal after a newer update refusal.
  const [actionError, setActionError] = useState<Error | null>(null);

  const isSaving = isSubmitting || isCreating || isUpdating;

  const onValid = useCallback(
    async (data: MetricSettingsFormInputs) => {
      setActionError(null);
      try {
        const payloadCreate = {
          ...data, // TODO: Normalize DTO payload helper
          metricId: data.metricId,
        };

        if (isEditMode && initialSettings) {
          await updateMetricSettings({
            settingsId: initialSettings.id!,
            metricId: metricId,
            settings: payloadCreate,
          });
        } else {
          await createMetricSettings(payloadCreate);
        }
        reset();
        onClose();
      } catch (error) {
        setActionError(error as Error);
        onRefused?.(refusalMessage(error, { what: "The settings", done: "saved", isPlural: true }));
      }
    },
    [
      isEditMode,
      initialSettings,
      metricId,
      updateMetricSettings,
      createMetricSettings,
      reset,
      onClose,
      onRefused,
    ],
  );

  const onSubmitForm = useMemo(() => handleSubmit(onValid), [handleSubmit, onValid]);

  const handleFormSubmit: React.FormEventHandler<HTMLFormElement> = useCallback(
    (e) => {
      void onSubmitForm(e);
    },
    [onSubmitForm],
  );

  const handleCloseClick = useCallback(() => {
    onClose();
    reset();
  }, [onClose, reset]);

  const errorMsg = useMemo(
    () => (actionError ? handleApiError(actionError).join(", ") : ""),
    [actionError],
  );

  const subSectionContainerClass =
    "flex flex-col gap-6 rounded-xl border border-border bg-surface2 p-4 transition";
  const subsectionHeaderClass = "flex items-center justify-between gap-2";

  const timeFrameSubSection = (
    <div className={subSectionContainerClass}>
      <div className={subsectionHeaderClass}>
        <Controller
          name="timeFrameEnabled" // string in your form DTO
          control={control}
          render={({ field }) => (
            <FormField
              invalid={!!errors.timeFrameEnabled}
              error={errors.timeFrameEnabled?.message}
              className="w-full flex-row items-center justify-between gap-2 space-y-0"
            >
              <FormField.Label className="text-md font-medium">Timeframe Enabled</FormField.Label>
              <FormField.Control>
                <Toggle
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  onBlur={field.onBlur}
                  size="md"
                  onLabel="ON"
                  offLabel=""
                  wrapperClassName="shrink-0"
                />
              </FormField.Control>
            </FormField>
          )}
        />
      </div>

      {timeFrameEnabled ? (
        <>
          <Controller
            name="startDate" // string in your form DTO
            control={control}
            render={({ field }) => (
              <FormField invalid={!!errors.startDate} error={errors.startDate?.message}>
                <FormField.Label>Start Date</FormField.Label>
                <FormField.Control>
                  <DateTimePicker
                    mode="date"
                    value={parseDate(field.value)}
                    onChange={(d) => field.onChange(toISODateOnly(d))}
                    aria-label="Start date"
                  />
                </FormField.Control>
              </FormField>
            )}
          />

          <Controller
            name="deadlineDate"
            control={control}
            render={({ field }) => (
              <FormField invalid={!!errors.deadlineDate} error={errors.deadlineDate?.message}>
                <FormField.Label>Deadline Date</FormField.Label>
                <FormField.Control>
                  <DateTimePicker
                    mode="date"
                    value={parseDate(field.value)}
                    onChange={(d) => field.onChange(toISODateOnly(d))}
                    minuteStep={5}
                    aria-label="Deadline date and time"
                  />
                </FormField.Control>
              </FormField>
            )}
          />
        </>
      ) : null}
    </div>
  );

  const alertSubSection = (
    <div className={subSectionContainerClass}>
      <div className={subsectionHeaderClass}>
        <Controller
          name="alertEnabled"
          control={control}
          render={({ field }) => (
            <FormField
              invalid={!!errors.alertEnabled}
              error={errors.alertEnabled?.message}
              className="w-full flex-row items-center justify-between gap-2 space-y-0"
            >
              <FormField.Label className="text-md font-medium">Alerts Enabled</FormField.Label>
              <FormField.Control>
                <Toggle
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  onBlur={field.onBlur}
                  size="md"
                  onLabel="ON"
                  offLabel=""
                  wrapperClassName="shrink-0"
                />
              </FormField.Control>
            </FormField>
          )}
        />
      </div>

      {alertEnabled ? (
        <Controller
          name="alertThresholds"
          control={control}
          render={({ field }) => (
            <FormField invalid={!!errors.alertThresholds} error={errors.alertThresholds?.message}>
              <FormField.Label>Alert Threshold</FormField.Label>
              <FormField.Control>
                <Slider
                  id="alertThresholds"
                  value={field.value ?? 0}
                  onChange={(v) => field.onChange(v)}
                  min={0}
                  max={100}
                  step={5} // typical granularity
                  showValue="inline" // or "bubble"
                  valueFormatter={(v) => `${Math.round(v)}%`}
                  showSteppers
                  steppersStep={5}
                  marks={[0, 25, 50, 75, 100]} // light ticks
                  aria-label="Alert threshold percentage"
                />
              </FormField.Control>
            </FormField>
          )}
        />
      ) : null}
    </div>
  );

  const sectionContainerClass =
    "flex flex-col gap-6 rounded-lg border border-border bg-surface2 p-6 transition";

  const goalSections = (
    <div className={sectionContainerClass}>
      <Controller
        name="goalEnabled"
        control={control}
        render={({ field }) => (
          <FormField
            invalid={!!errors.goalEnabled}
            error={errors.goalEnabled?.message}
            className="w-full flex-row items-center justify-between gap-2 space-y-0 "
          >
            <FormField.Label className="text-lg font-semibold">Goal Enabled</FormField.Label>
            <FormField.Control>
              <Toggle
                checked={!!field.value}
                onCheckedChange={field.onChange}
                onBlur={field.onBlur}
                size="md"
                onLabel="ON"
                offLabel=""
                wrapperClassName="shrink-0"
              />
            </FormField.Control>
          </FormField>
        )}
      />

      {goalEnabled ? (
        <>
          <Controller
            name="goalType"
            control={control}
            render={({ field }) => (
              <FormField invalid={!!errors.goalType} error={errors.goalType?.message}>
                <FormField.Label>Goal Type</FormField.Label>
                <FormField.Control>
                  <SegmentedControl
                    options={goalTypeOptions}
                    // value={field.value ?? null}
                    value={
                      goalEnabled && field.value !== null && field.value
                        ? field.value
                        : "incremental"
                    }
                    onChange={(v) => field.onChange(v)}
                    size="md"
                  />
                </FormField.Control>
              </FormField>
            )}
          />

          <FormField invalid={!!errors.goalValue} error={errors.goalValue?.message}>
            <FormField.Label>Goal Value</FormField.Label>
            <FormField.Control>
              <TextField
                id="goalValue"
                type="number"
                placeholder="e.g., 10000"
                {...register("goalValue", {
                  valueAsNumber: true,
                  setValueAs: (v) => (v === "" || v === null ? undefined : Number(v)),
                })}
                leftAddon={<Tag weight="duotone" className="text-ink-secondary" />}
                invalid={!!errors.goalValue}
                clearable
              />
            </FormField.Control>
          </FormField>

          {timeFrameSubSection}

          {alertSubSection}
        </>
      ) : null}
    </div>
  );

  const displayOptionsSection = (
    <div className={sectionContainerClass}>
      <h3 className="text-lg font-semibold">Display Options</h3>

      <Controller
        name="displayOptions.showOnDashboard"
        control={control}
        render={({ field }) => (
          <FormField
            invalid={!!errors.displayOptions?.showOnDashboard}
            error={errors.displayOptions?.showOnDashboard?.message}
            className="w-full flex-row items-center justify-between gap-2 space-y-0"
          >
            <FormField.Label>Show on Dashboard</FormField.Label>
            <FormField.Control>
              <Toggle
                checked={!!field.value}
                onCheckedChange={field.onChange}
                onBlur={field.onBlur}
                size="sm"
                onLabel=""
                offLabel=""
                wrapperClassName="shrink-0"
              />
            </FormField.Control>
          </FormField>
        )}
      />

      <Controller
        name="displayOptions.priority"
        control={control}
        render={({ field }) => (
          <FormField
            invalid={!!errors.displayOptions?.priority}
            error={errors.displayOptions?.priority?.message}
          >
            <FormField.Label>Priority</FormField.Label>
            <FormField.Control>
              <SegmentedControl
                options={priorityOptions}
                // value={field.value ?? null}
                value={showOnDashboard && field.value !== null && field.value ? field.value : null}
                onChange={(v) => field.onChange(v)}
                size="md"
                className="w-auto"
              />
            </FormField.Control>
          </FormField>
        )}
      />

      <Controller
        name="displayOptions.chartType"
        control={control}
        render={({ field }) => (
          <FormField
            invalid={!!errors.displayOptions?.chartType}
            error={errors.displayOptions?.chartType?.message}
          >
            <FormField.Label>Chart Type</FormField.Label>
            <FormField.Control>
              <Select
                size="md"
                value={field.value ?? null}
                onChange={(v) => field.onChange(v)}
                options={chartOptions}
                placeholder="Select Chart Type"
                leftAddon={<TrendUp size={22} weight="duotone" />}
                // Example of "optional children on the most right"
                rightAddon={<span className="text-xs text-ink-tertiary">⌘K</span>}
                aria-label="Chart type"
              />
            </FormField.Control>
          </FormField>
        )}
      />

      <Controller
        name="displayOptions.color"
        control={control}
        render={({ field }) => (
          <FormField
            invalid={!!errors.displayOptions?.color}
            error={errors.displayOptions?.color?.message}
          >
            <FormField.Label>Color</FormField.Label>
            <FormField.Control>
              <ColorField
                value={field.value ?? CATEGORY_DEFAULTS.color}
                onChange={field.onChange}
                aria-label="Chart color"
              />
            </FormField.Control>
          </FormField>
        )}
      />
    </div>
  );

  const hideScrollbar =
    "overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]";

  if (!metricId) {
    return (
      <p className="mb-4 mt-4 text-xs text-status-error">
        Metric ID is required to manage metric settings.
      </p>
    );
  }

  return (
    <Modal open onClose={handleCloseClick} title={formTitle}>
      <form
        method="post"
        noValidate
        className={cn("mx-auto flex max-h-[80vh] w-full max-w-xl flex-col transition-transform")}
        onSubmit={handleFormSubmit}
        autoComplete="off"
      >
        {/* Fields */}
        <div className={cn(hideScrollbar)}>
          <input type="hidden" {...register("metricId")} value={metricId} />
          {goalSections}
          {displayOptionsSection}
        </div>

        <FormRefusal message={errorMsg} />

        {/* Buttons */}
        <div className="mt-3 space-y-4">
          <Button
            type="submit"
            variant="primary"
            leftIcon={<FloppyDisk size={20} />}
            loading={isSaving}
            disabled={!isValid}
            block
          >
            {isSaving ? "Saving..." : isEditMode ? "Save" : "Add"}
          </Button>

          {/* Dev Note: Delete Button currently not added as not part of MVP => only update feature */}
        </div>
      </form>
    </Modal>
  );
};

export default MetricSettingsForm;
