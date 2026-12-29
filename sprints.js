'use strict';

const sprintNoticeDistance = 235;
const sprintSplitCount = 32;
const sprintRiderProfiles = [
  {name:'Maya Cruz',effort:5.2,jersey:0xe95842}, {name:'Eli Brooks',effort:6.2,jersey:0xf0c846},
  {name:'Nina Torres',effort:7.2,jersey:0xb67dea}, {name:'Leo Grant',effort:8.2,jersey:0x39cfce}
];

class SprintRacers {
  static timeLimit = 1800;
  static stagingOffsets = [-1.15,1.22,-2.35,-3.5];

  constructor() {
    this.clear();
  }

  clear() {
    this.segment=null;
    this.started=null;
    this.finishedAt=null;
    this.elapsed=0;
    this.lineup=null;
    this.player=null;
    this.roster=[];
  }

  prepare(segment, lineup) {
    if (this.segment===segment && (this.started!==null || this.lineup===lineup)) return;
    this.clear();
    this.segment=segment;
    this.lineup=lineup;
    this.roster=lineup.efforts.slice(0,lineup.count).map((effort,i)=>({
      name:sprintRiderProfiles[i].name,effort,number:i+1,sprint:true
    }));
    this.playerName=lineup.name;
  }

  start(run, width, speed, lane=0) {
    if (this.started!==null) return;
    this.started=run.started;
    const limit=Math.max(0,(width-1.65)/2);
    for (const bot of this.roster) {
      bot.lane=Math.max(-limit,Math.min(limit,lane+SprintRacers.stagingOffsets[bot.number-1]));
      bot.distance=run.segment.start;
      bot.speed=speed;
      bot.elapsed=null;
    }
  }

  get pending() {
    return this.started!==null && this.elapsed<SprintRacers.timeLimit && this.roster.some(bot=>bot.elapsed===null);
  }

  advance(route, time) {
    if (!this.pending) return false;
    const elapsed=Math.min(SprintRacers.timeLimit,time-this.started);
    const tick=elapsed-this.elapsed;
    if (tick<=0) return false;
    let changed=elapsed===SprintRacers.timeLimit;
    for (const bot of this.roster) {
      if (bot.elapsed!==null) continue;
      bot.speed=Math.min(rollBike(bot.speed,bot.effort,route.at(bot.distance).grade,tick),cornerSpeedLimit(route,bot.distance));
      const step=bot.speed*tick;
      const remaining=this.segment.finish-bot.distance;
      if (step>=remaining) {
        bot.elapsed=this.elapsed+remaining/bot.speed;
        bot.distance=this.segment.finish;
        changed=true;
      } else bot.distance+=step;
    }
    this.elapsed=elapsed;
    if (changed && this.player && !this.pending) this.finishedAt=time;
    return changed;
  }

  wake(point,lane) {
    if (this.started===null) return {benefit:0,lane:null};
    const limit=Math.max(0,(point.width-1.65)/2);
    let benefit=0, wheel=null, closest=12;
    for (const bot of this.roster) {
      if (bot.elapsed!==null) continue;
      const gap=bot.distance-point.distance;
      const botLane=Math.max(-limit,Math.min(limit,bot.lane));
      benefit=Math.max(benefit,draftingBenefit(gap,lane-botLane));
      if (gap>1.9 && gap<closest) { closest=gap; wheel=botLane; }
    }
    return {benefit,lane:wheel};
  }

  finish(elapsed, effort) {
    this.player={name:this.playerName,elapsed,effort,player:true};
    this.finishedAt=this.started+elapsed;
    return this.standings();
  }

  standings() {
    if (!this.roster.length) return null;
    const pending=this.elapsed<SprintRacers.timeLimit;
    return [this.player,...this.roster.map(({name,elapsed,effort})=>({name,elapsed,effort,pending:elapsed===null && pending}))]
      .sort((a,b)=>(a.elapsed??Infinity)-(b.elapsed??Infinity));
  }

  riders(point, time, phase, lane) {
    if (!this.segment || this.finishedAt!==null && !this.pending && time-this.finishedAt>9) return [];
    if (this.started===null && (point.distance>this.segment.start || point.distance<this.segment.start-sprintNoticeDistance)) return [];
    const elapsed=time-(this.started??time);
    const remaining=this.segment.start-point.distance;
    const position=Math.min(2.5,Math.max(0,remaining*.45));
    return this.roster.map((bot,i)=>{
      const staged=this.started===null;
      const pedalTime=bot.elapsed==null ? elapsed : Math.min(elapsed,bot.elapsed);
      const distance=staged ? point.distance+position : bot.distance+Math.min(22,(elapsed-pedalTime)*Math.min(bot.speed,5));
      const botLane=staged ? lane+SprintRacers.stagingOffsets[i] : bot.lane;
      return {name:bot.name,number:bot.number,sprint:true,distance,lane:botLane,
        phase:(this.started===null ? phase : pedalTime*Math.PI*3)+i};
    });
  }
}

