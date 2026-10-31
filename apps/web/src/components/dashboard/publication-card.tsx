"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Company, Project } from "../auth/property-form";
import { useResource } from "./use-resource";
import type { Photo } from "../auth/photo-gallery";
export function PublicationCard({
  item,
  project,
  photosHref,
  save,
  blocked,
  parentPublished = true,
}: {
  item: Company | Project;
  project: boolean;
  photosHref: string;
  save: (status: "DRAFT" | "PUBLISHED") => Promise<void>;
  blocked: boolean;
  parentPublished?: boolean;
}) {
  const { data, error, loading, retry } = useResource<[Photo[]]>([
    `media/${project ? "projects" : "developers"}/${item.id}`,
  ]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [message, setMessage] = useState("");
  const count = data?.[0].length ?? 0;
  const fieldsReady =
    !!item.name.trim() &&
    (!project ||
      ("city" in item &&
        !!item.city.trim() &&
        !!item.address.trim() &&
        !!item.description.trim()));
  const constructionReady =
    !project || ("constructionStatus" in item && !!item.constructionStatus);
  const ready =
    !loading && !error && count > 0 && fieldsReady && constructionReady;
  const published = item.publicationStatus === "PUBLISHED";
  async function toggle() {
    if (pending || blocked) return;
    setPending(true);
    setFailure("");
    setMessage("");
    try {
      await save(published ? "DRAFT" : "PUBLISHED");
      setMessage(published ? "Снято с публикации." : "Объект опубликован.");
    } catch (e) {
      setFailure(
        e instanceof Error ? e.message : "Не удалось изменить публикацию",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <aside className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">Публикация</h2>
        <span className="rounded-md bg-secondary px-2 py-1 text-xs font-medium">
          {published ? "Опубликовано" : "Черновик"}
        </span>
      </div>
      <ul className="space-y-3 text-sm">
        <li>
          {fieldsReady
            ? "Обязательные данные заполнены"
            : "Заполните обязательные данные"}
        </li>
        <li>
          {loading ? (
            "Проверяем фотографии…"
          ) : count ? (
            `Фотографии добавлены: ${count}`
          ) : (
            <Link className="text-link underline" href={photosHref}>
              Добавьте хотя бы одну фотографию
            </Link>
          )}
        </li>
        {project && !("description" in item && item.description.trim()) && (
          <li>Для публикации нужно описание ЖК.</li>
        )}
        {!constructionReady && (
          <li>Выберите и сохраните состояние строительства ЖК.</li>
        )}
      </ul>
      {error && (
        <div role="alert" className="space-y-2">
          <p className="text-sm">{error}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            Проверить снова
          </Button>
        </div>
      )}
      {!parentPublished && (
        <p className="text-sm text-muted-foreground">
          ЖК станет виден на сайте после публикации компании.
        </p>
      )}
      {blocked && (
        <p className="text-sm text-muted-foreground">
          Сначала сохраните изменения в данных.
        </p>
      )}
      <Button
        className="w-full"
        variant={published ? "outline" : "default"}
        disabled={pending || blocked || (!published && !ready)}
        aria-busy={pending}
        onClick={() => void toggle()}
      >
        {pending
          ? "Сохраняем…"
          : published
            ? "Снять с публикации"
            : "Опубликовать"}
      </Button>
      <p role="status" className="text-sm">
        {message}
      </p>
      <p role="alert" className="text-sm text-destructive">
        {failure}
      </p>
    </aside>
  );
}
