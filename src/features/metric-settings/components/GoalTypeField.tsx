import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Controller } from "react-hook-form";

import type {
  MetricSettingsFormFields,
  MetricSettingsFormInputs,
} from "@/features/metric-settings/form";
import { FormField } from "@/ui/FormField";
import { SegmentedControl } from "@/ui/SegmentedControl";

import type { GoalType } from "../constants";
import { GOAL_TYPE_OPT } from "../constants";

type GoalTypeFieldProps = {
  form: UseFormReturn<MetricSettingsFormFields, unknown, MetricSettingsFormInputs>;
  /** The type to start with when the form has none: the one the user chose last. */
  getLastType: () => GoalType;
};

/** The type of a goal, on screen while the goal is on. */
export const GoalTypeField = ({ form, getLastType }: GoalTypeFieldProps) => {
  const { control, getValues, setValue } = form;

  // Here and not in the form, so that it runs each time the field is mounted. Strict Mode mounts it
  // twice, and the form library drops its value in between (#447). `defaultValue` does not do: the
  // library keeps the first one, also when the goal is turned off and on again.
  useEffect(() => {
    if (getValues("goalType") != null) return;
    setValue("goalType", getLastType(), { shouldValidate: true });
  }, [getValues, setValue, getLastType]);

  return (
    <Controller
      name="goalType"
      control={control}
      render={({ field, formState: { errors } }) => (
        <FormField invalid={!!errors.goalType} error={errors.goalType?.message}>
          <FormField.Label>Goal Type</FormField.Label>
          <FormField.Control>
            <SegmentedControl
              options={GOAL_TYPE_OPT}
              value={field.value ?? null}
              onChange={field.onChange}
              size="md"
            />
          </FormField.Control>
        </FormField>
      )}
    />
  );
};
