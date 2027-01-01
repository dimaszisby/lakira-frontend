import type { Metadata } from "next";
import { cookies } from "next/headers";

import { SESSION_COOKIE_NAME } from "@/constants/app";
import ConfirmEmailChangePanel from "@/features/auth/components/ConfirmEmailChangePanel";

export const metadata: Metadata = {
  title: "Confirm new email address",
};

type Props = {
  // See the searchParams note in reset-password/page.tsx.
  searchParams?: Promise<{ token?: string }>;
};

/** Where the link leads that the backend sends to a new address (`FRONTEND_EMAIL_CHANGE_URL`). */
const ConfirmEmailChangePage = async ({ searchParams }: Props) => {
  const resolved = (await searchParams) ?? {};
  // Presence, not usability, as on /verify-email: it only chooses a link (ADR-0074).
  const hasSession = Boolean((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  return <ConfirmEmailChangePanel token={resolved.token ?? ""} hasSession={hasSession} />;
};

export default ConfirmEmailChangePage;
