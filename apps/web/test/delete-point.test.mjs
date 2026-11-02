import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pointDeletion} from '../src/components/geometry/delete-point.ts';
import {GeometryEditor} from '../../../packages/geometry/src/editor.ts';
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0},{id:'c',x:4,z:3},{id:'d',x:0,z:3}],walls:[{id:'ab',startPointId:'a',endPointId:'b',doors:[{offset:1,width:0.9,height:2.1}]},{id:'bc',startPointId:'b',endPointId:'c'},{id:'cd',startPointId:'c',endPointId:'d'}],floor:{outline:[{x:0,z:0},{x:4,z:0},{x:4,z:3},{x:0,z:3}]}};
test('point deletion removes only incident walls and their openings atomically and can be undone',()=>{
 const e=new GeometryEditor(plan),next=e.execute(pointDeletion(plan,'b'));
 assert.deepEqual(next.walls.map(w=>w.id),['cd']);assert.equal(next.points.some(p=>p.id==='b'),false);assert.deepEqual(next.floor,plan.floor);assert.deepEqual(e.undo(),plan);assert.deepEqual(e.redo(),next);
});
test('an isolated point can be removed; absent selection cannot remove anything',()=>{
 const p={...plan,points:[...plan.points,{id:'free',x:9,z:9}]};assert.equal(new GeometryEditor(p).execute(pointDeletion(p,'free')).points.length,4);assert.throws(()=>pointDeletion(plan,'missing'));
});
