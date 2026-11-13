import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyFloorLayout} from '../src/floor-layout.ts';
import {snapApartmentToFacade,collectFacadeWindows,facadeWallPieces} from '../src/facade.ts';
const rect=(a,b,c,d)=>[{x:a,z:b},{x:c,z:b},{x:c,z:d},{x:a,z:d}];
const plan={id:'p',revision:1,outline:rect(-2,-3,2,3),windows:[{a:{x:2,z:-1},b:{x:2,z:1},sill:1,height:1.4}]};
const p={apartmentId:'a',planId:'p',revision:1,x:7.8,z:0,yaw:0};
const layout={...emptyFloorLayout(),outline:rect(-10,-10,10,10),apartments:[p]};
test('near-parallel apartment edges snap without changing rotation or size',()=>{
 const result=snapApartmentToFacade(layout,[plan],p,0.3);
 assert.ok(Math.abs(result.placement.x-8)<1e-8);assert.equal(result.placement.z,0);assert.equal(result.placement.yaw,0);assert.ok(result.edges.length);
 assert.equal(p.x,7.8);
 assert.deepEqual(snapApartmentToFacade(layout,[plan],{...p,x:5},0.3).edges,[]);
 assert.deepEqual(snapApartmentToFacade(layout,[plan],{...p,yaw:25},0.3).edges,[]);
});
test('snap never accepts collisions with common spaces',()=>{
 const blocked={...layout,spaces:[{id:'s',kind:'stairs',outline:rect(9,-1,9.9,1)}]};
 assert.deepEqual(snapApartmentToFacade(blocked,[plan],p,0.3).edges,[]);
});
test('a connected apartment supplies its actual window and overrides a wider template opening',()=>{
 const configured={...layout,apartments:[{...p,x:8}],facadeWindows:[{a:{x:10,z:-2},b:{x:10,z:2},sill:0.5,height:2}]};
 const windows=collectFacadeWindows(configured,[plan]);assert.equal(windows.length,1);
 assert.equal(Math.hypot(windows[0].b.x-windows[0].a.x,windows[0].b.z-windows[0].a.z),2);
 assert.equal(windows[0].sill,1);assert.equal(windows[0].height,1.4);
 assert.equal(collectFacadeWindows(configured,[{...plan,windows:[]}]).length,0);
});
test('facade wall pieces leave the window hole clear and merge overlapping apertures',()=>{
 const a={x:0,z:0},b={x:10,z:0},windows=[{a:{x:3,z:0},b:{x:5,z:0},sill:1,height:1.4}];
 const pieces=facadeWallPieces(a,b,3,windows);
 const area=pieces.reduce((sum,p)=>sum+Math.hypot(p.b.x-p.a.x,p.b.z-p.a.z)*(p.top-p.bottom),0);
 assert.ok(Math.abs(area-27.2)<1e-8);
 assert.ok(pieces.every(p=>!(p.a.x<4&&p.b.x>4&&p.bottom<1.5&&p.top>1.5)));
 assert.deepEqual(facadeWallPieces(a,b,3,[...windows,...windows]),pieces);
});
test('a placement just outside both corner walls can snap inside both at once',()=>{
 const result=snapApartmentToFacade(layout,[plan],{...p,x:8.1,z:7.1},0.3);
 assert.equal(result.edges.length,2);assert.ok(Math.abs(result.placement.x-8)<1e-8);assert.ok(Math.abs(result.placement.z-7)<1e-8);
});
