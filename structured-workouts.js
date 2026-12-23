'use strict';

const workoutLabels={warmup:'Warm-up',steady:'Steady',ramp:'Ramp',recovery:'Recovery',cooldown:'Cooldown',free:'Free ride'};
const workoutDifficulties={easy:'Easy',moderate:'Moderate',hard:'Hard','very-hard':'Very hard',free:'Free ride'};
const coachWorkoutFolder='Coach workouts';

function validateWorkout(value) {
  const title=String(value?.title ?? '').trim();
  if (!title || title.length>100 || !Array.isArray(value?.steps) || !value.steps.length || value.steps.length>120) throw new Error('Enter a name and 1–120 workout blocks.');
  const number=(value,low,high,label)=>{
    if (!Number.isFinite(value) || value<low || value>high) throw new Error(label+' must be between '+low+' and '+high+'.');
    return value;
  };
  const steps=value.steps.map((step,index)=>{
    const label='Block '+(index+1);
    if (!Object.hasOwn(workoutLabels,step.kind) && step.kind!=='repeat') throw new Error(label+' has an unsupported type.');
    const duration=Math.round(number(step.duration,1,7200,label+' seconds'));
    const cadence=step.cadence==null ? null : Math.round(number(step.cadence,20,160,label+' cadence'));
    if (step.kind==='free') return {kind:'free',duration,start:null,end:null,cadence};
    const start=number(step.start,10,250,label+' FTP percent');
    if (step.kind==='repeat') return {kind:'repeat',duration,start,end:start,cadence,
      repeat:Math.round(number(step.repeat,1,40,'Repeat count')),
      rest:Math.round(number(step.rest,1,7200,'Recovery seconds')),
      restPower:number(step.restPower,10,250,'Recovery FTP percent')};
    const end=['warmup','cooldown','ramp'].includes(step.kind) ? number(step.end,10,250,label+' end FTP percent') : start;
    return {kind:step.kind,duration,start,end,cadence};
  });
  const workout={id:value.id || (crypto.randomUUID?.() ?? 'workout-'+Date.now()+'-'+Math.random()),kind:'workout',
    title,notes:String(value.notes ?? '').trim().slice(0,3000),steps,
    folder:typeof value.folder==='string' ? value.folder.trim().slice(0,48) : '',
    difficulty:Object.hasOwn(workoutDifficulties,value.difficulty) && value.difficulty!=='free' ? value.difficulty : '',
    source:['coach','zwo','library','import'].includes(value.source) ? value.source : '',
    createdAt:Number.isFinite(value.createdAt) ? value.createdAt : null};
  const flattened=expandWorkout(workout);
  if (flattened.length>600 || flattened.at(-1).finish>5*3600) throw new Error('Limit workouts to five hours and 600 expanded intervals.');
  return workout;
}

function workoutDifficulty(blocks) {
  let seconds=0,weightedPower=0,highEffort=0;
  for(const block of blocks){
    if(block.start==null)continue;
    seconds+=block.duration;
    // Exact time-average of the fourth power for a linear ramp.
    const a=block.start,b=block.end;
    weightedPower+=block.duration*(a**4+a**3*b+a*a*b*b+a*b**3+b**4)/5;
    if((a+b)/2>=105)highEffort+=block.duration;
  }
  if(!seconds)return 'free';
  const effort=(weightedPower/seconds)**.25;
  if(effort>=98 || highEffort>=600)return 'very-hard';
  if(effort>=83 || highEffort>=120)return 'hard';
  return effort>=68 ? 'moderate' : 'easy';
}
function expandWorkout(workout) {
  const blocks=[];
  let at=0;
  const add=(block,kind=block.kind)=>{
    blocks.push({...block,kind,at,finish:at+block.duration});
    at+=block.duration;
  };
  workout.steps.forEach((block,step)=>{
    if (block.kind!=='repeat') {add({...block,step});return;}
    for (let index=0;index<block.repeat;index++) {
      add({...block,step,rep:index+1},'steady');
      add({duration:block.rest,start:block.restPower,end:block.restPower,cadence:null,step,rep:index+1},'recovery');
    }
  });
  return blocks;
}

