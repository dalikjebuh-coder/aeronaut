import test from 'node:test';
import assert from 'node:assert/strict';
import {initialFlight,stepFlight,resolveGroundContact,RAD,clamp} from '../src/flight.js';
import {BrnoRace,routeStart} from '../src/brno-race.js';
import {getPlayableMission} from '../src/missions.js';
import {beginRescue,advanceRescue} from '../src/flight417.js';
import {resolveRouteSurface} from '../src/mission-difficulty.js';
import {landingOffset} from '../src/mission-objectives.js';
import {CAREER_IDS} from '../src/campaign.js';

function simulate(delay){
  const route=resolveRouteSurface(getPlayableMission('flight417','airliner').route,[0,0,0,0]);
  const race=new BrnoRace(route),s=initialFlight({...routeStart(route),model:'airliner',wind:route.wind});
  beginRescue(race,s);race.update(s,0);
  const phases=new Set(),dt=1/30;
  while(s.elapsed<400){
    const {along,across}=landingOffset(route,s);
    const target=Math.min(380,-along*.029+3);
    const sink=target<380?-s.speed*.029:0;
    const velocity=clamp(sink+(target-s.altitude)*.18,-5,18);
    const pitch=clamp((velocity-s.verticalSpeed)*.12-s.pitchVelocity*6,-1,1);
    const heading=298-clamp(across*.035,-18,18);
    const yaw=s.engineFailure?s.enginePower*2.6*(1-(s.yawTrim||0)):0;
    const roll=clamp(((heading-s.heading/RAD)*.32-yaw)*s.speed/9.81/32,-1,1);
    stepFlight(s,s.elapsed<delay?{}:{pitch,roll,throttleTarget:.43},dt);
    advanceRescue(race,s,0,dt);
    phases.add(race.rescue.phase);
    const contact=resolveGroundContact(s,0,true);
    if(contact==='crash')return {contact,s};
    race.update(s,0);
    if(s.onGround)break;
  }
  return {s,race,phases:[...phases]};
}
test('Flight 417 needs recovery and can be landed with control inputs alone',()=>{
  assert.equal(CAREER_IDS[18],'flight417');
  assert.equal(simulate(Infinity).contact,'crash');
  const {s,race,phases}=simulate(1.5);
  assert.equal(race?.status,'finished',JSON.stringify(s));
  assert.deepEqual(phases,['dive','recover','tower','engine','final']);
  assert.equal(s.engineFailure,'right');
  assert.ok(s.elapsed>240&&s.elapsed<360,s.elapsed);
});

test('local rescue preview lends the Boeing without skipping training',async t=>{
  const {missionProgress,isAircraftUnlocked,recordMissionResult}=await import('../src/mission-progression.js');
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  globalThis.location={hostname:'127.0.0.1'};
  t.after(()=>delete globalThis.location);
  assert.ok(missionProgress(store).unlocked.has('flight417'));
  assert.equal(isAircraftUnlocked('airliner',store),false);
  assert.equal(recordMissionResult(getPlayableMission('flight417','airliner'),'airliner',72,store).nextMissionId,'first-takeoff');
  globalThis.location.hostname='flyatlas.fun';
  assert.equal(missionProgress({getItem:()=>null}).unlocked.has('flight417'),false);
});
