'use strict';

function setupSpeedGroups({read,write,formatDistance,formatTime,units,profile,dirty}){
  const el=id=>document.getElementById('groups-'+id);
  const fields=['band','custom','count','formation','pull','interval','recovery','policy','regroup','catchTime','coach','sitIn'];
  let last='', lastPaint=0, raceCue='', promptKey='';
  const speed=value=>groupSpeedText(value*units().speedFactor)+' '+units().speed;
  const label=group=>speed(group.mph*groupMph);
  // One set speed for the group (21 mph, 23 mph…), whole numbers in the rider's units.
  const choices=()=>units().speed==='mph' ? Array.from({length:16},(_,i)=>({mph:14+i,text:(14+i)+' mph'})) :
    Array.from({length:24},(_,i)=>({mph:(22+i)/1.609344,text:(22+i)+' km/h'}));
  function speedOptions(select,current,placeholder){
    const list=choices(),key=list.map(item=>item.text).join()+'|'+placeholder;
    if(select.dataset.built!==key){
      select.replaceChildren(...(placeholder ? [new Option(placeholder,'')] : []),
        ...list.map(item=>new Option(item.text,'speed:'+item.mph)),...(placeholder ? [] : [new Option('Other speed…','other')]));
      select.dataset.built=key;
    }
    if(placeholder){select.value='';return;}
    const match=list.find(item=>Math.abs(item.mph-current)<.02);
    select.value=match ? 'speed:'+match.mph : 'other';
  }
  const watts=(power,weight)=>Math.round(power)+' W · '+(power/weight).toFixed(2)+' W/kg';
  const draftWatts=({drafting,draftHigh},weight)=>Math.round(drafting)===Math.round(draftHigh) ?
    watts(drafting,weight) : Math.round(drafting)+'–'+Math.round(draftHigh)+' W · '+
      (drafting/weight).toFixed(2)+'–'+(draftHigh/weight).toFixed(2)+' W/kg';
  const reset=()=>{
    last='';lastPaint=0;raceCue='';promptKey='';
    el('hud').removeAttribute('open');
    el('pace-band').value='';
    el('radar').hidden=true;
    el('pull-alert').hidden=true;
    el('radar-button').setAttribute('aria-expanded','false');
  };

  // A list of times, always including the one that's set.
  function seconds(select,choices,now){
    const list=[...new Set([...choices,now])].sort((a,b)=>a-b);
    if(select.options.length!==list.length || ![...select.options].some(option=>Number(option.value)===now))
      select.replaceChildren(...list.map(s=>new Option(s%60 ? s+' seconds' : s===60 ? '1 minute' : s/60+' minutes',s)));
  }
  function setup(mode){
    const config=read().config;
    el('setup').hidden=!['speed','saturday'].includes(mode);
    el('interval').closest('label').hidden=mode!=='saturday';
    // Chasing and pickups only happen when there are several groups on the road.
    el('recovery').closest('label').hidden=el('catchTime').closest('label').hidden=mode!=='saturday';
    const powerType=read().config.pace==='power',club=Boolean(read().club);
    for(const key of ['clubCars','clubCalls','clubCoach'])el(key).closest('label').hidden=!club;
    el('clubCars').checked=config.clubCars!==false;el('clubCalls').checked=config.clubCalls!==false;el('clubCoach').checked=config.clubCoach!==false;
    el('club-credit').hidden=!club;
    // The number is the riders around you, not counting you. Several groups on the road at once stay at 8 each.
    const least=club ? 4 : 2,most=mode==='saturday' ? 8 : 24;
    if(el('count').options.length!==most-least+1)el('count').replaceChildren(...Array.from({length:most-least+1},(_,i)=>new Option(least+i,least+i)));
    seconds(el('pull'),[10,15,20,30,45,60,90,120,180],config.pull);
    seconds(el('regroup'),[5,10,20,30,45,60,90,120],config.regroup);
    el('several').hidden=mode!=='saturday';
    const all=config.count+1,right=Math.floor(all/2);
    el('count-help').textContent=all+' riders in all, counting you'+(config.formation==='double' ? ': two lines side by side, '+(all-right)+' and '+right : ', single file')+'.';
    el('setup-name').textContent=powerType ? 'Power paceline settings' : club ? 'Saturday Ride settings' : 'Group ride settings';
    el('count-name').textContent=mode==='saturday' ? 'Riders in each group' : 'Riders with you';
    const note=document.getElementById('ride-options-groups-note');
    if(note)note.innerHTML=powerType ? 'Used for <strong>Traditional Paceline</strong> (power paceline): pull and draft W/kg, riders, pulls and group policy.' :
      'Used for <strong>Group Ride</strong>: speed, riders, pulls and group policy.';
    const host=document.getElementById('ride-options-groups');
    if(host)host.hidden=!['speed','saturday'].includes(mode);
    const imperial=units().speed==='mph',factor=imperial ? 1 : 1.609344;
    el('custom').step=imperial ? '.5' : '.1';
    el('custom').min=(8*factor).toFixed(1);
    el('custom').max=(34*factor).toFixed(1);
    el('custom-unit').textContent=units().speed;
    const mph=speedGroupBands[config.band]?.[1] ?? config.custom;
    if(document.activeElement!==el('band'))speedOptions(el('band'),mph);
    speedOptions(el('pace-band'),mph,'Set speed…');
    for(const key of fields){
      if(key==='band')continue;
      const control=el(key);
      if(key==='coach' || key==='sitIn')control.checked=config[key];
      else if(document.activeElement!==control)control.value=key==='custom' ? Number((config.custom*factor).toFixed(1)) : config[key];
    }
    const power=config.pace==='power';
    el('kind').value=power ? 'power' : 'speed';
    el('band-label').hidden=power;
    el('pull-wkg-label').hidden=el('draft-wkg-label').hidden=!power;
    const kg=profile().weight;
    if(document.activeElement!==el('pullWkg'))el('pullWkg').value=config.pullWkg.toFixed(1);
    if(document.activeElement!==el('draftWkg'))el('draftWkg').value=groupDraftWkg(config.pullWkg,kg).toFixed(1);
    el('custom').closest('label').hidden=power || el('band').value!=='other';
    el('policy-help').textContent=groupPolicyHelp[config.policy] ?? '';
    const {weight,ftp,mass}=profile(),target=(speedGroupBands[config.band]?.[1] ?? config.custom)*groupMph;
    const needs=groupPaceRequirements(target,0,mass,config.count,config.formation);
    if(power){
      const flat=groupSpeedForPower(config.pullWkg*kg,0,kg+8);
      el('estimate').textContent='About '+speed(flat)+' on the flat (faster downhill, slower uphill) · Pull '+
        Math.round(config.pullWkg*kg)+' W · Draft about '+Math.round(groupDraftWkg(config.pullWkg,kg)*kg)+' W';
      return;
    }
    el('estimate').textContent=speed(target)+' flat · Lead pacer '+(groupPower(target,0,83)/75).toFixed(2)+' W/kg · Draft '+draftWatts(needs,weight)+
      ' ('+Math.round(needs.drafting/ftp*100)+'–'+Math.round(needs.draftHigh/ftp*100)+'% FTP) · Pull '+watts(needs.pulling,weight)+
      ' ('+Math.round(needs.pulling/ftp*100)+'% FTP)';
  }

  for(const key of fields)el(key).addEventListener('change',()=>{
    const control=el(key), previous=read().config[key];
    let value=key==='coach' || key==='sitIn' ? control.checked : key==='policy' || key==='formation' ? control.value : ['count','pull','regroup'].includes(key) ? Number(control.value) : control.valueAsNumber;
    if(key==='band'){
      // Picking a speed sets the group to exactly that speed; "Other" opens the box for any speed.
      if(control.value==='other'){el('custom').closest('label').hidden=false;el('custom').focus();return;}
      write('band',-1);
      write('custom',Number(control.value.slice(6)));
      setup(read().mode);
      return;
    }
    if(key==='custom' && units().speed!=='mph')value/=1.609344;
    if(typeof previous==='number' && (!Number.isFinite(value) || !control.checkValidity())){
      control.value=key==='custom' && units().speed!=='mph' ? (previous*1.609344).toFixed(1) : previous;
      return;
    }
    write(key,value);
    setup(read().mode);
  });

  // Group type and the two linked W/kg boxes: set the pull and the draft follows, or the other way round.
  el('kind').addEventListener('change',()=>{write('pace',el('kind').value==='power' ? 'power' : 'speed');setup(read().mode);});
  el('pullWkg').addEventListener('change',()=>{
    const value=el('pullWkg').valueAsNumber;
    if(Number.isFinite(value))write('pullWkg',Math.round(Math.max(.5,Math.min(8,value))*10)/10);
    setup(read().mode);
  });
  el('draftWkg').addEventListener('change',()=>{
    const value=el('draftWkg').valueAsNumber;
    if(Number.isFinite(value))write('pullWkg',Math.max(.5,Math.min(8,groupPullWkg(value,profile().weight))));
    setup(read().mode);
  });

  function action(kind){
    const {session}=read();
    if(!session)return false;
    const handled=kind==='join' ? session.pick(session.offer) : kind==='decline' ? session.decline() :
      kind==='leave' ? session.leave() :
      (kind==='faster' || kind==='slower') && session.member?.wkg ? session.adjustWkg(session.member.wkg+(kind==='faster' ? .1 : -.1)) :
      kind==='faster' || kind==='slower' ? session.adjust((session.member?.mph ?? 0)+(kind==='faster' ? .5 : -.5)) : false;
    if(handled && session.member?.wkg)write('pullWkg',session.member.wkg);
    if(handled){lastPaint=0;dirty();}
    return handled;
  }
  for(const key of ['join','decline','leave','faster','slower'])el(key).addEventListener('click',()=>action(key));
  el('pace-band').addEventListener('change',event=>{
    if(event.target.value.startsWith('speed:'))read().session?.adjust(Number(event.target.value.slice(6)));
    event.target.value='';
    dirty();
  });
  // "Riding with": pick any group speed, or ride on your own. Picking a speed while on your own
  // brings a group to you (you start on its last wheel).
  el('switch').addEventListener('change',event=>{
    const {session}=read(),value=event.target.value;
    if(!session)return;
    if(value==='solo')session.leave();
    else if(value.startsWith('speed:')){
      const mph=Number(value.slice(6));
      if(session.member)session.adjust(mph);else session.summon(mph);
    }
    event.target.blur();
    lastPaint=0;dirty();
  });
  el('radar-button').addEventListener('click',()=>{
    el('radar').hidden=!el('radar').hidden;
    el('radar-button').setAttribute('aria-expanded',String(!el('radar').hidden));
    lastPaint=0;
    dirty();
  });
  el('radar-list').addEventListener('click',event=>{
    const button=event.target.closest('button[data-group]');
    const {session}=read();
    const group=session?.groups.find(item=>item.id===button?.dataset.group);
    if(!group || group===session.member)return;
    session.chase=group;
    session.declined.delete(group.id);
    if(session.member)session.say('Leave your current group when you’re ready to chase');
    else session.say('Chasing '+label(group));
    lastPaint=0;dirty();
  });

  function paint(point,velocity,power,now){
    const {session,mode}=read(),hud=el('hud');
    hud.hidden=!session;
    if(!session)el('pull-alert').hidden=true;
    if(!session || now-lastPaint<200)return;
    lastPaint=now;
    const {weight,ftp,mass}=profile(),group=session.member,offered=session.offer,pickup=session.pickup;
    const status=group ? label(group)+' · '+(session.activeSprint ? 'Sprint' : session.director?.neutralNow && !session.warmup && !group.waiting ? 'Neutral roll-out' : session.openEffort ? 'Open effort' : group.waiting && Number.isFinite(group.off) ? 'Waiting for you · '+formatDistance(Math.max(0,group.off)) : group.sprint || group.regroup ? 'Regrouping' :
      session.warmup ? 'Rolling out' :
      session.recovery ? 'Recovery' : session.pulling ? 'Your pull · '+Math.max(0,Math.ceil(group.rotationAt))+' s' : session.rolling ? 'Rolling to the back' :
        'Position '+(session.slot+1)+' / '+(group.bots.length+1)) : 'Riding independently';
    const ahead=session.segments.find(item=>item.start>point.distance && item.start-point.distance<=500);
    const remaining=ahead ? ahead.start-point.distance : 0;
    const milestone=remaining>250 ? 500 : remaining>100 ? 250 : remaining>0 ? 100 : 0;
    if(milestone){
      const key=ahead.name+':'+milestone;
      if(key!==raceCue){raceCue=key;profile().announce?.(ahead.name+' in '+formatDistance(remaining));}
    }else raceCue='';
    const recent=session.time<session.noticeUntil ? session.notice : '';
    const pickupName=offered ? label(offered)+' group nearby' : pickup ? 'Merging with '+label(pickup.group) : '';
    el('headline').textContent=offered && !hud.open ? pickupName : status;
    // Pull timer: a bar under the headline that drains while you are on the front.
    const onPull=Boolean(group && session.pulling && !session.warmup && !group.regroup && !group.sprint && !session.activeSprint && !session.openEffort);
    const bar=el('pullbar');
    bar.hidden=!onPull;
    if(onPull){
      const share=Math.max(0,Math.min(1,group.rotationAt/(session.config.pull || 1)));
      bar.firstChild.style.width=(share*100).toFixed(1)+'%';
      bar.dataset.late=group.rotationAt<=5 ? 'true' : 'false';
    }
    hud.dataset.efficiency=session.efficiency ?? '';
    const running=session.sprint;
    const raceLine=running ? running.segment.name+' · '+formatTime(session.time-running.start)+' · '+
      formatDistance(Math.max(0,running.segment.finish-point.distance))+' left' : '';
    // The sprint box already shows the sprint's name, clock and distance; don't say it twice.
    const sprintBox=document.getElementById('sprint-hud');
    const sprintNote=sprintBox && !sprintBox.hidden ? '' : raceLine || (ahead ? ahead.name+' in '+formatDistance(remaining) : '');
    const briefNote=pickupName || recent || sprintNote;
    el('quick').hidden=!briefNote || hud.open;
    el('quick').textContent=briefNote;
    el('prompt').hidden=!offered && !pickup;
    if(offered || pickup){
      const target=offered ?? pickup.group,rear=session.rear(target),gap=session.gap(rear,point);
      const eta=gap<0 && target.speed>velocity+.2 ? Math.round(-gap/(target.speed-velocity))+' s' : '';
      const requirement=session.requirements(target.speed || target.goal,session.targetGrade(point),mass);
      const instruction=pickup && Number.isFinite(gap) ? gap<0 ? ' · Ease off to let the last wheel pass' :
        velocity+.75<rear.speed ? ' · Increase power to match speed' : velocity>rear.speed+1 ? ' · Ease into the draft' : ' · Hold pace' : '';
      el('prompt-text').textContent=pickupName+' · '+target.bots.length+' riders · '+(Number.isFinite(gap) ?
        formatDistance(Math.abs(gap))+(gap<0 ? ' behind' : ' ahead') : 'Match speed')+(eta ? ' · '+eta : '')+
        ' · Draft '+draftWatts(requirement,weight)+' · Pull '+watts(requirement.pulling,weight)+instruction;
    }
    el('join').hidden=!offered;
    el('decline').textContent=pickup ? 'Cancel pickup' : 'Let group pass';
    const nextPrompt=offered?.id ?? pickup?.group.id ?? '';
    if(nextPrompt && nextPrompt!==promptKey)hud.open=true;
    promptKey=nextPrompt;
    el('pace').hidden=!group;
    const picker=el('switch');
    if(document.activeElement!==picker){
      const list=choices(),key=list.map(item=>item.text).join();
      if(picker.dataset.built!==key){
        picker.replaceChildren(new Option('On my own (no group)','solo'),...list.map(item=>new Option(item.text+' group','speed:'+item.mph)),new Option('','custom'));
        picker.dataset.built=key;
      }
      const match=group && list.find(item=>Math.abs(item.mph-group.mph)<.02);
      const custom=picker.querySelector('option[value="custom"]');
      custom.hidden=!group || Boolean(match);
      custom.textContent=group ? label(group)+' group' : '';
      picker.value=!group ? 'solo' : match ? 'speed:'+match.mph : 'custom';
    }
    el('radar-button').hidden=mode!=='saturday' && session.groups.length===1;
    el('speed').textContent=group?.wkg ? speed(group.speed)+' · Pull '+group.wkg.toFixed(1)+' W/kg · Draft '+
      groupDraftWkg(group.wkg,profile().weight).toFixed(1)+' W/kg' :
      group ? speed(group.speed)+' · Target '+speed(group.goal*(session.warmup?.pace ?? 1)) : speed(velocity);
    const powerLine=Boolean(group?.wkg);
    el('pace-legend').textContent=powerLine ? 'Adjust pull W/kg (draft follows)' : 'Adjust current group speed';
    el('pace-band').hidden=powerLine;
    el('faster').setAttribute('aria-label',powerLine ? 'Raise pull by 0.1 W/kg' : 'Speed group up by half a mile per hour');
    el('slower').setAttribute('aria-label',powerLine ? 'Lower pull by 0.1 W/kg' : 'Slow group by half a mile per hour');
    el('power').textContent=Number.isFinite(power) ? watts(power,weight) : '—';
    el('optimal').textContent=session.optimal && !session.activeSprint ?
      Math.round(session.optimal.low)+'–'+Math.round(session.optimal.high)+' W · '+
      (session.optimal.low/weight).toFixed(2)+'–'+(session.optimal.high/weight).toFixed(2)+' W/kg' : '—';
    const saving=Math.round(groupPower(velocity,point.grade,mass)-groupPower(velocity,point.grade,mass,session.lastDraft ?? 0));
    const excess=session.optimal ? Math.max(0,Math.round((power ?? 0)-session.optimal.high)) : 0;
    el('saving').textContent=saving+' W saved'+(excess ? ' · '+excess+' W extra' : '');
    const seconds=group ? Math.ceil(session.recovery+group.rotationAt+Math.max(0,session.slot-session.columns)*session.config.pull) : 0;
    el('pull-clock').textContent=group ? session.warmup ? 'Pulls start after warm-up' : group.waiting ? 'The group is waiting for you' : group.regroup ? 'Regroup · '+Math.ceil(group.regroup)+' s' : session.pulling ?
      'Pull ends in '+Math.ceil(group.rotationAt)+' s' : 'Next pull in '+formatTime(seconds) : '—';
    paintRoster(session,group,point,seconds);
    const target=session.chase ?? session.lastGroup;
    const gap=target ? session.gap(session.rear(target),point) : Infinity;
    const upcoming=group && session.slot===session.columns && group.rotationAt<8 && !session.recovery && !session.activeSprint;
    const recommends=session.config.coach && group && session.stats.scored>=180 && session.stats.excess/session.stats.scored>18 && group.goal>0;
    const struggling=session.config.coach && !group && session.stats.drops>0 && velocity>0 && velocity<(target?.goal ?? 0)*.88;
    el('message').textContent=recent || raceLine || (ahead ? ahead.name+' in '+formatDistance(remaining) : upcoming ? 'Prepare to pull' :
      struggling ? 'Try a slower group or choose Friendly for the next ride.' :
      !group && Number.isFinite(gap) ? label(target)+' · '+formatDistance(Math.abs(gap))+(gap<0 ? ' behind' : ' ahead') :
      recommends ? 'You’re consistently above target. Consider a faster pace if it fits today’s workout.' : '');
    paintPullAlert(session,point,power);
    if(el('radar').hidden || !hud.open)return;
    const rows=session.groups.map(item=>{
      const dist=session.gap(session.rear(item),point), delta=item.speed-velocity;
      const eta=Number.isFinite(dist) && dist<0 && delta>.2 ? Math.ceil(-dist/delta) : null;
      const need=session.requirements(item.speed || item.goal,session.smoothGrade ?? 0,mass);
      const chase=Number.isFinite(dist) && dist>10 && item!==group ? groupPower(item.speed+dist/session.config.catchTime,point.grade,mass) : null;
      const line=(session.time<item.launch ? 'Starts in '+Math.ceil(item.launch-session.time)+' s' :
        !Number.isFinite(dist) ? 'Away from your road' : formatDistance(Math.abs(dist))+(dist<0 ? ' behind' : ' ahead'))+
        ' · '+speed(item.speed)+' · '+item.bots.length+' riders'+(eta!==null ? ' · Closing in '+formatTime(eta) : '');
      return {id:item.id,title:label(item)+(item===group ? ' · Your group' : item===session.chase ? ' · Chase target' : ''),
        line,need:'Draft '+draftWatts(need,weight)+' · Pull '+Math.round(need.pulling)+' W'+(chase===null ? '' : ' · Chase ≈ '+Math.round(chase)+' W'),
        disabled:item===group,color:item.color};
    });
    const signature=JSON.stringify(rows);
    if(signature===last)return;
    last=signature;
    const items=el('radar-list');
    for(const [i,row] of rows.entries()){
      let item=items.children[i];
      if(!item){
        item=document.createElement('li');
        item.innerHTML='<button type="button"><strong></strong><span></span><small></small></button>';
        items.append(item);
      }
      const button=item.firstElementChild;
      button.dataset.group=row.id;button.disabled=row.disabled;
      button.style.setProperty('--group-color','#'+row.color.toString(16).padStart(6,'0'));
      for(const [j,value] of [row.title,row.line,row.need].entries())if(button.children[j].textContent!==value)button.children[j].textContent=value;
    }
    while(items.children.length>rows.length)items.lastElementChild.remove();
  }
  // Big, centred warning before and during your turn on the front.
  let pullCue='';
  // Right-hand group list (Zwift-style): who is in your group, their effort and gap, your row
  // highlighted, and a countdown bar to your pull (or draining through it).
  let roster=null;
  function paintRoster(session,group,point,seconds){
    if(!roster){
      const host=document.getElementById('earth-hud');
      if(!host)return;
      roster=document.createElement('section');
      roster.id='zw-group';roster.className='zw-group';roster.setAttribute('aria-label','Your group');
      roster.innerHTML='<div class="zw-group-head"><span class="zw-group-name"></span><span class="zw-group-count"></span></div>'
        +'<ol class="zw-group-list"></ol><div class="zw-group-pull"></div><div class="zw-group-bar"><b></b></div>';
      host.append(roster);
    }
    roster.hidden=!group;
    if(!group)return;
    const me=point.distance,grade=point.grade ?? 0;
    const riders=[...group.bots.map(bot=>({name:bot.name,d:bot.distance,v:bot.speed})),{name:'You',d:me,v:group.speed,you:true}]
      .sort((a,b)=>b.d-a.d);
    const front=riders[0].d,pace=Math.max(1,group.speed);
    const rows=riders.slice(0,8).map((rider,i)=>{
      const kg=groupPower(Math.max(0,rider.v),grade,83,i===0 ? 0 : .3)/75;
      const gap=(front-rider.d)/pace;
      return '<li'+(rider.you ? ' class="you"' : '')+'><span>'+(i+1)+'</span><b>'+rider.name.replace(/[<&]/g,'')+'</b><em>'+
        (rider.you ? '' : kg.toFixed(1)+' W/kg')+'</em><small>'+(i===0 ? 'front' : '+'+gap.toFixed(1)+'s')+'</small></li>';
    }).join('');
    const list=roster.querySelector('.zw-group-list');
    if(list.dataset.html!==rows){list.innerHTML=rows;list.dataset.html=rows;}
    roster.querySelector('.zw-group-name').textContent=session.director ? 'SATURDAY RIDE' : label(group).toUpperCase()+' GROUP';
    roster.querySelector('.zw-group-count').textContent=riders.length+' RIDERS';
    const pulling=session.pulling && !session.warmup && !group.regroup;
    const cycle=Math.max(1,session.config.pull*Math.max(1,group.bots.length+1-session.columns));
    roster.querySelector('.zw-group-pull').textContent=session.warmup ? 'Pulls start after warm-up' : group.regroup ? 'Regrouping' :
      pulling ? 'Your pull · '+Math.max(0,Math.ceil(group.rotationAt))+' s' : 'Your pull in '+formatTime(seconds);
    const share=pulling ? group.rotationAt/(session.config.pull || 1) : 1-Math.min(1,seconds/cycle);
    const bar=roster.querySelector('.zw-group-bar');
    bar.dataset.state=pulling ? 'pull' : 'wait';
    bar.firstChild.style.width=(Math.max(0,Math.min(1,share))*100).toFixed(1)+'%';
  }

  function paintPullAlert(session,point,power){
    const box=el('pull-alert'),group=session.member;
    const show=(state,title,detail)=>{
      box.hidden=false;box.dataset.state=state;
      if(el('pull-alert-title').textContent!==title)el('pull-alert-title').textContent=title;
      if(el('pull-alert-detail').textContent!==detail)el('pull-alert-detail').textContent=detail;
    };
    box.hidden=true;
    if(!group || session.config.sitIn || session.warmup || session.activeSprint || session.openEffort ||
      group.sprint || group.regroup || session.recovery){pullCue='';return;}
    const {mass}=profile(),round=value=>Math.round(value/5)*5;
    const range=(low,high)=>round(low)+'–'+round(high)+' W';
    if(session.pulling){
      const target=session.optimal;
      if(!target)return;
      const pulled=session.config.pull-group.rotationAt;
      const short=Number.isFinite(power) ? target.low-power : 0;
      const swing=Math.max(0,Math.ceil(groupWeakPullLimit-(session.weakPull ?? 0)));
      if(short>target.low*.15 && (session.weakPull ?? 0)>1)
        show('low','Ramp up! '+Math.round(short)+' W short','Hold '+range(target.low,target.high)+' · swinging off in '+swing+' s');
      else if(pulled<6)show('go','Your pull · ramp up now','Hold '+range(target.low,target.high)+' for '+Math.ceil(group.rotationAt)+' s');
      if(pullCue!=='pull'){pullCue='pull';profile().announce?.('Your pull. Ramp up.');}
      return;
    }
    // Next in line: the rider ahead of you is on the front.
    if(session.slot!==session.columns || session.rolling || group.rotationAt>10){if(session.slot!==session.columns)pullCue='';return;}
    const grade=session.targetGrade(point);
    const need=session.requirements(Math.max(group.speed,group.cruise),grade,mass).pulling;
    const seconds=Math.ceil(group.rotationAt);
    show(seconds<=3 ? 'ready' : 'soon','Your pull in '+seconds+' s','Get ready to ramp up to about '+round(need)+' W');
    if(pullCue!=='soon'){pullCue='soon';profile().announce?.('Your pull in '+seconds+' seconds. Get ready to ramp up.');}
  }

  return {setup,reset,paint,action};
}

