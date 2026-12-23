'use strict';

class RotatingPaceline {
  static spacing = PacerPack.spacing;
  static lane = PacerPack.lane;
  static rollOffLane = -.65;
  static pullFactor = 1.12;
  static leadDraft = .03;
  static minimumGap = 2.25;

  static wheelDraft(gap,lateral) {
    // A close wheel has a broad pocket. The draft fades with both gap and lateral offset.
    const close=Math.max(0,Math.min(1,(gap-1.55)/1.5));
    const reach=Math.max(0,Math.min(1,(14-gap)/10));
    const alignment=Math.max(0,1-Math.abs(lateral)/1.35);
    return close*reach*alignment;
  }

  constructor() { this.clear(); }

  clear() {
    this.bots=[];
    this.order=[];
    this.front=0;
    this.speed=0;
    this.boost=0;
    this.rotation=null;
    this.pull=null;
  }

  place(count, distance, speed) {
    this.clear();
    this.front=distance+count*RotatingPaceline.spacing;
    this.speed=speed;
    for (let i=0;i<count;i++) {
      this.bots.push({number:i+1,distance:this.front-i*RotatingPaceline.spacing,speed,
        phase:0,lane:RotatingPaceline.lane,peeling:false});
      this.order.push(i+1);
    }
    this.order.push(0);
  }

  get leading() { return this.order[0]===0 && Boolean(this.pull); }
  get rollingOff() { return this.rotation?.id===0; }
  // Riders pulling off drift back about 2 mph slower than the line, as in a real rotation.
  get peelSpeed() { return .75+.05*this.bots.length; }
  static acceleration = .6;

  riderPlan(point, lane, finish, tick=0, riderSpeed=0) {
    const index=this.order.indexOf(0);
    const behind=index>0 ? this.bots[this.order[index-1]-1] : null;
    const gap=behind ? behind.distance-point.distance : Infinity;
    const rolling=this.rollingOff && !this.rotation.rejoining;
    const desiredLane=rolling ? RotatingPaceline.rollOffLane : RotatingPaceline.lane;
    let draft=0;
    if (!this.leading) {
      let nearest=0,wake=0;
      for (const bot of this.bots) {
        if (bot.distance>=finish) continue;
        const wheel=RotatingPaceline.wheelDraft(bot.distance-point.distance,lane-bot.lane);
        nearest=Math.max(nearest,wheel);
        wake+=wheel;
      }
      draft=Math.min(.26,.20*nearest+.055*(wake-nearest)*nearest);
    } else if (this.leading && this.bots.length) {
      draft=RotatingPaceline.leadDraft;
    }
    let speedLimit=Infinity;
    if(rolling)speedLimit=Math.max(0,this.speed-this.peelSpeed,riderSpeed-.95*tick);
    else if(behind && behind.distance<finish && gap<18){
      speedLimit=RotatingPaceline.followSpeed(behind.speed,gap);
      if(tick>0 && gap<RotatingPaceline.minimumGap+1){
        speedLimit=Math.min(speedLimit,Math.max(0,behind.speed+(gap-RotatingPaceline.minimumGap)/tick));
      }
    }
    return {lane:desiredLane,draft,speedLimit,rolling,gap};
  }

  static followSpeed(speed,gap){
    return Math.max(0,speed+Math.max(-2.6,Math.min(1.35,(gap-RotatingPaceline.spacing)*.85)));
  }

