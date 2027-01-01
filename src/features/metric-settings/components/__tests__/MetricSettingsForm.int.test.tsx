import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricSettingsForm from "@/features/metric-settings/components/MetricSettingsForm";
import type { MetricSettingsExtendedVM } from "@/features/metric-settings/view-models";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const metricId = "11111111-1111-4111-8111-111111111111";
const settingsId = "22222222-2222-4222-8222-222222222222";
const fixedTimestamp = "2026-02-18T08:00:00.000Z";
const METRIC_SETTINGS_API = "/api/proxy/metric-settings";
const METRIC_SETTINGS_UPDATE_API = `${METRIC_SETTINGS_API}/:id`;
const INTERNAL_SERVER_ERROR = "Internal server error";
const METRIC_SETTINGS_CREATED_MESSAGE = "Metric settings created";

const existingSettings: MetricSettingsExtendedVM = {
  id: settingsId,
  metricId,
  isActive: true,
  goalEnabled: false,
  goalType: null,
  goalValue: null,
  timeFrameEnabled: false,
  startDate: null,
  deadlineDate: null,
  alertEnabled: false,
  alertThresholds: 0,
  isAchieved: false,
  displayOptions: {
    showOnDashboard: false,
    priority: null,
    chartType: null,
    color: null,
  },
  createdAt: fixedTimestamp,
  updatedAt: fixedTimestamp,
};

async function settleAsyncUpdates() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function submitMetricSettingsForm(
  user: ReturnType<typeof userEvent.setup>,
  buttonName: RegExp,
) {
  const submitButton = screen.getByRole("button", { name: buttonName });

  if (submitButton.matches(":disabled")) {
    const switches = screen.getAllByRole("switch");
    if (switches[1]) {
      await user.click(switches[1]);
    }
  }

  await waitFor(() => {
    expect(submitButton).toBeEnabled();
  });
  await user.click(submitButton);
}

