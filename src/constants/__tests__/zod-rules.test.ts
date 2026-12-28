import type { z } from "zod";

import { ZodMessages } from "@/constants/zod-messages";
import {
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  METRIC_CATEGORY_NAME_MAX_LENGTH,
  METRIC_CATEGORY_NAME_PATTERN,
  METRIC_CATEGORY_NO_NUL_PATTERN,
  METRIC_CATEGORY_TEXT_MAX_LENGTH,
  METRIC_DESCRIPTION_MAX_LENGTH,
  METRIC_DESCRIPTION_PATTERN,
  METRIC_NAME_MAX_LENGTH,
  METRIC_TEXT_PATTERN,
  METRIC_UNIT_MAX_LENGTH,
  NEW_PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_PATTERN,
  zAlertThresholds,
  zDateOptional,
  zDisplayOptions,
  zEmail,
  zGoalEnabled,
  zLogType,
  zMetricCategoryColor,
  zMetricCategoryIcon,
  zMetricCategoryName,
  zMetricDefaultUnit,
  zMetricDescription,
  zMetricName,
  zNewPassword,
  zPassword,
  zPasswordConfirmation,
  zPositiveFloat,
  zUsername,
  zUUID,
} from "@/constants/zod-rules";
import { contractProperty } from "@/src/test-utils/openapi-contract";
import {
  changePasswordSchema,
  createUserSchema,
  loginUserSchema,
  resetPasswordSchema,
} from "@/types/api/zod-user.schema";

/**
 * What the zod atoms do, pinned before the move from zod 3 to zod 4 (kit
 * `zod-4-upgrade`). Every case passed on zod 3.25.76; the upgrade keeps them as
 * they are. The messages are the ones users read, so a change of major version
 * must not swap them for zod's own wording.
 */

/**
 * Control characters, built in code: an escape for one written through an editing tool was once
 * stored as the raw byte (`.claude/rules/code-style.md`, Editing hazards).
 */
const NUL = String.fromCharCode(0);
const TAB = String.fromCharCode(9);
const LF = String.fromCharCode(10);
const VT = String.fromCharCode(11);
const CR = String.fromCharCode(13);
const US = String.fromCharCode(0x1f);
const DEL = String.fromCharCode(0x7f);
/** A space, a no-break space and an ideographic space: `trim()` takes all three. */
const BLANKS = ` ${String.fromCharCode(0xa0)}${String.fromCharCode(0x3000)}`;
const ALL_BLANK = "nothing but blanks";

/** The first issue's message, or undefined when the value parses. */
const messageFor = (schema: { safeParse: (v: unknown) => unknown }, value: unknown) => {
  const result = schema.safeParse(value) as
    | { success: true }
    | { success: false; error: { issues: { message: string }[] } };
  return result.success ? undefined : result.error.issues[0]?.message;
};

