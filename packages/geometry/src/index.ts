/** Geometry v1: metres, Y up, wall segments follow their centre lines. */
export interface PlanPoint {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}
export interface DoorOpening { readonly offset: number; readonly width: number; readonly height: number; }
export interface WindowOpening extends DoorOpening { readonly sill: number; }
export interface ViewerSettings { readonly lighting: 'day' | 'night'; readonly spawn?: { readonly x: number; readonly z: number; readonly yaw: number }; }
export interface PlanWall {
  readonly id: string;
  readonly startPointId: string;
  readonly endPointId: string;
  readonly doors?: readonly DoorOpening[];
  readonly windows?: readonly WindowOpening[];
  readonly height?: number;
  readonly thickness?: number;
}
export interface FloorPlanGeometry {
  readonly version: 1;
  readonly units: 'm';
  readonly defaults: { readonly height: number; readonly thickness: number };
  readonly points: readonly PlanPoint[];
  readonly walls: readonly PlanWall[];
  readonly viewer?: ViewerSettings;
}
export interface WallBox {
  readonly id: string;
  /** BoxGeometry args: local X length, Y height, Z thickness. */
  readonly size: readonly [number, number, number];
  readonly position: readonly [number, number, number];
  /** Three.js right-handed rotation about +Y, in radians. */
  readonly rotationY: number;
}
export const MAX_ITEMS = 10_000;
export const MIN_WALL_LENGTH = 0.000001;
export class GeometryValidationError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'GeometryValidationError';
    this.path = path;
  }
}
function fail(path: string, message: string): never {
  throw new GeometryValidationError(path, message);
}
function object(value: unknown, path: string, fields: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(path, 'ожидается объект');
  }
  const result = value as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (!fields.includes(key)) fail(`${path}.${key}`, 'неизвестное поле');
  }
  return result;
}
function number(value: unknown, path: string, positive = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'ожидается конечное число');
  if (positive && value <= 0) fail(path, 'значение должно быть положительным');
  return value;
}
function id(value: unknown, path: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    fail(path, 'ожидается идентификатор: 1–128 символов A–Z, a–z, 0–9, _ или -');
  }
  return value;
}
function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'ожидается массив');
  if (value.length > MAX_ITEMS) fail(path, `допускается не более ${MAX_ITEMS} элементов`);
  return value;
}
function unique(seen: Set<string>, value: string, path: string) {
  if (seen.has(value)) fail(path, 'повторяющийся идентификатор');
  seen.add(value);
}

