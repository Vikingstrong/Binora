import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateWallSegments,generateWindowParts} from '../../../packages/geometry/src/index.ts';
import {blocked,moveAlongPlan} from '../src/components/viewer/movement.ts';
import {planScaleCommands} from '../src/components/geometry/plan-scale.ts';
import {GeometryEditor} from '../../../packages/geometry/src/editor.ts';
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:5,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[{type:'panoramic',offset:1,width:2.4,height:2.8,sill:0,frameWidth:0.05,frameDepth:0.06,panels:3}]}]};
test('floor-level glass blocks walking while the equivalent doorway remains passable',()=>{
 const walls=generateWallSegments(plan),glass=generateWindowParts(plan).glass;assert.equal(blocked({x:2,z:0},walls),false);assert.equal(blocked({x:2,z:0},[...walls,...glass]),true);
 assert.ok(moveAlongPlan({x:2,z:1},{x:0,z:-2},[...walls,...glass]).z>0);
});
test('scale correction scales profile width/depth along with wall thickness, retaining type and height',()=>{
 const p=new GeometryEditor(plan).execute(planScaleCommands(plan,0.5,{x:0,z:0})),w=p.walls[0].windows[0];assert.equal(w.frameWidth,0.025);assert.equal(w.frameDepth,0.03);assert.equal(w.type,'panoramic');assert.equal(w.height,2.8);assert.equal(w.panels,3);assert.equal(w.sill,0);
});
