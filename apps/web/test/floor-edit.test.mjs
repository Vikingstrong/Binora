import {test} from 'node:test';
import assert from 'node:assert/strict';
import {notchFloor,cutFloorCorner,floorProjection} from '../src/components/geometry/floor-edit.ts';
import {validOutline,pointInOutline} from '../../../packages/geometry/src/index.ts';
const box=[{x:0,z:0},{x:6,z:0},{x:6,z:5},{x:0,z:5}];
test('edge scissors insert four corners and remove a rectangular piece',()=>{
 const next=notchFloor(box,0,1,3,2);assert.equal(next.length,8);assert.ok(validOutline(next));assert.equal(pointInOutline({x:2,z:1},next),false);assert.equal(pointInOutline({x:4,z:1},next),true);assert.equal(box.length,4);
});
test('notches work clockwise, reversed drags and at edge endpoints',()=>{
 const reverse=[...box].reverse(),a=notchFloor(reverse,2,5,3,2);assert.ok(validOutline(a));assert.equal(pointInOutline({x:2,z:1},a),false);
 assert.ok(validOutline(notchFloor(box,0,0,3,2)));
});
test('corner cut replaces one outer vertex with three movable vertices',()=>{
 const p=cutFloorCorner(box,1,2,1);assert.equal(p.length,6);assert.ok(validOutline(p));assert.equal(pointInOutline({x:5,z:0.5},p),false);assert.equal(pointInOutline({x:3,z:0.5},p),true);
});
test('invalid cuts are rejected or fail polygon validation without changing source',()=>{
 assert.throws(()=>notchFloor(box,0,3,3,1));assert.throws(()=>notchFloor(box,0,1,3,-1));assert.throws(()=>cutFloorCorner(box,0,7,1));assert.throws(()=>notchFloor(box,0,1,3,7));assert.throws(()=>notchFloor(box,0,0,6,7));assert.equal(box.length,4);
});
test('projection yields along-edge width and inward depth',()=>{assert.deepEqual(floorProjection(box,0,{x:3,z:2}),{along:3,depth:2});});
