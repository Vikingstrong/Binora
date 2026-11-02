import {test} from 'node:test';
import assert from 'node:assert/strict';
import {floorSurface,junctionSurface} from '../src/components/geometry/floor-surface.ts';
import {pointInOutline} from '../../../packages/geometry/src/index.ts';
import {moveAlongPlan,findWalkStart} from '../src/components/viewer/movement.ts';
const outline=[{x:0,z:0},{x:4,z:0},{x:4,z:2},{x:2,z:2},{x:2,z:4},{x:0,z:4}];
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[],walls:[],floor:{outline}};
test('concave surface triangulation is 12 square metres and top faces up',()=>{
 const g=floorSurface(plan);g.rotateX(-Math.PI/2);const a=g.getAttribute('position'),idx=g.getIndex();let area=0;
 for(let i=0;i<idx.count;i+=3){const p=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)].map(j=>({x:a.getX(j),z:a.getZ(j),y:a.getY(j)}));assert.ok(p.every(v=>Math.abs(v.y)<1e-6));area+=Math.abs((p[1].x-p[0].x)*(p[2].z-p[0].z)-(p[1].z-p[0].z)*(p[2].x-p[0].x))/2;}
 assert.equal(area,12);assert.ok(g.getAttribute('normal').getY(0)>0.99);g.dispose();
});
test('junction mesh spans ground to height in world Y',()=>{
 const g=junctionSurface({id:'corner',outline:[{x:0,z:0},{x:1,z:0},{x:1,z:1},{x:0,z:1}],height:2.8});g.computeBoundingBox();assert.ok(Math.abs(g.boundingBox.min.y)<1e-6);assert.ok(Math.abs(g.boundingBox.max.y-2.8)<1e-6);g.dispose();
});
test('walking respects a concave floor notch and finds an interior entry',()=>{
 const p=moveAlongPlan({x:1.8,z:3},{x:1,z:0},[],outline);assert.ok(p.x<=2);assert.equal(pointInOutline(p,outline),true);
 const start=findWalkStart([],{x:3,z:3},4,outline);assert.equal(pointInOutline(start,outline),true);
});
