'use strict';

const GRANITE_KOM_STORAGE='ridge-granite-kom-v1';

class GraniteClimbTimer {
  constructor(climb,store){
    this.climb=climb;
    this.store=store;
    this.records=store.read();
    this.reset();
  }
  reset(){this.run=null;this.result=null;this.resultFor=0;this.finishedPass=false;this.kind='simulator';}
  position(ride){
    const {edge,length}=this.climb;
    if(ride.turn){
      const {offset,path,enter,leave,edge:next}=ride.turn;
      const t=offset/path.length;
      if(ride.edge===edge && t<=.5)return length-enter+enter*t*2;
      if(ride.edge===edge)return length;
      if(next===edge && t>=.5)return leave*(t*2-1);
      return null;
    }
    return ride.edge===edge ? ride.offset : null;
  }
  observe(ride,dt,telemetry){
    const {climb}=this, position=this.position(ride);
    this.kind=telemetry.real ? 'trainer' : 'simulator';
    this.resultFor-=dt;
    if(this.resultFor<=0)this.result=null;
    if(position===null){
      this.run=null;this.finishedPass=false;
      return;
    }
    if(this.finishedPass)return;
    if(this.result)this.result=null;
    if(!this.run){
      if(telemetry.moved<=0)return;
      const eligible=position<Math.max(1.5,telemetry.moved+.35);
      this.run={eligible,kind:this.kind,t:0,from:eligible ? 0 : position,previous:eligible ? 0 : position,
        startHeight:eligible ? climb.base : telemetry.height(),pace:0,work:0,powerTime:0,beats:0,heartTime:0,splits:[],recent:[]};
    }
    const run=this.run;
    if(run.kind!==this.kind || position+1<run.previous)run.eligible=false;
    const delta=position-run.previous;
    const end=position>=climb.length-.01;
    // A guided ride can stop exactly on the finish line before this physics tick ends.
    const elapsed=end && run.pace>0 ? Math.min(dt,Math.max(0,delta)/run.pace) : dt;
    if(delta>0 && !end)run.pace=delta/dt;
    if(Number.isFinite(telemetry.power)){run.work+=telemetry.power*elapsed;run.powerTime+=elapsed;}
    if(Number.isFinite(telemetry.heart)){run.beats+=telemetry.heart*elapsed;run.heartTime+=elapsed;}
    if(run.eligible && delta>0)while(run.splits.length<climb.bends.length &&
      climb.bends[run.splits.length]<=position){
      run.splits.push(run.t+elapsed*(climb.bends[run.splits.length]-run.previous)/delta);
    }
    run.t+=elapsed;
    run.previous=position;
    if(!run.recent.length || run.t-run.recent.at(-1).t>=1){
      run.recent.push({t:run.t,d:position,h:telemetry.height()});
      while(run.recent.length>2 && run.t-run.recent[1].t>=60)run.recent.shift();
    }
    if(end){
      if(run.eligible && run.t>0)this.finish(run);
      this.run=null;
      this.finishedPass=true;
    }
  }
  finish(run){
    const record={seconds:run.t,power:run.powerTime ? run.work/run.powerTime : null,
      heart:run.heartTime ? run.beats/run.heartTime : null,
      vam:this.climb.gain*3600/run.t,splits:run.splits,at:Date.now()};
    const previous=this.records[run.kind];
    const best=!previous?.best || record.seconds<previous.best.seconds;
    this.records={...this.records,[run.kind]:{recent:record,best:best ? record : previous.best}};
    this.store.write(this.records);
    this.result={record,best,kind:run.kind};
    this.resultFor=12;
  }
  status(ride,pose){
    const {climb,run,result}=this, position=this.position(ride);
    if((position===null || this.finishedPass) && !result)return null;
    const d=position ?? climb.length;
    const completed=climb.bends.filter(bend=>bend<=d).length, current=Math.min(climb.bends.length,completed+1);
    const recent=run?.recent[0],dt=run && recent ? run.t-recent.t : 0;
    const speed=dt>=10 ? (d-recent.d)/dt : run?.t>=15 ? (d-run.from)/run.t : 0;
    const best=this.records[run?.kind ?? result?.kind ?? this.kind]?.best;
    const comparable=run?.eligible && completed>0 && run.splits.length>=completed && Number.isFinite(best?.splits?.[completed-1]);
    return {d,current,remaining:climb.bends.length-completed,grade:pose.grade,
      mean:result ? climb.gain/climb.length : run && d-run.from>=5 ? (pose.elevation-run.startHeight)/(d-run.from) : null,
      left:Math.max(0,climb.length-d),height:result ? climb.summit : pose.elevation,up:result ? 0 : Math.max(0,climb.summit-pose.elevation),
      vam:dt>=10 ? 3600*(pose.elevation-recent.h)/dt : null,eta:speed>.25 ? (climb.length-d)/speed : null,
      elapsed:run?.t ?? result?.record.seconds ?? 0,power:run?.powerTime ? run.work/run.powerTime : result?.record.power,
      delta:comparable ? run.splits[completed-1]-best.splits[completed-1] : null,best,result,
      eligible:run?.eligible ?? true,kind:run?.kind ?? result?.kind ?? this.kind};
  }
}

