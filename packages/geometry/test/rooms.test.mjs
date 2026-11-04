import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseGeometry,
  roomArea,
  snapRoomVertex,
  roomLabelPoint,
  pointInOutline,
} from "../src/index.ts";
import { GeometryEditor, applyCommands } from "../src/editor.ts";
import { polygonTriangles, intersectionArea } from "../src/room-polygons.ts";
const outline = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 5 },
  { x: 0, z: 5 },
];
const empty = {
  version: 1,
  units: "m",
  defaults: { height: 2.8, thickness: 0.2 },
  points: [],
  walls: [],
  floor: { outline },
};
const room = (
  id = "r",
  points = [
    { x: 0.1, z: 0.1 },
    { x: 2.9, z: 0.1 },
    { x: 2.9, z: 4.9 },
    { x: 0.1, z: 4.9 },
  ],
) => ({ id, name: "Спальня", type: "bedroom", outline: points });
const walls = {
  ...empty,
  points: outline.map((p, i) => ({ id: `p${i}`, ...p })),
  walls: outline.map((_, i) => ({
    id: `w${i}`,
    startPointId: `p${i}`,
    endPointId: `p${(i + 1) % 4}`,
  })),
};
test("room area/label work with concave contours, either winding, independent of world origin", () => {
  const p = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 2 },
    { x: 2, z: 2 },
    { x: 2, z: 4 },
    { x: 0, z: 4 },
  ];
  for (const q of [
    p,
    [...p].reverse(),
    p.map((v) => ({ x: v.x + 9990, z: v.z - 9990 })),
  ]) {
    assert.equal(roomArea(q), 12);
    assert.ok(pointInOutline(roomLabelPoint(q), q));
    assert.ok(
      Math.abs(
        intersectionArea(polygonTriangles(q), polygonTriangles(q)) - 12,
      ) < 1e-7,
    );
  }
});
test("rooms accept touching edges but reject positive overlap, identical polygons and wall volume", () => {
  const a = room(),
    b = room("b", [
      { x: 2.9, z: 0.1 },
      { x: 5.9, z: 0.1 },
      { x: 5.9, z: 4.9 },
      { x: 2.9, z: 4.9 },
    ]);
  assert.equal(parseGeometry({ ...walls, rooms: [a, b] }).rooms.length, 2);
  assert.throws(
    () => parseGeometry({ ...empty, rooms: [a, { ...a, id: "duplicate" }] }),
    /пересекаются/,
  );
  assert.throws(
    () =>
      parseGeometry({
        ...empty,
        rooms: [
          a,
          room("b", [
            { x: 2, z: 0.1 },
            { x: 5, z: 0.1 },
            { x: 5, z: 4.9 },
            { x: 2, z: 4.9 },
          ]),
        ],
      }),
    /пересекаются/,
  );
  assert.throws(
    () =>
      parseGeometry({
        ...walls,
        rooms: [
          room("r", [
            { x: 0, z: 0 },
            { x: 2, z: 0 },
            { x: 2, z: 2 },
            { x: 0, z: 2 },
          ]),
        ],
      }),
    /стену/,
  );
});
test("containment checks complete concave area, not just vertices", () => {
  const floor = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 1 },
    { x: 1, z: 1 },
    { x: 1, z: 4 },
    { x: 0, z: 4 },
  ];
  const triangle = room("r", [
    { x: 0.1, z: 0.1 },
    { x: 3.9, z: 0.9 },
    { x: 0.9, z: 3.9 },
  ]);
  assert.throws(
    () =>
      parseGeometry({ ...empty, floor: { outline: floor }, rooms: [triangle] }),
    /границы/,
  );
});
test("strict schema, bounds, types and materials are enforced including review drafts", () => {
  const good = room();
  for (const patch of [
    { id: "" },
    { name: " " },
    { name: "x".repeat(81) },
    { type: "office" },
    { extra: 1 },
    { review: false },
    { material: { id: "unknown" } },
    {
      outline: [
        { x: NaN, z: 0 },
        { x: 1, z: 0 },
        { x: 1, z: 1 },
      ],
    },
    {
      outline: [
        { x: 0, z: 0, anchors: [{ wallId: "missing", side: "sideA", t: 2 }] },
        { x: 1, z: 0 },
        { x: 1, z: 1 },
      ],
    },
  ])
    assert.throws(() =>
      parseGeometry({ ...empty, rooms: [{ ...good, ...patch }] }),
    );
  assert.throws(() =>
    parseGeometry({
      ...empty,
      rooms: Array.from({ length: 65 }, (_, i) => room(`r${i}`)),
    }),
  );
  assert.throws(() =>
    parseGeometry({
      ...empty,
      rooms: [
        room("r", [
          { x: 0, z: 0 },
          { x: 8, z: 0 },
          { x: 8, z: 8 },
          { x: 0, z: 8 },
        ]),
      ],
    }),
  );
  assert.ok(
    parseGeometry({ ...empty, rooms: [{ ...good, review: true }] }).rooms[0]
      .review,
  );
});
test("wall face/corner anchors follow wall edits and invalid changes preserve the last contour as review", () => {
  const points = [
    { x: 0.1, z: 0.1 },
    { x: 5.9, z: 0.1 },
    { x: 5.9, z: 4.9 },
    { x: 0.1, z: 4.9 },
  ].map((p) => snapRoomVertex(walls, p, 0.04));
  assert.ok(points.every((p) => p.anchors.length === 2));
  const initial = parseGeometry({
      ...walls,
      floor: undefined,
      rooms: [room("r", points)],
    }),
    e = new GeometryEditor(initial);
  e.execute([{ type: "movePoint", id: "p1", position: { x: 7, z: 0 } }]);
  assert.equal(e.geometry.rooms[0].review, undefined);
  assert.ok(e.geometry.rooms[0].outline[1].x > 6.8);
  const last = e.geometry.rooms[0].outline;
  e.execute([{ type: "removeWall", id: "w1" }]);
  assert.equal(e.geometry.rooms[0].review, true);
  assert.deepEqual(e.geometry.rooms[0].outline, last);
  e.undo();
  assert.equal(e.geometry.rooms[0].review, undefined);
  e.undo();
  assert.deepEqual(e.geometry, initial);
});
test("room metadata/material, JSON, history and failed operations preserve state", () => {
  const e = new GeometryEditor(empty);
  e.execute([
    {
      type: "setRooms",
      rooms: [{ ...room(), material: { id: "oak", rotation: 90 } }],
    },
  ]);
  const snapshot = e.exportJSON();
  assert.equal(parseGeometry(JSON.parse(snapshot)).rooms[0].material.id, "oak");
  assert.throws(() =>
    e.execute([
      {
        type: "setRooms",
        rooms: [
          room("r", [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
            { x: 0, z: 10 },
          ]),
        ],
      },
    ]),
  );
  assert.equal(e.exportJSON(), snapshot);
  e.undo();
  assert.equal(e.geometry.rooms, undefined);
  e.redo();
  assert.equal(e.exportJSON(), snapshot);
  const next = applyCommands(e.geometry, [{ type: "setRooms", rooms: null }]);
  assert.equal(next.rooms, undefined);
});
test("neighbour room vertices/edges snap exactly, editing a room excludes its own contour", () => {
  const r = room("a", [
      { x: 0, z: 0 },
      { x: 3, z: 0 },
      { x: 3, z: 5 },
      { x: 0, z: 5 },
    ]),
    plan = { ...empty, rooms: [r] };
  assert.deepEqual(
    snapRoomVertex(plan, { x: 3.01, z: 0.02 }, 0.1),
    r.outline[1],
  );
  const edge = snapRoomVertex(plan, { x: 3.01, z: 2.3 }, 0.1);
  assert.equal(edge.x, 3);
  assert.ok(Math.abs(edge.z - 2.3) < 1e-12);
  assert.deepEqual(snapRoomVertex(plan, { x: 3.01, z: 2.3 }, 0.1, "a"), {
    x: 3.01,
    z: 2.3,
  });
});
test("a manual floor stays independent; a wall edit outside it keeps the room as review until repaired", () => {
  const outline = [
      { x: 0.1, z: 0.1 },
      { x: 5.9, z: 0.1 },
      { x: 5.9, z: 4.9 },
      { x: 0.1, z: 4.9 },
    ].map((p) => snapRoomVertex(walls, p, 0.04)),
    e = new GeometryEditor({
      ...walls,
      rooms: [{ ...room("r", outline), material: { id: "oak" } }],
    });
  e.execute([{ type: "movePoint", id: "p1", position: { x: 7, z: 0 } }]);
  assert.equal(e.geometry.rooms[0].review, true);
  assert.deepEqual(e.geometry.rooms[0].outline, outline);
  assert.equal(e.geometry.rooms[0].material.id, "oak");
  e.undo();
  assert.equal(e.geometry.rooms[0].review, undefined);
});
test("door thresholds can belong to rooms but floor-level glazing cannot be crossed", () => {
  const basic = {
    ...walls,
    floor: undefined,
    walls: [
      {
        ...walls.walls[0],
        doors: [{ offset: 1, width: 1, height: 2.1, type: "interior" }],
      },
    ],
  };
  const threshold = room("r", [
    { x: 1.1, z: -0.09 },
    { x: 1.9, z: -0.09 },
    { x: 1.9, z: 0.09 },
    { x: 1.1, z: 0.09 },
  ]);
  assert.ok(parseGeometry({ ...basic, rooms: [threshold] }));
  const glazing = {
    ...basic,
    walls: [
      {
        ...basic.walls[0],
        doors: undefined,
        windows: [
          { offset: 1, width: 1, height: 2.8, sill: 0, type: "panoramic" },
        ],
      },
    ],
  };
  assert.throws(
    () => parseGeometry({ ...glazing, rooms: [threshold] }),
    /остекление/,
  );
});
test("corner snapping and net area remain correct for diagonal/reversed walls", () => {
  const angle = 0.43,
    rotate = (p) => ({
      x: 2 + p.x * Math.cos(angle) - p.z * Math.sin(angle),
      z: 3 + p.x * Math.sin(angle) + p.z * Math.cos(angle),
    });
  for (const reversed of [false, true]) {
    const plan = {
      ...walls,
      floor: undefined,
      points: walls.points.map((p) => ({ ...p, ...rotate(p) })),
      walls: walls.walls.map((w) =>
        reversed
          ? { ...w, startPointId: w.endPointId, endPointId: w.startPointId }
          : w,
      ),
    };
    const outline = [
      { x: 0.1, z: 0.1 },
      { x: 5.9, z: 0.1 },
      { x: 5.9, z: 4.9 },
      { x: 0.1, z: 4.9 },
    ].map((p) => snapRoomVertex(plan, rotate(p), 0.03));
    const parsed = parseGeometry({ ...plan, rooms: [room("r", outline)] });
    assert.ok(Math.abs(roomArea(parsed.rooms[0].outline) - 27.84) < 1e-6);
  }
});

