'use strict';

const ridgeAccount=(()=>{
  const by=id=>document.getElementById('account-'+id);
  const dialog=by('dialog'), status=by('status'), form=by('login');
  const marker='ridge-account-signed-in', reloadKey='ridge-account-reload', area='ridge-ride-settings-v2';
  const stores=['rides','details','plans','workouts','coach','bucketSessions'];
  const settings=['rider-profile','ridge-earth-starts-v1','ridge-earth-routes-v1','ridge-ride-workout-folders-v1','ridge-ride-workout-favorites-v1','ridge-ride-career-v1','ridge-ride-tour-v1','ridge-ride-race-v1','ridge-ride-workout-recent-v1','ridge-ride-sprints-v1',
    'ridge-ride-best-long-rollers-v1','ridge-ride-courier-best-full-pass-v1','ridge-ride-outbreak-records-v1','ridge-power-buckets-v1',
    'ridge-speed-groups-v1','ridge-santa-suit-v1','ridge-saturday-season-v1','ridge-story-v1','ridge-speed-group-bests-v1','ridge-ride-company-v1'];
  const coachKeys=new Set(['profile','memory','threads','feedback','ftp-history','performance-settings']);
  const gzipLimit=60*1024*1024, pieceSize=384*1024;
  const getFlag=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  const readLocal=key=>{try{return JSON.parse(getFlag(key));}catch{return null;}};
  const describe=key=>{
    const [store,...parts]=key.split(':'),id=parts.join(':');
    if(store==='settings')return {'rider-profile':'Rider profile','ridge-earth-starts-v1':'Earth favorites','ridge-earth-routes-v1':'Saved routes',
      'ridge-ride-workout-folders-v1':'Workout folders','ridge-ride-workout-favorites-v1':'Favorite workouts','ridge-ride-career-v1':'Career','ridge-ride-tour-v1':'Stage race','ridge-ride-race-v1':'Race settings','ridge-ride-workout-recent-v1':'Recently completed workouts','ridge-ride-sprints-v1':'Sprint records'}[id] ?? 'Ride preferences and records';
    const labels={rides:'Ride',details:'Ride telemetry',plans:'Calendar event',workouts:'Workout',coach:'Coach data',bucketSessions:'Power Bucket session'};
    return labels[store]+' · '+id;
  };
  // Which rider this device's local data belongs to: someone else signing in here would mix rides.
  const deviceKey='ridge-account-device';
  let mode='signin', owner=false, email=null, busy=false, available=true, timer, conflicts=[], lastSync=null, localChanges=true, authAttempt=0;
  const encode=bytes=>{
    let raw='';
    for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  };
  const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),char=>char.charCodeAt(0));
  const serialize=value=>value==null ? null : JSON.stringify(value,(_key,item)=>
    item instanceof ArrayBuffer ? {ridgeBinary:encode(new Uint8Array(item))} :
    item instanceof Uint8Array ? {ridgeBytes:encode(item)} : item);
  const deserialize=json=>JSON.parse(json,(_key,item)=>
    typeof item?.ridgeBinary==='string' ? decode(item.ridgeBinary).buffer :
    typeof item?.ridgeBytes==='string' ? decode(item.ridgeBytes) : item);
  async function digest(value){
    if(value===null)return 'deleted';
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
    return Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function pack(json){
    const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    const data=encode(new Uint8Array(await new Response(stream).arrayBuffer()));
    if(data.length>gzipLimit)throw new Error('A record exceeds the cloud size limit. Its local copy is still available.');
    return data;
  }
  const unpack=data=>new Response(new Blob([decode(data)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const split=key=>[key.slice(0,key.indexOf(':')),key.slice(key.indexOf(':')+1)];

  async function api(path,body){
    const response=await fetch(new URL('api/ridge-account/'+path,location.href),{cache:'no-store',signal:AbortSignal.timeout(45000),
      ...(body===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    const value=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(new Error(value.error ?? (response.status===404 ?
      'Publish the Spacefast Functions build to enable accounts.' : 'Account sync is unavailable.')), {status:response.status});
    return value;
  }

  const ownSource=item=>item?.source?.toLowerCase()!=='intervals.icu' && !String(item?.provenance ?? '').startsWith('intervals:');
  const allowed=(store,id)=>store==='settings' ? settings.includes(id) :
    store==='coach' ? coachKeys.has(id) || /^buckets-\d{4}-\d{2}-\d{2}$/.test(id) : stores.includes(store);
  function readSetting(id){
    if(id!=='rider-profile')return readLocal(id);
    const profile=readLocal('ridge-ride-profile-v1'),source=readLocal(area) ?? {};
    return profile || source.mass!==undefined || source.units!==undefined ?
      {profile,mass:source.mass ?? null,units:source.units ?? null} : null;
  }
  function applySetting(id,value){
    function put(key,data){
      if(data==null)localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(data));
    }
    if(id==='rider-profile'){
      const config=readLocal(area) ?? {};
      for(const field of ['mass','units']){
        if(value?.[field]!=null)config[field]=value[field];
        else delete config[field];
      }
      put(area,config);
      put('ridge-ride-profile-v1',value?.profile);
    }else put(id,value);
    localStorage.setItem(reloadKey,'1');
  }
  const get=(store,id)=>store==='settings' ? readSetting(id) : rideCalendarStore.get(store,id);
  async function apply(store,id,before,json){
    const value=json===null ? null : deserialize(json);
    if(store==='settings'){
      if(serialize(readSetting(id))!==before)return false;
      applySetting(id,value);
      return true;
    }
    if(value!==null && value.id!==id)throw new Error('The cloud returned an invalid record.');
    return rideCalendarStore.applyAccountRecord(store,id,before,value,serialize);
  }
  async function remoteIndex(){
    const records=new Map();
    let after='';
    do {
      const page=(await api('index?after='+encodeURIComponent(after))).records;
      for(const {id,revision} of page)records.set(id,revision);
      after=page.length===256 ? page.at(-1).id : '';
    }while(after);
    return records;
  }
  const recordUrl=key=>'record?id='+encodeURIComponent(key);
  // Download a record, putting a big one back together from its pieces.
  async function download(key){
    const record=await api(recordUrl(key));
    let data=record.data ?? null;
    if(record.parts){
      const pieces=[];
      for(let n=0;n<record.parts;n++){
        const piece=await api('part?id='+encodeURIComponent(key)+'&n='+n);
        if(piece.revision!==record.revision)throw new Error('This ride changed while downloading. Try again.');
        pieces.push(piece.data);
      }
      data=pieces.join('');
    }
    const restored=record.revision==='deleted' || data===null ? null : await unpack(data);
    if(await digest(restored)!==record.revision)throw new Error('Cloud record failed its integrity check.');
    return {revision:record.revision,restored};
  }
  // Upload a record; anything over ~384 KB goes up in pieces first.
  async function upload(key,base,revision,data){
    if(data===null || data.length<=pieceSize)return api(recordUrl(key),{base,revision,data});
    const count=Math.ceil(data.length/pieceSize);
    for(let n=0;n<count;n++)await api('part?id='+encodeURIComponent(key)+'&n='+n,{revision,data:data.slice(n*pieceSize,(n+1)*pieceSize)});
    return api(recordUrl(key),{base,revision,data:null,parts:count});
  }

  async function reconcile(preference,scanLocal){
    const remote=await remoteIndex();
    const known=new Map((await rideCalendarStore.list('accountSync')).map(entry=>[entry.id,entry.revision]));
    const keys=new Set([...remote].filter(([key,revision])=>revision!==known.get(key)).map(([key])=>key));
    for(const key of conflicts)keys.add(key);
    if(scanLocal){
      for(const key of known.keys())keys.add(key);
      for(const id of settings)keys.add('settings:'+id);
      for(const store of stores){
        for(const id of await rideCalendarStore.keys(store))keys.add(store+':'+id);
      }
    }
    const found=[],failures=[],permitted=new Set(conflicts);
    let count=0;
    for(const key of keys){
      if(document.body.dataset.screen==='ride')throw new Error('Sync resumes when you return to setup.');
      const [store,id]=split(key);
      if(!allowed(store,id))continue;
      try{
        const local=await get(store,id);
        const summary=store==='rides' ? local : store==='details' ? await rideCalendarStore.get('rides',id) : null;
        // Intervals.icu imports (Zwift, Garmin…) sync too, so one connected device puts them on every device.
        if(store==='details' && !summary && !remote.has('rides:'+id))continue;
        const imported=['rides','details'].includes(store) && (!ownSource(summary) || String(id).startsWith('intervals-'));
        if(['plans','workouts'].includes(store) && (!ownSource(local) || local?.source==='intervals'))continue;
        const json=serialize(local), localVersion=await digest(json), cloud=remote.get(key) ?? null, base=known.get(key) ?? null;
        const remember=revision=>rideCalendarStore.put('accountSync',{id:key,revision});
        if(localVersion===cloud){
          if(base!==cloud)await remember(cloud);
          continue;
        }
        if(!cloud && !base && json===null)continue;
        const changedLocal=localVersion!==(base ?? 'deleted'), changedRemote=cloud!==base;
        // Two devices importing the same Intervals.icu activity: they hold the same ride, so the cloud copy wins.
        const selected=permitted.has(key) ? preference : imported ? 'cloud' : null;
        if(changedLocal && changedRemote && !selected){found.push(key);continue;}
        if(changedRemote && selected!=='local'){
          const record=await download(key), restored=record.restored;
          if(!await apply(store,id,json,restored)){found.push(key);continue;}
          await remember(record.revision);
        }else{
          const data=json===null ? null : await pack(json);
          await upload(key,cloud,localVersion,data);
          await remember(localVersion);
        }
        count++;
      }catch(error){
        if(error.status===409){found.push(key);continue;}
        if(error.status===401 || error instanceof TypeError || error.name==='TimeoutError')throw error;
        failures.push(error.message);
      }
    }
    return {count,found,failures};
  }
  // Tell the rest of the game (the Coach) when someone signs in or out here.
  let announced=null;
  function paint(){
    if(email!==announced){announced=email;window.dispatchEvent(new CustomEvent('ridge-account-changed',{detail:{signedIn:Boolean(email)}}));}
    by('open').textContent=email ? 'Account' : 'Sign in';
    by('signed-in').hidden=!email;
    form.hidden=Boolean(email) || !available;
    by('identity').textContent=email ?? '';
    by('reload').hidden=getFlag(reloadKey)!=='1';
    by('conflicts').hidden=!conflicts.length;
    by('conflict-list').replaceChildren(...conflicts.map(key=>{
      const item=document.createElement('li');item.textContent=describe(key);return item;
    }));
    for(const id of ['sync','logout','keep-local','keep-cloud','reload','submit','change','reset'])by(id).disabled=busy;
    by('riders-box').hidden=!email || !owner;
    const signup=mode==='signup';
    by('mode-signin').setAttribute('aria-selected',String(!signup));
    by('mode-signup').setAttribute('aria-selected',String(signup));
    for(const node of dialog.querySelectorAll('.account-signup-only'))node.hidden=!signup;
    by('invite').required=signup;
    by('password').autocomplete=signup ? 'new-password' : 'current-password';
    by('password').minLength=signup ? 8 : 0;
    by('password-hint').textContent=signup ? 'Pick a password of at least 8 characters. You need the invite code from the site owner.' : 'Your Ridge Ride password.';
    by('submit').textContent=signup ? 'Create account and sync' : 'Sign in and sync';
  }
  function setMode(next){mode=next;if(!busy)status.textContent=next==='signup' ? 'Create your own Ridge Ride account.' : 'Sign in to sync this device.';paint();}
  by('mode-signin').addEventListener('click',()=>setMode('signin'));
  by('mode-signup').addEventListener('click',()=>setMode('signup'));
  async function loadRiders(){
    if(!owner)return;
    try{
      const {riders}=await api('riders');
      by('riders').replaceChildren(...riders.map(rider=>Object.assign(document.createElement('li'),
        {textContent:rider.email+' · since '+new Date(Number(rider.created)).toLocaleDateString()})));
    }catch{/* the list is optional */}
  }
  async function sync(preference,force=false){
    if(!email || busy || document.visibilityState==='hidden' || document.body.dataset.screen==='ride')return;
    busy=true;
    status.textContent='Syncing your rider data…';
    paint();
    const scanLocal=force || localChanges;
    localChanges=false;
    try{
      const run=()=>reconcile(preference,scanLocal);
      const {count,found,failures}=await (navigator.locks ? navigator.locks.request('ridge-account-sync',run) : run());
      conflicts=found;
      if(failures.length)localChanges=true;
      if(!failures.length && !found.length)lastSync=new Date();
      status.textContent=failures.length ? 'Some records are still only on this device. '+failures[0] :
        found.length ? 'Some records differ between this device and the cloud. Review them below.' :
        (count ? 'Synced '+count+' records. ' : '')+'Up to date · '+lastSync.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
    }catch(error){
      localChanges=true;
      if(error.status===401){email=null;localStorage.removeItem(marker);status.textContent='Your session expired. Sign in again to sync.';}
      else status.textContent='Cloud sync paused. Your local data is still available. '+error.message;
    }finally{busy=false;paint();}
  }
  function later(urgent=false){
    if(!email || document.body.dataset.screen==='ride')return;
    clearTimeout(timer);
    timer=setTimeout(()=>{
      // A freshly saved ride goes up straight away, even with its summary window still open.
      if(urgent===true || !document.querySelector('dialog[open]') || dialog.open)void sync();
      else later();
    },urgent===true ? 800 : 1600);
  }
  function changed(){
    localChanges=true;
    later(true);
  }
  // Fetch one ride's full data on demand (the analysis page asks when a ride only has its summary here).
  async function pull(id){
    if(!email){
      try{const session=await api('session');email=session.email;}catch{return {state:'signed-out'};}
    }
    try{
      const key='details:'+id, record=await download(key);
      if(record.restored===null)return {state:'missing'};
      const before=serialize(await rideCalendarStore.get('details',id));
      if(!await apply('details',id,before,record.restored))return {state:'error',message:'This device changed the ride meanwhile.'};
      await rideCalendarStore.put('accountSync',{id:key,revision:record.revision});
      return {state:'ok'};
    }catch(error){
      return error.status===404 ? {state:'missing'} : error.status===401 ? {state:'signed-out'} : {state:'error',message:error.message};
    }
  }
  async function check(){
    if(busy)return;
    if(location.protocol==='file:'){
      available=false;
      status.textContent='Open your Ridge Ride Spacefast site to sign in.';
      paint();
      return;
    }
    const probe=authAttempt;
    try{
      const session=await api('session');
      if(probe!==authAttempt)return;
      email=session.email;owner=Boolean(session.owner);
      available=true;
      if(email && !getFlag(deviceKey))localStorage.setItem(deviceKey,email);
      void loadRiders();
      if(email){localStorage.setItem(marker,'1');await sync();}
    }catch(error){
      if(probe!==authAttempt)return;
      email=null;
      available=error.status!==404 && error.status!==503;
      if(error.status===401){localStorage.removeItem(marker);status.textContent='Sign in to sync this device.';}
      else status.textContent=error.message;
    }finally{paint();}
  }
  by('open').addEventListener('click',()=>{dialog.showModal();if(!email)void check();});
  by('show-password').addEventListener('change',event=>{
    by('password').type=event.target.checked ? 'text' : 'password';
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy)return;
    authAttempt++;
    busy=true;
    const entered=by('email').value.trim().toLowerCase(), device=getFlag(deviceKey);
    if(device && device!==entered){
      status.textContent='This device holds '+device+'’s rides. Signing in as someone else here would mix your rides together. '+
        'Use your own phone or PC, or a different browser profile on this one.';
      busy=false;paint();return;
    }
    status.textContent=mode==='signup' ? 'Creating your account…' : 'Signing in…';
    paint();
    try{
      const password=mode==='signup' ? by('password').value : by('password').value.trim().replace(/^RIDGE_ACCOUNT_PASSWORD=/,'').trim();
      const result=await api(mode==='signup' ? 'signup' : 'login',{email:entered,password,invite:by('invite').value});
      email=result.email;owner=Boolean(result.owner);
      localStorage.setItem(marker,'1');
      localStorage.setItem(deviceKey,email);
      form.reset();
      by('password').type='password';
      mode='signin';
      void loadRiders();
    }catch(error){status.textContent=error.message;}
    finally{busy=false;paint();}
    if(email)await sync(null,true);
  });
  by('logout').addEventListener('click',async()=>{
    if(busy)return;
    busy=true;
    paint();
    try{
      await api('logout',{});
      email=null;owner=false;
      conflicts=[];
      localStorage.removeItem(marker);
      status.textContent='Signed out. Ride data is still available on this device.';
    }catch(error){status.textContent=error.message;}
    finally{busy=false;paint();}
  });
  by('password-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy)return;
    busy=true;paint();
    try{
      await api('password',{current:by('current').value,password:by('new').value});
      event.target.reset();by('password-box').open=false;
      status.textContent='Password changed. Other devices will ask you to sign in again.';
    }catch(error){status.textContent=error.message;}
    finally{busy=false;paint();}
  });
  by('reset-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy)return;
    busy=true;paint();
    try{
      const {email:rider}=await api('reset',{email:by('reset-email').value,password:by('reset-password').value});
      event.target.reset();
      status.textContent='New password set for '+rider+'. Tell them what it is; they can change it after signing in.';
    }catch(error){status.textContent=error.message;}
    finally{busy=false;paint();}
  });
  by('sync').addEventListener('click',()=>void sync(null,true));
  by('keep-local').addEventListener('click',()=>void sync('local'));
  by('keep-cloud').addEventListener('click',()=>void sync('cloud'));
  by('reload').addEventListener('click',()=>{localStorage.removeItem(reloadKey);location.reload();});
  document.addEventListener('close',later,true);
  window.addEventListener('ridge-data-saved',changed);
  window.addEventListener('storage',changed);
  window.addEventListener('online',()=>{if(email)later();else if(getFlag(marker))void check();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)later();});
  setInterval(later,120000);
  if(getFlag(marker))void check();
  paint();
  return {changed,pull,signedIn:()=>Boolean(email)};
})();
