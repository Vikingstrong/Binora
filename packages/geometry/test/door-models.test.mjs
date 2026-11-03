import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGeometry,generateDoorModels,doorLeafBox,doorFrameBoxes} from '../src/index.ts';
import {GeometryEditor} from '../src/editor.ts';
const door={offset:1,width:0.9,height:2.1,type:'entrance',hinge:'end',swing:'sideB'};
const plan={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',doors:[door]}]};
test('old passages keep their JSON and do not silently become closed doors',()=>{const old={...plan,walls:[{...plan.walls[0],doors:[{offset:1,width:.9,height:2.1}]}]};assert.deepEqual(parseGeometry(old),old);assert.equal(generateDoorModels(old).length,0);});
test('door type, hinge and opening side persist and undo',()=>{const e=new GeometryEditor({...plan,walls:[{...plan.walls[0],doors:[]}]});e.execute([{type:'setDoors',id:'ab',doors:[door]}]);assert.deepEqual(JSON.parse(e.exportJSON()),plan);assert.equal(e.undo().walls[0].doors.length,0);assert.equal(e.redo().walls[0].doors[0].hinge,'end');});
test('leaf and frame dimensions stay inside opening and models differ in depth',()=>{
 const d=generateDoorModels(plan)[0],b=doorLeafBox(d,0);assert.ok(Math.abs(b.position[0]-1.45)<1e-10);assert.ok(b.size.every(n=>n>0));assert.equal(d.depth,.075);assert.equal(doorFrameBoxes(d).length,3);
 const interior=generateDoorModels({...plan,walls:[{...plan.walls[0],doors:[{...door,type:'interior'}]}]})[0];assert.equal(interior.depth,.04);
});
test('rejects invalid metadata and out-of-wall dimensions',()=>{for(const patch of [{type:'fake'},{hinge:'middle'},{swing:0},{width:10}])assert.throws(()=>parseGeometry({...plan,walls:[{...plan.walls[0],doors:[{...door,...patch}]}]}));});

test('double door type survives export, parse and undo/redo',()=>{const e=new GeometryEditor(plan);e.execute([{type:'setDoors',id:'ab',doors:[{...door,type:'double',width:1.8}]}]);const json=e.exportJSON();assert.equal(parseGeometry(JSON.parse(json)).walls[0].doors[0].type,'double');assert.equal(generateDoorModels(JSON.parse(json))[0].type,'double');assert.equal(e.undo().walls[0].doors[0].type,'entrance');assert.equal(e.redo().walls[0].doors[0].type,'double');});
