'use strict';

/* Everything you see and hear on the Saturday Ride (the ride itself is saturday-ride.js):
   - ridgeSaturdayWeather: live weather and the sun's real position for the road you're on
   - ridgeSaturdayHud: who said what, the wind, Santa's progress, and the spoken calls
   - createSaturdayScene(T): passing cars, Santa's sleigh on the road, rain, sprint gates */

/* ---------------- Weather and sun ---------------- */
const ridgeSaturdayWeather=(()=>{
  const key='ridge-saturday-weather-v1', home={latitude:28.89,longitude:-81.31};   // DeBary
  let latest=null, loading=null;
  const usable=(w,place,hours)=>w && Date.now()-w.at<hours*3600e3 && Math.hypot(w.latitude-place.latitude,w.longitude-place.longitude)<.35;
  // Open-Meteo: free, no key. Only a rounded map position (about 1 km) is sent.
  async function load(place=home){
    const at={latitude:Math.round(place.latitude*100)/100,longitude:Math.round(place.longitude*100)/100};
    if(usable(latest,at,.4))return latest;
    if(loading)return loading;
    loading=(async()=>{
      try{
        const query='latitude='+at.latitude+'&longitude='+at.longitude+
          '&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code&wind_speed_unit=ms&timezone=auto';
        const response=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{signal:AbortSignal.timeout(9000)});
        if(!response.ok)throw new Error('Weather '+response.status);
        const now=(await response.json()).current;
        if(!Number.isFinite(now?.temperature_2m) || !Number.isFinite(now?.wind_speed_10m))throw new Error('No weather');
        const code=now.weather_code ?? 0;
        latest={...at,at:Date.now(),temp:now.temperature_2m,wind:Math.max(0,now.wind_speed_10m),from:now.wind_direction_10m ?? 0,
          cloud:Math.max(0,Math.min(1,(now.cloud_cover ?? 0)/100)),fog:code===45 || code===48,
          rain:Math.max(0,Math.min(1,(now.precipitation ?? 0)/2.5 || (code>=51 && code<=67 || code>=80 && code<=82 || code>=95 ? .3 : 0))),live:true};
        try{localStorage.setItem(key,JSON.stringify(latest));}catch{}
      }catch{
        // Offline: this morning's weather is still a fair guess; anything older isn't.
        try{const saved=JSON.parse(localStorage.getItem(key));latest=usable(saved,at,6) ? {...saved,live:false} : null;}catch{latest=null;}
      }finally{loading=null;}
      return latest;
    })();
    return loading;
  }
  // Sun height and compass bearing (degrees) for a place and time; good to a fraction of a degree.
  function sun(date,{latitude,longitude}=home){
    const rad=Math.PI/180,days=date.getTime()/86400000+2440587.5-2451545;
    const mean=(357.529+.98560028*days)*rad,q=280.459+.98564736*days;
    const lon=(q+1.915*Math.sin(mean)+.02*Math.sin(2*mean))*rad,tilt=23.439*rad;
    const ra=Math.atan2(Math.cos(tilt)*Math.sin(lon),Math.cos(lon)),dec=Math.asin(Math.sin(tilt)*Math.sin(lon));
    const sidereal=(280.46061837+360.98564736629*days+longitude)*rad,hour=sidereal-ra,lat=latitude*rad;
    const height=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(hour));
    const bearing=Math.atan2(-Math.sin(hour),Math.tan(dec)*Math.cos(lat)-Math.sin(lat)*Math.cos(hour));
    return {height:height/rad,bearing:(bearing/rad+360)%360};
  }
  // Today at 7:00 in the morning, Florida time, wherever the tablet's clock is set.
  function sevenAm(now=new Date()){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',year:'numeric',month:'2-digit',
      day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
    const past=(Number(parts.hour)*60+Number(parts.minute))*60+Number(parts.second);
    return new Date(now.getTime()-(past-7*3600)*1000);
  }
  // The sky for that sun and weather, in the terms world.js lights the scene with.
  const looks=[   // sun height, sky high, sky low, light, strength, ambient, fog
    [-14,0x0a1024,0x1d2740,0x8fa6d8,.6,.8,0x1d2638],
    [-6,0x24376a,0x9a7d92,0xb9a6cc,1.0,1.75,0x6b6880],
    [-1,0x3f5c96,0xf5b08a,0xffb184,1.9,2.05,0xb99a92],
    [5,0x4a79b8,0xffcf9c,0xffb876,2.6,1.75,0xcdb096],
    [16,0x3f8acd,0xdfe3dc,0xffd9a8,2.6,1.42,0xb9c4c8],
    [32,0x2f8cdb,0xc4ddeb,0xffebce,2.68,1.63,0xaabed0]];
  const mix=(a,b,t)=>{let out=0;for(const s of [16,8,0]){const x=a>>s&255,y=b>>s&255;out|=Math.round(x+(y-x)*t)<<s;}return out;};
  function sky(date,place,weather){
    const {height,bearing}=sun(date,place ?? home);
    let i=0;
    while(i<looks.length-2 && height>looks[i+1][0])i++;
    const t=Math.max(0,Math.min(1,(height-looks[i][0])/(looks[i+1][0]-looks[i][0]))),a=looks[i],b=looks[i+1];
    let [high,low,light,strength,ambient,fog]=[1,2,3,4,5,6].map(k=>k===4 || k===5 ? a[k]+(b[k]-a[k])*t : mix(a[k],b[k],t));
    const cloud=weather?.cloud ?? .3,rain=weather?.rain ?? 0,grey=Math.min(1,Math.max(0,(cloud-.35)/.65)**1.2+rain*.3);
    const day=Math.max(.16,Math.min(1,(height+9)/18));      // overcast is dark before sunrise too
    const dim=hex=>mix(0x070b16,hex,day);
    high=mix(high,dim(0x8d9ead),grey*.92);low=mix(low,dim(0xcfd8dd),grey*.85);light=mix(light,0xdfe9f7,grey);
    fog=mix(fog,dim(0xaab6bc),grey*.9);strength*=1-.74*grey;ambient=ambient*(1+.12*grey)-.25*rain;
    const up=Math.max(5,height)*Math.PI/180,to=bearing*Math.PI/180;
    return {height,bearing,high,low,light,strength,ambient,fog,cloud:.12+cloud*.76,gold:height<9 && grey<.6,rain,glow:(height<9 ? 1.25 : 1)*(1-.88*grey),
      density:1+(weather?.fog ? 2.6 : 0)+rain*1.1+(height<6 ? .25 : 0),
      direction:[Math.sin(to)*Math.cos(up)*120,Math.sin(up)*120,-Math.cos(to)*Math.cos(up)*120]};
  }
  return {load,sun,sky,sevenAm,home,get latest(){return latest;}};
})();

