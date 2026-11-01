import Link from "next/link";
import { PublicPage } from "@/components/layout/public-page";
import { WallPreview } from "@/components/geometry/wall-preview";

export default function GeometryDemoPage() {
  return (
    <PublicPage>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-10">
        <p className="text-sm text-muted-foreground">Демонстрационная планировка</p>
        <h1 className="text-3xl font-semibold">Первый просмотр стен в 3D</h1>
        <p className="max-w-2xl text-muted-foreground">
          Комната 4 × 3 м по средним линиям стен, перегородка и диагональная стена.
          Это учебный пример, а не реальная квартира. Высота основных стен — 2,8 м.
        </p>
        <Link className="inline-block text-link underline" href="/geometry-editor">Открыть редактор стен</Link>
        <WallPreview />
        <p className="text-sm text-muted-foreground">
          Стены пока соединяются с перекрытием. Проёмы и прогулка внутри появятся на следующих этапах.
        </p>
      </section>
    </PublicPage>
  );
}
