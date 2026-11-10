import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderScheduler} from '../src/components/viewer/render-scheduler.ts';
test('multiple input updates render once per frame and pending callbacks are cancelled on cleanup',()=>{
 let next=0,renders=0;const callbacks=new Map();
 const scheduler=renderScheduler(()=>renders++,cb=>{callbacks.set(++next,cb);return next;},id=>callbacks.delete(id));
 for(let i=0;i<100;i++)scheduler.draw();
 assert.equal(callbacks.size,1);callbacks.get(1)();callbacks.delete(1);assert.equal(renders,1);
 scheduler.draw();assert.equal(callbacks.size,1);scheduler.dispose();assert.equal(callbacks.size,0);
 scheduler.draw();assert.equal(callbacks.size,0);
});
