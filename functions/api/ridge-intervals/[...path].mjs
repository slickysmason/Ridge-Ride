import {store,day,signed,same,nonce} from './_store.mjs';

const prefix='/api/ridge-intervals/', cookie='__Host-ridge-intervals';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const athlete='/athlete/0', dateAt=t=>new Date(t).toISOString().slice(0,10);
const idOk=id=>/^[a-z0-9_-]{1,70}$/i.test(String(id ?? ''));
const isDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && new Date(d).toJSON()?.slice(0,10)===d;
const cycle=type=>['Ride','VirtualRide','IndoorRide','GravelRide','MountainBikeRide','EBikeRide','EMountainBikeRide','Handcycle','Velomobile'].includes(type);
const eligible=new Set(['UPLOAD','MANUAL','DROPBOX','POLAR','SUUNTO','COROS','WAHOO','ZWIFT','ZEPP','CONCEPT2','HUAWEI']);
const fields=['elapsed_time','moving_time','distance','icu_distance','total_elevation_gain','total_elevation_loss','device_watts',
  'icu_average_watts','average_heartrate','max_heartrate','average_cadence','average_speed','max_speed','calories','icu_ftp','icu_weight'];
const wellnessFields=['weight','restingHR','hrv','sleepSecs','sleepScore','soreness','fatigue','stress','mood','readiness'];
const problem=(status,message)=>Object.assign(new Error(message),{status});
const range=(oldest,newest)=>new URLSearchParams({oldest,newest});
const accountId=value=>String(value?.id ?? '');
const session=(value,age)=>cookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const pick=(row,keys)=>Object.fromEntries(keys.filter(key=>Number.isFinite(row[key]) || typeof row[key]==='boolean').map(key=>[key,row[key]]));

