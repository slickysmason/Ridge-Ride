'use strict';

// The coach in the team car: reads the race as it happens and talks you through it on the radio.
// It knows the course (climbs, tight corners, the finish), your reserve above FTP (W′), where you sit
// in the group, whether you're in the wind, who attacks, where your rivals and teammates are, and the
// goal for today: win, score points, ride for your team leader, or lead the team yourself.
class RaceCoach{
  constructor(race,{ftp=230,kg=75,role=null,career=false,courseKind=null,tour=null,name='',onSay=()=>{}}={}){
    this.tour=tour;
    // First name only, the way a director talks on the radio.
    this.name=(name || '').trim().split(/\s+/)[0];
    if(/^you$/i.test(this.name))this.name='';
    this.race=race;
    this.ftp=ftp;this.kg=kg;
    this.onSay=onSay;
    this.wprime=Math.round(kg*265);
    this.wbal=this.wprime;
    this.powers=[];
    this.cool=new Map();
    this.once=new Set();
    this.lastAt=-99;
    this.clock=0;this.tick=0;
    this.seenPacks=new Set();
    this.feedSeen=0;
    this.attacksSuggested=0;
    this.lastMove=-99;
    this.wheel=[];
    this.windTime=0;this.frontTime=0;this.overTime=0;
    this.groupMates=new Map();
    this.log=[];
    this.course=this.read();
    // The career decided what kind of race this is when it showed you your job: keep to it.
    if(courseKind)this.course.kind=courseKind;
    this.goal=this.plan(role,career);
  }

  // ---------- The course: grades, climbs and tight corners, sampled once at the start ----------
  read(){
    const race=this.race, step=25, rows=[];
    const probe=race.ride.fork();
    let h=0;
    for(let d=0;d<=race.length+step && rows.length<6000;d+=step){
      const pose=probe.pose();
      const grade=pose.grade ?? 0;
      rows.push({d,h,grade,limit:(probe.cornerLimit?.() ?? Infinity)*RaceSession.cornerGrip});
      const before=probe.distance;
      probe.advance(step);
      h+=grade*(probe.distance-before);
      if(probe.distance===before)break;
    }
    // Climbs: where the road rises for a while.
    const climbs=[];
    const rise=(i,n)=>i+n<rows.length ? (rows[i+n].h-rows[i].h)/(rows[i+n].d-rows[i].d) : 0;
    for(let i=0;i<rows.length-4;i++){
      if(rise(i,8)<.03)continue;
      let j=i+4;
      while(j<rows.length-4 && rise(j,6)>.012)j++;
      const from=rows[i].d,to=rows[Math.min(j+2,rows.length-1)].d,gain=rows[Math.min(j+2,rows.length-1)].h-rows[i].h;
      let max=0;for(let k=i;k<=j;k++)max=Math.max(max,rows[k].grade);
      if(to-from>=150 && gain>=12)climbs.push({from,to,length:to-from,gain,avg:gain/(to-from),max});
      i=j;
    }
    // Tight corners: places where the bunch has to brake hard.
    const corners=[];
    for(let i=1;i<rows.length-1;i++){
      const r=rows[i];
      if(r.limit>11.2 || r.limit>rows[i-1].limit || r.limit>rows[i+1].limit)continue;
      if(corners.length && r.d-corners.at(-1).d<80){if(r.limit<corners.at(-1).limit)Object.assign(corners.at(-1),{d:r.d,limit:r.limit});continue;}
      corners.push({d:r.d,limit:r.limit});
    }
    const total=race.length, last=rows.filter(r=>r.d>total-1000);
    const finishGain=last.length>1 ? last.at(-1).h-last[0].h : 0;
    const climbing=climbs.reduce((s,c)=>s+c.gain,0);
    const summit=climbs.find(c=>total-c.to<400 && c.gain>=30);
    const kind=race.kind==='crit' ? 'crit' : finishGain/1000>.035 || summit ? 'uphill' : climbing/Math.max(1,total/1000)>9 ? 'hilly' : 'flat';
    // The decisive climb: the hardest one, or the one at the finish.
    const key=climbs.reduce((best,c)=>!best || c.gain*(1+c.to/total)>best.gain*(1+best.to/total) ? c : best,null);
    return {rows,climbs,corners,kind,key,finishGain,climbing,summit};
  }
  at(d){return this.course.rows[Math.max(0,Math.min(this.course.rows.length-1,Math.round(d/25)))];}

