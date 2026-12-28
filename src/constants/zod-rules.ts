import { z } from "zod";

import { ZodMessages } from "@/constants/zod-messages"; // centralized error messages

/**
 * Reusable Zod Field Validations
 * - These base validators can be composed into full schemas
 */

// Reuse base rules
export const zUUID = z.string().uuid({ message: ZodMessages.common.invalidUUID });
export const zDateOptional = z
  .preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.coerce.date().optional(),
  )
  .refine((date) => date === undefined || !isNaN(date.getTime()), {
    message: ZodMessages.common.invalidDate,
  });

// Experimental
export const zDateRequired = z
  .preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.coerce.date(),
  )
  .refine((date) => date === undefined || !isNaN(date.getTime()), {
    message: ZodMessages.common.invalidDate,
  });

// Newly Added on 2025-09-02
export const zISODateTime = z.string().datetime({ offset: true });
export const zISODate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const zISOTime = z.string().regex(/^\d{2}:\d{2}:\d{2}$/);

/**
 * export const zMetricCategoryId = zUUID.optional().nullable();
 */
/**
 * The backend's username rule, as the contract gives it for `RegisterRequest` and
 * `UpdateUserRequest`. Until #267 the client checked only the minimum, so the form passed names the
 * backend then refused (audit 2026-11-28, S-32). `zod-rules.test.ts` compares these with the
 * OpenAPI snapshot and fails when the contract moves.
 */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 50;
export const USERNAME_PATTERN = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._-]+$/;

export const zUsername = z
  .string()
  .min(USERNAME_MIN_LENGTH, { message: ZodMessages.user.usernameMin })
  .max(USERNAME_MAX_LENGTH, { message: ZodMessages.user.usernameMax })
  .regex(USERNAME_PATTERN, { message: ZodMessages.user.usernameCharacters });

/**
 * The backend's password and email limits (#299, #263). `RegisterRequest`, `ResetPasswordRequest`
 * and `ChangePasswordRequest` take a password of 8 characters to 72 bytes in UTF-8, bcrypt's limit,
 * so the maximum counts bytes: 72 plain characters, fewer with accented letters or emoji.
 * `zNewPassword` is that rule. `LoginRequest` takes 6 characters and up, so that a password set
 * before the minimum was raised still signs in: login uses `zPassword`, and must not be held to the
 * new-password rule. Every email request takes at most 254 characters. Its pattern is zod's own email
 * regex with the limits of an account's address: 64 characters before the "@", and 63 in each part
 * of the domain, with no hyphen at its end (lakira-backend #519). `zod-rules.test.ts` compares all
 * of these with the OpenAPI snapshot.
 */
export const PASSWORD_MIN_LENGTH = 6;
export const NEW_PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;
export const EMAIL_MAX_LENGTH = 254;
export const EMAIL_PATTERN = new RegExp(
  "^(?![^@]{65})(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9](?:[A-Za-z0-9\\-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}$",
);

/**
 * The length of a string in UTF-8, counted per code point. `TextEncoder` would do, but the unit
 * suite's jsdom has none. A lone surrogate counts as 3, as `TextEncoder` encodes it as U+FFFD.
 */
const utf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
};

export const zEmail = z
  .string()
  .email({ message: ZodMessages.user.emailInvalid, pattern: EMAIL_PATTERN })
  .max(EMAIL_MAX_LENGTH, { message: ZodMessages.user.emailMax });
export const zPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { message: ZodMessages.user.passwordMin });
export const zNewPassword = z
  .string()
  .min(NEW_PASSWORD_MIN_LENGTH, { message: ZodMessages.user.newPasswordMin })
  .refine((value) => utf8ByteLength(value) <= PASSWORD_MAX_BYTES, {
    message: ZodMessages.user.passwordMax,
  });
export const zPasswordConfirmation = z
  .string()
  .min(NEW_PASSWORD_MIN_LENGTH, { message: ZodMessages.user.passwordConfirmMin });
export const zPublicProfile = z.boolean().optional().default(true);

/**
 * The contract's pattern for a metric's name and unit and a category's name: no control character,
 * and something besides blanks, by what `trim()` takes for one (lakira-backend #547).
 */
