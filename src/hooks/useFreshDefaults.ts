import { useEffect, useRef } from "react";
import type { DefaultValues, FieldValues, UseFormReturn } from "react-hook-form";

type Values = Record<string, unknown>;

const isGroup = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);

/** As text, in which dates are equal by their time, and a number field without a number is `null`. */
const asText = (value: unknown) => JSON.stringify(value === "" ? null : (value ?? null));

/**
 * The next record, with what the user has changed in the form: every value that is not the last
 * record's. A field that the form has no value for is not on screen, in a form with
 * `shouldUnregister`, so the user has not changed it.
 */
const withTyped = (next: Values, last: Values, inForm: Values): Values =>
  Object.fromEntries(
    Object.entries(next).map(([name, value]) => {
      if (!(name in inForm)) return [name, value];
      const typed = inForm[name];
      const before = last[name];
      if (isGroup(value) && isGroup(before) && isGroup(typed)) {
        return [name, withTyped(value, before, typed)];
      }
      return [name, asText(typed) === asText(before) ? value : typed];
    }),
  );

/**
 * Keeps a form that edits a record up to date with it, and keeps what the user has typed (ADR-0092).
 *
 * The page under a dialog can be asked for again at any time, and the form is then given its record
 * anew. Fields the user has not changed take over the new values, because the form sends them all.
 * `defaults` must name every field of the form, also those without a value.
 */
export const useFreshDefaults = <T extends FieldValues>(
  { reset, getValues }: Pick<UseFormReturn<T>, "reset" | "getValues">,
  defaults: NoInfer<DefaultValues<T>>,
) => {
  const last = useRef(defaults);

  useEffect(() => {
    // The record is a new object each time, also when nothing in it has changed.
    if (asText(last.current) === asText(defaults)) return;

    // Not with `keepDirtyValues`: in a form with `shouldUnregister` it empties every field.
    reset(withTyped(defaults, last.current, getValues()) as DefaultValues<T>, { keepErrors: true });
    last.current = defaults;
  }, [defaults, reset, getValues]);
};
