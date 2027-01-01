import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Controller, useForm, useWatch } from "react-hook-form";

import { useFreshDefaults } from "../useFreshDefaults";

type Fields = {
  name: string;
  unit: string;
  hasLimit: boolean;
  limit: string;
  goal?: number;
  display: { color: string; size: string };
};

const RECORD: Fields = {
  name: "Pulse",
  unit: "bpm",
  hasLimit: true,
  limit: "100",
  goal: undefined,
  display: { color: "red", size: "small" },
};
const TYPED = "Heart rate";
const REQUIRED = "Give it a name";

const onSave = jest.fn();

const Form = ({ record, shouldUnregister }: { record: Fields; shouldUnregister: boolean }) => {
  const form = useForm<Fields>({ mode: "onChange", defaultValues: record, shouldUnregister });
  useFreshDefaults(form, record);
  const hasLimit = useWatch({ control: form.control, name: "hasLimit" });

  return (
    <form method="post" onSubmit={(event) => void form.handleSubmit((data) => onSave(data))(event)}>
      <input aria-label="Name" {...form.register("name", { required: REQUIRED })} />
      <input aria-label="Unit" {...form.register("unit")} />
      <input aria-label="Goal" type="number" {...form.register("goal", { valueAsNumber: true })} />
      <input aria-label="Has a limit" type="checkbox" {...form.register("hasLimit")} />
      {hasLimit ? <input aria-label="Limit" {...form.register("limit")} /> : null}
      <input aria-label="Color" {...form.register("display.color")} />
      <Controller
        name="display.size"
        control={form.control}
        render={({ field }) => <input aria-label="Size" {...field} />}
      />
      <p>{form.formState.errors.name?.message}</p>
      <button type="submit">Save</button>
    </form>
  );
};

describe.each([{ shouldUnregister: false }, { shouldUnregister: true }])(
  "useFreshDefaults, with shouldUnregister $shouldUnregister",
  ({ shouldUnregister }) => {
    const open = () => {
      onSave.mockClear();
      const user = userEvent.setup();
      const { rerender } = render(<Form record={RECORD} shouldUnregister={shouldUnregister} />);
      const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
      return {
        user,
        field,
        type: async (name: string, text: string) => {
          await user.clear(field(name));
          if (text) await user.type(field(name), text);
        },
        refresh: (changes: Partial<Fields> = {}) =>
          rerender(<Form record={{ ...RECORD, ...changes }} shouldUnregister={shouldUnregister} />),
        save: async () => {
          await user.click(screen.getByRole("button", { name: "Save" }));
          return onSave.mock.lastCall?.[0] as Fields | undefined;
        },
      };
    };

    it("keeps typed text when the record comes again unchanged", async () => {
      const { type, refresh, save } = open();
      await type("Name", TYPED);
      refresh();
      expect(await save()).toEqual({ ...RECORD, name: TYPED, goal: NaN });
    });

    it("keeps what was typed and takes over the rest, each time", async () => {
      const { field, type, refresh, save } = open();
      await type("Name", TYPED);
      await type("Goal", "60");
      await type("Color", "green");

      refresh({ name: "Renamed", unit: "beats", display: { color: "blue", size: "large" } });
      expect(field("Name")).toHaveValue(TYPED);
      expect(field("Unit")).toHaveValue("beats");

      refresh({ name: "Renamed", unit: "per minute", display: { color: "blue", size: "medium" } });
      expect(await save()).toEqual({
        ...RECORD,
        name: TYPED,
        unit: "per minute",
        goal: 60,
        display: { color: "green", size: "medium" },
      });
    });

    it("keeps text that was typed again after the record had come", async () => {
      const { field, type, refresh } = open();
      await type("Name", TYPED);
      refresh({ unit: "beats" });
      await type("Name", "Other");
      await type("Name", TYPED);
      refresh({ name: "Renamed" });
      expect(field("Name")).toHaveValue(TYPED);
    });

    it("takes over a field that the user has put back as it was", async () => {
      const { field, type, refresh } = open();
      await type("Name", TYPED);
      await type("Name", RECORD.name);
      refresh({ name: "Renamed" });
      expect(field("Name")).toHaveValue("Renamed");
    });

    it("takes over a number that the user has not typed", async () => {
      const { field, refresh } = open();
      refresh({ goal: 60 });
      expect(field("Goal")).toHaveValue(60);
    });

    it("keeps an emptied field empty, with its error", async () => {
      const { field, type, refresh } = open();
      await type("Name", "");
      expect(await screen.findByText(REQUIRED)).toBeInTheDocument();
      refresh({ unit: "beats" });
      expect(field("Name")).toHaveValue("");
      expect(screen.getByText(REQUIRED)).toBeInTheDocument();
    });

    it("starts a field that was not on screen from the new record", async () => {
      const { user, field, refresh, save } = open();
      await user.click(field("Has a limit"));
      refresh({ limit: "200" });
      expect((await save())?.limit).toBe(shouldUnregister ? undefined : "200");

      await user.click(field("Has a limit"));
      expect(field("Limit")).toHaveValue("200");
      expect((await save())?.limit).toBe("200");
    });

    it("shows a field that the new record brings", async () => {
      const { user, field, type, refresh, save } = open();
      refresh({ hasLimit: false });
      expect(screen.queryByLabelText("Limit")).not.toBeInTheDocument();
      await type("Name", TYPED);

      refresh({ hasLimit: true, limit: "200" });
      await user.click(field("Name"));
      expect(field("Limit")).toHaveValue("200");
      expect(await save()).toMatchObject({ name: TYPED, hasLimit: true, limit: "200" });
    });

    // That the cursor stays too is checked in `cypress/e2e/stack/typed-text-stays.cy.ts`.
    it("leaves the focus where it is", async () => {
      const { field, type, refresh } = open();
      await type("Name", TYPED);
      refresh({ unit: "beats" });
      expect(field("Name")).toHaveFocus();
    });
  },
);