async function body(request,limit=750000){
  const reader=request.body?.getReader(), decoder=new TextDecoder();
  if(!reader)throw problem(400,'Missing request body.');
  let text='',size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>limit){void reader.cancel().catch(()=>{});throw problem(413,'Request is too large.');}
      text+=decoder.decode(value,{stream:true});
    }
    try{return JSON.parse(text+decoder.decode());}catch{throw problem(400,'Invalid JSON.');}
  }finally{reader.releaseLock();}
}
async function api(env,path,body){
  const origin='https://intervals.icu';
  const options={
    method:body===undefined ? 'GET' : 'POST',redirect:'manual',
    headers:{Authorization:'Basic '+btoa('API_KEY:'+env.INTERVALS_API_KEY.trim()),...(body===undefined ? {} : {'Content-Type':'application/json'})},
    body:body===undefined ? undefined : JSON.stringify(body)
  };
  let response;
  try{
    const url=new URL(origin+'/api/v1'+path);
    response=await fetch(url.href,options);
    if([301,302,307,308].includes(response.status) && response.headers.has('Location')){
      const next=new URL(response.headers.get('Location'),url);
      if(next.origin===origin && next.pathname.replace(/\/$/,'')===url.pathname.replace(/\/$/,'') && next.search===url.search)
        response=await fetch(next.href,options);
    }
  }catch(error){
    const cause=String(error?.message ?? '');
    if(/unclaimed|host_untrusted/i.test(cause))throw problem(502,'Claim this Space to enable outbound requests to Intervals.icu.');
    if(/redirect/i.test(cause))throw problem(502,'The Intervals.icu API redirected this request.');
    throw problem(502,'Intervals.icu could not be reached from this host.');
  }
  if(!response.ok){
    const message={401:'Intervals.icu rejected the API key.',403:'Intervals.icu denied access to this data.',
      404:'Intervals.icu does not have this data.',429:'Intervals.icu rate limit reached. Try again later.'};
    throw problem(response.status>=500 ? 502 : response.status,message[response.status] ?? 'Intervals.icu rejected the request.');
  }
  return response;
}
const data=async(env,path,body)=>(await api(env,path,body)).json();
function list(value){
  if(!Array.isArray(value))throw problem(502,'Intervals.icu returned an unexpected response.');
  return value;
}
function normalize(row){
  if(!cycle(row.type) || !idOk(row.id) || !Number.isFinite(Date.parse(row.start_date)) ||
    /strava/i.test([row.source,row.oauth_client_name,row.device_name].join(' ')))return null;
  const garmin=/garmin/i.test([row.source,row.device_name].join(' '));
  return {...pick(row,fields),id:String(row.id),type:row.type,start:row.start_date,virtual:row.type==='VirtualRide',
    indoor:row.trainer===true || row.type==='IndoorRide',name:String(row.name || 'Cycling').slice(0,160),
    device:String(row.device_name ?? '').slice(0,100),garmin,provider:String(row.source ?? '').slice(0,40),
    fileType:['fit','tcx','gpx'].includes(row.file_type) ? row.file_type : null,
    coachEligible:eligible.has(row.source) && !garmin,stamp:row.icu_sync_date ?? row.updated ?? null};
}
async function scan(db,env,start,end){
  const params=range(start,end+'T23:59:59');
  params.set('fields',['id','name','start_date','type','trainer','source','file_type','device_name','icu_sync_date',...fields].join(','));
  const items=list(await data(env,athlete+'/activities?'+params));
  let count=0;
  for(const row of items){
    const value=normalize(row);
    if(!value){
      if(idOk(row.id))await db.remove('activity:'+row.id);
      continue;
    }
    const key='activity:'+value.id,old=await db.get(key);
    if(JSON.stringify(old)!==JSON.stringify(value)){await db.write(key,value);count++;}
  }
  return {count,found:items.length};
}
async function synchronize(db,env,config,progress,mode){
  const run={at:Date.now(),mode,count:0}, today=dateAt(run.at), recent=dateAt(run.at-14*day);
  try{
    if(accountId(await data(env,athlete))!==config.id)throw problem(409,'The key belongs to a different athlete. Disconnect before changing accounts.');
    run.count+=(await scan(db,env,recent,today)).count;
    if(progress.cursor && progress.cursor>=progress.since){
      const span=progress.span ?? 30;
      const oldest=[progress.since,dateAt(Date.parse(progress.cursor)-(span-1)*day)].sort().at(-1);
      const batch=await scan(db,env,oldest,progress.cursor);
      run.count+=batch.count;
      progress.span=batch.found ? 30 : Math.min(span*2,365);
      progress.cursor=dateAt(Date.parse(oldest)-day);
      if(progress.cursor<progress.since)progress.cursor=null;
    }
    if(config.wellness){
      const wellness=list(await data(env,athlete+'/wellness?'+range(dateAt(run.at-90*day),today)));
      await db.write('wellness',wellness.filter(row=>isDay(row.id)).map(row=>({day:row.id,...pick(row,wellnessFields)}))
        .filter(row=>Object.keys(row).length>1));
    }
    if(config.plans){
      const plans=list(await data(env,athlete+'/events?'+range(today,dateAt(run.at+90*day))+'&category=WORKOUT'));
      await db.write('plans',plans.filter(row=>row.category==='WORKOUT' && cycle(row.type) && idOk(row.id) && isDay(row.start_date_local?.slice(0,10)))
        .map(row=>({id:String(row.id),day:row.start_date_local.slice(0,10),name:String(row.name ?? 'Cycling workout').slice(0,160),
          seconds:row.moving_time,updated:row.updated ?? '',externalId:String(row.external_id ?? '').slice(0,150),structured:Boolean(row.workout_doc?.steps?.length)})));
    }
    run.ok=true;progress.last=run.at;
  }catch(error){
    run.ok=false;run.message=error.status ? error.message : 'Synchronization failed. Try again shortly.';
    run.status=error.status ?? 500;
  }
  progress.history=[run,...(progress.history ?? [])].slice(0,20);
  await db.write('sync',progress);
  return run;
}

