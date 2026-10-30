import { AuthProvider } from "@/components/auth/auth-provider";
import type { Metadata } from "next";
import { Onest } from "next/font/google";
import { MotionProvider } from "@/components/motion-provider";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const onest = Onest({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  variable: "--font-onest",
  display: "swap",
  fallback: ["Arial", "Helvetica", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Binora",
  description: "Квартиры в новостройках с просмотром планировки в 3D",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ru"
      className={`${onest.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <MotionProvider><AuthProvider>{children}</AuthProvider></MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
