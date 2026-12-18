import {EARTH,RAD} from './flight.js';
import {landingOffset} from './mission-objectives.js';
import {EXPEDITION_MISSIONS} from './expedition-missions.js';

const arrival=EXPEDITION_MISSIONS.find(m=>m.id==='sfo-arrival');
const base=arrival.aircraftRoutes.airliner;
const end={...base.gates.at(-1),name:'SFO · 28R'};
const angle=base.objective.heading*RAD;
const anchor={lat:end.lat-22000*Math.cos(angle)/EARTH/RAD,
  lon:end.lon-22000*Math.sin(angle)/EARTH/RAD/Math.cos(end.lat*RAD),
  clearance:265,radius:50,name:'Převzetí řízení',hidden:true};
const brief='Po únosu získala posádka zpět řízení. Okamžitě přitáhni (↓ nebo joystick k sobě), vyrovnej let a doprav 186 lidí na dráhu 28R.';
export const flight417={
  id:'flight417',place:arrival.place,location:arrival.location,title:'Unesený let 417',
  description:brief,time:'evening',weather:'partly',recommended:'Boeing 787',fixedRoute:true,
  route:{id:'flight417-v1',emergency:true,activity:'Krizová situace',brief,
    airport:base.airport,objective:{...base.objective,halfLength:500,halfWidth:29},
    terrainFollowing:true,altitude:265,radius:50,gates:[anchor,end],wind:{east:1,north:0}}
};

export function beginRescue(race,s){
  s.pitch=-22*RAD;s.roll=24*RAD;s.speed=137;s.verticalSpeed=s.speed*Math.sin(s.pitch);
  s.throttle=s.enginePower=.47;
  race.next=1;race.startedAt=0;race.status='racing';
  race.rescue={phase:'dive',since:0,stable:0,alarm:-1,intro:5};
}

export function advanceRescue(race,s,ground,dt){
  const r=race.rescue;
  const height=s.altitude-(Number.isFinite(ground)?ground:race.route.gates[0].surface??0);
  const transition=phase=>{r.phase=phase;r.since=s.elapsed;};
  if(r.phase==='dive'&&s.verticalSpeed>=-2)transition('recover');
  if(r.phase==='recover'){
    if(s.verticalSpeed<-12&&height<160)transition('dive');
    r.stable=height>=300&&Math.abs(s.verticalSpeed)<6&&Math.abs(s.roll)<10*RAD?r.stable+dt:0;
    if(r.stable>=3)transition('tower');
  }else if(r.phase==='tower'&&s.elapsed-r.since>=10){
    s.engineFailure='right';transition('engine');
  }else if(r.phase==='engine'&&s.elapsed-r.since>=8){
    transition('final');race.status='landing';
  }
  if(r.phase==='dive')return 'PULL UP  ·  Drž ↓ nebo přitáhni joystick';
  if(r.phase==='recover')return height<300?'Stoupej alespoň 300 m nad terén':'Srovnej křídla a drž výšku  ·  '+Math.floor(r.stable)+' / 3 s';
  if(r.phase==='tower')return 'VĚŽ  /  Lete 417, máte přednost. Dráha 28R je volná.';
  if(r.phase==='engine')return 'POSÁDKA  /  Pravý motor vysadil. Koriguj směr doleva.';
  // Assisted rudder trim progressively counters the asymmetric thrust on final.
  s.yawTrim=.93*Math.min(1,(s.elapsed-r.since)/12);
  const {along,across}=landingOffset(race.route,s);
  const distance=Math.max(0,-along);
  const lateral=Math.abs(across)<20?'Na ose':(across>0?'← ':'→ ')+Math.round(Math.abs(across))+' m';
  const target=Math.min(450,Math.round(distance*.032));
  return '28R  ·  '+lateral+'  ·  '+(distance>400?'Cílová výška '+target+' m nad dráhou':'Dosedni jemně')+'  ·  210–320 km/h';
}
