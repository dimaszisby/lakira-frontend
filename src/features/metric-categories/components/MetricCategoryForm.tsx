"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FloppyDisk, Folder, Trash } from "@phosphor-icons/react";
import { useCallback, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import {
  useCreateMetricCategory,
  useDeleteMetricCategory,
  useUpdateMetricCategory,
} from "@/features/metric-categories/hooks";
import type {
  MetricCategoryFormFields,
  MetricCategoryFormInput,
} from "@/features/metric-categories/types";
import { metricCategoryFormSchema } from "@/features/metric-categories/types";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { useFreshDefaults } from "@/hooks/useFreshDefaults";
import { cn } from "@/lib/cn";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ColorField } from "@/ui/ColorField";
import { FormField } from "@/ui/FormField";
import { FormRefusal } from "@/ui/FormRefusal";
import type { ModalTitleLevel } from "@/ui/Modal";
import { Modal } from "@/ui/Modal";
import { TextField } from "@/ui/TextField";

interface Props {
  onClose: () => void;
  /** Called instead of `onClose` after a deletion, when the page behind may be what is gone. */
  onDeleted?: (categoryId: string) => void;
  /** What to say when a change is refused. The dialog tells it if the user has left (ADR-0087). */
  onRefused?: (message: string) => void;
  initialCategory: MetricCategoryVM | null;
  /** The dialog title's element; see `Modal`. */
  titleAs?: ModalTitleLevel;
}

const MetricCategoryForm = ({ onClose, onDeleted, onRefused, initialCategory, titleAs }: Props) => {
  const isEditMode = !!initialCategory;

  const formTitle = isEditMode ? "Edit Category" : "Add Category";

  const makeDefaults = useCallback(
    (m: MetricCategoryVM | null): MetricCategoryFormInput => ({
      name: m?.name ?? "",
      color: m?.color ?? CATEGORY_DEFAULTS.color,
      icon: m?.icon ?? CATEGORY_DEFAULTS.icon,
    }),
    [],
  );

  const defaults = useMemo(() => makeDefaults(initialCategory), [initialCategory, makeDefaults]);

  const form = useForm<MetricCategoryFormFields, unknown, MetricCategoryFormInput>({
    resolver: zodResolver(metricCategoryFormSchema),
    mode: "onChange",
    defaultValues: defaults,
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isValid },
    control,
  } = form;

  useFreshDefaults(form, defaults);

  const { createMetricCategory, isPending: isCreating } = useCreateMetricCategory();

  const { updateMetricCategory, isPending: isUpdating } = useUpdateMetricCategory();

  const { deleteMetricCategory, isPending: isDeleting } = useDeleteMetricCategory();

  // The error of the latest action. Each mutation keeps its own `error` until it runs again, so
  // picking among them would show a Save refusal after a newer Delete refusal.
  const [actionError, setActionError] = useState<Error | null>(null);

  const isSaving = isSubmitting || isCreating || isUpdating;

  const onValid = useCallback(
    async (data: MetricCategoryFormInput) => {
      setActionError(null);
      try {
        if (isEditMode && initialCategory) {
          await updateMetricCategory({ categoryId: initialCategory.id, category: data });
        } else {
          await createMetricCategory(data);
        }

        reset();
        onClose();
      } catch (error) {
        setActionError(error as Error);
        onRefused?.(refusalMessage(error, { what: `The category "${data.name}"`, done: "saved" }));
      }
    },
    [
      initialCategory,
      isEditMode,
      updateMetricCategory,
      createMetricCategory,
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

  const deleteCategoryAsync = useCallback(async () => {
    if (!initialCategory) return;
    setActionError(null);
    try {
      await deleteMetricCategory(initialCategory.id);
      reset();
      if (onDeleted) onDeleted(initialCategory.id);
      else onClose();
    } catch (error) {
      setActionError(error as Error);
      onRefused?.(
        refusalMessage(error, { what: `The category "${initialCategory.name}"`, done: "deleted" }),
      );
    }
  }, [initialCategory, deleteMetricCategory, reset, onClose, onDeleted, onRefused]);

  const handleDeleteClick = useCallback(() => {
    void deleteCategoryAsync();
  }, [deleteCategoryAsync]);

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
    <Modal open onClose={handleCloseClick} title={formTitle} titleAs={titleAs}>
      <form
        method="post"
        noValidate
        className="mx-auto p-4 lg:p-6"
        onSubmit={handleFormSubmit}
        autoComplete="off"
      >
        <div className="flex flex-col gap-4 lg:gap-6">
          <FormField invalid={!!errors.name} error={errors.name?.message}>
            <FormField.Label>Category Name</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="i.e Muscle Group Growth"
                {...register("name")}
                leftAddon={<Folder weight="duotone" className="text-ink-secondary" />}
                invalid={!!errors.name}
                clearable
                required
                wrapperClassName={cn(inputBg, "w-full")}
              />
            </FormField.Control>
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6">
            <FormField invalid={!!errors.icon} error={errors.icon?.message} className="min-w-0">
              <FormField.Label>Icon</FormField.Label>
              <FormField.Control>
                <TextField
                  placeholder="e.g. 💪"
                  {...register("icon")}
                  invalid={!!errors.icon}
                  clearable
                  wrapperClassName={cn(inputBg, "w-full")}
                />
              </FormField.Control>
            </FormField>

            <Controller
              name="color"
              control={control}
              render={({ field }) => (
                <FormField invalid={!!errors.color} error={errors.color?.message}>
                  <FormField.Label>Color</FormField.Label>
                  <FormField.Control>
                    <ColorField
                      value={field.value ?? CATEGORY_DEFAULTS.color}
                      onChange={field.onChange}
                      className={cn(inputBg, "w-full")}
                      aria-label="Category color"
                    />
                  </FormField.Control>
                </FormField>
              )}
            />
          </div>
        </div>

        <FormRefusal message={errorMsg} />

        <div className="mt-3 space-y-4">
          <Button
            type="submit"
            variant="primary"
            leftIcon={<FloppyDisk size={20} />}
            loading={isSaving}
            disabled={isDeleting || !isValid}
            block
          >
            {isSaving ? "Saving..." : isEditMode ? "Save" : "Add Category"}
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
            >
              {isDeleting ? "Deleting..." : "Delete Category"}
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
};

export default MetricCategoryForm;
