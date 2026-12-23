'use strict';

const isTrainingRide=ride=>Boolean(ride && ride.source!=='Simulator' && ride.trainingSource!=='simulator' && ride.simulated!==true);
const hasRideSamples=samples=>Array.isArray(samples) && samples.some(row=>['power','speed','elevation','distance','cadence','heart','lat'].some(key=>Number.isFinite(row[key])));
function matchesRideFile(ride,record){
  const file=record.summary;
  if(Math.abs((ride.fitStartedAt ?? ride.startedAt)-file.startedAt)>120000)return false;
  if(Number.isFinite(ride.distance) && Number.isFinite(file.distance) &&
    Math.abs(ride.distance-file.distance)>Math.max(250,ride.distance*.12))return false;
  return Math.abs(ride.seconds-file.seconds)<=Math.max(120,ride.seconds*.12);
}
const mergeAvailable=(base,additional)=>({
  ...base,...Object.fromEntries(Object.entries(additional ?? {}).filter(([,value])=>value!==null && value!==undefined))
});

const rideCalendarStore=(()=>{
  let opening;
  function open() {
    if (!opening) opening=new Promise((resolve,reject)=>{
      const request=indexedDB.open('ridge-ride-calendar',5);
      request.onupgradeneeded=()=>{
        for (const name of ['rides','details','plans','workouts','coach','bucketSessions','accountSync','rideCheckpoints']) {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name,{keyPath:'id'});
        }
      };
      request.onsuccess=()=>{
        request.result.onversionchange=()=>{request.result.close();opening=null;};
        resolve(request.result);
      };
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('Close other Ridge Ride tabs and reload.'));
    }).catch(error=>{opening=null;throw error;});
    return opening;
  }
  async function transaction(stores,mode,run) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(stores,mode), request=run(tx);
      tx.oncomplete=()=>{
        resolve(request?.result);
        if(mode==='readwrite' && !(stores.length===1 && stores[0]==='rideCheckpoints') && !stores.includes('accountSync'))window.dispatchEvent(new Event('ridge-data-saved'));
      };
      tx.onabort=tx.onerror=()=>reject(tx.error ?? request?.error ?? new Error('Calendar storage failed.'));
    });
  }
  return {
    list:async store=>{
      const rows=await transaction([store],'readonly',tx=>tx.objectStore(store).getAll());
      return store==='rides' ? rows.filter(isTrainingRide) : rows;
    },
    excludedSimulatorCount:async()=>(
      await transaction(['rides'],'readonly',tx=>tx.objectStore('rides').getAll())
    ).filter(ride=>!isTrainingRide(ride)).length,
    keys:store=>transaction([store],'readonly',tx=>tx.objectStore(store).getAllKeys()),
    applyAccountRecord:(store,id,before,value,serialize)=>transaction([store,'accountSync'],'readwrite',tx=>{
      const rows=tx.objectStore(store),request=rows.get(id),result={result:false};
      request.onsuccess=()=>{
        if(serialize(request.result)!==before)return;
        if(value===null)rows.delete(id);
        else rows.put(value);
        result.result=true;
      };
      return result;
    }),
    get:(store,id)=>transaction([store],'readonly',tx=>tx.objectStore(store).get(id)),
    put:(store,value)=>transaction([store],'readwrite',tx=>tx.objectStore(store).put(value)),
    updateCoachValue:(id,update)=>transaction(['coach'],'readwrite',tx=>{
      const store=tx.objectStore('coach'),request=store.get(id);
      request.onsuccess=()=>store.put({id,value:update(request.result?.value)});
    }),
    detail:id=>transaction(['details'],'readonly',tx=>tx.objectStore('details').get(id)),
    cachePerformance:(id,seconds,value)=>transaction(['rides'],'readwrite',tx=>{
      const rides=tx.objectStore('rides'),request=rides.get(id);
      request.onsuccess=()=>{
        const ride=request.result;
        if(ride && ride.seconds===seconds && !Object.hasOwn(ride,'performance'))rides.put({...ride,performance:value});
      };
    }),
    setActivityFtp:(summary,ftp,value)=>transaction(['rides'],'readwrite',tx=>{
      const rides=tx.objectStore('rides'),request=rides.get(summary.id);
      request.onsuccess=()=>{
        const ride=request.result;
        if(!ride || ride.seconds!==summary.seconds){tx.abort();return;}
        rides.put({...ride,ftp,performance:value});
      };
    }),
    checkpointRide:(summary,samples,fit,details={})=>!isTrainingRide(summary) ? Promise.resolve(false) :
      transaction(['rideCheckpoints'],'readwrite',tx=>tx.objectStore('rideCheckpoints').put({
        id:summary.id,summary,samples,fit,details,updatedAt:Date.now()
      })),
    deleteCheckpoint:id=>transaction(['rideCheckpoints'],'readwrite',tx=>tx.objectStore('rideCheckpoints').delete(id)),
    finalizeCheckpoint:(id,updatedAt)=>transaction(['rides','details','rideCheckpoints'],'readwrite',tx=>{
      const checkpoints=tx.objectStore('rideCheckpoints'),rides=tx.objectStore('rides'),details=tx.objectStore('details');
      const checkpoint=checkpoints.get(id);
      checkpoint.onsuccess=()=>{
        const saved=checkpoint.result;
        if(saved?.updatedAt!==updatedAt || !isTrainingRide(saved.summary) || !hasRideSamples(saved.samples))return;
        const existing=rides.get(id);
        existing.onsuccess=()=>{
          if(!existing.result){
            rides.add({...saved.summary,interrupted:true});
            details.put({id,samples:saved.samples,fit:saved.fit,...saved.details});
            checkpoints.delete(id);
            return;
          }
          const stored=details.get(id);
          stored.onsuccess=()=>{
            if(!hasRideSamples(stored.result?.samples) && matchesRideFile(existing.result,saved)){
              details.put({...stored.result,...saved.details,id,samples:saved.samples,fit:stored.result?.fit ?? saved.fit});
            }
            checkpoints.delete(id);
          };
        };
      };
    }),
    saveRide:(summary,samples,fit,details={})=>!isTrainingRide(summary) ? Promise.resolve(false) : transaction(['rides','details','rideCheckpoints'],'readwrite',tx=>{
      tx.objectStore('rides').put(summary);
      tx.objectStore('details').put({id:summary.id,samples,fit,...details});
      tx.objectStore('rideCheckpoints').delete(summary.id);
    }),
    repairRide:(id,record)=>transaction(['rides','details'],'readwrite',tx=>{
      const rides=tx.objectStore('rides'),details=tx.objectStore('details'),req=rides.get(id),result={result:false};
      req.onsuccess=()=>{
        const ride=req.result;
        if(!isTrainingRide(ride) || !hasRideSamples(record.samples))return;
        const loaded=details.get(id);
        loaded.onsuccess=()=>{
          if(hasRideSamples(loaded.result?.samples))return;
          const recovered=record.summary;
          const summary={...ride,metrics:mergeAvailable(recovered.metrics,ride.metrics)};
          for(const key of ['distance','ascent','descent','moving','ftp','weightKg','fitStartedAt']){
            if(summary[key]==null && recovered[key]!=null)summary[key]=recovered[key];
          }
          summary.performance=trainingMetrics.calculate(record.samples,summary.seconds,summary.ftp,summary.metrics.avgPower);
          rides.put(summary);
          details.put({...loaded.result,...record.details,id,samples:record.samples,fit:loaded.result?.fit ?? record.fit ?? null});
          result.result=true;
        };
      };
      return result;
    }),
    importRide:({summary,samples,fit,details})=>transaction(['rides','details'],'readwrite',tx=>{
      const rides=tx.objectStore('rides'),existing=rides.getAll();
      const result={result:false};
      existing.onsuccess=()=>{
        const fingerprint=summary.originalHash ?? summary.id;
        const match=existing.result.find(ride=>ride.id===summary.id || (ride.originalHash ?? ride.id)===fingerprint ||
          (isTrainingRide(ride) && Math.abs(ride.startedAt-summary.startedAt)<=2000 &&
            (Math.abs(ride.seconds-summary.seconds)<=3 ||
              (Number.isFinite(ride.elapsed) && Number.isFinite(summary.elapsed) && Math.abs(ride.elapsed-summary.elapsed)<=3)) &&
            (ride.distance==null || summary.distance==null || Math.abs(ride.distance-summary.distance)<=Math.max(25,summary.distance*.005))));
        if(match){
          const activityDetails=tx.objectStore('details'),loaded=activityDetails.get(match.id);
          loaded.onsuccess=()=>{
            const prior=loaded.result;
            if((!hasRideSamples(samples) || hasRideSamples(prior?.samples)) &&
              (!fit || prior?.fit || match.source!=='Intervals.icu'))return;
            const independent=fit && match.source==='Intervals.icu' && summary.source!=='Intervals.icu';
            const saved={...summary,...match,...(independent ? summary : {}),id:match.id,ftp:match.ftp ?? summary.ftp,originalHash:match.originalHash ?? fingerprint,
              metrics:mergeAvailable(summary.metrics,match.metrics)};
            if(match.buckets)saved.buckets=match.buckets;
            const restored=hasRideSamples(prior?.samples) ? prior.samples : samples;
            saved.performance=trainingMetrics.calculate(restored,saved.seconds,saved.ftp,saved.metrics.avgPower);
            rides.put(saved);
            activityDetails.put({...prior,...details,id:match.id,samples:restored,fit:prior?.fit ?? fit});
            result.result=true;
          };
          return;
        }
        rides.add(summary);
        tx.objectStore('details').add({id:summary.id,samples,fit,...details});
        result.result=true;
      };
      return result;
    }),
    reconcileBuckets:()=>transaction(['rides','bucketSessions'],'readwrite',tx=>{
      const activities=tx.objectStore('rides'),pending=tx.objectStore('bucketSessions');
      const rides=activities.getAll(),sessions=pending.getAll(),result={result:{linked:0,pending:0}};
      sessions.onsuccess=()=>{
        for(const session of sessions.result){
          if(session.rideId)continue;
          const candidates=rides.result.filter(ride=>{
            if(ride.buckets || !['Intervals.icu','FIT import','Activity archive'].includes(ride.source))return false;
            const start=ride.startedAt,end=start+(ride.elapsed ?? ride.seconds)*1000;
            const overlap=Math.min(end,session.endedAt)-Math.max(start,session.startedAt);
            return Math.abs(start-session.startedAt)<=600000 && overlap>=(session.endedAt-session.startedAt)*.8;
          });
          if(candidates.length!==1){result.result.pending++;continue;}
          const ride=candidates[0];
          ride.buckets={...session.result,external:true};
          activities.put(ride);
          pending.put({...session,rideId:ride.id});
          result.result.linked++;
        }
      };
      return result;
    }),
    savePlan:plan=>transaction(['plans'],'readwrite',tx=>tx.objectStore('plans').put(plan)),
    updateLinkedWorkout:(next,expected)=>transaction(['workouts','plans'],'readwrite',tx=>{
      const workouts=tx.objectStore('workouts'),plans=tx.objectStore('plans');
      const existing=workouts.get(next.id);
      existing.onsuccess=()=>{
        const prior=existing.result;
        if(!prior || (expected && JSON.stringify(prior)!==JSON.stringify(expected))){
          tx.abort();
          return;
        }
        workouts.put(next);
        const priorMinutes=Math.ceil(expandWorkout(prior).at(-1).finish/60);
        const nextMinutes=Math.ceil(expandWorkout(next).at(-1).finish/60);
        if(prior.title===next.title && priorMinutes===nextMinutes && prior.notes===next.notes)return;
        const entries=plans.openCursor();
        entries.onsuccess=()=>{
          const entry=entries.result;
          if(!entry)return;
          const plan=entry.value;
          if(plan.workoutId===next.id){
            const title=plan.title===prior.title ? next.title : plan.title;
            const minutes=plan.minutes===priorMinutes ? nextMinutes : plan.minutes;
            const notes=plan.notes===prior.notes ? next.notes : plan.notes;
            if(title!==plan.title || minutes!==plan.minutes || notes!==plan.notes){
              entry.update({...plan,title,minutes,notes,updatedAt:Date.now()});
            }
          }
          entry.continue();
        };
      };
      return existing;
    }),
    removePlan:id=>transaction(['plans'],'readwrite',tx=>tx.objectStore('plans').delete(id))
  };
})();

