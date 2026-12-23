'use strict';

const earthGraph=(()=>{
  const radians=Math.PI/180, cells=160;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const gap=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const label=road=>road.name || (road.kind==='path' ? 'Cycling path' : road.kind==='roundabout' ? 'Roundabout' : 'Unnamed road');
  const heading=(a,b)=>Math.atan2(b[0]-a[0],a[1]-b[1])/radians;
  const delta=(a,b)=>((b-a+540)%360)-180;
  const direction=angle=>Math.abs(angle)<29 ? 'straight' : Math.abs(angle)>=153 ? 'uturn' : angle<0 ? 'left' : 'right';
  const caps={left:'Left',straight:'Straight',right:'Right',uturn:'U-turn'};
  const coordinateKey=(x,z)=>x+','+z;
  function inside(x,z,feature){
    const [minX,minZ,maxX,maxZ]=feature.bounds;
    if(x<minX || x>maxX || z<minZ || z>maxZ)return false;
    const points=feature.points ?? feature.footprint;
    let contained=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [a,b]=points[i],[c,d]=points[j];
      if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a)contained=!contained;
    }
    return contained;
  }
  function curve(points){
    const lengthAt=[0];
    for(let i=1;i<points.length;i++)lengthAt.push(lengthAt.at(-1)+gap(points[i-1],points[i]));
    const length=lengthAt.at(-1);
    return {points,length,lengthAt,at(distance){
      const d=clamp(distance,0,length);
      let low=0,high=points.length-1;
      while(low+1<high){
        const middle=(low+high)>>1;
        if(lengthAt[middle]<=d)low=middle;
        else high=middle;
      }
      const a=points[low],b=points[high],t=(d-lengthAt[low])/Math.max(.00001,lengthAt[high]-lengthAt[low]);
      return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    }};
  }
  const bearing=(path,d)=>heading(path.at(d-2.4),path.at(d+2.4));
  function connector(incoming,outgoing){
    if(outgoing===incoming.reverse)return null;
    const enter=Math.min(6,incoming.length*.22),leave=Math.min(6,outgoing.length*.22);
    if(enter<.4 || leave<.4)return null;
    const a=incoming.at(incoming.length-enter),b=incoming.at(incoming.length),c=outgoing.at(leave);
    const path=curve(Array.from({length:13},(_,n)=>{
      const u=n/12,v=1-u;
      return [v*v*a[0]+2*u*v*b[0]+u*u*c[0],v*v*a[1]+2*u*v*b[1]+u*u*c[1]];
    }));
    return {path,enter,leave,bearing:bearing(path,0),edge:outgoing};
  }
  function make(data){
    const {nodes}=data, used=new Uint16Array(nodes.length), adjacency=new Map(), rules=new Map(), tiles=new Map();
    const roads=[],segments=[],edges=[],search=new Map();
    const loaded=new Set(),features=new Set(),knownRules=new Set();
    let version=0;
    const tile=(x,z)=>{
      const key=coordinateKey(x,z);
      if(!tiles.has(key))tiles.set(key,{roads:[],buildings:[],water:[]});
      return tiles.get(key);
    };
    function index(a,b,key,value){
      for(let x=Math.floor(Math.min(a[0],b[0])/cells);x<=Math.floor(Math.max(a[0],b[0])/cells);x++)
        for(let z=Math.floor(Math.min(a[1],b[1])/cells);z<=Math.floor(Math.max(a[1],b[1])/cells);z++)tile(x,z)[key].push(value);
    }
    for(const row of data.roads){
      const path=row[5];
      for(const id of path)used[id]++;
      used[path[0]]++;used[path.at(-1)]++;
    }
    function addPart(road,oneWay,from,to,points){
        const shape=curve(points);
        if(shape.length<.2)return;
        const add=(shape,from,to)=>{
          const edge={...shape,id:edges.length,from,to,road,reverse:null};
          edges.push(edge);
          if(!adjacency.has(from))adjacency.set(from,[]);
          adjacency.get(from).push(edge);
          return edge;
        };
        const forward=oneWay>=0 ? add(shape,from,to) : null;
        const back=oneWay<=0 ? add(curve([...points].reverse()),to,from) : null;
        if(forward && back){forward.reverse=back;back.reverse=forward;}
        const edge=forward ?? back;
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i];
          const value={id:segments.length,a,b,road,edge,forward:Boolean(forward),offset:shape.lengthAt[i-1],length:gap(a,b)};
          if(value.length<.01)continue;
          segments.push(value);
          index(a,b,'roads',value);
        }
        if(road.name && !search.has(road.name))search.set(road.name,{name:road.name,point:shape.at(shape.length*.45),type:'Street'});
    }
    for(const tuple of data.roads){
      const [way,name,kind,width,oneWay,path,bridge,flags=0,lanes=0,surface=0]=tuple;
      const road={way,name,kind,width,bridge,flags,lanes,surface};
      roads.push(road);
      for(let start=0,end=1;end<path.length;end++){
        if(used[path[end]]<2 && end<path.length-1)continue;
        const part=path.slice(start,end+1);
        start=end;
        addPart(road,oneWay,part[0],part.at(-1),part.map(id=>nodes[id]));
      }
    }
    function addRule([from,via,to,kind]){
      const signature=[from,via,to,kind].join(':');
      if(knownRules.has(signature))return;
      knownRules.add(signature);
      const key=from+':'+via;
      if(!rules.has(key))rules.set(key,[]);
      rules.get(key).push({to,kind});
    }
    for(const rule of data.restrictions ?? [])addRule(rule);
    const boundsFor=points=>points.reduce(([x0,z0,x1,z1],[x,z])=>[Math.min(x0,x),Math.min(z0,z),Math.max(x1,x),Math.max(z1,z)],
      [Infinity,Infinity,-Infinity,-Infinity]);
    function building(id,footprint,meta){
      const bounds=boundsFor(footprint);
      const item={id,footprint,bounds,meta};
      index(bounds.slice(0,2),bounds.slice(2),'buildings',item);
    }
    function water(id,name,points,polygon){
      const bounds=boundsFor(points);
      index(bounds.slice(0,2),bounds.slice(2),'water',{id,name,points,polygon,bounds});
    }
    for(const [id,footprint] of (data.buildings ?? []).entries())building(id,footprint,data.buildingMeta?.[id]);
    for(const [id,row] of (data.water ?? []).entries())water(id,...row);
    const places=[...(data.places ?? []).map(([name,x,z])=>({name,point:[x,z],type:'Place'})),
      ...(data.addresses ?? []).map(([name,x,z])=>({name,point:[x,z],type:'Address'}))];
    function append([parts,buildings,waters],sourceTile){
      for(const [way,part,name,kind,width,oneWay,from,to,points,bridge,flags,lanes,surface,turnRules] of parts){
        const id=way+':'+part;
        if(loaded.has(id))continue;
        loaded.add(id);
        const road={way,part,name,kind,width,bridge,flags,lanes,surface,sourceTile};
        roads.push(road);
        addPart(road,oneWay,from,to,points);
        for(const rule of turnRules)addRule(rule);
      }
      for(const [id,footprint,meta] of buildings){
        if(features.has('b'+id))continue;
        features.add('b'+id);building(id,footprint,meta);
      }
      for(const [id,name,points,polygon] of waters){
        if(features.has('w'+id))continue;
        features.add('w'+id);water(id,name,points,polygon);
      }
      version++;
    }
    function options(incoming){
      const restrictions=rules.get(incoming.road.way+':'+incoming.to) ?? [];
      const only=restrictions.filter(rule=>rule.kind.startsWith('only_'));
      const approach=bearing(incoming,incoming.length);
      return (adjacency.get(incoming.to) ?? []).filter(edge=>{
        if(only.length && !only.some(rule=>rule.to===edge.road.way))return false;
        return !restrictions.some(rule=>rule.kind.startsWith('no_') && rule.to===edge.road.way &&
          (rule.kind==='no_u_turn' && edge.road.way===incoming.road.way ? edge===incoming.reverse : edge!==incoming.reverse || rule.kind==='no_u_turn'));
      }).map(edge=>{
        const angle=delta(approach,bearing(edge,0));
        return {edge,angle,dir:edge===incoming.reverse ? 'uturn' : direction(angle)};
      }).sort((a,b)=>a.angle-b.angle);
    }
    function nearest(point,preferred=null,limit=Infinity,roadName=null){
      let match=null;
      const nearby=Number.isFinite(limit) ? new Set() : segments;
      if(nearby!==segments){
        for(let x=Math.floor((point[0]-limit)/cells);x<=Math.floor((point[0]+limit)/cells);x++)
          for(let z=Math.floor((point[1]-limit)/cells);z<=Math.floor((point[1]+limit)/cells);z++)
            for(const item of tiles.get(coordinateKey(x,z))?.roads ?? [])nearby.add(item);
      }
      for(const item of nearby){
        if(roadName!==null && item.road.name!==roadName)continue;
        const {a,b,length,edge}=item;
        const u=clamp(((point[0]-a[0])*(b[0]-a[0])+(point[1]-a[1])*(b[1]-a[1]))/(length*length),0,1);
        const hit=[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u],distance=gap(point,hit);
        if(match && distance>=match.gap)continue;
        const offset=item.offset+u*length;
        let chosen=edge,at=item.forward ? offset : edge.length-offset;
        if(preferred!==null && edge.reverse && Math.abs(delta(preferred,bearing(edge.reverse,edge.length-at)))<Math.abs(delta(preferred,bearing(edge,at)))){
          chosen=edge.reverse;at=edge.length-at;
        }
        match={edge:chosen,at,point:hit,gap:distance};
      }
      return match;
    }
    return {id:data.id,data,roads,segments,edges,get locations(){return [...places,...search.values()];},
      get version(){return version;},append,options,nearest,cells,
      tile:(x,z)=>tiles.get(coordinateKey(x,z)),coordinates(x,z){
        const [lat,lon]=data.origin;
        return {latitude:lat-z/111195.08,longitude:lon+x/(111195.08*Math.cos(lat*radians))};
      }};
  }
  class Ride {
    constructor(graph,start,itinerary=null,continueAfterCourse=false){
      this.graph=graph;this.start=start;this.edge=start.edge;this.offset=start.at;this.distance=0;
      this.itinerary=itinerary;this.leg=0;this.arrived=false;
      this.continueAfterCourse=continueAfterCourse;this.completedCourse=null;
      this.turn=null;this.selected=null;this.updateOptions();
      this.route={earth:this,length:Infinity,at:distance=>distance>this.distance ? this.ahead(distance-this.distance) : this.pose(distance-this.distance),distanceAtStation:n=>n};
    }
    updateOptions(){
      this.graphVersion=this.graph.version;
      this.options=this.graph.options(this.edge);
      const same=item=>item.edge.road.way===this.edge.road.way || this.edge.road.name && this.edge.road.name===item.edge.road.name;
      this.default=[...this.options].sort((a,b)=>(a.dir==='uturn')-(b.dir==='uturn') ||
        Number(Boolean(same(b)))-Number(Boolean(same(a))) || Math.abs(a.angle)-Math.abs(b.angle))[0] ?? null;
      this.selected=null;this.preview=this.default ? connector(this.edge,this.default.edge) : null;
      if(this.itinerary && !this.rollingFinish()){
        this.default=this.options.find(item=>item.edge===this.itinerary.edges[this.leg+1]) ?? null;
        // The planned route's next road always counts as a way on, even where map data marks that
        // turn as restricted or lists it oddly. Otherwise you and every rider with you would stop
        // dead at the junction.
        const planned=this.itinerary.edges[this.leg+1];
        if(!this.default && planned && planned.from===this.edge.to){
          const angle=delta(bearing(this.edge,this.edge.length),bearing(planned,0));
          this.default={edge:planned,angle,dir:planned===this.edge.reverse ? 'uturn' : direction(angle)};
          this.options=[...this.options,this.default];
        }
        this.preview=this.default ? connector(this.edge,this.default.edge) : null;
        const stop=this.leg+1===this.itinerary.turnLeg ? this.itinerary.turnAt :
          this.leg+2===this.itinerary.edges.length ? this.itinerary.end : Infinity;
        if(this.preview?.leave>stop || this.preview && this.edge.length-this.preview.enter<this.offset)this.preview=null;
      }
    }
    refresh(){
      if(this.turn || this.graphVersion===this.graph.version)return;
      const selected=this.selected?.edge.id;
      this.updateOptions();
      if(selected!==undefined)this.choose(selected);
      if(this.default)this.stopped=false;
    }
    explore(){
      this.itinerary=null;
      this.arrived=false;
      this.stopped=false;
      this.updateOptions();
    }
    rollingFinish(){
      return this.continueAfterCourse && this.itinerary &&
        this.leg===this.itinerary.edges.length-1 && Math.abs(this.itinerary.end-this.edge.length)<.01;
    }
    finishCourse(){
      this.completedCourse=this.itinerary;
      this.itinerary=null;
    }
    choose(id){
      if(this.turn || this.itinerary && !this.graph.granite && id!==this.default?.edge.id)return false;
      let value=this.options.find(option=>option.edge.id===id);
      if(!value)return false;
      const finishTurn=this.rollingFinish();
      if(this.itinerary && !finishTurn && value!==this.default){
        this.explore();
        value=this.options.find(option=>option.edge.id===id);
      }
      this.selected=value;
      if(!this.itinerary || finishTurn)this.preview=connector(this.edge,value.edge);
      return true;
    }
    chooseDirection(dir){
      if(dir==='uturn')return this.reverse();
      const choices=this.options.filter(option=>option.dir===dir);
      if(!choices.length)return false;
      const index=choices.findIndex(item=>item===this.selected);
      return this.choose(choices[(index+1)%choices.length].edge.id);
    }
    reverse(){
      if(this.turn || this.itinerary || !this.edge.reverse)return false;
      this.offset=this.edge.length-this.offset;
      this.edge=this.edge.reverse;
      this.stopped=false;
      this.updateOptions();
      return true;
    }
    fork(){
      return Object.assign(Object.create(Ride.prototype),this,{turn:this.turn ? {...this.turn} : null,route:null});
    }
    ahead(metres){
      const path=this.turn?.path ?? this.edge, offset=this.turn?.offset ?? this.offset;
      if(offset+metres<path.length-(this.turn ? 0 : this.preview?.enter ?? 0))return this.pose(metres);
      const next=this.fork();
      next.advance(metres);
      return next.pose();
    }
    cornerLimit(){
      this.refresh();
      if(this.turn)return Math.min(this.turn.speed,cornerSpeedLimit(this.turn.path,this.turn.offset));
      const roadLimit=cornerSpeedLimit(this.edge,this.offset);
      if(this.leg===this.itinerary?.turnLeg)return Math.min(roadLimit,cornerApproachSpeed(this.itinerary.turnAt-this.offset,6.3));
      const next=this.selected ?? this.default;
      const speed=next ? Ride.junctionSpeed(next.angle) : Infinity;
      return Math.min(roadLimit,cornerApproachSpeed(this.edge.length-this.offset-(this.preview?.enter ?? 0),speed));
    }
    static junctionSpeed(angle){
      const turn=Math.abs(angle);
      return turn<25 ? Infinity : Math.max(4.5,7.4*Math.sqrt(90/turn));
    }
    advance(metres){
      this.refresh();
      const original=this.distance;
      for(let steps=0;metres>1e-6 && steps<80 && !this.arrived;steps++){
        if(this.turn){
          const turn=this.turn,finish=turn.finishesCourse && this.itinerary;
          const limit=turn.path.length*(finish ? .5 : 1),step=Math.min(metres,limit-turn.offset);
          turn.offset+=step;metres-=step;this.distance+=step;
          if(finish && turn.offset>=limit-1e-6)this.finishCourse();
          if(turn.offset>=turn.path.length-1e-6){
            this.edge=turn.edge;this.offset=turn.leave;this.turn=null;this.leg++;this.updateOptions();
          }
          continue;
        }
        const next=this.selected ?? this.default, plan=this.preview;
        const end=this.itinerary && this.leg===this.itinerary.edges.length-1;
        const rolling=this.rollingFinish();
        const turnaround=this.itinerary?.turnLeg===this.leg;
        const boundary=end && !rolling ? this.itinerary.end : turnaround ? this.itinerary.turnAt : this.edge.length-(plan?.enter ?? 0);
        const step=clamp(boundary-this.offset,0,metres);
        this.offset+=step;metres-=step;this.distance+=step;
        if(this.offset<boundary-1e-6)break;
        if(end && !rolling){
          if(!this.continueAfterCourse){this.arrived=true;this.stopped=true;break;}
          this.finishCourse();this.updateOptions();continue;
        }
        if(turnaround){
          this.edge=this.itinerary.edges[++this.leg];this.offset=this.edge.length-boundary;this.updateOptions();continue;
        }
        if(!next){if(rolling)this.finishCourse();this.stopped=true;break;}
        if(plan && this.offset<=boundary+1e-6){this.turn={...plan,offset:0,speed:Ride.junctionSpeed(next.angle),finishesCourse:rolling};continue;}
        if(this.offset<this.edge.length){
          const span=Math.min(metres,this.edge.length-this.offset);
          this.offset+=span;metres-=span;this.distance+=span;
          if(this.offset<this.edge.length-1e-6)break;
        }
        if(rolling)this.finishCourse();
        this.edge=next.edge;this.leg++;this.offset=0;this.updateOptions();
      }
      return this.distance-original;
    }
    pose(ahead=0,diagnostics=false){
      const {edge,offset,turn}=this, path=turn?.path ?? edge, at=(turn?.offset ?? offset)+ahead;
      const [x,z]=path.at(at);
      const terrain=this.graph.elevation;
      let authored=null;
      if(terrain?.hasProfile && (terrain.hasProfile(edge) || turn && terrain.hasProfile(turn.edge))){
        authored=!turn ? d=>terrain.along(edge,d) : d=>{
          const blend=clamp(d/path.length,0,1), left=edge.length-turn.enter;
          if(!turn.heights){
            const a=terrain.along(edge,left),b=terrain.along(turn.edge,turn.leave);
            const u=terrain.along(edge,left+1)-terrain.along(edge,left-1);
            const v=terrain.along(turn.edge,turn.leave+1)-terrain.along(turn.edge,turn.leave-1);
            turn.heights=[a,b,u*path.length/2,v*path.length/2];
          }
          const [a,b,u,v]=turn.heights,t=blend,t2=t*t,t3=t2*t;
          return (2*t3-3*t2+1)*a+(t3-2*t2+t)*u+(-2*t3+3*t2)*b+(t3-t2)*v;
        };
      }
      const roadHeight=terrain?.rideRoad ?? terrain?.road;
      const measured=authored ? authored(at) : roadHeight?.(x,z) ?? null;
      const elevation=measured===null ? null : edge.road.bridge ? Math.max(1.4,measured) : measured;
      const slope=(width,sample)=>{
        const lo=Math.max(0,at-width),hi=Math.min(path.length,at+width);
        if(hi-lo<.2 || !authored && (hi-lo<8 || elevation===null || edge.road.bridge && !this.graph.granite))return null;
        const before=authored ? authored(lo) : sample(...path.at(lo)),after=authored ? authored(hi) : sample(...path.at(hi));
        return before!==null && after!==null ? (after-before)/(hi-lo) : null;
      };
      const grade=clamp(slope(authored ? turn ? 1.4 : 12 : 30,roadHeight) ?? 0,-.15,.15);
      const rawGrade=diagnostics ? slope(12,terrain?.sample ?? roadHeight) : undefined;
      return {x,y:elevation ?? (edge.road.bridge ? 1.4 : 0),z,elevation,grade,rawGrade,yaw:-bearing(path,at)*radians,distance:this.distance,station:this.distance,
        width:edge.road.width,bridge:edge.road.bridge,road:edge.road.kind,name:label(edge.road)};
    }
    notice(speed){
      this.refresh();
      if(this.turn)return null;
      const turning=this.leg===this.itinerary?.turnLeg;
      const distance=(turning ? this.itinerary.turnAt : this.edge.length)-this.offset;
      const range=this.graph.granite ? clamp(speed*12,95,190) : clamp(speed*6.4,22,140);
      if(distance>range)return null;
      if(turning)return {distance,options:[],turnaround:true};
      if(this.itinerary && this.leg===this.itinerary.edges.length-1 && !this.rollingFinish())return null;
      if(this.options.filter(item=>item.dir!=='uturn').length===1 && this.default?.edge.road.name===this.edge.road.name &&
        this.default?.dir==='straight')return null;
      return {distance,options:this.options,selected:this.selected,default:this.default};
    }
  }
  return {make,Ride,label,caps,gap,inside};
})();
if(typeof module!=='undefined')module.exports=earthGraph;
