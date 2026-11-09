import { roomArea, type FloorPlanGeometry } from "@binora/geometry";

/** One area-weighted horizontal scale for exactly the same set of valid rooms. */
export function roomCalibration(plan: FloorPlanGeometry) {
  const included = (plan.rooms ?? []).filter(
    (r) => !r.review && r.referenceArea !== undefined,
  );
  if (!included.length) return null;
  const current = included.reduce((s, r) => s + roomArea(r.outline), 0);
  const reference = included.reduce((s, r) => s + r.referenceArea!, 0);
  const factor = Math.sqrt(reference / current);
  if (!Number.isFinite(factor) || factor <= 0) return null;
  return { factor, included: included.length };
}
export function areaDifference(calculated: number, reference: number) {
  const format = (n: number, digits: number) => {
    const rounded = Number(n.toFixed(digits));
    return `${rounded > 0 ? "+" : ""}${(rounded === 0 ? 0 : rounded).toFixed(digits)}`;
  };
  const delta = calculated - reference;
  return `${format(delta, 2)} м² · ${format((delta / reference) * 100, 1)}%`;
}
