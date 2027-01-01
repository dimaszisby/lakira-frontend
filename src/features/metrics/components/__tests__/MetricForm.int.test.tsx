import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { ZodMessages } from "@/constants/zod-messages";
import {
  METRIC_DESCRIPTION_MAX_LENGTH,
  METRIC_NAME_MAX_LENGTH,
  METRIC_UNIT_MAX_LENGTH,
} from "@/constants/zod-rules";
import type { MetricFormInitial } from "@/features/metrics";
import MetricForm from "@/features/metrics/components/MetricForm";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const SERVER_ERROR_MESSAGE = "Internal server error";
const NAME_TAKEN = "A metric with this name already exists";

const metricId = "metric-1";
const defaultUnit = "kg";
const fixedDate = "2026-02-18";
const fixedDateTime = "2026-02-18T00:00:00.000Z";
const metricsEndpoint = "/api/proxy/metrics";
const duplicateMetricName = "Dup Metric";

const existingMetric: MetricFormInitial = {
  id: metricId,
  name: "W",
  defaultUnit,
  description: "Old description",
  isPublic: false,
  originalMetricId: null,
};

function mockCategoryTypeahead() {
  return http.get("/api/proxy/metric-categories", () =>
    HttpResponse.json({
      status: "success",
      message: "ok",
      data: {
        items: [],
        sort: "-metricCount",
        limit: 15,
      },
    }),
  );
}

/**
 * The duplicate lookup, on the contract the backend actually serves.
 *
 * This mock previously read `?name=` and answered `{ metrics: [...] }` — the
 * offset shape. That is exactly why the bug survived: `GET /metrics` moved to
 * cursor pagination behind a `.strict()` schema and rejects `name`, `page`,
 * `sortBy` and `sortOrder`, so in the real app the request 400'd on every
 * keystroke and no duplicate was ever found. A mock that answers a request the
 * server refuses will keep a broken feature green forever.
 *
 * Captures the query so a test can assert the request shape, not just the
 * outcome.
 */
function mockDuplicateMetricLookup(onQuery?: (params: URLSearchParams) => void) {
  return http.get(metricsEndpoint, ({ request }) => {
    const url = new URL(request.url);
    onQuery?.(url.searchParams);

    // `filter[name]` is a LIKE on the server, so return the row for any
    // substring match and let the form decide whether it is an exact conflict.
    const filterName = url.searchParams.get("filter[name]")?.trim().toLowerCase() ?? "";
    const matches = filterName.length > 0 && duplicateMetricName.toLowerCase().includes(filterName);

    return HttpResponse.json({
      status: "success",
      message: "ok",
      data: {
        items: matches
          ? [
              {
                id: "metric-dup",
                name: duplicateMetricName,
                defaultUnit: "kg",
                description: null,
                isPublic: false,
                category: null,
                goalType: null,
                logCount: 0,
                createdAt: fixedDateTime,
                updatedAt: fixedDateTime,
              },
            ]
          : [],
        sort: "-createdAt",
        limit: 10,
      },
    });
  });
}

async function settleAsyncUpdates() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
}

async function waitForCategoryTypeaheadIdle() {
  const categoryInput = await screen.findByRole("combobox");

  await waitFor(() => {
    expect(categoryInput).not.toHaveAttribute("aria-busy", "true");
  });
}

