import { Suspense } from "react";
import { connection } from "next/server";
import { PublicPage } from "@/components/layout/public-page";
import { SavedWallEditor } from "@/components/geometry/saved-wall-editor";
type Props = { params: Promise<{ buildingId: string; planId: string }> };
async function Project({ params }: Props) {
  await connection();
  const { buildingId, planId } = await params;
  return <SavedWallEditor key={`${buildingId}/${planId}`} buildingId={buildingId} planId={planId} />;
}
export default function SavedEditorPage(props: Props) {
  return <PublicPage><section className="mx-auto max-w-6xl space-y-5 px-4 py-10"><h1 className="text-3xl font-semibold">Редактор типовой планировки</h1><Suspense fallback={<p role="status">Загрузка проекта…</p>}><Project {...props} /></Suspense></section></PublicPage>;
}
