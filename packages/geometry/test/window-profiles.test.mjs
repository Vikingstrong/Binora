import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGeometry,generateWallSegments,generateWindowParts,windowProfile} from '../src/index.ts';
import {GeometryEditor} from '../src/editor.ts';
const window={type:'panoramic',offset:1,width:2.4,height:2.8,sill:0,frameWidth:0.05,frameDepth:0.06,panels:3};
const base={version:1,units:'m',defaults:{height:2.8,thickness:0.2},points:[{id:'a',x:0,z:0},{id:'b',x:5,z:0}],walls:[{id:'ab',startPointId:'a',endPointId:'b',windows:[window]}]};
test('panoramic floor-level window, profile and sections round trip with history',()=>{
 const editor=new GeometryEditor({...base,walls:[{...base.walls[0],windows:[]}]});editor.execute([{type:'setWindows',id:'ab',windows:[window]}]);assert.deepEqual(parseGeometry(JSON.parse(editor.exportJSON())),base);assert.equal(editor.undo().walls[0].windows.length,0);assert.equal(editor.redo().walls[0].windows[0].type,'panoramic');
 const parts=generateWallSegments(base);assert.equal(parts.length,2);assert.ok(parts.every(p=>p.size[1]===2.8));
});
test('white profile frames enclose glazing and sections fit opening dimensions',()=>{
 const p=generateWindowParts(base);assert.equal(p.frames.length,6);assert.equal(p.glass.length,1);
 assert.ok(p.frames.every(b=>b.size.every(v=>Number.isFinite(v)&&v>0)));
 for(const b of p.frames){assert.ok(b.position[0]-b.size[0]/2>=1-1e-8);assert.ok(b.position[0]+b.size[0]/2<=3.4+1e-8);assert.ok(b.position[1]-b.size[1]/2>=-1e-8);assert.ok(b.position[1]+b.size[1]/2<=2.8+1e-8);assert.equal(b.size[2],0.06);}
 assert.deepEqual(p.glass[0].position,[2.2,1.4,0]);assert.equal(p.glass[0].size[1],2.8);
});
test('legacy windows keep original JSON but receive adaptive thin-frame defaults',()=>{
 const w={offset:1,width:0.1,height:0.2,sill:0.9},old={...base,walls:[{...base.walls[0],windows:[w]}]};assert.deepEqual(parseGeometry(old),old);const profile=windowProfile(w,0.02);assert.equal(profile.frameDepth,0.02);assert.ok(profile.frameWidth*3<w.width);assert.equal(generateWindowParts(old).frames.length,5);
});
test('invalid types, sill combinations, frame dimensions and section counts are rejected',()=>{
 for(const change of [{type:'other'},{type:'standard',sill:0},{type:'panoramic',sill:0.1},{frameWidth:0},{frameWidth:1},{frameDepth:0.3},{panels:0},{panels:5},{panels:1.5},{panels:'2'}])assert.throws(()=>parseGeometry({...base,walls:[{...base.walls[0],windows:[{...window,...change}]}]}));
});
test('diagonal and reversed windows keep their profile centered on the wall',()=>{
 const plan={...base,points:[{id:'a',x:-3,z:-4},{id:'b',x:0,z:0}]};const p=generateWindowParts(plan);assert.ok(Math.abs(p.glass[0].position[0]-(-3+2.2*.6))<1e-8);assert.ok(Math.abs(p.glass[0].position[2]-(-4+2.2*.8))<1e-8);
});
test('frame and glass can sit flush on either wall face without leaving wall thickness',()=>{
 for(const [framePosition,sign] of [['center',0],['sideA',-1],['sideB',1]]){
  const plan={...base,walls:[{...base.walls[0],windows:[{...window,framePosition}]}]},p=generateWindowParts(plan),shift=sign*(0.2-0.06)/2;
  assert.ok(Math.abs(p.glass[0].position[2]-shift)<1e-10);
  for(const frame of p.frames){assert.ok(Math.abs(frame.position[2]-shift)<1e-10);assert.ok(frame.position[2]-frame.size[2]/2>=-0.1-1e-10);assert.ok(frame.position[2]+frame.size[2]/2<=0.1+1e-10);}
  assert.equal(parseGeometry(plan).walls[0].windows[0].framePosition,framePosition);
 }
 assert.throws(()=>parseGeometry({...base,walls:[{...base.walls[0],windows:[{...window,framePosition:'outside'}]}]}));
});
test('face placement follows the normal of a diagonal wall and survives editing',()=>{
 const plan={...base,points:[{id:'a',x:-3,z:-4},{id:'b',x:0,z:0}],walls:[{...base.walls[0],windows:[{...window,framePosition:'sideB'}]}]},glass=generateWindowParts(plan).glass[0];
 assert.ok(Math.abs(glass.position[0]-(-3+2.2*0.6-0.07*0.8))<1e-10);assert.ok(Math.abs(glass.position[2]-(-4+2.2*0.8+0.07*0.6))<1e-10);
 const e=new GeometryEditor(plan);const next=e.execute([{type:'setWindows',id:'ab',windows:[{...window,framePosition:'sideA'}]}]);assert.equal(next.walls[0].windows[0].framePosition,'sideA');assert.deepEqual(e.undo(),plan);
});

test('frame placement accepts only the three literal enum values',()=>{for(const framePosition of [null,0,['center'],{},true])assert.throws(()=>parseGeometry({...base,walls:[{...base.walls[0],windows:[{...window,framePosition}]}]}));});