  // ---------- Today's goal ----------
  // Who does what: your role on the team against the kind of race. Shared with the career page.
  static pickGoal({role,kind,mates=[],career=false,strength=m=>m.cp/m.kg}){
    if(!role || !mates.length)return {kind:career ? 'points' : 'win'};
    const suits=role==='Sprinter' ? kind==='flat' || kind==='crit' : role==='Climber' ? kind==='uphill' || kind==='hilly' : role!=='Domestique';
    if(suits)return {kind:'lead'};
    const want=kind==='uphill' || kind==='hilly' ? 'climber' : 'sprinter';
    const best=list=>[...list].sort((a,b)=>strength(b)-strength(a))[0];
    return {kind:'work',leader:best(mates.filter(m=>m.type===want)) ?? best(mates)};
  }
  plan(role,career){
    const race=this.race;
    const goal=RaceCoach.pickGoal({role,kind:this.course.kind,mates:race.bots.filter(b=>b.mate),career});
    goal.rivals=race.bots.filter(b=>b.rival);
    race.youLead=goal.kind==='lead';
    race.leaderBot=goal.leader ?? null;
    return goal;
  }
  goalText(){
    const g=this.goal;
    const rivals=g.rivals.length ? ' · beat '+g.rivals.map(r=>r.name.split(' ')[1]).join(', ') : '';
    return (g.kind==='work' ? 'Ride for '+g.leader.name : g.kind==='lead' ? 'Team leader: win' : g.kind==='points' ? 'Top 10 for points' : 'Win')+rivals;
  }

  // ---------- Talking ----------
  pick(...lines){return lines[Math.floor(Math.random()*lines.length)];}
  // Sometimes your name at the front, the way a person talks to you.
  hey(chance=.45){return this.name && Math.random()<chance ? this.name+', ' : '';}
  cap(text){return text.charAt(0).toUpperCase()+text.slice(1);}
  // Words a coach shouts are short; the screen keeps the detail. Lines with no names or numbers can be
  // recorded before the race, so the urgent ones play instantly.
  static shouts(name){
    const n=name ? name+'! ' : '';
    return ['Go go go! Sprint! Everything to the line!',n+'Now! Sprint now! Empty the tank!','Go with it! Get on that wheel, now!',
      'Close it, close it! Get back on that wheel!','Yes! Attack now! Go, go!','Counter now! Go while they’re tired!',
      'Lead him out! Full gas, go!','Easy, easy! Back off and find a wheel!'];
  }
  say(id,text,{priority=1,cooldown=90,speak=null}={}){
    const now=this.clock;
    if(this.race.playerFinish!==null && id!=='debrief')return false;
    if((this.cool.get(id) ?? -1e9)>now)return false;
    // Don't talk over yourself: routine advice waits, urgent calls go straight out.
    const quiet=priority>=3 ? 2.5 : priority===2 ? 7 : 14;
    if(now-this.lastAt<quiet)return false;
    this.cool.set(id,now+cooldown);
    this.lastAt=now;
    const message={id,text,speak:speak ?? text,priority,at:this.race.time};
    this.log.unshift(message);this.log.length=Math.min(this.log.length,30);
    this.onSay(message);
    return true;
  }
  first(id,text,options){if(this.once.has(id))return false;const said=this.say(id,text,{cooldown:1e9,...options});if(said)this.once.add(id);return said;}
  watts(value){return Math.round(value/5)*5+' W';}
  short(rider){return rider.name.split(' ').slice(-1)[0];}
  away(metres){
    const imperial=(()=>{try{return JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units==='imperial';}catch{return false;}})();
    if(imperial)return metres<800 ? Math.round(metres*1.09361/50)*50+' yards' : (metres/1609.344).toFixed(1).replace(/\.0$/,'')+' miles';
    return metres<1000 ? Math.round(metres/50)*50+' metres' : (metres/1000).toFixed(1).replace(/\.0$/,'')+' km';
  }
  height(metres){
    const imperial=(()=>{try{return JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units==='imperial';}catch{return false;}})();
    return imperial ? Math.round(metres*3.28084/10)*10+' feet' : Math.round(metres)+' metres';
  }
  pct(grade){return Math.round(grade*100)+'%';}

  // ---------- Every frame: your effort; twice a second: the race ----------
  update(dt,watts){
    if(!dt)return;
    this.clock+=dt;
    const power=Math.max(0,watts ?? 0);
    if(power>this.ftp)this.wbal-=(power-this.ftp)*dt;
    else this.wbal=Math.min(this.wprime,this.wbal+(this.ftp-power)*dt*.55);
    this.wbal=Math.max(-this.wprime*.2,this.wbal);
    this.powers.push([this.clock,power]);
    while(this.powers.length && this.clock-this.powers[0][0]>3)this.powers.shift();
    this.tick+=dt;
    if(this.tick<.5)return;
    const step=this.tick;this.tick=0;
    try{this.think(step);}catch(error){console.warn('Race coach',error);}
  }
  power(){return this.powers.length ? this.powers.reduce((s,p)=>s+p[1],0)/this.powers.length : 0;}

