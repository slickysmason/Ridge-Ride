'use strict';

const ridgeBenchmarkBuild='2026-12-02-saturday-groups-1';
const ridgeBenchmarkWorkloads={
  solo:{label:'Granite Pass · solo',route:'granite',bots:0,helpers:0,line:0},
  line:{label:'Granite Pass · 8 rotating AI riders',route:'granite',bots:0,helpers:0,line:8},
  crowd:{label:'Seminole · 8 pacers and 4 helpers',route:'seminole',bots:8,helpers:4,line:0},
  earth:{label:'Earth DeBary · 8 pacers, 4 helpers and local cyclists',route:'earth',bots:8,helpers:4,line:0},
  granite:{label:'Granite Pass World · 8 pacers, 4 helpers and local cyclists',route:'granite-world',bots:8,helpers:4,line:0},
  summit:{label:'Granite Summit · 8 pacers, 4 helpers and local cyclists',route:'granite-summit',bots:8,helpers:4,line:0},
  saturday:{label:'Group Ride · 5 groups of 8 AI riders',route:'granite-world',bots:0,helpers:0,line:0,saturday:true},
  outbreak:{label:'Zombie Outbreak · horde and rearview',route:'granite',bots:8,helpers:0,line:0,outbreak:true}
};

class RideFramePacer {
  constructor() { this.reset(); }
  reset() { this.deadline=null; this.previous=null; }
  next(now, limit) {
    const period=1000/30, tolerance=1;
    if (limit && this.deadline!==null && now<this.deadline-tolerance) return null;
    const elapsed=this.previous===null ? 0 : Math.max(0,now-this.previous);
    // Avoid a burst of closely spaced draws immediately after a missed deadline.
    if (limit && elapsed>0 && elapsed<23) return null;
    this.previous=now;
    if (limit) {
      const missed=this.deadline===null ? 0 : Math.max(0,Math.floor((now-this.deadline+tolerance)/period));
      this.deadline=this.deadline===null ? now+period : this.deadline+(missed+1)*period;
    } else this.deadline=null;
    return elapsed;
  }
}

class FrameTimes {
  constructor() {
    this.count=0; this.total=0; this.squares=0; this.long=0; this.worst=0;
    this.histogram=new Uint32Array(4001);
  }
  add(ms) {
    if (!(ms>0) || !Number.isFinite(ms)) return;
    this.count++;
    this.total+=ms;
    this.squares+=ms*ms;
    this.worst=Math.max(this.worst,ms);
    if (ms>40) this.long++;
    this.histogram[Math.min(this.histogram.length-1,Math.round(ms*4))]++;
  }
  summary() {
    if (!this.count) return null;
    const round=n=>Number(n.toFixed(2));
    const mean=this.total/this.count;
    const percentile=p=>{
      const threshold=Math.ceil(this.count*p);
      let seen=0;
      for (let i=0;i<this.histogram.length;i++) {
        seen+=this.histogram[i];
        if (seen>=threshold) return i===this.histogram.length-1 ? 1000 : i/4;
      }
      return 0;
    };
    return {frames:this.count,fps:round(1000/mean),meanMs:round(mean),p50Ms:percentile(.5),
      p95Ms:percentile(.95),p99Ms:percentile(.99),stdevMs:round(Math.sqrt(Math.max(0,this.squares/this.count-mean*mean))),
      over40Pct:round(100*this.long/this.count),worstMs:round(this.worst)};
  }
}

