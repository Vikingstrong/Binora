import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicPage } from "@/components/layout/public-page";
import { Publications } from "@/components/publications";
export const metadata: Metadata = {
  title: "Каталог новостроек — Binora",
  description: "Опубликованные жилые комплексы и застройщики.",
};
export default function Page() {
  return (
    <PublicPage>
      <section className="page-container space-y-10 py-14 sm:py-20">
        <div className="space-y-4">
          <h1>Каталог новостроек</h1>
          <p className="text-muted-foreground">
            Компании и жилые комплексы, опубликованные на Binora.
          </p>
        </div>
        <Suspense fallback={<p role="status">Загружаем каталог…</p>}>
          <Publications mode="catalog" />
        </Suspense>
      </section>
    </PublicPage>
  );
}