  look(){
    const race=this.race, you=race.player, d=you.distance-race.start;
    const groups=race.groups(), index=groups.findIndex(g=>g.you), group=groups[index];
    const spot=group ? group.riders.indexOf(you) : 0;
    const order=race.order, me=order.indexOf(you), ahead=me>0 ? order[me-1] : null;
    return {race,you,d,togo:race.togo(you.distance),share:d/race.length,groups,index,group,spot,size:group?.size ?? 1,
      ahead,wheel:ahead ? ahead.distance-you.distance : Infinity,
      draft:race.shelter(you.distance,you.lane,you),grade:this.at(d).grade,
      reserve:this.wbal/this.wprime,power:this.power(),speed:you.speed,mass:this.kg+8};
  }
  think(dt){
    const race=this.race;
    if(race.playerFinish!==null)return;
    const s=this.look();
    this.track(s,dt);
    if(race.time<1.5)return;
    // He's made his move: hear about it before anything else.
    if(race.nemesisSaid && race.time-race.nemesisSaid.at<8 &&
      this.say('nemesis-'+Math.round(race.nemesisSaid.at),race.nemesisSaid.text+(this.wbal>this.wprime*.4 ? '. Don’t let him go alone!' : '. Stay calm, let the others chase.'),{priority:3,cooldown:1e9}))return;
    if(this.brief(s))return;
    for(const rule of [this.praise,this.finale,this.losingWheel,this.moves,this.leaderCare,this.redZone,this.climbs,this.corners,
      this.wind,this.counter,this.opportunity,this.rivalNews,this.status]){
      if(rule.call(this,s))return;
    }
  }
  // What happened since last look: your wheel gap, time in the wind and on the front, rivals in your group.
  track(s,dt){
    this.wheel.push([this.clock,s.wheel]);
    while(this.wheel.length && this.clock-this.wheel[0][0]>4)this.wheel.shift();
    const inPack=s.size>=4;
    this.windTime=inPack && s.spot>0 && s.draft<.08 && s.power>this.ftp*.75 ? this.windTime+dt : 0;
    this.frontTime=inPack && s.spot===0 ? this.frontTime+dt : 0;
    this.overTime=s.power>this.ftp*1.05 ? this.overTime+dt : 0;
  }

  // ---------- The plan at the start line ----------
  brief(s){
    const c=this.course, g=this.goal;
    let course;
    if(c.kind==='crit')course=(this.race.laps>1 ? this.race.laps+' laps. ' : '')+this.pick('Stay in the top fifteen through the corners, or you’ll be sprinting out of every one of them.','It’s all about the corners today. Stay near the front and it’s a lot easier.');
    else if(c.summit)course=this.pick('We finish on top of the mountain: '+this.away(c.summit.length)+' at '+this.pct(c.summit.avg)+'. Ride it at your own pace, and keep one kick for the line.',
      'It all comes down to the last climb: '+this.away(c.summit.length)+' at '+this.pct(c.summit.avg)+'. Patience until then.');
    else if(c.kind==='uphill')course=this.pick('Uphill finish today, '+this.height(c.finishGain)+' in the last kilometre. Save everything for it.','The finish kicks up hard at the end. Be patient and save your legs for it.');
    else if(c.key)course=this.pick('The race breaks on the big climb: '+this.away(c.key.length)+' at '+this.pct(c.key.avg)+', '+this.away(Math.max(0,this.race.length-c.key.to))+' from the line.',
      'Watch the climb, '+this.away(c.key.length)+' at '+this.pct(c.key.avg)+'. That’s where it happens.');
    else course=this.pick('Flat one, so it’s a bunch sprint. Ride the wheels and save your legs for the last kilometre.','Nothing hard out there, it’ll come down to a sprint. Stay hidden till the end.');
    let job;
    const hi=this.pick('Alright'+(this.name ? ' '+this.name : '')+', radio check. ','Okay'+(this.name ? ' '+this.name : '')+', here’s the plan. ','Morning'+(this.name ? ' '+this.name : '')+'! ');
    if(g.kind==='work')job=hi+'Today we ride for '+g.leader.name+'. Keep him out of the wind, shut down the dangerous moves, and deliver him to the final.';
    else if(g.kind==='lead')job=hi+'You’re our leader today and the whole team is riding for you. Sit on their wheels and save it for the finish.';
    else if(g.kind==='points')job=hi+this.pick('We want a top ten and those points.','Top ten today, that’s the job.');
    else job=hi+this.pick('We’re here to win.','Let’s go win this thing.');
    // Stage races: where you stand overall changes the plan.
    const t=this.tour;
    if(t){
      const stage='Stage '+(t.stage+1)+' of '+t.count+'. ';
      const gc=t.gcPlace===1 ? 'You’re in yellow: stay near the front, follow the dangerous moves and don’t lose a second. ' :
        t.gcPlace && t.gcPlace<=10 ? 'You’re '+ordinalCoach(t.gcPlace)+' overall, '+Math.round(t.gcGap)+' seconds down. Today is a chance to take time. ' :
        t.gcPlace ? 'You’re '+ordinalCoach(t.gcPlace)+' overall: go for the stage. ' : '';
      job=stage+gc+job;
    }
    if(this.first('brief',job+' '+course,{priority:2}))return true;
    const foe=this.race.nemesis && this.race.nemesisBrief;
    if(foe && this.race.time>14 && !this.once.has('brief-rivals'))return this.first('brief-rivals',foe,{priority:2});
    if(g.rivals.length && this.race.time>14){
      const r=g.rivals.map(r=>r.name+' ('+r.type+')').join(', ');
      return this.first('brief-rivals',this.pick('Keep an eye on '+r+'. If one of them goes, you go.','Your rivals are here: '+r+'. Don’t let them out of your sight.'),{priority:1});
    }
    return false;
  }

