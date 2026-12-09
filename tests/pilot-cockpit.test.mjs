import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {createPilotCockpit,pilotCameraFov} from '../src/pilot-cockpit.js';

const Cesium=createRequire(import.meta.url)('cesium');
const {Cartesian3,Matrix4}=Cesium;

test('cockpit loads on demand, follows the seat and switches the propeller visuals with engine speed',async()=>{
  const readyEvent=new Cesium.Event(),errorEvent=new Cesium.Event();
  const nodes=Object.fromEntries(['CockpitPropeller','CockpitBlades','CockpitPropellerBlur']
    .map(name=>[name,{show:true,originalMatrix:Matrix4.fromTranslation(new Cartesian3(0,1.01,-2.149))}]));
  const model={ready:false,show:false,modelMatrix:new Matrix4(),readyEvent,errorEvent,getNode:name=>nodes[name]};
  let requests=0,removed=0;
  const C={...Cesium,Model:{fromGltfAsync:async options=>{
    assert.equal(options.url,'/models/high-wing-cockpit.glb');
    assert.equal(options.forwardAxis,Cesium.Axis.X);
    requests++;
    return model;
  }}};
  const scene={isDestroyed:()=>false,primitives:{add:value=>value,remove:()=>removed++}};
  const exclusions=[],prop={angle:.5,rpm:650};
  const originalWindow=globalThis.window;
  globalThis.window={};
  try{
    const cockpit=createPilotCockpit(C,scene,()=>prop,exclusions);
    assert.equal(cockpit.setVisible(false),false);
    assert.equal(requests,0);
    assert.equal(cockpit.setVisible(true),false);
    assert.equal(cockpit.setVisible(true),false);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(requests,1);
    assert.deepEqual(exclusions,[model]);
    model.ready=true;
    readyEvent.raiseEvent();
    assert.equal(cockpit.setVisible(true),true);

    const enu=Matrix4.fromTranslation(new Cartesian3(9,8,7));
    const frame={enu,convert:(x,y,z)=>new Cartesian3(y,-x,z)};
    const seat=cockpit.view(frame,-3);
    assert.ok(Cartesian3.equalsEpsilon(seat.destination,new Cartesian3(7.993,8.204,5.869),1e-10));
    assert.ok(seat.orientation.direction.x>.95,'camera follows the body heading');
    assert.ok(Math.abs(seat.orientation.direction.z)<.07,'camera keeps a shallow view over the dashboard');
    assert.ok(Math.abs(Cartesian3.dot(seat.orientation.direction,seat.orientation.up))<1e-12);
    const pivot=nodes.CockpitPropeller;
    const before=Matrix4.clone(pivot.matrix);
    assert.equal(nodes.CockpitBlades.show,true);
    assert.equal(nodes.CockpitPropellerBlur.show,false);
    prop.angle=1.3;
    prop.rpm=2000;
    cockpit.view(frame,-3);
    assert.equal(Matrix4.equals(before,pivot.matrix),false);
    assert.deepEqual(Matrix4.getTranslation(pivot.matrix,new Cartesian3()),new Cartesian3(0,1.01,-2.149));
    assert.equal(nodes.CockpitBlades.show,false);
    assert.equal(nodes.CockpitPropellerBlur.show,true);
    assert.equal(cockpit.setVisible(false),false);
    assert.equal(model.show,false);
    assert.equal(cockpit.setVisible(true),true);
    assert.equal(requests,1,'camera switches reuse the loaded model');
    cockpit.destroy();
    assert.equal(removed,1);
    assert.deepEqual(exclusions,[]);
  }finally{
    if(originalWindow===undefined)delete globalThis.window;
    else globalThis.window=originalWindow;
  }
});

test('published cockpit asset includes separate blades and a transparent high-speed propeller',()=>{
  const binary=readFileSync(new URL('../public/models/high-wing-cockpit.glb',import.meta.url));
  assert.equal(binary.toString('ascii',0,4),'glTF');
  assert.equal(binary.readUInt32LE(8),binary.length);
  const asset=JSON.parse(binary.toString('utf8',20,20+binary.readUInt32LE(12)));
  const pivot=asset.nodes.find(node=>node.name==='CockpitPropeller');
  assert.deepEqual(pivot.children.map(index=>asset.nodes[index].name).sort(),['CockpitBlades','CockpitPropellerBlur']);
  const blur=asset.nodes.find(node=>node.name==='CockpitPropellerBlur');
  const material=asset.materials[asset.meshes[blur.mesh].primitives[0].material];
  assert.equal(material.alphaMode,'BLEND');
  assert.ok(material.pbrMetallicRoughness.baseColorTexture);
  assert.ok(pilotCameraFov(16/9)>pilotCameraFov(4/3));
  assert.ok(pilotCameraFov(9/16)>pilotCameraFov(1));
  assert.ok(pilotCameraFov(1/4)<Math.PI/2);
});

test('aircraft selection only mounts the cockpit on the high wing and restores the exterior',()=>{
  const world=readFileSync(new URL('../src/world.js',import.meta.url),'utf8');
  const cameraRequests=[];
  const context=vm.createContext({
    C:Cesium,
    createAircraftShadow:()=>({setModel(){},destroy(){}}),
    createAircraftEffects:()=>({propellerAngle:0,visualScale:1,propellerTexture:'propeller.png',
      surfacePrimitives:[],setModel(){},reset(){},destroy(){}}),
    createPilotCockpit:()=>({setVisible(value){cameraRequests.push(value);return value;},destroy(){}}),
    viewer:{dataSources:{add(){}},scene:{}}
  });
  vm.runInContext(world.slice(world.indexOf('export function createAircraft')).replace('export ','')+
    '\nthis.aircraft=createAircraft(viewer,()=>({}));',context);
  const aircraft=context.aircraft;
  const exterior=aircraft.entities.values.find(entity=>entity.model);
  const propeller=aircraft.entities.values.find(entity=>entity.plane);
  aircraft.show=true;
  assert.equal(aircraft.setCockpitView(true),true);
  assert.equal(exterior.show,false);
  assert.equal(propeller.show,false);
  assert.equal(aircraft.setCockpitView(false),false);
  assert.equal(exterior.show,true);
  assert.equal(propeller.show,true);
  for(const kind of ['lowWing','airliner','fighter']){
    aircraft.selectModel(kind);
    assert.equal(aircraft.setCockpitView(true),false);
    assert.equal(cameraRequests.at(-1),false);
    assert.equal(exterior.show,true);
    assert.equal(propeller.show,false);
  }
});
