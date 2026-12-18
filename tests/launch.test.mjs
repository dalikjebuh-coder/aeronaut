import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {careerAircraft,DISPLAY_MISSIONS} from '../src/game-menu.js';
import {missionProgress,recordMissionCompletion} from '../src/mission-progression.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const source=app.slice(app.indexOf('function openLaunchPath('),app.indexOf("$('openCareer').onclick="));
function menu(){
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  const events=[],state={model:'fighter'};
  const gameMode={value:'free',dispatchEvent(){}};
  const context=vm.createContext({
    running:false,busy:false,mode:'google',missionId:'paris',preferredModel:'fighter',state,
    careerAircraft,DISPLAY_MISSIONS,Event,isRace:()=>gameMode.value==='missions',
    missionProgress:()=>missionProgress(storage),showError(){},
    applyAircraftModel:model=>state.model=model,applyMission(){},
    startFlight:()=>events.push('flight'),setMenuStep:step=>events.push(step),
    openMissionBriefing:()=>events.push('details'),document:{querySelector:()=>null},
    $:id=>id==='gameMode'?gameMode:{showModal:()=>events.push('map')}
  });
  vm.runInContext(source,context);
  return {context,events,storage,open:context.openLaunchPath};
}
test('one click launches the first unfinished flight without changing the saved free-flight plane',()=>{
  const {open,events,context,storage}=menu();
  open('launch');
  assert.deepEqual(events,['flight']);
  assert.equal(context.missionId,'first-takeoff');
  assert.equal(context.state.model,'highWing');
  assert.equal(context.preferredModel,'fighter');
  recordMissionCompletion('first-takeoff',storage);
  open('launch');
  assert.equal(context.missionId,'brno-landing');
  assert.equal(careerAircraft(context.missionId,'fighter',4),'fighter');
});
test('completed careers reopen the chapter list, and busy menus ignore a repeated launch',()=>{
  const {open,events,context,storage}=menu();
  for(const mission of DISPLAY_MISSIONS)recordMissionCompletion(mission.id,storage);
  open('launch');
  assert.deepEqual(events,[3]);
  context.busy=true;
  open('launch');
  assert.equal(events.length,1);
});
test('hangar, free flight and offline launch bypass the campaign',()=>{
  const {open,events,context}=menu();
  open('hangar');open('free');
  context.mode='demo';open('launch');
  assert.deepEqual(events,[2,3,'flight']);
  assert.equal(context.state.model,'fighter');
});