test('almost straight wall junctions do not reject unrelated valid room contours', () => {
  for (const deviation of [1e-9, 1e-7, 1e-6, 1e-5, -1e-6]) {
    const plan = {
      ...empty,
      points: [{id:'a',x:0,z:0},{id:'b',x:3,z:deviation},{id:'c',x:6,z:0}],
      walls: [{id:'ab',startPointId:'a',endPointId:'b'}, {id:'bc',startPointId:'b',endPointId:'c'}],
    };
    const validRoom = room('r', [{x:0.2,z:0.2},{x:5.8,z:0.2},{x:5.8,z:4.8},{x:0.2,z:4.8}]);
    const result = parseGeometry({...plan,rooms:[validRoom]});
    assert.equal(result.rooms[0].review, undefined);
    assert.throws(() => parseGeometry({...plan,rooms:[room('bad',[
      {x:0.2,z:0},{x:5.8,z:0},{x:5.8,z:4.8},{x:0.2,z:4.8},
    ])]}), /стену/);
    const editor = new GeometryEditor(plan);
    const saved = editor.execute([{type:'setRooms',rooms:[validRoom]}]);
    assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),saved);
    assert.deepEqual(editor.undo(),plan);
    assert.deepEqual(editor.redo(),saved);
  }
});

test('separate wall corner anchors are bounded to physical extents and survive JSON',async()=>{
 const {resolveRoomVertex}=await import('../src/index.ts');
 const plan={...empty,points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0},{id:'c',x:4,z:.01},{id:'d',x:4,z:4}],walls:[{id:'h',startPointId:'a',endPointId:'b'},{id:'v',startPointId:'c',endPointId:'d'}]};
 const p=snapRoomVertex(plan,{x:3.9,z:.1},.08);
 assert.equal(p.anchors.length,2);
 assert.ok(Math.hypot(resolveRoomVertex(plan,p).x-p.x,resolveRoomVertex(plan,p).z-p.z)<1e-8);
 const far={...plan,points:plan.points.map(p=>p.id==='c'||p.id==='d'?{...p,z:p.z+10}:p)};
 assert.equal(resolveRoomVertex(far,p),null);
 assert.ok((snapRoomVertex(far,{x:3.9,z:.1},.08).anchors?.length??0)<2);
});
