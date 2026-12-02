// A camera-relative 2D layer keeps rain out of Cesium's 3D scene and physics.
export function rainBudget({coarse=false,deviceMemory=Infinity,reducedMotion=false}={}){
  const lowPower=coarse||deviceMemory<=4;
  return {drops:reducedMotion?lowPower?3:5:lowPower?7:12,fps:reducedMotion?10:lowPower?15:20};
}

export function createRainEffect(canvas,{coarse=false,deviceMemory=Infinity,reducedMotion=false}={}){
  if(!canvas)return {update(){},destroy(){}};
  const context=canvas.getContext('2d',{alpha:true});
  if(!context)return {update(){},destroy(){}};
  const {drops:limit,fps}=rainBudget({coarse,deviceMemory,reducedMotion});
  const drops=Array.from({length:limit},()=>({
    x:.16+Math.random()*.68,
    y:.1+Math.random()*.7,
    radius:1.4+Math.random()*1.7,
    speed:(reducedMotion?4:8)+Math.random()*(reducedMotion?4:7),
    opacity:.11+Math.random()*.08
  }));
  let lastDraw=0,active=false;
  canvas.hidden=true;

  function resize(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return false;
    // The full-screen transparent buffer is capped below one megapixel.
    const scale=Math.min(.8,960/width,640/height);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    return true;
  }

  return {
    update(now,enabled){
      if(!enabled){
        if(active){active=false;canvas.hidden=true;lastDraw=0;}
        return;
      }
      if(!active){active=true;canvas.hidden=false;lastDraw=0;}
      if(lastDraw&&now-lastDraw<1000/fps)return;
      const dt=lastDraw?Math.min((now-lastDraw)/1000,.1):1/fps;
      lastDraw=now;
      if(!resize())return;
      const width=canvas.width,height=canvas.height;
      context.clearRect(0,0,width,height);
      for(const drop of drops){
        drop.y+=drop.speed*dt/height;
        if(drop.y>.84){drop.y=.08;drop.x=.16+Math.random()*.68;}
        // Fade in and out away from the top HUD and lower flight controls.
        const fade=Math.max(0,Math.min(1,(drop.y-.08)/.07,(.84-drop.y)/.08));
        if(!fade)continue;
        const x=drop.x*width,y=drop.y*height,r=drop.radius;
        context.beginPath();
        context.moveTo(x,y-r*.8);
        context.lineTo(x-r*.2,y-r*3);
        context.strokeStyle=`rgba(220,237,247,${(drop.opacity*.45*fade).toFixed(3)})`;
        context.lineWidth=Math.max(.6,r*.35);
        context.stroke();
        context.beginPath();
        context.ellipse(x,y,r*.75,r*1.2,0,0,Math.PI*2);
        context.fillStyle=`rgba(216,233,245,${(drop.opacity*fade).toFixed(3)})`;
        context.fill();
        context.strokeStyle=`rgba(242,249,255,${(drop.opacity*.8*fade).toFixed(3)})`;
        context.lineWidth=.6;
        context.stroke();
      }
    },
    destroy(){canvas.hidden=true;canvas.width=0;canvas.height=0;}
  };
}
