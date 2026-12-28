'use strict';

/* The home screen: one ride, one place, one button.
   What you'll ride, where, its setup if it has any, and Ride. Changing the ride or the place opens a
   short list and one tap picks it. Everything else is behind More.
   The older home sections (home-v2.js, home-dash.js) stay in the page, out of sight: they hold the
   real controls, and this file presses them. */
(() => {
  const $=id=>document.getElementById(id);
  const screen=$('setup-screen');
  if(!screen || !$('open-ride'))return;
  const make=(tag,name,text)=>{const el=document.createElement(tag);if(name)el.className=name;if(text!==undefined)el.textContent=text;if(tag==='button')el.type='button';return el;};
  const store={get(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}},set(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}};
  const routeKey='ridge-home-route-v1',groupKey='ridge-home-group-v2';
  const pressed=id=>$(id)?.getAttribute('aria-pressed')==='true',company=()=>$('pace-mode').value;
  const imperial=()=>store.get('ridge-ride-settings-v2')?.units==='imperial';
  const far=metres=>(metres/(imperial() ? 1609.344 : 1000)).toFixed(1)+(imperial() ? ' mi' : ' km');

  // ---------- The card ----------
  document.body.classList.add('simple');
  const home=make('div','sh');home.id='simple-home';
  home.innerHTML='<div class="sh-hello"><h1 id="sh-hello"></h1><p id="sh-week"></p></div>'+
    '<section class="sh-card" aria-label="Your ride"><img id="sh-image" alt=""><div class="sh-body">'+
    '<button type="button" class="sh-row" id="sh-type" aria-haspopup="dialog"><small>Ride</small><strong></strong><i>Change</i></button>'+
    '<button type="button" class="sh-row" id="sh-where" aria-haspopup="dialog"><small>Where</small><strong></strong><span></span><i>Change</i></button>'+
    '<button type="button" class="sh-row" id="sh-setup" aria-haspopup="dialog"><small>Setup</small><strong></strong><span></span><i>Change</i></button>'+
    '<button type="button" class="sh-row" id="sh-look" aria-haspopup="dialog"><small>Theme</small><strong></strong><span></span><i>Change</i></button>'+
    '<div id="sh-extra"></div><div id="sh-go"></div></div></section>'+
    '<button type="button" class="sh-plan" id="sh-plan" hidden><span></span><i>Open</i></button>'+
    '<button type="button" class="sh-devices" id="sh-devices" aria-haspopup="dialog">'+
    [['trainer','🚲','Trainer'],['heart','❤️','Heart rate'],['cadence','🔄','Cadence'],['controls','🎮','Controls']].map(([id,icon,name])=>
      '<span class="sh-device" data-device="'+id+'"><b aria-hidden="true">'+icon+'</b><strong>'+name+'</strong><small></small></span>').join('')+
    '<i>Connect devices</i></button><div id="sh-notes"></div><div id="sh-park" hidden></div>';
  screen.prepend(home);
  $('sh-go').append($('open-ride'));
  // The real controls move here, so there is only ever one of each.
  $('sh-extra').append($('arcade-level-picker'),$('workout-loaded'));
  $('sh-park').append(document.querySelector('.setup-device'));   // the Devices screen (devices.js) presses its buttons
  $('sh-devices').addEventListener('click',()=>window.ridgeDevices?.open());
  $('sh-notes').append($('saved-ride-banner'),$('setup-error'));

  const set=(id,part,text)=>{const el=$(id).querySelector(part);if(el.textContent!==text)el.textContent=text;};

  // ---------- Lists ----------
  function sheet(id,title){
    const box=make('dialog','setup-dialog sh-sheet');box.id=id;box.setAttribute('aria-label',title);
    const head=make('div','sh-sheet-head'),back=make('button','sh-back','‹'),close=make('button','sh-close','×'),name=make('h2','',title);
    back.setAttribute('aria-label','Back');back.hidden=true;close.setAttribute('aria-label','Close');close.addEventListener('click',()=>box.close());
    const list=make('div','sh-list');head.append(back,name,close);box.append(head,list);document.body.append(box);
    box.addEventListener('click',event=>{if(event.target===box)box.close();});
    return {box,list,back,name,open(){if(!box.open)box.showModal();box.scrollTop=0;}};
  }
  function row({title,text='',image='',icon='',on=false,act}){
    const button=make('button','sh-item');
    if(image){const img=make('img');img.src=image;img.alt='';img.loading='lazy';button.append(img);}
    else if(icon){const mark=make('span','sh-icon');mark.dataset.icon=icon;button.append(mark);}
    const words=make('span','sh-words');words.append(make('strong','',title));if(text)words.append(make('small','',text));
    button.append(words);
    if(on){button.setAttribute('aria-current','true');button.append(make('b','sh-tick','✓'));}
    button.addEventListener('click',()=>act(button));
    return button;
  }

  // ---------- What kind of ride ----------
  const groups=[['club','The regulars','Surges, sprints and banter'],['group','Steady group','One set speed, smooth paceline'],
    ['traditional','Paceline by power','You set the watts per kilo'],['pacers','Pacers','A few riders to chase or draft']];
  const groupNames=Object.fromEntries(groups.map(([id,name])=>[id,name]));
  // The Saturday Ride is a place: the loop with the regulars on it. Other roads get a steady group.
  // Each remembers the kind of group last chosen there.
  const saturday='The Saturday Ride',spot=()=>onSeminole() ? 'saturday' : 'road';
  const groupHere=()=>{const kind=store.get(groupKey)?.[spot()];return groupNames[kind] ? kind : onSeminole() ? 'club' : 'group';};
  function matchGroup(){const now=current();if(now.kind==='group' && now.type!==groupHere())ridingWith(groupHere(),true);}
  function current(){
    for(const [id,name] of [['mode-courier','Courier run'],['mode-heist','Teddy Heist'],['mode-outbreak','Zombie Outbreak']])if(pressed(id))return {kind:'game',name};
    if(pressed('mode-race'))return {kind:'race',name:'Race',setup:'Race settings',open:()=>$('mode-race').click()};
    if(pressed('mode-buckets'))return {kind:'workout',name:'Power Buckets',setup:'Targets',open:()=>$('mode-buckets').click()};
    if(!$('workout-loaded').hidden)return {kind:'workout',name:'Workout'};
    if(company()==='solo')return {kind:'solo',name:'Solo ride'};
    const type=groupNames[company()] ? company() : 'pacers';
    return {kind:'group',type,name:'Group ride',setup:groupNames[type],detail:groupSetup(type),open:()=>$('group-paceline-options').click()};
  }
  function groupSetup(type){
    if(type==='pacers')return 'Riders and power';
    const count=$('groups-count').value,band=$('groups-band'),speed=$('groups-custom').closest('label').hidden ? band.selectedOptions[0]?.textContent : $('groups-custom').value+' '+$('groups-custom-unit').textContent;
    return [type==='traditional' ? $('groups-pullWkg').value+' W/kg pulls' : speed,count ? count+' riders + you' : '',$('groups-sitIn').checked ? 'sitting in' : ''].filter(Boolean).join(' · ');
  }
  function plain(){                                       // back to an ordinary ride from a race, workout or game
    if(['mode-courier','mode-heist','mode-outbreak','mode-buckets','mode-race'].some(pressed))$('mode-ride').click();
    if(!$('workout-loaded').hidden)$('workout-unload').click();
  }
  function ridingWith(value,quiet=false){
    const played=['mode-courier','mode-heist','mode-outbreak'].some(pressed);
    plain();
    if(played){                                           // games have their own place, so go back to the road from before
      const last=store.get(routeKey) ?? 'seminole';
      if(last==='seminole' || find(last))void pick(last,false);
    }
    $('pace-mode').value=value;
    $('pace-mode').dispatchEvent(new CustomEvent('change',{bubbles:true,detail:quiet ? 'quiet' : null}));
    setTimeout(paint,80);
  }
  const types=sheet('sh-types','What kind of ride?');
  function typeMenu(){
    const now=current(),go=act=>()=>{types.box.close();act();setTimeout(paint,80);},more=(title,items)=>()=>{
      types.name.textContent=title;types.back.hidden=false;types.list.replaceChildren(...items.map(item=>row({...item,act:go(item.act)})));types.list.firstChild.focus();};
    types.name.textContent='What kind of ride?';types.back.hidden=true;
    types.list.replaceChildren(
      row({title:'Solo ride',text:'Just you and the road',icon:'account',on:now.kind==='solo',act:go(()=>ridingWith('solo'))}),
      row({title:'Group ride',text:'The regulars, a steady paceline or pacers',icon:'riders',on:now.kind==='group',act:go(()=>ridingWith(now.kind==='group' ? now.type : groupHere()))}),
      row({title:'Story Ride',text:'Time travel through old Florida',icon:'story',act:go(()=>window.ridgeStory?.open())}),
      row({title:'Race',text:'One race, or a whole career',icon:'race',on:now.kind==='race',act:more('Race',[
        {title:'Single race',text:'Pick a field, a level and a length',icon:'race',act:()=>$('mode-race').click()},
        {title:'Career',text:'Start as a Cat 5 and race your way to the pros',icon:'trophy',act:()=>$('mode-career').click()}])}),
      row({title:'Workout',text:'Intervals, or fill the power buckets',icon:'workout',on:now.kind==='workout',act:more('Workout',[
        {title:'Intervals',text:'Pick a workout. The trainer sets the power.',icon:'workout',act:()=>$('workout-open').click()},
        {title:'Power Buckets',text:'Fill the buckets by riding in each zone',icon:'bucket',act:()=>$('mode-buckets').click()}])}),
      row({title:'Games',text:'Deliveries, teddy bears and zombies',icon:'zombie',on:now.kind==='game',act:more('Games',[
        {title:'Courier run',text:'Deliver packages against the clock',icon:'package',act:()=>$('mode-courier').click()},
        {title:'Teddy Heist',text:'Sprint away with the teddy loot',icon:'bear',act:()=>$('mode-heist').click()},
        {title:'Zombie Outbreak',text:'Outrun the horde',icon:'zombie',act:()=>$('mode-outbreak').click()}])}));
  }
  types.back.addEventListener('click',typeMenu);
  $('sh-type').addEventListener('click',()=>{typeMenu();types.open();});
  $('sh-setup').addEventListener('click',()=>current().open?.());

  // ---------- Group ride: one window for all four kinds ----------
  const setup=$('company-setup'),kinds=make('div','sh-kinds');kinds.setAttribute('role','radiogroup');kinds.setAttribute('aria-label','Kind of group');
  for(const [id,name,text] of groups){
    const button=make('button','');button.dataset.kind=id;button.setAttribute('role','radio');button.append(make('strong','',name),make('small','',text));
    button.addEventListener('click',()=>{store.set(groupKey,{...store.get(groupKey),[spot()]:id});if(company()!==id)ridingWith(id);});
    kinds.append(button);
  }
  $('company-setup-help').before(kinds);
  const expect=make('p','sh-expect');$('company-setup-host').after(expect);
  // The questions that matter stay in view; the rest go under More options.
  const extra=$('groups-interval').closest('.group-fields');
  extra.prepend(...['pull','policy','clubCalls','clubCoach','clubCars'].map(id=>$('groups-'+id).closest('label')),$('groups-club-credit'));
  $('groups-estimate').hidden=true;
  function paintGroup(){
    if(!setup.open)return;
    $('company-setup-title').textContent='Group ride';
    for(const button of kinds.children)button.setAttribute('aria-checked',String(button.dataset.kind===(setup.dataset.type || company())));
    const text=$('groups-estimate').textContent,draft=text.match(/Draft ([\d–-]+) W/),pull=text.match(/Pull ([\d–-]+) W/);
    const say=setup.dataset.type!=='pacers' && draft ? 'Expect about '+draft[1]+' watts in the bunch'+(pull && !$('groups-sitIn').checked ? ' and '+pull[1]+' on the front.' : '.') : '';
    if(expect.textContent!==say)expect.textContent=say;
  }
  new MutationObserver(paintGroup).observe(setup,{attributes:true,attributeFilter:['open','data-type']});
  setup.addEventListener('close',()=>setTimeout(paint,60));

  // ---------- Where ----------
  const places=sheet('sh-places','Where to?'),seminoleSetup=make('div','sh-seminole');
  seminoleSetup.append($('seminole-direction-control'),$('seminole-start-control'));
  $('sh-park').append(seminoleSetup);                    // ride.js looks these up at any time, so they never leave the page
  const status=make('p','sh-status');status.setAttribute('role','status');places.list.before(status);
  const picture=id=>{const name=id.replace('featured-','');return ['clermont-hills','cocoa-beach','cross-seminole','enterprise','lake-mary','space-coast','st-johns','lake-monroe'].includes(name) ? 'home-img/'+(name==='lake-monroe' ? 'st-johns' : name)+'.webp' : 'home-img/clermont-hills.webp';};
  const savedRoutes=()=>{const value=store.get('ridge-earth-routes-v1');return Array.isArray(value?.routes) ? [...value.routes].sort((a,b)=>(value.favorites?.includes(b.id) ? 1 : 0)-(value.favorites?.includes(a.id) ? 1 : 0) || (b.savedAt ?? 0)-(a.savedAt ?? 0)) : [];};
  const find=id=>featuredRoutes.find(item=>item.id===id) ?? savedRoutes().find(item=>item.id===id);
  let loading=null,pending=null;
  const region=()=>$('setup-route-region').textContent,network=()=>region()==='Granite Pass World' || /Earth|Uploaded/.test(region());
  const onSeminole=()=>!network() && $('route-map').value==='seminole';
  function pick(id,remember=true){
    if(id==='seminole'){
      pending=null;window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'seminole'}));
      if(remember)store.set(routeKey,'seminole');
      matchGroup();paint();return Promise.resolve('');
    }
    const route=find(id);
    if(!route || !window.ridgeSetup)return Promise.resolve('That route isn’t on this device.');
    if(!Array.isArray(route.coordinates) && !route.tiles?.length){void earthUI.show(route);return Promise.resolve('');}
    pending=route;paint();
    const job=loading=(async()=>{
      try{
        window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'earth'}));
        const problem=await window.ridgeSetup.pick(route);
        if(!problem && remember)store.set(routeKey,id);
        if(!problem)matchGroup();
        return problem;
      }catch(error){console.warn('Route',error);return 'Couldn’t load that route. Check your connection and try again.';}
      finally{if(loading===job){loading=null;pending=null;}setTimeout(paint,80);}
    })();
    return job;
  }
  function placeMenu(){
    $('sh-park').append(seminoleSetup);
    const now=$('home-route-name').textContent,saved=savedRoutes(),later=act=>()=>{places.box.close();act();};
    const choose=id=>async button=>{
      status.textContent='';button.classList.add('busy');
      const problem=await pick(id);
      button.classList.remove('busy');
      if(problem)status.textContent=problem;
      else if(id==='seminole')placeMenu();                  // its start and direction are right there
      else if(places.box.open)places.box.close();
    };
    const line=route=>[far(route.distance),route.place ?? (Array.isArray(route.coordinates) ? 'Your GPX' : '')].filter(Boolean).join(' · ');
    const list=[row({title:saturday,text:far(SeminoleRoute.length)+' · The Seminole group ride loop',image:'home-img/seminole.webp',on:onSeminole(),act:choose('seminole')})];
    if(onSeminole())list.push(seminoleSetup);
    if(saved.length)list.push(make('h3','','Your routes'),...saved.slice(0,8).map(route=>row({title:route.name,text:line(route),icon:'link',on:network() && now===route.name,act:choose(route.id)})));
    list.push(make('h3','','Central Florida'),...[...featuredRoutes].sort((a,b)=>a.name.localeCompare(b.name)).map(route=>row({title:route.name,text:line(route),image:picture(route.id),on:network() && now===route.name,act:choose(route.id)})));
    list.push(make('h3','','Somewhere else'),
      row({title:'Granite Pass World',text:'Mountains, lakes and Granite City',image:'home-img/granite.webp',on:region()==='Granite Pass World',act:later(()=>earthRoutes.browse('granite-world'))}),
      row({title:'Draw your own',text:'Start anywhere in Central Florida',icon:'globe',act:later(()=>$('mode-earth').click())}),
      row({title:'Add a GPX file',text:'From Strava, Garmin and others',icon:'link',act:later(()=>earthRoutes.browse('uploaded'))}),
      row({title:'Search all routes',text:'Including pro race stages',icon:'chart',act:later(()=>earthRoutes.browse('earth'))}));
    places.list.replaceChildren(...list);
  }
  $('sh-where').addEventListener('click',()=>{status.textContent='';placeMenu();places.open();});
  // Pressed Ride while the road is still loading? Finish loading, then go.
  $('sh-go').addEventListener('click',event=>{              // the parent, so this runs before the button's own handlers
    if(!loading)return;
    event.preventDefault();event.stopPropagation();
    void loading.then(problem=>{if(!problem)$('open-ride').click();});
    paint();
  },true);

  // ---------- More ----------
  const more=sheet('sh-more','More');
  const moreButton=make('button','nav-item','More');moreButton.id='nav-more';moreButton.dataset.icon='more';moreButton.setAttribute('aria-haspopup','dialog');
  document.querySelector('.header-actions .nav-spacer').before(moreButton);
  const friends=sheet('sh-friends','Ride with friends'),live=$('live-create')?.closest('section,article,.dash-card');
  if(live)friends.list.append(live);
  moreButton.addEventListener('click',()=>{
    const go=id=>()=>{more.box.close();$(id).click();},signed=$('account-open').textContent.trim();
    more.list.replaceChildren(
      row({title:'Settings',text:'Theme, graphics, units and controls',icon:'settings',act:go('nav-settings')}),
      row({title:'Rider profile',text:'Name, weight, FTP and jersey',icon:'account',act:go('profile-open')}),
      row({title:signed==='Sign in' ? 'Sign in' : 'Account',text:signed==='Sign in' ? 'Keep your rides on every device' : signed,icon:'account',act:go('account-open')}),
      row({title:'Performance',text:'Fitness, records and goals',icon:'chart',act:go('performance-open')}),
      row({title:'Riders',text:'The riders you’ve met',icon:'riders',act:go('riders-open')}),
      row({title:'Connected apps',text:'Strava, Intervals.icu and others',icon:'link',act:go('intervals-open')}),
      ...['install-app','install-android'].filter(id=>$(id) && !$(id).hidden).slice(0,1).map(id=>row({title:'Install the app',text:'Put Ridge Ride on this device',icon:'devices',act:go(id)})),
      ...(live ? [row({title:'Ride with friends',text:'Early test: works between windows on one computer',icon:'riders',act:()=>{more.box.close();friends.open();}})] : []),
      $('build-label'));
    more.open();
  });

  // ---------- Theme, light and weather ----------
  // The same three controls live in Settings (Scene tuning), so they can be changed mid-ride too.
  const look=sheet('sh-looks','Theme and weather');
  const lights=[['day','Daylight'],['seven','Sunrise'],['gold','Golden hour'],['cloud','Overcast'],['night','Night'],['now','Live']];
  const skies=[['clear','Dry'],['rain','Rain'],['storm','Storm'],['random','Surprise me'],['today','Today’s real weather']];
  const skyNotes={clear:'No rain, no wind.',rain:'Rain from start to finish.',storm:'Starts fine. A thunderstorm builds, breaks over you, then clears.',
    random:'You won’t know until it happens: a shower, a thunderstorm, or nothing at all.',today:'Whatever it’s doing on that road right now.'};
  const theme=()=>window.ridgeThemes?.current ?? 'none',snowy=()=>['christmas','snowday'].includes(theme());
  const skyName=id=>snowy() ? {rain:'Heavy snow',storm:'Snowstorm'}[id] ?? skies.find(sky=>sky[0]===id)?.[1] : skies.find(sky=>sky[0]===id)?.[1];
  function choose(id,value){const input=$(id);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
  function lookMenu(){
    const chips=(title,list,value,act,note='',off=false)=>{
      const box=make('div','sh-chips');box.setAttribute('role','radiogroup');box.setAttribute('aria-label',title);
      for(const [id,name] of list){
        const chip=make('button','',name);chip.setAttribute('role','radio');chip.setAttribute('aria-checked',String(id===value));chip.disabled=off;
        chip.addEventListener('click',()=>{act(id);lookMenu();paint();});box.append(chip);
      }
      return [make('h3','',title),box,...(note ? [make('p','sh-note',note)] : [])];
    };
    const scary=theme()==='halloween',light=$('lighting').value,sky=$('weather').value,done=make('button','sh-done','Done');
    done.addEventListener('click',()=>look.box.close());
    look.list.replaceChildren(
      ...chips('Theme',(window.ridgeThemes?.list ?? [['none','No theme']]),theme(),id=>window.ridgeThemes?.set(id)),
      ...chips('Light',lights,scary ? 'night' : light,id=>choose('lighting',id),scary ? 'Halloween is always after dark.' : light==='now' ? 'Matches the real time of day where you’re riding.' : '',scary),
      ...chips('Weather',skies.map(([id])=>[id,skyName(id)]),sky,id=>choose('weather',id),snowy() && sky==='rain' ? 'Snowing hard from start to finish.' : snowy() && sky==='storm' ? 'Starts gentle. A snowstorm with lightning rolls in, then clears.' : skyNotes[sky]),done);
  }
  $('sh-look').addEventListener('click',()=>{lookMenu();look.open();});

  // ---------- Keeping it current ----------
  let noted='';
  function note(){                                        // a route started from the full library counts as the last one too
    const name=$('setup-route-region').dataset.routeName;
    if(pending || !name || name===noted)return;
    noted=name;
    const chosen=featuredRoutes.find(item=>item.name===name) ?? savedRoutes().find(item=>item.name===name);
    if(chosen && store.get(routeKey)!==chosen.id)store.set(routeKey,chosen.id);
  }
  function paint(){
    note();
    if(document.body.dataset.screen!=='setup')return;
    const now=current(),game=now.kind==='game';
    set('sh-type','strong',now.name);
    const name=pending?.name ?? $('home-route-name').textContent,unset=!pending && !$('home-route-pending').hidden;
    set('sh-where','strong',unset ? 'Choose a route' : onSeminole() && !pending ? saturday : name);
    set('sh-where','span',pending ? 'Loading…' : unset ? '' : $('setup-route-stats').textContent);
    $('sh-where').hidden=game;
    $('sh-setup').hidden=!now.setup;if(now.setup){set('sh-setup','strong',now.setup);set('sh-setup','span',now.detail ?? '');}
    set('sh-look','strong',window.ridgeThemes?.list.find(([id])=>id===theme())?.[1] ?? 'No theme');
    set('sh-look','span',[theme()==='halloween' ? 'Night' : lights.find(([id])=>id===$('lighting').value)?.[1],skyName($('weather').value)].filter(Boolean).join(' · '));
    const route=network() || pending ? featuredRoutes.find(item=>item.name===name) : null;
    const src=game || region()==='Granite Pass World' && !pending ? 'home-img/granite.webp' : route ? picture(route.id) : onSeminole() && !pending ? 'home-img/seminole.webp' : network() || pending ? 'home-img/clermont-hills.webp' : 'home-img/granite.webp';
    if($('sh-image').getAttribute('src')!==src)$('sh-image').src=src;
    let linked=0;
    for(const [id,on,reading] of window.ridgeDevices?.state() ?? []){
      const chip=$('sh-devices').querySelector('[data-device="'+id+'"]'),words=on ? reading || 'Connected' : 'Not connected';
      if(on)linked++;
      if(chip.dataset.on!==String(on))chip.dataset.on=String(on);
      if(chip.lastChild.textContent!==words)chip.lastChild.textContent=words;
    }
    set('sh-devices','i',linked ? 'Manage devices' : 'Connect devices');
    const hello=$('home-greeting').textContent;if($('sh-hello').textContent!==hello)$('sh-hello').textContent=hello;
    const rides=$('week-rides').textContent,week=/^[1-9]/.test(rides) ? rides+' · '+$('week-distance').textContent+' this week' : '';
    if($('sh-week').textContent!==week)$('sh-week').textContent=week;
    if(setup.open)paintGroup();
  }
  async function plan(){
    try{
      const today=calendarDay(new Date()),item=(await rideCalendarStore.list('plans')).find(row=>row.kind==='plan' && row.day===today && !row.done);
      $('sh-plan').hidden=!item;if(item)set('sh-plan','span','Today’s plan: '+(item.title || 'Workout'));
    }catch{$('sh-plan').hidden=true;}
  }
  $('sh-plan').addEventListener('click',()=>$('calendar-open').click());
  for(const id of ['ride-summary','calendar-dialog'])$(id)?.addEventListener('close',plan);
  setInterval(paint,400);paint();void plan();

  // Back where you left off, or the Saturday loop the first time.
  const last=store.get(routeKey) ?? 'seminole';
  setTimeout(()=>{
    if(document.body.dataset.screen!=='setup' || loading || network() || current().kind==='game')return;
    void pick(last==='seminole' || find(last) ? last : 'seminole',false);
  },last==='seminole' ? 0 : 900);
  window.ridgeHome={pick,paint};
})();
