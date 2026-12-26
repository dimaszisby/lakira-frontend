import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { ZodMessages } from "@/constants/zod-messages";
import {
  METRIC_CATEGORY_NAME_MAX_LENGTH,
  METRIC_CATEGORY_TEXT_MAX_LENGTH,
} from "@/constants/zod-rules";
import MetricCategoryForm from "@/features/metric-categories/components/MetricCategoryForm";
import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const FIXED_TIMESTAMP = "2026-02-18T00:00:00.000Z";

const existingCategory: MetricCategoryVM = {
  id: "cat-1",
  name: "Wellness",
  color: "#FF0000",
  icon: "🔥",
  metricCount: 5,
  createdAt: "2026-02-10T10:00:00.000Z",
  updatedAt: "2026-02-12T10:00:00.000Z",
};

const METRIC_CATEGORIES_API = "/api/proxy/metric-categories";
const NAME_TAKEN = "A category with this name already exists";

describe("MetricCategoryForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(<MetricCategoryForm onClose={jest.fn()} initialCategory={null} />);
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  it("creates a category and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const createPayloadSpy = jest.fn();

    server.use(
      http.post(METRIC_CATEGORIES_API, async ({ request }) => {
        const body = await request.json();
        createPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: "Category created",
          data: {
            id: "cat-new",
            name: "Hydration",
            color: CATEGORY_DEFAULTS.color,
            icon: CATEGORY_DEFAULTS.icon,
            metricCount: 0,
            createdAt: FIXED_TIMESTAMP,
            updatedAt: FIXED_TIMESTAMP,
          },
        });
      }),
    );

    renderWithProviders(<MetricCategoryForm onClose={onClose} initialCategory={null} />);

    await user.type(screen.getByLabelText(/category name/i), "Hydration");
    await user.click(screen.getByRole("button", { name: /add category/i }));

    await waitFor(() => {
      expect(createPayloadSpy).toHaveBeenCalledWith({
        name: "Hydration",
        color: CATEGORY_DEFAULTS.color,
        icon: CATEGORY_DEFAULTS.icon,
      });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The page behind the dialog may be the deleted category's own, so a deletion is told apart (#388).
  it("reports a deletion to onDeleted when it is given, and not to onClose", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onDeleted = jest.fn();
    server.use(
      http.delete(`${METRIC_CATEGORIES_API}/:id`, () =>
        HttpResponse.json({
          status: "success",
          message: "Category deleted",
          data: { id: existingCategory.id },
        }),
      ),
    );

    renderWithProviders(
      <MetricCategoryForm
        onClose={onClose}
        onDeleted={onDeleted}
        initialCategory={existingCategory}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^delete category$/i }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(existingCategory.id));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the delete error when a refused delete follows a refused save", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onDeleted = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.put(`${METRIC_CATEGORIES_API}/:id`, () =>
          HttpResponse.json({ status: "fail", message: NAME_TAKEN, data: null }, { status: 409 }),
        ),
        http.delete(`${METRIC_CATEGORIES_API}/:id`, () =>
          HttpResponse.json(
            { status: "fail", message: "This category still has metrics", data: null },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(
        <MetricCategoryForm
          onClose={onClose}
          onDeleted={onDeleted}
          initialCategory={existingCategory}
        />,
      );

      await user.click(screen.getByRole("button", { name: /^save$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/already exists/i);

      await user.click(screen.getByRole("button", { name: /^delete category$/i }));
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("This category still has metrics");
      });
      expect(screen.getByRole("alert")).not.toHaveTextContent(/already exists/i);
      expect(onClose).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("updates an existing category and closes modal on success", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const updatePayloadSpy = jest.fn();

    server.use(
      http.put("/api/proxy/metric-categories/:id", async ({ params, request }) => {
        const body = await request.json();
        updatePayloadSpy({
          id: params.id,
          body,
        });

        return HttpResponse.json({
          status: "success",
          message: "Category updated",
          data: {
            ...existingCategory,
            name: "Strength",
            updatedAt: FIXED_TIMESTAMP,
          },
        });
      }),
    );

    renderWithProviders(
      <MetricCategoryForm onClose={onClose} initialCategory={existingCategory} />,
    );

    const nameInput = screen.getByLabelText(/category name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Strength");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(updatePayloadSpy).toHaveBeenCalledWith({
        id: existingCategory.id,
        body: {
          name: "Strength",
          color: existingCategory.color,
          icon: existingCategory.icon,
        },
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
        http.post(METRIC_CATEGORIES_API, () =>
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

      renderWithProviders(<MetricCategoryForm onClose={onClose} initialCategory={null} />);

      await user.type(screen.getByLabelText(/category name/i), "Hydration");
      await user.click(screen.getByRole("button", { name: /add category/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows the server's message when creating a category is refused", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(METRIC_CATEGORIES_API, () =>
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

      renderWithProviders(<MetricCategoryForm onClose={onClose} initialCategory={null} />);

      await user.type(screen.getByLabelText(/category name/i), "Hydration");
      await user.click(screen.getByRole("button", { name: /add category/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(NAME_TAKEN);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // The backend refuses a name over 64 characters and an icon over 255 (#284). The form says so
  // while typing, and sends nothing.
  it.each([
    ["name", /category name/i, METRIC_CATEGORY_NAME_MAX_LENGTH, ZodMessages.metricCategory.nameMax],
    ["icon", /^icon$/i, METRIC_CATEGORY_TEXT_MAX_LENGTH, ZodMessages.metricCategory.iconMax],
  ])(
    "shows the limit and sends nothing when the %s is one character too long",
    async (_field, label, max, message) => {
      const user = userEvent.setup();
      const createSpy = jest.fn();

      server.use(
        http.post(METRIC_CATEGORIES_API, () => {
          createSpy();
          return HttpResponse.json({}, { status: 500 });
        }),
      );

      renderWithProviders(<MetricCategoryForm onClose={jest.fn()} initialCategory={null} />);

      await user.type(screen.getByLabelText(/category name/i), "Hydration");
      const input = screen.getByLabelText(label);
      await user.clear(input);
      await user.click(input);
      await user.paste("a".repeat(max + 1));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(input).toHaveAccessibleDescription(message);

      const submit = screen.getByRole("button", { name: /add category/i });
      expect(submit).toBeDisabled();
      await user.click(submit);
      expect(createSpy).not.toHaveBeenCalled();
    },
  );

  it("has no critical accessibility violations on initial render", async () => {
    const { container } = renderWithProviders(
      <MetricCategoryForm onClose={jest.fn()} initialCategory={null} />,
    );

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
