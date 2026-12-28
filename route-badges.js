'use strict';

/* Route badges: every route you can ride, grouped by map, and which ones you've finished.
   ridgeBadges.maps()        the maps, each with its routes
   ridgeBadges.medal(route)  the badge itself, drawn as an SVG
   ridgeBadges.finish(...)   you rode a whole route: save it and celebrate
   A badge is earned on the trainer. The ride history remembers which routes a ride finished, so badges
   follow you to every device you sign in on. */
const ridgeBadges=(()=>{
  const key='ridge-route-badges-v1';
  const load=name=>{try{return JSON.parse(localStorage.getItem(name));}catch{return null;}};
  let earned=load(key) ?? {};
  const store=()=>{try{localStorage.setItem(key,JSON.stringify(earned));return true;}catch{return false;}};

  // ---------- Every route ----------
  // The picture on each badge and its two colors.
  const art={
    seminole:['wheel','#ff8a3d','#c2371f'],
    'featured-clermont-hills':['hill','#8fd14f','#2c7a3f'],'featured-st-johns':['river','#4fc3f7','#1565a8'],'featured-enterprise':['steamboat','#ffb74d','#b5541c'],
    'featured-lake-mary':['lake','#4dd0c1','#0d6e78'],'featured-cross-seminole':['oak','#9ccc65','#33691e'],'featured-cocoa-beach':['palm','#ffd54f','#ef6c3b'],
    'featured-space-coast':['rocket','#7986cb','#1a237e'],'featured-lake-monroe':['bird','#64b5f6','#2a4d9b'],
    'builtin-wrong-way-wednesday':['arrows','#f06292','#8e2465'],'builtin-festive-tuesday':['gift','#ef5350','#1b7a45'],
    'granite-original':['pine','#81c784','#1b5e20'],'granite-village':['house','#ffcc80','#a85426'],'granite-crystal':['crystal','#80deea','#00708a'],'granite-timber':['axe','#bcaaa4','#5d4037'],
    'granite-figure8':['eight','#b39ddb','#4527a0'],'granite-tour':['star','#ffd54f','#c77700'],'granite-foothill-flyer':['bolt','#dce775','#6b8e23'],'granite-thunder-falls-loop':['falls','#4dd0e1','#01579b'],
    'granite-road-to-summit':['road','#b0bec5','#37474f'],'granite-eagles-loop':['bird','#ffb74d','#6d3a12'],'granite-king-of-granite':['crown','#ffe082','#8e24aa'],'granite-double-summit':['peaks','#90caf9','#283593'],
    'granite-santas-sleigh-ride':['gift','#ff8a80','#b71c1c'],'granite-jingle-bell-loop':['bell','#ffe082','#a3341f'],'granite-naughty-or-nice':['flake','#b3e5fc','#1c5d99'],
    'granite-downtown-loop':['city','#ffab91','#4a2c6d'],'granite-city-criterium':['flag','#cfd8dc','#263238'],'granite-center-street-eights':['eight','#80cbc4','#00564d'],
    'race-stage-alpe':['road','#ffd54f','#1e6fb8'],'race-stage-ventoux':['tower','#ffe0b2','#b0603a'],'race-stage-sanremo':['palm','#f8bbd0','#ad1457'],'race-stage-flanders':['cobbles','#ffeb3b','#37352f'],
    'race-stage-huy':['hill','#ef9a9a','#a01828'],'race-stage-tourmalet':['peaks','#ffffff','#c62828'],'race-stage-zoncolan':['bolt','#f48fb1','#6a1b4d']};
  const saved=()=>{const value=load('ridge-earth-routes-v1');return Array.isArray(value?.routes) ? [...value.routes].sort((a,b)=>(b.savedAt ?? 0)-(a.savedAt ?? 0)) : [];};
  let fixed=null;
  function fixedMaps(){
    if(fixed)return fixed;
    const item=(route,extra)=>({id:route.id,name:route.name,distance:route.distance,ascent:Number.isFinite(route.ascent) ? route.ascent : null,kind:route.kind==='loop' ? 'loop' : '',place:route.place ?? '',blurb:route.blurb ?? '',route,...extra});
    const florida=[{id:'seminole',name:'The Saturday Ride',title:'Seminole Cyclists Signature Saturday',distance:SeminoleRoute.length,ascent:null,kind:'loop',place:'Lake Mary · Sanford',blurb:'The Seminole Cyclists’ Saturday group ride, with sprints along the way and the regulars for company.',route:null},
      ...featuredRoutes.map(route=>item(route)),...(typeof builtinGpxRoutes==='undefined' ? [] : builtinGpxRoutes).map(route=>item(route))];
    let granite=[];
    try{granite=graniteWorld.get().routes.map(route=>({id:'granite-'+route.id,name:route.name,distance:route.distance,ascent:route.ascent,
      kind:route.edges[0].from===route.edges.at(-1).to ? 'loop' : '',place:route.difficulty,route:{id:'granite-'+route.id,name:route.name,granite:route}}));}catch(error){console.warn('Granite Pass routes',error);}
    const climbs=(typeof raceStages==='undefined' ? [] : raceStages).map(stage=>item(stage.route,{place:stage.place.split(' · ')[0],blurb:stage.blurb,title:stage.name}));
    const short=(a,b)=>a.distance-b.distance;
    return fixed=[
      {id:'florida',name:'Central Florida',text:'Real roads around home',routes:[florida[0],...florida.slice(1).sort(short)]},
      {id:'granite',name:'Granite Pass',text:'Mountains, lakes and Granite City',routes:granite.sort(short)},
      {id:'climbs',name:'Famous Climbs',text:'Alpe d’Huez, Ventoux and more',routes:climbs.sort(short)}];
  }
  function maps(){
    const mine=saved().map(route=>({id:route.id,name:route.name,distance:route.distance,ascent:Number.isFinite(route.ascent) ? route.ascent : null,kind:route.kind==='loop' ? 'loop' : '',place:'',route,mine:true}));
    const drawn=mine.filter(item=>!Array.isArray(item.route.coordinates)),uploaded=mine.filter(item=>Array.isArray(item.route.coordinates));
    return [...fixedMaps().map(map=>map.id==='florida' ? {...map,routes:[...map.routes,...drawn]} : map),
      {id:'gpx',name:'My GPX',text:'Routes from Strava, Garmin and others',routes:uploaded}];
  }
  const all=()=>maps().flatMap(map=>map.routes);
  const {suffix,word}=ridgeReverse,base=text=>text.endsWith(suffix) ? text.slice(0,-suffix.length) : text;
  const find=id=>{
    const plain=base(id),item=fixedMaps().flatMap(map=>map.routes).find(entry=>entry.id===plain) ?? all().find(entry=>entry.id===plain);
    return item && plain!==id ? backwards(item) : item;
  };
  const named=name=>{
    if(!name)return null;
    const back=name.endsWith(word),plain=back ? name.slice(0,-word.length) : name;
    const item=fixedMaps().flatMap(map=>map.routes).find(entry=>entry.name===plain || entry.title===plain) ?? all().find(entry=>entry.name===plain);
    return item && back ? backwards(item) : item;
  };
  // Every route has a second badge for riding it the other way. The exception is a road that only climbs:
  // backwards that's a free ride down.
  const both=new Map();
  function canReverse(item){
    if(!both.has(item.id)){
      let ok=true;
      if(item.kind!=='loop' && (item.route?.granite || Array.isArray(item.route?.coordinates))){
        const heights=course(item).heights;
        if(heights?.length && heights.at(-1)[1]-heights[0][1]>100)ok=false;
      }
      both.set(item.id,ok);
    }
    return both.get(item.id);
  }
  const backwards=item=>!canReverse(item) ? null : {...item,id:item.id+suffix,name:item.name+word,reverse:true,forward:item,ascent:null,
    route:item.route ? {id:item.id+suffix,name:item.name+word,backwards:item.route} : null};

  // ---------- Earned ----------
  const info=id=>earned[id] ?? null,has=id=>Boolean(earned[id]);
  // Routes ridden on a map (either way round counts), and badges won (each way is its own).
  function progress(map){
    let badges=0,ofBadges=0;
    for(const item of map.routes){badges+=has(item.id);ofBadges++;if(canReverse(item)){badges+=has(item.id+suffix);ofBadges++;}}
    return {done:map.routes.filter(item=>has(item.id) || has(item.id+suffix)).length,of:map.routes.length,badges,ofBadges};
  }
  // Rides already in the history count too: ones saved with the routes they finished, and older ones that
  // rode a route by name for its whole length.
  async function refresh(){
    try{
      if(typeof rideCalendarStore==='undefined')return;
      const rides=(await rideCalendarStore.list('rides')).filter(ride=>ride.kind!=='plan' && isTrainingRide(ride)),found={};
      for(const ride of rides){
        const old=ride.routesDone===undefined ? named(ride.title) : null;
        const ids=Array.isArray(ride.routesDone) ? ride.routesDone : old && ride.distance>=old.distance*.985 ? [old.id] : [];
        for(const id of ids){
          const at=ride.startedAt ?? Date.now(),seen=found[id] ??= {first:at,count:0};
          seen.first=Math.min(seen.first,at);seen.count++;
        }
      }
      const pass=load('ridge-granite-route-badges-v1') ?? {};
      for(const [id,value] of Object.entries(pass))if(value?.trainer)found['granite-'+id] ??= {first:value.trainer,count:1};
      let changed=false;
      for(const [id,value] of Object.entries(found)){
        const now=earned[id];
        if(!now || value.first<now.first || value.count>now.count){earned[id]={...now,first:Math.min(value.first,now?.first ?? Infinity),count:Math.max(value.count,now?.count ?? 0)};changed=true;}
      }
      if(changed){store();window.dispatchEvent(new Event('ridge-badges'));}
    }catch(error){console.warn('Badges',error);}
  }

  // ---------- The badge ----------
  const W='fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"',F='fill="#fff"';
  const motif={
    wheel:`<circle cx="50" cy="50" r="20" ${W}/><circle cx="50" cy="50" r="4" ${F}/><path d="M50 30v40M30 50h40M36 36l28 28M64 36 36 64" stroke="#fff" stroke-width="2"/>`,
    hill:`<circle cx="63" cy="36" r="7" ${F} opacity=".85"/><path d="M20 68Q36 34 50 52T80 68Z" ${F}/>`,
    river:`<path d="M24 40q6.500-6 13 0t13 0 13 0 13 0M24 52q6.500-6 13 0t13 0 13 0 13 0M24 64q6.500-6 13 0t13 0 13 0 13 0" ${W}/>`,
    steamboat:`<path d="M24 56h52l-7 13H31Z" ${F}/><path d="M34 54V43h28v11" ${W} stroke-width="4"/><path d="M42 40V28M54 40V28" ${W}/><path d="M56 24q7-5 12 0" ${W} stroke-width="3"/>`,
    lake:`<circle cx="50" cy="39" r="10" ${F}/><path d="M26 56h48M32 64h36M40 72h20" ${W}/>`,
    oak:`<path d="M50 74V50" ${W}/><path d="M50 26c9 0 14 6 14 12 7 1 9 8 6 13-3 4-8 5-20 5s-17-1-20-5c-3-5-1-12 6-13 0-6 5-12 14-12Z" ${F}/>`,
    palm:`<path d="M50 74Q47 56 53 42" ${W}/><path d="M53 42Q42 28 28 38M53 42Q40 38 33 52M53 42Q64 26 76 38M53 42Q68 38 72 52M53 42Q52 30 58 25" ${W} stroke-width="4.500"/>`,
    rocket:`<path d="M50 22q12 12 9 33H41q-3-21 9-33Z" ${F}/><path d="M41 47l-9 13 9-2M59 47l9 13-9-2" ${F}/><path d="M50 60v14M44 60v8M56 60v8" ${W} stroke-width="3.500"/>`,
    bird:`<path d="M22 44Q38 32 50 50 62 32 78 44 62 42 53 60L50 66 47 60Q38 42 22 44Z" ${F}/>`,
    arrows:`<path d="M30 40h36l-9-9M70 60H34l9 9" ${W} stroke-width="6"/>`,
    gift:`<path d="M30 47h40v25H30ZM27 38h46v8H27Z" ${F}/><path d="M50 38v34" stroke="#0005" stroke-width="5"/><path d="M50 37Q36 20 36 32q0 5 14 5 14 0 14-5 0-12-14 5Z" ${W} stroke-width="4"/>`,
    pine:`<path d="M50 22 64 42h-7l11 14H54v14h-8V56H32l11-14h-7Z" ${F}/>`,
    house:`<path d="M26 50 50 28l24 22" ${W} stroke-width="6"/><path d="M33 50v22h34V50L50 35Z" ${F}/><path d="M45 72V59h10v13Z" fill="#0006"/>`,
    crystal:`<path d="M50 22 68 42 50 76 32 42Z" ${F}/><path d="M32 42h36M50 22l-8 20 8 34 8-34Z" fill="none" stroke="#0005" stroke-width="2.500"/>`,
    axe:`<path d="M36 74 60 32" ${W} stroke-width="6"/><path d="M52 26q14-4 22 10-6 10-16 8Z" ${F}/>`,
    eight:`<path d="M50 50C38 34 26 38 26 50s12 16 24 0 24-12 24 0-12 16-24 0Z" ${W} stroke-width="7"/>`,
    star:`<path d="m50 24 8 17 19 2.500-14 13 4 19-17-9.500-17 9.500 4-19-14-13L42 41Z" ${F}/>`,
    bolt:`<path d="M56 20 32 54h15l-5 27 26-37H52Z" ${F}/>`,
    falls:`<path d="M26 32h14v36M60 68V32h14" ${W}/><path d="M46 32v34M54 32v34" ${W} stroke-width="4"/><path d="M28 73q6-5 11 0t11 0 11 0 11 0" ${W} stroke-width="4"/>`,
    road:`<path d="M38 74q34-6 20-15T36 45t18-10-2-11" ${W} stroke-width="7"/>`,
    crown:`<path d="M26 66 22 36l16 12 12-20 12 20 16-12-4 30Z" ${F}/><path d="M27 72h46" ${W}/>`,
    peaks:`<path d="M18 70 40 32l12 20 9-13 21 31Z" ${F}/><path d="m40 32-7 12 6 4 4-4 5 2Z" fill="#0003"/>`,
    bell:`<path d="M50 26q15 2 15 20 0 12 6 18H29q6-6 6-18 0-18 15-20Z" ${F}/><circle cx="50" cy="70" r="5" ${F}/>`,
    flake:`<path d="M50 24v52M27.500 37l45 26M72.500 37l-45 26M44 28l6 6 6-6M44 72l6-6 6 6" ${W} stroke-width="4"/>`,
    city:`<path d="M24 72V46h13V32h15v18h9V38h15v34Z" ${F}/><path d="M42 40h5M42 48h5M66 46h4M66 54h4M29 54h4" stroke="#0006" stroke-width="3"/>`,
    flag:`<path d="M34 26v50" ${W}/><path d="M36 27h36v26H36Z" ${F}/><path d="M36 27h12v8.700H36zM60 27h12v8.700H60zM48 35.700h12v8.700H48zM36 44.400h12V53H36zM60 44.400h12V53H60z" fill="#0009"/>`,
    tower:`<path d="M20 72Q38 46 50 46t30 26Z" ${F}/><path d="M50 46V22M44 38h12" ${W}/>`,
    cobbles:`<path d="M30 32h14v11H30zM48 32h20v11H48zM30 47h20v11H30zM54 47h14v11H54zM30 62h14v11H30zM48 62h20v11H48z" ${F}/>`};
  // Your own routes wear their own shape.
  const shapes=new Map();
  function shape(route){
    if(shapes.has(route.id))return shapes.get(route.id);
    const rows=Array.isArray(route.coordinates) ? route.coordinates.map(([lat,lon])=>[lon*Math.cos(lat*Math.PI/180),-lat]) : (route.points ?? []).map(point=>Array.isArray(point) ? point : [point.x,point.z]);
    let path='';
    const step=Math.max(1,Math.floor(rows.length/90)),some=rows.filter((row,i)=>(i%step===0 || i===rows.length-1) && row.every(Number.isFinite));
    if(some.length>1){
      const xs=some.map(row=>row[0]),ys=some.map(row=>row[1]),l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t,scale=46/Math.max(w,h,1e-9);
      path='<path d="M'+some.map(([x,y])=>(50+(x-l-w/2)*scale).toFixed(1)+' '+(50+(y-t-h/2)*scale).toFixed(1)).join('L')+`" ${W} stroke-width="4.500"/>`;
    }
    shapes.set(route.id,path || motif.road);
    return shapes.get(route.id);
  }
  let serial=0;
  function medal(item,{on=has(item.id)}={}){
    // The reverse badge is the same picture in silver, with its colors swapped and a turn-around arrow.
    const back=Boolean(item.reverse),[picture,first,second]=art[base(item.id)] ?? [null,'#ba9bff','#4a2f9e'],[light,dark]=back ? [second,first] : [first,second];
    const id='rb'+(++serial),hill=item.id.startsWith('granite-') || item.id.startsWith('race-stage-');
    // Florida wears a round badge, the mountains a shield.
    const edge=hill ? 'M50 4 88 16v34c0 24-16 38-38 46C28 88 12 74 12 50V16Z' : 'M50 4a46 46 0 1 1 0 92 46 46 0 0 1 0-92Z';
    const box=document.createElement('span');box.className='rb'+(on ? ' on' : '');box.setAttribute('aria-hidden','true');
    box.innerHTML=`<svg viewBox="0 0 100 100"><defs><linearGradient id="${id}a" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="${on ? light : '#33415f'}"/><stop offset="1" stop-color="${on ? dark : '#1a2540'}"/></linearGradient>`+
      `<linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${on ? back ? '#ffffff' : '#fff3c4' : '#4a5a7c'}"/><stop offset=".5" stop-color="${on ? back ? '#8fa3bd' : '#e9a820' : '#34425f'}"/><stop offset="1" stop-color="${on ? back ? '#f4f8ff' : '#fff0b3' : '#4a5a7c'}"/></linearGradient></defs>`+
      `<path d="${edge}" fill="url(#${id}b)"/><path d="${edge}" transform="translate(50 50) scale(.88) translate(-50 -50)" fill="url(#${id}a)"/><g opacity="${on ? 1 : .32}">${motif[picture] ?? shape(item.forward?.route ?? item.route ?? item)}</g>`+
      (back ? `<g transform="translate(78 80)"><circle r="17" fill="${on ? '#fff' : '#56678a'}"/><path d="M8-3A8.500 8.500 0 1 0 8 4M9-10v8H1" fill="none" stroke="${on ? '#1a2b4d' : '#1a2540'}" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/></g>` : '')+`</svg>`;
    return box;
  }

  // ---------- A look at the route before you ride it ----------
  // Its line on the map, and its heights where they're known: {line:[[x,y]], heights:[[metres,height]], place(x,y)}.
  function course(item){
    if(item.reverse && item.id!=='seminole'+suffix){
      const {line,heights,place}=course(item.forward),long=heights?.at(-1)[0] ?? 0;
      return {line:[...line].reverse(),heights:heights ? [...heights].reverse().map(([d,h])=>[long-d,h]) : null,place};
    }
    const route=item.route,cos=Math.cos(28.8722*Math.PI/180)*111195.08;
    if(!route){
      const line=[],heights=[],way=item.reverse ? SeminoleRoute : ReverseSeminoleRoute;   // the Saturday ride goes round against the original GPX
      for(let i=0;i<=320;i++){const d=Math.min(SeminoleRoute.length-.1,SeminoleRoute.length*i/320),at=way.at(d);line.push([at.x,at.z]);heights.push([d,at.y]);}
      return {line,heights};
    }
    if(route.granite){
      const course=route.granite,line=[];
      course.edges.forEach((edge,i)=>{
        const from=i ? 0 : course.offset ?? 0,to=i===course.edges.length-1 ? course.end ?? edge.length : edge.length,steps=Math.max(1,Math.ceil((to-from)/60));
        for(let k=0;k<=steps;k++)line.push(edge.at(from+(to-from)*k/steps));
      });
      return {line,heights:course.samples.map(row=>[row.distance,row.height])};
    }
    if(Array.isArray(route.coordinates)){
      const rows=route.coordinates,scale=Math.cos(rows[0][0]*Math.PI/180),line=rows.map(([lat,lon])=>[lon*scale*111195,-lat*111195]);
      let d=0;
      const heights=rows.map((row,i)=>{if(i)d+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);return [d,row[2]];});
      return {line,heights:heights.every(row=>Number.isFinite(row[1])) ? heights : null};
    }
    return {line:route.points ?? [],heights:null,place:(x,y)=>({latitude:28.8722-y/111195.08,longitude:-81.324+x/cos})};
  }
  // Central Florida routes: heights come from the terrain map, some of it on this device and the rest online.
  const measured=new Map();
  async function climbs({line,place}){
    if(!place || line.length<2 || typeof earthElevation==='undefined')return null;
    const terrain=earthElevation.create(place),along=[0];
    for(let i=1;i<line.length;i++)along.push(along[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
    const total=along.at(-1),rows=[];
    let k=0;
    for(let i=0;i<=140;i++){
      const d=total*i/140;
      while(k<line.length-2 && along[k+1]<d)k++;
      const t=Math.min(1,(d-along[k])/Math.max(.01,along[k+1]-along[k])),x=line[k][0]+(line[k+1][0]-line[k][0])*t,y=line[k][1]+(line[k+1][1]-line[k][1])*t;
      await terrain.preparePoint(x,y);
      const h=terrain.sample(x,y);
      if(!Number.isFinite(h))return null;
      rows.push([d,Math.max(0,h)]);
    }
    return rows;
  }
  function heightsFor(item,look){
    if(look.heights)return Promise.resolve(look.heights);
    if(!measured.has(item.id))measured.set(item.id,climbs(look).catch(()=>null).then(rows=>{if(!rows)measured.delete(item.id);return rows;}));
    return measured.get(item.id);
  }
  function mapPicture(item,look){
    const {line}=look,W=360,H=240,pad=26,step=Math.max(1,Math.floor(line.length/500)),some=line.filter((_,i)=>i%step===0 || i===line.length-1);
    if(some.length<2)return '';
    const xs=some.map(p=>p[0]),ys=some.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t,scale=Math.min((W-pad*2)/Math.max(w,1),(H-pad*2)/Math.max(h,1));
    const at=([x,y])=>[(W/2+(x-l-w/2)*scale).toFixed(1),(H/2+(y-t-h/2)*scale).toFixed(1)],path='M'+some.map(p=>at(p).join(' ')).join('L');
    const from=at(some[0]),to=at(some.at(-1)),loop=Math.hypot(some[0][0]-some.at(-1)[0],some[0][1]-some.at(-1)[1])*scale<9;
    // Which way round: a few arrowheads along the line.
    const arrows=[.12,.38,.62,.86].map(share=>{
      const i=Math.max(1,Math.min(some.length-2,Math.round(some.length*share))),a=at(some[i-1]),b=at(some[i+1]);
      if(Math.hypot(b[0]-a[0],b[1]-a[1])<.5)return '';
      const p=at(some[i]);
      return `<path transform="translate(${p[0]} ${p[1]}) rotate(${(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI).toFixed(0)})" d="M-3.500-4.500 4.500 0-3.500 4.500" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`;}).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of ${item.name.replace(/[<&"]/g,'')}"><path d="M0 60h360M0 120h360M0 180h360M60 0v240M120 0v240M180 0v240M240 0v240M300 0v240" stroke="#ffffff0d"/>`+
      `<path d="${path}" fill="none" stroke="#0007" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="#ff7a1a" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>${arrows}`+
      (loop ? '' : `<circle cx="${to[0]}" cy="${to[1]}" r="8" fill="#fff"/><path d="M${to[0]-5} ${to[1]-5}h5v5h-5zM${to[0]} ${to[1]}h5v5h-5z" fill="#111"/>`)+`<circle cx="${from[0]}" cy="${from[1]}" r="7.500" fill="#2ecc71" stroke="#fff" stroke-width="2.500"/></svg>`;
  }
  function hillPicture(rows){
    const W=360,H=84,total=rows.at(-1)[0] || 1,all=rows.map(row=>row[1]),low=Math.min(...all),high=Math.max(...all),span=Math.max(high-low,30),step=Math.max(1,Math.floor(rows.length/300));
    const line=rows.filter((_,i)=>i%step===0 || i===rows.length-1).map(([d,h])=>(d/total*W).toFixed(1)+' '+(H-6-(h-low)/span*(H-18)).toFixed(1)).join('L');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${H}L${line}L${W} ${H}Z" fill="#7ed95733"/><path d="M${line}" fill="none" stroke="#7ed957" stroke-width="2.500" vector-effect="non-scaling-stroke"/></svg>`;
  }

  // ---------- Crossing the line ----------
  let banner=null,timer=0;
  function hide(){clearTimeout(timer);banner?.remove();banner=null;}
  // Paper confetti for a few seconds, on its own small canvas.
  function confetti(canvas){
    const ctx=canvas.getContext('2d'),w=canvas.width=canvas.clientWidth,h=canvas.height=canvas.clientHeight,colors=['#ff7a1a','#ffd54f','#7ed957','#4fc3f7','#f06292','#ffffff'];
    const bits=Array.from({length:110},(_,i)=>({x:w*(i%2 ? .02 : .98),y:h*(.55+Math.random()*.2),vx:(i%2 ? 1 : -1)*(w*.25+Math.random()*w*.55),vy:-h*(.75+Math.random()*.75),a:Math.random()*6,s:5+Math.random()*7,c:colors[i%colors.length],spin:(Math.random()-.5)*14}));
    let last=performance.now(),from=last;
    const step=now=>{
      if(!canvas.isConnected || now-from>6500)return;
      const dt=Math.min(.05,(now-last)/1000);last=now;
      ctx.clearRect(0,0,w,h);
      for(const bit of bits){
        bit.vx*=1-.9*dt;bit.vy+=h*.95*dt;if(bit.vy>h*.3)bit.vy=h*.3;
        bit.x+=bit.vx*dt;bit.y+=bit.vy*dt;bit.a+=bit.spin*dt;
        ctx.save();ctx.translate(bit.x,bit.y);ctx.rotate(bit.a);ctx.fillStyle=bit.c;ctx.fillRect(-bit.s/2,-bit.s*.3*Math.abs(Math.cos(bit.a*1.7)),bit.s,bit.s*.6*Math.abs(Math.cos(bit.a*1.7))+1);ctx.restore();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const el=(tag,name,text)=>{const node=document.createElement(tag);if(name)node.className=name;if(text!==undefined)node.textContent=text;return node;};
  function celebrate(item,{fresh,counted,stats,stopped,best}){
    hide();
    const map=maps().find(entry=>entry.routes.some(route=>route.id===base(item.id))),count=map ? progress(map) : null;
    banner=el('section','rb-finish');banner.setAttribute('role','status');banner.dataset.stopped=String(Boolean(stopped));
    const paper=el('canvas','rb-confetti'),card=el('div','rb-card'),words=el('div','rb-words'),medalBox=medal(item,{on:counted});
    medalBox.classList.add('rb-big');
    words.append(el('p','rb-kicker',fresh ? 'New badge!' : 'Route complete!'),el('h2','',item.name));
    const list=el('dl');
    for(const [name,value] of stats){const box=el('div');box.append(el('dt','',name),el('dd','',value));list.append(box);}
    words.append(list);
    const times=info(item.id)?.count ?? 0;
    words.append(el('p','rb-note',!counted ? 'Ride it on your trainer to earn this badge.' : fresh ? (count ? map.name+': '+count.badges+' of '+count.ofBadges+' badges'+(count.badges===count.ofBadges ? '. You’ve got them all!' : !item.reverse && canReverse(item) && !has(item.id+suffix) ? '. Ride it in reverse for another!' : '') : '') :
      (best ? 'Your fastest yet! ' : '')+'That’s '+times+' times now.'));
    card.append(medalBox,words);
    if(stopped){const go=el('button','rb-go','Continue');go.type='button';go.addEventListener('click',hide);words.append(go);}
    banner.append(paper,card);
    (document.querySelector('.view') ?? document.body).append(banner);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)confetti(paper);
    timer=setTimeout(hide,stopped ? 20000 : 10000);
  }
  /* name or id: the route; seconds; trainer: your own legs; stats: [[label,value]] to show; stopped: the ride is over
     (false when you're rolling on into the next lap); quiet: only show it when the badge is new (a race has its own finish).
     Returns the route, or null when this road isn't one of the routes. */
  function finish({id,name,seconds,trainer,stats=[],stopped=false,quiet=false}){
    const item=id ? find(id) : named(name);
    if(!item)return null;
    const before=earned[item.id],fresh=trainer && !before,best=trainer && Boolean(before?.best && seconds<before.best);
    if(trainer){
      earned[item.id]={first:before?.first ?? Date.now(),count:(before?.count ?? 0)+1,best:Math.min(seconds,before?.best ?? Infinity)};
      store();
      window.dispatchEvent(new Event('ridge-badges'));
    }
    if(!quiet || fresh)celebrate(item,{fresh,counted:Boolean(trainer),stats,stopped,best});
    return item;
  }
  setTimeout(refresh,1500);
  return {maps,find,named,base,canReverse,backwards,info,has,progress,medal,course,heightsFor,mapPicture,hillPicture,finish,hide,refresh};
})();
window.ridgeBadges=ridgeBadges;
