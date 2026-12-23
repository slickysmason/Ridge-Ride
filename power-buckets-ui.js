'use strict';

const bucketTraining=(()=>{
  const el=id=>document.getElementById('buckets-'+id);
  const storage='ridge-power-buckets-v1';
  const keys=powerBuckets.keys;
  const read=()=>{try{return JSON.parse(localStorage.getItem(storage)) ?? {};}catch{return {};}};
  let prefs={preset:'endurance',minutes:60,audio:false,show:true,...read()}, session=null, clock=0, records={}, ftp=()=>180, selected=false;
  let listened=false;
  const label=key=>powerBuckets.labels[key];
  const time=value=>Math.floor(Math.ceil(value)/60)+':'+String(Math.ceil(value)%60).padStart(2,'0');
  const date=()=>calendarDay(new Date());
  const save=()=>{try{localStorage.setItem(storage,JSON.stringify(prefs));ridgeAccount.changed();}catch{}};
  const field=()=>powerBuckets.config({...prefs,ftp:ftp(),records});
  const inputs=()=>Object.fromEntries(keys.map(key=>[key,el('goal-'+key).valueAsNumber]));
  function form({reset=false}={}){
    el('preset').value=prefs.preset;
    el('minutes').value=prefs.minutes;
    el('audio').checked=prefs.audio;
    const profile=powerBuckets.config({...prefs,ftp:ftp(),targets:reset ? null : prefs.targets});
    for(const key of keys){
      const allowed=powerBuckets.presets[prefs.preset].rates[keys.indexOf(key)]>0;
      el('goal-'+key).disabled=!allowed;
      el('goal-'+key).value=profile.targets[key];
      el('goal-'+key).max=prefs.minutes*2;
    }
    el('ftp').textContent='Rider FTP '+ftp()+' W';
  }
  async function trainingHistory(){
    const [rides,settings]=await Promise.all([trainingMetrics.activities(),trainingMetrics.settings()]);
    const today=date(),recent=rides.filter(ride=>ride.day>=trainingMetrics.shifted(today,-90));
    records=Object.fromEntries(Object.entries(trainingMetrics.bests(recent)).map(([key,value])=>[key,value.watts]));
    const load=trainingMetrics.load(rides,today,settings.ctl,settings.atl).at(-1);
    return load;
  }
  function edit(){
    el('status').textContent='';
    form();
    el('dialog').returnValue='';
    el('dialog').showModal();
    void trainingHistory().catch(()=>{});
  }
  function clear(){
    selected=false;session=null;clock=0;paint();
  }
  function reset(){
    session=selected ? new powerBuckets.Session(field()) : null;
    clock=0;paint();
  }
  function choose(){
    selected=true;reset();
  }
  function speak(text){
    if(!prefs.audio || !listened || !window.speechSynthesis || window.speechSynthesis.speaking)return;
    const cue=new SpeechSynthesisUtterance(text);
    cue.rate=1.08;
    window.speechSynthesis.speak(cue);
  }
  function advance(dt,watts){
    if(!session)return;
    clock+=dt;
    if(clock<1)return;
    const cues=[];
    while(clock>=1){cues.push(...session.step(watts));clock--;}
    paint();
    if(cues.length)speak(cues.at(-1));
  }
  function paint(){
    el('hud').hidden=!session || !prefs.show;
    el('guidance').hidden=!session;
    if(!session)return;
    const guide=session.recommend(), scores=session.result();
    el('state').textContent=guide.state;
    el('target').textContent=guide.target===null ? '—' : guide.target+' W';
    el('range').textContent=guide.range ? guide.range.join('–')+' W range' : 'Target power';
    el('timing').textContent=guide.state==='Ready' ? 'Optional '+time(guide.duration)+' effort at '+guide.next.join('–')+' W' :
      guide.state==='Recover' ? time(guide.recovery)+' recovery left' :
        guide.duration ? time(guide.duration)+' suggested' : '';
    el('eta').textContent=guide.state==='Finished' ? 'Training complete' :
      time(guide.remaining)+' left'+(guide.eta ? ' · '+time(guide.eta)+' estimated for remaining targets' : '');
    for(const key of keys){
      const bar=el('fill-'+key), goal=scores.targets[key], percent=scores.completion[key] ?? 0;
      const remaining=goal ? scores.remaining[key].toFixed(1) : null;
      bar.style.setProperty('--fill',percent+'%');
      bar.toggleAttribute('data-inactive',!goal);
      bar.setAttribute('role','img');
      bar.setAttribute('aria-label',label(key)+ (remaining===null ? ', no target' : ', '+remaining+' points left'));
      el('total-'+key).textContent=remaining ?? '—';
    }
    el('push').hidden=guide.state!=='Ready';
    el('skip').hidden=!['Ready','Push'].includes(guide.state);
    el('hud-toggle').checked=prefs.show;
  }
  function show(value,eligible){
    if(value && eligible && !session)choose();
    prefs.show=value;save();paint();
  }
  function loadPrescription(value){
    prefs={...prefs,...value};
    delete prefs.ftp;
    save();
  }
  el('form').addEventListener('submit',event=>{
    event.preventDefault();
    try{
      const configured=powerBuckets.config({...prefs,ftp:ftp(),preset:el('preset').value,minutes:el('minutes').valueAsNumber,targets:inputs()});
      loadPrescription({...configured,audio:el('audio').checked,show:true});
      listened=true;
      el('dialog').close('apply');
    }catch(error){el('status').textContent=error.message;}
  });
  for(const input of ['preset','minutes'])el(input).addEventListener('change',()=>{
    if(!el('minutes').checkValidity())return;
    prefs={...prefs,preset:el('preset').value,minutes:el('minutes').valueAsNumber,easy:false,targets:null};
    form({reset:true});
  });
  el('calendar').addEventListener('click',async()=>{
    const day=date(),planned=(await rideCalendarStore.list('plans')).filter(plan=>plan.day===day && plan.workoutId);
    const workouts=await Promise.all(planned.map(plan=>rideCalendarStore.get('workouts',plan.workoutId)));
    const workout=workouts.find(Boolean);
    if(!workout){el('status').textContent='There is no structured workout on today’s calendar.';return;}
    const blocks=expandWorkout(workout);
    prefs={...prefs,preset:powerBuckets.fromWorkout(blocks),minutes:Math.min(360,Math.max(10,Math.ceil(blocks.at(-1).finish/60))),easy:false,targets:null};
    form({reset:true});
    el('status').textContent='Targets based on '+workout.title+'.';
  });
  el('workload').addEventListener('click',async()=>{
    try{
      const current=await trainingHistory();
      if(!current){el('status').textContent='No prior measured training load is available.';return;}
      const filtered=current.form < -12 || current.fatigue>current.fitness+15;
      prefs={...prefs,preset:filtered ? 'recovery' : 'endurance',easy:filtered,targets:null};
      form({reset:true});
      el('status').textContent=filtered ? 'Recent load favors a recovery ride.' : 'Recent load supports an endurance ride.';
    }catch{el('status').textContent='Training load could not be read.';}
  });
  el('coach').addEventListener('click',async()=>{
    const prescription=await coachingData.get('buckets-'+date());
    if(!prescription){el('status').textContent='No approved Power Buckets plan for today. Ask the Coach to prescribe one.';return;}
    prefs={...prefs,...prescription.value};
    form();
    el('status').textContent='Today’s approved Coach targets loaded.';
  });
  for(const key of ['push','skip','extend'])el(key).addEventListener('click',()=>{
    listened=true;session?.command(key);paint();
  });
  const describe=result=>keys.map(key=>[
    label(key),result.scores[key].toFixed(1)+' / '+result.targets[key].toFixed(1)+' points'+
      (result.completion?.[key]!=null ? ' · '+result.completion[key]+'%' : ''),
    Math.floor(result.zoneSeconds[key]/60)+'m '+result.zoneSeconds[key]%60+'s · '+result.energy[key].toFixed(1)+' kJ'
  ]);
  function resultView(parent,result){
    parent.hidden=!result;
    parent.replaceChildren();
    if(!result)return;
    const add=(tag,message)=>{const node=document.createElement(tag);node.textContent=message;parent.append(node);};
    add('h4','Power Buckets');
    if(result.external)add('p','Linked Windows overlay session');
    for(const row of describe(result))add('p',row.join(' · '));
    add('p','Easy spinning '+time(result.zoneSeconds.easy)+' · '+result.energy.easy.toFixed(1)+' kJ');
    add('p','Time in suggested range '+(result.compliance===null ? '—' : Math.round(result.compliance*100)+'%')+
      ' · '+time(result.seconds)+' recorded of '+time(result.plannedSeconds)+' planned');
  }
  function externalSession(data){
    const {result,startedAt,endedAt,id}=data ?? {};
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id ?? '') ||
      !Number.isSafeInteger(startedAt) || !Number.isSafeInteger(endedAt) || !(startedAt>0) || !(endedAt>startedAt) ||
      endedAt-startedAt>24*3600000 || result?.version!==1 || !powerBuckets.presets[result.preset] ||
      !Number.isFinite(result.seconds) || !(result.seconds>0 && result.seconds<=21600) ||
      !Number.isFinite(result.plannedSeconds) || !(result.plannedSeconds>=600 && result.plannedSeconds<=21600) ||
      !(result.compliance===null || Number.isFinite(result.compliance) && result.compliance>=0 && result.compliance<=1))
      throw new Error('This file is not a valid Power Buckets session.');
    const row=(name,fields,max)=>{
      const values={};
      for(const field of fields){
        const value=result[name]?.[field];
        if(!Number.isFinite(value) || value<0 || value>max)throw new Error('The session contains an invalid '+name+' value.');
        values[field]=value;
      }
      return values;
    };
    const zoneSeconds=row('zoneSeconds',[...keys,'easy'],21600);
    if(Object.values(zoneSeconds).some(value=>!Number.isInteger(value)) ||
      Object.values(zoneSeconds).reduce((a,b)=>a+b,0)!==result.seconds)throw new Error('The session duration does not match its bucket data.');
    return {id,startedAt,endedAt,result:{version:1,preset:result.preset,seconds:result.seconds,plannedSeconds:result.plannedSeconds,
      finished:result.finished===true,compliance:result.compliance,targets:row('targets',keys,720),scores:row('scores',keys,1600),
      zoneSeconds,energy:row('energy',[...keys,'easy'],76000),
      completion:Object.fromEntries(keys.map(key=>{
        const value=result.completion?.[key];
        return [key,Number.isInteger(value) && value>=0 && value<=100 ? value : null];
      }))}};
  }
  el('overlay-import').addEventListener('change',async event=>{
    const file=event.target.files[0];
    if(!file)return;
    try{
      if(file.size>64000)throw new Error('Choose a Power Buckets session JSON file under 64 KB.');
      const session=externalSession(JSON.parse(await file.text()));
      if(!await rideCalendarStore.get('bucketSessions',session.id))await rideCalendarStore.put('bucketSessions',session);
      const result=await rideCalendarStore.reconcileBuckets();
      el('overlay-status').textContent=result.linked ? 'Linked to a completed ride in Calendar.' : result.pending ?
        'Session saved. It will link once a unique matching ride is imported.' : 'This session is already linked.';
      window.dispatchEvent(new Event('ridge-buckets-linked'));
    }catch(error){el('overlay-status').textContent=error.message;}
    finally{event.target.value='';}
  });
  window.addEventListener('ridge-import-complete',()=>void rideCalendarStore.reconcileBuckets().then(result=>{
    if(result.linked)window.dispatchEvent(new Event('ridge-buckets-linked'));
  }).catch(()=>{}));
  return {edit,clear,reset,choose,advance,show,resultView,enabled:()=>selected,bind:read=>{ftp=read;},
    result:()=>session?.measured ? session.result() : null};
})();
