'use strict';

const earthUI=(()=>{
  const by=id=>document.getElementById('earth-'+id);
  const key='ridge-earth-starts-v1';
  const stored=()=>{try{return JSON.parse(localStorage.getItem(key)) ?? {};}catch{return {};}};
  let graph=null,localGraph=null,loading=null,pin=[0,0], center=[0,0],span=4300, starts=stored(),onRide=()=>{},turn=()=>{}, follow=()=>{},onAutoTurns=()=>{},lastChoices='';
  let selection=0,readyTile='',pendingTile='',startMatch=null,previewTimer=0,lastPreview='';
  let searchRequest=0,streetName=null;
  let plannedRoute=null,plannedStart=null,opening=false;
  let drawing=false,waypoints=[],drawingJob=null;
  if(location.protocol==='file:')by('scope').value='debary';
  let riderSignature='',riderReadings=new Map(),lastRide=null;
  const trafficKey='ridge-earth-riders-v1';
  let trafficSettings={};
  try{trafficSettings=JSON.parse(localStorage.getItem(trafficKey)) ?? {};}catch{}
  by('population').value=['off','light','normal','busy'].includes(trafficSettings.population) ? trafficSettings.population : 'normal';
  by('auto-turns').checked=trafficSettings.autoTurns===true;
  function saveTraffic(){
    try{localStorage.setItem(trafficKey,JSON.stringify({population:by('population').value,autoTurns:by('auto-turns').checked}));}catch{}
  }
  by('population').addEventListener('change',saveTraffic);
  by('auto-turns').addEventListener('change',()=>{saveTraffic();onAutoTurns();});
  const sharedControls=[['pacers','botCount'],['helpers','helperCount'],['quality','quality'],['paceline','pacelineCount']];
  for(const [control,shared] of sharedControls){
    const select=by(control),base=document.getElementById(shared);
    select.replaceChildren(...Array.from(base.options,({value,text})=>new Option(control==='quality' ? text : value==='0' ? 'Off' : value,value)));
    select.addEventListener('change',()=>{base.value=select.value;base.dispatchEvent(new Event('input',{bubbles:true}));});
  }
  const colors={main:'#f0ce8a',local:'#748c76',path:'#b6dc8e',roundabout:'#e8d7a8'};
  function addElevation(region){
    region.elevation=earthElevation.create(region.coordinates,()=>window.dispatchEvent(new Event('ridge-earth-data')));
    return region;
  }
  async function region(){
    if(localGraph)return localGraph;
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='earth-debary.js?v=world-3';
      script.onload=()=>{
        try{localGraph=addElevation(earthGraph.make(globalThis.ridgeEarthDebary));resolve(localGraph);}
        catch(error){reject(error);}
      };
      script.onerror=()=>{script.remove();reject(new Error('Could not load the bundled DeBary map.'));};
      document.head.append(script);
    }).catch(error=>{loading=null;throw error;});
    return loading;
  }
  function projection(canvas,point,radius){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio);
    if(!w || !h)return null;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d'),scale=Math.min(w,h)/(radius*2);
    ctx.scale(dpr,dpr);ctx.fillStyle='#182820';ctx.fillRect(0,0,w,h);
    return {ctx,w,h,scale,x:x=>w/2+(x-point[0])*scale,z:z=>h/2+(z-point[1])*scale};
  }
  function flag(ctx,px,pz,kind,side){
    const pole=17,fw=12*side,fh=8,top=pz-pole;
    ctx.save();ctx.lineCap='round';
    ctx.strokeStyle='#0d1712';ctx.lineWidth=3.5;ctx.beginPath();ctx.moveTo(px,pz);ctx.lineTo(px,top);ctx.stroke();
    ctx.strokeStyle='#f3f3ee';ctx.lineWidth=1.6;ctx.stroke();
    ctx.fillStyle='#0d1712';ctx.fillRect(Math.min(px,px+fw)-1,top-1,Math.abs(fw)+2,fh+2);
    if(kind==='start'){ctx.fillStyle='#2fd25a';ctx.fillRect(Math.min(px,px+fw),top,Math.abs(fw),fh);}
    else for(let i=0;i<4;i++)for(let j=0;j<3;j++){
      ctx.fillStyle=(i+j)%2 ? '#111' : '#fff';
      ctx.fillRect(Math.min(px,px+fw)+i*Math.abs(fw)/4,top+j*fh/3,Math.abs(fw)/4+.3,fh/3+.3);
    }
    ctx.fillStyle='#0d1712';ctx.beginPath();ctx.arc(px,pz,2.2,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function map(canvas,point,radius,marker,bearing=null,region=graph,route=null,worldPreview=false,marks=[]){
    const p=projection(canvas,point,radius);
    if(!p || !region)return;
    const {ctx,w,h,x,z,scale}=p;
    if(region.index && radius>42000){
      const {outlines,places}=region.index;
      ctx.fillStyle='#34503c';ctx.strokeStyle='#79947c';ctx.lineWidth=1;
      for(const [,ring] of outlines){
        ctx.beginPath();
        ring.forEach(([u,v],i)=>i ? ctx.lineTo(x(u),z(v)) : ctx.moveTo(x(u),z(v)));
        ctx.closePath();ctx.fill();ctx.stroke();
      }
      ctx.font='11px sans-serif';
      for(const name of ['Orlando','Sanford','Daytona Beach','DeLand','Clermont','Leesburg','Titusville','Melbourne']){
        const place=places.find(row=>row[0]===name);
        if(!place)continue;
        const [,u,v]=place;
        ctx.fillStyle='#e1ead8';ctx.fillRect(x(u)-1,z(v)-1,3,3);ctx.fillText(name,x(u)+4,z(v)-4);
      }
    }
    const extent=[w/(2*scale),h/(2*scale)],cell=region.cells,near=new Set(),water=new Set();
    const large=radius>2800;
    if(!large){
      for(let i=Math.floor((point[0]-extent[0])/cell);i<=Math.floor((point[0]+extent[0])/cell);i++)
        for(let j=Math.floor((point[1]-extent[1])/cell);j<=Math.floor((point[1]+extent[1])/cell);j++){
          const tile=region.tile(i,j);
          for(const item of tile?.roads ?? [])near.add(item);
          for(const item of tile?.water ?? [])water.add(item);
        }
    }else if(!region.index)for(const [id,[name,points,polygon]] of (region.data.water ?? []).entries())water.add({id,name,points,polygon});
    if(large && radius<=42000 && region.index){
      const step=Math.max(1,Math.ceil(radius/17000));
      for(let i=Math.floor((point[0]-extent[0])/cell);i<=Math.floor((point[0]+extent[0])/cell);i+=step)
        for(let j=Math.floor((point[1]-extent[1])/cell);j<=Math.floor((point[1]+extent[1])/cell);j+=step){
          for(const item of region.tile(i,j)?.water ?? [])water.add(item);
        }
    }
    for(const feature of water){
      ctx.beginPath();
      feature.points.forEach(([u,v],i)=>i ? ctx.lineTo(x(u),z(v)) : ctx.moveTo(x(u),z(v)));
      if(feature.polygon){ctx.closePath();ctx.fillStyle='#356175';ctx.fill();}
      else{ctx.strokeStyle='#356175';ctx.lineWidth=Math.max(1,16*scale);ctx.stroke();}
    }
    const rows=worldPreview && region.uploaded && route ? [] : large ? region.segments : near;
    for(const [kind,color] of Object.entries(colors)){
      ctx.strokeStyle=worldPreview ? route ? '#6f8278' : '#9caf9d' : color;
      ctx.lineWidth=kind==='main' ? 1.6 : 1;ctx.beginPath();
      for(const {a,b,road} of rows){
        if(road.kind!==kind || (radius>7500 && kind==='local'))continue;
        if(Math.min(a[0],b[0])>point[0]+extent[0] || Math.max(a[0],b[0])<point[0]-extent[0] ||
          Math.min(a[1],b[1])>point[1]+extent[1] || Math.max(a[1],b[1])<point[1]-extent[1])continue;
        ctx.moveTo(x(a[0]),z(a[1]));ctx.lineTo(x(b[0]),z(b[1]));
      }
      ctx.stroke();
    }
    if(route?.points.length){
      ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
      for(const [i,[u,v]] of route.points.entries())i ? ctx.lineTo(x(u),z(v)) : ctx.moveTo(x(u),z(v));
      if(worldPreview){ctx.strokeStyle='#182820';ctx.lineWidth=7;ctx.stroke();}
      ctx.strokeStyle='#caff72';ctx.lineWidth=worldPreview ? 4 : 3;ctx.stroke();
      // Green flag at the start, checkered flag at the finish. On a loop they share a spot, so
      // the green flag flies left of its pole and the checkered one right.
      const [sx,sz]=route.points[0],[fx,fz]=route.points.at(-1);
      const together=Math.hypot(x(fx)-x(sx),z(fz)-z(sz))<14;
      flag(ctx,x(sx),z(sz),'start',together ? -1 : 1);
      if(route.points.length>1)flag(ctx,x(fx),z(fz),'finish',1);
    }
    if(region.granite && large){
      ctx.font='600 11px system-ui';ctx.textBaseline='middle';
      const junctions=new Set(region.edges.flatMap(edge=>[edge.from,edge.to]));
      ctx.fillStyle='#b0bbac';
      for(const id of junctions){const [u,v]=region.data.nodes[id];ctx.fillRect(x(u)-1.5,z(v)-1.5,3,3);}
      for(const [name,u,v] of (canvas.clientWidth<330 ? [] : region.granite.landmarks).filter(item=>!['Fern Cavern','Bear Hollow','Pine Tunnel','Town Square'].includes(item[0]) || radius<3800)){
        const left=x(u)+6, width=ctx.measureText(name).width, px=left+width>w-7 ? x(u)-width-6 : left;
        ctx.strokeStyle='#172620';ctx.lineWidth=4;ctx.strokeText(name,px,z(v)-7);
        ctx.fillStyle='#f2f6e9';ctx.fillText(name,px,z(v)-7);
      }
    }
    if(marks.length){
      ctx.strokeStyle='#fbca79';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.beginPath();
      for(const [i,[u,v]] of marks.entries())if(i===0)ctx.moveTo(x(u),z(v));else ctx.lineTo(x(u),z(v));
      ctx.stroke();ctx.setLineDash([]);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 10px system-ui';
      for(const [i,[u,v]] of marks.entries()){
        ctx.fillStyle='#fbca79';ctx.beginPath();ctx.arc(x(u),z(v),8,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#211f19';ctx.fillText(String(i+1),x(u),z(v));
      }
    }
    if(marker){
      ctx.translate(x(marker[0]),z(marker[1]));ctx.fillStyle='#d6ff7c';ctx.strokeStyle='#111e18';ctx.lineWidth=2;
      ctx.beginPath();
      if(bearing===null)ctx.arc(0,0,5,0,Math.PI*2);
      else{ctx.rotate(bearing);ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);ctx.closePath();}
      ctx.fill();ctx.stroke();
    }
  }
  const minSpan=70,maxRegionalSpan=160000;
  const radius=()=>span;
  const clampSpan=value=>Math.min(graph?.index ? maxRegionalSpan : 18000,Math.max(minSpan,value));
  const tileKey=(region,point)=>region.index ? point.map(n=>Math.floor(n/region.index.size)).join('_') : 'debary';
  function loadPreview(){
    if(!graph?.index || span>14000)return;
    const key=tileKey(graph,center);
    if(key===lastPreview || key===pendingTile || key===readyTile)return;
    clearTimeout(previewTimer);
    const region=graph,where=center.slice();
    previewTimer=setTimeout(async()=>{
      if(region!==graph || !by('dialog').open || key!==tileKey(region,center))return;
      lastPreview=key;
      try{await region.load(where,0);if(region===graph)drawSetup();}
      catch{lastPreview='';}
    },250);
  }
  function loadStart(){
    const region=graph,key=tileKey(region,pin);
    if(!region.index || key===readyTile || key===pendingTile)return;
    pendingTile=key;
    const place=pin.slice();
    region.load(place).then(()=>{
      if(region!==graph || pendingTile!==key)return;
      readyTile=key;pendingTile='';drawSetup();
    }).catch(error=>{
      if(region!==graph || pendingTile!==key)return;
      by('candidate').textContent=error.message+' Tap the map or choose another result to retry.';
      pendingTile='';
    });
  }
  function drawSetup(){
    if(!graph || !by('dialog').open)return;
    const ready=!graph.index || readyTile===tileKey(graph,pin);
    const match=ready ? graph.nearest(pin,Number(by('heading').value),streetName ? 80 : 1500,streetName) : null;
    startMatch=match;
    by('draw').disabled=opening || earthRoutes.busy() || Boolean(drawingJob);
    by('draw').setAttribute('aria-pressed',String(drawing));
    by('draw-tools').hidden=by('draw-status').hidden=!drawing;
    by('draw-undo').disabled=!waypoints.length || Boolean(drawingJob);
    by('draw-build').disabled=waypoints.length<2 || Boolean(drawingJob);
    by('draw-loop').disabled=waypoints.length<3 || Boolean(drawingJob);
    // With a route picked, Select route / Ride now sit at the top of the window so nobody has to
    // scroll past the map on a phone to reach them.
    const launch=by('start'),host=by(plannedRoute ? 'top-launch' : 'ride-launch');
    const pick=by('select');
    if(launch.parentElement!==host){
      if(plannedRoute){
        const title=document.createElement('p');title.id='earth-top-route';
        host.replaceChildren(title,pick,launch);
      }else{host.append(pick,launch);by('top-launch').replaceChildren();}
    }
    const title=document.getElementById('earth-top-route');
    if(title)title.textContent=plannedRoute ? (plannedRoute.name ?? 'Planned route')+(plannedRoute.distance ? ' · '+(()=>{let mi=false;try{mi=JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units==='imperial';}catch{}return mi ? (plannedRoute.distance/1609.344).toFixed(1)+' mi' : (plannedRoute.distance/1000).toFixed(1)+' km';})() : '') : '';
    launch.disabled=opening || drawing || (!plannedRoute && (!match || match.gap>1500));
    // A planned route can be chosen now and ridden later, after setting up pacers, groups and so on.
    pick.hidden=!plannedRoute;pick.disabled=launch.disabled;
    launch.classList.toggle('primary',!plannedRoute);
    launch.textContent=plannedRoute?.drawn ? 'Ride now' : plannedRoute ? 'Open planned ride' : 'Open Earth ride';
    by('route-generate').disabled=drawing || earthRoutes.busy() || !match || match.gap>1500;
    by('candidate').textContent=!ready ? 'Loading roads around the start…' : !match && streetName ? 'Choose another result or tap the map near '+streetName+'.' :
      plannedRoute && !match ? plannedRoute.name ?? 'Planned route' :
      by('start').disabled ? 'Choose a point closer to a mapped cycling road.' :
      earthGraph.label(match.edge.road)+' · '+(match.gap<4 ? 'On the road' : Math.round(match.gap)+' m to the nearest road');
    if(match)graph.elevation.prepare(...match.point);
    map(by('map'),center,radius(),drawing ? null : plannedRoute?.start ?? match?.point ?? pin,null,graph,plannedRoute,false,waypoints);
    if(!ready)loadStart();
    loadPreview();
  }
  function favorites(){
    const options=[new Option('Saved starts','')];
    const keys=Object.keys(starts);
    if(!keys.includes('Home'))options.push(new Option('Home · set on map','Home'));
    for(const name of keys)options.push(new Option(name,name));
    by('favorites').replaceChildren(...options);
  }
  function locate(point,road=null){
    endDrawing();
    clearPlan();
    streetName=road;
    pin=point;center=point;span=Math.min(span,1700);drawSetup();
  }
  function clearPlan(){
    plannedRoute=null;plannedStart=null;earthRoutes.clear();
  }
  function showPlan(route){
    streetName=null;
    plannedRoute=route;plannedStart=null;pin=route.start;
    let minX=pin[0],maxX=minX,minZ=pin[1],maxZ=minZ;
    for(const [x,z] of route.points){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
    center=[(minX+maxX)*.5,(minZ+maxZ)*.5];
    const {clientWidth:w,clientHeight:h}=by('map');
    if(w && h)span=clampSpan(.6*Math.min(w,h)*Math.max((maxX-minX)/w,(maxZ-minZ)/h));
    by('route-builder').open=true;
    drawSetup();
  }
  function drawingHint(){
    by('draw-status').textContent=waypoints.length ? waypoints.length+' points · Tap to add another or preview the route.' :
      'Tap the start and then points along your route. Drag to pan or pinch to zoom.';
  }
  function endDrawing(){
    drawingJob?.abort();
    drawingJob=null;
    waypoints=[];
    drawing=false;
  }
  function addWaypoint(point){
    if(drawingJob)return;
    if(waypoints.length===50){by('draw-status').textContent='This route has 50 points. Preview it or undo the last point.';return;}
    waypoints.push(point);
    drawingHint();
    redraw();
  }
  async function buildDrawing(loop){
    if(!graph || drawingJob || waypoints.length<2)return;
    const points=loop ? [...waypoints,waypoints[0]] : waypoints.slice(),region=graph;
    const job=new AbortController(),{signal}=job;
    drawingJob=job;
    by('draw-status').textContent='Connecting your points along mapped roads…';
    drawSetup();
    try{
      const network=region.index ? await earthFlorida.create(true) : region;
      if(network.index)await network.loadTiles(earthPlanner.drawingTiles(network,points),{signal,roadsOnly:true,
        progress:(loaded,total)=>{if(!signal.aborted)by('draw-status').textContent='Loading roads · '+loaded+' / '+total;}});
      if(!signal.aborted)by('draw-status').textContent='Connecting your points along mapped roads…';
      const route=await earthPlanner.draw(network,points,signal);
      signal.throwIfAborted();
      route.name='Drawn route';
      endDrawing();
      showPlan(route);
      earthRoutes.preview(route);
      by('route-save').scrollIntoView({block:'nearest'});
    }catch(error){
      if(!signal.aborted)by('draw-status').textContent=error.message;
    }finally{
      if(drawingJob===job)drawingJob=null;
      drawSetup();
    }
  }
  by('draw').addEventListener('click',()=>{
    if(!graph || drawing)return;
    clearPlan();drawing=true;drawingHint();drawSetup();
  });
  by('draw-undo').addEventListener('click',()=>{waypoints.pop();drawingHint();drawSetup();});
  by('draw-build').addEventListener('click',()=>void buildDrawing(false));
  by('draw-loop').addEventListener('click',()=>void buildDrawing(true));
  by('draw-cancel').addEventListener('click',()=>{endDrawing();drawSetup();});
  /* ---- Touch / mouse map: drag to pan, pinch or wheel to zoom, tap to place the start ---- */
  const canvas=by('map');
  const pointers=new Map();
  let gesture=null, frame=0, lastTap=null;
  const redraw=()=>{ if(!frame)frame=requestAnimationFrame(()=>{frame=0;drawSetup();}); };
  const scaleNow=()=>{const r=canvas.getBoundingClientRect();return {r,scale:Math.min(r.width,r.height)/(span*2)};};
  const toWorld=(cx,cy)=>{const {r,scale}=scaleNow();return [center[0]+(cx-r.left-r.width/2)/scale,center[1]+(cy-r.top-r.height/2)/scale];};
  // Zoom so the world point under (cx,cy) stays under the finger/cursor.
  function zoomAt(cx,cy,factor){
    const before=toWorld(cx,cy);
    span=clampSpan(span*factor);
    const after=toWorld(cx,cy);
    center=[center[0]+before[0]-after[0],center[1]+before[1]-after[1]];
  }
  function snapshot(){
    const list=[...pointers.values()];
    if(list.length>=2){
      const [a,b]=list;
      return {mid:[(a.x+b.x)/2,(a.y+b.y)/2],dist:Math.hypot(a.x-b.x,a.y-b.y)};
    }
    return {mid:[list[0].x,list[0].y],dist:0};
  }
  canvas.style.touchAction='none';
  canvas.addEventListener('pointerdown',event=>{
    if(!graph)return;
    canvas.setPointerCapture?.(event.pointerId);
    canvas.parentElement?.classList.add('touched');
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const snap=snapshot();
    if(!gesture)gesture={start:[event.clientX,event.clientY],time:performance.now(),moved:false,multi:false};
    if(pointers.size>1)gesture.multi=true;
    gesture.last=snap;
  });
  canvas.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId) || !gesture)return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const snap=snapshot(), prev=gesture.last;
    if(Math.hypot(event.clientX-gesture.start[0],event.clientY-gesture.start[1])>8)gesture.moved=true;
    if(!gesture.moved && !gesture.multi)return;
    const {scale}=scaleNow();
    if(pointers.size>=2 && prev.dist>0 && snap.dist>0)zoomAt(snap.mid[0],snap.mid[1],prev.dist/snap.dist);
    center=[center[0]-(snap.mid[0]-prev.mid[0])/scale,center[1]-(snap.mid[1]-prev.mid[1])/scale];
    gesture.last=snap;
    redraw();
  });
  function release(event){
    if(!pointers.has(event.pointerId))return;
    pointers.delete(event.pointerId);
    if(pointers.size){gesture.last=snapshot();return;}
    const g=gesture; gesture=null;
    if(!g || g.moved || g.multi || event.type==='pointercancel' || performance.now()-g.time>600)return;
    if(drawing){addWaypoint(toWorld(event.clientX,event.clientY));return;}
    const now=performance.now();
    if(lastTap && now-lastTap.time<320 && Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<30){
      lastTap=null;
      zoomAt(event.clientX,event.clientY,.5);   // double-tap: zoom in
      redraw();
      return;
    }
    lastTap={time:now,x:event.clientX,y:event.clientY};
    clearPlan();
    streetName=null;
    pin=toWorld(event.clientX,event.clientY);
    redraw();
  }
  canvas.addEventListener('pointerup',release);
  canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('wheel',event=>{
    if(!graph)return;
    event.preventDefault();
    zoomAt(event.clientX,event.clientY,Math.exp(event.deltaY*(event.deltaMode ? .05 : .0015)));
    redraw();
  },{passive:false});
  canvas.addEventListener('keydown',event=>{
    const step=span*.25, moves={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]};
    if(moves[event.key]){center=[center[0]+moves[event.key][0],center[1]+moves[event.key][1]];}
    else if(event.key==='+' || event.key==='=')span=clampSpan(span/1.6);
    else if(event.key==='-' || event.key==='_')span=clampSpan(span*1.6);
    else if(drawing && event.key==='Enter')addWaypoint(center.slice());
    else return;
    event.preventDefault();redraw();
  });
  for(const [name,action] of [['zoom-in',()=>span=clampSpan(span/2)],['zoom-out',()=>span=clampSpan(span*2)],['north',()=>center=[center[0],center[1]-span*.55]],
    ['south',()=>center=[center[0],center[1]+span*.55]],['west',()=>center=[center[0]-span*.55,center[1]]],
    ['east',()=>center=[center[0]+span*.55,center[1]]]])by(name).addEventListener('click',()=>{
    action();drawSetup();
  });
  by('heading').addEventListener('change',()=>{clearPlan();drawSetup();});
  const streetWords=new Map(Object.entries({
    street:'st',saint:'st',avenue:'ave',road:'rd',drive:'dr',boulevard:'blvd',lane:'ln',
    court:'ct',circle:'cir',place:'pl',parkway:'pkwy',highway:'hwy',terrace:'ter',trail:'trl',
    north:'n',south:'s',east:'e',west:'w',northeast:'ne',northwest:'nw',southeast:'se',southwest:'sw'
  }));
  function searchWords(text){
    return (text.normalize('NFD').toLowerCase().replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu) ?? [])
      .map(word=>streetWords.get(word) ?? word);
  }
  function findLocations(items,words){
    const query=words.join(' ');
    const matches=(tokens,word)=>tokens.some(token=>token.startsWith(word));
    const scored=[];
    for(const item of items){
      const nameWords=searchWords(item.name),name=nameWords.join(' ');
      const context=searchWords([item.area,item.nearby].filter(Boolean).join(' '));
      if(!words.some(word=>matches(nameWords,word)) ||
        !words.every(word=>matches(nameWords,word) || matches(context,word)))continue;
      const rank=name===query ? 0 : name.startsWith(query) ? 1 : words.every(word=>matches(nameWords,word)) ? 2 : 3;
      const gap=Math.hypot(item.point[0]-center[0],item.point[1]-center[1]);
      scored.push({item,rank:rank+(item.type==='Address' ? .5 : 0),gap});
    }
    return scored.sort((a,b)=>a.rank-b.rank || a.gap-b.gap || a.item.name.localeCompare(b.item.name)).slice(0,10).map(row=>row.item);
  }
  by('query').addEventListener('input',()=>{
    searchRequest++;
    by('results').replaceChildren();
    by('search-status').textContent='';
  });
  by('search').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!graph)return;
    const request=++searchRequest,region=graph;
    by('results').replaceChildren();
    const coordinate=by('query').value.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if(coordinate && graph.index){
      const point=earthFlorida.coords(Number(coordinate[1]),Number(coordinate[2]));
      by('results').replaceChildren();
      if(!graph.index.keys.has(tileKey(graph,point))){
        by('search-status').textContent='These coordinates are outside the Central Florida map coverage.';return;
      }
      by('search-status').textContent='';locate(point);return;
    }
    const words=searchWords(by('query').value);
    if(!words.length){by('search-status').textContent='Enter a street name, city, or coordinates.';return;}
    let locations=region.locations,partial=false;
    if(region.index){
      by('search-status').textContent='Searching Central Florida…';
      try{
        const streets=await earthFlorida.streets();
        locations=[...locations.filter(item=>item.type!=='Street'),...streets];
      }catch{partial=true;}
    }
    if(request!==searchRequest || region!==graph || !by('dialog').open)return;
    const results=findLocations(locations,words);
    by('results').replaceChildren(...results.map(item=>{
      const button=document.createElement('button');button.type='button';
      const area=[item.area,item.nearby].filter(Boolean).join(', ');
      button.textContent=item.name+' · '+(area ? 'Street near '+area : item.type);
      button.addEventListener('click',()=>locate(item.point,item.type==='Street' ? item.name : null));return button;
    }));
    by('search-status').textContent=partial ? 'Regional street search is unavailable. Results are limited to places and loaded roads. Search again to retry.' :
      results.length ? '' : 'No matches in this map. Try the street name with a nearby town.';
  });
  by('save').addEventListener('click',()=>{
    const label=by('favorite-name').value.trim();
    if(!label || by('start').disabled){by('search-status').textContent='Choose a supported location and enter a name.';return;}
    if(['__proto__','constructor','prototype'].includes(label)){by('search-status').textContent='Choose a different name.';return;}
    starts={...starts,[label]:{pin,heading:by('heading').value}};
    try{localStorage.setItem(key,JSON.stringify(starts));ridgeAccount.changed();}catch{by('search-status').textContent='This browser could not save the location.';return;}
    favorites();by('favorites').value=label;by('search-status').textContent=label+' saved.';
  });
  by('favorites').addEventListener('change',()=>{
    const name=by('favorites').value,item=starts[name];
    if(item){by('heading').value=item.heading;locate(item.pin);}
    if(name==='Home' && !item){by('favorite-name').value='Home';by('search-status').textContent='Choose your Home point on the map and save it.';}
  });
  async function launchRoute(rideNow){
    if(opening)return;
    const region=graph,route=plannedRoute;
    if(route?.drawn && !route.id)route.name=by('route-name').value.trim() || route.name;
    opening=true;drawSetup();
    try{
      if(route && !plannedStart){
        by('route-status').textContent='Loading roads along the route…';
        await region.loadTiles?.(route.tiles,{roadsOnly:true});
        if(region!==graph || route!==plannedRoute || !by('dialog').open)return;
        plannedStart=earthPlanner.restore(region,route);
      }
      const start=plannedStart?.start ?? startMatch;
      if(start && start.gap<=1500 && onRide(region,start,plannedStart?.itinerary,rideNow))by('dialog').close();
    }catch(error){by('route-status').textContent=error.message;}
    finally{opening=false;drawSetup();}
  }
  by('start').addEventListener('click',()=>void launchRoute(true));
  by('select').addEventListener('click',()=>void launchRoute(false));
  const resize=new ResizeObserver(drawSetup);resize.observe(by('map'));
  let lastMini=0,lastMiniLayout='';
  const routeBounds=new WeakMap();
  function miniMap(ride,point,now,overview){
    const route=ride.itinerary,canvas=by('mini');
    const hasRoute=Boolean(route?.points.length);
    by('mini-overview').hidden=!hasRoute;
    const wholeRoute=hasRoute && overview,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h)return;
    const layout=[wholeRoute,w,h].join(',');
    if(now<lastMini && layout===lastMiniLayout)return;
    lastMini=now+190;
    lastMiniLayout=layout;
    const position=[point.x,point.z];
    let center=position,radius=320;
    if(wholeRoute){
      if(!routeBounds.has(route)){
        const bounds=[Infinity,Infinity,-Infinity,-Infinity];
        for(const [x,z] of route.points){
          bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],z);
          bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],z);
        }
        routeBounds.set(route,bounds);
      }
      const [left,top,right,bottom]=routeBounds.get(route);
      const shortestSide=Math.min(w,h);
      radius=Math.max(30,.5*shortestSide*Math.max((right-left)/Math.max(1,w-28),(bottom-top)/Math.max(1,h-44)));
      center=[(left+right)/2,(top+bottom)/2+18*radius/shortestSide];
    }
    map(canvas,center,radius,position,-point.yaw,ride.graph,route,wholeRoute);
  }
  function paintRiders(ride,riders,point,format){
    if(lastRide!==ride){lastRide=ride;riderSignature='';}
    const all=riders?.nearby(point) ?? [], nearby=all.filter(row=>row.distance<185);
    const rows=all.filter(({bot})=>!bot.traffic).sort((a,b)=>
      Number(Boolean(a.bot.helper))-Number(Boolean(b.bot.helper)) || a.bot.number-b.bot.number);
    rows.push(...nearby.filter(({bot})=>bot.traffic).slice(0,3));
    const selected=riders?.followed;
    by('riders').hidden=!rows.length;
    by('riders-summary').textContent=selected ? 'Following '+selected.name+' · '+nearby.length+' nearby' : nearby.length+' nearby riders';
    const signature=rows.map(({bot})=>String(Boolean(bot.traffic))+String(Boolean(bot.helper))+bot.number).join(',')+'|'+selected?.number;
    if(signature!==riderSignature || rows.some(({bot})=>!riderReadings.has(bot))){
      riderSignature=signature;riderReadings=new Map();
      by('following').replaceChildren();
      if(selected){
        const leave=document.createElement('button');leave.type='button';leave.textContent='Leave '+selected.name;
        leave.addEventListener('click',()=>follow(null,false));by('following').append(leave);
      }
      by('rider-list').replaceChildren(...rows.map(({bot})=>{
        const row=document.createElement('div'),label=document.createElement('small'),info=document.createElement('span');
        row.className='earth-rider-row';label.textContent=bot.name+(bot.line ? ' · Paceline' : bot.traffic ? ' · Local' : bot.helper ? '' : ' · Pacer');
        label.append(info);row.append(label);riderReadings.set(bot,info);
        if(!bot.traffic && !bot.helper && !bot.line){
          for(const [caption,join] of [['Follow',false],['Join',true]]){
            const button=document.createElement('button');button.type='button';button.textContent=caption;
            button.setAttribute('aria-label',caption+' '+bot.name);
            button.disabled=selected===bot && !join;
            button.addEventListener('click',()=>follow(bot.number,join));row.append(button);
          }
        }
        return row;
      }));
    }
    for(const {bot,pose,distance} of rows){
      const info=riderReadings.get(bot);
      const effort=Number.isFinite(bot.effort) ? bot.effort.toFixed(1)+' W/kg · ' : '';
      const ahead=EarthRiders.wheel(ride,bot.path,point,pose);
      if(info)info.textContent=effort+format(distance)+(Number.isFinite(ahead) && Math.abs(ahead)>2 ? ahead>0 ? ' ahead' : ' behind' : '');
    }
  }
  function paint(ride,speed,now,format,riders,climbed,progress,grade=0,formatElevation=format,overview=false){
    const hud=by('hud');
    hud.hidden=!ride;
    const banner=document.getElementById('street-banner');
    if(!ride){if(banner)banner.hidden=true;lastChoices='';riderSignature='';return;}
    const point=ride.pose(),notice=ride.itinerary || ride.graph.granite ? null : ride.notice(speed);
    ride.graph.prefetch?.([point.x,point.z]);
    ride.graph.elevation?.prepare?.(point.x,point.z);
    by('grade').textContent=point.elevation===null ? 'Elevation loading or unavailable' :
      (grade>=0 ? '+' : '')+(grade*100).toFixed(1)+'% · '+formatElevation(point.elevation)+' elevation · '+formatElevation(climbed)+' climbed';
    paintRiders(ride,riders,point,format);
    by('street').textContent=point.name;
    // The road you're on, in its own banner at the bottom centre so it is never pushed off a
    // phone screen by the map column.
    if(banner){
      // Sits on the map card itself, top-left.
      const card=hud.querySelector('.earth-mini-wrap');
      if(card && banner.parentElement!==card)card.prepend(banner);
      const name=point.name && point.name!=='Unnamed road' ? point.name : '';
      if(banner.textContent!==name)banner.textContent=name;
      banner.hidden=!name;
    }
    by('from-start').textContent=progress ? format(progress.remaining)+' to finish' :
      format(earthGraph.gap([point.x,point.z],ride.start.point))+' from start';
    const estimate=by('finish-estimate');
    estimate.hidden=!progress;
    if(progress)estimate.textContent=(typeof progress.ascent==='number' ? formatElevation(progress.ascent)+' ascent left' : 'Ascent '+progress.ascent.toLowerCase())+
      ' · '+(progress.eta==='Estimating…' ? 'Estimating time…' : progress.eta+' to go');
    const instruction=progress?.next;
    by('guidance').hidden=!instruction;
    if(instruction){
      by('turn-arrow').textContent={left:'↰',right:'↱',uturn:'↶'}[instruction.direction];
      const action=instruction.direction==='uturn' ? 'Make a U-turn' : instruction.direction==='left' ? 'Turn left' : 'Turn right';
      by('turn-instruction').textContent=action+' · '+format(instruction.remaining);
      by('turn-street').textContent='Onto '+instruction.street;
      by('guidance').toggleAttribute('data-near',instruction.remaining<150);
    }
    by('uturn').disabled=Boolean(ride.itinerary) || !ride.edge.reverse || Boolean(ride.turn);
    by('junction').hidden=!notice;
    if(notice){
      by('distance').textContent=(notice.turnaround ? 'Turnaround · ' : notice.options.length ? 'Next junction · ' : 'Road ends · ')+format(notice.distance);
      const signature=notice.options.map(item=>item.edge.id).join(',')+'|'+notice.selected?.edge.id+'|'+notice.default?.edge.id+'|'+Boolean(ride.itinerary);
      if(signature!==lastChoices){
        by('choices').replaceChildren(...notice.options.filter(item=>!ride.itinerary || item===notice.default || ride.graph.granite).map(item=>{
          const button=document.createElement('button');button.type='button';
          button.textContent=earthGraph.caps[item.dir]+' › '+earthGraph.label(item.edge.road)+
            (ride.itinerary && ride.graph.granite && item===notice.default ? ' · Route' : '');
          button.setAttribute('aria-pressed',String(item===(notice.selected ?? notice.default)));
          button.addEventListener('click',()=>turn(item.edge.id));return button;
        }));
        lastChoices=signature;
      }
    }else lastChoices='';
    miniMap(ride,point,now,overview);
  }
  by('uturn').addEventListener('click',()=>turn('uturn'));
  async function selectMap(){
    endDrawing();
    clearPlan();
    searchRequest++;streetName=null;
    const count=++selection,florida=by('scope').value==='florida';
    graph=null;startMatch=null;readyTile=pendingTile=lastPreview='';by('start').disabled=true;
    by('overview').hidden=!florida;
    by('results').replaceChildren();
    if(!florida && Math.hypot(...pin)>18000){pin=[0,0];center=pin;span=4300;}
    span=Math.min(span,florida ? maxRegionalSpan : 18000);
    by('search-status').textContent=florida ? 'Loading Central Florida map…' : 'Loading bundled DeBary roads…';
    try{
      const loaded=florida ? addElevation(await earthFlorida.create()) : await region();
      if(count!==selection)return;
      graph=loaded;by('search-status').textContent='';drawSetup();
    }catch(error){if(count===selection)by('search-status').textContent=error.message;}
  }
  by('scope').addEventListener('change',()=>void selectMap());
  by('overview').addEventListener('click',()=>{
    if(!graph?.index)return;
    const [west,north,east,south]=graph.index.bounds;
    const {clientWidth:w,clientHeight:h}=by('map');
    if(!w || !h)return;
    center=[(west+east)*.5,(north+south)*.5];
    span=clampSpan(0.56*Math.min(w,h)*Math.max((east-west)/w,(south-north)/h));
    drawSetup();
  });
  by('dialog').addEventListener('close',()=>{searchRequest++;endDrawing();earthRoutes.cancel();});
  return {bind(start,choose,pick,auto){onRide=start;turn=choose;follow=pick;onAutoTurns=auto;},population:()=>by('population').value,region,
    map,planning:()=>startMatch ? {graph,point:startMatch.point,heading:Number(by('heading').value)} : null,
    async routeAscent(route,network=null){
      const map=network ?? (route.scope==='debary' ? await region() : addElevation(await earthFlorida.create(true)));
      if(!map.elevation)addElevation(map);
      await map.loadTiles?.(route.tiles ?? [],{roadsOnly:true});
      return earthGuidance.totalAscent(map,earthPlanner.restore(map,route).itinerary);
    },
    florida:async()=>addElevation(await earthFlorida.create()),   // a map of its own for filming saved rides
    showPlan,refresh:drawSetup,clearPlan(){clearPlan();drawSetup();},
    autoTurns:()=>by('auto-turns').checked,paint,async show(route=null){
    if(route)by('scope').value=route.scope;
    by('dialog').showModal();favorites();by('start').disabled=true;
    for(const [control,shared] of sharedControls)by(control).value=document.getElementById(shared).value;
    await selectMap();
    if(route && graph){showPlan(route);earthRoutes.preview(route);}
  }};
})();
