"use client";

import { X } from "@phosphor-icons/react";
import { useRef } from "react";
import type { DefaultToastOptions, Toast } from "react-hot-toast";
import { ToastBar, Toaster as MessageContainer } from "react-hot-toast";

import { closeError } from "@/lib/show-error";

/** `Modal` finds the container by this class, to leave it out of what an open dialog switches off. */
export const TOASTER_CLASS = "toaster";

/** The library's exit animation. A closed message would otherwise take clicks for a second. */
const EXIT_MS = 400;

// The library's own look is a fixed white card that ignores the theme. Its styles
// are injected unlayered, so a recipe in `@layer components` would lose to them;
// these values are semantic tokens only, and follow the theme.
const TOAST_OPTIONS: DefaultToastOptions = {
  style: {
    background: "hsl(var(--surface))",
    color: "hsl(var(--text))",
    border: "1px solid hsl(var(--border))",
    overflowWrap: "anywhere",
  },
  error: { duration: Infinity, removeDelay: EXIT_MS },
};

/** Moves the focus to the first of these that takes it. One that is gone or switched off does not. */
const giveFocusBack = (before: Element | null) => {
  for (const place of [
    before,
    document.querySelector("[role=dialog]"),
    document.querySelector("main"),
  ]) {
    if (!(place instanceof HTMLElement)) continue;
    place.focus({ preventScroll: true });
    if (document.activeElement === place) return;
  }
};

type CloseButtonProps = {
  /** Called with what has the focus, before this button takes it. */
  onReach: (from: EventTarget | null) => void;
  onClose: () => void;
};

const CloseButton = ({ onReach, onClose }: CloseButtonProps) => (
  <button
    type="button"
    aria-label="Close message"
    className="toast-dismiss"
    // Safari gives a pressed button no focus, so `onFocus` alone would not know.
    onPointerDown={() => onReach(document.activeElement)}
    onFocus={(event) => onReach(event.relatedTarget)}
    onClick={onClose}
  >
    <X aria-hidden />
  </button>
);

/** The one place for messages outside a page. An error stays until it is closed (ADR-0087). */
export const Toaster = () => {
  /** What had the focus before the messages did. One for all of them: the next one can be closing too. */
  const before = useRef<Element | null>(null);

  const remember = (from: EventTarget | null) => {
    if (from instanceof Element && !from.closest(`.${TOASTER_CLASS}`)) before.current = from;
  };
  const close = (id: string) => {
    giveFocusBack(before.current);
    closeError(id);
  };

  return (
    <MessageContainer toastOptions={TOAST_OPTIONS} containerClassName={TOASTER_CLASS}>
      {(message: Toast) => (
        <ToastBar toast={message}>
          {({ icon, message: text }) => (
            <>
              {icon}
              {text}
              {/* Beside the text, which is what a screen reader reads out. */}
              {message.type === "error" ? (
                <CloseButton onReach={remember} onClose={() => close(message.id)} />
              ) : null}
            </>
          )}
        </ToastBar>
      )}
    </MessageContainer>
  );
};
