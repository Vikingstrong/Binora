import {test} from 'node:test';
import assert from 'node:assert/strict';
import {continueContour} from '../src/components/geometry/contour-edit.ts';
test('resuming from any vertex retains the entire outline and places that vertex last',()=>{
 const points=[{x:0,z:0},{x:4,z:0},{x:4,z:4},{x:0,z:4}];
 for(let i=0;i<points.length;i++){
  const next=continueContour(points,i);assert.equal(next.length,4);assert.equal(next.at(-1),points[i]);assert.equal(next[0],points[(i+1)%4]);assert.equal(new Set(next).size,4);
 }
 assert.deepEqual(points[0],{x:0,z:0});assert.throws(()=>continueContour(points,4));
});
