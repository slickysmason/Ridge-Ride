'use strict';

class EarthRiders {
  static names=['Maya','Leo','Carmen','Miles','Sofia','Eli','Nia','Ben'];
  static trafficNames=['Alex','Devin','Sam','Taylor','Morgan','Riley','Cam','Jules','Vic','Ari','Quinn','Rae'];
  static densityCounts={off:0,light:4,normal:8,busy:14};
  static regionSize=640;

  constructor(ride,pack,helpers,line){
    this.ride=ride;
    this.pack=pack;
    this.helpers=helpers;
    this.line=line;
    this.lineTrail=[];
    this.lineClock=0;
    this.lineRoute={length:Infinity,at:d=>this.linePath(d).pose(),speedLimit:d=>this.linePath(d).cornerLimit()};
    this.linePaths=new Map();
    this.regions=new Map();
    this.traffic=[];
    this.followed=null;
    this.autoTurns=false;
    this.manualEdge=null;
    this.trafficClock=0;
    this.trafficId=0;
    this.obstacles=()=>[];
    this.playerState=null;
    this.draft=0;
    this.region='';
  }

  configure(count,helpers,density,speed,efforts,lineCount=0){
    this.helperCount=helpers;
    const population=EarthRiders.densityCounts[density] ?? 0,changed=this.population!==population;
    this.population=population;
    this.pack.resize(count,this.ride.distance,speed);
    this.pack.bots.forEach((bot,i)=>{
      bot.effort=efforts[i];
      if(!bot.path){
        const team=typeof ridgeCareer!=='undefined' ? ridgeCareer.team() : null;
        Object.assign(bot,{earth:true,name:team?.names[i] ?? EarthRiders.names[i],seed:i*11+7,turns:new Map()});
        this.place(bot,PacerPack.firstGap+i*PacerPack.spacing,speed);
      }
    });
    if(!this.pack.bots.includes(this.followed))this.followed=null;
    this.refreshTraffic(this.ride.pose(),changed);
    this.updateHelpers(PacerPack.lane,speed);
    if(this.line?.bots.length!==lineCount){
      this.line?.place(lineCount,this.ride.distance,speed);
      this.lineTrail=[this.ride.fork()];
      this.refreshLine();
    }
  }

  linePath(distance,exact=false){
    const key=exact ? distance : Math.round(distance*2)/2;
    let path=exact ? null : this.linePaths.get(key);
    if(path)return path;
    const sample=key>=this.ride.distance ? this.ride :
      this.lineTrail.findLast(item=>item.distance<=key) ?? this.lineTrail[0] ?? this.ride;
    path=sample.fork();
    if(key<sample.distance && sample===this.ride)path.offset=Math.max(0,path.offset+key-sample.distance);
    else path.advance(Math.max(0,key-sample.distance));
    if(!exact)this.linePaths.set(key,path);
    return path;
  }

  refreshLine(){
    for(const bot of this.line?.bots ?? []){
      bot.path=this.linePath(bot.distance,true);
      bot.name=EarthRiders.names[bot.number-1];
      bot.earth=true;
      bot.line=true;
      bot.visible=Math.abs(bot.path.distance-bot.distance)<5;
    }
  }

  place(bot,metres,speed){
    bot.path=this.ride.fork();
    bot.path.advance(metres);
    bot.distance=bot.path.distance;
    bot.speed=speed;
    bot.turns.clear();
  }

  follow(number,join,speed){
    const bot=this.pack.bots[number-1];
    if(!bot)return;
    if(join)this.place(bot,PacerPack.firstGap,speed);
    this.followed=bot;
    this.manualEdge=null;
  }

  regroup(speed){
    if(this.line?.bots.length){
      this.line.place(this.line.bots.length,this.ride.distance,speed);
      this.linePaths.clear();this.refreshLine();
    }
    this.pack.bots.forEach((bot,i)=>this.place(bot,PacerPack.firstGap+i*PacerPack.spacing,speed));
  }

  manualTurn(){this.manualEdge=this.ride.edge;}

  selectTurn(){
    if(this.manualEdge!==this.ride.edge)this.manualEdge=null;
    if(!this.autoTurns || !this.followed || this.ride.turn || this.manualEdge===this.ride.edge ||
      this.ride.graph.granite && this.ride.itinerary)return;
    const chosen=this.followed.turns.get(this.ride.edge.id);
    if(chosen!==undefined && this.ride.selected?.edge.id!==chosen)this.ride.choose(chosen);
  }

