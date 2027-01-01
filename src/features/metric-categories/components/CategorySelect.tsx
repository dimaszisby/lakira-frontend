"use client";

import {
  Combobox,
  ComboboxItem,
  ComboboxItemCheck,
  ComboboxList,
  ComboboxPopover,
  useComboboxStore,
} from "@ariakit/react";
import { Plus, X } from "@phosphor-icons/react";
import type { ComponentProps, CSSProperties, Ref } from "react";
import { useEffect, useId, useRef, useState } from "react";

import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import { useCreateMetricCategory } from "@/features/metric-categories/hooks";
import { toVM } from "@/features/metric-categories/mappers";
import { useCategoryTypeahead } from "@/features/metric-categories/useCategoryTypehead";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { cn } from "@/lib/cn";
import { composeRefs } from "@/lib/compose-refs";
import { closeError, showError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { listStatus } from "@/utils/list-status";

type FieldProps = Pick<
  ComponentProps<"input">,
  "id" | "name" | "onBlur" | "autoFocus" | "aria-invalid" | "aria-describedby" | "aria-errormessage"
>;

export type CategorySelectProps = FieldProps & {
  ref?: Ref<HTMLInputElement>;
  catId: string | null;
  onChange: (id: string | undefined) => void;
  /**
   * Called on every change of the text, with whether the field now holds text that is not a chosen
   * category. The form must not save while it does, or the text is lost (ADR-0080).
   */
  onUnchosenText?: (hasUnchosenText: boolean) => void;
  placeholder?: string;
  disabled?: boolean;
  /** The category the form starts with, which the loaded rows may not contain. */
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

/** The first of the known categories that has the chosen id. */
const resolveSelected = (
  catId: string | null,
  known: (Partial<MetricCategoryVM> | null | undefined)[],
): SelectedCategory | null => {
  const hit = catId ? known.find((category) => category?.id === catId) : null;
  if (!hit?.id || !hit.name) return null;

  return {
    id: hit.id,
    name: hit.name,
    color: hit.color ?? CATEGORY_DEFAULTS.color,
    icon: hit.icon ?? CATEGORY_DEFAULTS.icon,
    metricCount: hit.metricCount ?? 0,
  };
};

const CategorySelect = ({
  ref,
  catId,
  onChange,
  onUnchosenText,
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
  // Choosing empties the text, and the rows are then the most used ones again, which may not contain
  // the category that was found by searching or just created (#403).
  const [chosen, setChosen] = useState<MetricCategoryVM | null>(null);
  const [refusal, setRefusal] = useState<{ name: string; message: string } | null>(null);
  const fallbackId = useId();
  const chosenTextId = useId();
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const {
    q: searchedQuery,
    items: found,
    isPending,
    isFetching,
    isFetchingNextPage,
    isError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useCategoryTypeahead(query);
  const trimmedQuery = query.trim();
  // The search follows the typing after a moment. Until it has, its answer is to an older text, and
  // Enter would choose from the wrong rows.
  const isSearched = searchedQuery === trimmedQuery;
  const options = isSearched ? found : [];
  const status = listStatus({
    items: options,
    isPending,
    isFetching: isFetching || !isSearched,
    isError,
  });
  const { createMetricCategory, isPending: isCreating } = useCreateMetricCategory();
  const tellRefusal = useTellRefusal();
  const store = useComboboxStore({ value: query, setValue: setQuery, open, setOpen });

  const selected = resolveSelected(catId, [...found, chosen, selectedOptionHint]);
  const canCreate =
    // Without an answer for this text, the category may exist.
    (status === "filled" || status === "empty") &&
    trimmedQuery.length >= MIN_CREATE_LENGTH &&
    !options.some((option) => option.name.toLowerCase() === trimmedQuery.toLowerCase());
  /**
   * The row Enter chooses: the exact name, as the list puts more used ones first, or else the first
   * row, which `undefined` stands for. None without text, where Enter is for the form.
   */
  const rowToHighlight = (rows: { id: string; value?: string }[]) =>
    trimmedQuery
      ? rows.find((row) => row.value?.toLowerCase() === trimmedQuery.toLowerCase())?.id
      : null;
  const statusText =
    status === "loading"
      ? "Loading…"
      : status === "empty" && !canCreate
        ? "No categories found"
        : isFetchingNextPage && status === "filled"
          ? "Loading more…"
          : null;
  const refusalText = refusal?.name === trimmedQuery ? refusal.message : null;
  // Nothing while the chosen one is not known by name: "No category" would be wrong.
  const chosenText = selected
    ? `Chosen category: ${selected.name}`
    : catId
      ? ""
      : "No category chosen";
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

  const choose = (next: MetricCategoryVM | null) => {
    setChosen(next);
    onChange(next?.id);
    onUnchosenText?.(false);
    setQuery("");
    store.setOpen(false);
  };

  const finishSelection = (next: MetricCategoryVM | null) => {
    choose(next);
    inputRef.current?.focus();
  };

  const createCategory = async () => {
    if (!trimmedQuery) return;
    const refusalId = `create-category-${trimmedQuery}`;
    setRefusal(null);
    closeError(refusalId);
    try {
      const created = await createMetricCategory({
        name: trimmedQuery,
        color: CATEGORY_DEFAULTS.color,
        icon: CATEGORY_DEFAULTS.icon,
      });
      // Without taking the focus: the user may have moved on while this was running.
      choose(toVM(created));
    } catch (error) {
      setRefusal({ name: trimmedQuery, message: handleApiError(error).join(", ") });
      const what = `The category "${trimmedQuery}"`;
      const message = refusalMessage(error, { what, done: "saved" });
      // The list shows it too, but it may be closed, or about another text, when the user has gone on.
      const { open: isListOpen, value } = store.getState();
      const isShownInList = isListOpen && value.trim() === trimmedQuery;
      if (isShownInList) tellRefusal(message, refusalId);
      else showError(message, refusalId);
    }
  };

  return (
    <div className={cn("w-full", className)}>
      <div
        ref={fieldRef}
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
            onChange={(event) => {
              setQuery(event.target.value);
              onUnchosenText?.(event.target.value.trim() !== "");
            }}
            // Highlights a row for the text, also on coming back to it, so that Enter chooses it. Any
            // key pressed during the search would turn this off, so it is turned on by the answer.
            autoSelect={status === "loading" ? false : "always"}
            getAutoSelectId={rowToHighlight}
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
            aria-describedby={[ariaDescribedBy, chosenTextId].filter(Boolean).join(" ")}
            aria-errormessage={ariaErrorMessage}
            aria-busy={status === "loading" || isFetching || isCreating || undefined}
            className="input-control category-select-input"
            onFocus={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setOpen(true);
              if (event.key === "Escape") setOpen(false);
              // The form would be saved without the category that is typed or being created.
              if (event.key === "Enter" && (trimmedQuery || isCreating)) {
                event.preventDefault();
                setOpen(true);
              }
            }}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (next && popoverRef.current?.contains(next)) return;
              setOpen(false);
              onBlur?.(event);
            }}
          />

          {/* The preview is drawn over an empty input, so this tells a screen reader what it shows. It
              is a status too: the focus stays in the field when a category is chosen (#440). */}
          <span id={chosenTextId} role="status" className="sr-only">
            {chosenText}
          </span>
        </div>

        {clearable && selected ? (
          <button
            type="button"
            className="input-icon-button"
            // Keep focus in the input so its blur handling does not close the list.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => finishSelection(null)}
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
        // As wide as the whole field. The input alone is narrower, and on a narrow phone it leaves no
        // room for the names (#455).
        getAnchorRect={() => fieldRef.current?.getBoundingClientRect() ?? null}
        sameWidth
        // The focus never leaves the field, so there is none to return. Returning it on a blur kept
        // the user in the field: neither Tab nor a click could leave it (#400).
        autoFocusOnHide={false}
        aria-label={LIST_LABEL}
        className="popover p-0"
      >
        {/* What is said stands outside the list, before or after it: the list may hold only options. */}
        {status === "error" ? (
          <div role="alert" className="listbox-empty">
            Categories couldn&apos;t be loaded.
          </div>
        ) : null}
        {refusalText ? (
          <div role="alert" className="listbox-empty">
            {refusalText}
          </div>
        ) : null}

        <ComboboxList
          ref={listRef}
          aria-label={LIST_LABEL}
          aria-busy={status === "loading" || undefined}
          className="listbox"
        >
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
              onClick={() => finishSelection(option)}
              // "false" is said too: without it a browser takes the active row for the selected one.
              aria-selected={option.id === catId}
              className="listbox-item"
            >
              <span>{option.icon}</span>
              <span className="color-swatch" data-size="xs" style={swatchStyle(option.color)} />
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
              <span className="category-select-count">{option.metricCount}</span>
              <ComboboxItemCheck checked={option.id === catId} className="listbox-item-check" />
            </ComboboxItem>
          ))}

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
        </ComboboxList>

        {/* Always there, so that a screen reader is told when the text in it changes. */}
        <div role="status">
          {statusText ? <div className="listbox-empty">{statusText}</div> : null}
        </div>
      </ComboboxPopover>
    </div>
  );
};

export default CategorySelect;