describe("MetricForm integration", () => {
  it("declares the post method in its markup", async () => {
    server.use(mockCategoryTypeahead());
    renderWithProviders(<MetricForm initialMetric={null} onClose={jest.fn()} />);
    await waitForCategoryTypeaheadIdle();
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  afterEach(async () => {
    await settleAsyncUpdates();
  });

  it("creates a metric and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const createPayloadSpy = jest.fn();

    server.use(
      mockCategoryTypeahead(),
      http.post(metricsEndpoint, async ({ request }) => {
        const body = await request.json();
        createPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: "Metric created",
          data: {
            id: "metric-new",
            name: "A",
            description: "",
            defaultUnit,
            isPublic: false,
            userId: "user-1",
            categoryId: null,
            originalMetricId: null,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          },
        });
      }),
    );

    renderWithProviders(<MetricForm initialMetric={null} onClose={onClose} />);
    await waitForCategoryTypeaheadIdle();

    await user.type(screen.getByLabelText(/metric name/i), "A");
    await user.type(screen.getByLabelText(/default unit/i), defaultUnit);
    await user.click(screen.getByRole("button", { name: /save metric/i }));

    await waitFor(() => {
      expect(createPayloadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "A",
          defaultUnit,
          categoryId: null,
          isPublic: false,
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Opened from a category's page, the form starts in that category (#344).
  describe("with a category to start in", () => {
    const category = {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Health",
      color: "#E897A3",
      icon: "🔥",
    };

    const openForm = async (initialMetric: MetricFormInitial | null = null) => {
      const saved: Array<{ categoryId: string | null }> = [];
      const answer = async ({ request }: { request: Request }) => {
        saved.push((await request.json()) as { categoryId: string | null });
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: {
            id: metricId,
            name: "A",
            description: "",
            defaultUnit,
            isPublic: false,
            userId: "user-1",
            categoryId: null,
            originalMetricId: null,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          },
        });
      };
      server.use(
        mockCategoryTypeahead(),
        http.post(metricsEndpoint, answer),
        http.put(`${metricsEndpoint}/:id`, answer),
      );
      const user = userEvent.setup();
      // A new object every time, as a page refresh gives.
      const form = () => (
        <MetricForm
          initialMetric={initialMetric}
          initialCategory={{ ...category }}
          onClose={jest.fn()}
        />
      );
      const { rerender, container } = renderWithProviders(form());
      await waitForCategoryTypeaheadIdle();

      return {
        user,
        saved,
        container,
        refresh: () => rerender(form()),
        fillAndSave: async () => {
          await user.type(screen.getByLabelText(/metric name/i), "A");
          await user.type(screen.getByLabelText(/default unit/i), defaultUnit);
          await user.click(screen.getByRole("button", { name: /save metric/i }));
          await waitFor(() => expect(saved).toHaveLength(1));
        },
      };
    };

    it("shows the category and saves the metric in it", async () => {
      const { fillAndSave, saved, container } = await openForm();

      expect(screen.getByText(category.name)).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
      await fillAndSave();

      expect(saved[0]).toMatchObject({ categoryId: category.id });
    });

    it("saves the metric in no category when that one is cleared", async () => {
      const { user, fillAndSave, saved } = await openForm();

      await user.click(screen.getByRole("button", { name: "Clear selected category" }));
      // Also once its list is closed: the open list hides the chosen one (#440).
      await user.keyboard("{Escape}");
      expect(screen.queryByText(category.name)).not.toBeInTheDocument();
      expect(screen.getByRole("combobox")).toHaveAccessibleDescription("No category chosen");
      expect(
        screen.queryByRole("button", { name: "Clear selected category" }),
      ).not.toBeInTheDocument();
      await fillAndSave();

      expect(saved[0]).toMatchObject({ categoryId: null });
    });

    it("keeps what was typed when the page behind it refreshes", async () => {
      const { user, refresh } = await openForm();
      await user.type(screen.getByLabelText(/metric name/i), "A");

      refresh();

      expect(screen.getByLabelText(/metric name/i)).toHaveValue("A");
    });

    it("does not move a metric that is being edited into it", async () => {
      const { user, saved } = await openForm(existingMetric);
      expect(screen.queryByText(category.name)).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /save metric/i }));
      await waitFor(() => expect(saved).toHaveLength(1));

      expect(saved[0]).toMatchObject({ categoryId: null });
    });
  });

  // It looked chosen, and the metric was saved without it (#401).
  describe("with a category typed but not chosen", () => {
    const LEFTOVER = "Choose a category from the list, or clear the text.";
    const strength = {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Strength",
      color: "#E897A3",
      icon: "🔥",
    };

    const openWithText = async (initialMetric: MetricFormInitial | null = null) => {
      const saved: Array<{ categoryId: string | null }> = [];
      const answer = async ({ request }: { request: Request }) => {
        saved.push((await request.json()) as { categoryId: string | null });
        return HttpResponse.json({ status: "success", message: "ok", data: { id: metricId } });
      };
      server.use(
        http.get("/api/proxy/metric-categories", () =>
          HttpResponse.json({
            status: "success",
            message: "ok",
            data: {
              items: [
                {
                  ...strength,
                  metricCount: 0,
                  createdAt: fixedDateTime,
                  updatedAt: fixedDateTime,
                },
              ],
              sort: "-metricCount",
              limit: 15,
            },
          }),
        ),
        mockDuplicateMetricLookup(),
        http.post(metricsEndpoint, answer),
        http.put(`${metricsEndpoint}/:id`, answer),
      );
      const user = userEvent.setup();
      const { container } = renderWithProviders(
        <MetricForm initialMetric={initialMetric} onClose={jest.fn()} />,
      );
      await waitForCategoryTypeaheadIdle();
      if (!initialMetric) {
        await user.type(screen.getByLabelText(/metric name/i), "A");
        await user.type(screen.getByLabelText(/default unit/i), defaultUnit);
      }
      const field = screen.getByRole("combobox");
      const save = screen.getByRole("button", { name: /save metric/i });
      await waitFor(() => expect(save).toBeEnabled());

      await user.type(field, "stre");
      expect(screen.queryByText(LEFTOVER)).not.toBeInTheDocument();
      return { user, saved, container, field, save };
    };

    const openWithLeftover = async (initialMetric: MetricFormInitial | null = null) => {
      const form = await openWithText(initialMetric);
      await form.user.click(screen.getByLabelText(/description/i));
      return form;
    };

    // As a screen reader does, and a tap on some phones: the field is never left.
    it("does not save when the button is pressed without moving the focus", async () => {
      const { saved, field, save } = await openWithText();

      fireEvent.click(save);

      expect(await screen.findByText(LEFTOVER)).toBeInTheDocument();
      expect(field).toHaveFocus();
      expect(save).toBeDisabled();
      await settleAsyncUpdates();
      expect(saved).toHaveLength(0);
    });

    it("says so and does not save, until the text is cleared", async () => {
      const { user, saved, container, field, save } = await openWithLeftover();

      expect(await screen.findByText(LEFTOVER)).toBeInTheDocument();
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription(`${LEFTOVER} No category chosen`);
      expect(field).toHaveValue("stre");
      expect(save).toBeDisabled();
      expect(await axe(container)).toHaveNoViolations();

      await user.clear(field);
      expect(screen.queryByText(LEFTOVER)).not.toBeInTheDocument();
      await user.click(save);
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ categoryId: null });
    });

    it("saves the category that is chosen on coming back", async () => {
      const { user, saved, field, save } = await openWithLeftover();
      await screen.findByText(LEFTOVER);

      await user.click(field);
      const option = await screen.findByRole("option", { name: /strength/i });
      await waitFor(() => expect(option).toHaveAttribute("data-active-item"));
      await user.keyboard("{Enter}");

      expect(screen.queryByText(LEFTOVER)).not.toBeInTheDocument();
      await user.click(save);
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ categoryId: strength.id });
    });

    it("returns to the metric's own category when the text is cleared", async () => {
      const category = { ...strength, id: "44444444-4444-4444-8444-444444444444", name: "Health" };
      const { user, saved, field, save } = await openWithLeftover({ ...existingMetric, category });
      await screen.findByText(LEFTOVER);
      expect(save).toBeDisabled();
      expect(field).toHaveAccessibleDescription(`${LEFTOVER} Chosen category: Health`);

      await user.clear(field);
      await user.click(screen.getByLabelText(/description/i));
      expect(screen.getByText("Health")).toBeInTheDocument();
      expect(field).toHaveAccessibleDescription("Chosen category: Health");
      await user.click(save);
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ categoryId: category.id });
    });
  });

  it("updates an existing metric and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const updatePayloadSpy = jest.fn();

    server.use(
      mockCategoryTypeahead(),
      http.put(`${metricsEndpoint}/:id`, async ({ params, request }) => {
        const body = await request.json();
        updatePayloadSpy({
          id: params.id,
          body,
        });

        return HttpResponse.json({
          status: "success",
          message: "Metric updated",
          data: {
            id: metricId,
            name: "Q",
            description: "Old description",
            defaultUnit,
            isPublic: false,
            userId: "user-1",
            categoryId: null,
            originalMetricId: null,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          },
        });
      }),
    );

    renderWithProviders(<MetricForm initialMetric={existingMetric} onClose={onClose} />);
    await waitForCategoryTypeaheadIdle();

    const metricNameInput = screen.getByLabelText(/metric name/i);
    await user.clear(metricNameInput);
    await user.type(metricNameInput, "Q");
    await user.click(screen.getByRole("button", { name: /save metric/i }));

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith({
        id: metricId,
        body: expect.objectContaining({
          name: "Q",
          defaultUnit,
          categoryId: null,
        }),
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error message and stays open when update fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        mockCategoryTypeahead(),
        http.put(`${metricsEndpoint}/:id`, () =>
          HttpResponse.json(
            {
              status: "error",
              message: SERVER_ERROR_MESSAGE,
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(<MetricForm initialMetric={existingMetric} onClose={onClose} />);
      await waitForCategoryTypeaheadIdle();

      await user.click(screen.getByRole("button", { name: /save metric/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the server's message when saving a metric is refused", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        mockCategoryTypeahead(),
        http.put(`${metricsEndpoint}/:id`, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: NAME_TAKEN,
              data: null,
            },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(<MetricForm initialMetric={existingMetric} onClose={onClose} />);
      await waitForCategoryTypeaheadIdle();

      await user.click(screen.getByRole("button", { name: /save metric/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(NAME_TAKEN);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("deletes an existing metric and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const deletePayloadSpy = jest.fn();

    server.use(
      mockCategoryTypeahead(),
      http.delete(`${metricsEndpoint}/:id`, async ({ params }) => {
        deletePayloadSpy({
          id: params.id,
        });

        return HttpResponse.json({
          status: "success",
          message: "Metric deleted",
          data: {
            id: metricId,
            name: existingMetric.name,
            description: existingMetric.description,
            defaultUnit: existingMetric.defaultUnit,
            isPublic: existingMetric.isPublic,
            userId: "user-1",
            categoryId: null,
            originalMetricId: null,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          },
        });
      }),
    );

    renderWithProviders(<MetricForm initialMetric={existingMetric} onClose={onClose} />);
    await waitForCategoryTypeaheadIdle();

    await user.click(screen.getByRole("button", { name: /delete metric/i }));

    await waitFor(() => {
      expect(deletePayloadSpy).toHaveBeenCalledWith({
        id: metricId,
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The page behind the dialog may be the deleted metric's own, so a deletion is told apart (#391).
  it("reports a deletion to onDeleted when it is given, and not to onClose", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onDeleted = jest.fn();
    server.use(
      mockCategoryTypeahead(),
      http.delete(`${metricsEndpoint}/:id`, () =>
        HttpResponse.json({ status: "success", message: "Metric deleted", data: { id: metricId } }),
      ),
    );

    renderWithProviders(
      <MetricForm initialMetric={existingMetric} onClose={onClose} onDeleted={onDeleted} />,
    );
    await waitForCategoryTypeaheadIdle();
    await user.click(screen.getByRole("button", { name: /delete metric/i }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(metricId));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows an error message and stays open when create fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        mockCategoryTypeahead(),
        http.post(metricsEndpoint, () =>
          HttpResponse.json(
            {
              status: "error",
              message: SERVER_ERROR_MESSAGE,
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(<MetricForm initialMetric={null} onClose={onClose} />);
      await waitForCategoryTypeaheadIdle();

      await user.type(screen.getByLabelText(/metric name/i), "A");
      await user.type(screen.getByLabelText(/default unit/i), defaultUnit);
      await user.click(screen.getByRole("button", { name: /save metric/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the delete error when a refused delete follows a refused save", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onDeleted = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        mockCategoryTypeahead(),
        http.put(`${metricsEndpoint}/:id`, () =>
          HttpResponse.json({ status: "fail", message: NAME_TAKEN, data: null }, { status: 409 }),
        ),
        http.delete(`${metricsEndpoint}/:id`, () =>
          HttpResponse.json(
            { status: "fail", message: "This metric can no longer be deleted", data: null },
            { status: 403 },
          ),
        ),
      );

      renderWithProviders(
        <MetricForm initialMetric={existingMetric} onClose={onClose} onDeleted={onDeleted} />,
      );
      await waitForCategoryTypeaheadIdle();

      await user.click(screen.getByRole("button", { name: /save metric/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/already exists/i);

      await user.click(screen.getByRole("button", { name: /delete metric/i }));
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("This metric can no longer be deleted");
      });
      expect(screen.getByRole("alert")).not.toHaveTextContent(/already exists/i);
      expect(onClose).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows an error message and stays open when delete fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        mockCategoryTypeahead(),
        http.delete(`${metricsEndpoint}/:id`, () =>
          HttpResponse.json(
            {
              status: "error",
              message: SERVER_ERROR_MESSAGE,
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(<MetricForm initialMetric={existingMetric} onClose={onClose} />);
      await waitForCategoryTypeaheadIdle();

      await user.click(screen.getByRole("button", { name: /delete metric/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  /**
   * The outcome test above passes with any mock that answers. This one pins the
   * request, which is what the backend rejected: `GET /metrics` validates with a
   * `.strict()` cursor schema, so `name`, `page`, `sortBy` and `sortOrder` come
   * back as `Unrecognized key(s)` and the lookup 400s on every keystroke.
   */
  it("looks up duplicates on the cursor contract, not the removed offset one", async () => {
    const user = userEvent.setup();
    const queries: URLSearchParams[] = [];

    server.use(
      mockCategoryTypeahead(),
      mockDuplicateMetricLookup((params) => queries.push(params)),
    );

    renderWithProviders(<MetricForm initialMetric={null} onClose={jest.fn()} />);
    await waitForCategoryTypeaheadIdle();

    await user.type(screen.getByLabelText(/metric name/i), duplicateMetricName);
    await waitFor(() => expect(queries.length).toBeGreaterThan(0));

    const lookup = queries[queries.length - 1];

    // The name goes through the filter the server understands.
    expect(lookup.get("filter[name]")).toBe(duplicateMetricName);

    // None of the keys the strict schema refuses.
    for (const rejected of ["name", "page", "sortBy", "sortOrder"]) {
      expect(lookup.get(rejected)).toBeNull();
    }

    // More than one candidate, because `filter[name]` is a LIKE: asking for a
    // single row could return "Sleep Quality" while an exact "Sleep" exists.
    expect(Number(lookup.get("limit"))).toBeGreaterThan(1);
  });

  it("shows duplicate-name validation and prevents submit", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const createPayloadSpy = jest.fn();

    server.use(
      mockCategoryTypeahead(),
      mockDuplicateMetricLookup(),
      http.post(metricsEndpoint, async ({ request }) => {
        const body = await request.json();
        createPayloadSpy(body);
        return HttpResponse.json({
          status: "success",
          message: "Metric created",
          data: {
            id: "metric-new",
            name: duplicateMetricName,
            description: "",
            defaultUnit,
            isPublic: false,
            userId: "user-1",
            categoryId: null,
            originalMetricId: null,
            createdAt: fixedDate,
            updatedAt: fixedDate,
          },
        });
      }),
    );

    renderWithProviders(<MetricForm initialMetric={null} onClose={onClose} />);
    await waitForCategoryTypeaheadIdle();

    await user.type(screen.getByLabelText(/metric name/i), duplicateMetricName);
    await user.type(screen.getByLabelText(/default unit/i), defaultUnit);

    await waitFor(() => {
      expect(screen.getByText("Metric name already exists")).toBeInTheDocument();
    });

    const saveButton = screen.getByRole("button", { name: /save metric/i });
    expect(saveButton).toBeDisabled();
    await user.click(saveButton);

    expect(createPayloadSpy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ["name", /metric name/i, METRIC_NAME_MAX_LENGTH, ZodMessages.metric.nameMax],
    ["unit", /default unit/i, METRIC_UNIT_MAX_LENGTH, ZodMessages.metric.unitMax],
  ])(
    "shows the limit and sends nothing when the %s is one character too long",
    async (_field, label, max, message) => {
      const user = userEvent.setup();
      const createSpy = jest.fn();
      const lookupSpy = jest.fn();

      server.use(
        mockCategoryTypeahead(),
        mockDuplicateMetricLookup(lookupSpy),
        http.post(metricsEndpoint, () => {
          createSpy();
          return HttpResponse.json({}, { status: 500 });
        }),
      );

      renderWithProviders(<MetricForm initialMetric={null} onClose={jest.fn()} />);
      await waitForCategoryTypeaheadIdle();

      await user.type(screen.getByLabelText(/metric name/i), "Weight");
      await user.type(screen.getByLabelText(/default unit/i), defaultUnit);
      const input = screen.getByLabelText(label);
      await user.clear(input);
      await user.click(input);
      await user.paste("a".repeat(max + 1));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(input).toHaveAccessibleDescription(message);

      const saveButton = screen.getByRole("button", { name: /save metric/i });
      expect(saveButton).toBeDisabled();
      await user.click(saveButton);
      expect(createSpy).not.toHaveBeenCalled();

      // Let the debounced duplicate lookup land inside the test, where its handler is declared.
      await waitFor(() => {
        expect(lookupSpy).toHaveBeenCalled();
      });
    },
  );

  it("caps the description at the backend's 512 characters", async () => {
    server.use(mockCategoryTypeahead());
    renderWithProviders(<MetricForm initialMetric={null} onClose={jest.fn()} />);
    await waitForCategoryTypeaheadIdle();

    expect(screen.getByLabelText(/description/i)).toHaveAttribute(
      "maxlength",
      String(METRIC_DESCRIPTION_MAX_LENGTH),
    );
    expect(screen.getByText(`0/${METRIC_DESCRIPTION_MAX_LENGTH}`)).toBeInTheDocument();
  });

  it("has no critical accessibility violations on initial render", async () => {
    server.use(mockCategoryTypeahead());
    const { container } = renderWithProviders(
      <MetricForm initialMetric={null} onClose={jest.fn()} />,
    );
    await waitForCategoryTypeaheadIdle();
    await settleAsyncUpdates();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("resets displayed defaults when initialMetric prop changes", async () => {
    server.use(mockCategoryTypeahead());
    const onClose = jest.fn();
    const { rerender } = renderWithProviders(
      <MetricForm initialMetric={existingMetric} onClose={onClose} />,
    );
    await waitForCategoryTypeaheadIdle();

    const nextMetric: MetricFormInitial = {
      id: "metric-2",
      name: "Z",
      defaultUnit: "minutes",
      description: "Updated description",
      isPublic: false,
      originalMetricId: null,
    };

    rerender(<MetricForm initialMetric={nextMetric} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByLabelText(/metric name/i)).toHaveValue("Z");
      expect(screen.getByLabelText(/default unit/i)).toHaveValue("minutes");
      expect(screen.getByLabelText(/description/i)).toHaveValue("Updated description");
    });
  });
});
