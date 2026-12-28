'use strict';

const speedGroupBands = [
  ['17',17],['19',19],['21',21],['23',23],['25',25]
];
const groupMph = .44704;
// competitive: race pace. Nobody waits, and you are dropped after `grace` seconds off the back.
// friendly: the group soft-pedals (down to `floor` of its pace) to let you back on, and only drops
//   you if you stay off the back for a long time.
// nodrop: the group always waits for you and never drops you.
// `slack` is how far (m) you can drift behind your place before the group eases, and `accel`
// limits how hard the front rolls back up to speed after a corner or a rise (m/s²).
const groupPolicies = {
  competitive:{grace:8,pickup:18,ease:.45,regroup:1,slack:Infinity,floor:1,accel:.8},
  friendly:{grace:25,pickup:30,ease:.95,regroup:1.5,slack:1.2,floor:.93,accel:.55},
  nodrop:{grace:Infinity,pickup:45,ease:1.45,regroup:2,slack:.8,floor:0,accel:.5}
};
// Seconds you can stay well under the pull target before you swing off the front.
const groupWeakPullLimit = 10;
const groupPolicyHelp = {
  competitive:'Race pace. The group never waits; fall off the wheel for about 8 seconds and you are dropped.',
  friendly:'The group eases up when you slip back so you can get back on, and only drops you after a long gap.',
  nodrop:'The group always waits for you and never drops you.'
};
// Headwind (+) or tailwind (−) at rider height, m/s. Only the Saturday Ride sets it (saturday-ride.js);
// every other ride is in still air.
let groupWind=0;
const groupClamp=(value,min,max)=>Math.max(min,Math.min(max,value));

// Same coefficients as rollBike, expressed in forces for the actual rider and bike mass.
function groupForces(speed,grade,mass,draft=0) {
  const angle=Math.atan(grade);
  const air=speed+groupWind;
  return mass*9.81*(Math.sin(angle)+.004*Math.cos(angle))+.5*1.19*.30*air*Math.abs(air)*(1-draft);
}
function groupPower(speed,grade,mass,draft=0) {
  return Math.max(0,groupForces(speed,grade,mass,draft)*speed/bikeDrivetrainEfficiency);
}
function groupRoll(speed,watts,grade,mass,tick,draft=0) {
  return Math.max(0,speed+(bikeDrivetrainEfficiency*watts/Math.max(speed,1)-groupForces(speed,grade,mass,draft))/mass*tick);
}

// Position gaps are measured between bike centers. Use a broad shelter near the
// formation gap, with progressively weaker wakes farther away or off-axis.
function groupWheelShelter(gap,lateral) {
  const close=groupClamp((gap-1.45)/1.2,0,1);
  const reach=groupClamp((14-gap)/10,0,1);
  const alignment=groupClamp(1-Math.abs(lateral)/1.65,0,1);
  return close*reach*alignment;
}

function groupDraft(nearest,total) {
  return Math.min(.49,.34*nearest+.11*(total-nearest)*nearest);
}

function groupFormationOffset(slot,columns) {
  return Math.floor(slot/columns)*RotatingPaceline.spacing;
}

function groupFormationLane(slot,columns) {
  return RotatingPaceline.lane-(columns===2 && slot%2 ? 1.1 : 0);
}

// What a rider is asked to hold. A real group at 21 mph keeps its speed on rollers by pushing a
// little harder up and easing over the top, never by doubling the power or coasting at 0 W, so a
// target stays between half and one and a half times the same effort on flat road.
// The group holds its set speed: the front adds power on rises and eases over the top. On a real
// climb a strong group tops out around twice its flat-road power and slows; downhill it soft-pedals
// rather than stopping, and it never runs away from the set speed.
// Riders in the groups (first name and surname initial, like a club ride list).
const groupRiderNames=['Mike R.','Sarah T.','Carlos M.','Jen W.','Dave K.','Ana P.','Tom B.','Lisa H.','Ray G.','Kim S.',
  'Joe D.','Erin L.','Matt C.','Nina V.','Greg F.','Tara O.','Luis A.','Beth N.','Sam J.','Holly E.','Pete Z.','Dana Y.',
  'Chris Q.','Maria U.','Rob I.','Jess X.','Alan V.','Cleo R.','Ben T.','Gina M.','Hank P.','Ivy S.','Kurt B.','Lena F.',
  'Omar D.','Rosa G.','Vic H.','Wendy K.','Zack L.','Faye C.'];
// 21 → "21", 21.5 → "21.5".
// On a career team, your teammates are the riders in your group rides and pacelines.
function groupNames(){
  const team=typeof ridgeCareer!=='undefined' ? ridgeCareer.team() : null;
  return team?.names?.length ? team.names : groupRiderNames;
}
function groupSpeedText(value){return String(Math.round(value*10)/10);}
function groupTargetPower(speed,grade,mass,draft=0) {
  const flat=groupPower(speed,0,mass,draft);
  return groupClamp(groupPower(speed,Number.isFinite(grade) ? grade : 0,mass,draft),flat*.35,flat*2.4);
}
function groupPaceRequirements(speed,grade,mass,bots,formation) {
  const columns=formation==='double' ? 2 : 1;
  const pulling=groupTargetPower(speed,grade,mass,RotatingPaceline.leadDraft);
  const draftPowers=[];
  for(let slot=columns;slot<=bots;slot++){
    let nearest=0,total=0;
    const distance=groupFormationOffset(slot,columns),lane=groupFormationLane(slot,columns);
    for(let ahead=0;ahead<slot;ahead++){
      const gap=distance-groupFormationOffset(ahead,columns);
      const wake=groupWheelShelter(gap,lane-groupFormationLane(ahead,columns));
      nearest=Math.max(nearest,wake);
      total+=wake;
    }
    draftPowers.push(groupTargetPower(speed,grade,mass,groupDraft(nearest,total)));
  }
  return {pulling,drafting:Math.min(...draftPowers),draftHigh:Math.max(...draftPowers)};
}

// Power paceline: the group rides to a power, not a speed. The front rider holds the pull W/kg, so
// the speed follows the road: faster on the flat and downhill, slower up a climb. The draft W/kg is
// what a rider tucked in behind needs at that same speed; set either one and the other follows.
const groupDraftShare=.33;
function groupSpeedForPower(watts,grade,mass,draft=RotatingPaceline.leadDraft) {
  let low=0,high=25;
  for(let i=0;i<40;i++){const mid=(low+high)/2;if(groupPower(mid,grade,mass,draft)>watts)high=mid;else low=mid;}
  return (low+high)/2;
}
function groupDraftWkg(pullWkg,kg) {
  const v=groupSpeedForPower(pullWkg*kg,0,kg+8);
  return groupPower(v,0,kg+8,groupDraftShare)/kg;
}
function groupPullWkg(draftWkg,kg) {
  let low=.3,high=8;
  for(let i=0;i<40;i++){const mid=(low+high)/2;if(groupDraftWkg(mid,kg)>draftWkg)high=mid;else low=mid;}
  return Math.round((low+high)/2*10)/10;
}

