'use strict';

/* The story ride. An episode is a thirty-minute workout with a plot: story-season.js holds the words,
   story-world.js the places, and this file runs it: who speaks when, what's chasing you, and the
   choices, which you make with your legs. A choice rewrites the rest of the workout as you ride.
   Everything works without the Coach. With it, the cast get real voices, Otis adds a few remarks of
   his own about how you're riding, and Gemini can write you new episodes. */
const storyEfforts={
  easy:{name:'Enjoy the story',note:'Mostly easy, with a few big moments',scale:p=>p>72 ? 72+(p-72)*.5 : p,vote:78},
  workout:{name:'Real workout',note:'Proper intervals from your FTP',scale:p=>p,vote:90},
  hard:{name:'Make it hurt',note:'Everything hard is harder',scale:p=>p>=85 ? p*1.07 : p,vote:96}
};
function storyScenes(episode){
  const scene=([key,seconds,power,options])=>({key,seconds,power,...options});
  const list=[];
  for(const row of episode.scenes){
    if(!row.fork){list.push(scene(row));continue;}
    const hard=row.fork.hard.map(scene),easy=row.fork.easy.map(scene);
    easy.forEach((one,i)=>list.push({...one,paths:{hard:hard[i],easy:one}}));
  }
  return list;
}
const storyLevels=(scene,effort)=>{
  if(scene.power===null)return [null,null];
  const scale=storyEfforts[effort].scale,[from,to]=Array.isArray(scene.power) ? scene.power : [scene.power,scene.power];
  return [Math.round(scale(from)*10)/10,Math.round(scale(to)*10)/10];
};
function storyPlan(episode,effort='workout'){
  const scenes=storyScenes(episode);
  return {id:'story-'+episode.id,title:'Story: '+episode.title,notes:episode.tease,story:{episode,effort},
    steps:scenes.map((scene,i)=>{
      const [start,end]=storyLevels(scene,effort);
      return {kind:start===null ? 'free' : start===end ? 'steady' : i===0 ? 'warmup' : i===scenes.length-1 ? 'cooldown' : 'ramp',duration:scene.seconds,start,end,cadence:null};
    })};
}