/** Strict validation and a fresh copy; the caller's object is never mutated. */
export function parseGeometry(input: unknown): FloorPlanGeometry {
  const root = object(input, '$', ['version', 'units', 'defaults', 'points', 'walls', 'viewer']);
  if (root.version !== 1) fail('$.version', 'поддерживается только версия 1');
  if (root.units !== 'm') fail('$.units', 'поддерживаются только метры (m)');
  const defaults = object(root.defaults, '$.defaults', ['height', 'thickness']);
  const height = number(defaults.height, '$.defaults.height', true);
  const thickness = number(defaults.thickness, '$.defaults.thickness', true);
  const pointIds = new Set<string>();
  const points = array(root.points, '$.points').map((value, index): PlanPoint => {
    const path = `$.points[${index}]`;
    const point = object(value, path, ['id', 'x', 'z']);
    const pointId = id(point.id, `${path}.id`);
    unique(pointIds, pointId, `${path}.id`);
    return { id: pointId, x: number(point.x, `${path}.x`), z: number(point.z, `${path}.z`) };
  });
  const pointMap = new Map(points.map(point => [point.id, point]));
  const wallIds = new Set<string>();
  const edges = new Set<string>();
  const walls = array(root.walls, '$.walls').map((value, index): PlanWall => {
    const path = `$.walls[${index}]`;
    const wall = object(value, path, ['id', 'startPointId', 'endPointId', 'height', 'thickness', 'doors', 'windows']);
    const wallId = id(wall.id, `${path}.id`);
    unique(wallIds, wallId, `${path}.id`);
    const startPointId = id(wall.startPointId, `${path}.startPointId`);
    const endPointId = id(wall.endPointId, `${path}.endPointId`);
    const start = pointMap.get(startPointId);
    const end = pointMap.get(endPointId);
    if (!start) fail(`${path}.startPointId`, 'точка не существует');
    if (!end) fail(`${path}.endPointId`, 'точка не существует');
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    if (!Number.isFinite(length) || length <= MIN_WALL_LENGTH) {
      fail(path, 'длина стены должна быть конечной и больше 0.000001 м');
    }
    const edge = JSON.stringify([startPointId, endPointId].sort());
    if (edges.has(edge)) fail(path, 'стена между этими точками уже существует');
    edges.add(edge);
    const doors = wall.doors === undefined ? undefined : array(wall.doors, `${path}.doors`).map((value, i): DoorOpening => {
      const p = `${path}.doors[${i}]`, d = object(value, p, ['offset', 'width', 'height']);
      const offset = number(d.offset, `${p}.offset`), width = number(d.width, `${p}.width`, true), doorHeight = number(d.height, `${p}.height`, true);
      if (offset < 0 || offset + width > length || doorHeight > (wall.height === undefined ? height : number(wall.height, `${path}.height`, true))) fail(p, 'проём выходит за границы стены');
      return { offset, width, height: doorHeight };
    }).sort((a, b) => a.offset - b.offset);
    if (doors && doors.length > 32) fail(`${path}.doors`, 'не более 32 проёмов в стене');
    if (doors?.some((d, i) => i > 0 && d.offset < doors[i - 1]!.offset + doors[i - 1]!.width)) fail(`${path}.doors`, 'проёмы пересекаются');
    const windows = wall.windows === undefined ? undefined : array(wall.windows, `${path}.windows`).map((value,i): WindowOpening => {
      const p = `${path}.windows[${i}]`, w = object(value,p,['offset','width','height','sill']);
      const offset=number(w.offset,`${p}.offset`),width=number(w.width,`${p}.width`,true),windowHeight=number(w.height,`${p}.height`,true),sill=number(w.sill,`${p}.sill`,true);
      if(offset<0||offset+width>length||sill+windowHeight>(wall.height===undefined?height:number(wall.height,`${path}.height`,true)))fail(p,'окно выходит за границы стены');
      return {offset,width,height:windowHeight,sill};
    }).sort((a,b)=>a.offset-b.offset);
    if(windows && windows.length>32)fail(`${path}.windows`,'не более 32 окон в стене');
    const openings=[...(doors??[]),...(windows??[])].sort((a,b)=>a.offset-b.offset);
    if(openings.some((o,i)=>i>0&&o.offset<openings[i-1]!.offset+openings[i-1]!.width))fail(path,'дверные и оконные проёмы пересекаются');
    return {
      id: wallId, startPointId, endPointId,
      ...(windows === undefined ? {} : { windows }),
      ...(doors === undefined ? {} : { doors }),
      ...(wall.height === undefined ? {} : { height: number(wall.height, `${path}.height`, true) }),
      ...(wall.thickness === undefined ? {} : { thickness: number(wall.thickness, `${path}.thickness`, true) }),
    };
  });
  // Compare coordinates as well as IDs: a shorter segment may cover part of
  // another wall, even when its endpoints use different point IDs.
  const segments = walls.map((wall, index) => {
    const a = pointMap.get(wall.startPointId)!;
    const b = pointMap.get(wall.endPointId)!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { index, a, b, ux: (b.x-a.x)/length, uz: (b.z-a.z)/length, length,
      minX: Math.min(a.x,b.x), maxX: Math.max(a.x,b.x),
      minZ: Math.min(a.z,b.z), maxZ: Math.max(a.z,b.z) };
  });
  const tolerance = MIN_WALL_LENGTH;
  for (let i=0; i<segments.length; i++) {
    const a=segments[i]!;
    for (let j=i+1; j<segments.length; j++) {
      const b=segments[j]!;
      if (a.maxX+tolerance<b.minX || b.maxX+tolerance<a.minX || a.maxZ+tolerance<b.minZ || b.maxZ+tolerance<a.minZ) continue;
      const sx=b.a.x-a.a.x, sz=b.a.z-a.a.z, ex=b.b.x-a.a.x, ez=b.b.z-a.a.z;
      if (Math.abs(sx*a.uz-sz*a.ux)>tolerance || Math.abs(ex*a.uz-ez*a.ux)>tolerance) continue;
      const start=sx*a.ux+sz*a.uz, end=ex*a.ux+ez*a.uz;
      const overlap=Math.min(a.length,Math.max(start,end))-Math.max(0,Math.min(start,end));
      if (overlap>tolerance) fail(`$.walls[${b.index}]`, `стена накладывается на стену ${walls[a.index]!.id}; удалите повторяющийся участок`);
    }
  }
  let viewer: ViewerSettings | undefined;
  if (root.viewer !== undefined) {
    const v = object(root.viewer, '$.viewer', ['lighting', 'spawn']);
    if (v.lighting !== 'day' && v.lighting !== 'night') fail('$.viewer.lighting', 'ожидается day или night');
    let spawn: ViewerSettings['spawn'];
    if (v.spawn !== undefined) {
      const p = object(v.spawn, '$.viewer.spawn', ['x', 'z', 'yaw']);
      const x = number(p.x, '$.viewer.spawn.x'), z = number(p.z, '$.viewer.spawn.z'), yaw = number(p.yaw, '$.viewer.spawn.yaw');
      if (Math.abs(x) > 10000 || Math.abs(z) > 10000 || Math.abs(yaw) > Math.PI * 2) fail('$.viewer.spawn', 'координаты до 10 км, направление от -2π до 2π');
      spawn = { x, z, yaw };
    }
    viewer = { lighting: v.lighting, ...(spawn ? { spawn } : {}) };
  }
  return { version: 1, units: 'm', defaults: { height, thickness }, points, walls, ...(viewer ? { viewer } : {}) };
}

