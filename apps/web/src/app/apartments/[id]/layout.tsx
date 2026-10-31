import type { ReactNode } from "react";
import { PublicPage } from "@/components/layout/public-page";

export default function ApartmentLayout({ children }: { children: ReactNode }) {
  return <PublicPage>{children}</PublicPage>;
}
