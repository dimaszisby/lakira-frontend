import { useEffect, useRef } from "react";

/**
 * Sends the token of an emailed link as soon as its page opens, and only once. The token is
 * single-use, and Strict Mode runs effects twice in development: a second call would spend a token
 * that already worked, and show a failure that did not happen.
 */
export const useSpendTokenOnce = (token: string, spend: (token: string) => void) => {
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    spend(token);
  }, [token, spend]);
};
