import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="w-full border-t border-footer-foreground/15 bg-footer text-footer-foreground">
      <div className="page-container pt-14 pb-6 sm:pt-20">
        <div className="grid gap-10 pb-14 sm:grid-cols-[1fr_auto] sm:gap-20">
          <div className="max-w-md">
            <Link href="/" className="text-4xl font-extrabold tracking-tight">Binora.</Link>
            <p className="mt-5 max-w-sm text-base leading-7 text-footer-foreground/75">Знакомство с будущей квартирой начинается с её планировки.</p>
          </div>
          <nav aria-label="Навигация в подвале" className="min-w-44">
            <p className="mb-5 text-xs font-semibold tracking-widest text-footer-foreground/60 uppercase">Разделы</p>
            <div className="flex flex-col items-start gap-4 text-sm font-medium">
              <Link href="/" className="hover:underline underline-offset-4">Главная</Link>
              <Link href="/catalog" className="hover:underline underline-offset-4">Каталог</Link>
              <Link href="/map" className="hover:underline underline-offset-4">Карта</Link>
            </div>
          </nav>
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-footer-foreground/20 pt-6 text-xs leading-5 text-footer-foreground/65 sm:flex-row">
          <p>© 2026 Binora</p><p>Демонстрационный макет. Компании и изображения условные.</p>
        </div>
      </div>
    </footer>
  );
}