  static wheel(from,to,fromPoint,toPoint){
    if(from.turn && to.turn && from.edge===to.edge && from.turn.edge===to.turn.edge)return to.turn.offset-from.turn.offset;
    if(!from.turn && !to.turn && from.edge===to.edge)return to.offset-from.offset;
    const fromExit=from.turn?.edge ?? from.preview?.edge;
    const toExit=to.turn?.edge ?? to.preview?.edge;
    const connected=fromExit===to.edge || toExit===from.edge || from.edge===to.edge && fromExit===toExit;
    if(!connected || Math.cos(fromPoint.yaw-toPoint.yaw)<.6)return Infinity;
    const dx=toPoint.x-fromPoint.x,dz=toPoint.z-fromPoint.z;
    const forward=-dx*Math.sin(fromPoint.yaw)-dz*Math.cos(fromPoint.yaw);
    const lateral=dx*Math.cos(fromPoint.yaw)-dz*Math.sin(fromPoint.yaw);
    return Math.abs(lateral)<2.2 ? forward : Infinity;
  }

  static lane(point,lane){
    const limit=Math.max(0,(point.width-1.65)*.5);
    return Math.max(-limit,Math.min(lane,limit));
  }

  wake(path,point,lane,bots,exclude=null){
    let best=0,gap=Infinity,wheel=null;
    for(const bot of bots){
      if(bot===exclude)continue;
      const pose=bot.path.pose();
      const spacing=EarthRiders.wheel(path,bot.path,point,pose);
      if(spacing<=0 || spacing>=12)continue;
      const benefit=draftingBenefit(spacing,EarthRiders.lane(point,lane)-EarthRiders.lane(pose,bot.lane));
      if(benefit>best){best=benefit;gap=spacing;wheel=bot;}
    }
    return {best,gap,wheel};
  }

  updateHelpers(lane,speed,dt=0){
    this.helpers.follow(this.helperCount,this.ride.pose(),Infinity,lane,speed,dt);
    for(const [i,bot] of this.helpers.bots.entries()){
      bot.earth=true;
      bot.name='Helper '+(i+1);
      bot.path=this.ride.fork();
      const wanted=bot.distance-this.ride.distance;
      bot.visible=bot.path.advance(wanted)>=wanted-.05;
    }
  }

  move(bot,dt,group,warmup=null){
    const path=bot.path;
    if(!path.turn && !path.selected){
      const choices=path.options.filter(item=>item.dir!=='uturn');
      const sameGroup=bot.leader?.turns.get(path.edge.id);
      const next=path.graph.granite && path.itinerary ? path.default : choices.find(item=>item.edge.id===sameGroup) ??
        (choices.length>1 && (path.edge.id+bot.seed)%5===0 ? choices[(path.edge.id+bot.seed)%choices.length] : path.default);
      if(next)path.choose(next.edge.id);
      if(path.selected){
        bot.turns.set(path.edge.id,path.selected.edge.id);
        if(bot.turns.size>96)bot.turns.delete(bot.turns.keys().next().value);
      }
    }
    const point=path.pose(),wake=this.wake(path,point,bot.lane,group,bot);
    const effort=bot.effort*(warmup ? warmup.pace**2.35 : 1);
    const pace=Math.min(rollBike(bot.speed,effort,point.grade,dt,wake.best),path.cornerLimit());
    const gap=warmup ? EarthRiders.wheel(this.ride,path,warmup.riderPoint,point) : Infinity;
    const speed=pacerWarmupSpeed(warmup,warmup?.riderSpeed,gap,PacerPack.firstGap+(bot.number-1)*PacerPack.spacing,pace);
    const passing=!bot.traffic && wake.wheel && bot.effort>wake.wheel.effort+.35 && wake.gap<5.1;
    if(!bot.traffic){
      const desired=PacerPack.lane+(passing ? -.96 : PacerPack.laneOffsets[(bot.number-1)%4]);
      bot.lane+=(desired-bot.lane)*(1-Math.exp(-dt*2.5));
    }
    let limit=wake.wheel && Math.abs(wake.wheel.lane-bot.lane)<.55 ? Math.max(0,wake.gap-2.15) : Infinity;
    if(bot.traffic){
      // Other riders on the road keep right, and the faster one always passes on the left: a
      // rider catching you or your group swings out wide and comes back in once clear; one being
      // caught tucks in to the right. Nobody rides through anybody.
      let desired=PacerPack.lane+(bot.leader ? .1 : 0),aheadSlow=Infinity,leftOf=Infinity;
      for(const other of [this.playerState,...this.obstacles()]){
        if(!other?.path)continue;
        const pose=other.path.pose();
        const forward=EarthRiders.wheel(path,other.path,point,pose);
        if(!Number.isFinite(forward))continue;
        // Once a rider has started going round, they stay out wide until they are clear.
        const slower=(other.speed ?? 0)<speed-.2 || bot.overtaking>0 && forward>-8;
        if(forward>-8 && forward<30 && slower){leftOf=Math.min(leftOf,other.lane);aheadSlow=Math.min(aheadSlow,forward);}
        else if(forward<0 && forward>-40 && (other.speed ?? 0)>speed+.2)desired=Math.max(desired,PacerPack.lane+.55);
      }
      if(Number.isFinite(leftOf)){desired=Math.min(desired,leftOf-1.75);bot.overtaking=2;}
      else bot.overtaking=Math.max(0,(bot.overtaking ?? 0)-dt);
      bot.lane+=(EarthRiders.lane(point,desired)-bot.lane)*(1-Math.exp(-dt*2.2));
      // Can't get round yet (narrow road, or still moving out): sit behind instead of riding through.
      if(Number.isFinite(aheadSlow) && aheadSlow>0 && Math.abs(bot.lane-leftOf)<.7)limit=Math.min(limit,Math.max(0,aheadSlow-2.4));
    }
    const moved=path.advance(Math.min(speed*dt,limit));
    bot.speed=moved/dt;
    bot.distance=path.distance;
    bot.phase+=dt*Math.min(1,bot.speed/2.8)*(2*Math.PI*88/60);
  }

