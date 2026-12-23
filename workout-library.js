'use strict';

// Workout library: Ridge Ride's built-in catalog (workout-catalog.js, read-only, permanent IDs) plus
// your own workouts (saved, imported, coach-made) in local storage. Everything is data: adding to the
// catalog or importing a file never needs changes here or in the engine.
window.workoutLibrary=(()=>{
  const el=id=>document.getElementById('workout-'+id), dialog=el('library'), status=el('library-status');
  let editing=null, scheduled=null, launch=()=>false, ftpSource=()=>200, entries=[], tab='library', detailPlan=null, pendingImport=[];
  const folderKey='ridge-ride-workout-folders-v1', favoriteKey='ridge-ride-workout-favorites-v1', recentKey='ridge-ride-workout-recent-v1';
  const readList=key=>{try{const v=JSON.parse(localStorage.getItem(key) ?? '[]');return Array.isArray(v) ? v : [];}catch{return [];}};
  const writeList=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));window.ridgeAccount?.changed();}catch{}};
  let customFolders=readList(folderKey).filter(name=>typeof name==='string' && name.trim());
  let favorites=new Set(readList(favoriteKey).filter(id=>typeof id==='string'));
  let recent=readList(recentKey).filter(item=>item && typeof item.id==='string');
  const catalog=(typeof workoutCatalog==='undefined' ? [] : workoutCatalog);
  const categories=['Race Prep','Recovery','Endurance','Tempo','Sweet Spot','Threshold','VO2 Max','Anaerobic','Fitness Test'];
  const categoryColor={'Race Prep':'#ffb547','Recovery':'#6fc8dc','Endurance':'#7fcf8a','Tempo':'#e7cf6a','Sweet Spot':'#f0a35a','Threshold':'#e8735b',
    'VO2 Max':'#e2577f','Anaerobic':'#b77df0','Fitness Test':'#8fa7c9','Custom':'#9fb0a8'};
  const ratingNames=['','Very easy','Easy','Moderate','Hard','Very hard'];
  const isLibrary=plan=>Boolean(plan?.category && plan.id?.startsWith('rr-'));
  const make=(tag,text,cls)=>{
    const value=document.createElement(tag);
    if(text!==undefined)value.textContent=text;
    if(cls)value.className=cls;
    return value;
  };
  const button=(name,action,cls)=>{
    const value=make('button',name,cls);
    value.type='button';
    value.addEventListener('click',event=>{event.stopPropagation();action(event);});
    return value;
  };
  const folderNames=()=>[...new Map([...customFolders,coachWorkoutFolder,...entries.filter(e=>e.plan.source!=='library').map(entry=>entry.plan.folder).filter(Boolean)]
    .map(name=>[name.toLowerCase(),name])).values()].sort((a,b)=>a.localeCompare(b));
  function folderOptions(select,selected,filter=false){
    select.replaceChildren(...(filter ? [new Option('All folders','*')] : []),new Option('Unfiled',''),...folderNames().map(folder=>new Option(folder,folder)));
    const match=[...select.options].find(option=>option.value.toLowerCase()===selected?.toLowerCase());
    select.value=match?.value ?? (filter ? '*' : '');
  }
  function notice(message=''){status.textContent=message;status.hidden=!message;}
  function durationLabel(seconds){
    if(seconds<60)return seconds+' sec';
    const hours=Math.floor(seconds/3600),minutes=Math.round(seconds%3600/60);
    return hours ? hours+' h'+(minutes ? ' '+minutes+' min' : '') : minutes+' min';
  }
  const durationBand=seconds=>seconds<1800 ? 'short' : seconds<3600 ? 'medium' : seconds<5400 ? 'long' : 'extra';
  // One shape for catalog and personal workouts.
  function describe(plan){
    const blocks=expandWorkout(plan), m=workoutMetrics(plan);
    return {plan,blocks,library:isLibrary(plan),seconds:blocks.at(-1).finish,metrics:m,rating:workoutRating(plan),category:plan.category ?? 'Custom'};
  }
  const libraryEntries=catalog.map(describe);
  const findEntry=id=>libraryEntries.find(e=>e.plan.id===id) ?? entries.find(e=>e.plan.id===id);
  // A library workout as an engine plan (keeps its permanent ID).
  const keepTest=(plan,value)=>plan.test ? {...value,test:plan.test} : value;
  const asPlan=plan=>keepTest(plan,isLibrary(plan) ? validateWorkout({...plan,notes:[plan.description,plan.purpose].filter(Boolean).join(' '),
    source:'library',folder:'Ridge Ride library'}) : validateWorkout(plan));

  function saveFile(name,text,type){
    const url=URL.createObjectURL(new Blob([text],{type}));
    const link=make('a');link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const fileName=title=>title.replace(/[<>:"/\\|?*]/g,'-');
  function download(plan){saveFile(fileName(plan.title)+'.zwo',exportZwo(asPlan(plan)),'application/xml');}
  function downloadJson(plan){saveFile(fileName(plan.title)+'.json',exportNativeJson([plan]),'application/json');}

  function toggleFavorite(id){
    if(favorites.has(id))favorites.delete(id);else favorites.add(id);
    writeList(favoriteKey,[...favorites]);
    render();
    if(!el('detail').hidden && detailPlan?.id===id)showDetail(detailPlan);
  }
  function completed(plan){
    if(!plan?.id)return;
    recent=[{id:plan.id,title:plan.title,at:Date.now()},...recent.filter(item=>item.id!==plan.id)].slice(0,30);
    writeList(recentKey,recent);
  }
  function stars(rating){
    const wrap=make('span','','workout-rating');
    wrap.setAttribute('role','img');
    wrap.setAttribute('aria-label','Difficulty '+rating+' of 5: '+ratingNames[rating]);
    wrap.title=ratingNames[rating];
    for(let i=1;i<=5;i++)wrap.append(make('i','',i<=rating ? 'on' : ''));
    return wrap;
  }
  function chip(category){
    const value=make('span',category,'workout-chip');
    value.style.setProperty('--chip',categoryColor[category] ?? categoryColor.Custom);
    return value;
  }
  function card(entry){
    const {plan,blocks,seconds,metrics,rating,category,library}=entry;
    const item=make('article','','workout-card');
    item.tabIndex=0;
    item.setAttribute('aria-label',plan.title+' · open details');
    const openDetail=()=>showDetail(plan);
    item.addEventListener('click',openDetail);
    item.addEventListener('keydown',event=>{if(event.target===item && (event.key==='Enter' || event.key===' ')){event.preventDefault();openDetail();}});
    const top=make('div','','workout-card-top');
    const fav=button(favorites.has(plan.id) ? '★' : '☆',()=>toggleFavorite(plan.id),'workout-fav');
    fav.setAttribute('aria-label',(favorites.has(plan.id) ? 'Remove '+plan.title+' from' : 'Add '+plan.title+' to')+' favorites');
    fav.setAttribute('aria-pressed',String(favorites.has(plan.id)));
    top.append(chip(category),fav);
    const profile=make('div','','workout-profile');
    workoutProfile(profile,blocks);
    const facts=make('p','','workout-facts');
    facts.append(make('span',durationLabel(seconds)),stars(rating),make('span','TSS '+Math.round(metrics.tss)),make('span','IF '+metrics.if.toFixed(2)));
    const actions=make('div','','workout-actions');
    actions.append(button('Start',()=>start(plan),'primary'),button('Schedule',()=>openSchedule(plan)));
    if(!library)actions.append(button('Edit',()=>edit(plan)));
    item.append(top,make('h3',plan.title),facts,profile,actions);
    if(!library && plan.folder)item.append(make('p',plan.folder+(plan.source==='coach' ? ' · AI Coach' : ''),'workout-folder-label'));
    return item;
  }
  function visibleEntries(){
    const mine=entries.filter(e=>e.plan.source!=='library');
    const pool=tab==='library' ? libraryEntries : tab==='mine' ? mine :
      tab==='favorites' ? [...libraryEntries,...mine].filter(e=>favorites.has(e.plan.id)) :
      recent.map(item=>findEntry(item.id)).filter(Boolean);
    const terms=el('search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const category=el('filter-category').value,folder=el('filter-folder').value,time=el('filter-time').value,rating=el('filter-difficulty').value;
    const shown=pool.filter(entry=>{
      const {plan,seconds}=entry;
      const searchable=[plan.title,plan.notes,plan.description,plan.purpose,plan.category,plan.folder,plan.id].join(' ').toLowerCase();
      return (!category || entry.category===category) && (tab!=='mine' || folder==='*' || (plan.folder ?? '').toLowerCase()===folder.toLowerCase()) &&
        (!time || durationBand(seconds)===time) && (!rating || String(entry.rating)===rating) && terms.every(term=>searchable.includes(term));
    });
    if(tab==='recent')return shown;
    const compare=(a,b)=>a.plan.title.localeCompare(b.plan.title);
    const order=[...categories,'Custom'];
    const sorts={category:(a,b)=>order.indexOf(a.category)-order.indexOf(b.category) || a.seconds-b.seconds,
      newest:(a,b)=>(b.plan.createdAt ?? 0)-(a.plan.createdAt ?? 0),name:compare,shortest:(a,b)=>a.seconds-b.seconds,
      longest:(a,b)=>b.seconds-a.seconds,difficulty:(a,b)=>a.rating-b.rating,tss:(a,b)=>a.metrics.tss-b.metrics.tss};
    const sort=sorts[el('sort').value] ?? compare;
    return shown.sort((a,b)=>sort(a,b) || compare(a,b));
  }
  function render(){
    for(const item of document.querySelectorAll('#workout-tabs [data-tab]'))item.setAttribute('aria-pressed',String(item.dataset.tab===tab));
    el('filter-folder').closest('label').hidden=tab!=='mine';
    const shown=visibleEntries();
    const empty={library:'No library workouts match these filters.',mine:entries.some(e=>e.plan.source!=='library') ?
      'None of your workouts match these filters.' : 'Create a workout, ask the Coach, or import a ZWO, MRC, ERG or JSON file.',
      favorites:'Tap ☆ on any workout to keep it here.',recent:'Workouts you finish will appear here.'}[tab];
    el('count').textContent=shown.length+(shown.length===1 ? ' workout' : ' workouts');
    el('list').replaceChildren(...(shown.length ? shown.map(card) : [make('p',empty,'workout-empty')]));
  }
  async function refresh(){
    try {
      entries=(await rideCalendarStore.list('workouts')).map(describe);
      folderOptions(el('filter-folder'),el('filter-folder').value,true);
      if(!el('editor').hidden)folderOptions(el('edit-folder'),el('edit-folder').value);
    } catch {notice('Workout storage is unavailable.');}
    render();
  }
  function panel(name){
    if(!dialog.open)dialog.showModal();
    const list=name==='list';
    for(const id of ['list','filters','count','library-actions','tabs'])el(id).hidden=!list;
    el('folder-form').hidden=true;
    el('editor').hidden=name!=='editor';
    el('schedule').hidden=name!=='schedule';
    el('detail').hidden=name!=='detail';
    notice();
  }
  function open(){panel('list');void refresh();}
  function start(plan){
    if (!launch(asPlan(plan))) {notice('Go back to the ride setup screen to start a workout.');return false;}
    if (dialog.open) dialog.close();
    return true;
  }
  function openSchedule(plan){
    scheduled=plan;
    panel('schedule');
    el('schedule-title').textContent='Schedule '+plan.title;
    el('schedule-date').value=calendarDay(new Date());
    el('schedule-date').focus();
  }
  // Details: everything about one workout, with targets in watts at your FTP.
  function showDetail(plan,preview=false){
    detailPlan=plan;
    panel('detail');
    const entry=describe(plan), ftp=ftpSource();
    const {blocks,metrics,rating,seconds,category}=entry;
    const head=make('div','','workout-detail-head');
    head.append(chip(category),make('h3',plan.title),stars(rating));
    const facts=make('dl','','workout-detail-facts');
    const fact=(label,value)=>{const row=make('div');row.append(make('dt',label),make('dd',value));facts.append(row);};
    fact('Duration',durationLabel(seconds));
    fact('Difficulty',rating+'/5 · '+ratingNames[rating]);
    fact('Training stress (TSS)',String(Math.round(metrics.tss)));
    fact('Intensity factor',metrics.if.toFixed(2));
    fact('Normalized power',Math.round(metrics.np)+'% FTP · ~'+Math.round(metrics.np*ftp/100)+' W');
    fact('Your FTP',ftp+' W');
    if(isLibrary(plan))fact('Workout ID',plan.id);
    const profile=make('div','','workout-profile workout-profile-large');
    workoutProfile(profile,blocks);
    const text=make('div','','workout-detail-text');
    if(plan.description)text.append(make('p',plan.description));
    if(plan.purpose)text.append(make('p','Purpose: '+plan.purpose,'workout-purpose'));
    if(!plan.description && plan.notes)text.append(make('p',plan.notes));
    if(blocks.some(b=>b.cadence))text.append(make('p','Includes cadence targets.','workout-purpose'));
    const list=make('ol','','workout-steps');
    const pct=p=>Math.round(p)+'%', watts=p=>Math.round(p*ftp/100)+' W';
    if(plan.test?.kind==='ramp'){
      const t=plan.test;
      for(const line of ['5 min easy warm-up',Math.round(t.stepSeconds/60)+'-minute steps from '+t.startWatts+' W, +'+t.stepWatts+' W every step',
        'Keep going until you can’t hold the target (or tap End test)','FTP = '+Math.round(t.factor*100)+'% of your best 1-minute power, saved automatically','5 min cool-down'])list.append(make('li',line));
    }
    else for(const step of plan.steps){
      const line=step.kind==='free' ? durationLabel(step.duration)+' free ride (ERG off, your choice of effort)' :
        step.kind==='repeat' ? step.repeat+' × '+durationLabel(step.duration)+' at '+pct(step.start)+' ('+watts(step.start)+'), '+durationLabel(step.rest)+' easy at '+pct(step.restPower) :
        durationLabel(step.duration)+' '+workoutLabels[step.kind].toLowerCase()+' '+(step.start===step.end ? 'at '+pct(step.start)+' ('+watts(step.start)+')' :
          pct(step.start)+' → '+pct(step.end)+' ('+watts(step.start)+' → '+watts(step.end)+')');
      list.append(make('li',line+(step.cadence ? ' · '+step.cadence+' rpm' : '')));
    }
    const actions=make('div','','workout-actions');
    actions.append(button('‹ Back',()=>{pendingImport=[];open();}));
    if(preview){
      actions.append(button(pendingImport.length>1 ? 'Save all '+pendingImport.length+' to my workouts' : 'Save to my workouts',async()=>{
        try{
          const folder=el('filter-folder').value;
          for(const item of pendingImport.length ? pendingImport : [plan])await save({...item,id:undefined,source:'import',folder:folder==='*' ? '' : folder});
          pendingImport=[];tab='mine';open();notice('Imported to your workouts.');
        }catch(error){notice(error.message);}
      },'primary'));
    }else{
      actions.append(button('Start workout',()=>start(plan),'primary'),button('Schedule',()=>openSchedule(plan)),
        button(favorites.has(plan.id) ? '★ Favorite' : '☆ Favorite',()=>toggleFavorite(plan.id)));
      if(isLibrary(plan))actions.append(button('Save a copy to edit',async()=>{
        try{edit(await save({...asPlan(plan),id:undefined,source:'',folder:'',title:(plan.title+' (my copy)').slice(0,100)}));}
        catch(error){notice(error.message);}
      }));
      else actions.append(button('Edit',()=>edit(plan)));
      actions.append(button('Export ZWO',()=>download(plan)),button('Export JSON',()=>downloadJson(plan)));
    }
    el('detail').replaceChildren(head,facts,profile,text,list,actions);
  }

  function field(label,type,name,value,min,max){
    const wrapper=make('label',label), input=make('input');
    input.type=type;input.dataset.field=name;
    if (min!==undefined) input.min=String(min);
    if (max!==undefined) input.max=String(max);
    input.value=value ?? '';
    wrapper.append(input);
    return wrapper;
  }
  function addBlock(step={kind:'steady',duration:300,start:70,end:70,cadence:null}){
    const row=make('div','','workout-block'), kindLabel=make('label','Type'), kind=make('select');
    kind.dataset.field='kind';
    for(const [id,label] of [...Object.entries(workoutLabels),['repeat','Repeat']])kind.add(new Option(label,id));
    kind.value=step.kind;
    kindLabel.append(kind);
    const duration=field('Seconds','number','duration',step.duration,1,7200);
    const startField=field('Start % FTP','number','start',step.start ?? 70,10,250);
    const end=field('End % FTP','number','end',step.end ?? 70,10,250);
    const cadence=field('Cadence','number','cadence',step.cadence,20,160);
    const repeat=field('Reps','number','repeat',step.repeat ?? 3,1,40);
    const rest=field('Easy seconds','number','rest',step.rest ?? 120,1,7200);
    const restPower=field('Easy % FTP','number','restPower',step.restPower ?? 50,10,250);
    for(const item of [startField,end,restPower])item.querySelector('input').step='any';
    function update(){
      startField.hidden=kind.value==='free';
      end.hidden=!['warmup','cooldown','ramp'].includes(kind.value);
      repeat.hidden=rest.hidden=restPower.hidden=kind.value!=='repeat';
      for(const item of row.querySelectorAll('input'))item.disabled=item.closest('label').hidden;
    }
    row.append(kindLabel,duration,startField,end,cadence,repeat,rest,restPower,button('Remove',()=>row.remove()));
    kind.addEventListener('change',update);
    update();
    el('blocks').append(row);
  }
  function edit(plan){
    panel('editor');
    editing=plan ?? null;
    const selectedFilter=el('filter-folder').value;
    folderOptions(el('edit-folder'),plan?.folder ?? (selectedFilter!=='*' ? selectedFilter : ''));
    if(plan?.folder && !el('edit-folder').value)el('edit-folder').add(new Option(plan.folder,plan.folder,true,true));
    el('edit-difficulty').value=typeof plan?.difficulty==='string' ? plan.difficulty : '';
    el('name').value=plan?.title ?? '';
    el('notes').value=plan?.notes ?? '';
    el('blocks').replaceChildren();
    for(const step of plan?.steps ?? [{kind:'warmup',duration:300,start:45,end:65},{kind:'steady',duration:1200,start:75},{kind:'cooldown',duration:300,start:60,end:40}])addBlock(step);
    el('name').focus();
    void refresh();
  }
  async function save(value){
    const prior=value.id ? await rideCalendarStore.get('workouts',value.id) : null;
    const plan=validateWorkout({...value,createdAt:prior ? prior.createdAt : value.createdAt ?? Date.now()});
    if(prior)await rideCalendarStore.updateLinkedWorkout(plan,prior);
    else await rideCalendarStore.put('workouts',plan);
    return plan;
  }
  // Library workouts are scheduled under their permanent ID: a copy is kept with your workouts
  // (marked as library and hidden from "My workouts") so the calendar can open it offline.
  async function ensureStored(plan){
    if(!isLibrary(plan))return plan;
    const stored=await rideCalendarStore.get('workouts',plan.id);
    if(stored)return stored;
    const copy={...asPlan(plan),createdAt:Date.now()};
    await rideCalendarStore.put('workouts',copy);
    return copy;
  }
  async function schedule(plan,day){
    plan=await ensureStored(plan);
    validateWorkout(plan);
    const local=new Date(day+'T12:00:00');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(local.getTime()) || calendarDay(local)!==day) throw new Error('Choose a valid calendar date.');
    await rideCalendarStore.savePlan({
      id:crypto.randomUUID?.() ?? 'plan-'+Date.now()+'-'+Math.random(),kind:'plan',workoutId:plan.id,
      day,title:plan.title,minutes:Math.ceil(expandWorkout(plan).at(-1).finish/60),intensity:null,notes:plan.notes,updatedAt:Date.now()
    });
  }
  // Catalog summary for the AI coach and for sharing with an outside coach.
  function catalogSummary(){
    return catalog.map(plan=>({id:plan.id,title:plan.title,category:plan.category,minutes:plan.minutes,difficulty:plan.difficulty,
      tss:plan.tss,intensityFactor:plan.intensityFactor,normalizedPowerPercent:plan.normalizedPowerPercent,
      description:plan.description,purpose:plan.purpose}));
  }
  function stepText(step){
    const pct=p=>Math.round(p)+'%', min=seconds=>Math.round(seconds/6)/10+'min';
    return step.kind==='free' ? min(step.duration)+' free' :
      step.kind==='repeat' ? step.repeat+'x('+min(step.duration)+'@'+pct(step.start)+' / '+min(step.rest)+'@'+pct(step.restPower)+')' :
      min(step.duration)+'@'+(step.start===step.end ? pct(step.start) : pct(step.start)+'-'+pct(step.end))+(step.cadence ? ' '+step.cadence+'rpm' : '');
  }
  function exportCatalog(kind){
    const stamp=new Date().toISOString().slice(0,10);
    if(kind==='json'){saveFile('ridge-ride-workout-catalog-'+stamp+'.json',JSON.stringify({format:'ridge-ride-catalog',version:workoutCatalogVersion,
      exported:stamp,note:'Powers are % of FTP, durations in seconds. TSS, IF and NP are estimates for completing each workout as written.',workouts:catalog},null,1),'application/json');return;}
    const cell=value=>'"'+String(value ?? '').replace(/"/g,'""')+'"';
    const rows=[['id','title','category','minutes','difficulty_1to5','tss','intensity_factor','np_percent_ftp','structure','description','purpose'],
      ...catalog.map(p=>[p.id,p.title,p.category,p.minutes,p.difficulty,p.tss,p.intensityFactor,p.normalizedPowerPercent,p.steps.map(stepText).join(' | '),p.description,p.purpose])];
    saveFile('ridge-ride-workout-catalog-'+stamp+'.csv',rows.map(r=>r.map(cell).join(',')).join('\n'),'text/csv');
  }

  el('open').addEventListener('click',open);
  el('filter-folder').add(new Option('All folders','*'));
  for(const name of categories)el('filter-category').add(new Option(name,name));
  el('search').addEventListener('input',render);
  for(const id of ['filter-folder','filter-category','filter-time','filter-difficulty','sort'])el(id).addEventListener('change',render);
  for(const item of document.querySelectorAll('#workout-tabs [data-tab]'))item.addEventListener('click',()=>{tab=item.dataset.tab;render();});
  el('folder-new').addEventListener('click',()=>{el('folder-form').hidden=false;el('folder-name').value='';el('folder-name').focus();});
  el('folder-cancel').addEventListener('click',()=>{el('folder-form').hidden=true;el('folder-new').focus();});
  el('folder-form').addEventListener('submit',event=>{
    event.preventDefault();
    const name=el('folder-name').value.trim();
    if(!name || name==='*' || name.toLowerCase()==='unfiled'){notice('Choose a different folder name.');return;}
    if(folderNames().some(folder=>folder.toLowerCase()===name.toLowerCase())){notice('A folder with that name already exists.');return;}
    customFolders=[...customFolders,name];
    writeList(folderKey,customFolders);
    el('folder-form').hidden=true;tab='mine';
    folderOptions(el('filter-folder'),name,true);
    render();notice('Folder created. New workouts will be filed here.');
  });
  el('new').addEventListener('click',()=>edit());
  el('cancel').addEventListener('click',open);
  el('schedule-cancel').addEventListener('click',open);
  el('add-block').addEventListener('click',()=>addBlock());
  el('export-csv').addEventListener('click',()=>exportCatalog('csv'));
  el('export-json').addEventListener('click',()=>exportCatalog('json'));
  el('editor').addEventListener('submit',async event=>{
    event.preventDefault();
    try{
      const steps=[...el('blocks').children].map(row=>Object.fromEntries(
        [...row.querySelectorAll('[data-field]:not([disabled])')].map(input=>[input.dataset.field,
          input.tagName==='SELECT' ? input.value : input.value==='' ? null : input.valueAsNumber])));
      const plan=await save({...editing,title:el('name').value,notes:el('notes').value,steps,
        folder:el('edit-folder').value,difficulty:el('edit-difficulty').value});
      tab='mine';folderOptions(el('filter-folder'),plan.folder,true);
      el('search').value=el('filter-time').value=el('filter-difficulty').value=el('filter-category').value='';
      open();notice('Workout saved.');
    } catch(error){notice(error.message);}
  });
  // Import ZWO, MRC, ERG or Ridge Ride JSON: checked, then previewed before anything is saved.
  el('import').addEventListener('change',async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if (!file) return;
    try {
      if (file.size>2000000) throw new Error('Choose a workout file under 2 MB.');
      const text=await file.text(), ext=file.name.toLowerCase().split('.').pop();
      const list=ext==='json' ? importNativeJson(text) : ['erg','mrc'].includes(ext) || /\[COURSE DATA\]/i.test(text) ?
        [importErgMrc(text,ftpSource())] : [importZwo(text)];
      pendingImport=list;
      showDetail(list[0],true);
      if(list.length>1)notice(list.length+' workouts found · previewing the first.');
    } catch(error){notice(error.message);}
  });
  el('schedule').addEventListener('submit',async event=>{
    event.preventDefault();
    try {await schedule(scheduled,el('schedule-date').value);open();notice(scheduled.title+' added to your calendar.');}
    catch(error){notice(error.message);}
  });
  return {setLaunch(handler){launch=handler;},setFtp(source){ftpSource=source;},start,open,edit,save,schedule,download,completed,
    catalog:()=>catalog,catalogSummary,findCatalog:id=>catalog.find(plan=>plan.id===id) ?? null,ensureStored,showDetail};
})();