class RideBenchmark {
  constructor(config, readers, onUpdate, onReport) {
    this.config=config;
    this.readers=readers;
    this.onUpdate=onUpdate;
    this.onReport=onReport;
    this.startedAt=new Date().toISOString();
    this.warmUntil=null;
    this.begin=null;
    this.lastBrowser=null;
    this.lastDraw=null;
    this.browser=new FrameTimes();
    this.draws=new FrameTimes();
    this.window=new FrameTimes();
    this.windows=[];
    this.samples=[];
    this.maxAi=0;
    this.maxZombies=0;
    this.restarts=0;
    this.finished=false;
  }
  tick(now, draw, ai, zombies) {
    if (this.finished) return;
    this.warmUntil ??= now+this.config.warmupMs;
    if (now<this.warmUntil) {
      const left=Math.ceil((this.warmUntil-now)/1000);
      if (left!==this.warmLeft) { this.warmLeft=left; this.onUpdate('Warming up · '+left+' s'); }
      return;
    }
    if (this.begin===null) {
      this.begin=now;
      this.nextSample=now;
      this.windowStart=now;
      this.environment=this.readers.environment();
    }
    const elapsed=now-this.begin;
    if (this.lastBrowser!==null) this.browser.add(now-this.lastBrowser);
    this.lastBrowser=now;
    if (draw) {
      if (this.lastDraw!==null) {
        const interval=now-this.lastDraw;
        this.draws.add(interval);
        this.window.add(interval);
      }
      this.lastDraw=now;
      this.maxAi=Math.max(this.maxAi,ai);
      this.maxZombies=Math.max(this.maxZombies,zombies);
    }
    if (now>=this.nextSample) {
      this.nextSample=now+10000;
      this.samples.push({s:Math.round(elapsed/1000),activeAi:ai,activeZombies:zombies,...this.readers.resources()});
      const left=Math.max(0,Math.ceil((this.config.durationMs-elapsed)/1000));
      this.onUpdate('Measuring · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' left');
    }
    if (now-this.windowStart>=30000) this.closeWindow(now);
    if (elapsed>=this.config.durationMs) this.finish(now,'complete');
  }
  closeWindow(now) {
    if (!this.window.count) return;
    this.windows.push({startS:Math.round((this.windowStart-this.begin)/1000),endS:Math.round((now-this.begin)/1000),...this.window.summary()});
    this.windowStart=now;
    this.window=new FrameTimes();
  }
  finish(now,status,reason='') {
    if (this.finished) return;
    this.finished=true;
    if (this.begin!==null) this.closeWindow(now);
    const rendered=this.draws.summary();
    const measuredDurationMs=this.begin===null ? 0 : Math.round(now-this.begin);
    const meaningful=this.windows.filter(item=>item.endS-item.startS>=25);
    const band=Math.max(1,Math.floor(meaningful.length/4));
    const average=(items,key)=>items.reduce((sum,item)=>sum+item[key],0)/items.length;
    const early=meaningful.slice(0,band), late=meaningful.slice(-band);
    const trend=meaningful.length>=4 ? {
      earlyFps:Number(average(early,'fps').toFixed(2)),lateFps:Number(average(late,'fps').toFixed(2)),
      earlyP95:Number(average(early,'p95Ms').toFixed(2)),lateP95:Number(average(late,'p95Ms').toFixed(2))
    } : null;
    if (trend) trend.slowdown=trend.lateFps<trend.earlyFps*.9 || trend.lateP95>trend.earlyP95*1.2+1;
    const heap=this.samples.map(sample=>sample.jsHeapMiB).filter(Number.isFinite);
    const minRange=Math.max(1,Math.floor(heap.length/4));
    const heapTrend=heap.length>=8 ? {
      earlyFloorMiB:Math.min(...heap.slice(0,minRange)),lateFloorMiB:Math.min(...heap.slice(-minRange))
    } : null;
    if (heapTrend) {
      heapTrend.growthMiB=Number((heapTrend.lateFloorMiB-heapTrend.earlyFloorMiB).toFixed(2));
      heapTrend.risingFloor=heapTrend.growthMiB>Math.max(8,heapTrend.earlyFloorMiB*.1);
    }
    this.onReport({
      schema:1,build:ridgeBenchmarkBuild,startedAt:this.startedAt,status,reason,config:this.config,
      environment:this.environment ?? this.readers.environment(),measuredDurationMs,rendered,browserFrames:this.browser.summary(),
      budget30: rendered ? {minFps:28.5,maxP95Ms:40,maxOver40Pct:5,
        pass:rendered.fps>=28.5 && rendered.p95Ms<=40 && rendered.over40Pct<=5} : null,
      maxAi:this.maxAi,maxZombies:this.maxZombies,restarts:this.restarts,
      samples:this.samples,windows:this.windows,trend,heapTrend,
      memoryMethod:'Browser-reported JavaScript heap (where exposed). Geometry and texture counts are renderer resources, not bytes.',
      temperature:null
    });
  }
}

function benchmarkMatch(a,b,compareCaps=false) {
  const keys=['scenario','quality','adaptive','durationMs'];
  if (!compareCaps) keys.push('limit');
  return a.status==='complete' && b.status==='complete' && keys.every(key=>a.config[key]===b.config[key])
    && ['width','height','dpr','userAgent','renderer'].every(key=>a.environment[key]===b.environment[key]);
}


function setupPerformanceBenchmark(bridge) {
  const el=id=>document.getElementById('benchmark-'+id);
  const workload=el('workload');
  for (const [id,scenario] of Object.entries(ridgeBenchmarkWorkloads)) {
    workload.add(new Option(scenario.label,id));
  }
  const key='ridge-ride-performance-history-v1';
  let saved=[];
  try {
    const raw=JSON.parse(localStorage.getItem(key));
    if (Array.isArray(raw)) saved=raw.slice(0,16);
  } catch {}
  let last=null, comparison=null, run=null;
  function persist() {
    try { localStorage.setItem(key,JSON.stringify(saved)); return true; } catch { return false; }
  }
  const time=()=>performance.now();
  function paint(report) {
    const f=report.rendered;
    const heaps=report.samples.map(item=>item.jsHeapMiB).filter(Number.isFinite);
    const format=(value,unit)=>Number.isFinite(value) ? value+' '+unit : 'Unavailable';
    const rows=[
      ['Workload',ridgeBenchmarkWorkloads[report.config.scenario].label],
      ['Status',report.status==='complete' ? 'Complete' : 'Interrupted · '+report.reason],
      ['Rendered average',format(f?.fps,'FPS')],
      ['Browser callback rate',format(report.browserFrames?.fps,'Hz')],
      ['Frame time P50 / P95 / P99',f ? [f.p50Ms,f.p95Ms,f.p99Ms].join(' / ')+' ms' : 'Unavailable'],
      ['Frame-time variation',format(f?.stdevMs,'ms SD')],
      ['Frames over 40 ms',f ? f.over40Pct+'%' : 'Unavailable'],
      ['Peak JavaScript heap',heaps.length ? format(Math.max(...heaps),'MiB') : 'Unavailable'],
      ['Peak active AI',report.maxAi+' riders · '+report.maxZombies+' zombies'],
      ['30 FPS stability budget',report.budget30 ? report.budget30.pass ? 'Met' : 'Missed' : 'Unavailable']
    ];
    el('metrics').replaceChildren(...rows.map(([name,value])=>{
      const group=document.createElement('div'), title=document.createElement('dt'), result=document.createElement('dd');
      title.textContent=name;
      result.textContent=value;
      group.append(title,result);
      return group;
    }));
    const notices=[];
    if (report.trend) {
      notices.push('Early → late '+report.trend.earlyFps+' → '+report.trend.lateFps+' FPS and '+report.trend.earlyP95+' → '+report.trend.lateP95+' ms P95.');
      if (report.trend.slowdown) notices.push('Sustained slowdown detected. Device temperature is unavailable in this test.');
    } else notices.push('Use an extended run for early-versus-late comparisons.');
    if (report.heapTrend) {
      notices.push('JavaScript heap floor changed by '+report.heapTrend.growthMiB+' MiB.'
        +(report.heapTrend.risingFloor ? ' Investigate sustained growth across repeat runs.' : ''));
    }
    el('trend').textContent=notices.join(' ');
    if (comparison && comparison.rendered && f) {
      const old=comparison.rendered, delta=value=>(value>=0 ? '+' : '')+value.toFixed(2);
      const capsDiffer=report.config.limit!==comparison.config.limit;
      const regression=!capsDiffer && (f.fps<old.fps*.93 || f.p95Ms>old.p95Ms*1.15+2 || f.over40Pct>old.over40Pct+3);
      el('compare').textContent='Compared with '+(comparison.config.label || comparison.build)+
        ' · '+delta(f.fps-old.fps)+' FPS · '+delta(f.p95Ms-old.p95Ms)+' ms P95 · '+
        delta(f.over40Pct-old.over40Pct)+' percentage points over 40 ms.'
        +(capsDiffer ? ' Frame caps differ.' : regression ? ' Possible regression.' : '');
    } else el('compare').textContent='Save a baseline to compare future runs with the same workload, display and settings.';
    el('pin').disabled=report.status!=='complete' || !f;
    el('results').hidden=false;
  }
  function report(result) {
    run=null;
    last=result;
    comparison=saved.find(entry=>entry.pinned && benchmarkMatch(entry.report,result))?.report ??
      saved.find(entry=>benchmarkMatch(entry.report,result))?.report ??
      saved.find(entry=>benchmarkMatch(entry.report,result,true))?.report ?? null;
    saved=[{report:result,pinned:false},...saved];
    while (saved.length>16) {
      const discard=saved.findLastIndex(entry=>!entry.pinned);
      saved.splice(discard>0 ? discard : saved.length-1,1);
    }
    persist();
    bridge.close();
    paint(result);
    el('results-title').focus();
  }

  el('form').addEventListener('submit',async event=>{
    event.preventDefault();
    if (run || el('start').disabled) return;
    const config={
      scenario:workload.value,quality:el('quality').value,adaptive:el('adaptive').checked,
      limit:el('limit').value,durationMs:Number(el('duration').value)*1000,
      label:el('label').value.trim(),warmupMs:12000
    };
    el('start').disabled=true;
    let error;
    try{error=await bridge.open(config);}
    catch(reason){error=reason.message;}
    finally{el('start').disabled=false;}
    if (error) { el('error').hidden=false; el('error').textContent=error; return; }
    el('error').hidden=true;
    el('progress').textContent='Warming up';
    run=new RideBenchmark(config,bridge,message=>{el('progress').textContent=message;},report);
  });
  el('stop').addEventListener('click',()=>run?.finish(time(),'interrupted','Stopped by rider'));
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && run) run.finish(time(),'interrupted','Tab was hidden');
  });
  window.addEventListener('resize',()=>{
    if (run?.environment && (run.environment.width!==innerWidth || run.environment.height!==innerHeight)) {
      run.finish(time(),'interrupted','Window or orientation changed');
    }
  });
  document.querySelector('#scene canvas')?.addEventListener('webglcontextlost',()=>{
    run?.finish(time(),'interrupted','WebGL context was lost');
  });
  el('pin').addEventListener('click',()=>{
    if (!last || last.status!=='complete') return;
    for (const entry of saved) {
      if (benchmarkMatch(entry.report,last)) entry.pinned=entry.report===last;
    }
    el('compare').textContent=persist() ? 'Baseline saved on this device.' : 'Storage unavailable. Export the JSON to keep this result.';
  });
  el('download').addEventListener('click',()=>{
    if (!last) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='ridge-benchmark-'+last.config.scenario+'-'+last.startedAt.slice(0,10)+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
  if (saved[0]?.report?.schema===1) {
    last=saved[0].report;
    paint(last);
  }
  return {
    get active() { return Boolean(run); },
    tick:(...args)=>run?.tick(...args),
    restarted(){ if (run) run.restarts++; },
    fail:reason=>run?.finish(time(),'interrupted',reason)
  };
}

