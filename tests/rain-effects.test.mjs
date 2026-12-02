import test from 'node:test';
import assert from 'node:assert/strict';
import {createRainEffect,rainBudget} from '../src/rain-effects.js';

function fixture(width=1920,height=1080){
  const calls={clear:0,ellipse:0,fill:0,stroke:0};
  const context={clearRect(){calls.clear++;},beginPath(){},moveTo(){},lineTo(){},ellipse(){calls.ellipse++;},fill(){calls.fill++;},stroke(){calls.stroke++;}};
  const canvas={clientWidth:width,clientHeight:height,width:0,height:0,hidden:true,getContext:()=>context};
  return {canvas,calls,context};
}

test('water stays dormant without rain and uses a small recycled pool',()=>{
  const {canvas,calls,context}=fixture();
  const rain=createRainEffect(canvas);
  for(let now=0;now<1000;now+=16)rain.update(now,false);
  assert.deepEqual(calls,{clear:0,ellipse:0,fill:0,stroke:0});
  rain.update(1000,true);
  assert.equal(canvas.hidden,false);
  assert.equal(canvas.width,960);
  assert.equal(canvas.height,540);
  assert.equal(calls.ellipse,12);
  assert.equal(calls.fill,12);
  assert.match(context.fillStyle,/rgba\(216,233,245,0\.\d+\)/);
  rain.update(1016,true);
  assert.equal(calls.clear,1);
  rain.update(1060,true);
  assert.equal(calls.clear,2);
  rain.update(1076,false);
  assert.equal(canvas.hidden,true);
  rain.update(1092,false);
  assert.equal(calls.clear,2);
  rain.destroy();
});

test('mobile and reduced-motion budgets use fewer, slower droplets',()=>{
  assert.deepEqual(rainBudget({coarse:true}),{drops:7,fps:15});
  assert.deepEqual(rainBudget({deviceMemory:4,reducedMotion:true}),{drops:3,fps:10});
  const {canvas,calls}=fixture(390,844);
  const rain=createRainEffect(canvas,{coarse:true});
  rain.update(1000,true);
  assert.equal(calls.ellipse,7);
  rain.update(1030,true);
  assert.equal(calls.clear,1);
  rain.update(1070,true);
  assert.equal(calls.clear,2);
  assert(canvas.width<390&&canvas.height<=640);
});
