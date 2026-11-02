import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocked, moveAlongPlan, findWalkStart } from '../src/components/viewer/movement.ts';
const wall = { id: 'a', size: [4, 2.8, 0.2], position: [0, 1.4, 0], rotationY: 0 };
test('body collision includes wall thickness and camera radius', () => {
  assert.equal(blocked({ x: 0, z: 0.2 }, [wall]), true);
  assert.equal(blocked({ x: 0, z: 0.4 }, [wall]), false);
});
test('long motion cannot tunnel through a thin wall', () => {
  const end = moveAlongPlan({ x: 0, z: -2 }, { x: 0, z: 4 }, [wall]);
  assert.ok(end.z < -0.27); assert.ok(end.z > -0.4);
});
test('movement slides along the wall instead of stopping both axes', () => {
  const end = moveAlongPlan({ x: -1, z: -0.3 }, { x: 1, z: 0.5 }, [wall]);
  assert.ok(end.x > -0.01); assert.ok(end.z < -0.27);
});
test('diagonal wall uses its local axes', () => {
  const diagonal = { ...wall, rotationY: -Math.PI / 4 };
  assert.equal(blocked({ x: 1, z: 1 }, [diagonal]), true);
  assert.equal(blocked({ x: 1, z: -1 }, [diagonal]), false);
});
test('free movement is unchanged and never mutates its input', () => {
  const start = { x: 1, z: 1 }; const end = moveAlongPlan(start, { x: 0.3, z: 0.4 }, []);
  assert.ok(Math.abs(end.x - 1.3) < 1e-10); assert.ok(Math.abs(end.z - 1.4) < 1e-10); assert.deepEqual(start, { x: 1, z: 1 });
});
test('camera starts outside walls even if the bounding center is inside one', () => {
  const start = findWalkStart([wall], { x: 0, z: 0 }, 4); assert.equal(blocked(start, [wall]), false);
});
test('invalid deltas and frame spikes do not teleport the camera', () => {
  const start = { x: 0, z: 0 }; assert.deepEqual(moveAlongPlan(start, { x: Infinity, z: 0 }, []), start); assert.deepEqual(moveAlongPlan(start, { x: 100, z: 0 }, []), start);
});

test('doorway admits walking under its lintel but a low opening blocks passage', () => {
 const pierLeft={...wall,size:[1,2.8,0.2],position:[-1.5,1.4,0]};
 const pierRight={...wall,size:[1,2.8,0.2],position:[1.5,1.4,0]};
 const lintel={...wall,size:[2,0.7,0.2],position:[0,2.45,0]};
 const walls=[pierLeft,pierRight,lintel];
 assert.equal(blocked({x:0,z:0},walls),false);
 assert.ok(moveAlongPlan({x:0,z:-1},{x:0,z:2},walls).z>0.9);
 assert.equal(blocked({x:0,z:0},[{...lintel,size:[2,1.2,0.2],position:[0,2.2,0]}]),true);
});

test('plan heading agrees with the actual Three.js camera at cardinal and diagonal angles', async () => {
 const {viewForward}=await import('../src/components/viewer/movement.ts');
 const THREE=await import('three');
 for(const yaw of [0, Math.PI/2, Math.PI, -Math.PI/2, Math.PI/4]) {
  const camera=new THREE.PerspectiveCamera();camera.rotation.order='YXZ';camera.rotation.set(0,yaw,0);
  const actual=camera.getWorldDirection(new THREE.Vector3()), arrow=viewForward(yaw);
  assert.ok(Math.abs(actual.x-arrow.x)<1e-10);assert.ok(Math.abs(actual.z-arrow.z)<1e-10);
 }
 assert.deepEqual(viewForward(0),{x:-0,z:-1});
});

test('a window remains impassable while its opening renders empty',async()=>{
 const {generateWallSegments}=await import('../../../packages/geometry/src/index.ts');
 const walls=generateWallSegments({version:1,units:'m',defaults:{height:2.8,thickness:.2},points:[{id:'a',x:-2,z:0},{id:'b',x:2,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[{offset:1,width:1.5,height:1.4,sill:.9}]}]});
 assert.equal(blocked({x:0,z:0},walls),true);
 assert.ok(moveAlongPlan({x:0,z:-1},{x:0,z:2},walls).z<0);
});
