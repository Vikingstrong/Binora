import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGeometry,generateFloorOutline,generateWallJunctions,pointInOutline} from '../src/index.ts';
import {GeometryEditor} from '../src/editor.ts';
const outline=[{x:0,z:0},{x:4,z:0},{x:4,z:2},{x:2,z:2},{x:2,z:4},{x:0,z:4}];
const empty={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[],walls:[]};
test('concave floor round trips, excludes notch and stays independent of wall points',()=>{
 const editor=new GeometryEditor(empty);const plan=editor.execute([{type:'setFloor',floor:{outline}}]);
 assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())).floor.outline,outline);
 assert.equal(pointInOutline({x:3,z:3},generateFloorOutline(plan)),false);
 assert.equal(pointInOutline({x:1,z:3},outline),true);
 assert.equal(editor.undo().floor,undefined);assert.deepEqual(editor.redo().floor.outline,outline);
 assert.equal(editor.execute([{type:'setFloor',floor:null}]).floor,undefined);
});
test('rejects bowtie, duplicate vertices, backtracking edges, crossing edges and oversized contour',()=>{
 for(const invalid of [[{x:0,z:0},{x:3,z:3},{x:0,z:3},{x:3,z:0}],[...outline,outline[0]],[{x:0,z:0},{x:4,z:0},{x:2,z:0},{x:2,z:2}],Array.from({length:257},(_,i)=>({x:Math.cos(i),z:Math.sin(i)}))])assert.throws(()=>parseGeometry({...empty,floor:{outline:invalid}}));
});
const plan={...empty,points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0},{id:'c',x:4.01,z:0.01},{id:'d',x:4,z:3}],walls:[{id:'w1',startPointId:'a',endPointId:'b'},{id:'w2',startPointId:'c',endPointId:'d'}]};
test('explicit merge shares graph vertex, preserves IDs and supports undo/redo',()=>{
 const editor=new GeometryEditor(plan);assert.equal(generateWallJunctions(plan).length,0);
 const joined=editor.execute([{type:'mergePoints',source:'c',target:'b'}]);assert.equal(joined.points.length,3);assert.equal(joined.walls[1].startPointId,'b');
 const joints=generateWallJunctions(joined);assert.equal(joints.length,1);assert.equal(pointInOutline({x:4.09,z:-0.09},joints[0].outline),true);
 assert.deepEqual(editor.undo(),plan);assert.deepEqual(editor.redo(),joined);
});
test('invalid merges are atomic and cannot collapse a wall or create a duplicate',()=>{
 const editor=new GeometryEditor(plan);assert.throws(()=>editor.execute([{type:'mergePoints',source:'a',target:'b'}]));assert.deepEqual(editor.geometry,plan);assert.equal(editor.canUndo,false);
 const duplicate={...empty,points:[{id:'a',x:0,z:0},{id:'b',x:4,z:0},{id:'c',x:4,z:1}],walls:[{id:'a1',startPointId:'a',endPointId:'b'},{id:'a2',startPointId:'a',endPointId:'c'}]};
 assert.throws(()=>new GeometryEditor(duplicate).execute([{type:'mergePoints',source:'c',target:'b'}]));
});
test('junctions respect heights, and never seal an opening at a wall endpoint',()=>{
 const editor=new GeometryEditor(plan);const joined=editor.execute([{type:'mergePoints',source:'c',target:'b'}]);
 const opening={...joined,walls:joined.walls.map((w,i)=>i===1?{...w,doors:[{offset:0,width:0.9,height:2.1}]}:w)};
 assert.equal(generateWallJunctions(opening).length,0);
 const varied={...joined,walls:joined.walls.map((w,i)=>({...w,height:i===0?2:3,thickness:i===0?0.2:0.3}))};
 assert.equal(generateWallJunctions(varied)[0].height,2);
});
