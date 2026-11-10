import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {addCourtyard} from '../src/components/viewer/courtyard.ts';
const bounds=new THREE.Box3(new THREE.Vector3(0,0,0),new THREE.Vector3(10,3,8));
const setting={projectId:'project',floorNumber:1,floorsCount:20,elevation:0.6,floorHeight:3,approximate:true,courtyardVersion:'simple-v1'};
test('courtyard keeps its layout across floors and restores scene on disposal',()=>{
 const scenes=[new THREE.Scene(),new THREE.Scene()];
 const cleanup=scenes.map((scene,i)=>addCourtyard(scene,{...setting,elevation:i?30.6:0.6},bounds,true));
 const [low,high]=scenes.map(s=>s.children[0]);
 assert.equal(low.position.y,-0.6); assert.equal(high.position.y,-30.6);
 assert.equal(low.name,high.name);
 const trees=g=>g.children.filter(c=>c.isInstancedMesh).map(c=>Array.from(c.instanceMatrix.array));
 assert.deepEqual(trees(low),trees(high));
 assert.ok(scenes[0].fog.near>10);
 assert.ok(low.children.length<=6, "static courtyard uses at most six draw objects");
 cleanup.forEach(fn=>fn());
 scenes.forEach(s=>{assert.equal(s.children.length,0);assert.equal(s.fog,null);});
});

test('distance detail preserves nearby geometry, uses hysteresis, and reuses resources after hiding',()=>{
 const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera();
 const courtyard=addCourtyard(scene,setting,bounds,true);
 const group=scene.children[0];
 const crowns=group.children.find(o=>o.geometry?.type==='IcosahedronGeometry');
 const original=crowns.geometry;
 camera.position.copy(group.position).add(new THREE.Vector3(0,0,20));courtyard.updateDetail(camera);
 assert.equal(crowns.geometry,original);
 camera.position.z=group.position.z+150;courtyard.updateDetail(camera);
 const simplified=crowns.geometry;
 assert.notEqual(simplified,original);
 assert.ok(simplified.getAttribute('position').count<original.getAttribute('position').count);
 camera.position.z=group.position.z+130;courtyard.updateDetail(camera);assert.equal(crowns.geometry,simplified);
 camera.position.z=group.position.z+110;courtyard.updateDetail(camera);assert.equal(crowns.geometry,original);
 const objects=[...group.children];
 courtyard.setVisible(false);assert.equal(group.visible,false);assert.equal(scene.fog,null);
 courtyard.setVisible(true);assert.equal(group.visible,true);assert.ok(scene.fog);assert.deepEqual(group.children,objects);
 courtyard();assert.equal(scene.children.length,0);
});
