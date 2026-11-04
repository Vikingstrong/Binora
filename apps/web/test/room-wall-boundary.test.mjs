import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {followRoomWallEdges} from '../src/components/geometry/room-wall-boundary.ts';
import {parseGeometry,roomArea} from '../../../packages/geometry/src/index.ts';
import {GeometryEditor} from '../../../packages/geometry/src/editor.ts';
const plan=JSON.parse(readFileSync(new URL('./fixtures/room-irregular-wall-joints.json',import.meta.url),'utf8'));
const drafts=JSON.parse(readFileSync(new URL('./fixtures/room-failed-drafts.json',import.meta.url),'utf8'));
test('both actual failed drafts follow the bent wall boundary and save without crossing walls',()=>{
 for(const draft of drafts) {
  const room={id:'r',name:'Комната',type:'other',outline:draft};
  assert.throws(()=>parseGeometry({...plan,rooms:[room]}),/стену/);
  const outline=followRoomWallEdges(plan,draft,.1);
  const editor=new GeometryEditor(plan);
  const saved=editor.execute([{type:'setRooms',rooms:[{...room,outline}]}]);
  assert.ok(outline.length>draft.length);
  assert.ok(roomArea(draft)-roomArea(outline)<.1);
  assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),saved);
  assert.deepEqual(editor.undo(),plan);assert.deepEqual(editor.redo(),saved);
  console.log({before:roomArea(draft),after:roomArea(outline),points:outline.length});
 }
});
test('free contours and wall crossings beyond the correction corridor remain invalid',()=>{
 const free=drafts[0].map(({x,z})=>({x,z}));
 assert.deepEqual(followRoomWallEdges(plan,free,.1),free);
 const outline=followRoomWallEdges(plan,drafts[0],.001);
 assert.throws(()=>parseGeometry({...plan,rooms:[{id:'r',name:'r',type:'other',outline}]}),/стену/);
});
