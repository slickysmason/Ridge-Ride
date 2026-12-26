'use strict';

// Career: start as a Cat 5 amateur and race your way to the WorldTour. Your real power is your rider;
// each category's field rides at a set W/kg, so moving up means getting fitter and racing smarter.
// Top-10 finishes earn upgrade points; reach Cat 2 and teams start offering you a place.
// The riders you race are a fixed cast: the same names, teams and rivals all career long.
const careerLevels=[
  {id:'cat5',name:'Cat 5',wkg:2.5,riders:30,minutes:30,upgrade:10,note:'Beginner races: learn to sit in and sprint.'},
  {id:'cat4',name:'Cat 4',wkg:2.85,riders:40,minutes:35,upgrade:20,note:'Faster crits and your first road races.'},
  {id:'cat3',name:'Cat 3',wkg:3.2,riders:45,minutes:40,upgrade:25,note:'Breakaways stick and climbs split the field.'},
  {id:'cat2',name:'Cat 2',wkg:3.6,riders:50,minutes:45,upgrade:30,note:'Elite amateurs. Teams are watching.'},
  {id:'cat1',name:'Cat 1',wkg:4.0,riders:55,minutes:50,upgrade:35,note:'The best amateurs in the country.'},
  {id:'conti',name:'Continental pro',wkg:4.6,riders:65,minutes:55,upgrade:40,note:'Your first pro contract. Monuments and mountain finishes.'},
  {id:'wt',name:'WorldTour',wkg:5.3,riders:75,minutes:60,upgrade:Infinity,note:'The top of the sport.'}
];
// Which races each level rides (ids from Race mode).
const careerCalendar={
  cat5:['crit-sanford','crit-deland','granite-village-crit','crit-mountdora'],
  cat4:['crit-sanford','crit-deland','crit-mountdora','granite-village-crit','granite-city-crit','granite-crystal'],
  cat3:['crit-mountdora','granite-city-crit','granite-crystal','granite-foothills','crit-deland','stage-huy'],
  cat2:['granite-foothills','stage-huy','stage-flanders','granite-city-crit','granite-crystal','crit-sanford'],
  cat1:['stage-flanders','stage-sanremo','stage-huy','granite-foothills','granite-crystal','crit-mountdora'],
  conti:['stage-sanremo','stage-flanders','stage-tourmalet','stage-ventoux','stage-alpe','stage-huy'],
  wt:['stage-alpe','stage-ventoux','stage-zoncolan','stage-tourmalet','stage-sanremo','stage-flanders']
};
const careerPoints=[10,8,7,6,5,4,3,2,1,1];

