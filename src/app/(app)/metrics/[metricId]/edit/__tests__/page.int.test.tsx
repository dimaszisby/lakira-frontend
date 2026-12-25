import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricEditPage from "@/app/(app)/metrics/[metricId]/edit/page";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockBack = jest.fn();

jest.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ getAll: () => [] }),
  headers: () => Promise.resolve(new Headers()),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockBack, refresh: jest.fn() }),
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
const PARAMS = { params: Promise.resolve({ metricId: METRIC.id }) };

/** The edit page of a metric that is in a category, and the changes it saves. */
const openPage = async () => {
  const saved: unknown[] = [];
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
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: { ...METRIC, categoryId: CATEGORY.id, category },
      });
    }),
    http.put(METRIC_URL, async ({ request }) => {
      saved.push(await request.json());
      return HttpResponse.json({ status: "success", message: "ok", data: METRIC });
    }),
  );

  renderWithProviders(await MetricEditPage(PARAMS));
  await waitFor(() => expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-busy"));
  return saved;
};

const save = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Save Metric" }));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
};

describe("MetricEditPage integration", () => {
  beforeEach(() => jest.clearAllMocks());

  // Saving any change used to take the metric out of its category (#367).
  it("keeps a metric in its category when something else is edited", async () => {
    const user = userEvent.setup();
    const saved = await openPage();

    expect(screen.getByRole("heading", { level: 2, name: "Edit Metric" })).toBeInTheDocument();
    expect(screen.getByText(CATEGORY.name)).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();

    const name = screen.getByLabelText("Metric Name");
    await user.clear(name);
    await user.type(name, "R");
    await save(user);

    expect(saved).toEqual([expect.objectContaining({ name: "R", categoryId: CATEGORY.id })]);
  });

  it("takes a metric out of its category when the user clears it", async () => {
    const user = userEvent.setup();
    const saved = await openPage();

    await user.click(screen.getByRole("button", { name: "Clear selected category" }));
    await save(user);

    expect(saved).toEqual([expect.objectContaining({ name: METRIC.name, categoryId: null })]);
  });

  it("is not found when the metric cannot be loaded", async () => {
    server.use(http.get(METRIC_URL, () => HttpResponse.json({ status: "error" }, { status: 404 })));

    await expect(MetricEditPage(PARAMS)).rejects.toThrow("not found");
  });
});