function sprintClock(seconds, decimals=1) {
  const scale=10**decimals, ticks=Math.round(Math.max(0,seconds)*scale);
  return Math.floor(ticks/(60*scale))+':'+String(Math.floor(ticks/scale)%60).padStart(2,'0')
    +'.'+String(ticks%scale).padStart(decimals,'0');
}

function sprintTarget(text) {
  if (!text.trim()) return null;
  const match=/^(?:(\d{1,2}):([0-5]?\d(?:\.\d)?)|(\d+(?:\.\d)?))$/.exec(text.trim());
  const seconds=match ? (match[3] ? Number(match[3]) : Number(match[1])*60+Number(match[2])) : NaN;
  return seconds>=5 && seconds<=1800 ? seconds : NaN;
}

class SprintTiming {
  constructor(saved, persist) {
    this.records=saved?.records ?? {};
    this.targets=saved?.targets ?? {};
    this.persist=persist;
    this.cancel();
  }

  cancel() {
    this.run=null;
    this.result=null;
  }

  best(segment,source) {
    if(source==='simulator')return null;
    const record=this.records[segment.id]?.[source];
    return Array.isArray(record) && record.length===sprintSplitCount+1
      && record.at(-1)>0 && record.every((time,i)=>Number.isFinite(time) && (!i || time>=record[i-1])) ? record : null;
  }

  reference(segment,source) {
    const target=this.targets[segment.id];
    if (Number.isFinite(target) && target>=5 && target<=1800) {
      return {label:'Target',splits:Array.from({length:sprintSplitCount+1},(_,i)=>i*target/sprintSplitCount)};
    }
    const splits=this.best(segment,source);
    return splits ? {label:'Personal best',splits} : null;
  }

  advance(from,to,time,tick,source,wattsPerKg=null) {
    if (to<from || tick<=0) return;
    if (to===from) {
      if (this.run && wattsPerKg!==null) {
        this.run.effortSum+=wattsPerKg*tick;
        this.run.effortTime+=tick;
      }
      return;
    }
    const at=distance=>time+tick*(distance-from)/(to-from);
    if (!this.run) {
      const segment=seminoleSprints.find(item=>from<=item.start && to>item.start);
      if (!segment) return;
      this.result=null;
      this.run={segment,source,started:at(segment.start),splits:[0],effortSum:0,effortTime:0,reference:this.reference(segment,source)};
    }
    const run=this.run, {segment,splits}=run;
    if (wattsPerKg!==null) {
      const sampleTime=Math.max(0,Math.min(time+tick,at(segment.finish))-Math.max(time,run.started));
      run.effortSum+=wattsPerKg*sampleTime;
      run.effortTime+=sampleTime;
    }
    while (splits.length<=sprintSplitCount) {
      const next=segment.start+segment.length*splits.length/sprintSplitCount;
      if (to<next) break;
      splits.push(Math.max(splits.at(-1),at(next)-run.started));
    }
    if (splits.length<=sprintSplitCount) return;
    const elapsed=splits.at(-1), previous=this.best(segment,source);
    const best=source!=='simulator' && (!previous || elapsed<previous.at(-1));
    let stored=false;
    if (best) {
      this.records[segment.id]={...this.records[segment.id],[source]:splits};
      stored=this.save();
    }
    this.result={segment,elapsed,best,stored,reference:run.reference,until:at(segment.finish)+9,
      averageEffort:run.effortTime ? run.effortSum/run.effortTime : null};
    this.run=null;
  }

  save() {
    return this.persist({records:this.records,targets:this.targets});
  }

  view(distance,time,source) {
    if (this.run) {
      const {segment,started,reference}=this.run;
      const elapsed=time-started, progress=Math.max(0,Math.min(1,(distance-segment.start)/segment.length));
      if (!reference) return {stage:'race',segment,elapsed,remaining:segment.finish-distance};
      const {splits}=reference, i=Math.min(sprintSplitCount-1,Math.floor(progress*sprintSplitCount));
      const atProgress=splits[i]+(splits[i+1]-splits[i])*(progress*sprintSplitCount-i);
      const split=splits.findIndex(value=>value>elapsed);
      const ghost=split<0 ? 1 : (split-1+(elapsed-splits[split-1])/(splits[split]-splits[split-1]))/sprintSplitCount;
      return {stage:'race',segment,elapsed,reference,ghostTime:atProgress,secondsGap:atProgress-elapsed,
        distanceGap:(progress-ghost)*segment.length,remaining:segment.finish-distance};
    }
    const upcoming=seminoleSprints.find(segment=>segment.start>=distance && segment.start-distance<=sprintNoticeDistance);
    if (upcoming) return {stage:'upcoming',segment:upcoming,remaining:upcoming.start-distance,reference:this.reference(upcoming,source)};
    if (this.result && time<=this.result.until) return {...this.result,stage:'finished'};
    return null;
  }
}