  // ---------- The final ----------
  finale(s){
    const c=this.course, g=this.goal, togo=s.togo, contention=s.index===0 || s.groups[0] && s.groups[0].gap<5 && s.index===1;
    if(togo<3200 && togo>2000){
      if(c.kind==='uphill'){
        if(this.first('f3','Three K to go! The climb’s coming. '+(s.spot>15 ? 'Move up, move up now, you need to be at the front at the bottom!' : 'Great spot, stay right there.'),{priority:2}))return true;
      }else if(g.kind==='lead' && this.race.bots.some(b=>b.mate && b.pack && b.pack===this.groupPack(s))){
        if(this.first('f3','Three K to go! The boys are coming to the front for you. Get on their wheels and don’t lose them.',{priority:2}))return true;
      }else if(g.kind==='work' && g.leader.finishTime===null){
        const near=Math.abs(g.leader.distance-s.you.distance)<40;
        if(this.first('f3','Three K to go! '+(near ? 'Get in front of '+this.short(g.leader)+' and take him up. You’re his leadout!' : 'Where are you? Find '+this.short(g.leader)+', he needs you!'),{priority:2}))return true;
      }else if(this.first('f3','Three K to go! '+(s.spot>15 ? this.hey(.8)+'you’re too far back. Move up now, top fifteen by the kilometre banner!' : this.pick('Perfect position. Stay out of the wind.','Good, good. Stay right there, out of the wind.')),{priority:2}))return true;
    }
    if(g.kind==='work' && togo<1500 && togo>300 && g.leader.follow && s.reserve<.06 && !this.once.has('release')){
      this.race.player.leaderRelease=true;
      return this.first('release','That’s all you’ve got, swing off! Let '+this.short(g.leader)+' find another wheel. Great work!',{priority:3,speak:'Swing off! You’ve done your job. Great work!'});
    }
    if(g.kind==='work' && togo<850 && togo>300 && g.leader.finishTime===null){
      const gap=s.you.distance-g.leader.distance;
      if(gap>.3 && gap<6)return this.first('leadout','Lead him out! Full gas, hold it to 200 metres. '+this.short(g.leader)+' is on your wheel!',{priority:3,speak:'Lead him out! Full gas, go!'});
      if(gap<-6 && gap>-60)return this.first('leadout-late',this.short(g.leader)+' is ahead of you! Get past him and give him your wheel!',{priority:3});
    }
    if(togo<1100 && togo>800){
      const text=c.kind==='uphill' ? 'Last kilometre and it’s steep! Ride your threshold, about '+this.watts(this.ftp)+', and keep one big kick for the last 200!' :
        g.kind==='lead' ? this.pick('One K! Stay on that wheel. Don’t move until I say!','Flamme rouge! Sit tight on the wheel… wait for it.') :
        this.pick('One K to go! Sit on a wheel in the top ten. Not yet… not yet.','Flamme rouge! Stay covered, don’t hit the wind yet!');
      if(contention && g.kind!=='work' && this.first('f1',text,{priority:2}))return true;
    }
    // When to go: earlier with a full tank, later if you're running low; on an uphill finish a bit closer in.
    const from=(c.kind==='uphill' ? 200 : 260)*(s.reserve>.6 ? 1.15 : s.reserve<.3 ? .7 : 1);
    if(togo<from && togo>60 && contention && g.kind!=='work'){
      const shout=this.pick(RaceCoach.shouts(this.name)[0],RaceCoach.shouts(this.name)[1]);
      return this.first('sprint',shout,{priority:3});
    }
    return false;
  }
  groupPack(s){return s.group?.riders.find(r=>!r.you && r.pack)?.pack;}

