import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGeometry, generateWallSegments } from '../src/index.ts';
import { GeometryEditor } from '../src/editor.ts';
const opening={offset:1,width:1.5,height:1.4,sill:0.9};
const plan=()=>({version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[{...opening}]}]});
test('window JSON round-trips and produces bottom, top and both piers',()=>{
 const p=plan(),copy=structuredClone(p),parts=generateWallSegments(p);assert.equal(parts.length,4);
 assert.deepEqual(parseGeometry(JSON.parse(JSON.stringify(p))),p);assert.deepEqual(p,copy);
 const volume=parts.reduce((v,b)=>v+b.size[0]*b.size[1]*b.size[2],0);
 assert.ok(Math.abs(volume-(4*2.8-1.5*1.4)*0.2)<1e-10);
 const sill=parts.find(b=>Math.abs(b.size[1]-.9)<1e-10);assert.ok(sill);assert.equal(sill.position[1],.45);
});
test('invalid sill, width, height, bounds and cross-type overlap are rejected',()=>{
 for(const change of [{sill:0},{sill:-1},{sill:NaN},{sill:2},{width:0},{offset:3.5},{height:3},{sill:'90'},{extra:true}]){const p=plan();p.walls[0].windows=[{...opening,...change}];assert.throws(()=>parseGeometry(p));}
 const p=plan();p.walls[0].doors=[{offset:1.2,width:.9,height:2.1}];assert.throws(()=>parseGeometry(p));
 p.walls[0].doors=[{offset:2.5,width:.9,height:2.1}];assert.doesNotThrow(()=>parseGeometry(p));
 p.walls[0].windows.push({...opening,offset:2});assert.throws(()=>parseGeometry(p));
});
test('diagonal and negative-coordinate window cuts preserve volume',()=>{
 const p=plan();p.points=[{id:'a',x:-3,z:-4},{id:'b',x:0,z:0}];const parts=generateWallSegments(p);
 assert.ok(parts.every(b=>Math.abs(b.rotationY+Math.atan2(4,3))<1e-10));
 assert.ok(Math.abs(parts.reduce((v,b)=>v+b.size[0]*b.size[1]*b.size[2],0)-(5*2.8-1.5*1.4)*.2)<1e-10);
});
test('window edits undo/redo; invalid wall resize preserves geometry and history',()=>{
 const p=plan();p.walls[0].windows=[];const editor=new GeometryEditor(p);
 editor.execute([{type:'setWindows',id:'ab',windows:[opening]}]);const before=editor.exportJSON();
 assert.throws(()=>editor.execute([{type:'setWallLength',id:'ab',length:2}]));assert.equal(editor.exportJSON(),before);
 assert.deepEqual(editor.undo(),p);assert.equal(editor.redo().walls[0].windows[0].sill,.9);
});
