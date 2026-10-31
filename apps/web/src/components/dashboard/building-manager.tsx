"use client";
import { Inventory } from "./inventory";
import { useEffect, useState, type FormEvent } from "react";
import { ManagementPanel } from "../auth/management-panel";
import type { Project } from "../auth/property-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { dashboardRequest as request } from "./request";
type Building = {
  id: string;
  description?: string;
  projectId: string;
  name: string;
  floorsCount: number;
};
function BuildingForm({
  item,
  save,
  cancel,
  onPendingChange,
}: {
  item?: Building;
  save: (data: {
    name: string;
    floorsCount: number;
    description?: string;
  }) => Promise<void>;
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
        description: String(data.get("description") ?? ""),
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
            Количество этажей в корпусе. Квартиры можно добавить вручную или
            заполнить этажи по шаблону.
          </p>
        </div>
        <label className="block space-y-2">
          <span>Описание корпуса</span>
          <Textarea
            name="description"
            maxLength={5000}
            defaultValue={item?.description}
          />
        </label>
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
export function Buildings({ project }: { project: Project }) {
  const [items, setItems] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<{ item?: Building } | null>(null);
  const [selected, setSelected] = useState<Building | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    void request(`admin/projects/${project.id}/buildings`)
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
  async function save(data: {
    name: string;
    floorsCount: number;
    description?: string;
  }) {
    const result = (await request(
      `admin/projects/${project.id}/buildings${editor?.item ? `/${editor.item.id}` : ""}`,
      editor?.item ? "PUT" : "POST",
      data,
    )) as Building;
    setItems((prev) =>
      [...prev.filter((b) => b.id !== result.id), result].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    if (selected?.id === result.id) setSelected(result);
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
            onClick={() => setSelected(b)}
            className="rounded-xl border bg-card p-5 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <span className="block break-words text-lg font-semibold">
              {b.name}
            </span>
            <span className="mt-2 block text-sm text-muted-foreground">
              Этажность: {b.floorsCount}
            </span>
            <span className="mt-5 block text-sm text-link">
              Этажи и квартиры
            </span>
          </button>
        ))}
      </div>
      {!loading && !error && !items.length && (
        <p className="text-muted-foreground">Корпусов пока нет.</p>
      )}
      {selected && (
        <>
          <Button
            variant="outline"
            onClick={() => setEditor({ item: selected })}
          >
            Изменить название и этажность
          </Button>
          <Inventory
            key={`${selected.id}:${selected.floorsCount}`}
            building={selected}
          />
        </>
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
