'use strict';

const intervalsSync=(()=>{
  const by=id=>document.getElementById('intervals-'+id);
  const endpoint='/api/ridge-intervals/';
  const max=32*1024*1024;
  let status,busy=false,transfer,archive;
  const finite=value=>Number.isFinite(value) ? value : null;
  const idle=()=>!document.hidden && document.body.dataset.screen==='setup';
  const report=message=>{by('notice').textContent=message;};
  const errorText=error=>error.message || 'Synchronization could not finish.';
  async function request(path,body){
    const response=await fetch(endpoint+path,{
      cache:'no-store',credentials:'same-origin',
      ...(body===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    });
    if(!response.ok){
      const info=await response.json().catch(()=>({}));
      throw Object.assign(new Error(info.error || 'The Intervals.icu server is unavailable on this site.'),{status:response.status});
    }
    return response;
  }
  const json=async(path,body)=>(await request(path,body)).json();
  async function fileFrom(response){
    if(Number(response.headers.get('content-length'))>max)throw new Error('Original file exceeds 32 MB.');
    const reader=response.body.getReader(),parts=[];
    let size=0;
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>max)throw new Error('Original file exceeds 32 MB.');
        parts.push(value);
      }
      return new Blob(parts);
    }finally{await reader.cancel().catch(()=>{});}
  }
  function fromStreams(streams,startedAt,elapsed,measured){
    if(!Array.isArray(streams))return [];
    const values=new Map(streams.filter(stream=>Array.isArray(stream.data)).map(stream=>[stream.type,stream.data]));
    const locations=streams.find(stream=>stream.type==='latlng');
    const time=values.get('time') ?? [], value=(key,i)=>finite(values.get(key)?.[i]);
    const samples=[];
    let timer=0,segment=0,previous=null,running=true;
    for(const [i,entry] of time.entries()){
      if(i>=200000)break;
      const at=finite(entry);
      if(at===null || at<0 || at>elapsed+10 || (previous!==null && at<=previous))continue;
      if(previous!==null && running)timer+=at-previous;
      previous=at;
      const moving=values.get('moving')?.[i];
      if(moving===false || moving===0){if(running)segment++;running=false;continue;}
      running=true;
      const lat=locations?.data?.[i],lon=locations?.data2?.[i];
      samples.push({t:timer,at:startedAt+at*1000,segment,distance:value('distance',i),speed:value('velocity_smooth',i),
        elevation:value('altitude',i),power:measured ? value('raw_watts',i) ?? value('watts',i) : null,
        heart:value('heartrate',i),cadence:value('cadence',i),lat:finite(Array.isArray(lat) ? lat[0] : lat),
        lon:finite(Array.isArray(lat) ? lat[1] : lon)});
    }
    return samples;
  }
  async function activity(athlete,row,history){
    const startedAt=Date.parse(row.start),elapsed=finite(row.elapsed_time) ?? finite(row.moving_time);
    if(!(elapsed>0))return null;
    const id='intervals-'+athlete+'-'+row.id,mode=row.virtual ? 'Virtual ride' : row.indoor ? 'Indoor cycling' : 'Cycling';
    const source={id,source:'Intervals.icu',provenance:'intervals:'+row.provider,providerId:row.id,
      coachEligible:row.coachEligible===true,garmin:row.garmin===true,device:row.device};
    const rawReady=row.device_watts!==false;
    let unavailable=false;
    try{
      const response=await request('original/'+row.id);
      const disposition=response.headers.get('content-disposition') ?? '';
      const filename=disposition.match(/filename\s*=\s*"?([^";]+)/i)?.[1]?.trim() ?? 'intervals-'+row.id+(row.fileType ? '.'+row.fileType : '');
      const records=await activityArchive.decode(await fileFrom(response),filename,{cycling:true,title:row.name});
      const matching=records.reduce((closest,record)=>Math.abs(record.summary.startedAt-startedAt)<Math.abs(closest.summary.startedAt-startedAt) ? record : closest);
      if(Math.abs(matching.summary.startedAt-startedAt)<=10*60*1000){
        matching.summary={...matching.summary,...source,originalHash:matching.summary.id,title:row.name,mode};
        return matching;
      }
    }catch(error){
      if(error.status && ![403,404].includes(error.status))throw error;
      if(error.status===403)unavailable=true;
    }
    let samples=[];
    if(!unavailable){
      try{samples=fromStreams(await json('streams/'+row.id),startedAt,elapsed,rawReady);}
      catch(error){if(![403,404].includes(error.status))throw error;}
    }
    const seconds=samples.length ? Math.max(samples.at(-1).t,finite(row.moving_time) ?? 0) : finite(row.moving_time) || elapsed;
    const summary={...source,kind:'ride',day:trainingMetrics.day(startedAt),startedAt,elapsed,seconds,
      moving:finite(row.moving_time),title:row.name,mode,distance:finite(row.icu_distance) ?? finite(row.distance),ascent:finite(row.total_elevation_gain),
      descent:finite(row.total_elevation_loss),weightKg:finite(row.icu_weight),ftp:finite(row.icu_ftp),laps:0,score:null};
    summary.ftp??=trainingMetrics.selectedFtp(summary,history);
    const folded=trainingMetrics.section(samples,0,seconds);
    summary.metrics={avgPower:folded.average.power ?? (row.device_watts===true ? finite(row.icu_average_watts) : null),
      maxPower:folded.peaks.power,
      avgHeart:finite(row.average_heartrate) ?? folded.average.heart,maxHeart:finite(row.max_heartrate) ?? folded.peaks.heart,
      avgCadence:finite(row.average_cadence) ?? folded.average.cadence,avgSpeed:finite(row.average_speed) ?? folded.average.speed,
      maxSpeed:finite(row.max_speed) ?? folded.peaks.speed,calories:finite(row.calories)};
    summary.performance=trainingMetrics.calculate(samples,seconds,summary.ftp,summary.metrics.avgPower);
    return {summary,samples,fit:null,details:{}};
  }
  const receipt=id=>'intervals-receipt:'+id;
  const recordReceipt=(id,value)=>rideCalendarStore.put('coach',{id:receipt(id),value});
  const seen=async id=>(await rideCalendarStore.get('coach',receipt(id)))?.value;
  async function plans(config){
    let imported=0;
    for(const entry of await json('plans')){
      if(entry.externalId.startsWith('ridge-'))continue;
      const id='intervals-plan-'+config.id+'-'+entry.id;
      const signature=JSON.stringify(entry);
      if(await seen(id)===signature)continue;
      const previous=await rideCalendarStore.get('plans',id);
      if(previous?.intervalsImportedAt && previous.updatedAt!==previous.intervalsImportedAt)continue;
      let workout=null,notes='';
      if(entry.structured){
        try{
          const text=await (await request('workout/'+entry.id)).text();
          workout={...importZwo(text),id:'intervals-workout-'+config.id+'-'+entry.id,
            title:entry.name,source:'intervals',folder:'Intervals.icu',createdAt:Date.now(),updatedAt:Date.now()};
          await rideCalendarStore.put('workouts',workout);
        }catch(error){
          if(error.status && ![403,404].includes(error.status))throw error;
          notes='Structured workout could not be imported as a cycling ZWO.';
        }
      }
      const now=Date.now();
      await rideCalendarStore.savePlan({id,kind:'plan',day:entry.day,title:entry.name,notes,source:'Intervals.icu',
        minutes:Math.max(1,Math.ceil((workout ? expandWorkout(workout).at(-1).finish : entry.seconds || 0)/60)),
        workoutId:workout?.id ?? null,intensity:null,updatedAt:now,intervalsImportedAt:now});
      await recordReceipt(id,signature);
      imported++;
    }
    return imported;
  }
  async function drain(config,show){
    if(transfer)return transfer;
    transfer=(async()=>{
      let after=null,added=0,duplicates=0;
      const history=await coachingData.ftpHistory();
      do{
        const page=await json('feed'+(after ? '?after='+encodeURIComponent(after) : ''));
        if(page.athlete!==config.id)break;
        for(const row of page.items){
          if(!show && !idle())return null;
          const id=config.id+'-'+row.id;
          if(await seen(id)){
            if(!show)continue;
            const existing=await rideCalendarStore.get('rides','intervals-'+id);
            if(!existing || hasRideSamples((await rideCalendarStore.detail(existing.id))?.samples))continue;
          }
          if(show)report('Importing '+row.name+'…');
          const item=await activity(config.id,row,history);
          if(item && await rideCalendarStore.importRide(item))added++;
          else duplicates+=Number(Boolean(item));
          await recordReceipt(id,true);
        }
        after=page.next;
      }while(after);
      const planned=config.plans ? await plans(config) : 0;
      if(added || planned)window.dispatchEvent(new Event('ridge-import-complete'));
      return {added,duplicates,planned};
    })().finally(()=>{transfer=null;});
    return transfer;
  }
  function renderWellness(records){
    const container=by('wellness-data');
    container.textContent='';
    if(!records.length){container.textContent='No wellness values were returned.';return;}
    const columns=[['weight','Weight (kg)'],['restingHR','Resting HR'],['hrv','HRV'],['sleepSecs','Sleep (h)'],['sleepScore','Sleep score'],
      ['soreness','Soreness'],['fatigue','Fatigue'],['stress','Stress'],['mood','Mood'],['readiness','Readiness']];
    const visible=columns.filter(([key])=>records.some(row=>Number.isFinite(row[key])));
    const table=document.createElement('table');
    function append(parent,tag,items){
      const row=parent.insertRow();
      for(const text of items){
        const cell=document.createElement(tag);cell.textContent=text;row.append(cell);
      }
    }
    append(table.createTHead(),'th',['Day',...visible.map(([,title])=>title)]);
    const body=table.createTBody();
    for(const record of [...records].sort((a,b)=>b.day.localeCompare(a.day))){
      append(body,'td',[record.day,...visible.map(([key])=>!Number.isFinite(record[key]) ? '—' : key==='sleepSecs' ?
        (record[key]/3600).toFixed(1) : String(record[key]))]);
    }
    container.append(table);
  }
  async function refresh(){
    by('unlock').hidden=true;by('connect').hidden=true;by('clear').hidden=true;by('account').hidden=true;
    if(!/^https?:$/.test(location.protocol)){
      by('status').textContent='Use the Spacefast build to connect Intervals.icu. ZIP import is available here.';
      return;
    }
    try{status=await json('status');}
    catch(error){
      status=null;
      by('unlock').hidden=error.status!==401;
      by('status').textContent=errorText(error);
      return;
    }
    const {config,progress,reconnect}=status;
    by('connect').hidden=Boolean(config);
    by('account').hidden=!config;
    by('status').textContent=config ? 'Connected as '+config.name+' ('+config.id+')' :
      reconnect ? 'The API key changed. Reconnect your account, or clear the old connection before switching athletes.' :
        'Intervals.icu is ready to connect.';
    by('clear').hidden=!reconnect;
    if(!config)return;
    for(const flag of ['auto','wellness','plans'])by(flag).checked=config[flag];
    by('publish').hidden=!config.plans;
    by('wellness-panel').hidden=!config.wellness;
    by('last').textContent=progress?.last ? 'Last successful sync '+new Date(progress.last).toLocaleString() : 'Waiting for first sync';
    by('progress').textContent=progress?.cursor ? 'Historical import is working back from '+progress.cursor+'.' : '';
    const list=by('history');
    list.replaceChildren(...(progress?.history ?? []).map(run=>{
      const li=document.createElement('li');
      li.textContent=new Date(run.at).toLocaleString()+' · '+run.mode+' · '+(run.ok ? run.count+' new or updated activities' : run.message);
      return li;
    }));
    if(config.wellness)renderWellness(await json('wellness'));
  }
  async function action(run){
    if(busy)return;
    busy=true;report('Working…');
    try{const message=await run();await refresh();report(message ?? '');}
    catch(error){
      await refresh().catch(()=>{});
      report(errorText(error));
    }finally{busy=false;}
  }
  async function sync(since){
    await json('sync',since ? {since} : {});
    const result=await drain(status.config,true);
    return result ? result.added+' rides added, '+result.duplicates+' duplicates skipped, '+result.planned+' plans updated.' : 'Sync finished.';
  }
  async function publish(){
    const today=calendarDay(new Date()),library=new Map((await rideCalendarStore.list('workouts')).map(row=>[row.id,row]));
    const events=(await rideCalendarStore.list('plans')).filter(plan=>plan.day>=today && !plan.id.startsWith('intervals-plan-') && library.has(plan.workoutId))
      .map(plan=>{
        const workout=library.get(plan.workoutId);
        return {id:plan.id,day:plan.day,name:plan.title,zwo:exportZwo({...workout,title:plan.title}).replace(/^<\?xml[^>]*>\s*/,''),seconds:expandWorkout(workout).at(-1).finish};
      });
    if(!events.length)return 'Schedule a structured Ridge Ride workout first.';
    if(!window.confirm('Publish '+events.length+' scheduled workouts to Intervals.icu?'))return 'Publish canceled.';
    let count=0;
    for(let index=0;index<events.length;index+=20)count+=(await json('publish-plans',{events:events.slice(index,index+20)})).count;
    return count+' workouts published.';
  }
  by('open').addEventListener('click',()=>{
    by('dialog').showModal();
    void refresh().catch(error=>report(errorText(error)));
  });
  by('unlock').addEventListener('submit',event=>{
    event.preventDefault();
    void action(async()=>{await json('unlock',{token:by('token').value});by('token').value='';});
  });
  by('connect').addEventListener('click',()=>void action(async()=>{
    await json('connect',{});await refresh();return 'Connected. Choose how far back to import.';
  }));
  function disconnect(){
    if(window.confirm('Disconnect and clear the server sync cache? Imported rides on this device are kept.'))void action(async()=>{
      await json('disconnect',{});return 'Disconnected. Previously imported rides are still on this device.';
    });
  }
  by('disconnect').addEventListener('click',disconnect);
  by('clear').addEventListener('click',disconnect);
  by('sync').addEventListener('click',()=>void action(()=>sync()));
  by('backfill').addEventListener('submit',event=>{
    event.preventDefault();void action(()=>sync(by('since').value));
  });
  by('all').addEventListener('click',()=>void action(()=>sync('all')));
  by('settings').addEventListener('submit',event=>{
    event.preventDefault();
    void action(async()=>{
      await json('settings',Object.fromEntries(['auto','wellness','plans'].map(flag=>[flag,by(flag).checked])));
      await refresh();return sync();
    });
  });
  by('publish').addEventListener('click',()=>void action(publish));
  by('zip-stop').addEventListener('click',()=>archive?.abort());
  by('zip').addEventListener('change',async event=>{
    const file=event.target.files[0],out=by('zip-status');
    if(!file || archive)return;
    archive=new AbortController();
    by('zip-stop').hidden=false;event.target.disabled=true;out.textContent='Reading the ZIP directory…';
    try{
      const result=await activityArchive.importZip(file,(done,total)=>{out.textContent='Reading activity '+done+' of '+total+'…';},archive.signal);
      out.textContent=(result.cancelled ? 'Stopped. ' : '')+result.added+' rides added, '+result.duplicates+' duplicates, '+result.skipped+
        ' skipped, '+result.failed+' unreadable.'+(result.total ? '' : ' No original activity files were found.');
      window.dispatchEvent(new Event('ridge-import-complete'));
    }catch(error){out.textContent=errorText(error);}
    finally{archive=null;event.target.value='';event.target.disabled=false;by('zip-stop').hidden=true;}
  });
  const background=async()=>{
    if(busy || transfer || !idle() || location.protocol!=='https:')return;
    try{
      const {config}=await json('status');
      if(config)await drain(config,false);
    }catch{ /* Opening Integrations shows connection or service errors. */ }
  };
  window.addEventListener('load',()=>void background(),{once:true});
  document.addEventListener('visibilitychange',()=>void background());
  setInterval(background,300000);
  return {fromStreams};
})();
