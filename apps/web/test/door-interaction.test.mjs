import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {addDoorModels,doorOpenAngle,pickDoor} from '../src/components/geometry/door-models.ts';
import {generateDoorModels,doorLeafBox,doorLeafBoxes,generateWallSegments,generateFloorOutline} from '../../../packages/geometry/src/index.ts';
import {blocked,moveAlongPlan} from '../src/components/viewer/movement.ts';
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',doors:[{offset:1,width:.9,height:2.1,type:'interior'}]}]};
const color=()=>new THREE.Color('#aaaaaa');
test('closed leaf blocks a doorway, opened leaf allows passage, floor still bounds movement',()=>{const d=generateDoorModels(plan)[0],walls=generateWallSegments(plan);assert.equal(blocked({x:1.45,z:0},[...walls,doorLeafBox(d,0)]),true);assert.equal(blocked({x:1.45,z:0},[...walls,doorLeafBox(d,doorOpenAngle(d))]),false);const floor=[{x:0,z:0},{x:4,z:0},{x:4,z:3},{x:0,z:3}];assert.ok(moveAlongPlan({x:1.45,z:.5},{x:0,z:-2},[...walls,doorLeafBox(d,doorOpenAngle(d))],floor).z>=0);assert.ok(generateFloorOutline(plan));});
test('hinge and swing choose the correct side for all door variants',()=>{for(const hinge of ['start','end'])for(const swing of ['sideA','sideB']){const d=generateDoorModels({...plan,walls:[{...plan.walls[0],doors:[{...plan.walls[0].doors[0],hinge,swing}]}]})[0],b=doorLeafBox(d,doorOpenAngle(d));assert.ok(swing==='sideB'?b.position[2]>0:b.position[2]<0);}});
test('E targeting requires aim and proximity, and cannot operate through a wall',()=>{const scene=new THREE.Scene(),models=addDoorModels(scene,plan,color),cam=new THREE.PerspectiveCamera(50,1,.01,100),ray=new THREE.Raycaster();cam.position.set(1.45,1.65,1.5);cam.lookAt(1.45,1.65,0);assert.equal(pickDoor(scene,cam,models.doors,false,ray)?.model.id,models.doors[0].model.id);cam.lookAt(3,1.65,1.5);assert.equal(pickDoor(scene,cam,models.doors,false,ray),null);assert.ok(pickDoor(scene,cam,models.doors,true,ray));cam.position.z=4;assert.equal(pickDoor(scene,cam,models.doors,true,ray),null);cam.position.z=1.5;cam.lookAt(1.45,1.65,0);const obstacle=new THREE.Mesh(new THREE.BoxGeometry(3,3,.1),new THREE.MeshBasicMaterial());obstacle.position.set(1.45,1.5,.7);scene.add(obstacle);assert.equal(pickDoor(scene,cam,models.doors,false,ray),null);assert.equal(pickDoor(scene,cam,models.doors,true,ray),null);obstacle.geometry.dispose();obstacle.material.dispose();models.dispose();});
test('animation advances without entering the player, and has disposable shared models',()=>{const scene=new THREE.Scene(),m=addDoorModels(scene,plan,color),d=m.doors[0];d.target=doorOpenAngle(d.model);for(let i=0;i<20;i++)m.tick(.05,{x:3,z:3});assert.ok(Math.abs(d.angle)>1.5);d.target=0;const person={x:1.45,z:0};for(let i=0;i<40;i++)m.tick(.05,person);assert.ok(Math.abs(d.angle)>.1);assert.equal(blocked(person,m.boxes()),false);m.dispose();assert.equal(scene.children.length,0);});

test('entrance stays closed and cannot be targeted on desktop or mobile',()=>{
 const locked={...plan,walls:[{...plan.walls[0],doors:[{...plan.walls[0].doors[0],type:'entrance'}]}]},scene=new THREE.Scene(),m=addDoorModels(scene,locked,color),d=m.doors[0],cam=new THREE.PerspectiveCamera(50,1,.01,100),ray=new THREE.Raycaster();
 cam.position.set(1.45,1.65,1);cam.lookAt(1.45,1.65,0);
 for(const touch of [true,false])assert.equal(pickDoor(scene,cam,m.doors,touch,ray),null);
 d.target=1.57;m.tick(1);assert.equal(d.angle,0);assert.equal(d.target,0);assert.ok(blocked({x:1.45,z:0},m.boxes()));m.dispose();
});
test('double door leaves open together in opposite directions without a central jamb',()=>{
 for(const hinge of ['start','end'])for(const swing of ['sideA','sideB']){
 const double={...plan,walls:[{...plan.walls[0],doors:[{offset:1,width:1.8,height:2.1,type:'double',hinge,swing}]}]},scene=new THREE.Scene(),m=addDoorModels(scene,double,color),d=m.doors[0];
 assert.equal(d.pivots.length,2);assert.equal(m.frames.length,3);assert.equal(m.boxes().length,2);
 assert.ok(blocked({x:1.9,z:0},m.boxes()));d.target=doorOpenAngle(d.model);for(let i=0;i<30;i++)m.tick(.05);
 assert.equal(blocked({x:1.9,z:0},m.boxes()),false);assert.ok(d.pivots[0].rotation.y*d.pivots[1].rotation.y<0);
 const boxes=doorLeafBoxes(d.model,d.angle);assert.ok(boxes.every(b=>swing==='sideB'?b.position[2]>0:b.position[2]<0));
 scene.updateMatrixWorld(true);d.pivots.forEach((pivot,i)=>{const center=new THREE.Vector3(...pivot.children[0].position.toArray());pivot.localToWorld(center);assert.ok(center.distanceTo(new THREE.Vector3(...boxes[i].position))<1e-8);});
 d.target=0;for(let i=0;i<30;i++)m.tick(.05);assert.ok(blocked({x:1.9,z:0},m.boxes()));m.dispose();
 }
});
