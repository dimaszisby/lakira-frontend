"use client";

import {
  Combobox,
  ComboboxItem,
  ComboboxList,
  ComboboxPopover,
  useComboboxStore,
} from "@ariakit/react";
import { Plus, X } from "@phosphor-icons/react";
import type { ComponentProps, CSSProperties, Ref } from "react";
import { useEffect, useId, useRef, useState } from "react";

import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import { useCreateMetricCategory } from "@/features/metric-categories/hooks";
import { useCategoryTypeahead } from "@/features/metric-categories/useCategoryTypehead";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { cn } from "@/lib/cn";
import { composeRefs } from "@/lib/compose-refs";
import { handleApiError } from "@/services/api/handleApiError";
import { listStatus } from "@/utils/list-status";

type FieldProps = Pick<
  ComponentProps<"input">,
  "id" | "name" | "onBlur" | "autoFocus" | "aria-invalid" | "aria-describedby" | "aria-errormessage"
>;

export type CategorySelectProps = FieldProps & {
  ref?: Ref<HTMLInputElement>;
  catId: string | null;
  onChange: (id: string | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Shown for the selected id until the typeahead results contain it. */
  selectedOptionHint?: Partial<MetricCategoryVM> | null;
  className?: string;
  clearable?: boolean;
  /** How the selected category shows inside the field while the query is empty. */
  selectedPreview?: "minimal" | "full";
};

type SelectedCategory = {
  id: string;
  name: string;
  color: string;
  icon: string;
  metricCount: number;
};

const LOAD_MORE_THRESHOLD_PX = 96;
const MIN_CREATE_LENGTH = 2;
/** Names the popup and the list in it, which a screen reader announces one after the other. */
const LIST_LABEL = "Categories";

/** The category colour is user data, so it reaches the recipe as a custom property. */
const swatchStyle = (color: string) => ({ "--swatch": color }) as CSSProperties;

const resolveSelected = (
  catId: string | null,
  options: MetricCategoryVM[],
  hint: Partial<MetricCategoryVM> | null | undefined,
): SelectedCategory | null => {
  if (!catId) return null;

  const hit = options.find((option) => option.id === catId);
  if (hit) {
    return {
      id: hit.id,
      name: hit.name,
      color: hit.color,
      icon: hit.icon,
      metricCount: hit.metricCount ?? 0,
    };
  }

  if (hint?.id === catId && hint.name) {
    return {
      id: hint.id,
      name: hint.name,
      color: hint.color ?? CATEGORY_DEFAULTS.color,
      icon: hint.icon ?? CATEGORY_DEFAULTS.icon,
      metricCount: typeof hint.metricCount === "number" ? hint.metricCount : 0,
    };
  }

  return null;
};

const CategorySelect = ({
  ref,
  catId,
  onChange,
  placeholder = "Search category…",
  disabled = false,
  selectedOptionHint,
  className,
  selectedPreview = "minimal",
  clearable = true,
  id,
  name,
  autoFocus,
  onBlur,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  "aria-errormessage": ariaErrorMessage,
}: CategorySelectProps) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [refusal, setRefusal] = useState<{ name: string; message: string } | null>(null);
  const fallbackId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const {
    q: searchedQuery,
    items: options,
    isPending,
    isFetching,
    isError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useCategoryTypeahead(query);
  const trimmedQuery = query.trim();
  // The search follows the typing after a moment. Until it has, its answer is to an older text.
  const isSearched = searchedQuery === trimmedQuery;
  const status = listStatus({
    items: options,
    isPending,
    isFetching: isFetching || !isSearched,
    isError,
  });
  const { createMetricCategory, isPending: isCreating } = useCreateMetricCategory();
  const store = useComboboxStore({ value: query, setValue: setQuery, open, setOpen });

  const selected = resolveSelected(catId, options, selectedOptionHint);
  const canCreate =
    // Without an answer for this text, the category may exist.
    isSearched &&
    (status === "filled" || status === "empty") &&
    trimmedQuery.length >= MIN_CREATE_LENGTH &&
    !options.some((option) => option.name.toLowerCase() === trimmedQuery.toLowerCase());
  const refusalMessage = refusal?.name === trimmedQuery ? refusal.message : null;
  const showSelectedPreview = selected !== null && !query && !open;

  // Load the next page when the list is scrolled near its end.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const handleScroll = () => {
      const distanceToEnd = list.scrollHeight - list.scrollTop - list.clientHeight;
      if (hasNextPage && distanceToEnd <= LOAD_MORE_THRESHOLD_PX) void fetchNextPage();
    };
    list.addEventListener("scroll", handleScroll);
    return () => list.removeEventListener("scroll", handleScroll);
  }, [hasNextPage, fetchNextPage]);

  const choose = (nextId: string | undefined) => {
    onChange(nextId);
    setQuery("");
    store.setOpen(false);
  };

  const finishSelection = (nextId: string | undefined) => {
    choose(nextId);
    inputRef.current?.focus();
  };

  const createCategory = async () => {
    if (!trimmedQuery) return;
    setRefusal(null);
    try {
      const created = await createMetricCategory({
        name: trimmedQuery,
        color: CATEGORY_DEFAULTS.color,
        icon: CATEGORY_DEFAULTS.icon,
      });
      // Without taking the focus: the user may have moved on while this was running.
      choose(created.id);
    } catch (error) {
      setRefusal({ name: trimmedQuery, message: handleApiError(error).join(", ") });
    }
  };

  return (
    <div className={cn("w-full", className)}>
      <div
        className="input-shell"
        data-size="md"
        data-invalid={ariaInvalid ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
      >
        <div className="input-body category-select-field">
          {showSelectedPreview ? (
            <div aria-hidden="true" className="category-select-preview">
              <span>{selected.icon}</span>
              <span className="color-swatch" data-size="xs" style={swatchStyle(selected.color)} />
              <span className="truncate">{selected.name}</span>
              {selectedPreview === "full" ? (
                <span className="category-select-count">{selected.metricCount}</span>
              ) : null}
            </div>
          ) : null}

          <Combobox
            id={id ?? fallbackId}
            ref={composeRefs(inputRef, ref)}
            name={name}
            store={store}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={showSelectedPreview ? "" : placeholder}
            disabled={disabled}
            // Not a hardcoded autofocus — this is the passthrough for the
            // standard input prop, picked up from ComponentProps<"input">, and
            // no caller currently sets it. The rule fires on the attribute
            // regardless of where the value comes from. If a caller ever does
            // pass it, the rule's actual concern applies to that call site.
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus={autoFocus}
            aria-autocomplete="list"
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            aria-errormessage={ariaErrorMessage}
            aria-busy={status === "loading" || isFetching || isCreating || undefined}
            className="input-control category-select-input"
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setOpen(true);
              if (event.key === "Escape") setOpen(false);
              // The option ignores it while it creates, and the form would be saved without it.
              if (event.key === "Enter" && isCreating) event.preventDefault();
            }}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (next && popoverRef.current?.contains(next)) return;
              setOpen(false);
              onBlur?.(event);
            }}
          />
        </div>

        {clearable && selected ? (
          <button
            type="button"
            className="input-icon-button"
            // Keep focus in the input so its blur handling does not close the list.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => finishSelection(undefined)}
            title="Clear"
            aria-label="Clear selected category"
          >
            <X aria-hidden />
          </button>
        ) : null}
      </div>

      <ComboboxPopover
        ref={popoverRef}
        store={store}
        gutter={8}
        sameWidth
        // The focus never leaves the field, so there is none to return. Returning it on a blur kept
        // the user in the field: neither Tab nor a click could leave it (#400).
        autoFocusOnHide={false}
        aria-label={LIST_LABEL}
        className="popover p-0"
      >
        {/* Outside the list, which may hold only options. */}
        {status === "error" ? (
          <div role="alert" className="listbox-empty">
            Categories couldn&apos;t be loaded.
          </div>
        ) : null}
        {refusalMessage ? (
          <div role="alert" className="listbox-empty">
            {refusalMessage}
          </div>
        ) : null}

        <ComboboxList ref={listRef} aria-label={LIST_LABEL} className="listbox">
          {status === "loading" ? <div className="listbox-empty">Loading…</div> : null}

          {/* An option rather than a button, so that the arrow keys reach it from the field. */}
          {status === "error" ? (
            <ComboboxItem
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void refetch()}
              className="listbox-item"
            >
              Try again
            </ComboboxItem>
          ) : null}

          {options.map((option) => (
            <ComboboxItem
              key={option.id}
              value={option.name}
              setValueOnClick={false}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => finishSelection(option.id)}
              data-selected={option.id === selected?.id ? "" : undefined}
              className="listbox-item"
            >
              <span>{option.icon}</span>
              <span className="color-swatch" data-size="xs" style={swatchStyle(option.color)} />
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
              <span className="category-select-count">{option.metricCount}</span>
            </ComboboxItem>
          ))}

          {status === "empty" && !canCreate ? (
            <div className="listbox-empty">No categories found</div>
          ) : null}

          {canCreate ? (
            <ComboboxItem
              className="listbox-item category-select-create"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void createCategory()}
              disabled={isCreating}
              // It stays the active option, so Enter can try again after a refusal.
              accessibleWhenDisabled
            >
              <Plus aria-hidden />
              {isCreating ? "Creating…" : `Create "${trimmedQuery}"`}
            </ComboboxItem>
          ) : null}

          {isFetching && status === "filled" ? (
            <div className="listbox-empty">Loading more…</div>
          ) : null}
        </ComboboxList>
      </ComboboxPopover>
    </div>
  );
};

export default CategorySelect;
