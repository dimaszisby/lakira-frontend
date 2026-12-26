import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  DEFAULT_CATEGORY_LIST_PARAMS,
  encodeCategoryReturnParams,
} from "@/features/metric-categories/listSearchParams";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";

import MetricCategoryFormDialog from "../MetricCategoryFormDialog";

const mockBack = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { back: mockBack, refresh: mockRefresh, replace: mockReplace };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));

type FormProps = {
  initialCategory: MetricCategoryVM | null;
  onClose: () => void;
  onDeleted: (categoryId: string) => void;
};

jest.mock("@/features/metric-categories/components/MetricCategoryForm", () => ({
  __esModule: true,
  default: ({ initialCategory, onClose, onDeleted }: FormProps) => (
    <>
      <button type="button" onClick={onClose}>
        save
      </button>
      <button type="button" onClick={() => onDeleted(initialCategory?.id ?? "")}>
        delete
      </button>
    </>
  ),
}));

const category: MetricCategoryVM = {
  id: "cat-1",
  name: "Health",
  color: "#E897A3",
  icon: "x",
  metricCount: 0,
  createdAt: "2026-02-10T10:00:00.000Z",
  updatedAt: "2026-02-10T10:00:00.000Z",
};

const OWN_PAGE = "/metric-categories/cat-1";

const press = async (name: string) => {
  render(<MetricCategoryFormDialog initialCategory={category} />);
  await userEvent.setup().click(screen.getByRole("button", { name }));
};

const arriveAt = (address: string) => {
  window.history.replaceState({}, "", address);
  act(() => {
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
};

describe("MetricCategoryFormDialog", () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => window.history.replaceState({}, "", "/"));

  // Without the refresh, the category's page kept its old name (#388).
  it("goes back and asks for the page again after a save", async () => {
    await press("save");
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("leaves a deleted category's page for the list as the user left it", async () => {
    await press("delete");
    const returnParams = encodeCategoryReturnParams({
      ...DEFAULT_CATEGORY_LIST_PARAMS,
      page: 2,
      q: "heal",
      sort: "name",
    });
    arriveAt(`${OWN_PAGE}?${new URLSearchParams({ returnParams }).toString()}`);

    expect(mockBack).toHaveBeenCalledTimes(1);
    const [href] = mockReplace.mock.calls[0] as [string];
    const { pathname, searchParams } = new URL(href, "http://localhost");
    expect(pathname).toBe("/metric-categories");
    expect(Object.fromEntries(searchParams)).toEqual({ page: "2", q: "heal", sort: "name" });
  });

  it("leaves it for the plain list when it was opened from elsewhere", async () => {
    await press("delete");
    arriveAt(OWN_PAGE);

    expect(mockReplace).toHaveBeenCalledWith("/metric-categories");
  });

  it("goes back to the list it was opened over, and no further", async () => {
    await press("delete");
    arriveAt("/metric-categories?q=heal");

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