const NAME_PATTERN =
  /^[\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]*[^\u0000-\u001F\u007F\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+[^\u0000-\u001F\u007F]*$/;
/** Checked before the pattern above, so that nothing but blanks is told as a missing name. */
const NOT_BLANK_PATTERN = /\S/;

/**
 * * Metric Category
 */
/**
 * The backend's category rules, from `CreateMetricCategoryRequest` and
 * `UpdateMetricCategoryRequest` in the OpenAPI snapshot (#284): a name of 1 to 64 characters, not
 * all blank, with no control character, and a colour and icon of 1 to 255 characters with no NUL.
 * `zod-rules.test.ts` compares these with the snapshot, so a synced change fails the unit gate.
 */
export const METRIC_CATEGORY_NAME_MAX_LENGTH = 64;
export const METRIC_CATEGORY_TEXT_MAX_LENGTH = 255;
export const METRIC_CATEGORY_NAME_PATTERN = NAME_PATTERN;
export const METRIC_CATEGORY_NO_NUL_PATTERN = /^[^\u0000]*$/;

export const zMetricCategoryName = z
  .string()
  .min(1, { message: ZodMessages.metricCategory.nameRequired })
  .max(METRIC_CATEGORY_NAME_MAX_LENGTH, { message: ZodMessages.metricCategory.nameMax })
  .regex(NOT_BLANK_PATTERN, { message: ZodMessages.metricCategory.nameRequired })
  .regex(METRIC_CATEGORY_NAME_PATTERN, { message: ZodMessages.metricCategory.nameCharacters });
export const zMetricCategoryColor = z
  .string()
  .min(1, { message: ZodMessages.metricCategory.colorRequired })
  .max(METRIC_CATEGORY_TEXT_MAX_LENGTH, { message: ZodMessages.metricCategory.colorMax })
  .regex(METRIC_CATEGORY_NO_NUL_PATTERN, { message: ZodMessages.metricCategory.colorCharacters })
  .optional()
  .default("#E897A3");
export const zMetricCategoryIcon = z
  .string()
  .min(1, { message: ZodMessages.metricCategory.iconRequired })
  .max(METRIC_CATEGORY_TEXT_MAX_LENGTH, { message: ZodMessages.metricCategory.iconMax })
  .regex(METRIC_CATEGORY_NO_NUL_PATTERN, { message: ZodMessages.metricCategory.iconCharacters })
  .optional()
  .default("📁");
export const zMetricCategoryDeletedAt = zDateOptional.optional().nullable();

/**
 * * Metric
 */
/**
 * The backend's metric rules, from `CreateMetricRequest` and `UpdateMetricRequest` in the OpenAPI
 * snapshot (#285): a name of 1 to 128 characters and a unit of 1 to 32, neither all blank nor with
 * a control character, and a description of up to 512 characters that may hold a tab or a line break
 * but no other control character. `zod-rules.test.ts` compares these with the snapshot, so a synced
 * change fails the unit gate.
 */
export const METRIC_NAME_MAX_LENGTH = 128;
export const METRIC_UNIT_MAX_LENGTH = 32;
export const METRIC_DESCRIPTION_MAX_LENGTH = 512;
export const METRIC_TEXT_PATTERN = NAME_PATTERN;
export const METRIC_DESCRIPTION_PATTERN = /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/;

export const zMetricName = z
  .string()
  .min(1, { message: ZodMessages.metric.nameRequired })
  .max(METRIC_NAME_MAX_LENGTH, { message: ZodMessages.metric.nameMax })
  .regex(NOT_BLANK_PATTERN, { message: ZodMessages.metric.nameRequired })
  .regex(METRIC_TEXT_PATTERN, { message: ZodMessages.metric.nameCharacters });
export const zMetricCategoryId = z
  .string()
  .uuid({ message: ZodMessages.metric.invalidCategoryId })
  .optional();
export const zMetricOriginalId = z
  .string()
  .uuid({ message: ZodMessages.metric.invalidOriginalMetricId })
  .optional();
export const zMetricDescription = z
  .string()
  .max(METRIC_DESCRIPTION_MAX_LENGTH, { message: ZodMessages.metric.descriptionMax })
  .regex(METRIC_DESCRIPTION_PATTERN, { message: ZodMessages.metric.descriptionCharacters })
  .optional()
  .nullable();
export const zMetricDefaultUnit = z
  .string()
  .min(1, { message: ZodMessages.metric.unitRequired })
  .max(METRIC_UNIT_MAX_LENGTH, { message: ZodMessages.metric.unitMax })
  .regex(NOT_BLANK_PATTERN, { message: ZodMessages.metric.unitRequired })
  .regex(METRIC_TEXT_PATTERN, { message: ZodMessages.metric.unitCharacters });
export const zMetricIsPublic = z.boolean().optional().default(true);
export const zMetricDeletedAt = zDateOptional.optional().nullable();

/**
 * * Metric Settings
 */
export const zGoalEnabled = z.boolean().optional().default(false);
export const zGoalType = z.enum(["cumulative", "incremental"]).optional().nullable();
export const zGoalValue = z
  .number()
  .positive(ZodMessages.metricSettings.goalValuePositive)
  .optional()
  .nullable();

export const zTimeFrameEnabled = z.boolean().optional().default(false);
export const zStartDate = zDateOptional.optional().nullable();
export const zDeadlineDate = zDateOptional.optional().nullable();

export const zAlertEnabled = z.boolean().optional().default(false);
export const zAlertThresholds = z
  .number()
  .int({ message: ZodMessages.metricSettings.invalidAlertThreshold })
  .min(0, { message: ZodMessages.metricSettings.alertThresholdMin })
  .max(100, { message: ZodMessages.metricSettings.alertThresholdMax })
  .optional()
  .default(80);

export const zDisplayOptions = z
  .object({
    showOnDashboard: z.boolean().optional().default(false),
    priority: z.number().optional().nullable(),
    chartType: z.enum(["line", "bar", "area", "pie"]).optional().nullable(),
    color: z.string().optional().nullable(),
  })
  .optional()
  .default({
    showOnDashboard: false,
    priority: null,
    chartType: null,
    color: null,
  });

/**
 * * * Metric Log
 */
// zod 4 has no `required_error`: an `error` function that answers only for a
// missing value does the same, and returns undefined to keep zod's own message
// for every other case (kit `zod-4-upgrade`).
const whenMissing = (message: string) => (issue: { input: unknown }) =>
  issue.input === undefined ? message : undefined;

export const zPositiveFloat = z
  .number({ error: whenMissing(ZodMessages.metricLog.logValueRequired) })
  .positive({ message: ZodMessages.metricLog.logValueNonNegative });

export const zLogType = z.enum(["manual", "automatic"], {
  error: whenMissing(ZodMessages.metricLog.logTypeInvalid),
});
