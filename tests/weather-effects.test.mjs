import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {cloudLayout,createWeatherEffects} from '../src/weather-effects.js';
const C=createRequire(import.meta.url)('../node_modules/cesium/Build/CesiumUnminified/index.cjs');

test('cloud cover increases with weather and stays bounded around worldwide locations',()=>{
  for(const [lat,lon] of [[49,16],[0,179.99],[-40,-179.99],[80,20],[-80,-70]]){
    const partly=cloudLayout(lat,lon,'partly'),overcast=cloudLayout(lat,lon,'overcast');
    const haze=cloudLayout(lat,lon,'haze'),rain=cloudLayout(lat,lon,'rain');
    assert.equal(cloudLayout(lat,lon,'clear').length,0);
    assert.equal(cloudLayout(lat,lon,'clear','evening').length,0);
    assert(partly.length>0&&partly.length<overcast.length);
    assert(haze.length>0&&haze.length<partly.length);
    assert(rain.length>partly.length&&rain.length<overcast.length);
    assert(overcast.length<=729);
    assert.deepEqual(cloudLayout(lat,lon,'partly'),partly);
    const evening=cloudLayout(lat,lon,'partly','evening');
    assert(evening.length>partly.length&&evening.length<overcast.length);
    for(const clouds of [evening,haze,rain,overcast]){
      assert(clouds.filter(cloud=>cloud.altitude<1950).length>clouds.length/2);
      assert(clouds.some(cloud=>cloud.altitude>=2000));
    }
    for(const time of ['morning','evening','night']){
      assert.deepEqual(cloudLayout(lat,lon,'haze',time),haze);
      assert.deepEqual(cloudLayout(lat,lon,'rain',time),rain);
      assert.deepEqual(cloudLayout(lat,lon,'overcast',time),overcast);
    }
    for(const p of overcast){
      assert(p.lon>=-180&&p.lon<=180&&Math.abs(p.lat)<=90);
      assert(p.alpha>0&&p.alpha<=1&&p.altitude>=1050);
    }
  }
});

test('cloud field recycles, follows the camera, changes light and cleans up',()=>{
  globalThis.window={Cesium:C};
  let tick,removed=false,unsubscribed=false,volumesEnabled=false;
  const primitives=[];
  const viewer={camera:{positionCartographic:C.Cartographic.fromDegrees(16,49,800)},scene:{
    primitives:{add(c){primitives.push(c);return c;},remove(){removed=true;}},
    preUpdate:{addEventListener(fn){tick=fn;return()=>{unsubscribed=true;};}}
  }};
  const effect=createWeatherEffects(viewer,()=>volumesEnabled),clouds=primitives[0];
  try{
    effect.setConditions('partly','day');tick();
    const count=clouds.length;assert(count>0);assert.equal(clouds.get(0).color.red,1);
    effect.setConditions('overcast','night');tick();assert(clouds.length>count);
    const nightColor=C.Color.clone(clouds.get(0).color);
    assert(nightColor.red>=.4&&nightColor.blue>nightColor.red&&nightColor.blue<.75);
    const position=C.Cartesian3.clone(clouds.get(0).position);
    viewer.camera.positionWC=C.Cartesian3.fromDegrees(16,49,2800);
    volumesEnabled=true;tick();
    assert.equal(effect.volume.count,8);
    const volumeCloud=clouds.get(Array.from({length:clouds.length},(_,i)=>i).find(i=>!clouds.get(i).show));
    assert(volumeCloud);
    volumesEnabled=false;tick();
    assert.equal(effect.volume.count,0);
    assert.equal(volumeCloud.show,true);
    effect.setConditions('rain','day');volumesEnabled=true;tick();
    assert.equal(effect.volume.count,0);
    assert.equal(clouds.show,true);
    volumesEnabled=false;
    viewer.camera.positionCartographic=C.Cartographic.fromDegrees(-74,40,900);tick();
    assert(C.Cartesian3.distance(position,clouds.get(0).position)>1000000);
    effect.setConditions('clear','day');tick();assert.equal(clouds.show,false);
    effect.setConditions('partly','day');tick();
    const dayScale=C.Cartesian2.clone(clouds.get(0).scale);
    effect.setConditions('partly','evening');tick();
    assert.equal(clouds.show,true);
    const eveningScale=clouds.get(0).scale;
    assert(eveningScale.x<dayScale.x&&eveningScale.y<dayScale.y);
    const eveningColor=clouds.get(0).color;
    assert(eveningColor.blue>eveningColor.red&&eveningColor.red>nightColor.red);
    viewer.camera.positionWC=C.Cartesian3.fromDegrees(-74,40,900);
    volumesEnabled=true;tick();
    assert.equal(effect.volume.count,7);
    effect.destroy();effect.destroy();assert(removed&&unsubscribed);
  }finally{delete globalThis.window;clouds.destroy();}
});

test('native cloud draw commands have bounds for Safari translucency sorting and can be disabled after a render fault',()=>{
  globalThis.window={Cesium:C};
  const originalUpdate=C.CloudCollection.prototype.update;
  C.CloudCollection.prototype.update=function(frameState){
    if(this.show)frameState.commandList.push({owner:this,pass:C.Pass.TRANSLUCENT});
  };
  let tick;
  const viewer={camera:{positionCartographic:C.Cartographic.fromDegrees(16,49,800)},scene:{
    primitives:{add:collection=>collection,remove(){}},
    preUpdate:{addEventListener(fn){tick=fn;return()=>{};}}
  }};
  let effect;
  try{
    effect=createWeatherEffects(viewer);
    effect.setConditions('partly','day');tick();
    const cloud=effect.primitives[0],unrelated={owner:{}};
    const frame={commandList:[unrelated]};
    cloud.update(frame);
    assert.equal(frame.commandList.length,2);
    assert.equal(unrelated.boundingVolume,undefined);
    const bounds=frame.commandList[1].boundingVolume;
    assert(bounds.radius>0);
    assert(Number.isFinite(bounds.distanceSquaredTo(C.Cartesian3.fromDegrees(16,49,800))));
    assert.equal(effect.disableNativeClouds(),true);
    assert.equal(effect.disableNativeClouds(),false);
    effect.setConditions('overcast','night');tick();
    assert.equal(cloud.show,false);
    cloud.update(frame);
    assert.equal(frame.commandList.length,2);
  }finally{
    effect?.destroy();
    C.CloudCollection.prototype.update=originalUpdate;
    delete globalThis.window;
  }
});
