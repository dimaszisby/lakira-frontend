import type { ReactNode } from "react";

export const metadata = {
  title: "Dashboard",
};

// The page's one h1 lives here rather than in the page, so it stays on screen while `loading.tsx`
// shows and above `error.tsx`, whose own heading is therefore an h2. Load no data here: every page
// whose menu links to the dashboard prepares this layout in advance, and `loading.tsx` cannot show
// until it is done. The space under the title is the content's own.
const DashboardLayout = ({ children }: { children: ReactNode }) => {
  return (
    <div>
      <header>
        <h1 className="text-3xl font-semibold text-ink">Dashboard</h1>
      </header>
      {children}
    </div>
  );
};
export default DashboardLayout;
