'use strict';

/* The Seminole loop's wildlife (florida-wildlife.js) on every real Florida road in Ridge Rider Earth.
   Those roads load as you ride, so the road ahead is followed 15 m at a time and lakes are found in
   the map: cranes on the lawns, deer at the edge of the trees, and an alligator, a heron and ibis
   where the water comes close. */
function createRoadWildlife(T,ground){
  const STEP=15, AHEAD=560;
  let life=null, ride=null, path=[], from=0, tested=0;
  const cellOf=(graph,x,z)=>[Math.floor(x/graph.cells),Math.floor(z/graph.cells)];
  function around(graph,x,z){return graph.tile(...cellOf(graph,x,z)) ?? {roads:[],buildings:[],water:[]};}
  const near=(bounds,x,z,pad)=>x>bounds[0]-pad && x<bounds[2]+pad && z>bounds[1]-pad && z<bounds[3]+pad;
  const wet=(graph,x,z)=>around(graph,x,z).water.some(item=>item.polygon && near(item.bounds,x,z,0) && earthGraph.inside(x,z,item));
  function blocked(graph,x,z){
    const tile=around(graph,x,z);
    if(tile.buildings.some(item=>near(item.bounds,x,z,9)) || wet(graph,x,z))return true;
    return tile.roads.some(item=>{
      const [a,b]=item.a,[c,d]=item.b,t=Math.max(0,Math.min(1,((x-a)*(c-a)+(z-b)*(d-b))/item.length**2));
      return Math.hypot(x-(a+(c-a)*t),z-(b+(d-b)*t))<item.road.width/2+3.5;
    });
  }
  const at=d=>{
    if(!path.length)return {x:0,y:0,z:0,yaw:0};
    const u=Math.max(0,Math.min(path.length-1,(d-from)/STEP)),i=Math.floor(u),a=path[i],b=path[Math.min(path.length-1,i+1)],t=u-i;
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,yaw:a.yaw};
  };
  function clear(){life?.dispose();life=null;path=[];}
  // Real roads in Central Florida only: not Granite Pass, not a pro stage in the Alps.
  function belongs(graph){
    if(graph.granite || !graph.data?.origin)return false;
    const [lat,lon]=graph.data.origin;
    return lat>27 && lat<30.5 && lon>-83 && lon<-79.8;
  }
  function follow(route,point){
    const graph=ride.graph;
    // You turned somewhere else: forget the road that was ahead.
    if(path.length){
      const here=at(point.distance);
      if(Math.hypot(here.x-point.x,here.z-point.z)>14)path.length=Math.max(1,Math.floor((point.distance-from)/STEP));
      const last=path.at(-1);
      if((path.length-1)*STEP+from<point.distance && Math.hypot(last.x-point.x,last.z-point.z)>40){path=[{...point}];from=point.distance;tested=from;}
    }else{path=[{x:point.x,y:point.y,z:point.z,yaw:point.yaw}];from=point.distance;tested=from;}
    // A few steps a frame is plenty.
    for(let n=0;n<4;n++){
      const next=from+path.length*STEP;
      if(next>point.distance+AHEAD)break;
      const pose=route.at(next);
      path.push({x:pose.x,y:pose.y,z:pose.z,yaw:pose.yaw});
    }
    const end=from+(path.length-1)*STEP;
    while(tested+60<end-30){
      tested+=60;
      const pose=at(tested);
      for(const side of [-1,1]){
        let shore=0;
        for(let lateral=9;lateral<=44 && !shore;lateral+=3.5)
          if(wet(graph,pose.x+Math.cos(pose.yaw)*lateral*side,pose.z-Math.sin(pose.yaw)*lateral*side))shore=lateral;
        // Water right at the edge on both sides is a bridge, not a bank.
        if(shore>9 && life.addLake(tested,side,shore-2.4))break;
      }
    }
  }
  return {update(scene,earth,route,point,time){
    if(!belongs(earth.graph)){if(life)clear();ride=null;return;}
    if(ride!==earth || point.distance<from-60){
      clear();ride=earth;
      life=createFloridaWildlife(T,{at,ground,length:400000,blocked:(x,z)=>blocked(earth.graph,x,z)});
      from=point.distance;
    }
    if(life.group.parent!==scene)scene.add(life.group);
    follow(route,point);
    life.update(point,time);
  },get life(){return life;}};
}
