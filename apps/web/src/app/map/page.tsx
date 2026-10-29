import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "@/components/layout/public-page";
import { ScrollReveal } from "@/components/scroll-reveal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Новостройки на карте — Binora", description: "Страница будущей карты жилых комплексов Binora." };

export default function MapPage() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <ScrollReveal className="max-w-2xl space-y-5">
          <p className="text-sm font-medium text-muted-foreground">Новостройки / Карта</p>
          <h1 className="type-hero">Квартира начинается<br />с района.</h1>
          <p className="max-w-lg leading-7 text-muted-foreground">Расположение, соседние улицы и окружение помогут сравнить жилые комплексы перед выбором квартиры.</p>
        </ScrollReveal>
        <ScrollReveal className="mt-12 flex min-h-96 flex-col items-center justify-center gap-5 rounded-2xl border bg-map-placeholder p-7 text-center sm:min-h-120 sm:p-14">
          <Badge variant="outline" className="bg-card">В разработке</Badge>
          <h2>Карта появится позже</h2>
          <p className="max-w-md leading-7 text-muted-foreground">Интерактивная карта ещё не подключена. Этот блок пока не отображает реальные адреса или расположение объектов.</p>
          <Button variant="outline" asChild><Link href="/catalog">Перейти в каталог</Link></Button>
        </ScrollReveal>
      </section>
    </PublicPage>
  );
}
