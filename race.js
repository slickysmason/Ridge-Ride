'use strict';

// Race mode: an AI peloton that races you on a crit loop or a road stage.
// Riders ride in packs. A pack moves at the speed its front can hold; everyone behind the front sits
// in the draft and pays only what their place in the bunch costs. A rider who can't pay that is
// dropped and rides alone. Attacks leave the pack and form breaks; bigger groups chase them down.
// In the last few hundred metres the pack breaks up and every rider sprints on their own.
// Every rider has an FTP (cp), a reserve above it (W′, refilled when riding below FTP) and a sprint.
const raceTeams=[
  ['Ridgeline Racing',0xd8ee9d],['Harbor Light',0x3b82f6],['Orange Grove CC',0xf97316],['Coquina Velo',0xe2577f],
  ['Spanish Moss',0x22c55e],['Lake Dora Wheelmen',0x8b5cf6],['Palmetto Pro',0xfacc15],['Atlantic Tide',0x06b6d4],
  ['Cypress Works',0xef4444],['Gator Country',0xb0bec5],['Seminole Sport',0xf472b6],['Indian River',0x14b8a6]
];
const raceFirst=['Luca','Mateo','Owen','Theo','Jonas','Rafael','Elias','Noah','Felix','Hugo','Milo','Kai','Diego','Anton','Silas','Nico',
  'Emil','Jules','Bruno','Tomas','Ivan','Pablo','Oscar','Remy','Lars','Marco','Ezra','Dante','Leon','Victor','Aksel','Sami'];
const raceLast=['Varga','Lindqvist','Moreau','Castell','Brandt','Okafor','Rossi','Haugen','Delacroix','Novak','Ibarra','Kowal','Ferreira',
  'Strand','Mertens','Abara','Lucero','Sato','Vidal','Holm','Duarte','Kessler','Ancel','Torvik','Barbosa','Renner','Ostrowski','Calder'];
const raceLevels={
  easy:{label:'Club',scale:.86,note:'A step below your FTP'},
  even:{label:'Matched',scale:1,note:'Riders around your FTP'},
  hard:{label:'Elite',scale:1.12,note:'A step above your FTP'},
  pro:{label:'Pro',scale:1.3,note:'Hang on if you can'}
};

function raceRandom(seed){
  let s=seed>>>0 || 1;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}

