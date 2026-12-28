'use strict';

/* The Saturday Ride: a group ride that behaves like a real one.

   SaturdayRide sits on top of SpeedGroupRide (speed-groups.js), which still does the riding: places
   in the line, drafting, rotation, sprints. This class decides what happens on the ride and tells the
   group about it through a few small hooks:

     paceOffset(group)   m/s on top of the set speed (neutral roll-out, surges, wind, waiting for you)
     newPull(group)      how long the rider now on the front pulls, and how hard
     echelon(row)        how far each row steps out of line in a crosswind
     step(dt, ...)       the ride's story: calls, cars, gaps, bridges, sprints, the sleigh

   It has no graphics and no page code, so it can be tested on its own. */

// The regulars. `type` is how they ride; everyone is invented.
const saturdayCast=[
  {name:'Big Ray G.',type:'captain',pull:1.15,pace:0,kick:.6,voice:.72},
  {name:'Mike R.',type:'surger',pull:.9,pace:.5,kick:.95,voice:.95},
  {name:'Lisa H.',type:'steady',pull:1,pace:0,kick:.8,voice:1.35},
  {name:'Pete Z.',type:'sitter',pull:.2,pace:0,kick:1.05,voice:1.08},
  {name:'Dave K.',type:'diesel',pull:1.5,pace:.25,kick:.7,voice:.8},
  {name:'Jen W.',type:'sprinter',pull:.8,pace:0,kick:1.18,voice:1.45},
  {name:'Tom B.',type:'cracker',pull:.7,pace:-.1,kick:.7,voice:.9},
  {name:'Ana P.',type:'climber',pull:1,pace:.1,kick:.9,voice:1.4},
  {name:'Joe D.',type:'talker',pull:.9,pace:0,kick:.75,voice:1},
  {name:'Holly E.',type:'steady',pull:1.1,pace:.05,kick:.85,voice:1.3},
  {name:'Luis A.',type:'sprinter',pull:.8,pace:0,kick:1.12,voice:.98},
  {name:'Greg F.',type:'cracker',pull:.75,pace:-.1,kick:.7,voice:.85},
  {name:'Kim S.',type:'steady',pull:1,pace:0,kick:.85,voice:1.42},
  // The bigger bunch, when you ask for one.
  {name:'Carlos M.',type:'climber',pull:1.05,pace:.1,kick:.92,voice:.88},
  {name:'Erin L.',type:'steady',pull:1,pace:0,kick:.82,voice:1.38},
  {name:'Walt N.',type:'sitter',pull:.25,pace:0,kick:.8,voice:.76},
  {name:'Nina V.',type:'sprinter',pull:.8,pace:0,kick:1.1,voice:1.32},
  {name:'Sam J.',type:'talker',pull:.9,pace:0,kick:.78,voice:1.04},
  {name:'Tara O.',type:'diesel',pull:1.35,pace:.15,kick:.72,voice:1.28},
  {name:'Hank P.',type:'cracker',pull:.7,pace:-.1,kick:.68,voice:.82},
  {name:'Beth N.',type:'steady',pull:1.05,pace:0,kick:.86,voice:1.36},
  {name:'Omar D.',type:'climber',pull:1,pace:.1,kick:.94,voice:.92},
  {name:'Rosa G.',type:'steady',pull:1,pace:.05,kick:.88,voice:1.4},
  {name:'Vic H.',type:'cracker',pull:.75,pace:-.05,kick:.74,voice:.86}
];
const saturdayLines={
  surge:['Easy, {who}!','{who}, steady! Hold the speed!','There goes {who} again.','Whoa, ease it up, {who}!'],
  sitter:['I’m cooked. Come through.','Legs are gone. Your turn!','Just a short one from me today.'],
  diesel:['Get on. I’ve got this one.','Tuck in, I’ll take a long one.'],
  gap:['Gap! Close it up!','Gap! Gap!','Don’t let that wheel go!'],
  back:['I’m back on.','Okay, I’m on. Barely.'],
  hole:['Hole left!','Hole right!','Glass! Stay left!','Bump!','Gravel right!','Stick! Watch it!','Crack in the road!'],
  bridge:['Bridge! Stay on the wheels!','Here’s our mountain! Up and over!'],
  car:['Car back!','Car back! Single up!'],
  clear:['Clear!','All clear.'],
  revenge:['Not this time! Not this time!','That one’s mine. We’re even.','Been waiting all week for that!'],
  dodge:['AGAIN? Come on!','Every single week…','Okay. Next Saturday. Mark it down.'],
  storm:['That sky’s getting dark…','Did anybody check the radar?','Storm’s building. Classic Florida.'],
  won:['Where did THAT come from?','Okay, okay. You got me.','Somebody had their coffee!'],
  chat:['Anybody else’s legs still asleep?','I said easy ride. Nobody listened.','New bar tape. That’s at least two watts.',
    'Coffee’s on whoever gets dropped.','Is it me or is this road uphill both ways?','My computer says I’m tired.',
    'Best part of the week, right here.','Watch out for squirrels. They never hold a line.'],
  festive:['These Santa hats are not aero.','My sleigh’s in the shop, so here I am.','I’m riding off Christmas dinner before I eat it.',
    'Whoever wins the next sprint gets the last cookie.','Merry Christmas, everybody!']
};
const saturdayClamp=(v,a,b)=>Math.max(a,Math.min(b,v));