describe("zod atoms", () => {
  it("accepts a backend id and rejects anything else with the ID message", () => {
    expect(messageFor(zUUID, "123e4567-e89b-42d3-a456-426614174000")).toBeUndefined();
    expect(messageFor(zUUID, "11111111-1111-4111-8111-111111111111")).toBeUndefined();
    expect(messageFor(zUUID, "not-an-id")).toBe(ZodMessages.common.invalidUUID);
  });

  it("reads a blank date as no date, and refuses one that is not a date", () => {
    expect(zDateOptional.parse("")).toBeUndefined();
    expect(zDateOptional.parse("   ")).toBeUndefined();
    expect(zDateOptional.parse("2026-10-24")).toEqual(new Date("2026-10-24"));
    // Refused by `z.coerce.date()` itself, in zod's words, before the refine
    // that carries `ZodMessages.common.invalidDate` runs; on zod 3 that read
    // "Invalid date". Only the refusal is pinned.
    expect(messageFor(zDateOptional, "not a date")).toEqual(expect.any(String));
  });

  it("fills an atom's default when the value is absent", () => {
    expect(zGoalEnabled.parse(undefined)).toBe(false);
    expect(zMetricCategoryColor.parse(undefined)).toBe("#E897A3");
    expect(zAlertThresholds.parse(undefined)).toBe(80);
    expect(zDisplayOptions.parse(undefined)).toEqual({
      showOnDashboard: false,
      priority: null,
      chartType: null,
      color: null,
    });
  });

  it("keeps the given value over the default", () => {
    expect(zGoalEnabled.parse(true)).toBe(true);
    expect(zAlertThresholds.parse(25)).toBe(25);
  });

  it("returns the repository's own messages, not zod's", () => {
    expect(messageFor(zEmail, "nope")).toBe(ZodMessages.user.emailInvalid);
    expect(messageFor(zUsername, "ab")).toBe(ZodMessages.user.usernameMin);
    expect(messageFor(zUsername, "a".repeat(51))).toBe(ZodMessages.user.usernameMax);
    expect(messageFor(zUsername, "john doe")).toBe(ZodMessages.user.usernameCharacters);
    expect(messageFor(zMetricCategoryName, "a".repeat(65))).toBe(
      ZodMessages.metricCategory.nameMax,
    );
    expect(messageFor(zMetricCategoryName, `a${TAB}b`)).toBe(
      ZodMessages.metricCategory.nameCharacters,
    );
    expect(messageFor(zMetricCategoryIcon, "a".repeat(256))).toBe(
      ZodMessages.metricCategory.iconMax,
    );
    expect(messageFor(zAlertThresholds, -1)).toBe(ZodMessages.metricSettings.alertThresholdMin);
    expect(messageFor(zAlertThresholds, 101)).toBe(ZodMessages.metricSettings.alertThresholdMax);
    expect(messageFor(zPositiveFloat, -1)).toBe(ZodMessages.metricLog.logValueNonNegative);
  });

  it("names a missing log value and a missing log type in the repository's words", () => {
    expect(messageFor(zPositiveFloat, undefined)).toBe(ZodMessages.metricLog.logValueRequired);
    expect(messageFor(zLogType, undefined)).toBe(ZodMessages.metricLog.logTypeInvalid);
  });
});

/**
 * The client's username rule is the backend's (audit 2026-11-28, S-32, #267). The form used to
 * check only the minimum and passed names the backend then refused. When the backend changes the
 * rule and the snapshot is synced, the contract case fails until the constants follow.
 */
describe("zUsername", () => {
  it.each(["RegisterRequest", "UpdateUserRequest"])(
    "matches the contract's length and pattern for %s",
    (schema) => {
      const username = contractProperty(schema, "username");

      expect(username.minLength).toBe(USERNAME_MIN_LENGTH);
      expect(username.maxLength).toBe(USERNAME_MAX_LENGTH);
      expect(username.pattern).toBe(USERNAME_PATTERN.source);
    },
  );

  it.each(["abc", "a".repeat(50), "john.doe_1-x", "JohnDoe", "007"])("accepts %s", (value) => {
    expect(messageFor(zUsername, value)).toBeUndefined();
  });

  it.each([
    ["two characters", "ab", ZodMessages.user.usernameMin],
    ["51 characters", "a".repeat(51), ZodMessages.user.usernameMax],
    ["a space", "john doe", ZodMessages.user.usernameCharacters],
    ["only dots", "...", ZodMessages.user.usernameCharacters],
    ["only underscores and hyphens", "_-_", ZodMessages.user.usernameCharacters],
    ["a letter outside ASCII", "j\u00f6hn", ZodMessages.user.usernameCharacters],
    ["an at sign", "john@doe", ZodMessages.user.usernameCharacters],
  ])("refuses %s with its message", (_label, value, message) => {
    expect(messageFor(zUsername, value)).toBe(message);
  });
});

/**
 * The client's category rules are the backend's (#284). The form used to check only that each
 * field was filled, and passed a name the backend then refused. When the backend changes a rule and
 * the snapshot is synced, the contract case fails until the constants follow.
 */