class RaceSession{
  static cornerGrip=1.3;
  constructor({ride,riders=50,ftp=230,kg=75,level='even',distance,laps=1,lapLength=distance,name='Race',kind='crit',seed=Date.now(),
    fieldWkg=null,roster=null,team=null}){
    this.ride=ride;
    this.name=name;
    this.kind=kind;
    this.laps=laps;
    this.lapLength=lapLength;
    this.start=ride.distance;
    // Where the course ends, measured the same way the riders measure it.
    const probe=ride.fork();
    for(let i=0;i<4000 && !probe.arrived;i++){const before=probe.distance;probe.advance(5000);if(probe.distance===before)break;}
    this.finish=Math.min(this.start+distance,probe.distance-.5);
    this.length=this.finish-this.start;
    this.time=0;
    this.level=raceLevels[level] ? level : 'even';
    this.results=[];
    this.feed=[];
    this.finished=false;
    this.playerFinish=null;
    this.random=raceRandom(seed);
    this.nextAttack=75+this.random()*60;
    this.player={you:true,name:'You',team:team?.name ?? raceTeams[0][0],color:team?.color ?? raceTeams[0][1],distance:this.start,speed:0,lane:0};
    // Career races set the field's strength directly (W/kg); otherwise it's relative to your FTP.
    const rnd=this.random, wkg=fieldWkg ?? ftp/Math.max(40,kg), scale=fieldWkg ? 1 : raceLevels[this.level].scale;
    const count=Math.max(4,Math.min(120,riders))-1;
    const used=new Set();
    this.bots=Array.from({length:count},(_,i)=>{
      // A spread around the chosen level: most near it, a few stronger and weaker.
      // Career riders bring their own name, team, build and talent.
      const known=roster?.[i];
      const z=known?.z ?? (rnd()+rnd()+rnd()-1.5)*1.25;
      const botKg=known?.kg ?? Math.round(58+rnd()*24);
      const type=known?.type ?? (rnd()<.25 ? 'sprinter' : rnd()<.4 ? 'climber' : 'rouleur');
      const cp=Math.max(110,wkg*scale*(1+z*.08)*botKg)*(type==='climber' ? 1.02 : type==='sprinter' ? .97 : 1);
      const team=known ? [known.team,known.color] : raceTeams[1+i%(raceTeams.length-1)];
      // Stage races: the leaders wear their jerseys.
      const jersey=known?.jersey ?? null;
      let name=known?.name;
      if(!name){
        do name=raceFirst[Math.floor(rnd()*raceFirst.length)]+' '+raceLast[Math.floor(rnd()*raceLast.length)];while(used.has(name) && used.size<800);
      }
      used.add(name);
      const wprime=(type==='sprinter' ? 21000 : type==='climber' ? 15000 : 18000)*(.85+rnd()*.3)*botKg/70;
      return {race:true,number:i+1,name,team:team[0],groupColor:jersey ? ({yellow:0xffd21f,green:0x22c55e,kom:0xf4f4f4})[jersey] : team[1],jersey,type,kg:botKg,cp,rival:Boolean(known?.rival),mate:Boolean(known?.mate),id:known?.id,
        nemesis:known?.nemesis ?? null,
        wprime,wbal:wprime,sprint:botKg*(type==='sprinter' ? 17 : type==='climber' ? 12 : 14.5)*(.9+rnd()*.2),
        aggression:.3+rnd()*.7,sprintFrom:type==='sprinter' ? 200+rnd()*90 : 240+rnd()*160,
        lane:0,laneGoal:0,speed:0,phase:rnd()*6,path:null,distance:this.start,finishTime:null,power:0,pack:null,jitter:rnd()};
    });
    // Grid: rows across the road ahead of you; you start at the back.
    const width=Math.max(4,ride.pose().width-1.8), columns=this.columns(width);
    this.bots.forEach((bot,i)=>{
      const row=Math.floor(i/columns),column=i%columns;
      bot.lane=bot.laneGoal=(column-(columns-1)/2)*Math.min(1.05,width/columns);
      bot.path=ride.fork();
      bot.path.advance(3+(Math.ceil(count/columns)-row)*1.9);
      bot.distance=bot.path.distance;
    });
    this.packs=[this.makePack([...this.bots].sort((a,b)=>b.distance-a.distance),'bunch')];
    // Team tactics, set by the coach: who leads (you, or a teammate you ride for).
    this.youLead=false;this.leaderBot=null;this.awaySince=null;
    this.order=[...this.bots,this.player].sort((a,b)=>b.distance-a.distance);
    // Your nemesis (career.js) turns up with a plan made from how you beat him last time.
    this.nemesis=this.bots.find(bot=>bot.nemesis) ?? null;
    if(this.nemesis?.nemesis.plan==='sprint'){this.nemesis.sprint*=1.08;this.nemesis.sprintFrom+=45;}
    if(this.nemesis?.nemesis.plan==='climb')this.nemesis.cp*=1.025;
  }
  columns(width){return Math.max(2,Math.min(6,Math.floor(width/1.05)));}
  makePack(riders,kind,speed=0){
    const pack={riders,kind,speed,until:0,rotate:0,attackPower:0};
    for(const rider of riders)rider.pack=pack;
    return pack;
  }
  togo(distance){return Math.max(0,this.finish-distance);}
  lap(distance){return Math.min(this.laps,1+Math.floor(Math.max(0,distance-this.start)/Math.max(1,this.lapLength)));}
  tag(rider){return rider.rival ? rider.name+' (rival)' : rider.name;}
  // Where each rival is relative to you: metres (+ ahead), seconds and whether they've finished.
  rivals(){
    const you=this.player, pace=Math.max(4,you.speed||0);
    return this.bots.filter(bot=>bot.rival).map(bot=>{
      const done=this.results.findIndex(r=>r.bot===bot);
      return {name:bot.name,team:bot.team,gap:bot.distance-you.distance,seconds:(bot.distance-you.distance)/pace,place:done<0 ? null : done+1,dropped:Boolean(bot.gone)};
    });
  }
  say(text){this.feed.unshift({text,at:this.time});this.feed.length=Math.min(this.feed.length,6);}
  ceiling(bot){
    const reserve=Math.max(0,bot.wbal);
    const sprint=bot.sprint*(bot.ledOut ? 1.1 : 1);
    return reserve>0 ? Math.min(sprint,bot.cp+reserve/30) : bot.cp*.97;
  }
  spend(bot,power,dt){
    bot.power=power;
    if(power>bot.cp)bot.wbal-=(power-bot.cp)*dt;
    else bot.wbal=Math.min(bot.wprime,bot.wbal+(bot.cp-power)*dt*.55);
  }

