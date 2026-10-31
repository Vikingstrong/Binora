"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "@/components/auth/account-actions";
import { useAuth } from "@/components/auth/auth-provider";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const navigation = [
  { label: "Главная", href: "/" },
  { label: "Каталог", href: "/catalog" },
  { label: "Карта", href: "/map" },
];

function SignInButton() {
  const { state } = useAuth();
  if (state.status === "loading")
    return (
      <Button
        size="sm"
        disabled
        className="rounded-full px-5"
        aria-label="Проверяем аккаунт"
      >
        Аккаунт
      </Button>
    );
  const authenticated = state.status === "authenticated";
  return (
    <div className="flex items-center gap-2">
      <Button size="sm" className="rounded-full px-5" asChild>
        <Link
          href={
            authenticated || state.status === "unavailable"
              ? "/profile"
              : "/login"
          }
        >
          {authenticated
            ? "Профиль"
            : state.status === "unavailable"
              ? "Аккаунт"
              : "Войти"}
        </Link>
      </Button>
      {authenticated && <LogoutButton compact />}
    </div>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const { state } = useAuth();
  const roleLinks =
    state.user?.role === "OWNER"
      ? [...navigation, { label: "Кабинет", href: "/owner/companies" }]
      : state.user?.role === "ADMIN"
        ? [...navigation, { label: "Кабинет", href: "/admin/company" }]
        : navigation;
  const links = state.user
    ? [...roleLinks, { label: "Сообщения", href: "/messages" }]
    : roleLinks;
  return (
    <header className="relative z-40 border-b bg-card lg:fixed lg:top-5 lg:mx-auto lg:max-w-[76rem] lg:inset-x-8 lg:rounded-full lg:border lg:bg-card/85 lg:shadow-lg lg:shadow-foreground/5 lg:backdrop-blur-xl">
      <div className="flex h-18 items-center justify-between gap-4 px-5 lg:h-16 lg:px-6">
        <Link
          href="/"
          aria-label="Binora — главная"
          className="text-2xl font-extrabold tracking-tight text-primary"
        >
          Binora<span className="text-foreground">.</span>
        </Link>
        <nav
          aria-label="Основная навигация"
          className="hidden items-center gap-1 rounded-full bg-secondary/60 p-1 lg:flex"
        >
          {links.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              aria-current={
                pathname === href ||
                (href.startsWith("/owner") && pathname.startsWith("/owner")) ||
                (href.startsWith("/admin") && pathname.startsWith("/admin"))
                  ? "page"
                  : undefined
              }
              className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <div className="hidden lg:block">
            <SignInButton />
          </div>
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Открыть меню"
                className="lg:hidden"
              >
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Binora</SheetTitle>
                <SheetDescription>
                  Найдите свою квартиру в новостройке.
                </SheetDescription>
              </SheetHeader>
              <nav
                aria-label="Мобильная навигация"
                className="flex flex-col gap-2 px-4"
              >
                {links.map(({ label, href }) => (
                  <SheetClose asChild key={href}>
                    <Link
                      href={href}
                      aria-current={
                        pathname === href ||
                        (href.startsWith("/owner") &&
                          pathname.startsWith("/owner")) ||
                        (href.startsWith("/admin") &&
                          pathname.startsWith("/admin"))
                          ? "page"
                          : undefined
                      }
                      className="rounded-lg px-3 py-3 font-semibold hover:bg-accent aria-[current=page]:bg-accent"
                    >
                      {label}
                    </Link>
                  </SheetClose>
                ))}
              </nav>
              <div className="border-t p-5">
                <SignInButton />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
