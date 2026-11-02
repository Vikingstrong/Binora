"use client";
import { useLengthUnit } from "./length-unit";
import type { PlanWall } from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function WindowFields({
  wall,
  commit,
}: {
  wall: PlanWall;
  commit: (commands: EditorCommand[]) => boolean;
}) {
  const { unit, factor } = useLengthUnit();
  const windows = wall.windows ?? [];
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Оконные проёмы</h3>
      <p className="text-sm text-muted-foreground">
        Отступ отсчитывается от начала выбранной стены. Размеры в выбранных
        единицах; высота подоконника отсчитывается от пола.
      </p>
      {windows.map((door, i) => (
        <form
          key={`${i}-${JSON.stringify(door)}`}
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            commit([
              {
                type: "setWindows",
                id: wall.id,
                windows: windows.map((d, j) =>
                  j === i
                    ? {
                        offset: Number(f.get("offset")) / factor,
                        width: Number(f.get("width")) / factor,
                        height: Number(f.get("height")) / factor,
                        sill: Number(f.get("sill")) / factor,
                      }
                    : d,
                ),
              },
            ]);
          }}
        >
          <label className="text-sm">
            Отступ окна {i + 1}, {unit}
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
            Ширина окна {i + 1}, {unit}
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
            Высота окна {i + 1}, {unit}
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
          <label className="text-sm">
            Подоконник {i + 1}, {unit}
            <Input
              className="w-28"
              name="sill"
              type="number"
              min={0.01 * factor}
              step="any"
              defaultValue={door.sill * factor}
              required
            />
          </label>
          <Button type="submit">Изменить окно {i + 1}</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              commit([
                {
                  type: "setWindows",
                  id: wall.id,
                  windows: windows.filter((_, j) => j !== i),
                },
              ])
            }
          >
            Удалить окно {i + 1}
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
              type: "setWindows",
              id: wall.id,
              windows: [
                ...windows,
                {
                  offset: Number(f.get("offset")) / factor,
                  width: Number(f.get("width")) / factor,
                  height: Number(f.get("height")) / factor,
                  sill: Number(f.get("sill")) / factor,
                },
              ],
            },
          ]);
        }}
      >
        <label className="text-sm">
          Отступ нового окна, {unit}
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
          Ширина нового окна, {unit}
          <Input
            className="w-32"
            name="width"
            type="number"
            min={0.01 * factor}
            step="any"
            defaultValue={(150 / 100) * factor}
            required
          />
        </label>
        <label className="text-sm">
          Высота нового окна, {unit}
          <Input
            className="w-32"
            name="height"
            type="number"
            min={0.01 * factor}
            step="any"
            defaultValue={(140 / 100) * factor}
            required
          />
        </label>
        <label className="text-sm">
          Подоконник нового окна, {unit}
          <Input
            className="w-32"
            name="sill"
            type="number"
            min={0.01 * factor}
            step="any"
            defaultValue={(90 / 100) * factor}
            required
          />
        </label>
        <Button type="submit">Добавить оконный проём</Button>
      </form>
    </section>
  );
}
