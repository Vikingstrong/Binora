import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildingDimensions,addBuildingPlaceholder,addApartmentCeiling,effectiveSceneMode,neighbourSide} from '../src/components/viewer/building-placeholder.ts';
const setting={projectId:'project',floorNumber:3,floorsCount:10,elevation:6.6,floorHeight:3,approximate:true,courtyardVersion:'simple-v1'};
const bounds=new THREE.Box3(new THREE.Vector3(0,0,0),new THREE.Vector3(10,2.8,8));
test('building ground and roof stay at the same world heights across apartment floors',()=>{
 const low=buildingDimensions(setting,2.8);
 const highSetting={...setting,floorNumber:10,elevation:27.6};
 const high=buildingDimensions(highSetting,2.8);
 assert.ok(Math.abs(low.roof+setting.elevation-high.roof-highSetting.elevation)<1e-10);
 assert.equal(low.bottom+setting.elevation,0);
 assert.equal(high.bottom+highSetting.elevation,0);
 assert.equal(high.roof,high.ceiling);
});
test('placeholder covers other storeys but leaves the actual apartment storey clear',()=>{
 const scene=new THREE.Scene();
 const building=addBuildingPlaceholder(scene,setting,bounds,2.8,true);
 const group=scene.getObjectByName('building-placeholder');
 assert.ok(group);
 group.updateMatrixWorld(true);
 for(const name of ['lower-storeys','upper-storeys','building-roof']) {
   const box=new THREE.Box3().setFromObject(group.getObjectByName(name));
   assert.ok(box.max.y<=0 || box.min.y>=2.8);
 }
 assert.ok(building.bounds.min.y<0);
 assert.ok(building.bounds.max.y>20);
 building.dispose();assert.equal(scene.children.length,0);
});
test('top storey has roof and no upper block, very tall buildings have bounded window counts',()=>{
 const scene=new THREE.Scene();
 let result=addBuildingPlaceholder(scene,{...setting,floorNumber:10,elevation:27.6},bounds,2.8,true);
 assert.equal(scene.getObjectByName('upper-storeys'),undefined);
 assert.ok(scene.getObjectByName('building-roof'));result.dispose();
 result=addBuildingPlaceholder(scene,{...setting,floorsCount:100000},bounds,2.8,true);
 assert.ok(scene.getObjectByName('placeholder-windows').count<=4000);result.dispose();
});
test('ceiling covers the footprint and is visible from both sides; cleanup removes it',()=>{
 const scene=new THREE.Scene();
 const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0},{id:'c',x:4,z:4},{id:'d',x:0,z:4}],walls:[{id:'ab',startPointId:'a',endPointId:'b'},{id:'bc',startPointId:'b',endPointId:'c'},{id:'cd',startPointId:'c',endPointId:'d'},{id:'da',startPointId:'d',endPointId:'a'}]};
 const dispose=addApartmentCeiling(scene,plan,2.8,new THREE.Color('white'));
 scene.updateMatrixWorld(true);
 for(const [y,direction] of [[1,1],[5,-1]]) {
   const ray=new THREE.Raycaster(new THREE.Vector3(2,y,2),new THREE.Vector3(0,direction,0));
   assert.ok(ray.intersectObjects(scene.children).length>0);
 }
 dispose();assert.equal(scene.children.length,0);
});
test('furniture always switches to isolated apartment mode',()=>{
 for(const mode of ['walk','overview','apartment']) {
   assert.equal(effectiveSceneMode(mode,true),'apartment');
   assert.equal(effectiveSceneMode(mode,false),mode);
 }
});

test('apartment occupies part of a wider storey and placeholder avoids its interior and ceiling',()=>{
 const scene=new THREE.Scene();const building=addBuildingPlaceholder(scene,setting,bounds,2.8,true);
 assert.ok(building.bounds.getSize(new THREE.Vector3()).x > bounds.getSize(new THREE.Vector3()).x*1.5);
 const apartment=new THREE.Box3(new THREE.Vector3(0,0,0),new THREE.Vector3(10,2.84,8));
 scene.updateMatrixWorld(true);
 for(const name of ['lower-storeys','upper-storeys','building-roof','neighbour-section','stair-core']) {
   const box=new THREE.Box3().setFromObject(scene.getObjectByName(name));
   assert.equal(box.intersectsBox(apartment),false,name);
 }
 building.dispose();
});