class SaturdayRide {
  static neutralSpeed=7.6;           // 17 mph
  static exposure=.42;               // wind at rider height behind trees and houses, vs. the forecast at 10 m
  static chaseTime=70;               // seconds of holding the group's pace that catches the sleigh

  /* options: riders, routeLength (m, or Infinity), imperial, cars, festive, competitive, santaCaught,
     onCall({name,text,voice,priority}), onEvent(kind,data), random */
  constructor(options={}){
    this.o={riders:11,routeLength:Infinity,imperial:true,cars:true,festive:false,santaCaught:false,random:Math.random,...options};
    this.random=this.o.random;
    this.time=0;this.travelled=0;
    this.neutral=Math.min(1600,(Number.isFinite(this.o.routeLength) ? this.o.routeLength : 40000)*.04);
    this.offset=0;this.pull=0;this.bridge=0;this.waiting=false;this.dropped=null;
    this.head=0;this.cross=0;this.windState='';
    this.nextCar=150+this.random()*120;this.nextGap=260+this.random()*160;this.nextHole=70;this.nextChat=100+this.random()*60;
    this.quietUntil=0;this.bridgeAt=0;this.sprintsSeen=0;this.drops=0;this.turn=0;
    this.surge=null;this.car=null;this.sleigh=null;this.sleighTries=0;this.gapRider=null;
    this.points=0;
    // Who has done what today, for the season standings and the coffee stop.
    this.tally={};
    this.stats={surges:0,held:0,bridges:0,cars:0,gaps:0,wins:0,points:0,santa:false,front:0,drops:0};
    this.weather=null;this.chatUsed=new Set();
  }

  static names(count){return saturdayCast.slice(0,count).map(rider=>rider.name);}

