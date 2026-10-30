"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  DeleteAccount,
  LogoutButton,
  TransferOwnership,
} from "./account-actions";
import { authRequest, useAuth } from "./auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const roles = {
  MEMBER: "Пользователь",
  ADMIN: "Администратор компании",
  OWNER: "Владелец платформы",
};
function AdminAssignment() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const id = String(data.get("userId")).trim();
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      setMessage("Укажите UUID пользователя");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      await authRequest(`admins/${id}`, "PUT", {
        developerId: String(data.get("developerId")).trim() || null,
      });
      setMessage("Назначение обновлено. Пользователю нужно войти снова.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Не удалось обновить назначение",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="mt-8 rounded-xl border bg-card p-6">
      <h2>Назначение администратора</h2>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Пока по UUID существующих пользователя и компании. Пустое поле компании
        отзывает роль Admin. Управление недвижимостью появится позже.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="userId">UUID пользователя</Label>
          <Input
            id="userId"
            name="userId"
            required
            maxLength={36}
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="developerId">UUID компании</Label>
          <Input
            id="developerId"
            name="developerId"
            maxLength={36}
            disabled={pending}
          />
        </div>
        <p role="status" className="text-sm leading-6">
          {message}
        </p>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Сохраняем…" : "Обновить назначение"}
        </Button>
      </form>
    </section>
  );
}

export function Profile() {
  const { state, reload, accept } = useAuth();
  const [deleted, setDeleted] = useState(false);
  if (state.status === "loading")
    return (
      <p role="status" className="text-muted-foreground">
        Проверяем сессию…
      </p>
    );
  if (state.status === "unavailable")
    return (
      <div className="space-y-4">
        <p role="alert">
          Не удалось проверить аккаунт. Сервис временно недоступен.
        </p>
        <Button variant="outline" onClick={() => void reload()}>
          Повторить
        </Button>
      </div>
    );
  if (!state.user)
    return (
      <div className="space-y-5">
        <p className="text-muted-foreground">
          {deleted
            ? "Аккаунт удалён. Все его сессии завершены."
            : "Войдите, чтобы увидеть профиль и баланс просмотров."}
        </p>
        <Button asChild>
          <Link href="/login">Войти</Link>
        </Button>
      </div>
    );
  const user = state.user;
  return (
    <>
      {user.role !== "MEMBER" && (
        <section
          aria-label="Ваши права доступа"
          className="mb-6 rounded-xl border bg-card px-6 py-5 sm:px-8"
        >
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Права доступа
          </p>
          <h2 className="mt-3 text-xl">
            {user.role === "OWNER"
              ? "Вы владелец Binora"
              : "Вы администратор компании"}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {user.role === "OWNER"
              ? "Вы назначаете администраторов и управляете их доступом. Управление объектами недвижимости появится следующим этапом."
              : "Ваш доступ связан с назначенной компанией. Данные других компаний закрыты. Кабинет управления объектами пока в разработке."}
          </p>
        </section>
      )}
      <section className="rounded-xl border bg-card p-6 sm:p-8">
        <dl className="space-y-5">
          <div>
            <dt className="text-sm text-muted-foreground">Email</dt>
            <dd className="mt-1 break-all font-semibold">{user.email}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Роль</dt>
            <dd className="mt-1">{roles[user.role]}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              Доступно 3D-просмотров
            </dt>
            <dd className="mt-1 text-3xl font-bold">{user.viewBalance}</dd>
          </div>
          {user.developerId && (
            <div>
              <dt className="text-sm text-muted-foreground">
                Назначенная компания
              </dt>
              <dd className="mt-1 break-all text-sm">{user.developerId}</dd>
            </div>
          )}
        </dl>
        <p className="mt-6 border-t pt-5 text-sm leading-6 text-muted-foreground">
          Учёт разблокировок 3D будет подключён на следующем этапе. Действующие
          разрешения пока не создаются.
        </p>
        <div className="mt-6">
          <LogoutButton />
        </div>
      </section>
      {user.role === "OWNER" && (
        <>
          <AdminAssignment />
          <TransferOwnership />
        </>
      )}
      <DeleteAccount
        owner={user.role === "OWNER"}
        onDeleted={() => {
          setDeleted(true);
          accept(null);
        }}
      />
    </>
  );
}
