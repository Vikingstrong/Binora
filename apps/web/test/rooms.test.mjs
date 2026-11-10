import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  floorSurface,
  roomSurfaces,
} from "../src/components/geometry/floor-surface.ts";
import { addMaterialSurfaces } from "../src/components/geometry/material-meshes.ts";
import {
  createSurfaceLibrary,
  surfaceGeometryKey,
  pruneSurfaceLibrary,
} from "../src/components/geometry/surface-materials.ts";
import {
  materialCommands,
  targetMaterial,
  materialTargetLabel,
} from "../src/components/geometry/material-target.ts";
import { rayMaterial } from "../src/components/geometry/material-picking.ts";
import { planScaleCommands } from "../src/components/geometry/plan-scale.ts";
import {
  applyCommands,
  GeometryEditor,
} from "../../../packages/geometry/src/editor.ts";
import { roomArea } from "../../../packages/geometry/src/index.ts";
const outline = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 5 },
  { x: 0, z: 5 },
];
const core = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [],
  walls: [],
  floor: { outline },
};
const room = (id, outline, material) => ({
  id,
  name: `Комната ${id}`,
  type: "other",
  outline,
  ...(material ? { material } : {}),
});
function area(g) {
  const p = g.getAttribute("position"),
    index = g.getIndex();
  let area = 0;
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map((i) => (index ? index.getX(i) : i));
    area +=
      Math.abs(
        (p.getX(b) - p.getX(a)) * (p.getY(c) - p.getY(a)) -
          (p.getY(b) - p.getY(a)) * (p.getX(c) - p.getX(a)),
      ) / 2;
  }
  return area;
}
test("room floors replace base floor triangles without overlapping or losing uncovered area", () => {
  const configs = [
    [
      room("a", [
        { x: 0.2, z: 0.2 },
        { x: 2, z: 0.2 },
        { x: 2, z: 2 },
        { x: 0.2, z: 2 },
      ]),
    ],
    [
      room("a", [
        { x: 0, z: 0 },
        { x: 3, z: 0 },
        { x: 3, z: 5 },
        { x: 0, z: 5 },
      ]),
      room("b", [
        { x: 3, z: 0 },
        { x: 6, z: 0 },
        { x: 6, z: 5 },
        { x: 3, z: 5 },
      ]),
    ],
    [room("a", outline)],
    [
      room("a", [
        { x: 0, z: 0 },
        { x: 4, z: 0 },
        { x: 4, z: 2 },
        { x: 2, z: 2 },
        { x: 2, z: 4 },
        { x: 0, z: 4 },
      ]),
    ],
  ];
  for (const rooms of configs) {
    const plan = { ...core, rooms },
      base = floorSurface(plan),
      parts = roomSurfaces(plan);
    assert.ok(
      Math.abs(
        area(base) + parts.reduce((s, p) => s + area(p.geometry), 0) - 30,
      ) < 1e-6,
    );
    base.dispose();
    parts.forEach((p) => p.geometry.dispose());
  }
});
test("review contours are preserved in JSON but do not cut or paint the rendered floor", () => {
  const input = {
      ...core,
      rooms: [
        {
          ...room("a", [
            { x: 10, z: 10 },
            { x: 11, z: 10 },
            { x: 11, z: 11 },
            { x: 10, z: 11 },
          ]),
          review: true,
        },
      ],
    },
    base = floorSurface(input);
  assert.equal(area(base), 30);
  assert.equal(roomSurfaces(input).length, 0);
  base.dispose();
});
test("3D ray selects room floor or uncovered general floor, material edits update live batches", () => {
  const input = {
      ...core,
      rooms: [
        room("a", [
          { x: 0, z: 0 },
          { x: 3, z: 0 },
          { x: 3, z: 5 },
          { x: 0, z: 5 },
        ]),
      ],
    },
    scene = new THREE.Scene(),
    library = createSurfaceLibrary(() => new THREE.Color("white")),
    dispose = addMaterialSurfaces(scene, input, library);
  const pick = (x) =>
    rayMaterial(
      scene,
      new THREE.Raycaster(
        new THREE.Vector3(x, 3, 2),
        new THREE.Vector3(0, -1, 0),
      ),
    );
  assert.deepEqual(pick(1), { kind: "room", roomId: "a" });
  assert.deepEqual(pick(5), { kind: "default", slot: "floor" });
  const next = applyCommands(
    input,
    materialCommands(input, { kind: "room", roomId: "a" }, { id: "graphite" }),
  );
  dispose.update(next);
  pruneSurfaceLibrary(scene, library);
  assert.equal(scene.children.length, 2);
  assert.deepEqual(pick(1), { kind: "room", roomId: "a" });
  assert.equal(
    targetMaterial(next, { kind: "room", roomId: "a" }).own.id,
    "graphite",
  );
  const metadata = applyCommands(next, [
    {
      type: "setRooms",
      rooms: next.rooms.map((r) => ({
        ...r,
        name: "Спальня",
        type: "bedroom",
      })),
    },
  ]);
  assert.equal(surfaceGeometryKey(metadata), surfaceGeometryKey(next));
  assert.equal(surfaceGeometryKey(next), surfaceGeometryKey(input));
  assert.equal(
    materialTargetLabel(metadata, { kind: "room", roomId: "a" }),
    "Спальня · пол",
  );
  const meshes = [...scene.children];
  dispose.update(metadata);
  assert.deepEqual(scene.children, meshes);
  dispose();
  library.dispose();
});
test("room material inherits the general floor, resets independently and participates in history", () => {
  const input = {
      ...core,
      materials: { floor: { id: "sand" } },
      rooms: [room("a", outline)],
    },
    target = { kind: "room", roomId: "a" },
    e = new GeometryEditor(input);
  assert.equal(targetMaterial(input, target).inherited.id, "sand");
  e.execute(materialCommands(e.geometry, target, { id: "white" }));
  assert.equal(e.geometry.rooms[0].material.id, "white");
  e.undo();
  assert.deepEqual(e.geometry, input);
  e.redo();
  e.execute(materialCommands(e.geometry, target, null));
  assert.deepEqual(e.geometry, input);
});
test("calibration scales room contours and calculated area, not the physical texture repeat", () => {
  const input = {
      ...core,
      rooms: [
        room(
          "a",
          [
            { x: 0.2, z: 0.2 },
            { x: 2, z: 0.2 },
            { x: 2, z: 2 },
            { x: 0.2, z: 2 },
          ],
          { id: "oak", width: 0.2, height: 1.2 },
        ),
      ],
    },
    scaled = applyCommands(input, planScaleCommands(input, 2, { x: 0, z: 0 }));
  assert.ok(
    Math.abs(
      roomArea(scaled.rooms[0].outline) - roomArea(input.rooms[0].outline) * 4,
    ) < 1e-6,
  );
  assert.equal(scaled.rooms[0].material.width, 0.2);
  assert.equal(scaled.rooms[0].review, undefined);
});

test('room finishes and common underfloor do not share a depth plane',()=>{
 const scene=new THREE.Scene();
 const library=createSurfaceLibrary(()=>new THREE.Color('white'));
 const plan={...core,rooms:[room('one',[{x:1,z:1},{x:3,z:1},{x:3,z:3},{x:1,z:3}])]};
 const dispose=addMaterialSurfaces(scene,plan,library);
 const levels=new Set();
 for(const mesh of scene.children) {
   const positions=mesh.geometry.getAttribute('position');
   for(let i=0;i<positions.count;i++) levels.add(Math.round(positions.getY(i)*1000));
 }
 assert.deepEqual([...levels].sort((a,b)=>a-b),[-4,0]);
 dispose();library.dispose();
});