  attach(session){
    this.session=session;
    session.director=this;
    const group=session.groups[0];
    group.bots.forEach((bot,i)=>{
      const who=saturdayCast[i%saturdayCast.length];
      Object.assign(bot,{name:who.name,cast:who,kick:who.kick,club:true,hat:this.o.festive,slack:0,
        leader:who.name===this.o.leader,
        sprintRole:who.type==='sprinter' ? 1 : who.type==='surger' ? 0 : who.type==='sitter' ? 1 : who.type==='cracker' ? 3 : 2});
    });
    // Someone you beat last time has been thinking about it all week.
    const angry=group.bots.find(bot=>bot.name===this.o.revenge);
    if(angry){angry.kick=angry.cast.kick+.09;angry.sprintRole=1;}
    for(const bot of group.bots)this.tally[bot.name]??={points:0,front:0,surges:0,cracks:0};
    this.sprintsSeen=session.stats.sprints.length;
    this.drops=session.stats.drops;
    if(this.gapRider)this.gapRider=null;
    this.newPull(group,true);
  }
  setWeather(weather){this.weather=weather;}
  get group(){return this.session.groups[0];}
  rider(type,except=null){
    const list=this.group.bots.filter(bot=>bot.cast.type===type && bot!==except);
    return list[Math.floor(this.random()*list.length)] ?? null;
  }
  anyone(except=null){
    const list=this.group.bots.filter(bot=>bot!==except && bot.cast.type!=='sitter');
    return list[Math.floor(this.random()*list.length)];
  }
  get front(){return this.group.bots.reduce((a,b)=>b.distance>a.distance ? b : a);}
  // A line for the moment, never the same one twice running.
  pick(kind){
    const list=saturdayLines[kind].filter(line=>line!==this.said?.[kind]);
    const line=list[Math.floor(this.random()*list.length)];
    (this.said??={})[kind]=line;
    return line;
  }

  // Somebody says something: over their head, on screen, and out loud if the ride's sounds are on.
  call(bot,text,{priority=1,signal=null,side=1}={}){
    bot??=this.group.bots[0];
    bot.talk=text;bot.talkUntil=performance.now()+4200;
    if(signal)bot.signalAsk={type:signal,side};
    this.quietUntil=this.time+(priority>1 ? 5 : 9);
    this.o.onCall?.({name:bot.name,text,voice:bot.cast.voice,priority});
  }

  // ---------- Hooks used by the group ----------
  get neutralNow(){return this.travelled<this.neutral;}
  paceOffset(group){return group===this.group ? this.offset : 0;}
  echelon(row){
    const push=Math.abs(this.cross);
    if(push<.75)return 0;
    const step=.24*Math.min(1,push/2.2);
    return this.cross>0 ? -Math.min(.6,row*step) : Math.min(.8,row*step);   // step out to the sheltered side
  }
  newPull(group,quiet=false){
    const s=this.session,base=s.config.pull;
    this.endSurge();
    this.pull=0;
    if(group===s.member && s.pulling){group.rotationAt=base;return;}
    // Two abreast, the stronger character of the front pair sets the tone.
    const mood=['surger','diesel','sitter'],rank=bot=>{const at=mood.indexOf(bot.cast.type);return at<0 ? 9 : at;};
    const pair=group.bots.filter(bot=>(bot.targetSlot ?? bot.slot)<s.columns);
    const leader=pair.sort((a,b)=>rank(a)-rank(b))[0];
    const cast=leader?.cast;
    if(!cast)return;
    group.rotationAt=Math.max(6,base*cast.pull);
    if(this.neutralNow)return;
    this.pull=cast.pace;
    if(quiet)return;
    if(cast.type==='surger' && (this.random()<.7 || this.promised)){
      this.promised=false;this.tally[leader.name].surges++;
      this.surge={who:leader,from:this.time};
      this.stats.surges++;
      this.call(this.anyone(leader),this.pick('surge').replace('{who}',leader.name.split(' ')[0]),{priority:2});
      this.o.onEvent?.('surge',{name:leader.name});
    }else{
      this.pull=Math.min(this.pull,.25);
      if(cast.type==='sitter' && this.random()<.6)this.call(leader,this.pick('sitter'));
      else if(cast.type==='diesel' && this.random()<.5)this.call(leader,this.pick('diesel'));
    }
  }
  endSurge(){
    if(!this.surge)return;
    if(this.session.member && this.time-this.surge.from>5)this.stats.held++;
    this.surge=null;
  }

