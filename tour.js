'use strict';

// Stage races: three days, one field, one clock. Every stage's time adds up on the general
// classification (GC); the yellow jersey leads it. Green is for points at the stage finishes, polka
// dots for the climbers' points at the top of categorised climbs. Riders who finish together get the
// same time (gaps under a second), and the first three on each stage get time bonuses.
// A tour can be ridden on its own (from the race picker) or as part of your career.
const tourDefs=[
  {id:'ridgeline-mini',name:'Ridgeline Mini Tour',blurb:'Three days: a fast crit, a hilly road race, then a summit finish on Alpe d’Huez.',
    stages:[{course:'crit-sanford',title:'Sanford Crit'},{course:'granite-foothills',title:'Foothill Flyer'},{course:'stage-alpe',title:'Alpe d’Huez'}]}
];
const tourBonuses=[10,6,4];
const tourGreen=[25,20,16,14,12,10,8,6,4,2];
const tourKomCats=[
  {cat:'HC',min:500,points:[20,15,12,10,8,6,4,2]},{cat:'Cat 1',min:250,points:[10,8,6,4,2,1]},
  {cat:'Cat 2',min:120,points:[5,3,2,1]},{cat:'Cat 3',min:50,points:[2,1]},{cat:'Cat 4',min:20,points:[1]}
];
const tourJerseys={yellow:{label:'Yellow',color:0xffd21f,css:'#ffd21f'},green:{label:'Green',color:0x22c55e,css:'#22c55e'},kom:{label:'Polka dot',color:0xf4f4f4,css:'#ffffff'}};

