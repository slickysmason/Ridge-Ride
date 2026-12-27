'use strict';

/* Highlights for any ride in your history (played by replay.js).
   Rides saved from now on keep their film: the clips, with everyone who was there. Older rides and
   imported ones have no film, so one is made from what was recorded every second: where you were,
   your speed and your power. You ride those alone, because nobody else was written down.
   Clips are prepared one at a time while the one before it plays. */
const ridgeFilms=(()=>{
  const M=111195.08, RAD=Math.PI/180, STEP=.25, MOST=7;
  const finite=Number.isFinite, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const r2=v=>finite(v) ? Math.round(v*100)/100 : null, r3=v=>finite(v) ? Math.round(v*1000)/1000 : 0;

  // ---------- Saving a film with the ride ----------
  const poseKeys=['x','y','z','yaw','grade','width','distance','station','elevation'];
  const packPose=p=>[r2(p.x),r2(p.y),r2(p.z),r3(p.yaw),r3(p.grade),r2(p.width),r2(p.distance),r2(p.station),r2(p.elevation)];
  function openPose(row){
    const p={};
    poseKeys.forEach((name,i)=>{p[name]=row[i];});
    if(p.station===null)delete p.station;
    return p;
  }
  const plain=item=>{
    const copy={};
    for(const [name,value] of Object.entries(item)){
      if(typeof value==='number' ? finite(value) : typeof value==='string' ? value.length<120 : typeof value==='boolean')copy[name]=typeof value==='number' ? r3(value) : value;
    }
    return copy;
  };
  /* where: {map, origin, sky}. Every other moment is kept (4 a second); playback fills in between. */
  function pack(clips,where){
    if(!where?.map || !clips.length)return null;
    const riders=[],index=new Map();
    const number=bot=>{
      if(!index.has(bot)){index.set(bot,riders.length);riders.push(plain(bot));}
      return index.get(bot);
    };
    return {version:1,...where,clips:clips.map(clip=>({kind:clip.kind,title:clip.title,detail:clip.detail,score:clip.score,at:r2(clip.at),from:r2(clip.from),to:r2(clip.to),slow:Boolean(clip.slow),
      road:clip.road?.map(packPose) ?? null,
      samples:clip.samples.filter((_,i)=>i%2===0 || i===clip.samples.length-1).map(s=>({t:r2(s.t),p:packPose(s.p),v:[r2(s.lane),r2(s.phase),r2(s.speed),Math.round(s.watts)],
        b:s.bots.map(b=>[number(b.bot),r2(b.d),r2(b.lane),r2(b.phase),r2(b.speed),b.peel ? 1 : 0,b.pose ? packPose(b.pose) : 0,...(b.talk ? [b.talk] : [])]),
        ...(s.car ? {car:plain(s.car)} : {}),...(s.sleigh ? {sleigh:plain(s.sleigh)} : {}),...(s.rocket ? {rocket:plain(s.rocket)} : {}),...(s.tale ? {tale:plain(s.tale)} : {})}))})),riders};
  }

  // ---------- The roads ----------
  let florida=null;
  function floridaGraph(){
    florida??=earthUI.florida().catch(error=>{florida=null;throw error;});
    return florida;
  }
  async function loadAround(graph,points){
    const {size}=graph.index,tiles=new Set();
    for(const [x,z] of points)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)tiles.add((Math.floor(x/size)+i)+'_'+(Math.floor(z/size)+j));
    await graph.loadTiles([...tiles],{roadsOnly:false});
    await Promise.race([Promise.all(points.map(([x,z])=>graph.elevation.preparePoint(x,z))),new Promise(done=>setTimeout(done,9000))]);
  }
  const heading=(a,b)=>(Math.atan2(b[0]-a[0],-(b[1]-a[1]))/RAD+360)%360;
  function rideOn(graph,point,towards){
    const start=graph.nearest(point,heading(point,towards),60) ?? graph.nearest(point,null,400) ?? graph.nearest(point);
    return start ? new earthGraph.Ride(graph,start) : null;
  }
  // The same road surface the riders stand on in a live ride (earth-graph.js pose()).
  function level(graph,x,z){
    const height=(graph.elevation?.rideRoad ?? graph.elevation?.road)?.(x,z) ?? null;
    const bridge=graph.nearest([x,z],null,12)?.edge.road.bridge;
    return bridge ? Math.max(1.4,height ?? 1.4) : height ?? 0;
  }
  const projector=origin=>(lat,lon)=>[(lon-origin[1])*M*Math.cos(origin[0]*RAD),(origin[0]-lat)*M];

  // A road made from the ride's own track, for anywhere outside the Central Florida map.
  function trackWorld(ride,samples){
    const rows=[];
    let last=null;
    for(const s of samples){
      if(!finite(s.lat) || !finite(s.lon))continue;
      if(last && Math.hypot((s.lat-last.lat)*M,(s.lon-last.lon)*M*Math.cos(s.lat*RAD))<11)continue;
      last=s;rows.push([s.lat,s.lon,finite(s.elevation) ? s.elevation : rows.at(-1)?.[2] ?? 0]);
    }
    if(rows.length<4)return null;
    const smooth=rows.map((row,i)=>{
      const near=rows.slice(Math.max(0,i-4),i+5);
      return [row[0],row[1],near.reduce((sum,item)=>sum+item[2],0)/near.length];
    });
    return uploadedRoutes.world({id:'film-'+ride.id,name:ride.title || 'Your ride',coordinates:smooth,ascent:0,streets:[]}).graph;
  }

  // ---------- Rides that kept their film ----------
  function saved(ride,detail){
    const film=detail.film,riders=film.riders;
    let track=null;
    return film.clips.map(item=>{
      const clip={...item,samples:null,road:null};
      clip.prepare=async()=>{
        const samples=item.samples.map(s=>({t:s.t,p:openPose(s.p),lane:s.v[0],phase:s.v[1],speed:s.v[2],watts:s.v[3],
          bots:s.b.map(b=>({bot:riders[b[0]],d:b[1],lane:b[2],phase:b[3],speed:b[4],peel:Boolean(b[5]),pose:b[6] ? openPose(b[6]) : null,talk:b[7] ?? null})),
          car:s.car ?? null,sleigh:s.sleigh ?? null,rocket:s.rocket ?? null,tale:s.tale ?? null}));
        if(!item.road){
          clip.route=film.map==='seminole' ? SeminoleRoute : film.map==='seminole-reverse' ? ReverseSeminoleRoute : Route;
          clip.samples=samples;return true;
        }
        const road=item.road.map(openPose),poses=[...samples.flatMap(s=>[s.p,...s.bots.map(b=>b.pose).filter(Boolean)]),...road];
        let graph;
        if(film.map==='granite')graph=graniteWorld.get().graph;
        else if(film.map==='uploaded'){
          graph=track??=trackWorld(ride,detail.samples ?? []);
          if(!graph)return false;
          // The rebuilt road starts from a slightly different spot: move everyone onto it.
          const [dx,dz]=projector(graph.data.origin)(film.origin[0],film.origin[1]);
          for(const p of poses){p.x+=dx;p.z+=dz;}
        }else{
          graph=await floridaGraph();
          await loadAround(graph,[[road[0].x,road[0].z],[road.at(-1).x,road.at(-1).z]]);
        }
        if(film.map!=='granite')for(const p of poses)p.y=level(graph,p.x,p.z);
        const from=samples[0].p,to=samples.at(-1).p;
        clip.earth=rideOn(graph,[from.x,from.z],[to.x,to.z]);
        clip.road=road;clip.samples=samples;
        return Boolean(clip.earth);
      };
      return clip;
    });
  }

  // ---------- Older rides: find the moments worth showing ----------
  // One row a second. A second with no recording near it (a pause, a dropout) is a hole.
  function seconds(ride,samples){
    const rows=samples.filter(s=>finite(s.t)).sort((a,b)=>a.t-b.t),length=Math.floor(Math.min(rows.at(-1)?.t ?? 0,ride.seconds || Infinity))+1;
    const grid=new Array(length).fill(null);
    let i=0;
    for(let t=0;t<length;t++){
      while(i<rows.length-2 && rows[i+1].t<=t)i++;
      const a=rows[i],b=rows[Math.min(i+1,rows.length-1)];
      if(t<a.t-1.5 || b.t-a.t>8 || t>b.t+1.5)continue;
      const u=b.t>a.t ? clamp((t-a.t)/(b.t-a.t),0,1) : 0;
      const mix=key=>finite(a[key]) && finite(b[key]) ? a[key]+(b[key]-a[key])*u : finite(a[key]) ? a[key] : finite(b[key]) ? b[key] : null;
      const near=u<.5 ? a : b;
      grid[t]={lat:mix('lat'),lon:mix('lon'),distance:mix('distance'),speed:mix('speed'),elevation:mix('elevation'),
        power:finite(near.power) ? near.power : null,cadence:finite(near.cadence) ? near.cadence : null,heart:finite(near.heart) ? near.heart : null};
    }
    for(let t=1;t<length;t++){
      const a=grid[t-1],b=grid[t];
      if(!a || !b || finite(b.speed))continue;
      b.speed=finite(a.distance) && finite(b.distance) ? Math.max(0,b.distance-a.distance) : finite(a.lat) && finite(b.lat) ?
        Math.hypot((b.lat-a.lat)*M,(b.lon-a.lon)*M*Math.cos(a.lat*RAD)) : null;
    }
    return grid;
  }
  function moments(grid,gps,unit){
    const list=[],length=grid.length;
    const mean=(key,from,to)=>{let sum=0,n=0;for(let t=from;t<to;t++)if(finite(grid[t]?.[key])){sum+=grid[t][key];n++;}return n>=(to-from)*.8 ? sum/n : null;};
    // Usable: recorded all the way through, moving, and we know where.
    const window=(at,before=7,after=4)=>{
      const from=Math.round(at-before),to=Math.round(at+after);
      if(from<0 || to>=length || to-from<6)return null;
      for(let t=from;t<=to;t++)if(!grid[t] || gps && !finite(grid[t].lat) || !finite(grid[t].speed))return null;
      return mean('speed',from,to)>1.6 ? {from,to} : null;
    };
    const add=(kind,title,detail,at,score,before,after,slow=false)=>{
      const span=window(at,before,after);
      if(!span || list.some(other=>Math.abs(other.at-at)<16))return false;
      list.push({kind,title,detail,score,at,...span,slow});return true;
    };
    const best=(key,width)=>{
      const found=[];
      for(let t=width;t<length;t++){const value=mean(key,t-width,t);if(value!==null)found.push([value,t]);}
      return found.sort((a,b)=>b[0]-a[0]);
    };
    // A runner-up only counts if it's as good as the best: a slower moment isn't your top speed.
    const place=(ranked,tries,make,close=.97)=>{
      const used=[];
      for(const [value,t] of ranked){
        if(value<ranked[0][0]*close)return null;
        if(used.some(old=>Math.abs(old-t)<20))continue;
        used.push(t);
        if(make(value,t))return t;
        if(used.length>=tries)return null;
      }
      return null;
    };
    const watts=best('power',12).filter(([value])=>value>40);
    const first=place(watts,4,(value,t)=>add('effort','Biggest effort of the ride',Math.round(value)+' watts for 12 seconds',t-1,9,9,3));
    const speeds=best('speed',3).filter(([value])=>value>4),fast=value=>(value*unit.speedFactor).toFixed(1)+' '+unit.speed;
    if(first!==null && speeds.length && Math.abs(speeds[0][1]-first)<16)list[0].detail+=' · top speed '+fast(speeds[0][0]);
    else place(speeds,4,(value,t)=>add('speed','Top speed',fast(value),t-1,8,6,4,true));
    if(length>900)place(best('power',300).filter(([value])=>value>60),2,(value,t)=>add('hard','The hardest five minutes','Finishing it off · '+Math.round(value)+' watts average',t-1,7,9,2));
    const climb=[];
    for(let t=120;t<length;t+=2){
      const a=grid[Math.max(0,t-300)]?.elevation,b=grid[t]?.elevation;
      if(finite(a) && finite(b) && b-a>9)climb.push([b-a,t]);
    }
    place(climb.sort((a,b)=>b[0]-a[0]),3,(value,t)=>add('climb','Top of the climb',Math.round(value*unit.heightFactor)+' '+unit.height+' up in five minutes',t,6,9,3));
    if(first!==null)place(watts.filter(([,t])=>Math.abs(t-first)>240),3,(value,t)=>add('again','And again',Math.round(value)+' watts for 12 seconds',t-1,5,9,3),.5);
    let heart=null;
    for(let t=60;t<length;t++)if(finite(grid[t]?.heart) && (!heart || grid[t].heart>heart[0]))heart=[grid[t].heart,t];
    if(heart?.[0]>100)add('heart','Heart rate peaks',Math.round(heart[0])+' beats a minute',heart[1],4,7,4);
    for(const t of [25,40,70,120])if(add('start','Rolling out','Here we go',t,3,6,5))break;
    for(const back of [6,20,60,120])if(add('finish','Rolling home','Nearly there',length-back,3,7,4))break;
    return list.sort((a,b)=>b.score-a.score).slice(0,MOST).sort((a,b)=>a.at-b.at);
  }

  // ---------- Older rides: put you back on the road ----------
  const bell=(x,width)=>Math.exp(-(x*x)/(2*width*width));
  // Samples for one clip, given where you were at any second: at(t) => pose fields.
  function act(clip,grid,poseAt){
    const samples=[];
    let phase=0;
    for(let t=clip.from;t<=clip.to+1e-6;t+=STEP){
      const i=Math.min(grid.length-2,Math.floor(t)),a=grid[i],b=grid[i+1] ?? a,u=t-i,p=poseAt(t);
      const speed=a.speed+((b.speed ?? a.speed)-a.speed)*u,cadence=a.cadence ?? (speed>1.5 ? 82 : 0);
      if(a.power===null || a.power>0)phase+=cadence/60*Math.PI*2*STEP;
      samples.push({t,p,lane:p.width<5 ? .5 : 1.2,phase,speed,watts:(a.power ?? 0)+((b.power ?? a.power ?? 0)-(a.power ?? 0))*u,bots:[],car:null,sleigh:null,rocket:null});
    }
    return samples;
  }
  function follow(clip,grid,graph,project,smoothing){
    // Raw track from a little before the clip to well up the road, with GPS wobble averaged out.
    let last=clip.to;
    while(last<clip.to+30 && finite(grid[last+1]?.lat))last++;
    let first=clip.from;
    while(first>clip.from-4 && finite(grid[first-1]?.lat))first--;
    const raw=[];
    for(let t=first;t<=last;t++)raw.push(project(grid[t].lat,grid[t].lon));
    const count=Math.round((last-first)/STEP)+1;
    const line=Array.from({length:count},(_,k)=>{
      const at=k*STEP,sum=[0,0];let weight=0;
      for(let i=Math.max(0,Math.floor(at-smoothing*3));i<=Math.min(raw.length-1,Math.ceil(at+smoothing*3));i++){
        const w=bell(i-at,smoothing);sum[0]+=raw[i][0]*w;sum[1]+=raw[i][1]*w;weight+=w;
      }
      return [sum[0]/weight,sum[1]/weight];
    });
    // Ease the track onto the middle of the road underneath it.
    let hits=0;
    const pulls=line.map((p,k)=>{
      const match=graph.nearest(p,heading(line[Math.max(0,k-2)],line[Math.min(count-1,k+2)]),22);
      if(!match)return null;
      hits++;
      return {x:match.point[0]-p[0],z:match.point[1]-p[1],width:match.edge.road.width ?? 7};
    });
    const path=line.map((p,k)=>{
      let x=0,z=0,width=0,weight=0;
      for(let i=Math.max(0,k-12);i<=Math.min(count-1,k+12);i++)if(pulls[i]){
        const w=bell((i-k)*STEP,1);x+=pulls[i].x*w;z+=pulls[i].z*w;width+=pulls[i].width*w;weight+=w;
      }
      return weight ? {x:p[0]+x/weight,z:p[1]+z/weight,width:width/weight} : {x:p[0],z:p[1],width:7};
    });
    let distance=1000,yaw=null;
    path.forEach((p,k)=>{
      if(k)distance+=Math.hypot(p.x-path[k-1].x,p.z-path[k-1].z);
      p.distance=p.station=distance;p.y=p.elevation=level(graph,p.x,p.z);
    });
    path.forEach((p,k)=>{
      const a=path[Math.max(0,k-3)],b=path[Math.min(count-1,k+3)],dx=b.x-a.x,dz=b.z-a.z,run=Math.hypot(dx,dz);
      if(run>.6 || yaw===null)yaw=Math.atan2(-dx,-dz);
      p.yaw=yaw;p.grade=run>2 ? clamp((b.y-a.y)/run,-.15,.15) : 0;
    });
    const at=t=>path[clamp(Math.round((t-first)/STEP),0,count-1)];
    clip.samples=act(clip,grid,t=>({...at(t)}));
    // The road needs points that move forward; standing still would fold it up.
    clip.road=path.filter((p,k)=>!k || p.distance>path[k-1].distance+.05);
    clip.earth=rideOn(graph,[path[0].x,path[0].z],[path.at(-1).x,path.at(-1).z]);
    return {ok:Boolean(clip.earth) && clip.road.length>4,onRoad:hits/count};
  }
  function rebuilt(ride,detail,unit){
    const samples=detail.samples ?? [],grid=seconds(ride,samples);
    const gps=grid.filter(row=>finite(row?.lat)).length>grid.length*.4;
    const clips=moments(grid,gps,unit);
    if(!gps){
      // No GPS: the classic Granite Pass road, away from its caves.
      const spots=[480,990,1180,1370,1950,2350];
      clips.forEach((clip,i)=>{
        clip.route=Route;clip.prepare=async()=>{
          const base=Route.distanceAtStation(spots[i%spots.length]),along=[0];
          for(let t=clip.from+1;t<=clip.to+1;t++)along.push(along.at(-1)+(grid[t]?.speed ?? grid[clip.to].speed));
          clip.samples=act(clip,grid,t=>{const u=t-clip.from,k=Math.min(along.length-2,Math.floor(u));return {width:6,...Route.at(base+along[k]+(along[k+1]-along[k])*(u-k))};});
          return true;
        };
      });
      return {clips,note:'This ride has no GPS, so it was filmed on Granite Pass.'};
    }
    // Ridge Ride's own tracks sit exactly on the road. A bike computer's wander a few metres.
    const smoothing=ride.source==='Trainer' ? .8 : 1.9;
    let track=null;
    for(const clip of clips)clip.prepare=async()=>{
      try{
        if(!track){
          const project=earthFlorida.coords,ends=[clip.from,clip.to].map(t=>project(grid[t].lat,grid[t].lon)),graph=await floridaGraph(),{size,keys}=graph.index;
          if(ends.every(([x,z])=>keys.has(Math.floor(x/size)+'_'+Math.floor(z/size)))){
            await loadAround(graph,ends);
            const made=follow(clip,grid,graph,project,smoothing);
            if(made.ok && made.onRoad>.6)return true;
          }
        }
      }catch(error){console.warn('Florida roads for the film',error);}
      track??=trackWorld(ride,samples);
      return track ? follow(clip,grid,track,projector(track.data.origin),smoothing).ok : false;
    };
    return {clips,note:clips.some(clip=>clip.kind) && ride.groupRide ? 'Filmed from your ride data. The group wasn’t recorded back then.' : 'Filmed from your ride data.'};
  }

  /* Everything needed to watch this ride: {clips, note, sky}. The first clip is ready to play. */
  async function open(ride,detail,unit){
    const film=detail?.film?.version===1 && detail.film.clips?.length ? detail.film : null;
    if(!film && !(detail?.samples?.length>20))return {clips:[],note:'This ride has no recorded data to film from.'};
    let made=film ? {clips:saved(ride,detail),note:'',sky:film.sky ?? null} : rebuilt(ride,detail,unit);
    const ready=async list=>{while(list.length && !await list[0].prepare().catch(error=>{console.warn('Film clip',error);return false;}))list.shift();return list;};
    if(!(await ready(made.clips)).length && film && detail.samples?.length>20){made=rebuilt(ride,detail,unit);await ready(made.clips);}
    return made.clips.length ? made : {clips:[],note:'There isn’t enough recorded data in this ride to film.'};
  }
  return {pack,open};
})();
