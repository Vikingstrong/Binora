import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WINDOW_SIDES,windowSideNumber} from '../src/components/geometry/window-side.ts';
import {generateWindowParts} from '../../../packages/geometry/src/index.ts';
test('UI side numbers match plan markers and preserve stored physical positions',()=>{
 assert.equal(windowSideNumber('sideB'),1);assert.equal(windowSideNumber('sideA'),2);assert.equal(windowSideNumber(undefined),null);
 for(const [dx,dz] of [[4,0],[-4,0],[0,4],[3,4]])for(const side of WINDOW_SIDES.filter(s=>s.value!=='center')){
  const length=Math.hypot(dx,dz),plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:dx,z:dz}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[{offset:1,width:1.5,height:1.4,sill:0.9,frameDepth:0.06,framePosition:side.value}]}]};
  const glass=generateWindowParts(plan).glass[0],along=1.75,x=glass.position[0]-dx/length*along,z=glass.position[2]-dz/length*along,normal=x*(-dz/length)+z*(dx/length);
  assert.ok(Math.abs(normal-(windowSideNumber(side.value)===1?0.07:-0.07))<1e-9);
 }
});
