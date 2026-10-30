import type { Metadata } from "next";
import { PublicPage } from "@/components/layout/public-page";
import { Profile } from "@/components/auth/profile";
export const metadata: Metadata = {
  title: "Мой профиль — Binora",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <div className="mx-auto max-w-xl">
          <h1>Мой профиль</h1>
          <p className="mt-4 mb-8 leading-7 text-muted-foreground">
            Аккаунт и доступные просмотры.
          </p>
          <Profile />
        </div>
      </section>
    </PublicPage>
  );
}
