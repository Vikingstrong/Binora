import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGeometry,GeometryValidationError} from '../src/index.ts';
import {GeometryEditor} from '../src/editor.ts';
function plan(a,b,c,d){return {version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[a,b,c,d].map(([x,z],i)=>({id:String(i),x,z})),walls:[{id:'first',startPointId:'0',endPointId:'1'},{id:'second',startPointId:'2',endPointId:'3'}]};}
for(const [name,coords]of [
 ['same coordinates, different point IDs',[[0,0],[4,0],[0,0],[4,0]]],
 ['reverse direction',[[0,0],[4,0],[4,0],[0,0]]],
 ['contained segment',[[0,0],[4,0],[1,0],[3,0]]],
 ['partial overlap',[[0,0],[4,0],[3,0],[6,0]]],
 ['vertical overlap',[[1,-4],[1,4],[1,0],[1,6]]],
 ['diagonal overlap',[[0,0],[4,4],[2,2],[5,5]]],
])test(`rejects ${name}`,()=>assert.throws(()=>parseGeometry(plan(...coords)),GeometryValidationError));
for(const [name,coords]of [
 ['touching collinear ends',[[0,0],[4,0],[4,0],[8,0]]],
 ['separate collinear segments',[[0,0],[4,0],[5,0],[8,0]]],
 ['parallel walls',[[0,0],[4,0],[0,1],[4,1]]],
 ['T junction',[[0,0],[4,0],[2,0],[2,3]]],
 ['crossing at a point',[[0,0],[4,0],[2,-1],[2,1]]],
 ['corner',[[0,0],[4,0],[4,0],[4,4]]],
])test(`allows ${name}`,()=>assert.doesNotThrow(()=>parseGeometry(plan(...coords))));
test('moving a point into overlap rolls back the edit and keeps undo history',()=>{
 const original=plan([0,0],[4,0],[5,0],[8,0]);const editor=new GeometryEditor(original);
 editor.execute([{type:'movePoint',id:'3',position:{x:9,z:0}}]);
 const before=editor.exportJSON();
 assert.throws(()=>editor.execute([{type:'movePoint',id:'2',position:{x:3,z:0}}]),GeometryValidationError);
 assert.equal(editor.exportJSON(),before);assert.deepEqual(editor.undo(),original);
});
test('extending a wall into its neighbour is rejected atomically',()=>{
 const original=plan([0,0],[4,0],[5,0],[8,0]);const editor=new GeometryEditor(original);
 assert.throws(()=>editor.execute([{type:'setWallLength',id:'first',length:6}]),GeometryValidationError);
 assert.deepEqual(editor.geometry,original);
});
test('adding a contained wall preserves the original geometry on failure',()=>{
 const input=plan([0,0],[4,0],[1,0],[3,0]);const original={...input,walls:[input.walls[0]]};const editor=new GeometryEditor(original);
 assert.throws(()=>editor.execute([{type:'addWall',wall:input.walls[1]}]),GeometryValidationError);
 assert.deepEqual(editor.geometry,original);
});