  // ---------- The ride ----------
  step(dt,point,speed){
    const s=this.session,group=this.group;
    this.time+=dt;
    if(s.warmup)return;
    const wasNeutral=this.neutralNow;
    this.travelled+=speed*dt;
    this.wind(dt,point);
    const member=Boolean(s.member),racing=Boolean(group.sprint || s.activeSprint || s.sprint);
    const ahead=s.segments.find(item=>item.start>point.distance);
    const sprintSoon=ahead && ahead.start-point.distance<450;
    const calm=member && !racing && !group.regroup && !sprintSoon && !this.neutralNow && speed>3;
    if(!this.greeted && speed>2){this.greeted=true;this.greet();}
    if(wasNeutral && !this.neutralNow){
      this.call(this.rider('captain'),'That’s the neutral. Ride on!',{priority:2});
      this.o.onEvent?.('live',{});
      s.recovery=Math.max(s.recovery,15);          // nobody is dropped in the jump out of the neutral
      this.newPull(group,true);
    }
    this.fronts(dt);
    this.chase(dt,point,speed);
    this.standings();
    this.sprints(ahead,point);
    this.bridges(dt,point,calm);
    this.cars(dt,point,speed,member && !racing);
    this.gaps(dt,calm);
    this.santa(dt,calm,speed);
    this.rocketShow(dt,point,calm);
    this.stormTalk(calm);
    this.chatter(calm);
    // Everything that moves the pace, added up and eased in, never a jump.
    let want=0;
    if(this.neutralNow)want=Math.min(0,SaturdayRide.neutralSpeed-group.goal);
    else if(!racing && !group.regroup){
      want=this.pull+(this.bridge>0 ? .4 : 0)+(this.sleigh?.phase==='chase' ? .5 : 0)+(this.finale ? .3 : 0);
      want=Math.min(want,.9);
      want-=this.head>0 ? this.head*.32 : this.head*.22;
      if(s.member && s.pulling)want=Math.min(want,-this.head*.3);
    }
    if(this.waiting)want=-2.4;
    this.offset+=(want-this.offset)*(1-Math.exp(-dt*.7));
    if(!this.finale && Number.isFinite(this.o.routeLength) && this.o.routeLength>16000 && calm &&
      this.travelled>this.o.routeLength-8000 && this.travelled<this.o.routeLength-3000){
      this.finale=true;
      this.call(this.rider('diesel'),this.o.imperial ? 'Last five miles! Pace is going up!' : 'Last eight K! Pace is going up!',{priority:2});
    }
  }

  greet(){
    const w=this.weather,captain=this.rider('captain');
    let text=this.o.festive ? 'Merry Christmas! ' : 'Morning, everybody! ';
    if(w && Number.isFinite(w.temp)){
      text+=this.o.imperial ? Math.round(w.temp*9/5+32)+' degrees' : Math.round(w.temp)+' degrees';
      text+=w.wind>1.3 ? ', wind out of the '+SaturdayRide.compass(w.from)+' at '+Math.round(w.wind*(this.o.imperial ? 2.23694 : 3.6))+'. ' : ', hardly any wind. ';
    }
    this.call(captain,text+(this.o.greeting ? this.o.greeting+' ' : '')+'Easy roll-out, then we ride.',{priority:2});
  }
  static compass(from){return ['north','northeast','east','southeast','south','southwest','west','northwest'][Math.round((((from%360)+360)%360)/45)%8];}

  // Seconds on the front, yours and everyone else's.
  fronts(dt){
    const s=this.session;
    if(!s.member || this.neutralNow)return;
    if(s.pulling){this.stats.front+=dt;return;}
    for(const bot of this.group.bots)if(bot.targetSlot===0 && this.tally[bot.name])this.tally[bot.name].front+=dt;
  }
  // When the whole group is through a sprint, everyone gets their points: 5, 3, 2, then 1 each.
  standings(){
    const sprint=this.group.sprint;
    if(sprint){this.scoring=sprint;return;}
    const done=this.scoring;
    if(!done)return;
    this.scoring=null;
    const mine=this.session.stats.sprints.findLast?.(item=>item.name===done.name && !item.scored);
    const order=this.group.bots.filter(bot=>bot.finishKey===done.start).sort((a,b)=>a.finishAt-b.finishAt).map(bot=>bot.name);
    if(mine){mine.scored=true;order.splice(mine.place-1,0,'You');}
    order.forEach((name,i)=>{if(name!=='You' && this.tally[name])this.tally[name].points+=[5,3,2][i] ?? 1;});
    this.sprintsHeld=(this.sprintsHeld ?? 0)+1;
    this.lastSprint={name:done.name,order};
    this.o.onEvent?.('standings',this.lastSprint);
  }
  // The next rider or pair due on the front, and when.
  upNext(){
    const s=this.session,group=this.group;
    return {seconds:group.rotationAt,riders:group.bots.filter(bot=>bot.targetSlot>=s.columns && bot.targetSlot<s.columns*2),
      you:s.slot>=s.columns && s.slot<s.columns*2 && !s.config.sitIn};
  }

