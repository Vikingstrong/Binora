import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joystickVector, JoystickInput, LookInput } from '../src/components/viewer/touch-input.ts';
test('small thumb movements have a dead zone',()=>{
 assert.deepEqual(joystickVector(0,0,50),{x:0,z:0});assert.deepEqual(joystickVector(5,0,50),{x:0,z:0});
});
test('analog speed grows gradually and never exceeds one',()=>{
 const slow=joystickVector(15,0,50),fast=joystickVector(40,0,50),outside=joystickVector(1000,1000,50);
 assert.ok(slow.x>0&&slow.x<fast.x&&fast.x<1);assert.ok(Math.abs(Math.hypot(outside.x,outside.z)-1)<1e-12);
});
test('up/down and left/right preserve direction',()=>{
 assert.deepEqual(joystickVector(0,-50,50),{x:0,z:-1});assert.deepEqual(joystickVector(-50,0,50),{x:-1,z:0});
});
test('invalid dimensions produce a stopped stick',()=>{
 for(const [x,y,r] of [[NaN,0,50],[0,Infinity,50],[10,10,0],[0,0,-1]])assert.deepEqual(joystickVector(x,y,r),{x:0,z:0});
});
test('joystick ownership cannot be stolen by a second finger',()=>{
 const input=new JoystickInput();assert.equal(input.begin(1),true);assert.equal(input.begin(2),false);assert.equal(input.move(2,50,0,50),null);assert.equal(input.end(2),false);assert.equal(input.active,true);assert.equal(input.end(1),true);assert.equal(input.active,false);
});
test('look supports a secondary pointer while the primary moves the stick',()=>{
 const stick=new JoystickInput(),look=new LookInput();stick.begin(1);look.begin(2,100,100);
 assert.deepEqual(stick.move(1,50,0,50),{x:1,z:0});assert.deepEqual(look.move(2,120,90),{dx:20,dy:-10});
 look.end(1);assert.deepEqual(look.move(2,125,90),{dx:5,dy:0});assert.equal(stick.end(2),false);
 look.end(2);assert.equal(look.move(2,130,90),null);assert.equal(stick.active,true);
});
test('look may start first and both gestures remain independent',()=>{
 const stick=new JoystickInput(),look=new LookInput();assert.equal(look.begin(10,5,5),true);assert.equal(stick.begin(11),true);
 assert.deepEqual(look.move(10,10,5),{dx:5,dy:0});assert.deepEqual(stick.move(11,0,-50,50),{x:0,z:-1});
 stick.end(11);assert.deepEqual(look.move(10,20,5),{dx:10,dy:0});
});
test('third pointer cannot replace look or move camera',()=>{
 const look=new LookInput();look.begin(2,100,100);assert.equal(look.begin(3,0,0),false);assert.equal(look.move(3,50,50),null);assert.deepEqual(look.move(2,105,100),{dx:5,dy:0});
});
test('clear cancels old pointer events and allows new gestures',()=>{
 const stick=new JoystickInput(),look=new LookInput();stick.begin(1);look.begin(2,10,10);stick.clear();look.clear();
 assert.equal(stick.move(1,30,30,40),null);assert.equal(look.move(2,100,100),null);assert.equal(stick.begin(3),true);assert.equal(look.begin(4,0,0),true);
});
test('look ignores non-finite coordinates without losing its last valid point',()=>{
 const look=new LookInput();assert.equal(look.begin(1,Infinity,0),false);look.begin(1,10,10);assert.equal(look.move(1,NaN,5),null);assert.deepEqual(look.move(1,20,15),{dx:10,dy:5});
});
