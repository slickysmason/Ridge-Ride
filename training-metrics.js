'use strict';

const trainingMetrics=(()=>{
  const durations=[1,5,15,30,60,120,300,600,1200,1800,3600,5400,7200];
  const powerZones=['Active Recovery','Endurance','Tempo','Threshold','VO₂ Max','Anaerobic Capacity','Neuromuscular Power'];
  const powerBounds=[55,75,90,105,120,150];
  const defaults={ctl:42,atl:7,hours:5,rides:3,ftpGoal:300,hr:[110,130,150,170]};
  const finite=Number.isFinite;
  const day=ms=>calendarDay(new Date(ms));
  const shifted=(key,days,months=0)=>{
    const date=new Date(key+'T12:00:00');
    if(months){
      const original=date.getDate();
      date.setDate(1);date.setMonth(date.getMonth()+months);
      date.setDate(Math.min(original,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()));
    }
    date.setDate(date.getDate()+days);
    return calendarDay(date);
  };
  const elapsedDays=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
  const max=(a,b)=>a===null ? b : Math.max(a,b);
  const unit=key=>key<60 ? key+' s' : key<3600 ? key/60+' min' : key/3600+' h';
  const zone=(value,bounds)=>{const index=bounds.findIndex(bound=>value<=bound);return index<0 ? bounds.length : index;};
  const isMeasured=ride=>ride.trainingSource!=='simulator' && ride.simulated!==true &&
    ['Trainer','FIT import','Intervals.icu','Activity archive'].includes(ride.source);
  const included=(ride,from,to)=>(!from || ride.day>=from) && (!to || ride.day<=to);
  function boundaries(range,end,first=null){
    if(range==='all')return [first,null];
    if(range==='6m' || range==='1y'){
      const months=range==='6m' ? 6 : 12;
      const from=shifted(end,1,-months);
      return [from,shifted(from,0,-months)];
    }
    const length=Number(range);
    return [shifted(end,1-length),shifted(end,1-2*length)];
  }
  function selectedFtp(ride,history){
    if(finite(ride.ftp) && ride.ftp>0)return ride.ftp;
    return history.filter(entry=>entry.date<=ride.day && (!entry.at || entry.at<=ride.startedAt) && !entry.undated && entry.watts>0)
      .sort((a,b)=>a.date.localeCompare(b.date) || (a.at??0)-(b.at??0)).at(-1)?.watts ?? null;
  }
  function calculate(samples,seconds,ftp,average=null){
    const power=new Array(7).fill(0), records=Object.fromEntries(durations.map(d=>[d,null]));
    if(!samples?.length || !finite(seconds) || seconds<=0)return null;
    const limit=Math.ceil(seconds), prefix=new Float64Array(Math.min(limit,172800)+1);
    if(limit>172800)return null;
    let index=-1,consecutive=0,npRun=0,ringIndex=0,rolling=0,fourth=0,windows=0,total=0,known=0,moving=0,speedSeconds=0,lastSegment=0;
    const ring=new Float64Array(30);
    for(let second=0;second<limit;second++){
      while(index+1<samples.length && Math.round(samples[index+1].t)<=second)index++;
      const sample=samples[index], age=sample ? second-Math.round(sample.t) : Infinity;
      if((sample?.segment ?? 0)!==lastSegment){
        consecutive=npRun=ringIndex=rolling=0;
        lastSegment=sample.segment;
      }
      const weight=Math.min(1,seconds-second);
      if(age<=5 && finite(sample?.speed)){speedSeconds+=weight;if(sample.speed>.5)moving+=weight;}
      const watts=age<=5 && finite(sample?.power) && sample.power>=0 ? sample.power : null;
      if(watts===null){
        npRun=ringIndex=rolling=0;
      }else{
        total+=watts*weight;known+=weight;
        if(ftp>0)power[zone(watts/ftp*100,powerBounds)]+=weight;
        if(weight===1){
          if(npRun===30)rolling-=ring[ringIndex];else npRun++;
          ring[ringIndex]=watts;rolling+=watts;ringIndex=(ringIndex+1)%30;
          if(npRun===30){fourth+=(rolling/30)**4;windows++;}
        }
      }
      // Records require a real reading in every second. Filling gaps would invent short peaks.
      const exact=age===0 && watts!==null && weight===1;
      prefix[second+1]=prefix[second]+(exact ? watts : 0);
      consecutive=exact ? consecutive+1 : 0;
      for(const duration of durations){
        if(duration>consecutive)break;
        const value=(prefix[second+1]-prefix[second+1-duration])/duration;
        if(value>0 && (records[duration]===null || value>records[duration].watts))records[duration]={watts:value,start:second+1-duration};
      }
    }
    const coverage=known/seconds, avg=finite(average) ? average : known ? total/known : null;
    const np=windows>0 && coverage>=.8 ? (fourth/windows)**.25 : null;
    const intensity=np===null || !(ftp>0) ? null : np/ftp;
    return {version:1,ftp,normalizedPower:np,intensityFactor:intensity,trainingLoad:intensity===null ? null : seconds*intensity**2/36,
      variability:np!==null && avg>0 ? np/avg : null,zones:ftp>0 && known>0 ? power : null,coverage,work:known ? total/1000 : null,
      moving:speedSeconds/seconds>=.8 ? moving : null,records};
  }
  function heartZones(samples,seconds,bounds){
    const zones=new Array(bounds.length+1).fill(0);
    for(let i=0;i<samples.length;i++){
      const sample=samples[i];
      if(!(sample.heart>0))continue;
      const end=Math.min(seconds,samples[i+1]?.t ?? seconds);
      zones[zone(sample.heart,bounds)]+=Math.max(0,Math.min(5,end-sample.t));
    }
    return zones;
  }
  function section(samples,from,to){
    const totals={}, spans={}, peaks={};
    const keys=['power','target','heart','cadence','speed','elevation'];
    for(let i=0;i<samples.length;i++){
      const sample=samples[i];
      if(sample.t>to)break;
      const duration=Math.max(0,Math.min(to,samples[i+1]?.t ?? to,sample.t+5)-Math.max(from,sample.t));
      if(!duration)continue;
      for(const key of keys){
        if(!finite(sample[key]))continue;
        totals[key]=(totals[key] ?? 0)+sample[key]*duration;
        spans[key]=(spans[key] ?? 0)+duration;
        peaks[key]=max(peaks[key] ?? null,sample[key]);
      }
    }
    return {average:Object.fromEntries(keys.map(key=>[key,spans[key] ? totals[key]/spans[key] : null])),peaks};
  }
  function bests(rides,relative=false){
    const result={};
    for(const ride of rides){
      if(!isMeasured(ride) || (relative && !(ride.weightKg>0)))continue;
      for(const duration of durations){
        const effort=ride.performance?.records?.[duration];
        if(!effort)continue;
        const value=relative ? effort.watts/ride.weightKg : effort.watts;
        if(!result[duration] || value>result[duration].value)result[duration]={...effort,value,id:ride.id,day:ride.day,title:ride.title};
      }
    }
    return result;
  }
  function totals(rides){
    const total={seconds:0,distance:0,ascent:0,load:null,kj:null,calories:null,count:rides.length,loadCount:0,days:0,zones:new Array(7).fill(0)};
    total.coverage={distance:0,ascent:0,work:0,calories:0};
    const days=new Set();
    for(const r of rides){
      days.add(r.day);
      if(finite(r.seconds))total.seconds+=r.seconds;
      for(const key of ['distance','ascent']){
        if(finite(r[key])){total[key]+=r[key];total.coverage[key]++;}
      }
      if(finite(r.performance?.trainingLoad)){total.load=(total.load ?? 0)+r.performance.trainingLoad;total.loadCount++;}
      if(finite(r.metrics?.work)){total.kj=(total.kj ?? 0)+r.metrics.work;total.coverage.work++;}
      if(finite(r.metrics?.calories)){total.calories=(total.calories ?? 0)+r.metrics.calories;total.coverage.calories++;}
      r.performance?.zones?.forEach((value,i)=>{total.zones[i]+=value;});
    }
    total.days=days.size;
    return total;
  }
  function sessionLoad(rides,feedback){
    let score=null,rated=0,withoutPowerLoad=0;
    for(const ride of rides){
      const load=feedback[ride.id]?.sessionRpeLoad;
      if(!finite(load))continue;
      score=(score ?? 0)+load;
      rated++;
      if(!finite(ride.performance?.trainingLoad))withoutPowerLoad++;
    }
    return {score,rated,withoutPowerLoad,count:rides.length};
  }
  function weekStart(key){
    const weekday=new Date(key+'T12:00:00').getDay();
    return shifted(key,-((weekday+6)%7));
  }
  function weeklyActivity(rides,from,through,feedback){
    const weeks=new Map();
    if(!from || from>through)return [];
    for(let key=weekStart(from);key<=through;key=shifted(key,7))weeks.set(key,{day:key,seconds:0,rides:0,days:0,rpe:null});
    const days=new Set();
    for(const ride of rides){
      if(!included(ride,from,through))continue;
      const row=weeks.get(weekStart(ride.day));
      if(!row)continue;
      row.seconds+=finite(ride.seconds) ? ride.seconds : 0;
      row.rides++;
      const reported=feedback[ride.id]?.sessionRpeLoad;
      if(finite(reported))row.rpe=(row.rpe ?? 0)+reported;
      if(!days.has(ride.day)){days.add(ride.day);row.days++;}
    }
    return [...weeks.values()];
  }
  function load(rides,through,ctl=42,atl=7){
    const daily=new Map();
    for(const r of rides){
      if(r.day>through || !isMeasured(r))continue;
      const row=daily.get(r.day) ?? {load:0,missing:0,known:0};
      if(finite(r.performance?.trainingLoad)){row.load+=r.performance.trainingLoad;row.known++;}
      else row.missing++;
      daily.set(r.day,row);
    }
    const first=[...daily.keys()].sort()[0];
    if(!first || ![...daily.values()].some(row=>row.known))return [];
    let fitness=0,fatigue=0;
    const out=[], days=Math.max(0,elapsedDays(first,through));
    const f=1-Math.exp(-1/ctl),a=1-Math.exp(-1/atl);
    for(let j=0;j<=days;j++){
      const key=shifted(first,j),row=daily.get(key), tss=row?.load ?? 0;
      const form=fitness-fatigue;
      fitness+=f*(tss-fitness);fatigue+=a*(tss-fatigue);
      out.push({day:key,fitness,fatigue,form,tss,missing:row?.missing ?? 0});
    }
    return out;
  }
  async function settings(){
    return {...defaults,...((await rideCalendarStore.get('coach','performance-settings'))?.value ?? {})};
  }
  const saveSettings=value=>rideCalendarStore.put('coach',{id:'performance-settings',value});
  async function activities(){
    const [rides,history]=await Promise.all([rideCalendarStore.list('rides'),coachingData.ftpHistory()]);
    for(const ride of rides){
      if(Object.hasOwn(ride,'performance'))continue;
      const detail=await rideCalendarStore.detail(ride.id);
      const ftp=selectedFtp(ride,history);
      ride.performance=calculate(detail?.samples,ride.seconds,ftp,ride.metrics?.avgPower);
      await rideCalendarStore.cachePerformance(ride.id,ride.seconds,ride.performance);
    }
    return rides.sort((a,b)=>b.startedAt-a.startedAt);
  }
  function prs(ride,history){
    const previous=bests(history.filter(other=>other.startedAt<ride.startedAt));
    return durations.filter(d=>{
      const current=ride.performance?.records?.[d];
      return isMeasured(ride) && current && current.watts>(previous[d]?.watts ?? 0);
    });
  }
  return {durations,powerZones,powerBounds,defaults,calculate,selectedFtp,heartZones,section,totals,sessionLoad,load,bests,prs,activities,
    settings,saveSettings,boundaries,day,shifted,included,isMeasured,unit,weekStart,weeklyActivity};
})();
