"use client";
import { PhotoGallery } from "./photo-gallery";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ManagementPanel } from "./management-panel";
import { EntityCard } from "./entity-card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { authRequest, useAuth, type CurrentUser } from "./auth-provider";
import { TransferOwnership } from "./account-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PropertyForm, type Company, type Project } from "./property-form";
type User = CurrentUser & { isActive: boolean };
async function request(path: string, method = "GET", data?: unknown) {
  const response = await fetch(`/api/owner/${path}`, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Binora-Request": "1" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(16000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result?.error?.message ?? "Не удалось выполнить запрос");
  return result;
}
function Assignment({
  user,
  companies,
  updated,
  onPendingChange,
}: {
  user: User;
  companies: Company[];
  updated: () => Promise<void>;
  onPendingChange?: (value: boolean) => void;
}) {
  const [company, setCompany] = useState(user.developerId ?? "none");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setPending(true);
    onPendingChange?.(true);
    setMessage("");
    try {
      await authRequest(`admins/${user.id}`, "PUT", {
        developerId: company === "none" ? null : company,
      });
      setMessage("Сохранено. Права действуют без повторного входа.");
      await updated();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select value={company} onValueChange={setCompany} disabled={pending}>
          <SelectTrigger
            aria-label={`Компания администратора ${user.email}`}
            className="w-full sm:w-64"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Без роли Admin</SelectItem>
            {companies.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || company === (user.developerId ?? "none")}
          aria-busy={pending}
          onClick={() => void save()}
        >
          {pending ? "Сохраняем…" : "Применить"}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {message}
      </p>
    </div>
  );
}
function Projects({
  company,
  projectId,
  changed,
}: {
  company: Company;
  projectId: string | null;
  changed: () => void;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const base = `/owner?company=${company.id}`;
  const selected = projects.find((p) => p.id === projectId);
  useEffect(() => {
    let active = true;
    void request(`developers/${company.id}/projects`)
      .then((data) => {
        if (active) setProjects(data as Project[]);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Не удалось загрузить ЖК");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [company.id, attempt]);
  const close = () => router.replace(base, { scroll: false });
  async function save(data: Record<string, string>) {
    const result = (await request(
      `developers/${company.id}/projects${selected ? `/${selected.id}` : ""}`,
      selected ? "PUT" : "POST",
      data,
    )) as Project;
    setProjects((prev) =>
      [...prev.filter((p) => p.id !== result.id), result].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    setCreating(false);
    setNotice("Жилой комплекс сохранён.");
    changed();
    router.replace(`${base}&project=${result.id}`, { scroll: false });
  }
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Жилые комплексы</h2>
        <Button disabled={loading || !!error} onClick={() => setCreating(true)}>
          Создать ЖК
        </Button>
      </div>
      <p role="status" className="text-sm">
        {notice}
      </p>
      {loading && <p role="status">Загружаем ЖК…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setLoading(true);
              setAttempt((n) => n + 1);
            }}
          >
            Повторить
          </Button>
        </div>
      )}
      {!loading && !error && (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <EntityCard
              key={p.id}
              id={`project-card-${p.id}`}
              href={`${base}&project=${p.id}`}
              title={p.name}
              description={`${p.city} · ${p.address}`}
              status={p.publicationStatus}
            />
          ))}
          {!projects.length && (
            <p className="text-muted-foreground">
              ЖК пока нет. Создайте первый объект компании.
            </p>
          )}
        </div>
      )}
      {projectId && !loading && !error && !selected && (
        <p role="alert">ЖК не найден в этой компании.</p>
      )}
      {(creating || selected) && (
        <ManagementPanel
          key={selected?.id ?? "new"}
          title={selected ? selected.name : "Новый жилой комплекс"}
          description={company.name}
          close={() => {
            setCreating(false);
            close();
          }}
          returnFocusId={selected ? `project-card-${selected.id}` : undefined}
        >
          {({ busy, setBusy }) => (
            <Tabs defaultValue="data" className="gap-5">
              <TabsList>
                <TabsTrigger value="data" disabled={busy}>
                  Данные
                </TabsTrigger>
                {selected && (
                  <TabsTrigger value="photos" disabled={busy}>
                    Фотографии
                  </TabsTrigger>
                )}
              </TabsList>
              <TabsContent value="data">
                <PropertyForm
                  embedded
                  item={selected}
                  project
                  onPendingChange={setBusy}
                  save={save}
                  cancel={() => {
                    setCreating(false);
                    close();
                  }}
                />
                {selected && (
                  <Link
                    className="mt-5 inline-block text-sm text-link hover:underline"
                    href={`/projects/${selected.id}`}
                    prefetch={false}
                  >
                    Открыть публичную страницу
                  </Link>
                )}
              </TabsContent>
              {selected && (
                <TabsContent value="photos">
                  <PhotoGallery
                    embedded
                    kind="projects"
                    id={selected.id}
                    name={selected.name}
                    onPendingChange={setBusy}
                  />
                </TabsContent>
              )}
            </Tabs>
          )}
        </ManagementPanel>
      )}
    </section>
  );
}
function Workspace() {
  const router = useRouter();
  const params = useSearchParams();
  const companyId = params.get("company");
  const projectId = params.get("project");
  const editCompany = params.get("edit") === "company";
  const [tab, setTab] = useState("companies");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [person, setPerson] = useState<User | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const company = companies.find((c) => c.id === companyId);
  useEffect(() => {
    let active = true;
    void Promise.all([request("developers"), request("users")])
      .then(([c, u]) => {
        if (active) {
          setCompanies(c as Company[]);
          setUsers(u as User[]);
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Не удалось загрузить данные",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  async function saveCompany(data: Record<string, string>) {
    const result = (await request(
      `developers${company ? `/${company.id}` : ""}`,
      company ? "PUT" : "POST",
      data,
    )) as Company;
    setCompanies((prev) =>
      [...prev.filter((c) => c.id !== result.id), result].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    setCreating(false);
    setNotice("Компания сохранена.");
    router.replace(`/owner?company=${result.id}&edit=company`, {
      scroll: false,
    });
  }
  const closeCompany = () => {
    setCreating(false);
    router.replace(company ? `/owner?company=${company.id}` : "/owner", {
      scroll: false,
    });
  };
  return (
    <div className="space-y-7">
      <p className="max-w-2xl text-muted-foreground">
        Компании, жилые комплексы и доступ администраторов. Откройте карточку,
        чтобы перейти к управлению.
      </p>
      <nav aria-label="Разделы кабинета" className="flex flex-wrap gap-2">
        {[
          ["companies", "Недвижимость"],
          ["users", "Пользователи"],
          ["settings", "Управление"],
        ].map(([key, label]) => (
          <Button
            key={key}
            variant={tab === key ? "default" : "outline"}
            onClick={() => {
              setTab(key);
              setNotice("");
            }}
          >
            {label}
          </Button>
        ))}
      </nav>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {loading && <p role="status">Загружаем данные…</p>}
      {error && (
        <div role="alert" className="space-y-3">
          <p>{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setLoading(true);
              setAttempt((n) => n + 1);
            }}
          >
            Повторить
          </Button>
        </div>
      )}
      {tab === "companies" && !loading && !error && (
        <>
          {company ? (
            <>
              <Link
                href="/owner"
                className="text-sm text-link hover:underline"
                scroll={false}
              >
                Все компании
              </Link>
              <EntityCard
                id={`company-card-${company.id}`}
                href={`/owner?company=${company.id}&edit=company`}
                title={company.name}
                status={company.publicationStatus}
                description="Данные застройщика и фотографии"
              />
              <Projects
                key={company.id}
                company={company}
                projectId={editCompany ? null : projectId}
                changed={() => setNotice("Изменения сохранены.")}
              />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2>Компании-застройщики</h2>
                <Button onClick={() => setCreating(true)}>
                  Создать компанию
                </Button>
              </div>
              {companyId && <p role="alert">Компания не найдена.</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {companies.map((c) => (
                  <EntityCard
                    key={c.id}
                    id={`company-card-${c.id}`}
                    href={`/owner?company=${c.id}&edit=company`}
                    title={c.name}
                    status={c.publicationStatus}
                    description="Данные компании, фотографии и жилые комплексы"
                  />
                ))}
                {!companies.length && (
                  <p className="text-muted-foreground">Компаний пока нет.</p>
                )}
              </div>
            </>
          )}
          {(creating || (company && editCompany)) && (
            <ManagementPanel
              key={company?.id ?? "new-company"}
              title={company ? company.name : "Новая компания"}
              description="Данные застройщика и публикация"
              close={closeCompany}
              returnFocusId={company ? `company-card-${company.id}` : undefined}
            >
              {({ busy, setBusy }) => (
                <Tabs defaultValue="data" className="gap-5">
                  <TabsList>
                    <TabsTrigger value="data" disabled={busy}>
                      Данные
                    </TabsTrigger>
                    {company && (
                      <TabsTrigger value="photos" disabled={busy}>
                        Фотографии
                      </TabsTrigger>
                    )}
                  </TabsList>
                  <TabsContent value="data">
                    <PropertyForm
                      embedded
                      item={company}
                      onPendingChange={setBusy}
                      save={saveCompany}
                      cancel={closeCompany}
                    />
                    {company && (
                      <div className="mt-6 flex flex-wrap gap-4 border-t pt-5">
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={closeCompany}
                        >
                          ЖК компании
                        </Button>
                        <Link
                          href={`/developers/${company.id}`}
                          className="self-center text-sm text-link hover:underline"
                          prefetch={false}
                        >
                          Публичная страница
                        </Link>
                      </div>
                    )}
                  </TabsContent>
                  {company && (
                    <TabsContent value="photos">
                      <PhotoGallery
                        embedded
                        kind="developers"
                        id={company.id}
                        name={company.name}
                        onPendingChange={setBusy}
                      />
                    </TabsContent>
                  )}
                </Tabs>
              )}
            </ManagementPanel>
          )}
        </>
      )}
      {tab === "users" && !loading && !error && (
        <>
          <div className="space-y-2">
            <Label htmlFor="user-search">Поиск по email или ID</Label>
            <Input
              id="user-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {users
              .filter((u) =>
                `${u.email} ${u.id}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((u) => (
                <button
                  key={u.id}
                  id={`user-card-${u.id}`}
                  onClick={() => setPerson(u)}
                  className="rounded-xl border bg-card p-5 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  <span className="block break-all font-semibold">
                    {u.email}
                  </span>
                  <span className="mt-2 block text-sm text-muted-foreground">
                    {u.role === "OWNER"
                      ? "Владелец платформы"
                      : u.role === "ADMIN"
                        ? "Администратор"
                        : "Пользователь"}
                  </span>
                </button>
              ))}
          </div>
          {!users.some((u) =>
            `${u.email} ${u.id}`.toLowerCase().includes(search.toLowerCase()),
          ) && <p>Пользователи не найдены.</p>}
          {person && (
            <ManagementPanel
              title={person.email}
              description="Доступ пользователя"
              close={() => setPerson(null)}
              returnFocusId={`user-card-${person.id}`}
            >
              {({ setBusy }) => (
                <div className="space-y-5">
                  <p className="break-all text-sm text-muted-foreground">
                    ID: {person.id}
                  </p>
                  <p>
                    Просмотров: {person.viewBalance} ·{" "}
                    {person.isActive ? "Активен" : "Неактивен"}
                  </p>
                  {person.role !== "OWNER" && person.isActive && (
                    <Assignment
                      user={person}
                      companies={companies}
                      onPendingChange={setBusy}
                      updated={async () => {
                        setUsers((await request("users")) as User[]);
                      }}
                    />
                  )}
                </div>
              )}
            </ManagementPanel>
          )}
        </>
      )}
      {tab === "settings" && (
        <section className="space-y-4 rounded-xl border bg-card p-6">
          <h2>Управление платформой</h2>
          <p className="text-muted-foreground">
            Передача роли владельца другому активному аккаунту.
          </p>
          <Button variant="outline" onClick={() => setTransfer(true)}>
            Передать управление
          </Button>
          {transfer && (
            <ManagementPanel
              title="Передача управления"
              description="Подтверждение текущим паролем"
              close={() => setTransfer(false)}
            >
              {({ setBusy }) => (
                <TransferOwnership embedded onPendingChange={setBusy} />
              )}
            </ManagementPanel>
          )}
        </section>
      )}
    </div>
  );
}
export function OwnerDashboard() {
  const { state, reload } = useAuth();
  if (state.status === "loading") return <p role="status">Проверяем доступ…</p>;
  if (state.status === "unavailable")
    return (
      <div>
        <p role="alert">Не удалось проверить доступ.</p>
        <Button onClick={() => void reload()}>Повторить</Button>
      </div>
    );
  if (!state.user)
    return (
      <p>
        Для входа в кабинет{" "}
        <Link className="underline" href="/login">
          войдите в аккаунт
        </Link>
        .
      </p>
    );
  if (state.user.role !== "OWNER")
    return <p role="alert">Кабинет доступен только владельцу платформы.</p>;
  return <Workspace key={state.user.id} />;
}