const concavePlan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},floor:{outline:[{x:0,z:0},{x:10,z:0},{x:10,z:4},{x:5,z:4},{x:5,z:8},{x:0,z:8}]},points:[{id:'a',x:10,z:0},{id:'b',x:10,z:4}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[{offset:1,width:1.5,height:1.4,sill:0.9}]}]};
test('neighbour wing stays away from the window-facing side',()=>{
 assert.notEqual(neighbourSide(concavePlan,bounds),'right');
 const mirrored={...concavePlan,points:[{id:'a',x:0,z:0},{id:'b',x:0,z:8}]};
 assert.notEqual(neighbourSide(mirrored,bounds),'left');
});
test('upper and lower storeys follow the concave footprint without a block outside the recess window',()=>{
 const scene=new THREE.Scene();const building=addBuildingPlaceholder(scene,setting,bounds,2.8,true,concavePlan);
 scene.updateMatrixWorld(true);
 for(const name of ['upper-storeys','lower-storeys','building-roof']) {
   const mesh=scene.getObjectByName(name);
   const ray=new THREE.Raycaster(new THREE.Vector3(8,100,6),new THREE.Vector3(0,-1,0));
   assert.equal(ray.intersectObject(mesh).length,0,name);
 }
 const ray=new THREE.Raycaster(new THREE.Vector3(2,100,2),new THREE.Vector3(0,-1,0));
 assert.ok(ray.intersectObject(scene.getObjectByName('building-roof')).length>0);
 building.dispose();
});
test('walking omits decorative facade window instances but keeps building shells',()=>{
 const scene=new THREE.Scene();const result=addBuildingPlaceholder(scene,setting,bounds,2.8,true,concavePlan,false);
 assert.equal(scene.getObjectByName('placeholder-windows'),undefined);
 assert.ok(scene.getObjectByName('lower-storeys'));result.dispose();
});

test('building detail and mode visibility reuse the same window buffers',()=>{
 const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera();
 const building=addBuildingPlaceholder(scene,setting,bounds,2.8,true);
 const group=scene.getObjectByName('building-placeholder'), windows=scene.getObjectByName('placeholder-windows');
 const buffer=windows.instanceMatrix;
 camera.position.set(0,10,20);building.updateDetail(camera,true);assert.equal(windows.visible,true);
 building.updateDetail(camera,false);assert.equal(windows.visible,false);
 building.setVisible(false);assert.equal(group.visible,false);
 building.setVisible(true);camera.position.set(1000,1000,1000);building.updateDetail(camera,true);assert.equal(windows.visible,false);
 camera.position.set(0,10,20);building.updateDetail(camera,true);assert.equal(windows.visible,true);
 assert.equal(windows.instanceMatrix,buffer);building.dispose();
});

test('shared courtyard overview uses the configured building dimensions on every floor',()=>{
 for (const floorNumber of [2,20]) {
  const scene = new THREE.Scene();
  const pose={id:'a',x:0,z:0,yaw:45,width:28,length:24,floorHeight:3.2,groundHeight:0.6};
  const configured={...setting,floorNumber,floorsCount:24,elevation:0.6+(floorNumber-1)*3.2,buildingId:'a',environment:{buildings:[pose]}};
  const building=addBuildingPlaceholder(scene,configured,bounds,2.8,true);
  const camera=new THREE.PerspectiveCamera();
  building.updateDetail(camera,true);
  const envelope=scene.getObjectByName('building-envelope');
  const box=new THREE.Box3().setFromObject(envelope);
  const size=box.getSize(new THREE.Vector3());
  assert.equal(size.x,28);assert.equal(size.z,24);
  assert.ok(Math.abs(size.y-(0.6+24*3.2))<1e-8);
  assert.ok(Math.abs(box.min.y+configured.elevation)<1e-8);
  assert.equal(envelope.visible,true);
  assert.equal(scene.getObjectByName('building-placeholder').visible,false);
  building.updateDetail(camera,false);
  assert.equal(envelope.visible,false);
  assert.equal(scene.getObjectByName('building-placeholder').visible,true);
  building.setVisible(false);building.updateDetail(camera,true);
  assert.equal(envelope.visible,false);
  building.dispose();assert.equal(scene.children.length,0);
 }
});