/* ---------------- On screen and out loud ---------------- */
const ridgeSaturdayHud=(()=>{
  const el=id=>document.getElementById(id);
  let hideAt=0,context=null;
  const speech=()=>'speechSynthesis' in window && typeof SpeechSynthesisUtterance==='function';
  const spoken=text=>text.replace('SANTA','Santa').replace('THAT','that');
  function say({name,text,voice=1,priority=1},{sound=true}={}){
    const box=el('saturday-call');
    if(!box)return;
    el('saturday-call-name').textContent=name;
    el('saturday-call-text').textContent=text;
    box.dataset.priority=priority;
    box.hidden=false;
    box.style.animation='none';void box.offsetWidth;box.style.animation='';
    hideAt=performance.now()+3200+text.length*38;
    if(!sound || !speech())return;
    try{
      // Never talk over the coach or another rider; an urgent call goes first.
      if(speechSynthesis.speaking || speechSynthesis.pending){if(priority<2)return;if(priority>2)speechSynthesis.cancel();}
      const line=new SpeechSynthesisUtterance(spoken(text));
      line.lang='en-US';line.pitch=voice;line.rate=priority>1 ? 1.15 : 1.05;line.volume=priority>1 ? 1 : .8;
      speechSynthesis.speak(line);
    }catch{}
  }
  function audio(){
    const Context=window.AudioContext || window.webkitAudioContext;
    if(!Context)return null;
    context??=new Context();
    if(context.state==='suspended')void context.resume().catch(()=>{});
    return context;
  }
  // A car going by: filtered noise that swells and drops away.
  function whoosh(){
    try{
      const c=audio();if(!c)return;
      const length=4.6,buffer=c.createBuffer(1,c.sampleRate*length,c.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain(),t=c.currentTime;
      source.buffer=buffer;filter.type='lowpass';
      filter.frequency.setValueAtTime(260,t);filter.frequency.exponentialRampToValueAtTime(1150,t+2.1);filter.frequency.exponentialRampToValueAtTime(220,t+length);
      gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.2,t+2.1);gain.gain.exponentialRampToValueAtTime(.0001,t+length);
      source.connect(filter).connect(gain).connect(c.destination);source.start();
    }catch{}
  }
  function bells(times=8){
    try{
      const c=audio();if(!c)return;
      for(let i=0;i<times;i++)for(const [f,v] of [[2350,.05],[3140,.035],[4480,.02]]){
        const tone=c.createOscillator(),gain=c.createGain(),t=c.currentTime+.05+i*.24;
        tone.type='triangle';tone.frequency.value=f*(1+(i%2)*.012);
        gain.gain.setValueAtTime(v,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.2);
        tone.connect(gain).connect(c.destination);tone.start(t);tone.stop(t+.22);
      }
    }catch{}
  }
  const arrow=deg=>'<svg viewBox="0 0 24 24" aria-hidden="true" style="rotate:'+Math.round(deg)+'deg"><path d="M12 21V5M5.5 11.5 12 4.5l6.5 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let windKey='';
  function paint(director,{imperial=true,active=true}={}){
    const box=el('saturday-call'),wind=el('saturday-wind'),chase=el('saturday-chase');
    if(!box)return;
    if(!director || performance.now()>hideAt)box.hidden=true;
    const weather=director?.weather;
    wind.hidden=!weather || director.sleigh?.phase==='chase';
    if(weather){
      // The arrow is the way the wind is blowing across your road: straight down is in your face.
      const blow=Math.atan2(-director.cross,-director.head)*180/Math.PI;
      const words=director.head>1.1 ? 'Headwind' : director.head<-1.1 ? 'Tailwind' : Math.abs(director.cross)>.9 ? 'Crosswind' : 'Light wind';
      const speed=Math.round(weather.wind*(imperial ? 2.23694 : 3.6))+(imperial ? ' mph' : ' km/h');
      const temp=Math.round(imperial ? weather.temp*9/5+32 : weather.temp)+'°';
      const key=[words,speed,temp,Math.round(blow/15)].join();
      if(key!==windKey){windKey=key;wind.innerHTML=arrow(blow)+'<span><b>'+words+'</b> '+speed+' · '+temp+'</span>';wind.dataset.wind=words.split(' ')[0].toLowerCase();}
    }
    const sleigh=director?.sleigh;
    chase.hidden=sleigh?.phase!=='chase';
    if(!chase.hidden){
      el('saturday-chase-bar').style.width=(sleigh.progress*100).toFixed(1)+'%';
      const text=sleigh.holding ? 'Closing on Santa! Hold your watts' : 'Santa’s pulling away! More watts';
      if(el('saturday-chase-text').textContent!==text)el('saturday-chase-text').textContent=text;
      chase.dataset.holding=String(Boolean(sleigh.holding));
    }
  }
  return {say,paint,whoosh,bells};
})();