  // ---------- Noticing you did it ----------
  praise(s){
    if(this.gapCalled!==undefined && this.clock-this.gapCalled<14 && s.wheel<2.2){
      this.gapCalled=undefined;
      return this.say('praise-gap',this.pick('That’s it! You’re back on. Now breathe.','Good! Back on the wheel. Recover now.','Yes! Great job. Sit in and breathe.'),{priority:2,cooldown:60});
    }
    const follow=this.followCalled;
    if(follow && this.clock-follow.at<18 && follow.pack.riders.length && s.you.distance>=follow.pack.riders.at(-1).distance-4){
      this.followCalled=undefined;
      return this.say('praise-move',this.pick('Yes! You’re in the move! Now share the work, but don’t kill yourself.','Great reaction! You made it. Take short pulls.','That’s racing! You’re in it. Settle down now.'),{priority:2,cooldown:60});
    }
    if(follow && this.clock-follow.at>=18)this.followCalled=undefined;
    return false;
  }

  // ---------- Hanging on ----------
  losingWheel(s){
    if(this.race.time<30 || s.togo<250 || !s.ahead || s.ahead.finishTime!==null)return false;
    const before=this.wheel.find(([t])=>this.clock-t>1.8)?.[1];
    if(before===undefined)return false;
    const opening=s.wheel>3.5 && s.wheel<30 && s.wheel>before+1 && before<8;
    if(!opening)return false;
    if(s.reserve<.12)return this.say('gap-empty','Don’t blow up chasing it. Ride your own pace, about '+this.watts(this.ftp*.95)+', and we’ll regroup.',{priority:3,cooldown:45,speak:this.pick('Okay, let it go. Ride your own pace, don’t blow up.','Don’t chase it, you’ll blow. Steady, ride your own pace.')});
    const need=groupPower((s.ahead.speed || s.speed)+1.2,s.grade,s.mass,.15);
    this.gapCalled=this.clock;
    return this.say('gap','You’re losing the wheel! Close it: about '+this.watts(Math.max(need,this.ftp*1.1))+' for ten seconds, then sit in.',{priority:3,cooldown:40,speak:RaceCoach.shouts(this.name)[3]});
  }

  // ---------- Attacks and breaks ----------
  moves(s){
    const race=this.race, g=this.goal;
    for(const pack of race.packs){
      if(pack.kind!=='attack' || this.seenPacks.has(pack))continue;
      // Give the move a few seconds to form (and you a chance to jump on it) before calling it.
      if(this.race.time-(pack.born ?? 0)<3)continue;
      // Keep trying for a few seconds if the radio is busy; then it's old news.
      pack.coachSeen=pack.coachSeen ?? this.clock;
      if(this.clock-pack.coachSeen>8){this.seenPacks.add(pack);continue;}
      this.lastMove=this.clock;
      const said=this.react(s,pack);
      if(said){this.seenPacks.add(pack);return true;}
    }
    return false;
  }
  react(s,pack){
    const g=this.goal;
    {
      if(s.you.distance>=pack.riders.at(-1).distance-5){this.seenPacks.add(pack);return false;}  // you went with it
      const riders=pack.riders, names=riders.map(r=>r.rival ? r.name+', your rival,' : r.name);
      const who=names.length>2 ? names.length+' riders' : names.join(' and ');
      // Grammar for one rider or several.
      const many=riders.length>1, has=many ? 'have' : 'has', him=many ? 'them' : 'him', is=many ? 'are' : 'is';
      const mate=riders.find(r=>r.mate), rival=riders.find(r=>r.rival);
      const late=s.share>.55, strong=riders.some(r=>r.cp/r.kg>this.fieldWkg()*1.06);
      const near=s.spot<Math.max(12,s.size*.3);
      if(g.kind==='work' && riders.includes(g.leader))
        return this.say('move',this.short(g.leader)+' has gone! Don’t chase! Sit in and mess up the chase.',{priority:3,cooldown:5});
      if(mate && g.kind!=='lead')
        return this.say('move',this.pick('We’ve got '+this.short(mate)+' in that move! Don’t chase, sit on the wheels and let them work.','Good, '+this.short(mate)+' is up there. Sit in, let the others chase.'),{priority:2,cooldown:5});
      if(g.kind==='lead')
        return this.say('move',this.pick('Let it go, the boys will bring it back. You stay calm on the wheels.','Don’t worry about that one. Team’s got it, you sit tight.'),{priority:2,cooldown:5});
      if(g.kind==='work'){
        if(late || strong || rival)return this.say('move','That’s dangerous: '+who+'. Get to the front and chase for '+this.short(g.leader)+'! About '+this.watts(this.ftp*1.02)+'.',{priority:3,cooldown:5,speak:'That move is dangerous! Get to the front and chase it down!'});
        return this.say('move',this.pick('Let them hang out there, it’s early. Stay with '+this.short(g.leader)+'.','No panic, it’s early. Stay with '+this.short(g.leader)+'.'),{priority:2,cooldown:5});
      }
      const dangerous=rival || late || strong;
      if(dangerous && s.reserve>.45 && near){
        const need=groupPower((pack.speed || s.speed)+1.5,s.grade,s.mass,.2);
        this.followCalled={at:this.clock,pack};
        return this.say('move','Go with it! '+who+' attacked: get on that wheel, '+this.watts(Math.max(need,this.ftp*1.3))+' for fifteen seconds, then settle.',{priority:3,cooldown:5,speak:RaceCoach.shouts(this.name)[2]});
      }
      if(dangerous && !near)return this.say('move',this.cap(who)+' '+has+' gone and you’re too far back to follow. Move up, the chase is coming.',{priority:2,cooldown:5});
      if(dangerous)return this.say('move',this.pick(this.cap(who)+' '+has+' gone, but you’re running low. Let '+him+' go and recover, the bunch will chase.','Not this one, you need to recover. The bunch will chase '+him+' down.'),{priority:2,cooldown:5});
      return this.say('move',this.pick(this.cap(who)+' '+has+' attacked. Let '+him+' go, it’s early.',this.cap(who)+' '+is+' off the front. Don’t worry, way too early.','Let '+who+' go. '+(many ? 'They’ll' : 'He’ll')+' be back.'),{priority:2,cooldown:5});
    }
  }
  fieldWkg(){
    if(this.fieldCache)return this.fieldCache;
    const bots=this.race.bots;
    return this.fieldCache=bots.reduce((sum,b)=>sum+b.cp/b.kg,0)/Math.max(1,bots.length);
  }
  // After a break is caught everyone is tired: the moment to counter.
  counter(s){
    const news=this.race.feed;
    const fresh=news.findIndex(item=>item.text==='The break is caught' && this.race.time-item.at<4);
    if(fresh<0 || this.goal.kind==='work' || this.goal.kind==='lead')return false;
    if(s.share<.2 || s.share>.85 || s.reserve<.7 || s.spot>12 || s.index!==0)return false;
    if(this.attacksSuggested>=3)return false;
    if(this.say('counter','Break’s caught and they’re all tired. Counter now! 25 seconds hard at '+this.watts(this.ftp*1.35)+', then hold '+this.watts(this.ftp)+'.',{priority:3,cooldown:120,speak:RaceCoach.shouts(this.name)[5]})){this.attacksSuggested++;return true;}
    return false;
  }
  // A quiet bunch on a climb: a chance to go.
  opportunity(s){
    const g=this.goal;
    if(g.kind==='work' || g.kind==='lead' || this.attacksSuggested>=2)return false;
    if(s.index!==0 || s.size<8 || s.spot>10 || s.reserve<.85 || this.clock-this.lastMove<90)return false;
    if(s.share<.4 || s.share>.85 || s.grade<.04)return false;
    if(this.say('opportunity',this.hey(.7)+'they’re sitting up on this climb. Attack! Thirty seconds at '+this.watts(this.ftp*1.3)+', then hold '+this.watts(this.ftp*.98)+'. Don’t look back!',{priority:2,cooldown:300})){
      this.attacksSuggested++;return true;
    }
    return false;
  }