  // Real wind against the way the road is heading. The group shelters from it the way riders do.
  wind(dt,point){
    const w=this.weather;
    let head=0,cross=0;
    if(w?.wind>0){
      const heading=Math.atan2(-Math.sin(point.yaw),Math.cos(point.yaw)),angle=w.from*Math.PI/180-heading;
      const strength=Math.min(3.2,w.wind*SaturdayRide.exposure);
      head=strength*Math.cos(angle);cross=strength*Math.sin(angle);
    }
    const ease=1-Math.exp(-dt/5);
    this.head+=(head-this.head)*ease;this.cross+=(cross-this.cross)*ease;
    groupWind=this.head;
    const state=this.head>1.4 ? 'head' : this.head<-1.4 ? 'tail' : Math.abs(this.cross)>1.3 ? this.cross>0 ? 'right' : 'left' : '';
    if(state===this.windState){this.windFor=0;return;}
    this.windFor=(this.windFor ?? 0)+dt;
    if(this.windFor<5)return;
    this.windState=state;this.windFor=0;
    this.o.onEvent?.('wind',{state,head:this.head,cross:this.cross});
    if(!state || this.neutralNow || this.time<this.quietUntil || this.time<(this.windTalk ?? 0))return;
    this.windTalk=this.time+120;
    this.call(this.anyone(),{head:'Headwind! Stay tucked in!',tail:'Tailwind! Enjoy it!',
      right:'Crosswind from the right! Slide left for shelter!',left:'Crosswind from the left! Slide right for shelter!'}[state]);
  }

  // Dropped: the group knows, a friendly one sits up, and you're back in as soon as you reach the wheel.
  chase(dt,point,speed){
    const s=this.session,group=this.group;
    if(s.stats.drops>this.drops){
      this.drops=s.stats.drops;this.stats.drops++;
      this.dropped={at:this.time};this.endSurge();this.leaveSleigh();
      this.o.onEvent?.('dropped',{wait:s.config.policy!=='competitive'});
    }
    if(s.member){
      if(this.dropped){
        this.dropped=null;this.waiting=false;
        this.call(this.rider('captain'),'There you are! Get on a wheel.',{priority:2});
        this.o.onEvent?.('back',{});
      }
      return;
    }
    if(!this.dropped){this.waiting=false;return;}
    const gap=s.gap(s.rear(group),point),off=this.time-this.dropped.at;
    const waits=s.config.policy!=='competitive';
    if(waits && !this.waiting && off>12){this.waiting=true;this.call(this.rider('captain'),'Rider off the back! Soft pedal!',{priority:2});}
    if(gap>=1 && gap<11 && speed>2 && speed>group.speed-1.5)s.latch(group);
    else if(waits && off>150 && speed>2){          // nobody gets left behind on a friendly ride
      s.summon(group.mph);
    }
  }