function speedGroupSummaryRows(summary,formatTime,units){
  if(!summary?.groups || !Array.isArray(summary.sprints))return [];
  const sat=summary.saturday;
  const reading=(n,unit,digits=0)=>Number.isFinite(n) ? n.toFixed(digits)+' '+unit : '—';
  return [
    ...(sat ? [['Surges held',sat.held+' / '+sat.surges],['Sprint points',String(sat.points)],['Gaps closed',String(sat.gaps)],['Bridges',String(sat.bridges)],
      ...(sat.santa ? [['Santa','Caught 🎅']] : [])] : []),
    ...Object.values(summary.groups).map(group=>[group.label+' group',formatTime(group.seconds)]),
    ['Drafting power',reading(summary.draftAverage,'W')],['Pulling power',reading(summary.pullAverage,'W')],
    ['Draft energy saved',reading(summary.saved/1000,'kJ',1)],['Excess energy',reading(summary.excess/1000,'kJ',1)],
    ['Time in optimal range',reading(summary.efficiency===null ? null : summary.efficiency*100,'%')],
    ['Pulls',String(summary.pulls)],['Average pull duration',reading(summary.averagePull,'s',1)],['Times dropped',String(summary.drops)],
    ['Pickups joined / missed',summary.pickups+' / '+summary.failed],['Group changes',String(summary.changes)],['Successful chases',String(summary.chases)],
    ['Pace adjustments',String(summary.adjustments)],['Riding independently',formatTime(summary.independent)],
    ...summary.sprints.map(sprint=>[sprint.name,'#'+sprint.place+' · '+sprint.seconds.toFixed(2)+' s · '+Math.round(sprint.average)+' W avg · '+
      Math.round(sprint.peak)+' W peak'+(units ? ' · '+(sprint.speed*units.speedFactor).toFixed(1)+' '+units.speed : '')+
      (sprint.best ? ' · Personal best' : sprint.personalBest ? ' · Best '+sprint.personalBest.toFixed(2)+' s' : '')])
  ];
}
