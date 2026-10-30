import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicPage } from "@/components/layout/public-page";
import { AdminDashboard } from "@/components/auth/admin-dashboard";
export const metadata: Metadata = {
  title: "Кабинет Admin — Binora",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <h1 className="mb-6">Кабинет администратора</h1>
        <Suspense fallback={<p role="status">Загружаем кабинет…</p>}>
          <AdminDashboard />
        </Suspense>
      </section>
    </PublicPage>
  );
}
