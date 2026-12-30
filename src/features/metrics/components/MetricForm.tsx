"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FloppyDisk, Trash } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useDebounce } from "react-use";

import { METRIC_DESCRIPTION_MAX_LENGTH } from "@/constants/zod-rules";
import CategorySelect from "@/features/metric-categories/components/CategorySelect";
import type { MetricFormFields, MetricFormInitial, MetricFormInputs } from "@/features/metrics";
import { metricFormSchema } from "@/features/metrics";
import {
  useCreateMetric,
  useDeleteMetric,
  useMetricNameLookup,
  useUpdateMetric,
} from "@/features/metrics/hooks";
import { cn } from "@/lib/cn";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import type { ModalTitleLevel } from "@/ui/Modal";
import { Modal } from "@/ui/Modal";
import { TextArea } from "@/ui/TextArea";
import { TextField } from "@/ui/TextField";

const UNCHOSEN_CATEGORY = "Choose a category from the list, or clear the text.";

interface Props {
  onClose: () => void;
  /** Called instead of `onClose` after a deletion, when the page behind may be what is gone. */
  onDeleted?: (metricId: string) => void;
  /** What to say when a change is refused. The dialog tells it if the user has left (ADR-0087). */
  onRefused?: (message: string) => void;
  initialMetric: MetricFormInitial | null;
  /** The category a new metric starts in, which the user can change. Ignored when editing one. */
  initialCategory?: MetricFormInitial["category"];
  /** The dialog title's element; see `Modal`. */
  titleAs?: ModalTitleLevel;
}