class StructuredRide {
  constructor(plan,ftp) {
    this.plan=plan;
    this.ftp=ftp;
    this.blocks=expandWorkout(plan);
    this.total=this.blocks.at(-1).finish;
    this.elapsed=0;
    this.index=0;
    this.intensity=100;
    this.enabled=true;
    this.cadenceReady=false;
    this.freshSeconds=0;
    this.error='';
    this.notified=false;
    this.scored=0;
    this.onTarget=0;
  }
  get current(){return this.blocks[this.index];}
  get next(){return this.blocks[this.index+1];}
  get remaining(){return Math.max(0,this.current.finish-this.elapsed);}
  get done(){return this.elapsed>=this.total;}
  target(block=this.current) {
    if (block.start===null) return null;
    const progress=block===this.current ? Math.min(1,(this.elapsed-block.at)/block.duration) : 0;
    return Math.round(this.ftp*(block.start+(block.end-block.start)*progress)*this.intensity/10000);
  }
  suspend() { this.freshSeconds=0; this.cadenceReady=false; }
  // Jump to the next (or back to the start of the current / previous) interval.
  skip(direction=1) {
    if (direction>0) {
      if (!this.next) { this.elapsed=this.total; return ''; }
      this.index++;
    } else if (this.elapsed-this.current.at<5 && this.index>0) this.index--;
    this.elapsed=this.current.at;
    this.notified=false;
    return workoutLabels[this.current.kind];
  }
  advance(seconds,cadence,watts) {
    if (seconds<=0 || this.done) return '';
    if (cadence===null || cadence<=30) this.suspend();
    else if (!this.cadenceReady) {
      this.freshSeconds=cadence>=45 ? this.freshSeconds+seconds : 0;
      if (this.freshSeconds>=2) this.cadenceReady=true;
    }
    const target=this.target();
    if (target!==null && Number.isFinite(watts)) {
      this.scored+=seconds;
      if (Math.abs(watts-target)<=Math.max(8,target*.1)) this.onTarget+=seconds;
    }
    this.elapsed=Math.min(this.total,this.elapsed+seconds);
    if (this.elapsed>=this.current.finish && this.next) {
      this.index++;
      this.notified=false;
      return workoutLabels[this.current.kind];
    }
    if (!this.notified && this.remaining<=5 && this.next) {
      this.notified=true;
      return 'Next: '+workoutLabels[this.next.kind];
    }
    return '';
  }
}

function importZwo(text) {
  if (text.length>500000 || /<!DOCTYPE/i.test(text)) throw new Error('Choose a valid ZWO workout.');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  const top=doc.documentElement, workout=top.querySelector('workout');
  if (top.localName!=='workout_file' || !workout || doc.querySelector('parsererror')) throw new Error('This is not a valid ZWO workout.');
  if ((top.querySelector('sportType')?.textContent || 'bike').trim().toLowerCase()!=='bike') throw new Error('Choose a cycling workout.');
  const steps=[...workout.children].map(node=>{
    const read=(key,factor=1)=>node.hasAttribute(key) ? Number((Number(node.getAttribute(key))*factor).toFixed(8)) : null;
    const common={duration:read('Duration'),cadence:read('Cadence')};
    switch(node.localName){
      case 'Warmup': case 'Cooldown': case 'Ramp':
        return {...common,kind:node.localName.toLowerCase(),start:read('PowerLow',100),end:read('PowerHigh',100)};
      case 'SteadyState': {
        const low=read('PowerLow',100),high=read('PowerHigh',100);
        const midpoint=Number.isFinite(low) && Number.isFinite(high) ? (low+high)/2 : null;
        return {...common,kind:'steady',start:read('Power',100) ?? midpoint};
      }
      case 'FreeRide': return {...common,kind:'free'};
      case 'IntervalsT': return {...common,kind:'repeat',duration:read('OnDuration'),repeat:read('Repeat'),
        start:read('OnPower',100),rest:read('OffDuration'),restPower:read('OffPower',100)};
      default: throw new Error('Unsupported ZWO block: '+node.localName);
    }
  });
  return validateWorkout({title:top.querySelector('name')?.textContent,notes:top.querySelector('description')?.textContent,steps});
}

