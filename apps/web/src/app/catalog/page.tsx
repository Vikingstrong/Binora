import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "@/components/layout/public-page";
import { ScrollReveal } from "@/components/scroll-reveal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Каталог новостроек — Binora", description: "Жилые комплексы, застройщики и планировки квартир в Binora." };

export default function CatalogPage() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <ScrollReveal className="max-w-2xl space-y-5">
          <p className="text-sm font-medium text-muted-foreground">Новостройки / Каталог</p>
          <h1 className="type-hero">Найдите место<br />для своей жизни.</h1>
          <p className="max-w-lg leading-7 text-muted-foreground">Здесь будут опубликованные жилые комплексы: информация о застройщике, расположение и доступные квартиры.</p>
        </ScrollReveal>
        <ScrollReveal className="mt-12 grid gap-8 rounded-2xl border bg-card p-7 sm:p-12 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="max-w-xl space-y-4">
            <Badge variant="secondary">Макет каталога</Badge>
            <h2>Каталог ещё наполняется</h2>
            <p className="leading-7 text-muted-foreground">Список жилых комплексов пока не подключён. Можно посмотреть демонстрационную квартиру: её параметры и 2D-планировку.</p>
          </div>
          <Button className="h-auto min-h-11 max-w-full whitespace-normal py-3 text-center" asChild><Link prefetch={false} href="/apartments/66666666-6666-4666-8666-666666666666">Посмотреть пример квартиры</Link></Button>
        </ScrollReveal>
        <ScrollReveal className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-7 text-sm">
          <p className="text-muted-foreground">Хотите начать с расположения?</p><Link href="/map" className="font-semibold text-link hover:underline">Открыть страницу карты →</Link>
        </ScrollReveal>
      </section>
    </PublicPage>
  );
}