class StoryRide {
  /* session: the StructuredRide. io: {name, flags, perform(line), rehearse(line), ask(prompt), mark(...), change()} */
  constructor(episode,effort,session,io={}){
    Object.assign(this,{episode,effort,session,io});
    this.scenes=storyScenes(episode);
    this.flags=new Set(io.flags ?? []);
    this.index=-1;this.time=0;this.watts=0;this.era='now';this.queue=[];this.line=null;this.quiet=0;
    this.choices=[];this.caught=0;this.won=0;this.chase=null;this.vote=null;this.sight=null;this.asked=0;this.recent=[];this.jumped=0;
  }
  get scene(){return this.scenes[this.index] ?? null;}
  get into(){return this.session.elapsed-this.session.current.at;}
  // Who's in the picture, for the replay: Dot, what's chasing you, the herd, the rocket's clock.
  get cast(){
    const scene=this.scene,chase=this.chase,launch=this.launched===undefined ? null : this.time-this.launched;
    return {era:this.era,dot:scene?.bring==='dot',cat:Boolean(chase?.cat),car:Boolean(chase?.car),ahead:Boolean(chase?.ahead),gap:chase ? Math.round(chase.gap*100)/100 : -1,
      herd:scene?.sight?.kind==='herd',fire:Boolean(scene?.fire),saturn:launch!==null && launch<115 ? Math.round(launch*10)/10 : -1};
  }
  power(scene=this.scene){
    const level=storyLevels(scene,this.effort)[1];
    return level===null ? 0 : Math.round(this.session.ftp*level*this.session.intensity/10000);
  }
  fill(text){return text.replace(/\{name\}/g,this.io.name || 'friend').replace(/\{w\}/g,this.power());}
  parse(row){
    const [at,who,text,only]=row.split('|');
    if(only && (only[0]==='!' ? this.flags.has(only.slice(1)) : !this.flags.has(only)))return null;
    return {at:Number(at),who,text:this.fill(text)};
  }
  speak(who,text,{urgent=false}={}){
    if(!text)return;
    const cast=storyCast[who] ?? storyCast.o;
    this.queue.push({who,text:this.fill(text),cast,at:this.time,urgent});
  }
  enter(index){
    this.leave();
    this.index=index;
    const scene=this.scene;
    this.lines=(scene.say ?? []).map(row=>this.parse(row)).filter(Boolean).sort((a,b)=>a.at-b.at);
    if(scene.era && scene.era!==this.era)this.travel(scene.era);
    this.chase=scene.chase ? {...scene.chase,gap:.5,caught:false} : null;
    this.vote=scene.choice ? {...scene.choice,sum:0,seconds:0,value:0,need:Math.round(this.session.ftp*storyEfforts[this.effort].vote*(scene.choice.level ?? 1)*this.session.intensity/10000),done:false} : null;
    if(this.vote)this.lines.unshift({at:0,...(([,who,text])=>({who,text}))(scene.choice.ask.split('|'))});
    this.sight=scene.sight ? {...scene.sight,id:index,seen:null,ready:!scene.sight.delay,from:this.time} : null;
    this.idle=this.gap(scene);
    // Give the actors a head start on what's coming up.
    for(const line of this.lines.slice(0,4))this.io.rehearse?.(this.part(line.who,line.text));
    this.io.change?.();
  }
  leave(){
    if(this.vote && !this.vote.done)this.decide();
    const chase=this.chase;
    if(chase && this.into>=0){
      const won=!chase.caught && chase.gap>=.42;
      if(won)this.won++;
      if(this.scene)this.io.mark?.(won ? 'win' : 'chase',won ? chase.win : chase.lose,this.scene.label,{score:won ? 9 : 5,before:9,after:2});
    }
    if(this.scene?.film)this.filmed(this.scene);
    this.chase=null;
  }
  filmed(scene){
    this.io.mark?.(this.era==='apollo' ? 'moon' : 'story',scene.film,storyEras[this.era].year,{score:10,before:12,after:scene.filmAt ? 4 : 2});
    scene.film=null;
  }
  travel(era){
    this.era=era;this.jumped++;
    this.io.jump?.(era);
    this.io.mark?.('jump',era==='now' ? 'Back to today' : (era==='apollo' ? 'You land on ' : era==='between' ? 'You land at ' : 'You land in ')+storyEras[era].year,storyEras[era].place,{score:era==='now' ? 5 : 8,before:3,after:9});
  }
  part(who,text){const cast=storyCast[who] ?? storyCast.o;return {text:this.fill(text),voice:cast.voice,style:cast.style,pitch:cast.pitch,rate:cast.rate};}
  // The longest silence in a scene, for a remark from Gemini.
  gap(scene){
    if(scene.seconds<140 || scene.choice)return null;
    let best=null;
    this.lines.forEach((line,i)=>{
      const from=line.at+line.text.split(' ').length/2.6+1,to=this.lines[i+1]?.at ?? scene.seconds-8;
      if(to-from>27 && (!best || to-from>best.to-best.from))best={from,to};
    });
    return best;
  }
  decide(){
    const vote=this.vote,average=vote.seconds ? vote.sum/vote.seconds : 0,side=average>=vote.need ? 'hard' : 'easy',pick=vote[side];
    vote.done=true;vote.side=side;
    for(const other of [vote.hard,vote.easy])this.flags.delete(other.flag);
    this.flags.add(pick.flag);
    this.choices.push({title:pick.title,side,flag:pick.flag});
    // The road you didn't take is gone: its scenes and its watts are replaced from here on.
    let i=this.index+1;
    while(!this.scenes[i]?.paths && i<this.scenes.length)i++;
    for(;this.scenes[i]?.paths;i++){
      const paths=this.scenes[i].paths,next={...paths[side]},[start,end]=storyLevels(next,this.effort);
      this.scenes[i]=next;
      for(const target of [this.session.blocks[i],this.session.plan.steps[i]])Object.assign(target,{start,end});
    }
    const [who,text]=pick.say.split('|');
    this.speak(who,text,{urgent:true});
    this.io.mark?.('choice',pick.title,'You chose with your legs',{score:6,before:7,after:3});
    this.io.change?.();
  }
  step(dt,watts){
    this.time+=dt;
    const power=Math.max(0,Number.isFinite(watts) ? watts : 0);
    this.watts+=(power-this.watts)*(1-Math.exp(-dt/3));
    if(this.session.index!==this.index)this.enter(this.session.index);
    const scene=this.scene,into=this.into;
    if(scene.film && scene.filmAt && into>=scene.filmAt)this.filmed(scene);
    while(this.lines.length && this.lines[0].at<=into){
      const line=this.lines.shift();
      // Skipped ahead, or a long pause: old lines stay unsaid.
      if(into-line.at<10)this.speak(line.who,line.text);
    }
    if(this.lines[0] && this.lines[0]!==this.warmed){this.warmed=this.lines[0];for(const line of this.lines.slice(0,2))this.io.rehearse?.(this.part(line.who,line.text));}
    if(this.vote && !this.vote.done){
      // The first seconds are for listening; the last twenty decide.
      const left=this.session.current.finish-this.session.elapsed;
      if(left<=24){this.vote.sum+=power*dt;this.vote.seconds+=dt;}
      this.vote.value=(this.vote.seconds>1 ? this.vote.sum/this.vote.seconds : this.watts)/this.vote.need;
      this.vote.left=Math.max(0,left-4);
      if(left<=4)this.decide();
    }
    if(this.chase){
      const chase=this.chase,ratio=this.watts/Math.max(1,this.power());
      if(into>4)chase.gap=Math.min(1,chase.gap+Math.max(-.045,Math.min(.03,(ratio-.95)*.08))*dt);
      if(chase.gap<=0){
        chase.gap=.3;
        if(!chase.caught){chase.caught=true;this.caught++;this.io.hit?.();}
      }
    }
    if(this.sight && !this.sight.ready && into>=this.sight.delay){this.sight.ready=true;this.sight.from=this.time;if(this.sight.kind==='saturn')this.launched=this.time;}
    if(this.sight?.ready && this.sight.seen===null && this.time-this.sight.from>(this.sight.wait ?? 4))this.sight.seen=false;
    if(this.sight?.seen!==null && this.sight && !this.sight.told){
      this.sight.told=true;
      for(const row of (this.sight.seen ? this.sight.say : this.sight.else) ?? []){const line=this.parse(row);if(line)this.speak(line.who,line.text);}
    }
    if(this.idle && this.io.ask && this.asked<3 && into>this.idle.from && into<this.idle.to-20){const until=this.idle.to;this.idle=null;void this.remark(until);}
    this.talk();
  }
  talk(){
    if(this.line && this.time>=this.line.until && (!this.line.busy || this.time>this.line.until+7)){this.line=null;this.io.change?.();}
    if(this.line && !(this.queue[0]?.urgent && this.time-this.line.at>2.5))return;
    // A line that waited too long has missed its moment.
    while(this.queue.length && this.time-this.queue[0].at>14)this.queue.shift();
    const next=this.queue.shift();
    if(!next)return;
    const line={...next,at:this.time,until:this.time+1.2+next.text.split(' ').length/2.7,busy:true};
    this.line=line;
    this.recent.push(next.cast.name+': '+next.text);if(this.recent.length>6)this.recent.shift();
    Promise.resolve(this.io.perform?.(this.part(next.who,next.text))).catch(()=>{}).then(()=>{line.busy=false;});
    this.io.change?.();
  }
  // Otis, on his own initiative: one remark about how you're riding, in character.
  async remark(until){
    this.asked++;
    const scene=this.scene,index=this.index;
    try{
      const text=await this.io.ask('You are Otis, a witty, fussy, warm-hearted Victorian time machine who now lives inside a cyclist’s bike computer, talking to the rider mid-ride. '+
        'Say ONE funny or kind remark about how they are riding right now, using the numbers. One or two short spoken sentences, 26 words at most. '+
        'No plot, no new characters, no emoji, no lists, no greeting, no tools. Do not repeat anything already said.\n\n'+
        ['Year: '+storyEras[this.era].year+' ('+storyEras[this.era].place+')','What is happening: '+scene.label,'Rider’s name: '+(this.io.name || 'unknown'),
          'Power: '+Math.round(this.watts)+' W, target '+this.power()+' W, FTP '+this.session.ftp+' W','Minutes ridden: '+Math.round(this.time/60),
          'Just said: '+this.recent.slice(-4).join(' / ')].join('\n'));
      const line=SaturdayCoach.tidy(text);
      if(line && this.index===index && this.into<until-line.split(' ').length/2.6)this.speak('o',line);
    }catch{/* he keeps it to himself */}
  }
  result(){
    const total=this.session.total,done=this.session.elapsed>=total*.93;
    return {episode:this.episode.id,title:this.episode.title,done,choices:this.choices,caught:this.caught,won:this.won,gear:done ? this.episode.gear : null,minutes:Math.round(this.session.elapsed/60)};
  }
}