function exportZwo(plan) {
  const doc=document.implementation.createDocument(null,'workout_file'), root=doc.documentElement;
  const child=(parent,name,text)=>{
    const element=doc.createElement(name);
    if (text!==undefined) element.textContent=text;
    parent.append(element);
    return element;
  };
  child(root,'name',plan.title);
  child(root,'description',plan.notes);
  child(root,'sportType','bike');
  const workout=child(root,'workout');
  for (const step of plan.steps) {
    const item=child(workout,{warmup:'Warmup',cooldown:'Cooldown',ramp:'Ramp',free:'FreeRide',repeat:'IntervalsT'}[step.kind] ?? 'SteadyState');
    const attrs=step.kind==='repeat' ? {Repeat:step.repeat,OnDuration:step.duration,OffDuration:step.rest,OnPower:step.start/100,OffPower:step.restPower/100}
      : ['ramp','warmup','cooldown'].includes(step.kind) ? {Duration:step.duration,PowerLow:step.start/100,PowerHigh:step.end/100}
      : step.kind==='free' ? {Duration:step.duration} : {Duration:step.duration,Power:step.start/100};
    if (step.cadence) attrs.Cadence=step.cadence;
    for (const [key,value] of Object.entries(attrs)) item.setAttribute(key,String(value));
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc);
}

function workoutProfile(container,blocks,elapsed=0) {
  const total=blocks.at(-1).finish, fragment=document.createDocumentFragment();
  const palette=['#6fc8dc','#a6d48a','#edc477','#e28b6e','#e66584','#b9a4ef'];
  for (const block of blocks) {
    const bar=document.createElement('i'), power=block.start===null ? 0 : (block.start+block.end)/2;
    bar.style.flexGrow=String(block.duration);
    bar.style.height=Math.max(14,Math.min(100,power*.52))+'%';
    bar.style.background=block.kind==='free' ? '#5b7770' : palette[power<=55?0:power<=75?1:power<=90?2:power<=105?3:power<=120?4:5];
    bar.title=workoutLabels[block.kind]+' · '+block.duration+' s'+(power ? ' · '+block.start+(block.start!==block.end ? '–'+block.end : '')+'% FTP' : '');
    fragment.append(bar);
  }
  const marker=document.createElement('span');
  marker.style.left=Math.min(100,elapsed/total*100)+'%';
  fragment.append(marker);
  container.replaceChildren(fragment);
  return marker;
}


// Training load for any workout: normalized power from a 30-second rolling average, intensity
// factor and TSS, all as % of FTP so they hold for every rider. Free-ride segments count as 60%
// unless the workout says otherwise. Library workouts carry these precomputed; the same maths runs
// for workouts you build or import.
function workoutMetrics(plan) {
  if (Number.isFinite(plan.tss) && Number.isFinite(plan.intensityFactor))
    return {seconds:plan.seconds ?? expandWorkout(plan).at(-1).finish,np:plan.normalizedPowerPercent,if:plan.intensityFactor,tss:plan.tss};
  const blocks=expandWorkout(plan), power=[];
  for (const block of blocks) for (let i=0;i<block.duration;i++)
    power.push(block.start===null ? 60 : block.start+(block.end-block.start)*(i+.5)/block.duration);
  let rolling=0,sum=0,count=0;
  for (let i=0;i<power.length;i++) {
    rolling+=power[i]-(i>=30 ? power[i-30] : 0);
    if (i>=29) { sum+=(rolling/30)**4; count++; }
  }
  const np=count ? (sum/count)**.25 : power.reduce((a,b)=>a+b,0)/Math.max(1,power.length);
  const intensity=np/100;
  return {seconds:power.length,np:Math.round(np*10)/10,if:Math.round(intensity*1000)/1000,
    tss:Math.round(power.length/3600*intensity*intensity*1000)/10};
}
// 1 (easy) to 5 (very hard), from intensity, time above threshold and load.
function workoutRating(plan) {
  if (Number.isInteger(plan.difficulty) && plan.difficulty>=1 && plan.difficulty<=5) return plan.difficulty;
  const m=workoutMetrics(plan);
  let high=0;
  for (const block of expandWorkout(plan)) if (block.start!==null && (block.start+block.end)/2>105) high+=block.duration;
  let score=m.if<.62 ? 1 : m.if<.72 ? 2 : m.if<.8 ? 3 : m.if<.88 ? 4 : 5;
  if (high>=480) score++;
  if (m.tss>=110) score++;
  return Math.max(1,Math.min(5,score));
}

