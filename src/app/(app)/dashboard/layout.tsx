import type { ReactNode } from "react";

import EmailVerificationNotice from "@/features/auth/components/EmailVerificationNotice";

export const metadata = {
  title: "Dashboard",
};

// The page's one h1 lives here rather than in the page, so it stays on screen while `loading.tsx`
// shows and above `error.tsx`, whose own heading is therefore an h2. The reminder to confirm the
// email is here for the same reason, and changing the dashboard's filters does not remount it.
const DashboardLayout = ({ children }: { children: ReactNode }) => {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <header>
          <h1 className="text-3xl font-semibold text-ink">Dashboard</h1>
        </header>
        <EmailVerificationNotice dismissible />
      </div>
      {children}
    </div>
  );
};
export default DashboardLayout;
