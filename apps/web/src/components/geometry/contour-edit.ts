/** Open the closing edge after the chosen vertex, preserving every existing point. */
export function continueContour<T>(points: readonly T[], index: number): T[] {
  if (!Number.isInteger(index) || index < 0 || index >= points.length)
    throw Error("Выберите точку контура");
  return [...points.slice(index + 1), ...points.slice(0, index + 1)];
}
