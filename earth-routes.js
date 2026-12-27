'use strict';

const earthRoutes=(()=>{
  const $=id=>document.getElementById(id),builder=id=>$('earth-route-'+id),library=id=>$('route-library-'+id);
  const storage='ridge-earth-routes-v1';
  const maps={
    'granite-world':{name:'Granite Pass World',explore:'Explore Granite Pass',open:()=>graniteUI.show('')},
    seminole:{name:'Seminole Saturday'},
    earth:{name:'Central Florida',explore:'Open the map · draw your own',open:()=>void earthUI.show()},
    uploaded:{name:'Uploaded Routes'},
    classic:{name:'Granite Pass Classic'}
  };
  const arcadeModes={'mode-courier':'Courier Run','mode-heist':'Teddy Heist','mode-outbreak':'Zombie Outbreak'};
  let mapId='granite-world',lastContext=null,lastUnits,measuring=false,ascentMessage='';
  let task=null,draft=null,builtins=[],uploadedLaunch=()=>false,previewWorld=null;
  function read(){
    try{
      const value=JSON.parse(localStorage.getItem(storage));
      return {routes:Array.isArray(value?.routes) ? value.routes : [],favorites:Array.isArray(value?.favorites) ? value.favorites : []};
    }catch{return {routes:[],favorites:[]};}
  }
  function write(value){
    localStorage.setItem(storage,JSON.stringify(value));
    ridgeAccount.changed();
  }
  function units(){
    try{
      if(JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units==='imperial')
        return {unit:'mi',factor:1609.344,height:'ft',climbFactor:1/.3048};
    }catch{}
    return {unit:'km',factor:1000,height:'m',climbFactor:1};
  }
  const distance=metres=>{const {unit,factor}=units();return (metres/factor).toFixed(2)+' '+unit;};
  const shape=value=>value==='loop' ? 'Loop' : value==='outback' ? 'Out and back' : 'Course';
  // A GPS file always stores its lat/lon/height track in `coordinates`. Older saves (and any
  // route restored from an account backup) can lose the `uploaded` flag, so identify them by
  // their track as well: a ride the rider uploaded must never fall through to the map planner.
  const isUploaded=route=>Boolean(route?.uploaded) || Array.isArray(route?.coordinates);
  const area=route=>isUploaded(route) ? 'Uploaded route' : route.place ?? (route.scope==='debary' ? 'DeBary' : 'Central Florida');
  function placeNear(graph,point){
    let best=8000,name=null;
    for(const [label,x,z,kind] of graph.index?.places ?? []){
      if(!['city','town','village'].includes(kind))continue;
      const gap=Math.hypot(point[0]-x,point[1]-z);
      if(gap<best){best=gap;name=label;}
    }
    return name;
  }
  function preview(route){
    draft=route;
    builder('name').value=route.name ?? area(route)+' '+shape(route.kind).toLowerCase();
    builder('save').hidden=false;
    builder('status').textContent=shape(route.kind)+' · '+distance(route.distance)+(route.requested ? ' · requested '+distance(route.requested) : '');
  }
  function cancel(){task?.abort();}
  function clear(){
    cancel();draft=null;builder('save').hidden=true;builder('status').textContent='';
  }
  builder('cancel').addEventListener('click',cancel);
  builder('clear').addEventListener('click',()=>earthUI.clearPlan());
  builder('builder').addEventListener('toggle',()=>{
    const {unit,factor}=units(),target=builder('target');
    if(!builder('builder').open)return;
    if(target.value && target.dataset.factor && Number(target.dataset.factor)!==factor){
      target.value=(Number(target.value)*Number(target.dataset.factor)/factor).toFixed(2);
    }
    target.dataset.factor=factor;
    builder('unit').textContent='Approximate distance ('+unit+')';
    target.min=(1500/factor).toFixed(2);
    target.max=(65000/factor).toFixed(2);
    if(!target.value)target.value=unit==='mi' ? 10 : 15;
  });
  builder('form').addEventListener('submit',async event=>{
    event.preventDefault();
    const context=earthUI.planning();
    if(!context || task)return;
    const {graph,point,heading}=context;
    const requested=Number(builder('target').value)*units().factor,kind=builder('shape').value;
    earthUI.clearPlan();
    task=new AbortController();
    const {signal}=task;
    builder('cancel').hidden=false;
    earthUI.refresh();
    try{
      const network=graph.index ? await earthFlorida.create(true) : graph;
      if(network.index){
        const tiles=earthPlanner.regionTiles(network,point,Math.min(23000,Math.max(3900,requested*(kind==='loop' ? .27 : .43))));
        await network.loadTiles(tiles,{progress:(count,total)=>builder('status').textContent='Loading roads · '+count+' / '+total,signal});
      }
      signal.throwIfAborted();
      builder('status').textContent='Finding a '+shape(kind).toLowerCase()+' near '+distance(requested)+'…';
      await new Promise(resolve=>setTimeout(resolve,0));
      const route=await earthPlanner.generate(network,point,heading,requested,kind,signal);
      signal.throwIfAborted();
      if(!route){
        builder('status').textContent='No '+shape(kind).toLowerCase()+' near that distance. Try a different start or distance.';
        return;
      }
      route.requested=requested;
      route.place=placeNear(network,point);
      earthUI.showPlan(route);preview(route);
    }catch(error){
      if(!signal.aborted)builder('status').textContent=error.message;
      else if($('earth-dialog').open && /Loading roads|Finding a/.test(builder('status').textContent))builder('status').textContent='Search cancelled.';
    }finally{task=null;builder('cancel').hidden=true;earthUI.refresh();}
  });
  builder('save').addEventListener('submit',event=>{
    event.preventDefault();
    const name=builder('name').value.trim();
    if(!draft || !name)return;
    const value=read();
    const route={...draft,name,id:draft.id ?? crypto.randomUUID(),savedAt:Date.now()};
    value.routes=value.routes.filter(item=>item.id!==route.id);
    value.routes.push(route);
    try{
      write(value);Object.assign(draft,route);
      builder('status').textContent='Saved '+name+' · '+distance(draft.distance);
      if(!Number.isFinite(route.ascent))void fillAscent(route,earthUI.planning()?.graph);
    }catch{builder('status').textContent='Browser storage is full or unavailable. You can still ride this route.';}
  });

  async function fillAscent(route,network){
    try{
      const ascent=await earthUI.routeAscent(route,network);
      if(!Number.isFinite(ascent) || ascent<0)return false;
      const current=read();
      const saved=current.routes.find(item=>item.id===route.id && item.savedAt===route.savedAt);
      if(!saved)return false;
      saved.ascent=ascent;
      write(current);
      if(draft?.id===route.id && draft.savedAt===route.savedAt)draft.ascent=ascent;
      if($('route-library').open)render();
      return true;
    }catch{return false;}
  }
  library('calculate-ascent').addEventListener('click',async()=>{
    if(measuring)return;
    const routes=read().routes.filter(route=>!Number.isFinite(route.ascent));
    measuring=true;
    let failures=0;
    for(let i=0;i<routes.length;i++){
      if(mapId!=='earth' || !$('route-library').open)break;
      ascentMessage='Calculating elevation '+(i+1)+' of '+routes.length+'…';
      render();
      if(!await fillAscent(routes[i]))failures++;
    }
    measuring=false;
    ascentMessage=failures ? 'Elevation unavailable for '+failures+(failures===1 ? ' route.' : ' routes.') : '';
    if($('route-library').open)render();
  });

  const activeMode=()=>document.querySelector('.game-modes [aria-pressed="true"]')?.id;
  const mapControls=new Map(Object.entries(maps).map(([id,map])=>{
    const card=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');
    const name=document.createElement('strong'),count=document.createElement('small');
    input.type='radio';input.name='route-library-map';input.value=id;
    name.id='route-library-map-'+id;name.textContent=map.name;
    count.id=name.id+'-count';
    input.setAttribute('aria-labelledby',name.id);input.setAttribute('aria-describedby',count.id);
    text.append(name,count);card.append(input,text);library('map-options').append(card);
    input.addEventListener('change',()=>{
      if(!input.checked || mapId===id)return;
      mapId=id;
      resetFilters(true);
      render();
    });
    return [id,{input,count}];
  }));
  function resetFilters(collapse=false){
    for(const id of ['search','shape','view','min','max','min-ascent','max-ascent'])library(id).value='';
    library('sort').value=mapId==='earth' || mapId==='uploaded' ? 'newest' : 'name';
    if(collapse)library('filters').open=false;
  }
  library('clear').addEventListener('click',()=>{resetFilters();render();library('search').focus();});
  library('explore').addEventListener('click',()=>{
    $('route-library').close();
    maps[mapId].open?.();
  });
  function render(){
    const value=read(),terms=library('search').value.toLowerCase().split(/\s+/).filter(Boolean),kind=library('shape').value;
    const view=library('view').value,sort=library('sort').value,currentUnits=units();
    const {factor,unit,height,climbFactor}=currentUnits;
    if(lastUnits && lastUnits.unit!==unit){
      for(const id of ['min','max','min-ascent','max-ascent']){
        const input=library(id);
        if(input.value==='')continue;
        const ratio=id.endsWith('ascent') ? climbFactor/lastUnits.climbFactor : lastUnits.factor/factor;
        input.value=Number((Number(input.value)*ratio).toFixed(3));
      }
    }
    lastUnits=currentUnits;
    for(const bound of ['min','max']){
      const word=bound==='min' ? 'Minimum' : 'Maximum';
      library(bound+'-label').firstChild.textContent=word+' distance ('+unit+')';
      library(bound+'-ascent-label').firstChild.textContent=word+' elevation gain ('+height+')';
    }
    const bound=(id,empty)=>library(id).value==='' ? empty : Number(library(id).value);
    const min=bound('min',0)*factor,max=bound('max',Infinity)*factor;
    const minAscent=bound('min-ascent',-Infinity),maxAscent=bound('max-ascent',Infinity);
    const filterAscent=minAscent!==-Infinity || maxAscent!==Infinity;
    const mode=activeMode(),arcade=arcadeModes[mode];
    if(arcade)mapId='classic';
    const granite=arcade ? [] : graniteWorld.get().routes.map(route=>({
      id:'granite-world-'+route.id,name:route.name,
      map:'granite-world',kind:route.edges[0].from===route.edges.at(-1).to ? 'loop' : 'course',
      distance:route.distance,ascent:route.ascent,granite:route.id
    }));
    const candidates=[...builtins.map(route=>({...route,ascent:route.map===mapId ? route.ascent() : null})),...granite,
      ...value.routes.map(route=>({...route,area:area(route),map:isUploaded(route) ? 'uploaded' : 'earth'})),
      // Club rides bundled as GPX: listed with the Central Florida rides, ridden exactly as uploaded.
      ...(typeof builtinGpxRoutes==='undefined' ? [] : builtinGpxRoutes).map(route=>({...route,area:route.place,map:'earth'}))];
    const missing=mapId==='earth' && value.routes.some(route=>!isUploaded(route) && !Number.isFinite(route.ascent));
    library('calculate-ascent').hidden=!missing;
    library('calculate-ascent').disabled=measuring;
    library('ascent-status').hidden=mapId!=='earth' || !ascentMessage;
    library('ascent-status').textContent=ascentMessage;
    for(const [id,{input,count}] of mapControls){
      input.checked=id===mapId;
      input.disabled=Boolean(arcade && id!=='classic');
      const total=candidates.filter(item=>item.map===id).length;
      count.textContent=input.disabled ? 'Unavailable in this mode' :
        total+' '+(id==='earth' ? 'saved ' : '')+(total===1 ? 'route' : 'routes');
    }
    library('map-note').hidden=!arcade;
    if(arcade)library('map-note').textContent=arcade+' uses Granite Pass Classic.';
    const map=maps[mapId];
    library('map-title').textContent=mapId==='uploaded' ? map.name : map.name+' routes';
    library('upload').hidden=mapId!=='uploaded';
    library('explore').hidden=!map.explore;
    library('explore').textContent=map.explore ?? '';
    const displayClimb=item=>Number.isFinite(item.ascent) ? Math.round(item.ascent*climbFactor) : null;
    const routes=candidates.filter(item=>
      (item.map===mapId || mapId==='earth' && item.map==='seminole') && (!kind || item.kind===kind) &&
      (!view || (view==='saved' ? item.map==='earth' || item.map==='uploaded' : value.favorites.includes(item.id))) &&
      item.distance>=min && item.distance<=max &&
      (!filterAscent || Number.isFinite(item.ascent) && displayClimb(item)>=minAscent && displayClimb(item)<=maxAscent) &&
      terms.every(term=>[item.name,item.area,item.startRoad].join(' ').toLowerCase().includes(term)));
    routes.sort((a,b)=>{
      if(sort==='shortest')return a.distance-b.distance;
      if(sort==='longest')return b.distance-a.distance;
      if(sort==='least-climb' || sort==='most-climb'){
        const knownA=Number.isFinite(a.ascent),knownB=Number.isFinite(b.ascent);
        if(knownA!==knownB)return knownA ? -1 : 1;
        if(knownA && a.ascent!==b.ascent)return (a.ascent-b.ascent)*(sort==='least-climb' ? 1 : -1);
      }
      if(sort==='newest' && a.savedAt!==b.savedAt)return (b.savedAt ?? 0)-(a.savedAt ?? 0);
      return a.name.localeCompare(b.name);
    });
    const filtered=Boolean(kind || view || terms.length || min || library('max').value || filterAscent);
    library('clear').hidden=Boolean(routes.length) || !filtered;
    library('status').textContent=routes.length ? filtered ? routes.length+(routes.length===1 ? ' route' : ' routes') : '' :
      minAscent>maxAscent ? 'Minimum elevation gain exceeds maximum elevation gain.' :
      min>max ? 'Minimum distance exceeds maximum distance.' : mapId==='earth' && !value.routes.length ?
        'No saved Earth routes yet.' : mapId==='uploaded' && !value.routes.some(isUploaded) ?
        'Upload a GPS file to add your first route.' : 'No routes match these filters on this map.';
    const button=(label,action)=>{
      const result=document.createElement('button');result.type='button';result.textContent=label;
      result.addEventListener('click',action);return result;
    };
    const edit=callback=>{
      const current=read();
      try{callback(current);write(current);render();}
      catch{library('status').textContent='Route changes could not be saved.';}
    };
    library('list').replaceChildren(...routes.map(item=>{
      const row=document.createElement('li'),copy=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');
      title.textContent=item.name;
      const uploaded=isUploaded(item);
      const ascent=displayClimb(item);
      const featured=builtins.some(route=>route.id===item.id) || Boolean(item.builtinGpx);
      meta.textContent=[distance(item.distance),ascent===null ? (featured ? 'Featured local ride' : 'Elevation unavailable') : ascent.toLocaleString()+' '+height+' gain',
        shape(item.kind),uploaded && !item.builtinGpx ? item.elevationSource : item.area].filter(Boolean).join(' · ');
      copy.append(title,meta);row.append(copy);
      const actions=document.createElement('div');
      const open=()=>{
        if(uploaded){
          library('status').textContent=item.streets?.some?.(([,name])=>name) ? '' : 'Finding street names…';
          ensureStreets(item,message=>{library('status').textContent=message;}).then(route=>{
            library('status').textContent='';useUploaded(buildUploaded(route));
          });
          return;
        }
        $('route-library').close();
        if(item.map==='earth'){void earthUI.show(item);return;}
        if(arcade)return;
        if(item.granite){graniteUI.show(item.granite);return;}
        if(item.map==='seminole'){window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'seminole'}));return;}
        const select=$('route-map');
        select.value=item.id;select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      const preview=uploaded ? ()=>openUploaded(item) : open;
      // Tapping the row opens or previews the ride; a saved ride should not need a pinpoint
      // tap on a narrow button.
      row.classList.add('route-row-open');
      row.addEventListener('click',event=>{if(!event.target.closest('button'))preview();});
      if(item.builtinGpx){
        // Bundled club ride: preview it, or go straight to riding it, exactly as the GPX was drawn.
        actions.append(button('Preview route',()=>openUploaded(item)));
        const start=button('Start route',()=>{
          library('status').textContent='Getting the route ready…';
          ensureStreets(item,message=>{library('status').textContent=message;}).then(route=>{
            library('status').textContent='';$('route-library').close();useUploaded(buildUploaded(route),true);
          });
        });
        start.classList.add('primary');actions.append(start);
      }else if(item.map==='earth' && !uploaded){
        // Map routes: look at it first, or go straight to riding it.
        actions.append(button('Preview route',open));
        const start=button('Start route',async()=>{
          $('route-library').close();
          await earthUI.show(item);
          const go=document.getElementById('earth-start');
          for(let i=0;i<150 && go.disabled;i++)await new Promise(resolve=>setTimeout(resolve,100));
          if(!go.disabled)go.click();
        });
        start.classList.add('primary');actions.append(start);
      }else actions.append(button(uploaded ? 'Select route' : item.granite ? 'Preview course' : 'Select route',open));
      if(uploaded && !item.builtinGpx)actions.append(button('Preview route',preview));
      const favorite=value.favorites.includes(item.id);
      const star=button(favorite ? '★' : '☆',()=>edit(current=>{
        current.favorites=current.favorites.includes(item.id) ? current.favorites.filter(id=>id!==item.id) : [...current.favorites,item.id];
      }));
      star.setAttribute('aria-label','Favorite '+item.name);star.setAttribute('aria-pressed',String(favorite));actions.append(star);
      if((item.map==='earth' || uploaded) && !item.builtinGpx && !builtins.some(route=>route.id===item.id)){
        const remove=button('Delete',()=>{
          if(!window.confirm('Delete '+item.name+' from your saved routes?'))return;
          edit(current=>{
            current.routes=current.routes.filter(route=>route.id!==item.id);
            current.favorites=current.favorites.filter(id=>id!==item.id);
          });
        });
        remove.setAttribute('aria-label','Delete '+item.name);actions.append(remove);
      }
      row.append(actions);return row;
    }));
  }
  const uploadedDialog=$('uploaded-route-preview');
  /* Routes uploaded before street names existed (or while offline) get their names the first
     time they are opened. The lookup is saved with the route; if it fails the ride still works,
     just with the route name on the road. */
  const streetLookups=new Map();
  function ensureStreets(route,status=()=>{}){
    // Looked up already (with at least one real street name)? Then nothing to do.
    if(Array.isArray(route.streets) && route.streets.some(([,name])=>name))return Promise.resolve(route);
    if(!streetLookups.has(route.id))streetLookups.set(route.id,uploadedRoutes.streets(route,status).then(streets=>{
      route.streets=streets;
      const current=read(),saved=current.routes.find(item=>item.id===route.id);
      if(saved){saved.streets=streets;try{write(current);}catch{}}
      return route;
    }).catch(()=>route).finally(()=>streetLookups.delete(route.id)));
    // Never hold the rider up for long: ride with what we have after 12 seconds.
    return Promise.race([streetLookups.get(route.id),new Promise(done=>setTimeout(()=>done(route),20000))]);
  }
  function buildUploaded(route){
    try{return uploadedRoutes.world(route);}
    catch(error){library('status').textContent=error.message;return null;}
  }
  function useUploaded(prepared,rideNow=false){
    if(prepared)uploadedLaunch(prepared.graph,prepared.start,prepared.itinerary,rideNow);
  }
  async function openUploaded(route){
    if(!route.streets?.some?.(([,name])=>name)){
      library('status').textContent='Finding street names…';
      route=await ensureStreets(route,message=>{library('status').textContent=message;});
      library('status').textContent='';
    }
    previewWorld=buildUploaded(route);
    if(!previewWorld){
      // buildUploaded writes the reason into the library status line; surface it instead of
      // doing nothing at all.
      if(!$('route-library').open)$('route-library').showModal();
      return;
    }
    const {graph,itinerary}=previewWorld;
    const points=itinerary.points;
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(const [x,z] of points){minX=Math.min(x,minX);minZ=Math.min(z,minZ);maxX=Math.max(x,maxX);maxZ=Math.max(z,maxZ);}
    $('uploaded-route-title').textContent=route.name;
    const {height,climbFactor}=units();
    $('uploaded-route-summary').textContent=distance(route.distance)+' · '+Math.round(route.ascent*climbFactor)+' '+height+
      ' gain · '+route.elevationSource+(route.disconnected ? ' · Longest connected track' : '');
    uploadedDialog.showModal();
    function paint(){
      if(!uploadedDialog.open || previewWorld?.graph!==graph)return;
      const map=$('uploaded-route-map'),profile=$('uploaded-route-profile');
      const w=map.clientWidth,h=map.clientHeight;
      earthUI.map(map,[(minX+maxX)/2,(minZ+maxZ)/2],Math.max(45,.62*Math.min(w,h)*Math.max((maxX-minX)/w,(maxZ-minZ)/h)),
        points[0],null,graph,itinerary);
      profile.width=profile.clientWidth;profile.height=profile.clientHeight;
      const ctx=profile.getContext('2d'),pw=profile.width,ph=profile.height;
      let lo=Infinity,hi=-Infinity,progress=0;
      for(const [,,y] of route.coordinates){lo=Math.min(lo,y);hi=Math.max(hi,y);}
      const lengths=[0];
      for(let i=1;i<points.length;i++)lengths[i]=lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
      ctx.beginPath();
      for(const [i,[,,y]] of route.coordinates.entries()){
        progress=lengths[i]/lengths.at(-1);
        const x=8+(pw-16)*progress,z=ph-9-(ph-18)*(y-lo)/Math.max(8,hi-lo);
        if(i)ctx.lineTo(x,z);else ctx.moveTo(x,z);
      }
      ctx.strokeStyle='#cbf88a';ctx.lineWidth=2;ctx.stroke();
      ctx.lineTo(pw-8,ph-7);ctx.lineTo(8,ph-7);ctx.closePath();ctx.fillStyle='#cbf88a33';ctx.fill();
    }
    requestAnimationFrame(paint);
  }
  $('uploaded-route-select').addEventListener('click',()=>useUploaded(previewWorld));
  $('uploaded-route-ride').addEventListener('click',()=>useUploaded(previewWorld,true));
  uploadedDialog.addEventListener('close',()=>{previewWorld=null;});
  library('upload-file').addEventListener('change',async event=>{
    const input=event.target,files=Array.from(input.files),status=library('upload-status'),messages=[];
    if(!files.length)return;
    input.disabled=true;
    try{
      for(const file of files){
        const show=message=>{status.textContent=file.name+' · '+message;};
        try{
          show('Reading GPS track…');
          const route=await uploadedRoutes.read(file,show);
          const value=read();
          value.routes.push(route);
          write(value);
          messages.push('Saved '+route.name+(route.disconnected ? ' (longest connected track)' : '')+'.');
        }catch(error){
          const detail=error.name==='QuotaExceededError' ? 'Route storage is full. Delete a saved route and try again.' : error.message;
          messages.push(file.name+' · '+detail);
        }
      }
    }finally{
      input.value='';input.disabled=false;
      status.textContent=messages.join(' ');
      render();
    }
  });
  $('uploaded-route-open').addEventListener('click',()=>{
    if(arcadeModes[activeMode()])$('mode-ride').click();
    mapId='uploaded';resetFilters(true);render();
    if(!$('route-library').open)$('route-library').showModal();
    library('upload-file').focus();
  });
  for(const id of ['search','shape','view','min','max','min-ascent','max-ascent','sort'])library(id).addEventListener('input',render);
  library('open').addEventListener('click',()=>{
    const mode=activeMode(),area=$('setup-route-region').textContent;
    const context=arcadeModes[mode] ? 'classic' : area==='Granite Pass World' ? 'granite-world' :
      area.includes('Uploaded route') ? 'uploaded' :
        area.includes('Ridge Rider Earth') ? 'earth' : $('route-map').value==='seminole' ? 'seminole' : 'free';
    if(context!==lastContext){
      mapId=context==='free' ? 'granite-world' : context;
      lastContext=context;
      resetFilters(true);
    }
    render();
    $('route-library').showModal();
    mapControls.get(mapId).input.focus();
  });
  window.addEventListener('storage',event=>{if(event.key===storage && $('route-library').open)render();});
  // Opens the route list for one map: Central Florida (featured rides, Seminole Saturday and saved
  // routes), Granite Pass, or the GPX routes you've uploaded.
  function browse(id){
    if(arcadeModes[activeMode()])$('mode-ride').click();
    mapId=maps[id] ? id : 'earth';lastContext=mapId;resetFilters(true);render();
    // Opened from a map card: just that map's routes, nothing else in the way.
    const dialog=$('route-library');
    dialog.dataset.browse='true';
    $('route-library-title').textContent=mapId==='uploaded' ? 'My GPX routes' : maps[mapId].name;
    if(!dialog.dataset.browseBound){
      dialog.dataset.browseBound='1';
      dialog.addEventListener('close',()=>{delete dialog.dataset.browse;$('route-library-title').textContent='Route library';});
    }
    if(!dialog.open)dialog.showModal();
    $('route-library').scrollTop=0;
  }
  return {clear,preview,cancel,ensureStreets,busy:()=>Boolean(task),openUploaded,browse,bindUploaded(launch){uploadedLaunch=launch;},
    setBuiltins(routes){builtins=routes;}};
})();