/* ---------------- In the world ---------------- */
function createSaturdayScene(T){
  const root=new T.Group();
  root.name='Saturday Ride';
  const mat=(color,more={})=>new T.MeshStandardMaterial({color,roughness:.55,...more});
  const paints=[0xf2f3f0,0x9ea4a8,0x20242a,0xa31f24,0x27508c,0x5f6b52];
  const glass=mat(0x131a20,{roughness:.12,metalness:.35}),tyre=mat(0x15171a,{roughness:.9}),rim=mat(0xb9bec3,{roughness:.3,metalness:.7}),
    trim=mat(0x1b1e22,{roughness:.8}),tail=new T.MeshStandardMaterial({color:0x8a0f12,emissive:0xff1a12,emissiveIntensity:1.1}),
    lamp=new T.MeshStandardMaterial({color:0xffffff,emissive:0xfff3d8,emissiveIntensity:.9}),plate=mat(0xf4f5ee);
  // Side view, front of the car to the right (+x), metres; extruded across its width with soft edges.
  function solid(outline,width,material,bevel=.07){
    const shape=new T.Shape();
    outline.forEach(([x,y],i)=>i ? shape.lineTo(x,y) : shape.moveTo(x,y));
    const geometry=new T.ExtrudeGeometry(shape,{depth:width-bevel*2,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1});
    geometry.translate(0,0,-width/2+bevel);
    geometry.rotateY(Math.PI/2);          // front now faces −z, the way everything here travels
    const mesh=new T.Mesh(geometry,material);
    mesh.castShadow=true;
    return mesh;
  }
  const kinds=[
    {   // pickup
      body:[[-2.8,.52],[-2.8,1.12],[-.75,1.12],[-.7,1.16],[1.1,1.16],[2.5,1.06],[2.72,.9],[2.72,.5]],
      cabin:[[-.72,1.12],[-.6,1.82],[.55,1.84],[1.22,1.14]],roof:[[-.62,1.8],[-.56,1.88],[.5,1.89],[.6,1.8]],axles:[-1.75,1.72],r:.42,width:1.95,bed:true},
    {   // SUV
      body:[[-2.3,.46],[-2.36,1.1],[1.05,1.12],[2.2,1.02],[2.38,.84],[2.38,.46]],
      cabin:[[-2.2,1.06],[-1.95,1.68],[.35,1.72],[1.12,1.08]],roof:[[-1.98,1.64],[-1.9,1.75],[.28,1.78],[.42,1.66]],axles:[-1.42,1.45],r:.38,width:1.88},
    {   // sedan
      body:[[-2.3,.38],[-2.36,.9],[-1.6,.98],[1.0,.96],[2.15,.84],[2.34,.68],[2.34,.38]],
      cabin:[[-1.72,.94],[-.95,1.4],[.25,1.42],[1.15,.92]],roof:[[-1.02,1.35],[-.92,1.45],[.2,1.47],[.36,1.36]],axles:[-1.4,1.42],r:.34,width:1.82}];
  const cars=new Map();
  function carFor(kind,color){
    const key=kind+'-'+color;
    if(cars.has(key))return cars.get(key);
    const k=kinds[kind],paint=mat(paints[color],{roughness:.32,metalness:.25}),car=new T.Group();
    car.add(solid(k.body,k.width,paint,.09),solid(k.cabin,k.width-.22,glass,.06),solid(k.roof,k.width-.26,paint,.05));
    const box=(material,x,y,z,w,h,d)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),material);m.position.set(x,y,z);car.add(m);return m;};
    const front=-Math.max(...k.body.map(p=>p[0]))-.1,back=-Math.min(...k.body.map(p=>p[0]))+.1,mid=k.body[1][1]-.22;
    for(const side of [-1,1]){
      box(tail,side*(k.width/2-.2),mid,back,.26,.2,.05);
      box(lamp,side*(k.width/2-.28),mid-.06,front,.36,.14,.05);
      box(trim,side*(k.width/2+.09),k.body[1][1]+.08,front+1.75,.2,.15,.1);
      for(const axle of k.axles){
        const wheel=new T.Mesh(new T.CylinderGeometry(k.r,k.r,.24,20),tyre),hub=new T.Mesh(new T.CylinderGeometry(k.r*.6,k.r*.6,.25,12),rim);
        wheel.rotation.z=hub.rotation.z=Math.PI/2;
        wheel.position.set(side*(k.width/2-.1),k.r,-axle);hub.position.set(side*(k.width/2-.085),k.r,-axle);
        wheel.castShadow=true;
        car.add(wheel,hub);
      }
    }
    box(trim,0,k.body[0][1]+.06,back-.02,k.width-.1,.2,.14);box(trim,0,k.body[0][1]+.06,front+.02,k.width-.1,.2,.14);
    box(plate,0,k.body[0][1]+.26,back+.01,.34,.17,.03);
    if(k.bed)box(trim,0,1.17,1.72,k.width-.3,.06,1.8);
    car.visible=false;
    root.add(car);cars.set(key,car);
    return car;
  }

  let santa=null;
  function sleighFor(){
    if(santa || typeof graniteChristmas==='undefined')return santa;
    santa=new T.Group();
    try{
      const kit=graniteChristmas.kit(T),build=new T.Group();
      kit.setSeed(2512);
      kit.team(build,0,0,0,0,true);
      for(const mesh of kit.merged(build)){mesh.frustumCulled=false;mesh.castShadow=true;santa.add(mesh);}
      const glow=new T.PointLight(0xffc873,14,22,1.6);glow.position.set(0,2.4,-1);santa.add(glow);
      santa.scale.setScalar(.92);
    }catch{santa.clear();}
    root.add(santa);
    return santa;
  }

  const DROPS=1500,BOX=22;
  const drops=new Float32Array(DROPS*6),rainShape=new T.BufferGeometry();
  for(let i=0;i<DROPS;i++){
    const x=(Math.random()-.5)*BOX,y=Math.random()*14,z=(Math.random()-.5)*BOX;
    drops.set([x,y,z,x+.05,y+.55,z],i*6);
  }
  rainShape.setAttribute('position',new T.BufferAttribute(drops,3));
  const rain=new T.LineSegments(rainShape,new T.LineBasicMaterial({color:0xc4d2dc,transparent:true,opacity:.34,depthWrite:false}));
  rain.frustumCulled=false;rain.visible=false;
  const rain2=new T.LineSegments(rainShape,rain.material);rain2.frustumCulled=false;rain2.visible=false;
  root.add(rain,rain2);

  const gates=new Map();
  // Where a spot this far ahead of you (or behind) is on your road.
  function spot(route,point,ahead){
    if(ahead>=0)return route.at(point.distance+ahead);
    if(!route.earth && point.distance+ahead>0)return route.at(point.distance+ahead);
    return {...point,x:point.x-Math.sin(point.yaw)*ahead,z:point.z-Math.cos(point.yaw)*ahead};
  }
  function place(object,pose,lane,lift=0){
    object.position.set(pose.x+Math.cos(pose.yaw)*lane,pose.y+lift,pose.z-Math.sin(pose.yaw)*lane);
    object.rotation.set(Math.atan(pose.grade ?? 0),pose.yaw,0,'YXZ');
  }
  function update(scene,camera,route,point,state,time,themed){
    const director=state?.director;
    root.visible=Boolean(director);
    if(!director)return;
    if(root.parent!==scene)scene.add(root);
    const road=route.earth ? .03 : .143;
    for(const car of cars.values())car.visible=false;
    if(director.car){
      const car=carFor(director.car.kind,director.car.color),pose=spot(route,point,director.car.ahead);
      place(car,pose,-Math.min(2.15,Math.max(1.6,(pose.width ?? 7)/2-1.05)),road);
      car.visible=true;
    }
    const sleigh=director.sleigh;
    if(sleigh && sleighFor()){
      const pose=spot(route,point,Math.max(9,sleigh.ahead)),bob=2.5+Math.sin(time*2.1)*.22;   // flying low, so you see the whole team over the pack
      // The kit builds the team running along +z; turn it to run up the road.
      // Out to the left and angled a little across the road, so you see the whole team, not just the back.
      const side=-Math.min(5,1.2+Math.max(9,sleigh.ahead)*.12)-sleigh.lift*.25;
      santa.position.set(pose.x+Math.cos(pose.yaw)*side,pose.y+road+bob+sleigh.lift,pose.z-Math.sin(pose.yaw)*side);
      santa.rotation.set(sleigh.lift ? -Math.min(.42,sleigh.lift*.05) : -Math.atan(pose.grade ?? 0),pose.yaw+Math.PI-.42,Math.sin(time*2.4)*.025,'YXZ');
      santa.visible=true;
    }else if(santa)santa.visible=false;
    const wet=themed ? 0 : state.rain ?? 0;
    rain.visible=rain2.visible=wet>.02;
    if(wet>.02){
      rain.material.opacity=.16+.26*Math.min(1,wet*1.5);
      const fall=time*13%14;
      rain.position.set(camera.position.x,camera.position.y-5-fall,camera.position.z);
      rain2.position.set(camera.position.x,camera.position.y+9-fall,camera.position.z);
    }
    // Real-road sprints get the same start and finish gates as the Seminole loop.
    if(route.earth && state.gates && typeof createSprintGate==='function'){
      for(const [key,distance,segment,finish] of state.gates){
        const gap=distance-point.distance;let gate=gates.get(key);
        if(gap>-40 && gap<330){
          if(!gate){
            if(gap<0)continue;
            const pose=route.at(distance);
            gate=createSprintGate(T,pose,segment,finish);
            gates.set(key,gate);root.add(gate);
          }
        }else if(gate){
          root.remove(gate);gates.delete(key);
          gate.traverse(item=>{item.geometry?.dispose();if(item.material){item.material.map?.dispose();item.material.dispose();}});
        }
      }
    }
  }
  return {update,root};
}