const ridgeStory=(()=>{
  const key='ridge-story-v1',node=(tag,name,text)=>{const el=document.createElement(tag);if(name)el.className=name;if(text!==undefined)el.textContent=text;return el;};
  const blank=()=>({version:1,effort:'workout',voice:'auto',done:{},extra:[]});
  let io=null,ride=null,film=null,hud=null,writing=false,note='';
  function load(){
    try{const value=JSON.parse(localStorage.getItem(key));if(value?.version===1)return {...blank(),...value};}catch{}
    return blank();
  }
  function save(state){try{localStorage.setItem(key,JSON.stringify(state));return true;}catch{return false;}}
  const flagsBefore=(state,id)=>{
    const list=[];
    for(const episode of storySeason.episodes){if(episode.id===id)break;list.push(...(state.done[episode.id]?.flags ?? []));}
    return list;
  };
  const find=(state,id)=>storySeason.episodes.find(item=>item.id===id) ?? state.extra.find(item=>item.id===id);
  const nextUp=state=>storySeason.episodes.find(item=>!state.done[item.id]) ?? null;

  // ---------- Riding ----------
  function begin(session,plan,setup){
    const state=load(),{episode,effort}=plan.story;
    end();
    ride=new StoryRide(episode,effort,session,{...setup,flags:flagsBefore(state,episode.id),
      perform:line=>{
        const voice=load().voice;
        return voice==='off' || !setup.sound() ? null : coachVoice.perform(line,voice!=='phone');
      },
      rehearse:line=>{if(load().voice==='auto' && setup.sound())void coachVoice.rehearse(line);},
      change:paint,jump:flash,hit(){hud?.classList.remove('hit');void hud?.offsetWidth;hud?.classList.add('hit');}});
    paint();
    return ride;
  }
  function finish(){
    if(!ride)return null;
    if(ride.scene)ride.leave();
    const result=ride.result();
    if(result.done){
      const state=load(),old=state.done[result.episode];
      state.done[result.episode]={at:Date.now(),flags:result.choices.map(item=>item.flag),choices:result.choices.map(item=>item.title),times:(old?.times ?? 0)+1};
      result.saved=save(state);
    }
    end();
    return result;
  }
  function end(){
    if(ride){coachVoice.stop();ride=null;}
    if(hud)hud.hidden=true;
    document.querySelector('.view')?.removeAttribute('data-story');
  }

  // ---------- On screen ----------
  function build(){
    if(hud)return hud;
    hud=node('div','story-hud');hud.id='story-hud';hud.hidden=true;
    hud.innerHTML='<div class="story-hole"></div><div class="story-flash"><i></i><i></i><b></b></div>'+
      '<div class="story-place"><strong></strong><span></span></div>'+
      '<div class="story-chase" hidden><span></span><div><i></i></div><em></em></div>'+
      '<div class="story-vote" hidden><p>Choose with your legs</p><div class="story-vote-hard"><b></b><small></small></div><div class="story-vote-bar"><i></i><u></u></div><div class="story-vote-easy"><b></b><small></small></div><time></time></div>'+
      '<div class="story-line" role="status"><b></b><p></p></div>';
    document.querySelector('.view').append(hud);
    return hud;
  }
  const $=name=>hud.querySelector(name);
  function paint(){
    if(!ride)return;
    build();hud.hidden=false;
    document.querySelector('.view').dataset.story='true';
    const era=storyEras[ride.era];
    $('.story-place strong').textContent=era.year;
    $('.story-place span').textContent=ride.scene?.label ?? ride.episode.title;
    hud.dataset.era=ride.era;
    const line=ride.line,box=$('.story-line');
    box.classList.toggle('on',Boolean(line));
    if(line){$('.story-line b').textContent=line.cast.name;$('.story-line p').textContent=line.text;box.dataset.who=line.who;}
  }
  function frame(){
    if(!ride || !hud)return;
    const vote=ride.vote,chase=ride.chase,voting=Boolean(vote && !vote.done);
    $('.story-vote').hidden=!voting;
    if(voting){
      $('.story-vote-hard b').textContent=vote.hard.title;$('.story-vote-hard small').textContent='Hold '+vote.need+' W or more';
      $('.story-vote-easy b').textContent=vote.easy.title;$('.story-vote-easy small').textContent='Ease off';
      $('.story-vote-bar i').style.height=Math.round(Math.min(1,vote.value/1.5)*100)+'%';
      $('.story-vote').dataset.side=vote.value>=1 ? 'hard' : 'easy';
      $('.story-vote time').textContent=Math.ceil(vote.left ?? 40)+' s';
    }
    $('.story-chase').hidden=!chase;
    if(chase){
      const yards=Math.round(chase.ahead ? (chase.gap-.42)*20 : chase.cat || chase.car ? Math.max(0,(chase.gap-.2)*12) : 3+chase.gap*55);
      $('.story-chase span').textContent=chase.who;
      $('.story-chase i').style.width=Math.round(chase.gap*100)+'%';
      $('.story-chase em').textContent=chase.ahead ? (yards>=0 ? 'You lead by '+yards+' yd' : Math.abs(yards)+' yd ahead of you') : yards<1 ? 'Right beside you!' : yards+' yd behind you';
      $('.story-chase').dataset.close=String(chase.gap<.3);
    }
    const scene=ride.scene;
    $('.story-hole').style.opacity=scene?.storm ? (chase ? .25+.75*(1-chase.gap) : scene.storm*.6).toFixed(2) : 0;
  }
  // The jump: everything goes white and gold, clock hands spin, and it's another year.
  function flash(era){
    build();
    const box=$('.story-flash');
    $('.story-flash b').textContent=storyEras[era].year;
    box.classList.remove('go');void box.offsetWidth;box.classList.add('go');
    ride?.io.sound?.() && chime();
  }
  let context=null;
  function chime(){
    try{
      const Context=window.AudioContext || window.webkitAudioContext;context??=new Context();
      if(context.state==='suspended')void context.resume();
      const now=context.currentTime,out=context.createGain();out.gain.setValueAtTime(.0001,now);out.gain.exponentialRampToValueAtTime(.16,now+.5);out.gain.exponentialRampToValueAtTime(.0001,now+3);out.connect(context.destination);
      for(const [from,to,type] of [[90,880,'sawtooth'],[180,1320,'triangle'],[45,440,'sine']]){
        const tone=context.createOscillator(),soft=context.createBiquadFilter();tone.type=type;soft.type='lowpass';soft.frequency.setValueAtTime(300,now);soft.frequency.exponentialRampToValueAtTime(4200,now+.8);
        tone.frequency.setValueAtTime(from,now);tone.frequency.exponentialRampToValueAtTime(to,now+.75);tone.frequency.exponentialRampToValueAtTime(to*.5,now+3);tone.connect(soft).connect(out);tone.start(now);tone.stop(now+3);
      }
      // Four o'clock.
      for(let i=0;i<4;i++){const bell=context.createOscillator(),gain=context.createGain(),at=now+.9+i*.42;bell.frequency.value=659;gain.gain.setValueAtTime(.12,at);gain.gain.exponentialRampToValueAtTime(.0001,at+1);bell.connect(gain).connect(context.destination);bell.start(at);bell.stop(at+1);}
    }catch{}
  }

  // ---------- Choosing an episode ----------
  function dialog(id,label){
    let box=document.getElementById(id);
    if(!box){box=document.createElement('dialog');box.id=id;box.className='story-dialog';box.setAttribute('aria-label',label);document.body.append(box);box.addEventListener('click',event=>{if(event.target===box)box.close();});}
    return box;
  }
  function choice(label,value,options,change){
    const field=node('fieldset','story-options');field.append(node('legend','',label));
    for(const [id,name,hint] of options){
      const button=node('button','',name);button.type='button';button.setAttribute('aria-pressed',String(id===value));if(hint)button.title=hint;
      button.addEventListener('click',()=>change(id));field.append(button);
    }
    return field;
  }
  function open(){
    const box=dialog('story-dialog','Story ride'),state=load(),up=nextUp(state);
    box.replaceChildren();
    const close=node('button','story-close','×');close.type='button';close.setAttribute('aria-label','Close');close.addEventListener('click',()=>box.close());
    const head=node('header','story-head');
    head.append(node('p','story-kicker','Story ride · Season one'),node('h2','',storySeason.title),
      node('p','',up ? (up.id==='e1' ? 'Somebody has stolen an hour from every day in history. A time machine has moved into your bike computer, and it needs your legs. Six rides, thirty minutes each.' : 'Next: '+up.title+'. '+up.tease) : 'You finished the season. Ride any episode again and choose differently.'),close);
    const settings=node('div','story-settings'),again=change=>{const now=load();change(now);save(now);open();};
    settings.append(choice('How hard?',state.effort,Object.entries(storyEfforts).map(([id,item])=>[id,item.name,item.note]),value=>again(now=>{now.effort=value;})),
      choice('Voices',state.voice,[['auto','Real voices','Gemini’s voices when your Coach is connected, the phone’s voice when it isn’t'],['phone','Phone voice'],['off','Captions only']],value=>again(now=>{now.voice=value;})));
    settings.append(node('p','story-hint',storyEfforts[state.effort].note+'. Choices are made with your legs: push past the line, or ease off.'));
    const list=node('div','story-list');
    storySeason.episodes.forEach((episode,i)=>list.append(card(episode,i+1,state,episode===up)));
    box.append(head,settings,list,extras(state));
    const line=node('p','story-status',note);line.setAttribute('role','status');box.append(line);
    if(!box.open)box.showModal();
  }
  function card(episode,number,state,isNext){
    const done=state.done[episode.id],locked=number && !done && !isNext,item=node('article','story-card');
    item.dataset.era=episode.era ?? storyScenes(episode).find(scene=>scene.era && scene.era!=='now')?.era ?? 'now';
    item.dataset.state=done ? 'done' : locked ? 'locked' : 'next';
    const text=node('div','');
    text.append(node('small','',(number ? 'Episode '+number : 'Written for you')+(done ? ' · Done' : '')),node('h3','',episode.title),
      node('p','',locked ? 'Finish episode '+(number-1)+' first.' : done?.choices?.length ? 'You chose: '+done.choices.join(', ')+'.' : episode.tease),
      node('small','story-type','30 min · '+episode.type));
    const go=node('button',isNext || !number && !done ? 'story-go' : 'story-again',done ? 'Ride again' : 'Ride');go.type='button';go.disabled=Boolean(locked);
    go.addEventListener('click',()=>void start(episode,go));
    item.append(text,go);
    return item;
  }
  async function start(episode,button){
    if(!io)return;
    const label=button.textContent;button.disabled=true;button.textContent='Loading the road…';note='';
    let problem='';
    try{problem=await io.start(storyPlan(episode,load().effort),episode);}catch(error){console.error('Story',error);problem='Couldn’t load that road. Check your connection and try again.';}
    button.disabled=false;button.textContent=label;
    if(problem){note=problem;open();}else dialog('story-dialog','Story ride').close();
  }

  // ---------- After the ride ----------
  function curtain(result,{replay=null}={}){
    const box=dialog('story-end','Episode finished'),state=load(),up=nextUp(state),episode=find(state,result.episode);
    box.replaceChildren();
    const head=node('header','story-head');
    head.append(node('p','story-kicker',result.done ? 'Episode finished' : 'To be continued'),node('h2','',result.title),
      node('p','',result.done ? 'Saved. Otis will remember what you did.' : 'You stopped '+result.minutes+' minutes in, so this one isn’t finished yet. Ride it again whenever you like.'));
    const facts=node('ul','story-facts');
    for(const item of result.choices)facts.append(node('li','','You chose: '+item.title));
    if(result.gear)facts.append(node('li','','Found: '+result.gear));
    if(result.won)facts.append(node('li','',result.won===1 ? 'Won one chase' : 'Won '+result.won+' chases'));
    if(result.caught)facts.append(node('li','',result.caught===1 ? 'Got caught once. Nobody has to know.' : 'Got caught '+result.caught+' times. Nobody has to know.'));
    box.append(head,facts);
    if(result.done && up && storySeason.episodes.includes(episode))box.append(node('p','story-tease','Next time: '+up.title+'. '+up.tease));
    else if(result.done && !up && result.episode==='e6')box.append(node('p','story-tease','That’s the season. Thank you for winding him.'.replace('winding him',state.done.e6?.flags?.includes('wound') ? 'winding him' : 'walking him home')));
    const row=node('div','story-actions');
    if(replay){const watch=node('button','watch-replay','▶ Watch highlights');watch.type='button';watch.addEventListener('click',()=>replay(box));row.append(watch);}
    const done=node('button','story-go','Done');done.type='button';done.addEventListener('click',()=>box.close());row.append(done);
    box.append(row);
    if(!box.open)box.showModal();
  }

  // ---------- Episodes written by Gemini ----------
  /* Gemini writes the words; the workout, the timing and the choices come from this template, so
     what it sends can't make a ride unsafe or endless. */
  const shape=[['w',220,[45,66],5,'now'],['c',50,82,2],['J',25,130,1],['a',90,55,3,'*'],['b',180,92,4],['r',70,54,2],['b2',180,97,4],['V',45,null,0],
    ['F',[['x1',150,104,3],['x2',60,54,1],['x3',150,105,3]],[['x1',150,86,3],['x2',60,56,1],['x3',150,88,3]]],['r2',70,54,2],['p',150,103,3],['J2',25,130,1],['z',335,[58,42],5,'now']];
  const worlds=['river','freeze','boom','ice','apollo'];
  function prompt(state){
    const name=io?.name?.() || 'the rider',past=storySeason.episodes.filter(item=>state.done[item.id]).map(item=>item.title+' (chose: '+(state.done[item.id].choices ?? []).join(', ')+')').join('; ');
    return 'Write one new, self-contained episode of an audio comedy-adventure that plays while a cyclist rides an indoor trainer for 30 minutes. Reply with JSON only, no markdown, no tools.\n'+
      'Cast (use only these ids as speakers): o = Otis, a witty, fussy, warm Victorian time machine living in the bike computer; d = Dot, fearless 1884 mail rider; q = Professor Quill, his inventor; i = Ida, deadpan 1895 orange grower; b = Buck, shameless 1925 land salesman.\n'+
      'Setting: real Central Florida roads. Pick ONE past era id: river (1884 St. Johns River steamboats), freeze (the 1895 Great Freeze), boom (the 1925 land boom), ice (the Ice Age: mammoths, sabertooths), apollo (July 16, 1969, launch day).\n'+
      'The rider is called {name}; write {name} where they are addressed and {w} for the watts they must hold. Mystery, big adventure and jokes. Historically accurate facts only. Each line is one or two short spoken sentences, 24 words at most. No swearing, no real living people, no emoji.\n'+
      'So far: '+(past || 'nothing yet')+'. Rider: '+name+'. Titles already used: '+[...storySeason.episodes,...state.extra].map(item=>item.title).join(', ')+'.\n'+
      'JSON: {"title":"","tease":"one sentence","era":"","scenes":{'+shape.filter(row=>row[0]!=='V' && row[0]!=='F').map(([id,,,count])=>'"'+id+'":{"label":"2-4 words","lines":['+Array(count).fill('["o",""]').join(',')+']}').join(',')+
      '},"choice":{"ask":["o","describe both options: push hard for one, ease off for the other"],"hard":{"title":"2-5 words","say":["d",""]},"easy":{"title":"2-5 words","say":["o",""]}},'+
      '"hardPath":{'+shape.find(row=>row[0]==='F')[1].map(([id,,,count])=>'"'+id+'":{"label":"","lines":['+Array(count).fill('["o",""]').join(',')+']}').join(',')+'},"easyPath":{same keys and counts}}\n'+
      'Scene meaning: w warm-up today, c charging the jump, J the jump (shout), a arriving in the past, b and b2 long efforts, r and r2 rests, x1-x3 what follows the choice, p last push while the hole in time chases you, J2 jump home (shout), z cool-down today with the ending.';
  }
  function compose(text){
    const raw=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1)),tidy=(value,max)=>String(value ?? '').replace(/[|*_#`<>]/g,'').replace(/\s+/g,' ').trim().slice(0,max);
    if(!worlds.includes(raw.era))throw new Error('No era');
    const who=id=>['o','d','q','i','b'].includes(id) ? id : 'o';
    const make=([id,seconds,power,count,era],source,extra={})=>{
      const part=source?.[id],lines=(Array.isArray(part?.lines) ? part.lines : []).map(row=>[who(row?.[0]),tidy(row?.[1],210)]).filter(row=>row[1]).slice(0,count+1);
      if(count && !lines.length)throw new Error('Scene '+id+' is empty');
      const span=(seconds-6)/Math.max(1,lines.length);
      return [id,seconds,power,{label:tidy(part?.label,34) || 'Ride',...(era ? {era:era==='*' ? raw.era : era} : {}),say:lines.map(([speaker,words],i)=>Math.round((seconds<30 ? 1 : 3)+i*span)+'|'+speaker+'|'+words),...extra}];
    };
    const side=(name,fallback)=>({title:tidy(raw.choice?.[name]?.title,40) || fallback,flag:'x-'+name,say:who(raw.choice?.[name]?.say?.[0])+'|'+(tidy(raw.choice?.[name]?.say?.[1],200) || 'Right then!')});
    const scenes=shape.map(row=>{
      if(row[0]==='V'){const ask=tidy(raw.choice?.ask?.[1],260);if(!ask)throw new Error('No choice');
        return ['choose',45,null,{label:'Choose',choice:{ask:'0|'+who(raw.choice.ask[0])+'|'+ask,hard:side('hard','Go for it'),easy:side('easy','Take it easy')}}];}
      if(row[0]==='F')return {fork:{hard:row[1].map(part=>make(part,raw.hardPath,part[0]==='x2' ? {} : {chase:raw.era==='ice' ? {who:'The sabertooth',cat:true,win:'You outran a sabertooth',lose:'The sabertooth got close'} : {who:'The hole in time',win:'You got away',lose:'That was close'}})),easy:row[2].map(part=>make(part,raw.easyPath))}};
      return make(row,raw.scenes,row[0]==='p' ? {storm:.6,chase:{who:'The hole in time',win:'You outran the missing hour',lose:'The missing hour got a bite'}} : {});
    });
    const title=tidy(raw.title,44);
    if(!title)throw new Error('No title');
    const routes={river:'featured-lake-monroe',freeze:'featured-clermont-hills',boom:'featured-cocoa-beach',ice:'featured-cross-seminole',apollo:'featured-space-coast'};
    return {id:'x'+Date.now().toString(36),title,tease:tidy(raw.tease,170),route:routes[raw.era],era:raw.era,type:'Long efforts and a chase',gear:null,scenes};
  }
  function extras(state){
    const box=node('section','story-extras');
    if(!state.done.e1)return box;
    box.append(node('h3','','More from Otis'),node('p','','Gemini can write you a brand-new episode, with the same cast and its own choices. It’s sent your first name and the choices you’ve made so far.'));
    const list=node('div','story-list');
    for(const episode of state.extra)list.append(card(episode,0,state,false));
    box.append(list);
    const write=node('button','story-again',writing ? 'Writing… this takes a minute' : 'Write me a new episode');write.type='button';write.disabled=writing;
    write.addEventListener('click',()=>void author());
    box.append(write);
    return box;
  }
  async function author(){
    if(writing)return;
    writing=true;note='';open();
    try{
      const text=await window.ridgeCoach?.quick?.(prompt(load()),120000);
      if(!text)note='Connect your Coach first (Coach → settings), then ask again.';
      else{
        const episode=compose(text),state=load();
        state.extra=[episode,...state.extra].slice(0,4);
        note=save(state) ? '“'+episode.title+'” is ready.' : 'It was written, but this device has no room to save it.';
      }
    }catch(error){console.warn('Story writer',error);note='That one didn’t come out right. Try again.';}
    writing=false;
    if(document.getElementById('story-dialog')?.open)open();
  }

  return {bind(value){io=value;},open,begin,finish,end,frame,curtain,compose,prompt,
    get ride(){return ride;},
    // What story-world.js should build around you.
    get scene(){
      if(!ride)return null;
      const scene=ride.scene;
      return {era:ride.era,dot:scene?.bring==='dot',chase:ride.chase,sight:ride.sight,fire:Boolean(scene?.fire),storm:scene?.storm ?? 0,time:ride.time};
    }};
})();
window.ridgeStory=ridgeStory;
