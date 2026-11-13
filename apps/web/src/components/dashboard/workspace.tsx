"use client";
import { ProjectEnvironmentEditor } from "./project-environment";
import { HomepageCompanies } from "./homepage-companies";
import { ConstructionEditor } from "./construction-editor";
import Link from "next/link";
import { CompanyProfileForm } from "./company-profile-form";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAuth } from "../auth/auth-provider";
import {
  PropertyForm,
  type Company,
  type Project,
  type PropertyData,
} from "../auth/property-form";
import { PhotoGallery } from "../auth/photo-gallery";
import { EntityCard } from "../auth/entity-card";
import { ManagementPanel } from "../auth/management-panel";
import { TransferOwnership } from "../auth/account-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Assignment, type DashboardUser } from "./user-assignment";
import { Buildings } from "./building-manager";
import { dashboardRequest } from "./request";
import { useResource } from "./use-resource";
import { PublicationCard } from "./publication-card";
import type { DashboardRole, DashboardRoute } from "./paths";
type Crumb = { label: string; href?: string };
function PageHeading({
  title,
  description,
  crumbs,
  children,
}: {
  title: string;
  description?: string;
  crumbs: Crumb[];
  children?: ReactNode;
}) {
  return (
    <header className="space-y-5">
      <nav aria-label="Путь к объекту">
        <ol className="flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {crumbs.map((c, i) => (
            <li key={`${c.label}-${i}`} className="flex min-w-0 gap-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {c.href ? (
                <Link
                  href={c.href}
                  prefetch={false}
                  className="break-words hover:text-foreground hover:underline"
                >
                  {c.label}
                </Link>
              ) : (
                <span
                  aria-current="page"
                  className="break-words text-foreground"
                >
                  {c.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-3">
          <h1 className="break-words text-3xl sm:text-4xl">{title}</h1>
          {description && (
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
    </header>
  );
}
function SectionNav({
  links,
}: {
  links: { label: string; href: string; active: boolean }[];
}) {
  return (
    <nav aria-label="Разделы объекта" className="flex flex-wrap gap-1 border-b">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          prefetch={false}
          aria-current={link.active ? "page" : undefined}
          className="border-b-2 border-transparent px-3 py-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
function Failure({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="space-y-4 rounded-xl border bg-card p-6">
      <p>{message}</p>
      <Button variant="outline" onClick={retry}>
        Повторить
      </Button>
    </div>
  );
}
function Shell({
  role,
  children,
}: {
  role: DashboardRole;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const links =
    role === "OWNER"
      ? [
          { label: "Компании", href: "/owner/companies" },
          { label: "Пользователи", href: "/owner/users" },
          { label: "Настройки платформы", href: "/owner/settings" },
        ]
      : [
          { label: "Моя компания", href: "/admin/company" },
          { label: "Жилые комплексы", href: "/admin/projects" },
        ];
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-28">
        <p className="text-sm font-semibold">
          Кабинет {role === "OWNER" ? "владельца" : "администратора"}
        </p>
        <nav
          aria-label="Навигация кабинета"
          className="flex flex-wrap gap-1 rounded-xl border bg-card p-2 lg:flex-col"
        >
          {[...links, { label: "Сообщения", href: "/messages" }].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch={false}
              aria-current={pathname.startsWith(l.href) ? "page" : undefined}
              className="rounded-lg px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/catalog"
          className="inline-block px-3 text-sm text-link hover:underline"
        >
          Посмотреть сайт
        </Link>
      </aside>
      <div className="min-w-0 space-y-7">{children}</div>
    </div>
  );
}
function CompanyList() {
  const { data, error, loading, retry } = useResource<[Company[]]>([
    "owner/developers",
  ]);
  return (
    <>
      <PageHeading
        title="Компании"
        description="Создавайте застройщиков и управляйте их жилыми комплексами."
        crumbs={[{ label: "Кабинет" }, { label: "Компании" }]}
      >
        <Button asChild>
          <Link href="/owner/companies/new">Создать компанию</Link>
        </Button>
      </PageHeading>
      {loading ? (
        <p role="status">Загружаем компании…</p>
      ) : error ? (
        <Failure message={error} retry={retry} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data?.[0].map((c) => (
            <EntityCard
              key={c.id}
              href={`/owner/companies/${c.id}`}
              title={c.name}
              description="Данные застройщика и его жилые комплексы"
              status={c.publicationStatus}
            />
          ))}
          {!data?.[0].length && (
            <p className="text-muted-foreground">
              Компаний пока нет. Создайте первого застройщика.
            </p>
          )}
        </div>
      )}
    </>
  );
}
function EntityOverview({
  initial,
  project,
  endpoint,
  base,
  canEdit,
  parentPublished,
  onSaved,
}: {
  initial: Company | Project;
  project: boolean;
  endpoint: string;
  base: string;
  canEdit: boolean;
  parentPublished?: boolean;
  onSaved?: (item: Company | Project) => void;
}) {
  const [item, setItem] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [publishing, setPublishing] = useState(false);
  async function save(data: PropertyData) {
    const result = (await dashboardRequest(endpoint, "PUT", data)) as
      Company | Project;
    setItem(result);
    onSaved?.(result);
  }
  async function publish(status: "DRAFT" | "PUBLISHED") {
    setPublishing(true);
    try {
      const data = {
        name: item.name,
        publicationStatus: status,
        description: item.description,
        ...("city" in item
          ? {
              city: item.city,
              address: item.address,
              description: item.description,
            }
          : {}),
      };
      await save(data);
      setRevision((n) => n + 1);
    } finally {
      setPublishing(false);
    }
  }
  return (
    <div
      className={
        canEdit
          ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]"
          : "space-y-6"
      }
    >
      {canEdit ? (
        <section className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="text-xl">Основные данные</h2>
          <fieldset disabled={publishing} className="min-w-0">
            {!project ? (
              <CompanyProfileForm
                key={`${item.id}-${revision}`}
                item={item}
                save={(result) => {
                  setItem(result);
                  onSaved?.(result);
                }}
                onDirtyChange={setDirty}
                onPendingChange={setPending}
                cancel={() => {
                  setDirty(false);
                  setRevision((n) => n + 1);
                }}
              />
            ) : (
              <PropertyForm
                key={`${item.id}-${revision}`}
                embedded
                item={item}
                project={project}
                save={save}
                onDirtyChange={setDirty}
                onPendingChange={setPending}
                cancelLabel="Отменить изменения"
                cancel={() => {
                  setDirty(false);
                  setRevision((n) => n + 1);
                }}
              />
            )}
          </fieldset>
        </section>
      ) : (
        <section className="space-y-5 rounded-xl border bg-card p-6">
          <h2 className="text-xl">Информация о ЖК</h2>
          {"city" in item && (
            <>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-muted-foreground">Город</dt>
                  <dd className="mt-1">{item.city}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Адрес</dt>
                  <dd className="mt-1 break-words">{item.address}</dd>
                </div>
              </dl>
              <p className="whitespace-pre-wrap break-words leading-7">
                {item.description || "Описание пока не заполнено."}
              </p>
            </>
          )}
          <p className="text-sm text-muted-foreground">
            Основные данные и публикацию ЖК изменяет владелец платформы. Вы
            можете управлять состоянием строительства, фотографиями и корпусами.
          </p>
          <span className="inline-block rounded-md bg-secondary px-2 py-1 text-sm">
            {item.publicationStatus === "PUBLISHED"
              ? "Опубликовано"
              : "Черновик"}
          </span>
        </section>
      )}
      {!canEdit && "city" in item && (
        <ConstructionEditor
          key={item.id}
          item={item}
          onSaved={(result) => {
            setItem(result);
            onSaved?.(result);
          }}
        />
      )}
      {canEdit && (
        <PublicationCard
          item={item}
          project={project}
          photosHref={`${base}/photos`}
          blocked={dirty || pending}
          save={publish}
          parentPublished={parentPublished}
        />
      )}
    </div>
  );
}
function NewEntity({ company }: { company?: Company }) {
  const router = useRouter();
  const project = !!company;
  const parent = company
    ? `/owner/companies/${company.id}/projects`
    : "/owner/companies";
  return (
    <>
      <PageHeading
        title={project ? "Новый жилой комплекс" : "Новая компания"}
        description={
          project
            ? `Застройщик: ${company.name}. Начните с основных данных объекта.`
            : "Начните с названия застройщика. Фотографии добавляются после сохранения."
        }
        crumbs={[
          { label: "Компании", href: "/owner/companies" },
          ...(company
            ? [
                { label: company.name, href: `/owner/companies/${company.id}` },
                { label: "ЖК", href: parent },
              ]
            : []),
          { label: project ? "Новый ЖК" : "Новая компания" },
        ]}
      />
      <ol className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <li className="font-semibold text-foreground">1. Создать черновик</li>
        <li>2. Добавить фотографии</li>
        <li>3. Опубликовать</li>
      </ol>
      <section className="max-w-2xl rounded-xl border bg-card p-5 sm:p-6">
        <PropertyForm
          embedded
          project={project}
          cancel={() => router.push(parent)}
          save={async (data) => {
            const item = (await dashboardRequest(
              company
                ? `owner/developers/${company.id}/projects`
                : "owner/developers",
              "POST",
              { ...data, publicationStatus: "DRAFT" },
            )) as Company;
            router.push(
              company ? `${parent}/${item.id}` : `/owner/companies/${item.id}`,
            );
          }}
        />
      </section>
    </>
  );
}
function ProjectsList({
  items,
  role,
  company,
}: {
  items: Project[];
  role: DashboardRole;
  company?: Company;
}) {
  const base =
    role === "OWNER"
      ? `/owner/companies/${company!.id}/projects`
      : "/admin/projects";
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Жилые комплексы</h2>
        {role === "OWNER" && (
          <Button asChild>
            <Link href={`${base}/new`}>Создать ЖК</Link>
          </Button>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((p) => (
          <EntityCard
            key={p.id}
            href={`${base}/${p.id}`}
            title={p.name}
            description={`${p.city} · ${p.address}`}
            status={p.publicationStatus}
          />
        ))}
        {!items.length && (
          <p className="text-muted-foreground">
            ЖК пока нет.
            {role === "ADMIN"
              ? " Обратитесь к владельцу платформы."
              : " Создайте первый объект этой компании."}
          </p>
        )}
      </div>
    </section>
  );
}
function Users({ company }: { company?: Company }) {
  const { data, error, loading, retry } = useResource<
    [DashboardUser[], Company[]]
  >(["owner/users", "owner/developers"]);
  const [person, setPerson] = useState<DashboardUser | null>(null);
  const [search, setSearch] = useState("");
  const [usersOverride, setUsersOverride] = useState<DashboardUser[] | null>(
    null,
  );
  const users = usersOverride ?? data?.[0] ?? [];
  const visible = users.filter(
    (u) =>
      (!company || u.developerId === company.id) &&
      `${u.email} ${u.id}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="space-y-5">
      {!company && (
        <PageHeading
          title="Пользователи"
          description="Назначение администраторов и просмотр аккаунтов."
          crumbs={[{ label: "Кабинет" }, { label: "Пользователи" }]}
        />
      )}
      <div className="space-y-2">
        <Label htmlFor="dashboard-user-search">Поиск по email или ID</Label>
        <Input
          id="dashboard-user-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {company && (
        <p className="text-sm text-muted-foreground">
          Чтобы назначить нового администратора, найдите пользователя в разделе
          «Пользователи».
        </p>
      )}
      {loading ? (
        <p role="status">Загружаем пользователей…</p>
      ) : error ? (
        <Failure message={error} retry={retry} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((u) => (
            <button
              key={u.id}
              id={`user-${u.id}`}
              className="rounded-xl border bg-card p-5 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              onClick={() => setPerson(u)}
            >
              <span className="block break-all font-semibold">{u.email}</span>
              <span className="mt-2 block text-sm text-muted-foreground">
                {u.role === "OWNER"
                  ? "Владелец платформы"
                  : u.role === "ADMIN"
                    ? "Администратор"
                    : "Пользователь"}
              </span>
            </button>
          ))}
          {!visible.length && (
            <p className="text-muted-foreground">Пользователи не найдены.</p>
          )}
        </div>
      )}
      {person && (
        <ManagementPanel
          title={person.email}
          description="Доступ пользователя"
          close={() => setPerson(null)}
          returnFocusId={`user-${person.id}`}
        >
          {({ setBusy }) => (
            <div className="space-y-5">
              <p className="break-all text-sm text-muted-foreground">
                ID: {person.id}
              </p>
              <p>{person.isActive ? "Активен" : "Неактивен"}</p>
              {person.role !== "OWNER" && person.isActive && (
                <Assignment
                  user={person}
                  companies={data?.[1] ?? []}
                  onPendingChange={setBusy}
                  updated={async () =>
                    setUsersOverride(
                      (await dashboardRequest(
                        "owner/users",
                      )) as DashboardUser[],
                    )
                  }
                />
              )}
            </div>
          )}
        </ManagementPanel>
      )}
    </div>
  );
}
function Settings() {
  const [transfer, setTransfer] = useState(false);
  return (
    <>
      <PageHeading
        title="Настройки платформы"
        crumbs={[{ label: "Кабинет" }, { label: "Настройки платформы" }]}
      />
      <HomepageCompanies />
      <section className="space-y-4 rounded-xl border bg-card p-6">
        <h2>Передача управления</h2>
        <p className="max-w-xl text-sm leading-6 text-muted-foreground">
          Владелец у платформы один. Передача управления требует подтверждения
          текущим паролем.
        </p>
        <Button variant="outline" onClick={() => setTransfer(true)}>
          Передать управление
        </Button>
      </section>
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
    </>
  );
}
function EntityWorkspace({
  role,
  route,
}: {
  role: DashboardRole;
  route: DashboardRoute;
}) {
  const [overrides, setOverrides] = useState<Record<string, Company | Project>>(
    {},
  );
  const remember = (item: Company | Project) =>
    setOverrides((prev) => ({ ...prev, [item.id]: item }));
  const owner = role === "OWNER";
  const needsProjects = route.section !== "company" || route.tab === "projects";
  const paths = owner
    ? [
        "owner/developers",
        ...(needsProjects
          ? [`owner/developers/${route.companyId}/projects`]
          : []),
      ]
    : ["admin/company", "admin/projects"];
  const { data, error, loading, retry } =
    useResource<[Company[] | Company, Project[]?]>(paths);
  if (loading) return <p role="status">Загружаем объект…</p>;
  if (error) return <Failure message={error} retry={retry} />;
  const initialCompany = owner
    ? (data?.[0] as Company[] | undefined)?.find(
        (c) => c.id === route.companyId,
      )
    : (data?.[0] as Company | undefined);
  const company = initialCompany
    ? ((overrides[initialCompany.id] ?? initialCompany) as Company)
    : undefined;
  if (!company)
    return (
      <Failure message="Компания не найдена или недоступна." retry={retry} />
    );
  const projects = data?.[1] ?? [];
  const companyBase = owner
    ? `/owner/companies/${company.id}`
    : "/admin/company";
  const companyCrumbs: Crumb[] = owner
    ? [
        { label: "Компании", href: "/owner/companies" },
        { label: company.name, href: companyBase },
      ]
    : [
        { label: "Кабинет", href: "/admin/company" },
        { label: company.name, href: companyBase },
      ];
  if (route.section === "new-project") return <NewEntity company={company} />;
  if (route.section === "projects")
    return (
      <>
        <PageHeading
          title="Жилые комплексы"
          description={`Компания: ${company.name}`}
          crumbs={[
            { label: "Моя компания", href: companyBase },
            { label: "Жилые комплексы" },
          ]}
        />
        <ProjectsList items={projects} role={role} company={company} />
      </>
    );
  if (route.section === "company") {
    const links = [
      { label: "Обзор", href: companyBase, active: route.tab === "overview" },
      ...(owner
        ? [
            {
              label: "Жилые комплексы",
              href: `${companyBase}/projects`,
              active: route.tab === "projects",
            },
          ]
        : []),
      {
        label: "Фотографии",
        href: `${companyBase}/photos`,
        active: route.tab === "photos",
      },
      ...(owner
        ? [
            {
              label: "Администраторы",
              href: `${companyBase}/admins`,
              active: route.tab === "admins",
            },
          ]
        : []),
    ];
    return (
      <>
        <PageHeading
          title={company.name}
          description="Компания-застройщик"
          crumbs={[...companyCrumbs.slice(0, -1), { label: company.name }]}
        >
          <Button variant="outline" asChild>
            <Link href={`/developers/${company.id}`} prefetch={false}>
              Посмотреть на сайте
            </Link>
          </Button>
        </PageHeading>
        <SectionNav links={links} />
        {route.tab === "overview" && (
          <EntityOverview
            onSaved={remember}
            initial={company}
            project={false}
            endpoint={
              owner ? `owner/developers/${company.id}` : "admin/company"
            }
            base={companyBase}
            canEdit
          />
        )}
        {route.tab === "photos" && (
          <PhotoGallery kind="developers" id={company.id} name={company.name} />
        )}{" "}
        {route.tab === "projects" && (
          <ProjectsList items={projects} role={role} company={company} />
        )}{" "}
        {route.tab === "admins" && <Users company={company} />}
      </>
    );
  }
  const initialProject = projects.find((p) => p.id === route.projectId);
  const project = initialProject
    ? ((overrides[initialProject.id] ?? initialProject) as Project)
    : undefined;
  if (!project)
    return <Failure message="ЖК не найден в этой компании." retry={retry} />;
  const base = owner
    ? `${companyBase}/projects/${project.id}`
    : `/admin/projects/${project.id}`;
  const listBase = owner ? `${companyBase}/projects` : "/admin/projects";
  return (
    <>
      <PageHeading
        title={project.name}
        description={`${project.city} · ${project.address}`}
        crumbs={[
          ...companyCrumbs,
          { label: "Жилые комплексы", href: listBase },
          { label: project.name },
        ]}
      >
        <Button variant="outline" asChild>
          <Link href={`/projects/${project.id}`} prefetch={false}>
            Посмотреть на сайте
          </Link>
        </Button>
      </PageHeading>
      <SectionNav
        links={[
          { label: "Обзор", href: base, active: route.tab === "overview" },
          {
            label: "Фотографии",
            href: `${base}/photos`,
            active: route.tab === "photos",
          },
          ...[
            {
              label: "Корпуса",
              href: `${base}/buildings`,
              active: route.tab === "buildings",
            },
          ],
        ]}
      />
      {route.tab === "overview" && (
        <EntityOverview
          onSaved={remember}
          initial={project}
          project
          endpoint={`owner/developers/${company.id}/projects/${project.id}`}
          base={base}
          canEdit={owner}
          parentPublished={company.publicationStatus === "PUBLISHED"}
        />
      )}{" "}
      {route.tab === "photos" && (
        <PhotoGallery kind="projects" id={project.id} name={project.name} />
      )}{" "}
      {route.tab === "buildings" && (
        <>
          <ProjectEnvironmentEditor key={project.id} projectId={project.id} />
          <Buildings project={project} />
        </>
      )}
    </>
  );
}
export function DashboardWorkspace({
  role,
  route,
}: {
  role: DashboardRole;
  route: DashboardRoute;
}) {
  const { state, reload } = useAuth();
  if (state.status === "loading") return <p role="status">Проверяем доступ…</p>;
  if (state.status === "unavailable")
    return (
      <Failure
        message="Не удалось проверить доступ к кабинету."
        retry={() => void reload()}
      />
    );
  if (!state.user)
    return (
      <p>
        Для работы в кабинете{" "}
        <Link href="/login" className="text-link underline">
          войдите в аккаунт
        </Link>
        .
      </p>
    );
  if (state.user.role !== role || (role === "ADMIN" && !state.user.developerId))
    return <p role="alert">Этот кабинет недоступен для вашего аккаунта.</p>;
  const key = `${state.user.id}:${state.user.developerId}:${JSON.stringify(route)}`;
  return (
    <Shell role={role}>
      <div key={key} className="space-y-7">
        {route.section === "companies" ? (
          <CompanyList />
        ) : route.section === "new-company" ? (
          <NewEntity />
        ) : route.section === "users" ? (
          <Users />
        ) : route.section === "settings" ? (
          <Settings />
        ) : (
          <EntityWorkspace role={role} route={route} />
        )}
      </div>
    </Shell>
  );
}
