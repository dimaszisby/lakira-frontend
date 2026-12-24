import { useQuery } from "@tanstack/react-query";

import { listSessions } from "../api";
import { authKeys } from "../keys";
import { shouldRetryProfile } from "./profile.query";

/** Where the signed-in user is signed in, their own session first. */
export const useSessionsQuery = () =>
  useQuery({
    queryKey: authKeys.sessions(),
    queryFn: ({ signal }) => listSessions({ signal }),
    retry: shouldRetryProfile,
  });
