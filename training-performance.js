'use strict';

window.ridePerformance=(()=>{
  const el=id=>document.getElementById('performance-'+id),dialog=el('dialog');
  const metric=trainingMetrics,finite=Number.isFinite;
  const colors=['#d4fa88','#f5a96d','#70d7ef','#bdadfe'];
  let rides=[],history=[],feedback={},prefs=metric.defaults,rider={},unitSystem=()=> 'metric',generation=0;
  const today=()=>metric.day(Date.now());
  const fmt=(value,digits=0)=>finite(value) ? value.toLocaleString(undefined,{maximumFractionDigits:digits,minimumFractionDigits:digits}) : '—';
  const element=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  function status(value=''){el('status').textContent=value;el('status').hidden=!value;}
  function stats(root,rows){
    root.replaceChildren(...rows.map(([name,value])=>{
      const card=element('div');
      card.append(element('dt',name),element('dd',value));
      return card;
    }));
  }
  function openActivity(id,t){
    dialog.close();
    void window.rideCalendar.openActivity(id,{at:t});
  }
  function link(label,id,t){
    const button=element('button',label);
    button.type='button';
    button.addEventListener('click',()=>openActivity(id,t));
    return button;
  }
  function table(root,head,rows){
    const sheet=element('table'),header=sheet.createTHead().insertRow(),body=sheet.createTBody();
    for(const text of head){const th=element('th',text);th.scope='col';header.append(th);}
    for(const row of rows){
      const tr=body.insertRow();
      for(const value of row){
        const td=tr.insertCell();
        if(value instanceof Node)td.append(value);
        else td.textContent=value;
      }
    }
    root.replaceChildren(sheet);
  }
  function chart(root,title,labels,series,digits=0,positions=null){
    const values=series.flatMap(item=>item.values).filter(finite);
    if(!values.length){root.replaceChildren(element('p','No '+title.toLowerCase()+' data for this period.','performance-note'));return;}
    const canvas=element('canvas'), probe=element('input'), readout=element('output'),legend=element('div',undefined,'performance-legend');
    canvas.setAttribute('aria-label',title);
    probe.type='range';probe.min=0;probe.max=labels.length-1;probe.value=labels.length-1;
    probe.setAttribute('aria-label','Explore '+title.toLowerCase());
    series.forEach((item,index)=>{
      const mark=element('span',item.name);mark.style.setProperty('--series',colors[index]);legend.append(mark);
    });
    root.replaceChildren(legend,canvas,probe,readout);
    function draw(){
      const at=Number(probe.value);
      readout.textContent=[labels[at],...series.map(item=>item.name+' '+fmt(item.values[at],digits))].join(' · ');
      const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
      if(!w || !h)return;
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.scale(dpr,dpr);
      let low=values.reduce((min,value)=>Math.min(min,value),Infinity);
      let high=values.reduce((max,value)=>Math.max(max,value),-Infinity);
      if(low===high){low-=1;high+=1;}
      const x=i=>45+(w-60)*(positions ? positions[i] : labels.length===1 ? .5 : i/(labels.length-1));
      const y=n=>h-25-(n-low)/(high-low)*(h-37);
      ctx.font='11px system-ui';ctx.textBaseline='middle';
      for(const value of [low,(low+high)/2,high]){
        ctx.strokeStyle='#3b5242';ctx.beginPath();ctx.moveTo(45,y(value));ctx.lineTo(w-10,y(value));ctx.stroke();
        ctx.fillStyle='#b6c6b6';ctx.fillText(fmt(value,digits),3,y(value));
      }
      series.forEach((item,index)=>{
        ctx.strokeStyle=ctx.fillStyle=colors[index];ctx.lineWidth=2;ctx.beginPath();
        let connected=false;
        item.values.forEach((value,i)=>{
          if(!finite(value)){connected=false;return;}
          if(connected)ctx.lineTo(x(i),y(value));
          else ctx.moveTo(x(i),y(value));
          connected=true;
        });
        ctx.stroke();
        item.values.forEach((value,i)=>{
          if(finite(value) && !finite(item.values[i-1]) && !finite(item.values[i+1])){
            ctx.beginPath();ctx.arc(x(i),y(value),3,0,Math.PI*2);ctx.fill();
          }
        });
        const value=item.values[at];
        if(finite(value)){ctx.beginPath();ctx.arc(x(at),y(value),4,0,Math.PI*2);ctx.fill();}
      });
      ctx.strokeStyle='#ffffff4a';ctx.beginPath();ctx.moveTo(x(at),7);ctx.lineTo(x(at),h-20);ctx.stroke();
      ctx.fillStyle='#b6c6b6';ctx.fillText(labels[0],45,h-8);
      if(labels.length>1){ctx.textAlign='right';ctx.fillText(labels.at(-1),w-10,h-8);}
    }
    probe.addEventListener('input',draw);
    canvas.addEventListener('pointerdown',event=>{
      const rect=canvas.getBoundingClientRect();
      const fraction=Math.max(0,Math.min(1,(event.clientX-rect.left-45)/Math.max(1,rect.width-60)));
      probe.value=positions ? positions.reduce((best,value,i)=>Math.abs(value-fraction)<Math.abs(positions[best]-fraction) ? i : best,0) :
        Math.round(fraction*(labels.length-1));
      draw();
    });
    draw();
    redraw.push(draw);
  }
  let redraw=[];
  const observer=new ResizeObserver(()=>{if(dialog.open)redraw.forEach(draw=>draw());});
  observer.observe(dialog);
  el('effort-chart').parentElement.addEventListener('toggle',()=>{if(dialog.open)redraw.forEach(draw=>draw());});
  function goals(week){
    const rows=[['Ride hours',week.seconds/3600,prefs.hours,' h'],['Rides',week.count,prefs.rides,''],['FTP',rider.ftp,prefs.ftpGoal,' W']];
    el('goals').replaceChildren(...rows.map(([label,value,target,suffix])=>{
      const wrap=element('label',label+' · '+fmt(value,label==='Ride hours' ? 1 : 0)+' / '+target+suffix);
      const bar=element('progress');bar.max=target;bar.value=Math.min(value ?? 0,target);wrap.append(bar);
      return wrap;
    }));
  }
  const addZones=(target,source)=>source.forEach((value,index)=>{target[index]+=value;});
  function zoneChart(root,labels,sets){
    const select=element('select'),wrap=element('label','Chart period '),bars=element('div',undefined,'performance-zone-bars');
    ['Selected range','Previous range','This week','This month'].forEach((label,index)=>select.add(new Option(label,String(index))));
    wrap.append(select);
    root.prepend(wrap,bars);
    function draw(){
      const group=sets[Number(select.value)],total=group.reduce((sum,value)=>sum+value,0);
      bars.replaceChildren(...(total ? group.map((value,index)=>{
        const row=element('label',labels[index]+' · '+fmt(value*100/total,1)+'%');
        const bar=element('progress');
        bar.value=value;bar.max=total;row.append(bar);return row;
      }) : [element('p','No recorded zone data for this period.','performance-note')]));
    }
    select.addEventListener('change',draw);draw();
  }
  async function drawZones(scope,previous,week,month,signal){
    const groups=[scope,previous,week,month];
    const duration=value=>value>0 ? (value>=3600 ? fmt(value/3600,1)+' h' : fmt(value/60,1)+' min') : '—';
    const row=(label,index,sets)=>{
      return [label,...sets.map(set=>{
        const sum=set.reduce((a,b)=>a+b,0);
        return sum ? duration(set[index])+' · '+fmt(set[index]*100/sum,1)+'%' : '—';
      })];
    };
    const heading=['Zone','Selected','Previous','This week','This month'];
    const power=element('div',undefined,'performance-table'),heart=element('div',undefined,'performance-table');
    el('zones').replaceChildren(element('h4','Power'),power,element('h4','Heart rate'),heart);
    const powerSets=groups.map(group=>metric.totals(group).zones);
    table(power,heading,metric.powerZones.map((label,i)=>row(label,i,powerSets)));
    zoneChart(power,metric.powerZones,powerSets);
    heart.textContent='Loading recorded heart rate…';
    const setById=new Map();
    groups.forEach((group,i)=>group.forEach(ride=>{
      if(!(ride.metrics?.avgHeart>0 || ride.metrics?.maxHeart>0))return;
      const entry=setById.get(ride.id) ?? {ride,indexes:[]};entry.indexes.push(i);setById.set(ride.id,entry);
    }));
    const sets=groups.map(()=>new Array(5).fill(0));
    for(const {ride,indexes} of setById.values()){
      if(signal!==generation || !dialog.open)return;
      const detail=await rideCalendarStore.detail(ride.id);
      const zones=metric.heartZones(detail?.samples ?? [],ride.seconds,prefs.hr);
      for(const index of indexes)addZones(sets[index],zones);
    }
    const withBounds=prefs.hr.concat(Infinity);
    const hrLabels=withBounds.map((high,i)=>'Z'+(i+1)+' · '+(i===0 ? '≤'+high : i===4 ? '>'+prefs.hr[i-1] : (prefs.hr[i-1]+1)+'–'+high)+' bpm');
    table(heart,heading,hrLabels.map((label,i)=>row(label,i,sets)));
    zoneChart(heart,hrLabels,sets);
  }
  function render(){
    redraw=[];
    const signal=++generation,end=today(),range=el('range').value,imperial=unitSystem()==='imperial';
    const allowed=el('simulator').checked ? rides : rides.filter(metric.isMeasured);
    const measured=rides.filter(metric.isMeasured);
    const [from,priorFrom]=metric.boundaries(range,end,allowed.at(-1)?.day);
    const filtered=allowed.filter(ride=>metric.included(ride,from,end));
    const previous=priorFrom ? allowed.filter(ride=>metric.included(ride,priorFrom,metric.shifted(from,-1))) : [];
    const week=allowed.filter(ride=>metric.included(ride,metric.weekStart(end),end));
    const month=allowed.filter(ride=>metric.included(ride,end.slice(0,7)+'-01',end));
    const total=metric.totals(filtered),weekTotal=metric.totals(week),monthTotal=metric.totals(month);
    const powerUnit=el('power-unit').value==='relative', recent=metric.bests(measured.filter(ride=>metric.included(ride,metric.shifted(end,-89),end)));
    const estimate=recent[1200]?.watts*.95,peak=Math.max(243,...history.map(entry=>entry.watts));
    const hours=seconds=>seconds>0 && seconds<3600 ? fmt(seconds/60,0)+' min' : fmt(seconds/3600,1)+' h';
    const optional=(value,suffix)=>finite(value) ? fmt(value)+' '+suffix : '—';
    stats(el('summary'),[
      ['Current FTP',optional(rider.ftp,'W')],['Current FTP / kg',rider.weightKg>0 && rider.ftp>0 ? fmt(rider.ftp/rider.weightKg,2)+' W/kg' : '—'],
      ['Peak FTP',fmt(peak)+' W'],['Estimated FTP · 90 days',optional(estimate,'W')],
      ['Selected · ride time',hours(total.seconds)],['Selected · training days',fmt(total.days)],
      ['Selected · distance',total.coverage.distance ? fmt(total.distance/(imperial ? 1609.344 : 1000),1)+(imperial ? ' mi' : ' km') : '—'],
      ['Selected · elevation gain',total.coverage.ascent ? fmt(total.ascent*(imperial ? 1/.3048 : 1))+(imperial ? ' ft' : ' m') : '—'],
      ['Selected · work',optional(total.kj,'kJ')],['Selected · calories',optional(total.calories,'kcal')]
    ]);
    const coverageNames={distance:'Distance',ascent:'Climb',work:'Work',calories:'Calories'};
    const known=Object.entries(total.coverage).filter(([,count])=>count<total.count)
      .map(([key,count])=>coverageNames[key]+' '+count+'/'+total.count);
    if(filtered.some(ride=>ride.garmin))known.push('Includes Garmin activity data');
    el('coverage').textContent=known.length ? 'Recorded coverage · '+known.join(' · ') : '';
    el('coverage').hidden=!known.length;
    const workload=[['This week',week,weekTotal],['This month',month,monthTotal],['Selected',filtered,total]];
    table(el('workload'),['Period','Time','Power TSS','Session-RPE'],workload.map(([name,group,rollup])=>{
      const rpe=metric.sessionLoad(group,feedback);
      return [name,hours(rollup.seconds),rollup.loadCount ? fmt(rollup.load)+' · '+rollup.loadCount+'/'+rollup.count+' rides' : '—',
        rpe.rated ? fmt(rpe.score)+' AU · '+rpe.rated+'/'+rpe.count+' rated' : '—'];
    }));
    const weeks=metric.weeklyActivity(allowed,from,end,feedback);
    const activeWeeks=weeks.filter(row=>row.days>0).length;
    const consistency=el('consistency');
    if(filtered.length){
      chart(consistency,'Weekly riding time',weeks.map(row=>'Week of '+row.day),
        [{name:'Hours',values:weeks.map(row=>row.seconds/3600)}],1);
      consistency.prepend(element('p',total.days+' ride days · '+activeWeeks+'/'+weeks.length+' weeks with a ride','performance-note'));
    }else consistency.replaceChildren(element('p','No recorded ride days in this period.','performance-note'));
    chart(el('effort-chart'),'Weekly session-RPE',weeks.map(row=>'Week of '+row.day),[{name:'Session-RPE (AU)',values:weeks.map(row=>row.rpe)}]);
    goals(weekTotal);
    el('activities').replaceChildren(...(filtered.length ? filtered.slice(0,6).map(ride=>{
      const button=link(ride.day+' · '+ride.title+' · '+(ride.seconds>=3600 ? hours(ride.seconds) : Math.max(1,Math.round(ride.seconds/60))+' min'),ride.id);
      const records=metric.prs(ride,measured);
      if(records.length)button.append(element('small',records.length+' power '+(records.length===1 ? 'record' : 'records')+' at the time'));
      return button;
    }) :
      [element('p','No measured rides in this range. Import a FIT file or record a trainer ride.','performance-note')]));
    const points=metric.load(measured,end,prefs.ctl,prefs.atl),period=points.filter(point=>!from || point.day>=from);
    chart(el('load-chart'),'Training load',period.map(point=>point.day),[
      {name:'Fitness',values:period.map(point=>point.fitness)},{name:'Fatigue',values:period.map(point=>point.fatigue)},
      {name:'Form',values:period.map(point=>point.form)}
    ],1);
    const gaps=period.filter(point=>point.missing).length;
    el('load-note').textContent=points.length ? 'Based on measured rides only. History begins '+points[0].day+
      (gaps ? ' · '+gaps+' days with an activity missing TSS in this period.' : '.')+
      (points.length<prefs.ctl*2 ? ' Early values are sensitive to limited history.' : '') : 'TSS requires power coverage and an applicable FTP.';
    const current=metric.bests(filtered,powerUnit),prior=metric.bests(previous,powerUnit),all=metric.bests(measured,powerUnit);
    chart(el('power-chart'),'Best average power',metric.durations.map(metric.unit),[
      {name:'Selected',values:metric.durations.map(d=>current[d]?.value)},{name:'Previous',values:metric.durations.map(d=>prior[d]?.value)},
      {name:'All time',values:metric.durations.map(d=>all[d]?.value)}
    ],powerUnit ? 2 : 0,metric.durations.map(value=>Math.log(value)/Math.log(metric.durations.at(-1))));
    const record=(value,digits)=>value ? link(fmt(value.value,digits)+(powerUnit ? ' W/kg' : ' W')+' · '+value.day,value.id,value.start) : '—';
    table(el('records'),['Duration','Selected','Previous','All time'],metric.durations.map(d=>[metric.unit(d),record(current[d],powerUnit ? 2 : 0),
      record(prior[d],powerUnit ? 2 : 0),record(all[d],powerUnit ? 2 : 0)]));
    const dated=history.filter(entry=>!from || entry.date>=from).sort((a,b)=>a.date.localeCompare(b.date) || (a.at??0)-(b.at??0));
    chart(el('ftp-chart'),'Dated FTP',dated.map(entry=>entry.date),[{name:'FTP (W)',values:dated.map(entry=>entry.watts)}]);
    chart(el('weight-chart'),'Dated weight',dated.map(entry=>entry.date),[{name:'Weight (kg)',values:dated.map(entry=>entry.weightKg)}],1);
    table(el('ftp-history'),['Date','FTP','Weight','W/kg','Source'],[...dated.slice(-12).reverse().map(entry=>
      [entry.date,optional(entry.watts,'W'),finite(entry.weightKg) ? fmt(entry.weightKg,1)+' kg' : '—',
        entry.weightKg>0 ? fmt(entry.watts/entry.weightKg,2) : '—',entry.source==='test' ? 'FTP test' : entry.source==='manual' ? 'Historical' : 'Profile']),
      ['Undated','243 W','—','—','Reported peak']]);
    void drawZones(filtered,previous,week,month,signal).catch(()=>{if(signal===generation)status('Heart rate zone data could not be loaded.');});
  }
  async function refresh(){
    await window.rideCalendar.recoverBackup();
    [rides,history,prefs,rider,feedback]=await Promise.all([metric.activities(),coachingData.ftpHistory(),metric.settings(),coachingData.profile(),coachingData.feedback()]);
    for(const name of Object.keys(metric.defaults))el('config').elements[name].value=Array.isArray(prefs[name]) ? prefs[name].join(', ') : prefs[name];
    el('log-ftp').elements.date.value=today();
    if(dialog.open)render();
  }
  el('open').addEventListener('click',async()=>{
    dialog.showModal();status('Loading saved activity data…');
    try{await refresh();status();}
    catch{status('Performance data could not be loaded.');}
  });
  el('edit-current').addEventListener('click',()=>{dialog.close();document.getElementById('profile-open').click();});
  dialog.addEventListener('close',()=>{generation++;});
  window.addEventListener('ridge-import-complete',()=>{if(dialog.open)void refresh().catch(()=>status('Performance data could not be loaded.'));});
  for(const id of ['range','simulator','power-unit'])el(id).addEventListener('change',render);
  el('import').addEventListener('change',async event=>{
    const input=event.target,files=[...input.files],errors=[];
    input.disabled=true;
    let added=0,duplicates=0;
    try{
      for(const [index,file] of files.entries()){
        status('Importing FIT file '+(index+1)+' of '+files.length+'…');
        try{const result=await fitImport.add(file);added+=result.added;duplicates+=result.duplicates;}
        catch(error){errors.push(file.name+' · '+error.message);}
      }
      await refresh();
      window.dispatchEvent(new Event('ridge-import-complete'));
      status(added+' imported · '+duplicates+' duplicates skipped'+(errors.length ? ' · '+errors.join(' | ') : ''));
    }catch{status('The import was processed, but the dashboard could not refresh.');}
    finally{input.value='';input.disabled=false;}
  });
  el('log-ftp').addEventListener('submit',async event=>{
    event.preventDefault();
    const data=new FormData(event.target);
    try{
      await coachingData.recordFtpResult(data.get('date'),Number(data.get('watts')),data.get('weight') ? Number(data.get('weight')) : null,data.get('type'));
      await refresh();status('FTP history entry saved. Current FTP is unchanged.');
    }catch(error){status(error.message);}
  });
  el('config').addEventListener('submit',async event=>{
    event.preventDefault();
    const fields=event.target.elements,hr=fields.hr.value.split(',').map(value=>Number(value.trim()));
    if(hr.length!==4 || hr.some((value,i)=>!Number.isInteger(value) || value<40 || value>230 || (i && value<=hr[i-1]))){
      status('Enter four increasing heart rate limits in bpm, separated by commas.');return;
    }
    try{
      prefs={hr,...Object.fromEntries(['hours','rides','ftpGoal','ctl','atl'].map(name=>[name,fields[name].valueAsNumber]))};
      await metric.saveSettings(prefs);render();status('Performance settings saved.');
    }catch(error){status(error.message);}
  });
  return {setUnits(read){unitSystem=read;}};
})();
