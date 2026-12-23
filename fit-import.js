'use strict';

const fitImport=(()=>{
  let loading;
  function sdk(){
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='vendor/garmin-fit.min.js';
      script.onload=()=>resolve(window.GarminFit);
      script.onerror=()=>{loading=null;script.remove();reject(new Error('The FIT decoder could not be loaded.'));};
      document.head.append(script);
    });
    return loading;
  }
  const finite=value=>Number.isFinite(value) ? value : null;
  const timestamp=value=>value instanceof Date ? value.getTime() : NaN;
  const degrees=value=>Number.isFinite(value) ? value*180/2**31 : null;
  const movement=message=>message.totalMovingTime ?? null;
  function timerProjection(events,start,end){
    const timers=events.filter(event=>event.event==='timer' && /^(start|stop)/.test(event.eventType))
      .map(event=>({at:timestamp(event.timestamp),run:event.eventType==='start'}))
      .filter(event=>Number.isFinite(event.at)).sort((a,b)=>a.at-b.at);
    const segments=[];
    let running=true,begin=start,elapsed=0;
    // Carry the last timer state into this cycling session.
    for(const event of timers){
      if(event.at<=start){running=event.run;continue;}
      if(event.at>end)break;
      if(event.run===running)continue;
      if(running){segments.push({from:begin,to:event.at,t:elapsed});elapsed+=(event.at-begin)/1000;}
      else begin=event.at;
      running=event.run;
    }
    if(running)segments.push({from:begin,to:end,t:elapsed});
    return at=>{
      let lo=0,hi=segments.length-1;
      while(lo<=hi){
        const mid=(lo+hi)>>1,part=segments[mid];
        if(at<part.from)hi=mid-1;
        else if(at>part.to)lo=mid+1;
        else return {t:part.t+(at-part.from)/1000,segment:mid};
      }
      return null;
    };
  }
  function messagesFrom(bytes,library){
    const {Decoder,Stream}=library;
    const decoder=new Decoder(Stream.fromArrayBuffer(bytes));
    if(!decoder.isFIT() || !decoder.checkIntegrity())throw new Error('Invalid or incomplete FIT file.');
    const {messages,errors}=decoder.read();
    if(errors.length)throw new Error('The FIT file could not be decoded.');
    return messages;
  }
  function decode(bytes,name,library,history,hash){
    const messages=messagesFrom(bytes,library);
    const file=messages.fileIdMesgs?.[0] ?? {};
    if(file.type && file.type!=='activity')throw new Error('Choose a FIT activity, such as a completed ride.');
    const records=(messages.recordMesgs ?? []).filter(record=>Number.isFinite(timestamp(record.timestamp)))
      .sort((a,b)=>timestamp(a.timestamp)-timestamp(b.timestamp));
    let sessions=messages.sessionMesgs ?? [];
    if(!sessions.length && records.length>1 && file.type==='activity'){
      sessions=[{startTime:records[0].timestamp,timestamp:records.at(-1).timestamp}];
    }
    if(!sessions.length)throw new Error('No activity session was found.');
    const result=[];
    for(const [index,session] of sessions.entries()){
      if(session.sport && session.sport!=='cycling')continue;
      const start=timestamp(session.startTime);
      const end=Number.isFinite(session.totalElapsedTime) ? start+session.totalElapsedTime*1000 : timestamp(session.timestamp);
      if(!(end>start) || (end-start)>172800000)continue;
      const project=timerProjection(messages.eventMesgs ?? [],start,end);
      const seconds=finite(session.totalTimerTime) ?? (project(end)?.t ?? (end-start)/1000);
      if(!(seconds>0))continue;
      const samples=[];
      for(const record of records){
        const at=timestamp(record.timestamp);
        if(at<start || at>end)continue;
        const timer=project(at);
        if(!timer)continue;
        const sample={...timer,t:Math.min(seconds,timer.t),at,distance:finite(record.distance),speed:finite(record.enhancedSpeed ?? record.speed),
          elevation:finite(record.enhancedAltitude ?? record.altitude),power:finite(record.power),heart:finite(record.heartRate),
          cadence:finite(record.cadence),lat:degrees(record.positionLat),lon:degrees(record.positionLong),
          grade:Number.isFinite(record.grade) ? record.grade/100 : null,temperature:finite(record.temperature)};
        if(samples.at(-1)?.t===sample.t)samples[samples.length-1]=sample;
        else samples.push(sample);
      }
      const laps=(messages.lapMesgs ?? []).filter(lap=>timestamp(lap.startTime)>=start && timestamp(lap.startTime)<end)
        .map(lap=>({from:project(timestamp(lap.startTime))?.t ?? null,seconds:finite(lap.totalTimerTime),
          elapsed:finite(lap.totalElapsedTime),distance:finite(lap.totalDistance),power:finite(lap.avgPower),
          heart:finite(lap.avgHeartRate),cadence:finite(lap.avgCadence),speed:finite(lap.enhancedAvgSpeed ?? lap.avgSpeed)}));
      const mode=session.subSport==='virtualActivity' ? 'Virtual ride' : session.subSport==='indoorCycling' ? 'Indoor cycling' : 'Cycling';
      const summary={id:'fit-'+hash+'-'+index,kind:'ride',day:trainingMetrics.day(start),startedAt:start,
        title:(file.productName && records.length===0 ? mode+' · '+file.productName : name.replace(/\.fit$/i,'')) || mode,
        source:'FIT import',mode,seconds,elapsed:(end-start)/1000,moving:movement(session),
        distance:finite(session.totalDistance) ?? samples.findLast(sample=>sample.distance!==null)?.distance ?? null,
        ascent:finite(session.totalAscent),descent:finite(session.totalDescent),laps:laps.length,score:null};
      const folded=trainingMetrics.section(samples,0,seconds);
      const average=(provided,key)=>finite(provided) ?? folded.average[key];
      const peak=(provided,key)=>finite(provided) ?? folded.peaks[key] ?? null;
      const ftp=finite(session.thresholdPower) ?? trainingMetrics.selectedFtp(summary,history);
      const weight=history.filter(item=>item.date<=summary.day && (!item.at || item.at<=start) && item.weightKg>0)
        .sort((a,b)=>a.date.localeCompare(b.date) || (a.at??0)-(b.at??0)).at(-1)?.weightKg ?? null;
      summary.ftp=ftp;summary.weightKg=weight;
      summary.metrics={avgPower:average(session.avgPower,'power'),maxPower:peak(session.maxPower,'power'),
        avgHeart:average(session.avgHeartRate,'heart'),maxHeart:peak(session.maxHeartRate,'heart'),
        avgCadence:average(session.avgCadence,'cadence'),maxCadence:peak(session.maxCadence,'cadence'),
        avgSpeed:average(session.enhancedAvgSpeed ?? session.avgSpeed,'speed'),
        maxSpeed:peak(session.enhancedMaxSpeed ?? session.maxSpeed,'speed'),
        work:finite(session.totalWork)===null ? null : session.totalWork/1000,calories:finite(session.totalCalories)};
      summary.performance=trainingMetrics.calculate(samples,seconds,ftp,summary.metrics.avgPower);
      summary.metrics.work??=summary.performance?.work ?? null;
      const devices=(messages.deviceInfoMesgs ?? []).map(({manufacturer,product,productName,softwareVersion,deviceType})=>
        ({manufacturer,product,productName,softwareVersion,deviceType}));
      const fit={name,bytes,gps:samples.some(sample=>sample.lat!==null && sample.lon!==null)};
      result.push({summary,samples,fit,details:{laps,devices,events:(messages.eventMesgs ?? []).filter(event=>event.event==='timer')}});
    }
    if(!result.length)throw new Error('No cycling sessions were found.');
    return result;
  }
  async function read(file){
    if(file.size>32*1024*1024)throw new Error('FIT file is larger than 32 MB.');
    const bytes=await file.arrayBuffer();
    const [library,history,digest]=await Promise.all([sdk(),coachingData.ftpHistory(),crypto.subtle.digest('SHA-256',bytes)]);
    const hash=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
    return decode(bytes,file.name,library,history,hash);
  }
  async function add(file){
    const activities=await read(file);
    let added=0;
    for(const activity of activities)if(await rideCalendarStore.importRide(activity))added++;
    return {added,duplicates:activities.length-added};
  }
  async function route(file){
    const messages=messagesFrom(await file.arrayBuffer(),await sdk());
    return {name:messages.courseMesgs?.[0]?.name,tracks:[(messages.recordMesgs ?? []).map(row=>
      [degrees(row.positionLat),degrees(row.positionLong),finite(row.enhancedAltitude ?? row.altitude)])]};
  }
  return {add,read,decode,route};
})();
