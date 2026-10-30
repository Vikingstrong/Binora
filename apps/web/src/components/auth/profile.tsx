"use client";

import Link from "next/link";
import { useState } from "react";
import { DeleteAccount, LogoutButton } from "./account-actions";
import { useAuth } from "./auth-provider";
import { Button } from "@/components/ui/button";

const roles = {
  MEMBER: "Пользователь",
  ADMIN: "Администратор компании",
  OWNER: "Владелец платформы",
};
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
      {user.role === "ADMIN" && (
        <section
          aria-label="Ваши права доступа"
          className="mb-6 rounded-xl border bg-card px-6 py-5 sm:px-8"
        >
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Права доступа
          </p>
          <h2 className="mt-3 text-xl">Вы администратор компании</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Ваш доступ связан с назначенной компанией. Данные других компаний
            закрыты. Компания и её корпуса доступны в кабинете администратора.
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