/** Pure CPU calculation; creates no renderer, GPU resources, or database writes. */
export function generateWallBoxes(input: unknown): WallBox[] {
  const plan = parseGeometry(input);
  const points = new Map(plan.points.map(point => [point.id, point]));
  return plan.walls.map(wall => {
    // References are guaranteed by parseGeometry.
    const start = points.get(wall.startPointId)!;
    const end = points.get(wall.endPointId)!;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const height = wall.height ?? plan.defaults.height;
    const thickness = wall.thickness ?? plan.defaults.thickness;
    return {
      id: wall.id,
      size: [Math.hypot(dx, dz), height, thickness],
      // Halve before adding so a finite midpoint cannot overflow.
      position: [start.x / 2 + end.x / 2, height / 2, start.z / 2 + end.z / 2],
      // Three.js rotates local +X towards -Z for positive Y rotation.
      rotationY: -Math.atan2(dz, dx),
    };
  });
}

export interface FloorRectangle {
  /** Horizontal dimensions along world X and Z, in metres. */
  readonly size: readonly [number, number];
  /** The walkable surface is always at world Y = 0. */
  readonly position: readonly [number, 0, number];
}

/** Derived from wall volumes; unconnected draft points do not enlarge the floor. */
export function generateFloorRectangle(input: unknown): FloorRectangle | null {
  const walls = generateWallBoxes(input);
  if (!walls.length) return null;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const wall of walls) {
    const cos = Math.abs(Math.cos(wall.rotationY)), sin = Math.abs(Math.sin(wall.rotationY));
    const halfX = cos * (wall.size[0] / 2) + sin * (wall.size[2] / 2);
    const halfZ = sin * (wall.size[0] / 2) + cos * (wall.size[2] / 2);
    minX = Math.min(minX, wall.position[0] - halfX);
    maxX = Math.max(maxX, wall.position[0] + halfX);
    minZ = Math.min(minZ, wall.position[2] - halfZ);
    maxZ = Math.max(maxZ, wall.position[2] + halfZ);
  }
  const width = maxX - minX, depth = maxZ - minZ;
  if (![minX, maxX, minZ, maxZ, width, depth].every(Number.isFinite) || width <= 0 || depth <= 0)
    fail('$.walls', 'габариты пола должны быть конечными и положительными');
  return { size: [width, depth], position: [minX / 2 + maxX / 2, 0, minZ / 2 + maxZ / 2] };
}

/** Door/window openings are empty space; retain piers, lintels and window sill walls. */
export function generateWallSegments(input: unknown): WallBox[] {
  const plan = parseGeometry(input), boxes = generateWallBoxes(plan);
  return boxes.flatMap((box, index) => {
    const wall = plan.walls[index]!;
    const doors = [...(wall.doors??[]).map(d=>({...d,sill:0})), ...(wall.windows??[])].sort((a,b)=>a.offset-b.offset);
    if (!doors?.length) return [box];
    const pieces: WallBox[] = [];
    const piece = (from: number, to: number, bottom: number, top = box.size[1]) => {
      if (to - from <= MIN_WALL_LENGTH || top - bottom <= MIN_WALL_LENGTH) return;
      const along = (from + to - box.size[0]) / 2;
      pieces.push({ id: `${box.id}_part_${pieces.length}`, size: [to - from, top - bottom, box.size[2]],
        position: [box.position[0] + along * Math.cos(box.rotationY), (top + bottom) / 2, box.position[2] - along * Math.sin(box.rotationY)], rotationY: box.rotationY });
    };
    let cursor = 0;
    for (const door of doors) { piece(cursor, door.offset, 0); piece(door.offset, door.offset + door.width, 0, door.sill); piece(door.offset, door.offset + door.width, door.sill + door.height); cursor = door.offset + door.width; }
    piece(cursor, box.size[0], 0);
    return pieces;
  });
}
