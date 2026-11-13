import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyFloorLayout,parseFloorLayout,validateFloorLayout,apartmentToFloor,floorToApartment,outlineCenter} from '../src/floor-layout.ts';
const rect=(x,z,w,h)=>[{x,z},{x:x+w,z},{x:x+w,z:z+h},{x,z:z+h}];
const plan={id:'plan',revision:1,outline:rect(20,30,4,6),windows:[]};
const place=(id,x,z,yaw=0)=>({apartmentId:id,planId:'plan',revision:1,x,z,yaw});
const base=()=>({...emptyFloorLayout(),outline:rect(-20,-20,40,40)});
test('floor placement rotates and translates without stretching; inverse keeps original apartment coordinates',()=>{
 const center=outlineCenter(plan.outline),p=place('a',10,-3,90);
 for(const v of plan.outline){const t=apartmentToFloor(v,p,center),back=floorToApartment(t,p,center);assert.ok(Math.hypot(back.x-v.x,back.z-v.z)<1e-8);}
 const mapped=plan.outline.map(v=>apartmentToFloor(v,p,center));
 assert.equal(Math.max(...mapped.map(p=>p.x))-Math.min(...mapped.map(p=>p.x)),6);
 assert.equal(Math.max(...mapped.map(p=>p.z))-Math.min(...mapped.map(p=>p.z)),4);
});
test('floor schema rejects unsafe values, repeated identities, malformed polygons and unknown fields',()=>{
 const layout=base();assert.deepEqual(parseFloorLayout(layout),layout);
 for(const bad of [{...layout,url:'https://bad.test'}, {...layout,outline:rect(0,0,0,1)},{...layout,underlay:{...layout.underlay,width:Infinity}},{...layout,apartments:[place('a',0,0),place('a',5,0)]}])assert.throws(()=>parseFloorLayout(bad));
});
test('common spaces and apartments fit their floor, shared edges allowed, intersections rejected',()=>{
 const valid={...base(),apartments:[place('a',-2,0),place('b',2,0)],spaces:[{id:'lift',kind:'lift',outline:rect(8,8,3,3)}]};
 assert.equal(validateFloorLayout(parseFloorLayout(valid),[plan]).apartments.length,2);
 for(const bad of [{...valid,apartments:[place('a',0,0),place('b',1,0)]},{...valid,apartments:[place('a',0,0),place('b',0,0)]},{...valid,apartments:[place('a',20,20)]},{...valid,spaces:[{id:'stairs',kind:'stairs',outline:rect(-1,-1,2,2)}]},{...valid,apartments:[{...place('a',0,0),revision:2}]}])assert.throws(()=>validateFloorLayout(parseFloorLayout(bad),[plan]));
});
test('a concave floor cannot be crossed even when apartment vertices fall inside',()=>{
 const layout={...base(),outline:[{x:-10,z:-10},{x:10,z:-10},{x:10,z:10},{x:1,z:10},{x:1,z:-1},{x:-1,z:-1},{x:-1,z:10},{x:-10,z:10}],apartments:[place('a',0,0)]};
 assert.throws(()=>validateFloorLayout(parseFloorLayout(layout),[plan]),/контур/);
});
test('open terraces can mark apartment area without becoming overlapping common rooms',()=>{
 const layout={...base(),apartments:[place('a',0,0)],spaces:[{id:'terrace',kind:'terrace',outline:rect(-2,-3,4,2)}]};
 assert.equal(validateFloorLayout(parseFloorLayout(layout),[plan]).spaces[0].kind,'terrace');
});
test('repeated facade windows are bounded and round-trip without apartment identities',()=>{
 const windows=[{a:{x:-2,z:-20},b:{x:2,z:-20},sill:1,height:1.4}];
 const v={...base(),facadeWindows:windows};assert.deepEqual(parseFloorLayout(v).facadeWindows,windows);
 assert.throws(()=>parseFloorLayout({...v,facadeWindows:[{...windows[0],height:NaN}]}));
 assert.throws(()=>parseFloorLayout({...v,facadeWindows:Array.from({length:1025},()=>windows[0])}));
});