  refreshTraffic(point,force=false){
    const size=EarthRiders.regionSize,x=Math.floor(point.x/size),z=Math.floor(point.z/size),key=x+','+z;
    if(!this.population){this.traffic=[];this.trafficWake=null;this.region='';return;}
    if(!force && key===this.region)return;
    this.region=key;
    if(!this.regions.has(key))this.regions.set(key,[]);
    const region=this.regions.get(key),graph=this.ride.graph,cell=graph.cells;
    if(region.length<this.population){
      const candidates=new Set(),sx=Math.floor(point.x/cell),sz=Math.floor(point.z/cell);
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
        for(const seg of graph.tile(sx+i,sz+j)?.roads ?? []){
          const gap=Math.hypot((seg.a[0]+seg.b[0])*.5-point.x,(seg.a[1]+seg.b[1])*.5-point.z);
          if(seg.length<=9 || gap<=35 || gap>=330 || seg.road.bridge)continue;
          const [px,pz]=seg.edge.at(seg.forward ? seg.offset+seg.length*.72 : seg.edge.length-seg.offset-seg.length*.28);
          const spawn=graph.tile(Math.floor(px/cell),Math.floor(pz/cell));
          if(spawn?.buildings.some(item=>earthGraph.inside(px,pz,item)) ||
            spawn?.water.some(item=>item.polygon && earthGraph.inside(px,pz,item)))continue;
          candidates.add(seg);
        }
      }
      const roads=[...candidates];
      while(roads.length && region.length<this.population){
        const id=this.trafficId++,groupIndex=Math.floor(region.length/3),position=region.length%3,leader=position ? region.at(-position) : null;
        const seg=roads[(groupIndex*73+Math.abs(x*31+z*47))%roads.length];
        const edge=leader?.path.edge ?? (seg.forward ? seg.edge : seg.edge.reverse ?? seg.edge);
        const at=leader ? Math.max(0,leader.path.offset-position*3.6) : Math.min(edge.length-.04,seg.forward ? seg.offset+seg.length*.72 : edge.length-seg.offset-seg.length*.28);
        const path=new earthGraph.Ride(graph,{edge,at,point:edge.at(at)});
        const effort=leader?.effort ?? (1.4+(id*7%18)*.1);
        const seed=leader?.seed ?? id*13+9;
        region.push({path,earth:true,traffic:true,number:id+1,name:EarthRiders.trafficNames[id%EarthRiders.trafficNames.length],
          effort,seed,leader,turns:new Map(),lane:PacerPack.lane+position*.1,phase:id,distance:path.distance,speed:5+effort});
      }
    }
    this.traffic=[];
    for(const riders of this.regions.values()){
      for(const bot of riders.slice(0,this.population)){
        const p=bot.path.pose();
        if(Math.abs(p.x-point.x)<980 && Math.abs(p.z-point.z)<980)this.traffic.push(bot);
      }
    }
  }

  nearby(point,radius=185){
    const rows=[];
    for(const bot of [...this.pack.bots,...this.helpers.bots,...this.traffic,...(this.line?.bots ?? [])]){
      if(bot.visible===false)continue;
      const pose=bot.path.pose(),distance=Math.hypot(point.x-pose.x,point.z-pose.z);
      if(distance<=radius || !bot.traffic && !bot.helper)rows.push({bot,pose,distance});
    }
    return rows.sort((a,b)=>a.distance-b.distance);
  }

  step(dt,watts,braking,speed,lane,lineConfig,groupPlan=null,measuredWatts=null,mass=83,warmup=null){
    this.selectTurn();
    const point=this.ride.pose(),linePlan=lineConfig && this.line.bots.length ? this.line.riderPlan(point,lane,Infinity,dt,speed) : null;
    const normalLane=this.steerLane ?? groupPlan?.lane ?? linePlan?.lane ?? this.followed?.lane ?? PacerPack.lane;
    lane+=(normalLane-lane)*(1-Math.exp(-dt*4.2));
    const wheel=this.wake(this.ride,point,lane,this.pack.bots);
    const trafficWheel=this.trafficWake;
    const trafficGap=trafficWheel ? this.wake(this.ride,point,lane,[trafficWheel]).best : 0;
    const helpers=this.helpers.bots[0];
    const support=helpers?.visible ? this.helpers.benefit(point.distance,lane) : 0;
    this.draft=linePlan?.draft ?? Math.max(support,wheel.best,trafficGap,groupPlan?.draft ?? 0);
    speed=groupPlan ? groupRoll(speed,braking ? 0 : measuredWatts ?? 0,point.grade,mass,dt,this.draft) :
      rollBike(speed,braking ? 0 : watts,point.grade,dt,this.draft);
    if(braking)speed=Math.max(0,speed-3*dt);
    // In a speed group you carry the group's speed through turns, same as the bots.
    speed=Math.min(speed,groupPlan ? Infinity : this.ride.cornerLimit(),groupPlan?.limit ?? linePlan?.speedLimit ?? Infinity);
    const distance=this.ride.advance(speed*dt);
    if(linePlan){
      const recent=this.lineTrail.at(-1);
      if(!recent || this.ride.distance-recent.distance>=1 || recent.edge!==this.ride.edge || recent.turn?.edge!==this.ride.turn?.edge){
        this.lineTrail.push(this.ride.fork());
        while(this.lineTrail.length>2 && this.ride.distance-this.lineTrail[1].distance>120)this.lineTrail.shift();
      }
      const stationed=this.ride.pose();
      this.linePaths.clear();
      this.line.advance(this.lineRoute,dt,stationed,speed,braking ? 0 : watts,lineConfig,this.draft,lane);
      this.lineClock+=dt;
      if(this.lineClock>=.07){this.refreshLine();this.lineClock=0;}
      this.lineStatus=linePlan;
    }else this.lineStatus=null;
    this.ride.linePreview=this.lineClock;
    const rollout=warmup && this.pack.bots.length ? {...warmup,riderSpeed:speed,riderPoint:this.ride.pose()} : null;
    for(let i=this.pack.bots.length-1;i>=0;i--)this.move(this.pack.bots[i],dt,this.pack.bots,rollout);
    this.updateHelpers(lane,speed,dt);
    this.playerState={path:this.ride,lane,speed};
    this.trafficClock+=dt;
    if(this.trafficClock>=.18){
      const next=this.ride.pose();
      this.refreshTraffic(next);
      const live=this.traffic.filter(bot=>{
        const p=bot.path.pose();
        return Math.abs(p.x-next.x)<420 && Math.abs(p.z-next.z)<420;
      });
      const byEdge=new Map();
      for(const bot of live){
        const edge=bot.path.edge;
        if(!byEdge.has(edge))byEdge.set(edge,[]);
        byEdge.get(edge).push(bot);
      }
      for(const bot of live)this.move(bot,this.trafficClock,byEdge.get(bot.path.edge) ?? []);
      this.trafficWake=this.wake(this.ride,next,lane,live).wheel;
      this.trafficClock=0;
    }
    this.ride.trafficPreview=this.trafficClock;
    return {speed:this.ride.stopped ? 0 : speed,lane,distance};
  }
}