class SpeedGroupRide {
  constructor(config,route,graphRide=null,segments=[],startDistance=0) {
    this.config={...config};
    this.route=route;
    this.graphRide=graphRide;
    this.segments=segments;
    this.clock=0;
    this.time=0;
    this.filtered=null;
    this.loss=0;
    this.notice='';
    this.noticeUntil=0;
    this.declined=new Set();
    this.stats={groups:{},draftTime:0,draftWork:0,pullTime:0,pullWork:0,saved:0,excess:0,
      optimal:0,scored:0,pulls:0,drops:0,pickups:0,failed:0,changes:0,chases:0,adjustments:0,
      independent:0,sprints:[]};
    const band=speedGroupBands[config.band];
    const chosen={id:'selected',label:band?.[0] ?? 'Custom',mph:band?.[1] ?? config.custom};
    if(config.pace==='power'){
      const kg=Math.max(40,config.riderKg || 75);
      chosen.wkg=groupClamp(Number(config.pullWkg) || 2.5,.5,8);
      chosen.mph=Math.round(groupSpeedForPower(chosen.wkg*kg,0,kg+8)/groupMph*2)/2;
      chosen.label='Power';
    }
    const lineup=config.mode==='saturday' ? speedGroupBands.flatMap(([label,mph],index)=>
      index===config.band ? [chosen] : Math.abs(mph-chosen.mph)<.01 ? [] : [{id:'band-'+index,label,mph}]) : [chosen];
    if(config.mode==='saturday' && !band)lineup.push(chosen);
    lineup.sort((a,b)=>b.mph-a.mph);
    const selectedIndex=lineup.indexOf(chosen);
    const paint=[0x64d6bb,0x59b9ff,0xc7fa63,0xffaf54,0xd393ff,0xf37e8f];
    this.groups=lineup.map((item,index)=>{
      const start=graphRide?.distance ?? startDistance;
      const launch=Math.max(0,index-selectedIndex)*config.interval;
      const initial=Math.min(Math.max(0,route.length-start-100),Math.max(0,selectedIndex-index)*config.interval*item.mph*groupMph);
      const group={...item,start,launch,initial,goal:item.mph*groupMph,cruise:item.mph*groupMph,
        speed:initial>0 ? item.mph*groupMph : 0,position:start,rotationAt:config.pull,
        color:paint[index],regroup:0};
      group.bots=Array.from({length:config.count},(_,slot)=>{
        const space=this.offset(config.count)-this.offset(slot)+RotatingPaceline.spacing;
        const offset=initial+(item.id==='selected' || initial ? space : 0);
        const path=graphRide?.fork();
        if(path)path.advance(offset);
        return {number:index*config.count+slot+1,groupId:item.id,groupColor:group.color,name:groupNames()[(index*config.count+slot)%groupNames().length],
          slot,distance:path?.distance ?? start+offset,path,phase:slot,speed:group.speed,lane:this.lane(slot)};
      });
      group.position=group.bots[0].distance;
      return group;
    });
    this.member=this.groups.find(group=>group.id==='selected');
    this.lastGroup=this.member;
    this.lastId=this.member.id;
    this.slot=config.count;
    this.recovery=config.recovery;
    this.best={...config.best};
    this.recent={};
  }

  label(group) {
    if(group.wkg)return group.wkg.toFixed(1)+' W/kg';
    return groupSpeedText(group.mph)+' mph';
  }

  retarget(route){
    if(this.graphRide || route===this.route)return;
    const reposition=distance=>route.distanceAtStation(this.route.at(distance).station);
    for(const group of this.groups){
      group.position=reposition(group.position);
      for(const bot of group.bots){
        bot.distance=reposition(bot.distance);
        bot.poseDistance=undefined;
      }
    }
    this.route=route;
  }

  get columns() { return this.config.formation==='double' ? 2 : 1; }
  offset(slot) { return groupFormationOffset(slot,this.columns); }
  lane(slot) { return groupFormationLane(slot,this.columns)+(this.director?.echelon(Math.floor(slot/this.columns)) ?? 0); }
  get pulling() { return this.slot<this.columns; }
  // Where a rider swings off to after a pull. In a double line each column peels to its own
  // side (left rider goes left, right rider goes right) and drifts back down its own column.
  peelLane(slot) {
    // In a crosswind the line leans over; swing off clear of the riders at the back of it too.
    const lean=this.director?.echelon(Math.floor(this.config.count/this.columns)) ?? 0;
    if(this.columns!==2)return RotatingPaceline.rollOffLane+Math.min(0,lean);
    if(lean)return slot%2 ? groupFormationLane(1,2)-.9+Math.min(0,lean) : groupFormationLane(0,2)+.85+Math.max(0,lean);
    return slot%2 ? groupFormationLane(1,2)-.9 : groupFormationLane(0,2)+.85;
  }
  /* Two-by-two rotation. The front pair pulls together, then splits and rolls to the back of
     their own columns; everyone else moves up one row. Nobody ever changes sides, so you stay
     in the column you started in for the whole ride. */
  rotateDouble(group) {
    const member=group===this.member,sitIn=member && this.config.sitIn;
    const entries=group.bots.map(bot=>({bot,pos:bot.targetSlot}));
    if(member && !sitIn)entries.push({player:true,pos:this.slot});
    const total=entries.length;
    if(total<3)return;
    const lastEven=(total-1)%2===0 ? total-1 : total-2,lastOdd=(total-1)%2===1 ? total-1 : total-2;
    if(sitIn){
      // You stay on the back; the bots ahead of you rotate in pairs among themselves.
      const ahead=entries.filter(entry=>entry.pos<this.slot).sort((a,b)=>a.pos-b.pos);
      const n=ahead.length;
      if(n<3)return;
      const evenEnd=(n-1)%2===0 ? n-1 : n-2,oddEnd=(n-1)%2===1 ? n-1 : n-2;
      for(const entry of ahead)entry.next=entry.pos>=2 ? entry.pos-2 : entry.pos===0 ? evenEnd : oddEnd;
      group.peelers=ahead.filter(entry=>entry.pos<2).map(entry=>entry.bot);
      group.peeling=group.peelers[0] ?? null;
      for(const entry of ahead)entry.bot.slot=entry.next;
      return;
    }
    for(const entry of entries)entry.next=entry.pos>=2 ? entry.pos-2 : entry.pos===0 ? lastEven : lastOdd;
    group.position-=RotatingPaceline.spacing;
    group.peelers=entries.filter(entry=>entry.bot && entry.pos<2).map(entry=>entry.bot);
    group.peeling=group.peelers[0] ?? null;
    const playerNext=member ? entries.find(entry=>entry.player).next : -1;
    for(const entry of entries)if(entry.bot)entry.bot.slot=member && entry.next>playerNext ? entry.next-1 : entry.next;
    if(member){
      const wasFront=this.slot<2;
      this.slot=playerNext;
      if(wasFront)this.rolling=true;
      else if(this.pulling)this.stats.pulls++;
    }
  }

