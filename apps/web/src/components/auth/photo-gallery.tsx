"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
export type Photo = {
  id: string;
  url: string;
  altText: string;
  width: number;
  height: number;
  position: number;
};
async function photoRequest(path: string, method = "GET", data?: FormData) {
  const response = await fetch(`/api/media/${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      method === "GET"
        ? {}
        : data
          ? { "X-Binora-Request": "1" }
          : { "X-Binora-Request": "1", "Content-Type": "application/json" },
    body: data ?? (method === "GET" ? undefined : "{}"),
    signal: AbortSignal.timeout(30000),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok)
    throw new Error(result?.error?.message ?? "Не удалось обновить фотографии");
  return result;
}
export function PhotoGallery({
  kind,
  id,
  name,
  onPendingChange,
  embedded = false,
}: {
  kind: "developers" | "projects";
  id: string;
  name: string;
  onPendingChange?: (pending: boolean) => void;
  embedded?: boolean;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState<Photo | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let active = true;
    void photoRequest(`${kind}/${id}`)
      .then((data) => {
        if (active) setPhotos(data as Photo[]);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Не удалось загрузить фото",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, id, attempt]);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    setError("");
    setNotice("");
    if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Выберите изображение размером до 5 МиБ.");
      return;
    }
    setPending(true);
    onPendingChange?.(true);
    try {
      const photo = (await photoRequest(
        `${kind}/${id}`,
        "POST",
        data,
      )) as Photo;
      setPhotos((prev) => [...prev, photo]);
      form.reset();
      setNotice("Фотография загружена.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить фото");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  async function action(photo: Photo, cover: boolean) {
    if (pending) return;
    setPending(true);
    onPendingChange?.(true);
    setError("");
    setNotice("");
    try {
      const result = await photoRequest(
        cover ? `${photo.id}/cover` : photo.id,
        cover ? "PUT" : "DELETE",
      );
      if (cover) setPhotos(result as Photo[]);
      else {
        setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
        setRemoving(null);
      }
      setNotice(cover ? "Обложка изменена." : "Фотография удалена.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось обновить фото");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  const limit = kind === "developers" ? 10 : 20;
  return (
    <section
      className={
        embedded ? "space-y-5" : "space-y-5 rounded-xl border bg-card p-5"
      }
      aria-label={`Фотографии: ${name}`}
    >
      {!embedded && <h3>Фотографии · {name}</h3>}
      <p className="text-sm text-muted-foreground">
        JPG, PNG или WebP до 5 МиБ, минимум 100 × 100 пикселей. До {limit} фото.
        Первая фотография — обложка.
      </p>
      {loading && <p role="status">Загружаем фотографии…</p>}
      <p
        ref={errorRef}
        tabIndex={-1}
        role="alert"
        className="text-sm text-destructive"
      >
        {error}
      </p>
      {error && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            setError("");
            setLoading(true);
            setAttempt((n) => n + 1);
          }}
        >
          Обновить список
        </Button>
      )}
      <p role="status" className="text-sm">
        {notice}
      </p>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((photo, index) => (
          <figure key={photo.id} className="min-w-0 space-y-3">
            <Image
              unoptimized
              src={photo.url}
              width={photo.width}
              height={photo.height}
              alt={photo.altText}
              className="aspect-[4/3] w-full rounded-lg object-cover"
            />
            <figcaption className="break-words text-sm">
              {index === 0 ? "Обложка · " : ""}
              {photo.altText}
            </figcaption>
            <div className="flex flex-wrap gap-2">
              {index > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => void action(photo, true)}
                >
                  Сделать обложкой
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setError("");
                  setRemoving(photo);
                }}
              >
                Удалить фото
              </Button>
            </div>
          </figure>
        ))}
      </div>
      {!loading && !error && !photos.length && (
        <p className="text-sm text-muted-foreground">
          Фотографий пока нет. Добавьте фото перед публикацией.
        </p>
      )}
      <form onSubmit={upload} className="space-y-4 border-t pt-5">
        <fieldset
          disabled={pending || loading || photos.length >= limit}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor={`photo-file-${id}`}>Фотография</Label>
            <Input
              id={`photo-file-${id}`}
              name="file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`photo-alt-${id}`}>
              Что изображено на фотографии
            </Label>
            <Input
              id={`photo-alt-${id}`}
              name="altText"
              required
              maxLength={160}
              placeholder="Например, главный фасад жилого комплекса"
            />
          </div>
          <Button aria-busy={pending}>
            {pending ? "Сохраняем…" : "Загрузить фотографию"}
          </Button>
        </fieldset>
      </form>
      <Dialog
        open={!!removing}
        onOpenChange={(open) => {
          if (!pending && !open) setRemoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить фотографию?</DialogTitle>
            <DialogDescription>
              Файл будет удалён без возможности восстановления. Последнее фото
              опубликованного объекта удаляется после снятия с публикации.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button
              variant="destructive"
              disabled={pending}
              aria-busy={pending}
              onClick={() => {
                if (removing) void action(removing, false);
              }}
            >
              {pending ? "Удаляем…" : "Удалить фото"}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setRemoving(null)}
            >
              Отмена
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
