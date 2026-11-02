import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wheelMode,panView,zoomView} from '../src/components/geometry/plan-navigation.ts';
const view={x:-1,z:-2,width:12,height:8};
const wheel={ctrlKey:false,shiftKey:false,deltaMode:0,deltaX:0,deltaY:100};
test('mouse wheel zooms, trackpad two-finger scroll pans, pinch always zooms',()=>{
 assert.equal(wheelMode('auto',wheel),'zoom');
 assert.equal(wheelMode('auto',{...wheel,deltaY:4.5}),'pan');
 assert.equal(wheelMode('auto',{...wheel,deltaX:15}),'pan');
 assert.equal(wheelMode('trackpad',wheel),'pan');
 assert.equal(wheelMode('mouse',{...wheel,deltaY:1}),'zoom');
 assert.equal(wheelMode('trackpad',{...wheel,ctrlKey:true}),'zoom');
 assert.equal(wheelMode('mouse',{...wheel,shiftKey:true}),'pan');
});
test('dragging pans the whole view without changing scale or its input',()=>{
 assert.deepEqual(panView(view,60,30,30),{...view,x:-3,z:-3});
 assert.deepEqual(view,{x:-1,z:-2,width:12,height:8});
 assert.equal(panView(view,1,2,0),view);
});
test('zoom preserves the point under the cursor and aspect ratio even at limits',()=>{
 const anchor={x:2,z:1};
 for(const delta of [-100,100,-1e9,1e9]){
  const result=zoomView(view,anchor,delta);
  assert.ok(Math.abs((anchor.x-view.x)/view.width-(anchor.x-result.x)/result.width)<1e-12);
  assert.ok(Math.abs(result.width/result.height-view.width/view.height)<1e-12);
 }
 assert.equal(zoomView(view,anchor,NaN),view);
 assert.equal(zoomView({...view,width:0.5},anchor,-100).width,0.5);
 assert.equal(zoomView({...view,width:100000},anchor,100).width,100000);
});
