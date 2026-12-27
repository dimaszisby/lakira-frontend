import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";

import MetricCategoryFormDialog from "@/app/(app)/metric-categories/_components/MetricCategoryFormDialog";
import MetricLogFormDialog from "@/features/metric-logs/components/MetricLogFormDialog";
import MetricSettingsFormDialog from "@/features/metric-settings/components/MetricSettingsFormDialog";
import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), refresh: jest.fn() };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * Every form of a dialog waits for its answer and then leaves the dialog. When the user had left it
 * already, the app went back once more, to the page before the list (#413, ADR-0086).
 * `cypress/e2e/stack/leave-while-saving.cy.ts` checks the same with the real router.
 */

const METRIC_ID = "11111111-1111-4111-8111-111111111111";
const TIMESTAMP = "2026-02-18T08:00:00.000Z";
const TIMES = { createdAt: TIMESTAMP, updatedAt: TIMESTAMP };
/** The page behind the dialog. It is not the page of what a dialog here deletes. */
const PAGE = "/dashboard";

const METRIC = {
  id: METRIC_ID,
  name: "Pulse",
  defaultUnit: "bpm",
  description: "",
  isPublic: false,
  originalMetricId: null,
};
const CATEGORY = { id: "category-1", name: "Health", color: "#E897A3", icon: "x", metricCount: 0 };
const LOG = {
  id: "log-1",
  metricId: METRIC_ID,
  logValue: 6,
  loggedAt: TIMESTAMP,
  type: "manual" as const,
};

type DialogCase = { dialog: string; address: string; element: ReactElement };

const METRIC_CASE: DialogCase = {
  dialog: "metric",
  address: `/metrics/${METRIC_ID}/edit`,
  element: <MetricFormDialog initialMetric={METRIC} />,
};
const CATEGORY_CASE: DialogCase = {
  dialog: "category",
  address: "/metric-categories/category-1/edit",
  element: <MetricCategoryFormDialog initialCategory={{ ...CATEGORY, ...TIMES }} />,
};
const LOG_CASE: DialogCase = {
  dialog: "log",
  address: `/metrics/${METRIC_ID}/logs/log-1`,
  element: (
    <MetricLogFormDialog metricId={METRIC_ID} unit="bpm" initialLog={{ ...LOG, ...TIMES }} />
  ),
};
const SETTINGS_CASE: DialogCase = {
  dialog: "settings",
  address: `/metrics/${METRIC_ID}/settings/edit`,
  element: <MetricSettingsFormDialog metricId={METRIC_ID} initialSettings={null} />,
};

const SAVE = /^save/i;
const DELETE = /^delete/i;
const WAYS = [
  ...[METRIC_CASE, CATEGORY_CASE, LOG_CASE].flatMap((dialogCase) => [
    { ...dialogCase, action: "saves", button: SAVE },
    { ...dialogCase, action: "deletes", button: DELETE },
  ]),
  // A metric without settings gets its first ones from this form.
  { ...SETTINGS_CASE, action: "saves", button: "Add" },
];

/** Does every change, but answers only when `answer` is called. */
const answerWhenAsked = () => {
  const sent = jest.fn();
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const change = async () => {
    sent();
    await asked;
    return HttpResponse.json({ status: "success", message: "ok", data: { id: "changed" } });
  };
  const none = () =>
    HttpResponse.json({ status: "success", message: "ok", data: { items: [], limit: 15 } });

  server.use(
    http.post("*/api/*", change),
    http.put("*/api/*", change),
    http.patch("*/api/*", change),
    http.delete("*/api/*", change),
    http.get("/api/proxy/metrics", none),
    http.get("/api/proxy/metric-categories", none),
  );
  return { sent, answer: () => act(async () => answer()) };
};

describe.each(WAYS)(
  "A $dialog dialog that is left while it $action",
  ({ address, element, button }) => {
    beforeEach(() => {
      jest.clearAllMocks();
      window.history.replaceState({}, "", address);
    });

    afterEach(() => window.history.replaceState({}, "", "/"));

    const start = async () => {
      const user = userEvent.setup();
      const { sent, answer } = answerWhenAsked();
      const { unmount } = renderWithProviders(element);
      const control = screen.getByRole("button", { name: button });
      await waitFor(() => expect(control).toBeEnabled());
      await user.click(control);
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));

      /** What the browser and the router do when they go back: another address, and no dialog. */
      const arrive = () => {
        window.history.replaceState({}, "", PAGE);
        unmount();
      };
      /** The answer comes, and the page the user is on is asked for again. */
      const expectNoMove = async (backs: number) => {
        mockRouter.refresh.mockClear();
        await answer();
        await waitFor(() => expect(mockRouter.refresh).toHaveBeenCalledTimes(1));
        expect(mockRouter.back).toHaveBeenCalledTimes(backs);
        expect(mockRouter.replace).not.toHaveBeenCalled();
      };
      return { user, arrive, expectNoMove };
    };

    it("leaves the user where Back led", async () => {
      const { arrive, expectNoMove } = await start();
      arrive();
      await expectNoMove(0);
    });

    it("leaves the user where closing it led", async () => {
      const { user, arrive, expectNoMove } = await start();
      expect(await axe(document.body)).toHaveNoViolations();

      await user.click(screen.getByRole("button", { name: "Close modal" }));
      await waitFor(() => expect(mockRouter.refresh).toHaveBeenCalledTimes(1));
      arrive();
      await expectNoMove(1);
    });
  },
);
