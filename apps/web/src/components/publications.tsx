import "server-only";
import { Button } from "./ui/button";
import { ProjectDescription } from "./project-description";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import type { CompanyLogo } from "./dashboard/company-logo";
import type { ConstructionData } from "./dashboard/construction-fields";
import type { Photo } from "./auth/photo-gallery";
import { PublicGallery } from "./public-gallery";
import { PublicRetry } from "./public-retry";
export type Company = {
  id: string;
  name: string;
  description: string;
  photos: Photo[];
  logo: CompanyLogo | null;
};
export type Project = Omit<Company, "logo"> &
  ConstructionData & {
    city: string;
    address: string;
    developer: {
      id: string;
      name: string;
      logo: CompanyLogo | null;
      phone: string | null;
      whatsapp: string | null;
    };
  };
export async function get<T>(path: string): Promise<T> {
  const origin = new URL(
    process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000",
  );
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/"
  )
    throw new Error("Не удалось подключиться к каталогу.");
  const response = await fetch(new URL(`/${path}`, origin), {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw new Error(
      response.status === 404 || response.status === 400
        ? "Объект не найден или снят с публикации."
        : "Не удалось загрузить опубликованные объекты.",
    );
  return response.json() as Promise<T>;
}
function CompanyMark({
  company,
  large = false,
}: {
  company: { name: string; logo: CompanyLogo | null };
  large?: boolean;
}) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl border bg-card p-3 ${large ? "h-28 w-44 sm:h-32 sm:w-52" : "h-14 w-20"}`}
    >
      {company.logo ? (
        <Image
          unoptimized
          src={company.logo.url}
          width={company.logo.width}
          height={company.logo.height}
          alt={company.logo.altText}
          className="max-h-full w-full object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className={`font-medium text-muted-foreground ${large ? "text-3xl" : "text-xl"}`}
        >
          {company.name.trim().slice(0, 2).toLocaleUpperCase("ru")}
        </span>
      )}
    </div>
  );
}
function Status({ project }: { project: ConstructionData }) {
  return (
    <span className="inline-flex rounded-full bg-secondary px-3 py-1 text-sm">
      {project.constructionStatus === "COMPLETED"
        ? "Готов"
        : project.constructionStatus === "UNDER_CONSTRUCTION"
          ? "Строится"
          : "Состояние не указано"}
    </span>
  );
}
export function ProjectCards({ projects }: { projects: Project[] }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Link
          key={project.id}
          href={`/projects/${project.id}`}
          className="group min-w-0 overflow-hidden rounded-xl border bg-card transition-colors hover:border-ring focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {project.photos[0] && (
            <Image
              unoptimized
              src={project.photos[0].url}
              alt={project.photos[0].altText}
              width={project.photos[0].width}
              height={project.photos[0].height}
              className="aspect-[4/3] w-full object-cover"
            />
          )}
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Status project={project} />
              {project.completionYear !== null && (
                <span className="text-sm text-muted-foreground">
                  {project.completionYear} г.
                </span>
              )}
            </div>
            <h3 className="break-words group-hover:text-link">
              {project.name}
            </h3>
            <p className="text-sm text-muted-foreground">
              {project.city} · {project.address}
            </p>
            <div className="flex items-center gap-3 border-t pt-3">
              <CompanyMark company={project.developer} />
              <span className="min-w-0 break-words text-sm">
                {project.developer.name}
              </span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
function Breadcrumbs({
  company,
  project,
}: {
  company?: { id: string; name: string };
  project?: string;
}) {
  return (
    <nav
      aria-label="Хлебные крошки"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground"
    >
      <Link href="/catalog" className="hover:text-foreground">
        Каталог
      </Link>
      {company && (
        <>
          <span aria-hidden="true">/</span>
          {project ? (
            <Link
              href={`/developers/${company.id}`}
              className="hover:text-foreground"
            >
              {company.name}
            </Link>
          ) : (
            <span aria-current="page">{company.name}</span>
          )}
        </>
      )}
      {project && (
        <>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{project}</span>
        </>
      )}
    </nav>
  );
}
function CompanyPage({
  company,
  projects,
}: {
  company: Company;
  projects: Project[];
}) {
  const stats = [
    ["Жилых комплексов", projects.length],
    [
      "Строится",
      projects.filter((p) => p.constructionStatus === "UNDER_CONSTRUCTION")
        .length,
    ],
    [
      "Готово",
      projects.filter((p) => p.constructionStatus === "COMPLETED").length,
    ],
  ] as const;
  return (
    <div className="space-y-10 sm:space-y-14">
      <Breadcrumbs company={company} />
      <header className="flex flex-col gap-6 border-b pb-8 sm:flex-row sm:items-center sm:gap-8">
        <CompanyMark company={company} large />
        <div className="min-w-0 space-y-3">
          <p className="type-eyebrow text-muted-foreground">Застройщик</p>
          <h1 className="break-words">{company.name}</h1>
          <a
            href="#company-projects"
            className="inline-block text-sm text-link underline underline-offset-4"
          >
            Смотреть жилые комплексы
          </a>
        </div>
      </header>
      <section aria-label="Проекты компании" className="space-y-3">
        <dl className="grid grid-cols-3 gap-3 sm:gap-6">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-card p-4 sm:p-6">
              <dd className="text-3xl font-medium tabular-nums sm:text-4xl">
                {value}
              </dd>
              <dt className="mt-2 text-sm text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          По опубликованным на Binora жилым комплексам.
        </p>
      </section>
      {company.description?.trim() && (
        <section className="max-w-3xl space-y-4">
          <h2>О компании</h2>
          <p className="whitespace-pre-wrap break-words leading-8 text-muted-foreground">
            {company.description}
          </p>
        </section>
      )}
      <section id="company-projects" className="scroll-mt-28 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2>Жилые комплексы</h2>
          <span className="text-sm text-muted-foreground">
            На Binora: {projects.length}
          </span>
        </div>
        {projects.length ? (
          <ProjectCards projects={projects} />
        ) : (
          <p className="rounded-xl border bg-card p-6 text-muted-foreground">
            Компания пока не опубликовала жилые комплексы.
          </p>
        )}
      </section>
      {company.photos.length > 0 && (
        <details className="rounded-xl border bg-card p-5 sm:p-6">
          <summary className="cursor-pointer text-lg font-medium">
            Фотографии компании · {company.photos.length}
          </summary>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {company.photos.map((photo) => (
              <Image
                key={photo.id}
                unoptimized
                src={photo.url}
                width={photo.width}
                height={photo.height}
                alt={photo.altText}
                className="aspect-[4/3] w-full rounded-lg object-cover"
              />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
function ProjectPage({ project }: { project: Project }) {
  return (
    <div className="space-y-8 sm:space-y-12">
      <Breadcrumbs company={project.developer} project={project.name} />
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="type-eyebrow text-muted-foreground">
            Жилой комплекс
          </span>
          <Status project={project} />
        </div>
        <h1 className="break-words">{project.name}</h1>
        <p className="text-muted-foreground">
          {project.city} · {project.address}
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)]">
        <PublicGallery photos={project.photos} name={project.name} />
        <aside className="space-y-6 rounded-xl border bg-card p-5 sm:p-7">
          <h2 className="text-xl">О жилом комплексе</h2>
          <dl className="space-y-4">
            {[
              ["Город", project.city],
              ["Адрес", project.address],
              [
                project.constructionStatus === "COMPLETED"
                  ? "Год завершения"
                  : "Плановое завершение",
                project.completionYear !== null
                  ? `${project.completionYear} г.`
                  : "Год пока не указан",
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="space-y-1 border-b pb-4 last:border-0 last:pb-0"
              >
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-3 border-t pt-5">
            <p className="text-sm text-muted-foreground">Застройщик</p>
            <Link
              href={`/developers/${project.developer.id}`}
              className="flex items-center gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <CompanyMark company={project.developer} />
              <span className="min-w-0 break-words font-medium text-link">
                {project.developer.name}
              </span>
            </Link>
            <Link
              href={`/developers/${project.developer.id}`}
              className="inline-block text-sm text-link underline underline-offset-4"
            >
              О компании и её проектах
            </Link>
          </div>
          {
            <div
              className="space-y-3 border-t pt-5"
              aria-label="Связаться с застройщиком"
            >
              <Button asChild size="lg" variant="outline" className="w-full">
                <Link href={`/messages?project=${project.id}`}>
                  Написать в личку
                </Link>
              </Button>
              {project.developer.whatsapp && (
                <Button
                  asChild
                  size="lg"
                  className="w-full bg-whatsapp text-whatsapp-foreground hover:bg-whatsapp-hover active:bg-whatsapp-hover"
                >
                  <a
                    href={`https://wa.me/${project.developer.whatsapp.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Написать в WhatsApp
                  </a>
                </Button>
              )}
              {project.developer.phone && (
                <Button asChild size="lg" className="w-full">
                  <a href={`tel:${project.developer.phone}`}>
                    Позвонить · {project.developer.phone}
                  </a>
                </Button>
              )}
            </div>
          }
        </aside>
      </div>
      {project.description?.trim() && (
        <section className="max-w-3xl space-y-4">
          <h2>Описание проекта</h2>
          <ProjectDescription key={project.id} text={project.description} />
        </section>
      )}
    </div>
  );
}
function Catalog({
  projects,
  companies,
}: {
  projects: Project[];
  companies: Company[];
}) {
  return (
    <div className="space-y-12">
      <section className="space-y-6">
        <h2>Жилые комплексы</h2>
        {projects.length ? (
          <ProjectCards projects={projects} />
        ) : (
          <p>Опубликованных ЖК пока нет.</p>
        )}
      </section>
      <section className="space-y-6">
        <h2>Застройщики</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {companies.map((company) => (
            <Link
              key={company.id}
              href={`/developers/${company.id}`}
              className="flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-ring focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <CompanyMark company={company} />
              <div className="min-w-0 space-y-1">
                <h3 className="break-words text-lg">{company.name}</h3>
                <p className="text-sm text-muted-foreground">
                  Застройщик · ЖК на Binora:{" "}
                  {projects.filter((p) => p.developer.id === company.id).length}
                </p>
              </div>
            </Link>
          ))}
        </div>
        {!companies.length && <p>Опубликованных компаний пока нет.</p>}
      </section>
    </div>
  );
}
type PageData =
  | { mode: "catalog"; projects: Project[]; companies: Company[] }
  | { mode: "developer"; company: Company; projects: Project[] }
  | { mode: "project"; project: Project };
