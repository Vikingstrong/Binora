"use client";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResource } from "./use-resource";
export type CompanyLogo = {
  id: string;
  url: string;
  altText: string;
  width: number;
  height: number;
};
function LogoEditor({
  companyId,
  initial,
}: {
  companyId: string;
  initial: CompanyLogo | null;
}) {
  const [logo, setLogo] = useState(initial);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get("file");
    const alt = String(body.get("altText") ?? "").trim();
    if (alt) body.set("altText", alt);
    else body.delete("altText");
    setError("");
    setMessage("");
    if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024) {
      setError("Выберите изображение размером до 2 МиБ.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(`/api/media/developers/${companyId}/logo`, {
        method: logo ? "PUT" : "POST",
        headers: { "X-Binora-Request": "1" },
        credentials: "same-origin",
        body,
        signal: AbortSignal.timeout(30000),
      });
      const result = await res.json();
      if (!res.ok)
        throw new Error(
          result?.error?.message ?? "Не удалось сохранить логотип",
        );
      setLogo(result as CompanyLogo);
      setMessage(logo ? "Логотип заменён." : "Логотип добавлен.");
      form.reset();
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить логотип");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-5">
      {logo ? (
        <Image
          unoptimized
          src={logo.url}
          width={logo.width}
          height={logo.height}
          alt={logo.altText}
          className="size-28 rounded-lg border bg-background p-2 object-contain"
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Логотип пока не добавлен.
        </p>
      )}
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`company-logo-${companyId}`}>
              {logo ? "Новый логотип" : "Файл логотипа"}
            </Label>
            <Input
              id={`company-logo-${companyId}`}
              type="file"
              name="file"
              accept="image/png,image/webp,image/jpeg"
              required
              onChange={(event) => {
                setError("");
                setMessage("");
                const file = event.currentTarget.files?.[0];
                if (
                  file &&
                  (!["image/png", "image/webp", "image/jpeg"].includes(
                    file.type,
                  ) ||
                    file.size > 2 * 1024 * 1024)
                ) {
                  setPreview(null);
                  event.currentTarget.value = "";
                  setError("Выберите PNG, WebP или JPG до 2 МиБ.");
                  return;
                }
                setPreview(file ? URL.createObjectURL(file) : null);
              }}
            />
          </div>
          {preview && (
            <figure className="space-y-2">
              <Image
                unoptimized
                src={preview}
                width={256}
                height={256}
                alt="Предпросмотр выбранного логотипа"
                className="size-28 rounded-lg border bg-background p-2 object-contain"
              />
              <figcaption className="text-sm text-muted-foreground">
                Предпросмотр. Нажмите кнопку ниже, чтобы сохранить.
              </figcaption>
            </figure>
          )}
          <div className="space-y-2">
            <Label htmlFor={`logo-alt-${companyId}`}>Описание логотипа</Label>
            <Input
              id={`logo-alt-${companyId}`}
              name="altText"
              maxLength={160}
              defaultValue={logo?.altText ?? ""}
              placeholder="Логотип компании"
            />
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
          <p role="status" className="text-sm">
            {message}
          </p>
          <Button variant="outline" aria-busy={pending}>
            {pending
              ? "Сохраняем…"
              : logo
                ? "Заменить логотип"
                : "Добавить логотип"}
          </Button>
        </fieldset>
      </form>
    </div>
  );
}
export function CompanyLogoEditor({ companyId }: { companyId: string }) {
  const { data, error, loading, retry } = useResource<[CompanyLogo | null]>([
    `media/developers/${companyId}/logo`,
  ]);
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="text-xl">Логотип компании</h2>
      <p className="text-sm leading-6 text-muted-foreground">
        PNG, WebP или JPG до 2 МиБ, от 16 × 16 пикселей. Прозрачность PNG/WebP
        сохраняется. Логотип не заменяет фотографии компании.
      </p>
      {loading ? (
        <p role="status">Загружаем логотип…</p>
      ) : error ? (
        <div role="alert" className="space-y-3">
          <p>{error}</p>
          <Button variant="outline" onClick={retry}>
            Повторить
          </Button>
        </div>
      ) : (
        <LogoEditor companyId={companyId} initial={data?.[0] ?? null} />
      )}
    </section>
  );
}