  // ---------- Your leader ----------
  leaderCare(s){
    const g=this.goal;
    if(g.kind!=='work' || g.leader.finishTime!==null || g.leader.gone || s.togo<900)return false;
    const L=g.leader, gap=L.distance-s.you.distance;
    const leaderGroup=s.groups.findIndex(group=>group.riders.includes(L));
    if(leaderGroup>s.index && gap<-40)
      return this.say('leader-dropped',this.short(L)+' is dropped! Sit up, wait for him and bring him back. Ride right in front of him.',{priority:3,cooldown:90});
    if(L.follow && s.togo<4000)
      return this.say('leader-follow',this.pick(this.short(L)+'’s on your wheel! Take him up the side, nice and smooth.','Great, he’s with you. Take '+this.short(L)+' up the side to the front.'),{priority:2,cooldown:300});
    if(L.shelteredAt!==undefined && this.race.time-L.shelteredAt<1)
      return this.say('leader-good',this.pick('Perfect! '+this.short(L)+' is right on your wheel. Keep him out of the wind.','Beautiful work. Keep '+this.short(L)+' sheltered just like that.'),{priority:1,cooldown:240});
    if(leaderGroup===s.index && gap>25 && s.togo>3000)
      return this.say('leader-find','Go find '+this.short(L)+'. Ride just in front of him, he needs the shelter.',{priority:1,cooldown:150});
    return false;
  }

  // ---------- Your reserve ----------
  redZone(s){
    if(s.togo<400 || this.goal.kind==='work' && s.togo<1000)return false;
    if(s.reserve<.08 && s.power>this.ftp)return this.say('empty','You’re empty! Ease off to '+this.watts(this.ftp*.85)+' and find a wheel, or you’re getting dropped.',{priority:3,cooldown:45,speak:RaceCoach.shouts(this.name)[7]});
    if(s.reserve<.25 && this.overTime>6)return this.say('red',this.pick('Careful, you’re in the red. Back off to '+this.watts(this.ftp*.95)+'. Save those matches.',this.hey(.8)+'ease up a touch, '+this.watts(this.ftp*.95)+'. You’ll need that later.'),{priority:2,cooldown:60});
    return false;
  }

