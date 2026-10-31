import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { PublicPage } from "@/components/layout/public-page";
import { DashboardWorkspace } from "./workspace";
import {
  legacyDashboardDestination,
  parseDashboardRoute,
  type DashboardRole,
} from "./paths";
async function RouteContent({
  role,
  params,
}: {
  role: DashboardRole;
  params: Promise<{ path: string[] }>;
}) {
  await connection();
  const { path } = await params;
  const route = parseDashboardRoute(role, path);
  if (!route) notFound();
  return <DashboardWorkspace role={role} route={route} />;
}
export function DashboardPage({
  role,
  params,
}: {
  role: DashboardRole;
  params: Promise<{ path: string[] }>;
}) {
  return (
    <PublicPage>
      <section className="page-container py-10 sm:py-14">
        <Suspense fallback={<p role="status">Загружаем кабинет…</p>}>
          <RouteContent role={role} params={params} />
        </Suspense>
      </section>
    </PublicPage>
  );
}
async function Landing({
  role,
  searchParams,
}: {
  role: DashboardRole;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  return redirect(legacyDashboardDestination(role, await searchParams));
}
export function DashboardLanding(props: {
  role: DashboardRole;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<p role="status">Открываем кабинет…</p>}>
      <Landing {...props} />
    </Suspense>
  );
}