function calendarDay(date) {
  const part=value=>String(value).padStart(2,'0');
  return date.getFullYear()+'-'+part(date.getMonth()+1)+'-'+part(date.getDate());
}

class RideHistoryCapture {
  constructor(info) {
    this.info=info;
    this.samples=[];
    this.laps=[];
    this.segment=0;
    this.nextSample=0;
  }
  add(sample) {
    const previous=this.samples.at(-1);
    if (previous?.t===sample.t) {
      this.samples[this.samples.length-1]=sample;
      return;
    }
    this.samples.push(sample);
    this.nextSample=Math.floor(sample.t+1e-5)+1;
  }
}


// Recover the previous export created by Ridge Ride before the calendar existed.
function recoverCalendarFit(fit) {
  if (!fit?.data || !Number.isFinite(fit.startedAt)) return null;
  const raw=Uint8Array.from(atob(fit.data),character=>character.charCodeAt(0));
  if (raw.length<16 || String.fromCharCode(...raw.subarray(8,12))!=='.FIT') return null;
  const view=new DataView(raw.buffer), end=raw[0]+view.getUint32(4,true);
  if (end+2!==raw.length || fitChecksum(raw.subarray(0,end))!==view.getUint16(end,true)) return null;
  const formats=new Map(), samples=[];
  let offset=raw[0], session=null, timer=0, started=null,segment=-1;
  while (offset<end) {
    const header=raw[offset++], local=header&15;
    if (header&0x80) return null;
    if (header&0x40) {
      if (offset+5>end || raw[offset+1]!==0) return null;
      const type=view.getUint16(offset+2,true), count=raw[offset+4];
      offset+=5;
      if (offset+count*3>end) return null;
      const fields=[];
      for (let index=0;index<count;index++,offset+=3) fields.push([raw[offset],raw[offset+1],raw[offset+2]]);
      formats.set(local,{type,fields});
      continue;
    }
    const format=formats.get(local);
    if (!format) return null;
    const values={};
    for (const [key,size,base] of format.fields) {
      if (offset+size>end || ![1,2,4].includes(size)) return null;
      const signed=base===0x85;
      const value=size===4 ? signed ? view.getInt32(offset,true) : view.getUint32(offset,true)
        : size===2 ? view.getUint16(offset,true) : raw[offset];
      const invalid=2**(size*8-Number(signed))-1;
      values[key]=value===invalid ? null : value;
      offset+=size;
    }
    if (format.type===21 && values[0]===0) {
      if (values[1]===0) {started=values[253];segment++;}
      else if (started!==null) { timer+=Math.max(0,values[253]-started); started=null; }
    } else if (format.type===20) {
      const degree=value=>value===null ? null : value*180/2**31;
      const sample={
        t:timer+(started===null ? 0 : Math.max(0,values[253]-started)),segment:Math.max(0,segment),
        distance:(values[5] ?? 0)/100, speed:values[6]===null ? null : values[6]/1000,
        elevation:values[2]===null ? null : values[2]/5-500, power:values[7], cadence:values[4], heart:values[3],
        lat:degree(values[0]),lon:degree(values[1])
      };
      if (samples.at(-1)?.t===sample.t) samples[samples.length-1]=sample;
      else samples.push(sample);
    } else if (format.type===18) session=values;
  }
  if (!session?.[8] || !samples.length) return null;
  const seconds=session[8]/1000;
  for (const sample of samples) sample.t=Math.min(seconds,sample.t);
  const series=key=>samples.map(sample=>sample[key]).filter(Number.isFinite);
  const summary=(values,method)=>values.length ? method(values) : null;
  const max=values=>summary(values,data=>data.reduce((largest,value)=>Math.max(largest,value),-Infinity));
  const average=values=>summary(values,data=>data.reduce((sum,n)=>sum+n,0)/data.length);
  const power=series('power'), cadence=series('cadence'), heart=series('heart');
  const work=samples.slice(0,-1).reduce((sum,sample,index)=>sum+(sample.power ?? 0)*(samples[index+1].t-sample.t),0);
  return {
    summary:{
      id:'legacy-fit-'+fit.startedAt,kind:'ride',startedAt:fit.startedAt,fitStartedAt:fit.startedAt,
      day:calendarDay(new Date(fit.startedAt)),title:fit.gps ? 'Seminole Cyclists Signature Saturday' : 'Indoor cycling',
      source:'Trainer',mode:fit.checkpoint ? 'Interrupted ride · Recovered checkpoint' : 'Recovered FIT',seconds,elapsed:session[7]/1000,
      distance:(session[9] ?? 0)/100,ascent:session[22] ?? 0,descent:session[23] ?? 0,laps:0,ftp:null,score:null,
      metrics:{avgPower:average(power),maxPower:max(power),avgRatio:null,work:power.length ? work/1000 : null,
        avgCadence:average(cadence),maxCadence:max(cadence),avgHeart:average(heart),maxHeart:max(heart),maxSpeed:(session[15] ?? 0)/1000}
    },
    samples
  };
}




