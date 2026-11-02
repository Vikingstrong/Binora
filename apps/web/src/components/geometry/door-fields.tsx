"use client";
import { useLengthUnit } from "./length-unit";
import type { PlanWall } from "@binora/geometry";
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
                  offset: Number(f.get("offset")) / factor,
                  width: Number(f.get("width")) / factor,
                  height: Number(f.get("height")) / factor,
                },
              ],
            },
          ]);
        }}
      >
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
    </section>
  );
}