  // ---------- Climbs ----------
  climbs(s){
    const g=this.goal;
    for(const climb of this.course.climbs){
      const id=Math.round(climb.from);
      const to=climb.from-s.d;
      if(to>500 && to<1150 && climb.gain>=15){
        const warn='Climb coming in '+this.away(to)+'. '+this.cap(this.away(climb.length))+' at '+this.pct(climb.avg)+(climb.max>climb.avg+.03 ? ', with bits at '+this.pct(climb.max) : '')+'. ';
        const tail=g.kind==='work' ? 'Get '+this.short(g.leader)+' to the front for it.' : s.spot>15 ? this.pick('Move up now, you’ll drift back on it.','Get yourself up there before it starts!') : 'You’re in a great spot.';
        if(this.first('climb-warn-'+id,warn+tail,{priority:2}))return true;
      }
      if(s.d>=climb.from && s.d<climb.from+80){
        const short=climb.length<600;
        const text=g.kind==='work' && Math.abs(g.leader.distance-s.you.distance)<20 ? 'Here we go. Ride steady in front of '+this.short(g.leader)+', about '+this.watts(this.ftp*.95)+'.' :
          short ? this.pick('Short one! Push over it, about '+this.watts(this.ftp*1.15)+', and stay on the wheels.','Little kicker. Punch over it and stay in the wheels.') :
          this.pick('Here’s the climb. Your own pace, about '+this.watts(this.ftp*(climb.length>2500 ? .97 : 1.03))+'. Don’t chase every surge.','Settle in, '+this.watts(this.ftp*(climb.length>2500 ? .97 : 1.03))+'. Let the others go crazy, you ride your rhythm.');
        if(this.first('climb-start-'+id,text,{priority:2}))return true;
      }
      // Over the top: the place to attack.
      const top=climb.to-s.d;
      const decisive=climb===this.course.key || s.share>.5;
      if(g.kind!=='work' && decisive && top>150 && top<380 && s.index===0 && s.spot<10 && s.reserve>.55 && s.togo>500 && this.attacksSuggested<3){
        if(this.first('climb-attack-'+id,'Attack now! Over the top hard: twenty seconds at '+this.watts(this.ftp*1.4)+', and keep it going down the other side!',{priority:3,speak:RaceCoach.shouts(this.name)[4]})){this.attacksSuggested++;return true;}
      }
    }
    return false;
  }

  // ---------- Corners ----------
  corners(s){
    if(s.size<10 || s.togo<700 || s.grade>.03)return false;
    const next=this.course.corners.find(corner=>corner.d>s.d);
    if(!next)return false;
    const to=next.d-s.d;
    if(to<180 || to>420)return false;
    if(s.spot>12){
      const crit=this.course.kind==='crit';
      const lines=['Corner coming. Move up! The back of the bunch has to sprint out of '+(crit ? 'every single' : 'that')+' corner.',
        this.hey(.9)+'you’re '+ordinalCoach(s.spot+1)+' wheel. Get into the top fifteen before this corner.',
        'Use this straight to move up the side. Way cheaper than sprinting out of the turn.'];
      this.cornerCalls=(this.cornerCalls ?? 0)+1;
      return this.say('corner',lines[(this.cornerCalls-1)%lines.length],{priority:1,cooldown:crit ? 150 : 90});
    }
    return this.say('corner-good',this.pick('Nice position. Follow the wheel through the corner and be ready to jump out.','Corner coming, you’re perfect. Smooth through it.'),{priority:1,cooldown:400});
  }

  // ---------- Wasting energy ----------
  wind(s){
    const g=this.goal;
    if(s.togo<1200)return false;
    if(this.windTime>8){
      const cost=groupPower(s.speed,s.grade,s.mass,0)-groupPower(s.speed,s.grade,s.mass,.35);
      if(cost>35)return this.say('wind',this.pick('You’re in the wind! Tuck in behind a wheel. That’s costing you '+this.watts(cost)+'.',this.hey(.9)+'get out of the wind! Find a wheel, you’re wasting '+this.watts(cost)+'.'),{priority:2,cooldown:75});
    }
    if(this.frontTime>20 && s.size>=6){
      if(g.kind==='work'){
        const chasing=s.index>0 || s.groups.length>1 && s.groups[0].size<s.size;
        if(chasing)return this.say('front-work',this.pick('Yes! Keep driving it. About '+this.watts(this.ftp*.98)+', bring them back!','Great pull! Hold '+this.watts(this.ftp*.98)+', the gap is coming down.'),{priority:1,cooldown:150});
        return false;
      }
      return this.say('front',this.pick('Hey, you’re pulling the whole bunch! Drift back and let someone else work.','What are you doing on the front? Get back in the wheels and save it.'),{priority:2,cooldown:120});
    }
    return false;
  }

