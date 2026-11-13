import * as THREE from "three";
import {
  pointInOutline,
  collectFacadeWindows,
  facadeWallPieces,
  onFloorFacade,
  apartmentToFloor,
  floorToApartment,
  outlineCenter,
  type BuildingAssembly,
} from "@binora/geometry";
import { outlineShape } from "../geometry/floor-surface.ts";
import { batchStaticMeshes } from "./batch-static-meshes.ts";
import type { ViewerSetting } from "./courtyard.ts";
/** Outside-only shell. Apartment-local geometry/collisions remain untouched. */
export function addFloorAssembly(
  scene: THREE.Object3D,
  setting: ViewerSetting,
  day: boolean,
  apartmentBounds?: THREE.Box3,
) {
  const assembly = setting.assembly as BuildingAssembly | undefined;
  const selected = assembly?.floors
    .flatMap((f) => f.layout.apartments)
    .find((a) => a.apartmentId === assembly.selectedApartmentId);
  const source = assembly?.plans.find((p) => p.id === selected?.planId);
  const pose = setting.environment?.buildings.find(
    (b) => b.id === setting.buildingId,
  );
  if (!assembly || !pose || setting.floorsCount > 200) return null;
  const group = new THREE.Group();
  group.name = "floor-assembly";
  group.userData.exterior = true;
  const anchor =
    selected && source
      ? floorToApartment(
          { x: 0, z: 0 },
          selected,
          outlineCenter(source.outline),
        )
      : (apartmentBounds?.getCenter(new THREE.Vector3()) ??
        new THREE.Vector3());
  group.position.set(anchor.x, -setting.elevation, anchor.z);
  group.rotation.y = (-(selected?.yaw ?? 0) * Math.PI) / 180;
  const box = new THREE.BoxGeometry(1, 1, 1),
    geometries: THREE.BufferGeometry[] = [box];
  const wall = new THREE.MeshStandardMaterial({
      color: day ? 0xc5bbaa : 0x746f69,
      roughness: 1,
    }),
    trim = new THREE.MeshStandardMaterial({ color: 0x666e72, roughness: 1 }),
    glass = new THREE.MeshStandardMaterial({
      color: day ? 0x7296a8 : 0x435665,
      roughness: 0.4,
    }),
    highlight = new THREE.MeshBasicMaterial({
      color: 0x22b8a3,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  function block(
    a: { x: number; z: number },
    b: { x: number; z: number },
    y: number,
    h: number,
    depth: number,
    material: THREE.Material,
    offset = 0,
  ) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz);
    if (!len) return;
    const m = new THREE.Mesh(box, material);
    m.position.set(
      (a.x + b.x) / 2 + (dz / len) * offset,
      y + h / 2,
      (a.z + b.z) / 2 - (dx / len) * offset,
    );
    m.rotation.y = -Math.atan2(dz, dx);
    m.scale.set(len, h, depth);
    group.add(m);
  }
  const fallback = [
    { x: -pose.width / 2, z: -pose.length / 2 },
    { x: pose.width / 2, z: -pose.length / 2 },
    { x: pose.width / 2, z: pose.length / 2 },
    { x: -pose.width / 2, z: pose.length / 2 },
  ];
  const facadeWindows: THREE.Mesh[] = [];
  for (let n = 1; n <= Math.min(setting.floorsCount, 200); n++) {
    const f = assembly.floors.find((f) => f.number === n),
      outline = f?.layout.outline ?? fallback;
    const y = pose.groundHeight + (n - 1) * pose.floorHeight;
    const slab = new THREE.ShapeGeometry(outlineShape(outline));
    slab.rotateX(-Math.PI / 2);
    geometries.push(slab);
    const surface = new THREE.Mesh(slab, trim);
    surface.position.y = y;
    surface.material.side = THREE.DoubleSide;
    group.add(surface);
    const windows = f ? collectFacadeWindows(f.layout, assembly.plans) : [];
    const outdoor = f?.layout.spaces.filter((s) => s.kind === "terrace") ?? [];
    const outdoorAt = (p: { x: number; z: number }) =>
      outdoor.some((s) => pointInOutline(p, s.outline));
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]!,
        b = outline[(i + 1) % outline.length]!,
        dx = b.x - a.x,
        dz = b.z - a.z,
        ts = [0, 1];
      for (const s of outdoor)
        for (let j = 0; j < s.outline.length; j++) {
          const c = s.outline[j]!,
            d = s.outline[(j + 1) % s.outline.length]!,
            ex = d.x - c.x,
            ez = d.z - c.z,
            den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-8) continue;
          const t = ((c.x - a.x) * ez - (c.z - a.z) * ex) / den,
            u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / den;
          if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
        }
      ts.sort((a, b) => a - b);
      for (let j = 0; j < ts.length - 1; j++) {
        const start = { x: a.x + dx * ts[j]!, z: a.z + dz * ts[j]! },
          end = { x: a.x + dx * ts[j + 1]!, z: a.z + dz * ts[j + 1]! };
        const height = outdoorAt({
          x: (start.x + end.x) / 2,
          z: (start.z + end.z) / 2,
        })
          ? 1.05
          : pose.floorHeight;
        for (const piece of facadeWallPieces(start, end, height, windows))
          block(
            piece.a,
            piece.b,
            y + piece.bottom,
            piece.top - piece.bottom,
            0.18,
            wall,
          );
      }
    }
    // Outlines are shared by entire floors. No apartment is covered by a second full box.
    for (const p of f?.layout.apartments ?? []) {
      const plan = assembly.plans.find((s) => s.id === p.planId);
      if (!plan) continue;
      const center = outlineCenter(plan.outline);
      const placed = plan.outline.map((v) => apartmentToFloor(v, p, center));
      const exterior = (
        a: { x: number; z: number },
        b: { x: number; z: number },
      ) => onFloorFacade(a, b, outline, 0.05);
      const facadeOffset = (
        a: { x: number; z: number },
        b: { x: number; z: number },
      ) => {
        const mx = (a.x + b.x) / 2,
          mz = (a.z + b.z) / 2,
          len = Math.hypot(b.x - a.x, b.z - a.z),
          nx = (b.z - a.z) / len,
          nz = -(b.x - a.x) / len;
        const sign = pointInOutline(
          { x: mx + nx * 0.7, z: mz + nz * 0.7 },
          outline,
        )
          ? -1
          : 1;
        const distances = outline.flatMap((v, i) => {
          const w = outline[(i + 1) % outline.length]!;
          if (!onFloorFacade(a, b, [v, w])) return [];
          return [
            Math.abs((w.x - v.x) * (mz - v.z) - (w.z - v.z) * (mx - v.x)) /
              Math.hypot(w.x - v.x, w.z - v.z),
          ];
        });
        return sign * ((distances.length ? Math.min(...distances) : 0) + 0.14);
      };
      if (p.apartmentId === assembly.selectedApartmentId)
        for (let i = 0; i < placed.length; i++)
          if (exterior(placed[i]!, placed[(i + 1) % placed.length]!))
            for (const piece of facadeWallPieces(
              placed[i]!,
              placed[(i + 1) % placed.length]!,
              outdoorAt({
                x: (placed[i]!.x + placed[(i + 1) % placed.length]!.x) / 2,
                z: (placed[i]!.z + placed[(i + 1) % placed.length]!.z) / 2,
              })
                ? 1.05
                : pose.floorHeight,
              windows,
            )) {
              const bottom = Math.max(0.05, piece.bottom),
                top = Math.min(pose.floorHeight - 0.05, piece.top);
              if (top > bottom)
                block(
                  piece.a,
                  piece.b,
                  y + bottom,
                  top - bottom,
                  0.24,
                  highlight,
                  facadeOffset(piece.a, piece.b),
                );
            }
    }
    for (const w of windows) {
      if (facadeWindows.length >= 12000) break;
      const height = Math.min(w.height, pose.floorHeight - w.sill);
      if (height <= 0) continue;
      const dx = w.b.x - w.a.x,
        dz = w.b.z - w.a.z,
        len = Math.hypot(dx, dz);
      if (!len) continue;
      const mx = (w.a.x + w.b.x) / 2,
        mz = (w.a.z + w.b.z) / 2,
        nx = dz / len,
        nz = -dx / len;
      const sign = pointInOutline(
        { x: mx + nx * 0.7, z: mz + nz * 0.7 },
        outline,
      )
        ? -1
        : 1;
      const before = group.children.length;
      block(w.a, w.b, y + w.sill, height, 0.16, glass, sign * 0.14);
      if (group.children.length > before)
        facadeWindows.push(group.children.at(-1) as THREE.Mesh);
    }
  }

  const top =
    assembly.floors.find((f) => f.number === setting.floorsCount)?.layout
      .outline ?? fallback;
  const roofGeo = new THREE.ShapeGeometry(outlineShape(top));
  roofGeo.rotateX(-Math.PI / 2);
  geometries.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, trim);
  roof.position.y =
    pose.groundHeight + setting.floorsCount * pose.floorHeight + 0.02;
  group.add(roof);
  const disposeBatches = batchStaticMeshes(group);
  scene.add(group);
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  const selectedFloor = assembly.floors.find((f) =>
    f.layout.apartments.some(
      (a) => a.apartmentId === assembly.selectedApartmentId,
    ),
  );
  const selectedOutline =
    source && selected
      ? source.outline.map((p) =>
          apartmentToFloor(p, selected, outlineCenter(source.outline)),
        )
      : [];
  let viewDirection: THREE.Vector3 | undefined;
  if (selectedFloor && selected) {
    const edges = selectedOutline
      .map((a, i) => ({
        a,
        b: selectedOutline[(i + 1) % selectedOutline.length]!,
      }))
      .filter((e) => onFloorFacade(e.a, e.b, selectedFloor.layout.outline))
      .sort(
        (u, v) =>
          Math.hypot(v.b.x - v.a.x, v.b.z - v.a.z) -
          Math.hypot(u.b.x - u.a.x, u.b.z - u.a.z),
      );
    const edge = edges[0];
    if (edge) {
      const dx = edge.b.x - edge.a.x,
        dz = edge.b.z - edge.a.z,
        len = Math.hypot(dx, dz);
      viewDirection = new THREE.Vector3(dz / len, 0, -dx / len);
      const mid = {
        x: (edge.a.x + edge.b.x) / 2,
        z: (edge.a.z + edge.b.z) / 2,
      };
      if (
        pointInOutline(
          {
            x: mid.x + viewDirection.x * 0.7,
            z: mid.z + viewDirection.z * 0.7,
          },
          selectedFloor.layout.outline,
        )
      )
        viewDirection.negate();
      viewDirection.applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        (-selected.yaw * Math.PI) / 180,
      );
    }
  }

  group.visible = false;
  return {
    bounds,
    object: group,
    viewDirection,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    dispose() {
      scene.remove(group);
      disposeBatches();
      geometries.forEach((g) => g.dispose());
      [wall, trim, glass, highlight].forEach((m) => m.dispose());
    },
  };
}
