"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PublicApartment } from "@/lib/public-apartments";
const selectClass = "h-11 min-w-0 w-full rounded-lg border border-input bg-field px-3";
export function ProjectApartments({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<PublicApartment[]>([]),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(6),
    [building, setBuilding] = useState(""),
    [rooms, setRooms] = useState(""),
    [reserved, setReserved] = useState(false),
    [sort, setSort] = useState("default"),
    [maxPrice, setMaxPrice] = useState("");
  const [minArea, setMinArea] = useState(""),
    [maxArea, setMaxArea] = useState(""),
    [minFloor, setMinFloor] = useState(""),
    [maxFloor, setMaxFloor] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/publications/apartments/project/${projectId}`, {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        setItems(await r.json());
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Не удалось загрузить квартиры");
      });
    return () => controller.abort();
  }, [projectId, attempt]);
  const rows = items
    .filter(
      (a) =>
        (a.status === "AVAILABLE" || (reserved && a.status === "RESERVED")) &&
        (!minArea || Number(a.area) >= Number(minArea)) &&
        (!maxArea || Number(a.area) <= Number(maxArea)) &&
        (!minFloor || a.floor >= Number(minFloor)) &&
        (!maxFloor || a.floor <= Number(maxFloor)) &&
        (!building || a.building.name === building) &&
        (!rooms || String(a.rooms) === rooms) &&
        (!maxPrice ||
          (a.currency === "TJS" &&
            a.price !== null &&
            Number(a.price) <= Number(maxPrice))),
    )
    .sort((a, b) => {
      if (sort === "default" && (a.rooms === 0) !== (b.rooms === 0))
        return a.rooms === 0 ? 1 : -1;
      if (sort === "area") return Number(a.area) - Number(b.area);
      if (sort === "floor") return a.floor - b.floor;
      if (a.price === null) return b.price === null ? 0 : 1;
      if (b.price === null) return -1;
      return (
        (a.currency ?? "").localeCompare(b.currency ?? "") ||
        (Number(a.price) - Number(b.price)) * (sort === "priceDesc" ? -1 : 1)
      );
    });
  const reset = () => setLimit(6);
  return (
    <section className="mt-12 space-y-6" aria-labelledby="apartments-heading">
      <h2 id="apartments-heading">Квартиры в ЖК</h2>
      {!loaded && !error && <p role="status">Загружаем квартиры…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setAttempt((n) => n + 1);
            }}
          >
            Повторить
          </Button>
        </div>
      )}
      {loaded && (
        <>
          <div className="grid grid-cols-2 items-end gap-4 md:grid-cols-4">
            {[
              { label: "Площадь от, м²", value: minArea, set: setMinArea },
              { label: "Площадь до, м²", value: maxArea, set: setMaxArea },
              { label: "Этаж от", value: minFloor, set: setMinFloor },
              { label: "Этаж до", value: maxFloor, set: setMaxFloor },
            ].map((f) => (
              <label key={f.label} className="grid min-w-0 gap-2 text-sm">
                {f.label}
                <Input
                  className="min-w-0 w-full"
                  type="number"
                  min="0"
                  step={f.label.startsWith("Этаж") ? "1" : "0.01"}
                  value={f.value}
                  onChange={(e) => {
                    f.set(e.target.value);
                    reset();
                  }}
                />
              </label>
            ))}
            <label className="grid min-w-0 gap-2 text-sm">
              Корпус
              <select
                className={selectClass}
                value={building}
                onChange={(e) => {
                  setBuilding(e.target.value);
                  reset();
                }}
              >
                <option value="">Все корпуса</option>
                {Array.from(new Set(items.map((a) => a.building.name))).map(
                  (b) => (
                    <option key={b}>{b}</option>
                  ),
                )}
              </select>
            </label>
            <label className="grid min-w-0 gap-2 text-sm">
              Комнаты
              <select
                className={selectClass}
                value={rooms}
                onChange={(e) => {
                  setRooms(e.target.value);
                  reset();
                }}
              >
                <option value="">Любое количество</option>
                {Array.from(new Set(items.map((a) => a.rooms)))
                  .sort((a, b) => (a === 0 ? Infinity : a) - (b === 0 ? Infinity : b))
                  .map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Студия" : n}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-2 text-sm">
              Цена до, TJS
              <Input
                className="min-w-0 w-full"
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  reset();
                }}
              />
            </label>
            <label className="grid min-w-0 gap-2 text-sm">
              Сортировка
              <select
                className={selectClass}
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  reset();
                }}
              >
                <option value="default">По умолчанию</option>
                <option value="price">Сначала дешевле</option>
                <option value="priceDesc">Сначала дороже</option>
                <option value="area">По площади</option>
                <option value="floor">По этажу</option>
              </select>
            </label>
            <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm md:col-span-4">
              <input
                type="checkbox"
                checked={reserved}
                onChange={(e) => {
                  setReserved(e.target.checked);
                  reset();
                }}
              />
              Включить забронированные
            </label>
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            Найдено квартир: {rows.length}
          </p>
          <div className="divide-y">
            {rows.slice(0, limit).map((a) => (
              <Link
                key={a.id}
                href={`/apartments/${a.id}`}
                className="grid gap-4 px-4 py-6 sm:px-6 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[1fr_1fr_1fr_6rem]"
              >
                <div>
                  <h3 className="text-lg">
                    {a.rooms === 0 ? "Студия" : `${a.rooms}-комнатная квартира`}
                  </h3>
                  <p className="mt-2 text-muted-foreground">
                    {a.building.name} · № {a.number}
                  </p>
                </div>
                <div>
                  <p>
                    {a.area} м² · {a.floor} этаж из {a.building.floorsCount}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {a.status === "RESERVED" ? "Забронирована" : "Доступна"}
                  </p>
                </div>
                <div>
                  <p className="font-bold">
                    {a.price === null
                      ? "Цена по запросу"
                      : `${Number(a.price).toLocaleString("ru-RU")} ${a.currency}`}
                  </p>
                  {a.price !== null && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {Math.round(
                        Number(a.price) / Number(a.area),
                      ).toLocaleString("ru-RU")}{" "}
                      {a.currency}/м²
                    </p>
                  )}
                </div>
                {a.drawingUrl && (
                  <Image
                    unoptimized
                    src={a.drawingUrl}
                    alt="Планировка квартиры"
                    width={96}
                    height={96}
                    className="h-24 w-24 object-contain"
                  />
                )}
              </Link>
            ))}
          </div>
          {!rows.length && <p>По выбранным условиям квартир нет.</p>}
          {rows.length > limit && (
            <Button variant="outline" onClick={() => setLimit((n) => n + 6)}>
              Показать ещё (осталось {rows.length - limit})
            </Button>
          )}
        </>
      )}
    </section>
  );
}