const ridgeCareer=(()=>{
  const key='ridge-ride-career-v1';
  const el=id=>document.getElementById('career-'+id);
  let state=load(), host={ftp:()=>220,kg:()=>75,name:()=>'You',real:()=>false,race:()=>false};
  function load(){try{const v=JSON.parse(localStorage.getItem(key) ?? 'null');return v && v.version===1 ? v : null;}catch{return null;}}
  function save(){try{localStorage.setItem(key,JSON.stringify(state));window.ridgeAccount?.changed();}catch{}}
  const level=()=>careerLevels[state?.level ?? 0];

  // The cast: 180 riders across the eleven AI teams, spread through the categories. Same seed, same people.
  let castCache=null;
  function cast(){
    if(castCache?.seed===state?.seed)return castCache.riders;
    const rnd=raceRandom(state.seed), used=new Set(), riders=[];
    for(let i=0;i<180;i++){
      let name;
      do name=raceFirst[Math.floor(rnd()*raceFirst.length)]+' '+raceLast[Math.floor(rnd()*raceLast.length)];while(used.has(name));
      used.add(name);
      const team=raceTeams[1+i%(raceTeams.length-1)];
      const type=rnd()<.25 ? 'sprinter' : rnd()<.4 ? 'climber' : 'rouleur';
      riders.push({id:'r'+i,name,team:team[0],color:team[1],type,kg:Math.round(58+rnd()*24),
        z:(rnd()+rnd()+rnd()-1.5)*1.25,level:i%careerLevels.length});
    }
    castCache={seed:state.seed,riders};
    return riders;
  }
  const rider=id=>cast().find(r=>r.id===id);
  function teamOf(name){return raceTeams.find(([team])=>team===name);}
  // Your teammates: riders on your team, whatever their category (they're your training group too).
  function teammates(){
    if(!state?.team)return [];
    return cast().filter(r=>r.team===state.team.name && !state.rivals.includes(r.id));
  }
  // The field for a career race: your level's riders, your rivals and (on a team) a few teammates.
  function field(count){
    const lvl=state.level, rnd=raceRandom(state.seed+state.results.length*7919);
    const foe=nemesis();
    const rivals=state.rivals.map(rider).filter(Boolean).map(r=>({...r,rival:true,nemesis:foe?.id===r.id ? {plan:foe.plan} : undefined,z:Math.max(r.z,.4)+Math.min(.6,state.rivalForm ?? 0)}));
    const mates=teammates().slice(0,4).map(r=>({...r,mate:true}));
    const pool=cast().filter(r=>!state.rivals.includes(r.id) && !mates.some(m=>m.id===r.id))
      .sort((a,b)=>Math.abs(a.level-lvl)-Math.abs(b.level-lvl) || rnd()-.5);
    const list=[...rivals,...mates,...pool].slice(0,count-1);
    // Shuffle the grid.
    for(let i=list.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
    return list;
  }
  // ---------- Your nemesis ----------
  // One rival who takes it personally. He remembers how you beat him and changes his race to stop it.
  const foePlans={
    patient:{next:'He hasn’t worked you out yet.',radio:'He’ll be watching how you ride today.'},
    early:{next:'You beat him in a sprint, so he plans to attack from far out before it can happen again.',radio:'He doesn’t want another sprint with you, so expect him to attack from a long way out.'},
    mark:{next:'You rode away from him, so now he’s going to sit on you and jump the moment you do.',radio:'He’s glued to you today. If you attack, he’s coming with you, so make it count.'},
    sprint:{next:'He’s been training his sprint, just for you.',radio:'Word is he’s been working on his sprint. Don’t leave it to the last two hundred.'},
    climb:{next:'You beat him uphill, so he’s been climbing. He’ll go on the steepest part.',radio:'He’s been training on hills. When the road goes up, he’ll go.'}
  };
  function nemesis(){
    if(!state?.rivals.length)return null;
    // A rival who became a teammate can't be your nemesis: the next one steps up.
    if(!state.nemesis || !state.rivals.includes(state.nemesis.id))
      state.nemesis={id:state.rivals[0],since:Date.now(),you:0,him:0,plan:'patient',said:'',how:null};
    return state.nemesis;
  }
  function foeRace(info,position){
    const foe=nemesis(),him=foe && rider(foe.id);
    if(!him)return '';
    const mine=info.results.find(row=>row.you),his=info.results.find(row=>row.name===him.name),last=him.name.split(' ').at(-1);
    const place=info.results.indexOf(his)+1,won=!place || place>position,gap=his && mine ? his.time-mine.time : 99;
    const kind=info.career.courseKind;
    // How it was decided: together at the line, clear of him, or on a climb.
    const how=Math.abs(gap)<4 ? 'sprint' : kind==='uphill' || kind==='hilly' ? 'climb' : 'break';
    if(won){
      foe.you++;foe.how=how;
      // Beaten the same way after he'd prepared for it: he tries something else.
      const answer={sprint:'early',break:'mark',climb:'climb'}[how];
      foe.plan=answer===foe.plan ? (answer==='early' ? 'mark' : 'sprint') : answer;
      foe.said={sprint:'“You got lucky in that sprint. It won’t come to a sprint next time.”',break:'“Enjoy riding alone. Next time you’ll have company.”',
        climb:'“See you on the next hill. I’ll be waiting at the top.”'}[how];
      return 'You beat '+last+(how==='sprint' ? ' in the sprint' : how==='climb' ? ' on the climbs' : '')+'. '+foe.you+' to '+foe.him+'.';
    }
    foe.him++;foe.how=how;
    if(foe.plan==='patient')foe.plan=how==='climb' ? 'climb' : 'sprint';   // what worked, again
    foe.said=foe.him>foe.you+1 ? '“Are you still trying? That’s sweet.”' : '“That’s how it’s done. Same again next time?”';
    return last+' beat you. '+foe.you+' to '+foe.him+'.';
  }
  function foeCard(){
    const foe=nemesis(),him=foe && rider(foe.id);
    if(!him)return null;
    const box=make('section',null,'career-nemesis');
    box.style.setProperty('--team',hex(him.color));
    box.append(make('h3','Your nemesis'),make('strong',him.name),make('span',him.team+' · '+him.type),
      make('p',foe.you+foe.him ? 'You '+foe.you+' – '+foe.him+' '+him.name.split(' ').at(-1) : 'You haven’t raced each other yet.','career-nemesis-score'));
    if(foe.said)box.append(make('p',foe.said,'career-nemesis-said'));
    box.append(make('p',foePlans[foe.plan].next,'career-muted'));
    return box;
  }
  // What the coach should warn you about before the start.
  function foeBrief(){
    const foe=nemesis(),him=foe && rider(foe.id);
    return him ? {name:him.name,text:him.name.split(' ').at(-1)+' is here. '+(foe.you+foe.him ? (foe.you>foe.him ? 'You’re ahead ' : foe.you<foe.him ? 'He’s ahead ' : 'It’s level, ')+Math.max(foe.you,foe.him)+' to '+Math.min(foe.you,foe.him)+'. ' : '')+foePlans[foe.plan].radio} : null;
  }
  function start(mode){
    const seed=Math.floor(Math.random()*1e9);
    state={version:1,seed,mode,level:0,points:0,started:Date.now(),results:[],team:null,offers:[],rivals:[],next:0};
    const pool=cast().filter(r=>r.level===0);
    state.rivals=[pool[0].id,pool[3].id,pool[7].id];
    save();render();
  }
  // The next few races on your calendar.
  function upcoming(){
    const list=careerCalendar[level().id];
    return Array.from({length:3},(_,i)=>list[(state.next+i)%list.length]);
  }
  // What kind of race it is, decided from the course itself: crit, uphill finish, hilly or flat.
  const kindCache=new Map();
  function courseKind(entry){
    if(kindCache.has(entry.id))return kindCache.get(entry.id);
    let kind='flat';
    if(entry.kind==='crit')kind='crit';
    else if(entry.route?.coordinates){
      const c=entry.route.coordinates, rad=Math.PI/180, m=111195.08, d=[0];
      let up=0;
      for(let i=1;i<c.length;i++){
        d.push(d[i-1]+Math.hypot((c[i][1]-c[i-1][1])*m*Math.cos(c[i][0]*rad),(c[i][0]-c[i-1][0])*m));
        up+=Math.max(0,c[i][2]-c[i-1][2]);
      }
      const total=d.at(-1), at=x=>c[Math.max(0,d.findIndex(v=>v>=x))][2];
      kind=at(total)-at(total-1500)>45 ? 'uphill' : up/total*1000>6 ? 'hilly' : 'flat';
    }else if(entry.map==='granite'){
      const route=typeof graniteWorld!=='undefined' ? graniteWorld.get()?.routes?.find(r=>r.id===entry.course) : null;
      kind=entry.oneLap ? 'uphill' : route && route.ascent/route.distance*1000>6 ? 'hilly' : 'flat';
    }
    kindCache.set(entry.id,kind);
    return kind;
  }
  const kindWords={crit:'crit',uphill:'uphill finish',hilly:'hilly road race',flat:'flat, likely a sprint'};
  // Your job in a race, the same way the coach in the car will see it.
  function job(entry){
    const kind=courseKind(entry), role=state.team?.role ?? null;
    const mates=teammates().slice(0,4);
    const goal=RaceCoach.pickGoal({role,kind,mates,career:true,strength:r=>(1+r.z*.08)*(r.type==='climber' ? 1.02 : r.type==='sprinter' ? .97 : 1)});
    const text=goal.kind==='lead' ? 'Your job: team leader. Win it' : goal.kind==='work' ? 'Your job: ride for '+goal.leader.name+' ('+goal.leader.type+')' : 'Your job: top 10 for points';
    return {kind,goal,text};
  }
  const roleNotes={
    Sprinter:'You lead the team in crits and flat races; on hilly days and uphill finishes you work for our climber.',
    Climber:'You lead the team on hilly races and uphill finishes; on flat days and in crits you work for our sprinter.',
    'All-rounder':'You lead the team in every race. Teammates chase for you and lead you out.',
    Domestique:'You work for the team’s best rider for each course: shelter him, chase the moves, lead him out. His result scores points for you too.'
  };
  function entryFor(id){return [...raceCourses,...(typeof raceStages==='undefined' ? [] : raceStages)].find(item=>item.id===id);}
  // Field strength: set per category, or (story mode) pitched just under your own level so you can climb.
  function fieldWkg(){
    const lvl=level();
    if(state.mode!=='story')return lvl.wkg;
    const you=host.ftp()/Math.max(40,host.kg());
    return you*(.84+state.level*.035);
  }
  async function race(id){
    const entry=entryFor(id), lvl=level();
    if(!entry)return;
    const team=state.team ? {name:state.team.name,color:state.team.color} : {name:'Independent',color:0xf3f6f8};
    el('status').textContent='Heading to the start line…';
    const ok=await raceUI.startWith(entry,{riders:lvl.riders,minutes:lvl.minutes,fieldWkg:fieldWkg(),roster:field(lvl.riders),team,
      career:{level:state.level,race:id,name:lvl.name+' · '+entry.name,role:state.team?.role ?? null,courseKind:courseKind(entry)}});
    if(ok)el('dialog').close();
    else el('status').textContent='Couldn’t start this race. Go back to the home screen and try again.';
  }
  // Called by the ride when you cross the line in a career race.
  function finished(info){
    if(!state || !info?.career)return null;
    const real=host.real() || (window.__forceReal===1 && new URLSearchParams(location.search).get('debug-frames')==='1');
    const position=info.position, own=real ? (careerPoints[position-1] ?? 0) : 0;
    // Riding for a leader: his result earns you points too (most of his).
    const leaderPlace=info.leader?.place ?? 0, team=real && leaderPlace ? Math.round((careerPoints[leaderPlace-1] ?? 0)*.7) : 0;
    const points=Math.max(own,team);
    const beat=state.rivals.filter(id=>{
      const r=rider(id), place=info.results.findIndex(row=>row.name===r?.name);
      return place<0 || place+1>position;
    });
    state.results.unshift({at:Date.now(),race:info.career.race,name:info.career.name,level:info.career.level,position,field:info.field,points,real,beat});
    state.results.length=Math.min(state.results.length,60);
    state.next++;
    let news=real ? (points ? '+'+points+' upgrade points'+(team>own ? ' for '+info.leader.name+'’s '+leaderPlace+(['th','st','nd','rd'][leaderPlace%100>10&&leaderPlace%100<14?0:leaderPlace%10] ?? 'th')+' place' : '') : 'No points this time (top 10 score)') : 'Practice: real trainer power is needed to score points';
    if(real){
      state.points+=points;
      // Rivals keep improving as you do.
      state.rivalForm=Math.min(.6,(state.rivalForm ?? 0)+.02);
      const duel=foeRace(info,position);
      const lvl=level();
      if(state.points>=lvl.upgrade && state.level<careerLevels.length-1){
        state.level++;state.points=0;state.rivalForm=0;
        news='Upgraded to '+level().name+'!';
        // Reaching Cat 2: teams come calling.
        if(level().id==='cat2' && !state.team)state.offers=offers();
      }
      if(duel)news+=' · '+duel;
    }
    save();
    return news;
  }
  function offers(){
    const rnd=raceRandom(state.seed+99), picks=new Set();
    while(picks.size<3)picks.add(1+Math.floor(rnd()*(raceTeams.length-1)));
    const roles=['Sprinter','Climber','All-rounder','Domestique'];
    return [...picks].map((i,n)=>({name:raceTeams[i][0],color:raceTeams[i][1],role:roles[(n+state.seed)%roles.length]}));
  }
  function sign(offer){
    state.team={...offer,signed:Date.now()};
    state.offers=[];
    // A rival who rides for your new team becomes a teammate; pick a new rival from another team.
    state.rivals=state.rivals.map(id=>{
      if(rider(id)?.team!==offer.name)return id;
      const swap=cast().find(r=>r.team!==offer.name && !state.rivals.includes(r.id) && Math.abs(r.level-state.level)<=1 && r.z>0);
      return swap ? swap.id : id;
    });
    save();render();
  }
  const hex=color=>'#'+color.toString(16).padStart(6,'0');
  function make(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;}
  function button(text,action,cls){const b=make('button',text,cls);b.type='button';b.addEventListener('click',action);return b;}
  function render(){
    const body=el('body');
    if(!state){
      const intro=make('div',null,'career-start');
      intro.append(make('p','Start as a Cat 5 amateur and race your way to the WorldTour. Every category rides at a set W/kg, so you move up by getting fitter and racing smarter. Finish in the top 10 to earn upgrade points; reach Cat 2 and teams will offer you a contract.'),
        make('p','Points only count with real trainer power. Your rivals and every rider you meet stay with you all career.','career-muted'),
        button('Start my career',()=>start('real'),'primary'),
        button('Story mode (fields set just under your level)',()=>start('story')));
      body.replaceChildren(intro);return;
    }
    const lvl=level(), wins=state.results.filter(r=>r.position===1 && r.real).length, podiums=state.results.filter(r=>r.position<=3 && r.real).length;
    const head=make('div',null,'career-head');
    const badge=make('div',lvl.name,'career-badge');
    const who=make('div',null,'career-who');
    who.append(make('strong',host.name()),make('span',(state.team ? state.team.name+' · '+state.team.role : 'Independent')+(state.mode==='story' ? ' · Story mode' : '')));
    if(state.team)who.style.setProperty('--team',hex(state.team.color));
    head.append(badge,who);
    const progress=make('div',null,'career-progress');
    const needed=lvl.upgrade;
    progress.append(make('span',Number.isFinite(needed) ? state.points+' / '+needed+' upgrade points' : 'Top level reached'),
      Object.assign(make('div',null,'career-bar'),{innerHTML:'<b></b>'}));
    progress.querySelector('b').style.width=Number.isFinite(needed) ? Math.min(100,state.points/needed*100)+'%' : '100%';
    const facts=make('p',lvl.note+' Field: '+lvl.riders+' riders at '+(state.mode==='story' ? 'about '+fieldWkg().toFixed(1) : lvl.wkg.toFixed(2))+' W/kg · '+
      'You: '+(host.ftp()/host.kg()).toFixed(2)+' W/kg · '+state.results.filter(r=>r.real).length+' races · '+wins+' wins · '+podiums+' podiums','career-muted');
    const sections=[head,progress,facts];
    if(state.team){
      const role=make('p',null,'career-role');
      role.append(make('b',state.team.role+': '),document.createTextNode(roleNotes[state.team.role] ?? ''));
      sections.push(role);
    }else sections.push(make('p','No team yet: every race, your job is a top-10 finish for upgrade points. Teams make offers when you reach Cat 2.','career-role'));
    if(state.offers.length){
      const box=make('section',null,'career-offers');
      box.append(make('h3','Contract offers'));
      for(const offer of state.offers){
        const card=make('div',null,'career-offer');
        card.style.setProperty('--team',hex(offer.color));
        card.append(make('strong',offer.name),make('span','Role: '+offer.role),make('p',roleNotes[offer.role] ?? '','career-offer-note'),button('Sign',()=>sign(offer),'primary'));
        box.append(card);
      }
      sections.push(box);
    }
    const next=make('section',null,'career-next');
    next.append(make('h3','Next races'));
    const list=make('div',null,'career-races');
    for(const id of upcoming()){
      const entry=entryFor(id);
      if(!entry)continue;
      const card=make('div',null,'career-race');
      const plan=job(entry);
      card.dataset.job=plan.goal.kind;
      card.append(make('strong',entry.name),make('span',entry.place+' · '+kindWords[plan.kind]+' · about '+lvl.minutes+' min'),
        make('p',plan.text,'career-job'),button('Race',()=>void race(id),'primary'));
      list.append(card);
    }
    next.append(list);
    // Stage race: three days for your category, with jerseys and a GC bonus.
    if(typeof ridgeTour!=='undefined'){
      const tour=ridgeTour.state(), mine=tour && !tour.done && tour.career;
      const box=make('div',null,'career-race career-tour');
      box.append(make('strong',ridgeTour.defs[0].name),make('span','Stage race · 3 stages · GC, points and climbers’ jerseys'),
        make('p',mine ? 'In progress: stage '+(tour.stage+1)+' of 3 next.' : 'Stage results score as usual; a top 10 overall earns bonus points.','career-job'),
        button(mine ? 'Continue the tour' : tour && !tour.done ? 'Start (ends your other tour)' : 'Start the tour',()=>{
          if(!mine)ridgeTour.start(ridgeTour.defs[0].id,{career:tourSetup()});
          el('dialog').close();ridgeTour.open();
        },'primary'));
      list.append(box);
    }
    sections.push(next);
    const foe=foeCard();
    if(foe)sections.splice(sections.indexOf(next),0,foe);
    const rivals=make('section',null,'career-rivals');
    rivals.append(make('h3','Rivals'));
    for(const id of state.rivals){
      const r=rider(id);if(!r)continue;
      const met=state.results.filter(row=>row.real),ahead=met.filter(row=>row.beat?.includes(id)).length;
      rivals.append(make('p',r.name+' · '+r.team+' · '+r.type+(met.length ? ' · you’ve beaten them '+ahead+' of '+met.length : '')));
    }
    sections.push(rivals);
    if(state.team){
      const mates=make('section',null,'career-mates');
      mates.append(make('h3','Your team'),make('p',teammates().map(r=>r.name).join(', ')+'. They race with you and ride in your group rides and pacelines.','career-muted'));
      sections.push(mates);
    }
    if(state.results.length){
      const results=make('section',null,'career-results');
      results.append(make('h3','Results'));
      const ol=make('ol');
      for(const row of state.results.slice(0,12))ol.append(make('li',row.name+' · '+ordinalText(row.position)+' of '+row.field+(row.points ? ' · +'+row.points+' pts' : '')+(row.real ? '' : ' · practice')));
      results.append(ol);
      sections.push(results);
    }
    // The coach in the car talks to you in every career race.
    const radio=raceUI.coachControls();radio.classList.add('career-coach');
    sections.push(radio);
    sections.push(button('Retire and start a new career',()=>{if(confirmReset())start(state.mode);},'career-reset'));
    body.replaceChildren(...sections);
  }
  let resetArmed=0;
  function confirmReset(){
    if(Date.now()-resetArmed<4000){resetArmed=0;return true;}
    resetArmed=Date.now();
    el('status').textContent='Tap again to retire: this clears your career.';
    return false;
  }
  function ordinalText(n){const v=n%100;return n+(['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th');}
  // Stage races in your career: the field for the whole tour is picked once, from your category.
  function tourSetup(){
    const lvl=level();
    const team=state.team ? {name:state.team.name,color:state.team.color} : {name:'Independent',color:0xf3f6f8};
    return {riders:lvl.riders,minutes:Math.max(25,lvl.minutes-10),fieldWkg:fieldWkg(),roster:field(lvl.riders),team,level:'even',
      levelName:lvl.name,career:true};
  }
  function stageCareer(entry,title){
    return {level:state.level,race:entry.id,name:level().name+' · '+title,role:state.team?.role ?? null,courseKind:courseKind(entry)};
  }
  // The final GC: a top-10 overall earns bonus upgrade points on top of the stages.
  function tourFinished(place){
    if(!state)return null;
    const real=host.real() || (window.__forceReal===1 && new URLSearchParams(location.search).get('debug-frames')==='1');
    const bonus=real ? (careerPoints[place-1] ?? 0) : 0;
    if(!bonus)return real ? 'No GC bonus (top 10 overall scores)' : null;
    state.points+=bonus;
    const lvl=level();
    let news='+'+bonus+' upgrade points for '+place+(['th','st','nd','rd'][place%10>3 || [11,12,13].includes(place%100) ? 0 : place%10])+' overall';
    if(state.points>=lvl.upgrade && state.level<careerLevels.length-1){
      state.level++;state.points=0;state.rivalForm=0;news+=' · Upgraded to '+level().name+'!';
      if(level().id==='cat2' && !state.team)state.offers=offers();
    }
    save();
    return news;
  }
  return {
    courseKind,
    jobFor:entry=>state ? job(entry).text : '',
    stageCareer,
    foeBrief:()=>state ? foeBrief() : null,
    tourSetup,
    tourFinished,
    bind(value){host={...host,...value};},
    open(){el('status').textContent='';render();if(!el('dialog').open)el('dialog').showModal();},
    finished,
    // Group rides and pacelines: on a team, these are the riders you train with.
    team(){
      if(!state?.team)return null;
      const mates=teammates();
      return mates.length ? {name:state.team.name,color:state.team.color,names:mates.map(r=>r.name)} : null;
    },
    state:()=>state
  };
})();
