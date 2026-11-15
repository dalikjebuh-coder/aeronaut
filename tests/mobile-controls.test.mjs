import test from 'node:test';
import assert from 'node:assert/strict';
import {installMobileControls,joystickVector} from '../src/mobile-controls.js';
import {initialFlight,stepFlight} from '../src/flight.js';

function target(rect={left:0,top:0,width:160,height:160}){
  const handlers=new Map(),captures=new Set(),attributes=new Map(),properties=new Map();
  return {
    style:{transform:'',setProperty:(name,value)=>properties.set(name,value)},
    textContent:'',properties,attributes,captures,
    addEventListener(type,handler){handlers.set(type,handler);},
    setAttribute(name,value){attributes.set(name,value);},
    setPointerCapture(id){captures.add(id);},
    hasPointerCapture(id){return captures.has(id);},
    releasePointerCapture(id){captures.delete(id);this.fire('lostpointercapture',id);},
    getBoundingClientRect(){return {...rect,bottom:rect.top+rect.height};},
    fire(type,id,x=80,y=80,key){
      handlers.get(type)?.({pointerId:id,clientX:x,clientY:y,key,preventDefault(){},stopPropagation(){}});
      if((type==='pointerup'||type==='pointercancel')&&captures.delete(id))this.fire('lostpointercapture',id);
    }
  };
}

function setup(enabled=()=>true){
  const joystick=target(),thumb=target(),throttle=target(),track=target({left:70,top:20,width:13,height:160}),value=target();
  const controls=installMobileControls({joystick,thumb,throttle,throttleTrack:track,throttleValue:value,enabled});
  return {joystick,thumb,throttle,track,value,controls};
}

test('joystick is proportional and bounded at the edge',()=>{
  assert.deepEqual(joystickVector(0,0,50),{x:0,y:0});
  assert.deepEqual(joystickVector(25,-25,50),{x:.5,y:-.5});
  const diagonal=joystickVector(100,100,50);
  assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<1e-10);
});

test('the lever and joystick keep separate touches and release cleanly',()=>{
  let enabled=true;
  const {joystick,thumb,throttle,value,controls}=setup(()=>enabled);
  controls.setThrottle(.65);
  joystick.fire('pointerdown',1,80,80);
  joystick.fire('pointermove',1,107,53);
  throttle.fire('pointerdown',2,80,60);
  assert.ok(Math.abs(controls.axes.roll-.5)<.01);
  assert.ok(Math.abs(controls.axes.pitch+.5)<.01);
  assert.equal(controls.takeThrottleTarget(),.75);
  assert.equal(value.textContent,'75%');
  throttle.fire('pointerdown',3,80,160);
  throttle.fire('pointermove',3,80,160);
  assert.equal(controls.takeThrottleTarget(),null,'another finger cannot take over the lever');
  throttle.fire('pointermove',2,80,120);
  assert.equal(controls.takeThrottleTarget(),.375);
  joystick.fire('pointercancel',1);
  assert.deepEqual(controls.axes,{roll:0,pitch:0});
  assert.equal(throttle.captures.size,1,'joystick release leaves the lever active');
  throttle.fire('pointerup',2);
  assert.equal(throttle.captures.size,0);
  assert.equal(thumb.style.transform,'translate(0,0)');
  enabled=false;
  throttle.fire('pointerdown',4,80,20);
  assert.equal(controls.takeThrottleTarget(),null);
});

test('lever position drives engine power and stays where released',()=>{
  const {joystick,throttle,controls}=setup();
  const flight=initialFlight({lat:49,lon:16,altitude:450,heading:0});
  controls.setThrottle(flight.throttle);
  joystick.fire('pointerdown',11,80,80);
  joystick.fire('pointermove',11,116,116);
  throttle.fire('pointerdown',12,80,140);
  stepFlight(flight,{roll:controls.axes.roll,pitch:controls.axes.pitch,throttleTarget:controls.takeThrottleTarget()},1/60);
  assert.equal(flight.throttle,.25);
  assert.ok(flight.roll>0&&flight.pitch>0,'the aircraft responds on both joystick axes');
  throttle.fire('pointermove',12,80,20);
  stepFlight(flight,{roll:controls.axes.roll,pitch:controls.axes.pitch,throttleTarget:controls.takeThrottleTarget()},1/60);
  assert.equal(flight.throttle,1);
  throttle.fire('pointerup',12);
  stepFlight(flight,{throttleTarget:controls.takeThrottleTarget()},1/60);
  assert.equal(flight.throttle,1,'release holds the selected power');
  controls.setThrottle(flight.throttle);
  assert.equal(throttle.attributes.get('aria-valuenow'),'100');
  assert.equal(throttle.properties.get('--throttle-position'),'100%');
  joystick.fire('pointerup',11);
  assert.deepEqual(controls.axes,{roll:0,pitch:0});
});

test('the lever respects engine limits, keyboard input and cancellation',()=>{
  const {throttle,controls,value}=setup();
  controls.setThrottle(.5,.6);
  assert.equal(throttle.attributes.get('aria-valuemax'),'60');
  throttle.fire('pointerdown',21,80,20);
  assert.equal(controls.takeThrottleTarget(),.6);
  assert.equal(value.textContent,'60%');
  throttle.fire('pointermove',21,80,180);
  throttle.fire('pointercancel',21);
  assert.equal(controls.takeThrottleTarget(),null);
  assert.equal(value.textContent,'50%','cancel restores the committed position');
  throttle.fire('keydown',0,0,0,'ArrowUp');
  assert.equal(controls.takeThrottleTarget(),.55);
  throttle.fire('keydown',0,0,0,'End');
  assert.equal(controls.takeThrottleTarget(),.6);
  throttle.fire('keydown',0,0,0,'Home');
  assert.equal(controls.takeThrottleTarget(),0);
  throttle.fire('pointerdown',22,80,20);
  controls.reset();
  assert.equal(controls.takeThrottleTarget(),null,'pause discards an unconsumed drag');
  assert.equal(throttle.captures.size,0);
});
