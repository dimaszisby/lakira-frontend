import type { Metadata } from "next";
import { cookies } from "next/headers";

import { SESSION_COOKIE_NAME } from "@/constants/app";
import VerifyEmailPanel from "@/features/auth/components/VerifyEmailPanel";

export const metadata: Metadata = {
  title: "Verify email",
};

type Props = {
  // See the searchParams note in reset-password/page.tsx.
  searchParams?: Promise<{ token?: string }>;
};

const VerifyEmailPage = async ({ searchParams }: Props) => {
  const resolved = (await searchParams) ?? {};
  // Presence, not usability: the token in the cookie lasts 15 minutes, and people open the email
  // later than that. It only chooses a link; `src/proxy.ts` still guards the dashboard (ADR-0074).
  const hasSession = Boolean((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  return <VerifyEmailPanel token={resolved.token ?? ""} hasSession={hasSession} />;
};

export default VerifyEmailPage;
