import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveRoomVertex} from '../src/components/geometry/room-vertex-edit.ts';
import {validOutline} from '../../../packages/geometry/src/index.ts';
const outline = [{x:0,z:0},{x:4,z:0},{x:4,z:3},{x:0,z:3},{x:0,z:0.4}];
test('dragging last room vertex onto first closes contour without duplicate points',()=>{
 const result=moveRoomVertex(outline,4,{x:0.01,z:0.01},0.1,false);
 assert.equal(result.error,null);assert.equal(result.closed,true);
 assert.deepEqual(result.outline,outline.slice(0,4));assert.ok(validOutline(result.outline));
 assert.equal(outline.length,5);
});
test('adjacent room vertices merge and preserve target anchors',()=>{
 const result=moveRoomVertex(outline,3,outline[4],0.1,true);
 assert.equal(result.error,null);assert.equal(result.outline.length,4);
 assert.deepEqual(result.outline[3],outline[4]);assert.ok(validOutline(result.outline));
});
test('joining nonadjacent vertices or collapsing a triangle is refused without destroying points',()=>{
 for (const [points,index,target] of [[outline,1,outline[3]],[outline.slice(0,3),1,outline[0]]]) {
  const result=moveRoomVertex(points,index,target,0.1,true);
  assert.ok(result.error);assert.deepEqual(result.outline,points);
 }
});
test('a free room vertex still moves independently',()=>{
 const result=moveRoomVertex(outline,1,{x:5,z:0},0.1,false);
 assert.equal(result.error,null);assert.equal(result.closed,false);
 assert.deepEqual(result.outline[1],{x:5,z:0});
});
