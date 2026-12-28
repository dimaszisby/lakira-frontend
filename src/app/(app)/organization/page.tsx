import type { Metadata } from "next";

import OrganizationPageClient from "./_components/OrganizationPageClient";

export const metadata: Metadata = {
  title: "Organization",
};

const OrganizationPage = () => (
  <section className="mx-auto flex max-w-3xl flex-col gap-6">
    <header>
      <h1 className="text-3xl font-semibold text-ink">Organization</h1>
      <p className="text-sm text-ink-secondary">
        Switch organizations, and manage who has access and what they can do.
      </p>
    </header>

    <OrganizationPageClient />
  </section>
);

export default OrganizationPage;
