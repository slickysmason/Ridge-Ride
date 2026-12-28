'use strict';

/* Any route, the other way round.
   Mountain courses and GPX files simply run backwards. On real roads that isn't enough: a divided highway is
   one-way on each side, so ridgeReverse.road() finds the lanes going the other way and the turns that join them. */
const ridgeReverse=(()=>{
  const suffix='~rev',word=' · Reverse';
  const rise=rows=>rows.slice(1).reduce((sum,row,i)=>sum+Math.max(0,row-rows[i]),0);

  function course(route){
    const edges=[...route.edges].reverse().map(edge=>edge.reverse);
    if(edges.some(edge=>!edge))throw new Error('Part of this course only goes one way.');
    const samples=route.samples ? [...route.samples].reverse().map(row=>({...row,distance:route.distance-row.distance,grade:-row.grade})) : route.samples;
    return {...route,id:route.id+suffix,name:route.name+word,edges,offset:edges[0].length-(route.end ?? edges[0].length),end:edges.at(-1).length-(route.offset ?? 0),
      samples,ascent:samples ? rise(samples.map(row=>row.height)) : route.ascent,...(route.points ? {points:[...route.points].reverse()} : {})};
  }
  function gpx(route){
    const last=route.coordinates.length-1,coordinates=[...route.coordinates].reverse(),runs=Array.isArray(route.streets) ? route.streets : null;
    // Street names are kept as [first point, name]; each run now starts where it used to end.
    const streets=runs?.map(([from,name],i)=>[last-(runs[i+1]?.[0] ?? last),name]).reverse();
    const heights=coordinates.map(row=>row[2]);
    return {...route,id:route.id+suffix,name:route.name+word,coordinates,...(streets ? {streets} : {}),ascent:heights.every(Number.isFinite) && Number.isFinite(route.ascent) ? Math.max(0,route.ascent+heights.at(-1)-heights[0]) : route.ascent};
  }

  /* Follow the line backwards: every 110 m, which lanes are close by and heading our way, and which chain of
     them is the shortest honest ride (a Viterbi match over the road graph, obeying its turns). */
  function road(graph,route){
    // Look close by first, then a block away (some towns split the two directions onto separate streets), and
    // keep whichever makes the better ride.
    const tries=[48,135].map(near=>{try{return match(graph,route,near);}catch{return null;}}).filter(Boolean);
    const cost=way=>way.distance+way.edges.reduce((sum,edge,i)=>sum+(edge.reverse && edge.reverse===way.edges[i+1] ? 500 : 0),0);
    if(!tries.length)throw new Error('This route can’t be ridden in reverse: its roads only go one way.');
    return tries.sort((a,b)=>cost(a)-cost(b))[0];
  }
  function match(graph,route,near){
    const step=110,cell=150,line=[];
    route.edges.forEach((edge,i)=>{
      const from=i ? 0 : route.offset ?? 0,to=i===route.edges.length-1 ? route.end ?? edge.length : edge.length;
      const skip=route.turnLeg!=null && i===route.turnLeg+1 ? edge.length-route.turnAt : 0,stop=i===route.turnLeg ? route.turnAt : to;
      for(let d=Math.max(from,skip);d<stop;d+=12)line.push(edge.at(d));
      line.push(edge.at(stop));
    });
    line.reverse();
    const along=[0];
    for(let i=1;i<line.length;i++)along.push(along[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
    const total=along.at(-1),spots=[];
    let k=0;
    const point=d=>{while(k<line.length-2 && along[k+1]<d)k++;const t=Math.min(1,(d-along[k])/Math.max(.01,along[k+1]-along[k]));return [line[k][0]+(line[k+1][0]-line[k][0])*t,line[k][1]+(line[k+1][1]-line[k][1])*t];};
    for(let d=0,n=Math.ceil(total/step),i=0;i<=n;i++){d=total*i/n;const back=Math.max(0,d-18);k=0;const a=point(back),p=point(d),b=point(Math.min(total,d+18));spots.push({d,p,way:Math.atan2(b[1]-a[1],b[0]-a[0])});}
    // The lanes around the route, in a grid.
    const grid=new Map(),key=(x,y)=>Math.floor(x/cell)+'_'+Math.floor(y/cell),wanted=new Set();
    for(const {p} of spots)for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)wanted.add(key(p[0]+i*cell,p[1]+j*cell));
    for(const edge of graph.edges)for(let d=0;;d+=22){
      const at=Math.min(d,edge.length),[x,y]=edge.at(at),id=key(x,y);
      if(wanted.has(id)){if(!grid.has(id))grid.set(id,[]);grid.get(id).push([edge,at,x,y]);}
      if(at>=edge.length)break;
    }
    const own=new Set(route.edges.map(edge=>edge.reverse).filter(Boolean));
    const turn=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
    const lanes=({p,way})=>{
      const best=new Map(),cx=Math.floor(p[0]/cell),cy=Math.floor(p[1]/cell);
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const [edge,at,x,y] of grid.get((cx+i)+'_'+(cy+j)) ?? []){
        const gap=Math.hypot(x-p[0],y-p[1]);
        if(gap>near+12 || best.has(edge) && best.get(edge).gap<=gap)continue;
        best.set(edge,{edge,at,gap});
      }
      const list=[];
      for(const lane of best.values()){
        // Settle on the closest point of the lane, then check it runs our way there.
        for(let d=Math.max(0,lane.at-22);d<=Math.min(lane.edge.length,lane.at+22);d+=4){const [x,y]=lane.edge.at(d),gap=Math.hypot(x-p[0],y-p[1]);if(gap<lane.gap){lane.gap=gap;lane.at=d;}}
        if(lane.gap>near)continue;
        const a=lane.edge.at(Math.max(0,lane.at-6)),b=lane.edge.at(Math.min(lane.edge.length,lane.at+6)),off=turn(Math.atan2(b[1]-a[1],b[0]-a[0]),way);
        if(off>1.15)continue;
        list.push({...lane,cost:(own.has(lane.edge) ? 0 : 1.2)+lane.gap/28+off*1.5});
      }
      return list.sort((a,b)=>a.cost-b.cost).slice(0,10);
    };
    // The shortest legal way from one lane to each of the next ones.
    function reach(from,targets,limit){
      const found=new Map(),done=new Set(),queue=[{edge:from.edge,far:from.edge.length-from.at,path:[]}];
      for(const target of targets)if(target.edge===from.edge && target.at>=from.at-6)found.set(target,{far:Math.max(0,target.at-from.at),path:[]});
      while(queue.length){
        let best=0;
        for(let i=1;i<queue.length;i++)if(queue[i].far<queue[best].far)best=i;
        const [row]=queue.splice(best,1);
        if(row.far>limit)break;
        if(done.has(row.edge) && row.path.length)continue;
        if(row.path.length)done.add(row.edge);
        for(const {edge,dir,angle} of graph.options(row.edge)){
          if(done.has(edge))continue;
          const start=row.far+(dir==='uturn' ? 420 : Math.abs(angle)>40 ? 45 : 0),path=[...row.path,edge];
          for(const target of targets)if(target.edge===edge){const far=start+target.at;if(far<=limit && far<(found.get(target)?.far ?? Infinity))found.set(target,{far,path});}
          queue.push({edge,far:start+edge.length,path});
        }
      }
      return found;
    }
    let rows=[],last=null;
    for(const spot of spots){
      const list=lanes(spot);
      if(!list.length)continue;
      if(!last){rows=list.map(lane=>({lane,score:lane.cost,path:[lane.edge],first:lane}));last=spot;continue;}
      const want=spot.d-last.d,next=new Map();
      for(const row of rows)for(const [lane,way] of reach(row.lane,list,want*2+520)){
        const score=row.score+lane.cost+Math.abs(way.far-want)/22;
        if(score<(next.get(lane)?.score ?? Infinity))next.set(lane,{lane,score,before:row,add:way.path,first:row.first});
      }
      if(!next.size)continue;                         // nothing joins up here: try again from the next spot
      rows=[...next.values()].sort((a,b)=>a.score-b.score);last=spot;
    }
    let row=rows[0];
    if(!row || total-last.d>step*3)throw new Error('This route can’t be ridden in reverse: its roads only go one way.');
    const chain=[],end=row.lane.at,offset=row.first.at;
    for(;row;row=row.before)chain.unshift(...(row.before ? row.add : [row.lane.edge]));
    const distance=chain.reduce((sum,edge)=>sum+edge.length,0)-offset-(chain.at(-1).length-end);
    if(distance<route.distance*.88 || distance>route.distance*1.15)throw new Error('This route can’t be ridden in reverse: its roads only go one way.');
    return {...route,id:route.id+suffix,name:route.name+word,edges:chain,offset,end,distance,turnLeg:null,turnAt:null,points:[...(route.points ?? [])].reverse()};
  }
  return {suffix,word,course,gpx,road};
})();
