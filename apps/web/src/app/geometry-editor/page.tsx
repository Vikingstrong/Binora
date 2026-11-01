import { PublicPage } from "@/components/layout/public-page";
import { WallEditor } from "@/components/geometry/wall-editor";

export default function GeometryEditorPage() {
  return <PublicPage><section className="mx-auto max-w-6xl space-y-5 px-4 py-10">
    <h1 className="text-3xl font-semibold">Редактор стен</h1>
    <p className="max-w-2xl text-muted-foreground">Загрузите план, задайте известный размер и обведите стены по их средней линии. Можно начать с пустого листа и точных размеров.</p>
    <WallEditor />
  </section></PublicPage>;
}