describe("MetricSettingsForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(
      <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={jest.fn()} />,
    );
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  afterEach(async () => {
    await settleAsyncUpdates();
  });

  it("creates settings and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const createPayloadSpy = jest.fn();

    server.use(
      http.post(METRIC_SETTINGS_API, async ({ request }) => {
        const body = await request.json();
        createPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: METRIC_SETTINGS_CREATED_MESSAGE,
          data: {
            ...existingSettings,
            id: "33333333-3333-4333-8333-333333333333",
          },
        });
      }),
    );

    renderWithProviders(
      <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={onClose} />,
    );

    await submitMetricSettingsForm(user, /^add$/i);

    await waitFor(() => {
      expect(createPayloadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          metricId,
          goalEnabled: false,
          timeFrameEnabled: false,
          alertEnabled: false,
          displayOptions: expect.objectContaining({
            showOnDashboard: expect.any(Boolean),
          }),
        }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("updates settings and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const updatePayloadSpy = jest.fn();

    server.use(
      http.put(METRIC_SETTINGS_UPDATE_API, async ({ params, request }) => {
        const body = await request.json();
        const requestUrl = new URL(request.url);
        updatePayloadSpy({
          id: params.id,
          metricIdFromQuery: requestUrl.searchParams.get("metricId"),
          body,
        });

        return HttpResponse.json({
          status: "success",
          message: "Metric settings updated",
          data: {
            ...existingSettings,
            updatedAt: "2026-02-19T08:00:00.000Z",
          },
        });
      }),
    );

    renderWithProviders(
      <MetricSettingsForm
        metricId={metricId}
        initialSettings={existingSettings}
        onClose={onClose}
      />,
    );

    await submitMetricSettingsForm(user, /^save$/i);

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith({
        id: settingsId,
        metricIdFromQuery: metricId,
        body: expect.objectContaining({
          metricId,
          goalEnabled: false,
          displayOptions: expect.objectContaining({
            showOnDashboard: expect.any(Boolean),
          }),
        }),
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows error message and stays open when create fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(METRIC_SETTINGS_API, () =>
          HttpResponse.json(
            {
              status: "error",
              message: INTERNAL_SERVER_ERROR,
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(
        <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={onClose} />,
      );

      await submitMetricSettingsForm(user, /^add$/i);

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the server's message when creating settings is refused", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(METRIC_SETTINGS_API, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: "Settings already exist for this metric",
              data: null,
            },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(
        <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={onClose} />,
      );

      await submitMetricSettingsForm(user, /^add$/i);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Settings already exist for this metric",
      );
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows error message and stays open when update fails", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.put(METRIC_SETTINGS_UPDATE_API, () =>
          HttpResponse.json(
            {
              status: "error",
              message: INTERNAL_SERVER_ERROR,
              data: null,
            },
            { status: 500 },
          ),
        ),
      );

      renderWithProviders(
        <MetricSettingsForm
          metricId={metricId}
          initialSettings={existingSettings}
          onClose={onClose}
        />,
      );

      await submitMetricSettingsForm(user, /^save$/i);

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // Strict Mode, as in `next dev`, mounts a new field twice, and the form library drops the field's
  // value in between. The form showed "Incremental" then, and did not send it (#447).
  describe.each([{ reactStrictMode: false }, { reactStrictMode: true }])(
    "the goal type, with Strict Mode $reactStrictMode",
    ({ reactStrictMode }) => {
      it("defaults goal type to incremental when goal is enabled and submitted", async () => {
        const user = userEvent.setup();
        const onClose = jest.fn();
        const createPayloadSpy = jest.fn();

        server.use(
          http.post(METRIC_SETTINGS_API, async ({ request }) => {
            const body = await request.json();
            createPayloadSpy(body);

            return HttpResponse.json({
              status: "success",
              message: METRIC_SETTINGS_CREATED_MESSAGE,
              data: {
                ...existingSettings,
                id: "33333333-3333-4333-8333-333333333334",
                goalEnabled: true,
                goalType: "incremental",
                goalValue: 42,
              },
            });
          }),
        );

        renderWithProviders(
          <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={onClose} />,
          { reactStrictMode },
        );

        const switches = screen.getAllByRole("switch");
        await user.click(switches[0]!);

        await user.type(screen.getByLabelText(/goal value/i), "42");
        expect(screen.getByRole("radio", { name: "Incremental" })).toBeChecked();
        const submitButton = screen.getByRole("button", { name: /^add$/i });

        await waitFor(() => {
          expect(submitButton).toBeEnabled();
        });
        await user.click(submitButton);

        await waitFor(() => {
          expect(createPayloadSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              metricId,
              goalEnabled: true,
              goalType: "incremental",
              goalValue: 42,
            }),
          );
        });
        expect(onClose).toHaveBeenCalledTimes(1);
      });

      it("preserves selected goal type when goal is toggled off and on again", async () => {
        const user = userEvent.setup();
        const onClose = jest.fn();
        const createPayloadSpy = jest.fn();

        server.use(
          http.post(METRIC_SETTINGS_API, async ({ request }) => {
            const body = await request.json();
            createPayloadSpy(body);

            return HttpResponse.json({
              status: "success",
              message: METRIC_SETTINGS_CREATED_MESSAGE,
              data: {
                ...existingSettings,
                id: "33333333-3333-4333-8333-333333333336",
                goalEnabled: true,
                goalType: "cumulative",
                goalValue: 42,
              },
            });
          }),
        );

        renderWithProviders(
          <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={onClose} />,
          { reactStrictMode },
        );

        const switches = screen.getAllByRole("switch");
        await user.click(switches[0]!);
        await user.click(screen.getByRole("radio", { name: /cumulative/i }));

        await user.type(screen.getByLabelText(/goal value/i), "42");
        await user.click(switches[0]!);
        await user.click(switches[0]!);
        await user.type(screen.getByLabelText(/goal value/i), "42");

        expect(screen.getByRole("radio", { name: "Cumulative" })).toBeChecked();
        const submitButton = screen.getByRole("button", { name: /^add$/i });
        await waitFor(() => {
          expect(submitButton).toBeEnabled();
        });
        await user.click(submitButton);

        await waitFor(() => {
          expect(createPayloadSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              goalEnabled: true,
              goalType: "cumulative",
              goalValue: 42,
            }),
          );
        });
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    },
  );

  it("does not save a goal without a value", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={jest.fn()} />,
    );

    await user.click(screen.getByRole("switch", { name: "Goal Enabled" }));
    const goalValue = screen.getByLabelText("Goal Value");
    await settleAsyncUpdates();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();

    await user.type(goalValue, "42");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add" })).toBeEnabled());

    await user.clear(goalValue);
    await waitFor(() => expect(screen.getByRole("button", { name: "Add" })).toBeDisabled());
  });

  it("shows no shortcut in the chart type, because there is none", () => {
    renderWithProviders(
      <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={jest.fn()} />,
    );

    expect(screen.getByRole("combobox", { name: "Chart type" })).toHaveTextContent(
      /^Select Chart Type$/,
    );
  });

  it("shows the saved priority as selected when the form opens", async () => {
    // Guards Modal's createPortal. With Ariakit's own portal the form remounts and
    // loses Priority, but only under Strict Mode (as in `next dev`): without it
    // this case passes against the broken Modal. Measured 2026-09-30.
    renderWithProviders(
      <MetricSettingsForm
        metricId={metricId}
        initialSettings={{
          ...existingSettings,
          displayOptions: {
            ...existingSettings.displayOptions,
            showOnDashboard: true,
            priority: 1,
          },
        }}
        onClose={jest.fn()}
      />,
      { reactStrictMode: true },
    );
    await settleAsyncUpdates();

    expect(await screen.findByRole("radio", { name: "1" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "2" })).not.toBeChecked();
  });

  it("resets displayed defaults when initialSettings prop changes", async () => {
    const onClose = jest.fn();
    const { rerender } = renderWithProviders(
      <MetricSettingsForm
        metricId={metricId}
        initialSettings={existingSettings}
        onClose={onClose}
      />,
    );

    const nextSettings: MetricSettingsExtendedVM = {
      ...existingSettings,
      id: "33333333-3333-4333-8333-333333333335",
      goalEnabled: true,
      goalType: "cumulative",
      goalValue: 99,
      alertEnabled: true,
      alertThresholds: 75,
      updatedAt: "2026-02-19T08:00:00.000Z",
    };

    rerender(
      <MetricSettingsForm metricId={metricId} initialSettings={nextSettings} onClose={onClose} />,
    );

    expect(await screen.findByDisplayValue("99")).toBeInTheDocument();
    expect(await screen.findByText("75%")).toBeInTheDocument();
  });

  it("has no critical accessibility violations on initial render", async () => {
    const { container } = renderWithProviders(
      <MetricSettingsForm metricId={metricId} initialSettings={null} onClose={jest.fn()} />,
    );
    await settleAsyncUpdates();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("shows metric-id guard message and does not render submit controls when metricId is empty", () => {
    renderWithProviders(
      <MetricSettingsForm metricId="" initialSettings={null} onClose={jest.fn()} />,
    );

    expect(
      screen.getByText(/metric id is required to manage metric settings/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^add$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
  });
});