  position(bot) {
    if(bot.poseDistance!==bot.distance){bot.poseDistance=bot.distance;bot.poseCache=bot.path?.pose() ?? this.route.at(bot.distance);}
    return bot.poseCache;
  }

  gap(bot,point,nearOnly=false) {
    if(!bot)return Infinity;
    if(!bot.path)return bot.distance-point.distance;
    const location=this.position(bot);
    const roadGap=EarthRiders.wheel(this.graphRide,bot.path,point,location);
    if(Number.isFinite(roadGap))return roadGap;
    // Through a turn the rider ahead is already on the next road, so the road-by-road check finds
    // nothing. Every group rider's road is a copy of yours, so distance along the ride still says
    // exactly how far apart you are. Treating that as "no gap known" used to drop your wheel lock and
    // draft at every corner: the group rode off (competitive) or stalled waiting for you (friendly).
    const along=bot.distance-point.distance;
    const nearby=Math.hypot(location.x-point.x,location.z-point.z)<65;
    const shared=this.graphRide.itinerary && this.graphRide.itinerary===bot.path.itinerary;
    if(nearby && Math.abs(along)<80)return along;
    if(nearOnly || !shared)return Infinity;
    return along;
  }

  rear(group) { return group.bots.reduce((rear,bot)=>bot.distance<rear.distance ? bot : rear); }

  say(message) { this.notice=message;this.noticeUntil=this.time+6; }

  leave(dropped=false) {
    if(!this.member)return false;
    if(dropped)this.stats.drops++;
    this.say(dropped ? 'You lost contact. Chase back or let another group pick you up.' : 'Riding independently');
    this.lastGroup=this.member;
    this.member.waiting=false;this.member.settle=0;
    if(!dropped)this.declined.add(this.member.id);
    this.member=null;
    this.onWheel=false;
    this.loss=0;
    this.rolling=false;
    this.optimal=null;
    this.efficiency=null;
    this.offer=null;
    return true;
  }

  pick(group) {
    if(!group || this.member || this.activeSprint)return false;
    this.pickup={group,until:this.time+groupPolicies[this.config.policy].pickup,chase:this.chase===group};
    this.offer=null;
    this.say('Match the group’s speed and move onto the last wheel');
    return true;
  }

  decline() {
    if(this.pickup){this.pickup=null;this.say('Pickup canceled');return true;}
    if(!this.offer)return false;
    this.declined.add(this.offer.id);
    this.offer=null;
    return true;
  }

  adjust(mph) {
    if(!this.member || !Number.isFinite(mph))return false;
    mph=groupClamp(mph,8,34);
    if(Math.abs(mph-this.member.mph)<.001)return false;
    this.member.mph=mph;
    this.member.label='Custom';
    this.member.goal=mph*groupMph;
    // A new set speed is a surge: the group goes to it at a steady rate whether or not you're
    // already putting out the power for it. Fall off and a friendly group still waits for you.
    this.member.surge=true;
    this.stats.adjustments++;
    return true;
  }

  // Power paceline: change the pull W/kg (the draft W/kg follows).
  adjustWkg(wkg) {
    if(!this.member || !Number.isFinite(wkg))return false;
    wkg=Math.round(groupClamp(wkg,.5,8)*10)/10;
    if(Math.abs(wkg-(this.member.wkg ?? 0))<.001)return false;
    this.member.wkg=wkg;this.member.label='Power';this.config.pullWkg=wkg;
    this.member.surge=true;
    this.stats.adjustments++;
    return true;
  }

  // Riding on your own and you pick a speed: a group at that speed forms up around you with you on
  // the last wheel, rolling at your current speed and easing up to its set speed. Nobody has to chase.
  summon(mph) {
    if(!Number.isFinite(mph) || this.activeSprint || !this.here)return false;
    mph=groupClamp(mph,8,34);
    const {point,speed}=this.here;
    const group=this.groups.find(item=>Math.abs(item.mph-mph)<.01) ?? this.lastGroup ?? this.groups[0];
    if(this.member && this.member!==group)this.leave();
    group.mph=mph;group.goal=mph*groupMph;
    const rolling=Math.max(speed,2);
    group.cruise=Math.min(group.goal,rolling);
    group.surge=group.goal>rolling && rolling>3;
    group.launch=Math.min(group.launch,this.time);
    this.place(group,point,rolling);
    this.member=group;this.lastGroup=group;
    this.slot=group.bots.length;this.rolling=false;this.recovery=this.config.recovery;
    this.pickup=this.chase=this.offer=null;
    this.declined.delete(group.id);
    this.loss=0;
    if(group.id!==this.lastId)this.stats.changes++;
    this.lastId=group.id;
    this.say('The '+this.label(group)+' group is with you. You’re on the last wheel.');
    return true;
  }

  // Lines a group up just ahead of you, you on the last wheel, everyone rolling at your speed.
  place(group,point,rolling) {
    group.speed=rolling;group.cruise=Math.min(group.goal,Math.max(rolling,group.cruise));
    group.regroup=0;group.waiting=false;group.settle=0;group.sprint=null;group.peeling=null;group.peelers=null;
    group.rotationAt=this.config.pull;
    const count=group.bots.length,span=RotatingPaceline.spacing;
    group.bots.forEach((bot,slot)=>{
      bot.slot=slot;
      const ahead=this.offset(count)-this.offset(slot)+span;
      if(this.graphRide){
        bot.path=this.graphRide.fork();
        bot.path.advance(ahead);
        bot.distance=bot.path.distance;
      }else bot.distance=Math.min(this.route.length,point.distance+ahead);
      bot.speed=rolling;bot.lane=this.lane(slot);bot.poseDistance=undefined;
    });
    group.position=group.bots[0].distance;
    this.formation(group);
  }

  // The slope the group is riding, smoothed over roughly the last 80 m. Map and GPX elevations jump
  // around over a few metres; a raw sample can read +9 % or -9 % on flat road.
  targetGrade(point) {
    const raw=this.graphRide ? point?.grade : smoothedGrade(this.route,point?.distance);
    const sample=groupClamp(Number.isFinite(raw) ? raw : 0,-.12,.12), at=point?.distance;
    if(!Number.isFinite(at)){this.smoothGrade??=sample;return this.smoothGrade;}
    if(!Number.isFinite(this.smoothGradeAt) || Math.abs(at-this.smoothGradeAt)>400)this.smoothGrade=sample;
    else this.smoothGrade+=(sample-this.smoothGrade)*(1-Math.exp(-Math.abs(at-this.smoothGradeAt)/80));
    this.smoothGradeAt=at;
    return this.smoothGrade;
  }

