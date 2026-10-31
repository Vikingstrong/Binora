import { DashboardPage } from "@/components/dashboard/page";
export const metadata = {
  title: "Кабинет администратора — Binora",
  robots: { index: false, follow: false },
};
export default function Page({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  return <DashboardPage role="ADMIN" params={params} />;
}
