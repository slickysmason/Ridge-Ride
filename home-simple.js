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
    '<button type="button" class="sh-row" id="sh-type" aria-haspopup="dialog"><small>Ride</small><strong></strong><span></span><i>Change</i></button>'+
    '<button type="button" class="sh-row" id="sh-where" aria-haspopup="dialog"><small>Where</small><strong></strong><span></span><i>Change</i></button>'+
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
      if(isLoop(last) || find(last))void pick(last,false);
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
  // One row for the ride: a group ride opens its own settings, with the way back to every other kind of ride.
  const allRides=()=>{typeMenu();types.open();};
  $('sh-type').addEventListener('click',()=>{const now=current();if(now.kind==='group')now.open();else allRides();});

  // ---------- Group ride: one window for all four kinds ----------
  const setup=$('company-setup'),kinds=make('div','sh-kinds');kinds.setAttribute('role','radiogroup');kinds.setAttribute('aria-label','Kind of group');
  for(const [id,name,text] of groups){
    const button=make('button','');button.dataset.kind=id;button.setAttribute('role','radio');button.append(make('strong','',name),make('small','',text));
    button.addEventListener('click',()=>{store.set(groupKey,{...store.get(groupKey),[spot()]:id});if(company()!==id)ridingWith(id);});
    kinds.append(button);
  }
  $('company-setup-help').before(kinds);
  const expect=make('p','sh-expect');kinds.after(expect);
  const back=make('button','sh-all-rides','‹ All rides');back.addEventListener('click',()=>{setup.close();allRides();});
  setup.querySelector('.setup-dialog-head').prepend(back);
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
  const picture=raw=>{const id=ridgeBadges.base(raw);if(/^(granite|race-stage)-/.test(id))return 'home-img/granite.webp';const name=id.replace('featured-','');return ['clermont-hills','cocoa-beach','cross-seminole','enterprise','lake-mary','space-coast','st-johns','lake-monroe'].includes(name) ? 'home-img/'+(name==='lake-monroe' ? 'st-johns' : name)+'.webp' : 'home-img/clermont-hills.webp';};
  const find=id=>ridgeBadges.find(id)?.route ?? null;
  let loading=null,pending=null;
  const region=()=>$('setup-route-region').textContent,network=()=>region()==='Granite Pass World' || /Earth|Uploaded/.test(region());
  const onSeminole=()=>!network() && $('route-map').value==='seminole';
  const isLoop=id=>ridgeBadges.base(id)==='seminole';      // The Saturday Ride's loop, either way round
  function pick(id,remember=true){
    if(isLoop(id)){
      pending=null;window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'seminole'}));
      const way=$('seminole-direction'),want=id==='seminole' ? 'reverse' : 'gpx';
      if(way.value!==want){way.value=want;way.dispatchEvent(new Event('change',{bubbles:true}));}
      if(remember)store.set(routeKey,id);
      matchGroup();paint();return Promise.resolve('');
    }
    const route=find(id);
    if(!route || !window.ridgeSetup)return Promise.resolve('That route isn’t on this device.');
    if(!route.backwards && !route.granite && !Array.isArray(route.coordinates) && !route.tiles?.length){void earthUI.show(route);return Promise.resolve('');}
    pending=route;paint();
    const job=loading=(async()=>{
      try{
        window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:(route.backwards ?? route).granite ? 'granite' : 'earth'}));
        const problem=await window.ridgeSetup.pick(route);
        if(!problem && remember)store.set(routeKey,id);
        if(!problem)matchGroup();
        return problem;
      }catch(error){console.warn('Route',error);return 'Couldn’t load that route. Check your connection and try again.';}
      finally{if(loading===job){loading=null;pending=null;}setTimeout(paint,80);}
    })();
    return job;
  }
  // First the maps, then the routes on the one you tap. Each route shows its badge, in color once you've ridden it.
  const mapArt={florida:'home-img/st-johns.webp',granite:'home-img/granite.webp',climbs:'home-img/climbs.webp',gpx:'home-img/gpx.webp'};
  let openMap=null,showing='all';
  const later=act=>()=>{places.box.close();act();};
  const rideHere=()=>onSeminole() ? $('seminole-direction').value==='gpx' ? 'seminole~rev' : 'seminole' : ridgeBadges.named(network() ? $('setup-route-region').dataset.routeName : null)?.id ?? null;
  const bar=({done,of})=>{const track=make('span','sh-bar'),fill=make('b');fill.style.width=(of ? done/of*100 : 0)+'%';track.append(fill);return track;};
  function placeMenu(){
    $('sh-park').append(seminoleSetup);openMap=null;status.textContent='';
    places.name.textContent='Where to?';places.back.hidden=true;places.list.className='sh-list sh-maps';
    const here=rideHere();
    places.list.replaceChildren(...ridgeBadges.maps().map(map=>{
      const card=make('button','sh-map'),image=make('img'),words=make('span','sh-map-words'),count=ridgeBadges.progress(map);
      image.src=mapArt[map.id];image.alt='';
      words.append(make('strong','',map.name),make('small','',map.id==='gpx' && !count.of ? 'Add your first route' : map.text),make('em','',count.of ? count.done+' of '+count.of+(count.of===1 ? ' route' : ' routes')+' ridden' : 'No routes yet'),bar(count));
      card.append(image,words);
      if(map.routes.some(item=>item.id===ridgeBadges.base(here ?? '')))card.setAttribute('aria-current','true');
      card.addEventListener('click',()=>{showing='all';routeMenu(map.id);places.box.scrollTop=0;});
      return card;
    }));
  }
  function routeMenu(id){
    const map=ridgeBadges.maps().find(entry=>entry.id===id);
    if(!map)return placeMenu();
    $('sh-park').append(seminoleSetup);openMap=id;
    places.name.textContent=map.name;places.back.hidden=false;places.list.className='sh-list sh-routes';
    const here=ridgeBadges.base(rideHere() ?? ''),count=ridgeBadges.progress(map),done=item=>ridgeBadges.has(item.id) || ridgeBadges.has(item.id+'~rev');
    const card=item=>{
      const button=make('button','sh-route'),words=make('span','sh-words'),info=ridgeBadges.info(item.id),back=ridgeBadges.backwards(item);
      words.append(make('strong','',item.name),make('small','',[far(item.distance),item.ascent ? Math.round(item.ascent*(imperial() ? 3.28084 : 1)).toLocaleString()+(imperial() ? ' ft up' : ' m up') : '',item.kind,item.place].filter(Boolean).join(' · ')),
        make('em',done(item) ? 'done' : '',done(item) ? [info ? '✓ Ridden'+(info.count>1 ? ' '+info.count+' times' : ' '+new Date(info.first).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})) : '',back && ridgeBadges.has(back.id) ? '✓ Reverse' : ''].filter(Boolean).join(' · ') : 'Not ridden yet'));
      button.append(ridgeBadges.medal(item),words);
      if(back){const second=ridgeBadges.medal(back);second.classList.add('rb-second');button.append(second);}
      if(item.id===here){button.setAttribute('aria-current','true');}
      button.addEventListener('click',()=>routePage(item,id));
      return button;
    };
    const list=[];
    if(count.of){
      const top=make('div','sh-progress');top.append(make('span','',count.badges+' of '+count.ofBadges+' badges'),bar({done:count.badges,of:count.ofBadges}));list.push(top);
    }
    if(count.of>3){
      const tabs=make('div','sh-chips sh-filter');tabs.setAttribute('role','radiogroup');tabs.setAttribute('aria-label','Show');
      for(const [value,name] of [['all','All'],['todo','Not ridden'],['done','Ridden']]){
        const tab=make('button','',name);tab.setAttribute('role','radio');tab.setAttribute('aria-checked',String(showing===value));
        tab.addEventListener('click',()=>{showing=value;routeMenu(id);});tabs.append(tab);
      }
      list.push(tabs);
    }
    const shown=map.routes.filter(item=>showing==='all' || count.of<=3 || done(item)===(showing==='done'));
    for(const item of shown)list.push(card(item));
    if(!shown.length)list.push(make('p','sh-note sh-wide',id==='gpx' ? 'Add a GPX, TCX, FIT or KML file and it becomes a road you can ride, with its own badge.' : showing==='done' ? 'Nothing here yet. Finish a route on your trainer to earn its badge.' : 'You’ve ridden every route on this map!'));
    const extra=(title,text,icon,act)=>row({title,text,icon,act:later(act)});
    const more={florida:[extra('Draw your own','Start anywhere and plan a route','globe',()=>$('mode-earth').click()),extra('Search and manage routes','Filter by distance, or delete ones you’ve drawn','chart',()=>earthRoutes.browse('earth'))],
      granite:[extra('Just explore','No route: pick a starting point and turn where you like','globe',()=>graniteUI.show(''))],
      gpx:[extra('Add a route file','From Strava, Garmin and others','link',()=>earthRoutes.browse('uploaded')),...(count.of ? [extra('Preview or delete','Manage the files you’ve added','chart',()=>earthRoutes.browse('uploaded'))] : [])]}[id] ?? [];
    if(more.length){const box=make('div','sh-wide sh-map-more');box.append(...more);list.push(box);}
    places.list.replaceChildren(...list);
  }
  // One route: its map, its hills and what you've done on it. Ride sets off; Cancel goes back to the list.
  let leavePage=null;
  function routePage(plain,mapId){
    const at=places.box.scrollTop,before=rideHere(),other=ridgeBadges.backwards(plain);
    let gone=false,item=other && before===other.id ? other : plain;
    const up=imperial() ? 3.28084 : 1,unit=imperial() ? ' ft' : ' m';
    status.textContent='';openMap=null;places.name.textContent=plain.name;places.back.hidden=false;places.list.className='sh-list sh-page';
    const back=()=>{
      if(gone)return;
      gone=true;leavePage=null;
      if(before && rideHere()!==before)void pick(before);           // Cancel leaves everything as it was
      routeMenu(mapId);places.box.scrollTop=at;
    };
    leavePage=back;
    const picture=make('div','sh-page-map'),hills=make('div','sh-page-hills'),facts=make('dl','sh-page-facts'),side=make('div','sh-page-side');
    const fact=(name,value)=>{const box=make('div');box.append(make('dt','',name),make('dd','',value));facts.append(box);};
    const clock=seconds=>{const s=Math.round(seconds),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return (h ? h+':'+String(m).padStart(2,'0') : m)+':'+String(s%60).padStart(2,'0');};
    // One badge for each way round: tap the one you want to ride for.
    const ways=make('div','sh-ways');ways.setAttribute('role','radiogroup');ways.setAttribute('aria-label','Which way');
    for(const way of [plain,other].filter(Boolean)){
      const info=ridgeBadges.info(way.id),button=make('button','sh-way'),words=make('span');
      button.setAttribute('role','radio');button.dataset.way=way.id;
      words.append(make('strong','',way.reverse ? 'Reverse' : other ? 'Normal' : 'Route badge'),make('small',info ? 'done' : '',info ? '✓ '+new Date(info.first).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}) : 'Badge to earn'));
      button.append(ridgeBadges.medal(way),words);button.addEventListener('click',()=>{item=way;show();});ways.append(button);
    }
    side.append(ways,...(plain.blurb ? [make('p','sh-note',plain.blurb)] : plain.place ? [make('p','sh-note',plain.place)] : []),facts,...(plain.id==='seminole' ? [seminoleSetup] : []));
    function show(){
      const way=item,look=ridgeBadges.course(way),info=ridgeBadges.info(way.id),minutes=Math.max(1,Math.round(way.distance/480+(way.ascent ?? 0)*.045));
      status.textContent='';
      for(const button of ways.children)button.setAttribute('aria-checked',String(button.dataset.way===way.id));
      // The Saturday loop's start only exists while it's the road that's set up.
      if(isLoop(way.id) && rideHere()!==way.id)void pick(way.id,false);
      picture.innerHTML=ridgeBadges.mapPicture(way,look);
      facts.replaceChildren();
      fact('Distance',far(way.distance));
      if(way.ascent)fact('Climbing',Math.round(way.ascent*up).toLocaleString()+unit);
      fact('About',minutes>=60 ? Math.floor(minutes/60)+' h '+(minutes%60 ? minutes%60+' min' : '') : minutes+' min');
      fact('Type',way.kind==='loop' ? 'Loop' : 'One way');
      if(info){fact('Ridden',info.count+(info.count===1 ? ' time' : ' times'));if(Number.isFinite(info.best))fact('Your best',clock(info.best));}
      void ridgeBadges.heightsFor(way,look).then(rows=>{
        if(!rows || !hills.isConnected || item!==way)return;
        hills.innerHTML=ridgeBadges.hillPicture(rows);hills.append(make('span','','Highest point '+Math.round(Math.max(...rows.map(row=>row[1]))*up).toLocaleString()+unit));hills.hidden=false;
      });
    }
    const ride=make('button','sh-page-ride','Ride'),cancel=make('button','sh-page-cancel','Cancel'),bottom=make('div','sh-page-bar');
    // Who you'll ride with there: the regulars on the Saturday loop, a steady group elsewhere, or as you last chose.
    const now=current(),kept=store.get(groupKey)?.[plain.id==='seminole' ? 'saturday' : 'road'],type=groupNames[kept] ? kept : plain.id==='seminole' ? 'club' : 'group';
    bottom.append(make('p','',[now.name,now.kind==='group' ? groupNames[type] : '',$('sh-look').querySelector('strong').textContent].filter(Boolean).join(' · ')),cancel,ride);
    cancel.addEventListener('click',back);
    ride.addEventListener('click',async()=>{
      ride.disabled=true;ride.textContent='Loading…';status.textContent='';
      const problem=rideHere()===item.id && !loading ? '' : await pick(item.id);
      if(gone)return;
      if(problem){ride.disabled=false;ride.textContent='Ride';status.textContent=problem;return;}
      if(isLoop(item.id))store.set(routeKey,item.id);
      gone=true;leavePage=null;places.box.close();
      $('open-ride').click();
    });
    const board=make('div','sh-page-pictures');board.append(picture,hills);
    places.list.replaceChildren(board,side,bottom);places.box.scrollTop=0;
    hills.hidden=true;show();
  }
  places.back.addEventListener('click',()=>leavePage ? leavePage() : placeMenu());
  places.box.addEventListener('close',()=>leavePage?.());            // × or a tap outside is a Cancel too
  window.addEventListener('ridge-badges',()=>{if(places.box.open && !leavePage)openMap ? routeMenu(openMap) : placeMenu();});
  $('sh-where').addEventListener('click',()=>{leavePage=null;placeMenu();places.open();});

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
      row({title:'Badges',text:(rows=>rows.reduce((sum,row)=>sum+row.badges,0)+' of '+rows.reduce((sum,row)=>sum+row.ofBadges,0)+' earned')(ridgeBadges.maps().map(ridgeBadges.progress)),icon:'trophy',act:()=>{more.box.close();badgeMenu();cases.open();}}),
      row({title:'Riders',text:'The riders you’ve met',icon:'riders',act:go('riders-open')}),
      row({title:'Connected apps',text:'Strava, Intervals.icu and others',icon:'link',act:go('intervals-open')}),
      ...['install-app','install-android'].filter(id=>$(id) && !$(id).hidden).slice(0,1).map(id=>row({title:'Install the app',text:'Put Ridge Ride on this device',icon:'devices',act:go(id)})),
      ...(live ? [row({title:'Ride with friends',text:'Early test: works between windows on one computer',icon:'riders',act:()=>{more.box.close();friends.open();}})] : []),
      $('build-label'));
    more.open();
  });

  // ---------- Every badge in one place ----------
  const cases=sheet('sh-badges','Badges');
  function badgeMenu(){
    cases.list.replaceChildren(...ridgeBadges.maps().filter(map=>map.routes.length).flatMap(map=>{
      const count=ridgeBadges.progress(map),grid=make('div','sh-case');
      grid.append(...map.routes.map(item=>{
        const ways=[item,ridgeBadges.backwards(item)].filter(Boolean),cell=make('div',ways.some(way=>ridgeBadges.has(way.id)) ? 'on' : ''),pair=make('span','sh-pair');
        pair.append(...ways.map(way=>ridgeBadges.medal(way)));cell.append(pair,make('span','',item.name));return cell;}));
      return [make('h3','',map.name+' · '+count.badges+' of '+count.ofBadges),grid];
    }));
  }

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
    const chosen=ridgeBadges.named(name);
    if(chosen && store.get(routeKey)!==chosen.id)store.set(routeKey,chosen.id);
  }
  function paint(){
    note();
    if(document.body.dataset.screen!=='setup')return;
    const now=current(),game=now.kind==='game';
    set('sh-type','strong',now.name);set('sh-type','span',now.kind==='group' ? [now.setup,now.detail].filter(Boolean).join(' · ') : '');
    const name=pending?.name ?? $('home-route-name').textContent,unset=!pending && !$('home-route-pending').hidden;
    set('sh-where','strong',unset ? 'Choose a route' : onSeminole() && !pending ? saturday+($('seminole-direction').value==='gpx' ? ' · Reverse' : '') : name);
    set('sh-where','span',pending ? 'Loading…' : unset ? '' : $('setup-route-stats').textContent);
    $('sh-where').hidden=game;
    set('sh-look','strong',window.ridgeThemes?.list.find(([id])=>id===theme())?.[1] ?? 'No theme');
    set('sh-look','span',[theme()==='halloween' ? 'Night' : lights.find(([id])=>id===$('lighting').value)?.[1],skyName($('weather').value)].filter(Boolean).join(' · '));
    const route=network() || pending ? featuredRoutes.find(item=>item.name===name.replace(' · Reverse','')) : null;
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
    void pick(isLoop(last) || find(last) ? last : 'seminole',false);
  },isLoop(last) ? 0 : 900);
  window.ridgeHome={pick,paint};
})();
