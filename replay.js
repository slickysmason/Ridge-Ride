'use strict';

/* The Broadcast Replay: about a minute of highlights after a ride, filmed by helicopter, motorbike
   and roadside cameras. While you ride, the last few seconds are always kept; when something happens
   (a sprint, catching Santa, your biggest effort) those seconds are saved as a clip. Playback draws
   the saved riders back into the same world, so there's no video file and nothing leaves the device. */
const ridgeReplay=(()=>{
  const RATE=.125, KEEP=17, MOST=7;          // seconds between samples, seconds kept, clips shown
  let buffer=[], clips=[], waiting=[], best=null, effort=[], last=-1, info=null, play=null, music=null;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), mix=(a,b,t)=>a+(b-a)*t;
  const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  const poseOf=p=>({x:p.x,y:p.y,z:p.z,yaw:p.yaw,grade:p.grade ?? 0,width:p.width ?? 7,distance:p.distance,station:p.station,elevation:p.elevation});
  function reset(){buffer=[];clips=[];waiting=[];effort=[];best=null;last=-1;info=null;}

  // ---------- While you ride ----------
  /* scene: {t, point, lane, phase, speed, watts, bots, route, saturday, unit, label} */
  function record(scene){
    if(play)return;
    if(scene.t<last-1)reset();
    if(scene.t-last<RATE)return;
    last=scene.t;info=scene;
    const now=performance.now(),earth=Boolean(scene.route.earth),bots=[];
    for(const bot of scene.bots){
      if(bot.visible===false || bot.gone || bots.length>=20)continue;
      const pose=earth ? bot.path?.pose() : null;
      if(earth && !pose)continue;
      const gap=earth ? Math.hypot(pose.x-scene.point.x,pose.z-scene.point.z) : Math.abs(bot.distance-scene.point.distance);
      if(gap>90)continue;
      bots.push({bot,d:bot.distance,lane:bot.lane,phase:bot.phase,speed:bot.speed,pose:pose && poseOf(pose),
        talk:bot.talkUntil>now ? bot.talk : null,peel:Boolean(bot.peeling || bot.rollingOff)});
    }
    const d=scene.saturday;
    buffer.push({t:scene.t,p:poseOf(scene.point),lane:scene.lane,phase:scene.phase,speed:scene.speed,watts:scene.watts ?? 0,bots,
      car:d?.car ? {...d.car} : null,sleigh:d?.sleigh ? {...d.sleigh} : null,rocket:d?.rocket ? {...d.rocket} : null,tale:scene.tale ?? null});
    while(buffer.length && buffer[0].t<scene.t-KEEP)buffer.shift();
    for(const clip of [...waiting])if(scene.t>=clip.to){waiting.splice(waiting.indexOf(clip),1);keep(clip,scene);}
    big(scene);
  }
  // Something worth showing just happened (or is happening).
  function mark(kind,title,detail='',{score=5,before=6.5,after=3.5,slow=false}={}){
    if(play || !info)return;
    const at=info.t;
    waiting.push({kind,title,detail,score,at,from:at-Math.min(before,KEEP-after-1),to:at+after,slow});
  }
  function keep(clip,scene){
    const samples=buffer.filter(s=>s.t>=clip.from-RATE && s.t<=clip.to+RATE);
    if(samples.length<8)return;
    clip.samples=samples;
    if(scene.route.earth){
      // The road from the start of the clip to well past the end of it: what's ahead isn't kept otherwise.
      clip.road=samples.map(s=>s.p);
      const end=scene.point.distance;
      for(let ahead=6;ahead<=168;ahead+=6){try{clip.road.push(poseOf(scene.route.at(end+ahead)));}catch{break;}}
      clip.earth=scene.route.earth;
    }else clip.route=scene.route;
    // Two highlights of the same few seconds: the better one stays.
    const rival=clips.find(other=>Math.abs(other.at-clip.at)<9);
    if(rival){if(rival.score>=clip.score)return;clips.splice(clips.indexOf(rival),1);}
    const same=clips.filter(other=>other.kind===clip.kind);
    if(same.length>=2)clips.splice(clips.indexOf(same.reduce((a,b)=>a.score<=b.score ? a : b)),1);
    clips.push(clip);
    if(clips.length>12)clips.splice(clips.indexOf(clips.reduce((a,b)=>a.score<=b.score ? a : b)),1);
  }
  // Your biggest 12 seconds of the ride, noticed as it ends.
  function big(scene){
    if(!Number.isFinite(scene.watts))return;
    effort.push(scene.watts);
    if(effort.length>12/RATE)effort.shift();
    if(scene.t<45 || effort.length<12/RATE)return;
    const average=effort.reduce((a,b)=>a+b,0)/effort.length;
    if(!best || average>best.watts*1.02)best={watts:average,at:scene.t,saved:false};
    else if(!best.saved && scene.t-best.at>1.5 && (scene.t>240 || best.watts>250)){
      best.saved=true;
      clips=clips.filter(clip=>clip.kind!=='effort');
      const clip={kind:'effort',title:'Biggest effort of the ride',detail:Math.round(best.watts)+' watts for 12 seconds',score:4,at:best.at-3,from:best.at-9,to:best.at+.8};
      keep(clip,scene);
    }
  }
  function closing(title,detail){
    if(!info || play)return;
    for(const clip of waiting)keep({...clip,to:info.t},info);
    waiting=[];
    const clip={kind:'finish',title,detail,score:6,at:info.t-.5,from:info.t-8,to:info.t};
    if(info.t>30)keep(clip,info);
  }
  // The clips to keep with the ride (ride-films.js packs them).
  function chosen(){
    return [...clips].sort((a,b)=>b.score-a.score || b.at-a.at).slice(0,MOST).sort((a,b)=>a.at-b.at);
  }

  // ---------- Cameras ----------
  // Each gives where the camera is and where it looks, from the rider's spot, the way they're heading
  // and how far through the shot we are.
  const cameras={
    heli:{fov:40,place(c,o,u,s){const a=s.yaw+2.5-u*1.1,r=25-u*4;o.set(c.x+s.fx*7+Math.sin(a)*r,c.y+15+u*3,c.z+s.fz*7+Math.cos(a)*r);},aim(c,o,s){o.set(c.x+s.fx*7,c.y+.6,c.z+s.fz*7);}},
    moto:{fov:44,place(c,o,u,s){const f=6.8-u*2;o.set(c.x+s.fx*f-s.rx*2.9,c.y+1.4,c.z+s.fz*f-s.rz*2.9);},aim(c,o,s){o.set(c.x-s.fx*1,c.y+1.05,c.z-s.fz*1);}},
    side:{fov:46,place(c,o,u,s){const f=-1+u*3.5;o.set(c.x+s.fx*f-s.rx*4.6,c.y+1.25,c.z+s.fz*f-s.rz*4.6);},aim(c,o,s){o.set(c.x+s.fx*1.4,c.y+1.0,c.z+s.fz*1.4);}},
    low:{fov:58,place(c,o,u,s){o.set(c.x-s.fx*4.6-s.rx*1.5,c.y+.75+u*.5,c.z-s.fz*4.6-s.rz*1.5);},aim(c,o,s){o.set(c.x+s.fx*8,c.y+1.2,c.z+s.fz*8);}},
    road:{fov:34,fixed:true,place(c,o,u,s){o.set(s.spot.x-s.srx*3.9,s.spot.y+1.2,s.spot.z-s.srz*3.9);},aim(c,o,s){o.set(c.x,c.y+1.05,c.z);}},
    crane:{fov:50,place(c,o,u,s){const f=-7-u*9;o.set(c.x+s.fx*f+s.rx*3,c.y+3+u*13,c.z+s.fz*f+s.rz*3);},aim(c,o,s){o.set(c.x+s.fx*10,c.y+1,c.z+s.fz*10);}},
    // Past you to the launch: the rocket is dead ahead and you ride through the bottom of the picture.
    cape:{fov:50,place(c,o,u,s){const [x,z]=s.launch;o.set(c.x-x*8.5,c.y+1.2,c.z-z*8.5);},aim(c,o,s){const [x,z]=s.launch;o.set(c.x+x*20,c.y+6.6,c.z+z*20);}},
    sky:{fov:62,place(c,o,u,s){o.set(c.x-s.fx*7+s.rx*2.2,c.y+1.5,c.z-s.fz*7+s.rz*2.2);},aim(c,o,s){o.set(c.x+s.fx*20,c.y+5.5,c.z+s.fz*20);}}
  };
  const plans={sprint:['heli','moto'],finish:['road','crane'],santa:['low','sky'],effort:['side','moto'],nemesis:['heli','side'],jump:['crane','moto'],story:['heli','low'],moon:['cape','low'],chase:['low','moto'],choice:['side','road'],speed:['road','moto'],climb:['heli','low'],hard:['moto','heli'],again:['side','road'],heart:['low','moto'],
    start:['crane','side'],rocket:['cape','sky'],bridge:['low','heli'],back:['heli','side'],storm:['sky','low'],win:['road','moto']};

  // ---------- Playback ----------
  const el=id=>document.getElementById('replay-'+id);
  function interface_(){
    let box=el('ui');
    if(box)return box;
    box=document.createElement('section');box.id='replay-ui';box.setAttribute('aria-label','Broadcast replay');box.hidden=true;
    box.innerHTML='<div class="replay-bug"><b>RIDGE</b><span>HIGHLIGHTS</span></div><button type="button" id="replay-close">Close ✕</button>'+
      '<div class="replay-curtain" id="replay-curtain">Getting the cameras in place…</div><div class="replay-wipe" id="replay-wipe"></div><div class="replay-power"><strong id="replay-watts"></strong><small>WATTS</small><strong id="replay-speed"></strong><small id="replay-unit"></small></div>'+
      '<div class="replay-lower" id="replay-lower"><small id="replay-when"></small><strong id="replay-title"></strong><span id="replay-detail"></span></div>'+
      '<div class="replay-slow" id="replay-slow">SLOW MOTION</div><div class="replay-dots" id="replay-dots"></div>'+
      '<div class="replay-end" id="replay-end" hidden><h2 id="replay-end-title"></h2><p id="replay-end-text"></p><div><button type="button" id="replay-again">Watch again</button><button type="button" class="primary" id="replay-done">Done</button></div></div>';
    document.querySelector('#ride-screen .view').append(box);
    el('close').addEventListener('click',stop);el('done').addEventListener('click',stop);
    el('again').addEventListener('click',()=>begin(0));
    box.addEventListener('click',event=>{if(!event.target.closest('button') && play && !play.ended)begin(play.index+1);});
    return box;
  }
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  /* host: {draw(frame), sound, unit, close(), title, text} */
  function open(host){
    const list=host.list ?? chosen();
    if(!list.length)return false;
    interface_().hidden=false;
    document.body.classList.add('replaying');
    play={host,list,index:0,time:0,last:null,ended:false,began:performance.now()};
    el('dots').replaceChildren(...list.map(()=>document.createElement('i')));
    if(host.sound)startMusic();
    begin(0);
    return true;
  }
  function begin(index){
    if(!play)return;
    if(index>=play.list.length){finish();return;}
    if(play.ended && play.host.sound)startMusic();
    Object.assign(play,{index,ended:false,last:null,cut:true,models:new Map(),lead:.55,held:0,loading:false});
    const clip=play.list[index];
    if(!clip.samples){
      // Saved films get each clip ready just before it's shown.
      const show=play;play.loading=true;curtain(true);
      (clip.preparing??=clip.prepare().catch(()=>false)).then(ok=>{
        if(play!==show || play.index!==index || play.ended)return;
        if(!ok){play.list.splice(index,1);el('dots').lastChild?.remove();}
        begin(index);
      });
      return;
    }
    const next=play.list[index+1];
    if(next?.prepare && !next.samples)next.preparing??=next.prepare().catch(()=>false);
    play.time=clip.from;
    el('end').hidden=true;
    el('when').textContent=clock(clip.at)+' INTO THE RIDE';
    el('title').textContent=clip.title;el('detail').textContent=clip.detail;
    for(const id of ['lower','wipe']){const node=el(id);node.style.animation='none';void node.offsetWidth;node.style.animation='';}
    [...el('dots').children].forEach((dot,i)=>dot.className=i<index ? 'done' : i===index ? 'now' : '');
  }
  function curtain(on){el('curtain').classList.toggle('on',on);}
  function finish(){
    curtain(false);
    play.ended=true;stopMusic();
    el('end-title').textContent=play.host.title;el('end-text').textContent=play.host.text;
    el('end').hidden=false;
  }
  function stop(){
    if(!play)return;
    const host=play.host;play=null;stopMusic();
    curtain(false);interface_().hidden=true;document.body.classList.remove('replaying');
    host.close();
  }
  // Where everything was at time t in this clip.
  function at(clip,t){
    const list=clip.samples;
    let i=0;while(i<list.length-2 && list[i+1].t<=t)i++;
    const a=list[i],b=list[Math.min(i+1,list.length-1)],u=b.t>a.t ? clamp((t-a.t)/(b.t-a.t),0,1) : 0;
    const pose=(p,q)=>({x:mix(p.x,q.x,u),y:mix(p.y,q.y,u),z:mix(p.z,q.z,u),yaw:turn(p.yaw,q.yaw,u),grade:mix(p.grade,q.grade,u),width:mix(p.width,q.width,u),
      distance:mix(p.distance,q.distance,u),station:p.station==null ? undefined : mix(p.station,q.station,u),elevation:p.elevation});
    const bots=[];
    for(const now of a.bots){
      const next=b.bots.find(item=>item.bot===now.bot) ?? now;
      let copy=play.models.get(now.bot);
      if(!copy){
        copy=Object.assign(Object.create(null),now.bot,{path:null,groupPreview:0,signalAsk:null,visible:true});
        copy.path={pose:()=>copy.now,ahead:()=>copy.now};
        play.models.set(now.bot,copy);
      }
      copy.distance=mix(now.d,next.d,u);copy.lane=mix(now.lane,next.lane,u);copy.phase=mix(now.phase,next.phase<now.phase-3 ? now.phase : next.phase,u);copy.speed=now.speed;
      copy.peeling=now.peel;copy.rollingOff=false;
      if(now.pose)copy.now=pose(now.pose,next.pose ?? now.pose);
      copy.talk=now.talk ?? '';copy.talkUntil=now.talk ? performance.now()+250 : 0;
      bots.push(copy);
    }
    return {point:pose(a.p,b.p),lane:mix(a.lane,b.lane,u),phase:mix(a.phase,b.phase,u),speed:mix(a.speed,b.speed,u),watts:mix(a.watts,b.watts,u),bots,car:a.car,sleigh:a.sleigh,rocket:a.rocket,
      tale:a.tale && b.tale ? {...a.tale,gap:mix(a.tale.gap,b.tale.gap,u),saturn:mix(a.tale.saturn,b.tale.saturn,u)} : a.tale ?? null};
  }
  // The road of an Earth clip, as the drawing code expects a route.
  function roadOf(clip){
    if(clip.route)return clip.route;
    const road=clip.road;
    return clip.view??={earth:clip.earth,length:Infinity,distanceAtStation:n=>n,at(d){
      if(d<=road[0].distance){const p=road[0],back=p.distance-d;return {...p,distance:d,x:p.x+Math.sin(p.yaw)*back,z:p.z+Math.cos(p.yaw)*back};}
      let low=0,high=road.length-1;
      if(d>=road[high].distance){const p=road[high],on=d-p.distance;return {...p,distance:d,x:p.x-Math.sin(p.yaw)*on,z:p.z-Math.cos(p.yaw)*on};}
      while(low+1<high){const m=low+high>>1;if(road[m].distance<=d)low=m;else high=m;}
      const p=road[low],q=road[high],u=q.distance>p.distance ? (d-p.distance)/(q.distance-p.distance) : 0;
      return {...p,x:mix(p.x,q.x,u),y:mix(p.y,q.y,u),z:mix(p.z,q.z,u),yaw:turn(p.yaw,q.yaw,u),grade:mix(p.grade,q.grade,u),distance:d};
    }};
  }
  function frame(now){
    if(!play || play.ended || play.loading)return;
    const clip=play.list[play.index],dt=play.last===null ? 0 : Math.min(.1,(now-play.last)/1000);
    play.last=now;
    // A short hold at the start of each clip while the scenery there is built.
    if(play.lead>0){
      // Somewhere new: wait (not forever) until the place is built before pulling back the curtain.
      const wait=clip.prepare && play.held<9 && play.host.built?.(roadOf(clip),at(clip,play.time).point)===false;
      if(wait)play.held+=Math.max(dt,.016);else play.lead-=dt;
      curtain(Boolean(clip.prepare) && (wait || play.lead>.3));
    }
    else{
      const near=clip.slow && play.time>clip.at-1.1 && play.time<clip.at+.9;
      play.rate=near ? .32 : 1;
      play.time+=dt*play.rate;
      el('slow').classList.toggle('on',near);
    }
    if(play.time>=clip.to){begin(play.index+1);if(!play || play.ended)return;return frame(now);}
    const state=at(clip,play.time),through=clamp((play.time-clip.from)/(clip.to-clip.from),0,1);
    const pair=plans[clip.kind] ?? plans.effort,second=through>.5,name=pair[second ? 1 : 0],camera=cameras[name];
    const u=second ? (through-.5)*2 : through*2,key=play.index+name;
    const cut=play.cut || play.shot!==key;play.cut=false;play.shot=key;
    if(cut){
      // A roadside camera waits a little way up the road.
      const spot=at(clip,mix(clip.from,clip.to,second ? .8 : .3)).point;
      play.spot={spot,srx:Math.cos(spot.yaw),srz:-Math.sin(spot.yaw)};
      if(play.yaw===undefined || cut)play.yaw=state.point.yaw;
    }
    play.yaw=turn(play.yaw,state.point.yaw,1-Math.exp(-dt*3));
    const s={yaw:play.yaw,fx:-Math.sin(play.yaw),fz:-Math.cos(play.yaw),rx:Math.cos(play.yaw),rz:-Math.sin(play.yaw),...play.spot};
    if(state.rocket)play.launch=[Math.sin(state.rocket.bearing*Math.PI/180),-Math.cos(state.rocket.bearing*Math.PI/180)];
    s.launch=play.launch ?? [s.fx,s.fz];
    play.host.draw({...state,route:roadOf(clip),time:play.time,dt,shot:{id:key,cut,fov:camera.fov*(name==='heli' && !state.bots.length ? .55 : 1),   // on your own, the helicopter zooms in
      set(root,from,to){camera.place(root,from,u,s);camera.aim(root,to,s);}}});
    el('watts').textContent=Math.round(state.watts/5)*5;
    el('speed').textContent=(state.speed*play.host.unit.factor).toFixed(0);el('unit').textContent=play.host.unit.name;
  }

  // ---------- Music: a small drum machine and bass, made on the spot ----------
  function startMusic(){
    stopMusic();
    const Context=window.AudioContext || window.webkitAudioContext;
    if(!Context)return;
    try{
      const c=new Context(),out=c.createGain(),beat=60/118/2;
      out.gain.value=.16;out.connect(c.destination);
      const noise=c.createBuffer(1,c.sampleRate*.2,c.sampleRate),data=noise.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      const hit=(t,level,cut,length)=>{const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=noise;f.type='highpass';f.frequency.value=cut;
        g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.001,t+length);s.connect(f).connect(g).connect(out);s.start(t);s.stop(t+length);};
      const tone=(t,f,length,level,type,drop=1)=>{const o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(drop!==1)o.frequency.exponentialRampToValueAtTime(f*drop,t+length);
        g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.001,t+length);o.connect(g).connect(out);o.start(t);o.stop(t+length);};
      const roots=[55,55,65.4,73.4],stabs=[[220,261.6,329.6],[220,261.6,329.6],[261.6,329.6,392],[293.7,370,440]];
      let step=0,next=c.currentTime+.08;
      const schedule=()=>{
        while(next<c.currentTime+.35){
          const bar=Math.floor(step/8)%4,k=step%8;
          if(k%4===0)tone(next,120,.2,1,'sine',.35);
          if(k%4===2)hit(next,.55,1400,.14);
          hit(next,k%2 ? .22 : .12,7000,.04);
          if([0,3,6].includes(k))tone(next,roots[bar],.24,.5,'sawtooth');
          if([0,3].includes(k) && step>=16)for(const f of stabs[bar])tone(next,f,.22,.12,'square');
          step++;next+=beat;
        }
      };
      schedule();
      music={c,out,timer:setInterval(schedule,120)};
    }catch{music=null;}
  }
  function stopMusic(){
    if(!music)return;
    const {c,out,timer}=music;music=null;clearInterval(timer);
    try{out.gain.setTargetAtTime(0,c.currentTime,.12);setTimeout(()=>void c.close().catch(()=>{}),700);}catch{}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMusic();});
  return {reset,record,mark,closing,open,stop,frame,cameras,film:where=>ridgeFilms.pack(chosen(),where),get ready(){return chosen().length>0;},get playing(){return Boolean(play);},get clips(){return clips;},get state(){return play;}};
})();
