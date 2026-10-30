"use client";

import { useState, type FormEvent } from "react";
import { authRequest, useAuth } from "./auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const { logout, logoutPending } = useAuth();
  const [error, setError] = useState("");
  async function leave() {
    setError("");
    try {
      await logout();
    } catch {
      setError("Не удалось выйти. Повторите попытку.");
    }
  }
  return (
    <div className="relative">
      <Button
        variant={compact ? "ghost" : "outline"}
        size={compact ? "sm" : "default"}
        onClick={() => void leave()}
        disabled={logoutPending}
        aria-busy={logoutPending}
      >
        {logoutPending ? "Выходим…" : "Выйти"}
      </Button>
      {error && (
        <p
          role="alert"
          className={
            compact
              ? "absolute top-full right-0 mt-3 w-64 rounded-lg border bg-card p-3 text-sm text-destructive shadow-sm"
              : "mt-3 text-sm text-destructive"
          }
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function DeleteAccount({
  owner,
  onDeleted,
}: {
  owner: boolean;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    setError("");
    try {
      await authRequest("account", "DELETE", { password });
      onDeleted();
    } catch (error) {
      setError(
        error instanceof Error && error.name !== "TimeoutError"
          ? error.message
          : "Не удалось удалить аккаунт. Проверьте подключение и повторите попытку.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="mt-8 border-t pt-7">
      <h2 className="text-lg">Удаление аккаунта</h2>
      <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
        {owner
          ? "Перед удалением передайте роль владельца другому пользователю. Это сохранит управление платформой."
          : "Аккаунт и все его сессии будут удалены без возможности восстановления. Компании и объекты недвижимости сохранятся."}
      </p>
      {!owner && (
        <Dialog
          open={open}
          onOpenChange={(value) => {
            if (!pending) {
              setOpen(value);
              setError("");
            }
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline" className="mt-4 text-destructive">
              Удалить аккаунт
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Удалить аккаунт?</DialogTitle>
              <DialogDescription>
                После удаления вы выйдете на всех устройствах. Email, пароль и
                баланс просмотров будут удалены. Восстановить аккаунт нельзя.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={remove} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="delete-password">Текущий пароль</Label>
                <Input
                  id="delete-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  minLength={9}
                  maxLength={128}
                  required
                  disabled={pending}
                />
              </div>
              <label className="flex items-start gap-3 text-sm leading-6">
                <input
                  type="checkbox"
                  required
                  disabled={pending}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                Я понимаю, что удаление нельзя отменить.
              </label>
              <p role="alert" className="text-sm leading-6 text-destructive">
                {error}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="destructive"
                  type="submit"
                  disabled={pending}
                  aria-busy={pending}
                >
                  {pending ? "Удаляем…" : "Удалить навсегда"}
                </Button>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={pending}>
                    Отмена
                  </Button>
                </DialogClose>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

export function TransferOwnership({
  onPendingChange,
  embedded = false,
}: { onPendingChange?: (value: boolean) => void; embedded?: boolean } = {}) {
  const { accept } = useAuth();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    onPendingChange?.(true);
    setError("");
    try {
      await authRequest("owner/transfer", "POST", {
        userId: String(data.get("userId")).trim(),
        password: data.get("password"),
      });
      accept(null);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Не удалось передать роль",
      );
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  return (
    <section
      className={embedded ? "space-y-5" : "mt-8 rounded-xl border bg-card p-6"}
    >
      {!embedded && <h2>Передача управления</h2>}
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Владелец у Binora один. Выбранный пользователь получит эту роль, а вы
        станете обычным пользователем. Оба аккаунта выйдут из системы.
      </p>
      <form onSubmit={transfer} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-owner-id">UUID нового владельца</Label>
          <Input
            id="new-owner-id"
            name="userId"
            required
            minLength={36}
            maxLength={36}
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="owner-password">Ваш текущий пароль</Label>
          <Input
            id="owner-password"
            name="password"
            type="password"
            autoComplete="current-password"
            minLength={9}
            maxLength={128}
            required
            disabled={pending}
          />
        </div>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            type="checkbox"
            required
            disabled={pending}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          Подтверждаю передачу прав владельца.
        </label>
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
        <Button
          type="submit"
          variant="outline"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Передаём…" : "Передать роль владельца"}
        </Button>
      </form>
    </section>
  );
}