  // ---------- Rivals and the race situation ----------
  rivalNews(s){
    const race=this.race;
    for(const rival of this.goal.rivals){
      const inMine=s.group?.riders.includes(rival);
      const was=this.groupMates.get(rival);
      this.groupMates.set(rival,inMine);
      if(was && !inMine && rival.distance<s.you.distance-30 && !rival.finishTime)
        return this.say('rival-'+rival.id,this.pick(rival.name+' is dropped! Keep the pressure on, he’s not coming back!','Yes! '+rival.name+' is gone! Keep it going!'),{priority:2,cooldown:180});
      if(was===false && inMine && rival.distance>s.you.distance-10 && race.time>60 && s.togo>1500)
        return this.say('rival-back-'+rival.id,'Heads up, '+rival.name+' is back in your group. Watch him.',{priority:1,cooldown:240});
    }
    return false;
  }
  status(s){
    if(this.clock-this.lastAt<45 || s.togo<3500)return false;
    const half=s.share>.48 && s.share<.56;
    if(!half && this.clock-this.lastAt<120)return false;
    const where=s.index===0 ? (s.groups.length>1 ? this.pick('You’re in the front group, right where we want you','Front group, perfect') : this.pick('Still all together','Everyone’s together, nice and calm')) :
      'You’re in group '+(s.index+1)+', '+Math.round(s.group.gap)+' seconds back';
    const rivals=this.goal.rivals.map(r=>{
      if(r.finishTime)return null;
      const gap=(r.distance-s.you.distance)/Math.max(5,s.speed);
      return Math.abs(gap)<4 ? this.short(r)+' is right there with you' : this.short(r)+(gap>0 ? ' is '+Math.round(gap)+' seconds up the road' : ' is '+Math.round(-gap)+' seconds behind you');
    }).filter(Boolean);
    const tank=s.reserve>.8 ? this.pick('You’re looking strong, tank’s full.','You look fresh. Keep it that way.','Legs are good, I can tell.') :
      s.reserve>.45 ? this.pick('You’ve still got matches. Use them wisely.','Good, you’ve got something left.') : this.pick('You’re running a bit low. Ride smart, stay hidden.','Easy on the efforts for a bit. Eat, drink, recover.');
    return this.say(half ? 'half' : 'status',(half ? this.pick('Halfway there'+(this.name ? ', '+this.name : '')+'. ','That’s halfway. ') : this.cap(this.away(s.togo))+' to go. ')+where+'. '+(rivals.length ? rivals.join(', ')+'. ' : '')+tank,{priority:1,cooldown:half ? 1e9 : 300});
  }

  // ---------- After the line ----------
  debrief(){
    const race=this.race, g=this.goal;
    const place=race.results.findIndex(r=>r.you)+1;
    if(!place)return '';
    const beaten=g.rivals.filter(r=>{const p=race.results.findIndex(x=>x.bot===r)+1;return !p || p>place;}).length;
    const rivals=g.rivals.length ? (beaten===g.rivals.length ? ' And you beat all your rivals!' : beaten ? ' You beat '+beaten+' of your '+g.rivals.length+' rivals.' : ' The rivals got you today. Next time.') : '';
    if(g.kind==='work'){
      const lp=race.results.findIndex(r=>r.bot===g.leader)+1;
      const help=g.leader.ledOut ? ' That leadout made the difference.' : g.leader.shelteredAt!==undefined ? ' Good job keeping him sheltered.' : '';
      return (lp===1 ? 'Yes! '+this.short(g.leader)+' wins it! What a team ride!' : lp && lp<=3 ? this.short(g.leader)+' makes the podium, '+ordinalCoach(lp)+'! Great work.' : lp && lp<=10 ? this.short(g.leader)+' was '+ordinalCoach(lp)+'. Solid job.' : 'Tough day for '+this.short(g.leader)+'. We’ll get them next time.')+help+rivals;
    }
    const target=g.kind==='points' ? 10 : 1;
    const verdict=place===1 ? this.pick('YES! You won it'+(this.name ? ', '+this.name : '')+'! Unbelievable! Perfectly ridden!','You did it! What a ride! You won!') :
      place<=3 ? this.pick('Podium! '+this.cap(ordinalCoach(place))+'! So, so close. Great ride.','On the podium, '+ordinalCoach(place)+'! Be proud of that one.') :
      place<=target ? this.cap(ordinalCoach(place))+'! Job done, great ride.' :
      place<=10 ? this.cap(ordinalCoach(place))+'. Good ride, but there’s more in there. We’ll find it.' : this.cap(ordinalCoach(place))+'. Tough one. Shake it off, we go again.';
    return verdict+rivals;
  }
}
function ordinalCoach(n){const v=n%100;return n+(['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th');}
