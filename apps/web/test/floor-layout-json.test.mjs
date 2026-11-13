import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importFloorLayoutJson} from '../src/components/dashboard/floor-layout-json.ts';
import {emptyFloorLayout} from '../../../packages/geometry/src/floor-layout.ts';
const outline=[{x:-10,z:-10},{x:10,z:-10},{x:10,z:10},{x:-10,z:10}];
const imported={...emptyFloorLayout(),outline};
const plan={id:'p',revision:1,outline:[{x:-1,z:-1},{x:1,z:-1},{x:1,z:1},{x:-1,z:1}],windows:[]};
const placement={apartmentId:'a',planId:'p',revision:1,x:0,z:0,yaw:0};
const current={...imported,apartments:[placement]};
const apartments=[{id:'a',planId:'p',plan}];
test('outline import preserves apartments; full import explicitly replaces them',()=>{
 const before=structuredClone(current);
 assert.deepEqual(importFloorLayoutJson('\uFEFF'+JSON.stringify(imported),'outline',current,apartments).apartments,[placement]);
 assert.deepEqual(importFloorLayoutJson(JSON.stringify(imported),'all',current,apartments).apartments,[]);
 assert.deepEqual(current,before);
});
test('invalid, foreign and stale layouts are rejected without replacing the current draft',()=>{
 assert.throws(()=>importFloorLayoutJson('{','all',current,apartments));
 assert.throws(()=>importFloorLayoutJson(JSON.stringify({...imported,url:'unsafe'}),'all',current,apartments));
 assert.throws(()=>importFloorLayoutJson(JSON.stringify({...current,apartments:[{...placement,apartmentId:'foreign'}]}),'all',current,apartments),/другого этажа/);
 assert.throws(()=>importFloorLayoutJson(JSON.stringify({...current,apartments:[{...placement,revision:2}]}),'all',current,apartments),/изменилась/);
});
