'use strict';

// Riders: people on this site who chose to share their rides, with an activity feed and kudos.
// Only ride summaries are shared — never heart rate, ride files, coach chats or calendar plans.
const ridgeSocial=(()=>{
  const by=id=>document.getElementById('riders-'+id);
  const dialog=by('dialog'), status=by('status'), toggle=by('share');
  const windowDays=120, shareFlag='ridge-share-on';
  let signedIn=false, shared=false, selected=null, people=[], publishTimer=0, busy=false;

  async function api(path,body){
    const response=await fetch(new URL('api/ridge-account/'+path,location.href),{cache:'no-store',signal:AbortSignal.timeout(30000),
      ...(body===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    const value=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(new Error(value.error ?? 'Riders are unavailable right now.'),{status:response.status});
    return value;
  }
  const local=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
  const metric=()=>(local('ridge-ride-settings-v2')?.units ?? 'imperial')==='metric';
  const distance=m=>metric() ? (m/1000).toFixed(1)+' km' : (m/1609.344).toFixed(1)+' mi';
  const height=m=>metric() ? Math.round(m)+' m' : Math.round(m*3.28084)+' ft';
  const duration=s=>{const h=Math.floor(s/3600),m=Math.round(s%3600/60);return h ? h+'h '+String(m).padStart(2,'0')+'m' : m+'m';};
  const when=t=>{
    const days=Math.floor((Date.now()-t)/86400000);
    return days<1 ? new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) : days<7 ? new Date(t).toLocaleDateString([], {weekday:'short'}) :
      new Date(t).toLocaleDateString([], {month:'short',day:'numeric'});
  };
  const ordinal=n=>n+(['th','st','nd','rd'][(n%100-20)%10] || ['th','st','nd','rd'][n%100] || 'th');
  const initials=name=>name.split(/\s+/).slice(0,2).map(part=>Array.from(part)[0] ?? '').join('').toUpperCase() || 'R';
  const node=(tag,className,textContent)=>Object.assign(document.createElement(tag),className ? {className} : {},textContent!==undefined ? {textContent} : {});

  // What you share: your name, career, best efforts and recent ride summaries.
  function card(rides){
    const profile=local('ridge-ride-profile-v1') ?? {};
    const career=window.ridgeCareer?.state?.();
    const level=career && typeof careerLevels!=='undefined' ? careerLevels[career.level]?.name : null;
    const bests={};
    try{
      const watts=trainingMetrics.bests(rides), relative=trainingMetrics.bests(rides,true);
      for(const d of ['5','60','300','1200','3600'])if(watts[d])bests[d]={watts:Math.round(watts[d].value),wkg:relative[d] ? Math.round(relative[d].value*100)/100 : null};
    }catch{/* no power history yet */}
    return {name:profile.name || 'Rider',career:level ? {level,team:career.team?.name ?? null,color:career.team?.color ?? null,points:career.points ?? 0} : null,bests};
  }
  // Your rides from anywhere (Ridge Ride, or Zwift and others through Intervals.icu), but not simulator rides.
  const own=ride=>ride && ride.source!=='Simulator' && ride.simulated!==true;
  function summary(ride){
    const avg=ride.metrics?.avgPower ?? null;
    return {id:ride.id,startedAt:ride.startedAt,title:ride.title ?? 'Ride',mode:ride.mode ?? null,seconds:ride.seconds ?? 0,
      distance:ride.distance ?? 0,ascent:ride.ascent ?? 0,avgPower:avg,np:ride.performance?.normalizedPower ?? null,
      wkg:avg && ride.weightKg>0 ? avg/ride.weightKg : null,race:ride.race ?? null};
  }
  async function publish(){
    if(!signedIn || !shared)return;
    const all=(await rideCalendarStore.list('rides')).filter(own);
    const since=Date.now()-windowDays*86400000;
    await api('social',{shared:true,card:card(all)});
    await api('activity',{since,rides:all.filter(ride=>ride.startedAt>=since).map(summary)});
  }
  function later(){
    if(!signedIn || !shared)return;
    clearTimeout(publishTimer);
    publishTimer=setTimeout(()=>void publish().catch(()=>{}),5000);
  }

  function paintPeople(){
    by('people').replaceChildren(...people.map(person=>{
      const button=node('button','rider-card');
      button.type='button';
      button.setAttribute('aria-pressed',String(selected===person.rider));
      const badge=node('span','rider-avatar',initials(person.name));
      if(person.career?.color)badge.style.background=person.career.color;
      const text=node('span','rider-text');
      text.append(node('strong','',person.name+(person.you ? ' (you)' : '')),
        node('small','',[person.career?.level,person.career?.team].filter(Boolean).join(' · ') || 'Rider'),
        node('small','',person.week.rides ? 'This week: '+person.week.rides+' ride'+(person.week.rides>1 ? 's' : '')+' · '+duration(person.week.seconds)+' · '+distance(person.week.distance) : 'No rides this week'));
      button.append(badge,text);
      button.addEventListener('click',()=>{selected=selected===person.rider ? null : person.rider;void paintFeed();paintPeople();});
      return button;
    }));
    by('people-empty').hidden=people.length>0;
    // Best efforts of the rider you picked.
    const person=people.find(item=>item.rider===selected);
    by('bests').hidden=!person || !Object.keys(person.bests ?? {}).length;
    if(person){
      const labels={5:'5 s',60:'1 min',300:'5 min',1200:'20 min',3600:'60 min'};
      by('bests').replaceChildren(node('h3','',person.name+' · best efforts'),...Object.entries(person.bests ?? {}).map(([d,value])=>{
        const cell=node('div','rider-best');
        cell.append(node('small','',labels[d]),node('strong','',value.watts+' W'),node('small','',value.wkg ? value.wkg.toFixed(2)+' W/kg' : ''));
        return cell;
      }));
    }
  }
  async function paintFeed(){
    const person=people.find(item=>item.rider===selected);
    by('feed-title').textContent=person ? person.name+'’s rides' : 'Recent rides';
    let rides=[];
    try{rides=(await api('feed'+(selected ? '?rider='+encodeURIComponent(selected) : ''))).rides;}
    catch(error){status.textContent=error.message;}
    by('feed').replaceChildren(...rides.map(item=>{
      const ride=item.ride, row=node('li','rider-ride');
      const head=node('div','rider-ride-head');
      head.append(node('span','rider-avatar small',initials(item.name)),node('strong','',item.you ? 'You' : item.name),node('small','',when(ride.startedAt)));
      const title=node('p','rider-ride-title',ride.title || 'Ride');
      if(ride.race?.place)title.append(node('span','rider-race',' '+ordinal(ride.race.place)+(ride.race.field ? ' of '+ride.race.field : '')));
      const stats=node('div','rider-ride-stats');
      for(const [label,value] of [['Time',duration(ride.seconds)],['Distance',distance(ride.distance)],['Climb',height(ride.ascent)],
        ['Avg',ride.avgPower ? Math.round(ride.avgPower)+' W' : '—'],['NP',ride.np ? Math.round(ride.np)+' W' : '—'],['W/kg',ride.wkg ? ride.wkg.toFixed(2) : '—']]){
        const cell=node('span');cell.append(node('small','',label),node('strong','',value));stats.append(cell);
      }
      const kudos=node('button','rider-kudos','👍 '+(item.kudos || ''));
      kudos.type='button';
      kudos.disabled=item.you;
      kudos.title=item.you ? 'Kudos from other riders' : item.gave ? 'Take back your kudos' : 'Give kudos';
      kudos.setAttribute('aria-pressed',String(item.gave));
      kudos.addEventListener('click',async()=>{
        try{
          const result=await api('kudos',{rider:item.rider,ride:ride.id});
          item.gave=result.gave;item.kudos=result.kudos;
          kudos.textContent='👍 '+(result.kudos || '');kudos.setAttribute('aria-pressed',String(result.gave));
        }catch(error){status.textContent=error.message;}
      });
      row.append(head,title,stats,kudos);
      return row;
    }));
    by('feed-empty').hidden=rides.length>0;
  }
  async function refresh(){
    if(busy)return;
    busy=true;
    status.textContent='Loading riders…';
    try{
      const me=await api('social');
      signedIn=true;shared=me.shared;
      localStorage.setItem(shareFlag,shared ? '1' : '');
      toggle.checked=shared;toggle.disabled=false;
      if(shared)await publish();
      people=(await api('people')).people;
      if(!people.some(person=>person.rider===selected))selected=null;
      status.textContent=shared ? 'You’re sharing your rides.' : 'Turn on sharing to show your rides here and see where you stand.';
      paintPeople();
      await paintFeed();
    }catch(error){
      signedIn=false;toggle.disabled=true;toggle.checked=false;
      people=[];paintPeople();by('feed').replaceChildren();by('feed-empty').hidden=true;
      status.textContent=error.status===401 ? 'Sign in to your Ridge Ride account to see other riders.' : error.message;
    }finally{busy=false;}
  }
  toggle.addEventListener('change',async()=>{
    toggle.disabled=true;
    try{
      shared=toggle.checked;
      if(shared)await publish();
      else await api('social',{shared:false,card:{}});
      localStorage.setItem(shareFlag,shared ? '1' : '');
    }catch(error){status.textContent=error.message;toggle.checked=!toggle.checked;shared=toggle.checked;}
    finally{toggle.disabled=false;}
    busy=false;await refresh();
  });
  document.getElementById('riders-open').addEventListener('click',()=>{dialog.showModal();void refresh();});
  window.addEventListener('ridge-data-saved',later);
  // Keep your shared rides current: once when the app opens, then after each saved ride.
  if(localStorage.getItem(shareFlag)==='1' && location.protocol!=='file:'){
    setTimeout(()=>void api('social').then(me=>{signedIn=true;shared=me.shared;later();}).catch(()=>{}),6000);
  }
  return {refresh};
})();
