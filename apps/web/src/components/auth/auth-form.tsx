"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authRequest, useAuth, type CurrentUser } from "./auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { state, accept } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const register = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setError("");
    try {
      const user = (await authRequest(mode, "POST", {
        email: fields.get("email"),
        password: fields.get("password"),
      })) as CurrentUser;
      form.reset();
      accept(user);
      router.replace("/profile");
    } catch (error) {
      setError(
        error instanceof Error &&
          !["TimeoutError", "TypeError"].includes(error.name)
          ? error.message
          : "Сервис недоступен. Попробуйте позже.",
      );
    } finally {
      setPending(false);
    }
  }
  if (state.status === "authenticated")
    return (
      <div className="space-y-5">
        <p>Вход уже выполнен.</p>
        <Button asChild>
          <Link href="/profile">Перейти в профиль</Link>
        </Button>
      </div>
    );
  return (
    <form
      onSubmit={submit}
      className="space-y-5"
      aria-label={register ? "Регистрация" : "Вход"}
    >
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Пароль</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          minLength={9}
          maxLength={128}
          required
          disabled={pending}
          aria-describedby="password-help"
        />
        <p
          id="password-help"
          className="text-sm leading-6 text-muted-foreground"
        >
          От 9 до 128 символов. Можно использовать длинную фразу.
        </p>
      </div>
      <p role="alert" className="text-sm leading-6 text-destructive">
        {error}
      </p>
      <Button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="w-full"
      >
        {pending ? "Подождите…" : register ? "Создать аккаунт" : "Войти"}
      </Button>
      <p className="text-sm text-muted-foreground">
        {register ? "Уже есть аккаунт?" : "Нет аккаунта?"}{" "}
        <Link
          href={register ? "/login" : "/register"}
          className="font-medium text-link underline underline-offset-4"
        >
          {register ? "Войти" : "Зарегистрироваться"}
        </Link>
      </p>
    </form>
  );
}
