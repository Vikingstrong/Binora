import { DashboardLanding } from "@/components/dashboard/page";
export const metadata = {
  title: "Кабинет администратора — Binora",
  robots: { index: false, follow: false },
};
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <DashboardLanding role="ADMIN" searchParams={searchParams} />;
}