  requirements(speed,grade,mass) {
    return groupPaceRequirements(speed,grade,mass,this.config.count,this.config.formation);
  }

  formation(group) {
    const playerSlot=group===this.member && !this.activeSprint && !group.regroup ? this.slot : -1;
    for(const bot of group.bots)bot.targetSlot=bot.slot>=playerSlot && playerSlot>=0 ? bot.slot+1 : bot.slot;
  }

  // Where a group is along the road: its last and first rider (you count as part of your group).
  extent(group,player) {
    let rear=Infinity,front=-Infinity;
    for(const bot of group.bots){rear=Math.min(rear,bot.distance);front=Math.max(front,bot.distance);}
    if(group===this.member && Number.isFinite(player?.point?.distance)){
      rear=Math.min(rear,player.point.distance);front=Math.max(front,player.point.distance);
    }
    return {rear,front};
  }

  // A faster group moves out to the left to overtake and comes back right once it is clear. The
  // group being passed tucks a little to the right. You (riding alone) count as a slow "group".
  passingShift(group,dt,player) {
    const mine=this.extent(group,player);
    let target=0;
    const others=this.groups.filter(item=>item!==group && item.bots.length && this.time>=item.launch)
      .map(item=>({speed:item.speed,...this.extent(item,player)}));
    if(!this.member && Number.isFinite(player?.point?.distance))
      others.push({speed:player.speed ?? 0,rear:player.point.distance,front:player.point.distance});
    // Slower riders out on the road (not in any group): go round them on the left too.
    const front=group.bots.reduce((a,b)=>a.distance>b.distance ? a : b),rear=this.rear(group);
    if(front?.path && rear?.path && typeof EarthRiders!=='undefined'){
      const frontPose=front.path.pose(),rearPose=rear.path.pose();
      for(const rider of this.trafficSource?.() ?? []){
        if(!rider.path || (rider.speed ?? 0)>=group.speed-.2)continue;
        const pose=rider.path.pose();
        const ahead=EarthRiders.wheel(front.path,rider.path,frontPose,pose);
        const past=EarthRiders.wheel(rear.path,rider.path,rearPose,pose);
        if(ahead<30 && (ahead>-6 || past>-8))target=Math.min(target,-2.3);
      }
    }
    for(const other of others){
      const overlap=mine.front>other.rear-25 && mine.rear<other.front+12;
      if(!overlap)continue;
      if(group.speed>other.speed+.2)target=Math.min(target,-2.3);
      else if(other.speed>group.speed+.2)target=Math.max(target,.35);
    }
    if(group.tuck)target=Math.max(target,.4);   // a car is coming by
    group.shift=(group.shift ?? 0)+(target-(group.shift ?? 0))*(1-Math.exp(-dt*.9));
    return group.shift;
  }

  /* After a sprint a friendly group soft-pedals until the rider is back on the last wheel, however far
     off they are: always a few mph slower than the rider, and stopping if they are a long way back.
     Returns the fastest the group may ride meanwhile. */
  waitForRider(group,dt,player) {
    group.settle=Math.max(0,(group.settle ?? 0)-dt);
    if(!group.waiting)return Infinity;
    if(group!==this.member || group.sprint){group.waiting=false;return Infinity;}
    const anchor=group.bots.find(bot=>bot.targetSlot===0) ?? group.bots[0];
    const off=this.gap(anchor,player.point)+group.position-anchor.distance-this.offset(group.bots.length);
    group.lost=Number.isFinite(off) ? 0 : group.lost+dt;       // they turned off onto another road
    group.off=off;
    if(group.lost>45){group.waiting=false;return Infinity;}
    if(off<=3 && !this.activeSprint){
      group.waiting=false;group.regroup=0;
      group.cruise=Math.min(group.cruise,Math.max(group.speed,player.speed));
      this.slot=group.bots.length;this.rolling=false;this.recovery=this.config.recovery;this.loss=0;
      group.rotationAt=this.config.pull;
      this.say('All back together. Rolling easy, then back up to '+this.label(group)+'.');
      return Infinity;
    }
    group.regroup=1;
    const closing=Number.isFinite(off) ? groupClamp(off/20,1.2,4.5) : 0;
    return groupClamp(player.speed-closing,off>120 ? 0 : 2.2,group.goal*.72);
  }