// ERG (watts) and MRC (% FTP) course files: [COURSE DATA] holds "minutes value" points; the power
// changes in straight lines between them, and two points at the same minute make a step.
function importErgMrc(text,ftp) {
  if (text.length>500000) throw new Error('Choose a workout file under 500 KB.');
  const header=/\[COURSE HEADER\]([\s\S]*?)\[END COURSE HEADER\]/i.exec(text)?.[1] ?? '';
  const data=/\[COURSE DATA\]([\s\S]*?)\[END COURSE DATA\]/i.exec(text)?.[1];
  if (!data) throw new Error('This is not a valid ERG or MRC workout (no [COURSE DATA]).');
  const field=name=>new RegExp('^\\s*'+name+'\\s*=\\s*(.+)$','im').exec(header)?.[1]?.trim();
  const percent=/MINUTES\s+PERCENT/i.test(header);
  if (!percent && !/MINUTES\s+WATTS/i.test(header)) throw new Error('The file must use MINUTES PERCENT (MRC) or MINUTES WATTS (ERG).');
  const fileFtp=Number(field('FTP'));
  const base=Number.isFinite(fileFtp) && fileFtp>0 ? fileFtp : ftp;
  if (!percent && !(base>0)) throw new Error('Set your FTP first so ERG watts can be converted.');
  const points=data.split(/\r?\n/).map(line=>line.trim()).filter(line=>line && !line.startsWith(';'))
    .map(line=>line.split(/[\s,]+/).map(Number)).filter(([m,v])=>Number.isFinite(m) && Number.isFinite(v))
    .map(([m,v])=>[m*60,percent ? v : v/base*100]);
  if (points.length<2) throw new Error('The workout needs at least two data points.');
  const steps=[];
  for (let i=0;i<points.length-1;i++) {
    const [t0,a]=points[i],[t1,b]=points[i+1];
    if (t1<t0) throw new Error('Workout times must not go backwards.');
    const duration=Math.round(t1-t0);
    if (duration<1) continue;
    const round=value=>Math.round(Math.max(10,Math.min(250,value))*10)/10;
    const last=steps.at(-1);
    if (Math.abs(a-b)<.05 && last?.kind==='steady' && Math.abs(last.start-round(a))<.05) last.duration+=duration;
    else steps.push(Math.abs(a-b)<.05 ? {kind:'steady',duration,start:round(a),end:round(a),cadence:null}
      : {kind:'ramp',duration,start:round(a),end:round(b),cadence:null});
  }
  if (!steps.length) throw new Error('The workout has no timed intervals.');
  return validateWorkout({title:field('DESCRIPTION') || field('FILE NAME')?.replace(/\.(erg|mrc)$/i,'') || 'Imported workout',
    notes:percent ? 'Imported MRC workout.' : 'Imported ERG workout (watts converted at '+Math.round(base)+' W FTP).',steps});
}
// Ridge Ride's own format: {format:'ridge-ride-workout',version:1,workouts:[...]} or a single workout.
function importNativeJson(text) {
  if (text.length>2000000) throw new Error('Choose a workout file under 2 MB.');
  let value;
  try { value=JSON.parse(text); } catch { throw new Error('This is not valid JSON.'); }
  const list=Array.isArray(value) ? value : Array.isArray(value?.workouts) ? value.workouts : value?.workout ? [value.workout] : [value];
  if (!list.length || list.length>200) throw new Error('A Ridge Ride workout file holds 1–200 workouts.');
  return list.map(item=>validateWorkout({title:item.title,notes:item.notes ?? [item.description,item.purpose].filter(Boolean).join(' '),steps:item.steps}));
}
function exportNativeJson(plans) {
  return JSON.stringify({format:'ridge-ride-workout',version:1,workouts:plans.map(plan=>({title:plan.title,notes:plan.notes,
    category:plan.category ?? null,steps:plan.steps}))},null,1);
}

