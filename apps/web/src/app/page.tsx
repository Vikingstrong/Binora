import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicPage } from "@/components/layout/public-page";
import { ScrollReveal } from "@/components/scroll-reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Binora — квартиры в новостройках и планировки",
  description: "Выбор квартиры в новостройке: жилые комплексы, параметры квартир, планировки и 3D-просмотр.",
};

const demoDevelopers = ["Застройщик 01", "Застройщик 02", "Застройщик 03"];

export default function Home() {
  return (
    <PublicPage>
        <section aria-labelledby="hero-heading" className="page-container grid items-center gap-12 py-14 sm:py-20 lg:min-h-176 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-24">
          <ScrollReveal className="space-y-7">
            <p className="flex items-center gap-3 text-xs font-semibold tracking-widest text-muted-foreground uppercase"><span aria-hidden="true" className="h-px w-8 bg-primary" />Квартиры в новостройках</p>
            <h1 id="hero-heading" className="type-hero max-w-2xl text-balance">Выберите квартиру.<br />Поймите её пространство.</h1>
            <p className="max-w-lg text-base leading-7 text-muted-foreground">Изучите жилой комплекс, сравните параметры квартир и рассмотрите планировку. Для подготовленных планировок предусмотрен просмотр в 3D.</p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" asChild><Link href="/catalog">Выбрать квартиру</Link></Button>
              <Button size="lg" variant="outline" asChild><Link prefetch={false} href="/apartments/66666666-6666-4666-8666-666666666666">Пример квартиры</Link></Button>
            </div>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">Каталог и 2D-планировки будут доступны без регистрации. Аккаунт понадобится для 3D-просмотра.</p>
          </ScrollReveal>
          <ScrollReveal delay={0.1} className="overflow-hidden rounded-2xl border bg-card shadow-xl shadow-foreground/5">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
              <p className="font-semibold">Планировка квартиры</p>
              <Badge variant="secondary">Демо</Badge>
            </div>
            <div className="bg-field p-3 sm:p-5">
              <Image src="/demo/floor-plan.svg" alt="Условная двухкомнатная планировка: две комнаты, кухня-гостиная и вход" width={800} height={600} className="h-auto w-full" />
            </div>
            <div className="grid grid-cols-3 border-t bg-muted px-5 py-4 text-sm">
              <div><p className="text-muted-foreground">Площадь</p><p className="mt-1 font-semibold">64 м²</p></div>
              <div><p className="text-muted-foreground">Комнат</p><p className="mt-1 font-semibold">2</p></div>
              <div><p className="text-muted-foreground">Этаж</p><p className="mt-1 font-semibold">5 из 12</p></div>
            </div>
          </ScrollReveal>
        </section>

        <section id="developers" aria-labelledby="developers-heading" className="scroll-mt-8 border-y bg-card py-12 lg:py-16">
          <div className="page-container">
            <ScrollReveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-3"><h2 id="developers-heading">Застройщики</h2><p className="text-muted-foreground">Компании и их жилые комплексы — в одном месте.</p></div>
              <Link href="/catalog" className="text-sm font-semibold text-link underline-offset-4 hover:underline">Перейти в каталог →</Link>
            </ScrollReveal>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {demoDevelopers.map((name, index) => (
                <ScrollReveal key={name} delay={index * 0.06}><article className="overflow-hidden rounded-xl border bg-card transition-shadow duration-300 hover:shadow-lg hover:shadow-foreground/5">
                  <div className="relative flex aspect-16/10 items-center justify-center overflow-hidden bg-placeholder text-sm text-muted-foreground"><span aria-hidden="true" className="absolute bottom-0 left-8 h-3/5 w-1/4 border border-foreground/10 bg-card/25" /><span aria-hidden="true" className="absolute right-8 bottom-0 h-4/5 w-2/5 border border-foreground/10 bg-card/25" /><span className="relative rounded-full bg-card px-4 py-2 text-xs">Фото компании появится здесь</span></div>
                  <div className="space-y-4 p-5">
                    <div className="flex items-center gap-3">
                      <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary-muted text-xs font-semibold text-primary-muted-foreground">Лого</div>
                      <div><h3 className="text-lg font-bold">{name}</h3><p className="mt-1 text-sm text-muted-foreground">Демонстрационная компания</p></div>
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">Здесь появятся сведения о компании и её жилых комплексах.</p>
                    <p className="border-t pt-4 text-sm text-muted-foreground">Объекты пока не добавлены</p>
                  </div>
                </article></ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        <section id="map" aria-labelledby="map-heading" className="page-container scroll-mt-8 py-12 lg:py-16">
          <ScrollReveal className="mb-7 max-w-xl space-y-3"><h2 id="map-heading">Новостройки на карте</h2><p className="text-muted-foreground">Расположение жилых комплексов поможет сравнить районы и окружение.</p></ScrollReveal>
          <ScrollReveal className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-xl border bg-map-placeholder px-6 py-12 text-center sm:min-h-88">
            <p className="text-xl font-bold">Карта появится позже</p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">Поиск объектов на карте пока недоступен. Здесь будет отображаться расположение жилых комплексов.</p>
            <Button variant="outline" asChild><Link href="/map">Перейти к карте</Link></Button>
          </ScrollReveal>
        </section>
    </PublicPage>
  );
}
