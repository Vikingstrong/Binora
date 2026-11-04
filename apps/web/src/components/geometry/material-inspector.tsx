"use client";
import type { FloorPlanGeometry } from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
import { MaterialForm, type MaterialPreview } from "./material-panel";
import { materialTargetLabel, type MaterialTarget } from "./material-target";
import { Button } from "@/components/ui/button";
export function MaterialInspector({
  geometry,
  target,
  onClear,
  commit,
  onPreview,
}: {
  geometry: FloorPlanGeometry;
  target: MaterialTarget | null;
  onClear: () => void;
  commit: (commands: EditorCommand[]) => boolean;
  onPreview: (preview: MaterialPreview) => void;
}) {
  if (!target)
    return (
      <div
        className="pointer-events-none absolute left-2 right-2 top-2 z-10 rounded-lg border bg-card px-3 py-2 text-sm text-card-foreground"
        role="status"
      >
        Нажмите на поверхность, чтобы изменить материал. Перетаскивание —
        ракурс. Enter — выбрать в центре, Esc — снять выделение.
      </div>
    );
  const targetKey = JSON.stringify(target);
  return (
    <aside
      aria-label="Материал выбранной поверхности"
      className="absolute right-2 top-2 z-10 max-h-[70%] w-[min(22rem,calc(100%-1rem))] overflow-y-auto overscroll-contain rounded-lg border bg-card p-3 text-card-foreground shadow-sm sm:max-h-[calc(100%-1rem)]"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClear();
        }
      }}
    >
      <div className="sticky top-0 z-10 mb-3 flex items-start justify-between gap-2 bg-card py-1">
        <h3 className="text-sm font-semibold" role="status">
          {materialTargetLabel(geometry, target)}
        </h3>
        <Button
          type="button"
          variant="outline"
          className="shrink-0"
          onClick={onClear}
        >
          Закрыть
        </Button>
      </div>
      <MaterialForm
        key={`${targetKey}-${JSON.stringify(geometry)}`}
        geometry={geometry}
        targetKey={targetKey}
        commit={commit}
        onPreview={onPreview}
        compact
      />
    </aside>
  );
}
