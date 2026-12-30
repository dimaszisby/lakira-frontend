"use client";

import { useEffect, useRef } from "react";

import { ErrorMessage } from "./ErrorMessage";

export type FormRefusalProps = {
  /** Why the latest try was refused. Empty while there is nothing to say. */
  message: string;
};

/**
 * Why a dialog's form was not saved, to stand just above its buttons. On a short screen the form
 * scrolls, so a new message is brought into view: Enter may have been pressed in a field further up
 * (#406). The focus stays where it was (ADR-0081).
 */
export const FormRefusal = ({ message }: FormRefusalProps) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (message) ref.current?.scrollIntoView({ block: "nearest" });
  }, [message]);

  return (
    <div ref={ref} className="mt-4 scroll-my-4">
      <ErrorMessage message={message} />
    </div>
  );
};
