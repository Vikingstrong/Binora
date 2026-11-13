"use client";
import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { FloorLayoutEditor } from "./floor-layout-editor";
import { PlanLibrary, type LibraryPlan } from "./plan-library";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dashboardRequest as request } from "./request";
type Apartment = {
  id?: string;
  number: string;
  rooms: number;
  area: string;
  price: string | null;
  currency: string | null;
  status: string;
  publicationStatus: string;
  floorPlanId: string | null;
  description: string;
  photos?: { id: string }[];
};
type Floor = { id: string; number: number; apartments: Apartment[] };
type Plan = LibraryPlan;
const blank = (): Apartment => ({
  number: "",
  rooms: 1,
  area: "",
  price: null,
  currency: null,
  status: "AVAILABLE",
  publicationStatus: "DRAFT",
  floorPlanId: null,
  description: "",
});
const control =
  "h-11 w-full rounded-lg border border-input bg-field px-3 text-base";
async function upload(path: string, file: File, name?: string) {
  const data = new FormData();
  data.set("file", file);
  if (name) data.set("name", name);
  const response = await fetch(`/api/admin/${path}`, {
    method: "POST",
    headers: { "X-Binora-Request": "1" },
    body: data,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result?.error?.message ?? "Не удалось загрузить изображение",
    );
  return result;
}
function Fields({
  value,
  onChange,
  plans,
  number = true,
}: {
  value: Apartment;
  onChange: (v: Apartment) => void;
  plans: Plan[];
  number?: boolean;
}) {
  const set = (key: keyof Apartment, v: unknown) =>
    onChange({ ...value, [key]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {number && (
        <label className="space-y-2">
          <span>Номер квартиры</span>
          <Input
            required
            maxLength={30}
            value={value.number}
            onChange={(e) => set("number", e.target.value)}
          />
        </label>
      )}
      <label className="space-y-2">
        <span>Комнат</span>
        <select
          className={control}
          value={value.rooms}
          onChange={(e) => set("rooms", Number(e.target.value))}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0].map((n) => (
            <option key={n} value={n}>
              {n === 0 ? "Студия" : n}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span>Площадь, м²</span>
        <Input
          type="number"
          min="0.01"
          max="999999.99"
          step="0.01"
          required
          value={value.area}
          onChange={(e) => set("area", e.target.value)}
        />
      </label>
      <label className="space-y-2">
        <span>Цена квартиры (пусто — по запросу)</span>
        <Input
          type="number"
          min="0"
          step="0.01"
          value={value.price ?? ""}
          onChange={(e) =>
            onChange({
              ...value,
              price: e.target.value || null,
              currency: e.target.value ? (value.currency ?? "TJS") : null,
            })
          }
        />
      </label>
      {value.price !== null && (
        <label className="space-y-2">
          <span>Валюта</span>
          <select
            className={control}
            value={value.currency ?? "TJS"}
            onChange={(e) => set("currency", e.target.value)}
          >
            <option>TJS</option>
            <option>USD</option>
          </select>
        </label>
      )}
      <label className="space-y-2">
        <span>Планировка</span>
        <select
          className={control}
          value={value.floorPlanId ?? ""}
          onChange={(e) => set("floorPlanId", e.target.value || null)}
        >
          <option value="">Без чертежа</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span>Статус продажи</span>
        <select
          className={control}
          value={value.status}
          onChange={(e) => set("status", e.target.value)}
        >
          <option value="AVAILABLE">Доступна</option>
          <option value="RESERVED">Забронирована</option>
          <option value="SOLD">Продана</option>
        </select>
      </label>
      <label className="space-y-2">
        <span>Публикация</span>
        <select
          className={control}
          value={value.publicationStatus}
          onChange={(e) => set("publicationStatus", e.target.value)}
        >
          <option value="DRAFT">Черновик</option>
          <option value="PUBLISHED">Опубликована</option>
        </select>
      </label>
      <label className="space-y-2 sm:col-span-2">
        <span>Описание квартиры</span>
        <Textarea
          maxLength={5000}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </label>
    </div>
  );
}
export function Inventory({
  building,
}: {
  building: { id: string; name: string; floorsCount: number };
}) {
  const [layoutDirty, setLayoutDirty] = useState(false);
  const base = `buildings/${building.id}`;
  const [floors, setFloors] = useState<Floor[]>([]),
    [plans, setPlans] = useState<Plan[]>([]);
  const [floor, setFloor] = useState(1),
    [editor, setEditor] = useState<Apartment | null>(null),
    [templates, setTemplates] = useState<Apartment[]>([blank()]);
  const [range, setRange] = useState({ from: 1, to: 1, startNumber: 1 }),
    [preview, setPreview] = useState<(Apartment & { floor: number })[] | null>(
      null,
    );
  const [mode, setMode] = useState<"floors" | "generate" | "plans" | "layout">(
      "floors",
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loaded, setLoaded] = useState(false);
  async function load() {
    const [f, p] = await Promise.all([
      request(`admin/${base}/floors`),
      request(`admin/${base}/plans`),
    ]);
    setFloors(f as Floor[]);
    setPlans(p as Plan[]);
    setLoaded(true);
  }
  useEffect(() => {
    let active = true;
    Promise.all([
      request(`admin/${base}/floors`),
      request(`admin/${base}/plans`),
    ])
      .then(([f, p]) => {
        if (active) {
          setFloors(f as Floor[]);
          setPlans(p as Plan[]);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base]);
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }
  const payload = {
    ...range,
    apartments: templates.map((t, i) => ({ ...t, number: String(i + 1) })),
  };
  return (
    <section className="space-y-5 border-t pt-6">
      <h3>{building.name}: этажи и квартиры</h3>
      <div className="flex flex-wrap gap-2">
        {(["floors", "generate", "plans", "layout"] as const).map((m, i) => (
          <Button
            key={m}
            variant={mode === m ? "default" : "outline"}
            disabled={busy}
            onClick={() => {
              if (
                layoutDirty &&
                !window.confirm(
                  "Покинуть схему этажа без сохранения изменений?",
                )
              )
                return;
              setMode(m);
              setEditor(null);
            }}
          >
            {
              [
                "Квартиры по этажам",
                "Заполнить этажи",
                "Типовые планировки",
                "Схема этажа",
              ][i]
            }
          </Button>
        ))}
      </div>
      {error && (
        <div role="alert" className="space-y-2 text-destructive">
          <p>{error}</p>
          {!loaded && <Button onClick={() => void act(load)}>Повторить</Button>}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {!loaded && !error && <p role="status">Загрузка…</p>}
      <fieldset disabled={busy || !loaded} className="min-w-0 space-y-5">
        {mode === "layout" && (
          <>
            <label className="block max-w-xs">
              Этаж
              <Input
                type="number"
                min={1}
                max={building.floorsCount}
                value={floor}
                onChange={(e) => {
                  if (
                    Number.isInteger(e.target.valueAsNumber) &&
                    e.target.valueAsNumber >= 1 &&
                    e.target.valueAsNumber <= building.floorsCount &&
                    (!layoutDirty ||
                      window.confirm(
                        "Перейти на другой этаж без сохранения изменений схемы?",
                      ))
                  )
                    setFloor(e.target.valueAsNumber);
                }}
              />
            </label>
            <FloorLayoutEditor
              key={`${building.id}-${floor}`}
              buildingId={building.id}
              floor={floor}
              floorsCount={building.floorsCount}
              onDirtyChange={setLayoutDirty}
            />
          </>
        )}
        {mode === "floors" && (
          <>
            <label className="block max-w-xs space-y-2">
              <span>Этаж</span>
              <Input
                type="number"
                min={1}
                max={building.floorsCount}
                value={floor}
                onChange={(e) => {
                  setFloor(Number(e.target.value));
                  setEditor(null);
                }}
              />
            </label>
            <p>
              Квартир на этаже:{" "}
              {floors.find((f) => f.number === floor)?.apartments.length ?? 0}
            </p>
            <Button onClick={() => setEditor(blank())}>
              Добавить квартиру
            </Button>
            <div className="grid gap-3 sm:grid-cols-2">
              {floors
                .find((f) => f.number === floor)
                ?.apartments.map((a) => (
                  <Button
                    key={a.id}
                    variant="outline"
                    className="h-auto justify-start whitespace-normal p-4 text-left"
                    onClick={() => setEditor(a)}
                  >
                    № {a.number} ·{" "}
                    {a.rooms === 0 ? "Студия" : `${a.rooms}-комн.`} · {a.area}{" "}
                    м² ·{" "}
                    {a.publicationStatus === "DRAFT"
                      ? "Черновик"
                      : a.status === "AVAILABLE"
                        ? "Доступна"
                        : a.status === "RESERVED"
                          ? "Бронь"
                          : "Продана"}
                  </Button>
                ))}
            </div>
            {editor && (
              <form
                className="space-y-5 rounded-xl border bg-card p-5"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void act(async () => {
                    await request(
                      `admin/${base}/floors/${floor}/apartments${editor.id ? "/" + editor.id : ""}`,
                      editor.id ? "PUT" : "POST",
                      editor,
                    );
                    await load();
                    setEditor(null);
                    setNotice("Квартира сохранена.");
                  });
                }}
              >
                <h3>
                  {editor.id ? `Квартира № ${editor.number}` : "Новая квартира"}
                </h3>
                <Fields value={editor} onChange={setEditor} plans={plans} />
                {editor.id && (
                  <label className="block space-y-2">
                    <span>
                      Добавить фото квартиры (JPEG, PNG, WebP, до 5 МБ; до 12
                      фото)
                    </span>
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file)
                          void act(async () => {
                            await upload(
                              `${base}/apartments/${editor.id}/photos`,
                              file,
                            );
                            await load();
                            setEditor({
                              ...editor,
                              photos: (
                                (await request(
                                  `admin/${base}/floors`,
                                )) as Floor[]
                              )
                                .flatMap((f) => f.apartments)
                                .find((a) => a.id === editor.id)?.photos,
                            });
                            setNotice("Фото добавлено.");
                          });
                      }}
                    />
                  </label>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {editor.photos?.map((p) => (
                    <div key={p.id} className="space-y-2">
                      <Image
                        unoptimized
                        src={`/api/admin/${base}/photos/${p.id}`}
                        alt="Фото квартиры"
                        width={400}
                        height={300}
                        className="h-auto w-full"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          void act(async () => {
                            await request(
                              `admin/${base}/photos/${p.id}`,
                              "DELETE",
                              {},
                            );
                            setEditor({
                              ...editor,
                              photos: editor.photos?.filter(
                                (x) => x.id !== p.id,
                              ),
                            });
                            await load();
                          })
                        }
                      >
                        Удалить фото
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-3">
                  <Button type="submit">
                    {busy ? "Сохраняем…" : "Сохранить квартиру"}
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setEditor(null)}
                  >
                    Отмена
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
        {mode === "generate" && (
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const rows = await request(
                  `admin/${base}/preview`,
                  "POST",
                  payload,
                );
                setPreview(rows as (Apartment & { floor: number })[]);
              });
            }}
          >
            <p className="text-muted-foreground">
              Заполните квартиры одного этажа. Шаблон повторится на выбранных
              этажах. Существующие квартиры сохраняются; новые номера должны
              быть уникальны в корпусе. После создания каждую квартиру можно
              изменить отдельно.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              {(["from", "to", "startNumber"] as const).map((k, i) => (
                <label key={k} className="space-y-2">
                  <span>
                    {["С этажа", "По этаж", "Первый номер квартиры"][i]}
                  </span>
                  <Input
                    required
                    type="number"
                    min={1}
                    max={k === "startNumber" ? 999999 : building.floorsCount}
                    value={range[k]}
                    onChange={(e) => {
                      setRange({ ...range, [k]: Number(e.target.value) });
                      setPreview(null);
                    }}
                  />
                </label>
              ))}
            </div>
            {templates.map((t, i) => (
              <div key={i} className="space-y-4 border-t pt-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold">Квартира {i + 1} на этаже</h4>
                  {templates.length > 1 && (
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => {
                        setTemplates(templates.filter((_, n) => n !== i));
                        setPreview(null);
                      }}
                    >
                      Убрать
                    </Button>
                  )}
                </div>
                <Fields
                  number={false}
                  value={t}
                  plans={plans}
                  onChange={(v) => {
                    setTemplates(templates.map((x, n) => (n === i ? v : x)));
                    setPreview(null);
                  }}
                />
              </div>
            ))}
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setTemplates([...templates, blank()]);
                  setPreview(null);
                }}
              >
                Ещё квартира в шаблон
              </Button>
              <Button type="submit">Проверить результат</Button>
            </div>
            {preview && (
              <section className="space-y-4">
                <h4 className="font-semibold">
                  Будет создано квартир: {preview.length}
                </h4>
                <div className="max-h-80 overflow-auto rounded-lg border p-3">
                  {preview.map((a) => (
                    <p key={a.number}>
                      Этаж {a.floor} · № {a.number} ·{" "}
                      {a.rooms === 0 ? "Студия" : `${a.rooms}-комн.`} · {a.area}{" "}
                      м² · {a.price ?? "Цена по запросу"} {a.currency}
                    </p>
                  ))}
                </div>
                <Button
                  type="button"
                  onClick={() =>
                    void act(async () => {
                      await request(`admin/${base}/generate`, "POST", payload);
                      await load();
                      setPreview(null);
                      setMode("floors");
                      setNotice("Этажи и квартиры созданы.");
                    })
                  }
                >
                  Подтвердить создание
                </Button>
              </section>
            )}
          </form>
        )}
        {mode === "plans" && (
          <>
            <Button variant="outline" onClick={() => void act(load)}>
              Обновить библиотеку
            </Button>
            <PlanLibrary
              plans={plans}
              buildingId={building.id}
              refresh={load}
              act={act}
              busy={busy}
              error={error}
            />
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const file = data.get("file") as File;
                void act(async () => {
                  await upload(`${base}/plans`, file, String(data.get("name")));
                  await load();
                  setNotice("Планировка добавлена.");
                });
              }}
            >
              <Label htmlFor="plan-name">Название планировки</Label>
              <Input id="plan-name" name="name" required maxLength={160} />
              <Label htmlFor="plan-file">
                2D-чертёж (JPEG, PNG, WebP до 5 МБ)
              </Label>
              <Input
                id="plan-file"
                name="file"
                required
                type="file"
                accept="image/jpeg,image/png,image/webp"
              />
              <Button>Добавить планировку</Button>
            </form>
          </>
        )}
      </fieldset>
    </section>
  );
}