  advanceGroup(group,dt,player) {
    if(this.time<group.launch)return;
    const shift=this.passingShift(group,dt,player);
    const warmup=group===this.member ? this.warmup : null;
    if(group.wkg){
      // Power paceline: the set speed for this bit of road is whatever the pull W/kg gives.
      const lead=group.bots.reduce((a,b)=>a.distance>b.distance ? a : b);
      const kg=Math.max(40,(player.mass ?? 83)-8);
      const slope=lead.path ? this.position(lead).grade : smoothedGrade(this.route,lead.distance);
      const want=Math.min(18,groupSpeedForPower(group.wkg*kg,Number.isFinite(slope) ? slope : 0,kg+8));
      group.goal+=(want-group.goal)*(1-Math.exp(-dt*.6));
      group.mph=Math.round(group.goal/groupMph*10)/10;
    }
    const target=group.goal*(warmup?.pace ?? 1)+(warmup ? 0 : this.director?.paceOffset(group) ?? 0)
      -(group.settle>0 && !group.waiting ? group.goal*.12 : 0);     // an easy minute once everyone is back together
    if(warmup && group.cruise>target)group.cruise=target;
    group.cruise+=(target-group.cruise)*(1-Math.exp(-dt*.28));
    const front=group.bots.reduce((a,b)=>a.distance>b.distance ? a : b);
    const terrain=this.position(front);
    const mass=83;
    const policy=groupPolicies[this.config.policy];
    const segment=this.segments.find(item=>front.distance>=item.start && front.distance<item.finish);
    if(segment){group.sprint=segment;group.regroup=0;}
    else if(group.sprint && this.rear(group).distance>=group.sprint.finish){
      group.sprint=null;
      group.regroup=this.config.regroup*policy.regroup;
      // Friendly and no-drop groups don't ride off on a timer: they roll easy until you're back on.
      if(group===this.member && Number.isFinite(policy.slack)){
        group.settle=group.regroup;group.waiting=true;group.lost=0;
        this.say('The group is rolling easy until you’re back on.');
      }
    }
    const sprint=group.sprint;
    group.regroup=Math.max(0,group.regroup-dt);
    const pickup=this.pickup?.group===group;
    const member=group===this.member;
    const waitSpeed=this.waitForRider(group,dt,player);
    const rearGap=member ? this.gap(this.rear(group),player.point) : Infinity;
    const cruise=Math.max(0,group.cruise-(pickup ? policy.ease : 0));
    // Groups ride straight through turns at their set speed. Braking for corners is what made a
    // whole group bunch up and stall at an intersection, so the group never slows for one.
    const groupBend=Infinity;
    // Mapped GPX elevations are noisy over a few metres; real riders respond to the slope, not to
    // each sample, so the group's effort follows the grade over about 40 m.
    const grade=front.path ? terrain.grade : smoothedGrade(this.route,front.distance);
    // A 21 mph group rides to its speed, not to a fixed wattage: the front pushes a little harder
    // over rises and soft-pedals down the other side, within what a strong rider can sustain.
    const pullPower=groupTargetPower(cruise,grade,mass);
    // How far the rider has slipped behind their place in the line.
    let behind=-Infinity;
    if(member && !sprint && !group.regroup){
      const anchor=group.bots.find(bot=>bot.targetSlot===0) ?? group.bots[0];
      const slip=this.gap(anchor,player.point)+group.position-anchor.distance-this.offset(this.slot);
      behind=Number.isFinite(slip) ? slip : Number.isFinite(rearGap) ? rearGap : Infinity;
    }
    // Rolling out from the start (or back up to speed after a hard slowdown) nobody gets dropped,
    // even in a competitive group.
    const rollout=group.speed<cruise*.9;
    // A group rolls back up to speed smoothly after a corner instead of sprinting out of it,
    // so riders on the wheels can stay in the draft.
    let accel=rollout ? Math.min(policy.accel,.35) : policy.accel;
    if(member && !sprint && Number.isFinite(this.filtered) && !this.onWheel){
      // Never accelerate harder than the rider on the wheels can follow at their current power,
      // and not at all while they're still closing up. Competitive groups at speed allow a little
      // more, which is how a hard surge splits a group.
      const riderMass=player.mass ?? mass, v=Math.max(player.speed,1);
      const capacity=(bikeDrivetrainEfficiency*this.filtered/v-groupForces(player.speed,grade,riderMass,this.lastDraft ?? 0))/riderMass;
      const margin=this.config.policy==='competitive' && !rollout ? .1 : .03;
      // A group that has slowed or stopped to wait for you always rolls off again as you come back up
      // to it, so you never ride into a line of stopped riders.
      const waiting=group.speed<player.speed-.3;
      accel=Math.min(accel,Math.max(waiting ? Math.min(policy.accel,.6) : 0,capacity+margin-.08*Math.max(0,behind-1)));
    }
    if(group.surge){
      if(group.speed>=group.goal-.15 || group.goal<group.speed)group.surge=false;
      // A speed change pulls the group up even before your watts catch up, but only while you are
      // on a wheel being towed along: it never accelerates away from a rider who is off the back.
      else if(!member || this.onWheel)accel=Math.max(accel,Math.min(policy.accel,.42));
    }
    // Whenever the front can hold the set speed within what it can sustain, it does: exactly the set
    // speed, not a physics drift that settles a little under it. Only a climb steeper than that, or a
    // descent steep enough to coast faster, moves the speed off it.
    const needed=groupPower(cruise,grade,mass),flat=groupPower(cruise,0,mass);
    // Groups hold the set speed over overpasses and short rises (up to ~3x flat power); only a
    // real climb slows them.
    const holdable=group.wkg ? true : needed<=flat*2.4 && needed>=flat*.35;
    group.bend=groupBend;
    const speed=holdable ? (group.speed>cruise ? Math.max(cruise,group.speed-.5*dt) : Math.min(cruise,group.speed+accel*dt))
      : Math.min(groupRoll(group.speed,pullPower,grade,mass,dt),group.speed+accel*dt);
    let hold=Infinity;
    const slack=Number.isFinite(policy.slack) ? policy.slack : rollout ? 2 : Infinity;
    if(behind>slack){
      // Ease toward the rider's speed, then a little below it, until they are back on.
      // Never below your own speed: easing under it while you're locked on the wheel only slowed you
      // too, and the two spiralled down to a standstill.
      const ease=Math.max(0,Math.min(.35,(slack-behind)*.25));
      hold=Math.max(Math.min(cruise*(rollout ? 0 : policy.floor),group.speed),player.speed+ease);
    }
    const pace=Math.min(speed,groupBend,cruise+(grade<-.04 ? .35 : .1),hold,
      group.waiting ? Math.max(waitSpeed,group.speed-1.2*dt) : group.regroup ? Math.max(3,cruise*.72) : Infinity);
    group.speed=pacerWarmupSpeed(warmup,player.speed,rearGap,RotatingPaceline.spacing,pace);
    // Safety net, the same thing as "ride solo, then rejoin": if your group bogs down well under its
    // set speed on road it can hold (a corner, a glitch at a junction) while you are keeping up or
    // holding your watts, it re-forms around you within a few seconds and rolls back up to speed.
    if(member && holdable && !sprint && !group.regroup && !warmup && !this.activeSprint && this.time-(this.reformedAt ?? -99)>15 &&
      // Only when you are riding at (near) the set speed and the group is not: a group waiting for
      // you, or rolling out with you from a stop, is doing its job and is left alone.
      group.speed<cruise*.78 && player.speed>=cruise*.85){
      group.stall=(group.stall ?? 0)+dt;
      if(group.stall>2.5){
        group.stall=0;this.reformedAt=this.time;
        const mph=group.mph;
        this.summon(mph);
        this.say('Group re-formed around you · back up to '+this.label(this.member ?? group)+'.');
      }
    }else group.stall=0;
    this.formation(group);
    const span=RotatingPaceline.spacing;
    const rear=this.rear(group);
    for(const bot of group.bots){
      const role=bot.sprintRole ?? (bot.number-1)%4;
      const progress=sprint ? (bot.distance-sprint.start)/sprint.length : 0;
      const sprinting=sprint && progress>=0 && progress<1;
      let targetDistance=group.position-this.offset(bot.targetSlot)-(pickup && bot.targetSlot ? .6 : 0);
      if(member && !sprint && bot.targetSlot>this.slot){
        // Riders behind you follow your wheel, not an imaginary spot in the line. Otherwise a rider
        // behind you could sit half a bike ahead of you and steal your draft.
        const ahead=this.gap(bot,player.point,true);
        if(Number.isFinite(ahead))targetDistance=Math.min(targetDistance,bot.distance-ahead-(this.offset(bot.targetSlot)-this.offset(this.slot)));
      }
      if(bot.slack)targetDistance-=bot.slack;
      const pace=RotatingPaceline.followSpeed(group.speed,targetDistance-bot.distance+span);
      const bend=Infinity;
      if(sprinting && role!==3){
        const attack=[progress<.47 ? 240 : 80,progress>.55 ? 310 : 65,progress<.71 ? 185 : 125][role];
        const sprintDraft=rear!==bot && role===1 && progress<.55 ? .16 : 0;
        bot.speed=Math.min(bend,groupRoll(bot.speed,pullPower+attack*(bot.kick ?? 1),this.position(bot).grade,mass,dt,sprintDraft));
      }else bot.speed=Math.min(bend,Math.max(0,bot.speed+(pace-bot.speed)*(1-Math.exp(-dt*1.85))));
      const previous=bot.distance,step=bot.speed*dt;
      if(bot.path){
        let moved=bot.path.advance(step);
        // A rider whose copy of the road dead-ends at a junction (the road ahead was chosen after
        // they forked) takes your road again at the same spot instead of stopping in the street.
        const road=this.graphRide;
        if(moved<step*.5 && road && !road.stopped){
          const ahead=Math.max(0,bot.distance-road.distance);
          bot.path=road.fork();bot.path.advance(ahead+step);moved=step;
        }
        bot.distance=bot.path.distance;
        if(moved<step*.5)bot.speed=0;
      }
      else bot.distance=Math.min(this.route.length,bot.distance+step);
      if(sprint && previous<sprint.finish && bot.distance>=sprint.finish){
        bot.finishKey=sprint.start;
        bot.finishAt=this.time-dt+dt*(sprint.finish-previous)/(bot.distance-previous);
      }
      const rollOff=(bot===group.peeling || group.peelers?.includes(bot)) && bot.distance>targetDistance+1;
      bot.rollingOff=rollOff;   // riders read this to flick an elbow as they pull off (cyclists.js)
      const lane=shift+(sprinting ? RotatingPaceline.lane+(role-1.5)*.7 : rollOff ? this.peelLane(bot.targetSlot) : this.lane(bot.targetSlot));
      bot.lane+=(lane-bot.lane)*(1-Math.exp(-dt*2.5));
      bot.phase+=dt*Math.min(1,bot.speed/2.8)*Math.PI*2*88/60;
    }
    group.position+=group.speed*dt;
    // A head of formation must remain on the road, including at a stopped graph edge.
    group.position=Math.min(group.position,Math.max(...group.bots.map(bot=>bot.distance+this.offset(bot.targetSlot)))+2);
    if(sprint || group.regroup)return;
    if(group===this.member && (this.recovery>0 || this.rolling || warmup))return;
    group.rotationAt-=dt;
    if(this.director?.holdRotation && !(group===this.member && this.pulling))group.rotationAt=Math.max(group.rotationAt,1);
    if(group.rotationAt>0 || group===this.member && (this.activeSprint || this.openEffort))return;
    group.rotationAt=this.config.pull;
    if(this.columns===2){this.rotateDouble(group);this.formation(group);this.director?.newPull(group);return;}
    group.peelers=null;
    // When the leader pulls off, the next rider is already the new front: the line itself
    // doesn't move up a bike length, so nobody has to surge to fill the space.
    // When you're sitting in, the riders ahead shuffle forward a bike length to let the rider who
    // just pulled slot in ahead of you, so you aren't the one who has to back off.
    if(!(group===this.member && this.config.sitIn))group.position-=RotatingPaceline.spacing/this.columns;
    if(group===this.member && this.pulling){
      this.slot=group.bots.length;
      this.rolling=true;
    }else{
      const leader=group.bots.find(bot=>bot.slot===0);
      for(const bot of group.bots)bot.slot=(bot.slot+group.bots.length-1)%group.bots.length;
      group.peeling=leader;
      // Sitting in: the others rotate ahead of you and you stay on the last wheel.
      if(group===this.member && !this.config.sitIn){
        this.slot--;
        if(this.pulling)this.stats.pulls++;
      }
    }
    if(this.director){this.formation(group);this.director.newPull(group);}
  }

