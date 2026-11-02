import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/layout/public-page";
import { ApartmentViewer } from "@/components/viewer/apartment-viewer";
export const metadata = { title: "3D-просмотр квартиры — Binora", robots: { index: false, follow: false } };
async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) notFound();
  return <ApartmentViewer key={id} apartmentId={id} />;
}
export default function ViewerPage(props: { params: Promise<{ id: string }> }) {
  return <PublicPage><section className="mx-auto max-w-6xl space-y-5 px-4 py-10"><h1 className="text-3xl font-semibold">Просмотр квартиры в 3D</h1><Suspense fallback={<p role="status">Загрузка…</p>}><Content {...props} /></Suspense></section></PublicPage>;
}
