'use strict';

// Race picker: choose a race, the field and how long you want to race; laps are worked out to fit.
const raceUI=(()=>{
  const el=id=>document.getElementById('race-'+id), dialog=el('dialog');
  const key='ridge-ride-race-v1';
  let host={ftp:()=>220,kg:()=>75,start:()=>false};
  let options={riders:50,level:'even',minutes:45,warmup:'rr-rce-002',coach:'voice',coachVoice:'Algenib',coachPersona:'hoops'};
  try{options={...options,...JSON.parse(localStorage.getItem(key) ?? '{}')};}catch{}
  const imperial=()=>{try{return JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units==='imperial';}catch{return false;}};
  const distance=metres=>(metres/(imperial() ? 1609.344 : 1000)).toFixed(metres<10000 ? 1 : 0)+(imperial() ? ' mi' : ' km');
  const height=metres=>Math.round(metres*(imperial() ? 3.28084 : 1))+(imperial() ? ' ft' : ' m');
  const stages=()=>typeof raceStages==='undefined' ? [] : raceStages;
  const all=()=>[...raceCourses,...stages()];
  // Distance and height along a stage track.
  function profile(route){
    if(route.table)return route.table;
    const c=route.coordinates, rad=Math.PI/180, m=111195.08, rows=[{d:0,h:c[0][2]}];
    for(let i=1;i<c.length;i++){
      const dx=(c[i][1]-c[i-1][1])*m*Math.cos(c[i][0]*rad), dz=(c[i][0]-c[i-1][0])*m;
      rows.push({d:rows.at(-1).d+Math.hypot(dx,dz),h:c[i][2]});
    }
    return route.table=rows;
  }
  function course(entry){
    if(entry.map==='stage')return {lap:entry.route.distance,ascent:entry.route.ascent};
    if(entry.map==='granite'){
      const route=graniteWorld.get().routes.find(item=>item.id===entry.course);
      return route ? {lap:route.distance,ascent:route.ascent} : null;
    }
    return {lap:entry.route.distance,ascent:entry.ascent ?? 0};
  }
  // How long a lap takes this field: the bunch rides near FTP on the front and shares the work.
  function plan(entry){
    const info=course(entry);
    if(!info)return null;
    const kg=host.kg(), cp=options.fieldWkg ? options.fieldWkg*kg : host.ftp()*(raceLevels[options.level]?.scale ?? 1);
    if(entry.map==='stage'){
      // Ride back from the finish until the time is used up: that's where your race starts.
      const rows=profile(entry.route), total=rows.at(-1).d;
      let time=0,i=rows.length-1,ascent=0;
      for(;i>0 && time<options.minutes*60;i--){
        const d=rows[i].d-rows[i-1].d, grade=d>0 ? (rows[i].h-rows[i-1].h)/d : 0;
        const v=Math.max(2.2,groupSpeedForPower(cp*(grade>.03 ? .95 : .88),grade,kg+8,grade>.04 ? .04 : .25));
        time+=d/v;ascent+=Math.max(0,rows[i].h-rows[i-1].h);
      }
      const startAt=rows[i].d<1000 ? 0 : rows[i].d;
      if(!startAt){ascent=entry.route.ascent;}
      return {lap:total-startAt,ascent,laps:1,minutes:Math.round(time/60),distance:total-startAt,startAt,total};
    }
    const flat=groupSpeedForPower(cp*.97,0,kg+8,.18)*(entry.kind==='crit' ? .85 : .95);
    const lapTime=info.lap/flat+info.ascent*(kg+8)*9.81/(cp*.92);
    const laps=entry.oneLap ? 1 : Math.max(1,Math.round(options.minutes*60/lapTime));
    return {...info,laps,minutes:Math.round(laps*lapTime/60),distance:laps*info.lap};
  }
  function render(){
    openEntry=null;
    el('riders').value=String(options.riders);
    el('level').value=options.level;
    el('minutes').value=String(options.minutes);
    el('warmup').value=options.warmup ?? '';
    const old=el('coach');
    if(old)old.closest('label').replaceWith(coachControls());
    el('level-note').textContent=raceLevels[options.level]?.note ?? '';
    const groups=[['Central Florida crits',raceCourses.filter(c=>c.map==='earth')],['Pro race finales',stages()],
      ['Granite Pass races',raceCourses.filter(c=>c.map==='granite')]];
    // Stage races open the tour screen.
    const tourCard=document.createElement('article');
    tourCard.className='race-card race-tour-card';
    const tourState=typeof ridgeTour!=='undefined' ? ridgeTour.state() : null;
    const tourDef=typeof ridgeTour!=='undefined' ? ridgeTour.defs[0] : null;
    if(tourDef){
      const head=document.createElement('div');head.className='race-card-head';
      head.append(Object.assign(document.createElement('strong'),{textContent:tourDef.name}),Object.assign(document.createElement('span'),{className:'race-kind',textContent:'3 stages'}));
      const go=Object.assign(document.createElement('button'),{type:'button',className:'primary',
        textContent:tourState && !tourState.done ? (tourState.career ? 'Career tour in progress' : 'Continue · Stage '+(tourState.stage+1)) : 'Open'});
      go.addEventListener('click',()=>{dialog.close();ridgeTour.open();});
      tourCard.append(head,Object.assign(document.createElement('p'),{className:'race-blurb',textContent:tourDef.blurb+' Yellow, green and polka-dot jerseys.'}),go);
    }
    el('list').replaceChildren(...(tourDef ? [Object.assign(document.createElement('h3'),{textContent:'Stage races',className:'race-section'}),tourCard] : []),
      ...groups.flatMap(([title,list])=>[
      Object.assign(document.createElement('h3'),{textContent:title,className:'race-section'}),
      ...list.map(entry=>{
        const info=plan(entry);
        const card=document.createElement('article');
        card.className='race-card';
        card.dataset.kind=entry.kind;
        const head=document.createElement('div');head.className='race-card-head';
        head.append(Object.assign(document.createElement('strong'),{textContent:entry.name}),
          Object.assign(document.createElement('span'),{className:'race-kind',textContent:entry.kind==='crit' ? 'Crit' : 'Road race'}));
        const facts=document.createElement('p');facts.className='race-facts';
        facts.textContent=info ? [entry.place,(info.laps>1 ? info.laps+' laps of '+distance(info.lap) :
          info.startAt ? 'final '+distance(info.distance)+' of '+distance(info.total) : distance(info.lap)),
          info.ascent>15 ? height(info.laps>1 ? info.ascent*info.laps : info.ascent)+' climbing' : entry.map==='earth' ? '' : 'flat',
          '≈ '+info.minutes+' min'].filter(Boolean).join(' · ') : entry.place;
        const blurb=Object.assign(document.createElement('p'),{className:'race-blurb',textContent:entry.blurb});
        if(entry.facts)blurb.prepend(Object.assign(document.createElement('b'),{textContent:entry.facts+'. '}));
        // Open the route first: see it, then race it or just ride it.
        const go=Object.assign(document.createElement('button'),{type:'button',className:'primary',textContent:'Open'});
        go.addEventListener('click',event=>{event.stopPropagation();detail(entry);});
        card.addEventListener('click',()=>detail(entry));
        card.tabIndex=0;
        card.addEventListener('keydown',event=>{if(event.key==='Enter')detail(entry);});
        card.append(head,facts,blurb,go);
        return card;
      })
    ]));
  }
  // ---------- One route, opened ----------
  // The shape of the course, from whatever the route carries: map points, coordinates or the road graph.
  function shape(entry){
    if(entry.route?.coordinates){
      const c=entry.route.coordinates, rad=Math.PI/180, lat0=c[0][0];
      return c.map(p=>[p[1]*111320*Math.cos(lat0*rad),-p[0]*110540]);
    }
    if(entry.route?.points)return entry.route.points.map(p=>[p[0],p[1]]);
    if(entry.map==='granite'){
      try{
        const route=graniteWorld.get()?.routes.find(r=>r.id===entry.course);
        const out=[];
        for(const edge of route?.edges ?? [])for(let m=0;m<=edge.length;m+=Math.max(8,edge.length/30)){const q=edge.at(m);out.push([q.x,q.z]);}
        return out;
      }catch{return [];}
    }
    return [];
  }
  function mapSvg(entry){
    const pts=shape(entry);
    if(pts.length<2)return null;
    const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);
    const [x0,x1,z0,z1]=[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)];
    const size=Math.max(x1-x0,z1-z0) || 1, W=320, H=220, pad=14, k=Math.min((W-2*pad)/(x1-x0 || 1),(H-2*pad)/(z1-z0 || 1));
    const ox=(W-(x1-x0)*k)/2, oz=(H-(z1-z0)*k)/2;
    const d=pts.map((p,i)=>(i ? 'L' : 'M')+((p[0]-x0)*k+ox).toFixed(1)+' '+((p[1]-z0)*k+oz).toFixed(1)).join(' ');
    const start=pts[0], end=pts.at(-1);
    const dot=(p,cls)=>'<circle class="'+cls+'" cx="'+((p[0]-x0)*k+ox).toFixed(1)+'" cy="'+((p[1]-z0)*k+oz).toFixed(1)+'" r="5"/>';
    void size;
    return '<svg viewBox="0 0 '+W+' '+H+'" class="race-route-map" role="img" aria-label="Route map"><path d="'+d+'"/>'+dot(end,'finish')+dot(start,'start')+'</svg>';
  }
  function profileSvg(entry,info){
    const c=entry.route?.coordinates;
    if(!c || c.length<2 || c[0].length<3)return null;
    const rad=Math.PI/180, d=[0];
    for(let i=1;i<c.length;i++)d.push(d[i-1]+Math.hypot((c[i][1]-c[i-1][1])*111320*Math.cos(c[i][0]*rad),(c[i][0]-c[i-1][0])*110540));
    const from=info?.startAt ?? 0, total=d.at(-1);
    const rows=c.map((p,i)=>[d[i],p[2]]).filter(r=>r[0]>=from);
    const lo=Math.min(...rows.map(r=>r[1])), hi=Math.max(...rows.map(r=>r[1])), W=320, H=90;
    const x=v=>((v-from)/((total-from) || 1)*W).toFixed(1), y=v=>(H-6-(v-lo)/((hi-lo) || 1)*(H-14)).toFixed(1);
    const line=rows.map((r,i)=>(i ? 'L' : 'M')+x(r[0])+' '+y(r[1])).join(' ');
    return '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" class="race-route-profile" role="img" aria-label="Elevation profile"><path class="fill" d="'+line+' L'+W+' '+H+' L0 '+H+' Z"/><path d="'+line+'"/></svg>';
  }
  let openEntry=null;
  function detail(entry){
    openEntry=entry;
    const info=plan(entry);
    const box=document.createElement('section');box.className='race-detail';
    const back=Object.assign(document.createElement('button'),{type:'button',className:'race-back',textContent:'‹ All races'});
    back.addEventListener('click',()=>{openEntry=null;render();});
    const title=Object.assign(document.createElement('h3'),{textContent:entry.name});
    const facts=Object.assign(document.createElement('p'),{className:'race-facts',textContent:info ? [entry.place,
      info.laps>1 ? info.laps+' laps of '+distance(info.lap) : info.startAt ? 'final '+distance(info.distance)+' of '+distance(info.total) : distance(info.lap),
      info.ascent>15 ? height(info.laps>1 ? info.ascent*info.laps : info.ascent)+' climbing' : '','≈ '+info.minutes+' min'].filter(Boolean).join(' · ') : entry.place});
    const blurb=Object.assign(document.createElement('p'),{className:'race-blurb',textContent:entry.blurb});
    if(entry.facts)blurb.prepend(Object.assign(document.createElement('b'),{textContent:entry.facts+'. '}));
    const visuals=document.createElement('div');visuals.className='race-detail-visuals';
    const map=mapSvg(entry), profile=profileSvg(entry,info);
    if(map)visuals.insertAdjacentHTML('beforeend',map);
    if(profile)visuals.insertAdjacentHTML('beforeend',profile);
    const field=Object.assign(document.createElement('p'),{className:'race-detail-field',
      textContent:'Race: '+options.riders+' riders · '+(raceLevels[options.level]?.label ?? 'Matched')+' field · your coach on the radio'});
    const actions=document.createElement('div');actions.className='race-detail-actions';
    const warm={'rr-rce-001':10,'rr-rce-002':15,'rr-rce-003':20}[options.warmup];
    const race=Object.assign(document.createElement('button'),{type:'button',className:'primary',textContent:warm ? 'Warm up '+warm+' min, then race' : 'Race it'});
    race.addEventListener('click',()=>start(entry));
    const ride=Object.assign(document.createElement('button'),{type:'button',textContent:'Ride it (no race)'});
    ride.addEventListener('click',()=>start(entry,{free:true}));
    actions.append(race,ride);
    box.append(back,title,facts,visuals,blurb,field,actions);
    el('list').replaceChildren(box);
    el('list').scrollTop=0;
    box.scrollIntoView?.({block:'start'});
  }
  async function start(entry,{free=false}={}){
    const info=plan(entry);
    if(!info)return;
    const seed=Math.floor(Math.random()*1e9);
    const race={id:entry.id+':'+seed,name:entry.name,map:entry.map,kind:entry.kind,course:entry.course,route:entry.route,
      laps:info.laps,lapLength:info.lap,distance:info.distance,startAt:info.startAt ?? 0,riders:options.riders,level:options.level,seed,free,
      warmup:free ? null : options.warmup || null};
    el('status').textContent=free ? 'Opening the route…' : 'Heading to the start line…';
    try{
      if(await host.start(race))dialog.close();
      else el('status').textContent='Couldn’t start this race. Go back to the home screen and try again.';
    }catch(error){el('status').textContent=error.message;}
  }
  function setCoach(value){
    options.coach=['voice','device','text','off'].includes(value) ? value : 'voice';
    try{localStorage.setItem(key,JSON.stringify(options));}catch{}
  }
  function setVoice(value){
    options.coachVoice=coachVoice.voices.some(([id])=>id===value) ? value : 'Fenrir';
    try{localStorage.setItem(key,JSON.stringify(options));}catch{}
  }
  // The coach radio controls (race picker and Career page): how he talks, which voice, and a sample.
  function coachControls(){
    const box=document.createElement('div');box.className='coach-radio-controls';
    const mode=document.createElement('select'), voice=document.createElement('select'), persona=document.createElement('select');
    for(const [value,info] of Object.entries(coachVoice.personas))persona.append(Object.assign(document.createElement('option'),{value,textContent:info.label}));
    persona.value=options.coachPersona ?? 'hoops';
    coachVoice.setPersona(persona.value);
    persona.addEventListener('change',()=>{
      options.coachPersona=persona.value;coachVoice.setPersona(persona.value);
      // Each personality has a voice that suits it; you can still pick another.
      options.coachVoice=coachVoice.personas[persona.value].voice;voice.value=options.coachVoice;
      try{localStorage.setItem(key,JSON.stringify(options));}catch{}
    });
    for(const [value,text] of [['voice','Real voice (Gemini) and text'],['device','Phone voice and text'],['text','Text only'],['off','Off']])
      mode.append(Object.assign(document.createElement('option'),{value,textContent:text}));
    for(const [value,text] of coachVoice.voices)voice.append(Object.assign(document.createElement('option'),{value,textContent:text}));
    mode.value=options.coach ?? 'voice';voice.value=options.coachVoice ?? 'Algenib';
    const note=document.createElement('small');note.className='coach-radio-note';
    const hear=Object.assign(document.createElement('button'),{type:'button',textContent:'Hear the coach'});
    const sync=()=>{voice.disabled=persona.disabled=mode.value!=='voice';hear.disabled=mode.value==='text' || mode.value==='off';};
    mode.addEventListener('change',()=>{setCoach(mode.value);sync();});
    voice.addEventListener('change',()=>setVoice(voice.value));
    hear.addEventListener('click',async()=>{
      note.textContent='Recording a sample…';
      const how=mode.value==='device' ? (coachVoice.say({text:'Hey! It’s your coach. Stay on the wheels, and when I say go, you go!',priority:2},'device'),'device') :
        await coachVoice.preview(voice.value,host?.name?.() ?? '');
      note.textContent=how==='voice' ? '✓ That’s the real Gemini voice. Lines he’s said before play instantly next time.' :
        mode.value==='device' ? 'That’s your device’s own voice (the same whichever voice is picked).' :
        '⚠ Not the real voice yet, that was your device’s voice. Reason: '+(coachVoice.lastError() || 'the Coach isn’t connected on this device. Open Coach → Settings, paste your token, tick “Remember the token on this device” and save.');
      note.dataset.state=how;
    });
    const row=(label,control)=>{const l=document.createElement('label');l.append(Object.assign(document.createElement('span'),{textContent:label}),control);return l;};
    box.append(row('Coach radio',mode),row('Coach style',persona),row('Coach voice',voice),hear,note);
    sync();
    return box;
  }
  for(const [id,field,parse] of [['riders','riders',Number],['level','level',String],['minutes','minutes',Number],['warmup','warmup',String]]){
    el(id).addEventListener('change',()=>{
      options[field]=parse(el(id).value);
      try{localStorage.setItem(key,JSON.stringify(options));}catch{}
      // Changing a setting while a route is open keeps it open (its times and button update).
      if(openEntry)detail(openEntry);else render();
    });
  }
  // Career races: the career sets the field, the length and who's racing.
  async function startWith(entry,extra){
    const saved=options;
    options={...options,riders:extra.riders,minutes:extra.minutes,fieldWkg:extra.fieldWkg,level:extra.level ?? options.level};
    const info=plan(entry);
    options=saved;
    if(!info)return false;
    const seed=Math.floor(Math.random()*1e9);
    return host.start({id:entry.id+':'+seed,name:extra.career?.name ?? extra.name ?? entry.name,map:entry.map,kind:entry.kind,course:entry.course,route:entry.route,
      laps:info.laps,lapLength:info.lap,distance:info.distance,startAt:info.startAt ?? 0,riders:extra.riders,level:extra.level ?? 'even',seed,
      fieldWkg:extra.fieldWkg,roster:extra.roster,team:extra.team,career:extra.career,tour:extra.tour ?? null,courseId:entry.id,
      warmup:options.warmup || null});
  }
  return {bind(value){host=value;},startWith,options:()=>({...options}),coachMode:()=>options.coach ?? 'voice',coachVoiceName:()=>options.coachVoice ?? 'Algenib',coachPersona:()=>options.coachPersona ?? 'hoops',coachControls,setCoach,open(){el('status').textContent='';render();if(!dialog.open)dialog.showModal();},close(){dialog.close();}};
})();