  /* A rider lets the wheel go and slides to the back of their own column; everyone behind them in it,
     you included, moves up a place and has a gap to close. */
  slip(bot) {
    const group=this.member;
    if(!group || this.config.sitIn || !group.bots.includes(bot))return false;
    this.formation(group);
    const entries=[...group.bots.map(item=>({bot:item,pos:item.targetSlot})),{player:true,pos:this.slot}]
      .filter(item=>item.pos>=bot.targetSlot && (item.pos-bot.targetSlot)%this.columns===0).sort((a,b)=>a.pos-b.pos);
    if(entries.length<2)return false;
    const places=entries.map(item=>item.pos);
    entries.push(entries.shift());
    const all=new Map(group.bots.map(item=>[item,item.targetSlot]));
    entries.forEach((item,i)=>{if(item.player)this.slot=places[i];else all.set(item.bot,places[i]);});
    for(const [item,pos] of all)item.slot=pos>this.slot ? pos-1 : pos;
    group.peelers=[...(group.peelers ?? []),bot];   // swings out of line on the way back, like after a pull
    this.formation(group);
    return true;
  }

  // Straight back onto the last wheel (you've just ridden up to it).
  latch(group) {
    if(this.member || !group)return false;
    this.member=group;this.slot=group.bots.length;this.rolling=false;this.recovery=this.config.recovery;
    this.pickup=this.chase=this.offer=null;this.loss=0;this.onWheel=true;this.lowFor=0;
    this.stats.pickups++;this.stats.chases++;this.lastId=group.id;
    this.declined.delete(group.id);
    this.formation(group);
    this.say('Back in the group');
    return true;
  }