  sprints(ahead,point){
    const s=this.session;
    if(ahead && ahead!==this.calledSprint && ahead.start-point.distance<600 && ahead.start-point.distance>120 && s.member){
      this.calledSprint=ahead;
      this.call(this.rider('sprinter'),'Sprint coming up! '+ahead.name.replace(/ Sprint$/,'')+'!',{priority:2});
    }
    while(this.sprintsSeen<s.stats.sprints.length){
      const result=s.stats.sprints[this.sprintsSeen++];
      const points=[5,3,2][result.place-1] ?? 1;
      this.points+=points;this.stats.points=this.points;
      const angry=this.group.bots.find(bot=>bot.name===this.o.revenge);
      const beaten=angry && !(angry.finishKey===ahead?.start) && !(angry.finishAt<s.time-.2);
      if(result.place===1){
        this.stats.wins++;
        if(angry && !this.answered){this.answered=true;this.call(angry,this.pick('dodge'),{priority:2});}
        else this.call(this.rider('sprinter'),this.pick('won'),{priority:2});
      }else if(angry && !beaten && !this.answered){this.answered=true;this.call(angry,this.pick('revenge'),{priority:2});}
      else this.call(this.rider('captain'),'Nice one. Regroup!',{priority:2});
      this.o.onEvent?.('sprint',{...result,points,total:this.points});
      this.calledSprint=null;
    }
  }

  bridges(dt,point,calm){
    this.bridge=Math.max(0,this.bridge-dt);
    const s=this.session,grade=s.smoothGrade ?? 0;
    if(calm && grade>.016 && this.time>this.bridgeAt){
      this.bridgeAt=this.time+100;this.bridge=16;this.stats.bridges++;
      this.call(this.rider('climber'),this.pick('bridge'),{priority:2});
    }
  }

  // A car comes by about every few minutes: called from the back, everyone tucks in, then it passes.
  cars(dt,point,speed,clear){
    const car=this.car;
    if(car){
      car.time+=dt;
      car.ahead+=(car.speed-speed)*dt;
      if(!car.passed && car.ahead>14){car.passed=true;this.o.onEvent?.('car-passed',{});}
      if(car.ahead>190 || car.time>45){this.car=null;this.nextCar=this.time+130+this.random()*200;}
      this.group.tuck=car.ahead<45;
      return;
    }
    this.group.tuck=false;
    if(!this.o.cars || !clear || this.time<this.nextCar || speed<4 || (point.width ?? 7)<5.6 ||
      this.sleigh?.phase==='chase')return;
    this.stats.cars++;
    this.car={ahead:-85,speed:speed+9+this.random()*3,time:0,kind:Math.floor(this.random()*3),color:Math.floor(this.random()*6)};
    const last=this.group.bots.reduce((a,b)=>b.distance<a.distance ? b : a);
    this.call(last,this.pick('car'),{priority:2});
    this.o.onEvent?.('car',{});
  }

  // Someone can't hold the wheel in front, swings out and slides to the back. If they were ahead of
  // you, there's a hole to close.
  gaps(dt,calm){
    const s=this.session,group=this.group,off=this.gapRider;
    if(off){
      off.time+=dt;
      off.bot.slack=off.time<7 ? Math.min(8,off.bot.slack+dt*1.6) : Math.max(0,off.bot.slack-dt*.75);
      if(group.sprint || !s.member)off.bot.slack=0;
      if(off.time>7 && off.bot.slack<=0){
        this.gapRider=null;
        if(s.member && !group.sprint)this.call(off.bot,this.pick('back'));
      }
      return;
    }
    if(!calm || this.time<this.nextGap || this.time<this.quietUntil || s.config.sitIn || s.rolling || s.pulling || this.car ||
      group.rotationAt<Math.min(16,s.config.pull*.5))return;
    const tired=group.bots.filter(bot=>['cracker','sitter','talker','sprinter'].includes(bot.cast.type) && bot!==this.lastGap && bot.targetSlot>=s.columns)
      .sort((a,b)=>(a.cast.type==='cracker' ? 0 : 1)-(b.cast.type==='cracker' ? 0 : 1) || this.random()-.5);
    // Riders just ahead of you make it your problem, which is the point.
    const bot=tired.find(item=>item.targetSlot<s.slot && (s.slot-item.targetSlot)%s.columns===0) ?? tired[0];
    this.nextGap=this.time+(Math.abs(this.cross)>1.3 ? 150 : 240)+this.random()*160;
    if(!bot || !s.slip(bot))return;
    this.stats.gaps++;this.lastGap=bot;this.tally[bot.name].cracks++;
    this.gapRider={bot,time:0};
    this.call(this.anyone(bot),this.pick('gap'),{priority:2});
    this.o.onEvent?.('gap',{name:bot.name});
  }
  // A rider who has drifted off the back holds the next change of leader until they're on again.
  get holdRotation(){return Boolean(this.gapRider);}

