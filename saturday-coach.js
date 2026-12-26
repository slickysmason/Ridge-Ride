'use strict';

/* The coach on the Saturday Ride. He sees what's coming because he can: who's next on the front, how
   long until your pull, what the wind and the road are doing, and how much you have left above FTP.
   Quick calls are worked out here, so they're never late. Every few minutes, if the Coach is
   connected, Gemini gets the numbers and says something of its own. */
class SaturdayCoach {
  constructor(director,{ftp=230,kg=75,name='',imperial=true,say=()=>{},ask=null,random=Math.random}={}){
    Object.assign(this,{director,ftp,kg,imperial,say,ask,random});
    this.name=(name || '').trim().split(/\s+/)[0];if(/^you$/i.test(this.name))this.name='';
    this.full=Math.round(kg*265);this.left=this.full;
    this.time=0;this.tick=0;this.last=-20;this.cool={};this.asked=0;this.nextAsk=300;this.recent=[];this.log=[];
    this.watts=0;this.hard=0;
  }
  pick(...list){return list[Math.floor(this.random()*list.length)];}
  round(value){return Math.round(value/5)*5;}
  first(bot){return bot.name.startsWith('Big Ray') ? 'Big Ray' : bot.name.split(' ')[0];}
  tell(id,text,{priority=1,every=150}={}){
    if((this.cool[id] ?? -1e9)>this.time || this.time-this.last<(priority>=3 ? 4 : priority===2 ? 12 : 26))return false;
    // Never over the top of a rider who's calling something out.
    if(priority<3 && this.director.time<this.director.quietUntil-3)return false;
    this.cool[id]=this.time+every;this.last=this.time;
    this.log.push(text);if(this.log.length>8)this.log.shift();
    this.say({text,speak:text,priority});
    return true;
  }
  update(dt,watts,point){
    const d=this.director,s=d.session,power=Math.max(0,watts ?? 0);
    this.time+=dt;
    this.watts+=(power-this.watts)*(1-Math.exp(-dt/4));
    this.left=power>this.ftp ? this.left-(power-this.ftp)*dt : Math.min(this.full,this.left+(this.ftp-power)*dt*.5);
    this.left=Math.max(0,this.left);
    this.tick+=dt;
    if(this.tick<.5)return;
    this.tick=0;
    if(d.neutralNow){
      if(d.time>25)this.tell('plan',(this.name ? this.name+', ' : '')+this.plan(),{priority:2,every:1e9});
      return;
    }
    this.think(s,d,point);
  }
  plan(){
    const d=this.director;
    if(d.o.revenge)return 'plan for today: watch '+d.o.revenge.split(' ')[0]+' in the sprints. Sit right on that wheel and don’t open up until the last two hundred.'.replace('two hundred',this.imperial ? 'two hundred yards' : 'two hundred metres');
    return this.pick('plan for today: short pulls, stay hidden, and save one big effort for each sprint.','easy start. Learn the wheels: Dave is steady, Mike surges, Pete won’t work.');
  }
  think(s,d,point){
    const fresh=this.left/this.full;
    if(!s.member){
      if(d.dropped && d.time-d.dropped.at<20)this.tell('dropped','Don’t panic. '+this.round(this.ftp*1.02)+' watts, steady, and they’ll come back to you.',{priority:3,every:60});
      return;
    }
    if(fresh<.15 && this.watts>this.ftp)return this.tell('empty',this.pick('You’re almost empty. Skip your next pull and hide.','Careful, that tank is empty. Sit in for five minutes.'),{priority:3,every:140});
    // A gap: how hard and for how long.
    if(d.gapRider && d.gapRider.time<4 && s.slot>=s.columns)return this.tell('gap',this.pick('Close that now: {w} watts for five seconds, then relax.','{n} let go! Jump across, {w} watts, then sit.','Gap’s yours to close. {w} watts, smooth, no panic.')
      .replace('{w}',this.round(Math.max(s.optimal?.high ?? 0,this.ftp*1.1))).replace('{n}',this.first(d.gapRider.bot)),{priority:3,every:170});
    if(d.sleigh?.phase==='chase')return !d.sleigh.holding && this.tell('santa','Santa’s getting away! Get back in the green and hold it!',{priority:2,every:35});
    // The sprint: who to follow and when to go.
    const next=s.segments.find(item=>item.start>point.distance),to=next ? next.start-point.distance : Infinity;
    if(to<420 && to>90){
      const wheel=d.group.bots.filter(bot=>bot.cast.type==='sprinter').sort((a,b)=>b.kick-a.kick)[0];
      const line=(wheel ? 'Sprint coming. '+this.first(wheel)+' is the one to follow. ' : 'Sprint coming. ')+
        (fresh>.6 ? 'You’ve got the legs, so be patient and go late.' : 'You’re a bit cooked, so sit on and just take the last bit.');
      return this.tell('sprint-'+next.start,line,{priority:2,every:1e9});
    }
    const sprint=s.activeSprint;
    if(sprint){
      const left=sprint.finish-point.distance;
      if(left<230 && left>60)return this.tell('go-'+sprint.start,this.pick('Now! Go now! Everything!','Go go go! To the line!'),{priority:3,every:1e9});
      return;
    }
    if(d.group.regroup)return;
    // What's about to happen on the front.
    const up=d.upNext();
    if(up.you && up.seconds<13 && up.seconds>6)
      return this.tell('pull','You’re up next. Hold about '+this.round(groupTargetPower(s.member.cruise,s.smoothGrade ?? 0,this.kg+8))+' watts, no surge, then flick and come off.',{priority:2,every:240});
    const surger=up.riders.find(bot=>bot.cast.type==='surger');
    if(surger && up.seconds<11 && up.seconds>4 && !s.pulling){
      if(this.tell('surge',this.first(surger)+'’s about to pull and he always surges. Get tight on that wheel now.',{priority:2,every:200})){d.promised=true;return;}
    }
    if(s.pulling){
      this.hard+=.5;
      if(this.hard>45)return this.tell('long','That’s plenty. Swing off and let somebody else have it.',{priority:2,every:150});
      return;
    }
    this.hard=0;
    if(d.surge && d.time-d.surge.from>12)return this.tell('hold',this.pick('Good, you’re glued on. This won’t last.','That’s it. Let him burn his matches, not yours.'),{every:260});
    if(s.efficiency==='high' && Number.isFinite(s.optimal?.high)){
      this.waste=(this.waste ?? 0)+.5;
      if(this.waste>25)return this.tell('waste',this.pick('You’re working too hard back there. ','Breathe. ')+this.round((s.optimal.low+s.optimal.high)/2)+' watts holds this wheel.',{every:300});
    }else this.waste=0;
    if(d.bridge>10)return this.tell('bridge',this.pick('Up and over. Stay seated, stay on the wheel.','Bridge. Push over the top, that’s where gaps open.'),{every:200});
    if(d.finale)return this.tell('finale','They’re winding it up. '+(fresh>.5 ? 'You’ve got plenty left. Move up a wheel or two.' : 'Stay hidden and just get home with them.'),{every:1e9});
    if(this.ask && this.time>this.nextAsk && this.time-this.last>25 && !d.car && !d.sleigh)void this.gemini(s,d,point,to,fresh);
  }
  // The live numbers, in plain words, for Gemini to talk about. Nothing personal beyond the ride.
  facts(s,d,to,fresh){
    const rider=name=>name.split(' ')[0],speed=v=>Math.round(v*(this.imperial ? 2.23694 : 3.6))+(this.imperial ? ' mph' : ' km/h');
    const up=d.upNext();
    return ['Minutes ridden: '+Math.round(this.time/60),'Power now: '+Math.round(this.watts)+' W, FTP '+this.ftp+' W','Freshness: '+Math.round(fresh*100)+'% of sprint reserve left',
      'Group: '+(d.group.bots.length+1)+' riders at '+speed(d.group.speed)+', you are number '+(s.slot+1),
      'Next on the front: '+(up.you ? 'you' : up.riders.map(bot=>rider(bot.name)).join(' and ') || 'nobody yet')+' in '+Math.round(up.seconds)+' s',
      'Your time on the front: '+Math.round(d.stats.front/60)+' min','Sprint points today: '+d.stats.points,
      Number.isFinite(to) ? 'Next sprint in '+(to/(this.imperial ? 1609.344 : 1000)).toFixed(1)+(this.imperial ? ' miles' : ' km') : 'No more sprints',
      d.weather ? 'Wind: '+(d.head>1 ? 'headwind' : d.head<-1 ? 'tailwind' : Math.abs(d.cross)>1 ? 'crosswind' : 'light') : 'No wind',
      'Said already: '+(this.log.slice(-3).join(' / ') || 'nothing')].join('\n');
  }
  async gemini(s,d,point,to,fresh){
    if(this.asked>=5 || this.asking)return;
    this.asked++;this.asking=true;this.nextAsk=this.time+540;
    const from=this.time;
    try{
      const text=await this.ask('You are my coach in my ear during a friendly but competitive group ride, right now, live. From the numbers below, tell me ONE useful or motivating thing. '+
        'One or two short spoken sentences, 28 words at most. No lists, no emoji, no greeting, no tools. Don’t repeat what was said already.\n\n'+this.facts(s,d,to,fresh));
      const line=SaturdayCoach.tidy(text);
      // Late or off-format answers are dropped: old advice is worse than none.
      if(line && this.time-from<25 && s.member && !s.activeSprint)this.tell('gemini-'+this.asked,line,{priority:1,every:1e9});
    }catch{/* the quick calls carry on without it */}
    finally{this.asking=false;}
  }
  static tidy(text){
    const line=String(text ?? '').replace(/[*_#`>]/g,'').replace(/\s+/g,' ').trim();
    if(line.length<8)return '';
    const words=line.split(' ');
    if(words.length<=42)return line;
    const cut=words.slice(0,42).join(' ').match(/^.*[.!?]/);
    return cut ? cut[0] : '';
  }
}