const graniteClimbingUI=(()=>{
  const el=id=>document.getElementById('summit-'+id);
  const records={
    read(){try{const raw=JSON.parse(localStorage.getItem(GRANITE_KOM_STORAGE));return raw && typeof raw==='object' ? raw : {};}catch{return {};}},
    write(value){try{localStorage.setItem(GRANITE_KOM_STORAGE,JSON.stringify(value));}catch{}}
  };
  let disabled=false;
  try{disabled=localStorage.getItem('ridge-summit-hud')==='off';}catch{}
  el('hud-toggle').checked=!disabled;
  el('hud-toggle').addEventListener('change',()=>{
    disabled=!el('hud-toggle').checked;
    try{localStorage.setItem('ridge-summit-hud',disabled ? 'off' : 'on');}catch{}
    if(disabled)el('hud').hidden=true;
  });
  el('minimize').addEventListener('click',()=>{
    const show=el('details').hidden;
    el('details').hidden=!show;
    el('minimize').textContent=show ? 'Minimize' : 'Expand';
    el('minimize').setAttribute('aria-expanded',String(show));
  });
  const clock=seconds=>{
    if(!Number.isFinite(seconds))return '—';
    const t=Math.max(0,Math.round(seconds)),m=Math.floor(t/60),s=String(t%60).padStart(2,'0');
    return m>=60 ? Math.floor(m/60)+':'+String(m%60).padStart(2,'0')+':'+s : m+':'+s;
  };
  const numeric=(value,unit,decimals=0)=>Number.isFinite(value) ? value.toFixed(decimals)+' '+unit : '—';
  let lastPlot=null;
  function profile(climb,status){
    const canvas=el('profile'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    const pixel=Math.min(2,devicePixelRatio || 1),start=Math.floor(status.d/35)*35;
    const key=w+','+h+','+start;
    if(lastPlot===key)return;
    lastPlot=key;canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);
    const ctx=canvas.getContext('2d'),end=Math.min(climb.length,start+1450);
    const rows=climb.profile.filter(p=>p.distance>=start-35 && p.distance<=end+35);
    if(rows.length<2)return;
    const low=rows[0].height,high=Math.max(low+15,rows.at(-1).height);
    ctx.scale(pixel,pixel);ctx.clearRect(0,0,w,h);
    const x=p=>7+(p.distance-start)/Math.max(35,end-start)*(w-14);
    const y=p=>h-4-(p.height-low)/(high-low)*(h-10);
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i],grade=b.grade*100;
      ctx.fillStyle=grade>=10 ? '#f06761' : grade>=8 ? '#ffa165' : grade>=6 ? '#f9d367' : grade>=3 ? '#a1d476' : '#74c6b1';
      ctx.beginPath();ctx.moveTo(x(a),h);ctx.lineTo(x(a),y(a));ctx.lineTo(x(b),y(b));ctx.lineTo(x(b),h);ctx.fill();
    }
    ctx.fillStyle='#fff';ctx.fillRect(6,0,2,h);
  }
  function paint(timer,ride,pose,units,real){
    const status=timer?.status(ride,pose);
    el('hud').hidden=disabled || !status;
    if(!status || disabled)return;
    const distance=metres=>numeric(metres/(units.distance==='mi' ? 1609.344 : 1000),units.distance,2);
    const height=metres=>numeric(metres*units.heightFactor,units.height);
    el('headline').textContent=status.result ? (status.result.best ? 'Granite Ascent · New best' : 'Granite Ascent · Complete') : 'Granite Ascent';
    el('switchbacks').textContent=(status.remaining ? 'Turn '+status.current+'/21 · '+status.remaining+' left' : 'All 21 switchbacks cleared');
    const values={grade:numeric(status.grade*100,'%',1),average:numeric(status.mean===null ? null : status.mean*100,'%',1),
      left:distance(status.left),up:height(status.up),height:height(status.height),vam:numeric(status.vam,'m/h'),
      elapsed:clock(status.elapsed),power:numeric(status.power,'W'),eta:clock(status.eta)};
    for(const [id,value] of Object.entries(values))el(id).textContent=value;
    el('comparison').textContent=!status.eligible ? 'Joined mid-climb · Timing only' : status.result ?
      (status.result.kind==='trainer' ? 'Trainer' : 'Simulator')+' · '+clock(status.result.record.seconds) :
      status.delta!==null ? (status.delta>0 ? '+' : status.delta<0 ? '−' : '')+clock(Math.abs(status.delta))+' vs best at last switchback' :
      (status.best ? 'Best '+clock(status.best.seconds) : 'No saved time yet')+' · '+((status.elapsed ? status.kind==='trainer' : real) ? 'Trainer' : 'Simulator');
    profile(timer.climb,status);
  }
  function paintRecords(){
    const set=records.read()[el('record-source').value];
    const output=el('record-data'),nodes=[];
    for(const [name,record] of [['Best',set?.best],['Most recent',set?.recent]]){
      const line=document.createElement('p');
      line.textContent=record ? name+' '+clock(record.seconds)+' · '+numeric(record.power,'W')+' · '+numeric(record.heart,'bpm')+' · '+numeric(record.vam,'m/h') : name+' —';
      nodes.push(line);
      if(record?.splits?.length){
        const detail=document.createElement('details'),title=document.createElement('summary'),list=document.createElement('ol');
        title.textContent=name+' switchback splits';
        for(const [index,split] of record.splits.entries()){
          const item=document.createElement('li');
          item.textContent=clock(split)+' · '+clock(split-(record.splits[index-1] ?? 0));
          list.append(item);
        }
        detail.append(title,list);nodes.push(detail);
      }
    }
    output.replaceChildren(...nodes);
  }
  el('record-source').addEventListener('change',paintRecords);
  return {timer:climb=>new GraniteClimbTimer(climb,records),paint,paintRecords};
})();
