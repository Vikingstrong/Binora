import {
  parseFloorLayout,
  validateFloorLayout,
  type FloorLayout,
  type LayoutPlan,
} from "@binora/geometry";
export function importFloorLayoutJson(
  text: string,
  mode: "outline" | "all",
  current: FloorLayout,
  apartments: readonly {
    id: string;
    planId: string | null;
    plan: LayoutPlan | null;
  }[],
): FloorLayout {
  const imported = parseFloorLayout(JSON.parse(text.replace(/^\uFEFF/, "")));
  const next =
    mode === "outline"
      ? { ...current, outline: imported.outline, underlay: imported.underlay }
      : imported;
  if (
    next.apartments.some(
      (p) =>
        !apartments.some(
          (a) => a.id === p.apartmentId && a.planId === p.planId,
        ),
    )
  )
    throw Error(
      "JSON содержит квартиры другого этажа. Выберите импорт только контура или используйте копирование схемы с соответствием квартир.",
    );
  return validateFloorLayout(
    next,
    apartments.flatMap((a) => (a.plan ? [a.plan] : [])),
  );
}