export const MetricForm = ({
  onClose,
  onDeleted,
  onRefused,
  initialMetric,
  initialCategory,
  titleAs,
}: Props) => {
  const isEditMode = !!initialMetric;
  const formTitle = isEditMode ? "Edit Metric" : "Add Metric";

  const startCategory = initialMetric ? initialMetric.category : initialCategory;
  // Its id and not the object, which is a new one whenever the page behind refreshes: the reset
  // below would then wipe what the user has typed.
  const startCategoryId = startCategory?.id;

  const makeDefaults = useCallback(
    (m: MetricFormInitial | null, categoryId: string | undefined): MetricFormInputs => ({
      categoryId,
      originalMetricId: m?.originalMetricId ?? undefined,
      name: m?.name ?? "",
      description: m?.description ?? "",
      defaultUnit: m?.defaultUnit ?? "",
      isPublic: m?.isPublic ?? false,
    }),
    [],
  );

  const defaults = useMemo(
    () => makeDefaults(initialMetric, startCategoryId),
    [initialMetric, startCategoryId, makeDefaults],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isValid },
    setError,
    clearErrors,
    control,
  } = useForm<MetricFormFields, unknown, MetricFormInputs>({
    resolver: zodResolver(metricFormSchema),
    mode: "onChange",
    defaultValues: defaults,
  });

  useEffect(() => {
    reset(defaults);
  }, [defaults, reset]);

  const nameValue = useWatch({ control, name: "name" }) ?? "";
  const [debouncedName, setDebouncedName] = useState(nameValue);
  useDebounce(() => setDebouncedName(nameValue.trim()), 400, [nameValue]);

  // Only fetch when user typed 2+ chars
  const shouldCheckDup = debouncedName.length >= 2;
  const { candidates: dupCandidates } = useMetricNameLookup(debouncedName, {
    enabled: shouldCheckDup,
    staleTime: 5_000,
  });

  const hasValidateError = !!errors.name && errors.name.type === "validate";
  const hasConflict = useMemo(
    () =>
      shouldCheckDup &&
      dupCandidates.some(
        (m) =>
          m.name.trim().toLowerCase() === debouncedName.toLowerCase() &&
          (!isEditMode || m.id !== initialMetric?.id),
      ),
    [shouldCheckDup, dupCandidates, debouncedName, isEditMode, initialMetric?.id],
  );
  useEffect(() => {
    if (!shouldCheckDup) {
      if (hasValidateError) clearErrors("name");
      return;
    }
    if (hasConflict && !hasValidateError) {
      setError("name", {
        type: "validate",
        message: "Metric name already exists",
      });
    } else if (!hasConflict && hasValidateError) {
      clearErrors("name");
    }
  }, [hasConflict, shouldCheckDup, hasValidateError, setError, clearErrors]);

  const { createMetric, isPending: isCreating } = useCreateMetric();

  const { updateMetric, isPending: isUpdating } = useUpdateMetric();

  const { deleteMetric, isPending: isDeleting } = useDeleteMetric();

  // The error of the latest action. Each mutation keeps its own `error` until it runs again, so
  // picking among them would show a Save refusal after a newer Delete refusal.
  const [actionError, setActionError] = useState<Error | null>(null);

  // Text in the Category field that is not a chosen category would be lost by saving (ADR-0080). It
  // is an error once the user is done with the field: they left it, or pressed "Save" from it.
  const [hasUnchosenText, setHasUnchosenText] = useState(false);
  const [isCategoryDone, setIsCategoryDone] = useState(false);
  const isCategoryUnchosen = hasUnchosenText && isCategoryDone;

  const handleUnchosenText = useCallback((hasText: boolean) => {
    setHasUnchosenText(hasText);
    setIsCategoryDone(false);
  }, []);

  const isSaving = isSubmitting || isCreating || isUpdating;

  const onValid = useCallback(
    async (data: MetricFormInputs) => {
      setActionError(null);
      try {
        const payload = {
          ...data, // TODO: Normalize DTO payload helper
          categoryId: data.categoryId ?? null,
        };

        if (isEditMode && initialMetric?.id) {
          await updateMetric({ metricId: initialMetric.id, metric: payload });
        } else {
          await createMetric(payload);
        }

        reset();
        onClose();
      } catch (error) {
        setActionError(error as Error);
        onRefused?.(refusalMessage(error, { what: `The metric "${data.name}"`, done: "saved" }));
      }
    },
    [isEditMode, initialMetric, updateMetric, createMetric, reset, onClose, onRefused],
  );

  const onSubmitForm = useMemo(() => handleSubmit(onValid), [handleSubmit, onValid]);

  const handleFormSubmit: React.FormEventHandler<HTMLFormElement> = useCallback(
    (e) => {
      // A screen reader, and a tap on some phones, press the button without leaving the field.
      if (hasUnchosenText) {
        e.preventDefault();
        setIsCategoryDone(true);
        return;
      }
      void onSubmitForm(e);
    },
    [onSubmitForm, hasUnchosenText],
  );

  const deleteMetricAsync = useCallback(async () => {
    const metricId = initialMetric?.id;
    if (!metricId) return;
    setActionError(null);
    try {
      await deleteMetric(metricId);
      reset();
      if (onDeleted) onDeleted(metricId);
      else onClose();
    } catch (error) {
      setActionError(error as Error);
      onRefused?.(
        refusalMessage(error, { what: `The metric "${initialMetric.name}"`, done: "deleted" }),
      );
    }
  }, [initialMetric, deleteMetric, reset, onClose, onDeleted, onRefused]);

  const handleDeleteClick = useCallback(() => {
    void deleteMetricAsync();
  }, [deleteMetricAsync]);

  const handleCloseClick = useCallback(() => {
    onClose();
    reset();
  }, [onClose, reset]);

  const errorMsg = useMemo(
    () => (actionError ? handleApiError(actionError).join(", ") : ""),
    [actionError],
  );
  const inputBg = "bg-surface2";

  return (
    <Modal title={formTitle} titleAs={titleAs} open onClose={handleCloseClick}>
      <form
        method="post"
        noValidate
        className="mx-auto w-full p-4 lg:p-6"
        onSubmit={handleFormSubmit}
        autoComplete="off"
      >
        <ErrorMessage message={errorMsg} className="mb-2" />

        <section className="flex flex-col gap-4 lg:gap-6">
          <FormField invalid={!!errors.name} error={errors.name?.message}>
            <FormField.Label>Metric Name</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="e.g., Daily Steps"
                {...register("name")}
                invalid={!!errors.name}
                clearable
                required
                wrapperClassName={cn(inputBg, "w-full")}
              />
            </FormField.Control>
          </FormField>

          <FormField invalid={!!errors.defaultUnit} error={errors.defaultUnit?.message}>
            <FormField.Label>Default Unit</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="e.g., km, reps, hours"
                {...register("defaultUnit")}
                invalid={!!errors.defaultUnit}
                clearable
                required
                wrapperClassName={cn(inputBg, "w-full")}
              />
            </FormField.Control>
          </FormField>

          <Controller
            name="categoryId"
            control={control}
            render={({ field }) => (
              <FormField
                invalid={!!errors.categoryId}
                error={isCategoryUnchosen ? UNCHOSEN_CATEGORY : errors.categoryId?.message}
              >
                <FormField.Label>Category</FormField.Label>
                <FormField.Control>
                  <CategorySelect
                    catId={field.value ?? null}
                    onChange={field.onChange}
                    onUnchosenText={handleUnchosenText}
                    onBlur={() => setIsCategoryDone(true)}
                    selectedOptionHint={startCategory ?? null}
                  />
                </FormField.Control>
              </FormField>
            )}
          />

          <FormField invalid={!!errors.description} error={errors.description?.message}>
            <FormField.Label>Description</FormField.Label>
            <FormField.Control>
              <TextArea
                placeholder="e.g., Track muscle growth over time"
                {...register("description")}
                invalid={!!errors.description}
                rows={5}
                maxLength={METRIC_DESCRIPTION_MAX_LENGTH}
                wrapperClassName={cn(
                  inputBg,
                  "overflow-y-auto",
                  "max-h-96",
                  "[&::-webkit-scrollbar]:hidden",
                  "[-ms-overflow-style:none]",
                  "[scrollbar-width:none]",
                )}
                showCount
              />
            </FormField.Control>
          </FormField>
        </section>

        {/* Buttons */}
        <div className="mt-8 space-y-4">
          <Button
            type="submit"
            variant="primary"
            leftIcon={<FloppyDisk size={20} />}
            loading={isSaving}
            disabled={isDeleting || !isValid || isCategoryUnchosen}
            block
            aria-label="Save Metric"
          >
            {isSaving ? "Saving..." : isEditMode ? "Save" : "Add Metric"}
          </Button>

          {isEditMode ? (
            <Button
              type="button"
              variant="destructive"
              leftIcon={<Trash size={20} />}
              onClick={handleDeleteClick}
              loading={isDeleting}
              disabled={isSaving}
              block
              aria-label="Delete Metric"
            >
              {isDeleting ? "Deleting..." : "Delete Metric"}
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
};

export default MetricForm;
