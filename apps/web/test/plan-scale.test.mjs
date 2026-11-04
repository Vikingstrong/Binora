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

test('recalibration keeps anchored rooms, doors, windows and floor aligned, with atomic undo/redo', async () => {
 const {snapRoomVertex, roomArea, parseGeometry} = await import('../../../packages/geometry/src/index.ts');
 const origin={x:10,z:5};
 const corners=[{x:10,z:5},{x:16,z:5},{x:16,z:10},{x:10,z:10}];
 const base={version:1,units:'m',defaults:{height:2.8,thickness:0.2},
  points:corners.map((p,i)=>({id:`p${i}`,...p})),
  walls:corners.map((_,i)=>({id:`w${i}`,startPointId:`p${i}`,endPointId:`p${(i+1)%4}`,
   ...(i===0?{doors:[{offset:1,width:0.9,height:2.1}],windows:[{offset:3,width:1.2,height:1.4,sill:0.9}]}:{})})),
  floor:{outline:[{x:9.9,z:4.9},{x:16.1,z:4.9},{x:16.1,z:10.1},{x:9.9,z:10.1}]}};
 const input=parseGeometry({...base,rooms:[{id:'room',name:'Спальня',type:'bedroom',
  outline:corners.map(({x,z})=>snapRoomVertex(base,{x,z},0.2)),
  material:{id:'oak',width:0.2,height:1.2}}]});
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
 for(const ratio of [2,0.5,1.5]) {
  const editor=new GeometryEditor(input);
  const result=editor.execute(planScaleCommands(input,ratio,origin));
  close(result.points[1].x-origin.x,6*ratio);
  close(result.defaults.thickness,0.2*ratio);
  close(result.walls[0].doors[0].width,0.9*ratio);
  close(result.walls[0].doors[0].offset,ratio);
  close(result.walls[0].windows[0].width,1.2*ratio);
  close(roomArea(result.rooms[0].outline),27.84*ratio*ratio);
  assert.equal(result.rooms[0].review,undefined);
  assert.equal(result.defaults.height,2.8);
  assert.equal(result.walls[0].doors[0].height,2.1);
  assert.equal(result.walls[0].windows[0].sill,0.9);
  assert.deepEqual(result.rooms[0].material,input.rooms[0].material);
  result.rooms[0].outline.forEach((p,i)=>{
   close(p.x,origin.x+(input.rooms[0].outline[i].x-origin.x)*ratio);
   close(p.z,origin.z+(input.rooms[0].outline[i].z-origin.z)*ratio);
   assert.deepEqual(p.anchors,input.rooms[0].outline[i].anchors);
  });
  assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),result);
  assert.deepEqual(editor.undo(),input);
  assert.deepEqual(editor.redo(),result);
 }
});

test('repeated calibration keeps the same image pixels while world markers and lengths change', async()=>{
 const {calibrationMarkers}=await import('../src/components/geometry/plan-scale.ts');
 const pixels=[{x:100,z:200},{x:900,z:200}];
 const image={x:10,z:5,scale:.01};
 for(const length of [4,4.5,3.8]) {
  const next={...image,scale:imageMetresPerPixel(pixels[0],pixels[1],length)};
  const markers=calibrationMarkers(pixels,next);
  assert.ok(Math.abs(markers[1].x-markers[0].x-length)<1e-10);
  const restored=markers.map(p=>({x:(p.x-next.x)/next.scale,z:(p.z-next.z)/next.scale}));
  restored.forEach((p,i)=>{assert.ok(Math.abs(p.x-pixels[i].x)<1e-9);assert.ok(Math.abs(p.z-pixels[i].z)<1e-9);});
  assert.deepEqual(calibrationMarkers(restored,image),calibrationMarkers(pixels,image));
 }
});
