'use strict';

const coachingData=(()=>{
  const fields=[
    ['athlete','Athlete details and age'],['goals','Goals and events'],['weekly','Weekly cycling schedule'],
    ['strength','Strength training'],['equipment','Equipment'],['preferences','Workout preferences'],
    ['recovery','Recovery considerations'],['instructions','Custom coaching instructions'],['imported','Imported coaching profile']
  ];
  let rider={read:()=>({}),setFtp:()=>false};
  const get=(id)=>rideCalendarStore.get('coach',id);
  const put=(id,value)=>rideCalendarStore.put('coach',{id,value});
  const rideConsent=async()=>Boolean((await get('independent-ride-consent'))?.value);
  const setRideConsent=value=>put('independent-ride-consent',value===true);
  const independentRide=ride=>Boolean(ride && !ride.provenance?.startsWith('strava') &&
    (['Trainer','FIT import','Simulator'].includes(ride.source) ||
      (['Intervals.icu','Activity archive'].includes(ride.source) && ride.coachEligible===true)));
  const dayOf=date=>calendarDay(new Date(date));
  const localDay=value=>{
    if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error('Use a local date in YYYY-MM-DD format.');
    const date=new Date(value+'T12:00:00');
    if(!Number.isFinite(date.getTime()) || calendarDay(date)!==value)throw new Error('The calendar date is invalid.');
    return value;
  };
  const idFor=value=>{
    if(typeof value!=='string' || !/^[\w-]{1,120}$/.test(value))throw new Error('Select a valid saved item.');
    return value;
  };
  async function profile(){return {...((await get('profile'))?.value ?? {}),...rider.read()};}
  async function saveProfile(value){
    const data=Object.fromEntries(fields.map(([key])=>[key,String(value?.[key] ?? '').trim().slice(0,key==='imported' ? 16000 : 2000)]));
    await put('profile',data);
  }
  const memories=async()=>((await get('memory'))?.value ?? []).filter(item=>typeof item==='string').slice(0,100);
  async function saveMemories(values){
    await put('memory',values.map(value=>String(value).trim().slice(0,1200)).filter(Boolean).slice(0,100));
  }
  const feedback=async()=>((await get('feedback'))?.value ?? {});
  async function saveFeedback(id,value){
    idFor(id);
    const ride=await rideCalendarStore.get('rides',id);
    if(!ride)throw new Error('Ride not found.');
    const rating=value=>{
      if(value==null || value==='')return null;
      const numeric=Number(value);
      if(!Number.isInteger(numeric) || numeric<1 || numeric>10)throw new Error('Use a whole rating from 1 to 10.');
      return numeric;
    };
    const rpe=rating(value.rpe);
    const record={rpe,legs:rating(value.legs),cardio:rating(value.cardio),energy:rating(value.energy),
      difficulty:rating(value.difficulty),sessionRpeLoad:rpe===null ? null : ride.seconds/60*rpe,
      cramping:typeof value.cramping==='boolean' ? value.cramping : null,
      pain:String(value.pain ?? '').trim().slice(0,400),notes:String(value.notes ?? '').trim().slice(0,1200),at:Date.now()};
    await rideCalendarStore.updateCoachValue('feedback',items=>({...items,[id]:record}));
    return record;
  }
  async function ftpHistory(){return (await get('ftp-history'))?.value ?? [];}
  async function recordFtp(watts){
    const at=Date.now(), weightKg=rider.read().weightKg ?? null;
    await rideCalendarStore.updateCoachValue('ftp-history',(history=[])=>{
      const latest=history.filter(entry=>!entry.source || entry.source==='profile').at(-1);
      return latest?.watts===watts && latest?.weightKg===weightKg ? history :
        [...history,{watts,date:dayOf(at),at,weightKg,source:'profile'}];
    });
  }
  async function recordFtpResult(date,watts,weightKg,source){
    localDay(date);
    if(date>dayOf(Date.now()) || !Number.isInteger(watts) || watts<50 || watts>550 ||
       (weightKg!==null && (!Number.isFinite(weightKg) || weightKg<25 || weightKg>250)))throw new Error('Choose a past or present date, a valid FTP, and optional weight in kg.');
    const item={date,watts,weightKg,source:source==='test' ? 'test' : 'manual'};
    await rideCalendarStore.updateCoachValue('ftp-history',(history=[])=>[
      ...history.filter(entry=>!(entry.date===date && entry.source===item.source)),item
    ]);
  }
  const rideFacts=ride=>({
    id:ride.id,day:ride.day,title:ride.title,source:ride.source,seconds:ride.seconds,distanceMetres:ride.distance,
    climbMetres:ride.ascent,ftp:ride.ftp,power:ride.metrics?.avgPower,peakPower:ride.metrics?.maxPower,
    heart:ride.metrics?.avgHeart,heartMax:ride.metrics?.maxHeart,cadence:ride.metrics?.avgCadence,
    buckets:ride.buckets ?? null,
    groupRide:ride.groupRide ? {
      groups:ride.groupRide.groups,averageDraftWatts:ride.groupRide.draftAverage,averagePullWatts:ride.groupRide.pullAverage,
      optimalFraction:ride.groupRide.efficiency,drops:ride.groupRide.drops,
      pickupSuccesses:ride.groupRide.pickups,groupChanges:ride.groupRide.changes,
      draftingSavingsKj:ride.groupRide.saved/1000,excessKj:ride.groupRide.excess/1000,
      sprints:ride.groupRide.sprints?.slice(-12)
    } : null,
    analytics:ride.performance ? {normalizedPower:ride.performance.normalizedPower,intensityFactor:ride.performance.intensityFactor,
      trainingLoad:ride.performance.trainingLoad,variability:ride.performance.variability,zones:ride.performance.zones,
      coverage:ride.performance.coverage} : ride.analytics ?? null,compliance:ride.compliance ?? null
  });
  const showPlan=plan=>({id:plan.id,title:plan.title,day:plan.day,minutes:plan.minutes,workoutId:plan.workoutId,notes:plan.notes});
  const getWorkout=async id=>await rideCalendarStore.get('workouts',idFor(id));
  // Ridge Ride library workouts (rr-… IDs) can be scheduled directly; a stored copy is made on approval.
  const findWorkout=async id=>await getWorkout(id) ?? window.workoutLibrary?.findCatalog(idFor(id)) ?? null;
  const getPlan=async id=>await rideCalendarStore.get('plans',idFor(id));
  const pending=(action,data,label,workout=null)=>({
    payload:{status:'pending_approval',label},card:{action,data,label,workout}
  });

  async function tool(name,args,context={}){
    const historyTools=['get_recent_rides','get_training_load','get_activity_history','get_performance_summary','get_recovery_status'];
    if(historyTools.includes(name) && !await rideConsent()){
      return {payload:{message:'The rider has not opted into Coach access to independent activity history.'}};
    }
    switch(name){
      case 'get_athlete_profile':return {payload:await profile()};
      case 'get_current_ftp':return {payload:{ftp:rider.read().ftp ?? null}};
      case 'get_ftp_history':return {payload:await ftpHistory()};
      case 'get_recent_rides':{
        const rides=(await trainingMetrics.activities()).filter(independentRide);
        const n=Math.min(12,Math.max(1,Number(args.limit)||6));
        return {payload:rides.sort((a,b)=>b.startedAt-a.startedAt).slice(0,n).map(rideFacts)};
      }
      case 'get_ride_details':{
        const ride=await rideCalendarStore.get('rides',idFor(args.id));
        if(!independentRide(ride) || (context.rideId!==ride.id && !await rideConsent())){
          return {payload:{error:'This activity is unavailable to the Coach.'}};
        }
        if(ride && !ride.performance){
          const detail=await rideCalendarStore.detail(ride.id);
          ride.performance=trainingMetrics.calculate(detail?.samples,ride.seconds,
            trainingMetrics.selectedFtp(ride,await ftpHistory()),ride.metrics?.avgPower);
        }
        return {payload:ride ? {...rideFacts(ride),feedback:(await feedback())[ride.id] ?? null} : {error:'Ride not found'}};
      }
      case 'get_training_load':{
        const [all,ratings]=await Promise.all([trainingMetrics.activities(),feedback()]);
        const rides=all.filter(ride=>independentRide(ride) && trainingMetrics.isMeasured(ride));
        return {payload:[7,42].map(days=>{
          const recent=rides.filter(ride=>ride.startedAt>=Date.now()-days*86400000);
          const load=recent.filter(ride=>Number.isFinite(ride.performance?.trainingLoad));
          return {days,rides:recent.length,seconds:recent.reduce((sum,ride)=>sum+ride.seconds,0),
            estimatedLoad:load.length ? Math.round(load.reduce((sum,ride)=>sum+ride.performance.trainingLoad,0)) : null,
            ridesWithLoad:load.length,sessionRpe:trainingMetrics.sessionLoad(recent,ratings)};
        })};
      }
      case 'get_activity_history':{
        const today=dayOf(Date.now()),from=args.from ? localDay(args.from) : trainingMetrics.shifted(today,-29),to=args.to ? localDay(args.to) : today;
        if(to<from)throw new Error('Activity dates are reversed.');
        const rides=(await trainingMetrics.activities()).filter(ride=>independentRide(ride) && trainingMetrics.included(ride,from,to));
        return {payload:{from,to,total:rides.length,rides:rides.slice(0,12).map(rideFacts)}};
      }
      case 'get_performance_summary':{
        const metric=trainingMetrics,today=dayOf(Date.now()),to=args.to ? localDay(args.to) : today;
        const from=args.from ? localDay(args.from) : metric.shifted(to,-29);
        const compareFrom=args.compareFrom ? localDay(args.compareFrom) : null,compareTo=args.compareTo ? localDay(args.compareTo) : null;
        if(to<from || Boolean(compareFrom)!==Boolean(compareTo) || (compareFrom && compareTo<compareFrom))throw new Error('Supply valid date ranges.');
        const [all,prefs,ratings]=await Promise.all([metric.activities(),metric.settings(),feedback()]);
        const rides=all.filter(ride=>independentRide(ride) && metric.isMeasured(ride));
        async function period(start,end){
          const range=rides.filter(ride=>metric.included(ride,start,end)),totals=metric.totals(range);
          const power=metric.bests(range),hr=new Array(5).fill(0);
          for(const ride of range.slice(0,60)){
            if(!ride.metrics?.avgHeart)continue;
            const detail=await rideCalendarStore.detail(ride.id);
            metric.heartZones(detail?.samples ?? [],ride.seconds,prefs.hr).forEach((value,index)=>{hr[index]+=value;});
          }
          const trend=metric.load(rides,end,prefs.ctl,prefs.atl);
          return {from:start,to:end,totals,sessionRpe:metric.sessionLoad(range,ratings),fitnessFatigueForm:trend.at(-1) ?? null,
            trend:trend.filter(point=>point.day>=start).filter((_,i,points)=>i%Math.max(1,Math.ceil(points.length/12))===0),
            powerRecords:metric.durations.flatMap(duration=>power[duration] ? [{duration,...power[duration]}] : []),
            heartZones:hr,heartZoneLimits:prefs.hr,heartZonesTruncated:range.length>60,
            averageCompliance:(()=>{
              const scored=range.map(ride=>ride.compliance).filter(Number.isFinite);
              return scored.length ? scored.reduce((a,b)=>a+b,0)/scored.length : null;
            })()};
        }
        return {payload:{selected:await period(from,to),previous:compareFrom ? await period(compareFrom,compareTo) : null,
          ctlDays:prefs.ctl,atlDays:prefs.atl,form:'beginning of day',simulatorExcluded:true}};
      }
      case 'get_calendar':{
        const from=args.from ? localDay(args.from) : dayOf(Date.now());
        const to=args.to ? localDay(args.to) : dayOf(Date.now()+14*86400000);
        if(to<from)throw new Error('Calendar dates are reversed.');
        return {payload:(await rideCalendarStore.list('plans')).filter(item=>item.day>=from && item.day<=to)
          .sort((a,b)=>a.day.localeCompare(b.day)).slice(0,40).map(showPlan)};
      }
      case 'get_workout_library':{
        const category=args.category || null, max=Number.isFinite(args.maxMinutes) ? args.maxMinutes : Infinity, min=Number.isFinite(args.minMinutes) ? args.minMinutes : 0;
        const catalog=(window.workoutLibrary?.catalogSummary() ?? []).filter(item=>(!category || item.category===category) && item.minutes>=min && item.minutes<=max)
          .map(({id,title,category,minutes,difficulty,tss,intensityFactor,purpose})=>({id,title,category,minutes,difficulty,tss,intensityFactor,purpose}));
        const mine=(await rideCalendarStore.list('workouts')).filter(plan=>plan.source!=='library').slice(0,40).map(plan=>{
          const m=workoutMetrics(plan);
          return {id:plan.id,title:plan.title,minutes:Math.ceil(m.seconds/60),tss:Math.round(m.tss),intensityFactor:Math.round(m.if*100)/100,folder:plan.folder || null};
        });
        return {payload:{ridgeRideLibrary:catalog,riderWorkouts:mine,
          note:'Ridge Ride library IDs (rr-…) are permanent and can be passed to schedule_workout. Difficulty is 1–5. TSS and IF assume the workout is completed as written.'}};
      }
      case 'get_recovery_status':{
        const rides=await rideCalendarStore.list('rides');
        const ids=new Set(rides.filter(independentRide).map(ride=>ride.id));
        return {payload:Object.entries(await feedback()).filter(([id])=>ids.has(id)).sort(([,a],[,b])=>b.at-a.at).slice(0,5)
          .map(([id,value])=>({rideId:id,...value}))};
      }
      case 'preview_workout':{
        const plan=validateWorkout({...args,source:'coach',folder:coachWorkoutFolder});
        return {payload:{status:'preview',title:plan.title},card:{workout:plan,label:plan.title}};
      }
      case 'create_workout':{
        const plan=await window.workoutLibrary.save({...args,source:'coach',folder:coachWorkoutFolder});
        return {payload:{status:'saved',id:plan.id,title:plan.title},card:{workout:plan,label:plan.title,saved:true}};
      }
      case 'update_workout':{
        const prior=await getWorkout(args.id);
        if(!prior)throw new Error('Workout not found.');
        const next=validateWorkout({...prior,...args,id:prior.id});
        return pending(name,{prior,next},'Update '+prior.title,next);
      }
      case 'schedule_workout':{
        const plan=await findWorkout(args.id);
        if(!plan)throw new Error('Use a workout ID in the library.');
        const date=localDay(args.date), entries=(await rideCalendarStore.list('plans')).filter(item=>item.day===date);
        if(entries.some(item=>item.workoutId===plan.id))return {payload:{status:'already_scheduled',date,title:plan.title}};
        return pending(name,{id:plan.id,date},'Add '+plan.title+' to '+date+(entries.length ? ' alongside existing plans' : ''));
      }
      case 'reschedule_workout':case 'remove_scheduled_workout':{
        const entry=await getPlan(args.id);
        if(!entry)throw new Error('Calendar entry not found.');
        const date=name==='reschedule_workout' ? localDay(args.date) : null;
        return pending(name,{id:entry.id,date,updatedAt:entry.updatedAt},date ? 'Move '+entry.title+' to '+date : 'Remove '+entry.title+' from '+entry.day);
      }
      case 'set_ftp':{
        if(!Number.isInteger(args.watts) || args.watts<50 || args.watts>550)throw new Error('Enter an FTP between 50 and 550 W.');
        return pending(name,{watts:args.watts},'Change FTP to '+args.watts+' W');
      }
      case 'record_athlete_feedback':{
        const id=idFor(args.id), prior=(await feedback())[id] ?? {};
        if(!independentRide(await rideCalendarStore.get('rides',id)) || (context.rideId!==id && !await rideConsent())){
          return {payload:{error:'This activity is unavailable to the Coach.'}};
        }
        const changes=Object.fromEntries(Object.entries(args).filter(([key,value])=>key!=='id' && value!==null && value!==''));
        if(!Object.keys(changes).length)throw new Error('Provide feedback to record.');
        return {payload:{status:'saved',feedback:await saveFeedback(id,{...prior,...changes})}};
      }
      case 'prescribe_power_buckets':{
        const day=localDay(args.date),targets=Object.fromEntries(powerBuckets.keys.map(key=>[key,args[key]]));
        const plan=powerBuckets.config({preset:args.preset,minutes:args.minutes,ftp:rider.read().ftp ?? 180,targets});
        const points=powerBuckets.keys.map(key=>powerBuckets.labels[key]+' '+plan.targets[key]).join(' · ');
        return pending(name,{day,preset:plan.preset,minutes:plan.minutes,targets:plan.targets},
          powerBuckets.presets[plan.preset].label+' Power Buckets · '+day+' · '+plan.minutes+' min · '+points);
      }
      case 'update_coaching_memory':{
        const text=String(args.text ?? '').trim();
        if(!text || text.length>1200)throw new Error('Enter a concise coaching memory.');
        return pending(name,{text},'Remember: '+text);
      }
      default:throw new Error('Unknown coaching action.');
    }
  }

  async function approve(card){
    const {action,data}=card;
    if(action==='prescribe_power_buckets'){
      const day=localDay(data.day);
      const {preset,minutes,targets}=powerBuckets.config({...data,ftp:rider.read().ftp ?? 180});
      await put('buckets-'+day,{preset,minutes,targets,easy:false});
    } else if(action==='update_coaching_memory') {
      const notes=await memories();
      await saveMemories([String(data.text).slice(0,1200),...notes.filter(note=>note!==data.text)]);
    } else if(action==='update_workout'){
      const next=validateWorkout(data.next ?? data);
      const prior=await getWorkout(next.id);
      if(!prior || (data.prior && JSON.stringify(prior)!==JSON.stringify(data.prior)))throw new Error('This workout changed. Ask the coach to review it again.');
      await rideCalendarStore.updateLinkedWorkout(next,prior);
      card.saved=true;
    } else if(action==='schedule_workout'){
      const plan=await findWorkout(data.id);
      if(!plan)throw new Error('Workout no longer exists.');
      const date=localDay(data.date), matches=await rideCalendarStore.list('plans');
      if(!matches.some(item=>item.workoutId===plan.id && item.day===date))await window.workoutLibrary.schedule(plan,date);
    } else if(action==='reschedule_workout' || action==='remove_scheduled_workout'){
      const prior=await getPlan(data.id);
      if(!prior)throw new Error('Calendar entry no longer exists.');
      if(prior.updatedAt!==data.updatedAt)throw new Error('This calendar entry changed. Ask the coach to review it again.');
      if(action==='remove_scheduled_workout')await rideCalendarStore.removePlan(prior.id);
      else await rideCalendarStore.savePlan({...prior,day:localDay(data.date),updatedAt:Date.now()});
    } else if(action==='set_ftp'){
      if(!rider.setFtp(data.watts))throw new Error('The rider profile could not be updated.');
      await recordFtp(data.watts);
    } else throw new Error('Unsupported approval.');
  }
  return {fields,get,put,profile,saveProfile,memories,saveMemories,saveFeedback,feedback,recordFtp,recordFtpResult,ftpHistory,tool,approve,rideConsent,setRideConsent,
    setRiderBridge(bridge){rider=bridge;}};
})();