  // December only: Santa's sleigh on the road ahead. Hold the group's pace and you reel it in.
  santa(dt,calm,speed){
    const s=this.session,sleigh=this.sleigh;
    if(!sleigh){
      if(!this.o.festive || this.stats.santa || this.sleighTries>1 || !calm || this.car || this.gapRider || this.time<this.quietUntil)return;
      const due=Math.min(600,Number.isFinite(this.o.routeLength) ? Math.max(200,this.o.routeLength/9.4*.2) : 600);
      if(this.time<(this.sleighAt ?? due))return;
      this.sleigh={phase:'chase',progress:0,ahead:95,lift:0,time:0};
      this.sleighTries++;
      this.call(this.anyone(),'Is that SANTA? Go, go, go!',{priority:3});
      this.o.onEvent?.('santa',{});
      return;
    }
    sleigh.time+=dt;
    if(sleigh.phase==='chase'){
      const holding=s.member && s.efficiency!=='low';
      if(!calm && !s.member){this.leaveSleigh();return;}
      sleigh.holding=holding;
      sleigh.progress=saturdayClamp(sleigh.progress+(holding ? dt : -dt*.6)/SaturdayRide.chaseTime,0,1);
      const want=95-83*sleigh.progress;
      sleigh.ahead+=(want-sleigh.ahead)*(1-Math.exp(-dt*.8));
      this.o.onEvent?.('santa-progress',{progress:sleigh.progress,holding});
      if(sleigh.progress>=1){
        sleigh.phase='caught';sleigh.time=0;this.stats.santa=true;
        this.call(this.anyone(),'We caught Santa! We actually caught Santa!',{priority:3});
        this.o.onEvent?.('santa-caught',{});
      }else if(sleigh.time>170)this.leaveSleigh();
    }else{
      // Up and away over the trees.
      sleigh.lift+=dt*(1+sleigh.time*.9);
      sleigh.ahead+=dt*(5+sleigh.time*3);
      if(sleigh.time>11)this.sleigh=null;
    }
  }
  leaveSleigh(){
    if(this.sleigh?.phase!=='chase')return;
    this.sleigh.phase='away';this.sleigh.time=0;
    this.sleighAt=this.time+480;
    this.o.onEvent?.('santa-away',{again:this.sleighTries<2});
  }

  // One launch from the Cape per ride, when the road happens to face it. o.pad = {bearing} from here.
  rocketShow(dt,point,calm){
    if(this.rocket){
      const low=this.rocket.t<42;
      this.rocket.t+=dt;
      if(low && this.rocket.t>=42)this.o.onEvent?.('rocket',{});   // clear of the trees: worth filming
      if(this.rocket.t>172)this.rocket=null;
      return;
    }
    if(!this.o.pad || this.rocketDone || !calm || this.car || this.sleigh || this.gapRider || this.time<(this.rocketAt??=1080+this.random()*600) || this.time<this.quietUntil)return;
    const heading=Math.atan2(-Math.sin(point.yaw),Math.cos(point.yaw))*180/Math.PI;
    const side=((this.o.pad.bearing-heading+540)%360)-180;
    if(Math.abs(side)>38)return;                    // wait until you'd actually see it
    this.rocketDone=true;
    this.rocket={t:0,bearing:this.o.pad.bearing};
    this.call(this.rider('talker'),(Math.abs(side)<9 ? 'Straight ahead! ' : side<0 ? 'Look left! ' : 'Look right! ')+'Rocket going up at the Cape!',{priority:3});
  }
  // `storm` is kept up to date by ride.js when the sky is set to a summer afternoon.
  stormTalk(calm){
    const storm=this.storm;
    if(!storm)return;
    if(calm && storm.level>.5 && !this.stormSeen && this.time>this.quietUntil){this.stormSeen=true;this.call(this.anyone(),this.pick('storm'),{priority:1});}
    if(storm.over>.15 && !this.stormHit){this.stormHit=true;this.call(this.rider('captain'),'Here it comes! Lights on, hold your line!',{priority:2});this.o.onEvent?.('storm',{});}
    if(storm.passed && !this.stormOver && this.time>this.quietUntil){this.stormOver=true;this.call(this.anyone(),'And it’s gone. Twenty minutes, every single day.',{priority:0});}
  }

