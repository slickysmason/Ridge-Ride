'use strict';

// Ride analysis: a full-screen page in the style of intervals.icu / Xert.
//  · Ride tab — stacked graphs with a shared cursor, drag-to-select and zoom, W′ balance, power curve against
//    your bests, zones, intervals found automatically, the route coloured by power, and what the ride did to you.
//  · Fitness tab — fitness / fatigue / form, weekly load and hours, power curve and estimated FTP over time,
//    zone totals and every ride in the period.
const rideAnalysis=(()=>{
  const $=id=>document.getElementById('an-'+id);
  const dialog=$('dialog');
  const finite=Number.isFinite;
  const zoneColors=['#8b9aa3','#3d9be9','#4cc36a','#f2c230','#f28a24','#e8483a','#b04ad8'];
  const zoneNames=['Z1 Recovery','Z2 Endurance','Z3 Tempo','Z4 Threshold','Z5 VO₂max','Z6 Anaerobic','Z7 Neuromuscular'];
  const hrColors=['#8b9aa3','#3d9be9','#4cc36a','#f2c230','#e8483a'];
  const curveDurations=[1,2,3,5,8,10,15,20,30,45,60,90,120,180,240,300,420,600,900,1200,1800,2400,3600,5400,7200,10800];
  const wPrime=20000;
  let rides=[], history=[], prefs=null, ride=null, data=null, view=null, tab='ride', range='90', generation=0;
  let cursor=null, selection=null, zoom=null, smoothing=5, axis='time', drag=null;

  // ---------- helpers ----------
  const node=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
  const settings=()=>{try{return JSON.parse(localStorage.getItem('ridge-ride-settings-v2')) ?? {};}catch{return {};}};
  const imperial=()=>(settings().units ?? 'imperial')!=='metric';
  const u=()=>imperial() ? {dist:1609.344,distance:'mi',speed:'mph',speedFactor:2.23694,height:'ft',heightFactor:3.28084} :
    {dist:1000,distance:'km',speed:'km/h',speedFactor:3.6,height:'m',heightFactor:1};
  const clock=s=>{
    if(!finite(s))return '—';
    s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60;
    return h ? h+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0') : m+':'+String(sec).padStart(2,'0');
  };
  const hours=s=>{s=Math.round(s/60);return Math.floor(s/60)+'h '+String(s%60).padStart(2,'0')+'m';};
  const durationLabel=s=>s<60 ? s+'s' : s<3600 ? (s%60 ? Math.floor(s/60)+'m'+String(s%60).padStart(2,'0') : s/60+'m') : (s%3600 ? (s/3600).toFixed(1)+'h' : s/3600+'h');
  const fmt=(v,d=0)=>finite(v) ? v.toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}) : '—';
  const dayLabel=key=>new Date(key+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'});
  const zoneOf=(watts,ftp)=>{const pct=watts/ftp*100;const i=trainingMetrics.powerBounds.findIndex(b=>pct<=b);return i<0 ? 6 : i;};

  function canvasFor(canvas,height){
    const ratio=Math.min(2,window.devicePixelRatio || 1), width=Math.max(200,canvas.parentElement.clientWidth);
    canvas.style.height=height+'px';
    if(canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}
    const ctx=canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.font='11px system-ui, sans-serif';
    return {ctx,width,height};
  }
  function niceTicks(min,max,count=4){
    const span=max-min || 1, step0=span/count, mag=10**Math.floor(Math.log10(step0));
    const step=[1,2,2.5,5,10].map(m=>m*mag).find(s=>s>=step0) ?? mag*10;
    const out=[];for(let v=Math.ceil(min/step)*step;v<=max+1e-9;v+=step)out.push(+v.toFixed(10));
    return out;
  }

  // ---------- per-second ride data ----------
  function resample(samples,seconds){
    const n=Math.max(1,Math.ceil(seconds));
    const keys=['power','heart','cadence','speed','elevation','distance','lat','lon','grade','target'];
    const out=Object.fromEntries(keys.map(k=>[k,new Float64Array(n).fill(NaN)]));
    let index=-1;
    for(let s=0;s<n;s++){
      while(index+1<samples.length && Math.round(samples[index+1].t)<=s)index++;
      const row=samples[index];
      if(!row || s-Math.round(row.t)>5)continue;
      for(const k of keys)if(finite(row[k]))out[k][s]=row[k];
    }
    // Distance and elevation carry forward so the x-axis and profile never have holes.
    for(const k of ['distance','elevation']){let last=NaN;for(let s=0;s<n;s++){if(finite(out[k][s]))last=out[k][s];else out[k][s]=last;}}
    out.length=n;
    return out;
  }
  function rolling(array,window){
    const out=new Float64Array(array.length).fill(NaN);
    let sum=0,count=0;
    for(let i=0;i<array.length;i++){
      if(finite(array[i])){sum+=array[i];count++;}
      const drop=i-window;
      if(drop>=0 && finite(array[drop])){sum-=array[drop];count--;}
      if(count)out[i]=sum/count;
    }
    return out;
  }
  function averageOf(array,from=0,to=array.length){let s=0,c=0;for(let i=from;i<to;i++)if(finite(array[i])){s+=array[i];c++;}return c ? s/c : null;}
  function maxOf(array,from=0,to=array.length){let m=null;for(let i=from;i<to;i++)if(finite(array[i]))m=m===null ? array[i] : Math.max(m,array[i]);return m;}
  function normalized(power,from=0,to=power.length){
    if(to-from<30)return averageOf(power,from,to);
    let sum=0,count=0,ring=0;const buf=new Float64Array(30);let filled=0,windowSum=0,idx=0;
    for(let i=from;i<to;i++){
      const w=finite(power[i]) ? power[i] : 0;
      windowSum+=w-buf[idx];buf[idx]=w;idx=(idx+1)%30;filled=Math.min(30,filled+1);
      if(filled===30){sum+=(windowSum/30)**4;count++;}
    }
    void ring;
    return count ? (sum/count)**.25 : averageOf(power,from,to);
  }
  function powerCurve(power){
    const n=power.length, prefix=new Float64Array(n+1);
    for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+(finite(power[i]) ? power[i] : 0);
    const out={};
    for(const d of curveDurations){
      if(d>n)break;
      let best=0;for(let i=d;i<=n;i++)best=Math.max(best,prefix[i]-prefix[i-d]);
      out[d]=best/d;
    }
    return out;
  }
  function wBalance(power,cp){
    const out=new Float64Array(power.length);let w=wPrime;
    for(let i=0;i<power.length;i++){
      const p=finite(power[i]) ? power[i] : 0;
      if(p>cp)w-=p-cp; else w+=(wPrime-w)*(cp-p)/wPrime;
      out[i]=Math.max(-wPrime*.2,Math.min(wPrime,w));
    }
    return out;
  }
  // Efforts above threshold, found automatically (like intervals.icu): 30-s power over 88% FTP for at least a minute,
  // plus short hard efforts over 120% FTP.
  function findIntervals(power,ftp){
    const smooth=rolling(power,30), found=[];
    const scan=(limit,minimum,gap,kind)=>{
      let start=null,lastHigh=null;
      for(let i=0;i<=smooth.length;i++){
        const high=i<smooth.length && smooth[i]>=limit;
        if(high){if(start===null)start=Math.max(0,i-29);lastHigh=i;}
        else if(start!==null && (i-lastHigh>gap || i===smooth.length)){
          const end=lastHigh+1;
          if(end-start>=minimum)found.push({from:start,to:end,kind});
          start=null;
        }
      }
    };
    scan(ftp*.88,60,15,'effort');
    const sprint=rolling(power,5);
    for(let i=0;i<sprint.length;i++){
      if(sprint[i]>=ftp*1.5 && !found.some(f=>i>=f.from && i<f.to)){
        let a=i;while(a>0 && power[a-1]>ftp*1.2)a--;
        let b=i;while(b<power.length && power[b]>ftp*1.2)b++;
        if(b-a>=5){found.push({from:a,to:b,kind:'sprint'});i=b+30;}
      }
    }
    return found.sort((a,b)=>a.from-b.from).slice(0,40);
  }
  function stats(from,to){
    const d=data, power=d.power;
    const avg=averageOf(power,from,to), np=normalized(power,from,to);
    const dist=finite(d.distance[to-1]) && finite(d.distance[from]) ? d.distance[to-1]-d.distance[from] : null;
    return {seconds:to-from,avg,np,max:maxOf(power,from,to),heart:averageOf(d.heart,from,to),maxHeart:maxOf(d.heart,from,to),
      cadence:averageOf(d.cadence,from,to),speed:averageOf(d.speed,from,to),distance:dist,
      wkg:avg && ride.weightKg>0 ? avg/ride.weightKg : null,pct:avg && data.ftp ? avg/data.ftp*100 : null,
      kj:avg ? avg*(to-from)/1000 : null};
  }

  // ---------- open / close ----------
  async function load(){
    [rides,history,prefs]=await Promise.all([trainingMetrics.activities(),coachingData.ftpHistory(),trainingMetrics.settings()]);
    rides=rides.filter(r=>r.source!=='Simulator' && r.simulated!==true);
  }
  let watchable=null;
  async function open(id=null,which=null){
    const signal=++generation;
    if(!dialog.open)dialog.showModal();
    tab=which ?? (id ? 'ride' : 'fitness');
    paintTabs();
    $('status').textContent='Loading…';
    try{
      await load();
      if(signal!==generation)return;
      $('status').textContent='';
      if(tab==='ride')await showRide(id ?? rides[0]?.id);
      else showFitness();
    }catch(error){$('status').textContent='Analysis could not load. '+(error.message ?? '');}
  }
  function paintTabs(){
    for(const name of ['ride','fitness']){
      $('tab-'+name).setAttribute('aria-selected',String(tab===name));
      $(name).hidden=tab!==name;
    }
  }

  // ---------- RIDE TAB ----------
  async function showRide(id){
    const signal=generation;
    tab='ride';paintTabs();
    ride=rides.find(r=>r.id===id) ?? null;
    if(!ride){$('ride-title').textContent='No rides yet';$('ride-body').hidden=true;return;}
    $('ride-body').hidden=false;
    cursor=selection=zoom=null;
    const index=rides.indexOf(ride);
    $('prev').disabled=index>=rides.length-1;$('next').disabled=index<=0;
    $('watch').hidden=true;watchable=null;
    $('ride-title').textContent=ride.title || 'Ride';
    $('ride-date').textContent=new Date(ride.startedAt).toLocaleString([], {weekday:'long',month:'long',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})+
      ' · '+[ride.mode,ride.source,ride.race ? (ride.race.place+' of '+ride.race.field+' · '+ride.race.name) : null].filter(Boolean).join(' · ');
    let detail=await rideCalendarStore.detail(ride.id);
    if(signal!==generation)return;
    // Only the summary here? Fetch the full ride from your account right now.
    if(!detail?.samples?.length && typeof ridgeAccount!=='undefined'){
      $('no-data').hidden=false;$('no-data').textContent='Getting the full ride from your account…';
      for(const id of ['chart-card','curve-card','zones-card','intervals-card','map-card','effect-card','dist-card'])$(id).hidden=true;
      paintTiles(trainingMetrics.selectedFtp(ride,history) ?? 200);
      const result=await ridgeAccount.pull(ride.id);
      if(signal!==generation)return;
      if(result.state==='ok')detail=await rideCalendarStore.detail(ride.id);
      $('no-data').textContent=result.state==='signed-out' ? 'Only the summary of this ride is on this device. Sign in to your Ridge Ride account to get the full graphs.' :
        result.state==='missing' ? 'The full data for this ride isn’t in your account yet. Open Ridge Ride on the device you rode with (it uploads automatically), then open this ride again.' :
        result.state==='error' ? 'Couldn’t get the full ride: '+result.message : '';
    }
    const samples=detail?.samples ?? [];
    const ftp=trainingMetrics.selectedFtp(ride,history) ?? 200;
    data=samples.length ? resample(samples,ride.seconds) : null;
    watchable=samples.length>20 || detail?.film ? {ride,detail} : null;
    $('watch').hidden=!watchable;
    $('no-data').hidden=Boolean(data) || !$('no-data').textContent;
    for(const id of ['chart-card','curve-card','zones-card','intervals-card','map-card','effect-card','dist-card'])$(id).hidden=!data;
    paintTiles(ftp);
    if(!data){paintEffect(ftp,null);return;}
    data.ftp=ftp;
    data.hasPower=data.power.some(finite);
    data.wbal=data.hasPower ? wBalance(data.power,ftp) : null;
    data.curve=data.hasPower ? powerCurve(data.power) : {};
    data.intervals=data.hasPower ? findIntervals(data.power,ftp) : [];
    data.track=[];for(let i=0;i<data.length;i++)if(finite(data.lat[i]) && finite(data.lon[i]))data.track.push(i);
    $('map-card').hidden=data.track.length<20;
    drawRideChart();
    drawCurve();
    drawZones();
    drawDistributions();
    paintIntervals();
    drawMap();
    paintEffect(ftp,detail);
    paintSelection();
  }
  function tile(label,value,sub){
    const box=node('div','an-tile');box.append(node('small','',label),node('strong','',value));if(sub)box.append(node('span','',sub));return box;
  }
  function paintTiles(ftp){
    const m=ride.metrics ?? {}, p=ride.performance ?? {}, units=u();
    const np=p.normalizedPower, avg=m.avgPower, kg=ride.weightKg;
    const tiles=[
      tile('Moving time',clock(p.moving ?? ride.moving ?? ride.seconds),'Elapsed '+clock(ride.elapsed ?? ride.seconds)),
      tile('Distance',fmt(ride.distance/units.dist,1)+' '+units.distance,finite(ride.distance) && ride.seconds ? fmt(ride.distance/ride.seconds*units.speedFactor,1)+' '+units.speed+' avg' : ''),
      tile('Climbing',fmt(ride.ascent*units.heightFactor)+' '+units.height),
      tile('Load',fmt(p.trainingLoad),'Intensity '+(finite(p.intensityFactor) ? fmt(p.intensityFactor*100)+'%' : '—')),
      tile('Avg power',finite(avg) ? fmt(avg)+' W' : '—',kg>0 && finite(avg) ? fmt(avg/kg,2)+' W/kg' : ''),
      tile('Norm. power',finite(np) ? fmt(np)+' W' : '—',finite(p.variability) ? 'VI '+fmt(p.variability,2) : ''),
      tile('Max power',finite(m.maxPower) ? fmt(m.maxPower)+' W' : '—'),
      tile('Work',finite(m.work) ? fmt(m.work)+' kJ' : '—','FTP '+ftp+' W'),
      tile('Heart rate',finite(m.avgHeart) ? fmt(m.avgHeart)+' bpm' : '—',finite(m.maxHeart) ? 'Max '+fmt(m.maxHeart) : ''),
      tile('Cadence',finite(m.avgCadence) ? fmt(m.avgCadence)+' rpm' : '—',finite(m.maxCadence) ? 'Max '+fmt(m.maxCadence) : '')
    ];
    $('tiles').replaceChildren(...tiles);
  }

  // The main stacked chart: power (zone-coloured), W′ balance, heart rate, cadence, speed, elevation.
  function panels(){
    const d=data, units=u(), out=[];
    if(d.hasPower)out.push({key:'power',label:'Power',unit:'W',height:150,values:smoothing>1 ? rolling(d.power,smoothing) : d.power,color:'#c9ee83',zones:true,min:0});
    if(d.wbal)out.push({key:'wbal',label:'W′ balance',unit:'kJ',height:70,values:d.wbal,scale:.001,color:'#ff7ad9',min:-wPrime*.2,max:wPrime,fill:true});
    if(d.heart.some(finite))out.push({key:'heart',label:'Heart rate',unit:'bpm',height:90,values:smoothing>1 ? rolling(d.heart,Math.min(smoothing,5)) : d.heart,color:'#ff6b6b'});
    if(d.cadence.some(finite))out.push({key:'cadence',label:'Cadence',unit:'rpm',height:70,values:smoothing>1 ? rolling(d.cadence,smoothing) : d.cadence,color:'#f8c985'});
    if(d.speed.some(finite))out.push({key:'speed',label:'Speed',unit:units.speed,height:70,values:rolling(d.speed,Math.max(3,smoothing)),scale:units.speedFactor,color:'#5fd3f3'});
    if(d.elevation.some(finite))out.push({key:'elevation',label:'Elevation',unit:units.height,height:80,values:d.elevation,scale:units.heightFactor,color:'#a993ff',fill:true});
    return out;
  }
  function chartRange(){return zoom ?? [0,data.length];}
  function drawRideChart(){
    const canvas=$('chart'), list=panels(), gap=10, top=4, axisH=20;
    const total=list.reduce((s,p)=>s+p.height+gap,0)+top+axisH;
    const {ctx,width}=canvasFor(canvas,total);
    const left=46,right=width-10,[from,to]=chartRange(),span=Math.max(1,to-from);
    const xOf=i=>left+(i-from)/span*(right-left);
    view={list,left,right,from,to,span,top,gap,axisH,total,width};
    let y=top;
    for(const panel of list){
      panel.y=y;
      const scale=panel.scale ?? 1;
      let lo=panel.min ?? Infinity, hi=panel.max ?? -Infinity;
      if(panel.min===undefined || panel.max===undefined){
        for(let i=from;i<to;i++){const v=panel.values[i];if(finite(v)){if(panel.min===undefined)lo=Math.min(lo,v);if(panel.max===undefined)hi=Math.max(hi,v);}}
      }
      if(!finite(lo) || !finite(hi)){y+=panel.height+gap;continue;}
      if(hi===lo)hi=lo+1;
      if(panel.key!=='power' && panel.key!=='wbal'){const pad=(hi-lo)*.08;lo-=pad;hi+=pad;}
      if(panel.key==='power')hi=Math.max(hi*1.04,data.ftp*1.1);
      panel.lo=lo;panel.hi=hi;
      const yOf=v=>y+panel.height-(v-lo)/(hi-lo)*panel.height;
      panel.yOf=yOf;
      ctx.fillStyle='rgba(255,255,255,.025)';ctx.fillRect(left,y,right-left,panel.height);
      // grid + labels
      ctx.strokeStyle='rgba(255,255,255,.07)';ctx.fillStyle='#8fa596';ctx.textAlign='right';ctx.textBaseline='middle';
      for(const t of niceTicks(lo*scale,hi*scale,panel.height>100 ? 4 : 2)){
        const yy=yOf(t/scale);if(yy<y+7 || yy>y+panel.height-3)continue;
        ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();
        ctx.fillText(fmt(t,panel.key==='speed' ? 0 : 0),left-5,yy);
      }
      ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle='#dfe9e2';
      ctx.fillText(panel.label+' ('+panel.unit+')',left+5,y+3);
      // FTP line on the power panel
      if(panel.key==='power'){
        // detected intervals shaded behind
        for(const part of data.intervals){
          if(part.to<from || part.from>to)continue;
          ctx.fillStyle=part.kind==='sprint' ? 'rgba(176,74,216,.12)' : 'rgba(242,194,48,.10)';
          ctx.fillRect(xOf(Math.max(from,part.from)),y,xOf(Math.min(to,part.to))-xOf(Math.max(from,part.from)),panel.height);
        }
      }
      // series: per-pixel buckets (average for the line, zone colour by bucket average)
      const columns=Math.max(1,Math.floor(right-left));
      const per=span/columns;
      ctx.save();ctx.beginPath();ctx.rect(left,y,right-left,panel.height);ctx.clip();
      if(panel.zones){
        for(let c=0;c<columns;c++){
          const a=Math.floor(from+c*per), b=Math.max(a+1,Math.floor(from+(c+1)*per));
          const v=averageOf(panel.values,a,Math.min(b,to));
          if(v===null)continue;
          ctx.fillStyle=zoneColors[zoneOf(v,data.ftp)];
          const yy=yOf(Math.max(0,v));ctx.fillRect(left+c,yy,1.2,y+panel.height-yy);
        }
      }else{
        ctx.beginPath();let started=false;
        const base=y+panel.height;
        for(let c=0;c<columns;c++){
          const a=Math.floor(from+c*per), b=Math.max(a+1,Math.floor(from+(c+1)*per));
          const v=averageOf(panel.values,a,Math.min(b,to));
          if(v===null){started=false;continue;}
          const yy=yOf(v);
          if(!started){ctx.moveTo(left+c,yy);started=true;}else ctx.lineTo(left+c,yy);
        }
        ctx.strokeStyle=panel.color;ctx.lineWidth=1.5;ctx.stroke();
        if(panel.fill){
          ctx.lineTo(right,base);ctx.lineTo(left,base);ctx.closePath();
          ctx.globalAlpha=.25;ctx.fillStyle=panel.color;ctx.fill();ctx.globalAlpha=1;
        }
        if(panel.key==='wbal'){const yy=yOf(0);ctx.strokeStyle='rgba(255,255,255,.3)';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();}
      }
      ctx.restore();
      if(panel.key==='power'){
        const yy=yOf(data.ftp);ctx.strokeStyle='rgba(255,255,255,.55)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.setLineDash([]);
        ctx.font='bold 11px system-ui, sans-serif';ctx.textAlign='right';ctx.textBaseline='bottom';
        ctx.fillStyle='rgba(15,22,18,.8)';ctx.fillRect(right-58,yy-16,56,14);ctx.fillStyle='#fff';ctx.fillText('FTP '+data.ftp,right-4,yy-3);ctx.font='11px system-ui, sans-serif';
      }
      y+=panel.height+gap;
    }
    // x axis
    ctx.fillStyle='#8fa596';ctx.textAlign='center';ctx.textBaseline='top';
    const units=u();
    if(axis==='distance' && finite(data.distance[to-1])){
      const a=(data.distance[from] ?? 0)/units.dist, b=data.distance[to-1]/units.dist;
      for(const t of niceTicks(a,b,8)){
        let i=from;while(i<to && data.distance[i]/units.dist<t)i++;
        if(i<to)ctx.fillText(fmt(t,b-a<5 ? 1 : 0)+' '+units.distance,xOf(i),y+2);
      }
    }else{
      const steps=[60,120,300,600,900,1200,1800,3600,7200].find(s=>span/s<=8) ?? 7200;
      for(let t=Math.ceil(from/steps)*steps;t<=to;t+=steps){const x=xOf(t);ctx.textAlign=x>right-24 ? 'right' : x<left+20 ? 'left' : 'center';ctx.fillText(clock(t),x,y+2);}
    }
    // selection + cursor overlay
    if(selection){
      const a=xOf(Math.max(from,selection[0])), b=xOf(Math.min(to,selection[1]));
      ctx.fillStyle='rgba(255,138,31,.16)';ctx.fillRect(a,top,b-a,y-top-gap);
      ctx.strokeStyle='#ff8a1f';ctx.strokeRect(a,top,b-a,y-top-gap);
    }
    if(cursor!==null && cursor>=from && cursor<to){
      const x=xOf(cursor);ctx.strokeStyle='rgba(255,255,255,.75)';ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,y-gap);ctx.stroke();
      for(const panel of list){
        const v=panel.values[cursor];if(!finite(v) || !panel.yOf)continue;
        const py=panel.yOf(v);if(py<panel.y || py>panel.y+panel.height)continue;
        ctx.fillStyle=panel.zones ? zoneColors[zoneOf(v,data.ftp)] : panel.color;ctx.beginPath();ctx.arc(x,panel.yOf(v),3.5,0,7);ctx.fill();
      }
    }
    paintReadout();
  }
  function paintReadout(){
    const box=$('readout');
    if(cursor===null){box.textContent='Tap or hover the graphs to read values · drag across them to select a section';return;}
    const units=u(),d=data;
    const parts=[clock(cursor)];
    if(finite(d.distance[cursor]))parts.push(fmt(d.distance[cursor]/units.dist,2)+' '+units.distance);
    for(const panel of view.list){
      const v=panel.values[cursor];if(!finite(v))continue;
      const scale=panel.scale ?? 1;
      parts.push(panel.label+' '+fmt(v*scale,panel.key==='wbal' ? 1 : panel.key==='speed' ? 1 : 0)+' '+panel.unit);
    }
    if(finite(d.grade[cursor]))parts.push('Grade '+fmt(d.grade[cursor]*100,1)+'%');
    box.textContent=parts.join(' · ');
  }
  function indexAt(event){
    const rect=$('chart').getBoundingClientRect(), x=event.clientX-rect.left;
    if(!view)return null;
    const f=(x-view.left)/(view.right-view.left);
    if(f<0 || f>1)return null;
    return Math.max(0,Math.min(data.length-1,Math.round(view.from+f*view.span)));
  }
  function bindChart(){
    const canvas=$('chart');
    canvas.addEventListener('pointerdown',event=>{
      const i=indexAt(event);if(i===null)return;
      drag={start:i,x:event.clientX,y:event.clientY,id:event.pointerId,moved:false};
      cursor=i;drawRideChart();drawMapCursor();
    });
    canvas.addEventListener('pointermove',event=>{
      const i=indexAt(event);
      if(drag && drag.id===event.pointerId){
        if(!drag.moved && Math.abs(event.clientX-drag.x)>8 && Math.abs(event.clientX-drag.x)>Math.abs(event.clientY-drag.y)){
          drag.moved=true;canvas.setPointerCapture(event.pointerId);
        }
        if(drag.moved && i!==null){selection=[Math.min(drag.start,i),Math.max(drag.start,i)+1];cursor=i;drawRideChart();drawMapCursor();}
        return;
      }
      if(event.pointerType==='mouse' && i!==null){cursor=i;drawRideChart();drawMapCursor();}
    });
    const end=event=>{
      if(!drag || drag.id!==event.pointerId)return;
      if(drag.moved && selection && selection[1]-selection[0]<5)selection=null;
      if(!drag.moved && selection && (cursor<selection[0] || cursor>=selection[1]))selection=null;
      drag=null;paintSelection();drawRideChart();drawCurve();
    };
    canvas.addEventListener('pointerup',end);
    canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('dblclick',()=>{zoom=null;selection=null;paintSelection();drawRideChart();drawCurve();});
  }
  function paintSelection(){
    const box=$('selection');
    $('zoom').hidden=!selection;$('unzoom').hidden=!zoom;$('clear-selection').hidden=!selection;
    if(!selection || !data){box.hidden=true;return;}
    box.hidden=false;
    const s=stats(selection[0],selection[1]), units=u();
    $('selection-stats').replaceChildren(
      tile('Duration',clock(s.seconds),clock(selection[0])+' → '+clock(selection[1])),
      tile('Avg power',finite(s.avg) ? fmt(s.avg)+' W' : '—',finite(s.pct) ? fmt(s.pct)+'% FTP' : ''),
      tile('Norm. power',finite(s.np) ? fmt(s.np)+' W' : '—',finite(s.wkg) ? fmt(s.wkg,2)+' W/kg avg' : ''),
      tile('Max power',finite(s.max) ? fmt(s.max)+' W' : '—',finite(s.kj) ? fmt(s.kj)+' kJ' : ''),
      tile('Heart rate',finite(s.heart) ? fmt(s.heart)+' bpm' : '—',finite(s.maxHeart) ? 'Max '+fmt(s.maxHeart) : ''),
      tile('Cadence',finite(s.cadence) ? fmt(s.cadence)+' rpm' : '—'),
      tile('Distance',finite(s.distance) ? fmt(s.distance/units.dist,2)+' '+units.distance : '—',finite(s.speed) ? fmt(s.speed*units.speedFactor,1)+' '+units.speed : ''));
  }

  // Power curve: this ride (or the selection) vs your 90-day and all-time bests.
  function bestCurve(list){
    const out={};
    for(const r of list){
      for(const [d,rec] of Object.entries(r.performance?.records ?? {})){if(rec?.watts && (!out[d] || rec.watts>out[d]))out[d]=rec.watts;}
    }
    return out;
  }
  function drawCurveChart(canvas,lines,height=230){
    const {ctx,width}=canvasFor(canvas,height);
    const left=44,right=width-10,top=10,bottom=height-22;
    const all=lines.flatMap(l=>Object.entries(l.values).filter(([,v])=>v>0).map(([d,v])=>[+d,v]));
    if(!all.length){ctx.fillStyle='#8fa596';ctx.fillText('No power data',left,top+20);return;}
    const maxD=Math.max(...all.map(a=>a[0])), maxV=Math.max(...all.map(a=>a[1]))*1.08;
    const xOf=d=>left+Math.log(d)/Math.log(Math.max(maxD,60))*(right-left), yOf=v=>bottom-v/maxV*(bottom-top);
    ctx.strokeStyle='rgba(255,255,255,.07)';ctx.fillStyle='#8fa596';ctx.textAlign='right';ctx.textBaseline='middle';
    for(const t of niceTicks(0,maxV,4)){const yy=yOf(t);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();ctx.fillText(fmt(t),left-5,yy);}
    ctx.textAlign='center';ctx.textBaseline='top';
    for(const d of [1,5,15,60,300,1200,3600,7200,10800].filter(d=>d<=Math.max(maxD,60))){const x=xOf(d);ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();ctx.fillText(durationLabel(d),x,bottom+5);}
    for(const line of lines){
      const points=Object.entries(line.values).filter(([,v])=>v>0).map(([d,v])=>[+d,v]).sort((a,b)=>a[0]-b[0]);
      if(!points.length)continue;
      ctx.beginPath();points.forEach(([d,v],i)=>i ? ctx.lineTo(xOf(d),yOf(v)) : ctx.moveTo(xOf(d),yOf(v)));
      ctx.strokeStyle=line.color;ctx.lineWidth=line.width ?? 2;ctx.setLineDash(line.dash ?? []);ctx.stroke();ctx.setLineDash([]);
      if(line.fill){ctx.lineTo(xOf(points.at(-1)[0]),bottom);ctx.lineTo(xOf(points[0][0]),bottom);ctx.closePath();ctx.globalAlpha=.15;ctx.fillStyle=line.color;ctx.fill();ctx.globalAlpha=1;}
    }
    canvas.onpointermove=canvas.onpointerdown=event=>{
      const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left;
      const d=Math.exp((x-left)/(right-left)*Math.log(Math.max(maxD,60)));
      const near=curveDurations.reduce((a,b)=>Math.abs(Math.log(b/d))<Math.abs(Math.log(a/d)) ? b : a);
      canvas.title=durationLabel(near)+': '+lines.map(l=>l.label+' '+(l.values[near] ? fmt(l.values[near])+' W' : '—')).join(' · ');
      canvas.nextElementSibling.textContent=canvas.title;
    };
  }
  function drawCurve(){
    if(!data?.hasPower){$('curve-card').hidden=true;return;}
    const before=rides.filter(r=>r.startedAt<ride.startedAt && trainingMetrics.isMeasured(r));
    const recent=before.filter(r=>r.startedAt>=ride.startedAt-90*86400000);
    const values=selection ? powerCurve(data.power.subarray(selection[0],selection[1])) : data.curve;
    drawCurveChart($('curve'),[
      {label:'All-time best',values:bestCurve(before),color:'rgba(255,255,255,.45)',dash:[5,4],width:1.5},
      {label:'90-day best',values:bestCurve(recent),color:'#3d9be9',width:1.5},
      {label:selection ? 'Selection' : 'This ride',values,color:'#ff8a1f',width:2.5,fill:true}]);
    // New bests
    const allTime=bestCurve(before), list=[];
    for(const d of [5,15,30,60,300,600,1200,3600])if(values[d] && values[d]>(allTime[d] ?? 0)*1.0001)list.push(durationLabel(d)+' '+fmt(values[d])+' W');
    $('curve-prs').textContent=list.length ? '🏆 New best: '+list.join(' · ') : '';
  }
  function bars(canvas,items,height){
    const {ctx,width}=canvasFor(canvas,height);
    const total=items.reduce((s,i)=>s+i.value,0)||1, label=width<500 ? 104 : 124, right=width-60, row=(height-4)/items.length;
    items.forEach((item,i)=>{
      const y=2+i*row, w=(right-label)*item.value/total;
      ctx.fillStyle='#cfd8d2';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(item.label,0,y+row/2);
      ctx.fillStyle='rgba(255,255,255,.05)';ctx.fillRect(label,y+3,right-label,row-6);
      ctx.fillStyle=item.color;ctx.fillRect(label,y+3,Math.max(1,w),row-6);
      ctx.fillStyle='#dfe9e2';ctx.textAlign='left';ctx.fillText((item.text ?? hours(item.value))+' · '+Math.round(item.value/total*100)+'%',Math.min(right+4,label+w+6),y+row/2);
    });
  }
  function drawZones(){
    if(data.hasPower){
      const z=new Array(7).fill(0);for(const v of data.power)if(finite(v))z[zoneOf(v,data.ftp)]++;
      bars($('zones-power'),z.map((v,i)=>({label:zoneNames[i],value:v,color:zoneColors[i],text:clock(v)})),7*24);
    }
    $('zones-power').hidden=!data.hasPower;
    const hasHeart=data.heart.some(finite);
    $('zones-heart-wrap').hidden=!hasHeart;
    if(hasHeart){
      const bounds=prefs.hr, z=new Array(bounds.length+1).fill(0);
      for(const v of data.heart)if(finite(v)){let i=bounds.findIndex(b=>v<=b);if(i<0)i=bounds.length;z[i]++;}
      const names=['Z1 <'+bounds[0],'Z2 '+bounds[0]+'–'+bounds[1],'Z3 '+bounds[1]+'–'+bounds[2],'Z4 '+bounds[2]+'–'+bounds[3],'Z5 >'+bounds[3]];
      bars($('zones-heart'),z.map((v,i)=>({label:names[i] ?? 'Z'+(i+1),value:v,color:hrColors[i] ?? '#e8483a',text:clock(v)})),z.length*24);
    }
  }
  // Distributions: power histogram and cadence histogram.
  function histogram(canvas,values,step,color,unit,height=150,colorFor=null){
    const {ctx,width}=canvasFor(canvas,height);
    const bins=new Map();let max=0;
    for(const v of values){if(!finite(v) || v<=0)continue;const b=Math.floor(v/step)*step;bins.set(b,(bins.get(b) ?? 0)+1);}
    if(!bins.size){ctx.fillStyle='#8fa596';ctx.fillText('No data',10,20);return;}
    const keys=[...bins.keys()].sort((a,b)=>a-b), lo=keys[0], hi=keys.at(-1)+step;
    for(const v of bins.values())max=Math.max(max,v);
    const left=6,right=width-6,bottom=height-18,top=6,bw=(right-left)/((hi-lo)/step);
    for(const k of keys){
      const h=bins.get(k)/max*(bottom-top);
      ctx.fillStyle=colorFor ? colorFor(k+step/2) : color;ctx.fillRect(left+(k-lo)/step*bw,bottom-h,Math.max(1,bw-1),h);
    }
    ctx.fillStyle='#8fa596';ctx.textAlign='center';ctx.textBaseline='top';
    const ticks=niceTicks(lo,hi,6).filter(t=>t>=lo);
    ticks.forEach((t,i)=>{const x=left+(t-lo)/step*bw;ctx.textAlign=x<20 ? 'left' : x>width-30 ? 'right' : 'center';ctx.fillText(fmt(t)+(i===ticks.length-1 ? ' '+unit : ''),x,bottom+4);});
  }
  function drawDistributions(){
    $('hist-power-wrap').hidden=!data.hasPower;
    if(data.hasPower)histogram($('hist-power'),data.power,10,'#c9ee83','W',150,v=>zoneColors[zoneOf(v,data.ftp)]);
    const hasCadence=data.cadence.some(finite);
    $('hist-cadence-wrap').hidden=!hasCadence;
    if(hasCadence)histogram($('hist-cadence'),data.cadence,5,'#f8c985','rpm');
    $('dist-card').hidden=!data.hasPower && !hasCadence;
  }
  function paintIntervals(){
    const list=data.intervals, units=u();
    $('intervals-card').hidden=!list.length && !(ride.laps>1);
    const rows=list.map((part,i)=>{
      const s=stats(part.from,part.to), tr=node('tr');
      tr.append(...[part.kind==='sprint' ? 'Sprint' : 'Effort '+(i+1),clock(part.from),clock(s.seconds),finite(s.avg) ? fmt(s.avg)+' W' : '—',
        finite(s.pct) ? fmt(s.pct)+'%' : '—',finite(s.np) ? fmt(s.np)+' W' : '—',finite(s.max) ? fmt(s.max)+' W' : '—',
        finite(s.wkg) ? fmt(s.wkg,2) : '—',finite(s.heart) ? fmt(s.heart) : '—',finite(s.cadence) ? fmt(s.cadence) : '—',
        finite(s.distance) ? fmt(s.distance/units.dist,2) : '—'].map(text=>node('td','',text)));
      const z=zoneOf(s.avg ?? 0,data.ftp);tr.firstChild.style.borderLeft='4px solid '+zoneColors[z];
      tr.addEventListener('click',()=>{selection=[part.from,part.to];zoom=[Math.max(0,part.from-60),Math.min(data.length,part.to+60)];cursor=null;paintSelection();drawRideChart();drawCurve();$('chart-card').scrollIntoView({behavior:'smooth',block:'start'});});
      return tr;
    });
    $('intervals-body').replaceChildren(...rows);
    $('intervals-empty').hidden=list.length>0;
  }
  // The route, coloured by power zone (or speed when there's no power).
  function drawMap(){
    if(data.track.length<20)return;
    const canvas=$('map'), {ctx,width,height}=canvasFor(canvas,Math.min(360,Math.max(220,$('map').parentElement.clientWidth*.6)));
    const pts=data.track.map(i=>[data.lon[i]*Math.cos(data.lat[i]*Math.PI/180),-data.lat[i],i]);
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const [x,y] of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
    const s=Math.min((width-20)/(x1-x0 || 1e-6),(height-20)/(y1-y0 || 1e-6));
    const ox=(width-(x1-x0)*s)/2, oy=(height-(y1-y0)*s)/2;
    data.mapXY=i=>{const lat=data.lat[i],lon=data.lon[i];return [ox+(lon*Math.cos(lat*Math.PI/180)-x0)*s,oy+(-lat-y0)*s];};
    ctx.lineCap='round';ctx.lineWidth=4;
    const smooth=data.hasPower ? rolling(data.power,10) : null;
    for(let k=1;k<pts.length;k++){
      const a=pts[k-1],b=pts[k];if(b[2]-a[2]>10)continue;
      ctx.strokeStyle=smooth && finite(smooth[b[2]]) ? zoneColors[zoneOf(smooth[b[2]],data.ftp)] : '#5fd3f3';
      ctx.beginPath();ctx.moveTo(ox+(a[0]-x0)*s,oy+(a[1]-y0)*s);ctx.lineTo(ox+(b[0]-x0)*s,oy+(b[1]-y0)*s);ctx.stroke();
    }
    const [sx,sy]=data.mapXY(data.track[0]);ctx.fillStyle='#4cc36a';ctx.beginPath();ctx.arc(sx,sy,6,0,7);ctx.fill();
    const [ex,ey]=data.mapXY(data.track.at(-1));ctx.fillStyle='#e8483a';ctx.beginPath();ctx.arc(ex,ey,6,0,7);ctx.fill();
    data.mapImage=ctx.getImageData(0,0,canvas.width,canvas.height);
  }
  function drawMapCursor(){
    if(!data?.mapImage || cursor===null || !finite(data.lat[cursor]))return;
    const canvas=$('map'),ctx=canvas.getContext('2d');
    ctx.putImageData(data.mapImage,0,0);
    const [x,y]=data.mapXY(cursor);
    ctx.fillStyle='#fff';ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,7,0,7);ctx.fill();ctx.stroke();
  }
  // What the ride did to you.
  function paintEffect(ftp,detail){
    const p=ride.performance ?? {}, out=[];
    const series=trainingMetrics.load(rides,ride.day,prefs.ctl,prefs.atl);
    const dayIndex=series.findIndex(row=>row.day===ride.day);
    const before=dayIndex>0 ? series[dayIndex-1] : null, after=dayIndex>=0 ? series[dayIndex] : null;
    // Focus: which system the ride worked most, from time in zones.
    let focus='—', note='';
    if(data?.hasPower){
      const z=new Array(7).fill(0);for(const v of data.power)if(finite(v))z[zoneOf(v,ftp)]++;
      const sprints=data.intervals.filter(i=>i.kind==='sprint').length;
      // Weight harder zones more: the system with the biggest weighted time is the ride's focus.
      const scores={tempo:z[2]+z[3]*.5,threshold:z[3]*2,vo2:z[4]*3.5,anaerobic:(z[5]+z[6])*5+sprints*120};
      const [top,score]=Object.entries(scores).sort((a,b)=>b[1]-a[1])[0];
      const notes={tempo:['Tempo / sweet spot','Steady pressure below threshold: strong aerobic gains for the time spent.'],
        threshold:['Threshold','Sustained work near FTP: pushes your FTP up.'],
        vo2:['VO₂max','Hard efforts of a few minutes: raises the ceiling of your aerobic engine.'],
        anaerobic:['Anaerobic & sprint','Short, very hard efforts: builds sprint power and the ability to go over your limit and recover.']};
      if(score>=1200)[focus,note]=notes[top];
      else if((p.intensityFactor ?? 1)<.6){focus='Recovery';note='Easy spinning: lets you absorb the harder days.';}
      else {focus='Endurance';note='Aerobic base: builds fat burning, durability and the base everything else sits on.';}
    }
    const tss=p.trainingLoad, perHour=finite(tss) && ride.seconds ? tss/(ride.seconds/3600) : null;
    const difficulty=!finite(perHour) ? '—' : perHour<45 ? 'Easy' : perHour<65 ? 'Moderate' : perHour<85 ? 'Hard' : 'Very hard';
    out.push(tile('Focus',focus,note));
    out.push(tile('Training load',fmt(tss),finite(perHour) ? difficulty+' · '+fmt(perHour)+' per hour' : ''));
    if(before && after)out.push(tile('Fitness',fmt(after.fitness,1),(after.fitness-before.fitness>=0 ? '+' : '')+fmt(after.fitness-before.fitness,1)+' from this ride'));
    if(before)out.push(tile('Form going in',fmt(before.form,1),before.form>5 ? 'Fresh' : before.form>-10 ? 'Neutral' : before.form>-30 ? 'Productive fatigue' : 'Very tired'));
    if(after)out.push(tile('Fatigue after',fmt(after.fatigue,1),'Form tomorrow ≈ '+fmt(after.fitness-after.fatigue,1)));
    // Aerobic decoupling (power vs heart rate drift, first half vs second half).
    if(data?.hasPower && data.heart.some(finite) && data.length>=1800 && (ride.performance?.variability ?? 1)<=1.08){
      const half=Math.floor(data.length/2);
      const ef1=averageOf(data.power,0,half)/averageOf(data.heart,0,half), ef2=averageOf(data.power,half)/averageOf(data.heart,half);
      if(finite(ef1) && finite(ef2) && ef1>0){
        const drift=(ef1-ef2)/ef1*100;
        out.push(tile('Aerobic decoupling',fmt(drift,1)+'%',drift<0 ? 'No drift: heart rate held steady for the power' : drift<5 ? 'Under 5%: your aerobic base held up well' : drift<10 ? 'Some drift: endurance still building' : 'Big drift: heart rate rose for the same power'));
        out.push(tile('Efficiency factor',fmt((ride.performance?.normalizedPower ?? averageOf(data.power))/averageOf(data.heart),2),'Normalized power per heartbeat; higher over time = fitter'));
      }
    }
    if(data?.wbal){
      const low=Math.min(...data.wbal);
      out.push(tile('Deepest W′ dip',fmt(low/1000,1)+' kJ left',low<0 ? 'You went past your modelled limit: FTP may be set too low' : low<wPrime*.25 ? 'You emptied the tank' : 'Plenty left in reserve'));
    }
    const prs=trainingMetrics.prs(ride,rides);
    if(prs.length)out.push(tile('Personal records',prs.length+' new',prs.map(d=>durationLabel(d)).join(' · ')));
    $('effect').replaceChildren(...out);
    $('effect-card').hidden=!out.length;
    void detail;
  }

  // ---------- FITNESS TAB ----------
  function rangeStart(){
    if(range==='all')return rides.length ? rides.at(-1).day : trainingMetrics.day(Date.now());
    return trainingMetrics.shifted(trainingMetrics.day(Date.now()),-Number(range)+1);
  }
  function showFitness(){
    tab='fitness';paintTabs();
    const today=trainingMetrics.day(Date.now()), from=rangeStart();
    for(const b of document.querySelectorAll('#an-range button'))b.setAttribute('aria-pressed',String(b.dataset.range===range));
    const inRange=rides.filter(r=>r.day>=from && r.day<=today);
    const series=trainingMetrics.load(rides,today,prefs.ctl,prefs.atl).filter(row=>row.day>=from);
    const now=series.at(-1);
    const totals=trainingMetrics.totals(inRange), units=u();
    $('fit-tiles').replaceChildren(
      tile('Fitness',now ? fmt(now.fitness,1) : '—',now && series.length>7 ? (now.fitness-series.at(-8).fitness>=0 ? '+' : '')+fmt(now.fitness-series.at(-8).fitness,1)+' this week' : ''),
      tile('Fatigue',now ? fmt(now.fatigue,1) : '—'),
      tile('Form',now ? fmt(now.form,1) : '—',!now ? '' : now.form>5 ? 'Fresh — good day to race' : now.form>-10 ? 'Neutral' : now.form>-30 ? 'Productive training zone' : 'High risk of overreaching'),
      tile('Rides',fmt(totals.count),hours(totals.seconds)),
      tile('Distance',fmt(totals.distance/units.dist)+' '+units.distance,fmt(totals.ascent*units.heightFactor)+' '+units.height+' climbed'),
      tile('Load',fmt(totals.load),totals.kj ? fmt(totals.kj)+' kJ' : ''));
    drawPMC(series);
    drawWeekly(inRange,from,today);
    const before=rides.filter(r=>r.day<from && trainingMetrics.isMeasured(r) && r.day>=trainingMetrics.shifted(from,-(range==='all' ? 99999 : Number(range))));
    drawCurveChart($('fit-curve'),[
      {label:'All-time',values:bestCurve(rides.filter(trainingMetrics.isMeasured)),color:'rgba(255,255,255,.45)',dash:[5,4],width:1.5},
      ...(range!=='all' ? [{label:'Previous period',values:bestCurve(before),color:'#3d9be9',width:1.5}] : []),
      {label:'This period',values:bestCurve(inRange.filter(trainingMetrics.isMeasured)),color:'#ff8a1f',width:2.5,fill:true}],260);
    drawFtpTrend(from,today);
    const z=totals.zones;
    $('fit-zones').hidden=!z.some(v=>v>0);
    if(z.some(v=>v>0))bars($('fit-zones'),z.map((v,i)=>({label:zoneNames[i],value:v,color:zoneColors[i]})),7*24);
    paintRideList(inRange);
  }
  function timeChart(canvas,height,days,draw){
    const {ctx,width}=canvasFor(canvas,height);
    const left=40,right=width-40,top=10,bottom=height-22;
    const xOf=i=>left+(days.length<=1 ? 0 : i/(days.length-1))*(right-left);
    ctx.fillStyle='#8fa596';ctx.textAlign='center';ctx.textBaseline='top';
    const step=Math.max(1,Math.ceil(days.length/8));
    for(let i=0;i<days.length;i+=step)ctx.fillText(dayLabel(days[i]),xOf(i),bottom+5);
    draw(ctx,{left,right,top,bottom,xOf,width});
  }
  function drawPMC(series){
    const canvas=$('pmc');
    if(!series.length){canvasFor(canvas,60).ctx.fillText('No training load yet',10,20);return;}
    const days=series.map(r=>r.day);
    const hi=Math.max(...series.map(r=>Math.max(r.fitness,r.fatigue)),...series.map(r=>r.tss*.6),10)*1.1;
    const lo=Math.min(-10,...series.map(r=>r.form))*1.1;
    timeChart(canvas,280,days,(ctx,g)=>{
      const yOf=v=>g.bottom-(v-lo)/(hi-lo)*(g.bottom-g.top);
      ctx.strokeStyle='rgba(255,255,255,.07)';ctx.fillStyle='#8fa596';ctx.textAlign='right';ctx.textBaseline='middle';
      for(const t of niceTicks(lo,hi,5)){const y=yOf(t);ctx.beginPath();ctx.moveTo(g.left,y);ctx.lineTo(g.right,y);ctx.stroke();ctx.fillText(fmt(t),g.left-5,y);}
      // form bands
      const band=(a,b,color)=>{ctx.fillStyle=color;ctx.fillRect(g.left,yOf(b),g.right-g.left,yOf(a)-yOf(b));};
      band(-30,-10,'rgba(76,195,106,.06)');band(5,25,'rgba(61,155,233,.06)');band(lo,-30,'rgba(232,72,58,.06)');
      // daily load as bars (scaled down)
      const bw=Math.max(1,(g.right-g.left)/days.length*.7);
      series.forEach((r,i)=>{if(r.tss>0){ctx.fillStyle='rgba(255,255,255,.18)';const y=yOf(r.tss*.6);ctx.fillRect(g.xOf(i)-bw/2,y,bw,yOf(0)-y);}});
      const line=(key,color,width,fill)=>{
        ctx.beginPath();series.forEach((r,i)=>i ? ctx.lineTo(g.xOf(i),yOf(r[key])) : ctx.moveTo(g.xOf(i),yOf(r[key])));
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
        if(fill){ctx.lineTo(g.right,yOf(0));ctx.lineTo(g.left,yOf(0));ctx.closePath();ctx.globalAlpha=.18;ctx.fillStyle=color;ctx.fill();ctx.globalAlpha=1;}
      };
      line('form','#f2c230',1.5,true);line('fatigue','#ff6bb5',1.5);line('fitness','#3d9be9',2.5);
      const zeroY=yOf(0);ctx.strokeStyle='rgba(255,255,255,.3)';ctx.beginPath();ctx.moveTo(g.left,zeroY);ctx.lineTo(g.right,zeroY);ctx.stroke();
      canvas.onpointermove=canvas.onpointerdown=event=>{
        const rect=canvas.getBoundingClientRect(),i=Math.round((event.clientX-rect.left-g.left)/(g.right-g.left)*(days.length-1));
        const r=series[Math.max(0,Math.min(series.length-1,i))];
        $('pmc-readout').textContent=dayLabel(r.day)+' · Fitness '+fmt(r.fitness,1)+' · Fatigue '+fmt(r.fatigue,1)+' · Form '+fmt(r.form,1)+' · Load '+fmt(r.tss);
      };
    });
  }
  function drawWeekly(list,from,today){
    const weeks=new Map();
    for(let key=trainingMetrics.weekStart(from);key<=today;key=trainingMetrics.shifted(key,7))weeks.set(key,{seconds:0,load:0});
    for(const r of list){const w=weeks.get(trainingMetrics.weekStart(r.day));if(!w)continue;w.seconds+=r.seconds ?? 0;w.load+=r.performance?.trainingLoad ?? 0;}
    const days=[...weeks.keys()], rows=[...weeks.values()];
    const maxH=Math.max(1,...rows.map(r=>r.seconds/3600))*1.15, maxL=Math.max(1,...rows.map(r=>r.load))*1.15;
    timeChart($('weekly'),220,days,(ctx,g)=>{
      const slot=(g.right-g.left)/Math.max(1,days.length), bw=Math.max(3,slot*.6);
      const xOf=i=>g.left+slot*(i+.5);
      const yH=v=>g.bottom-v/maxH*(g.bottom-g.top), yL=v=>g.bottom-v/maxL*(g.bottom-g.top);
      ctx.fillStyle='#8fa596';ctx.textBaseline='middle';
      for(const t of niceTicks(0,maxH,4)){ctx.textAlign='right';ctx.fillText(fmt(t,t%1 ? 1 : 0)+'h',g.left-5,yH(t));ctx.strokeStyle='rgba(255,255,255,.07)';ctx.beginPath();ctx.moveTo(g.left,yH(t));ctx.lineTo(g.right,yH(t));ctx.stroke();}
      for(const t of niceTicks(0,maxL,4)){ctx.textAlign='left';ctx.fillText(fmt(t),g.right+5,yL(t));}
      rows.forEach((r,i)=>{const y=yH(r.seconds/3600);ctx.fillStyle='#3d9be9';ctx.fillRect(xOf(i)-bw/2,y,bw,g.bottom-y);});
      ctx.beginPath();rows.forEach((r,i)=>i ? ctx.lineTo(xOf(i),yL(r.load)) : ctx.moveTo(xOf(i),yL(r.load)));ctx.strokeStyle='#ff8a1f';ctx.lineWidth=2;ctx.stroke();
      rows.forEach((r,i)=>{ctx.fillStyle='#ff8a1f';ctx.beginPath();ctx.arc(xOf(i),yL(r.load),2.5,0,7);ctx.fill();});
    });
  }
  // Estimated FTP over time: 95% of your best 20 minutes over the previous 6 weeks, next to the FTP you've set.
  function drawFtpTrend(from,today){
    const days=[];for(let key=trainingMetrics.weekStart(from);key<=today;key=trainingMetrics.shifted(key,7))days.push(key);
    const measured=rides.filter(trainingMetrics.isMeasured);
    const est=days.map(day=>{
      const end=trainingMetrics.shifted(day,6), start=trainingMetrics.shifted(day,-41);
      let best=0;for(const r of measured)if(r.day>=start && r.day<=end){const w=r.performance?.records?.[1200]?.watts;if(w>best)best=w;}
      return best ? best*.95 : null;
    });
    const set=days.map(day=>{
      const end=trainingMetrics.shifted(day,6);
      const logged=trainingMetrics.selectedFtp({day:end,startedAt:Date.parse(end+'T23:59:00')},history);
      // No FTP log: use the FTP saved with your most recent ride up to that week.
      return logged ?? rides.find(r=>r.day<=end && r.ftp>0)?.ftp ?? null;
    });
    const all=[...est,...set].filter(finite);
    if(!all.length){canvasFor($('ftp-trend'),60).ctx.fillText('Ride with power to see your estimated FTP',10,20);return;}
    const lo=Math.min(...all)*.9, hi=Math.max(...all)*1.05;
    timeChart($('ftp-trend'),200,days,(ctx,g)=>{
      const yOf=v=>g.bottom-(v-lo)/(hi-lo)*(g.bottom-g.top);
      ctx.fillStyle='#8fa596';ctx.textAlign='right';ctx.textBaseline='middle';ctx.strokeStyle='rgba(255,255,255,.07)';
      for(const t of niceTicks(lo,hi,4)){const y=yOf(t);ctx.beginPath();ctx.moveTo(g.left,y);ctx.lineTo(g.right,y);ctx.stroke();ctx.fillText(fmt(t),g.left-5,y);}
      const line=(values,color,dash)=>{ctx.beginPath();let on=false;values.forEach((v,i)=>{if(!finite(v)){on=false;return;}const x=g.xOf(i),y=yOf(v);on ? ctx.lineTo(x,y) : ctx.moveTo(x,y);on=true;});
        ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dash ?? []);ctx.stroke();ctx.setLineDash([]);};
      line(set,'rgba(255,255,255,.6)',[5,4]);line(est,'#ff8a1f');
      est.forEach((v,i)=>{if(finite(v)){ctx.fillStyle='#ff8a1f';ctx.beginPath();ctx.arc(g.xOf(i),yOf(v),2.5,0,7);ctx.fill();}});
    });
  }
  function paintRideList(list){
    const units=u();
    $('ride-list').replaceChildren(...list.slice(0,200).map(r=>{
      const row=node('button','an-ride-row');row.type='button';
      const p=r.performance ?? {};
      row.append(node('span','an-ride-day',new Date(r.startedAt).toLocaleDateString([], {month:'short',day:'numeric'})),
        node('strong','',r.title || 'Ride'),
        node('span','',hours(r.seconds ?? 0)),node('span','',fmt((r.distance ?? 0)/units.dist,1)+' '+units.distance),
        node('span','',finite(p.trainingLoad) ? 'Load '+fmt(p.trainingLoad) : ''),node('span','',finite(p.normalizedPower) ? 'NP '+fmt(p.normalizedPower)+' W' : ''));
      row.addEventListener('click',()=>void showRide(r.id));
      return row;
    }));
    $('ride-list-empty').hidden=list.length>0;
  }

  // ---------- wiring ----------
  $('tab-ride').addEventListener('click',()=>void showRide(ride?.id ?? rides[0]?.id));
  $('tab-fitness').addEventListener('click',showFitness);
  $('close').addEventListener('click',()=>dialog.close());
  $('prev').addEventListener('click',()=>{const i=rides.indexOf(ride);if(rides[i+1])void showRide(rides[i+1].id);});
  $('next').addEventListener('click',()=>{const i=rides.indexOf(ride);if(i>0)void showRide(rides[i-1].id);});
  $('smoothing').addEventListener('change',event=>{smoothing=Number(event.target.value);drawRideChart();});
  $('axis').addEventListener('change',event=>{axis=event.target.value;drawRideChart();});
  $('zoom').addEventListener('click',()=>{if(selection){zoom=[...selection];drawRideChart();paintSelection();}});
  $('unzoom').addEventListener('click',()=>{zoom=null;drawRideChart();paintSelection();});
  $('clear-selection').addEventListener('click',()=>{selection=null;paintSelection();drawRideChart();drawCurve();});
  $('watch').addEventListener('click',async()=>{
    if(!watchable || !window.ridgeWatch)return;
    const button=$('watch'),label=button.textContent;
    button.disabled=true;button.textContent='Getting the film ready…';
    // Everything that's open goes away for the film and comes back after it, this page on top.
    const under=[...document.querySelectorAll('dialog[open]')].filter(item=>item!==dialog);
    try{$('status').textContent=await window.ridgeWatch(watchable.ride,watchable.detail,[dialog,...under]) ?? '';}
    finally{button.disabled=false;button.textContent=label;}
  });
  $('details').addEventListener('click',()=>{const id=ride?.id;dialog.close();if(id)void window.rideCalendar?.openActivity(id,{classic:true});});
  for(const b of document.querySelectorAll('#an-range button'))b.addEventListener('click',()=>{range=b.dataset.range;showFitness();});
  $('goals').addEventListener('click',()=>{dialog.close();classicPerformance=true;document.getElementById('performance-open').click();});
  bindChart();
  let resizeTimer=0;
  window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!dialog.open)return;if(tab==='ride' && data)void showRide(ride.id);else if(tab==='fitness')showFitness();},250);});
  // The Performance button opens the new Fitness page; "Goals & FTP log" inside it opens the old settings window.
  let classicPerformance=false;
  document.getElementById('performance-open').addEventListener('click',event=>{
    if(classicPerformance){classicPerformance=false;return;}
    event.stopImmediatePropagation();
    void open(null,'fitness');
  },true);
  return {open};
})();