function createSprintGate(T,point,segment,finish) {
  const gate=new T.Group();
  gate.name=segment.name+(finish ? ' finish' : ' start');
  gate.position.set(point.x,point.y,point.z);
  gate.rotation.y=point.yaw;
  const width=point.width+3.6, height=6.65, bannerHeight=2.55;
  const accent=finish ? '#ffd071' : '#d6ff76';
  const frame=new T.MeshStandardMaterial({color:finish ? 0xc28941 : 0x89ab39,roughness:.75});
  function box(x,y,w,h,d) {
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),frame);
    mesh.position.set(x,y,0);
    gate.add(mesh);
  }
  for (const side of [-1,1]) {
    box(side*width/2,2.8,.52,6.2,.55);
    box(side*width/2,.29,1.16,.72,1.32);
  }
  box(0,height,width+.58,bannerHeight+.1,.48);
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#14211e';
  ctx.fillRect(0,0,1024,256);
  ctx.fillStyle=accent;
  for (let i=0;i<32;i++) ctx.fillRect(i*32,(i%2)*16,32,16);
  ctx.fillRect(0,247,1024,9);
  ctx.textAlign='center';
  ctx.font='bold 54px system-ui';
  ctx.fillText(segment.name.toUpperCase(),512,101,940);
  ctx.font='900 108px system-ui';
  ctx.fillStyle='#fff7e6';
  ctx.fillText(finish ? 'FINISH' : 'SPRINT START',512,217,960);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const face=new T.Mesh(new T.PlaneGeometry(width,bannerHeight),new T.MeshBasicMaterial({map,toneMapped:false}));
  face.position.set(0,height,.25);
  gate.add(face);
  const stripe=document.createElement('canvas');
  stripe.width=512;
  stripe.height=128;
  const paint=stripe.getContext('2d');
  paint.fillStyle=finish ? '#202321' : accent;
  paint.fillRect(0,0,512,128);
  if (finish) {
    paint.fillStyle='#fffdf1';
    for (let row=0;row<4;row++) for (let col=row%2;col<20;col+=2) {
      paint.fillRect(Math.floor(col*25.6),row*32,26,32);
    }
  } else {
    paint.fillStyle='#22321b';
    for (let col=1;col<16;col+=2) paint.fillRect(col*32,50,32,28);
  }
  const stripeMap=new T.CanvasTexture(stripe);
  stripeMap.colorSpace=T.SRGBColorSpace;
  stripeMap.anisotropy=4;
  const line=new T.Mesh(new T.PlaneGeometry(point.width*.99,finish ? 2.2 : 1.35),
    new T.MeshBasicMaterial({map:stripeMap,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}));
  line.name=finish ? 'Checkered finish line' : 'Sprint start line';
  line.rotation.x=-Math.PI/2+Math.atan(point.grade);
  line.position.y=.207;
  gate.add(line);
  return gate;
}

function createSprintWarning(T,point,segment,ground) {
  const sign=new T.Group();
  sign.name=segment.name+' warning';
  const edge=point.width/2+1.35;
  const x=point.x+Math.cos(point.yaw)*edge, z=point.z-Math.sin(point.yaw)*edge;
  sign.position.set(x,ground(x,z),z);
  sign.rotation.y=point.yaw;
  const post=new T.Mesh(new T.BoxGeometry(.14,3.5,.14),
    new T.MeshStandardMaterial({color:0x8c8c78,roughness:.87}));
  post.position.y=1.75;
  sign.add(post);
  const surface=document.createElement('canvas');
  surface.width=640;
  surface.height=256;
  const ctx=surface.getContext('2d');
  ctx.fillStyle='#d6ff76';
  ctx.fillRect(0,0,640,256);
  ctx.strokeStyle='#273b22';
  ctx.lineWidth=9;
  ctx.strokeRect(12,12,616,232);
  ctx.fillStyle='#192819';
  ctx.textAlign='center';
  ctx.font='900 70px system-ui';
  ctx.fillText('SPRINT AHEAD',320,94,585);
  ctx.font='bold 39px system-ui';
  ctx.fillText(segment.name.toUpperCase(),320,153,567);
  const miles=(segment.length/sprintMile).toFixed(2), kilometres=(segment.length/1000).toFixed(2);
  ctx.fillText(miles+' MI / '+kilometres+' KM',320,211);
  const map=new T.CanvasTexture(surface);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const face=new T.Mesh(new T.PlaneGeometry(3.45,1.38),new T.MeshBasicMaterial({map,side:T.FrontSide,toneMapped:false}));
  face.position.set(0,3.04,.08);
  sign.add(face);
  return sign;
}