  chatter(calm){
    const front=this.front;
    if(calm && front.turnSide && front.turnSide!==this.turn && this.time>this.quietUntil-4 && this.time>(this.turnAt ?? 0)){
      this.turnAt=this.time+25;
      this.call(front,front.turnSide<0 ? 'Left turn!' : 'Right turn!');
    }
    this.turn=front.turnSide ?? 0;
    if(!calm || this.car || this.gapRider || this.time<this.quietUntil)return;
    if(this.time>this.nextHole && !this.session.pulling){
      this.nextHole=this.time+80+this.random()*110;
      const text=this.pick('hole');
      this.call(front,text,{signal:'point',side:text==='Hole left!' ? -1 : 1});
    }else if(this.time>this.nextChat){
      this.nextChat=this.time+140+this.random()*150;
      const pool=[...(this.o.festive ? saturdayLines.festive : []),...saturdayLines.chat].filter(line=>!this.chatUsed.has(line));
      if(!pool.length)return;
      const line=pool[Math.floor(this.random()*pool.length)];
      this.chatUsed.add(line);
      this.call(this.random()<.5 ? this.rider('talker') : this.anyone(),line,{priority:0});
    }
  }
}

// A planned route (earth-graph.js roads) as the plain legs saturdaySprints() wants. Riding cuts each
// corner a little, so the distances allow for that.
function saturdayLegs(itinerary){
  const yaw=(edge,from,to)=>{const a=edge.at(from),b=edge.at(to);return Math.atan2(a[0]-b[0],a[1]-b[1]);};
  const turn=(a,b)=>Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
  let before=null;
  return itinerary.edges.map((edge,i)=>{
    const start=i ? 0 : itinerary.offset ?? 0,end=i===itinerary.edges.length-1 && itinerary.end ? itinerary.end : edge.length;
    const span=Math.min(6,edge.length/3),from=yaw(edge,start,start+span),to=yaw(edge,end-span,end);
    let bend=turn(from,to),length=Math.max(0,end-start);
    for(let d=start+40;d<end-40;d+=40)bend=Math.max(bend,turn(from,yaw(edge,d,d+span)));
    if(before!==null)length=Math.max(0,length-12*(1-Math.cos(turn(before,from)/2))*.65);
    before=to;
    return {length,name:(edge.road.name || '').split(';')[0].trim(),from,to,bend};
  });
}

/* Sprints for real-road routes that don't have their own: a straight, uninterrupted 350 m on a named
   road, every few miles. `legs` is the route in order: {length, name, way, points:[yaw,...]}. */
function saturdaySprints(legs,{every=8000,length=350,first=6000}={}){
  const runs=[];
  let at=0;
  for(const leg of legs){
    const last=runs.at(-1);
    if(last && leg.name && last.name===leg.name && Math.abs(Math.atan2(Math.sin(leg.from-last.to),Math.cos(leg.from-last.to)))<.2 && leg.bend<.2){
      last.length+=leg.length;last.to=leg.to;
    }else runs.push({start:at,length:leg.length,name:leg.bend<.2 ? leg.name : '',from:leg.from,to:leg.to});
    at+=leg.length;
  }
  const found=[];
  let next=first;
  for(const run of runs){
    if(!run.name || run.length<length+260)continue;
    const start=Math.max(run.start+180,next),finish=start+length;
    if(finish>run.start+run.length-80 || finish>at-1500)continue;
    found.push({id:'saturday-'+run.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+Math.round(start/100),name:run.name+' Sprint',start,finish,length});
    next=finish+every;
  }
  return found;
}
