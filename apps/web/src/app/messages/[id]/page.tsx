import { Suspense } from "react";
import { PublicPage } from "@/components/layout/public-page";
import { Messages } from "@/components/messages/messages";
import { notFound } from "next/navigation";
export const metadata = {
  title: "Переписка — Binora",
  robots: { index: false, follow: false },
};
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <Messages id={id} />;
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PublicPage>
      <section className="page-container py-12">
        <Suspense fallback={<p role="status">Загрузка…</p>}>
          <Content params={params} />
        </Suspense>
      </section>
    </PublicPage>
  );
}
