'use strict';

const powerBuckets=(()=>{
  const keys=['endurance','high','explosive'];
  const labels={endurance:'Endurance',high:'High Intensity',explosive:'Explosive'};
  const presets={
    recovery:{label:'Recovery',band:[.42,.58],rates:[.65,0,0]},
    endurance:{label:'Endurance',band:[.55,.75],rates:[.72,0,0]},
    tempo:{label:'Tempo',band:[.68,.84],rates:[.65,.06,0],effort:[.80,.86],duration:180},
    sweetspot:{label:'Sweet spot',band:[.58,.73],rates:[.55,.16,0],effort:[.88,.94],duration:180},
    threshold:{label:'Threshold',band:[.55,.70],rates:[.48,.23,0],effort:[.95,1.03],duration:150},
    vo2:{label:'VO₂ max',band:[.53,.69],rates:[.49,.22,0],effort:[1.08,1.19],duration:90},
    sprint:{label:'Sprint',band:[.52,.68],rates:[.55,0,.035],effort:[1.50,1.85],duration:8},
    mixed:{label:'Mixed intensity',band:[.55,.73],rates:[.51,.12,.023],effort:[.94,1.07],duration:100}
  };
  const round=value=>Math.round((value+1e-9)*10)/10;
  const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));
  function config(input){
    const preset=presets[input?.preset], minutes=Number(input?.minutes),ftp=Number(input?.ftp);
    if(!preset || !Number.isInteger(minutes) || minutes<10 || minutes>360 || !Number.isFinite(ftp) || ftp<50 || ftp>550)
      throw new Error('Choose a preset, 10–360 minutes and an FTP of 50–550 W.');
    const factor=input.easy===true ? .70 : 1;
    const targets=Object.fromEntries(keys.map((key,i)=>{
      const goal=Number(input.targets?.[key] ?? round(minutes*preset.rates[i]*factor));
      if(!Number.isFinite(goal) || goal<0 || goal>minutes*2)throw new Error('Enter a score from 0 to '+minutes*2+' for each bucket.');
      return [key,preset.rates[i]===0 ? 0 : round(goal)];
    }));
    const caps=input.records ?? {};
    const records=Object.fromEntries([5,15,60,120,300].filter(key=>Number.isFinite(caps[key]) && caps[key]>0).map(key=>[key,caps[key]]));
    return {preset:input.preset,minutes,ftp,targets,records,easy:input.easy===true};
  }
  function fromWorkout(blocks){
    const weighted={endurance:0,high:0,explosive:0};
    for(const block of blocks){
      const ratio=((block.start ?? 0)+(block.end ?? block.start ?? 0))/200;
      const key=ratio>=1.5 && block.duration<=30 ? 'explosive' : ratio>=.8 ? 'high' : 'endurance';
      weighted[key]+=block.duration;
    }
    if(weighted.explosive) return weighted.high>=180 ? 'mixed' : 'sprint';
    if(blocks.some(b=>(b.start ?? 0)>=108))return 'vo2';
    if(blocks.some(b=>(b.start ?? 0)>=95))return 'threshold';
    if(blocks.some(b=>(b.start ?? 0)>=88))return 'sweetspot';
    if(weighted.high)return 'tempo';
    return blocks.some(b=>(b.start ?? 0)>=60) ? 'endurance' : 'recovery';
  }
  class Session{
    constructor(input){
      this.config=config(input);
      this.preset=presets[this.config.preset];
      this.limit=this.config.minutes*60;
      this.warmup=Math.min(360,Math.round(this.limit*.13));
      this.cooldown=Math.min(300,Math.round(this.limit*.10));
      this.scores={endurance:0,high:0,explosive:0};
      this.zoneSeconds={endurance:0,high:0,explosive:0,easy:0};
      this.energy={endurance:0,high:0,explosive:0,easy:0};
      this.goalsHit=new Set();
      this.time=0;this.measured=0;this.guided=0;this.matched=0;this.effort=0;
      this.sprint=0;this.intense=0;this.recoveryUntil=0;this.actionUntil=0;this.ignoreUntil=0;this.hardSeconds=0;
      this.state='Warm-up';this.focus='endurance';this.power=null;
    }
    recommend(){
      const left=this.limit-this.time;
      const remaining=key=>this.config.targets[key]-this.scores[key];
      const wantsHard=this.config.targets.high>0 || this.config.targets.explosive>0;
      const focus=remaining('explosive')>.01 && (remaining('high')<=.01 || this.effort%3===2) ? 'explosive' : 'high';
      let state,range,duration=0;
      if(this.time>=this.limit){state='Finished';range=null;}
      else if(!Number.isFinite(this.power)){state='Waiting for power';range=null;}
      else if(this.time<this.warmup){state='Warm-up';range=[.42,.62];duration=this.warmup-this.time;}
      else if(left<=this.cooldown || keys.every(key=>remaining(key)<=.01)){state='Cooldown';range=[.38,.57];duration=left;}
      else if(this.time<this.recoveryUntil){state='Recover';range=[.40,.58];duration=this.recoveryUntil-this.time;}
      else if(this.time<this.actionUntil){state='Push';range=this.effortRange(this.focus);duration=this.actionUntil-this.time;}
      else if(wantsHard && !this.config.easy && this.time>=this.ignoreUntil && remaining(focus)>.01 &&
        this.effortRange(focus) && (focus==='explosive' ? this.zoneSeconds.explosive<45 : this.hardSeconds<this.limit*.25) &&
        left>this.cooldown+(focus==='explosive' ? 125 : 210)){
        state='Ready';range=this.preset.band;duration=focus==='explosive' ? 8 : this.preset.duration;
      }else{state='Endurance';range=this.preset.band;duration=Math.max(0,left-this.cooldown);}
      const watts=range?.map(value=>Math.round(value*this.config.ftp)) ?? null;
      const eta=keys.filter(key=>remaining(key)>0).reduce((longest,key)=>{
        const rate=this.preset.rates[keys.indexOf(key)];
        return Math.max(longest,rate ? remaining(key)/rate*60 : 0);
      },0);
      return {state,range:watts,target:watts ? Math.round((watts[0]+watts[1])/2) : null,focus,duration,
        next:state==='Ready' ? this.effortRange(focus).map(ratio=>Math.round(ratio*this.config.ftp)) : null,
        recovery:Math.max(0,this.recoveryUntil-this.time),eta:Math.ceil(eta),remaining:Math.max(0,left)};
    }
    effortRange(key){
      const ratios=key==='explosive' ? [1.5,1.85] : this.preset.effort;
      const record=this.config.records[key==='explosive' ? 5 : 120];
      const ceiling=record ? (key==='explosive' ? .85 : .93)*record/this.config.ftp : Infinity;
      if(!ratios || ceiling<ratios[0])return null;
      const high=Math.min(ratios[1],ceiling);
      return [ratios[0],high];
    }
    command(name){
      if(name==='extend' && this.limit<21600){this.limit=Math.min(21600,this.limit+300);return;}
      const current=this.recommend();
      if(name==='push' && current.state==='Ready'){
        this.focus=current.focus;
        this.actionUntil=this.time+current.duration;
      }
      if(name==='skip'){
        if(this.actionUntil>this.time)this.recoveryUntil=Math.max(this.recoveryUntil,this.time+75);
        this.actionUntil=0;
        this.ignoreUntil=this.time+180;
      }
    }
    step(watts){
      this.power=Number.isFinite(watts) && watts>=0 && watts<=3500 ? watts : null;
      if(this.time>=this.limit)return [];
      const guide=this.recommend(), previous=this.state;
      this.state=guide.state;
      if(this.power===null){this.sprint=0;this.intense=0;return previous===this.state ? [] : [this.state];}
      this.time++;this.measured++;
      const ratio=this.power/this.config.ftp;
      if(ratio>=.9)this.hardSeconds++;
      if(guide.range){
        this.guided++;
        if(this.power>=guide.range[0] && this.power<=guide.range[1])this.matched++;
      }
      this.sprint=ratio>=1.5 ? this.sprint+1 : 0;
      this.intense=ratio>=.8 ? this.intense+1 : 0;
      const key=ratio>=1.5 && this.sprint<=25 ? 'explosive' : ratio>=.8 ? 'high' : ratio>=.4 ? 'endurance' : 'easy';
      this.zoneSeconds[key]++;
      this.energy[key]+=this.power/1000;
      if(key==='endurance')this.scores[key]+=Math.min(1.05,ratio/.65)/60;
      if(key==='high' && this.intense>=20)this.scores[key]+=Math.min(1.25,ratio)**2/60;
      if(key==='explosive' && this.sprint>=3)this.scores[key]+=Math.min(2,ratio)**2/60;
      if(this.actionUntil===this.time){
        this.effort++;
        this.recoveryUntil=Math.max(this.recoveryUntil,this.time+(this.focus==='explosive' ? 120 : 90));
      }
      if(this.sprint>=8 || this.intense>=90 && ratio>=1.03 || this.intense>=200 && ratio>=.93){
        this.actionUntil=0;
        this.recoveryUntil=Math.max(this.recoveryUntil,this.time+(this.sprint>=8 ? 120 : 90));
      }
      const cues=previous===this.state ? [] : [this.state];
      for(const name of keys){
        if(this.config.targets[name]>0 && this.scores[name]+1e-9>=this.config.targets[name] && !this.goalsHit.has(name)){
          this.goalsHit.add(name);
          cues.push(labels[name]+' complete');
        }
      }
      if(this.time>=this.limit)cues.push('Finished');
      return cues;
    }
    result(){
      const guide=this.recommend();
      return {version:1,preset:this.config.preset,ftp:this.config.ftp,plannedSeconds:this.limit,seconds:this.measured,
        targets:{...this.config.targets},scores:Object.fromEntries(keys.map(key=>[key,round(this.scores[key])])),
        completion:Object.fromEntries(keys.map(key=>[key,this.config.targets[key] ?
          Math.min(100,Math.floor((this.scores[key]+1e-9)/this.config.targets[key]*100)) : null])),
        remaining:Object.fromEntries(keys.map(key=>[key,Math.max(0,Math.ceil((this.config.targets[key]-this.scores[key])*10-1e-8)/10)])),
        zoneSeconds:{...this.zoneSeconds},energy:Object.fromEntries(Object.entries(this.energy).map(([key,value])=>[key,round(value)])),
        compliance:this.guided ? this.matched/this.guided : null,finished:guide.state==='Finished'};
    }
  }
  return {keys,labels,presets,config,fromWorkout,Session};
})();
if(typeof module!=='undefined' && module.exports)module.exports=powerBuckets;
