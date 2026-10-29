import type { ReactNode } from "react";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3">К основному содержимому</a>
      <SiteHeader />
      <main id="main" className="min-w-0 flex-1 md:pt-24">{children}</main>
      <SiteFooter />
    </>
  );
}
