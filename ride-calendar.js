'use strict';

window.rideCalendar=(()=>{
  const el=id=>document.getElementById('calendar-'+id);
  const dialog=el('dialog'), today=()=>calendarDay(new Date());
  const dateFor=key=>new Date(key+'T12:00:00');
  const fmtMonth=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'});
  const fmtDay=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'short',day:'numeric'});
  const fmtDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
  let day=today(), month=dateFor(day), rides=[], plans=[], current=null, planId=null, requestId=0, charts=[];
  let unitSystem=()=> 'metric', getLegacyFit=()=>null, recovery, unsavedRide=false;
  const node=(tag,text,cls)=>{
    const element=document.createElement(tag);
    if (text!==undefined) element.textContent=text;
    if (cls) element.className=cls;
    return element;
  };
  const units=()=>{
    const imperial=unitSystem()==='imperial';
    return {dist:imperial ? 1609.344 : 1000, distance:imperial ? 'mi' : 'km',
      speed:imperial ? 'mph' : 'km/h', speedFactor:imperial ? 3600/1609.344 : 3.6,
      height:imperial ? 'ft' : 'm', heightFactor:imperial ? 1/.3048 : 1};
  };
  function time(value) {
    const whole=Math.floor(value ?? 0), hours=Math.floor(whole/3600);
    const mins=Math.floor(whole/60)%60, seconds=String(whole%60).padStart(2,'0');
    return hours ? hours+':'+String(mins).padStart(2,'0')+':'+seconds : mins+':'+seconds;
  }
  const number=(value,suffix,digits=0)=>Number.isFinite(value) ? value.toLocaleString(undefined,{minimumFractionDigits:digits,maximumFractionDigits:digits})+' '+suffix : '—';
  const dist=(value,u=units())=>number(Number.isFinite(value) ? value/u.dist : null,u.distance,2);
  function announce(message='') {
    el('status').textContent=message;
    el('status').hidden=!message;
  }
  function cells(rows) {
    return rows.map(([label,value])=>{
      const item=node('div');
      item.append(node('dt',label),node('dd',value));
      return item;
    });
  }

  function show(panel) {
    if (panel!=='detail') {
      current=null;
      requestId++;
      for (const chart of charts) resize.unobserve(chart.canvas);
      charts=[];
      resize.unobserve(el('map'));
    }
    for (const id of ['overview','detail','plan']) el(id).hidden=id!==panel;
    el('add').hidden=panel!=='overview';
    dialog.scrollTop=0;
  }

  function recoverBackup(){
    if(!recovery)recovery=(async()=>{
      const checkpoints=await rideCalendarStore.list('rideCheckpoints');
      for(const checkpoint of checkpoints){
        if(Date.now()-checkpoint.updatedAt<120000 || !hasRideSamples(checkpoint.samples))continue;
        await rideCalendarStore.finalizeCheckpoint(checkpoint.id,checkpoint.updatedAt);
      }
      const fit=getLegacyFit();
      if(!fit)return;
      const recovered=recoverCalendarFit(fit);
      if(!recovered)return;
      const saved=await rideCalendarStore.list('rides');
      const exact=saved.filter(ride=>ride.fitStartedAt===fit.startedAt);
      const matching=exact.length ? exact : saved.filter(ride=>matchesRideFile(ride,recovered));
      if(matching.length===1){await rideCalendarStore.repairRide(matching[0].id,{...recovered,fit});return;}
      if(!matching.length)await rideCalendarStore.importRide({...recovered,fit});
    })().catch(()=>{recovery=null;});
    return recovery;
  }

  const fileBytes=fit=>fit.bytes ? new Uint8Array(fit.bytes) : Uint8Array.from(atob(fit.data),character=>character.charCodeAt(0));
  async function fileActivity(ride,file){
    const records=await activityArchive.decode(file,file.name,{cycling:true});
    const matching=records.filter(record=>hasRideSamples(record.samples) && matchesRideFile(ride,record));
    if(matching.length!==1)throw new Error('Choose the original file for this ride. Its start time, duration and distance must match the calendar entry.');
    return matching[0];
  }
  async function recoverDetail(ride,detail){
    if(hasRideSamples(detail?.samples) || !detail?.fit)return detail;
    try{
      const fit=detail.fit;
      const record=await fileActivity(ride,new File([fileBytes(fit)],fit.name || 'ride.fit'));
      if(await rideCalendarStore.repairRide(ride.id,record))return await rideCalendarStore.detail(ride.id);
    }catch{ /* A missing or damaged file remains available for download. */ }
    return detail;
  }
  async function refresh() {
    const snapshot=requestId;
    try{
      await recoverBackup();
      const [saved,workouts,excluded]=await Promise.all([
        rideCalendarStore.list('rides'),rideCalendarStore.list('plans'),rideCalendarStore.excludedSimulatorCount()
      ]);
      if (snapshot!==requestId) return;
      rides=saved.sort((a,b)=>b.startedAt-a.startedAt);
      plans=workouts;
      el('excluded-simulator').hidden=!excluded;
      el('excluded-simulator').textContent=excluded+(excluded===1 ? ' older simulator session is' : ' older simulator sessions are')+' hidden from training history.';
      if (dialog.open && !el('overview').hidden) renderMonth();
    }catch{announce('Calendar storage is unavailable in this browser.');}
  }

  function renderMonth() {
    const year=month.getFullYear(), index=month.getMonth();
    const first=new Date(year,index,1,12), u=units();
    const lookup=new Map();
    for (const item of [...rides,...plans]) {
      const entry=lookup.get(item.day) ?? {rides:0,plans:0};
      entry[item.kind==='plan' ? 'plans' : 'rides']++;
      lookup.set(item.day,entry);
    }
    const key=calendarDay(first).slice(0,7);
    const inMonth=rides.filter(ride=>ride.day.startsWith(key));
    el('month').textContent=fmtMonth.format(first);
    el('totals').replaceChildren(...cells([
      ['Completed',String(inMonth.length)],
      ['Distance',dist(inMonth.reduce((sum,ride)=>sum+ride.distance,0),u)],
      ['Ride time',time(inMonth.reduce((sum,ride)=>sum+ride.seconds,0))],
      ['Planned',String(plans.filter(plan=>plan.day.startsWith(key)).length)]
    ]));
    const days=[];
    for (let i=0;i<42;i++) {
      const date=new Date(year,index,1-first.getDay()+i,12);
      const key=calendarDay(date), info=lookup.get(key);
      const button=node('button');
      button.type='button';
      button.dataset.day=key;
      button.setAttribute('aria-label',fmtDay.format(date)+(info ? ' · '+info.rides+' rides · '+info.plans+' planned' : ''));
      button.setAttribute('aria-pressed',String(key===day));
      if (key===today()) button.setAttribute('aria-current','date');
      if (date.getMonth()!==index) button.setAttribute('data-adjacent','');
      button.append(node('span',date.getDate(),'calendar-day-number'));
      if (info) {
        const badges=node('div',undefined,'calendar-day-badges');
        if (info.rides) badges.append(node('span',info.rides+' ride'+(info.rides===1 ? '' : 's')));
        if (info.plans) badges.append(node('span',info.plans+' plan'+(info.plans===1 ? '' : 's'),'plan'));
        button.append(badges);
      }
      button.addEventListener('click',()=>{
        day=key;
        month=date;
        renderMonth();
        el('days').querySelector('[data-day="'+key+'"]')?.focus();
      });
      days.push(button);
    }
    el('days').replaceChildren(...days);
    renderAgenda();
  }

  function renderAgenda() {
    el('date').textContent=fmtDay.format(dateFor(day));
    const entries=[];
    for (const ride of rides.filter(item=>item.day===day)) {
      const button=node('button',undefined,'calendar-entry');
      button.type='button';
      button.append(node('strong',ride.title),node('small',time(ride.seconds)+' · '+dist(ride.distance)+' · '+ride.source));
      button.addEventListener('click',()=>void showRide(ride));
      entries.push(button);
    }
    for (const plan of plans.filter(item=>item.day===day)) {
      const button=node('button',undefined,'calendar-entry');
      button.type='button';
      button.dataset.plan='';
      button.append(node('strong',plan.title),node('small',plan.minutes+' min planned'+(plan.intensity ? ' · '+plan.intensity+'% FTP' : '')));
      button.addEventListener('click',()=>editPlan(plan));
      entries.push(button);
    }
    el('items').replaceChildren(...(entries.length ? entries : [node('p','No rides on this date.','calendar-empty')]));
  }

  function editPlan(plan=null) {
    show('plan');
    announce();
    planId=plan?.id ?? null;
    el('plan-title').textContent=plan ? 'Edit planned ride' : 'Plan a ride';
    el('plan-name').value=plan?.title ?? '';
    el('plan-date').value=plan?.day ?? day;
    el('plan-duration').value=plan?.minutes ?? 45;
    el('plan-power').value=plan?.intensity ?? '';
    el('plan-notes').value=plan?.notes ?? '';
    el('plan-remove').hidden=!plan;
    el('plan-start').hidden=!plan?.workoutId;
    el('plan-name').focus();
  }

  function drawSize(canvas) {
    const width=canvas.clientWidth, height=canvas.clientHeight, dpi=Math.min(devicePixelRatio,2);
    if (!width || !height) return null;
    if (canvas.width!==Math.round(width*dpi) || canvas.height!==Math.round(height*dpi)) {
      canvas.width=Math.round(width*dpi);
      canvas.height=Math.round(height*dpi);
    }
    const ctx=canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpi,0,0,dpi,0,0);
    ctx.clearRect(0,0,width,height);
    return {ctx,width,height};
  }

  function nearest(samples,at) {
    let low=0, high=samples.length-1;
    while (low<high) {
      const mid=(low+high)>>1;
      if (samples[mid].t<at) low=mid+1;
      else high=mid;
    }
    return low && at-samples[low-1].t<samples[low].t-at ? samples[low-1] : samples[low];
  }

  function drawAll() {
    if (!current?.samples.length || el('detail').hidden) return;
    const at=Number(el('scrub').value), picked=nearest(current.samples,at);
    const [from,to]=current.window, displayed=current.displayed;
    el('chart-time').textContent=time(picked.t)+' / '+time(current.ride.seconds);
    for (const item of charts) {
      const box=drawSize(item.canvas);
      item.reading.value=number(item.read(picked),item.unit,item.digits);
      if (!box) continue;
      const {ctx,width,height}=box, left=40,right=width-7,top=10,bottom=height-14;
      const x=t=>left+(right-left)*(t-from)/Math.max(1,to-from);
      const y=value=>bottom-(bottom-top)*(value-item.min)/(item.max-item.min);
      ctx.font='10px system-ui';
      ctx.textAlign='right';
      ctx.textBaseline='middle';
      for (const value of [item.min,(item.min+item.max)/2,item.max]) {
        const line=y(value);
        ctx.strokeStyle='#375044'; ctx.beginPath(); ctx.moveTo(left,line); ctx.lineTo(right,line); ctx.stroke();
        ctx.fillStyle='#b0c7b9'; ctx.fillText(String(Math.round(value)),left-5,line);
      }
      ctx.lineJoin='round'; ctx.strokeStyle=item.color; ctx.lineWidth=1.8;
      ctx.beginPath();
      let connected=false;
      let lastSample=null;
      for (const sample of displayed) {
        const value=item.read(sample);
        if (!Number.isFinite(value) || (lastSample?.segment ?? 0)!==(sample.segment ?? 0)) connected=false;
        lastSample=sample;
        if(!Number.isFinite(value))continue;
        if (connected) ctx.lineTo(x(sample.t),y(value)); else ctx.moveTo(x(sample.t),y(value));
        connected=true;
      }
      ctx.stroke();
      if(item.target){
        ctx.setLineDash([5,4]);ctx.strokeStyle='#8edfff';ctx.lineWidth=1.2;ctx.beginPath();
        let valid=false;
        for(const sample of displayed){
          if(!Number.isFinite(sample.target)){valid=false;continue;}
          if(valid)ctx.lineTo(x(sample.t),y(sample.target));else ctx.moveTo(x(sample.t),y(sample.target));
          valid=true;
        }
        ctx.stroke();ctx.setLineDash([]);
      }
      ctx.strokeStyle='#d7eadc88'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.moveTo(x(picked.t),top); ctx.lineTo(x(picked.t),bottom); ctx.stroke();
      const value=item.read(picked);
      if (Number.isFinite(value)) {
        ctx.fillStyle=item.color; ctx.beginPath(); ctx.arc(x(picked.t),y(value),3.4,0,Math.PI*2); ctx.fill();
      }
    }
    drawMap(picked);
  }

  function drawMap(picked) {
    if (!current.map) return;
    const box=drawSize(el('map'));
    if (!box) return;
    const {ctx,width,height}=box, {points,minX,minY,maxX,maxY,factor}=current.map;
    const scale=Math.min((width-32)/Math.max(.00001,maxX-minX),(height-26)/Math.max(.00001,maxY-minY));
    const x=lon=>width/2+(lon*factor-(minX+maxX)/2)*scale;
    const y=lat=>height/2-(lat-(minY+maxY)/2)*scale;
    ctx.strokeStyle='#bce86c'; ctx.lineWidth=2.4; ctx.lineJoin='round';
    ctx.beginPath();
    points.forEach((point,index)=>{
      const prior=points[index-1];
      if (!prior || Math.abs(prior.lat-point.lat)+Math.abs(prior.lon-point.lon)>.007) ctx.moveTo(x(point.lon),y(point.lat));
      else ctx.lineTo(x(point.lon),y(point.lat));
    });
    ctx.stroke();
    for (const [point,color,size] of [[points[0],'#fff',3],[points.at(-1),'#f9b574',3],[picked,'#92ddff',5]]) {
      if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
      ctx.fillStyle=color; ctx.beginPath(); ctx.arc(x(point.lon),y(point.lat),size,0,Math.PI*2); ctx.fill();
    }
  }

  const resize=new ResizeObserver(drawAll);

  function gradeSamples(samples){
    if(samples.some(sample=>Number.isFinite(sample.grade)))return samples;
    return samples.map((sample,i)=>{
      const before=samples[Math.max(0,i-4)],after=samples[Math.min(samples.length-1,i+4)];
      const distance=after.distance-before.distance;
      if(![before.distance,after.distance,before.elevation,after.elevation].every(Number.isFinite) ||
        before.segment!==after.segment || after.t-before.t>20 || distance<18)return sample;
      return {...sample,grade:(after.elevation-before.elevation)/distance};
    });
  }

  function updateWindow(from,to,probe=from){
    if(!current?.samples.length)return;
    current.window=[from,to];
    const filtered=current.samples.filter(sample=>sample.t>=from && sample.t<=to);
    const step=Math.max(1,Math.ceil(filtered.length/2000));
    current.displayed=step===1 ? filtered : filtered.filter((_,index)=>index%step===0 || index===filtered.length-1);
    for(const item of charts){
      let min=Infinity,max=-Infinity;
      for(const sample of filtered){
        for(const value of item.target ? [item.read(sample),sample.target] : [item.read(sample)])if(Number.isFinite(value)){
          min=Math.min(min,value);max=Math.max(max,value);
        }
      }
      const margin=Math.max(10**-item.digits,(max-min)*.12);
      item.min=Number.isFinite(min) ? min-margin : 0;
      item.max=Number.isFinite(max) ? max+margin : 1;
    }
    el('scrub').min=from;el('scrub').max=to;el('scrub').value=Math.max(from,Math.min(to,probe));
    el('window-start').value=from;el('window-end').value=to;
    const {average,peaks}=trainingMetrics.section(current.samples,from,to),u=units();
    el('window-stats').textContent=time(from)+'–'+time(to)+' · '+[
      Number.isFinite(average.power) ? 'Avg '+number(average.power,'W')+' / peak '+number(peaks.power,'W') : '',
      Number.isFinite(average.target) ? 'Target '+number(average.target,'W') : '',
      Number.isFinite(average.heart) ? number(average.heart,'bpm') : '',
      Number.isFinite(average.cadence) ? number(average.cadence,'rpm') : '',
      Number.isFinite(average.speed) ? number(average.speed*u.speedFactor,u.speed,1) : '',
      Number.isFinite(average.elevation) ? number(average.elevation*u.heightFactor,u.height) : ''
    ].filter(Boolean).join(' · ');
    drawAll();
  }

  function prepareCharts(ride,samples,u,at) {
    const spec=[
      ['Power','W','#c9ee83',s=>s.power,0],
      ['Heart rate','bpm','#ffa190',s=>s.heart,0],
      ['Cadence','rpm','#f8c985',s=>s.cadence,0],
      ['Speed',u.speed,'#85d9f8',s=>Number.isFinite(s.speed) ? s.speed*u.speedFactor : null,1],
      ['Elevation',u.height,'#c0adff',s=>Number.isFinite(s.elevation) ? s.elevation*u.heightFactor : null,0],
      ['Distance',u.distance,'#a6e4dc',s=>Number.isFinite(s.distance) ? s.distance/u.dist : null,2],
      ['Gradient','%','#eebfee',s=>Number.isFinite(s.grade) ? 100*s.grade : null,1],
      ['Climbed',u.height,'#b0da83',s=>Number.isFinite(s.ascent) ? s.ascent*u.heightFactor : null,0],
      ['Descended',u.height,'#87bdd5',s=>Number.isFinite(s.descent) ? s.descent*u.heightFactor : null,0],
      ['Power / kg','W/kg','#e7cb78',s=>ride.weightKg>0 && Number.isFinite(s.power) ? s.power/ride.weightKg : null,2],
      ['Virtual gear','gear','#dac6a2',s=>s.gear,0],
      ['Temperature','°C','#f0a58a',s=>s.temperature,0]
    ];
    charts=[];
    el('charts').replaceChildren();
    for (const [label,unit,color,read,digits] of spec) {
      const values=samples.map(read).filter(Number.isFinite);
      if (!values.length) continue;
      const min=values.reduce((a,b)=>Math.min(a,b),Infinity), max=values.reduce((a,b)=>Math.max(a,b),-Infinity);
      const scale=Math.max(10**-digits,(max-min)*.12);
      const chart=node('figure',undefined,'calendar-chart'), caption=node('figcaption',label), reading=node('output');
      const canvas=node('canvas');
      canvas.setAttribute('aria-label',label+' over time. Recorded range '+number(min,unit,digits)+' to '+number(max,unit,digits));
      canvas.addEventListener('click',event=>{
        const rect=canvas.getBoundingClientRect();
        const fraction=Math.max(0,Math.min(1,(event.clientX-rect.left-40)/Math.max(1,rect.width-47)));
        el('scrub').value=Math.round(current.window[0]+(current.window[1]-current.window[0])*fraction);
        drawAll();
      });
      const target=label==='Power' && samples.some(sample=>Number.isFinite(sample.target));
      if(target)caption.append(node('small',' · Dashed line shows target'));
      caption.append(reading);
      chart.append(caption,canvas);
      el('charts').append(chart);
      charts.push({canvas,reading,color,unit,read,digits,min:min-scale,max:max+scale,target});
      resize.observe(canvas);
    }
    const points=samples.filter(s=>Number.isFinite(s.lat) && Number.isFinite(s.lon));
    if (points.length>1) {
      const factor=Math.cos(points[0].lat*Math.PI/180), xs=points.map(p=>p.lon*factor), ys=points.map(p=>p.lat);
      const low=values=>values.reduce((a,b)=>Math.min(a,b),Infinity),high=values=>values.reduce((a,b)=>Math.max(a,b),-Infinity);
      current.map={points:points.filter((_,index)=>index%Math.max(1,Math.ceil(points.length/5000))===0 || index===points.length-1),
        factor,minX:low(xs),maxX:high(xs),minY:low(ys),maxY:high(ys)};
      resize.observe(el('map'));
    }
    el('track').hidden=!current.map;
    el('analysis').hidden=!charts.length;
    el('window-start').max=el('window-end').max=Math.ceil(ride.seconds);
    updateWindow(0,Math.ceil(ride.seconds),at ?? Math.ceil(ride.seconds));
  }

  function drawZones(panel,list,labels,seconds) {
    const total=seconds.reduce((sum,value)=>sum+value,0);
    el(panel).hidden=!total;
    el(list).replaceChildren(...(total ? labels.map((label,index)=>{
      const item=node('div',undefined,'calendar-zone'), bar=node('progress');
      bar.max=total;
      bar.value=seconds[index];
      bar.setAttribute('aria-label',label);
      item.append(node('span','Z'+(index+1)+' '+label),bar,node('span',time(seconds[index])+' · '+Math.round(seconds[index]/total*100)+'%'));
      return item;
    }) : []));
  }

  async function showRide(ride,options={}) {
    // The full analysis opens on top; this window stays underneath for notes, feedback and the file.
    if(!options.classic && !options.feedback && typeof rideAnalysis!=='undefined' && isTrainingRide(ride))void rideAnalysis.open(ride.id,'ride');
    show('detail');
    const signal=++requestId, u=units(), m=ride.metrics ?? {},scale=(value,factor)=>Number.isFinite(value) ? value*factor : null;
    announce();
    el('activity-title').textContent=ride.title;
    el('activity-date').textContent=fmtDate.format(new Date(ride.startedAt));
    el('activity-meta').textContent=[ride.mode,ride.source,ride.interrupted ? 'Recovered after interruption' : '',ride.device || (ride.garmin ? 'Garmin' : ''),ride.laps ? ride.laps+' laps' : '',
      ride.ftp ? 'FTP '+ride.ftp+' W' : ''].filter(Boolean).join(' · ');
    bucketTraining.resultView(el('buckets'),ride.buckets);
    const groupRows=speedGroupSummaryRows(ride.groupRide,time,u);
    el('group-ride').hidden=!groupRows.length;
    el('group-stats').replaceChildren(...groupRows.map(([label,value])=>{
      const cell=node('div');cell.append(node('dt',label),node('dd',value));return cell;
    }));
    function readings(analytics,samples=[]){
      const folded=trainingMetrics.section(samples,0,ride.seconds);
      const heights=samples.map(row=>row.elevation).filter(Number.isFinite);
      const total=(ride.elapsed ?? ride.seconds)-ride.seconds;
      el('metrics').replaceChildren(...cells([
      ['Distance',dist(ride.distance,u)],['Ride time',time(ride.seconds)],
      ['Avg speed',number(scale(m.avgSpeed ?? (ride.seconds && Number.isFinite(ride.distance) ? ride.distance/ride.seconds : null),u.speedFactor),u.speed,1)],
      ['Climb',number(scale(ride.ascent,u.heightFactor),u.height)],
      ['Avg power',number(m.avgPower ?? folded.average.power,'W')],['Peak power',number(m.maxPower ?? folded.peaks.power,'W')],
      ['Avg power / kg',number(m.avgRatio ?? (ride.weightKg>0 && Number.isFinite(m.avgPower ?? folded.average.power) ? (m.avgPower ?? folded.average.power)/ride.weightKg : null),'W/kg',2)],
      ['Work',number(m.work ?? analytics?.work,'kJ')],
      ['Avg cadence',number(m.avgCadence ?? folded.average.cadence,'rpm')],['Max cadence',number(m.maxCadence ?? folded.peaks.cadence,'rpm')],
      ['Avg HR',number(m.avgHeart ?? folded.average.heart,'bpm')],['Max HR',number(m.maxHeart ?? folded.peaks.heart,'bpm')],
      ['Normalized power',number(analytics?.normalizedPower,'W')],
      ['Intensity factor',number(analytics?.intensityFactor,'',2)],
      ['Power TSS · estimate',number(analytics?.trainingLoad,'')],
      ['Variability index',number(analytics?.variability,'',2)],
      ['Moving time',Number.isFinite(ride.moving ?? analytics?.moving) ? time(ride.moving ?? analytics?.moving) : '—'],
      ['Calories',number(m.calories,'kcal')],
      ...(Number.isFinite(ride.compliance) ? [['Interval compliance',number(ride.compliance*100,'%')]] : []),
      ['Top speed',number(scale(m.maxSpeed ?? folded.peaks.speed,u.speedFactor),u.speed,1)],['Descent',number(scale(ride.descent,u.heightFactor),u.height)],
      ['Elapsed time',Number.isFinite(ride.elapsed) ? time(ride.elapsed) : '—'],
      ['Paused time',Number.isFinite(total) ? time(Math.max(0,total)) : '—'],
      ...(heights.length ? [['Lowest elevation',number(heights.reduce((a,b)=>Math.min(a,b),Infinity)*u.heightFactor,u.height)],
        ['Highest elevation',number(heights.reduce((a,b)=>Math.max(a,b),-Infinity)*u.heightFactor,u.height)]] : []),
      ...(Number.isFinite(ride.score) ? [['Score',String(ride.score)]] : [])
      ]));
    }
    readings(ride.performance ?? ride.analytics);
    for (const id of ['watch','fit','strava','track','analysis','records']) el(id).hidden=true;
    el('coverage').hidden=el('recovery').hidden=true;
    el('recovery-status').textContent='';
    el('activity-ftp').hidden=true;
    el('activity-ftp').open=false;
    const feedbackForm=el('feedback');
    feedbackForm.reset();
    feedbackForm.dataset.ride=ride.id;
    el('feedback-status').textContent='';
    void coachingData.feedback().then(items=>{
      if (signal!==requestId || !dialog.open) return;
      const saved=items[ride.id];
      if (!saved || feedbackForm.matches(':focus-within')) return;
      for (const name of ['rpe','legs','cardio','energy','difficulty','pain','notes']) feedbackForm.elements[name].value=saved[name] ?? '';
      feedbackForm.elements.cramping.value=saved.cramping==null ? '' : saved.cramping ? 'yes' : 'no';
      if(Number.isFinite(saved.sessionRpeLoad))el('feedback-status').textContent='Session-RPE load '+Math.round(saved.sessionRpeLoad)+' AU';
    }).catch(()=>{});
    el('back').focus();
    try {
      const [stored,history,settings]=await Promise.all([rideCalendarStore.detail(ride.id),coachingData.ftpHistory(),trainingMetrics.settings()]);
      const detail=await recoverDetail(ride,stored);
      if (signal!==requestId || !dialog.open) return;
      current={ride,samples:gradeSamples(detail?.samples ?? []),fit:detail?.fit ?? null,map:null};
      el('watch').hidden=!(current.samples.length>20 || detail?.film);
      current.detail=detail;
      el('fit').hidden=!current.fit;
      el('strava').hidden=ride.source==='Simulator' || ride.source==='Intervals.icu' || !/\.(fit|tcx|gpx)$/i.test(current.fit?.name ?? '');
      if(current.fit)el('fit').textContent='Download '+(current.fit.name?.match(/\.(fit|tcx|gpx)$/i)?.[1]?.toUpperCase() ?? 'original');
      const ftp=Object.hasOwn(ride,'performance') ? ride.performance?.ftp ?? ride.ftp : trainingMetrics.selectedFtp(ride,history);
      const hasSamples=hasRideSamples(current.samples);
      const analytics=detail===stored && ride.performance && Object.keys(ride.performance.records ?? {}).some(key=>ride.performance.records[key]) ?
        ride.performance : hasSamples ? trainingMetrics.calculate(current.samples,ride.seconds,ftp,m.avgPower) : ride.performance;
      el('activity-ftp').hidden=!trainingMetrics.isMeasured(ride) || !current.samples.some(sample=>Number.isFinite(sample.power));
      el('activity-ftp-value').value=analytics?.ftp ?? ftp ?? '';
      const deviceNames=[...new Set((detail?.devices ?? []).map(device=>device.productName || device.manufacturer).filter(Boolean))];
      if(deviceNames.length)el('activity-meta').textContent+=' · '+deviceNames.slice(0,4).join(', ');
      readings(analytics,current.samples);
      prepareCharts(ride,current.samples,u,options.at);
      const coverage=[['power','Power'],['heart','Heart rate'],['cadence','Cadence'],['speed','Speed'],['elevation','Elevation'],['lat','GPS']]
        .flatMap(([key,label])=>{
          const count=current.samples.filter(row=>Number.isFinite(row[key])).length;
          return count ? [label+' '+Math.round(count/current.samples.length*100)+'%'] : [];
        });
      el('coverage').hidden=!coverage.length;
      el('coverage').textContent=coverage.length ? current.samples.length.toLocaleString()+' recorded samples · '+coverage.join(' · ') : '';
      el('recovery').hidden=hasSamples;
      const efforts=Object.entries(analytics?.records ?? {}).filter(([,value])=>Number.isFinite(value?.watts));
      el('efforts').hidden=!efforts.length;
      el('effort-list').replaceChildren(...efforts.map(([length,value])=>{
        const button=node('button',time(Number(length))+' · '+number(value.watts,'W'));
        button.type='button';button.addEventListener('click',()=>updateWindow(value.start,value.start+Number(length)));
        return button;
      }));
      drawZones('zones','zone-list',trainingMetrics.powerZones,analytics?.zones ?? []);
      drawZones('heart-zones','heart-zone-list',settings.hr.concat(Infinity).map((value,i)=>i===4 ? '>'+settings.hr[3]+' bpm' :
        i===0 ? '≤'+value+' bpm' : (settings.hr[i-1]+1)+'–'+value+' bpm'),
        trainingMetrics.heartZones(current.samples,ride.seconds,settings.hr));
      const splits=node('ol',undefined,'calendar-split-list');
      for(const [group,rows] of [['Lap',detail?.laps ?? []],['Interval',detail?.intervals ?? []]])rows.forEach((part,index)=>{
        const fold=Number.isFinite(part.from) && Number.isFinite(part.seconds) ?
          trainingMetrics.section(current.samples,part.from,part.from+part.seconds).average : {};
        const values=[group+' '+(index+1)+(part.name ? ' · '+part.name : ''),part.seconds==null ? '—' : time(part.seconds)];
        const metrics=[['Distance',Number.isFinite(part.distance) ? dist(part.distance,u) : null],
          ['Power',number(part.power ?? fold.power,'W')],['Target',number(fold.target,'W')],
          ['Heart rate',number(part.heart ?? fold.heart,'bpm')],['Cadence',number(part.cadence ?? fold.cadence,'rpm')],
          ['Speed',number(scale(part.speed ?? fold.speed,u.speedFactor),u.speed,1)]];
        const line=node('li'),description=node('dl',undefined,'split-metrics');
        line.append(node('strong',values.join(' · ')));
        for(const [label,value] of metrics)if(value && value!=='—'){
          const item=node('div');item.append(node('dt',label),node('dd',value));description.append(item);
        }
        if(description.childNodes.length)line.append(description);
        if(Number.isFinite(part.from) && part.seconds>0){
          const button=node('button','Zoom');
          button.type='button';button.addEventListener('click',()=>updateWindow(Math.floor(part.from),Math.ceil(part.from+part.seconds)));line.append(' ',button);
        }
        splits.append(line);
      });
      el('split-list').replaceChildren(splits);
      el('splits').hidden=!splits.children.length;
      const prs=trainingMetrics.isMeasured(ride) && analytics?.records?.[1] ?
        trainingMetrics.prs({...ride,performance:analytics},await trainingMetrics.activities()) : [];
      if(signal!==requestId || !dialog.open)return;
      el('records').textContent=prs.length ? 'Personal records at the time of this ride · '+prs.map(trainingMetrics.unit).join(', ') : '';
      el('records').hidden=!prs.length;
      if(options.feedback)feedbackForm.elements.rpe.focus();
      if (!hasSamples) announce('No recorded samples are attached to this ride yet.');
    } catch {
      if (signal===requestId) announce('Could not load this ride’s detailed data.');
    }
  }

  el('activity-ftp-form').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!current)return;
    const {ride,samples}=current,ftp=el('activity-ftp-value').valueAsNumber;
    if(!Number.isInteger(ftp) || ftp<50 || ftp>550)return;
    try{
      await rideCalendarStore.setActivityFtp(ride,ftp,trainingMetrics.calculate(samples,ride.seconds,ftp,ride.metrics.avgPower));
      if(dialog.open && current?.ride.id===ride.id){
        await showRide(await rideCalendarStore.get('rides',ride.id));
        announce('Updated FTP and stress for this activity.');
      }
    }catch{announce('Could not update the FTP for this activity.');}
  });

  el('feedback').addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget,id=form.dataset.ride;
    const fields=Object.fromEntries(new FormData(form));
    const analyze=event.submitter?.id==='calendar-coach-analyze';
    for(const button of form.querySelectorAll('button'))button.disabled=true;
    try {
      if(!analyze || Object.values(fields).some(Boolean)){
        const feedback=await coachingData.saveFeedback(id,{...fields,cramping:fields.cramping ? fields.cramping==='yes' : null});
        el('feedback-status').textContent='Feedback saved.'+(Number.isFinite(feedback.sessionRpeLoad) ?
          ' Session-RPE load '+Math.round(feedback.sessionRpeLoad)+' AU.' : '');
      }
      if(analyze && dialog.open && form.dataset.ride===id){dialog.close();void window.ridgeCoach.openRide(id);}
    } catch(error){el('feedback-status').textContent=error.message;}
    finally {for(const button of form.querySelectorAll('button'))button.disabled=false;}
  });

  el('open').addEventListener('click',()=>{
    day=today(); month=dateFor(day);
    show('overview');
    announce(unsavedRide ? 'One or more rides could not be added to this calendar.' : '');
    dialog.showModal();
    renderMonth();
    void refresh().then(()=>{
      const latest=rides.find(item=>item.day.startsWith(calendarDay(month).slice(0,7)));
      if (latest && !rides.some(item=>item.day===day) && !plans.some(item=>item.day===day) && !el('overview').hidden) {
        day=latest.day;
        renderMonth();
      }
    });
  });
  dialog.addEventListener('close',()=>show('overview'));
  el('today').addEventListener('click',()=>{ day=today();month=dateFor(day);renderMonth(); });
  for (const [id,step] of [['previous',-1],['next',1]]) el(id).addEventListener('click',()=>{
    month=new Date(month.getFullYear(),month.getMonth()+step,1,12);
    day=calendarDay(month);
    renderMonth();
  });
  function back() { announce();show('overview');renderMonth();el('add').focus(); }
  el('back').addEventListener('click',back);
  el('watch').addEventListener('click',async()=>{
    if(!current?.detail || !window.ridgeWatch)return;
    const {ride,detail}=current,button=el('watch'),label=button.textContent;
    button.disabled=true;button.textContent='Getting the film ready…';
    try{announce(await window.ridgeWatch(ride,detail,[dialog],()=>void window.rideCalendar.openActivity(ride.id,{classic:true})) || '');}
    finally{button.disabled=false;button.textContent=label;}
  });
  el('plan-back').addEventListener('click',back);
  el('add').addEventListener('click',()=>editPlan());
  el('scrub').addEventListener('input',drawAll);
  el('window-start').addEventListener('input',()=>{
    if(current)updateWindow(Math.min(Number(el('window-start').value),current.window[1]-1),current.window[1],Number(el('scrub').value));
  });
  el('window-end').addEventListener('input',()=>{
    if(current)updateWindow(current.window[0],Math.max(Number(el('window-end').value),current.window[0]+1),Number(el('scrub').value));
  });
  el('window-reset').addEventListener('click',()=>{if(current)updateWindow(0,Math.ceil(current.ride.seconds),Number(el('scrub').value));});
  el('recovery-file').addEventListener('change',async event=>{
    const input=event.currentTarget,file=input.files[0],ride=current?.ride,signal=requestId;
    input.value='';
    if(!file || !ride)return;
    input.disabled=true;
    el('recovery-status').textContent='Reading the activity file…';
    try{
      const record=await fileActivity(ride,file);
      if(!await rideCalendarStore.repairRide(ride.id,record))throw new Error('This ride already has recorded samples.');
      if(signal===requestId && dialog.open)await showRide(await rideCalendarStore.get('rides',ride.id));
    }catch(error){
      if(signal===requestId)el('recovery-status').textContent=error.message;
    }finally{input.disabled=false;}
  });
  el('fit').addEventListener('click',()=>{
    if (!current?.fit) return;
    saveFitDownload(current.fit.name,fileBytes(current.fit));
  });
  el('strava').addEventListener('click',()=>{
    el('fit').click();
    announce('Choose the downloaded file on Strava to finish the upload.');
  });
  el('plan').addEventListener('submit',async event=>{
    event.preventDefault();
    const title=el('plan-name').value.trim();
    if (!title) { el('plan-name').value='';el('plan-name').reportValidity();return; }
    const prior=plans.find(plan=>plan.id===planId);
    const workout={...prior,id:planId ?? (crypto.randomUUID?.() ?? 'plan-'+Date.now()+'-'+Math.random()),kind:'plan',
      workoutId:prior?.workoutId ?? null,
      day:el('plan-date').value,title,minutes:el('plan-duration').valueAsNumber,
      intensity:el('plan-power').valueAsNumber || null,notes:el('plan-notes').value.trim(),updatedAt:Date.now()};
    try {
      await rideCalendarStore.savePlan(workout);
      day=workout.day;
      month=dateFor(day);
      back();
      await refresh();
    } catch { announce('The planned ride could not be saved.'); }
  });
  el('plan-remove').addEventListener('click',async()=>{
    if (!planId) return;
    try { await rideCalendarStore.removePlan(planId);back();await refresh(); }
    catch { announce('The planned ride could not be removed.'); }
  });
  el('plan-start').addEventListener('click',async()=>{
    try{
      const workoutId=plans.find(plan=>plan.id===planId)?.workoutId;
      const plan=workoutId ? await rideCalendarStore.get('workouts',workoutId) : null;
      if (!plan) throw new Error('The linked workout could not be loaded.');
      if (window.workoutLibrary.start(plan)) dialog.close();
    }catch(error){announce(error.message);}
  });

  window.addEventListener('ridge-import-complete',()=>{if(dialog.open)void refresh();});
  window.addEventListener('ridge-buckets-linked',()=>{if(dialog.open)void refresh();});
  return {
    setUnits(read){unitSystem=read;},
    setLegacyFit(read){getLegacyFit=read;},
    recoverBackup,
    markUnsaved(){unsavedRide=true;},
    async openActivity(id,options={}){
      const ride=await rideCalendarStore.get('rides',id);
      if(!isTrainingRide(ride))return;
      day=ride.day;month=dateFor(day);
      if(!dialog.open)dialog.showModal();
      await refresh();
      await showRide(ride,options);
    },
    offerFeedback(id){
      for(const key of ['saved-ride-feedback','finish-feedback']){
        const button=document.getElementById(key);
        button.dataset.ride=id;
        button.hidden=false;
      }
    },
    async save(summary,samples,fit,details){
      await rideCalendarStore.saveRide(summary,samples.slice(),fit,details);
      if (dialog.open && !el('overview').hidden) await refresh();
    }
  };
})();