// ---------------- Fitness tests ----------------
// A test is a workout with a `test` description. The ramp is built in watts for the rider at start
// (Zwift-style: 100 W, +20 W a minute) and runs until they can't hold it. The others measure the
// average power of chosen intervals. Results turn into an FTP the ride saves automatically.
const workoutTestKinds={ramp:'Ramp test',average:'FTP test',cp:'Critical power test',profile:'Power profile'};
function testPlanFor(plan,ftp){
  const test=plan?.test;
  if(!test)return plan;
  if(test.kind!=='ramp')return {...plan,test};
  ftp=Math.max(80,ftp||200);
  const pct=watts=>Math.round(watts/ftp*1000)/10;
  const start=test.startWatts ?? 100, step=test.stepWatts ?? 20, seconds=test.stepSeconds ?? 60;
  const steps=[{kind:'warmup',duration:300,start:Math.min(pct(start*.55),60),end:Math.min(pct(start*.9),85),cadence:null}];
  // Enough steps to go well past anyone's limit (capped by the 250% FTP target ceiling).
  for(let watts=start;pct(watts)<=250 && steps.length<60;watts+=step)
    steps.push({kind:'steady',duration:seconds,start:pct(watts),end:pct(watts),cadence:null});
  steps.push({kind:'cooldown',duration:300,start:50,end:40,cadence:null});
  const built=validateWorkout({...plan,steps});
  return {...built,test:{...test,ftp}};
}
// Average watts over [from,to) from a 1-sample-per-second trace of [elapsed,watts].
function traceAverage(trace,from,to){
  let sum=0,count=0;
  for(const [t,w] of trace)if(t>=from && t<to){sum+=w;count++;}
  return {watts:count ? sum/count : null,coverage:count/Math.max(1,to-from)};
}
function bestRolling(trace,seconds,from=0,to=Infinity){
  const points=trace.filter(([t])=>t>=from && t<to);
  let best=null,sum=0,head=0;
  for(let i=0;i<points.length;i++){
    sum+=points[i][1];
    while(points[i][0]-points[head][0]>=seconds){sum-=points[head][1];head++;}
    if(points[i][0]-points[head][0]>=seconds-2){const avg=sum/(i-head+1);if(best===null || avg>best)best=avg;}
  }
  return best;
}
// Result of a test so far. `final` once the measured part is over.
function workoutTestResult(plan,blocks,trace,elapsed){
  const test=plan.test, span=index=>{const list=blocks.filter(b=>b.step===index);return list.length ? [list[0].at,list.at(-1).finish] : null;};
  if(test.kind==='ramp'){
    const first=blocks.find(b=>b.step===1), last=blocks.findLast(b=>b.step===plan.steps.length-2);
    const best=bestRolling(trace,60,first.at,Math.min(elapsed,last.finish));
    const reached=blocks.findLast(b=>b.step>=1 && b.step<=plan.steps.length-2 && b.at<=elapsed);
    return {kind:test.kind,best1min:best===null ? null : Math.round(best),ftp:best===null ? null : Math.round(best*test.factor),
      lastStepWatts:reached ? Math.round(reached.start*test.ftp/100) : null,minutes:Math.max(0,Math.floor((Math.min(elapsed,last.finish)-first.at)/60))};
  }
  const efforts=test.segments.map(index=>{
    const [from,to]=span(index), done=elapsed>=to, average=traceAverage(trace,from,Math.min(to,elapsed));
    return {seconds:to-from,watts:average.watts===null ? null : Math.round(average.watts),complete:done && traceAverage(trace,from,to).coverage>=.85};
  });
  const complete=efforts.every(e=>e.complete);
  let ftp=null;
  if(complete && test.kind==='average')ftp=Math.round(efforts.reduce((s,e)=>s+e.watts,0)/efforts.length*test.factor);
  if(complete && test.kind==='cp'){
    const [a,b]=efforts, cp=(b.watts*b.seconds-a.watts*a.seconds)/(b.seconds-a.seconds);
    ftp=Number.isFinite(cp) && cp>0 ? Math.round(cp) : null;
  }
  return {kind:test.kind,efforts,complete,ftp};
}