const ridgeTour=(()=>{
  const key='ridge-ride-tour-v1';
  const el=id=>document.getElementById('tour-'+id);
  let state=null, host={name:()=>'You'};
  try{state=JSON.parse(localStorage.getItem(key) ?? 'null');}catch{state=null;}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(state));}catch{}};
  const def=()=>tourDefs.find(t=>t.id===state?.tour) ?? tourDefs[0];
  const entryFor=id=>[...raceCourses,...(typeof raceStages==='undefined' ? [] : raceStages)].find(item=>item.id===id);
  const fmt=seconds=>{const s=Math.round(Math.abs(seconds)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;
    return (h ? h+':'+String(m).padStart(2,'0') : m)+':'+String(r).padStart(2,'0');};
  const ordinal=n=>{const v=n%100;return n+(['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th');};

  // ---------- Starting a tour ----------
  // On its own: a field generated once and kept for all three stages.
  function soloRoster(seed,count){
    const rnd=raceRandom(seed), used=new Set();
    return Array.from({length:count-1},(_,i)=>{
      let name;
      do name=raceFirst[Math.floor(rnd()*raceFirst.length)]+' '+raceLast[Math.floor(rnd()*raceLast.length)];while(used.has(name) && used.size<800);
      used.add(name);
      const team=raceTeams[1+i%(raceTeams.length-1)];
      const type=rnd()<.25 ? 'sprinter' : rnd()<.4 ? 'climber' : 'rouleur';
      return {id:'t'+i,name,team:team[0],color:team[1],type,kg:Math.round(58+rnd()*24),z:(rnd()+rnd()+rnd()-1.5)*1.25};
    });
  }
  function start(tourId,{career=null}={}){
    const seed=Math.floor(Math.random()*1e9), t=tourDefs.find(d=>d.id===tourId) ?? tourDefs[0];
    const options=career ?? {riders:raceUI.options().riders,minutes:raceUI.options().minutes,level:raceUI.options().level};
    const roster=career ? career.roster : soloRoster(seed,options.riders);
    state={version:1,tour:t.id,seed,stage:0,started:Date.now(),career:career ? {levelName:career.levelName} : null,
      riders:Math.min(options.riders ?? roster.length+1,roster.length+1),minutes:options.minutes,level:options.level ?? 'even',
      fieldWkg:career?.fieldWkg ?? null,team:career?.team ?? null,roster,
      gc:{},green:{},kom:{},stages:[],done:false};
    save();
  }
  function abandon(){state=null;try{localStorage.removeItem(key);}catch{}render();}

  // ---------- The standings ----------
  const nameOf=id=>id==='you' ? host.name() : state.roster.find(r=>r.id===id)?.name ?? id;
  const teamOf=id=>id==='you' ? (state.team?.name ?? raceTeams[0][0]) : state.roster.find(r=>r.id===id)?.team ?? '';
  function table(kind){
    const scores=state[kind], ids=Object.keys(scores);
    // GC: least time first (riders who abandoned a stage fall to the bottom); points: most first.
    return ids.sort((a,b)=>kind==='gc' ? scores[a]-scores[b] : scores[b]-scores[a] || (state.gc[a] ?? 1e9)-(state.gc[b] ?? 1e9))
      .map((id,i)=>({id,place:i+1,value:scores[id]}));
  }
  function holders(){
    const out={};
    for(const kind of ['gc','green','kom']){
      const top=table(kind)[0];
      if(top && (kind==='gc' || top.value>0))out[kind==='gc' ? 'yellow' : kind]=top.id;
    }
    return out;
  }
  // Each rider's jersey for the next stage (a rider leading two classifications wears the more important one).
  function jerseysFor(){
    const h=holders(), worn={};
    for(const jersey of ['yellow','green','kom'])if(h[jersey] && !worn[h[jersey]])worn[h[jersey]]=jersey;
    return worn;
  }

  // ---------- Riding a stage ----------
  function stageEntry(index=state.stage){
    const stage=def().stages[index];
    return stage ? entryFor(stage.course) : null;
  }
  async function rideStage(){
    if(!state || state.done)return false;
    const entry=stageEntry();
    if(!entry)return false;
    const worn=jerseysFor();
    const roster=state.roster.map(r=>worn[r.id] ? {...r,jersey:worn[r.id]} : r);
    const tour={id:state.tour,stage:state.stage,count:def().stages.length,name:def().name,you:worn.you ?? null,
      gcPlace:state.stages.length ? table('gc').findIndex(r=>r.id==='you')+1 : null,
      gcGap:state.stages.length ? (state.gc.you ?? 0)-(table('gc')[0]?.value ?? 0) : null};
    const title=def().name+' · Stage '+(state.stage+1)+': '+def().stages[state.stage].title;
    let career=null;
    if(state.career && typeof ridgeCareer!=='undefined')career=ridgeCareer.stageCareer(entry,title);
    el('status').textContent='Heading to the start line…';
    const ok=await raceUI.startWith(entry,{riders:state.riders,minutes:state.minutes,fieldWkg:state.fieldWkg,roster,team:state.team,
      level:state.level,career,tour,name:title});
    if(ok)el('dialog').close();
    else el('status').textContent='Couldn’t start this stage. Go back to the home screen and try again.';
    return ok;
  }
  // Climbs that count for the polka-dot jersey on this stage, from the coach's reading of the course.
  function komMarks(race,course){
    const climbs=[...(course?.climbs ?? [])].filter(c=>tourKomCats.some(k=>c.gain>=k.min));
    const keep=climbs.sort((a,b)=>b.gain-a.gain).slice(0,6).sort((a,b)=>a.to-b.to);
    return keep.map(c=>{
      const cat=tourKomCats.find(k=>c.gain>=k.min);
      const summit=race.length-c.to<400;
      return {at:race.start+Math.min(c.to,race.length-1),cat:cat.cat,points:cat.points.map(p=>summit ? p*2 : p),summit,order:[]};
    });
  }
  // Every rider's time for the stage: those still racing when you finish are timed from where they are.
  function stageTimes(race){
    const rows=race.results.map(r=>({id:r.you ? 'you' : r.bot?.id,time:r.time}));
    for(const bot of race.bots){
      if(rows.some(r=>r.id===bot.id) || !bot.id)continue;
      const togo=race.togo(bot.distance);
      rows.push({id:bot.id,time:race.time+togo/Math.max(2.5,bot.speed || 5)*(bot.dropped ? 1.05 : 1)});
    }
    rows.sort((a,b)=>a.time-b.time);
    // Same group, same time: a gap of under a second doesn't split a group.
    let groupTime=rows[0]?.time ?? 0, prev=groupTime;
    for(const row of rows){
      if(row.time-prev>=1)groupTime=row.time;
      prev=row.time;
      row.gc=groupTime;
    }
    return rows;
  }
  // You crossed the line: score the stage and move the tour on.
  function finished(race,entry){
    if(!state || !entry?.tour || entry.tour.stage!==state.stage || race.tourScored)return null;
    race.tourScored=true;
    const rows=stageTimes(race), winner=rows[0]?.gc ?? 0;
    const kind=typeof ridgeCareer!=='undefined' ? ridgeCareer.courseKind(entry) : 'flat';
    const greenScale=kind==='uphill' ? .6 : kind==='hilly' ? .8 : 1;
    rows.forEach((row,i)=>{
      state.gc[row.id]=(state.gc[row.id] ?? 0)+row.gc-(tourBonuses[i] ?? 0);
      state.green[row.id]=(state.green[row.id] ?? 0)+Math.round((tourGreen[i] ?? 0)*greenScale);
      state.kom[row.id]=state.kom[row.id] ?? 0;
    });
    for(const mark of race.komMarks ?? [])mark.order.forEach((rider,i)=>{
      const id=rider.you ? 'you' : rider.id;
      if(id)state.kom[id]=(state.kom[id] ?? 0)+(mark.points[i] ?? 0);
    });
    const you=rows.findIndex(r=>r.id==='you')+1;
    const result={stage:state.stage,course:entry.id,title:def().stages[state.stage].title,place:you,field:rows.length,
      winner:rows[0]?.id,gap:you ? rows[you-1].gc-winner : null,kom:(race.komMarks ?? []).map(m=>({cat:m.cat,first:m.order[0] ? (m.order[0].you ? 'you' : m.order[0].id) : null}))};
    state.stages.push(result);
    state.stage++;
    state.done=state.stage>=def().stages.length;
    save();
    return summary(result);
  }
  function summary(result){
    const gc=table('gc'), you=gc.find(r=>r.id==='you'), lead=gc[0], h=holders();
    const lines=[];
    lines.push('Stage '+(result.stage+1)+': '+ordinal(result.place)+(result.place>1 && result.gap!==null ? ' (+'+fmt(result.gap)+')' : '')+' · won by '+nameOf(result.winner));
    lines.push((state.done ? 'Final GC: ' : 'GC: ')+(you ? ordinal(you.place)+(you.place>1 ? ' at '+fmt(you.value-lead.value) : ', in yellow') : '—'));
    const worn=Object.entries(h).map(([jersey,id])=>tourJerseys[jersey].label+': '+(id==='you' ? 'you' : nameOf(id)));
    lines.push(worn.join(' · '));
    return {lines,done:state.done,gcPlace:you?.place ?? null,career:Boolean(state.career)};
  }

  // ---------- The tour screen ----------
  function make(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
  function button(text,action,cls){const b=make('button',text,cls);b.type='button';b.addEventListener('click',action);return b;}
  function render(){
    const body=el('body');
    if(!body)return;
    el('title').textContent=state ? def().name : 'Stage races';
    if(!state){
      const list=tourDefs.map(t=>{
        const card=make('article',null,'tour-card');
        card.append(make('strong',t.name),make('p',t.blurb,'tour-muted'),
          make('ol',null,'tour-stage-list'));
        t.stages.forEach((s,i)=>card.querySelector('ol').append(make('li','Stage '+(i+1)+': '+s.title)));
        card.append(button('Start the tour',()=>{start(t.id);render();},'primary'));
        return card;
      });
      body.replaceChildren(make('p','Three stages, one field and one clock. Ride a stage a day or all in one go: your times add up, and the jerseys go to the overall leader (yellow), the best finisher (green) and the best climber (polka dot).','tour-muted'),...list);
      return;
    }
    const h=holders(), sections=[];
    const head=make('div',null,'tour-head');
    head.append(make('strong',state.done ? 'Final standings' : 'Next: Stage '+(state.stage+1)+' of '+def().stages.length+' · '+def().stages[state.stage].title),
      make('span',state.career ? state.career.levelName+' · career tour' : (raceLevels[state.level]?.label ?? 'Matched')+' field · '+state.riders+' riders','tour-muted'));
    sections.push(head);
    // Jerseys.
    const jerseys=make('div',null,'tour-jerseys');
    for(const [jersey,kind] of [['yellow','gc'],['green','green'],['kom','kom']]){
      const row=make('div',null,'tour-jersey');
      row.style.setProperty('--jersey',tourJerseys[jersey].css);
      if(jersey==='kom')row.classList.add('dots');
      const holder=h[jersey], mine=table(kind).find(r=>r.id==='you');
      row.append(make('b',tourJerseys[jersey].label),make('span',holder ? (holder==='you' ? 'You' : nameOf(holder)) : '—'),
        make('small',mine && state.stages.length ? 'You: '+ordinal(mine.place)+(kind==='gc' ? '' : ' · '+mine.value+' pts') : ''));
      jerseys.append(row);
    }
    if(state.stages.length)sections.push(jerseys);
    // General classification.
    if(state.stages.length){
      const gc=table('gc'), lead=gc[0];
      const ol=make('ol',null,'tour-gc');
      const shown=gc.slice(0,10);
      const you=gc.find(r=>r.id==='you');
      if(you && !shown.includes(you))shown.push(you);
      for(const row of shown){
        const li=make('li',null,row.id==='you' ? 'you' : '');
        li.value=row.place;
        li.append(make('span',nameOf(row.id)+(row.id==='you' ? '' : ' · '+teamOf(row.id))),make('b',row.place===1 ? fmt(row.value) : '+'+fmt(row.value-lead.value)));
        ol.append(li);
      }
      const box=make('section',null,'tour-section');
      box.append(make('h3','General classification'),ol);
      sections.push(box);
    }
    // Stages.
    const stages=make('section',null,'tour-section');
    stages.append(make('h3','Stages'));
    def().stages.forEach((s,i)=>{
      const done=state.stages[i], entry=entryFor(s.course);
      const kind=typeof ridgeCareer!=='undefined' && entry ? ridgeCareer.courseKind(entry) : '';
      const row=make('div',null,'tour-stage'+(i===state.stage && !state.done ? ' next' : ''));
      row.append(make('strong','Stage '+(i+1)+': '+s.title),
        make('span',(entry?.place ?? '')+(kind ? ' · '+({crit:'crit',uphill:'summit finish',hilly:'hilly',flat:'flat'}[kind]) : '')+
          (done ? ' · you were '+ordinal(done.place)+' · won by '+nameOf(done.winner) : ''),'tour-muted'));
      if(i===state.stage && !state.done){
        if(state.career && entry && typeof ridgeCareer!=='undefined')row.append(make('p',ridgeCareer.jobFor(entry),'career-job'));
        row.append(button('Ride stage '+(i+1),()=>void rideStage(),'primary'));
      }
      stages.append(row);
    });
    sections.push(stages);
    const end=button(state.done ? 'Close this tour' : 'Abandon the tour',()=>{
      if(state.done || el('body').dataset.confirm==='1'){el('body').dataset.confirm='';abandon();}
      else{el('body').dataset.confirm='1';el('status').textContent='Tap again to abandon: your times and jerseys are lost.';}
    },'tour-abandon');
    sections.push(end);
    body.replaceChildren(...sections);
  }
  function open(){
    el('status').textContent='';
    render();
    const dialog=el('dialog');
    if(!dialog.open)dialog.showModal();
  }
  return {
    bind(value){host={...host,...value};},
    open,
    start(tourId,options){start(tourId,options);render();},
    active:()=>Boolean(state && !state.done),
    state:()=>state,
    komMarks,
    finished,
    defs:tourDefs
  };
})();
window.ridgeTour=ridgeTour;
