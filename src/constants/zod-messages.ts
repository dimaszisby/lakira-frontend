export const ZodMessages = {
  common: {
    invalidUUID: "Invalid ID format",
    invalidDate: "Invalid date format",
  },
  metricCategory: {
    invalidId: "Invalid metric category ID",
    nameRequired: "Metric category name is required",
    nameMax: "Metric category name must be at most 64 characters",
    nameCharacters: "Metric category name cannot contain control characters, such as tabs",
    colorRequired: "Color is required",
    colorMax: "Color must be at most 255 characters",
    colorCharacters: "Color cannot contain a null character",
    iconRequired: "Icon is required",
    iconMax: "Icon must be at most 255 characters",
    iconCharacters: "Icon cannot contain a null character",
  },
  user: {
    usernameMin: "Username must be at least 3 characters",
    usernameMax: "Username must be at most 50 characters",
    usernameCharacters:
      "Use only letters, numbers, dots, hyphens and underscores, with at least one letter or number",
    emailInvalid: "Invalid email address",
    emailMax: "Email must be at most 254 characters",
    passwordMin: "Password must be at least 6 characters",
    newPasswordMin: "Password must be at least 8 characters",
    passwordMax:
      "Password must be at most 72 characters, fewer if it uses accented letters or emoji",
    passwordConfirmMin: "Password confirmation must be at least 8 characters",
    passwordMismatch: "Passwords do not match",
    currentPasswordRequired: "Enter your current password",
  },
  membership: {
    roleUnchanged: "Choose another role",
  },
  metric: {
    nameRequired: "Metric name is required",
    nameMax: "Metric name must be at most 128 characters",
    nameCharacters: "Metric name cannot contain control characters, such as tabs",
    unitRequired: "Metric unit is required",
    unitMax: "Metric unit must be at most 32 characters",
    unitCharacters: "Metric unit cannot contain control characters, such as tabs",
    descriptionMax: "Description must be at most 512 characters",
    descriptionCharacters:
      "Description cannot contain control characters other than tabs and line breaks",
    invalidCategoryId: "Invalid category ID",
    invalidOriginalMetricId: "Invalid original metric ID",
  },
  metricSettings: {
    goalValuePositive: "Goal value must be a positive number",
    invalidAlertThreshold: "Alert threshold must be an integer",
    alertThresholdMin: "Alert threshold must be at least 0",
    alertThresholdMax: "Alert threshold must be at most 100",
  },
  metricLog: {
    logValueRequired: "Log value is required",
    logValueNonNegative: "Log value must be a positive number",
    logValueNegative: "Log value cannot be negative",
    logTypeInvalid: "Invalid log type",
  },
};