async function loadPage(
  mode: "catalog" | "developer" | "project",
  id?: string,
): Promise<PageData> {
  if (mode === "catalog") {
    const [projects, companies] = await Promise.all([
      get<Project[]>("projects"),
      get<Company[]>("developers"),
    ]);
    return { mode, projects, companies };
  }
  if (
    !id ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new Error("Объект не найден.");
  if (mode === "developer") {
    const [company, projects] = await Promise.all([
      get<Company>(`developers/${id}`),
      get<Project[]>("projects"),
    ]);
    return {
      mode,
      company,
      projects: projects.filter((p) => p.developer.id === id),
    };
  }
  return { mode, project: await get<Project>(`projects/${id}`) };
}
export async function Publications({
  mode,
  id,
}: {
  mode: "catalog" | "developer" | "project";
  id?: string;
}) {
  await connection();
  let data: PageData | undefined;
  let failure = "";
  try {
    data = await loadPage(mode, id);
  } catch (error) {
    failure =
      error instanceof Error && error.message.startsWith("Объект")
        ? error.message
        : "Не удалось загрузить данные. Попробуйте ещё раз.";
  }
  if (!data)
    return (
      <div role="alert" className="space-y-4 rounded-xl border bg-card p-6">
        <h2 className="text-xl">Не удалось открыть страницу</h2>
        <p>{failure}</p>
        <PublicRetry />
        <Link href="/catalog" className="ml-4 text-sm text-link underline">
          В каталог
        </Link>
      </div>
    );
  if (data.mode === "catalog")
    return <Catalog projects={data.projects} companies={data.companies} />;
  if (data.mode === "developer")
    return <CompanyPage company={data.company} projects={data.projects} />;
  return <ProjectPage project={data.project} />;
}
