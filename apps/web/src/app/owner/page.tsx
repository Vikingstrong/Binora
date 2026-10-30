import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicPage } from "@/components/layout/public-page";
import { OwnerDashboard } from "@/components/auth/owner-dashboard";
export const metadata: Metadata = {
  title: "Кабинет Owner — Binora",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <h1 className="mb-6">Кабинет владельца</h1>
        <Suspense fallback={<p role="status">Загружаем кабинет…</p>}>
          <OwnerDashboard />
        </Suspense>
      </section>
    </PublicPage>
  );
}
