export function joystickVector(x,y,radius){
  const length=Math.hypot(x,y);
  const scale=length>radius?radius/length:1;
  return {x:x*scale/radius,y:y*scale/radius};
}

export function installMobileControls({joystick,thumb,throttle,throttleTrack,throttleValue,enabled=()=>true}){
  let joystickPointer=null;
  let throttlePointer=null;
  let throttleTarget=null;
  let throttleLevel=0;
  let committedThrottle=0;
  let maxThrottle=1;
  const axes={roll:0,pitch:0};
  joystick.addEventListener('contextmenu',event=>event.preventDefault());
  function move(event){
    if(event.pointerId!==joystickPointer)return;
    const bounds=joystick.getBoundingClientRect();
    const radius=Math.min(bounds.width,bounds.height)*.34;
    const value=joystickVector(event.clientX-bounds.left-bounds.width/2,event.clientY-bounds.top-bounds.height/2,radius);
    axes.roll=value.x;
    axes.pitch=value.y;
    thumb.style.transform=`translate(${value.x*radius}px,${value.y*radius}px)`;
  }
  joystick.addEventListener('pointerdown',event=>{
    if(!enabled()||joystickPointer!==null)return;
    event.preventDefault();
    joystickPointer=event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    move(event);
  });
  joystick.addEventListener('pointermove',move);
  function releaseJoystick(event){
    if(event.pointerId!==joystickPointer)return;
    joystickPointer=null;
    axes.roll=axes.pitch=0;
    thumb.style.transform='translate(0,0)';
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])joystick.addEventListener(type,releaseJoystick);
  function clampThrottle(value){return Math.max(0,Math.min(maxThrottle,value));}
  function paintThrottle(value){
    throttleLevel=clampThrottle(value);
    throttle.style.setProperty('--throttle-position',`${throttleLevel*100}%`);
    const percent=Math.round(throttleLevel*100);
    throttle.setAttribute('aria-valuenow',String(percent));
    throttleValue.textContent=`${percent}%`;
  }
  function setThrottle(value,limit=1){
    maxThrottle=Math.max(0,Math.min(1,limit));
    committedThrottle=clampThrottle(value);
    throttle.setAttribute('aria-valuemax',String(Math.round(maxThrottle*100)));
    paintThrottle(committedThrottle);
  }
  function moveThrottle(event){
    if(event.pointerId!==throttlePointer)return;
    const bounds=throttleTrack.getBoundingClientRect();
    if(!bounds.height)return;
    throttleTarget=clampThrottle((bounds.bottom-event.clientY)/bounds.height);
    paintThrottle(throttleTarget);
  }
  throttle.addEventListener('contextmenu',event=>event.preventDefault());
  throttle.addEventListener('pointerdown',event=>{
    if(!enabled()||throttlePointer!==null)return;
    event.preventDefault();
    throttlePointer=event.pointerId;
    throttle.setPointerCapture(event.pointerId);
    moveThrottle(event);
  });
  throttle.addEventListener('pointermove',moveThrottle);
  throttle.addEventListener('pointerup',event=>{
    if(event.pointerId===throttlePointer)throttlePointer=null;
  });
  function cancelThrottle(event){
    if(event.pointerId!==throttlePointer)return;
    throttlePointer=null;
    throttleTarget=null;
    paintThrottle(committedThrottle);
  }
  for(const type of ['pointercancel','lostpointercapture'])throttle.addEventListener(type,cancelThrottle);
  throttle.addEventListener('keydown',event=>{
    if(!enabled())return;
    const change={ArrowUp:.05,ArrowRight:.05,ArrowDown:-.05,ArrowLeft:-.05,PageUp:.1,PageDown:-.1}[event.key];
    const target=event.key==='Home'?0:event.key==='End'?maxThrottle:Number.isFinite(change)?throttleLevel+change:null;
    if(target===null)return;
    event.preventDefault();
    event.stopPropagation();
    throttleTarget=clampThrottle(target);
    paintThrottle(throttleTarget);
  });
  function reset(){
    const pointer=joystickPointer;
    joystickPointer=null;
    axes.roll=axes.pitch=0;
    thumb.style.transform='translate(0,0)';
    if(pointer!==null&&joystick.hasPointerCapture(pointer))joystick.releasePointerCapture(pointer);
    const leverPointer=throttlePointer;
    throttlePointer=null;
    throttleTarget=null;
    paintThrottle(committedThrottle);
    if(leverPointer!==null&&throttle.hasPointerCapture(leverPointer))throttle.releasePointerCapture(leverPointer);
  }
  function takeThrottleTarget(){const target=throttleTarget;throttleTarget=null;return target;}
  return {axes,reset,setThrottle,takeThrottleTarget};
}