async function dispatch(request,env){
  const url=new URL(request.url),origin=env.INTERVALS_ORIGIN || 'https://fresh-terrace.space.fast';
  const path=url.pathname.slice(prefix.length);
  if(!url.pathname.startsWith(prefix) || url.origin!==origin)return json({error:'Not found.'},404);
  if(!env.INTERVALS_API_KEY || !(env.INTERVALS_STORAGE_KEY?.length>=32) || !(env.RIDGE_INTERVALS_ACCESS_TOKEN?.length>=32))
    return json({error:'Set up the Intervals.icu secrets in Spacefast first.'},503);
  const cron=path==='scheduled',post=request.method==='POST',get=request.method==='GET';
  if(cron){
    if(!get || !request.headers.get('x-spacefast-cron'))return json({error:'Not found.'},404);
  }else if(post && request.headers.get('origin')!==origin)return json({error:'Open this action from Ridge Ride.'},403);
  if(path==='unlock' && post){
    if(!await same((await body(request,2048))?.token,env.RIDGE_INTERVALS_ACCESS_TOKEN))return json({error:'Incorrect integration access token.'},403);
    const key=nonce()+'.'+(Date.now()+30*day);
    return json({ok:true},200,{'Set-Cookie':session(key+'.'+await signed(env.RIDGE_INTERVALS_ACCESS_TOKEN,key),30*86400)});
  }
  if(!cron){
    const token=request.headers.get('cookie')?.split(';').map(value=>value.trim()).find(value=>value.startsWith(cookie+'='))?.slice(cookie.length+1);
    const [key,expires,mac]=token?.split('.') ?? [];
    if(!/^[\w-]{43}$/.test(key ?? '') || !(Number(expires)>Date.now()) ||
      !await same(mac,await signed(env.RIDGE_INTERVALS_ACCESS_TOKEN,key+'.'+expires)))return json({error:'Unlock Intervals.icu with your integration access token.'},401);
  }
  const db=await store(env),config=await db.get('config');
  const locked=async fn=>await db.lease('sync',fn) ?? json({error:'Sync is running. Try again shortly.'},409);
  const keyCheck=await signed(env.INTERVALS_STORAGE_KEY,'provider-key:'+env.INTERVALS_API_KEY);
  const keyChanged=Boolean(config && config.keyCheck!==keyCheck);
  if(path==='status' && get){
    const profile=config && Object.fromEntries(Object.entries(config).filter(([name])=>name!=='keyCheck'));
    return json({config:keyChanged ? null : profile,progress:keyChanged ? null : await db.get('sync'),reconnect:keyChanged});
  }
  if(path==='connect' && post)return locked(async()=>{
    const current=await db.get('config'),assigned=await data(env,athlete),id=accountId(assigned);
    if(!idOk(id))throw problem(502,'Could not identify this Intervals.icu athlete.');
    if(current && current.id!==id)throw problem(409,'Disconnect before connecting a different athlete.');
    const next={id,name:String(assigned.name ?? assigned.firstname ?? id).slice(0,100),
      auto:current?.auto ?? true,plans:current?.plans ?? false,wellness:current?.wellness ?? false};
    await db.write('config',{...next,keyCheck});
    return json({config:next});
  });
  if(path==='disconnect' && post)return locked(async()=>{
    await db.remove('config');
    await db.clear('activity:');
    for(const key of ['plans','wellness','sync'])await db.remove(key);
    return json({ok:true},200,{'Set-Cookie':session('',0)});
  });
  if(!config)return cron ? json({ok:true}) : json({error:'Connect your Intervals.icu account first.'},409);
  if(keyChanged)return json({error:'The Intervals.icu key changed. Reconnect the account first.'},409);
  if(path==='settings' && post){
    const settings=await body(request,2048);
    return locked(async()=>{
      const current=await db.get('config');
      if(!current)throw problem(409,'Connect again.');
      const next={...current,auto:settings.auto===true,plans:settings.plans===true,wellness:settings.wellness===true};
      await db.write('config',next);
      if(!next.plans)await db.remove('plans');
      if(!next.wellness)await db.remove('wellness');
      return json({ok:true});
    });
  }
  if(cron || (path==='sync' && post)){
    const settings=cron ? {} : await body(request,2048);
    return locked(async()=>{
      const current=await db.get('config');
      if(!current || (cron && !current.auto))return json({ok:true});
      const progress=await db.get('sync') ?? {};
      if(settings.since!==undefined){
        if(settings.since!=='all' && (!isDay(settings.since) || settings.since>dateAt(Date.now())))throw problem(400,'Choose a valid history start date.');
        progress.since=settings.since==='all' ? '1970-01-01' : settings.since;
        progress.cursor=dateAt(Date.now()-14*day);
        progress.span=30;
      }
      const run=await synchronize(db,env,current,progress,cron ? 'Scheduled' : 'Manual');
      return json({run,progress,...(!run.ok ? {error:run.message} : {})},run.ok ? 200 : run.status);
    });
  }
  if(path==='feed' && get){
    const after=url.searchParams.get('after') ?? '';
    if(after && !idOk(after))throw problem(400,'Invalid activity cursor.');
    const entries=await db.page('activity:','activity:'+after,50);
    return json({athlete:config.id,items:entries.map(entry=>entry.value),next:entries.length===50 ? entries.at(-1).value.id : null});
  }
  if(path==='wellness' && get)return json(config.wellness ? await db.get('wellness') ?? [] : []);
  if(path==='plans' && get)return json(config.plans ? await db.get('plans') ?? [] : []);
  const [kind,id,extra]=path.split('/');
  if(!extra && idOk(id) && get){
    let upstream;
    if(['original','streams'].includes(kind) && await db.get('activity:'+id))
      upstream='/activity/'+id+(kind==='original' ? '/file' : '/streams.json?types=time,distance,velocity_smooth,altitude,watts,raw_watts,heartrate,cadence,latlng,moving');
    if(kind==='workout' && config.plans && (await db.get('plans') ?? []).some(row=>row.id===id))upstream=athlete+'/events/'+id+'/download.zwo';
    if(upstream){
      const response=await api(env,upstream), copied={...headers,'Content-Type':kind==='streams' ? 'application/json' : 'application/octet-stream'};
      if(kind==='original' && response.headers.has('content-disposition'))copied['Content-Disposition']=response.headers.get('content-disposition');
      return new Response(response.body,{headers:copied});
    }
  }
  if(path==='publish-plans' && config.plans && post){
    const {events}=await body(request);
    if(!Array.isArray(events) || !events.length || events.length>20)throw problem(400,'Send 1 to 20 workouts at a time.');
    const workout=events.map(({day:date,id,name,zwo,seconds})=>{
      if(!isDay(date) || !idOk(id) || typeof name!=='string' || name.length>160 ||
        typeof zwo!=='string' || zwo.length>32000 || !/^<workout_file>/.test(zwo) || !Number.isFinite(seconds) || seconds<=0)
        throw problem(400,'A workout is invalid.');
      return {category:'WORKOUT',type:'Ride',start_date_local:date+'T00:00:00',name,moving_time:seconds,
        filename:'ridge-workout.zwo',file_contents:zwo,external_id:'ridge-'+id};
    });
    return locked(async()=>{
      const current=await db.get('config');
      if(!current?.plans || current.id!==config.id)throw problem(409,'Enable workout synchronization first.');
      if(accountId(await data(env,athlete))!==current.id)throw problem(409,'Reconnect the intended athlete first.');
      return json({count:list(await data(env,athlete+'/events/bulk?upsert=true',workout)).length});
    });
  }
  return json({error:'Not found.'},404);
}

async function handle(request,{env}){
  try{
    const configured=env.INTERVALS_API_KEY ? env : {...env,INTERVALS_API_KEY:env.intervalsicu};
    return await dispatch(request,configured);
  }
  catch(error){return json({error:error.status ? error.message : 'The integration server could not complete this request.'},error.status ?? 500);}
}
export const GET=handle;
export const POST=handle;
