"use client";
import Link from "next/link";
import { PhotoGallery } from "./photo-gallery";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ManagementPanel } from "./management-panel";
import { EntityCard } from "./entity-card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAuth } from "./auth-provider";
import { PropertyForm, type Company, type Project } from "./property-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
type Building = {
  id: string;
  projectId: string;
  name: string;
  floorsCount: number;
};
async function request(path: string, method = "GET", data?: unknown) {
  const response = await fetch(`/api/admin/${path}`, {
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
function BuildingForm({
  item,
  save,
  cancel,
  onPendingChange,
}: {
  item?: Building;
  save: (data: { name: string; floorsCount: number }) => Promise<void>;
  cancel: () => void;
  onPendingChange: (value: boolean) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    onPendingChange(true);
    setError("");
    try {
      await save({
        name: String(data.get("name")),
        floorsCount: Number(data.get("floorsCount")),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить корпус");
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset disabled={pending} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="building-name">Название корпуса</Label>
          <Input
            id="building-name"
            name="name"
            maxLength={120}
            required
            defaultValue={item?.name}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="building-floors">Этажность</Label>
          <Input
            id="building-floors"
            name="floorsCount"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            required
            defaultValue={item?.floorsCount}
          />
          <p className="text-sm text-muted-foreground">
            Количество этажей в корпусе. Записи этажей и квартир пока не
            создаются.
          </p>
        </div>
        <p
          role="alert"
          tabIndex={-1}
          ref={(node) => {
            if (error) node?.focus();
          }}
          className="text-sm text-destructive"
        >
          {error}
        </p>
        <div className="flex gap-3">
          <Button aria-busy={pending}>
            {pending ? "Сохраняем…" : "Сохранить корпус"}
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            Отмена
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
function Buildings({ project }: { project: Project }) {
  const [items, setItems] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<{ item?: Building } | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    void request(`projects/${project.id}/buildings`)
      .then((data) => {
        if (active) setItems(data as Building[]);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Не удалось загрузить корпуса",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.id, attempt]);
  async function save(data: { name: string; floorsCount: number }) {
    const result = (await request(
      `projects/${project.id}/buildings${editor?.item ? `/${editor.item.id}` : ""}`,
      editor?.item ? "PUT" : "POST",
      data,
    )) as Building;
    setItems((prev) =>
      [...prev.filter((b) => b.id !== result.id), result].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    setEditor(null);
    setNotice("Корпус сохранён.");
  }
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Корпуса</h2>
        <Button disabled={loading || !!error} onClick={() => setEditor({})}>
          Создать корпус
        </Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {loading && <p role="status">Загружаем корпуса…</p>}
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
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((b) => (
          <button
            key={b.id}
            id={`building-card-${b.id}`}
            onClick={() => setEditor({ item: b })}
            className="rounded-xl border bg-card p-5 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <span className="block break-words text-lg font-semibold">
              {b.name}
            </span>
            <span className="mt-2 block text-sm text-muted-foreground">
              Этажность: {b.floorsCount}
            </span>
            <span className="mt-5 block text-sm text-link">
              Редактировать корпус
            </span>
          </button>
        ))}
      </div>
      {!loading && !error && !items.length && (
        <p className="text-muted-foreground">Корпусов пока нет.</p>
      )}
      {editor && (
        <ManagementPanel
          title={editor.item ? editor.item.name : "Новый корпус"}
          description={project.name}
          close={() => setEditor(null)}
          returnFocusId={
            editor.item ? `building-card-${editor.item.id}` : undefined
          }
        >
          {({ setBusy }) => (
            <BuildingForm
              item={editor.item}
              save={save}
              cancel={() => setEditor(null)}
              onPendingChange={setBusy}
            />
          )}
        </ManagementPanel>
      )}
    </section>
  );
}
function Workspace() {
  const router = useRouter();
  const params = useSearchParams();
  const projectId = params.get("project");
  const edit = params.get("edit");
  const [company, setCompany] = useState<Company | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState("");
  const project = projects.find((p) => p.id === projectId);
  useEffect(() => {
    let active = true;
    void Promise.all([request("company"), request("projects")])
      .then(([c, p]) => {
        if (active) {
          setCompany(c as Company);
          setProjects(p as Project[]);
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Не удалось загрузить кабинет",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (loading) return <p role="status">Загружаем компанию…</p>;
  if (error)
    return (
      <div role="alert">
        <p>{error}</p>
        <Button
          onClick={() => {
            setError("");
            setLoading(true);
            setAttempt((n) => n + 1);
          }}
        >
          Повторить
        </Button>
      </div>
    );
  if (!company) return null;
  const close = () =>
    router.replace(project ? `/admin?project=${project.id}` : "/admin", {
      scroll: false,
    });
  return (
    <div className="space-y-7">
      <p className="text-muted-foreground">
        Управляйте данными своей компании, фотографиями и корпусами. Нажмите на
        карточку, чтобы открыть панель.
      </p>
      {notice && <p role="status">{notice}</p>}
      <EntityCard
        id={`company-card-${company.id}`}
        href="/admin?edit=company"
        title={company.name}
        status={company.publicationStatus}
        description="Ваша компания · данные и фотографии"
      />
      {project ? (
        <section className="space-y-5">
          <Link
            href="/admin"
            className="text-sm text-link hover:underline"
            scroll={false}
          >
            Все ЖК компании
          </Link>
          <EntityCard
            id={`project-card-${project.id}`}
            href={`/admin?project=${project.id}&edit=project`}
            title={project.name}
            description={`${project.city} · ${project.address}`}
            status={project.publicationStatus}
          />
          <Buildings key={project.id} project={project} />
        </section>
      ) : (
        <section className="space-y-5">
          <h2>Жилые комплексы</h2>
          {projectId && (
            <p role="alert">ЖК не найден в назначенной компании.</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((p) => (
              <EntityCard
                key={p.id}
                id={`project-card-${p.id}`}
                href={`/admin?project=${p.id}&edit=project`}
                title={p.name}
                description={`${p.city} · ${p.address}`}
                status={p.publicationStatus}
              />
            ))}
          </div>
          {!projects.length && (
            <p className="text-muted-foreground">
              ЖК пока нет. Обратитесь к владельцу платформы.
            </p>
          )}
        </section>
      )}
      {edit === "company" && (
        <ManagementPanel
          title={company.name}
          description="Управление своей компанией"
          close={close}
          returnFocusId={`company-card-${company.id}`}
        >
          {({ busy, setBusy }) => (
            <Tabs defaultValue="data" className="gap-5">
              <TabsList>
                <TabsTrigger value="data" disabled={busy}>
                  Данные
                </TabsTrigger>
                <TabsTrigger value="photos" disabled={busy}>
                  Фотографии
                </TabsTrigger>
              </TabsList>
              <TabsContent value="data">
                <PropertyForm
                  embedded
                  item={company}
                  onPendingChange={setBusy}
                  save={async (data) => {
                    setCompany(
                      (await request("company", "PUT", data)) as Company,
                    );
                    setNotice("Компания сохранена.");
                  }}
                  cancel={close}
                />
              </TabsContent>
              <TabsContent value="photos">
                <PhotoGallery
                  embedded
                  kind="developers"
                  id={company.id}
                  name={company.name}
                  onPendingChange={setBusy}
                />
              </TabsContent>
            </Tabs>
          )}
        </ManagementPanel>
      )}
      {edit === "project" && project && (
        <ManagementPanel
          title={project.name}
          description="Фотографии ЖК и управление корпусами. Основные данные ЖК изменяет владелец платформы."
          close={close}
          returnFocusId={`project-card-${project.id}`}
        >
          {({ busy, setBusy }) => (
            <Tabs defaultValue="photos" className="gap-5">
              <TabsList>
                <TabsTrigger value="photos" disabled={busy}>
                  Фотографии
                </TabsTrigger>
                <TabsTrigger value="info" disabled={busy}>
                  Информация
                </TabsTrigger>
              </TabsList>
              <TabsContent value="photos">
                <PhotoGallery
                  embedded
                  kind="projects"
                  id={project.id}
                  name={project.name}
                  onPendingChange={setBusy}
                />
              </TabsContent>
              <TabsContent value="info">
                <p className="text-muted-foreground">
                  {project.city} · {project.address}
                </p>
                <p className="mt-4 whitespace-pre-wrap break-words leading-7">
                  {project.description || "Описание пока не заполнено."}
                </p>
                <Link
                  href={`/projects/${project.id}`}
                  prefetch={false}
                  className="mt-4 inline-block text-sm text-link hover:underline"
                >
                  Публичная страница
                </Link>
              </TabsContent>
              <div className="border-t pt-5">
                <Button variant="outline" disabled={busy} onClick={close}>
                  Управлять корпусами
                </Button>
              </div>
            </Tabs>
          )}
        </ManagementPanel>
      )}
    </div>
  );
}
export function AdminDashboard() {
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
  if (state.user.role !== "ADMIN" || !state.user.developerId)
    return (
      <p role="alert">Кабинет доступен администратору назначенной компании.</p>
    );
  return <Workspace key={`${state.user.id}:${state.user.developerId}`} />;
}
