"use client";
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
  const windows = wall.windows ?? [];
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Оконные проёмы</h3>
      <p className="text-sm text-muted-foreground">
        Отступ отсчитывается от начала выбранной стены. Размеры в сантиметрах;
        высота подоконника отсчитывается от пола.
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
                        offset: Number(f.get("offset")) / 100,
                        width: Number(f.get("width")) / 100,
                        height: Number(f.get("height")) / 100,
                        sill: Number(f.get("sill")) / 100,
                      }
                    : d,
                ),
              },
            ]);
          }}
        >
          <label className="text-sm">
            Отступ окна {i + 1}, см
            <Input
              className="w-28"
              name="offset"
              type="number"
              min="0"
              step="any"
              defaultValue={door.offset * 100}
              required
            />
          </label>
          <label className="text-sm">
            Ширина окна {i + 1}, см
            <Input
              className="w-28"
              name="width"
              type="number"
              min="1"
              step="any"
              defaultValue={door.width * 100}
              required
            />
          </label>
          <label className="text-sm">
            Высота окна {i + 1}, см
            <Input
              className="w-28"
              name="height"
              type="number"
              min="1"
              step="any"
              defaultValue={door.height * 100}
              required
            />
          </label>
          <label className="text-sm">
            Подоконник {i + 1}, см
            <Input
              className="w-28"
              name="sill"
              type="number"
              min="1"
              step="any"
              defaultValue={door.sill * 100}
              required
            />
          </label>
          <Button type="submit">
            Изменить окно {i + 1}
          </Button>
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
                  offset: Number(f.get("offset")) / 100,
                  width: Number(f.get("width")) / 100,
                  height: Number(f.get("height")) / 100,
                  sill: Number(f.get("sill")) / 100,
                },
              ],
            },
          ]);
        }}
      >
        <label className="text-sm">
          Отступ нового окна, см
          <Input
            className="w-32"
            name="offset"
            type="number"
            min="0"
            step="any"
            defaultValue="50"
            required
          />
        </label>
        <label className="text-sm">
          Ширина нового окна, см
          <Input
            className="w-32"
            name="width"
            type="number"
            min="1"
            step="any"
            defaultValue="150"
            required
          />
        </label>
        <label className="text-sm">
          Высота нового окна, см
          <Input
            className="w-32"
            name="height"
            type="number"
            min="1"
            step="any"
            defaultValue="140"
            required
          />
        </label>
        <label className="text-sm">
          Подоконник нового окна, см
          <Input
            className="w-32"
            name="sill"
            type="number"
            min="1"
            step="any"
            defaultValue="90"
            required
          />
        </label>
        <Button type="submit">Добавить оконный проём</Button>
      </form>
    </section>
  );
}