describe("metric category rules", () => {
  it.each(["CreateMetricCategoryRequest", "UpdateMetricCategoryRequest"])(
    "match the contract's lengths and patterns for %s",
    (schema) => {
      const name = contractProperty(schema, "name");
      const color = contractProperty(schema, "color");
      const icon = contractProperty(schema, "icon");

      expect(name.minLength).toBe(1);
      expect(name.maxLength).toBe(METRIC_CATEGORY_NAME_MAX_LENGTH);
      expect(name.pattern).toBe(METRIC_CATEGORY_NAME_PATTERN.source);
      for (const field of [color, icon]) {
        expect(field.minLength).toBe(1);
        expect(field.maxLength).toBe(METRIC_CATEGORY_TEXT_MAX_LENGTH);
        expect(field.pattern).toBe(METRIC_CATEGORY_NO_NUL_PATTERN.source);
      }
    },
  );

  it.each(["a", "a".repeat(64), "Muscle Group", "Caf\u00e9"])("accepts the name %s", (value) => {
    expect(messageFor(zMetricCategoryName, value)).toBeUndefined();
  });

  it.each([
    ["an empty name", "", ZodMessages.metricCategory.nameRequired],
    [ALL_BLANK, BLANKS, ZodMessages.metricCategory.nameRequired],
    ["65 characters", "a".repeat(65), ZodMessages.metricCategory.nameMax],
    ["a tab", `a${TAB}b`, ZodMessages.metricCategory.nameCharacters],
    ["a NUL", `a${NUL}b`, ZodMessages.metricCategory.nameCharacters],
    ["a DEL", `a${DEL}b`, ZodMessages.metricCategory.nameCharacters],
  ])("refuses a name with %s, with its message", (_label, value, message) => {
    expect(messageFor(zMetricCategoryName, value)).toBe(message);
  });

  it.each(["#E897A3", "\u{1F4AA}", "a".repeat(255), `a${TAB}b`])(
    "accepts %s as a colour or an icon",
    (value) => {
      expect(messageFor(zMetricCategoryColor, value)).toBeUndefined();
      expect(messageFor(zMetricCategoryIcon, value)).toBeUndefined();
    },
  );

  it.each([
    ["an empty value", "", "colorRequired", "iconRequired"],
    ["256 characters", "a".repeat(256), "colorMax", "iconMax"],
    ["a NUL", `a${NUL}b`, "colorCharacters", "iconCharacters"],
  ] as const)("refuses a colour or an icon with %s, with its message", (_l, value, color, icon) => {
    expect(messageFor(zMetricCategoryColor, value)).toBe(ZodMessages.metricCategory[color]);
    expect(messageFor(zMetricCategoryIcon, value)).toBe(ZodMessages.metricCategory[icon]);
  });
});

