import {clamp} from './flight.js';

// Right-hand half of each planform, in metres: right, forward.
const PLANFORMS={
  highWing:{radius:7.4,outline:[[0,4.5],[.45,4],[.65,.7],[5.45,.2],[5.45,-.65],[.6,-.5],[.3,-3],[1.9,-3.5],[1.9,-4],[0,-3.9]]},
  lowWing:{radius:11.3,outline:[[0,7],[.65,5.5],[.8,-1.5],[7.38,-4.2],[7.38,-5.2],[.7,-3.5],[.45,-6.8],[2.8,-7.7],[2.8,-8.5],[0,-8.1]]},
  airliner:{radius:44,outline:[[0,31],[2,28],[2.8,20],[2.8,1],[29.6,-11.95],[29.6,-14.2],[3,-5],[2,-23],[10,-29],[10,-31],[0,-29.8]]},
  fighter:{radius:12,outline:[[0,7.2],[.55,4],[1,0],[2.3,-1],[6.6,-5.1],[6.6,-6.3],[2,-5],[1.5,-7.5],[3.8,-9],[3.8,-10],[0,-9.5]]}
};

export function shadowAppearance(height,radius,light=1){
  const h=Math.max(0,height),fade=1-clamp((h-350)/650,0,1);
  return {alpha:.43*Math.exp(-h/(radius*22+65))*fade*clamp(light,0,1),blur:clamp(.45+h/radius*.32,.45,18)};
}

// Project a body point along incoming light onto the local ground plane.
export function projectShadowPoint(point,state,sun,height){
  const [x,y,z=0]=point,r=state.roll,p=state.pitch,h=state.heading;
  const right=x*Math.cos(r)+z*Math.sin(r),up=-x*Math.sin(r)+z*Math.cos(r);
  const forward=y*Math.cos(p)-up*Math.sin(p),vertical=y*Math.sin(p)+up*Math.cos(p);
  const east=right*Math.cos(h)+forward*Math.sin(h),north=-right*Math.sin(h)+forward*Math.cos(h);
  const distance=Math.max(0,height+vertical)/Math.max(.12,sun.z);
  return [east-sun.x*distance,north-sun.y*distance];
}

function silhouetteTexture(kind,blur){
  const shape=PLANFORMS[kind],canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),pixels=256/(shape.radius*3);
  // Padding keeps even the softest penumbra clear of the texture border.
  ctx.translate(128,128);ctx.scale(pixels,-pixels);
  ctx.filter=`blur(${blur}px)`;ctx.fillStyle='#111923';ctx.beginPath();
  const outline=[...shape.outline,...shape.outline.slice(1,-1).reverse().map(([x,y])=>[-x,y])];
  outline.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
  return canvas;
}

export function createAircraftShadow(viewer,source,getState,getSurfaceHeight){
  const C=window.Cesium,textures=new Map();
  let kind='highWing',offset=-3,destroyed=false;
  const texture=(blur)=>{
    const step=Math.round(blur),key=`${kind}:${step}`;
    if(!textures.has(key))textures.set(key,silhouetteTexture(kind,Math.max(.45,step)));
    return textures.get(key);
  };
  const material=C.Material.fromType(C.Material.ImageType,{color:new C.Color()});
  const appearance=new C.MaterialAppearance({material,flat:true,materialSupport:C.MaterialAppearance.MaterialSupport.TEXTURED});
  const primitive=viewer.scene.primitives.add(new C.Primitive({
    geometryInstances:new C.GeometryInstance({geometry:new C.PlaneGeometry({vertexFormat:appearance.vertexFormat})}),
    appearance,asynchronous:false,allowPicking:false,show:false
  }));
  const origin=new C.Cartesian3(),direction=new C.Cartesian3(),localSun=new C.Cartesian3();
  const enu=new C.Matrix4(),inverse=new C.Matrix4(),localTransform=new C.Matrix4();
  const sunPosition=new C.Cartesian3(),earthRotation=new C.Matrix3();
  const removeUpdate=viewer.scene.preUpdate.addEventListener(()=>{
    const ground=getSurfaceHeight();
    if(!source.show||!Number.isFinite(ground)){primitive.show=false;return;}
    const state=getState(),shape=PLANFORMS[kind];
    const shadow=shadowAppearance(state.altitude-ground,shape.radius);
    if(shadow.alpha<.003){primitive.show=false;return;}
    const light=viewer.scene.light;
    C.Cartesian3.fromDegrees(state.lon,state.lat,0,undefined,origin);
    C.Transforms.eastNorthUpToFixedFrame(origin,undefined,enu);
    C.Matrix4.inverseTransformation(enu,inverse);
    if(light?.direction)C.Cartesian3.negate(light.direction,direction);
    else{
      const time=viewer.clock.currentTime;
      C.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time,sunPosition);
      const rotation=C.Transforms.computeIcrfToFixedMatrix(time,earthRotation)||C.Transforms.computeTemeToPseudoFixedMatrix(time,earthRotation);
      C.Matrix3.multiplyByVector(rotation,sunPosition,direction);
    }
    C.Matrix4.multiplyByPointAsVector(inverse,direction,localSun);
    C.Cartesian3.normalize(localSun,localSun);
    const daylight=clamp((localSun.z-.025)/.18,0,1),intensity=clamp((light?.intensity??1)/2,0,1);
    shadow.alpha*=daylight*intensity;
    if(shadow.alpha<.003){primitive.show=false;return;}
    const extent=shape.radius*1.5,height=Math.max(0,state.altitude+offset-ground);
    const [east,north]=projectShadowPoint([0,0],state,localSun,height);
    const [rightEast,rightNorth]=projectShadowPoint([extent,0],state,localSun,height);
    const [forwardEast,forwardNorth]=projectShadowPoint([0,extent],state,localSun,height);
    const rx=2*(rightEast-east),ry=2*(rightNorth-north),fx=2*(forwardEast-east),fy=2*(forwardNorth-north);
    if(Math.abs(rx*fy-ry*fx)<.01){primitive.show=false;return;}
    // Move one mesh over the surface the flight loop already measured.
    // A shadow does not need its own synchronous terrain picks or geometry rebuilds.
    C.Matrix4.fromColumnMajorArray([
      rx,ry,0,0, fx,fy,0,0, 0,0,1,0, east,north,ground+.18,1
    ],localTransform);
    C.Matrix4.multiplyTransformation(enu,localTransform,primitive.modelMatrix);
    material.uniforms.image=texture(shadow.blur);
    material.uniforms.color.alpha=shadow.alpha;
    primitive.show=true;
  });
  return {
    setModel(value,modelOffset){kind=Object.hasOwn(PLANFORMS,value)?value:'highWing';offset=modelOffset;primitive.show=false;},
    destroy(){if(destroyed)return;destroyed=true;removeUpdate();viewer.scene.primitives.remove(primitive);material.destroy();textures.clear();}
  };
}
