import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricLogForm from "@/features/metric-logs/components/LogForm";
import type { MetricLogVM } from "@/features/metric-logs/view-models";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const metricId = "11111111-1111-4111-8111-111111111111";
const loggedAtIso = "2026-02-18T08:00:00.000Z";
const METRIC_LOGS_API = "/api/proxy/metric-logs";
const LOG_UPDATED = "Log updated";
const LOG_CREATED = "Log created";
const DELETE_REFUSED = "This log can no longer be deleted";

const existingLog: MetricLogVM = {
  id: "log-1",
  metricId,
  logValue: 120,
  loggedAt: loggedAtIso,
  type: "manual",
  createdAt: loggedAtIso,
  updatedAt: loggedAtIso,
};

async function settleAsyncUpdates() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("MetricLogForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(<MetricLogForm metricId={metricId} onClose={jest.fn()} />);
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  afterEach(async () => {
    await settleAsyncUpdates();
  });

  it("creates a metric log and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const createPayloadSpy = jest.fn();

    server.use(
      http.post(METRIC_LOGS_API, async ({ request }) => {
        const body = await request.json();
        createPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: LOG_CREATED,
          data: {
            ...existingLog,
            id: "log-new",
            logValue: Number((body as { logValue?: number }).logValue ?? 0),
            loggedAt: String((body as { loggedAt?: string }).loggedAt ?? existingLog.loggedAt),
          },
        });
      }),
    );

    renderWithProviders(<MetricLogForm metricId={metricId} onClose={onClose} />);

    const logValueInput = screen.getByLabelText(/log value/i);
    await user.clear(logValueInput);
    await user.type(logValueInput, "150");
    await user.click(screen.getByRole("button", { name: /^add$/i }));

    await waitFor(() => {
      expect(createPayloadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          metricId,
          logValue: 150,
          type: "manual",
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The backend keeps one log per exact timestamp. A time rounded to the minute made a second
  // value in the same minute a duplicate (audit 2026-10-10, N15).
  it("sends the time the form was opened, to the millisecond, when the time is left alone", async () => {
    // Only the clock is faked, and it stands still: timers stay real for user-event and MSW.
    const openedAt = "2026-03-05T10:15:37.250Z";
    jest.useFakeTimers({
      now: new Date(openedAt),
      doNotFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "nextTick",
        "queueMicrotask",
        "performance",
        "hrtime",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
      ],
    });

    try {
      const user = userEvent.setup();
      const createPayloadSpy = jest.fn();

      server.use(
        http.post(METRIC_LOGS_API, async ({ request }) => {
          const body = (await request.json()) as { loggedAt?: string };
          createPayloadSpy(body.loggedAt);

          return HttpResponse.json({
            status: "success",
            message: LOG_CREATED,
            data: { ...existingLog, id: "log-new", loggedAt: String(body.loggedAt) },
          });
        }),
      );

      renderWithProviders(<MetricLogForm metricId={metricId} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText(/log value/i), "5");
      await user.click(screen.getByRole("button", { name: /^add$/i }));

      await waitFor(() => {
        expect(createPayloadSpy).toHaveBeenCalledWith(openedAt);
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("leaves a log's time as it was when only its value is edited", async () => {
    const user = userEvent.setup();
    const updatePayloadSpy = jest.fn();
    const exactLoggedAt = "2026-02-18T08:00:37.250Z";
    const logWithSeconds: MetricLogVM = { ...existingLog, loggedAt: exactLoggedAt };

    server.use(
      http.put(`${METRIC_LOGS_API}/:id`, async ({ request }) => {
        const body = (await request.json()) as { loggedAt?: string };
        updatePayloadSpy(body.loggedAt);

        return HttpResponse.json({
          status: "success",
          message: LOG_UPDATED,
          data: { ...logWithSeconds, logValue: 200 },
        });
      }),
    );

    renderWithProviders(
      <MetricLogForm metricId={metricId} initialLog={logWithSeconds} onClose={jest.fn()} />,
    );

    const logValueInput = screen.getByLabelText(/log value/i);
    await user.clear(logValueInput);
    await user.type(logValueInput, "200");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith(exactLoggedAt);
    });
  });

  it("keeps a log's seconds when its time is changed through the picker", async () => {
    const user = userEvent.setup();
    const updatePayloadSpy = jest.fn();
    const logWithSeconds: MetricLogVM = { ...existingLog, loggedAt: "2026-02-18T08:00:37.250Z" };

    server.use(
      http.put(`${METRIC_LOGS_API}/:id`, async ({ request }) => {
        const body = (await request.json()) as { loggedAt?: string };
        updatePayloadSpy(body.loggedAt);

        return HttpResponse.json({
          status: "success",
          message: LOG_UPDATED,
          data: { ...logWithSeconds, loggedAt: String(body.loggedAt) },
        });
      }),
    );

    renderWithProviders(
      <MetricLogForm metricId={metricId} initialLog={logWithSeconds} onClose={jest.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: /log date and time/i }));
    await user.selectOptions(screen.getByRole("combobox", { name: /select minute/i }), "15");
    await user.click(screen.getByRole("button", { name: /^done$/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith("2026-02-18T08:15:37.250Z");
    });
  });

  it("sends the opened time's seconds when a new log's time is picked by hand", async () => {
    // Only the clock is faked, and it stands still: timers stay real for user-event and MSW.
    jest.useFakeTimers({
      now: new Date("2026-03-05T10:15:37.250Z"),
      doNotFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "nextTick",
        "queueMicrotask",
        "performance",
        "hrtime",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
      ],
    });

    try {
      const user = userEvent.setup();
      const createPayloadSpy = jest.fn();

      server.use(
        http.post(METRIC_LOGS_API, async ({ request }) => {
          const body = (await request.json()) as { loggedAt?: string };
          createPayloadSpy(body.loggedAt);

          return HttpResponse.json({
            status: "success",
            message: LOG_CREATED,
            data: { ...existingLog, id: "log-new", loggedAt: String(body.loggedAt) },
          });
        }),
      );

      renderWithProviders(<MetricLogForm metricId={metricId} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText(/log value/i), "5");
      await user.click(screen.getByRole("button", { name: /log date and time/i }));
      await user.selectOptions(screen.getByRole("combobox", { name: /select minute/i }), "30");
      await user.click(screen.getByRole("button", { name: /^done$/i }));
      await user.click(screen.getByRole("button", { name: /^add$/i }));

      await waitFor(() => {
        expect(createPayloadSpy).toHaveBeenCalledWith("2026-03-05T10:30:37.250Z");
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("updates an existing metric log and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const updatePayloadSpy = jest.fn();

    server.use(
      http.put(`${METRIC_LOGS_API}/:id`, async ({ params, request }) => {
        const body = await request.json();
        updatePayloadSpy({
          id: params.id,
          body,
        });

        return HttpResponse.json({
          status: "success",
          message: LOG_UPDATED,
          data: {
            ...existingLog,
            logValue: Number((body as { logValue?: number }).logValue ?? existingLog.logValue),
          },
        });
      }),
    );

    renderWithProviders(
      <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
    );

    const logValueInput = screen.getByLabelText(/log value/i);
    await user.clear(logValueInput);
    await user.type(logValueInput, "200");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith({
        id: existingLog.id,
        body: expect.objectContaining({
          metricId,
          logValue: 200,
          type: "manual",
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
        http.put(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json(
            {
              status: "error",
              message: "Internal server error",
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(
        <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
      );

      await user.click(screen.getByRole("button", { name: /^save$/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("deletes an existing metric log and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const deletePayloadSpy = jest.fn();

    server.use(
      http.delete(`${METRIC_LOGS_API}/:id`, async ({ params, request }) => {
        const requestUrl = new URL(request.url);
        deletePayloadSpy({
          id: params.id,
          metricIdFromQuery: requestUrl.searchParams.get("metricId"),
        });

        return HttpResponse.json({
          status: "success",
          message: "Log deleted",
          data: existingLog,
        });
      }),
    );

    renderWithProviders(
      <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
    );

    await user.click(screen.getByRole("button", { name: /^delete log$/i }));

    await waitFor(() => {
      expect(deletePayloadSpy).toHaveBeenCalledWith({
        id: existingLog.id,
        metricIdFromQuery: null,
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error message and stays open when create fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(METRIC_LOGS_API, () =>
          HttpResponse.json(
            {
              status: "error",
              message: "Internal server error",
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(<MetricLogForm metricId={metricId} onClose={onClose} />);

      const logValueInput = screen.getByLabelText(/log value/i);
      await user.clear(logValueInput);
      await user.type(logValueInput, "90");
      await user.click(screen.getByRole("button", { name: /^add$/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the server's message when creating a log is refused", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(METRIC_LOGS_API, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: "A log entry already exists for this timestamp for this metric",
              data: null,
            },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(<MetricLogForm metricId={metricId} onClose={onClose} />);

      const logValueInput = screen.getByLabelText(/log value/i);
      await user.clear(logValueInput);
      await user.type(logValueInput, "90");
      await user.click(screen.getByRole("button", { name: /^add$/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "A log entry already exists for this timestamp for this metric",
      );
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("has no critical accessibility violations on initial render", async () => {
    const { container } = renderWithProviders(
      <MetricLogForm metricId={metricId} onClose={jest.fn()} />,
    );
    await settleAsyncUpdates();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("shows metric-id guard message and does not render form controls when metricId is empty", () => {
    renderWithProviders(<MetricLogForm metricId="" onClose={jest.fn()} />);

    expect(screen.getByText(/metric id is required to add a log/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^add$/i })).not.toBeInTheDocument();
  });

  it("stays open when delete fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.delete(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json(
            {
              status: "error",
              message: "Delete failed",
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(
        <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
      );

      await user.click(screen.getByRole("button", { name: /^delete log$/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /something went wrong on our side/i,
      );
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the delete error when a refused delete follows a refused save", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.put(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: "A log entry already exists for this timestamp",
              data: null,
            },
            { status: 409 },
          ),
        ),
        http.delete(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json(
            { status: "fail", message: DELETE_REFUSED, data: null },
            { status: 403 },
          ),
        ),
      );

      renderWithProviders(
        <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
      );

      await user.click(screen.getByRole("button", { name: /^save$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/already exists/i);

      await user.click(screen.getByRole("button", { name: /^delete log$/i }));
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(DELETE_REFUSED);
      });
      expect(screen.getByRole("alert")).not.toHaveTextContent(/already exists/i);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("clears an earlier error when a later action succeeds", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.delete(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json(
            { status: "fail", message: DELETE_REFUSED, data: null },
            { status: 403 },
          ),
        ),
        http.put(`${METRIC_LOGS_API}/:id`, () =>
          HttpResponse.json({ status: "success", message: LOG_UPDATED, data: existingLog }),
        ),
      );

      renderWithProviders(
        <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
      );

      await user.click(screen.getByRole("button", { name: /^delete log$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(DELETE_REFUSED);

      await user.click(screen.getByRole("button", { name: /^save$/i }));
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("resets displayed defaults when initialLog prop changes", async () => {
    const onClose = jest.fn();
    const { rerender } = renderWithProviders(
      <MetricLogForm metricId={metricId} initialLog={existingLog} onClose={onClose} />,
    );

    const nextLog: MetricLogVM = {
      ...existingLog,
      id: "log-2",
      logValue: 315,
      loggedAt: "2026-02-19T11:00:00.000Z",
      updatedAt: "2026-02-19T11:00:00.000Z",
    };

    rerender(<MetricLogForm metricId={metricId} initialLog={nextLog} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByLabelText(/log value/i)).toHaveValue(315);
    });
  });
});
