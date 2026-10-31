import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicPage } from "@/components/layout/public-page";
import { AuthForm } from "@/components/auth/auth-form";
export const metadata: Metadata = {
  title: "Вход — Binora",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <PublicPage>
      <section className="page-container py-14 sm:py-20">
        <div className="mx-auto max-w-xl">
          <h1>Вход</h1>
          <p className="mt-4 mb-8 leading-7 text-muted-foreground">
            Войдите, чтобы управлять своим аккаунтом и просматривать баланс.
          </p>
          <Suspense fallback={<p>Загрузка…</p>}>
            <AuthForm mode="login" />
          </Suspense>
        </div>
      </section>
    </PublicPage>
  );
}
