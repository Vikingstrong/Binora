/** Versioned, bounded descriptions; all distances in metres, yaw in degrees. */
export type BuildingPlacement = {
  id: string;
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  floorHeight: number;
  groundHeight: number;
};
export type EnvironmentObject = {
  kind: "road" | "path" | "tree" | "bench" | "building" | "shop";
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  tone: number;
};
export type ProjectEnvironment = {
  version: 1;
  seed: number;
  template: "garden" | "square" | "avenue";
  buildings: BuildingPlacement[];
  objects: EnvironmentObject[];
};
const keys = (o: object, allowed: string[]) =>
  Object.keys(o).every((k) => allowed.includes(k));
const finite = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
export function placementBounds(b: BuildingPlacement) {
  const a = (b.yaw * Math.PI) / 180,
    x =
      (Math.abs(Math.cos(a)) * b.width + Math.abs(Math.sin(a)) * b.length) / 2,
    z =
      (Math.abs(Math.sin(a)) * b.width + Math.abs(Math.cos(a)) * b.length) / 2;
  return { minX: b.x - x, maxX: b.x + x, minZ: b.z - z, maxZ: b.z + z };
}
export function parsePlacements(raw: unknown): BuildingPlacement[] {
  if (!Array.isArray(raw) || raw.length > 32)
    throw Error("Допустимо до 32 корпусов");
  const ids = new Set<string>();
  const buildings = raw.map((b) => {
    if (
      !b ||
      typeof b !== "object" ||
      !keys(b, [
        "id",
        "x",
        "z",
        "yaw",
        "width",
        "length",
        "floorHeight",
        "groundHeight",
      ]) ||
      typeof b.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(b.id) ||
      ids.has(b.id) ||
      !finite(b.x, -200, 200) ||
      !finite(b.z, -200, 200) ||
      !finite(b.yaw, -180, 180) ||
      !finite(b.width, 4, 80) ||
      !finite(b.length, 4, 80) ||
      !finite(b.floorHeight, 2.4, 6) ||
      !finite(b.groundHeight, 0, 10)
    )
      throw Error(
        "Проверьте положение и размеры корпусов: координаты ±200 м, угол ±180°, габариты 4–80 м, этаж 2,4–6 м, первый этаж 0–10 м",
      );
    ids.add(b.id);
    return { ...b } as BuildingPlacement;
  });
  buildings.forEach((b, i) => {
    const a = placementBounds(b);
    if (
      buildings.slice(i + 1).some((c) => {
        const d = placementBounds(c);
        return (
          a.minX < d.maxX + 3 &&
          a.maxX + 3 > d.minX &&
          a.minZ < d.maxZ + 3 &&
          a.maxZ + 3 > d.minZ
        );
      })
    )
      throw Error(
        "Оставьте между габаритами корпусов не менее 3 м (с учётом поворота)",
      );
  });
  return buildings;
}
export function projectSeed(id: string) {
  let n = 2166136261;
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
export function defaultPlacements(
  ids: string[],
  existing: BuildingPlacement[] = [],
): BuildingPlacement[] {
  const result = existing.filter((b) => ids.includes(b.id));
  for (const id of [...ids].sort())
    if (!result.some((b) => b.id === id)) {
      let found = false;
      for (let i = 0; i < 100 && !found; i++) {
        const b = {
          id,
          x: [0, 65, -65, 130, -130, 195, -195][i % 7] ?? 0,
          z: [0, 65, -65, 130, -130, 195, -195][Math.floor(i / 7)] ?? 300,
          yaw: 0,
          width: 28,
          length: 24,
          floorHeight: 3,
          groundHeight: 0.6,
        };
        try {
          parsePlacements([...result, b]);
          result.push(b);
          found = true;
        } catch {
          /* try the next reserved slot */
        }
      }
      if (!found)
        throw Error(
          "Не удалось разместить корпус: настройте положения существующих корпусов",
        );
    }
  return parsePlacements(result);
}
export function generateEnvironment(
  seed: number,
  raw: unknown,
): ProjectEnvironment {
  if (!finite(seed, 0, 4294967295) || !Number.isInteger(seed))
    throw Error("Некорректный seed");
  const buildings = parsePlacements(raw),
    bounds = buildings.map(placementBounds);
  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const minX = Math.min(-25, ...bounds.map((b) => b.minX)) - 18,
    maxX = Math.max(25, ...bounds.map((b) => b.maxX)) + 18;
  const minZ = Math.min(-25, ...bounds.map((b) => b.minZ)) - 18,
    maxZ = Math.max(25, ...bounds.map((b) => b.maxZ)) + 18;
  const objects: EnvironmentObject[] = [];
  const add = (
    kind: EnvironmentObject["kind"],
    x: number,
    z: number,
    width: number,
    length: number,
    height: number,
    tone = 0,
  ) => objects.push({ kind, x, z, width, length, height, tone });
  // Connected perimeter roads: their reserved corridor surrounds every rotated footprint.
  for (const z of [minZ, maxZ])
    add("road", (minX + maxX) / 2, z, maxX - minX + 6, 6, 0.04);
  for (const x of [minX, maxX])
    add("road", x, (minZ + maxZ) / 2, 6, maxZ - minZ + 6, 0.04);
  for (const z of [minZ + 5, maxZ - 5])
    add("path", (minX + maxX) / 2, z, maxX - minX - 6, 2, 0.05);
  for (const x of [minX + 5, maxX - 5])
    add("path", x, (minZ + maxZ) / 2, 2, maxZ - minZ - 8, 0.05);
  // Street-front lots are outside the road corridor. Shops form the lower street front.
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const x = minX + 10 + ((maxX - minX - 20) * (i + 0.5)) / 5;
      add(
        side === 1 && i % 2 === 0 ? "shop" : "building",
        x,
        side === 1 ? maxZ + 18 : minZ - 18,
        10,
        16,
        side === 1 && i % 2 === 0 ? 4 : 9 + Math.floor(random() * 7) * 3,
        Math.floor(random() * 3),
      );
    }
  // Trees and benches occupy the inner sidewalk strips, never the building lots or roads.
  const count = seed % 3 === 0 ? 22 : seed % 3 === 1 ? 30 : 38;
  for (let i = 0; i < count; i++) {
    const side = i % 4,
      t = (Math.floor(i / 4) + 0.5) / Math.ceil(count / 4);
    const x =
      side < 2
        ? minX + 9 + (maxX - minX - 18) * t
        : side === 2
          ? minX + 9
          : maxX - 9;
    const z =
      side >= 2
        ? minZ + 9 + (maxZ - minZ - 18) * t
        : side === 0
          ? minZ + 9
          : maxZ - 9;
    add(
      i % 7 === 0 ? "bench" : "tree",
      x,
      z,
      i % 7 === 0 ? 2 : 2.5,
      i % 7 === 0 ? 0.7 : 2.5,
      i % 7 === 0 ? 0.9 : 3.5 + random() * 2,
      Math.floor(random() * 3),
    );
  }
  return {
    version: 1,
    seed,
    template: (["garden", "square", "avenue"] as const)[seed % 3]!,
    buildings,
    objects,
  };
}
export function parseEnvironment(raw: unknown): ProjectEnvironment {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("Некорректное окружение");
  const v = raw as ProjectEnvironment;
  if (
    !keys(v, ["version", "seed", "template", "buildings", "objects"]) ||
    v.version !== 1
  )
    throw Error("Неподдерживаемое окружение");
  const expected = generateEnvironment(v.seed, v.buildings);
  // API accepts only the reviewed server-generated variant, never arbitrary meshes/URLs.
  if (
    v.template !== expected.template ||
    !Array.isArray(v.objects) ||
    v.objects.length !== expected.objects.length ||
    v.objects.some(
      (o, i) =>
        !o ||
        !keys(o, ["kind", "x", "z", "width", "length", "height", "tone"]) ||
        Object.keys(expected.objects[i]!).some(
          (k) =>
            o[k as keyof EnvironmentObject] !==
            expected.objects[i]![k as keyof EnvironmentObject],
        ),
    )
  )
    throw Error("Окружение изменено: создайте предпросмотр заново");
  return { ...expected, objects: v.objects.map((o) => ({ ...o })) };
}
/** Project world -> apartment-local coordinates; the plan itself is never rotated. */
export function projectToApartment(
  x: number,
  z: number,
  b: BuildingPlacement,
  center: { x: number; z: number },
) {
  const a = (b.yaw * Math.PI) / 180,
    dx = x - b.x,
    dz = z - b.z;
  return {
    x: center.x + Math.cos(a) * dx - Math.sin(a) * dz,
    z: center.z + Math.sin(a) * dx + Math.cos(a) * dz,
  };
}
