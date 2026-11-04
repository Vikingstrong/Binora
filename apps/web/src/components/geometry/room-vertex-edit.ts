import type { RoomVertex } from "@binora/geometry";

/** Joining vertices removes the dragged vertex, keeping the target's anchors. */
export function moveRoomVertex(
  outline: readonly RoomVertex[], index: number, point: RoomVertex,
  tolerance: number, closed: boolean,
) {
  const target = outline.reduce((best, p, i) => {
    if (i === index) return best;
    const distance = Math.hypot(p.x - point.x, p.z - point.z);
    return distance <= tolerance && (!best || distance < best.distance)
      ? { index: i, distance } : best;
  }, null as { index: number; distance: number } | null);
  if (target) {
    const gap = Math.abs(target.index - index);
    const ends = gap === outline.length - 1;
    if (gap !== 1 && !(ends && (closed || outline.length >= 4)))
      return { outline: [...outline], closed, error: "Соединить можно соседние точки или начало и конец контура. Соединение этих точек разделит комнату." };
    if (outline.length <= 3)
      return { outline: [...outline], closed, error: "После соединения должно остаться минимум три точки." };
    return { outline: outline.filter((_, i) => i !== index), closed: closed || ends, error: null };
  }
  return { outline: outline.map((p, i) => i === index ? point : p), closed, error: null };
}
