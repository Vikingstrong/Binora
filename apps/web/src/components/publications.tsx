"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth, type CurrentUser } from "./auth/auth-provider";
import { Button } from "@/components/ui/button";
import type { Photo } from "./auth/photo-gallery";
type Company = { id: string; name: string; photos: Photo[] };
type Project = Company & {
  city: string;
  address: string;
  description: string;
  developer: { id: string; name: string };
};
async function get(path: string) {
  const res = await fetch(`/api/publications/${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(16000),
  });
  if (!res.ok)
    throw new Error(
      res.status === 404
        ? "Объект не найден или снят с публикации."
        : "Не удалось загрузить опубликованные объекты.",
    );
  return res.json();
}
function Photos({ photos }: { photos: Photo[] }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {photos.map((photo, index) => (
        <figure key={photo.id}>
          <Image
            unoptimized
            loading={index === 0 ? "eager" : "lazy"}
            src={photo.url}
            alt={photo.altText}
            width={photo.width}
            height={photo.height}
            className="aspect-[4/3] w-full rounded-xl object-cover"
          />
          <figcaption className="mt-2 text-sm text-muted-foreground">
            {photo.altText}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
function destination(
  user: CurrentUser | null,
  kind: "company" | "project",
  id: string,
  companyId: string,
) {
  if (user?.role === "OWNER")
    return kind === "company"
      ? `/owner?company=${id}&edit=company`
      : `/owner?company=${companyId}&project=${id}`;
  if (user?.role === "ADMIN" && user.developerId === companyId)
    return kind === "company"
      ? "/admin?edit=company"
      : `/admin?project=${id}&edit=project`;
  return kind === "company" ? `/developers/${id}` : `/projects/${id}`;
}
function ProjectCards({ projects }: { projects: Project[] }) {
  const { state } = useAuth();
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Link
          key={project.id}
          href={destination(
            state.user,
            "project",
            project.id,
            project.developer.id,
          )}
          prefetch={false}
          className="group block min-w-0 overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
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
            <h2 className="break-words text-xl group-hover:text-primary">
              {project.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              {project.city} · {project.address}
            </p>
            <p className="text-sm text-muted-foreground">
              {project.developer.name}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
export function Publications({
  mode,
  id,
}: {
  mode: "catalog" | "project" | "developer";
  id?: string;
}) {
  const { state } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [item, setItem] = useState<Project | Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const work =
      mode === "catalog"
        ? Promise.all([get("projects"), get("developers")])
        : mode === "developer"
          ? Promise.all([get(`developers/${id}`), get("projects")])
          : get(`projects/${id}`);
    void work
      .then((data) => {
        if (!active) return;
        if (mode === "catalog") {
          setProjects(data[0] as Project[]);
          setCompanies(data[1] as Company[]);
        } else if (mode === "developer") {
          setItem(data[0] as Company);
          setProjects(
            (data[1] as Project[]).filter((p) => p.developer.id === id),
          );
        } else setItem(data as Project);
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
  }, [mode, id, attempt]);
  if (loading) return <p role="status">Загружаем опубликованные объекты…</p>;
  if (error)
    return (
      <div role="alert" className="space-y-4">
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
    );
  if (mode === "catalog")
    return (
      <div className="space-y-12">
        <section className="space-y-5">
          <h2>Жилые комплексы</h2>
          {projects.length ? (
            <ProjectCards projects={projects} />
          ) : (
            <p className="text-muted-foreground">Опубликованных ЖК пока нет.</p>
          )}
        </section>
        <section className="space-y-5">
          <h2>Застройщики</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {companies.map((company) => (
              <Link
                key={company.id}
                href={destination(
                  state.user,
                  "company",
                  company.id,
                  company.id,
                )}
                prefetch={false}
                className="group block min-w-0 overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {company.photos[0] && (
                  <Image
                    unoptimized
                    src={company.photos[0].url}
                    alt={company.photos[0].altText}
                    width={company.photos[0].width}
                    height={company.photos[0].height}
                    className="aspect-[4/3] w-full object-cover"
                  />
                )}
                <h3 className="break-words p-5 group-hover:text-primary">
                  {company.name}
                </h3>
              </Link>
            ))}
          </div>
          {!companies.length && (
            <p className="text-muted-foreground">
              Опубликованных компаний пока нет.
            </p>
          )}
        </section>
      </div>
    );
  if (!item) return null;
  return (
    <div className="space-y-8">
      <Link href="/catalog" className="text-link hover:underline">
        В каталог
      </Link>
      <h1 className="break-words">{item.name}</h1>
      {"city" in item && (
        <>
          <p className="text-muted-foreground">
            {item.city} · {item.address}
          </p>
          <Link
            prefetch={false}
            href={`/developers/${item.developer.id}`}
            className="text-link hover:underline"
          >
            {item.developer.name}
          </Link>
          <p className="whitespace-pre-wrap break-words leading-7">
            {item.description}
          </p>
        </>
      )}
      <Photos photos={item.photos} />
      {mode === "developer" && (
        <section className="space-y-5">
          <h2>Жилые комплексы застройщика</h2>
          {projects.length ? (
            <ProjectCards projects={projects} />
          ) : (
            <p>Опубликованных ЖК пока нет.</p>
          )}
        </section>
      )}
    </div>
  );
}
