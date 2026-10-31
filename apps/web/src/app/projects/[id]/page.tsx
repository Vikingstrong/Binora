import { ProjectApartments } from '@/components/project-apartments';
import { Suspense } from "react";
import { connection } from "next/server";
import { PublicPage } from "@/components/layout/public-page";
import { Publications } from "@/components/publications";
export const metadata = { title: "Жилой комплекс — Binora" };
async function Details({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  return <><Publications mode="project" id={id} /><ProjectApartments projectId={id} /></>;
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <Suspense fallback={<p role="status">Загружаем…</p>}>
          <Details params={params} />
        </Suspense>
      </section>
    </PublicPage>
  );
}
