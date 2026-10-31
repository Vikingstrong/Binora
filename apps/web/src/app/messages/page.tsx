import { Suspense } from "react";
import { PublicPage } from "@/components/layout/public-page";
import { Messages } from "@/components/messages/messages";
export const metadata = {
  title: "Сообщения — Binora",
  robots: { index: false, follow: false },
};
async function Content({
  searchParams,
}: {
  searchParams: Promise<{ apartment?: string; project?: string }>;
}) {
  const { apartment, project } = await searchParams;
  return (
    <Messages
      projectId={
        typeof project === "string" && /^[0-9a-f-]{36}$/i.test(project)
          ? project
          : undefined
      }
      apartmentId={
        typeof apartment === "string" && /^[0-9a-f-]{36}$/i.test(apartment)
          ? apartment
          : undefined
      }
    />
  );
}
export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ apartment?: string; project?: string }>;
}) {
  return (
    <PublicPage>
      <section className="page-container py-12">
        <Suspense fallback={<p role="status">Загрузка…</p>}>
          <Content searchParams={searchParams} />
        </Suspense>
      </section>
    </PublicPage>
  );
}
