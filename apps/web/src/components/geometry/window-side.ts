import type { WindowOpening } from "@binora/geometry";
export const WINDOW_SIDES = [
  { value: "center", label: "По центру" },
  { value: "sideB", label: "У стороны 1" },
  { value: "sideA", label: "У стороны 2" },
] as const;
/** Numbering matches labels on the plan; stored enum/physical positions stay compatible. */
export function windowSideNumber(position: WindowOpening["framePosition"]) {
  return position === "sideB" ? 1 : position === "sideA" ? 2 : null;
}
