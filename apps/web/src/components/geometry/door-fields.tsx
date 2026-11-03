"use client";
import { useState } from "react";
import { useLengthUnit } from "./length-unit";
import type { PlanWall, DoorOpening } from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function DoorFields({
  wall,
  commit,
}: {
  wall: PlanWall;
  commit: (commands: EditorCommand[]) => boolean;
}) {
  const { unit, factor } = useLengthUnit();
  const doors = wall.doors ?? [];
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Дверные проёмы</h3>
      <p className="text-sm text-muted-foreground">
        Отступ отсчитывается от начала выбранной стены. Размеры в выбранных
        единицах; проём начинается от пола.
      </p>
      {doors.map((door, i) => (
        <form
          key={`${i}-${JSON.stringify(door)}`}
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            commit([
              {
                type: "setDoors",
                id: wall.id,
                doors: doors.map((d, j) =>
                  j === i
                    ? {
                        ...d,
                        type: String(f.get("type")) as DoorOpening["type"],
                        hinge: String(f.get("hinge")) as DoorOpening["hinge"],
                        swing: String(f.get("swing")) as DoorOpening["swing"],
                        offset: Number(f.get("offset")) / factor,
                        width: Number(f.get("width")) / factor,
                        height: Number(f.get("height")) / factor,
                      }
                    : d,
                ),
              },
            ]);
          }}
        >
          <DoorOptions door={door} name={`Дверь ${i + 1}`} />
          <label className="text-sm">
            Отступ {i + 1}, {unit}
            <Input
              className="w-28"
              name="offset"
              type="number"
              min="0"
              step="any"
              defaultValue={door.offset * factor}
              required
            />
          </label>
          <label className="text-sm">
            Ширина {i + 1}, {unit}
            <Input
              className="w-28"
              name="width"
              type="number"
              min={0.01 * factor}
              step="any"
              defaultValue={door.width * factor}
              required
            />
          </label>
          <label className="text-sm">
            Высота {i + 1}, {unit}
            <Input
              className="w-28"
              name="height"
              type="number"
              min={0.01 * factor}
              step="any"
              defaultValue={door.height * factor}
              required
            />
          </label>
          <Button type="submit" variant="outline">
            Изменить проём {i + 1}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              commit([
                {
                  type: "setDoors",
                  id: wall.id,
                  doors: doors.filter((_, j) => j !== i),
                },
              ])
            }
          >
            Удалить проём {i + 1}
          </Button>
        </form>
      ))}
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          Добавить дверь…
        </summary>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            commit([
              {
                type: "setDoors",
                id: wall.id,
                doors: [
                  ...doors,
                  {
                    type: String(f.get("type")) as DoorOpening["type"],
                    hinge: String(f.get("hinge")) as DoorOpening["hinge"],
                    swing: String(f.get("swing")) as DoorOpening["swing"],
                    offset: Number(f.get("offset")) / factor,
                    width: Number(f.get("width")) / factor,
                    height: Number(f.get("height")) / factor,
                  },
                ],
              },
            ]);
          }}
        >
          <DoorOptions name="Новая дверь" />
          <label className="text-sm">
            Отступ нового проёма, {unit}
            <Input
              className="w-32"
              name="offset"
              type="number"
              min="0"
              step="any"
              defaultValue={(50 / 100) * factor}
              required
            />
          </label>
          <label className="text-sm">
            Ширина нового проёма, {unit}
            <Input
              className="w-32"
              name="width"
              type="number"
              min={0.01 * factor}
              step="any"
              defaultValue={(90 / 100) * factor}
              required
            />
          </label>
          <label className="text-sm">
            Высота нового проёма, {unit}
            <Input
              className="w-32"
              name="height"
              type="number"
              min={0.01 * factor}
              step="any"
              defaultValue={(210 / 100) * factor}
              required
            />
          </label>
          <Button type="submit">Добавить дверной проём</Button>
        </form>
      </details>
    </section>
  );
}

function DoorOptions({ door, name }: { door?: DoorOpening; name: string }) {
  const [type, setType] = useState(
    door ? (door.type ?? "passage") : "interior",
  );
  return (
    <div className="grid w-full gap-3 sm:grid-cols-3">
      <label className="text-sm">
        Тип
        <select
          name="type"
          aria-label={`Тип: ${name}`}
          value={type}
          onChange={(e) =>
            setType(e.target.value as NonNullable<DoorOpening["type"]>)
          }
          className="h-10 w-full rounded-lg border bg-field px-3"
        >
          <option value="passage">Открытый проём</option>
          <option value="interior">Межкомнатная дверь</option>
          <option value="entrance">Входная дверь · закрыта</option>
          <option value="double">Двустворчатая дверь</option>
        </select>
      </label>
      {type === "interior" ? (
        <label className="text-sm">
          Петли
          <select
            name="hinge"
            defaultValue={door?.hinge ?? "start"}
            className="h-10 w-full rounded-lg border bg-field px-3"
          >
            <option value="start">У начала проёма</option>
            <option value="end">У конца проёма</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="hinge" value={door?.hinge ?? "start"} />
      )}
      {type === "interior" || type === "double" ? (
        <label className="text-sm">
          Сторона открывания
          <select
            name="swing"
            defaultValue={door?.swing ?? "sideA"}
            className="h-10 w-full rounded-lg border bg-field px-3"
          >
            <option value="sideB">Сторона 1 на плане</option>
            <option value="sideA">Сторона 2 на плане</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="swing" value={door?.swing ?? "sideA"} />
      )}
      {type === "entrance" && (
        <p className="text-sm text-muted-foreground">
          Входная дверь всегда закрыта и не открывается в прогулке.
        </p>
      )}
      {type === "double" && (
        <p className="text-sm text-muted-foreground">
          Две равные створки открываются вместе. Ширина задаётся для всего
          проёма.
        </p>
      )}
    </div>
  );
}
