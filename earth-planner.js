'use strict';

const earthPlanner=(()=>{
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
  const key=edge=>[edge.road.way,edge.road.part ?? '',edge.from,edge.to].join(':');
  const mainCost=edge=>edge.road.kind==='main' ? 1.48 : edge.road.kind==='path' ? 1 : 1.09;
  class Queue{
    items=[];
    push(row){
      const a=this.items;
      let i=a.length;
      a.push(row);
      while(i>0){
        const parent=(i-1)>>1;
        if(a[parent].cost<=row.cost)break;
        a[i]=a[parent];i=parent;
      }
      a[i]=row;
    }
    pop(){
      const a=this.items,first=a[0],last=a.pop();
      if(a.length){
        let i=0;
        while(i*2+1<a.length){
          let child=i*2+1;
          if(a[child+1]?.cost<a[child].cost)child++;
          if(last.cost<=a[child].cost)break;
          a[i]=a[child];i=child;
        }
        a[i]=last;
      }
      return first;
    }
  }
  function path(row){
    const legs=[];
    while(row){legs.push(row.edge);row=row.previous;}
    return legs;
  }
  async function search(edge,distance,limit,neighbors,weight,signal){
    const queue=new Queue(),records=new Map();
    const seed={edge,distance,cost:distance,previous:null};
    records.set(edge,seed);queue.push(seed);
    let count=0;
    while(queue.items.length && count<58000){
      const current=queue.pop();
      if(records.get(current.edge)!==current)continue;
      if(++count%2048===0){await pause();signal?.throwIfAborted();}
      for(const next of neighbors(current.edge)){
        const distance=current.distance+next.length,cost=current.cost+next.length*weight(next);
        if(distance>limit || records.get(next)?.cost<=cost)continue;
        const row={edge:next,distance,cost,previous:current};
        records.set(next,row);queue.push(row);
      }
    }
    return records;
  }
  async function toward(start,goal,next,used,blocked,signal){
    const queue=new Queue(),records=new Map(),destination=goal.points.at(-1);
    queue.push({edge:start,cost:0,weight:0,previous:null});
    records.set(start,0);
    let visited=0;
    while(queue.items.length && visited<23000){
      const current=queue.pop();
      if(records.get(current.edge)!==current.weight)continue;
      if(current.edge===goal)return path(current).reverse().slice(1);
      if(++visited%2048===0){await pause();signal?.throwIfAborted();}
      for(const edge of next(current.edge)){
        if(edge===current.edge.reverse || edge!==goal && blocked.has(edge))continue;
        const weight=current.weight+edge.length*(mainCost(edge)+(used.has(edge) ? 2 : 0));
        if(records.get(edge)<=weight)continue;
        records.set(edge,weight);
        const [x,z]=edge.points.at(-1);
        const cost=weight+Math.hypot(x-destination[0],z-destination[1]);
        queue.push({edge,weight,cost,previous:current});
      }
    }
    return null;
  }
  async function waypointLoop(graph,match,point,target,next,signal,accept){
    const {edge}=match,blocked=new Set([edge,edge.reverse]),used=new Set();
    for(const radius of [.225,.18,.255]){
      for(let i=0;i<8;i++){
        signal?.throwIfAborted();
        const angle=i*Math.PI/4,from=angle-.68,to=angle+.68;
        const at=angle=>[point[0]+target*radius*Math.cos(angle),point[1]+target*radius*Math.sin(angle)];
        const a=at(from),b=at(to),heading=(a,b)=>Math.atan2(b[0]-a[0],a[1]-b[1])*180/Math.PI;
        const first=graph.nearest(a,heading(a,b),1400)?.edge,second=graph.nearest(b,heading(b,point),1400)?.edge;
        if(!first || !second || first===second || blocked.has(first) || blocked.has(second))continue;
        used.clear();
        const outward=await toward(edge,first,next,used,blocked,signal);
        if(!outward)continue;
        for(const leg of outward){used.add(leg);used.add(leg.reverse);}
        const middle=await toward(first,second,next,used,blocked,signal);
        if(!middle)continue;
        for(const leg of middle){used.add(leg);used.add(leg.reverse);}
        const back=await toward(second,edge,next,used,blocked,signal);
        if(!back)continue;
        if(accept([edge,...outward,...middle,...back]))return true;
      }
    }
    return false;
  }
  function regionTiles(graph,point,radius){
    const {size,keys}=graph.index;
    return Array.from(keys,key=>{
      const [x,z]=key.split('_').map(value=>(Number(value)+.5)*size);
      return {key,gap:Math.hypot(x-point[0],z-point[1])};
    }).filter(item=>item.gap<=radius+size*.71).sort((a,b)=>a.gap-b.gap).slice(0,100).map(item=>item.key);
  }
  function tileKeys(graph,edges){
    if(!graph.index)return [];
    const size=graph.index.size,keys=new Set();
    for(const edge of edges){
      if(edge.road.sourceTile){keys.add(edge.road.sourceTile);continue;}
      for(const [x,z] of edge.points){
        const key=Math.floor(x/size)+'_'+Math.floor(z/size);
        if(graph.index.keys.has(key))keys.add(key);
      }
    }
    return [...keys];
  }
  function describe(graph,match,kind,edges,distance,turnLeg=null,turnAt=null,finishOffset=null){
    const preview=[];
    const end=finishOffset ?? (kind==='loop' ? match.at : match.edge.length-match.at);
    for(const [i,edge] of edges.entries()){
      const from=i===0 ? match.at : turnLeg!==null && i===turnLeg+1 ? edge.length-turnAt : 0;
      const to=i===edges.length-1 ? end : i===turnLeg ? turnAt : edge.length;
      preview.push(edge.at(from));
      for(let n=1;n<edge.points.length-1;n++){
        if(edge.lengthAt[n]>from && edge.lengthAt[n]<to)preview.push(edge.points[n]);
      }
      preview.push(edge.at(to));
    }
    const stride=Math.max(1,Math.ceil(preview.length/1400));
    const points=preview.filter((_,i)=>i%stride===0 || i===preview.length-1).map(point=>point.map(Math.round));
    return {scope:graph.index ? 'florida' : 'debary',kind,distance,start:match.point,offset:match.at,end,startRoad:match.edge.road.name,
      turnLeg,turnAt,edges:edges.map(key),tiles:tileKeys(graph,edges),points};
  }
  function drawingTiles(graph,points){
    const {size,keys}=graph.index;
    return [...keys].filter(key=>{
      const [x,z]=key.split('_').map(n=>(Number(n)+.5)*size);
      return points.slice(1).some(([bx,bz],i)=>{
        const [ax,az]=points[i],dx=bx-ax,dz=bz-az;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1)));
        return Math.hypot(x-ax-dx*t,z-az-dz*t)<=size*1.75;
      });
    });
  }
  function directions(match){
    const other=match.edge.reverse;
    return other ? [match,{...match,edge:other,at:other.length-match.at}] : [match];
  }
  async function connect(starts,target,next,signal,prefer=null){
    const costOf=prefer?.cost ?? mainCost,switchCost=prefer?.switchCost ?? 0;
    // Featured routes: changing to a differently named road costs extra, so a route on a main road
    // keeps going straight instead of ducking onto a side street for a few metres and back.
    const name=edge=>edge.road.name || edge.road.ref || '';
    const queue=new Queue(),records=new Map(),goals=new Map(directions(target).map(match=>[match.edge,match]));
    const estimate=point=>Math.hypot(point[0]-target.point[0],point[1]-target.point[1]);
    const keep=(edge,at,weight,previous,start)=>{
      const row={edge,at,weight,previous,start,cost:weight+estimate(edge.at(at))};
      // Offset is significant when a leg begins halfway along an edge.
      const regular=at===0;
      if(regular && records.get(edge)?.weight<=weight)return;
      if(regular)records.set(edge,row);
      queue.push(row);
    };
    for(const match of starts)keep(match.edge,match.at,0,null,match);
    let best=null,visited=0;
    while(queue.items.length && visited<58000){
      const row=queue.pop();
      if(row.at===0 && records.get(row.edge)!==row)continue;
      if(best && row.cost>=best.weight)break;
      if(++visited%2048===0){await pause();signal?.throwIfAborted();}
      const goal=goals.get(row.edge);
      if(goal && goal.at>=row.at){
        const weight=row.weight+(goal.at-row.at)*costOf(row.edge);
        if(!best || weight<best.weight)best={goal,row,weight};
      }
      const weight=row.weight+(row.edge.length-row.at)*costOf(row.edge);
      for(const edge of next(row.edge))keep(edge,0,weight+(switchCost && name(edge)!==name(row.edge) ? switchCost : 0),row,row.start);
    }
    return best ? {start:best.row.start,end:best.goal,edges:path(best.row).reverse()} : null;
  }
  async function draw(graph,points,signal,prefer=null){
    if(points.length<2)throw new Error('Add at least two points to draw a route.');
    const matches=points.map((point,i)=>{
      const match=graph.nearest(point,null,300);
      if(!match || match.gap>300)throw new Error('Point '+(i+1)+' is too far from a cycling road. Undo it and tap closer to a road.');
      return match;
    });
    const choices=new Map(),edges=[];
    const next=edge=>{
      if(!choices.has(edge))choices.set(edge,graph.options(edge).map(item=>item.edge));
      return choices.get(edge);
    };
    let first=null,end=null;
    for(let i=1;i<matches.length;i++){
      signal?.throwIfAborted();
      const leg=await connect(end ? [end] : directions(matches[0]),matches[i],next,signal,prefer);
      if(!leg)throw new Error('Points '+i+' and '+(i+1)+' could not be connected by mapped roads. Try placing a point along the road you want.');
      first??=leg.start;
      edges.push(...(end ? leg.edges.slice(1) : leg.edges));
      end=leg.end;
    }
    const distance=edges.reduce((sum,edge)=>sum+edge.length,0)-first.at-(edges.at(-1).length-end.at);
    if(distance<25)throw new Error('Choose points farther apart to draw a rideable route.');
    const kind=Math.hypot(first.point[0]-end.point[0],first.point[1]-end.point[1])<5 ? 'loop' : 'course';
    return {...describe(graph,first,kind,edges,distance,null,null,end.at),drawn:true};
  }
  async function generate(graph,point,heading,target,kind,signal){
    const start=graph.nearest(point,heading,1500);
    if(!start)throw new Error('Choose a starting point near a mapped road.');
    const choices=new Map(),incoming=new Map();
    for(const edge of graph.edges){
      if(!incoming.has(edge.to))incoming.set(edge.to,[]);
      incoming.get(edge.to).push(edge);
    }
    function next(edge){
      if(!choices.has(edge))choices.set(edge,graph.options(edge).map(item=>item.edge));
      return choices.get(edge);
    }
    let best=null;
    const keep=(score,route)=>{if(!best || score<best.score)best={score,route};};
    for(const edge of [start.edge,start.edge.reverse].filter(Boolean)){
      signal?.throwIfAborted();
      const at=edge===start.edge ? start.at : edge.length-start.at;
      const match={...start,edge,at};
      const limit=target*.78;
      if(kind==='outback'){
        if(!edge.reverse)continue;
        const reachable=await search(edge,edge.length-at,limit,current=>next(current).filter(candidate=>
          candidate.reverse && candidate!==current.reverse && next(candidate.reverse).includes(current.reverse)),mainCost,signal);
        for(const row of reachable.values()){
          const finish=row.edge,begin=row.previous ? row.previous.distance : -at;
          const min=Math.max(row.previous ? 1 : at+1,target*.37-begin);
          if(!finish.reverse || finish.road.bridge || !['local','path'].includes(finish.road.kind) || min>finish.length-1)continue;
          const turnAt=Math.min(finish.length-1,Math.max(min,target*.5-begin));
          const distance=(begin+turnAt)*2;
          if(Math.abs(distance-target)>target*.25)continue;
          const score=Math.abs(distance-target)+Math.max(0,row.cost-row.distance)*.16+(edge===start.edge ? 0 : target*.006);
          if(best && score>=best.score)continue;
          const outward=path(row).reverse();
          keep(score,describe(graph,match,kind,[...outward,...[...outward].reverse().map(leg=>leg.reverse)],distance,outward.length-1,turnAt));
        }
        continue;
      }
      function consider(roads,distance){
        let shared=0,busy=0;
        const used=new Set();
        for(const leg of roads.slice(1,-1)){
          if(used.has(leg))shared+=leg.length;
          used.add(leg);used.add(leg.reverse);
          if(leg.road.kind==='main')busy+=leg.length;
        }
        if(shared>distance*.10 || roads.length<4 || Math.abs(distance-target)>target*.25)return false;
        const score=Math.abs(distance-target)+shared*.6+busy*.055+(edge===start.edge ? 0 : target*.006);
        if(!best || score<best.score)keep(score,describe(graph,match,kind,roads,distance));
        return score<target*.027;
      }
      if(await waypointLoop(graph,match,point,target,next,signal,roads=>
        consider(roads,roads.slice(1).reduce((sum,leg)=>sum+leg.length,0))))return best.route;
      const reverse=await search(edge,at,limit,current=>(incoming.get(current.from) ?? []).filter(candidate=>
        candidate!==current.reverse && next(candidate).includes(current)),mainCost,signal);
      for(const angle of [null,0,Math.PI*.5,Math.PI,Math.PI*1.5]){
        const weight=angle===null ? mainCost : candidate=>{
          const [x,z]=candidate.at(candidate.length*.5);
          const dot=(x-point[0])*Math.cos(angle)+(z-point[1])*Math.sin(angle);
          return mainCost(candidate)+(dot>0 ? 0 : .65);
        };
        const forward=await search(edge,edge.length-at,limit,current=>next(current).filter(candidate=>
          candidate!==current.reverse && candidate!==edge && candidate!==edge.reverse),weight,signal);
        const candidates=[];
        for(const row of forward.values()){
          const back=reverse.get(row.edge);
          if(!back?.previous || !row.previous)continue;
          const distance=row.distance+back.distance-row.edge.length;
          const score=Math.abs(distance-target);
          if(score<target*.35 && (!best || score<best.score))candidates.push({row,back,distance,score});
        }
        candidates.sort((a,b)=>a.score-b.score);
        for(const {row,back,distance} of candidates.slice(0,600)){
          const out=path(row).reverse(),tail=path(back).slice(1);
          if(consider([...out,...tail],distance))return best.route;
        }
      }
    }
    return best?.route ?? null;
  }
  function restore(graph,route){
    const known=new Map(graph.edges.map(edge=>[key(edge),edge]));
    const edges=route.edges.map(id=>known.get(id));
    if(edges.some(edge=>!edge) || !edges.length)throw new Error('Some roads in this route are unavailable. Generate a new route from the same starting area.');
    for(let i=0;i<edges.length-1;i++){
      if(i===route.turnLeg ? edges[i].reverse!==edges[i+1] : !graph.options(edges[i]).some(item=>item.edge===edges[i+1])){
        throw new Error('A turn on this route is no longer available. Generate a new route from the same starting area.');
      }
    }
    return {start:{edge:edges[0],at:route.offset,point:edges[0].at(route.offset),gap:0},itinerary:{...route,edges}};
  }
  return {generate,restore,regionTiles,draw,drawingTiles};
})();
if(typeof module!=='undefined')module.exports=earthPlanner;
