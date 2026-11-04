import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseGeometry, roomArea, validOutline, generateWallJunctions} from '../../../packages/geometry/src/index.ts';
import {GeometryEditor} from '../../../packages/geometry/src/editor.ts';
import {moveRoomVertex} from '../src/components/geometry/room-vertex-edit.ts';
const plan=parseGeometry(JSON.parse(readFileSync(new URL('./fixtures/room-irregular-wall-joints.json',import.meta.url),'utf8')));
test('real irregular wall layout permits closing, saving, exporting and undoing room',()=>{
 assert.equal(generateWallJunctions(plan).filter(j=>!validOutline(j.outline)).length,7);
 const outline=[[21.2,5.7],[23.1,5.7],[23.1,6.4],[23.8,6.4],[23.8,7.8],[21.2,7.8]].map(([x,z])=>({x,z}));
 const joined=moveRoomVertex([...outline,{x:21.2,z:6}],6,outline[0],.08,false);
 assert.equal(joined.closed,true);assert.equal(joined.error,null);
 assert.deepEqual(joined.outline,outline);
 const editor=new GeometryEditor(plan);
 const next=editor.execute([{type:'setRooms',rooms:[{id:'test-room',name:'Проверка',type:'other',outline:joined.outline}]}]);
 assert.ok(Math.abs(roomArea(next.rooms[0].outline)-4.97)<1e-8);
 assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),next);
 assert.deepEqual(editor.undo(),plan);assert.deepEqual(editor.redo(),next);
 assert.throws(()=>editor.execute([{type:'setRooms',rooms:[{...next.rooms[0],outline:[{x:21,z:5.7},...outline.slice(1)]}]}]),/стену/);
});

test('room snaps to physical wall intersections on real layout even with separate point IDs', async()=>{
 const {snapRoomVertex, resolveRoomVertex} = await import('../../../packages/geometry/src/index.ts');
 const {planScaleCommands} = await import('../src/components/geometry/plan-scale.ts');
 const outline=[[21.125,5.65],[23.23,5.65],[23.23,6.272],[23.95,6.272],[23.95,7.89],[21.125,7.89]]
  .map(([x,z])=>snapRoomVertex(plan,{x,z},.08));
 assert.ok(outline.every(p=>p.anchors?.length===2));
 outline.forEach(p=>{
  const resolved=resolveRoomVertex(plan,p);
  assert.ok(Math.hypot(resolved.x-p.x,resolved.z-p.z)<1e-8);
 });
 const editor=new GeometryEditor(plan);
 const saved=editor.execute([{type:'setRooms',rooms:[{id:'boundary',name:'По внутренним граням',type:'other',outline}]}]);
 assert.ok(Math.abs(roomArea(outline)-5.84643561188189)<1e-8);
 assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),saved);
 assert.deepEqual(editor.undo(),plan);assert.deepEqual(editor.redo(),saved);
 const scaled=editor.execute(planScaleCommands(saved,2,{x:10,z:4}));
 assert.equal(scaled.rooms[0].review,undefined);
 assert.ok(Math.abs(roomArea(scaled.rooms[0].outline)-roomArea(outline)*4)<1e-7);
 const moved=editor.execute([{type:'removeWall',id:'w14'}]);
 assert.equal(moved.rooms[0].review,true);
 assert.deepEqual(editor.undo(),scaled);
});
