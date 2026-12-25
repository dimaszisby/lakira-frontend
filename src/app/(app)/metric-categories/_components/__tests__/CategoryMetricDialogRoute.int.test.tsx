import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import CategoryMetricDialogRoute from "@/app/(app)/metric-categories/_components/CategoryMetricDialogRoute";
import { MetricCategoryDetailProvider } from "@/app/(app)/metric-categories/[categoryId]/_components/MetricCategoryDetailContext";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockBack = jest.fn();
const mockRefresh = jest.fn();

jest.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ getAll: () => [] }),
  headers: () => Promise.resolve(new Headers()),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockBack, refresh: mockRefresh }),
  notFound: () => {
    throw new Error("not found");
  },
}));

const CATEGORY = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Health",
  color: "#E897A3",
  icon: "🔥",
};
const METRIC = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "S",
  defaultUnit: "h",
  description: null,
  isPublic: false,
  createdAt: "2026-02-18T08:00:00.000Z",
  updatedAt: "2026-02-18T08:00:00.000Z",
};
const METRIC_URL = "/api/proxy/metrics/:id";

const nameField = () => screen.getByLabelText("Metric Name");

/** The dialog the route shows, inside the category's layout, and the metrics it saves. */
const openDialog = async (metricId: string) => {
  const saved: unknown[] = [];
  const save = async ({ request }: { request: Request }) => {
    saved.push(await request.json());
    return HttpResponse.json({ status: "success", message: "ok", data: METRIC });
  };
  server.use(
    http.get("/api/proxy/metric-categories", () =>
      HttpResponse.json({
        status: "success",
        message: "ok",
        data: { items: [], sort: "-metricCount", limit: 15 },
      }),
    ),
    // As the backend: a relation that was not asked for is null, whether the metric has one or not.
    http.get(METRIC_URL, ({ request }) => {
      const included = new URL(request.url).searchParams.get("include")?.split(",") ?? [];
      const category = included.includes("category") ? CATEGORY : null;
      return HttpResponse.json({ status: "success", message: "ok", data: { ...METRIC, category } });
    }),
    http.put(METRIC_URL, save),
    http.post("/api/proxy/metrics", save),
  );

  const dialog = await CategoryMetricDialogRoute({ metricId, titleAs: "h2" });
  renderWithProviders(
    <MetricCategoryDetailProvider value={CATEGORY}>{dialog}</MetricCategoryDetailProvider>,
  );
  await waitFor(() => expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-busy"));
  return saved;
};

describe("CategoryMetricDialogRoute integration", () => {
  beforeEach(() => jest.clearAllMocks());

  it("adds a metric to the category whose page it is", async () => {
    const user = userEvent.setup();
    const saved = await openDialog("new");

    expect(screen.getByRole("heading", { level: 2, name: "Add Metric" })).toBeInTheDocument();
    expect(screen.getByText(CATEGORY.name)).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();

    await user.type(nameField(), "W");
    await user.type(screen.getByLabelText("Default Unit"), "kg");
    await user.click(screen.getByRole("button", { name: "Save Metric" }));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(saved).toEqual([expect.objectContaining({ name: "W", categoryId: CATEGORY.id })]);
  });

  it("keeps a metric in its category when something else is edited", async () => {
    const user = userEvent.setup();
    const saved = await openDialog(METRIC.id);

    expect(screen.getByRole("heading", { level: 2, name: "Edit Metric" })).toBeInTheDocument();
    expect(screen.getByText(CATEGORY.name)).toBeInTheDocument();

    await user.clear(nameField());
    await user.type(nameField(), "R");
    await user.click(screen.getByRole("button", { name: "Save Metric" }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ name: "R", categoryId: CATEGORY.id });
  });

  it("is not found when the metric cannot be loaded", async () => {
    server.use(http.get(METRIC_URL, () => HttpResponse.json({ status: "error" }, { status: 404 })));

    await expect(CategoryMetricDialogRoute({ metricId: METRIC.id, titleAs: "h2" })).rejects.toThrow(
      "not found",
    );
  });
});