describe("metric rules", () => {
  it.each(["CreateMetricRequest", "UpdateMetricRequest"])(
    "match the contract's lengths and patterns for %s",
    (schema) => {
      const name = contractProperty(schema, "name");
      const unit = contractProperty(schema, "defaultUnit");
      const description = contractProperty(schema, "description");

      expect(name.minLength).toBe(1);
      expect(name.maxLength).toBe(METRIC_NAME_MAX_LENGTH);
      expect(name.pattern).toBe(METRIC_TEXT_PATTERN.source);
      expect(unit.minLength).toBe(1);
      expect(unit.maxLength).toBe(METRIC_UNIT_MAX_LENGTH);
      expect(unit.pattern).toBe(METRIC_TEXT_PATTERN.source);
      expect(description.minLength).toBeUndefined();
      expect(description.maxLength).toBe(METRIC_DESCRIPTION_MAX_LENGTH);
      expect(description.pattern).toBe(METRIC_DESCRIPTION_PATTERN.source);
    },
  );

  it.each(["a", "a".repeat(128), "Daily Steps", " Steps ", "Café"])(
    "accepts the name %s",
    (value) => {
      expect(messageFor(zMetricName, value)).toBeUndefined();
    },
  );

  it.each([
    ["an empty name", "", ZodMessages.metric.nameRequired],
    [ALL_BLANK, BLANKS, ZodMessages.metric.nameRequired],
    ["129 characters", "a".repeat(129), ZodMessages.metric.nameMax],
    ["a tab", `a${TAB}b`, ZodMessages.metric.nameCharacters],
    ["a NUL", `a${NUL}b`, ZodMessages.metric.nameCharacters],
    ["a DEL", `a${DEL}b`, ZodMessages.metric.nameCharacters],
  ])("refuses a name with %s, with its message", (_label, value, message) => {
    expect(messageFor(zMetricName, value)).toBe(message);
  });

  it.each(["kg", "a".repeat(32)])("accepts the unit %s", (value) => {
    expect(messageFor(zMetricDefaultUnit, value)).toBeUndefined();
  });

  it.each([
    ["an empty unit", "", ZodMessages.metric.unitRequired],
    [ALL_BLANK, BLANKS, ZodMessages.metric.unitRequired],
    ["33 characters", "a".repeat(33), ZodMessages.metric.unitMax],
    ["a tab", `a${TAB}b`, ZodMessages.metric.unitCharacters],
    ["a NUL", `a${NUL}b`, ZodMessages.metric.unitCharacters],
    ["a DEL", `a${DEL}b`, ZodMessages.metric.unitCharacters],
  ])("refuses a unit with %s, with its message", (_label, value, message) => {
    expect(messageFor(zMetricDefaultUnit, value)).toBe(message);
  });

  it.each([
    ["an empty string", ""],
    ["null", null],
    ["no value", undefined],
    ["512 characters", "a".repeat(512)],
    ["a tab", `a${TAB}b`],
    ["a line feed", `a${LF}b`],
    ["a carriage return", `a${CR}b`],
    ["a CRLF", `a${CR}${LF}b`],
  ])("accepts a description with %s", (_label, value) => {
    expect(messageFor(zMetricDescription, value)).toBeUndefined();
  });

  it.each([
    ["513 characters", "a".repeat(513), ZodMessages.metric.descriptionMax],
    ["a NUL", `a${NUL}b`, ZodMessages.metric.descriptionCharacters],
    ["a vertical tab", `a${VT}b`, ZodMessages.metric.descriptionCharacters],
    ["a unit separator", `a${US}b`, ZodMessages.metric.descriptionCharacters],
    ["a DEL", `a${DEL}b`, ZodMessages.metric.descriptionCharacters],
  ])("refuses a description with %s, with its message", (_label, value, message) => {
    expect(messageFor(zMetricDescription, value)).toBe(message);
  });
});

