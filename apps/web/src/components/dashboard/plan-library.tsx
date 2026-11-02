"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { dashboardRequest } from "./request";
export type LibraryPlan = {
  id: string;
  name: string;
  drawingUrl: string | null;
  editorRevision: number;
  _count: { apartments: number };
};
export function PlanLibrary({
  plans,
  buildingId,
  refresh,
  act,
  busy,
  error,
}: {
  plans: LibraryPlan[];
  buildingId: string;
  refresh: () => Promise<void>;
  act: (work: () => Promise<void>) => Promise<void>;
  busy: boolean;
  error: string;
}) {
  const [selected, setSelected] = useState<{
    plan: LibraryPlan;
    remove: boolean;
  } | null>(null);
  const [scope, setScope] = useState("copy");
  return (
    <>
      <p className="text-muted-foreground">
        Библиотека компании: создайте чертежи заранее и выбирайте их при
        добавлении квартир в любом корпусе. Номер, комнаты и площадь задаются у
        квартиры.
      </p>
      {!plans.length && (
        <p>Планировок пока нет. Загрузите первый чертёж ниже.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((p) => (
          <article
            key={p.id}
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            {p.drawingUrl && (
              <Image
                unoptimized
                src={`/api/admin/buildings/${buildingId}/plans/${p.id}/drawing`}
                alt={`Чертёж: ${p.name}`}
                width={500}
                height={300}
                className="h-48 w-full object-contain"
              />
            )}
            <h4 className="font-semibold">{p.name}</h4>
            <p>Связанных квартир: {p._count.apartments}</p>
            <Link
              className="text-link underline"
              href={`/geometry-editor/${buildingId}/${p.id}`}
            >
              Редактировать 3D-планировку
            </Link>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() => {
                  setScope(p._count.apartments ? "copy" : "update");
                  setSelected({ plan: p, remove: false });
                }}
              >
                Изменить чертёж
              </Button>
              <Button
                variant="outline"
                disabled={busy || p._count.apartments > 0}
                onClick={() => setSelected({ plan: p, remove: true })}
              >
                Удалить
              </Button>
            </div>
            {p._count.apartments > 0 && (
              <p className="text-sm text-muted-foreground">
                Для удаления сначала замените планировку у связанных квартир.
              </p>
            )}
          </article>
        ))}
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selected?.remove ? "Удалить планировку?" : "Изменить планировку"}
            </DialogTitle>
            <DialogDescription>
              {selected?.remove
                ? "Чертёж и сохранённый 3D-план будут удалены из библиотеки. Это действие нельзя отменить."
                : "Можно изменить название, загрузить новый чертёж или создать независимую копию. При замене изображения потребуется заново проверить масштаб и совмещение стен."}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {selected &&
            (selected.remove ? (
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                >
                  Отмена
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await dashboardRequest(
                        `admin/buildings/${buildingId}/plans/${selected.plan.id}`,
                        "DELETE",
                        { revision: selected.plan.editorRevision },
                      );
                      await refresh();
                      setSelected(null);
                    })
                  }
                >
                  Удалить планировку
                </Button>
              </DialogFooter>
            ) : (
              <form
                className="space-y-4"
                key={selected.plan.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  data.set("revision", String(selected.plan.editorRevision));
                  data.set("mode", scope);
                  const file = data.get("file");
                  if (file instanceof File && !file.size) data.delete("file");
                  void act(async () => {
                    const res = await fetch(
                      `/api/admin/buildings/${buildingId}/plans/${selected.plan.id}`,
                      {
                        method: "PUT",
                        headers: { "X-Binora-Request": "1" },
                        body: data,
                      },
                    );
                    if (!res.ok) {
                      const result = await res.json();
                      throw new Error(
                        result?.error?.message ??
                          "Не удалось изменить планировку. Обновите список и повторите.",
                      );
                    }
                    await refresh();
                    setSelected(null);
                  });
                }}
              >
                <label className="block space-y-2">
                  Название
                  <Input
                    name="name"
                    defaultValue={selected.plan.name}
                    required
                    maxLength={160}
                    disabled={busy}
                  />
                </label>
                <label className="block space-y-2">
                  Новый 2D-чертёж (необязательно, до 5 МБ)
                  <Input
                    type="file"
                    name="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busy}
                  />
                </label>
                <label className="block space-y-2">
                  Как сохранить
                  <select
                    className="h-10 w-full rounded-md border border-input bg-field px-3"
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                    disabled={busy}
                  >
                    <option value="copy">Создать копию</option>
                    <option value="update">
                      Изменить для всех связанных квартир (
                      {selected.plan._count.apartments})
                    </option>
                  </select>
                </label>
                <p className="text-sm text-muted-foreground">
                  Копия не меняет квартиры. После сохранения выберите её в форме
                  нужной квартиры.
                </p>
                <label className="block space-y-2">
                  Существующая 3D-разметка
                  <select
                    name="geometryAction"
                    className="h-10 w-full rounded-md border border-input bg-field px-3"
                    disabled={busy}
                  >
                    <option value="keep">Сохранить стены, двери и окна</option>
                    <option value="reset">Очистить и начать заново</option>
                  </select>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" required disabled={busy} />
                  <span className="text-sm">
                    Подтверждаю выбранные изменения и их применение{" "}
                    {scope === "copy"
                      ? "к новой копии"
                      : "ко всем связанным квартирам"}
                    .
                  </span>
                </label>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setSelected(null)}
                  >
                    Отмена
                  </Button>
                  <Button disabled={busy}>
                    {busy ? "Сохраняем…" : "Подтвердить и сохранить"}
                  </Button>
                </DialogFooter>
              </form>
            ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
