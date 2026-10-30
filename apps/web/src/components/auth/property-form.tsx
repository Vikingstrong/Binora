"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export type Company = { id: string; name: string; publicationStatus: string };
export type Project = Company & {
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
}: {
  item?: Company | Project;
  project?: boolean;
  save: (data: Record<string, string>) => Promise<void>;
  cancel: () => void;
  onPendingChange?: (pending: boolean) => void;
  embedded?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState(item?.publicationStatus ?? "DRAFT");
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
      await save({ ...data, publicationStatus: status });
      setMessage("Изменения сохранены.");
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
      className={
        embedded ? "space-y-5" : "space-y-4 rounded-xl border bg-card p-5"
      }
    >
      {!embedded && (
        <h3 className="font-semibold">
          {item ? "Редактирование" : "Создание"} {project ? "ЖК" : "компании"}
        </h3>
      )}
      <fieldset disabled={pending} className="space-y-4">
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
        <div className="space-y-2">
          <Label htmlFor="property-status">Публикация</Label>
          <Select value={status} onValueChange={setStatus} disabled={!item}>
            <SelectTrigger id="property-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DRAFT">Черновик</SelectItem>
              <SelectItem value="PUBLISHED">Опубликовано</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">
          {item
            ? "Для публикации добавьте хотя бы одну фотографию. Для ЖК также заполните описание. Снятие компании с публикации скрывает её ЖК и фотографии от посетителей."
            : "Сначала создайте черновик, затем добавьте фотографии и опубликуйте объект."}
        </p>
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
        <div className="flex gap-3">
          <Button aria-busy={pending}>
            {pending ? "Сохраняем…" : "Сохранить"}
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            Отмена
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
