'use strict';

// The race coach's voice. A real voice from Gemini (through your coach server) when the Coach is
// connected on this device; otherwise the best voice the phone or tablet has. Lines are cached on the
// device, so anything he's said before (and the urgent shouts, recorded at the start of each race) plays
// instantly. If a fresh line takes too long it's spoken with the device voice instead, so a call is
// never late.
const coachVoice=(()=>{
  const cacheName='ridge-coach-voice-v1';
  const memory=new Map();
  // How he delivers his lines: three coaching personalities, each with a calm, a punchy and an urgent mode.
  const personas={
    hoops:{label:'Basketball coach',voice:'Algenib',styles:{
      3:'A fired-up basketball coach screaming from the sideline in the final seconds of a playoff game. Booming, raspy, all-out hype, fast.',
      2:'A loud, passionate basketball coach pumping up his player during a timeout. Big energy, gravelly, clapping-his-hands intensity.',
      1:'A basketball coach talking one-on-one with his star player on the bench. Gravelly, confident, fatherly, believes in him.'}},
    director:{label:'Cycling team director',voice:'Fenrir',styles:{
      3:'Shouting urgently over team race radio during the finale of a bike race. Intense, excited, loud, fast.',
      2:'An energetic, passionate pro cycling team director talking to his rider on race radio. Encouraging and punchy.',
      1:'A warm, confident cycling team director on race radio. Relaxed and friendly, like a coach who believes in his rider.'}},
    sergeant:{label:'Drill sergeant',voice:'Orus',styles:{
      3:'A drill sergeant barking orders at full volume. Harsh, commanding, relentless, fast.',
      2:'A tough drill sergeant pushing a recruit. Stern, loud, no-nonsense, short sentences.',
      1:'A drill sergeant giving a firm, low-voiced instruction. Clipped and serious.'}}
  };
  let persona='hoops';
  const styles=new Proxy({},{get:(_,priority)=>(personas[persona] ?? personas.hoops).styles[priority]});
  const voices=[
    ['Fenrir','Fenrir · excitable'],['Algenib','Algenib · gravelly'],['Puck','Puck · upbeat'],['Orus','Orus · firm'],
    ['Charon','Charon · steady'],['Achird','Achird · friendly'],['Sadachbia','Sadachbia · lively'],['Kore','Kore · firm (female)']
  ];
  let audio=null, playing=null, waiting=null, offUntil=0, lastError='', device=null, turn=0;
  const listeners=[];

  // ---------- Getting a line ----------
  const keyOf=(text,priority,voice)=>persona+'|'+voice+'|'+priority+'|'+text;
  async function cached(key){
    try{
      const cache=await caches.open(cacheName);
      const hit=await cache.match('https://coach-voice.local/'+encodeURIComponent(key));
      return hit ? await hit.blob() : null;
    }catch{return null;}
  }
  async function store(key,blob){
    try{
      const cache=await caches.open(cacheName);
      await cache.put('https://coach-voice.local/'+encodeURIComponent(key),new Response(blob,{headers:{'Content-Type':'audio/wav'}}));
    }catch{}
  }
  function line(text,priority,voice){
    const key=keyOf(text,priority,voice);
    if(memory.has(key))return memory.get(key);
    const job=(async()=>{
      const hit=await cached(key);
      if(hit)return hit;
      if(Date.now()<offUntil || typeof window.ridgeCoach?.speak!=='function')return null;
      try{
        const blob=await window.ridgeCoach.speak(text,styles[priority] ?? styles[1],voice);
        if(blob && blob.size>200){void store(key,blob);return blob;}
        return null;
      }catch(error){
        lastError=error.message;
        // Out of lines for now, a bad token or no key: stop asking for a while and use the device voice.
        if([401,403,429,503].includes(error.status)){
          offUntil=Date.now()+(error.status===429 ? 60 : 15)*60000;
          for(const fn of listeners)fn(error.status===429 ? 'quota' : 'unavailable',error.message);
        }
        memory.delete(key);
        return null;
      }
    })();
    memory.set(key,job);
    // Keep only recent lines in memory (the rest stay in the device cache).
    if(memory.size>40)memory.delete(memory.keys().next().value);
    return job;
  }
  // Record ahead of time (a couple at a time, so nothing else is held up).
  async function prefetch(texts,priority,voice){
    if(!(await ready()))return;
    // Gentle on the quota: a couple of lines, one at a time, and nothing that's already saved.
    for(const text of [...new Set(texts)].slice(0,2)){
      if(Date.now()<offUntil)return;
      if(await cached(keyOf(text,priority,voice)))continue;
      await line(text,priority,voice);
      await new Promise(resolve=>setTimeout(resolve,21000));
    }
  }
  async function ready(){
    if(Date.now()<offUntil)return false;
    try{return Boolean(await window.ridgeCoach?.voiceReady?.());}catch{return false;}
  }

  // ---------- Playing ----------
  // Detach the old line's handlers before clearing it: clearing the source fires an error event that
  // would otherwise cut off the next line.
  // The coach plays through Web Audio rather than an <audio> element: on Android an <audio> clip can
  // take the audio focus and pause your Spotify or YouTube Music; Web Audio mixes in over it. A little
  // gain and a compressor keep him clear above the music.
  let context=null, source=null;
  function mixer(){
    if(!context){
      const Context=window.AudioContext || window.webkitAudioContext;
      if(!Context)return null;
      context=new Context();
    }
    return context;
  }
  // Browsers only let sound start after a tap: wake the mixer on any tap.
  const unlock=()=>{try{const c=mixer();if(c?.state==='suspended')void c.resume();}catch{}};
  try{document.addEventListener('pointerdown',unlock,{passive:true});document.addEventListener('keydown',unlock);}catch{}
  function stop(){
    if(source){source.onended=null;try{source.stop();}catch{}source=null;}
    playing=null;
    try{speechSynthesis.cancel();}catch{}
  }
  const busy=()=>Boolean(source);
  function clear(){queue.length=0;stop();}
  // Plays a recorded line; resolves when it has finished (or failed, in which case the device voice says it).
  async function play(blob,message){
    stop();
    playing=message;
    try{
      const c=mixer();
      if(!c)throw new Error('No Web Audio');
      if(c.state==='suspended')await c.resume().catch(()=>{});
      const buffer=await c.decodeAudioData(await blob.arrayBuffer());
      if(playing!==message)return;
      const node=c.createBufferSource(), gain=c.createGain(), squeeze=c.createDynamicsCompressor();
      node.buffer=buffer;gain.gain.value=1.7;
      squeeze.threshold.value=-18;squeeze.ratio.value=4;
      node.connect(gain).connect(squeeze).connect(c.destination);
      source=node;
      await new Promise(resolve=>{
        node.onended=()=>{if(source===node){source=null;playing=null;}resolve();};
        node.start();
        setTimeout(resolve,Math.ceil(buffer.duration*1000)+1500);
      });
      next();
    }catch{
      if(playing===message){playing=null;deviceSay(message);}
    }
  }
  function next(){
    if(!waiting)return;
    const message=waiting;waiting=null;
    void say(message,'voice',message.voice);
  }
  // The best voice this device has: Google's or a "natural"/"neural" voice beats the robotic default.
  function pickDevice(){
    try{
      const list=speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang));
      const score=v=>(/natural|neural|wavenet|premium|enhanced/i.test(v.name) ? 6 : 0)+(/google/i.test(v.name) ? 4 : 0)+
        (/en[-_]US/i.test(v.lang) ? 2 : /en[-_](GB|AU)/i.test(v.lang) ? 1 : 0)+(/male|guy|david|mark|daniel/i.test(v.name) ? 1 : 0)-(v.localService===false ? 0 : 0);
      device=list.sort((a,b)=>score(b)-score(a))[0] ?? null;
    }catch{device=null;}
  }
  try{speechSynthesis.addEventListener?.('voiceschanged',pickDevice);}catch{}
  function deviceSay(message){
    if(!('speechSynthesis' in window))return;
    try{
      if(message.priority>=3)speechSynthesis.cancel();
      if(!device)pickDevice();
      const utterance=new SpeechSynthesisUtterance(spoken(message));
      if(device)utterance.voice=device;
      if(message.pitch){utterance.rate=message.rate ?? 1.05;utterance.pitch=message.pitch;utterance.onend=utterance.onerror=()=>message.done?.();speechSynthesis.speak(utterance);return;}
      // A touch faster and lower than the default sounds less like a robot reading.
      utterance.rate=message.priority>=3 ? 1.18 : 1.06;
      utterance.pitch=message.priority>=3 ? 1.05 : .92;
      speechSynthesis.speak(utterance);
    }catch{}
  }
  const spoken=message=>(message.speak ?? message.text).replace(/(\d)\s?W\b/g,'$1 watts');

  // What the coach box shows about the voice: live (real voice), phone (device voice) or why he's quiet.
  let status={kind:'idle',detail:''};
  const setStatus=(kind,detail='')=>{status={kind,detail};for(const fn of listeners)fn('status',status);};
  // Lines queue up and play in order. Each starts recording the moment it arrives, so a slow line
  // doesn't block the next; a line still not ready 25 s after it was called is old news and is dropped.
  const queue=[];
  let pumping=false;
  async function pump(){
    if(pumping)return;
    pumping=true;
    try{
      while(queue.length){
        if(busy()){await new Promise(resolve=>setTimeout(resolve,250));continue;}
        const item=queue[0];
        const left=25000-(performance.now()-item.at);
        const blob=left>0 ? await Promise.race([item.job,new Promise(resolve=>setTimeout(()=>resolve('late'),left))]) : 'late';
        queue.shift();
        if(blob && blob!=='late'){
          setStatus('live');
          await play(blob,item.message);
        }else if(Date.now()<offUntil){setStatus('phone',lastError);deviceSay(item.message);}
        else setStatus('late',blob==='late' ? 'the real voice took too long for that line' : lastError);
      }
    }finally{pumping=false;}
  }
  // mode: 'voice' (real voice if available), 'device' (phone voice), anything else: silent.
  async function say(message,mode,voice){
    if(mode!=='voice' && mode!=='device')return;
    if(mode==='device'){setStatus('phone','you picked the phone voice');deviceSay(message);return;}
    if(!(await ready())){setStatus('phone',Date.now()<offUntil ? lastError : 'the Coach isn’t connected on this device');deviceSay(message);return;}
    const text=spoken(message);
    // Urgent calls jump the queue: recorded before the race, or the phone voice if not ready in 2.5 s.
    if(message.priority>=3){
      const blob=await Promise.race([line(text,3,voice),new Promise(resolve=>setTimeout(()=>resolve('late'),2500))]);
      if(blob && blob!=='late'){setStatus('live');void play(blob,message);}
      else{setStatus('phone','shout not recorded yet');deviceSay(message);}
      return;
    }
    // Only the latest few matter: drop anything beyond three waiting.
    queue.push({message,at:performance.now(),job:line(text,message.priority,voice)});
    while(queue.length>3)queue.shift();
    void pump();
  }
  // Just connected or signed in: forget that he was unavailable a moment ago.
  for(const name of ['ridge-coach-connected','ridge-account-changed'])window.addEventListener(name,()=>{offUntil=0;});
  /* ---------- Characters (story.js) ----------
     The same voices, cache and mixer as the coach, but each line has its own actor: {text, style,
     voice, pitch, rate}. Pitch and rate are for the phone's own voice, when Gemini isn't there. */
  const partKey=item=>'story|'+item.voice+'|'+item.text;
  const parts=new Map();
  function rehearse(item){
    const key=partKey(item);
    if(!parts.has(key))parts.set(key,(async()=>{
      const hit=await cached(key);
      if(hit)return hit;
      if(!(await ready()))return null;
      try{
        const blob=await window.ridgeCoach.speak(item.text,item.style,item.voice);
        if(blob && blob.size>200){void store(key,blob);return blob;}
      }catch(error){
        lastError=error.message;
        if([401,403,429,503].includes(error.status))offUntil=Date.now()+(error.status===429 ? 20 : 15)*60000;
      }
      parts.delete(key);
      return null;
    })());
    if(parts.size>60)parts.delete(parts.keys().next().value);
    return parts.get(key);
  }
  // Resolves when the line has been said.
  async function perform(item,real=true){
    const blob=real ? await Promise.race([rehearse(item),new Promise(resolve=>setTimeout(()=>resolve(null),1200))]) : null;
    if(blob){await play(blob,{...item,priority:1});return 'voice';}
    await new Promise(done=>{
      setTimeout(done,2500+item.text.length*85);
      if('speechSynthesis' in window)deviceSay({...item,priority:1,done});else done();
    });
    return 'device';
  }
  return {rehearse,perform,status:()=>status,say,prefetch,stop:clear,voices,ready,lastError:()=>lastError,personas,on(fn){listeners.push(fn);},
    setPersona(value){persona=personas[value] ? value : 'hoops';},
    // A sample, for the settings: proves the token, the key and the voice all work.
    async preview(voice,name=''){
      const text=(name ? 'Hey '+name+'! ' : 'Hey! ')+'It’s your coach. Stay on the wheels, and when I say go… you go!';
      if(!(await ready())){deviceSay({text,priority:2});return 'device';}
      offUntil=0;
      const blob=await line(text,2,voice);
      if(!blob){deviceSay({text,priority:2});return 'device';}
      void play(blob,{text,priority:2});
      return 'voice';
    }
  };
})();
window.coachVoice=coachVoice;
