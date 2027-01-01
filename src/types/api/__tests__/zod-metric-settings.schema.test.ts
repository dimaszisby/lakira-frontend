import { createMetricSettingsSchema } from "@/types/api/zod-metric-settings.schema";

const BASE = { metricId: "11111111-1111-4111-8111-111111111111" };

/** Whether the form would send these settings. */
const passes = (settings: object) =>
  createMetricSettingsSchema.shape.body.safeParse({ ...BASE, ...settings }).success;

describe("the goal in createMetricSettingsSchema", () => {
  const goal = { goalEnabled: true, goalType: "incremental", goalValue: 42 };

  it("passes with a type and a value", () => {
    expect(passes(goal)).toBe(true);
  });

  // Only `null` was refused, so the form sent a goal without its type (#447).
  it.each(["goalType", "goalValue"])("is refused without its %s", (field) => {
    expect(passes({ ...goal, [field]: null })).toBe(false);
    expect(passes({ ...goal, [field]: undefined })).toBe(false);
  });

  it("needs neither while it is off", () => {
    expect(passes({ goalEnabled: false })).toBe(true);
    expect(passes({ goalEnabled: false, goalType: null, goalValue: null })).toBe(true);
  });
});