  advance(route, tick, point, riderSpeed, wattsPerKg, config, draft=0, riderLane=RotatingPaceline.lane) {
    if (!this.bots.length || tick<=0) return;
    const leader=this.order[0];
    const outgoing=this.rotation?.id ? this.bots[this.rotation.id-1] : null;
    if (leader===0 && !this.pull && this.front-point.distance<=RotatingPaceline.spacing*1.25 &&
      (!outgoing || point.distance-outgoing.distance>=RotatingPaceline.minimumGap)) {
      this.startPull(leader,point.distance,config);
      this.boost=0;
    }
    const bendAt=distance=>route.speedLimit?.(distance) ?? cornerSpeedLimit(route,distance);
    if (this.leading) {
      this.front=point.distance;
      this.speed=riderSpeed;
    } else if (leader===0) {
      // Ease off for the handoff if the rider is still closing a gap.
      this.speed=Math.min(this.speed,Math.max(0,riderSpeed-.65),bendAt(this.front));
      this.front+=this.speed*tick;
    } else {
      const slot=this.order.indexOf(0);
      const wheel=slot>0 ? this.bots[this.order[slot-1]-1] : null;
      const gap=wheel ? wheel.distance-point.distance : Infinity;
      // Follow the slope over ~40 m; single GPX samples swing several percent on flat roads.
      const grade=route.length>60 && Number.isFinite(route.length)
        ? Math.max(-.15,Math.min(.15,(route.at(this.front+20).y-route.at(this.front-20).y)/40)) : route.at(this.front).grade;
      const slope=Math.atan(grade);
      const load=9.81*(Math.sin(slope)+.004*Math.cos(slope))+bikeAirDrag(this.speed)*(1-draft);
      const required=Math.max(0,load*this.speed/bikeDrivetrainEfficiency);
      const excess=(wattsPerKg ?? 0)-required;
      // Base pace is the bots' average; like real riders they pull harder than that
      // at the front because they recover in the draft for the rest of the rotation.
      const pullEffort=config.effort*RotatingPaceline.pullFactor*(config.warmup ? config.warmup.pace**2.35 : 1);
      const attached=wheel && gap<25 && wattsPerKg>=.6;
      const extra=attached && !this.rotation
        ? Math.max(0,Math.min(.9,excess*.48))*Math.min(1,draft/.20,this.speed/8) : 0;
      // As the wheel slips away, ease the leader toward the effort the rider can sustain in the draft.
      const headroom=this.rollingOff ? .30 : .32-Math.min(1.4,Math.max(0,gap-RotatingPaceline.spacing)*.18);
      const shelter=this.rollingOff ? Math.max(.18,draft) : draft;
      const sustainable=(wattsPerKg ?? 0)+bikeDraftSavings(this.speed,Math.max(0,shelter-RotatingPaceline.leadDraft));
      const desired=attached ? Math.min(pullEffort+extra,Math.max(.6,sustainable+headroom)) : pullEffort+extra;
      const kick=desired-pullEffort;
      this.boost+=(kick-this.boost)*(1-Math.exp(-tick*(kick<this.boost ? 1.4 : .55)));
      // Keep the group together while an attached rider is still braking for the bend.
      const riderBend=wheel && gap>=0 && gap<22 && !this.rollingOff ? bendAt(point.distance) : Infinity;
      // A pace line stays together: when you slip off the last wheel, the front soft-pedals until
      // you're back on, and it rolls up to speed gently after corners rather than jumping away.
      const spacing=RotatingPaceline.spacing;
      const hold=Number.isFinite(gap) && gap>spacing+1
        ? Math.max(0,riderSpeed+Math.max(-1.2,Math.min(.4,(spacing+3-gap)*.3))) : Infinity;
      const pace=Math.min(rollBike(this.speed,pullEffort+this.boost,grade,tick,RotatingPaceline.leadDraft),
        this.speed+RotatingPaceline.acceleration*tick,bendAt(this.front),riderBend,hold);
      this.speed=pacerWarmupSpeed(config.warmup,riderSpeed,gap,RotatingPaceline.spacing,pace);
      this.front+=this.speed*tick;
    }

    const waiting=leader===0 && !this.leading;
    const speedBlend=1-Math.exp(-tick*2.1), laneBlend=1-Math.exp(-tick*2.5);
    for (let slot=0;slot<this.order.length;slot++) {
      const id=this.order[slot];
      if (!id) continue;
      const bot=this.bots[id-1],previous=bot.distance,bend=bendAt(previous);
      if(slot===0){
        bot.distance=this.front;
      }else{
        const priorId=this.order[slot-1],wheel=priorId ? this.bots[priorId-1] : point;
        const wheelSpeed=priorId ? wheel.speed : riderSpeed;
        const gap=wheel.distance-previous;
        if(bot.peeling && gap>=RotatingPaceline.spacing-.35)bot.peeling=false;
        const desired=bot.peeling ? Math.max(0,this.speed-this.peelSpeed) :
          waiting && slot===1 ? this.speed : RotatingPaceline.followSpeed(wheelSpeed,gap);
        const nextSpeed=Math.min(bend,bot.speed+(desired-bot.speed)*speedBlend);
        const limit=bot.peeling
          ? this.leading ? Math.max(previous,point.distance-RotatingPaceline.minimumGap) : Infinity
          : Math.max(previous,wheel.distance-RotatingPaceline.minimumGap);
        bot.distance=Math.min(previous+nextSpeed*tick,limit);
      }
      bot.speed=Math.max(0,(bot.distance-previous)/tick);
      const lane=bot.peeling ? RotatingPaceline.rollOffLane : RotatingPaceline.lane;
      bot.lane+=(lane-bot.lane)*laneBlend;
      bot.phase+=tick*Math.min(1,bot.speed/2.8)*(2*Math.PI*88/60);
    }

    if(this.rollingOff){
      const tail=this.bots[this.order.at(-2)-1];
      if(tail.distance-point.distance>=RotatingPaceline.spacing-.35)this.rotation.rejoining=true;
      if(this.rotation.rejoining && Math.abs(riderLane-RotatingPaceline.lane)<.12)this.rotation=null;
    }else if(this.rotation){
      if(!outgoing.peeling && Math.abs(outgoing.lane-RotatingPaceline.lane)<.12)this.rotation=null;
    }
    const frontRider=leader===0 ? point : this.bots[leader-1];
    const frontSpeed=leader===0 ? riderSpeed : frontRider.speed;
    if (!this.pull && leader!==0 && this.front-frontRider.distance<.85) {
      this.startPull(leader,frontRider.distance,config);
    }
    if(!this.pull)return;
    if(config.warmup){
      this.pull.start=frontRider.distance;
      return;
    }
    if(leader!==0 && frontSpeed<=.25)return;
    const {mode,start,limit}=this.pull;
    if (mode==='distance') this.pull.progress=Math.max(0,frontRider.distance-start);
    else this.pull.progress+=tick;
    if (this.pull.progress<limit || this.rotation) return;

    this.rotate(leader);
  }

  endRiderPull() {
    if (!this.leading || this.rotation) return false;
    this.rotate(0);
    return true;
  }

  rotate(leader) {
    this.order.push(this.order.shift());
    this.rotation={id:leader,rejoining:false};
    if (leader!==0) this.bots[leader-1].peeling=true;
    const incoming=this.bots[this.order[0]-1];
    if(incoming){
      this.front=incoming.distance;
      this.speed=incoming.speed;
    }
    this.boost=0;
    this.pull=null;
  }

  startPull(leader, distance, config) {
    const selected=config.mode==='mixed' ? config.modes[leader] : config.mode;
    const mode=selected==='distance' ? 'distance' : 'time';
    const limit=config.mode==='random' ? 12+Math.floor(config.random()*24)
      : mode==='distance' ? config.distances[leader] : config.seconds[leader];
    this.pull={mode,limit,start:distance,progress:0};
  }
}