describe("password and email rules", () => {
  /** Built from code points, so the source stays ASCII. */
  const E_ACUTE = String.fromCodePoint(0xe9);
  const EURO = String.fromCodePoint(0x20ac);
  const FLEXED_BICEPS = String.fromCodePoint(0x1f4aa);

  /** The first issue's path and message, or undefined when the value parses. */
  const issueFor = (schema: z.ZodType, value: unknown) => {
    const result = schema.safeParse(value);
    return result.success
      ? undefined
      : { path: result.error.issues[0]?.path, message: result.error.issues[0]?.message };
  };

  it.each(["RegisterRequest", "ResetPasswordRequest", "ChangePasswordRequest"])(
    "match the contract's new-password limits for %s",
    (schema) => {
      const password = contractProperty(schema, "password");

      expect(password.minLength).toBe(NEW_PASSWORD_MIN_LENGTH);
      expect(password.maxLength).toBe(PASSWORD_MAX_BYTES);
      expect(contractProperty(schema, "passwordConfirmation").minLength).toBe(
        NEW_PASSWORD_MIN_LENGTH,
      );
    },
  );

  it("gives the login password a minimum and no maximum, as the contract does", () => {
    const password = contractProperty("LoginRequest", "password");

    expect(password.minLength).toBe(PASSWORD_MIN_LENGTH);
    expect(password.maxLength).toBeUndefined();
  });

  it.each([
    "RegisterRequest",
    "LoginRequest",
    "ForgotPasswordRequest",
    "CreateInviteRequest",
    "ChangeEmailRequest",
  ])("match the contract's email length and pattern for %s", (schema) => {
    const email = contractProperty(schema, "email");

    expect(email.maxLength).toBe(EMAIL_MAX_LENGTH);
    expect(email.pattern).toBe(EMAIL_PATTERN.source);
  });

  it.each([
    ["8 characters", "a".repeat(8)],
    ["72 plain characters", "a".repeat(72)],
    ["36 two-byte characters", E_ACUTE.repeat(36)],
    ["24 three-byte characters", EURO.repeat(24)],
    ["18 four-byte characters", FLEXED_BICEPS.repeat(18)],
  ])("accepts a new password of %s", (_label, value) => {
    expect(messageFor(zNewPassword, value)).toBeUndefined();
  });

  it.each([
    ["73 plain characters", "a".repeat(73)],
    ["72 characters that are 73 bytes", `${"a".repeat(71)}${E_ACUTE}`],
    ["37 two-byte characters", E_ACUTE.repeat(37)],
    ["19 four-byte characters", FLEXED_BICEPS.repeat(19)],
  ])("refuses a new password of %s, with its message", (_label, value) => {
    expect(messageFor(zNewPassword, value)).toBe(ZodMessages.user.passwordMax);
  });

  it("refuses a new password and its confirmation under 8 characters, each with its message", () => {
    expect(messageFor(zNewPassword, "a".repeat(7))).toBe(ZodMessages.user.newPasswordMin);
    expect(messageFor(zPasswordConfirmation, "a".repeat(7))).toBe(
      ZodMessages.user.passwordConfirmMin,
    );
  });

  // Passwords of 6 and 7 characters were set before the minimum went up (lakira-backend #467).
  // Holding login to the new minimum would lock those users out.
  it("takes a login password from 6 characters up, with no maximum", () => {
    expect(messageFor(zPassword, "a".repeat(5))).toBe(ZodMessages.user.passwordMin);
    expect(messageFor(zPassword, "a".repeat(6))).toBeUndefined();
    expect(messageFor(zPassword, "a".repeat(200))).toBeUndefined();
  });

  it.each([
    ["register", createUserSchema.shape.body, { username: "john", email: "john@example.com" }],
    ["reset password", resetPasswordSchema, {}],
    ["change password", changePasswordSchema, { currentPassword: "old-password" }],
  ] as const)("refuses a 73-character new password at %s", (_label, schema, rest) => {
    const password = "a".repeat(73);

    expect(issueFor(schema, { ...rest, password, passwordConfirmation: password })).toEqual({
      path: ["password"],
      message: ZodMessages.user.passwordMax,
    });
  });

  it("accepts a 200-character password at login", () => {
    const body = { email: "john@example.com", password: "a".repeat(200) };

    expect(issueFor(loginUserSchema.shape.body, body)).toBeUndefined();
  });

  it("accepts an email of 254 characters and refuses one of 255", () => {
    // Every part but the last at its own limit: 64 before the "@", and 63 in the domain.
    const part = "b".repeat(63);
    const emailOf = (length: number) => {
      const start = `${"a".repeat(64)}@${part}.${part}.`;
      return `${start}${"c".repeat(length - start.length - 4)}.com`;
    };

    expect(emailOf(254)).toHaveLength(254);
    expect(messageFor(zEmail, emailOf(254))).toBeUndefined();
    expect(messageFor(zEmail, emailOf(255))).toBe(ZodMessages.user.emailMax);
    expect(messageFor(zEmail, "nope")).toBe(ZodMessages.user.emailInvalid);
  });

  // No account can hold these, and the backend answers them with a 400 (lakira-backend #519).
  it.each([
    ["65 characters before the @", `${"a".repeat(65)}@example.com`],
    ["a domain part of 64 characters", `john@${"b".repeat(64)}.com`],
    ["a domain part that ends in a hyphen", "john@example-.com"],
    ["a last part of 64 letters", `john@example.${"c".repeat(64)}`],
  ])("refuses an email with %s, with its message", (_label, value) => {
    expect(messageFor(zEmail, value)).toBe(ZodMessages.user.emailInvalid);
  });

  it.each(["john@my-example.com", "o'neil+lakira@example.co.uk", "j@x.io"])(
    "accepts the email %s",
    (value) => {
      expect(messageFor(zEmail, value)).toBeUndefined();
    },
  );
});