  // ---------- Your side ----------
  shelter(distance,lane,exclude){
    let best=0,count=0;
    for(const other of this.order){
      if(other===exclude || other.gone)continue;
      const gap=other.distance-distance;
      if(gap<=.4 || gap>14)continue;
      const lateral=other.lane-lane;
      best=Math.max(best,groupWheelShelter(gap,lateral));
      if(Math.abs(lateral)<2.6)count++;
    }
    return Math.min(.52,.34*best+.03*Math.min(count,6)*Math.min(1,best+.4));
  }
  // Inside a bunch you get the same shelter the bots in that spot get: the deeper you are, the more
  // (wheel-perfect or not). Without this you needed more watts than the riders beside you.
  packDraft(lane){
    const you=this.player;
    if(this.playerFinish!==null)return 0;
    for(const pack of this.packs){
      if(pack.riders.length<3)continue;
      let hi=-Infinity,lo=Infinity;
      for(const rider of pack.riders){hi=Math.max(hi,rider.distance);lo=Math.min(lo,rider.distance);}
      if(you.distance>hi-.6 || you.distance<lo-4)continue;
      const ahead=pack.riders.filter(rider=>rider.distance>you.distance+.3).length;
      if(!ahead)return 0;
      const row=this.wedge(ahead,this.columns(Math.max(3,(this.ride.pose?.().width ?? 7)-1.8))).row;
      let draft=Math.min(.5,.32+.04*row);
      // Right behind someone gets the full amount; out on the edge of the bunch a bit less.
      const covered=pack.riders.some(rider=>{const gap=rider.distance-you.distance;return gap>.3 && gap<6 && Math.abs(rider.lane-lane)<1.7;});
      if(!covered)draft*=.8;
      return draft;
    }
    return 0;
  }
  // The bunch's shape: one or two on the front, widening behind like a wedge, up to the road's width.
  wedge(slot,columns){
    let row=0,start=0;
    for(;;){
      const size=Math.min(columns,row+1);
      if(slot<start+size)return {row,column:slot-start,lineup:size};
      start+=size;row++;
      if(row>400)return {row,column:0,lineup:1};
    }
  }
  laneFree(distance,lane){
    let room=40;
    for(const other of this.order){
      if(other.you || other.gone)continue;
      const gap=other.distance-distance;
      if(gap<-2.5 || gap>room)continue;
      if(Math.abs(other.lane-lane)<.8)room=Math.min(room,Math.max(0,gap));
    }
    return room;
  }
  plan(point,speed,lane){
    const draft=this.shelter(this.player.distance,lane,this.player);
    const limit=Math.max(0,(point.width-1.65)*.5);
    let target=lane;
    // Closing on a rider in your line: move across to the side with room.
    if(this.laneFree(this.player.distance,lane)<4.5 && speed>4){
      const options=[-1.1,1.1,-2.2,2.2].map(step=>Math.max(-limit,Math.min(limit,lane+step)));
      target=options.reduce((best,option)=>this.laneFree(this.player.distance,option)>this.laneFree(this.player.distance,best) ? option : best,lane);
    }
    // No blocking: put the power down and you move up; riders ahead slide aside, as in Zwift.
    const cap=this.ride.cornerLimit()*RaceSession.cornerGrip;
    return {draft:Math.max(draft,this.packDraft(lane)),lane:target,race:true,limit:cap};
  }

