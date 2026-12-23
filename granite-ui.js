'use strict';

const graniteUI=(()=>{
  const el=id=>document.getElementById('granite-'+id);
  const dialog=el('dialog'),course=el('course'),region=el('start-region'),rideKind=el('ride-kind');
  const overview=el('map-dialog'),map=el('overview'),traffic=el('traffic'),follow=el('follow');
  const arrows={left:'↰',straight:'↑',right:'↱',uturn:'↶'};
  const badgeKey='ridge-granite-route-badges-v1';
  let launch,units,setUnits,chooseTurn,bounds,lastMap=0,turnKey='',lastJunction='',badgeUntil=0;
  function readBadges(){
    try{return JSON.parse(localStorage.getItem(badgeKey)) ?? {};}catch{return {};}
  }
  const current=()=>rideKind.value==='course' ? graniteWorld.get().routes.find(route=>route.id===course.value) : null;
  function drawMap(canvas,marker,route,heading=null){
    const {graph}=graniteWorld.get();
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    bounds??=graph.data.nodes.reduce(([l,t,r,b],[x,z])=>[Math.min(l,x),Math.min(t,z),Math.max(r,x),Math.max(b,z)],
      [Infinity,Infinity,-Infinity,-Infinity]);
    const [l,t,r,b]=bounds;
    const fit=Math.max((r-l)/Math.max(1,w-44),(b-t)/Math.max(1,h-42));
    earthUI.map(canvas,[(l+r)/2,(t+b)/2],Math.min(w,h)*fit/2,marker,heading,graph,route,true);
  }
  function drawProfile(route){
    const canvas=el('profile'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h || !route)return;
    const pixel=Math.min(2,devicePixelRatio || 1);
    canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);
    const ctx=canvas.getContext('2d'),rows=route.samples;
    const lo=Math.min(...rows.map(row=>row.height))-1,hi=Math.max(lo+8,...rows.map(row=>row.height))+1;
    ctx.scale(pixel,pixel);ctx.clearRect(0,0,w,h);
    const xy=row=>[5+row.distance/route.distance*(w-10),h-7-(row.height-lo)/(hi-lo)*(h-14)];
    ctx.beginPath();
    for(const [i,row] of rows.entries())i ? ctx.lineTo(...xy(row)) : ctx.moveTo(...xy(row));
    ctx.strokeStyle='#cfff76';ctx.lineWidth=2;ctx.stroke();
    ctx.lineTo(w-5,h-6);ctx.lineTo(5,h-6);ctx.closePath();ctx.fillStyle='#93b75b44';ctx.fill();
  }
  function paint(){
    if(!dialog.open)return;
    const route=current(),unit=units(),x=unit.majorMetres;
    const exploring=rideKind.value==='explore';
    region.hidden=el('start-label').hidden=!exploring;
    el('course-label').hidden=exploring;
    el('open-ride').textContent=exploring ? 'Open free ride' : 'Ride this course';
    el('open-ride').disabled=!exploring && !route;
    el('profile').hidden=!route;
    const distance=(route?.distance ?? graniteWorld.get().distance)/x;
    const estimate=route ? Math.max(1,Math.round(route.distance/430+route.ascent*.045)) : 0;
    el('route-summary').textContent=route ?
      distance.toFixed(2)+' '+unit.distance+' · '+Math.round(route.ascent*unit.heightFactor)+' '+unit.height+' ascent · '+route.difficulty+' · ~'+
      (estimate>=60 ? Math.floor(estimate/60)+' h '+estimate%60+' min' : estimate+' min') :
      distance.toFixed(1)+' '+unit.distance+' of connected roads';
    const canvas=el('preview');
    canvas.setAttribute('aria-label',route ? 'All Granite Pass roads with '+route.name+' highlighted' : 'All Granite Pass roads');
    el('map-selected').hidden=!route;
    el('map-selected').textContent=route?.name ?? '';
    drawMap(canvas,route?.edges[0].at(0) ?? graniteWorld.spawn(region.value).point,route);
    drawProfile(route);
  }
  function show(id=null){
    if(!course.options.length){
      for(const route of graniteWorld.get().routes)course.add(new Option(route.name,route.id));
    }
    if(id==='')rideKind.value='explore';
    else{
      rideKind.value='course';
      if(typeof id==='string' && Array.from(course.options).some(option=>option.value===id))course.value=id;
    }
    if(!dialog.open)dialog.showModal();
    paintBadges();
    graniteClimbingUI.paintRecords();
    paint();
  }
  course.addEventListener('change',paint);region.addEventListener('change',paint);rideKind.addEventListener('change',paint);
  for(const control of [el('units'),el('ride-units')])control.addEventListener('change',()=>setUnits(control.value));
  const resize=new ResizeObserver(paint);resize.observe(el('preview'));
  el('open-ride').addEventListener('click',()=>{
    const route=current();
    if(!route && rideKind.value!=='explore')return;
    const start=route ? graniteWorld.start(route.edges[0],route.offset) : graniteWorld.spawn(region.value);
    launch(graniteWorld.get().graph,start,route ?? null,Number(el('climb-pacer').value));
  });
  function rideMap(ride,now){
    if(!overview.open || !ride?.graph.granite || now-lastMap<190)return;
    lastMap=now;
    const rider=ride.pose();
    drawMap(map,[rider.x,rider.z],ride.itinerary,-rider.yaw);
  }
  function paintBadges(){
    const badges=readBadges(),routes=graniteWorld.get().routes;
    const count=routes.filter(route=>badges[route.id]?.trainer || badges[route.id]?.simulator).length;
    el('badge-count').textContent='Route badges · '+count+'/'+routes.length;
    el('badge-list').replaceChildren(...routes.map(route=>{
      const row=document.createElement('li'),name=document.createElement('strong'),status=document.createElement('span'),badge=badges[route.id];
      name.textContent=route.name;
      status.textContent=badge?.trainer ? (badge.simulator ? 'Trainer + simulator' : 'Trainer') : badge?.simulator ? 'Simulator' : 'Locked';
      row.toggleAttribute('data-earned',Boolean(badge?.trainer || badge?.simulator));
      row.append(name,status);return row;
    }));
  }
  function award(route,measured,now){
    const records=readBadges(),source=measured ? 'trainer' : 'simulator';
    const first=!records[route.id]?.[source];
    let saved=true;
    if(first){
      records[route.id]={...records[route.id],[source]:Date.now()};
      try{localStorage.setItem(badgeKey,JSON.stringify(records));}catch{saved=false;}
    }
    el('badge-title').textContent=first && saved ? 'Route badge earned' : 'Route complete';
    el('badge-route').textContent=route.name;
    el('badge-detail').textContent=(saved ? (measured ? 'Trainer' : 'Simulator') : 'Badge could not be saved')+' · Free ride continues';
    badgeUntil=now+8600;
    el('badge-toast').hidden=false;
  }
  function paintNavigation(ride,speed,now,format,progress){
    const notice=ride?.notice(speed),upcoming=progress?.next?.remaining<=300 ? progress.next : null;
    const card=el('turns');
    card.hidden=!notice && !upcoming;
    el('badge-toast').hidden=now>=badgeUntil;
    if(!notice){
      card.removeAttribute('data-near');
      turnKey='';lastJunction='';el('turn-buttons').hidden=true;el('turn-default').hidden=true;
      if(upcoming){
        el('turn-title').textContent=arrows[upcoming.direction]+' '+earthGraph.caps[upcoming.direction]+' · '+upcoming.street;
        el('turn-distance').textContent=format(upcoming.remaining);
      }
      return false;
    }
    const options=notice.options.filter(item=>item.dir!=='uturn' || !notice.options.some(other=>other.dir!=='uturn'));
    const ordered=['left','straight','right','uturn'].flatMap(dir=>options.filter(item=>item.dir===dir));
    const effective=notice.selected ?? notice.default, direction=effective?.dir;
    const area=el('turn-buttons'),key=ordered.map(item=>item.edge.id).join(',')+'|'+effective?.edge.id;
    const junction=ride.edge.id+'|'+ride.leg;
    const alert=lastJunction!==junction;
    lastJunction=junction;
    card.toggleAttribute('data-near',notice.distance<45);
    el('turn-title').textContent=notice.turnaround ? '↶ Turn around' : ordered.length>1 ? 'Junction ahead' :
      direction ? arrows[direction]+' '+earthGraph.caps[direction]+' ahead' : 'Road ends';
    el('turn-distance').textContent=format(Math.max(0,notice.distance));
    area.hidden=!ordered.length;
    el('turn-default').hidden=!effective;
    if(effective){
      const repeated=new Set(ordered.map(item=>item.dir)).size<ordered.length;
      el('turn-default').textContent=(notice.selected ? 'Selected' : ride.itinerary && !ride.rollingFinish() ? 'Course' : 'Default')+
        ' · '+earthGraph.label(effective.edge.road)+(repeated ? ' · Press the same direction again to cycle' : '');
    }
    if(turnKey!==key){
      turnKey=key;
      area.replaceChildren(...ordered.map(item=>{
        const button=document.createElement('button'),title=document.createElement('strong'),road=document.createElement('small');
        button.type='button';
        button.setAttribute('aria-pressed',String(item===effective));
        title.textContent=arrows[item.dir]+' '+earthGraph.caps[item.dir];
        road.textContent=earthGraph.label(item.edge.road);
        button.append(title,road);button.addEventListener('click',()=>chooseTurn(item.edge.id));return button;
      }));
    }
    return alert;
  }
  function resetRide(){
    badgeUntil=0;turnKey='';lastJunction='';
    el('badge-toast').hidden=el('turns').hidden=true;
  }
  return {show,bind(callback,getUnits,changeUnits,turn){launch=callback;units=getUnits;setUnits=changeUnits;chooseTurn=turn;},rideMap,
    syncUnits(value){el('units').value=el('ride-units').value=value;paint();},
    award,paintNavigation,resetRide,
    showMap(ride){if(!ride?.graph.granite || overview.open)return;overview.showModal();lastMap=-Infinity;rideMap(ride,performance.now());},
    traffic:()=>traffic.value,autoTurns:()=>follow.checked,setAutoTurns(value){follow.checked=value;},close(){dialog.close();}};
})();
