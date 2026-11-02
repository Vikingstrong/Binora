import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planScaleCommands} from '../src/components/geometry/plan-scale.ts';
import {GeometryEditor, imageMetresPerPixel} from '../../../packages/geometry/src/editor.ts';
import {generateWallSegments} from '../../../packages/geometry/src/index.ts';
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:10,z:5},{id:'b',x:50,z:5}],walls:[{id:'w',startPointId:'a',endPointId:'b',doors:[{offset:10,width:9,height:2.1}],windows:[{offset:25,width:10,height:1.4,sill:0.9}]}],viewer:{lighting:'day',spawn:{x:20,z:15,yaw:0.5}}};
test('corrects horizontal dimensions and openings around image origin without changing heights',()=>{
 const editor=new GeometryEditor(plan), result=editor.execute(planScaleCommands(plan,0.1,{x:10,z:5}));
 assert.deepEqual(result.points,[{id:'a',x:10,z:5},{id:'b',x:14,z:5}]);
 assert.deepEqual(result.walls[0].doors,[{offset:1,width:0.9,height:2.1}]);
 assert.deepEqual(result.walls[0].windows,[{offset:2.5,width:1,height:1.4,sill:0.9}]);
 assert.deepEqual(result.viewer.spawn,{x:11,z:6,yaw:0.5});
 assert.equal(result.defaults.height,2.8); assert.ok(Math.abs(result.defaults.thickness-0.02)<1e-10);
 assert.deepEqual(editor.undo(),plan);assert.deepEqual(editor.redo(),result);
 const solids=generateWallSegments(result);assert.ok(solids.every(s=>s.size.every(Number.isFinite)));
});
test('equivalent real length in metres and converted centimetres yields 4m wall',()=>{
 const a={x:0,z:0},b={x:800,z:0};
 const metres=imageMetresPerPixel(a,b,4),centimetres=imageMetresPerPixel(a,b,400/100);
 assert.equal(metres,0.005);assert.equal(metres,centimetres);assert.equal(800*metres,4);
});
test('invalid scale fails and does not alter source geometry',()=>{
 for(const factor of [0,-1,NaN,Infinity])assert.throws(()=>planScaleCommands(plan,factor,{x:0,z:0}));
 assert.equal(plan.points[1].x,50);
});

test('scales overridden and inherited wall thickness, retaining individual heights',()=>{
 const original={...plan,walls:[{...plan.walls[0],thickness:0.4,height:3}]};
 const result=new GeometryEditor(original).execute(planScaleCommands(original,0.5,{x:0,z:0}));
 assert.equal(result.defaults.thickness,0.1);assert.equal(result.walls[0].thickness,0.2);assert.equal(result.walls[0].height,3);
});
test('scale correction transforms a manual floor contour about the image origin',()=>{
 const original={...plan,floor:{outline:[{x:10,z:5},{x:50,z:5},{x:50,z:25},{x:10,z:25}]}};
 const editor=new GeometryEditor(original);const next=editor.execute(planScaleCommands(original,0.1,{x:10,z:5}));
 assert.deepEqual(next.floor.outline,[{x:10,z:5},{x:14,z:5},{x:14,z:7},{x:10,z:7}]);assert.deepEqual(editor.undo(),original);
});