  // ---------- The race ----------
  step(dt,playerPoint,playerSpeed,playerLane){
    if(!dt)return;
    this.pending=(this.pending ?? 0)+dt;
    if(this.pending<.05)return;
    dt=this.pending;this.pending=0;
    this.time+=dt;
    Object.assign(this.player,{distance:this.ride.distance,speed:playerSpeed,lane:playerLane});
    if(this.time>this.nextAttack)this.attack();
    this.nemesisMove();
    // Packs front first.
    this.packs=this.packs.filter(pack=>pack.riders.length);
    // Packs keep their own formation order (who's on the front, who's behind whom); re-sorting by
    // distance every step undid every rotation and made riders stall and lurch.
    this.packs.sort((a,b)=>b.riders[0].distance-a.riders[0].distance);
    const ahead=[];
    for(const pack of this.packs){this.ridePack(pack,dt,ahead);if(pack.riders.length)ahead.push(pack);}
    for(const bot of this.bots)if(!bot.pack && !bot.gone)this.rideAlone(bot,dt);
    this.merge();
    this.teamwork(dt);
    this.climbPoints();
    this.order=[...this.bots.filter(bot=>!bot.gone),this.player].sort((a,b)=>b.distance-a.distance);
    if(this.player.distance>=this.finish && this.playerFinish===null){
      this.playerFinish=this.time;
      this.results.push({you:true,name:'You',team:this.player.team,time:this.time});
    }
    if(!this.finished && this.results.length===this.bots.length+1)this.finished=true;
  }
  // Riding for your leader: right in front of him in the last 800 m is a leadout (a stronger sprint);
  // just in front of him anywhere is shelter (handled in the pack). Off the front alone: the bunch will chase.
  teamwork(dt){
    const you=this.player, leader=this.leaderBot;
    // Your leader on your wheel for a couple of seconds starts following you: where you go, he goes.
    if(leader && this.playerFinish===null && leader.finishTime===null){
      const gap=you.distance-leader.distance;
      const behind=gap>.3 && gap<6 && Math.abs(you.lane-leader.lane)<1.5;
      leader.onWheel=behind ? (leader.onWheel ?? 0)+dt : 0;
      if(leader.onWheel>2)leader.follow=true;
      if(gap>9 || gap<-1.5)leader.follow=false;
      if(leader.follow && you.leaderRelease)leader.follow=false;
      // You've jumped out of the bunch with him on your wheel: he comes with you.
      if(leader.follow && leader.pack && you.distance>leader.pack.riders[0].distance+1.5){
        const pack=leader.pack;pack.riders.splice(pack.riders.indexOf(leader),1);leader.pack=null;leader.dropped=false;
      }
    }else if(leader)leader.follow=false;
    if(leader && !leader.ledOut && this.playerFinish===null){
      const gap=you.distance-leader.distance, togo=this.togo(leader.distance);
      if(togo<800 && togo>150 && gap>.3 && gap<6 && Math.abs(you.lane-leader.lane)<1.2){
        leader.leadout=(leader.leadout ?? 0)+1;
        if(leader.leadout>40){leader.ledOut=true;leader.wbal=Math.min(leader.wprime,leader.wbal+leader.wprime*.15);this.say(leader.name+' is on your wheel — perfect leadout');}
      }
    }
    const front=this.packs.find(p=>p.kind==='bunch')?.riders[0];
    const clear=front && you.distance-front.distance>35 && this.playerFinish===null;
    if(clear && this.awaySince===null){this.awaySince=this.time;this.youChaseFrom=this.time+15+this.random()*30;}
    if(!clear)this.awaySince=null;
  }
  // Stage races: who crosses the top of each categorised climb first.
  climbPoints(){
    for(const mark of this.komMarks ?? []){
      if(mark.order.length>=mark.points.length)continue;
      const over=[...this.bots.filter(b=>!b.gone),this.player].filter(r=>r.distance>=mark.at && !mark.order.includes(r))
        .sort((a,b)=>b.distance-a.distance);
      for(const rider of over){
        if(mark.order.length>=mark.points.length)break;
        mark.order.push(rider);
        if(mark.order.length===1)this.say((rider.you ? 'You take' : this.tag(rider)+' takes')+' the '+mark.cat+' climb'+(mark.summit ? ' and double points' : '')+': '+mark.points[0]+' pts');
      }
    }
  }
  sheltering(rider){
    const you=this.player;
    if(rider!==this.leaderBot || this.playerFinish!==null)return false;
    const gap=you.distance-rider.distance;
    const yes=gap>.3 && gap<4.5 && Math.abs(you.lane-rider.lane)<1.1;
    if(yes)rider.shelteredAt=this.time;
    return yes;
  }
  // What the front of a pack rides, as a share of its riders' FTP.
  effort(pack,grade,ahead){
    const front=pack.riders[0], progress=1-this.togo(front.distance)/this.length;
    if(pack.kind==='attack')return pack.attackPower;
    let factor=pack.kind==='break' ? .95 : this.kind==='crit' ? .95 : .84;
    if(this.time<30)factor=.75;
    if(grade>.025)factor=Math.max(factor,.92+Math.min(.12,(grade-.025)*2));
    if(pack.kind!=='break' && progress>.8)factor=Math.max(factor,.99);
    // Chase anything smaller up the road; the gap and the finish decide how hard.
    if(pack.kind!=='break' && this.time>30){
      const up=ahead.reduce((sum,other)=>sum+other.riders.length,0), lead=ahead[0];
      // A fresh break gets some rope before the teams organise a chase.
      if(lead && up<pack.riders.length && this.time>(lead.chaseFrom ?? 0)){
        const gap=(lead.riders[0].distance-front.distance)/Math.max(5,pack.speed);
        if(gap<150)factor=Math.max(factor,Math.min(1.14,.96+progress*.14+Math.min(.06,gap/250)));
      }
    }
    // You off the front on your own: after a short delay the bunch chases you like any break.
    if(pack.kind==='bunch' && this.awaySince!==null && this.time>this.youChaseFrom){
      const gap=(this.player.distance-front.distance)/Math.max(5,pack.speed);
      factor=Math.max(factor,Math.min(1.12,.96+progress*.14+Math.min(.06,gap/250)));
    }
    // Your team rides for you: with teammates in your bunch, any move without one of them gets chased at once.
    if(this.youLead && pack.kind==='bunch' && pack.riders.some(r=>r.mate) && ahead[0] && !ahead[0].riders.some(r=>r.mate)){
      const gap=(ahead[0].riders[0].distance-front.distance)/Math.max(5,pack.speed);
      if(gap<150)factor=Math.max(factor,Math.min(1.14,1+progress*.1));
    }
    // You on the front or just off it: the bunch rides with you (it won't let you go easily).
    const you=this.player.distance-front.distance;
    if(pack.kind==='bunch' && you>0 && you<35 && this.playerFinish===null){
      const needed=groupPower(this.player.speed+Math.min(1.2,you*.06),grade,74+8,.1);
      factor=Math.max(factor,Math.min(1.25,needed/this.frontPower(pack)));
    }
    return factor;
  }
  frontPower(pack){
    // The strongest half share the work on the front.
    const cps=pack.riders.map(r=>r.cp).sort((a,b)=>b-a).slice(0,Math.max(1,Math.ceil(pack.riders.length/2)));
    return cps.reduce((s,v)=>s+v,0)/cps.length;
  }
  ridePack(pack,dt,ahead){
    const front=pack.riders[0], point=front.path.pose(), grade=point.grade ?? 0;
    const width=Math.max(3,point.width-1.8), columns=this.columns(width);
    const togo=this.togo(front.distance);
    // Last few hundred metres: everyone for themselves.
    if(togo<300 && pack.kind!=='attack'){
      for(const rider of pack.riders){rider.pack=null;rider.speed=pack.speed;}
      pack.riders=[];
      return;
    }
    if(pack.kind==='attack' && this.time>pack.until){pack.kind='break';this.say((pack.riders.length>1 ? pack.riders.length+' riders'+(pack.riders.some(r=>r.rival) ? ' incl. '+pack.riders.filter(r=>r.rival).map(r=>r.name.split(' ')[1]).join(' and ') : '') : this.tag(front))+' clear in a break');}
    const mass=pack.riders.reduce((s,r)=>s+r.kg,0)/pack.riders.length+8;
    const share=pack.riders.length>1 ? Math.min(.18,.05*pack.riders.length) : 0;
    const power=this.frontPower(pack)*this.effort(pack,grade,ahead);
    let speed=groupRoll(pack.speed,power,grade,mass,dt,share);
    speed=Math.min(speed,front.path.cornerLimit()*RaceSession.cornerGrip);
    const accel=(speed-pack.speed)/dt;
    pack.speed=speed;
    // Rotation: small groups ride through and off; in the bunch the order churns.
    // Calm, gradual changes: a small group rolls through; in the bunch now and then one rider eases
    // back from the front and another works his way up a couple of rows.
    pack.rotate+=dt;
    if(pack.rotate>(pack.riders.length<=12 ? 10 : 9) && pack.riders.length>1){
      pack.rotate=0;
      if(pack.riders.length<=12)pack.riders.push(pack.riders.shift());
      else{
        const from=Math.floor(this.random()*Math.min(2,pack.riders.length));
        const to=Math.min(pack.riders.length-1,from+3+Math.floor(this.random()*4));
        const [rider]=pack.riders.splice(from,1);pack.riders.splice(to,0,rider);
        const mover=Math.floor(6+this.random()*Math.max(1,pack.riders.length-6));
        if(mover<pack.riders.length){const [up]=pack.riders.splice(mover,1);pack.riders.splice(Math.max(2,mover-2-Math.floor(this.random()*3)),0,up);}
      }
    }
    // Your leadout train: in the last 2 km your teammates move to the front of the bunch.
    // (They ride up behind whoever is on the front, so the bunch never jumps.)
    if(this.youLead && pack.kind==='bunch' && togo<2000 && pack.riders.length>3){
      const head=pack.riders[0], mates=pack.riders.filter(r=>r.mate && r!==head);
      if(mates.length)pack.riders=[head,...mates,...pack.riders.filter(r=>!r.mate && r!==head)];
    }
    // Everyone pays for their place in the pack; whoever can't is dropped.
    const dropped=[];
    // You take up a place in the pack too: riders behind you slot in behind, nobody rides through you.
    const you=this.player;
    const youIn=this.playerFinish===null && you.distance<=front.distance+1.5 && you.distance>=pack.riders.at(-1).distance-3;
    const youSlot=youIn ? pack.riders.filter(rider=>rider.distance>you.distance).length : -1;
    pack.riders.forEach((rider,index)=>{
      const slot=youSlot>=0 && index>=youSlot ? index+1 : index;
      const {row,column,lineup}=this.wedge(slot,columns);
      let draft=pack.riders.length===1 ? 0 : row===0 ? share : Math.min(.5,.32+.04*row);
      const follower=youIn && rider.follow && rider===this.leaderBot;
      if(follower || youIn && this.sheltering(rider))draft=Math.min(.56,Math.max(draft,.3)+.12);
      // The back of the bunch brakes harder into corners and sprints harder out of them.
      const need=Math.max(0,groupPower(speed,grade,rider.kg+8,draft)+(rider.kg+8)*accel*speed*(1+row*.09));
      const can=this.ceiling(rider);
      if(need>can*1.02 && slot>0){dropped.push(rider);return;}
      this.spend(rider,Math.min(need,can),dt);
      // Place in the formation: rows behind the front, spread across the road.
      // Each rider keeps his own spot and a little personal offset, with a slow drift: a pack, not lines.
      const across=Math.min(1.05,width/Math.max(1,lineup));
      rider.laneGoal=(column-(lineup-1)/2)*across+(rider.jitter-.5)*.5+Math.sin(this.time*.045+rider.number*1.7)*.2;
      rider.slotOffset=row*1.85+(column%2)*.55+rider.jitter*.7;
      if(follower)rider.laneGoal=you.lane;
      // Riders make room for you, ahead of you too: put the power down and you move up through them.
      else if(youIn && Math.abs(rider.distance-you.distance)<2.4 && Math.abs(rider.laneGoal-you.lane)<.95)
        rider.laneGoal=you.lane+(rider.laneGoal>=you.lane ? 1 : -1)*1.05;
      const edge=Math.max(0,(point.width-1.65)*.5);
      rider.laneGoal=Math.max(-edge,Math.min(edge,rider.laneGoal));
    });
    for(const rider of dropped){
      pack.riders.splice(pack.riders.indexOf(rider),1);
      rider.pack=null;rider.speed=speed;rider.dropped=true;
    }
    if(!pack.riders.length)return;
    // Move: the front rides the road, the rest settle into their slots behind.
    const lead=pack.riders[0];
    const moved=lead.path.advance(speed*dt);
    this.settle(lead,moved/dt,dt);
    for(const rider of pack.riders.slice(1)){
      // Your leader on your wheel goes where you go, up through the bunch.
      const target=rider.follow && rider===this.leaderBot && youIn ? Math.min(lead.distance-.6,you.distance-1.9) : lead.distance-(rider.slotOffset ?? 2);
      const step=Math.max(Math.max(0,speed-1.4)*dt,Math.min((speed+2.2)*dt,speed*dt+(target-rider.distance)*Math.min(1,.9*dt)));
      this.settle(rider,rider.path.advance(step)/dt,dt);
    }
    this.finishLine([...pack.riders]);
  }
  settle(rider,speed,dt){
    rider.speed=speed;
    rider.distance=rider.path.distance;
    const before=rider.lane;
    rider.lane+=(rider.laneGoal-rider.lane)*(1-Math.exp(-dt*(rider.pack ? .8 : 1.4)));
    rider.laneRate=(rider.lane-before)/dt;
    rider.phase+=dt*Math.min(1,speed/2.8)*(2*Math.PI*92/60);
  }
  // A rider on their own: dropped, sprinting, or over the line.
  rideAlone(bot,dt){
    const point=bot.path.pose(), grade=point.grade ?? 0, mass=bot.kg+8;
    const limit=Math.max(0,(point.width-1.65)*.5);
    let power=0;
    if(bot.finishTime!==null){
      if(bot.speed<3 && this.time-bot.finishTime>5 || this.time-bot.finishTime>25)bot.gone=true;
    }else{
      const togo=this.togo(bot.distance);
      // Your leader on your wheel, out of the bunch: he sits in your draft until his sprint.
      if(bot===this.leaderBot && bot.follow && togo>=bot.sprintFrom && this.playerFinish===null){
        const you=this.player, target=you.distance-1.9;
        const speed=Math.max(0,Math.min(you.speed+2.5,you.speed+.8*(target-bot.distance)));
        const need=groupPower(speed,grade,mass,.42);
        if(need<=this.ceiling(bot)*1.02){
          this.spend(bot,need,dt);
          bot.laneGoal=you.lane;
          this.settle(bot,bot.path.advance(speed*dt)/dt,dt);
          this.finishLine([bot]);
          return;
        }
        bot.follow=false;
      }
      {
      // Your leadout men ride a hard, steady leadout rather than sprinting past you.
      if(togo<bot.sprintFrom && !bot.dropped)power=this.youLead && bot.mate ? Math.min(this.ceiling(bot),bot.cp*1.35) : this.ceiling(bot);
      else if(togo<300)power=bot.cp*1.05;
      else power=bot.cp*(bot.wbal<bot.wprime*.1 ? .82 : .9);
      power=Math.min(power,this.ceiling(bot));
      this.spend(bot,power,dt);
      }
    }
    const draft=this.shelter(bot.distance,bot.lane,bot);
    let speed=bot.finishTime!==null ? Math.max(0,bot.speed-1.5*dt) : groupRoll(bot.speed,power,grade,mass,dt,draft);
    speed=Math.min(speed,bot.path.cornerLimit()*RaceSession.cornerGrip);
    // Sprinting: find a gap, don't ride through anyone.
    for(const other of this.order){
      if(other===bot || other.gone)continue;
      const gap=other.distance-bot.distance;
      if(gap>0 && gap<2 && Math.abs(other.lane-bot.lane)<.75){
        bot.laneGoal=Math.max(-limit,Math.min(limit,bot.lane+(other.lane>bot.lane ? -1 : 1)));
        if(gap<1.2)speed=Math.min(speed,other.speed ?? speed);
      }
    }
    const moved=bot.path.advance(speed*dt);
    if(!moved && bot.finishTime!==null)bot.gone=true;
    this.settle(bot,moved/dt,dt);
    this.finishLine([bot]);
  }
  finishLine(riders){
    for(const rider of riders){
      if(rider.finishTime!==null || rider.distance<this.finish)continue;
      rider.finishTime=this.time;
      if(rider.pack){const pack=rider.pack;pack.riders.splice(pack.riders.indexOf(rider),1);rider.pack=null;}
      this.results.push({name:rider.name,team:rider.team,time:this.time,bot:rider});
      if(this.results.length===1)this.say(this.tag(rider)+' wins!');
    }
  }
  // A pack (or rider) that reaches the back of the one ahead joins it.
  merge(){
    const units=[...this.packs.filter(p=>p.riders.length),...this.bots.filter(b=>!b.pack && !b.gone && b.finishTime===null && this.togo(b.distance)>350)
      .map(b=>({riders:[b],kind:'solo',speed:b.speed,lone:true}))];
    units.sort((a,b)=>b.riders[0].distance-a.riders[0].distance);
    for(let i=units.length-1;i>0;i--){
      const behind=units[i],front=units[i-1];
      const tail=front.riders.at(-1);
      if(behind.riders[0].distance<tail.distance-3)continue;
      if(this.togo(front.riders[0].distance)<350)continue;
      // A fresh attack can't be swallowed while it's still jumping clear, nor swallow the bunch it's passing.
      if(front.kind==='attack' && behind.kind!=='attack' || behind.kind==='attack')continue;
      // Joined: the group in front takes the newcomers at the back.
      let target=front;
      if(front.lone){target=this.makePack([...front.riders],'break',front.speed);this.packs.push(target);units[i-1]=target;}
      const caught=behind.riders;
      if(!behind.lone)behind.riders=[];
      for(const rider of caught){rider.pack=target;rider.dropped=false;target.riders.push(rider);}
      // A break swallowed by a bigger group is over.
      if(target.kind!=='bunch' && caught.length>target.riders.length-caught.length){
        target.kind='bunch';
        if(caught.length>3)this.say('The break is caught');
      }
      units.splice(i,1);
    }
  }
  /* early: he goes from far out, before it can come down to your sprint.
     mark: he sits on you, and when you go he jumps across.
     climb: he goes at the foot of a climb. sprint: he's trained his sprint and waits. */
  nemesisMove(){
    const him=this.nemesis;
    if(!him || him.finishTime!==null || !him.pack || him.pack.kind!=='bunch' || this.time<60 || this.playerFinish!==null)return;
    const pack=him.pack,plan=him.nemesis.plan,share=1-this.togo(him.distance)/this.length,last=him.name.split(' ').at(-1);
    const go=(text,power,seconds,rope)=>{
      pack.riders.splice(pack.riders.indexOf(him),1);
      const move=this.makePack([him],'attack',pack.speed+2.5);
      move.until=this.time+seconds;move.born=this.time;move.attackPower=power;move.chaseFrom=this.time+rope;
      him.wbal=Math.max(him.wbal,him.wprime*.8);
      const edge=Math.max(0,(him.path.pose().width-1.65)*.5);
      him.laneGoal=(pack.riders[0]?.lane>0 ? -1 : 1)*edge*.85;
      this.packs.push(move);
      him.nemesis.moves=(him.nemesis.moves ?? 0)+1;
      this.nemesisSaid={at:this.time,text};
      this.say(text);
    };
    if(plan==='mark' && this.player.distance-pack.riders[0].distance>14 && this.player.distance-pack.riders[0].distance<90 && (him.nemesis.moves ?? 0)<3 &&
      this.time>(him.nemesis.rest ?? 0) && share>.1 && share<.95){
      him.nemesis.rest=this.time+120;
      go(last+' goes after you! He’s been waiting for it',1.5,14,40);
    }else if(plan==='early' && !him.nemesis.moves && share>.5 && share<.62)go(last+' attacks from far out, just to avoid your sprint',1.5,24,70);
    else if(plan==='climb' && !him.nemesis.moves && share>.3 && share<.85 && (him.path.pose().grade ?? 0)>.035)go(last+' attacks on the climb. This is his plan',1.5,24,60);
  }
  attack(){
    this.nextAttack=this.time+60+this.random()*110;
    const bunch=this.packs.find(pack=>pack.kind==='bunch' && pack.riders.length>6);
    if(!bunch || this.time<75)return;
    if(this.togo(bunch.riders[0].distance)<Math.max(1200,this.length*.06))return;
    const columns=this.columns(Math.max(3,bunch.riders[0].path.pose().width-1.8));
    const candidates=bunch.riders.slice(0,columns*3).filter(r=>r.wbal>r.wprime*.7);
    if(!candidates.length)return;
    candidates.sort((a,b)=>b.aggression*(b.type==='sprinter' ? .4 : 1)-a.aggression*(a.type==='sprinter' ? .4 : 1));
    const leader=candidates[Math.floor(this.random()*Math.min(3,candidates.length))];
    const joiners=this.random()<.45 ? candidates.filter(r=>r!==leader).slice(0,1+Math.floor(this.random()*2)) : [];
    const riders=[leader,...joiners];
    for(const rider of riders)bunch.riders.splice(bunch.riders.indexOf(rider),1);
    const pack=this.makePack(riders,'attack',bunch.speed);
    pack.until=this.time+10+this.random()*15;
    pack.born=this.time;
    pack.attackPower=1.45;
    pack.chaseFrom=this.time+20+this.random()*100;
    // Jump clear: swing out to the side of the bunch and sprint up past it (no teleporting).
    const side=bunch.riders[0].lane>0 ? -1 : 1, edge=Math.max(0,(bunch.riders[0].path.pose().width-1.65)*.5);
    riders.sort((a,b)=>b.distance-a.distance);
    for(const rider of riders)rider.laneGoal=Math.max(-edge,Math.min(edge,side*edge*.85));
    pack.speed=bunch.speed+2.5;
    this.packs.push(pack);
    this.say(this.tag(leader)+(joiners.length ? ' attacks; '+joiners.map(r=>r.name.split(' ')[1]).join(' and ')+' go with him' : ' attacks!'));
  }
  // Where you stand right now.
  standing(){
    const index=this.order.indexOf(this.player);
    const gone=this.bots.filter(bot=>bot.gone).length;
    const finished=this.results.filter(r=>!r.you).length;
    const position=this.playerFinish!==null ? this.results.findIndex(r=>r.you)+1 : Math.max(index+1+gone,finished+1);
    const lead=this.order[0];
    const gapLeader=lead && lead!==this.player ? (lead.distance-this.player.distance)/Math.max(5,lead.speed || 5) : 0;
    return {position:Math.min(position,this.bots.length+1),field:this.bots.length+1,gapLeader};
  }
  // The riders around you, in race order with their places (for the nearby-riders list).
  nearby(before,after){
    const gone=this.bots.filter(bot=>bot.gone).length, order=this.order, index=order.indexOf(this.player);
    const want=before+after+1;
    let from=Math.max(0,index-before), to=Math.min(order.length,index+after+1);
    if(to-from<want){if(from===0)to=Math.min(order.length,want);else from=Math.max(0,to-want);}
    return order.slice(from,to).map((rider,i)=>({rider,place:from+i+1+gone}));
  }
  // Groups on the road, front first, for the race panel.
  groups(){
    const list=[];let current=null;
    for(const rider of this.order){
      if(!current || current.last.distance-rider.distance>25){current={riders:[],last:rider};list.push(current);}
      current.riders.push(rider);current.last=rider;
    }
    const lead=list[0];
    for(const group of list){
      group.size=group.riders.length;
      group.you=group.riders.includes(this.player);
      group.gap=group===lead ? 0 : (lead.riders[0].distance-group.riders[0].distance)/Math.max(5,group.riders[0].speed || 5);
    }
    return list;
  }
  riders(point){
    const visible=[];
    for(const bot of this.bots){
      if(bot.gone)continue;
      const location=bot.path.pose();
      if(Math.abs(location.x-point.x)>240 || Math.abs(location.z-point.z)>240)continue;
      visible.push({bot,gap:(location.x-point.x)**2+(location.z-point.z)**2});
    }
    visible.sort((a,b)=>a.gap-b.gap);
    // The race steps 20 times a second; the screen draws each rider carried forward to "now".
    const since=this.pending ?? 0;
    return visible.slice(0,60).map(entry=>{entry.bot.groupPreview=entry.bot.finishTime===null ? since : 0;return entry.bot;});
  }
}
