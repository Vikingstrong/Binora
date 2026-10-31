"use client";
import { ContactInput } from "./contact-input";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import type { Company } from "../auth/property-form";
import type { CompanyLogo } from "./company-logo";
import { useResource } from "./use-resource";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
function Editor({
  item,
  initialLogo,
  save,
  onDirtyChange,
  onPendingChange,
  cancel,
}: {
  item: Company;
  initialLogo: CompanyLogo | null;
  save: (company: Company) => void;
  onDirtyChange: (dirty: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  cancel: () => void;
}) {
  const [logo, setLogo] = useState(initialLogo);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get("file");
    if (file instanceof File && !file.size) body.delete("file");
    setPending(true);
    onPendingChange(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/media/developers/${item.id}/profile`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "X-Binora-Request": "1" },
        body,
        signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result?.error?.message ?? "Не удалось сохранить компанию",
        );
      setLogo(result.logo);
      save(result);
      setPreview(null);
      onDirtyChange(false);
      setMessage("Данные компании и контакты сохранены.");
      const input = form.elements.namedItem("file");
      if (input instanceof HTMLInputElement) input.value = "";
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось сохранить компанию",
      );
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      onChange={() => {
        onDirtyChange(true);
        setMessage("");
      }}
      className="space-y-5"
    >
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex h-24 w-36 shrink-0 items-center justify-center rounded-lg border bg-background p-3">
            {preview || logo ? (
              <Image
                unoptimized
                src={preview ?? logo!.url}
                width={180}
                height={120}
                alt={preview ? "Предпросмотр логотипа" : logo!.altText}
                className="max-h-full w-full object-contain"
              />
            ) : (
              <span className="text-sm text-muted-foreground">
                Нет логотипа
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <Label htmlFor="profile-logo">Логотип компании</Label>
            <Input
              id="profile-logo"
              type="file"
              name="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                setError("");
                if (
                  file &&
                  (!["image/png", "image/jpeg", "image/webp"].includes(
                    file.type,
                  ) ||
                    file.size > 2 * 1024 * 1024)
                ) {
                  event.currentTarget.value = "";
                  setPreview(null);
                  setError("Выберите PNG, JPG или WebP до 2 МиБ.");
                  return;
                }
                setPreview(file ? URL.createObjectURL(file) : null);
              }}
            />
            <p className="text-xs text-muted-foreground">
              PNG, JPG или WebP до 2 МиБ. Сохранится вместе с остальными
              данными.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-name">Название компании</Label>
          <Input
            id="profile-name"
            name="name"
            required
            maxLength={160}
            defaultValue={item.name}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-description">О компании</Label>
          <Textarea
            id="profile-description"
            name="description"
            maxLength={5000}
            defaultValue={item.description}
            rows={6}
            placeholder="Расскажите о компании и её подходе к строительству"
          />
        </div>
        <section className="space-y-4 border-t pt-5">
          <h3 className="text-lg">Контакты для покупателей</h3>
          <p className="text-sm text-muted-foreground">
            Выберите страну и введите номер без кода страны. Пустое поле
            скрывает соответствующую кнопку на страницах ЖК.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <ContactInput name="phone" label="Телефон" initial={item.phone} />
            <ContactInput name="whatsapp" label="WhatsApp" initial={item.whatsapp} />
          </div>
        </section>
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
        <div className="flex flex-wrap gap-3">
          <Button aria-busy={pending}>
            {pending ? "Сохраняем…" : "Сохранить изменения"}
          </Button>
          <Button variant="outline" type="button" onClick={cancel}>
            Отменить изменения
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
export function CompanyProfileForm(props: {
  item: Company;
  save: (company: Company) => void;
  onDirtyChange: (dirty: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  cancel: () => void;
}) {
  const resource = useResource<[CompanyLogo | null]>([
    `media/developers/${props.item.id}/logo`,
  ]);
  if (resource.loading) return <p role="status">Загружаем данные компании…</p>;
  if (resource.error)
    return (
      <div role="alert" className="space-y-3">
        <p>{resource.error}</p>
        <Button variant="outline" onClick={resource.retry}>
          Повторить
        </Button>
      </div>
    );
  return <Editor {...props} initialLogo={resource.data?.[0] ?? null} />;
}
