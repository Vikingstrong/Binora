import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveEditor,sameEditorContent} from '../src/components/geometry/save-editor.ts';
const geometry={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[],walls:[],floor:{outline:[{x:0,z:0},{x:4,z:0},{x:0,z:3}]}};
const payload={revision:7,geometry,calibration:null};
const project={id:'plan',name:'Plan',drawingUrl:null,revision:8,geometry,calibration:null};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
test('saves a floor using the expected revision and accepts server revision',async()=>{
 let body;
 const result=await saveEditor('/editor',payload,async(_url,init)=>{body=JSON.parse(init.body);return json(project);});
 assert.deepEqual(body,payload);assert.equal(result.kind,'saved');assert.equal(result.project.revision,8);
});
test('409 after a lost successful response is accepted only when full content matches',async()=>{
 const methods=[];
 const result=await saveEditor('/editor',payload,async(_url,init)=>{methods.push(init.method??'GET');return methods.length===1?json({},409):json(project);});
 assert.deepEqual(methods,['PUT','GET']);assert.equal(result.kind,'saved');
});
test('real conflicting floor is returned for review; nothing gets overwritten automatically',async()=>{
 const remote={...project,geometry:{...geometry,floor:{outline:[{x:0,z:0},{x:5,z:0},{x:0,z:3}]}}};
 let requests=0;
 const result=await saveEditor('/editor',payload,async()=>++requests===1?json({},409):json(remote));
 assert.equal(result.kind,'conflict');assert.deepEqual(result.project,remote);assert.equal(requests,2);
});
test('new changes after an explicit retry cause another conflict, not a blind overwrite',async()=>{
 let requests=0;const remote={...project,revision:9,geometry:{...geometry,defaults:{height:3,thickness:0.2}}};
 const result=await saveEditor('/editor',{...payload,revision:8},async()=>++requests===1?json({},409):json(remote));
 assert.equal(result.kind,'conflict');assert.equal(result.project.revision,9);assert.equal(requests,2);
});
test('cannot treat a calibration conflict as an identical save; normalizes key order and zero offsets',()=>{
 assert.equal(sameEditorContent(payload,{...payload,calibration:{width:800,height:600,scale:0.01}}),false);
 assert.equal(sameEditorContent({...payload,calibration:{width:800,height:600,scale:0.01}},{...payload,calibration:{scale:0.01,height:600,width:800,z:0,x:0}}),true);
});
test('failed conflict read and invalid geometry return errors without retrying writes',async()=>{
 let count=0;await assert.rejects(()=>saveEditor('/editor',payload,async()=>json({},++count===1?409:503)),/актуальную версию/);assert.equal(count,2);
 await assert.rejects(()=>saveEditor('/editor',payload,async()=>json({},400)),/геометрию/);
});
