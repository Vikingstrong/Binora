import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  applyCommands,
  GeometryEditor,
} from "../../../packages/geometry/src/editor.ts";
import {
  materialCommands,
  targetMaterial,
} from "../src/components/geometry/material-target.ts";
import {
  physicalBox,
  createSurfaceLibrary,
  surfaceGeometryKey,
} from "../src/components/geometry/surface-materials.ts";
import { addMaterialSurfaces } from "../src/components/geometry/material-meshes.ts";
import {
  addDoorModels,
  doorOpenAngle,
} from "../src/components/geometry/door-models.ts";
import { addWindowMeshes } from "../src/components/geometry/window-meshes.ts";
const plan = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [
    { id: "a", x: 0, z: 0 },
    { id: "b", x: 8, z: 0 },
  ],
  walls: [
    {
      id: "w_part_0",
      startPointId: "a",
      endPointId: "b",
      doors: [
        { offset: 1, width: 1, height: 2, type: "interior" },
        { offset: 6, width: 1, height: 2, type: "interior" },
      ],
      windows: [{ offset: 3, width: 1.5, height: 1.2, sill: 1 }],
    },
  ],
};
const color = () => new THREE.Color("white");
test("all targets inherit, override and reset without touching neighbours or leaving empty overrides", () => {
  for (const target of [
    { kind: "default", slot: "floor" },
    { kind: "wall", wallId: "w_part_0", side: "both" },
    { kind: "door", wallId: "w_part_0", index: 1, slot: "leaf" },
    { kind: "window", wallId: "w_part_0", index: 0 },
  ]) {
    const edited = applyCommands(
      plan,
      materialCommands(plan, target, { id: "white" }),
    );
    assert.equal(targetMaterial(edited, target).own.id, "white");
    assert.deepEqual(
      applyCommands(edited, materialCommands(edited, target, null)),
      plan,
    );
    assert.equal(edited.walls[0].doors[0].materials, undefined);
  }
  const edited = applyCommands(
    plan,
    materialCommands(plan, { kind: "default", slot: "wall" }, { id: "sand" }),
  );
  const target = { kind: "wall", wallId: "w_part_0", side: "sideB" };
  assert.equal(targetMaterial(edited, target).inherited.id, "sand");
  const override = applyCommands(
    edited,
    materialCommands(edited, target, { id: "graphite" }),
  );
  assert.equal(
    targetMaterial(override, { ...target, side: "both" }).mixed,
    true,
  );
  assert.equal(
    targetMaterial(override, { ...target, side: "sideA" }).own,
    undefined,
  );
});
test("opening material follows sorting and resizing, export and undo restore it", () => {
  const target = { kind: "door", wallId: "w_part_0", index: 1, slot: "frame" };
  const e = new GeometryEditor(plan);
  e.execute(materialCommands(e.geometry, target, { id: "white" }));
  e.execute([
    {
      type: "setDoors",
      id: "w_part_0",
      doors: e.geometry.walls[0].doors.map((d, i) =>
        i === 1 ? { ...d, offset: 0, width: 0.8 } : d,
      ),
    },
  ]);
  assert.equal(e.geometry.walls[0].doors[0].materials.frame.id, "white");
  e.undo();
  assert.equal(e.geometry.walls[0].doors[1].materials.frame.id, "white");
  assert.equal(
    JSON.parse(e.exportJSON()).walls[0].doors[1].materials.frame.id,
    "white",
  );
});
test("UV coordinates are physical metres on every box face regardless of dimensions", () => {
  for (const size of [
    [4, 2.8, 0.2],
    [8, 3.2, 0.4],
  ]) {
    const g = physicalBox(size, [3, 1.4, 0]);
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const expectedU = Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i) + 3;
      const expectedV = Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i) + 1.4;
      assert.ok(Math.abs(uv.getX(i) - expectedU) < 1e-6);
      assert.ok(Math.abs(uv.getY(i) - expectedV) < 1e-6);
    }
    g.dispose();
  }
});
test("split walls keep continuous UVs across doors/windows and batch by material; glass stays transparent", () => {
  const input = {
    ...plan,
    materials: {
      wall: { id: "white" },
      floor: { id: "sand" },
      windowFrame: { id: "graphite" },
    },
    walls: [{ ...plan.walls[0], materials: { sideB: { id: "graphite" } } }],
  };
  const scene = new THREE.Scene(),
    library = createSurfaceLibrary(color);
  const dispose = addMaterialSurfaces(scene, input, library);
  assert.equal(scene.children.length, 3); // white wall, graphite side, sand floor
  const graphite = scene.children.find(
    (m) => m.material.color.getHexString() === "41464a",
  );
  const p = graphite.geometry.getAttribute("position"),
    uv = graphite.geometry.getAttribute("uv"),
    n = graphite.geometry.getAttribute("normal");
  for (let i = 0; i < p.count; i++)
    if (n.getZ(i) > 0.9) {
      assert.ok(Math.abs(uv.getX(i) - p.getX(i)) < 1e-6);
      assert.ok(Math.abs(uv.getY(i) - p.getY(i)) < 1e-6);
    }
  const windows = addWindowMeshes(scene, input, color, library);
  assert.ok(
    scene.children.some(
      (m) =>
        m.isInstancedMesh &&
        m.material.transparent &&
        m.material.depthWrite === false,
    ),
  );
  windows();
  dispose();
  library.dispose();
  assert.equal(scene.children.length, 0);
});
test("batching is independent of wall count and cleanup frees merged geometry", () => {
  const many = { ...plan, points: [], walls: [] };
  for (let i = 0; i < 100; i++) {
    many.points.push({ id: `a${i}`, x: 0, z: i }, { id: `b${i}`, x: 5, z: i });
    many.walls.push({
      id: `w${i}`,
      startPointId: `a${i}`,
      endPointId: `b${i}`,
    });
  }
  const scene = new THREE.Scene(),
    library = createSurfaceLibrary(color),
    dispose = addMaterialSurfaces(scene, many, library);
  assert.equal(scene.children.length, 2);
  let released = 0;
  scene.children.forEach((m) =>
    m.geometry.addEventListener("dispose", () => released++),
  );
  dispose();
  library.dispose();
  assert.equal(released, 2);
});
test("diagonal/reversed walls map UVs along the wall and assign side 1 to its positive normal", () => {
  for (const [a, b] of [
    [
      { x: 2, z: 3 },
      { x: 5, z: 7 },
    ],
    [
      { x: 5, z: 7 },
      { x: 2, z: 3 },
    ],
  ]) {
    const input = {
      ...plan,
      points: [
        { id: "a", ...a },
        { id: "b", ...b },
      ],
      walls: [
        {
          id: "w",
          startPointId: "a",
          endPointId: "b",
          materials: { sideB: { id: "graphite" } },
        },
      ],
    };
    const scene = new THREE.Scene(),
      library = createSurfaceLibrary(color),
      dispose = addMaterialSurfaces(scene, input, library);
    const m = scene.children.find(
        (m) => m.material.color.getHexString() === "41464a",
      ),
      p = m.geometry.getAttribute("position"),
      n = m.geometry.getAttribute("normal"),
      uv = m.geometry.getAttribute("uv");
    const ux = (b.x - a.x) / 5,
      uz = (b.z - a.z) / 5;
    for (let i = 0; i < p.count; i++) {
      assert.ok(n.getX(i) * -uz + n.getZ(i) * ux > 0.99);
      assert.ok(
        Math.abs(
          uv.getX(i) - ((p.getX(i) - a.x) * ux + (p.getZ(i) - a.z) * uz),
        ) < 1e-5,
      );
    }
    dispose();
    library.dispose();
  }
});
test("camera key ignores finishes but still notices geometry or spawn changes", () => {
  const next = applyCommands(
    plan,
    materialCommands(
      plan,
      { kind: "window", wallId: "w_part_0", index: 0 },
      { id: "white" },
    ),
  );
  assert.equal(surfaceGeometryKey(next), surfaceGeometryKey(plan));
  assert.notEqual(
    surfaceGeometryKey({
      ...next,
      viewer: { lighting: "day", spawn: { x: 1, z: 1, yaw: 0 } },
    }),
    surfaceGeometryKey(plan),
  );
});
test("texture repeat uses metres, rotation is shared by variants, cached maps and materials are disposed", () => {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillRect() {},
        getImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }),
        putImageData() {},
      }),
    }),
  };
  try {
    const library = createSurfaceLibrary(color, 16);
    const m = library.get(
      { id: "tile", width: 0.6, height: 0.3, rotation: 90 },
      "--viewer-wall",
    );
    assert.ok(Math.abs(m.map.repeat.x - 1 / 0.6) < 1e-10);
    assert.ok(Math.abs(m.map.repeat.y - 1 / 0.3) < 1e-10);
    assert.equal(m.map.rotation, Math.PI / 2);
    assert.equal(m.map.anisotropy, 4);
    assert.equal(
      library.get(
        { id: "tile", width: 0.6, height: 0.3, rotation: 90 },
        "--viewer-floor",
      ),
      m,
    );
    const other = library.get({ id: "tile", rotation: 180 }, "--viewer-wall");
    assert.equal(other.map.source, m.map.source);
    assert.notEqual(other.map, m.map);
    let disposed = 0;
    m.addEventListener("dispose", () => disposed++);
    m.map.addEventListener("dispose", () => disposed++);
    library.dispose();
    assert.equal(disposed, 2);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("door material changes retain animation, paired hinges and colliders", () => {
  for (const type of ["interior", "double", "entrance"]) {
    const initial = {
      ...plan,
      walls: [
        { ...plan.walls[0], doors: [{ ...plan.walls[0].doors[0], type }] },
      ],
    };
    const firstScene = new THREE.Scene(),
      first = addDoorModels(firstScene, initial, color);
    const d = first.doors[0];
    d.target = doorOpenAngle(d.model);
    for (let i = 0; i < 10; i++) first.tick(0.05);
    const states = first.snapshot(),
      before = first.boxes();
    const edited = applyCommands(
      initial,
      materialCommands(
        initial,
        { kind: "door", wallId: "w_part_0", index: 0, slot: "leaf" },
        { id: "graphite" },
      ),
    );
    const scene = new THREE.Scene(),
      library = createSurfaceLibrary(color),
      next = addDoorModels(scene, edited, color, library);
    next.restore(states);
    assert.deepEqual(next.boxes(), before);
    assert.equal(
      next.doors[0].pivots[0].children[0].material.color.getHexString(),
      "41464a",
    );
    if (type === "double")
      assert.ok(
        next.doors[0].pivots[0].rotation.y *
          next.doors[0].pivots[1].rotation.y <
          0,
      );
    if (type === "entrance") assert.equal(next.doors[0].angle, 0);
    first.dispose();
    next.dispose();
    library.dispose();
  }
});
