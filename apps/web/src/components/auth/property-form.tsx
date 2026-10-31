"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ConstructionFields,
  constructionFormData,
  type ConstructionData,
} from "../dashboard/construction-fields";
import { Textarea } from "@/components/ui/textarea";
export type Company = {
  phone?: string | null;
  whatsapp?: string | null;
  id: string;
  name: string;
  description: string;
  publicationStatus: string;
};
export type PropertyData = Record<string, string | number | null>;
export type Project = Company &
  ConstructionData & {
    developerId: string;
    city: string;
    address: string;
    description: string;
  };
export function PropertyForm({
  item,
  project = false,
  save,
  cancel,
  onPendingChange,
  embedded = false,
  onDirtyChange,
  cancelLabel = "Отмена",
}: {
  item?: Company | Project;
  project?: boolean;
  save: (data: PropertyData) => Promise<void>;
  cancel: () => void;
  onPendingChange?: (pending: boolean) => void;
  embedded?: boolean;
  onDirtyChange?: (value: boolean) => void;
  cancelLabel?: string;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const status = item?.publicationStatus ?? "DRAFT";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    setPending(true);
    onPendingChange?.(true);
    setError("");
    setMessage("");
    try {
      await save({
        ...data,
        ...(project ? constructionFormData(data) : {}),
        publicationStatus: status,
      });
      setMessage("Изменения сохранены.");
      onDirtyChange?.(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      onChange={() => {
        onDirtyChange?.(true);
        setMessage("");
      }}
      className={
        embedded ? "space-y-5" : "space-y-4 rounded-xl border bg-card p-5"
      }
    >
      {!embedded && (
        <h3 className="font-semibold">
          {item ? "Редактирование" : "Создание"} {project ? "ЖК" : "компании"}
        </h3>
      )}
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="property-name">Название</Label>
          <Input
            id="property-name"
            name="name"
            required
            maxLength={160}
            defaultValue={item?.name}
          />
        </div>
        {project && (
          <>
            {(
              [
                ["city", "Город", 120],
                ["address", "Адрес", 300],
              ] as const
            ).map(([key, label, max]) => (
              <div className="space-y-2" key={key}>
                <Label htmlFor={`property-${key}`}>{label}</Label>
                <Input
                  id={`property-${key}`}
                  name={key}
                  required
                  maxLength={max}
                  defaultValue={(item as Project | undefined)?.[key]}
                />
              </div>
            ))}
            <ConstructionFields
              initial={item as Project | undefined}
              onChange={() => {
                onDirtyChange?.(true);
                setMessage("");
              }}
            />
            <div className="space-y-2">
              <Label htmlFor="property-description">Описание</Label>
              <Textarea
                id="property-description"
                name="description"
                maxLength={5000}
                required={status === "PUBLISHED"}
                defaultValue={(item as Project | undefined)?.description}
              />
            </div>
          </>
        )}
        {!project && (
          <div className="space-y-2">
            <Label htmlFor="company-description">О компании</Label>
            <Textarea
              id="company-description"
              name="description"
              maxLength={5000}
              defaultValue={item?.description}
              placeholder="Расскажите о компании и её подходе к строительству"
            />
          </div>
        )}
        {!item && (
          <p className="text-sm text-muted-foreground">
            Сохраним черновик. Затем можно добавить фотографии и опубликовать
            объект.
          </p>
        )}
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
            {pending
              ? "Сохраняем…"
              : item
                ? "Сохранить изменения"
                : "Создать черновик"}
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            {cancelLabel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
