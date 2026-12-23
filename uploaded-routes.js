'use strict';

const uploadedRoutes=(()=>{
  const metres=111195.08, radians=Math.PI/180, maxBytes=32*1024*1024;
  const wrapLongitude=lon=>((lon+540)%360)-180;
  const projected=([lat,lon],[a,b])=>[wrapLongitude(lon-b)*metres*Math.cos(a*radians),(a-lat)*metres];
  const gap=(a,b)=>Math.hypot(...projected(a,b));
  const number=value=>typeof value==='string' && value.trim()!=='' && Number.isFinite(Number(value)) ? Number(value) : null;
  const valid=([lat,lon])=>Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=89.9 && Math.abs(lon)<=180;
  const all=(element,name)=>Array.from(element.getElementsByTagNameNS('*',name));
  const value=(element,name)=>element ? all(element,name)[0]?.textContent : undefined;

  function parse(text){
    const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
    if(doc.getElementsByTagName('parsererror').length)throw new Error('This route file contains invalid XML.');
    if(root.localName==='gpx'){
      const sections=all(root,'trkseg'),routes=all(root,'rte');
      const tracks=(sections.length ? sections : routes).map(group=>all(group,sections.length ? 'trkpt' : 'rtept')
        .map(point=>[number(point.getAttribute('lat')),number(point.getAttribute('lon')),number(value(point,'ele'))]));
      return {name:value(sections.length ? all(root,'trk')[0] : routes[0] ?? root,'name'),tracks};
    }
    if(root.localName==='TrainingCenterDatabase'){
      const tracks=all(root,'Track').map(track=>all(track,'Trackpoint').map(point=>
        [number(value(point,'LatitudeDegrees')),number(value(point,'LongitudeDegrees')),number(value(point,'AltitudeMeters'))]));
      return {name:value(all(root,'Course')[0] ?? root,'Name'),tracks};
    }
    if(root.localName==='kml'){
      const tracks=all(root,'LineString').map(line=>(value(line,'coordinates') ?? '').trim().split(/\s+/)
        .map(tuple=>{const [lon,lat,height]=tuple.split(',').map(number);return [lat,lon,height];}));
      for(const track of all(root,'Track'))tracks.push(all(track,'coord').map(point=>{
        const [lon,lat,height]=point.textContent.trim().split(/\s+/).map(number);return [lat,lon,height];
      }));
      return {name:value(root,'name'),tracks};
    }
    throw new Error('Choose a GPX, TCX, FIT or KML file with GPS information.');
  }

  function continuous(tracks){
    const courses=[];
    let points=[],distance=0;
    for(const track of tracks){
      const validTrack=track.filter(valid);
      if(!validTrack.length)continue;
      if(points.length && gap(points.at(-1),validTrack[0])>500){
        courses.push({points,distance});points=[];distance=0;
      }
      for(const point of validTrack){
        const step=points.length ? gap(points.at(-1),point) : Infinity;
        if(step<1.5)continue;
        if(points.length)distance+=step;
        points.push(point);
      }
    }
    if(points.length)courses.push({points,distance});
    return {points:courses.sort((a,b)=>b.distance-a.distance)[0]?.points ?? [],disconnected:courses.length>1};
  }

  function distanceTable(points){
    const distances=[0];
    for(let i=1;i<points.length;i++)distances[i]=distances[i-1]+gap(points[i],points[i-1]);
    return distances;
  }
  async function addElevation(points,distances,progress){
    const heights=points.map(row=>Number.isFinite(row[2]) && row[2]>-500 && row[2]<9000 ? row[2] : null);
    const included=heights.filter(Number.isFinite).length;
    if(included===heights.length)return {heights,source:'File elevation'};
    const origin=points[0],longitudeScale=metres*Math.cos(origin[0]*radians);
    const terrain=earthElevation.create((x,z)=>({latitude:origin[0]-z/metres,longitude:wrapLongitude(origin[1]+x/longitudeScale)}));
    let anchor=-Infinity,found=0;
    for(let i=0;i<points.length;i++){
      if(heights[i]!==null)continue;
      if(distances[i]-anchor<275 && i!==points.length-1)continue;
      anchor=distances[i];
      if(i===0 || i===points.length-1 || i%3===0)progress('Finding terrain elevation · '+Math.round(i/points.length*100)+'%');
      const position=projected(points[i],origin);
      await terrain.preparePoint(...position);
      const sample=terrain.sample(...position);
      if(Number.isFinite(sample)){heights[i]=sample;found++;}
    }
    const known=heights.flatMap((height,i)=>Number.isFinite(height) ? [i] : []);
    if(known.length<2 || (!included && distances[known.at(-1)]-distances[known[0]]<distances.at(-1)*.75)){
      throw new Error('Elevation is incomplete. Retry with internet access or export the route with elevation included.');
    }
    let n=0;
    for(let i=0;i<heights.length;i++){
      while(n<known.length-1 && known[n]<i)n++;
      if(heights[i]!==null)continue;
      const after=known[n],before=known[Math.max(0,n-1)];
      const span=distances[after]-distances[before];
      const t=span ? Math.max(0,Math.min(1,(distances[i]-distances[before])/span)) : 0;
      heights[i]=heights[before]+(heights[after]-heights[before])*t;
    }
    return {heights,source:included ? (found ? 'File and terrain elevation' : 'File elevation with gaps interpolated') : 'Estimated terrain elevation'};
  }
  async function unpack(file){
    if(!/\.(gpx|tcx|fit|kml)\.gz$/i.test(file.name))return file;
    if(typeof DecompressionStream!=='function')throw new Error('Unzip this route first, then select the extracted GPS file.');
    const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks=[];
    let bytes=0;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        bytes+=value.byteLength;
        if(bytes>maxBytes)throw new Error('The extracted route is larger than 32 MB.');
        chunks.push(value);
      }
    }finally{await reader.cancel().catch(()=>{});}
    return new File(chunks,file.name.slice(0,-3));
  }
  async function read(inputFile,progress=()=>{}){
    if(inputFile.size>maxBytes)throw new Error('Choose a route file under 32 MB.');
    const file=await unpack(inputFile);
    const input=/\.fit$/i.test(file.name) ? await fitImport.route(file) : parse(await file.text());
    const chosen=continuous(input.tracks);
    let points=chosen.points;
    if(points.length<2)throw new Error('This file has no rideable GPS track. Export the route with its GPS points.');
    const stride=Math.ceil(points.length/14000);
    if(stride>1)points=points.filter((_,i)=>i%stride===0 || i===points.length-1);
    const distances=distanceTable(points),distance=distances.at(-1);
    if(distance<25)throw new Error('This GPS track is too short for a rideable route.');
    if(distance>600000)throw new Error('Choose a route shorter than 600 km or export it in sections.');
    const {heights,source}=await addElevation(points,distances,progress);
    const coordinates=points.map(([lat,lon],i)=>[Number(lat.toFixed(6)),Number(lon.toFixed(6)),Number(heights[i].toFixed(1))]);
    const ascent=heights.reduce((total,h,i)=>i ? total+Math.max(0,h-heights[i-1]) : total,0);
    const name=String(input.name?.trim() || file.name.replace(/\.[^.]+$/,'') || 'Uploaded ride').slice(0,80);
    const route={id:'uploaded-'+crypto.randomUUID(),name,uploaded:true,coordinates,distance,ascent,elevationSource:source,
      kind:gap(points[0],points.at(-1))<30 ? 'loop' : 'course',savedAt:Date.now(),area:'Uploaded',disconnected:chosen.disconnected};
    try{route.streets=await streets(route,progress);}
    catch{/* No connection: names are looked up the next time the route is opened. */}
    return route;
  }

  /* ---------------- Street names ----------------
     A GPS file only has points, so the names come from OpenStreetMap: one Overpass query for
     the named roads in narrow boxes along the track, then every track point is matched to the
     nearest road running the same way. The result is a short list of runs,
     [[firstPointIndex, name], ...], saved with the route so later rides work offline. */
  const overpassServers=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
  async function overpass(query){
    let lastError=null;
    for(const server of overpassServers){
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
      try{
        const response=await fetch(server,{method:'POST',signal:controller.signal,
          headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(query)});
        if(!response.ok)throw new Error('Street lookup failed ('+response.status+')');
        return await response.json();
      }catch(error){lastError=error;}
      finally{clearTimeout(timer);}
    }
    throw lastError ?? new Error('Street lookup failed');
  }
  function boxes(coordinates){
    // Boxes about 1.5 km long around the track, padded 40 m, so the query stays small.
    const result=[],pad=40;
    let start=0;
    while(start<coordinates.length-1){
      let end=start,length=0;
      while(end<coordinates.length-1 && length<1500){length+=gap(coordinates[end],coordinates[end+1]);end++;}
      let south=90,west=180,north=-90,east=-180;
      for(let i=start;i<=end;i++){
        const [lat,lon]=coordinates[i];
        south=Math.min(south,lat);north=Math.max(north,lat);west=Math.min(west,lon);east=Math.max(east,lon);
      }
      const dLat=pad/metres,dLon=pad/(metres*Math.cos(((south+north)/2)*radians));
      result.push([south-dLat,west-dLon,north+dLat,east+dLon].map(value=>value.toFixed(6)).join(','));
      start=end;
    }
    return result;
  }
  function streetName(tags){
    const name=tags?.name?.trim(),ref=tags?.ref?.trim();
    if(name)return name.slice(0,60);
    if(ref)return ref.split(';')[0].trim().slice(0,30);
    return '';
  }
  /* Bundled Central Florida street map (the same tiles Ridge Rider Earth rides on). It ships
     with the app, so it works offline and needs no outside service. Returns null when the
     route is mostly outside the covered area. */
  const floridaOrigin=[28.8722,-81.3240];
  async function gunzipJson(path){
    const response=await fetch(path);
    if(!response.ok)throw new Error('Map tile unavailable');
    const blob=await response.blob(),tag=new Uint8Array(await blob.slice(0,2).arrayBuffer());
    if(tag[0]!==31 || tag[1]!==139)return JSON.parse(await blob.text());
    return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  async function floridaWays(coordinates,progress){
    if(typeof DecompressionStream!=='function')return null;
    const index=await gunzipJson('central-florida/index.json').catch(()=>null);
    if(!index?.size || !Array.isArray(index.tiles))return null;
    const available=new Set(index.tiles),wanted=new Set();
    let inside=0;
    for(const row of coordinates){
      const [x,z]=projected(row,floridaOrigin),key=Math.floor(x/index.size)+'_'+Math.floor(z/index.size);
      if(available.has(key)){inside++;wanted.add(key);}
    }
    if(inside<coordinates.length*.5)return null;
    const ways=[],keys=[...wanted];
    for(let i=0;i<keys.length;i+=4){
      progress('Finding street names · '+Math.round(i/keys.length*100)+'%');
      const tiles=await Promise.all(keys.slice(i,i+4).map(key=>gunzipJson('central-florida/'+key+'.json.gz').catch(()=>null)));
      for(const tile of tiles)for(const road of tile?.[0] ?? []){
        const name=typeof road[2]==='string' ? road[2].trim() : '';
        if(!name || !Array.isArray(road[8]))continue;
        ways.push({name:name.slice(0,60),minor:road[3]==='path',points:road[8]});
      }
    }
    return {ways,origin:floridaOrigin};
  }
  async function overpassWays(coordinates,progress){
    const origin=coordinates[0],ways=[],list=boxes(coordinates);
    for(let i=0;i<list.length;i+=60){
      progress('Finding street names · '+Math.round(i/list.length*100)+'%');
      const batch=list.slice(i,i+60).map(box=>'way["highway"]["name"]('+box+');way["highway"]["ref"]('+box+');').join('');
      const data=await overpass('[out:json][timeout:60];('+batch+');out tags geom;');
      for(const element of data.elements ?? []){
        const name=streetName(element.tags);
        if(!name || !Array.isArray(element.geometry))continue;
        const kind=element.tags.highway;
        const minor=['footway','path','steps','pedestrian','corridor','service','track','bridleway'].includes(kind);
        ways.push({name,minor,points:element.geometry.map(({lat,lon})=>projected([lat,lon],origin))});
      }
    }
    return {ways,origin};
  }
  function matchStreets(coordinates,{ways,origin}){
    // Grid of road segments, 40 m cells.
    const cell=40,grid=new Map();
    for(const way of ways)for(let i=0;i<way.points.length-1;i++){
      const [ax,az]=way.points[i],[bx,bz]=way.points[i+1];
      for(let x=Math.floor(Math.min(ax,bx)/cell);x<=Math.floor(Math.max(ax,bx)/cell);x++)
        for(let z=Math.floor(Math.min(az,bz)/cell);z<=Math.floor(Math.max(az,bz)/cell);z++){
          const key=x+','+z;
          if(!grid.has(key))grid.set(key,[]);
          grid.get(key).push([way,ax,az,bx,bz]);
        }
    }
    const track=coordinates.map(row=>projected(row,origin));
    const names=track.map(([x,z],i)=>{
      const a=track[Math.max(0,i-2)],b=track[Math.min(track.length-1,i+2)];
      const hx=b[0]-a[0],hz=b[1]-a[1],hl=Math.hypot(hx,hz) || 1;
      let best=null,bestScore=Infinity;
      for(let gx=Math.floor(x/cell)-1;gx<=Math.floor(x/cell)+1;gx++)
        for(let gz=Math.floor(z/cell)-1;gz<=Math.floor(z/cell)+1;gz++)
          for(const [way,ax,az,bx,bz] of grid.get(gx+','+gz) ?? []){
            const dx=bx-ax,dz=bz-az,length=dx*dx+dz*dz || 1;
            const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/length));
            const distance=Math.hypot(x-ax-dx*t,z-az-dz*t);
            if(distance>22)continue;
            // Prefer roads running the same way as the ride; a crossing street scores badly.
            const alignment=Math.abs((hx*dx+hz*dz)/(hl*Math.sqrt(length)));
            const score=distance+(1-alignment)*30+(way.minor ? 6 : 0);
            if(score<bestScore){bestScore=score;best=way.name;}
          }
      return bestScore<34 ? best : null;
    });
    // Runs of the same name; short blips at junctions fold into their neighbours.
    const lengths=distanceTable(coordinates);
    let runs=[];
    for(let i=0;i<names.length;i++){
      const name=names[i] ?? '';
      if(!runs.length || runs.at(-1).name!==name)runs.push({start:i,name});
    }
    for(let pass=0;pass<3;pass++){
      runs=runs.filter((run,k)=>{
        const end=k+1<runs.length ? runs[k+1].start : names.length-1;
        const span=lengths[end]-lengths[run.start];
        if(k>0 && span<(run.name ? 45 : 120)){return false;}
        return true;
      }).filter((run,k,list)=>k===0 || list[k-1].name!==run.name);
    }
    if(runs.length)runs[0].start=0;
    return runs.map(run=>[run.start,run.name]);
  }
  async function streets(route,progress=()=>{}){
    const coordinates=route.coordinates;
    const named=runs=>runs.filter(([,name])=>name).length;
    let best=null;
    const local=await floridaWays(coordinates,progress).catch(()=>null);
    if(local){
      best=matchStreets(coordinates,local);
      // Good coverage from the bundled map: done, no internet needed.
      if(named(best) && best.every(([,name],k)=>name || k===0))return best;
    }
    try{
      const online=matchStreets(coordinates,await overpassWays(coordinates,progress));
      if(!best || named(online)>named(best))best=online;
    }catch(error){if(!best || !named(best))throw error;}
    if(!best || !named(best))throw new Error('No street names found');
    return best;
  }

  function world(route){
    const coordinates=route.coordinates,origin=coordinates[0].slice(0,2);
    const nodes=coordinates.map(row=>projected(row,origin)),roads=[],indices=new Map();
    // Street name for each point index, from the saved runs (falls back to the route name).
    const runs=Array.isArray(route.streets) ? route.streets : [],breaks=new Set(runs.map(([start])=>start));
    let run=0;
    const nameAt=index=>{
      while(run+1<runs.length && runs[run+1][0]<=index)run++;
      return runs[run]?.[1] || route.name;
    };
    for(let i=0;i<nodes.length-1;){
      const id=roads.length+1,path=[i],name=nameAt(i);
      indices.set(id,i);
      let length=0;
      do{
        length+=Math.hypot(nodes[i+1][0]-nodes[i][0],nodes[i+1][1]-nodes[i][1]);
        path.push(++i);
      }while(i<nodes.length-1 && length<220 && path.length<64 && !breaks.has(i));
      roads.push([id,name,'local',7,1,path,false]);
    }
    const graph=earthGraph.make({id:route.id,origin,nodes,roads});
    graph.uploaded=true;
    function along(edge,distance){
      const original=indices.get(edge.road.way),lengths=edge.lengthAt;
      const at=Math.min(edge.length,Math.max(0,distance));
      let i=0;
      while(i<lengths.length-2 && lengths[i+1]<at)i++;
      const a=coordinates[original+i][2],b=coordinates[original+i+1][2];
      const fraction=(at-lengths[i])/(lengths[i+1]-lengths[i] || 1);
      return a+(b-a)*fraction;
    }
    const groundAnchors=new Map(),fallback=coordinates[0][2],cell=320;
    function anchor(x,z){
      const key=x+','+z;
      if(groundAnchors.has(key))return groundAnchors.get(key);
      const match=graph.nearest([x*cell,z*cell],null,3600);
      const value=match ? along(match.edge,match.at) : fallback;
      if(groundAnchors.size>5000)groundAnchors.delete(groundAnchors.keys().next().value);
      groundAnchors.set(key,value);
      return value;
    }
    function road(x,z){
      const match=graph.nearest([x,z],null,24);
      if(match?.gap<12)return along(match.edge,match.at);
      const a=Math.floor(x/cell),b=Math.floor(z/cell),u=x/cell-a,v=z/cell-b;
      const lo=anchor(a,b)*(1-u)+anchor(a+1,b)*u,hi=anchor(a,b+1)*(1-u)+anchor(a+1,b+1)*u;
      const height=lo+(hi-lo)*v;
      const relief=Math.sin(x/260)*Math.cos(z/310)*12+Math.sin((x+z)/110)*3;
      if(!match)return height+relief;
      const t=Math.max(0,Math.min(1,(match.gap-12)/22));
      return along(match.edge,match.at)*(1-t)+(height+relief)*t;
    }
    graph.elevation={hasProfile:()=>true,along,road,sample:road,version:0};
    const getCoordinates=graph.coordinates;
    graph.coordinates=(x,z)=>{
      const {latitude,longitude}=getCoordinates(x,z);
      return {latitude,longitude:wrapLongitude(longitude)};
    };
    const edges=graph.edges,first=edges[0];
    if(!first)throw new Error('This GPS track could not be converted into a ride.');
    const stations=[0];
    for(const edge of edges)stations.push(stations.at(-1)+edge.length);
    const length=stations.at(-1);
    graph.profile={length,at(distance){
      let lo=0,hi=edges.length;
      while(lo+1<hi){
        const mid=(lo+hi)>>1;
        if(stations[mid]<=distance)lo=mid;else hi=mid;
      }
      const edge=edges[lo],offset=distance-stations[lo];
      const span=Math.min(edge.length,offset+12)-Math.max(0,offset-12);
      const grade=span>0 ? (along(edge,offset+12)-along(edge,offset-12))/span : 0;
      return {distance,y:along(edge,offset),grade};
    }};
    return {graph,start:{edge:first,at:0,point:first.at(0),gap:0},
      itinerary:{id:route.id,name:route.name,edges,offset:0,end:edges.at(-1).length,distance:length,ascent:route.ascent,points:nodes}};
  }
  return {read,world,streets};
})();