  plan(point,speed,lane,watts,mass,dt,openEffort=false) {
    const sprint=this.segments.find(item=>point.distance>=item.start && point.distance<item.finish);
    const pulling=this.member && this.pulling && !sprint && !openEffort && !this.member.regroup;
    const prospective=this.member ?? this.pickup?.group;
    let nearest=0,wake=0,limit=Infinity,lock=null;
    const roster=sprint ? this.groups : prospective ? [prospective] : this.groups;
    for(const group of roster){
      if(this.time<group.launch)continue;
      const front=this.position(group.bots[0]);
      if(Math.abs(front.x-point.x)>70 || Math.abs(front.z-point.z)>70)continue;
      for(const bot of group.bots){
        const gap=this.gap(bot,point,true);
        if(gap<=0 || gap>=14)continue;
        const drag=groupWheelShelter(gap,lane-bot.lane);
        nearest=Math.max(nearest,drag);
        wake+=drag;
      }
    }
    let draft=groupDraft(nearest,wake);
    if(this.member && !pulling && !this.rolling && !sprint && !openEffort && !this.member.regroup &&
      this.efficiency && this.efficiency!=='low'){
      // Holding the watts for your spot keeps you on the wheel, the way a real rider closes the
      // little gaps that open up without thinking about it. With steady trainer power those gaps
      // would otherwise only ever grow. Drop below the range and the real gap takes over again.
      let slotNearest=0,slotWake=0,closest=Infinity;
      for(const bot of this.member.bots){
        if(bot.targetSlot>=this.slot)continue;
        const shelter=groupWheelShelter(this.offset(this.slot)-this.offset(bot.targetSlot),this.lane(this.slot)-this.lane(bot.targetSlot));
        slotNearest=Math.max(slotNearest,shelter);
        slotWake+=shelter;
        closest=Math.min(closest,this.gap(bot,point,true));
      }
      if(closest>0 && closest<12)draft=Math.max(draft,groupDraft(slotNearest,slotWake));
    }
    if(pulling)draft=RotatingPaceline.leadDraft;
    if(this.member && !sprint && !openEffort && !this.member.sprint && !this.member.regroup){
      const group=this.member;
      const wheel=group.bots.find(bot=>bot.targetSlot===this.slot-this.columns);
      const anchor=group.bots.find(bot=>bot.targetSlot===0) ?? group.bots[0];
      const anchorGap=this.gap(anchor,point);
      // The group is stepped about 11 times a second; project it to now, or the gap to your spot
      // jumps almost a metre at every step and anything steering by it shakes.
      const relative=anchorGap+group.position+group.speed*this.clock-anchor.distance-this.offset(this.slot);
      if(Number.isFinite(relative)){
        if(this.rolling && relative>=-1.4)this.rolling=false;
        // Rolling off a pull, ease back only a couple of mph so you can latch onto the last wheel
        // as it comes by, rather than sitting up and losing the whole group.
        // Near the back, match speed again so you slot onto the wheel instead of watching it ride off.
        // Otherwise ease back gently (about a mile an hour) to make room for a rider slotting in
        // ahead; the wheel check below still brakes harder if you're about to touch a wheel.
        const drift=this.rolling ? -.2-.7*groupClamp((-relative-1.4)/3,0,1) : -.5;
        const correction=groupClamp(relative*.55,drift,pulling ? .45 : .85);
        limit=Math.max(0,group.speed+correction);
      }
      const gap=this.gap(wheel,point,true);
      if(!this.rolling && Number.isFinite(gap) && gap<16 && gap>0 && Math.abs(lane-wheel.lane)<.7){
        limit=Math.min(limit,RotatingPaceline.followSpeed(wheel.speed,gap));
      }
      limit=Math.max(limit,speed-1.25*dt);
      // On the wheel: while you hold the watts for your spot, you ride locked in it, right behind
      // the wheel ahead and level with the rider beside you, like a real tight pace line. Extra
      // watts can't move you forward (the effort bar counts them as wasted); drop below your range
      // for a few seconds and the lock lets go, so you start sliding back for real.
      if(this.onWheel && !pulling && !this.rolling && Number.isFinite(relative) && relative>-3 && relative<6)
        lock=Math.max(0,Math.min(speed+1.2*dt,Math.max(speed-2*dt,group.speed+groupClamp(relative*.8,-1.2,1.2))));
    }
    const targetLane=(this.member?.shift ?? 0)+(this.member && !sprint && !this.rolling ? this.lane(this.slot) : this.rolling && this.member ?
      this.peelLane(this.slot) : RotatingPaceline.lane);
    return {draft,limit,lock,pulling,sprint,openEffort,lane:targetLane};
  }

  advance(dt,before,point,speed,watts,mass,lane,plan) {
    this.here={point,speed};
    if(dt<=0)return;
    const prior=this.time;
    this.time+=dt;
    this.recovery=Math.max(0,this.recovery-dt);
    plan??=this.plan(before,speed,lane,watts,mass,dt);
    this.director?.step(dt,point,speed);
    this.lastDraft=plan.draft;
    this.activeSprint=plan.sprint;
    this.openEffort=plan.openEffort;
    this.clock+=dt;
    if(this.clock>=.09){
      const elapsed=this.clock;
      this.clock=0;
      for(const group of this.groups){
        const head=this.position(group.bots[0]);
        const remote=Math.abs(head.x-point.x)>245 || Math.abs(head.z-point.z)>245;
        group.pending=(group.pending ?? 0)+elapsed;
        if(remote && group!==this.member && group!==this.pickup?.group && group.pending<.32)continue;
        this.advanceGroup(group,group.pending,{point,speed,mass});
        group.pending=0;
      }
    }
    this.sprintStep(before,point,prior,dt,watts,speed);
    if(this.member){
      const group=this.member;
      // On the front and riding faster than the group's set speed: the group comes with you. Hold
      // the higher pace for a few seconds and it becomes the group's new speed (in steps of half a
      // mile an hour), so it stays there after your pull too.
      // Pushing the pace has to be deliberate: about 1 mph over the set speed for 6 seconds, so the
      // normal surges in real power on a pull don't ratchet the group's speed up.
      if(this.pulling && !plan.sprint && !group.sprint && speed>Math.max(group.goal,group.cruise)+.45){
        this.pushing=(this.pushing ?? 0)+dt;
        if(this.pushing>6){
          const mph=Math.min(34,Math.round(speed/groupMph*2)/2);
          if(mph>group.mph+.25){
            if(group.wkg)group.wkg=Math.round((group.wkg+.1)*10)/10;
            else{group.mph=mph;group.goal=mph*groupMph;group.label='Custom';}
            group.surge=true;
            this.say('You pushed the pace: the group is with you at '+this.label(group)+'.');
          }
          this.pushing=0;
        }
      }else this.pushing=0;
      this.stats.groups[group.id]??={label:this.label(group),seconds:0};
      this.stats.groups[group.id].seconds+=dt;
      // Safety net: if you've somehow ended up past the front of your own group while sitting in the
      // line (riders held up at a junction, a map that loaded late), the group forms up ahead of you
      // again instead of being left behind.
      const front=group.bots.reduce((best,bot)=>(bot.targetSlot ?? bot.slot)<(best.targetSlot ?? best.slot) ? bot : best);
      const lead=this.gap(front,point);
      if(this.slot>=this.columns && !this.pulling && !this.rolling && !plan.sprint && !group.sprint && !plan.openEffort &&
        Number.isFinite(lead) && lead<-4 && speed>2){
        this.passed=(this.passed ?? 0)+dt;
        if(this.passed>1.5){
          this.place(group,point,speed);
          this.slot=group.bots.length;this.passed=0;this.loss=0;
          this.say('Your group has formed up ahead of you again.');
        }
      }else this.passed=0;
      const anchor=group.bots.find(bot=>bot.targetSlot===0) ?? group.bots[0];
      const gap=this.gap(anchor,point)+group.position-anchor.distance-this.offset(this.slot);
      const separated=!Number.isFinite(gap);
      const dropped=!this.warmup && !plan.openEffort && !plan.sprint && !group.sprint && !group.regroup && (separated || gap>15);
      this.loss=dropped ? this.loss+dt : Math.max(0,this.loss-dt*1.8);
      if(this.loss>(separated ? Math.min(12,groupPolicies[this.config.policy].grace) : groupPolicies[this.config.policy].grace) && !this.recovery)this.leave(true);
      if(this.member && !plan.openEffort && !plan.sprint && !group.regroup && speed>2 && Number.isFinite(watts)){
        // On the front the target is what holds the group's pace, not whatever speed you're doing now.
        // The bar shows the watts that hold the group's set speed on this bit of road, in your draft
        // (or on the front). Only a corner, a regroup or a climb the group can't hold changes the speed.
        const climbing=groupPower(group.cruise,this.smoothGrade ?? 0,mass)>groupPower(group.cruise,0,mass)*2;
        const holdSpeed=climbing ? group.speed : Math.min(group.cruise,Number.isFinite(group.bend) ? Math.max(group.speed,group.bend) : group.cruise);
        const power=groupTargetPower(holdSpeed,this.targetGrade(point),mass,plan.draft);
        this.filtered=this.filtered===null ? watts : this.filtered+(watts-this.filtered)*(1-Math.exp(-dt/2.4));
        // Green is wide enough to actually ride in: about 25 W either side. Downhill it still reaches up
        // to what this pace takes on the flat, so easy pedaling over a dip never counts as too hard.
        const band=Math.max(25,power*.12);
        this.optimal={need:power,low:Math.max(0,power-band),high:Math.max(power,groupTargetPower(holdSpeed,0,mass,plan.draft))+band};
        this.efficiency=this.filtered<this.optimal.low ? 'low' : this.filtered>this.optimal.high ? 'high' : 'optimal';
        const role=plan.pulling ? 'pull' : 'draft';
        this.stats[role+'Time']+=dt;
        this.stats[role+'Work']+=watts*dt;
        this.stats.scored+=dt;
        if(this.efficiency==='optimal')this.stats.optimal+=dt;
        this.lowFor=this.efficiency==='low' ? (this.lowFor ?? 0)+dt : 0;
        if(this.efficiency!=='low')this.onWheel=true;
        else if(this.lowFor>3)this.onWheel=false;
        this.settled=this.onWheel && !plan.pulling && plan.lock!==null && Math.abs(speed-group.speed)<.5;
        // Like a real group ride: if you can't hold the pace on the front, pull through and swing off
        // after a few seconds instead of dragging the whole group down to your speed.
        const weak=plan.pulling && this.filtered<this.optimal.need*.78;
        this.weakPull=weak ? (this.weakPull ?? 0)+dt : Math.max(0,(this.weakPull ?? 0)-dt);
        if(this.weakPull>groupWeakPullLimit && group.rotationAt>1.5){
          group.rotationAt=0;
          this.weakPull=0;
          this.say('Short pull. Swing off and recover on the back.');
        }
        this.stats.excess+=Math.max(0,watts-this.optimal.high)*dt;
        this.stats.saved+=Math.max(0,groupPower(speed,point.grade,mass)-groupPower(speed,point.grade,mass,plan.draft))*dt;
      }else{this.optimal=null;this.efficiency=null;if(!this.member || speed<=2)this.onWheel=false;}
    }else{
      this.stats.independent+=dt;
      this.optimal=null;
    }
    if(this.pickup){
      const {group,until,chase}=this.pickup;
      const rear=this.rear(group);
      const gap=this.gap(rear,point,true);
      if(gap>=1.5 && gap<=7 && Math.abs(rear.speed-speed)<1.5 && speed>1.5){
        this.member=group;
        this.slot=group.bots.length;
        this.rolling=false;
        this.recovery=this.config.recovery;
        this.stats.pickups++;
        if(chase)this.stats.chases++;
        if(group.id!==this.lastId)this.stats.changes++;
        this.lastId=group.id;
        this.pickup=this.chase=null;
        this.say('Group joined successfully');
      }else if(this.time>until){
        this.pickup=null;
        this.declined.add(group.id);
        this.stats.failed++;
        this.say('Pickup missed. Keep riding or select another group.');
      }
    }else if(!this.member && !this.activeSprint){
      this.offer=null;
      for(const group of this.groups){
        if(this.time<group.launch)continue;
        const rear=this.rear(group),gap=this.gap(rear,point);
        if(!Number.isFinite(gap) || Math.abs(gap)>95){this.declined.delete(group.id);continue;}
        const approach=gap<0 && group.speed>speed+.2 && gap> -80;
        const caught=gap>=0 && gap<24;
        if(approach || caught){
          if(!this.declined.has(group.id)){this.offer=group;break;}
        }
      }
    }
  }

  sprintStep(before,point,prior,dt,watts,speed){
    const travel=point.distance-before.distance;
    if(travel<=0)return;
    const segment=this.segments.find(item=>point.distance>=item.start && before.distance<item.finish);
    if(!segment)return;
    const start=groupClamp((segment.start-before.distance)/travel,0,1);
    const finish=groupClamp((segment.finish-before.distance)/travel,0,1);
    if(!this.sprint && before.distance<=segment.start){
      this.sprint={segment,start:prior+start*dt,work:0,peak:0,speed:0,group:this.member ?? this.lastGroup};
      this.offer=null;
    }
    if(this.sprint?.segment!==segment)return;
    const race=this.sprint;
    race.work+=(watts ?? 0)*(finish-start)*dt;
    race.peak=Math.max(race.peak,watts ?? 0);
    race.speed=Math.max(race.speed,speed);
    if(point.distance<segment.finish)return;
    const seconds=prior+finish*dt-race.start;
    const group=race.group;
    const finishAt=prior+finish*dt;
    const place=1+group.bots.filter(bot=>bot.finishKey===segment.start && bot.finishAt<finishAt).length;
    const key=String(segment.id ?? segment.name);
    const best=!this.best[key] || seconds<this.best[key];
    if(best){this.best[key]=seconds;this.recent[key]=seconds;}
    this.stats.sprints.push({name:segment.name,seconds,place,average:race.work/Math.max(.001,seconds),peak:race.peak,speed:race.speed,
      best,personalBest:this.best[key]});
    this.sprint=null;
    this.say(segment.name+' · '+place+'/'+(group.bots.length+1)+' · '+seconds.toFixed(1)+' s'+(best ? ' · Personal best' : ''));
  }

  summary() {
    const s=this.stats;
    return {...s,...(this.director ? {saturday:{...this.director.stats}} : {}),draftAverage:s.draftTime ? s.draftWork/s.draftTime : null,
      pullAverage:s.pullTime ? s.pullWork/s.pullTime : null,averagePull:s.pulls ? s.pullTime/s.pulls : null,
      efficiency:s.scored ? s.optimal/s.scored : null};
  }

  riders(point) {
    const visible=[];
    for(const group of this.groups){
      if(this.time<group.launch)continue;
      for(const bot of group.bots){
        const location=this.position(bot);
        if(Math.abs(location.x-point.x)>230 || Math.abs(location.z-point.z)>230)continue;
        bot.groupPreview=Math.min(.15,this.clock+(group.pending ?? 0));
        visible.push({bot,gap:(location.x-point.x)**2+(location.z-point.z)**2});
      }
    }
    visible.sort((a,b)=>a.gap-b.gap);
    return visible.slice(0,14).map(entry=>entry.bot);
  }
}
