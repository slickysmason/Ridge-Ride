'use strict';

(() => {
  const el = (id) => document.getElementById(id);
  const launchParams=new URLSearchParams(location.search);
  const benchmarkPage=launchParams.get('benchmark')==='1';
  const compatibilityGraphics=launchParams.get('android-safe')==='1';
  let benchmarkConfig=null, benchmark=null;
  const framePacer=new RideFramePacer();
  const range = (value, min, max) => Math.min(max, Math.max(min, value));
  function load(key) {
    if (benchmarkPage) return null;
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function save(key, value) {
    if (benchmarkPage) return false;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      ridgeAccount.changed();
      return true;
    } catch {
      return false;
    }
  }
  const defaults = { powerDisplay: '3', effortBarShow: true, power: 220, cadence: 85, mass: 75, units: 'metric', camera: 'first', lighting: 'seven', weather: 'today', fov: 64, quality: 'high', jerseyColor: '#769346', sharpness: 'auto', adaptive: true, frameTarget:'30', rate: '1', ghost: true, rideAudio: true, botCount: '0', helperCount: '0', botMode: 'ratio', botRatio: 3, botWatts: 225, pacelineCount: '0', pacelineMode: 'time', pacelineEffort: 3, trainerDifficulty: 100, autoPause:true,autoPauseDelay:4, courierDifficulty: 'standard', bearChallenge: true, groupRide:'solo' };
  const settings = { ...defaults };
  window.rideCalendar?.setUnits(()=>settings.units);
  window.ridePerformance?.setUnits(()=>settings.units);
  const massInput = el('mass');
  const massMin = Number(massInput.min), massMax = Number(massInput.max);
  const unitSystems = {
    metric: { speed: 'km/h', speedFactor: 3.6, distance: 'km', majorMetres: 1000, height: 'm', heightFactor: 1, weight: 'kg', weightFactor: 1 },
    imperial: { speed: 'mph', speedFactor: 3600 / 1609.344, distance: 'mi', majorMetres: 1609.344, height: 'ft', heightFactor: 1 / .3048, weight: 'lb', weightFactor: 1 / .45359237 }
  };
  const savedSettings = load('ridge-ride-settings-v2') ?? load('ridge-ride-settings-v1');
  // Light and weather used to be tangled up with the themes and the Saturday Ride's own sky menu.
  // Now every ride has one light and one weather: carry the old choices over once.
  if(savedSettings && savedSettings.weather===undefined){
    const theme=(()=>{try{return localStorage.getItem('ridge-ride-theme-v1');}catch{return null;}})(),sky=load('ridge-speed-groups-v1')?.clubSky ?? 'seven';
    const night=theme==='neon' || theme==='xmasnight';
    savedSettings.weather=sky==='storm' ? 'storm' : sky==='off' ? 'clear' : 'today';
    savedSettings.lighting=night ? 'night' : ['seven','now'].includes(sky) ? sky : savedSettings.lighting ?? 'day';
    if(night)try{localStorage.setItem('ridge-ride-theme-v1',theme==='neon' ? 'none' : 'christmas');}catch{}
    save('ridge-ride-settings-v2',savedSettings);
  }
  const groupSettingsKey='ridge-speed-groups-v1';
  const groupBestKey='ridge-speed-group-bests-v1';
  const groupBests=load(groupBestKey) ?? {};
  const groupDefaults={band:-1,custom:21,count:4,formation:'single',pull:30,interval:30,recovery:12,policy:'friendly',regroup:20,catchTime:60,coach:false,sitIn:false};
  const savedGroups=load(groupSettingsKey);
  const groupSettings={...groupDefaults};
  groupSettings.warmupMode=['time','distance'].includes(savedGroups?.warmupMode) ? savedGroups.warmupMode : 'none';
  groupSettings.warmupMinutes=Number.isFinite(savedGroups?.warmupMinutes) ? range(savedGroups.warmupMinutes,1,60) : 5;
  groupSettings.warmupMetres=Number.isFinite(savedGroups?.warmupMetres) ? range(savedGroups.warmupMetres,100,50000) : 1609.344;
  for(const [key,low,high] of [['band',-1,4],['custom',8,34],['count',2,24],['pull',10,180],['interval',0,300],
    ['recovery',0,120],['regroup',5,120],['catchTime',15,300]]){
    const value=savedGroups?.[key];
    if(Number.isFinite(value) && value>=low && value<=high)groupSettings[key]=key==='custom' ? value : Math.round(value);
  }
  if(Object.hasOwn(groupPolicies,savedGroups?.policy))groupSettings.policy=savedGroups.policy;
  // Groups used to be speed ranges (21–22 mph); now a group rides one set speed.
  if(groupSettings.band>=0){groupSettings.custom=[17,19,21,23,25][groupSettings.band] ?? 21;groupSettings.band=-1;}
  if(savedGroups?.formation==='double')groupSettings.formation='double';
  groupSettings.coach=savedGroups?.coach===true;
  groupSettings.sitIn=savedGroups?.sitIn===true;
  // The Saturday Ride (saturday-ride.js): a group ride with characters, calls, wind, cars and a story.
  // It keeps its own group size and formation, so your normal Group Ride stays as you set it.
  groupSettings.club=savedGroups?.club===true;
  groupSettings.clubCount=Number.isFinite(savedGroups?.clubCount) ? Math.round(range(savedGroups.clubCount,4,24)) : 11;
  groupSettings.clubFormation=savedGroups?.clubFormation==='single' ? 'single' : 'double';
  groupSettings.clubCars=savedGroups?.clubCars!==false;
  groupSettings.clubCalls=savedGroups?.clubCalls!==false;
  groupSettings.clubCoach=savedGroups?.clubCoach!==false;
  // Group type: a speed group (set mph) or a power paceline (set W/kg for pulls; draft follows).
  groupSettings.pace=savedGroups?.pace==='power' ? 'power' : 'speed';
  groupSettings.pullWkg=Number.isFinite(savedGroups?.pullWkg) ? range(savedGroups.pullWkg,.5,8) : 2.5;
  const seminoleStartKey='ridge-ride-seminole-start-v1';
  const savedStart=load(seminoleStartKey);
  const seminoleStart={id:typeof savedStart?.id==='string' ? savedStart.id : 'start',
    metres:Number.isFinite(savedStart?.metres) ? savedStart.metres : 0};
  const paceModeKey='ridge-ride-company-v1';
  const paceModeHelp={
    '':'Uses whatever pacers, helpers and paceline you set in ride settings.',
    solo:'Just you on the road. No bots.',
    pacers:'Bots ride at the target power you set. Chase one, or sit behind the draft helpers.',
    traditional:'A paceline ridden to power. You set the pull W/kg (the draft W/kg follows); everyone, you included, takes turns on the front, so the speed comes from the effort and changes with the road.',
    club:'A real Saturday morning: a dozen regulars with their own habits, a neutral roll-out, surges, calls, cars, crosswinds and regroups, under today’s real Florida weather.',
    group:'A club-style group ride at one set speed, such as 21 mph, in a single or double pace line. Choose Competitive, Friendly or No Drop, sit in or take pulls, and contest the sprints.'
  };
  const paceModes=['solo','pacers','traditional','group','club'];
  const savedCompany=load(paceModeKey);
  const legacyGroup=savedCompany==='speed' || savedCompany==='saturday';
  groupSettings.layout=(legacyGroup ? savedCompany==='saturday' : savedGroups?.layout==='multiple') ? 'multiple' : 'single';
  const engineMode=()=>groupSettings.layout==='multiple' ? 'saturday' : 'speed';
  // Traditional Paceline is the power paceline: the same group engine as Group Ride, ridden to a
  // pull W/kg instead of a set speed.
  if(savedCompany==='traditional')groupSettings.pace='power';
  else if(savedCompany==='group' || savedCompany==='club' || legacyGroup)groupSettings.pace='speed';
  if(savedCompany==='club')groupSettings.layout='single';
  groupSettings.club=savedCompany==='club';
  let groupMode=legacyGroup || savedCompany==='group' || savedCompany==='club' || savedCompany==='traditional' ? engineMode() :
    paceModes.includes(savedCompany) ? savedCompany : null, speedGroup=null;
  // Race mode: the race you picked (raceEntry) and, once you're on its course, the live race.
  let coolDown=null, warmupRace=null, raceEntry=null, race=null, raceHudKey='', racePreparing=false, raceCoach=null, radioTimer=0, raceYouWkg=null, nearbyAt=0;
  const useSpeedGroups=()=>groupMode==='speed' || groupMode==='saturday';
  const clubRide=()=>groupMode==='speed' && groupSettings.club && groupSettings.pace!=='power' && !benchmarkPage;
  const groupConfig=()=>clubRide() ? {...groupSettings,count:groupSettings.clubCount,formation:groupSettings.clubFormation} :
    groupMode==='saturday' ? {...groupSettings,count:Math.min(8,groupSettings.count)} : groupSettings;   // several groups on the road at once stay small
  let saturday=null, skyAt=0, saturdayCoach=null, seasonToday=null, lastWon=null, revengeTaken=false, storm=null, stormFlash=0, boltAt=0, skyWeather=null, skyPlan=null, skyShown='', rainTold=false, rideDark=false;
  const legacyMass = savedSettings?.units === undefined;
  const units = () => unitSystems[settings.units];
  for (const key of Object.keys(defaults)) {
    const original = savedSettings?.[key];
    const value = key === 'mass' && legacyMass && typeof original === 'number' ? original - 8 : original;
    const input = el(key);
    if (input.type === 'range' && typeof value === 'number' && Number(input.min) <= value && value <= Number(input.max)) settings[key] = value;
    if (input.type === 'checkbox' && typeof value === 'boolean') settings[key] = value;
    if (input.tagName === 'SELECT' && [...input.options].some(option => option.value === value)) settings[key] = value;
    if (input.type === 'color' && /^#[0-9a-f]{6}$/i.test(value ?? '')) settings[key] = value.toLowerCase();
  }
  const presets = [...document.querySelectorAll('[data-power]')];
  const bestKey = 'ridge-ride-best-long-rollers-v1';
  const records = load(bestKey) || {};
  const crashDuration = 2.65;
  let brakeKey = false, brakePointer = false, deliveryUntil = 0, bellUntil = 0, nextGrowl = 0, audioContext;
  let lastBridgeJoint = null, teddyPursuing = false;
  let rideArmed=false, pedalDetected=false;
  let pendingPause=false, pauseWasFullscreen=false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ride = { distance: 0, travelled: 0, turned: false, ascent: 0, descent: 0, speed: 0, time: 0, phase: 0, active: false, finished: false, crashAge: null, preview: false, recorded: [{ t: 0, d: 0, phase: 0 }] };
  const newRideMetrics = () => ({ powerTime:0, work:0, powerKg:0, maxPower:0,moving:0,
    cadenceTime:0, cadenceSum:0, maxCadence:0, heartTime:0, heartSum:0, maxHeart:0, maxSpeed:0 });
  let rideMetrics = newRideMetrics();
  let historyCapture=null;
  let storyRide=null, storyTale=null, selectedWorkout=null, structuredRide=null, structuredCueAt=0, structuredCue='',earth=null,earthRiders=null;
  let earthClimbAnchor=null,earthElevationVersion=-1,earthPreviousHeight=null;
  let summitTimer=null,mountainPacer=0;
  window.addEventListener('ridge-earth-data',()=>{dirty=true;});
  let finishSummary = null, nextLapAt = Infinity, finishSpeed = 0;
  let completedLaps = 0, lapStartedAt = 0;
  let sag = 'idle', sagPedalReady = false, sagResumeRequested = false;
  let previewStation = false;
  const pack = new PacerPack();
  const helpers = new DraftHelpers();
  const paceline = new RotatingPaceline();
  if(new URLSearchParams(location.search).get('debug-frames')==='1'){window.__ridgeRiders=()=>[...pack.bots,...paceline.bots];window.__ridgeMe=()=>({speed:+(ride.speed/0.44704).toFixed(1),dist:Math.round(ride.distance)});}
  const pacerTargetsKey = 'ridge-ride-pacer-targets';
  const savedPacerTargets = load(pacerTargetsKey);
  const pacerTargets = Array.from({length:8}, (_,i) => {
    const value = Array.isArray(savedPacerTargets) ? savedPacerTargets[i] : null;
    return typeof value === 'number' && value >= 1 && value <= 9 ? value : null;
  });
  let playerLane = PacerPack.lane;
  let passing = false;
  let dirty = true;
  const dashboard = createRideDashboard(document.querySelector('.view'),load('ridge-ride-dashboard-v1'),
    value=>save('ridge-ride-dashboard-v1',value),()=>{dirty=true;});
  setupRideNavigation(el('route-nav'),load('ridge-ride-nav-v1'),
    value=>save('ridge-ride-nav-v1',value),()=>{dirty=true;});
  const exportKey = 'ridge-ride-last-fit-v1';
  const previousFit = load(exportKey);
  window.rideCalendar?.setLegacyFit(()=>previousFit);
  let recentFit = typeof previousFit?.data === 'string' && typeof previousFit?.name === 'string' ? previousFit : null;
  let fitStored = Boolean(recentFit);
  let lastFitBackup = -Infinity;
  let workout = null;
  let sessionBest = null;
  // `connecting` is true during any trainer connection. Automatic ones (saved trainer at launch,
  // retries after a dropout) run in the background and must never block starting or choosing a
  // ride, so the ride controls check userConnecting() instead.
  let backgroundConnect = false;
  const userConnecting = () => connecting && !backgroundConnect;
  let trainerInfo = null, connecting = false, livePower = null, liveCadence = null, powerReceivedAt = 0, cadenceReceivedAt = 0;
  let liveCadenceSource=null, autoPaused=false, previousGradeLimitAt=0, lastRoadGrade=null;
  const pedaling=new TrainerPedaling(),gradeFilter=new TrainerGradeFilter();
  let heartRate = null, heartRateReceivedAt = 0;
  let gradeEnabled = false, gradeBusy = false, lastGrade = null, gradeAttemptAt = 0;
  let virtualGears = false, selectedGear = middleVirtualGear, lastShiftAt = -Infinity;
  let shiftPendingForStart=false;
  let neutralRequested = false;
  let wattTarget = null, appliedWattTarget = null, wattCommandAt = -Infinity;
  let wattMessage = '';
  let reconnectTrainerDevice=null, trainerRetry=null, trainerRetryCount=0, connectingAll=false;
  let trainerControlPreference=load('ridge-ride-trainer-control-v1');
  const trainerDiagnostics={trace:[],requested:null,resistance:null,lastAck:''};
  const remoteSensors={heart:{value:null,at:0},cadence:{value:null,at:0}};
  const sensors=Object.fromEntries(['heart','cadence'].map(role=>[role,new RideSensor(role,value=>{
    remoteSensors[role]={value,at:performance.now()};
    dirty=true;
  },status=>paintSensor(role,status))]));
  const trainer = new SmartTrainer((sample) => {
    const now = performance.now();
    window.controllerDiagnostics?.sampleTrainer(sample,now);
    if (sample.resistance!==undefined) trainerDiagnostics.resistance=sample.resistance;
    if (sample.power !== undefined) {
      if (sag === 'stopped') {
        if (!hasFreshPower(now)) sagPedalReady = true;
        if (sample.power <= 10 || sample.cadence === 0) {
          sagPedalReady = true;
          sagResumeRequested = false;
        } else if (sagPedalReady && sample.power >= 20 && (sample.cadence === undefined || sample.cadence >= 20)) {
          sagResumeRequested = true;
        }
      }
      livePower = sample.power;
      powerReceivedAt = now;
      if (rideArmed && trainerInfo && !document.hidden) {
        pedalDetected=sample.power>=10 && (sample.cadence===undefined || sample.cadence>=5);
      }
    }
    if (sample.cadence !== undefined) {
      liveCadence = sample.cadence;
      cadenceReceivedAt = now;
      liveCadenceSource=sample.cadenceSource ?? 'FTMS';
    }
    if (sample.heartRate !== undefined) {
      heartRate = sample.heartRate || null;
      heartRateReceivedAt = now;
    }
  }, trainerDisconnected, observeTrainerControl);

  let world;
  function ensureWorld() {
    if (world) return true;
    const scene=el('scene'),previousChildren=new Set(scene.children);
    try {
      world=createWorld(scene,()=>{dirty=true;},compatibilityGraphics);
      world.setLighting(worldLight());
      world.setJerseyColor?.(settings.jerseyColor);
      syncSuit();
      applyDetail();
      el('error').hidden=el('setup-error').hidden=true;
      return true;
    } catch(error) {
      world=null;
      for(const child of [...scene.children])if(!previousChildren.has(child))child.remove();
      console.error(error);
      const message=compatibilityGraphics ? 'Low-graphics mode could not start 3D. Update Chrome before trying again.' :
        'The 3D renderer could not start. On Android, use “Open in Chrome · low graphics” from the app launcher.';
      el('error').textContent=el('setup-error').textContent=message;
      el('error').hidden=el('setup-error').hidden=false;
      return false;
    }
  }
  let level = 1, requestedLevel = 0, detailSetting;
  let measured = 0, measuredFrames = 0, slowFrames = 0, clearWindows = 0, recoverAfter = 0;
  const sceneLevels = ['ultra','high','medium','low','low','low'];
  function applyDetail() {
    const scene = compatibilityGraphics ? 'low' : sceneLevels[level];
    const sharp=!compatibilityGraphics && settings.sharpness==='sharp';
    const scale=compatibilityGraphics ? .68 : settings.adaptive ? [1,1,1,1,.82,.68][level] : 1;
    world?.setQuality(scene,scale,sharp);
    const detail = compatibilityGraphics || level>=4 && !sharp ? 'Low · reduced render resolution' : scene[0].toUpperCase()+scene.slice(1);
    const ratio=el('scene').dataset.renderRatio;
    el('performance-status').textContent = 'Current detail · '+detail+(ratio ? ' · '+ratio+'× resolution' : '');
    dirty = true;
  }
  function syncDetail() {
    const selection = settings.quality+settings.adaptive+settings.sharpness+settings.frameTarget;
    if (selection === detailSetting) return;
    detailSetting = selection;
    requestedLevel = sceneLevels.indexOf(settings.quality);
    level = settings.adaptive ? Math.max(settings.quality==='ultra' ? 1 : 2,requestedLevel) : requestedLevel;
    measured = measuredFrames = slowFrames = clearWindows = recoverAfter = 0;
    framePacer.reset();
    applyDetail();
  }
  function tuneDetail(now, interval) {
    if (compatibilityGraphics || !settings.adaptive || !ride.active || document.hidden || interval<=0) return;
    const capped=settings.frameTarget==='30';
    interval=Math.min(interval,250);
    measured += interval;
    measuredFrames++;
    if (interval>(capped ? 40 : 24)) slowFrames++;
    if (measured<2200) return;
    const average = measured/measuredFrames, missed = slowFrames/measuredFrames;
    measured = measuredFrames = slowFrames = 0;
    if (average>(capped ? 37 : 25) || missed>(capped ? .05 : .3)) {
      clearWindows = 0;
      if (level<(capped && settings.sharpness!=='sharp' ? 5 : 4)) {
        level++;
        recoverAfter = now+(capped ? 45000 : 22000);
        applyDetail();
      }
    } else if (average<(capped ? 34.5 : 18.8) && missed<(capped ? .03 : .06)) {
      clearWindows++;
      if (clearWindows>=4 && level>requestedLevel && now>=recoverAfter) {
        level--;
        clearWindows = 0;
        applyDetail();
      }
    } else {
      clearWindows = 0;
    }
  }

  const scoreKey = 'ridge-ride-courier-best-full-pass-v1';
  const savedCourierScore = load(scoreKey);
  const bestCourierScores = {
    easy: Number(savedCourierScore?.easy) || 0,
    standard: Number(savedCourierScore?.standard ?? savedCourierScore) || 0,
    hard: Number(savedCourierScore?.hard) || 0
  };
  const groupMeetingDistance = HillsideRoute.distanceAtStation(courierFork.meet);
  let courier = null, heist = null, outbreak = null, mapped = false, reverseMap = true;
  let outbreakMessageUntil=0, outbreakSpeech=null;
  let bearEncounter = new BearChase();
  const currentRoute = () => earth?.route ?? (mapped ? (reverseMap ? ReverseSeminoleRoute : SeminoleRoute) : (outbreak?.branch ?? courier?.branch) === 'hill' ? HillsideRoute : Route);
  earthRoutes.setBuiltins([
    {id:'granite',name:'Original Granite Pass',map:'classic',kind:'course',distance:Route.length,ascent:()=>profileAscent(Route,Route.length)},
    {id:'seminole',name:'Seminole Cyclists Signature Saturday',map:'seminole',area:'Central Florida',kind:'loop',distance:SeminoleRoute.length,
      ascent:()=>profileAscent(reverseMap ? ReverseSeminoleRoute : SeminoleRoute,SeminoleRoute.length)},
    // Featured Central Florida rides open in the map like a saved route.
    ...(typeof featuredRoutes!=='undefined' ? featuredRoutes : []).map(route=>({...route,map:'earth',area:route.place,ascent:()=>null}))
  ]);
  const sprintKey = 'ridge-ride-sprints-v1';
  const sprints = new SprintTiming(load(sprintKey),value=>save(sprintKey,value));
  let announcedSprint = null;
  const sprintRacers = new SprintRacers();
  const lineupKey = 'ridge-ride-sprint-lineup-v1', savedLineup=load(lineupKey);
  const profileKey='ridge-ride-profile-v1', riderProfile=load(profileKey);
  const profileDialog=el('rider-profile');
  const ftpInput=el('profile-ftp');
  let riderFtp=[riderProfile?.ftp,savedSettings?.heistFtp].find(value=>
    Number.isInteger(value) && value>=Number(ftpInput.min) && value<=Number(ftpInput.max)) ?? 180;
  const maxHrInput=el('profile-max-hr');
  const validMaxHr=value=>Number.isInteger(value) && value>=120 && value<=230;
  let riderMaxHr=validMaxHr(riderProfile?.maxHr) ? riderProfile.maxHr : null;
  let profileDraft=null;
  const lineupCount=el('sprint-opponent-count'), lineupName=el('sprint-player-name');
  const validEffort=effort=>Number.isFinite(effort) && effort>=1 && effort<=15;
  let sprintLineup={
    count:Number.isInteger(savedLineup?.count) ? range(savedLineup.count,0,4) : 0,
    name:[riderProfile?.name,savedLineup?.name].find(name=>typeof name==='string' && name.trim())?.trim().slice(0,32) || '',
    efforts:sprintRiderProfiles.map((profile,i)=>validEffort(savedLineup?.efforts?.[i]) ? savedLineup.efforts[i] : profile.effort)
  };
  lineupName.value=sprintLineup.name;
  function paintRiderProfile() {
    // No name yet (a new device or a new rider): just "Rider profile", no initials.
    const name=sprintLineup.name;
    el('profile-short-name').textContent=name || 'Rider profile';
    el('profile-initials').textContent=name ? name.split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase() : '';
    el('profile-initials').hidden=!name;
  }
  paintRiderProfile();
  el('profile-open').addEventListener('click',()=>{
    el('profile-name').value=sprintLineup.name;
    ftpInput.value=riderFtp;
    maxHrInput.value=riderMaxHr ?? '';
    profileDraft={mass:settings.mass,units:settings.units};
    profileDialog.showModal();
  });
  profileDialog.addEventListener('close',()=>{
    profileDraft=null;
    syncProfileWeight(settings);
  });
  el('profile-form').addEventListener('submit',event=>{
    if (event.submitter?.value!=='save' || !profileDraft) return;
    const field=el('profile-name'), name=field.value.trim();
    if (!name) {
      event.preventDefault();
      field.value='';
      field.reportValidity();
      return;
    }
    sprintLineup={...sprintLineup,name};
    lineupName.value=name;
    settings.mass=profileDraft.mass;
    settings.units=profileDraft.units;
    riderFtp=ftpInput.valueAsNumber;
    riderMaxHr=validMaxHr(maxHrInput.valueAsNumber) ? maxHrInput.valueAsNumber : null;
    window.ridgeCoach?.recordFtp(riderFtp);
    if (heist && !ride.time) heist=newHeist();
    if (outbreak && !ride.time) reset();
    syncSettings();
    if (finishSummary) paintFinishSummary();
    save('ridge-ride-settings-v2',settings);
    save(profileKey,{name,ftp:riderFtp,...(riderMaxHr ? {maxHr:riderMaxHr} : {})});
    paintRiderProfile();
  });
  lineupCount.value=String(sprintLineup.count);
  const lineupFields=sprintRiderProfiles.map((profile,i)=>{
    const row=document.createElement('div'), label=document.createElement('label'), input=document.createElement('input');
    input.id='sprint-opponent-'+(i+1);
    input.type='number';
    input.min='1';
    input.max='15';
    input.step='.1';
    input.value=sprintLineup.efforts[i].toFixed(1);
    label.htmlFor=input.id;
    label.textContent=profile.name+' · W/kg';
    row.append(label,input);
    el('sprint-opponent-fields').append(row);
    return {row,input};
  });
  function showLineupFields() {
    lineupFields.forEach(({row,input},i)=>{
      row.hidden=i>=Number(lineupCount.value);
      input.disabled=row.hidden;
      input.required=!row.hidden;
    });
  }
  lineupCount.addEventListener('change',showLineupFields);
  showLineupFields();
  const lineupForm=el('sprint-lineup-form');
  function saveSprintLineup() {
    if (!lineupForm.checkValidity()) return;
    sprintLineup={
      count:Number(lineupCount.value),name:lineupName.value.trim().slice(0,32)||sprintLineup.name||'',
      efforts:lineupFields.map(({input},i)=>validEffort(input.valueAsNumber) ? input.valueAsNumber : sprintLineup.efforts[i])
    };
    lineupName.value=sprintLineup.name;
    const saved=save(lineupKey,sprintLineup);
    el('sprint-lineup-status').textContent=sprints.run
      ? 'Changes apply to the next sprint.'
      : saved ? 'Lineup saved for the next sprint.' : 'Lineup set for this session.';
    dirty=true;
  }
  lineupForm.addEventListener('change',saveSprintLineup);
  lineupForm.addEventListener('submit',event=>{
    event.preventDefault();
    saveSprintLineup();
  });
  const sprintSource = () => trainerInfo ? 'trainer' : 'simulator';
  const sprintFields = seminoleSprints.map(segment=>{
    const row=document.createElement('div'), label=document.createElement('label');
    const input=document.createElement('input'), best=document.createElement('small');
    input.id='sprint-target-'+segment.id;
    input.placeholder='Personal best';
    const saved=sprints.targets[segment.id];
    if (Number.isFinite(saved)) input.value=sprintClock(saved);
    label.htmlFor=input.id;
    label.textContent=segment.name;
    row.append(label,input,best);
    el('sprint-fields').append(row);
    input.addEventListener('input',()=>input.setCustomValidity(''));
    return {segment,input,best};
  });
  function syncSprintBest() {
    for (const {segment,best} of sprintFields) {
      const time=sprints.best(segment,sprintSource())?.at(-1);
      best.textContent=(trainerInfo ? 'Trainer best · ' : 'Simulator best · ')+(time ? sprintClock(time) : '—');
    }
  }
  el('sprint-targets').addEventListener('submit',event=>{
    event.preventDefault();
    const targets={};
    for (const {segment,input} of sprintFields) {
      const time=sprintTarget(input.value);
      if (Number.isNaN(time)) {
        input.setCustomValidity('Use a time between 5 seconds and 30 minutes.');
        input.reportValidity();
        return;
      }
      if (time!==null) targets[segment.id]=time;
    }
    sprints.targets=targets;
    el('sprint-settings-status').textContent=sprints.save() ? 'Sprint targets saved.' : 'Targets set for this session.';
    dirty=true;
  });
  const freeRide = () => !courier && !heist && !outbreak && !selectedWorkout;
  const lapTime = () => ride.time - lapStartedAt;
  const sagDistance = () => reverseMap ? reverseSeminoleDistance(elCheapoSagDistance) : elCheapoSagDistance;
  const canScrub = () => freeRide() && !earth && !trainerInfo && !userConnecting();
  const recordKey = () => (mapped ? (reverseMap ? 'seminole-reverse-' : 'seminole-') : '') + (trainerInfo ? 'trainer' : 'simulator');
  const ridePoint = (route = currentRoute()) => route.at(heist ? ride.distance % route.length : ride.distance);
  const finalStop = courierStops.at(-1).station;
  const courseLength = (route) => courier && !courier.deliveredAll ? route.distanceAtStation(finalStop) : route.length;
  function sharedPacerDistance(point, route) {
    const detached = route !== pack.route
      && (onCourierBypass(route,point.station) || onCourierBypass(pack.route,point.station));
    return detached ? null : pack.route.distanceAtStation(point.station);
  }
  function majorDistance(metres) {
    return (metres / units().majorMetres).toFixed(2);
  }
  function formatDistance(metres) {
    const unit = units();
    const smallDistance = settings.units === 'imperial' ? 0.1 * unit.majorMetres : 1000;
    return metres < smallDistance ? `${Math.round(metres * unit.heightFactor)} ${unit.height}` : `${majorDistance(metres)} ${unit.distance}`;
  }
  function formatTime(time) {
    const seconds = Math.floor(time);
    const minutes = Math.floor(seconds / 60);
    const tail = ':' + String(seconds % 60).padStart(2,'0');
    return minutes < 60 ? minutes + tail : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2,'0') + tail;
  }

  const chart = el('profile'), immersiveChart = el('fullscreen-profile'), nearChart = el('near-profile');
  const positionInputs = [el('position'),el('fullscreen-position')];
  const elevationCache = new WeakMap();
  let ascent, courseVersion = 0, climbProfile = null;
  const vamWindow = [];
  function ascentRemaining(route,distance) {
    if (!climbProfile || climbProfile.route !== route) return null;
    const {length,steps,climbed} = climbProfile;
    const f = Math.min(steps,Math.max(0,distance / length * steps)), i = Math.floor(f);
    const done = climbed[i] + (i < steps ? (climbed[i + 1] - climbed[i]) * (f - i) : 0);
    return Math.max(0,climbed[steps] - done);
  }
  function profileAscent(route,length) {
    let sum=0,previous=route.at(0).y;
    for(let i=1;i<=189;i++){
      const height=route.at(i/189*length).y;
      sum+=Math.max(0,height-previous);
      previous=height;
    }
    return sum;
  }
  function sampleCourse() {
    if(earth){ascent=0;courseVersion++;return;}
    const route = currentRoute(), length = courseLength(route);
    for (const input of positionInputs) input.max = Math.ceil(length);
    ascent = profileAscent(route,length);
    // Finer cumulative climbing profile for "ascent to go" in the ride panel.
    const steps = Math.max(2,Math.min(4000,Math.ceil(length / 10)));
    const climbed = new Float32Array(steps + 1);
    let previous = route.at(0).y;
    for (let i = 1; i <= steps; i++) {
      const y = route.at(i / steps * length).y;
      climbed[i] = climbed[i - 1] + Math.max(0,y - previous);
      previous = y;
    }
    climbProfile = {route,length,steps,climbed};
    courseVersion++;
  }
  sampleCourse();

  function profileBackdrop(width,height,ratio,route,start,end,steps,canvas_clean=false) {
    const backdrop = document.createElement('canvas');
    backdrop.width = width;
    backdrop.height = height;
    const ctx = backdrop.getContext('2d'), span = end-start;
    const points = Array.from({length:steps+1},(_,i)=>route.at(start+span*i/steps));
    const heights = points.map(point=>point.y);
    const min = Math.min(...heights), max = Math.max(...heights);
    const padding = Math.max(2,(max-min)*.15);
    const xAt = distance => 4*ratio+(distance-start)/span*(width-8*ratio);
    const yAt = elevation => height-(elevation-min+padding)/(max-min+2*padding)*height;

    function band(from,to,color) {
      if (to<=start || from>=end) return;
      if (canvas_clean) color=color.slice(0,7)+'18';
      const a=xAt(Math.max(from,start)), b=xAt(Math.min(to,end));
      ctx.fillStyle = color;
      ctx.fillRect(a,0,b-a,height);
    }
    if (!mapped && !earth) {
      for (const cave of routeCaves) {
        if (!onCourierBypass(route,cave.start)) {
          band(route.distanceAtStation(cave.start),route.distanceAtStation(cave.end),'#88b5d037');
        }
      }
      if (!heist && settings.bearChallenge) {
        band(route.distanceAtStation(chaseZone.start),route.distanceAtStation(chaseZone.gate),'#d8966338');
      }
    }
    ctx.strokeStyle = canvas_clean ? 'transparent' : '#a0b9b22b';
    ctx.lineWidth = ratio;
    for (const fraction of (canvas_clean ? [] : [.25,.55,.87])) {
      ctx.beginPath();
      ctx.moveTo(0,fraction*height);
      ctx.lineTo(width,fraction*height);
      ctx.stroke();
    }
    const fill = ctx.createLinearGradient(xAt(start),0,xAt(end),0);
    points.forEach((point,i)=>{
      const slope=point.grade*100;
      const color=slope>=6 ? '#ee664fce' : slope>=3 ? '#f69d55c4'
        : slope>=1 ? '#f3cb65c0' : slope<=-2 ? '#61bfc5b0' : '#a8c86fa8';
      fill.addColorStop(i/steps,color);
    });
    ctx.beginPath();
    points.forEach(point=>ctx.lineTo(xAt(point.distance),yAt(point.y)));
    ctx.lineTo(xAt(end),height);
    ctx.lineTo(xAt(start),height);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.beginPath();
    points.forEach(point=>ctx.lineTo(xAt(point.distance),yAt(point.y)));
    ctx.strokeStyle = '#eef2d9';
    ctx.lineWidth = 1.25*ratio;
    ctx.stroke();

    function marker(distance,color) {
      if (distance<start || distance>end) return;
      ctx.fillStyle = color;
      ctx.fillRect(xAt(distance)-1.5*ratio,yAt(route.at(distance).y)-1.5*ratio,3*ratio,3*ratio);
    }
    if (mapped) {
      for (const [from,to] of seminoleData.bridges) {
        const middle=(from+to)/2;
        marker(reverseMap ? reverseSeminoleDistance(middle) : middle,'#7bddff');
      }
      marker(sagDistance(),'#ffd286');
      if (reverseMap) for (const segment of seminoleSprints) {
        marker(segment.start,'#d6ff76');
        marker(segment.finish,'#ffbd71');
      }
    }
    if (courier) {
      for (const stop of [courierDepot,...courierStops]) marker(route.distanceAtStation(stop.station),'#d6b379');
    }
    return {backdrop,xAt,yAt};
  }

  function drawProfile(canvas,route,point,start,end,detail=false) {
    if (!canvas.clientWidth || !canvas.clientHeight || end<=start) return;
    const ratio=Math.min(devicePixelRatio,2);
    const width=Math.max(1,Math.round(canvas.clientWidth*ratio)), height=Math.max(1,Math.round(canvas.clientHeight*ratio));
    const key=[courseVersion,route.key ?? '',width,height,ratio,start,end,settings.bearChallenge].join(',');
    let cached=elevationCache.get(canvas);
    if (cached?.key!==key) {
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
      }
      cached={key,...profileBackdrop(width,height,ratio,route,start,end,detail ? 84 : 190,canvas.id==='fullscreen-profile')};
      elevationCache.set(canvas,cached);
    }
    if (cached.distance===point.distance) return;
    cached.distance=point.distance;
    const ctx=canvas.getContext('2d'), x=cached.xAt(point.distance), y=cached.yAt(point.y);
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(cached.backdrop,0,0);
    ctx.beginPath();
    ctx.moveTo(x,0);
    ctx.lineTo(x,height);
    ctx.strokeStyle='#efffd49a';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,3.2*ratio,0,Math.PI*2);
    ctx.fillStyle='#cfff59';
    ctx.fill();
  }

  let overviewVisible = true;
  const overviewObserver = new IntersectionObserver(([entry])=>{
    overviewVisible=entry.isIntersecting;
    if (overviewVisible) dirty=true;
  });
  overviewObserver.observe(chart.closest('.profile'));
  new ResizeObserver(() => { dirty = true; }).observe(el('scene'));
  // Clean layout: nearby riders, top right, like a race list: gap, name, W/kg.
  let cleanRidersAt=0;
  function paintCleanRiders(list,point,earthRide,myWatts){
    const now=performance.now();
    if(now-cleanRidersAt<350)return;
    cleanRidersAt=now;
    let box=el('clean-riders');
    if(!box){
      box=document.createElement('section');box.id='clean-riders';box.className='clean-riders';box.setAttribute('aria-label','Nearby riders');
      box.innerHTML='<div class="cr-head"></div><ol></ol>';
      document.querySelector('.view').append(box);
    }
    const mass=Math.max(40,settings.mass || 75);
    const rows=[];
    for(const bot of list){
      if(bot.traffic || bot.visible===false)continue;
      let gap;
      if(earthRide){
        const pose=bot.path?.pose?.();
        if(!pose)continue;
        const dx=pose.x-point.x,dz=pose.z-point.z;
        gap=-(dx*Math.sin(point.yaw)+dz*Math.cos(point.yaw));
        if(Math.hypot(dx,dz)>2500)continue;
      }else{
        if(!Number.isFinite(bot.distance))continue;
        gap=bot.distance-point.distance;
      }
      let wkg=Number.isFinite(bot.effort) ? bot.effort : null;
      if(wkg===null && bot.groupId && typeof groupPower==='function' && Number.isFinite(bot.speed))
        wkg=groupPower(bot.speed,point.grade ?? 0,75,bot.targetSlot===0 ? 0 : .35)/75;
      rows.push({name:bot.name ?? 'Rider',gap,wkg,friend:Boolean(bot.friend),color:bot.friend ? bot.groupColor : null});
    }
    rows.push({name:'You',gap:0,wkg:Number.isFinite(myWatts) ? myWatts/mass : null,me:true});
    rows.sort((a,b)=>b.gap-a.gap);
    const meAt=rows.findIndex(row=>row.me);
    const shown=rows.slice(Math.max(0,Math.min(meAt-5,rows.length-11)),Math.max(0,Math.min(meAt-5,rows.length-11))+11);
    box.hidden=rows.length<2;
    box.querySelector('.cr-head').textContent=(rows.length-1)+(rows.length===2 ? ' rider' : ' riders')+' nearby';
    const unit=units();
    const fmt=gap=>{
      if(Math.abs(gap)<.5)return '—';
      const text=Math.abs(gap)>=500 ? (Math.abs(gap)/unit.majorMetres).toFixed(2)+unit.distance :
        Math.round(Math.abs(gap)*unit.heightFactor)+unit.height;
      return (gap>0 ? '+' : '−')+text;
    };
    box.querySelector('ol').replaceChildren(...shown.map(row=>{
      const li=document.createElement('li');
      if(row.me)li.className='me';
      if(row.friend)li.classList.add('friend');
      li.innerHTML='<span class="cr-gap"></span><span class="cr-name"></span><span class="cr-wkg"></span>';
      li.children[0].textContent=row.me ? '' : fmt(row.gap);
      li.children[1].textContent=row.name;
      li.children[2].textContent=Number.isFinite(row.wkg) ? row.wkg.toFixed(1) : '';
      return li;
    }));
  }
  function drawProfiles() {
    // Planned Central Florida and Granite routes draw their own elevation once it has loaded.
    const planned=earth && !earth.graph.uploaded ? earthGuidance.course(earth) : null;
    if(earth && !earth.graph.uploaded && !planned)return;
    const route=planned ?? earth?.graph.profile ?? currentRoute(),total=planned ? planned.length : courseLength(route);
    const remaining=earthGuidance.progress(earth)?.remaining;
    const point=earth ? route.at(remaining===undefined ? Math.min(total,earth.distance) : total-remaining) : ridePoint(route);
    if (overviewVisible && !document.fullscreenElement) drawProfile(chart,route,point,0,total);
    drawProfile(immersiveChart,route,point,0,total);
    if (!nearChart.clientWidth) return;
    const span=Math.min(total,units().majorMetres), shift=span/12;
    const start=range(Math.floor((point.distance-span*.25)/shift)*shift,0,total-span);
    const end=start+span;
    const label=majorDistance(start)+'–'+majorDistance(end)+' '+units().distance;
    if (el('near-profile-range').textContent!==label) el('near-profile-range').textContent=label;
    drawProfile(nearChart,route,point,start,end,true);
  }
  const profileResize = new ResizeObserver(drawProfiles);
  for (const canvas of [chart,immersiveChart,nearChart]) profileResize.observe(canvas);
  const rideView = document.querySelector('.view');
  let screenWakeLock = null;
  let wakeLockPending = false;
  async function syncScreenWakeLock() {
    if (document.hidden || document.body.dataset.screen!=='ride') {
      const lock = screenWakeLock;
      screenWakeLock = null;
      if (lock && !lock.released) await lock.release().catch(() => {});
      return;
    }
    if (!navigator.wakeLock || wakeLockPending || (screenWakeLock && !screenWakeLock.released)) return;
    wakeLockPending = true;
    try {
      screenWakeLock = await navigator.wakeLock.request('screen');
    } catch {
      return; // The browser or device can decline a screen wake lock.
    } finally {
      wakeLockPending = false;
    }
    if (document.hidden || document.body.dataset.screen!=='ride') void syncScreenWakeLock();
  }
  document.addEventListener('fullscreenchange', () => {
    void syncScreenWakeLock();
    drawProfiles();
    dirty = true;
  });

  function pacerEffort() {
    return settings.botMode === 'watts' ? settings.botWatts / PacerPack.riderMass : settings.botRatio;
  }

  function pacerCount() {
    if(useSpeedGroups() || groupMode==='solo' || raceEntry)return 0;
    if (pacelineCount()) return inGranite() && mountainPacer ? 1 : 0;
    const configured = Number(settings.botCount);
    if(inGranite() && mountainPacer)return Math.max(1,configured);
    if (outbreak) return Math.max(configured,outbreak.branch==='hill' ? 2 : 1);
    if (!courier) return sprintRegroup() ? configured || 3 : configured;
    return courier.branch === 'hill' ? configured || 3 : 0;
  }

  // The old fixed-power bot line is retired: Traditional Paceline now runs on the group engine.
  const pacelineCount = () => 0;
  const sprintRegroup = () => mapped && reverseMap && !useSpeedGroups() && !pacelineCount() && settings.groupRide==='regroup';
  const sprintAt = distance => !benchmarkPage && !selectedWorkout && mapped && reverseMap && seminoleSprints.find(segment=>distance>=segment.start && distance<segment.finish);
  const helperCount = () => useSpeedGroups() || groupMode==='solo' || raceEntry || pacelineCount() ? 0 : Number(settings.helperCount);
  function currentWarmup(){
    if(benchmarkPage || groupSettings.warmupMode==='none' || !(useSpeedGroups() || pacelineCount() || pacerCount()))return null;
    // The group waits at the start line; once the rider has rolled away it keeps an easy pace.
    const rolling=ride.travelled>25;
    return groupSettings.warmupMode==='time' ? pacerWarmupProgress(ride.time,groupSettings.warmupMinutes*60,rolling) :
      pacerWarmupProgress(ride.travelled,groupSettings.warmupMetres,rolling);
  }
  function syncWarmupControls(){
    const mode=groupSettings.warmupMode,unit=units();
    el('pacer-warmup-options').hidden=groupMode==='solo';
    el('pacer-warmup-mode').value=mode;
    el('pacer-warmup-time').hidden=mode!=='time';
    el('pacer-warmup-length').hidden=mode!=='distance';
    el('pacer-warmup-unit').textContent=unit.distance;
    el('pacer-warmup-minutes').value=groupSettings.warmupMinutes;
    const distance=el('pacer-warmup-distance');
    distance.min=(100/unit.majorMetres).toFixed(3);
    distance.max=(50000/unit.majorMetres).toFixed(3);
    distance.value=Number((groupSettings.warmupMetres/unit.majorMetres).toFixed(3));
  }
  const inGranite = () => Boolean(earth?.graph.granite);
  const earthDensity = () => benchmarkPage ? 'busy' : storyRide || selectedWorkout?.story ? 'off' : raceEntry ? 'off' : inGranite() ? graniteUI.traffic() : earthUI.population();
  const pacerOffsets = [0,-.3,.3,-.6,.6,-.9,.9,1.2];
  const defaultPacerTarget = i => range(Math.round((pacerEffort()+pacerOffsets[i])*10)/10,1,9);
  const targetEfforts = () => pacerTargets.map((value,i) => i===0 && inGranite() && mountainPacer ? mountainPacer : value ?? defaultPacerTarget(i));
  const rideLane = () => helperCount() || passing ? -.8 : PacerPack.lane;
  const pullsKey='ridge-ride-paceline-pulls-v1';
  const savedPulls=load(pullsKey);
  const pullRanges={seconds:[5,300,20],distances:[35,4000,220]};
  const pullValues=Object.fromEntries(Object.entries(pullRanges).map(([key,[min,max,initial]])=>[
    key,Array.from({length:9},(_,i)=>{
      const value=savedPulls?.[key]?.[i];
      return Number.isFinite(value) ? range(value,min,max) : initial;
    })
  ]));
  pullValues.modes=Array.from({length:9},(_,i)=>savedPulls?.modes?.[i]==='distance' ? 'distance' : 'time');
  const pullMode = i => settings.pacelineMode==='mixed' ? pullValues.modes[i] : settings.pacelineMode;
  const pullInputs=Array.from({length:9},(_,i)=>{
    const row=document.createElement('div'), label=document.createElement('label');
    const name=document.createElement('span'), input=document.createElement('input'), mode=document.createElement('select');
    mode.add(new Option('Time','time'));
    mode.add(new Option('Distance','distance'));
    mode.setAttribute('aria-label',(i ? 'Bot '+i : 'Your')+' pull type');
    mode.addEventListener('change',()=>{
      pullValues.modes[i]=mode.value;
      save(pullsKey,pullValues);
      syncPacelineSettings();
    });
    input.type='number';
    input.step='1';
    input.addEventListener('change',()=>{
      const key=pullMode(i)==='distance' ? 'distances' : 'seconds';
      const factor=key==='distances' ? units().heightFactor : 1;
      const [min,max]=pullRanges[key];
      if (Number.isFinite(input.valueAsNumber)) pullValues[key][i]=range(input.valueAsNumber/factor,min,max);
      input.value=Math.round(pullValues[key][i]*factor);
      save(pullsKey,pullValues);
    });
    label.append(name,input);
    row.append(label,mode);
    el('paceline-pull-list').append(row);
    return {row,name,input,mode};
  });
  function syncPacelineSettings() {
    const count=pacelineCount(), random=settings.pacelineMode==='random', mixed=settings.pacelineMode==='mixed';
    el('paceline-control').hidden=true;
    // Ride settings only shows the bot panel when bots are part of the ride.
    el('regroup').closest('section').hidden=useSpeedGroups() || groupMode==='solo';
    el('pacelineCount').options[0].disabled=groupMode==='traditional';
    el('paceline-settings').hidden=count===0;
    el('regular-bots').hidden=count>0 || useSpeedGroups() || groupMode==='solo';
    el('group-ride-control').hidden=!mapped || !reverseMap || count>0 || useSpeedGroups() || groupMode==='solo';
    el('paceline-random-note').hidden=!random;
    el('paceline-effort-value').textContent=settings.pacelineEffort.toFixed(1)+' W/kg';
    pullInputs.forEach(({row,name,input,mode},i)=>{
      const distance=pullMode(i)==='distance';
      const key=distance ? 'distances' : 'seconds', factor=distance ? units().heightFactor : 1;
      const [min,max]=pullRanges[key];
      row.hidden=random || i>count;
      mode.hidden=!mixed;
      mode.value=pullValues.modes[i];
      name.textContent=(i ? 'Bot '+i : 'Your pull')+' ('+(distance ? units().height : 's')+')';
      input.min=Math.ceil(min*factor);
      input.max=Math.floor(max*factor);
      if (document.activeElement!==input) input.value=range(Math.round(pullValues[key][i]*factor),Number(input.min),Number(input.max));
    });
    if (paceline.bots.length!==count) paceline.clear();
  }
  const targetInputs = pacerTargets.map((_, i) => {
    const label = document.createElement('label');
    label.textContent = `Pacer ${i+1} · W/kg`;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '9';
    input.step = '.1';
    input.addEventListener('change', () => {
      pacerTargets[i] = input.value === '' ? null : range(Math.round(Number(input.value)*10)/10,1,9);
      save(pacerTargetsKey,pacerTargets);
      input.value = (pacerTargets[i] ?? defaultPacerTarget(i)).toFixed(1);
      syncPacers();
      dirty = true;
    });
    label.appendChild(input);
    el('pacer-target-list').appendChild(label);
    return input;
  });

  function syncPacers() {
    syncPacelineSettings();
    const count = pacerCount();
    el('bot-count-default').textContent = courier || sprintRegroup() ? 'Auto · 3 riders' : '0 · Off';
    const wattsMode = settings.botMode === 'watts';
    const station = ridePoint().station;
    const distance = courier?.groupWaiting ? groupMeetingDistance - PacerPack.firstGap : pack.route.distanceAtStation(station);
    if(earthRiders)earthRiders.configure(count,helperCount(),earthDensity(),ride.speed,targetEfforts(),pacelineCount());
    else pack.resize(count,distance,courier?.groupWaiting ? 0 : ride.speed);
    el('bot-ratio-control').hidden = wattsMode;
    el('bot-watts-control').hidden = !wattsMode;
    el('bot-ratio-value').textContent = settings.botRatio.toFixed(1) + ' W/kg';
    el('bot-watts-value').textContent = settings.botWatts + ' W';
    el('regroup').disabled = !pacelineCount() && (count === 0 || Boolean(courier?.groupWaiting));
    el('regroup').title=pacelineCount() ? 'Reform the paceline ahead of you' : 'Move target pacers back ahead';
    el('draft-status').hidden = Boolean(earth) || !pacelineCount() && count === 0 && helperCount() === 0;
    el('pacer-targets').hidden = count === 0;
    targetInputs.forEach((input,i) => {
      input.parentElement.hidden = i >= count;
      const climbing=i===0 && inGranite() && mountainPacer;
      input.disabled=Boolean(climbing);
      const name=(climbing ? 'Climbing pacer' : earth ? EarthRiders.names[i] : 'Pacer '+(i+1))+' · W/kg';
      if(input.parentElement.firstChild.nodeValue!==name)input.parentElement.firstChild.nodeValue=name;
      if (document.activeElement !== input) input.value = (climbing || pacerTargets[i] || defaultPacerTarget(i)).toFixed(1);
      input.placeholder = defaultPacerTarget(i).toFixed(1);
    });
    if (!ride.speed) playerLane = rideLane();
  }

  function syncProfileWeight(source) {
    const unit=unitSystems[source.units];
    el('units').value=source.units;
    massInput.min=Math.round(massMin*unit.weightFactor);
    massInput.max=Math.round(massMax*unit.weightFactor);
    massInput.value=Math.round(source.mass*unit.weightFactor);
    const value=massInput.value+' '+unit.weight;
    massInput.setAttribute('aria-valuetext',value);
    el('mass-val').textContent=value;
  }
  function syncSettings() {
    syncWarmupControls();
    for (const key of Object.keys(settings)) {
      const input = el(key);
      if (key === 'mass' || key==='units') continue;
      if (input.type === 'checkbox') input.checked = settings[key];
      else input.value = settings[key];
    }
    const unit = units();
    graniteUI.syncUnits(settings.units);
    syncProfileWeight(profileDraft ?? settings);
    el('power-val').textContent = `${settings.power} W · ${(settings.power / settings.mass).toFixed(2)} W/kg`;
    for (const label of document.querySelectorAll('[data-unit]')) label.textContent = unit[label.dataset.unit];
    const lengthLabel = earth?.itinerary ? majorDistance(earth.itinerary.distance)+' '+unit.distance :
      earth ? 'Open exploration' : `${majorDistance(courseLength(currentRoute()))} ${unit.distance}`;
    el('route-length').textContent = (inGranite() || earth?.graph.uploaded) && earth.itinerary ?
      majorDistance(earth.itinerary.distance)+' '+unit.distance+' · '+Math.round(earth.itinerary.ascent*unit.heightFactor)+' '+unit.height+' ascent' :
      inGranite() ? 'Connected roads · Free ride' : earth?.itinerary ? majorDistance(earth.itinerary.distance)+' '+unit.distance :
      earth ? (earth.graph.index ? 'Central Florida · Open exploration' : 'DeBary · Open exploration') : `${lengthLabel} · ${Math.round(ascent * unit.heightFactor)} ${unit.height} ascent`;
    el('setup-route-stats').textContent=el('route-length').textContent;
    el('end-dist').textContent = lengthLabel;
    el('cadence-val').textContent = `${settings.cadence} rpm`;
    el('fov-val').textContent = `${settings.fov}°`;
    el('trainerDifficulty-val').textContent = `${settings.trainerDifficulty}%`;
    el('autoPauseDelay-val').textContent = settings.autoPauseDelay+' s';
    el('autoPauseDelay').disabled=!settings.autoPause;
    el('heist-ftp-value').textContent = riderFtp + ' W';
    syncArcadeDifficulty();
    document.querySelector('.view').dataset.camera = settings.camera;
    world?.setLighting(worldLight());
    world?.setJerseyColor?.(settings.jerseyColor);
    syncDetail();
    syncPacers();
    el('courier-difficulty-hint').textContent = courierDifficulties[settings.courierDifficulty].hint;
    dirty = true;
  }
  function setSetting(key, value) {
    settings[key] = value;
    syncSettings();
    if (key === 'units' && finishSummary) paintFinishSummary();
    save('ridge-ride-settings-v2', settings);
  }
  for (const key of Object.keys(settings)) {
    const input = el(key);
    input.addEventListener('input', () => {
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      if (profileDraft && (key==='mass' || key==='units')) {
        if (key==='mass') profileDraft.mass=range(value/unitSystems[profileDraft.units].weightFactor,massMin,massMax);
        else profileDraft.units=value;
        syncProfileWeight(profileDraft);
        return;
      }
      const canonical = key === 'mass' ? range(value / units().weightFactor, massMin, massMax) : value;
      setSetting(key, canonical);
      if (key === 'rideAudio' && value && ride.active) enableRideAudio();
      if (key === 'courierDifficulty' && courier) reset();
      if (key === 'bearChallenge' && ride.crashAge === null) bearEncounter = new BearChase(Boolean(courier));
    });
  }
  presets.forEach(button => button.addEventListener('click', () => setSetting('power', Number(button.dataset.power))));
  el('defaults').addEventListener('click', () => {
    for (const key of ['camera', 'lighting', 'weather', 'fov', 'quality', 'sharpness', 'adaptive', 'frameTarget', 'rate', 'ghost', 'rideAudio']) settings[key] = defaults[key];
    syncSettings();
    save('ridge-ride-settings-v2', settings);
  });
  syncSettings();

  function trainerSample(now) {
    const point = ridePoint();
    return {
      distance: outbreak?.trainingDistance ?? ride.travelled,
      speed: ride.speed,
      elevation: earth ? point.elevation : point.y,
      ...(earth ? earth.graph.coordinates(point.x,point.z) : mapped ? seminoleCoordinates(point) : {}),
      ascent: ride.ascent,
      descent: ride.descent,
      power: hasFreshPower(now) ? livePower : null,
      cadence: rideCadence(now),
      heartRate: sensorReading('heart',now) ?? (now - heartRateReceivedAt < 5000 ? heartRate : null)
    };
  }

  function syncExport() {
    const recording = workout?.activeSince != null;
    el('export-controls').hidden = false;
    el('download-ride').disabled = recording || !recentFit;
    el('finish-download').hidden = !trainerInfo || recentFit?.startedAt !== workout?.startedAt || !recentFit;
    el('finish-download').disabled = recording;
    el('heist-download').hidden = el('finish-download').hidden;
    el('heist-download').disabled = recording;
    el('finish-strava').hidden = el('finish-download').hidden || recording;
    el('heist-strava').hidden = el('heist-download').hidden || recording;
    el('options-strava').hidden = !recentFit || recording;
    const status = el('export-status');
    if (recording) {
      const mode = mapped || earth && !inGranite() ? 'Recording route GPS, elevation and trainer data.' : 'Recording trainer data.';
      const hasBackup = recentFit?.startedAt === workout.startedAt;
      const backup = hasBackup ? (fitStored ? ' Local backup saved.' : ' Browser backup unavailable.') : '';
      status.textContent = mode + backup + ' Pause or finish to download.';
    } else if (recentFit) {
      const name = recentFit.earth ? 'Earth virtual ride GPS FIT' : recentFit.gps ? 'Seminole virtual ride GPS FIT' : 'Indoor trainer FIT';
      status.textContent = name + (recentFit.checkpoint ? ' backup recovered.' : ' ready to download.')
        + (fitStored ? '' : ' Browser backup unavailable. Download before closing the tab.');
    } else if (mapped || earth && !inGranite()) {
      status.textContent = trainerInfo ? 'Start riding to record a GPS FIT for Strava.'
        : 'Connect a smart trainer to record a GPS FIT.';
    } else {
      status.textContent = trainerInfo ? 'Start riding to record an indoor FIT.'
        : 'Connect a smart trainer to record a FIT file.';
    }
  }

  function saveWorkout(recording, checkpoint = false) {
    if (!recording.exportable) return;
    const file = encodeIndoorFit(recording);
    let binary = '';
    for (const byte of file) binary += String.fromCharCode(byte);
    const gps = Number.isFinite(recording.summarySample.latitude);
    const date = new Date(recording.startedAt).toISOString().slice(0,19).replaceAll(':','-');
    recentFit = {name: (recording.earth ? 'Ridge Ride Earth ' : gps ? 'Ridge Ride Seminole Virtual ' : 'Ridge Ride Indoor ') + date + 'Z.fit',
      data: btoa(binary), gps, earth:recording.earth===true,checkpoint,startedAt:recording.startedAt};
    fitStored = save(exportKey,recentFit);
  }

  function pauseWorkout(now = performance.now()) {
    if (!workout?.pause(now, trainerSample(now))) return;
    saveWorkout(workout);
  }

  el('download-ride').addEventListener('click', () => {
    if (!recentFit || workout?.activeSince != null) return;
    try {
      saveFitDownload(recentFit.name, Uint8Array.from(atob(recentFit.data), c => c.charCodeAt(0)));
    } catch (error) {
      console.warn(error);
      el('export-status').textContent = 'Could not download this file. Record a new ride and try again.';
    }
  });
  el('finish-download').addEventListener('click', () => el('download-ride').click());
  el('heist-download').addEventListener('click', () => el('download-ride').click());
  for(const id of ['options-strava','finish-strava','heist-strava','saved-ride-strava']){
    el(id).addEventListener('click',event=>{
      if(!recentFit || workout?.activeSince!=null){event.preventDefault();return;}
      el('download-ride').click();
    });
  }

  function updateMode() {
    const active = Boolean(courier);
    const interval = Boolean(heist);
    const outbreakMode=Boolean(outbreak);
    el('route-map').value = mapped ? 'seminole' : 'granite';
    el('route-map').disabled=active || interval || outbreakMode || Boolean(earth);
    const image=el('setup-route-image'), file=earth && !inGranite() ? 'home-img/clermont-hills.webp' : mapped ? 'home-img/seminole.webp' : 'home-img/granite.webp';
    if (image.getAttribute('src')!==file) image.src=file;
    image.alt=earth && !inGranite() ? 'A Central Florida street in Ridge Rider Earth' : mapped ? 'The Seminole route beside Lake Monroe' : 'The road through Granite Pass';
    el('setup-route-region').textContent=inGranite() ? 'Granite Pass World' :
      earth?.graph.uploaded ? 'Ridge Rider Earth · Uploaded route' :
      earth ? (earth.graph.index ? 'Ridge Rider Earth · Central Florida' : 'Ridge Rider Earth · DeBary') :
      mapped ? 'Central Florida' : 'Alpine route';
    el('setup-route-region').dataset.routeName=earth?.itinerary?.name ?? (inGranite() ? 'Granite Pass World' : earth?.itinerary ? 'Planned Earth ride' : '');
    document.querySelector('.view').dataset.mapped = String(mapped);
    document.querySelector('.view').dataset.earth=String(Boolean(earth));
    document.querySelector('.view').dataset.uploaded=String(Boolean(earth?.graph.uploaded));
    if(!earth?.itinerary)document.querySelector('.view').dataset.earthRoute='false';
    el('earth-hud').hidden=!earth;
    el('earth-hud').toggleAttribute('data-granite',inGranite());
    el('granite-map-open').hidden=!inGranite();
    el('granite-live-follow-label').hidden=!inGranite();
    el('earth-auto-turns').closest('label').hidden=inGranite();
    el('seminole-turn').hidden = !mapped;
    el('seminole-direction-control').hidden = !mapped;
    el('seminole-direction').value = reverseMap ? 'reverse' : 'gpx';
    syncSeminoleStart();
    el('sprint-settings').hidden = !mapped || !reverseMap;
    el('sprint-lineup').hidden = !mapped || !reverseMap;
    el('group-ride-control').hidden = !mapped || !reverseMap || Boolean(pacelineCount()) || useSpeedGroups();
    syncSprintBest();
    el('seminole-profile').hidden = !mapped;
    el('seminole-credit').hidden = !mapped;
    el('bearChallenge').closest('label').hidden = mapped || outbreakMode || Boolean(earth);
    document.querySelector('.view').dataset.courier = String(active);
    document.querySelector('.view').dataset.heist = String(interval);
    document.querySelector('.view').dataset.outbreak=String(outbreakMode);
    const free=!active && !interval && !outbreakMode && !selectedWorkout;
    const groupActive=free && ['traditional','speed','saturday'].includes(groupMode) && !bucketTraining.enabled();
    el('mode-ride').setAttribute('aria-pressed',String(!groupActive && free && !earth && !bucketTraining.enabled()));
    el('mode-earth').setAttribute('aria-pressed',String(!groupActive && Boolean(earth) && !inGranite()));
    el('mode-granite').setAttribute('aria-pressed',String(!groupActive && inGranite()));
    const powerLine=useSpeedGroups() && groupSettings.pace==='power';
    el('mode-traditional').setAttribute('aria-pressed',String(groupActive && powerLine));
    el('mode-group').setAttribute('aria-pressed',String(groupActive && useSpeedGroups() && !powerLine));
    el('pace-mode').value=useSpeedGroups() ? (powerLine ? 'traditional' : clubRide() ? 'club' : 'group') : groupMode ?? '';
    el('pace-mode-help').textContent=paceModeHelp[el('pace-mode').value] ?? '';
    el('groups-layout-control').hidden=!useSpeedGroups() || powerLine || clubRide();
    el('groups-layout').value=groupMode==='saturday' ? 'multiple' : 'single';
    el('group-paceline-options').hidden=!groupMode || groupMode==='solo';
    el('group-paceline-options').textContent=powerLine ? 'Paceline settings' : clubRide() ? 'Saturday Ride settings' : useSpeedGroups() ? 'Group ride settings' : 'Pacer settings';
    for(const id of ['earth-pacers','earth-helpers'])el(id).closest('label').hidden=useSpeedGroups() || groupMode==='solo' || groupMode==='traditional';
    el('earth-paceline').closest('label').hidden=Boolean(groupMode);
    el('granite-climb-pacer').hidden=useSpeedGroups() || groupMode==='solo';
    el('granite-climb-pacer').previousElementSibling.hidden=el('granite-climb-pacer').hidden;
    groupUI.setup(groupMode);
    syncWarmupControls();
    el('mode-buckets').setAttribute('aria-pressed',String(free && bucketTraining.enabled()));
    el('buckets-hud-option').hidden=!free;
    el('workout-open').setAttribute('aria-pressed',String(Boolean(selectedWorkout)));
    el('open-ride').textContent=selectedWorkout ? 'Ride workout' : 'Ride';
    el('mode-courier').setAttribute('aria-pressed',String(active));
    el('mode-heist').setAttribute('aria-pressed',String(interval));
    el('mode-outbreak').setAttribute('aria-pressed',String(outbreakMode));
    el('outbreak-hud').hidden=!outbreakMode;
    el('outbreak-options').hidden=!outbreakMode;
    if (outbreakMode) syncOutbreakBest();
    el('heist-hud').hidden = !interval;
    el('heist-setup').hidden = !interval;
    el('courier-hud').hidden = !active;
    el('courier-difficulty-control').hidden = !active;
    syncPreviewControls();
    document.querySelector('.route-title h1').textContent = inGranite() ? earth.itinerary?.name ?? 'Granite Pass World' :
      mapped ? 'Seminole Cyclists Signature Saturday' : outbreakMode ? 'Zombie Outbreak' : interval ? 'Teddy Heist' : active ? 'Granite Courier' : 'Granite Pass';
    document.querySelector('.route-title small').textContent = mapped ? (reverseMap ? 'Central Florida · Saturday direction' : 'Central Florida · GPX direction') : interval ? 'Interval workout' : active ? 'Arcade delivery' : 'Alpine route';
  }

  function selectRoad(branch) {
    if (!courier || ride.crashAge !== null) return;
    const station = currentRoute().at(ride.distance).station;
    const previousBranch = courier.branch;
    if (!courier.choose(branch,station)) return;
    if (previousBranch !== branch) pack.reset(0,0);
    ride.distance = currentRoute().distanceAtStation(station);
    speedGroup?.retarget(currentRoute());
    sampleCourse();
    syncSettings();
    paintCourier(currentRoute().at(ride.distance));
  }


  const outbreakOptionIds=['difficulty','profile','duration','warmup','cooldown','branch','auto','voice'];
  const outbreakSettingsKey='ridge-ride-outbreak-options-v1';
  const outbreakRecordKey='ridge-ride-outbreak-records-v1';
  const savedOutbreak=load(outbreakSettingsKey) ?? {};
  const outbreakRecords=load(outbreakRecordKey) ?? {};
  for (const id of outbreakOptionIds) {
    const input=el('outbreak-'+id), value=id==='difficulty' ? ftpArcadeLevel(savedOutbreak[id]) : savedOutbreak[id];
    if (input.type==='checkbox' && typeof value==='boolean') input.checked=value;
    if (input.type==='number' && Number.isInteger(value)) input.value=range(value,0,15);
    if (input.tagName==='SELECT' && [...input.options].some(option=>option.value===value)) input.value=value;
    input.addEventListener('change',()=>{
      if (input.type==='number') input.value=range(Math.round(Number(input.value)||0),0,15);
      save(outbreakSettingsKey,Object.fromEntries(outbreakOptionIds.map(key=>{
        const option=el('outbreak-'+key);
        return [key,option.type==='checkbox' ? option.checked : option.type==='number' ? option.valueAsNumber : option.value];
      })));
      if (id==='voice' && !input.checked) cancelOutbreakSpeech();
      if (id==='auto' && outbreak) outbreak.auto=input.checked;
      if (!['voice','auto'].includes(id) && outbreak && !ride.active && !ride.time) reset();
      syncArcadeDifficulty();
    });
  }
  const heistDifficulty=el('heist-difficulty');
  heistDifficulty.value=ftpArcadeLevel(load('ridge-ride-heist-difficulty-v1'));
  function newHeist(){return new HeistWorkout(riderFtp,heistDifficulty.value);}
  heistDifficulty.addEventListener('change',()=>{
    save('ridge-ride-heist-difficulty-v1',heistDifficulty.value);
    if(heist && !ride.active && !ride.time)reset();
    syncArcadeDifficulty();
  });
  el('arcade-level').addEventListener('change',event=>{
    const select=heist ? heistDifficulty : el('outbreak-difficulty');
    select.value=event.target.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  el('arcade-use-ftp').addEventListener('click',()=>{
    const profile=el('outbreak-profile');
    profile.value='chase';
    profile.dispatchEvent(new Event('change',{bubbles:true}));
  });
  function syncArcadeDifficulty(){
    el('arcade-level-picker').hidden=!(heist || outbreak);
    if(!heist && !outbreak)return;
    const selection=heist ? heistDifficulty.value : el('outbreak-difficulty').value;
    el('arcade-level').value=selection;
    const level=ftpArcadeLevels[selection];
    const profile=outbreak && outbreakProfiles[el('outbreak-profile').value];
    const peak=level.ratio*(outbreak ? outbreakEnemies.at(-1).effort : 1);
    const high=Math.min(peak,profile?.cap ?? Infinity);
    const low=Math.min(level.ratio,high);
    const text=Math.round(riderFtp*low)+(high>low ? '–'+Math.round(riderFtp*high) : '')+' W · '+level.seconds+' s chases · FTP '+riderFtp+' W';
    el('arcade-level-target').textContent=text+(high<peak ? ' · Training cap active' : '');
    el('arcade-use-ftp').hidden=high>=peak;
    if(heist)el('heist-plan').textContent=formatTime(heist.duration)+' · 4 × '+heist.level.seconds+' s chases at '+
      Math.round(heist.ftp*heist.level.ratio)+' W';
  }
  function newOutbreak() {
    if (benchmarkConfig?.scenario==='outbreak') {
      let seed=101;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      const run=new OutbreakRun(240,{difficulty:'medium',profile:'chase',branch:'hill',duration:Infinity,warmup:0,cooldown:0,auto:false,random},Route.extent);
      run.index=2;
      return run;
    }
    const value=id=>el('outbreak-'+id).value;
    return new OutbreakRun(riderFtp,{
      difficulty:value('difficulty'),profile:value('profile'),branch:value('branch'),
      duration:Number(value('duration'))*60 || Infinity,warmup:Number(value('warmup'))*60,
      cooldown:Number(value('cooldown'))*60,auto:el('outbreak-auto').checked
    },Route.extent);
  }

  function outbreakBest() {
    return outbreakRecords[(trainerInfo ? 'trainer' : 'simulator')+'-ftp-'+outbreak.options.difficulty];
  }
  function syncOutbreakBest() {
    const record=outbreakBest();
    el('outbreak-best').textContent=record ? 'Best score '+record.highScore+' · Longest '+formatTime(record.longest) : '';
  }
  function saveOutbreakResult() {
    const key=(trainerInfo ? 'trainer' : 'simulator')+'-ftp-'+outbreak.options.difficulty;
    const previous=outbreakRecords[key] ?? {};
    const won=outbreak.outcome==='survived';
    const candidates=[
      won && 'First Survivor', won && outbreak.lives===3 && 'Untouchable',
      outbreak.hordeEscapes>=3 && 'Horde Escape Artist', won && outbreak.lives===1 && 'Last Life Legend',
      won && outbreak.options.difficulty==='hard' && 'Hard Mode Survivor',
      won && outbreak.survival>=3600-.1 && 'Apocalypse Champion'
    ].filter(Boolean);
    const unlocked=candidates.filter(name=>!previous.achievements?.includes(name));
    outbreakRecords[key]={
      difficulty:outbreak.options.difficulty,longest:Math.max(previous.longest??0,outbreak.survival),
      highScore:Math.max(previous.highScore??0,outbreak.score),escapes:(previous.escapes??0)+outbreak.escapes,
      hordeEscapes:(previous.hordeEscapes??0)+outbreak.hordeEscapes,
      safeZones:(previous.safeZones??0)+outbreak.zones,collected:(previous.collected??0)+outbreak.collected,
      missions:(previous.missions??0)+Number(won),lives:outbreak.lives,
      achievements:[...(previous.achievements??[]),...unlocked]
    };
    save(outbreakRecordKey,outbreakRecords);
    el('outbreak-achievements').hidden=!unlocked.length;
    el('outbreak-achievements').textContent=unlocked.join(' · ');
    syncOutbreakBest();
  }

  function cancelOutbreakSpeech() {
    if (!outbreakSpeech) return;
    window.speechSynthesis.cancel();
    outbreakSpeech=null;
  }
  function outbreakEvents(now) {
    for (const {text,kind} of outbreak.drain()) {
      el('outbreak-message').textContent=text;
      outbreakMessageUntil=now+4200;
      if (settings.rideAudio) {
        const safe=kind==='safe', danger=kind==='warning' || kind==='caught';
        playTone(danger ? 'triangle' : 'sine',danger ? 390 : 645,safe ? 920 : 510,.041,.18);
        if (safe) playTone('sine',780,1070,.029,.29,.13);
      }
      if (el('outbreak-voice').checked && window.speechSynthesis && window.SpeechSynthesisUtterance) {
        cancelOutbreakSpeech();
        const cue=new SpeechSynthesisUtterance(text);
        cue.rate=1.03;
        cue.volume=.82;
        cue.onend=cue.onerror=()=>{ if (outbreakSpeech===cue) outbreakSpeech=null; };
        outbreakSpeech=cue;
        window.speechSynthesis.speak(cue);
      }
    }
  }
  function paintOutbreak(point,watts,rpm,bpm,now) {
    const hud=el('outbreak-hud');
    hud.dataset.phase=outbreak.phase;
    const label=(id,value)=>{const field=el('outbreak-'+id); if (field.textContent!==String(value)) field.textContent=value;};
    const measured=(value,unit)=>Number.isFinite(value) ? Math.round(value)+' '+unit : '—';
    label('objective',outbreak.outcome ? 'Run ended' : outbreak.objective);
    label('power',measured(watts,'W'));
    label('target',measured(outbreak.target,'W'));
    label('cadence',measured(rpm,'rpm'));
    label('heart',measured(bpm,'bpm'));
    label('elapsed',formatTime(outbreak.survival));
    label('speed',((outbreak.virtualSpeed ?? ride.speed)*units().speedFactor).toFixed(1)+' '+units().speed);
    label('distance','Arcade distance '+formatDistance(ride.travelled));
    label('lives',outbreak.lives+' / 3');
    label('score',outbreak.score);
    label('gap',outbreak.phase==='pursuit' && !outbreak.outcome ?
      formatDistance(Math.max(0,outbreak.gap))+' / '+formatDistance(OutbreakRun.escapeGap) : '—');
    const safe=outbreak.nextSafe(point.station), route=currentRoute();
    label('safe',safe ? formatDistance(Math.max(0,route.distanceAtStation(safe.station)+(safe.wrap ? route.length : 0)-point.distance)) : '—');
    label('countdown',formatTime(Math.ceil(outbreak.remaining)));
    el('outbreak-countdown').hidden=outbreak.remaining<=0 || Boolean(outbreak.outcome);
    const effects=Object.entries(outbreak.effects).map(([key,left])=>arcadePowerUps[key].name+(Number.isFinite(left) ? ' '+Math.ceil(left)+' s' : ' armed'));
    const held=outbreak.held && arcadePowerUps[outbreak.held].name;
    label('item',[held,...effects].filter(Boolean).join(' · ') || 'No power-up');
    el('outbreak-use').hidden=!held || Boolean(outbreak.outcome);
    el('outbreak-use').disabled=outbreak.held==='time' && outbreak.phase!=='pursuit';
    label('use',held ? 'Use '+held : 'Use power-up');
    el('outbreak-message').hidden=now>=outbreakMessageUntil;
    el('outbreak-fork').hidden=!outbreak.forkAvailable(point.station) || !ride.active;
    for (const [id,branch] of [['left','hill'],['right','cave']]) el('outbreak-'+id).setAttribute('aria-pressed',String(outbreak.branch===branch));
    el('outbreak-sim').hidden=Boolean(trainerInfo);
    el('outbreak-sim').disabled=!outbreak.target;
  }
  function outbreakRoad(branch) {
    const station=ridePoint().station;
    if (!outbreak || !ride.active || outbreak.branch===branch || !outbreak.selectBranch(branch,station)) return false;
    return setOutbreakRoute(station);
  }
  function setOutbreakRoute(station) {
    const route=currentRoute();
    const looped=station===0 && ride.distance>route.length*.8;
    ride.distance=route.distanceAtStation(station);
    if(speedGroup && looped)prepareSpeedGroups(ride.distance,speedGroup.stats);
    else speedGroup?.retarget(route);
    pack.route=route;
    pack.reset(pacerCount(),ride.distance);
    sampleCourse();
    syncSettings();
    dirty=true;
    return true;
  }

  const outbreakActions=new ArcadeActions({
    powerUp:()=>{
      if (!outbreak || !ride.active || !outbreak.use()) return false;
      outbreakEvents(performance.now());
      dirty=true;
      return true;
    },
    left:()=>outbreakRoad('hill'),right:()=>outbreakRoad('cave')
  });
  for (const [id,action] of [['use','powerUp'],['left','left'],['right','right']]) {
    el('outbreak-'+id).addEventListener('click',()=>outbreakActions.dispatch(action));
  }
  el('outbreak-sim').addEventListener('click',()=>{
    if (!trainerInfo && outbreak?.target) setSetting('power',Math.round(outbreak.target/5)*5);
  });
  el('outbreak-end').addEventListener('click',()=>{
    if (!outbreak || !ride.time || ride.finished) return;
    outbreak.outcome='ended';
    if (optionsDialog.open) optionsDialog.close();
    complete();
  });
  const arcadePads=new Set(), arcadeKeys=new Set();
  window.addEventListener('gamepadconnected',event=>arcadePads.add(event.gamepad.index));
  window.addEventListener('gamepaddisconnected',event=>arcadePads.delete(event.gamepad.index));
  function pollArcadeInputs() {
    if (!outbreak || !ride.active || document.querySelector('dialog[open]') || !arcadePads.size) {
      if (arcadeKeys.size) arcadeKeys.clear();
      return;
    }
    const pads=navigator.getGamepads?.();
    for (const index of arcadePads) {
      const pad=pads?.[index];
      if (pad?.mapping!=='standard') continue;
      for (const [button,action] of [[0,'powerUp'],[14,'left'],[15,'right']]) {
        const key=index+':'+button;
        if (pad.buttons[button]?.pressed) {
          if (!arcadeKeys.has(key)) outbreakActions.dispatch(action);
          arcadeKeys.add(key);
        } else arcadeKeys.delete(key);
      }
    }
  }

  function selectMode(mode) {
    const prior=outbreak ? 'outbreak' : heist ? 'heist' : courier ? 'courier' : 'ride';
    const wasWorkout=Boolean(selectedWorkout), wasBuckets=bucketTraining.enabled();
    if(mode!=='ride')clearRoadNetwork();
    bucketTraining.clear();
    selectedWorkout=null;
    warmupRace=null;
    const wasRace=Boolean(raceEntry);
    raceEntry=null;
    if(!wasWorkout && !wasBuckets && !wasRace && mode===prior){updateMode();return;}
    pauseWorkout();
    if (mode !== 'ride') mapped = false;
    courier = mode === 'courier' ? new CourierRun(settings.courierDifficulty) : null;
    heist = mode === 'heist' ? newHeist() : null;
    outbreak = mode === 'outbreak' ? newOutbreak() : null;
    reset();
  }
  function clearRoadNetwork(){
    if(earth)helpers.bots.length=0;
    earth=null;
    earthRiders=null;
    mountainPacer=0;
  }
  for (const mode of ['ride','courier','heist','outbreak']) el('mode-' + mode).addEventListener('click',() => selectMode(mode));
  const effortBar=new EffortBar(el('effort-bar'),el('clean-stats'));
  const groupUI=setupSpeedGroups({
    read:()=>({config:groupConfig(),mode:groupMode,session:speedGroup,club:clubRide()}),
    write:(key,value)=>{groupSettings[clubRide() ? {count:'clubCount',formation:'clubFormation'}[key] ?? key : key]=value;save(groupSettingsKey,groupSettings);},
    formatDistance,formatTime,units,dirty:()=>{dirty=true;},
    profile:()=>({weight:settings.mass,mass:settings.mass+8,ftp:riderFtp,announce:announceGroupSprint})
  });
  for(const id of ['mode','minutes','distance'])el('pacer-warmup-'+id).addEventListener('change',event=>{
    const input=event.target;
    if(id==='mode')groupSettings.warmupMode=input.value;
    else if(input.checkValidity() && Number.isFinite(input.valueAsNumber)){
      if(id==='minutes')groupSettings.warmupMinutes=input.valueAsNumber;
      else groupSettings.warmupMetres=range(input.valueAsNumber*units().majorMetres,100,50000);
    }
    save(groupSettingsKey,groupSettings);
    syncWarmupControls();
    dirty=true;
  });
  function announceGroupSprint(message){
    if(!ride.active || !settings.rideAudio || !window.speechSynthesis || typeof SpeechSynthesisUtterance!=='function')return;
    try{speechSynthesis.speak(new SpeechSynthesisUtterance(message));}catch{}
  }
  function chooseCompany(type,ask=false){
    const company=paceModes.includes(type) ? type : null;
    // Picking a ride type on the home screen leaves Race mode (a race sets solo itself first).
    if(raceEntry && !racePreparing){raceEntry=null;race=null;coolDown=null;raceCoach=null;quietRadio();syncRaceView();}
    if(company==='traditional'){groupSettings.pace='power';groupSettings.layout='single';}
    else if(company==='group')groupSettings.pace='speed';
    else if(company==='club'){groupSettings.pace='speed';groupSettings.layout='single';}
    groupSettings.club=company==='club';
    if(company==='club')void ridgeSaturdayWeather.load();
    if(company==='group' || company==='club' || company==='traditional' || useSpeedGroups())save(groupSettingsKey,groupSettings);
    groupMode=company==='group' || company==='club' || company==='traditional' ? engineMode() : company;
    save(paceModeKey,company);
    if(groupMode==='pacers' && !Number(settings.botCount) && !Number(settings.helperCount))setSetting('botCount','2');
    // The map dialogs can still be choosing a route. Keep their selections in place.
    reset();
    // Picking a way to ride opens that ride's own setup straight away.
    if(ask && company && company!=='solo')openCompanySetup(company);
  }
  for(const type of ['traditional','group'])el('mode-'+type).addEventListener('click',()=>{
    if(!freeRide() || bucketTraining.enabled())selectMode('ride');
    chooseCompany(type,true);
  });
  el('pace-mode').addEventListener('change',event=>chooseCompany(event.target.value,event.detail!=='quiet'));
  el('groups-layout').addEventListener('change',event=>{
    if(!useSpeedGroups())return;
    groupSettings.layout=event.target.value==='multiple' ? 'multiple' : 'single';
    chooseCompany('group');
  });
  const paceHome=el('pace-home-host'),pacePicker=el('pace-picker');
  const paceDetails=el('groups-setup');
  let homePaceDetailsOpen=paceDetails.open;
  for(const [name,dialogId] of [['earth','earth-dialog'],['granite','granite-dialog'],['library','route-library']]){
    const dialog=el(dialogId),host=el('pace-'+name+'-host');
    new MutationObserver(()=>{
      if(dialog.open){
        if(pacePicker.parentElement===paceHome)homePaceDetailsOpen=paceDetails.open;
        host.append(pacePicker);
        paceDetails.open=false;
      }else if(pacePicker.parentElement===host){
        paceHome.append(pacePicker);
        paceDetails.open=homePaceDetailsOpen;
      }
    }).observe(dialog,{attributes:true,attributeFilter:['open']});
  }
  // Ride settings has its own spot for the group ride settings: the same panel moves in while the
  // window is open and goes back to the home screen afterwards.
  {
    const optionsHost=el('pace-options-host');
    let homeSpot=null;
    new MutationObserver(()=>{
      if(el('ride-options').open){
        homeSpot={parent:paceDetails.parentElement,next:paceDetails.nextSibling,open:paceDetails.open};
        optionsHost.append(paceDetails);
        paceDetails.open=true;
      }else if(homeSpot && paceDetails.parentElement===optionsHost){
        homeSpot.parent.insertBefore(paceDetails,homeSpot.next);
        paceDetails.open=homeSpot.open;
        homeSpot=null;
      }
    }).observe(el('ride-options'),{attributes:true,attributeFilter:['open']});
  }
  el('mode-earth').addEventListener('click',()=>void earthUI.show());
  el('mode-granite').addEventListener('click',graniteUI.show);
  // One switch for the riders out on the road (not your group): Off, Little, Medium or Heavy. It
  // drives both maps' own settings and takes effect straight away, mid-ride too.
  const otherRiders=el('other-riders');
  const showOtherRiders=()=>{otherRiders.value=inGranite() ? el('granite-traffic').value : el('earth-population').value;};
  showOtherRiders();
  new MutationObserver(()=>{if(el('ride-options').open)showOtherRiders();}).observe(el('ride-options'),{attributes:true,attributeFilter:['open']});
  otherRiders.addEventListener('change',()=>{
    for(const id of ['earth-population','granite-traffic']){
      el(id).value=otherRiders.value;
      el(id).dispatchEvent(new Event('change',{bubbles:true}));
    }
    syncPacers();
  });
  el('group-paceline-options').addEventListener('click',()=>openCompanySetup(el('pace-mode').value || 'pacers'));
  // One setup sheet per way of riding, holding only the settings that ride uses. The panels are
  // borrowed from where they normally live and put back when the sheet closes.
  const companySetup=el('company-setup'),companyHost=el('company-setup-host'),borrowed=[];
  const companyTitles={traditional:'Power paceline setup',group:'Group ride setup',club:'The Saturday Ride',pacers:'Pacers & draft helpers'};
  function returnPanels(){
    while(borrowed.length){
      const {part,parent,next,open}=borrowed.pop();
      parent.insertBefore(part,next && next.parentElement===parent ? next : null);
      if(part.tagName==='DETAILS')part.open=open;
    }
  }
  function openCompanySetup(type){
    if(!companyTitles[type])return;
    returnPanels();                 // switching between kinds of group with the window open
    companySetup.dataset.type=type;
    el('company-setup-title').textContent=companyTitles[type];
    el('company-setup-help').textContent=paceModeHelp[type] ?? '';
    const parts=type==='pacers' ? [el('regular-bots'),el('pacer-warmup-options')] : [el('groups-setup'),el('pacer-warmup-options')];
    for(const part of parts){
      borrowed.push({part,parent:part.parentElement,next:part.nextSibling,open:part.open});
      companyHost.append(part);
      if(part.tagName==='DETAILS')part.open=true;
    }
    groupUI.setup(groupMode);
    if(!companySetup.open)companySetup.showModal();
  }
  companySetup.addEventListener('close',()=>{
    returnPanels();
    // Settings take effect for the ride being set up (never mid-ride).
    if(!ride.active && !ride.time)reset();
  });
  el('granite-map-open').addEventListener('click',()=>graniteUI.showMap(earth));
  el('granite-live-follow').addEventListener('change',event=>{
    graniteUI.setAutoTurns(event.target.checked);
    if(inGranite() && earthRiders)earthRiders.autoTurns=event.target.checked;
  });
  graniteUI.bind((graph,start,itinerary,pacer)=>{
    if(userConnecting() || !ensureWorld())return false;
    if(courier || heist || outbreak)selectMode('ride');
    earth=new earthGraph.Ride(graph,start,itinerary);
    mountainPacer=pacer;
    reset(0,false,false);
    graniteUI.close();
    el('open-ride').click();
    return true;
  },units,value=>setSetting('units',value),chooseEarth);
  // In a race you follow the course: no turns to choose until the cool-down after the finish.
  const racing=()=>Boolean(race) && !coolDown;
  function chooseEarth(choice){
    if(racing())return false;
    if(!earth || document.body.dataset.screen!=='ride' || document.querySelector('dialog[open]'))return false;
    let selected;
    if(typeof choice==='number')selected=earth.choose(choice);
    else if(choice==='uturn' && inGranite() && earth.itinerary){
      const reverse=earth.notice(ride.speed)?.options.find(option=>option.edge===earth.edge.reverse);
      selected=reverse && earth.choose(reverse.edge.id);
    }else selected=choice==='uturn' ? earth.reverse() : earth.notice(ride.speed) && earth.chooseDirection(choice);
    if(selected){earthRiders?.manualTurn();dirty=true;}
    return Boolean(selected);
  }
  function prepareEarthRide(graph,start,itinerary){
    if(courier || heist || outbreak)selectMode('ride');
    clearRoadNetwork();
    earth=new earthGraph.Ride(graph,start,itinerary);
    reset(0,false,false);
  }
  earthRoutes.bindUploaded((graph,start,itinerary,rideNow)=>{
    if(userConnecting() || (rideNow && !ensureWorld()))return;
    prepareEarthRide(graph,start,itinerary);
    if(el('uploaded-route-preview').open)el('uploaded-route-preview').close();
    if(el('route-library').open)el('route-library').close();
    window.dispatchEvent(new Event('ridge-uploaded-route-selected'));
    if(rideNow)openRide();
  });
  earthUI.bind((graph,start,itinerary,rideNow=true)=>{
    if(userConnecting() || (rideNow && !ensureWorld()))return false;
    prepareEarthRide(graph,start,itinerary);
    el('earth-dialog').close();
    window.dispatchEvent(new Event('ridge-uploaded-route-selected'));
    if(rideNow)el('open-ride').click();
    return true;
  },chooseEarth,(number,join)=>{
    if(!earthRiders)return;
    if(number===null)earthRiders.followed=null;
    else earthRiders.follow(number,join,ride.speed);
    dirty=true;
  },()=>{
    if(earthRiders && !inGranite())earthRiders.autoTurns=earthUI.autoTurns();
    dirty=true;
  });
  bucketTraining.bind(()=>riderFtp);
  el('mode-buckets').addEventListener('click',()=>bucketTraining.edit());
  el('buckets-dialog').addEventListener('close',()=>{
    if(el('buckets-dialog').returnValue!=='apply')return;
    selectMode('ride');
    bucketTraining.choose();
    updateMode();
  });
  el('buckets-hud-toggle').addEventListener('change',event=>{
    bucketTraining.show(event.target.checked,!courier && !heist && !outbreak && !selectedWorkout);
    if(document.body.dataset.screen==='setup')updateMode();
  });
  el('route-map').addEventListener('change',event=>{
    const useMapped = event.target.value === 'seminole';
    if (!earth && mapped === useMapped) return;
    pauseWorkout();
    clearRoadNetwork();
    if (useMapped) { courier = null; heist = null; outbreak=null; }
    reset(undefined,false,useMapped);
  });
  function setSeminoleDirection(reversed) {
    if (!mapped || reverseMap === reversed) return;
    const fromStart = !ride.active && !ride.finished && !ride.preview && ride.travelled === 0;
    reverseMap = reversed;
    if(speedGroup && ride.time){
      speedGroup.leave();
      speedGroup.segments=[];
      speedGroup.groups.length=0;
      speedGroup.offer=speedGroup.pickup=speedGroup.chase=null;
      speedGroup.say('You turned off the group’s direction. Continue riding independently.');
    }
    sprints.cancel();
    sprintRacers.clear();
    ride.distance = fromStart ? seminoleStartDistance() : reverseSeminoleDistance(ride.distance);
    if(fromStart)prepareSpeedGroups(ride.distance);
    if (sag === 'offered' || sag === 'accepted' || sag === 'skipped') setSag('idle');
    if (ride.active || ride.travelled > 0 || ride.time > 0) ride.turned = true;
    if (ride.finished && !finishSummary) ride.finished = false;
    if (ride.finished && finishSummary) {
      nextLapAt = Infinity;
      paintFinishSummary();
    }
    ride.speed = Math.min(ride.speed,2.5);
    pack.route = currentRoute();
    paceline.clear();
    pack.reset(pacerCount(),ride.distance,ride.speed);
    sessionBest = trainerInfo ? records[recordKey()] : null;
    passing = false;
    playerLane = rideLane();
    updateMode();
    sampleCourse();
    syncSettings();
    world?.snap();
    updateState();
  }
  el('seminole-direction').addEventListener('change',event=>setSeminoleDirection(event.target.value === 'reverse'));

  // ---- Seminole start point ----
  // Named spots are stored as GPX stations so they work in either direction; we start a little
  // before each one so you ride into it.
  function seminoleStartPoints(){
    const lead=150, here=station=>reverseMap ? reverseSeminoleDistance(station) : station;
    const points=[{id:'start',name:'Start / finish',distance:0}];
    for(const stop of seminoleStops){
      if(stop.distance===null)continue;
      points.push({id:'stop:'+stop.name,name:stop.name,distance:Math.max(0,here(stop.distance)-lead)});
    }
    points.push({id:'el-cheapo-sag',name:'El Cheapo (SAG stop)',distance:Math.max(0,here(elCheapoSagDistance)-elCheapoApproach-15)});
    if(reverseMap)for(const segment of seminoleSprints)
      points.push({id:'sprint:'+segment.id,name:segment.name+' (lead-in)',distance:Math.max(0,segment.start-300)});
    return points.sort((a,b)=>a.distance-b.distance);
  }
  function seminoleStartDistance(){
    const length=SeminoleRoute.length;
    if(seminoleStart.id==='custom')return Math.max(0,Math.min(length-800,seminoleStart.metres));
    return seminoleStartPoints().find(point=>point.id===seminoleStart.id)?.distance ?? 0;
  }
  function syncSeminoleStart(){
    const box=el('seminole-start-control');
    box.hidden=!mapped || Boolean(earth);
    if(box.hidden)return;
    const select=el('seminole-start'),unit=units();
    const label=distance=>(distance/unit.majorMetres).toFixed(1)+' '+unit.distance;
    const options=[...seminoleStartPoints().map(point=>[point.id,(point.id==='start' ? '' : label(point.distance)+' · ')+point.name]),
      ['custom','Choose a distance…']];
    const signature=options.map(option=>option.join('=')).join('|');
    if(select.dataset.signature!==signature){
      select.replaceChildren(...options.map(([value,text])=>new Option(text,value)));
      select.dataset.signature=signature;
    }
    if(![...select.options].some(option=>option.value===seminoleStart.id))seminoleStart.id='start';
    select.value=seminoleStart.id;
    const custom=seminoleStart.id==='custom';
    el('seminole-start-mile-label').hidden=!custom;
    el('seminole-start-unit').textContent=unit.distance;
    const mileInput=el('seminole-start-mile');
    mileInput.max=((SeminoleRoute.length-800)/unit.majorMetres).toFixed(1);
    if(document.activeElement!==mileInput)mileInput.value=(seminoleStart.metres/unit.majorMetres).toFixed(1);
    const start=seminoleStartDistance();
    el('seminole-start-note').textContent=start>0 ? 'You ride from '+label(start)+' to the usual finish: '+
      label(SeminoleRoute.length-start)+'. Groups and sprints line up from there.' : '';
  }
  function chooseSeminoleStart(){
    save(seminoleStartKey,seminoleStart);
    // Only move the rider if the ride hasn't started yet.
    if(mapped && !ride.active && !ride.time)reset();
    else syncSeminoleStart();
  }
  el('seminole-start').addEventListener('change',event=>{
    seminoleStart.id=event.target.value;
    chooseSeminoleStart();
  });
  el('seminole-start-mile').addEventListener('change',event=>{
    const input=event.target;
    if(!Number.isFinite(input.valueAsNumber) || input.valueAsNumber<0)return syncSeminoleStart();
    seminoleStart.metres=Math.max(0,Math.min(SeminoleRoute.length-800,input.valueAsNumber*units().majorMetres));
    chooseSeminoleStart();
  });
  el('seminole-turn').addEventListener('click',()=>setSeminoleDirection(!reverseMap));

  el('heist-sim').addEventListener('click',() => {
    const target = heist?.target;
    if (!target || trainerInfo) return;
    const desired = target.high === null ? target.low * 1.06 : (target.low + target.high) / 2;
    setSetting('power',Math.round(desired / 5) * 5);
  });
  el('choose-cave').addEventListener('click',() => selectRoad('cave'));
  el('choose-hill').addEventListener('click',() => selectRoad('hill'));

  function paintCourier(point) {
    if (!courier) return;
    const order = courier.package;
    el('cargo-hud').hidden = !order?.fragile || Boolean(courier.result);
    if (!el('cargo-hud').hidden) {
      const condition = Math.round(courier.cargo);
      el('cargo-name').textContent = order.cargo;
      el('cargo-condition').value = condition;
      el('cargo-value').textContent = condition + '%';
      const rough = roughRoads.some(([start,end]) => point.station + 24 >= start && point.station < end);
      el('cargo-warning').textContent = rough ? 'Rough road · Ease off or brake' : order.growls && ride.speed > 8.5 ? 'The box is growling…' : '';
    }
    el('rival-status').hidden = !courier.rival;
    if (courier.rival) el('rival-status').textContent = courier.rivalResult || 'Rival courier · Race to Ridge Lookout';
    el('courier-clock-label').textContent = courier.deliveredAll ? 'Time unused' : 'Time left';
    el('courier-clock').textContent = formatTime(Math.ceil(courier.clock));
    el('courier-clock').toggleAttribute('data-urgent',!courier.result && courier.clock < 35);
    el('courier-count').textContent = courier.delivered + ' / ' + courierStops.length;
    el('courier-score').textContent = courier.score;
    el('courier-fork').hidden = !courier.canChoose(point.station);
    el('choose-cave').setAttribute('aria-pressed',String(courier.branch === 'cave'));
    el('choose-hill').setAttribute('aria-pressed',String(courier.branch === 'hill'));
    if (courier.result) {
      el('courier-destination').textContent = courier.result;
      el('courier-detail').textContent = courier.onTime + ' on time · Best ' + bestCourierScores[courier.difficulty] + ' pts';
      el('courier-notice').textContent = courier.deliveredAll && !ride.finished ? 'Ride on to the end of Granite Pass' : '';
      return;
    }
    const stop = courier.destination;
    const remaining = currentRoute().distanceAtStation(stop.station) - ride.distance;
    el('courier-destination').textContent = (courier.index < 0 ? 'Pick up · ' : 'Deliver · ') + stop.name;
    el('courier-detail').textContent = formatDistance(Math.max(0,remaining)) + ' ahead'
      + (courier.orderTime === null ? '' : courier.orderTime > 0 ? ' · ' + Math.ceil(courier.orderTime) + ' s for this order' : ' · Late');
    el('courier-notice').textContent = courier.notice;
  }

  function paintHeist(watts) {
    if (!heist) return;
    const stage = heist.stage;
    const panel = el('heist-hud');
    panel.hidden = !stage;
    if (!stage) return;
    panel.dataset.stage = stage.kind;
    el('heist-progress').max=heist.duration;
    el('heist-progress').value = heist.elapsed;
    el('heist-effort').hidden = !stage;
    el('heist-sim').hidden = !stage || Boolean(trainerInfo);
    const target = heist.target;
    const match = heist.accepts(watts);
    const tooHard = target.high !== null && watts !== null && watts > target.high;
    if (el('heist-stage-full').textContent !== stage.title) {
      el('heist-stage-full').textContent = stage.title;
      el('heist-stage-short').textContent = stage.kind;
    }
    el('heist-time').textContent = formatTime(Math.ceil(heist.remaining - 1e-7));
    el('heist-cue').textContent = stage.kind==='sprint' && settings.bearChallenge ?
      'Escape gap '+formatDistance(heist.gap)+' / '+formatDistance(heist.level.teddyEscape) : stage.cue;
    el('heist-band-value').textContent = target.high === null ? target.low + '+ W' : target.low + '–' + target.high + ' W';
    el('heist-match').textContent = watts === null ? 'Waiting for power' : match ? 'On target' : tooHard ? 'Ease off' : 'More watts';
    el('heist-effort').toggleAttribute('data-match',match);
    el('heist-effort').toggleAttribute('data-over',tooHard);
    el('heist-round').textContent = stage.round ? 'Sprint ' + stage.round + ' / 4 · '
      + Math.round(heist.onTarget) + ' s on target' : formatTime(heist.duration)+' workout · 4 sprints';
    el('heist-result').textContent = heist.lastResult;
  }

  function syncPreviewControls() {
    el('open-ride').disabled=userConnecting();
    const visible = canScrub();
    el('preview-label').hidden = el('fullscreen-position-label').hidden = !visible;
    for (const input of positionInputs) input.hidden = !visible;
    el('cave-shortcuts').hidden = !visible || mapped;
    el('seminole-shortcuts').hidden = !visible;
    for (const button of document.querySelectorAll('[data-sprint-preview]')) button.hidden=!reverseMap;
  }

  function setSag(next) {
    if (sag === next) return;
    sag = next;
    const stopped = sag === 'stopped', accepted = sag === 'accepted', offered = sag === 'offered';
    el('sag-panel').hidden = !offered && !accepted && !stopped;
    el('sag-accept').hidden = !offered;
    el('sag-skip').hidden = !offered && !accepted;
    el('sag-resume').hidden = !stopped || Boolean(trainerInfo);
    el('sag-title').textContent = stopped ? 'Stopped at El Cheapo' : 'El Cheapo SAG ahead';
    el('sag-detail').textContent = stopped
      ? trainerInfo ? 'Coast, then start pedaling to resume.' : 'Take a break. Resume when you’re ready.'
      : accepted ? 'You’ll stop automatically at El Cheapo.' : 'Take a break here or keep riding.';
    dirty = true;
  }
  el('sag-accept').addEventListener('click', () => { if (sag === 'offered') setSag('accepted'); });
  el('sag-skip').addEventListener('click', () => {
    if (sag === 'offered' || sag === 'accepted') setSag('skipped');
  });
  function resumeSag() {
    setSag('passed');
    if (trainerInfo) beginRide(performance.now());
    else playPause();
  }
  el('sag-resume').addEventListener('click', () => {
    if (sag === 'stopped' && !trainerInfo) resumeSag();
  });

  function updateState() {
    el('auto-pause-cue').hidden=!autoPaused;
    if (!ride.active) {
      lastBridgeJoint=null;
      cancelOutbreakSpeech();
    }
    const crashed = ride.crashAge !== null;
    el('crash-panel').hidden = !crashed;
    if (crashed) {
      const caughtByTeddy=heist?.outcome==='caught';
      el('crash-title').textContent=caughtByTeddy ? 'Teddy caught you!' : 'Tackled!';
      el('crash-detail').textContent=caughtByTeddy ? 'There goes the honey.' : 'Getting back on the bike…';
    }
    el('play').disabled = !world || sag === 'stopped';
    el('ride-start-panel').hidden=!world || ride.active || ride.finished || sag==='stopped' || !rideArmed && ride.time>0;
    const preparing=sceneryPreparing();
    el('stage-start').disabled=preparing;
    el('ride-start-title').textContent=preparing ? 'Preparing the scenery' : rideArmed ? 'Waiting for you to pedal' : 'Ready to ride';
    el('ride-start-detail').textContent=preparing ? 'Loading the roads and scenery around your start.' : rideArmed
      ? trainerInfo ? 'Start pedaling to begin the ride.' : 'Use the button below to start the simulator.'
      : trainerInfo ? 'Press Start, then pedal.' : 'Press Start, then simulate pedaling.';
    el('stage-start').hidden=rideArmed;
    el('stage-pedal').hidden=!rideArmed || Boolean(trainerInfo);
    el('stage-cancel').hidden=!rideArmed;
    el('play').textContent = sag === 'stopped' ? 'SAG stop' : ride.active ? 'Pause' : ride.finished ? (structuredRide ? 'Restart workout' : heist ? 'Restart heist' : courier ? 'Run again' : 'Ride another lap') : ride.time ? 'Resume' : heist ? 'Start heist' : courier ? 'Start run' : ride.preview ? 'Ride from here' : 'Start ride';
    el('courierDifficulty').disabled = Boolean(courier && !ride.finished && (ride.active || ride.time > 0));
    for (const id of ['difficulty','profile','duration','warmup','cooldown','branch']) {
      el('outbreak-'+id).disabled=Boolean(outbreak && !ride.finished && (ride.active || rideArmed || ride.time>0));
    }
    el('outbreak-end').hidden=!outbreak || !ride.time || ride.finished;
    el('state').textContent = sag === 'stopped' ? 'At El Cheapo' : ride.finished ? (heist?.outcome==='caught' ? 'Caught' : 'Finished')
      : crashed ? (heist?.outcome==='caught' ? 'Caught' : 'Getting back up')
      : ride.active ? (courier?.deliveredAll ? 'Riding on' : ride.preview ? 'Previewing' : 'Riding') : rideArmed ? 'Waiting for pedals' : ride.preview ? 'Route preview' : ride.time ? 'Paused' : 'Ready';
    document.querySelector('.view').dataset.riding=String(Boolean(ride.active));
    const centerPaused=!ride.active, centerButton=el('center-play');
    centerButton.dataset.state=centerPaused ? 'play' : 'pause';
    centerButton.setAttribute('aria-label',centerPaused ? 'Resume ride' : 'Pause ride');
    centerButton.hidden=!(ride.active || ride.time>0 && !ride.finished && !rideArmed) || sag==='stopped';
    const play = el('play');
    dashboard.syncPlay(play.disabled,ride.active ? 'Pause' : rideArmed ? 'Cancel' : ride.finished ? 'Again' : ride.time ? 'Resume' : 'Start',rideArmed ? 'Cancel start' : play.textContent);
    syncExport();
    if (!ride.active) requestNeutralGrade();
    syncWattLock();
    dirty = true;
  }
  function reset(distance = undefined, preview = false, nextMap = mapped, keepRolling = false) {
    ridgeSteering.release();
    // A fresh ride on the Seminole loop starts from the rider's chosen start point.
    if (distance === undefined) distance = nextMap ? seminoleStartDistance() : 0;
    autoPaused=false;
    pedaling.reset();
    gradeFilter.reset();
    pendingPause=false;
    if (pauseDialog.open) pauseDialog.close('keep-paused');
    clearWattLock();
    rideArmed=pedalDetected=false;
    announcedSprint=null;
    pauseWorkout();
    // A ramp test is built in watts for the FTP it was started with, so its steps stay 100 W, 120 W…
    // A story starts from the top every time: last ride's choices don't stick to its workout.
    if(selectedWorkout?.story)selectedWorkout=storyPlan(selectedWorkout.story.episode,selectedWorkout.story.effort);
    structuredRide=selectedWorkout ? new StructuredRide(selectedWorkout,selectedWorkout.test?.kind==='ramp' ? selectedWorkout.test.ftp : riderFtp) : null;
    if(selectedWorkout || courier || heist || outbreak)bucketTraining.clear();
    else bucketTraining.reset();
    structuredCue='';
    if(storyRide && !selectedWorkout?.story){storyRide=null;ridgeStory.end();}
    if(selectedWorkout?.story)storyTale=null,storyRide=ridgeStory.begin(structuredRide,selectedWorkout,storySetup());
    syncStructuredView();
    mapped = nextMap;
    graniteUI.resetRide();
    summitTimer=inGranite() && !benchmarkPage ? graniteClimbingUI.timer(earth.graph.granite.mountain.climb) : null;
    graniteClimbingUI.paint(null,null,null,units(),false);
    if(earth){
      earth=new earthGraph.Ride(earth.graph,earth.start,earth.itinerary,!benchmarkPage && !earth.graph.uploaded);
      earthClimbAnchor=earth.pose().elevation;
      earthPreviousHeight=earthClimbAnchor;
      earthElevationVersion=earth.graph.elevation?.version;
      pack.bots.length=0;
      earthRiders=new EarthRiders(earth,pack,helpers,paceline);
      // Riders out on the road see your group, and your group sees them, so everyone passes on the left.
      earthRiders.obstacles=()=>speedGroup ? speedGroup.groups.flatMap(group=>group.bots).filter(bot=>bot.path) : [];
      earthRiders.autoTurns=inGranite() ? graniteUI.autoTurns() : earthUI.autoTurns();
      if(inGranite())el('granite-live-follow').checked=earthRiders.autoTurns;
    }
    workout = null;
    historyCapture=null;
    rideMetrics = newRideMetrics();
    finishSummary = null;
    nextLapAt = Infinity;
    completedLaps = lapStartedAt = 0;
    el('finish-panel').hidden = el('show-finish').hidden = true;
    el('finish-feedback').hidden=true;
    el('heist-finish').hidden = true;
    el('outbreak-finish').hidden=true;
    outbreakMessageUntil=0;
    if (outbreak) outbreak=newOutbreak();
    setSag('idle');
    previewStation = false;
    sprints.cancel();
    sprintRacers.clear();
    bearEncounter = new BearChase(Boolean(courier));
    clearBrakes();
    deliveryUntil = 0;
    nextGrowl = 0;
    lastBridgeJoint = null;
    teddyPursuing = false;
    el('delivery-feedback').hidden = true;
    if (courier) courier = new CourierRun(settings.courierDifficulty);
    if (heist) heist = newHeist();
    pack.route = courier ? HillsideRoute : currentRoute();
    paceline.clear();
    if (!preview) {
      updateMode();
      sampleCourse();
      syncSettings();
    }
    Object.assign(ride, { raceDone:false, distance, startDistance: distance, travelled:0, turned:false, ascent: 0, descent: 0, speed: keepRolling ? ride.speed : 0, time: 0, phase: 0, active: keepRolling, finished: false, crashAge: null, preview,
      recorded: [{ t: 0, d: 0, phase: 0 }] });
    loopFrom={travelled:0,time:0,ascent:0,work:0,powerTime:0};window.ridgeBadges?.hide();
    prepareSpeedGroups(distance);
    prepareRace();
    groupUI.reset();
    effortBar.reset();
    sessionBest = trainerInfo ? records[recordKey()] : null;
    if(earthRiders)earthRiders.configure(pacerCount(),helperCount(),earthDensity(),ride.speed,targetEfforts(),pacelineCount());
    else pack.reset(pacerCount(),pack.route.distanceAtStation(currentRoute().at(distance).station));
    passing = false;
    playerLane = rideLane();
    world?.snap();
    updateState();
  }
  function prepareRace(){
    race=null;coolDown=null;raceCoach=null;quietRadio();
    raceHudKey='';
    if(!raceEntry || !earth?.itinerary || earth.itinerary.raceId!==raceEntry.id){syncRaceView();return;}
    race=new RaceSession({ride:earth,riders:raceEntry.riders,ftp:riderFtp,kg:settings.mass,level:raceEntry.level,
      distance:raceEntry.distance,laps:raceEntry.laps,lapLength:raceEntry.lapLength,name:raceEntry.name,kind:raceEntry.kind,
      seed:raceEntry.seed,fieldWkg:raceEntry.fieldWkg ?? null,roster:raceEntry.roster ?? null,team:raceEntry.team ?? null});
    // The coach in the car: always sets the team's tactics; talks only if you want it to.
    raceCoach=new RaceCoach(race,{ftp:riderFtp,kg:settings.mass,role:raceEntry.career?.role ?? null,career:Boolean(raceEntry.career),courseKind:raceEntry.career?.courseKind ?? null,tour:raceEntry.tour ?? null,
      name:sprintLineup.name || '',onSay:radio});
    // The urgent shouts are recorded before the gun, so they play the instant he calls them.
    coachVoice.setPersona(raceUI.coachPersona());
    if(raceUI.coachMode()==='voice')void coachVoice.prefetch(RaceCoach.shouts(raceCoach.name),3,raceUI.coachVoiceName());
    // Your nemesis has a plan; the coach warns you before he uses it.
    const foe=raceEntry.career ? ridgeCareer.foeBrief() : null;
    if(foe && race.nemesis?.name===foe.name)race.nemesisBrief=foe.text;
    el('race-goal').textContent='Goal: '+raceCoach.goalText();
    // Stage races: categorised climbs for the polka-dot jersey, and where you stand overall.
    const tour=raceEntry.tour;
    if(tour){
      race.komMarks=ridgeTour.komMarks(race,raceCoach.course);
      el('race-tour').textContent=tour.name+' · Stage '+(tour.stage+1)+'/'+tour.count+(tour.gcPlace ? ' · GC '+ordinal(tour.gcPlace)+(tour.gcPlace>1 ? ' +'+formatTime(Math.round(tour.gcGap)) : '') : '')+
        (tour.you ? ' · you wear '+({yellow:'yellow',green:'green',kom:'the polka dots'})[tour.you] : '')+(race.komMarks.length ? ' · '+race.komMarks.length+' KOM'+(race.komMarks.length>1 ? 's' : '') : '');
    }else el('race-tour').textContent='';
    if(new URLSearchParams(location.search).get('debug-frames')==='1'){window.__ridgeRace=()=>race;window.__ridgeCoach=()=>raceCoach;}
    syncRaceView();
  }
  // Radio from the team car: a short line on screen, and spoken if you've turned the voice on.
  function radio(message){
    const mode=raceUI.coachMode();
    if(mode==='off')return;
    const box=el('race-radio');
    if(box.parentElement!==rideView)rideView.append(box);
    box.querySelector('p').textContent=message.text;
    box.dataset.priority=String(message.priority);
    box.hidden=false;
    box.classList.remove('show');void box.offsetWidth;box.classList.add('show');
    clearTimeout(radioTimer);
    radioTimer=setTimeout(()=>{box.classList.remove('show');setTimeout(()=>{if(!box.classList.contains('show'))box.hidden=true;},400);},
      Math.max(5000,Math.min(14000,message.text.split(' ').length*380)));
    void coachVoice.say(message,mode,raceUI.coachVoiceName());
  }
  const raceFaults=new Set();
  function raceFault(part,error){
    if(raceFaults.has(part+error?.message))return;
    raceFaults.add(part+error?.message);
    console.error('Ridge Ride '+part+' error',error);
    try{showLapToast('Something went wrong in the '+part,'The ride carries on. Tell Claude: '+String(error?.message ?? error).slice(0,80));}catch{}
  }
  let voiceNoticeAt=0;
  coachVoice.on((kind,detail)=>{
    // The coach box shows which voice you're hearing, and why if it isn't the real one.
    if(kind==='status'){
      const tag=el('race-radio')?.querySelector('.race-radio-voice');
      if(tag){
        tag.dataset.kind=detail.kind;
        tag.textContent=detail.kind==='live' ? '● live' : detail.kind==='phone' ? '● phone voice' : detail.kind==='late' ? '● text only' : '';
        tag.title=detail.detail || '';
      }
      return;
    }
    if(!race || performance.now()-voiceNoticeAt<10*60000)return;
    voiceNoticeAt=performance.now();
    showLapToast(kind==='quota' ? 'Coach voice: Gemini quota used up' : 'Coach voice unavailable',
      kind==='quota' ? 'Free Gemini allows only a few voice lines a day. Your device voice takes over.' : String(detail ?? '').slice(0,90));
  });
  // Warm-up over (or "I'm ready"): roll to the start line and race.
  async function toRace(reason){
    const next=warmupRace;
    if(!next || toRace.busy)return;
    toRace.busy=true;
    try{
      warmupRace=null;
      showLapToast(reason+'. Rolling to the start line…','The race starts in a moment');
      await new Promise(resolve=>setTimeout(resolve,2500));
      await startRace(next);
    }finally{toRace.busy=false;syncWarmup();}
  }
  function syncWarmup(){
    const button=el('warmup-ready');
    if(!button)return;
    if(button.parentElement!==rideView)rideView.append(button);
    const show=Boolean(warmupRace);
    if(show && button.hidden)showLapToast('Warm-up on the race course','Follow the targets. The race starts when it’s done, or tap “I’m ready”.');
    button.hidden=!show;
  }
  function quietRadio(){
    clearTimeout(radioTimer);
    const box=el('race-radio');box.classList.remove('show');box.hidden=true;
    coachVoice.stop();
  }
  function syncRaceView(){
    syncWarmup();
    const hud=el('race-hud'), stack=rideView.querySelector('.ride-readings-stack');
    if(stack && hud.parentElement!==stack)stack.append(hud);
    hud.hidden=!race;
    rideView.dataset.race=String(Boolean(race));
    el('mode-race').setAttribute('aria-pressed',String(Boolean(raceEntry)));
  }
  function ordinal(n){const v=n%100;return n+(['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th');}
  function paintRace(){
    if(!race)return;
    const s=race.standing(), unit=units(), togo=race.togo(ride.distance);
    const set=(id,value)=>{const node=el('race-'+id);if(node.textContent!==value)node.textContent=value;};
    set('name',race.name);
    set('lap',race.laps>1 ? 'Lap '+race.lap(ride.distance)+' of '+race.laps : race.kind==='crit' ? 'Crit' : 'Road race');
    set('togo',coolDown ? 'Cool-down '+formatTime(Math.max(0,Math.ceil(COOL_DOWN-(ride.time-coolDown.from)))) : race.playerFinish!==null ? 'Finished' : formatDistance(togo)+' to go');
    set('position',ordinal(s.position));
    set('field','of '+s.field);
    set('leader',s.position===1 ? (race.playerFinish!==null ? 'You won!' : 'You lead') : 'Leader +'+formatTime(Math.max(0,Math.round(s.gapLeader))));
    const groups=race.groups(), key=groups.map(g=>g.size+':'+Math.round(g.gap)+':'+g.you).join('|')+'|'+race.feed[0]?.text;
    if(key!==raceHudKey){
      raceHudKey=key;
      const list=groups.slice(0,5).map((group,i)=>{
        const row=document.createElement('li');
        const label=i===0 ? (group.size<=Math.max(6,s.field*.15) && groups.length>1 && groups[1].size>group.size ? 'Break' : 'Leaders') :
          group.size>=s.field*.3 ? 'Peloton' : group.size===1 ? 'Rider' : 'Group';
        row.textContent=label+' · '+group.size+(i ? ' · +'+formatTime(Math.round(group.gap)) : '');
        if(group.you)row.className='you';
        return row;
      });
      if(groups.length>5)list.push(Object.assign(document.createElement('li'),{textContent:'+'+(groups.length-5)+' more groups'}));
      el('race-groups').replaceChildren(...list);
      const news=race.feed[0];
      el('race-feed').textContent=news && race.time-news.at<12 ? news.text : '';
    }
    paintRivals();
    paintNearby();
  }
  // Riders around you, Zwift-style on the right: place, name, gap, W/kg and speed. Twice a second.
  function paintNearby(){
    const box=el('race-nearby');
    const show=Boolean(race) && settings.raceNearby!==false;
    if(box.hidden===show)box.hidden=!show;
    if(!show)return;
    const now=performance.now();
    if(now-nearbyAt<450)return;
    nearbyAt=now;
    const small=innerHeight<520, unit=units();
    el('race-nearby-unit').textContent=unit.speed;
    const rows=race.nearby(small ? 2 : 4,small ? 2 : 4), you=race.player, pace=Math.max(4,you.speed || 0);
    const list=el('race-nearby-list');
    while(list.children.length<rows.length){
      const li=document.createElement('li');
      for(const name of ['pos','name','gap','wkg','spd'])li.append(Object.assign(document.createElement('span'),{className:name}));
      list.append(li);
    }
    while(list.children.length>rows.length)list.lastChild.remove();
    rows.forEach(({rider,place},i)=>{
      const li=list.children[i], cells=li.children;
      const mine=Boolean(rider.you);
      // W/kg settles over a few seconds, like a 3 s power average.
      const raw=mine ? raceYouWkg : rider.power/rider.kg;
      if(!mine)rider.shownWkg=rider.shownWkg===undefined ? raw : rider.shownWkg+(raw-rider.shownWkg)*.35;
      const wkg=mine ? raw : rider.shownWkg;
      const gap=(rider.distance-you.distance)/pace;
      const name=mine ? 'You' : rider.name.split(' ').map((w,k)=>k ? w : w[0]+'.').join(' ');
      li.className=mine ? 'you' : rider.rival ? 'rival' : rider.mate ? 'mate' : '';
      li.dataset.jersey=mine ? (raceEntry?.tour?.you ?? '') : rider.jersey ?? '';
      li.style.setProperty('--team','#'+((mine ? you.color : rider.groupColor) ?? 0x888888).toString(16).padStart(6,'0'));
      const set=(cell,text)=>{if(cell.textContent!==text)cell.textContent=text;};
      set(cells[0],String(place));
      set(cells[1],name+(rider.mate ? ' ·TM' : ''));
      set(cells[2],mine ? '' : rider.finishTime!==null ? 'fin' : Math.abs(gap)<.35 ? '0.0' : (gap>0 ? '▲' : '▼')+Math.abs(gap).toFixed(1));
      set(cells[3],wkg===null || !Number.isFinite(wkg) ? '–' : wkg.toFixed(1));
      set(cells[4],((mine ? ride.speed : rider.speed)*unit.speedFactor).toFixed(0));
    });
  }
  // A quiet line per rival: who, and how far up or down the road they are.
  function paintRivals(){
    const box=el('race-rivals'), rivals=race.rivals();
    box.hidden=!rivals.length;
    if(!rivals.length)return;
    const text=rivals.map(r=>{
      const short=r.name.split(' ').map((w,i)=>i ? w : w[0]+'.').join(' ');
      let where;
      if(r.place)where=ordinal(r.place);
      else if(Math.abs(r.gap)<12)where='with you';
      else if(Math.abs(r.seconds)<60 && Math.abs(r.gap)<400)where=(r.gap>0 ? '▲ ' : '▼ ')+Math.round(Math.abs(r.seconds))+'s';
      else where=(r.gap>0 ? '▲ ' : '▼ ')+formatTime(Math.round(Math.abs(r.seconds)));
      return short+'|'+where+'|'+(r.gap>0 ? 'ahead' : 'behind');
    }).join('/');
    if(box.dataset.key===text)return;
    box.dataset.key=text;
    box.replaceChildren(...text.split('/').map(item=>{
      const [name,where,side]=item.split('|');
      const li=document.createElement('li');
      li.dataset.side=side;
      li.append(Object.assign(document.createElement('span'),{textContent:name}),Object.assign(document.createElement('b'),{textContent:where}));
      return li;
    }));
  }
  function prepareSpeedGroups(distance=0,stats=null) {
    // A structured workout owns your power: no speed group or paceline asking for different watts.
    groupWind=0;
    if(!clubRide() || selectedWorkout || raceEntry){saturday=null;saturdayCoach=null;syncSaturday();}
    if(!useSpeedGroups() || selectedWorkout || raceEntry){speedGroup=null;return;}
    const segments=mapped && reverseMap ? [...seminoleSprints] : [];
    const graniteSegments=[];
    if(inGranite() && earth.itinerary){
      let distance=0;
      for(const edge of earth.itinerary.edges){
        const road=earth.graph.granite.segments.get(edge.road.way);
        for(const effort of road?.efforts ?? []){
          if(effort.kind!=='sprint')continue;
          const reverse=road.forward!==edge;
          const start=distance+(reverse ? edge.length-effort.to : effort.from);
          const length=effort.to-effort.from;
          graniteSegments.push({id:effort.id+(reverse ? '-reverse' : ''),name:'Crystal Lake Sprint',start,finish:start+length,length});
        }
        distance+=edge.length;
      }
    }
    // Real-road rides get sprints on their long straights when the club is out.
    if(clubRide() && earth?.itinerary && !inGranite()){
      try{segments.splice(0,segments.length,...saturdaySprints(saturdayLegs(earth.itinerary)));}catch{}
    }
    const bestScope=(inGranite() ? 'granite:' : 'seminole:')+groupMode;
    const config=benchmarkPage ? {...groupDefaults,count:8,interval:8} : groupConfig();
    speedGroup=new SpeedGroupRide({...config,riderKg:settings.mass,mode:groupMode,best:stats ? speedGroup?.best : groupBests[bestScope]},
      currentRoute(),earth,graniteSegments.length ? graniteSegments : segments,distance);
    speedGroup.bestScope=bestScope;
    speedGroup.trafficSource=()=>earthRiders?.traffic ?? [];
    if(new URLSearchParams(location.search).get('debug-frames')==='1'){
      window.__ridgeGroup=()=>speedGroup;
      window.__ridgeEarthRiders=()=>earthRiders;
      // Test hook: move ahead along the route and bring the group back around you.
      window.__ridgeJump=metres=>{earth?.advance(metres);ride.distance=earth?.distance ?? ride.distance;
        const mph=speedGroup?.member?.mph;if(speedGroup?.member)speedGroup.leave();
        return mph ? speedGroup.summon(mph) : false;};
    }
    if(stats)speedGroup.stats=stats;
    if(clubRide())joinSaturday(!stats || !saturday);
    syncSaturday();
  }
  // ---------- The Saturday Ride ----------
  const santaKey='ridge-santa-suit-v1';
  const december=()=>{const now=new Date();return now.getMonth()===11 || now.getMonth()===0 && now.getDate()<=6;};
  const santaSuit=()=>load(santaKey) ?? {};
  function joinSaturday(fresh){
    if(fresh){
      const planned=earth ? earth.itinerary?.distance ?? Infinity : currentRoute().length;
      const names=SaturdayRide.names(groupSettings.clubCount);
      seasonToday=ridgeSeason.setup(names);lastWon=null;revengeTaken=false;
      saturday=new SaturdayRide({riders:groupSettings.clubCount,routeLength:planned,
        leader:seasonToday.leader,revenge:seasonToday.revenge,greeting:seasonToday.greeting,pad:padFromHere(),imperial:settings.units==='imperial',cars:groupSettings.clubCars,
        festive:december(),
        onCall:line=>ridgeSaturdayHud.say(line,{sound:ride.active && settings.rideAudio && groupSettings.clubCalls}),
        onEvent:saturdayEvent});
      saturdayCoach=new SaturdayCoach(saturday,{ftp:riderFtp,kg:settings.mass,name:sprintLineup.name || '',imperial:settings.units==='imperial',
        say:message=>{if(groupSettings.clubCoach && ride.active)radio(message);},
        ask:prompt=>groupSettings.clubCoach && trainerInfo && raceUI.coachMode()!=='off' ? window.ridgeCoach?.quick?.(prompt) : null});
      coachVoice.setPersona(raceUI.coachPersona());
    }
    saturday.attach(speedGroup);
    saturday.setWeather(skyWeather);
    syncSuit();
  }
  function saturdayPlace(){
    if(!earth || inGranite())return ridgeSaturdayWeather.home;
    const point=earth.pose(),at=earth.graph.coordinates(point.x,point.z);
    return Number.isFinite(at?.latitude) ? at : ridgeSaturdayWeather.home;
  }
  // Which way Pad 39A is from here, if it's near enough to see and too far for the full launch show.
  function padFromHere(){
    if(inGranite())return null;
    const here=saturdayPlace(),k=Math.PI/180,east=(-80.6041-here.longitude)*Math.cos(here.latitude*k),north=28.6083-here.latitude,km=Math.hypot(east,north)*111.2;
    return km>22 && km<130 ? {bearing:(Math.atan2(east,north)/k+360)%360} : null;
  }
  // ---------- Light and weather, on every ride ----------
  // Light: Sunrise (7:00 this morning), Live (the real sun), or a fixed one. Live after dark is Night.
  function worldLight(){return settings.lighting==='seven' ? 'day' : settings.lighting==='now' ? rideDark ? 'night' : 'day' : settings.lighting;}
  const skyLength=()=>{const metres=earth ? earth.itinerary?.distance : currentRoute().length;return (Number.isFinite(metres) ? metres : 34000)/9;};
  // Every frame: what's coming down, and the lightning.
  function stormStep(now){
    if(storyRide){                                  // a story brings its own sky (storySky in world.js)
      if(skyWeather || window.ridgeWeather){skyWeather=storm=skyPlan=window.ridgeWeather=null;world?.setWeather?.(null);world?.flashSky?.(0);}
      ridgeSaturdayHud.rain(0);
      return;
    }
    const kind=settings.weather;
    if(kind==='today'){skyPlan=null;storm=null;skyWeather=ridgeSaturdayWeather.latest;}
    else if(kind==='clear'){skyPlan=null;storm=null;skyWeather=null;}
    else{
      if(skyPlan?.kind!==kind || ride.time<skyPlan.last-1){skyPlan=ridgeSaturdayWeather.plan(kind,skyLength());rainTold=false;}
      skyPlan.last=ride.time;
      ({weather:skyWeather,storm}=skyPlan.at(ride.time));
    }
    const wet=skyWeather?.rain ?? 0,themed=window.ridgeThemes?.current,snowing=themed==='christmas' || themed==='snowday';
    if(ride.active && storm && storm.level>.45 && !storm.passed && now>boltAt){
      if(boltAt){
        stormFlash=1;
        const near=storm.over>.4 ? .35+Math.random()*.65 : .05+storm.level*.12;
        if(settings.rideAudio)setTimeout(()=>{if(ride.active)ridgeSaturdayHud.thunder(near);},near>.35 ? 300+Math.random()*1500 : 3500+Math.random()*3000);
      }
      boltAt=now+(storm.over>.4 ? 7000+Math.random()*11000 : 14000+Math.random()*16000);
    }
    // Two quick blinks and a fade, the way lightning does it.
    const age=stormFlash>0 ? (stormFlash-=.035) : 0,flash=reducedMotion.matches || !storm ? 0 : age>.9 || age>.62 && age<.74 ? 1 : Math.max(0,age)*.35;
    if(storm)storm.flash=flash;
    world?.flashSky?.((storm?.over ?? 0)*flash);
    window.ridgeWeather=skyWeather ? {rain:wet,storm,sky:window.ridgeWeather?.sky ?? null} : null;
    ridgeSaturdayHud.rain(ride.active && settings.rideAudio && !snowing ? wet : 0);
    if(saturday && speedGroup?.director===saturday){saturday.storm=storm;saturday.setWeather(skyWeather);}
    // Weather that turns up mid-ride gets a word, once each time.
    if(kind==='random' && ride.active){
      if(wet>.12 && !rainTold){rainTold=true;showLapToast(snowing ? '🌨️ Here comes the snow' : storm?.over>.05 ? '⛈️ Here comes the storm' : '🌧️ Here comes the rain','Lights on, hold your line');}
      else if(wet<.02)rainTold=false;
    }
  }
  // The scene reads this: who's on the road, and where the sprint gates stand.
  function syncSaturday(){
    const on=Boolean(saturday && speedGroup?.director===saturday);
    window.ridgeSaturday=on ? {director:saturday,
      gates:earth && !inGranite() ? speedGroup.segments.flatMap(s=>[[s.id+'-start',s.start,s,false],[s.id+'-finish',s.finish,s,true]]) : null} : null;
    if(!on){groupWind=0;ridgeSaturdayHud.paint(null);}
    skyAt=0;
  }
  // The sky: the sun moves as you ride, and the clouds follow the weather.
  function saturdaySky(now){
    if(storyRide || now<skyAt || !world?.setLiveSky)return;
    const preset=!['seven','now'].includes(settings.lighting);
    skyAt=now+(settings.weather==='today' && preset ? 4000 : skyPlan ? 1000 : 4000);
    if(settings.weather==='today')void ridgeSaturdayWeather.load(saturdayPlace());
    const when=settings.lighting==='seven' ? new Date(ridgeSaturdayWeather.sevenAm().getTime()+ride.time*1000) : new Date();
    const dark=settings.lighting==='now' && ridgeSaturdayWeather.sun(when,saturdayPlace()).height<-7;
    if(dark!==rideDark){rideDark=dark;world.setLighting(worldLight());}
    // Only touch the sky when it has really changed: relighting the scene isn't free.
    const w=skyWeather,step=(value,by)=>Math.round((value ?? 0)/by);
    const key=[settings.lighting,settings.weather,dark,w && [step(w.rain,.04),step(w.cloud,.03),step(w.gloom,.04)]].join();
    const night=worldLight()==='night';
    if(!preset || key!==skyShown){
      skyShown=key;
      world.setWeather(w);
      const look=night || preset && !w ? null : preset ? ridgeSaturdayWeather.paint(world.lightBase(settings.lighting),w) : ridgeSaturdayWeather.sky(when,saturdayPlace(),w);
      if(window.ridgeWeather)window.ridgeWeather.sky=look;
      world.setLiveSky(look);
      dirty=true;
    }
  }
  function saturdayEvent(kind,data){
    const sound=settings.rideAudio && ride.active;
    // The moments worth filming.
    const film=(...clip)=>ridgeReplay.mark(...clip);
    if(kind==='live')film('start','Off we go','The neutral’s over',{score:3,before:3,after:7});
    else if(kind==='sprint')film(data.place===1 ? 'win' : 'sprint',data.place===1 ? 'You win the '+data.name : ordinal(data.place)+' in the '+data.name,Math.round(data.peak)+' watts at the peak',{score:data.place===1 ? 11 : data.place<=3 ? 8 : 5,before:8,after:2.5,slow:data.place<=3});
    else if(kind==='santa-caught')film('santa','You caught Santa','Seventy seconds flat out',{score:10,before:6,after:6});
    else if(kind==='back')film('back','Back in the group','Dropped, chased, and made it',{score:7,before:9,after:3});
    else if(kind==='rocket')film('rocket','Rocket over the Cape','Launch from the Space Coast',{score:8,before:1,after:12});
    else if(kind==='storm')film('storm','The storm rolls in','Lights on',{score:6,before:3,after:8});
    else if(kind==='gap' && speedGroup.slot>=speedGroup.columns)film('bridge',data.name.split(' ')[0]+' lets the wheel go','You close the gap',{score:3.5,before:2,after:8});
    else if(kind==='surge')film('nemesis',data.name.split(' ')[0]+' lights it up','And you hold the wheel',{score:3,before:1,after:9});
    else if(kind==='standings'){
      if(data.order[0]==='You')lastWon=data;
      const angry=seasonToday?.revenge;
      if(angry && data.order.includes('You') && data.order.indexOf(angry)>=0 && data.order.indexOf(angry)<data.order.indexOf('You'))revengeTaken=true;
    }
    if(kind==='car'){if(sound)ridgeSaturdayHud.whoosh();}
    else if(kind==='live')showLapToast('Neutral’s over','Ride on! Regroup after every sprint');
    else if(kind==='surge')showLapToast(data.name.split(' ')[0]+' surges!','Hold the wheel. Stay in the green');
    else if(kind==='gap'){if(speedGroup.slot>=speedGroup.columns)showLapToast('Gap!',data.name.split(' ')[0]+' let the wheel go. Close it up');}
    else if(kind==='dropped')showLapToast('You’re off the back',data.wait ? 'Keep pushing: the group will sit up for you' : 'Nobody’s waiting. Chase!');
    else if(kind==='back')showLapToast('Back in the group','Get on a wheel and recover');
    else if(kind==='sprint' && data.place<=3)showLapToast(['','🥇 You won the sprint!','🥈 Second!','🥉 Third!'][data.place],data.name+' · '+data.points+' points, '+data.total+' today');
    else if(kind==='santa'){showLapToast('🎅 Santa’s up the road!','Hold the group’s pace to reel him in');if(sound)ridgeSaturdayHud.bells();}
    else if(kind==='santa-away')showLapToast('Santa got away',data.again ? 'He’ll be back later in the ride' : 'Try him again next ride');
    else if(kind==='santa-caught'){
      if(sound)ridgeSaturdayHud.bells(14);
      // A simulated ride can chase him, but the suit is earned with your own legs.
      if(!trainerInfo){showLapToast('🎅 You caught Santa!','Catch him on your trainer to win his suit');return;}
      const first=!santaSuit().won;
      save(santaKey,{won:santaSuit().won ?? new Date().getFullYear(),wear:first ? true : santaSuit().wear===true});
      syncSuit();
      showLapToast('🎅 You caught Santa!',first ? 'His suit is yours, and you’re wearing it' : 'Twice in one season!');
    }
  }
  function syncSuit(){
    const suit=santaSuit();
    el('santa-suit-row').hidden=!suit.won;
    el('santaSuit').checked=suit.wear===true;
    world?.setJerseySuit?.(suit.won && suit.wear ? 'santa' : clubRide() && ridgeSeason.leader()==='You' ? 'leader' : null);
  }
  el('santaSuit').addEventListener('change',event=>{save(santaKey,{...santaSuit(),wear:event.target.checked});syncSuit();dirty=true;});
  for(const key of ['clubCars','clubCalls','clubCoach']){
    const input=el('groups-'+key);
    input.addEventListener('change',()=>{
      groupSettings[key]=input.type==='checkbox' ? input.checked : input.value;
      save(groupSettingsKey,groupSettings);
      if(saturday){saturday.o.cars=groupSettings.clubCars;syncSaturday();}
      dirty=true;
    });
  }
  function beginRide(now) {
    autoPaused=false;
    pedaling.reset();
    rideArmed=pedalDetected=false;
    previewStation=false;
    ride.active=true;
    if(!ride.time && speedGroup && speedGroup.time===0)prepareSpeedGroups(ride.distance);
    framePacer.reset();
    last=now;
    if(!ride.time && bucketTraining.enabled())bucketTraining.reset();
    if (!benchmarkPage && !historyCapture && trainerInfo) {
      const startedAt=Date.now();
      const mode=storyRide ? 'Story ride' : structuredRide ? 'Structured workout' : outbreak ? 'Zombie Outbreak' : heist ? 'Teddy Heist' : courier ? 'Courier Run' :
        bucketTraining.enabled() ? 'Power Buckets' : speedGroup ? 'Group Ride' : groupMode==='traditional' ? 'Traditional Paceline' :
        inGranite() ? 'Granite Pass World' : earth ? 'Central Florida' : 'Free Ride';
      const title=selectedWorkout?.title ?? (inGranite() ? earth.itinerary?.name ?? 'Granite Pass World · '+earth.pose().name :
        earth ? earth.itinerary?.name ?? (earth.graph.index ? 'Central Florida · ' : 'DeBary · ')+earth.pose().name : mapped ? 'Seminole Cyclists Signature Saturday' :
        freeRide() ? 'Granite Pass' : mode);
      historyCapture=new RideHistoryCapture({
        id:crypto.randomUUID?.() ?? 'ride-'+startedAt+'-'+Math.random(),kind:'ride',routesDone:[],
        startedAt,day:calendarDay(new Date(startedAt)),title,mode,source:'Trainer',trainingSource:'measured',ftp:riderFtp,weightKg:settings.mass
      });
      captureHistory(now,true);
    } else if(historyCapture) {
      historyCapture.segment++;
      captureHistory(now,true);
    }
    if (courier || heist || (mapped || outbreak || structuredRide || inGranite()) && settings.rideAudio) enableRideAudio();
    if (trainerInfo && heist?.outcome!=='caught') {
      if (!workout) {
        workout = new TrainerWorkout(Date.now(),now);
        workout.earth=Boolean(earth) && !inGranite();
        lastFitBackup = -Infinity;
      }
      workout.start(now,trainerSample(now));
    }
    if (shiftPendingForStart) {
      shiftPendingForStart=false;
      if (trainerInfo && !virtualGears) void setTrainerControl(true,true);
    }
    updateState();
  }
  function sceneryPreparing(){
    return !benchmarkPage && !ride.active && !rideArmed && !ride.time &&
      world?.sceneryReady?.(currentRoute(),ridePoint())===false;
  }
  function armRide() {
    if (!world || userConnecting() || ride.active || sag==='stopped') return;
    if(sceneryPreparing())return;
    if (ride.finished && finishSummary && !structuredRide) { startNextLap(); return; }
    if (ride.finished || (!heist && ride.distance>=currentRoute().length)) reset();
    pedalDetected=false;
    rideArmed=true;
    if (courier || heist || (mapped || outbreak || structuredRide) && settings.rideAudio) enableRideAudio();
    updateState();
  }
  function cancelStart() {
    rideArmed=pedalDetected=false;
    updateState();
  }
  function pauseRide(show=false,automatic=false) {
    ride.active=false;
    autoPaused=automatic;
    if(automatic)ride.speed=0;
    pedaling.reset();
    structuredRide?.suspend();
    clearBrakes();
    pauseWorkout();
    updateState();
    if (show) {
      pendingPause=true;
      showPauseDialog();
    }
  }
  function showPauseDialog() {
    if (!pendingPause || pauseDialog.open || document.hidden || document.body.dataset.screen!=='ride') return;
    pauseWasFullscreen=Boolean(document.fullscreenElement);
    pauseDialog.returnValue='resume';
    updatePauseConnection();
    pauseDialog.showModal();
  }
  function resumePausedRide() {
    if (reconnectTrainerDevice && !trainer.device?.gatt.connected) {
      pendingPause=true;
      showPauseDialog();
      return;
    }
    if (trainerInfo && !hasFreshPower()) armRide();
    else beginRide(performance.now());
  }
  function rideSummaryStats() {
    const stats=rideMetrics, unit=units();
    const avg=(sum,time)=>time ? sum/time : null;
    const num=(value,digits,suffix)=>Number.isFinite(value) ? value.toFixed(digits)+' '+suffix : '—';
    const avgPower=avg(stats.work,stats.powerTime);
    return [
      ['Ride time',formatTime(ride.time),true],
      ['Distance',formatDistance(ride.travelled),true],
      ['Average speed',num(ride.time ? ride.travelled/ride.time*unit.speedFactor : null,1,unit.speed),true],
      ['Climbing',Math.round(ride.ascent*unit.heightFactor)+' '+unit.height,true],
      ['Average power',num(avgPower,0,'W')],
      ['Average W/kg',num(avg(stats.powerKg,stats.powerTime),2,'W/kg')],
      ['Peak power',stats.powerTime ? Math.round(stats.maxPower)+' W' : '—'],
      ['Work',stats.powerTime ? Math.round(stats.work/1000)+' kJ' : '—'],
      ['Average heart rate',num(avg(stats.heartSum,stats.heartTime),0,'bpm')],
      ['Peak heart rate',stats.heartTime ? Math.round(stats.maxHeart)+' bpm' : '—'],
      ['Average cadence',num(avg(stats.cadenceSum,stats.cadenceTime),0,'rpm')],
      ['Top speed',num(stats.maxSpeed*unit.speedFactor,1,unit.speed)],
      ...speedGroupSummaryRows(speedGroup?.summary(),formatTime,unit)
    ];
  }
  function showRideSummary(rows,stored,fit,seconds,simulated=false) {
    const dialog=el('ride-summary');
    el('ride-summary-title').textContent=seconds>=3600 ? 'Great ride!' : seconds>=1200 ? 'Nice ride!' : 'Ride saved';
    el('ride-summary-note').textContent=simulated ? 'Simulator session · excluded from training history.' :
      stored ? 'Saved to your calendar.' : 'Browser storage is unavailable, so this ride could not be saved.';
    el('ride-summary-stats').replaceChildren(...rows.map(([name,value,headline])=>{
      const cell=document.createElement('div');
      if (headline) cell.className='headline';
      const label=document.createElement('dt'), reading=document.createElement('dd');
      label.textContent=name; reading.textContent=value;
      cell.append(label,reading);
      return cell;
    }));
    el('ride-summary-replay').hidden=!ridgeReplay.ready;
    el('ride-summary-fit').hidden=!fit;
    el('ride-summary-strava').hidden=!fit;
    if (!dialog.open) dialog.showModal();
  }
  el('ride-summary-fit').addEventListener('click',()=>el('saved-ride-download').click());
  // Strava: save the FIT to the phone and open Strava's upload page in a new tab to pick it.
  el('ride-summary-strava').addEventListener('click',()=>el('saved-ride-download').click());
  el('ride-summary-feedback').addEventListener('click',()=>{ el('ride-summary').close(); el('saved-ride-feedback').click(); });
  // ---------- The Broadcast Replay ----------
  let filmed={};
  function raceFilm(){
    const said=race.nemesisSaid;
    if(said && filmed.foe!==said.at){filmed.foe=said.at;if(Math.abs(race.nemesis.distance-race.player.distance)<45)ridgeReplay.mark('nemesis',race.nemesis.name+' makes his move',said.text,{score:8,before:2,after:9});}
    if(race.playerFinish!==null && filmed.race!==race){
      filmed.race=race;
      const s=race.standing();
      ridgeReplay.mark(s.position===1 ? 'win' : 'finish',s.position===1 ? 'You win!' : ordinal(s.position)+' of '+s.field,race.name,{score:12,before:9,after:3,slow:true});
    }
  }
  /* Plays the highlights and comes back to where you were: `from` are the windows to close meanwhile. */
  function watchReplay(from=[]){
    if(!world || !ridgeReplay.ready || ridgeReplay.playing || ride.active)return;
    showFilm({windows:from.filter(dialog=>dialog?.open),title:'That’s your ride',text:replayNote});
  }
  // Which map a film belongs to, so it can be played back months later.
  function filmMap(){
    if(benchmarkPage || courier || heist || outbreak)return null;
    const sky=window.ridgeSaturday?.sky ?? null;
    if(earth)return inGranite() ? {map:'granite'} : {map:earth.graph.uploaded ? 'uploaded' : 'florida',origin:earth.graph.data.origin,...(sky ? {sky} : {})};
    if(mapped)return {map:reverseMap ? 'seminole-reverse' : 'seminole',...(sky ? {sky} : {})};
    return currentRoute()===Route ? {map:'pass'} : null;
  }
  /* The highlights of any ride in the history. Returns what to tell the rider if it can't be shown. */
  let filming=false;
  async function watchSaved(saved,detail,from=[],after=null){
    if(ride.active)return 'Finish or pause your ride first.';
    if(filming || ridgeReplay.playing)return '';
    filming=true;
    try{
      if(!ensureWorld())return 'The 3D view could not start on this device.';
      const unit=units(),film=await ridgeFilms.open(saved,detail,unit);
      if(!film.clips.length)return film.note;
      const windows=from.filter(dialog=>dialog.open);
      // Closed the page while it was loading? Then don't start.
      if(windows.length<from.length || ride.active)return '';
      const watts=saved.metrics?.avgPower;
      showFilm({windows,list:film.clips,sky:film.sky,after,title:saved.title || 'That’s your ride',
        text:[Number.isFinite(saved.distance) ? formatDistance(saved.distance)+' in '+formatTime(saved.seconds) : formatTime(saved.seconds),Number.isFinite(watts) ? Math.round(watts)+' watts average' : '',film.note].filter(Boolean).join(' · ')});
      return '';
    }catch(error){console.error('Ride film',error);return 'Could not film this ride. Check your connection and try again.';}
    finally{filming=false;}
  }
  window.ridgeWatch=watchSaved;
  if(new URLSearchParams(location.search).get('debug-frames')==='1')window.__ridgeFilm=()=>ridgeReplay.film(filmMap());
  function showFilm({windows=[],list=null,title,text,sky=null,after=null}){
    const setup=document.body.dataset.screen!=='ride',unit=units();
    for(const dialog of windows)dialog.close();
    el('ride-screen').hidden=false;document.body.dataset.screen='ride';
    const scene=window.ridgeSaturday,weather=window.ridgeWeather,rides=Object.create(settings,{camera:{value:'chase'}});
    const opened=ridgeReplay.open({sound:settings.rideAudio,unit:{factor:unit.speedFactor,name:unit.speed.toUpperCase()},title,text,list,
      built:(route,point)=>world.sceneryReady(route,point),
      draw(frame){
        window.ridgeSaturday={director:{car:frame.car,sleigh:frame.sleigh,rocket:frame.rocket}};
        Object.defineProperty(rides,'fov',{value:frame.shot.fov,configurable:true});
        Object.defineProperty(rides,'era',{value:frame.tale ? {name:frame.tale.era,cast:frame.tale} : null,configurable:true});
        Object.defineProperty(rides,'shot',{value:frame.shot,configurable:true});
        world.draw(frame.point,frame.phase,rides,Math.max(.001,frame.dt),null,frame.speed*unit.speedFactor,unit.speed,frame.bots,frame.lane,frame.time,frame.route,null,frame.route,null,null,[],false,[],null,false);
      },
      close(){
        window.ridgeSaturday=scene;window.ridgeWeather=weather;skyShown='';
        if(setup){el('ride-screen').hidden=true;document.body.dataset.screen='setup';}
        if(sky)world.setLiveSky?.(null);
        skyAt=0;ridgeSaturdayHud.rain(0);world.snap();dirty=true;last=performance.now();
        for(const dialog of windows.reverse())dialog.showModal();
        after?.();
      }});
    if(opened && sky){window.ridgeWeather=null;world.setWeather?.(null);world.setLiveSky?.(sky);}
    if(!opened){if(setup){el('ride-screen').hidden=true;document.body.dataset.screen='setup';}for(const dialog of windows.reverse())dialog.showModal();}
  }
  let replayNote='';
  el('ride-summary-replay').addEventListener('click',()=>watchReplay([el('ride-summary')]));
  el('finish-replay').addEventListener('click',()=>watchReplay());
  // The coffee stop: what the ride did for the season, and what everyone has to say about it.
  function coffeeStop(){
    if(!saturday || !speedGroup || speedGroup.director!==saturday || ride.time<600)return null;
    return ridgeSeason.finish({real:Boolean(trainerInfo),seconds:ride.time,points:saturday.points,tally:saturday.tally,stats:{...saturday.stats},
      names:speedGroup.groups[0].bots.map(bot=>bot.name),lastWon,revengeTaken});
  }
  function saveAndEndRide(withSummary=true) {
    replayNote=formatDistance(ride.travelled)+' in '+formatTime(ride.time)+(rideMetrics.powerTime ? ' · '+Math.round(rideMetrics.work/rideMetrics.powerTime)+' watts average' : '');
    ridgeReplay.closing('Rolling home',replayNote);
    const coffee=coffeeStop(),tale=storyRide ? ridgeStory.finish() : storyTale;
    storyRide=storyTale=null;
    const summaryRows=withSummary && ride.time>0 ? rideSummaryStats() : null, rideSeconds=ride.time;
    pauseWorkout();
    saveHistory(performance.now());
    const fit=workout && recentFit?.startedAt===workout.startedAt;
    const summary={seconds:ride.time,distance:ride.travelled,source:trainerInfo ? 'Trainer' : 'Simulator',fit:fit ? recentFit.startedAt : null};
    const stored=save('ridge-ride-last-session-v1',summary);
    paintSavedRide(summary,stored);
    returnToSetup();
    if(tale)selectedWorkout=null;
    reset();
    if (summaryRows) showRideSummary(summaryRows,stored,fit,rideSeconds,summary.source==='Simulator');
    if (coffee) ridgeSeason.open(coffee,{festive:december(),replay:ridgeReplay.ready ? dialog=>watchReplay([dialog,el('ride-summary')]) : null});
    if (tale) ridgeStory.curtain(tale,{replay:ridgeReplay.ready ? dialog=>watchReplay([dialog,el('ride-summary')]) : null});
    syncSuit();
  }
  el('finish-done').addEventListener('click',()=>saveAndEndRide(false));
  function discardRide() {
    ridgeReplay.reset();
    if(storyRide || storyTale){storyRide=storyTale=null;ridgeStory.end();selectedWorkout=null;}
    if(historyCapture)void rideCalendarStore.deleteCheckpoint(historyCapture.info.id).catch(()=>{});
    // Throw the ride away: no history entry, and drop its FIT from the download slot.
    if (workout && recentFit?.startedAt===workout.startedAt) {
      recentFit=null;
      fitStored=false;
      try { localStorage.removeItem(exportKey); } catch {}
    }
    workout=null;
    historyCapture=null;
    returnToSetup();
    reset();
  }
  function paintSavedRide(summary,stored=true) {
    if (!summary?.seconds) return;
    el('saved-ride-banner').hidden=false;
    el('saved-ride-summary').textContent=(summary.source==='Simulator' ? 'Simulator session ended' :
      stored ? summary.source+' ride saved' : summary.source+' ride ended · Browser storage unavailable')
      +' · '+formatTime(summary.seconds)+' · '+formatDistance(summary.distance);
    el('saved-ride-download').hidden=summary.fit==null || summary.fit!==recentFit?.startedAt;
    el('saved-ride-strava').hidden=el('saved-ride-download').hidden;
  }
  function playPause() {
    if (!world || userConnecting() || sag==='stopped') return;
    if (ride.active) { pauseRide(true); return; }
    if (rideArmed) { cancelStart(); return; }
    if(autoPaused){autoPaused=false;armRide();return;}
    if (ride.finished && earth?.itinerary) { el('show-finish').click(); return; }
    if (ride.finished && finishSummary && !structuredRide) { startNextLap(); return; }
    if (trainerInfo) { armRide(); return; }
    if (ride.finished || (!heist && ride.distance>=currentRoute().length)) reset();
    beginRide(performance.now());
  }
  function ridePlay() {
    if (!ride.active && !rideArmed && !ride.time && !ride.finished) armRide();
    else playPause();
  }
  const optionsDialog=el('ride-options');
  const pauseDialog=el('fullscreen-paused');
  pauseDialog.addEventListener('close',()=>{
    if (pauseDialog.open || pauseDialog.returnValue==='keep-paused') return;
    pendingPause=false;
    if (pauseDialog.returnValue==='end') saveAndEndRide();
    else if (pauseDialog.returnValue==='discard') discardRide();
    else if (document.body.dataset.screen==='ride' && !ride.finished) resumePausedRide();
  });
  document.addEventListener('fullscreenchange',()=>{
    if (pauseDialog.open && pauseWasFullscreen && !document.fullscreenElement && !document.hidden) pauseDialog.close('resume');
  });
  el('saved-ride-download').addEventListener('click',()=>el('download-ride').click());
  el('saved-ride-feedback').addEventListener('click',event=>{
    const id=event.currentTarget.dataset.ride;
    if(id)void window.rideCalendar.openActivity(id,{feedback:true});
  });
  el('finish-feedback').addEventListener('click',event=>{
    const id=event.currentTarget.dataset.ride;
    if(!id)return;
    nextLapAt=Infinity;
    void window.rideCalendar.openActivity(id,{feedback:true});
  });
  paintSavedRide(load('ridge-ride-last-session-v1'));
  function openRide(){
    if (userConnecting() || !ensureWorld()) return;
    document.body.dataset.screen='ride';
    void syncScreenWakeLock();
    el('ride-screen').hidden=false;
    rideView.append(optionsDialog);
    world.snap();
    updateState();
    if (!document.fullscreenElement) void rideView.requestFullscreen?.().catch(()=>{});
    (el('stage-start').hidden ? rideView : el('stage-start')).focus({preventScroll:true});
  }
  el('open-ride').addEventListener('click',openRide);
  function returnToSetup() {
    optionsDialog.close();
    pendingPause=false;
    if (pauseDialog.open) pauseDialog.close('keep-paused');
    if (ride.active) pauseRide();
    cancelStart();
    if (document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
    el('ride-screen').hidden=true;
    document.body.dataset.screen='setup';
    void syncScreenWakeLock();
    document.body.append(optionsDialog);
    el('open-ride').focus({preventScroll:true});
  }
  function openRideOptions(setup=false) {
    if(optionsDialog.open)return;
    el('ride-options-title').textContent=setup ? 'Ride setup' : 'Ride settings';
    el('close-ride-options').textContent=setup ? 'Back to ride' : 'Close';
    el('options-playback').hidden=setup;
    optionsDialog.showModal();
    optionsDialog.scrollTop=0;
  }
  el('return-setup').addEventListener('click',()=>openRideOptions(true));

  // Confirmation pop-up for saving or discarding from the pause menu.
  const confirmDialog=el('ride-confirm');
  let confirmAction=null;
  function confirmRide(kind) {
    const saving=kind==='end';
    el('ride-confirm-title').textContent=saving ? 'Save and end this ride?' : 'Discard this ride?';
    el('ride-confirm-detail').textContent=saving
      ? (trainerInfo ? 'Your ride ('+formatTime(ride.time)+' · '+formatDistance(ride.travelled)+') will be saved to your calendar and the ride will end.' :
        'End this simulator session and review your stats. Simulator rides are excluded from training history.')
      : 'This ride ('+formatTime(ride.time)+' · '+formatDistance(ride.travelled)+') will be deleted. It won\'t be saved and can\'t be recovered.';
    el('ride-confirm-ok').textContent=saving ? 'Yes, save ride' : 'Yes, discard';
    el('ride-confirm-ok').classList.toggle('danger',!saving);
    el('ride-confirm-ok').classList.toggle('primary',saving);
    confirmAction=kind;
    confirmDialog.returnValue='cancel';
    confirmDialog.showModal();
  }
  el('pause-save-end').addEventListener('click',()=>confirmRide('end'));
  el('pause-discard').addEventListener('click',()=>confirmRide('discard'));
  confirmDialog.addEventListener('close',()=>{
    const kind=confirmAction;
    confirmAction=null;
    if (confirmDialog.returnValue==='confirm' && kind && pauseDialog.open) pauseDialog.close(kind);
  });

  // Touch-to-reveal ride controls and the centre play/pause button.
  const centerPlay=el('center-play');
  let controlsTimer=0;
  function revealControls(duration=4000) {
    rideView.dataset.controls='shown';
    clearTimeout(controlsTimer);
    controlsTimer=setTimeout(()=>{ rideView.dataset.controls='hidden'; },duration);
  }
  rideView.dataset.controls='hidden';
  for (const type of ['pointerdown','touchstart','mousedown']) rideView.addEventListener(type,event=>{
    if (event.target.closest?.('dialog')) return;
    revealControls();
  },{capture:true,passive:true});
  rideView.addEventListener('pointermove',event=>{
    if (event.pointerType==='mouse' && (Math.abs(event.movementX)+Math.abs(event.movementY))>2) revealControls(2500);
  });
  rideView.addEventListener('keydown',event=>{ if (event.key==='Tab') revealControls(); });
  centerPlay.addEventListener('click',()=>{
    playPause();
    revealControls(1500);
  });
  for (const key of ['open-setup-options','open-ride-options']) el(key).addEventListener('click',()=>openRideOptions());
  el('stage-start').addEventListener('click', armRide);
  el('stage-cancel').addEventListener('click', cancelStart);
  el('stage-pedal').addEventListener('click',()=>{
    if (rideArmed && !trainerInfo) beginRide(performance.now());
  });
  syncExport();
  el('play').addEventListener('click', playPause);
  dashboard.play.addEventListener('click',ridePlay);
  el('heist-again').addEventListener('click',armRide);
  el('outbreak-retry').addEventListener('click',armRide);
  el('outbreak-home').addEventListener('click',returnToSetup);
  el('heist-free-ride').addEventListener('click',()=>{
    selectMode('ride');
    returnToSetup();
  });
  el('reset').addEventListener('click', () => reset());
  el('regroup').addEventListener('click', () => {
    if (pacelineCount()) {
      if(earthRiders)earthRiders.regroup(ride.speed);
      else paceline.clear();
      dirty=true;
      return;
    }
    if (!pacerCount() || courier?.groupWaiting) return;
    if(earthRiders)earthRiders.regroup(ride.speed);
    else pack.reset(pacerCount(),pack.route.distanceAtStation(ridePoint().station),ride.speed);
    passing = false;
    dirty = true;
  });
  // One-tap regroup on the ride screen, mirroring the menu's "Regroup ahead" button.
  const quickRegroup=el('quick-regroup');
  const syncQuickRegroup=()=>{ quickRegroup.hidden=el('regroup').disabled || Boolean(earth && !earthRiders); };
  new MutationObserver(syncQuickRegroup).observe(el('regroup'),{attributes:true,attributeFilter:['disabled']});
  syncQuickRegroup();
  quickRegroup.addEventListener('click',()=>{
    el('regroup').click();
    quickRegroup.classList.remove('flash');
    void quickRegroup.offsetWidth;
    quickRegroup.classList.add('flash');
  });
  function previewAt(distance) {
    if (canScrub()) reset(distance,true,mapped,ride.active && distance < currentRoute().length);
  }
  for (const input of positionInputs) input.addEventListener('input', () => {
    previewAt(Math.min(currentRoute().length,input.valueAsNumber));
  });
  for (const cave of routeCaves) {
    const shortcut = document.createElement('button');
    shortcut.type = 'button';
    shortcut.textContent = cave.name;
    shortcut.setAttribute('aria-label','Preview ' + cave.name);
    shortcut.addEventListener('click',() => previewAt(Route.distanceAtStation(cave.alcove ? cave.alcove - 13 : cave.start + 8)));
    el('cave-shortcuts').appendChild(shortcut);
  }
  el('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rideView.requestFullscreen();
    } catch (error) { console.warn(error); }
  });
  const bearPreview = document.createElement('button');
  bearPreview.type = 'button';
  bearPreview.textContent = 'Bear chase';
  bearPreview.setAttribute('aria-label','Preview bear chase');
  bearPreview.addEventListener('click',() => {
    if (!canScrub()) return;
    if (!settings.bearChallenge) setSetting('bearChallenge',true);
    previewAt(Route.distanceAtStation(chaseZone.start - 18));
  });
  el('cave-shortcuts').appendChild(bearPreview);
  for (const stop of seminoleStops) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = stop.name;
    button.addEventListener('click',()=>{
      if (!mapped || !canScrub()) return;
      const distance=stop.distance === null ? 0 : reverseMap ? reverseSeminoleDistance(stop.distance) : stop.distance;
      if (stop.distance === null) reset(0);
      else previewAt(distance);
    });
    el('seminole-shortcuts').appendChild(button);
  }
  const sagShortcut = document.createElement('button');
  sagShortcut.type = 'button';
  sagShortcut.textContent = 'Preview El Cheapo SAG';
  sagShortcut.addEventListener('click',() => { if (mapped) previewAt(sagDistance() - elCheapoApproach - 15); });
  el('seminole-shortcuts').insertBefore(sagShortcut,el('seminole-shortcuts').lastElementChild);
  const stationShortcut = document.createElement('button');
  stationShortcut.type = 'button';
  stationShortcut.textContent = 'View El Cheapo station';
  stationShortcut.addEventListener('click',() => {
    if (!mapped || !canScrub()) return;
    reset(sagDistance(),true);
    previewStation = true;
  });
  sagShortcut.after(stationShortcut);
  for (const segment of seminoleSprints) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent='Preview '+segment.name;
    button.addEventListener('click',()=>{
      if (mapped && reverseMap) previewAt(segment.start-125);
    });
    button.dataset.sprintPreview='';
    el('seminole-shortcuts').append(button);
  }
  const insetMap = createRideMap(el('ride-map'));
  const fullSeminoleMap = createRideMap(el('seminole-map'));
  let followMap = true;
  const mapSizeKey='ridge-ride-map-size';
  let smallMap=load(mapSizeKey)==='small';
  const mapSizes=rideView.querySelectorAll('button[data-map-size]');
  const mapViews=rideView.querySelectorAll('button[data-map-overview]');
  function syncMapControls(){
    rideView.dataset.mapSize=smallMap ? 'small' : 'large';
    for(const button of mapSizes){
      button.setAttribute('aria-pressed',String(smallMap));
      button.textContent=smallMap ? '⤢' : '⤡';
      button.setAttribute('aria-label',smallMap ? 'Bigger map' : 'Smaller map');
      button.title=smallMap ? 'Bigger map' : 'Smaller map';
    }
    for(const button of mapViews){
      button.setAttribute('aria-pressed',String(!followMap));
      button.textContent=followMap ? 'Whole route' : 'Zoom in';
      button.title=followMap ? 'Show the whole route' : 'Zoom in on your position';
    }
    dirty=true;
  }
  for(const button of mapSizes)button.addEventListener('click',()=>{
    smallMap=!smallMap;
    save(mapSizeKey,smallMap ? 'small' : 'large');
    syncMapControls();
  });
  for(const button of mapViews)button.addEventListener('click',()=>{
    followMap=!followMap;
    syncMapControls();
  });
  syncMapControls();
  const mapResize = new ResizeObserver(() => { dirty = true; });
  mapResize.observe(el('ride-map'));
  mapResize.observe(el('earth-mini'));
  mapResize.observe(el('seminole-map'));

  function syncGearDisplay() {
    const shiftingLocked=wattTarget!==null || appliedWattTarget!==null || structuredGearLock();
    el('gear-display').textContent = 'Gear ' + selectedGear + ' / ' + virtualGearCount;
    el('shift-down').disabled = shiftingLocked || selectedGear === 1;
    el('shift-up').disabled = shiftingLocked || selectedGear === virtualGearCount;
    el('trainer-gears').disabled = !gradeEnabled || shiftingLocked;
    el('trainer-gears').checked = virtualGears;
  }
  function shiftGear(direction) {
    if (wattTarget!==null || appliedWattTarget!==null || structuredGearLock()) return false;
    const next = range(selectedGear + direction,1,virtualGearCount);
    if (next === selectedGear) return false;
    selectedGear = next;
    lastShiftAt = performance.now();
    syncGearDisplay();
    if (trainerInfo && (trainerInfo.controlPoint || trainerInfo.simulation) && !virtualGears) {
      if (ride.active) void setTrainerControl(true,true);
      else shiftPendingForStart=true;
    } else void checkTrainerGrade(lastShiftAt,ridePoint().grade);
    paintTrainerDiagnostic();
    return true;
  }
  el('shift-down').addEventListener('click',() => shiftGear(-1));
  el('shift-up').addEventListener('click',() => shiftGear(1));
  syncGearDisplay();
  function clearBrakes() {
    brakeKey = false;
    brakePointer = false;
    el('brake').removeAttribute('data-active');
  }
  const brakeButton = el('brake');
  brakeButton.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    brakeButton.setPointerCapture(event.pointerId);
    brakePointer = true;
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture','blur']) {
    brakeButton.addEventListener(name, () => { brakePointer = false; });
  }
  brakeButton.addEventListener('keydown',event=>{
    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      brakePointer = true;
    }
  });
  brakeButton.addEventListener('keyup',()=>{brakePointer=false;});
  window.addEventListener('blur',clearBrakes);
  document.addEventListener('keyup', event => {
    if (event.code === 'KeyB') brakeKey = false;
    const steerKey={KeyA:'left',KeyD:'right',ArrowLeft:'left',ArrowRight:'right'}[event.code];
    if (steerKey) ridgeSteering.key(steerKey,false);
  });
  // The first time you steer, say so (once per ride).
  ridgeSteering.on(()=>{if(earth && ride.active && !speedGroup)showLapToast('You’re steering','Your line is yours now: paddles or A / D move you across the road');});
  function ringBell() {
    bellUntil = performance.now() + 850;
    el('bell-notice').hidden = false;
    enableRideAudio();
    playTone('sine',1540,1470,.075,.22);
    playTone('sine',1390,1320,.075,.22,.11);
  }
  function enableRideAudio() {
    if (!window.AudioContext) return;
    try {
      audioContext ??= new AudioContext();
      if (audioContext.state !== 'running') audioContext.resume().catch(()=>{});
    } catch {}
  }
  function playTone(type,startPitch,endPitch,volume,duration,offset=0) {
    if (!audioContext) return;
    const start = audioContext.currentTime + offset;
    const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startPitch,start);
    oscillator.frequency.exponentialRampToValueAtTime(endPitch,start+duration);
    gain.gain.setValueAtTime(volume,start);
    gain.gain.exponentialRampToValueAtTime(.001,start+duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start+duration+.01);
  }
  function playBridgeJoints(point,route) {
    if (!ride.active || !mapped || !point.bridge || !settings.rideAudio || ride.speed<.6 || audioContext?.state!=='running') {
      lastBridgeJoint=null;
      return;
    }
    const station=route.reverse ? reverseSeminoleDistance(point.distance) : point.distance;
    const joint=Math.floor(station/bridgeJointInterval);
    if (lastBridgeJoint!==null && joint!==lastBridgeJoint) {
      playTone('triangle',125,58,.045,.11);
      playTone('triangle',93,48,.026,.10,Math.min(.23,1.02/ride.speed));
    }
    lastBridgeJoint=joint;
  }
  function soundTeddyEntrance(chaser) {
    const pursuing=Boolean(settings.bearChallenge && chaser?.active && chaser.zone.kind!=='soapbox');
    if (pursuing && !teddyPursuing && settings.rideAudio && audioContext?.state==='running') {
      playTone('triangle',105,33,.15,.29);
    }
    teddyPursuing=pursuing;
  }
  el('bell').addEventListener('click',ringBell);

  document.addEventListener('keydown', (event) => {
    if (benchmarkPage) return;
    if (document.body.dataset.screen!=='ride' || document.querySelector('dialog[open]')
      || event.target.matches?.('input,select,textarea') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyB') {
      event.preventDefault();
      brakeKey = true;
      return;
    }
    // Steering: A and D always; the arrow keys too during a race (there are no turns to choose).
    const steerKey={KeyA:'left',KeyD:'right',...(racing() ? {ArrowLeft:'left',ArrowRight:'right'} : {})}[event.code];
    if(earth && steerKey){event.preventDefault();ridgeSteering.key(steerKey,true);return;}
    if(earth && !event.repeat){
      const action={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'straight',ArrowDown:'uturn',KeyU:'uturn'}[event.code];
      if(action){event.preventDefault();chooseEarth(action);return;}
      if(!trainerInfo && ['Equal','Minus'].includes(event.code)){
        event.preventDefault();setSetting('power',range(settings.power+(event.code==='Equal' ? 10 : -10),0,800));return;
      }
    }
    if (mapped && event.code === 'KeyU' && !event.repeat) { setSeminoleDirection(!reverseMap); return; }
    if (event.code === 'KeyG' && !event.repeat) { ringBell(); return; }
    if (event.code === 'KeyR' && !event.repeat && !el('regroup').disabled) { el('regroup').click(); return; }
    if (outbreak && !event.repeat) {
      const action={KeyP:'powerUp',ArrowLeft:'left',ArrowRight:'right',Digit1:'left',Digit2:'right'}[event.code];
      if (action && outbreakActions.dispatch(action)) { event.preventDefault(); return; }
    }
    const leftRoute = event.code === 'Digit1' || event.code === 'ArrowLeft';
    const rightRoute = event.code === 'Digit2' || event.code === 'ArrowRight';
    if (courier && (leftRoute || rightRoute)) {
      if (courier.canChoose(currentRoute().at(ride.distance).station)) {
        event.preventDefault();
        if (!event.repeat) selectRoad(leftRoute ? 'hill' : 'cave');
      }
      return;
    }
    if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      event.preventDefault();
      if (!event.repeat) {
        const direction=event.code === 'BracketLeft' ? -1 : 1;
        if (wattTarget!==null) adjustWattTarget(direction);
        else shiftGear(direction);
      }
      return;
    }
    if (event.target.matches?.('button')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        if (rideArmed && !trainerInfo) beginRide(performance.now());
        else ridePlay();
      }
    }
    if (event.code === 'KeyC' && !event.repeat) setSetting('camera', settings.camera === 'chase' ? 'first' : 'chase');
    if (!trainerInfo && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      setSetting('power', range(settings.power + (event.key === 'ArrowUp' ? 10 : -10), 0, 800));
    }
  });

  function ghostAt(time) {
    const samples = sessionBest?.samples;
    if (!freeRide() || ride.turned || !settings.ghost || !ride.time || ride.preview || !samples?.length || time > sessionBest.time) return null;
    let low = 0, high = samples.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (samples[mid].t > time) high = mid;
      else low = mid;
    }
    const a = samples[low], b = samples[high];
    const fraction = b.t === a.t ? 0 : range((time - a.t) / (b.t - a.t), 0, 1);
    return { d: a.d + (b.d - a.d) * fraction, phase: a.phase + (b.phase - a.phase) * fraction };
  }
  function crash() {
    ride.speed = 0;
    ride.crashAge = 0;
    courier?.hitCargo();
    updateState();
  }

  function announceDelivery(delivery, now) {
    const panel = el('delivery-feedback');
    panel.dataset.result = delivery.onTime ? 'on-time' : 'late';
    el('delivery-title').textContent = delivery.onTime ? 'DELIVERED ON TIME!' : 'DELIVERED LATE';
    const detail = [delivery.name];
    if (delivery.bonus) detail.push('+' + delivery.bonus + ' s');
    if (delivery.condition !== null) detail.push(delivery.cargo + ' · ' + delivery.condition + '% intact');
    el('delivery-detail').textContent = detail.join(' · ');
    panel.hidden = false;
    deliveryUntil = now + 2800;
  }

  function accumulateRideMetrics(tick, watts, wattsPerKg, rpm, now) {
    if(ride.speed>.5)rideMetrics.moving+=tick;
    rideMetrics.maxSpeed = Math.max(rideMetrics.maxSpeed,outbreak?.virtualSpeed ?? ride.speed);
    if (watts !== null) {
      rideMetrics.powerTime += tick;
      rideMetrics.work += watts * tick;
      rideMetrics.powerKg += wattsPerKg * tick;
      rideMetrics.maxPower = Math.max(rideMetrics.maxPower,watts);
    }
    if (rpm > 0) {
      rideMetrics.cadenceTime += tick;
      rideMetrics.cadenceSum += rpm * tick;
      rideMetrics.maxCadence = Math.max(rideMetrics.maxCadence,rpm);
    }
    const bpm=sensorReading('heart',now) ?? (now- heartRateReceivedAt < 5000 ? heartRate : null);
    if (bpm>0) {
      rideMetrics.heartTime += tick;
      rideMetrics.heartSum += bpm * tick;
      rideMetrics.maxHeart = Math.max(rideMetrics.maxHeart,bpm);
    }
  }

  function captureHistory(now,force=false) {
    if (!historyCapture || (!force && ride.time<historyCapture.nextSample)) return;
    const point=ridePoint();
    const gps=earth ? earth.graph.coordinates(point.x,point.z) : mapped ? seminoleCoordinates(point) : null;
    const power=trainerInfo ? hasFreshPower(now) ? livePower : null : simulatedRidePower();
    const cadence=rideCadence(now);
    historyCapture.add({
      t:ride.time,at:Date.now(),segment:historyCapture.segment,distance:ride.travelled,elevation:earth ? point.elevation : point.y,speed:outbreak?.virtualSpeed ?? ride.speed,
      target:structuredRide?.target() ?? null,grade:earth && point.elevation===null ? null : point.grade,
      ascent:ride.ascent,descent:ride.descent,gear:selectedGear,
      power,cadence,heart:sensorReading('heart',now) ?? (now-heartRateReceivedAt<5000 ? heartRate : null),
      lat:gps?.latitude ?? null,lon:gps?.longitude ?? null
    });
  }

  function saveHistory(now,checkpoint=false) {
    if (!historyCapture || !window.rideCalendar || ride.time<=0 || rideMetrics.powerTime<=0) return;
    if (historyCapture.samples.at(-1)?.t!==ride.time) captureHistory(now,true);
    const stats=rideMetrics, average=(value,duration)=>duration ? value/duration : null;
    const summary={
      ...historyCapture.info,seconds:ride.time,elapsed:Math.max(ride.time,(Date.now()-historyCapture.info.startedAt)/1000),
      distance:ride.travelled,ascent:ride.ascent,descent:ride.descent,laps:completedLaps,
      moving:stats.moving,
      score:outbreak?.score ?? courier?.score ?? null,
      compliance:structuredRide?.scored ? structuredRide.onTarget/structuredRide.scored : null,
      buckets:bucketTraining.result(),
      ...(speedGroup ? {groupRide:{...speedGroup.summary(),mode:clubRide() ? 'The Saturday Ride' : 'Group Ride',layout:groupMode==='saturday' ? 'multiple' : 'single'}} : {}),
      ...(race && race.playerFinish!==null ? (()=>{const s=race.standing();return {race:{name:race.name,place:s.position,field:s.field}};})() : {}),
      metrics:{
        avgPower:average(stats.work,stats.powerTime),maxPower:stats.powerTime ? stats.maxPower : null,
        avgRatio:average(stats.powerKg,stats.powerTime),work:stats.powerTime ? stats.work/1000 : null,
        avgCadence:average(stats.cadenceSum,stats.cadenceTime),maxCadence:stats.cadenceTime ? stats.maxCadence : null,
        avgHeart:average(stats.heartSum,stats.heartTime),maxHeart:stats.heartTime ? stats.maxHeart : null,maxSpeed:stats.maxSpeed
      }
    };
    const fit=workout && recentFit?.startedAt===workout.startedAt ? {...recentFit} : null;
    summary.fitStartedAt=fit?.startedAt ?? null;
    if(!checkpoint)summary.performance=trainingMetrics.calculate(historyCapture.samples,summary.seconds,summary.ftp,summary.metrics.avgPower);
    const intervals=structuredRide?.blocks.filter(block=>block.at<ride.time).map(block=>({
      name:workoutLabels[block.kind],from:block.at,seconds:Math.min(block.duration,ride.time-block.at)
    })) ?? [];
    let film=null;
    try{if(!checkpoint)film=ridgeReplay.film(filmMap());}catch(error){console.warn('The ride is saved without its film',error);}
    const detail={laps:historyCapture.laps.slice(),intervals,...(film ? {film} : {})};
    if(checkpoint){
      void rideCalendarStore.checkpointRide(summary,historyCapture.samples.slice(),fit,detail).catch(()=>{});
      return;
    }
    void window.rideCalendar.save(summary,historyCapture.samples,fit,detail)
      .then(()=>window.rideCalendar.offerFeedback(summary.id)).catch(()=>window.rideCalendar.markUnsaved?.());
  }

  function paintFinishSummary() {
    const summary = finishSummary, stats = summary.metrics, unit = units();
    const average = (sum, time, digits, suffix) => time ? (sum/time).toFixed(digits) + ' ' + suffix : '—';
    const measured = (value, time, suffix) => time ? Math.round(value) + ' ' + suffix : '—';
    const speed = value => value.toFixed(1) + ' ' + unit.speed;
    const height = value => Math.round(value * unit.heightFactor) + ' ' + unit.height;
    const waiting = ride.finished;
    el('finish-replay').hidden=!waiting || !ridgeReplay.ready;
    el('finish-title').textContent = summary.title;
    if(!race)el('race-results').hidden=true;
    el('finish-note').textContent = race ? 'Race over. Results below.' : earth?.itinerary ? 'You reached the end of your planned route.'
      : structuredRide ? 'Your workout summary.'
      : !waiting ? 'Totals at the last finish line.'
      : Number.isFinite(nextLapAt) ? 'Keep pedaling to start another lap. Coast to stay here.'
      : 'Your ride summary. Start another lap whenever you’re ready.';
    el('next-lap').hidden = !waiting || Boolean(structuredRide || earth?.itinerary);
    el('finish-done').hidden = !waiting;
    el('end-at-finish').hidden = !waiting || !Number.isFinite(nextLapAt);
    const fields = [
      ['Ride time',formatTime(summary.time)],
      [summary.fullLap ? 'Last lap time' : 'Last segment time',formatTime(summary.lapTime)],
      ['Distance',majorDistance(summary.distance) + ' ' + unit.distance],
      ['Laps completed',String(summary.laps)],
      ['Average speed',speed(summary.time ? summary.distance / summary.time * unit.speedFactor : 0)],
      ['Top speed',speed(stats.maxSpeed * unit.speedFactor)],
      ['Climbing',height(summary.ascent)],
      ['Descent',height(summary.descent)],
      ['Average power',average(stats.work,stats.powerTime,0,'W')],
      ['Peak power',measured(stats.maxPower,stats.powerTime,'W')],
      ['Average W/kg',average(stats.powerKg,stats.powerTime,2,'W/kg')],
      ['Pedaling cadence',average(stats.cadenceSum,stats.cadenceTime,0,'rpm')],
      ['Mechanical work',measured(stats.work / 1000,stats.powerTime,'kJ')],
      ['Average heart rate',average(stats.heartSum,stats.heartTime,0,'bpm')],
      ['Peak heart rate',measured(stats.maxHeart,stats.heartTime,'bpm')],
      ...speedGroupSummaryRows(speedGroup?.summary(),formatTime,unit)
    ];
    el('finish-stats').replaceChildren(...fields.map(([name,value]) => {
      const cell = document.createElement('div');
      const label = document.createElement('dt'), reading = document.createElement('dd');
      label.textContent = name;
      reading.textContent = value;
      cell.append(label,reading);
      return cell;
    }));
  }

  // Finish line on a free ride: log the lap and keep rolling into the next one at the same speed.
  let lapToastUntil=0;
  function showLapToast(title,detail,now=performance.now()){
    el('lap-toast-title').textContent=title;
    el('lap-toast-detail').textContent=detail;
    el('lap-toast').hidden=false;
    lapToastUntil=now+7000;
  }
  // A whole route ridden: the badge, the confetti and a line in the history (route-badges.js).
  let loopFrom={travelled:0,time:0,ascent:0,work:0,powerTime:0};
  const loopMark=()=>({travelled:ride.travelled,time:ride.time,ascent:ride.ascent,work:rideMetrics.work,powerTime:rideMetrics.powerTime});
  function routeFinished(route,{stopped=false,quiet=false}={}){
    if(storyRide || benchmarkPage || typeof ridgeBadges==='undefined')return null;
    try{
      const from=loopFrom,metres=ride.travelled-from.travelled,seconds=ride.time-from.time,power=rideMetrics.powerTime-from.powerTime;
      loopFrom=loopMark();
      if(route.distance && metres<route.distance*.95)return null;      // joined it part-way
      const trainer=Boolean(historyCapture && trainerInfo),unit=units();
      const done=ridgeBadges.finish({id:route.badge,name:route.name,seconds,trainer,stopped,quiet,stats:[['Time',formatTime(seconds)],['Distance',formatDistance(metres)],
        ['Climbing',Math.round((ride.ascent-from.ascent)*unit.heightFactor)+' '+unit.height],...(power>0 ? [['Average',Math.round((rideMetrics.work-from.work)/power)+' W']] : [])]});
      if(!done)return null;
      if(trainer)historyCapture.info.routesDone=[...(historyCapture.info.routesDone ?? []),done.id];
      if(settings.rideAudio && (!quiet || trainer)){
        enableRideAudio();
        for(const [pitch,at,long] of [[523,0,.16],[659,.15,.16],[784,.3,.16],[1047,.45,.7],[784,.45,.7],[659,.45,.7]])playTone('triangle',pitch,pitch,.09,long,at);
      }
      return done;
    }catch(error){console.error('Route badge',error);return null;}
  }
  function rollLap(now){
    const fullLap=!ride.turned && !(ride.startDistance>0);
    const seconds=lapTime();
    if(fullLap){
      completedLaps++;
      historyCapture?.laps.push({from:lapStartedAt,seconds});
      const key=recordKey();
      if(trainerInfo && (!records[key] || seconds<records[key].time)){
        ride.recorded.push({t:seconds,d:ride.distance,phase:ride.phase});
        records[key]={time:seconds,samples:ride.recorded};
        save(bestKey,records);
      }
    }
    workout?.markLap(now,trainerSample(now));
    const route=currentRoute();
    ride.distance=0;
    ride.startDistance=0;
    ride.turned=false;
    lapStartedAt=ride.time;
    ride.recorded=[{t:0,d:0,phase:ride.phase}];
    setSag('idle');
    sprints.cancel();
    sprintRacers.clear();
    bearEncounter=new BearChase();
    sessionBest=trainerInfo ? records[recordKey()] : null;
    pack.reset(pacerCount(),route.distanceAtStation(0),ride.speed);
    paceline.clear();
    if(speedGroup)prepareSpeedGroups(0,speedGroup.stats);
    passing=false;
    world?.snap();
    const lapLabel=fullLap ? 'Lap '+completedLaps+' complete' : 'Finish line crossed';
    showLapToast(lapLabel,formatTime(seconds)+' · '+formatDistance(ride.travelled)+' so far · Next lap started',now);
    saveHistory(now);
    dirty=true;
  }

  function paintRaceResults(){
    const box=el('race-results');
    if(!race){box.hidden=true;return;}
    const rows=race.results.map((r,i)=>({place:i+1,...r}));
    const you=rows.find(r=>r.you);
    const winner=rows[0]?.time ?? 0;
    const shown=rows.slice(0,10);
    if(you && !shown.includes(you))shown.push(you);
    box.querySelector('ol').replaceChildren(...shown.map(r=>{
      const li=document.createElement('li');
      li.value=r.place;
      li.textContent=r.name+(r.bot?.rival ? ' (rival)' : r.bot?.mate ? ' (teammate)' : '')+' · '+r.team+(r.place>1 ? ' · +'+formatTime(Math.max(0,Math.round(r.time-winner))) : '');
      if(r.you)li.className='you';
      else if(r.bot?.rival)li.className='rival';
      return li;
    }));
    // Rivals always show in the results, wherever they finished.
    for(const r of rows.filter(r=>r.bot?.rival && !shown.includes(r))){
      const li=document.createElement('li');li.value=r.place;li.className='rival';
      li.textContent=r.name+' (rival) · '+r.team+' · +'+formatTime(Math.max(0,Math.round(r.time-winner)));
      box.querySelector('ol').append(li);
    }
    box.querySelector('p').textContent=race.results.length<race.bots.length+1 ? (race.bots.length+1-race.results.length)+' riders still racing when you finished.' : '';
    box.hidden=false;
  }
  function startNextLap(carrySpeed = false) {
    if (!ride.finished || !finishSummary || structuredRide || userConnecting() || document.hidden) return;
    if (trainerInfo && !hasFreshPower()) {
      el('finish-note').textContent = 'Start pedaling to wake the trainer, then continue.';
      return;
    }
    const route = currentRoute();
    ride.distance = 0;
    ride.startDistance = 0;
    ride.speed = carrySpeed ? finishSpeed : 0;
    ride.finished = ride.turned = ride.preview = false;
    lapStartedAt = ride.time;
    ride.recorded = [{t:0,d:0,phase:ride.phase}];
    nextLapAt = Infinity;
    setSag('idle');
    sprints.cancel();
    sprintRacers.clear();
    bearEncounter = new BearChase();
    sessionBest = trainerInfo ? records[recordKey()] : null;
    pack.reset(pacerCount(),route.distanceAtStation(0),ride.speed);
    paceline.clear();
    if(speedGroup)prepareSpeedGroups(0,speedGroup.stats);
    passing = false;
    playerLane = rideLane();
    world?.snap();
    el('finish-panel').hidden = true;
    if (carrySpeed) beginRide(performance.now());
    else ridePlay();
  }
  el('next-lap').addEventListener('click', () => startNextLap());
  el('close-finish').addEventListener('click', () => { el('finish-panel').hidden = true; });
  el('end-at-finish').addEventListener('click', () => {
    nextLapAt = Infinity;
    paintFinishSummary();
  });
  el('show-finish').addEventListener('click', () => {
    if (!finishSummary) return;
    paintFinishSummary();
    el('finish-panel').hidden = false;
    el('close-finish').focus();
  });

  // Over the line: the result counts now (coach verdict, tour times, career points), then you ride on
  // for an easy cool-down of up to 5 minutes. Pause → Save & End Ride any time to stop early.
  const COOL_DOWN=300;
  function raceWrapUp(){
    if(!race)return;
    const s=race.standing();
    const verdict=raceCoach && !race.debriefed ? raceCoach.debrief() : '';
    if(verdict){race.debriefed=true;race.verdict=verdict;radio({text:verdict,priority:2});}
    // Stage race: times, jerseys and the GC.
    if(raceEntry?.tour && !race.tourSummary){
      race.tourSummary=ridgeTour.finished(race,raceEntry);
      if(race.tourSummary?.done && race.tourSummary.career && race.tourSummary.gcPlace){
        const bonus=ridgeCareer.tourFinished(race.tourSummary.gcPlace);
        if(bonus)race.tourSummary.lines.push(bonus);
      }
    }
    // Career race: points, upgrades and contract offers.
    if(raceEntry?.career && !race.scored){
      race.scored=true;
      const leader=raceCoach?.goal.kind==='work' ? raceCoach.goal.leader : null;
      race.careerNews=ridgeCareer.finished({career:raceEntry.career,position:s.position,field:s.field,results:race.results,
        leader:leader ? {name:leader.name,place:race.results.findIndex(r=>r.bot===leader)+1} : null});
    }
  }
  function startCoolDown(now){
    coolDown={from:ride.time};
    if(earth?.itinerary)routeFinished(earth.itinerary,{quiet:true});
    try{raceWrapUp();}catch(error){raceFault('race',error);}
    const s=race.standing();
    showLapToast((s.position===1 ? 'You won! ' : ordinal(s.position)+' of '+s.field+' · ')+race.name,
      'Cool-down · up to 5 min easy. Turns are open again. Pause → Save & End Ride to stop now.',now);
    // Off the course: free roam, so you can turn where you like.
    earth.explore();
    dirty=true;
  }
  function complete(now = performance.now()) {
    if (benchmark?.active) {
      benchmark.restarted();
      reset();
      beginRide(now);
      return;
    }
    captureHistory(now,true);
    replayNote=formatDistance(ride.travelled)+' in '+formatTime(ride.time);
    ridgeReplay.closing(race ? 'The finish' : 'Across the line',replayNote);
    ride.active = false;
    finishSpeed = ride.speed;
    // The episode counts from here, whatever you do next.
    if(storyRide){storyTale=ridgeStory.finish();storyRide=null;}
    if(freeRide() && !ride.preview && !ride.turned)workout?.markLap(now,trainerSample(now));
    if (freeRide()) ride.speed = 0;
    pauseWorkout(now);
    ride.finished = true;
    if (race) {
      const s=race.standing();
      finishSummary={title:(s.position===1 ? 'You won · ' : ordinal(s.position)+' of '+s.field+' · ')+race.name,time:ride.time,lapTime:ride.time,
        fullLap:false,distance:ride.travelled,laps:race.laps,ascent:ride.ascent,descent:ride.descent,metrics:{...rideMetrics}};
      paintFinishSummary();
      paintRaceResults();
      raceWrapUp();
      const said=el('race-results').querySelector('.race-debrief');
      said.textContent=race.verdict ? 'Coach: '+race.verdict : '';said.hidden=!race.verdict;
      const tourBox=el('race-results').querySelector('.race-tour-summary');
      tourBox.hidden=!race.tourSummary;
      if(race.tourSummary){
        tourBox.querySelector('div').replaceChildren(...race.tourSummary.lines.map(line=>Object.assign(document.createElement('p'),{textContent:line})));
        tourBox.querySelector('button').textContent=race.tourSummary.done ? 'Final standings' : 'Tour standings';
      }
      if(race.careerNews)el('race-results').querySelector('p').textContent=[race.careerNews,el('race-results').querySelector('p').textContent].filter(Boolean).join(' · ');
      el('finish-panel').hidden=el('show-finish').hidden=false;
    } else if (earth?.itinerary && !structuredRide) {
      if(earth.arrived)routeFinished(earth.itinerary,{stopped:true});
      finishSummary={title:'Route complete · '+(earth.itinerary.name ?? 'Earth ride'),time:ride.time,lapTime:ride.time,
        fullLap:false,distance:ride.travelled,laps:0,ascent:ride.ascent,descent:ride.descent,metrics:{...rideMetrics}};
      paintFinishSummary();
      el('finish-panel').hidden=el('show-finish').hidden=false;
    } else if (structuredRide) {
      ride.speed=0;
      // Count it as completed only when most of it was ridden, not skipped through.
      if(ride.time>=structuredRide.total*.6)window.workoutLibrary?.completed(selectedWorkout);
      finishSummary={title:'Workout complete · '+selectedWorkout.title,time:ride.time,lapTime:ride.time,
        fullLap:false,distance:ride.travelled,laps:0,ascent:ride.ascent,descent:ride.descent,metrics:{...rideMetrics}};
      paintFinishSummary();
      el('next-lap').hidden=true;
      el('finish-panel').hidden=el('show-finish').hidden=false;
    } else if (outbreak) {
      ride.speed=0;
      outbreak.virtualSpeed=0;
      el('outbreak-result').textContent=outbreak.outcome==='survived' ? 'You survived the outbreak!' : outbreak.outcome==='caught' ? 'The outbreak got you' : 'Outbreak run ended';
      el('outbreak-summary').textContent=formatTime(outbreak.survival)+' survived · '+outbreak.lives+' lives left · '+outbreak.score+' pts';
      saveOutbreakResult();
      el('outbreak-finish').hidden=false;
    } else if (heist) {
      ride.speed=0;
      const caught=heist.outcome==='caught';
      el('heist-finish').dataset.result=caught ? 'caught' : 'escaped';
      el('heist-finish-title').textContent=caught ? 'Teddy caught you!' : settings.bearChallenge ? 'You got away with the honey!' : 'Workout complete!';
      el('heist-finish-detail').textContent=caught ? 'Teddy got the honey back. Ready for another run?'
        : 'You finished all four sprint intervals.';
      el('heist-finish-time').textContent=formatTime(heist.elapsed);
      el('heist-finish-sprints').textContent=heist.sprints+' / 4';
      el('heist-finish-recoveries').textContent=heist.recoveries+' / 3';
      el('heist-finish').hidden=false;
    } else if (freeRide()) {
      // A lap that began part-way round (a chosen start point) doesn't count as a full lap.
      const fullLap = !ride.preview && !ride.turned && !(ride.startDistance > 0);
      if (fullLap) {
        completedLaps++;
        historyCapture?.laps.push({from:lapStartedAt,seconds:lapTime()});
        const key = recordKey();
        const time = lapTime();
        if (trainerInfo && (!records[key] || time < records[key].time)) {
          ride.recorded.push({t:time,d:ride.distance,phase:ride.phase});
          records[key] = {time,samples:ride.recorded};
          save(bestKey,records);
        }
      }
      finishSummary = {title:fullLap ? 'Nice ride! Lap ' + completedLaps + ' complete' : 'Nice ride! Finish line crossed',
        time:ride.time,lapTime:lapTime(),fullLap,distance:ride.travelled,laps:completedLaps,
        ascent:ride.ascent,descent:ride.descent,metrics:{...rideMetrics}};
      nextLapAt = trainerInfo ? now + 5000 : Infinity;
      paintFinishSummary();
      el('finish-panel').hidden = el('show-finish').hidden = false;
    }
    saveHistory(now);
    updateState();
  }

  function settleCourier() {
    if (courier && courier.score > bestCourierScores[courier.difficulty]) {
      bestCourierScores[courier.difficulty] = courier.score;
      save(scoreKey,bestCourierScores);
    }
    if (courier.deliveredAll && ride.distance < currentRoute().length) {
      sampleCourse();
      syncSettings();
      updateState();
    } else {
      complete();
    }
  }

  function sensorReading(role,now=performance.now()) {
    const sample=remoteSensors[role];
    return now-sample.at<5000 ? sample.value : null;
  }
  // Live numbers for the Devices screen.
  window.ridgeReadings=()=>{
    const now=performance.now();
    return {power:trainerInfo && now-powerReceivedAt<5000 ? livePower : null,heart:sensorReading('heart',now),
      cadence:sensorReading('cadence',now) ?? (trainerInfo && now-cadenceReceivedAt<5000 ? liveCadence : null)};
  };
  function rideCadence(now){
    const sensor=sensorReading('cadence',now);
    return sensor ?? (trainerInfo ? now-cadenceReceivedAt<5000 ? liveCadence : null : simulatedRidePower() ? settings.cadence : 0);
  }

  function paintSensor(role,status) {
    el('device-'+role+'-status').textContent=status;
    el('device-'+role).textContent=(sensors[role]?.device?.gatt.connected ? 'Disconnect ' : 'Connect ') +(role==='heart' ? 'heart rate' : 'cadence');
    paintRememberedDevices();
  }

  function paintRememberedDevices() {
    const entries=rideDevices.entries.map(({role,name})=>role.replace('heart','heart rate')+' · '+name);
    el('remembered-devices').textContent=entries.length ? 'Saved devices · '+entries.join('  /  ') : '';
    el('connect-all').hidden=!navigator.bluetooth || (!entries.length && !reconnectTrainerDevice);
    el('connect-all').disabled=connectingAll;
  }
  function updatePauseConnection() {
    const lost=Boolean(reconnectTrainerDevice && !trainer.device?.gatt.connected);
    el('pause-connection-note').hidden=!lost;
    el('pause-reconnect').hidden=!lost;
    el('pause-reconnect').disabled=connecting;
  }

  function observeTrainerControl(kind,message,opcode) {
    const diagnostics=trainerDiagnostics;
    diagnostics.trace.push({time:new Date().toISOString(),kind,message,opcode});
    if (diagnostics.trace.length>60) diagnostics.trace.shift();
    if (kind==='ack') diagnostics.lastAck=message;
    if (kind==='status' && message==='0xff') {
      gradeEnabled=false;
      virtualGears=false;
      wattTarget=appliedWattTarget=null;
      lastGrade=null;lastRoadGrade=null;
      if (structuredRide) {
        structuredRide.enabled=false;
        structuredRide.error='Trainer control was lost. Enable ERG to retry.';
        structuredRide.suspend();
      }
      el('trainer-status').textContent='Trainer control was lost. Close any other app controlling the trainer, then re-enable control.';
      updateTrainerControls();
    }
    paintTrainerDiagnostic();
  }

  function logTerrainControl(raw,terrain,display,command,mode){
    const percent=value=>Number.isFinite(value) ? (value*100).toFixed(2)+'%' : 'unavailable';
    observeTrainerControl('terrain',[
      'raw '+percent(raw),'smoothed terrain '+percent(terrain),'display '+percent(display),
      'difficulty '+settings.trainerDifficulty+'%','command '+(typeof command==='number' ? percent(command) : command),
      'gear '+selectedGear,mode
    ].join(' · '));
  }
  el('trainer-copy-log').addEventListener('click',()=>{
    const body=trainerDiagnostics.trace.map(row=>row.time+' '+row.kind+' '+row.message).join('\n');
    const url=URL.createObjectURL(new Blob([body],{type:'text/plain'})),link=document.createElement('a');
    link.href=url;link.download='ridge-ride-trainer-diagnostics.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });

  function paintTrainerDiagnostic() {
    const setText=(id,value)=>{
      const target=el(id);
      if (target.textContent!==value) target.textContent=value;
    };
    const owned=trainer.owned===true;
    const mode=reconnectTrainerDevice && !trainer.device?.gatt.connected ? 'Reconnecting' : !trainerInfo ? 'Disconnected'
      : appliedWattTarget!==null ? 'ERG / Watt Lock' : gradeEnabled ? (virtualGears ? 'Virtual gears / SIM' : 'Road grade / SIM') : 'Telemetry only';
    const request=trainerDiagnostics.requested;
    const feedback=trainerDiagnostics.resistance;
    const cadence=sensorReading('cadence')!==null ? 'Cadence sensor' :
      rideCadence(performance.now())!==null && trainerInfo ? 'Cadence '+liveCadenceSource : 'Cadence unavailable';
    setText('trainer-diagnostic-mode',mode+' · '+cadence+' · Control '+(owned ? 'acquired' : 'not acquired')+
      ' · Gear '+selectedGear+' · '+(request ?? 'No load request')+
      ' · '+(feedback===null ? 'No resistance feedback' : 'FTMS resistance '+feedback)+
      (trainerDiagnostics.lastAck ? ' · Last ACK '+trainerDiagnostics.lastAck : ''));
    const supported=Boolean(trainerInfo?.controlPoint || trainerInfo?.simulation);
    el('trainer-test-control').disabled=!supported || gradeBusy || Boolean(reconnectTrainerDevice && !trainer.device?.gatt.connected) || wattTarget!==null || appliedWattTarget!==null;
    const cue=el('trainer-control-cue');
    cue.hidden=!trainerInfo || gradeEnabled || appliedWattTarget!==null;
    if (!cue.hidden) setText('trainer-control-cue',gradeBusy ? 'Acquiring trainer control…' : supported ? 'Trainer telemetry only · Shift to enable control' : 'Trainer telemetry only · No FTMS control point');
    if (el('controller-dialog').open) setText('trainer-diagnostic-log',trainerDiagnostics.trace.slice(-12).map(item=>
      item.time.slice(11,23)+' '+item.kind.toUpperCase()+' '+item.message).join('\n'));
  }

  function updateTrainerControls() {
    el('source').textContent = trainerInfo ? 'Smart trainer' : 'Simulator';
    el('trainer').textContent = trainerInfo ? 'Disconnect trainer' : 'Connect trainer';
    for (const input of [el('power'), el('cadence'), el('rate'), ...presets]) input.disabled = Boolean(trainerInfo);
    el('grade-option').hidden = !(trainerInfo?.controlPoint || trainerInfo?.simulation);
    el('trainer-grade').checked = gradeEnabled;
    syncPreviewControls();
    syncGearDisplay();
    syncWattLock();
    paintRememberedDevices();
    paintTrainerDiagnostic();
    updatePauseConnection();
  }
  function clearTrainerTelemetry() {
    livePower=liveCadence=heartRate=null;
    liveCadenceSource=null;
    pedaling.reset();
    wattTarget=appliedWattTarget=null;
    wattMessage='';
    trainerDiagnostics.requested=trainerDiagnostics.resistance=null;
    gradeEnabled=virtualGears=neutralRequested=false;
    lastGrade=null;lastRoadGrade=null;
  }
  function leaveTrainer(message) {
    pauseWorkout();
    clearTimeout(trainerRetry);
    trainerRetry=null;
    const device=trainer.device ?? reconnectTrainerDevice;
    rideDevices.disable('trainer',device?.id);
    reconnectTrainerDevice=null;
    trainer.disconnect();
    trainerInfo=null;
    clearTrainerTelemetry();
    updateTrainerControls();
    reset();
    el('trainer-status').textContent=message;
  }
  function hasFreshPower(now=performance.now()) {
    return livePower!==null && now-powerReceivedAt<4000;
  }

  function trainerDisconnected(device) {
    if (connecting && reconnectTrainerDevice===device) return;
    const wasRiding=ride.active;
    reconnectTrainerDevice=device;
    trainerRetryCount=0;
    if (wasRiding) pauseRide(true);
    clearTrainerTelemetry();
    updateTrainerControls();
    retryTrainer();
  }
  function retryTrainer() {
    const device=reconnectTrainerDevice;
    const delay=[1500,4000,9000][trainerRetryCount++];
    if (!delay || !device) {
      el('trainer-status').textContent='Trainer disconnected · use Connect All.';
      // Couldn't get it back on its own: open Devices so it's one tap to reconnect.
      window.ridgeDevices?.open();
      return;
    }
    el('trainer-status').textContent='Trainer disconnected · trying to reconnect…';
    clearTimeout(trainerRetry);
    trainerRetry=setTimeout(async()=>{
      trainerRetry=null;
      if (reconnectTrainerDevice===device && !await connectTrainer(device,true,true)) retryTrainer();
    },delay);
  }

  async function connectTrainer(device,preserve=false,background=false) {
    if (connecting || (trainerInfo && trainer.device?.gatt.connected)) return false;
    connecting=true;
    backgroundConnect=background && Boolean(device);
    syncPreviewControls();
    el('trainer').disabled=true;
    updatePauseConnection();
    el('trainer-status').textContent=device ? 'Connecting '+(device.name || 'trainer')+'…' : 'Select a Bluetooth FTMS trainer in Chrome.';
    try {
      const info=await trainer.connect(device);
      if (!trainer.device?.gatt.connected) throw new Error('Trainer disconnected during setup.');
      trainerInfo=info;
      reconnectTrainerDevice=null;
      clearTimeout(trainerRetry);
      trainerRetry=null;
      trainerRetryCount=0;
      rideDevices.remember('trainer',trainer.device);
      observeTrainerControl('connected','FTMS · '+(info.controlPoint || info.simulation ? 'Control Point available' : 'telemetry only'));
      updateTrainerControls();
      if (!preserve && !ride.active && !ride.time && !rideArmed) reset();
      el('trainer-status').textContent=info.name+' connected for telemetry.';
      if (trainerControlPreference?.grade && !document.hidden) await setTrainerControl(true,Boolean(trainerControlPreference.gears),false);
      if (preserve && pendingPause && !document.hidden) showPauseDialog();
      return true;
    } catch (error) {
      el('trainer-status').textContent=error.name==='NotFoundError' ? 'No trainer selected.' : error.message;
      return false;
    } finally {
      connecting=false;
      backgroundConnect=false;
      syncPreviewControls();
      el('trainer').disabled=false;
      paintTrainerDiagnostic();
      updatePauseConnection();
    }
  }
  el('trainer').addEventListener('click',async()=>{
    if (trainerInfo) {
      if (gradeBusy || connecting) return;
      if (trainer.device?.gatt.connected && (gradeEnabled || appliedWattTarget!==null)) {
        el('trainer').disabled=true;
        try { await trainer.setGrade(0); } catch {}
        finally { el('trainer').disabled=false; }
      }
      leaveTrainer('Trainer disconnected. Simulator is ready.');
    } else await connectTrainer();
  });

  async function setTrainerControl(enable,useGears=true,remember=true) {
    const info=trainerInfo;
    if (!(info?.controlPoint || info?.simulation) || !trainer.device?.gatt.connected || gradeBusy || wattTarget!==null || appliedWattTarget!==null) {
      el('trainer-grade').checked=gradeEnabled;
      return false;
    }
    gradeBusy=true;
    el('trainer-grade').disabled=true;
    paintTrainerDiagnostic();
    let neutralized=false;
    try {
      if (enable && !gradeEnabled) {
        await trainer.requestControl();
        await trainer.startOrResume?.();
        trainerDiagnostics.requested='Requested simulation grade 0.00%';
        await trainer.setGrade(0);
        neutralized=true;
      } else if (!enable && gradeEnabled) {
        trainerDiagnostics.requested='Requested simulation grade 0.00%';
        await trainer.setGrade(0);
        neutralized=true;
      }
      if (trainerInfo!==info || !trainer.device?.gatt.connected) return false;
      if (neutralized) lastGrade=0;
      gradeEnabled=enable;
      virtualGears=enable && useGears;
      if (enable) info.simulation=true;
      if (remember) {
        trainerControlPreference={grade:gradeEnabled,gears:virtualGears};
        save('ridge-ride-trainer-control-v1',trainerControlPreference);
      }
      el('trainer-status').textContent=gradeEnabled ? 'Trainer simulation acknowledged · '+(virtualGears ? 'virtual gears enabled' : 'road grade enabled') : 'Grade control off. Trainer telemetry active.';
      return true;
    } catch (error) {
      gradeEnabled=virtualGears=false;
      el('trainer-status').textContent=error.message+' · Telemetry remains available.';
      return false;
    } finally {
      gradeBusy=false;
      updateTrainerControls();
    }
  }
  el('trainer-grade').addEventListener('change',()=>void setTrainerControl(el('trainer-grade').checked,virtualGears));
  el('trainer-test-control').addEventListener('click',()=>void setTrainerControl(true,true));
  el('trainer-gears').addEventListener('change',()=>{
    virtualGears=gradeEnabled && el('trainer-gears').checked;
    if (gradeEnabled) {
      trainerControlPreference={grade:true,gears:virtualGears};
      save('ridge-ride-trainer-control-v1',trainerControlPreference);
    }
    lastShiftAt=performance.now();
    syncGearDisplay();
    paintTrainerDiagnostic();
    void checkTrainerGrade(lastShiftAt,ridePoint().grade);
  });

  for (const role of ['heart','cadence']) el('device-'+role).addEventListener('click',()=>{
    const sensor=sensors[role];
    if (sensor.device?.gatt.connected) sensor.disconnect();
    else if (navigator.bluetooth) void sensor.connect(rideDevices.forRole(role)[0]);
  });
  async function connectAll(automatic=false) {
    if (connectingAll || !navigator.bluetooth) return;
    connectingAll=true;
    paintRememberedDevices();
    try {
      if (!automatic && !navigator.bluetooth.getDevices && !rideDevices.forRole('trainer').length &&
          rideDevices.names('trainer').length && !trainer.device?.gatt.connected) {
        await connectTrainer(undefined,Boolean(trainerInfo));
      }
      let known=[];
      try { known=await rideDevices.retrieve(); }
      catch (error) { if (!automatic) el('trainer-status').textContent=error.message; }
      const device=rideDevices.forRole('trainer',automatic)[0] ?? reconnectTrainerDevice;
      if (device && !trainer.device?.gatt.connected) await connectTrainer(device,Boolean(trainerInfo),automatic);
      else if (!automatic && !trainer.device?.gatt.connected && rideDevices.names('trainer').length) {
        el('trainer-status').textContent='Saved permission unavailable. Tap Connect trainer and select the KICKR again.';
      }
      await window.controllerDiagnostics?.restore(known,automatic);
      for (const role of ['heart','cadence']) {
        const savedDevice=rideDevices.forRole(role,automatic)[0];
        if (savedDevice) await sensors[role].connect(savedDevice);
      }
    } finally { connectingAll=false; paintRememberedDevices(); }
  }
  el('connect-all').addEventListener('click',()=>void connectAll());
  el('pause-reconnect').addEventListener('click',async()=>{
    if (!reconnectTrainerDevice || connecting) return;
    clearTimeout(trainerRetry);
    trainerRetry=null;
    trainerRetryCount=0;
    if (!await connectTrainer(reconnectTrainerDevice,true)) retryTrainer();
  });
  for (const role of ['heart','cadence']) {
    const savedName=rideDevices.names(role)[0];
    if (savedName) paintSensor(role,'Saved · '+savedName);
  }
  for (const button of ['open-controllers','open-ride-controllers']) el(button).addEventListener('click',paintTrainerDiagnostic);
  if (!benchmarkPage && navigator.bluetooth && (rideDevices.entries.length || load('ridge-ride-known-controllers-v1'))) {
    if (rideDevices.names('trainer').length) el('trainer-status').textContent='Saved trainer · '+rideDevices.names('trainer')[0];
    setTimeout(()=>void connectAll(true),0);
  }
  paintRememberedDevices();

  const canOfferWattLock = () => !trainerInfo || Boolean(trainerInfo.simulation && trainerInfo.targetPower);
  function wattLockAvailable(now) {
    if (!ride.active || !freeRide() || ride.crashAge!==null || document.hidden || sprintAt(ridePoint().distance)) return false;
    if (!trainerInfo) return true;
    const cadenceFresh=now-cadenceReceivedAt<5000;
    const cadence=sensorReading('cadence',now) ?? (cadenceFresh ? liveCadence : null);
    return Boolean(trainerInfo.simulation && trainerInfo.targetPower && hasFreshPower(now) && (cadence===null || cadence>=25));
  }
  function fitWattTarget(watts,minimum=50) {
    const {min,max,step}=trainerInfo?.targetPower ?? {min:0,max:800,step:1};
    const upper=Math.floor((max-min)/step), lower=range(Math.ceil((minimum-min)/step),0,upper);
    return min+step*range(Math.round((watts-min)/step),lower,upper);
  }
  function syncWattLock(now=performance.now()) {
    const locked=wattTarget!==null;
    const releasing=!locked && appliedWattTarget!==null;
    const button=el('watt-lock');
    el('watt-lock-controls').hidden=!freeRide() || !canOfferWattLock() || (!ride.active && !wattMessage && !releasing);
    const pending=locked && trainerInfo && wattTarget!==appliedWattTarget;
    button.textContent=pending ? 'Setting '+wattTarget+' W…' : locked ? wattTarget+' W locked' : releasing ? 'Unlocking…' : 'Watt Lock';
    button.setAttribute('aria-pressed',String(locked));
    button.title=locked ? 'Release Watt Lock' : 'Hold your current power. Start at 50 W or above.';
    button.disabled=releasing || !locked && (!wattLockAvailable(now) || (trainerInfo ? livePower : settings.power)<50);
    for (const id of ['watt-down','watt-up']) el(id).hidden=!locked;
    el('trainer-grade').disabled=locked || appliedWattTarget!==null || gradeBusy;
    const status=el('watt-lock-status');
    status.textContent=wattMessage;
    status.hidden=!wattMessage;
  }
  function clearWattLock() {
    if (wattTarget===null) return;
    wattTarget=null;
    syncWattLock();
    syncGearDisplay();
    dirty=true;
  }
  function adjustWattTarget(direction) {
    if (wattTarget===null) return;
    wattTarget=fitWattTarget(wattTarget+direction*Math.max(5,trainerInfo?.targetPower?.step ?? 1));
    syncWattLock();
    dirty=true;
  }
  el('watt-down').addEventListener('click',()=>adjustWattTarget(-1));
  el('watt-up').addEventListener('click',()=>adjustWattTarget(1));
  el('watt-lock').addEventListener('click',()=>{
    wattMessage='';
    if (wattTarget!==null) clearWattLock();
    else if (wattLockAvailable(performance.now()) && appliedWattTarget===null && (trainerInfo ? livePower : settings.power)>=50) {
      wattTarget=fitWattTarget(trainerInfo ? livePower : settings.power);
      syncWattLock();
      syncGearDisplay();
      dirty=true;
    }
  });

  function requestNeutralGrade() {
    clearWattLock();
    if (!gradeEnabled && appliedWattTarget===null) return;
    neutralRequested = gradeEnabled;
    void checkTrainerGrade(performance.now(),0);
  }

  async function checkTrainerGrade(now, roadGrade, terrainGrade=roadGrade) {
    // Trainer difficulty (like Zwift/Rouvy) scales how steep the road feels on the trainer.
    // It only changes resistance; speed in the game still follows the real grade.
    const routeGrade = roadGrade * (settings.trainerDifficulty ?? 100) / 100;
    if (gradeBusy || !trainer.device?.gatt.connected) return;
    const rawGrade=()=>earth ? earth.pose(0,true).rawGrade : terrainGrade;
    const requested=ride.active ? wattTarget ?? structuredDemand(now) : null;
    if (requested!==null || appliedWattTarget!==null) {
      if (requested===appliedWattTarget || now-wattCommandAt < (requested===null ? wattMessage ? 1000 : 0 : 500)) return;
      const target=requested, connection=trainerInfo;
      const stillConnected=()=>trainerInfo===connection && Boolean(trainer.device?.gatt.connected);
      gradeBusy=true;
      wattCommandAt=now;
      try {
        if (!trainer.owned) {
          await trainer.requestControl();
          if (!stillConnected()) return;
          await trainer.startOrResume?.();
          if (!stillConnected()) return;
        }
        if (target===null) {
          trainerDiagnostics.requested='Requested simulation grade 0.00%';
          logTerrainControl(rawGrade(),terrainGrade,roadGrade,0,'ERG release → SIM');
          await trainer.setGrade(0);
          if (!stillConnected()) return;
          lastGrade=0;
          appliedWattTarget=null;
          if (wattMessage.startsWith('Unlock failed')) wattMessage='';
        } else {
          if (!stillConnected() || wattTarget===null && structuredDemand(performance.now())===null) return;
          // Force a return to simulation even if the acknowledgement for ERG is lost.
          appliedWattTarget=NaN;
          trainerDiagnostics.requested='Requested ERG '+target+' W';
          logTerrainControl(rawGrade(),terrainGrade,roadGrade,target+' W','ERG');
          await trainer.setTargetPower(target);
          if (!stillConnected()) return;
          appliedWattTarget=target;
          lastGrade=null;lastRoadGrade=null;
        }
      } catch (error) {
        if (!stillConnected()) return;
        wattMessage=target===null ? 'Unlock failed. Retrying…' : error.message;
        if (structuredRide) {
          structuredRide.enabled=false;
          structuredRide.error='ERG error · '+error.message;
        }
        wattTarget=null;
      } finally {
        gradeBusy=false;
        syncWattLock();
        syncGearDisplay();
        paintTrainerDiagnostic();
        dirty=true;
        if (target!==null && wattTarget===null && structuredDemand(performance.now())===null && stillConnected()) void checkTrainerGrade(performance.now(),0);
      }
      return;
    }
    if (!gradeEnabled || gradeBusy) return;
    const active = ride.active && (!ride.preview || virtualGears) && hasFreshPower(now) && !document.hidden && !neutralRequested;
    const interval = active ? now - lastShiftAt < 1200 ? 0 : 600 : 0;
    if (now - gradeAttemptAt < interval) return;
    let grade = 0;
    if (active) {
      // Smooth only the road. A shift goes straight to the trainer so it is felt at once.
      const previousRoad = lastRoadGrade ?? 0;
      const maxStep=range((now-previousGradeLimitAt)*.000015,.0015,.011);
      lastRoadGrade = range(limitTrainerGrade(routeGrade),previousRoad-maxStep,previousRoad+maxStep);
      const requestedGrade = virtualGears ? virtualGearGrade(lastRoadGrade,selectedGear,ride.speed,(settings.mass ?? 75)+9) : lastRoadGrade;
      grade = Math.round(requestedGrade*10000)/10000;
    }
    if (!active) neutralRequested = false;
    if (lastGrade!==null && Math.abs(lastGrade-grade)<.0004) return;
    gradeBusy = true;
    gradeAttemptAt = now;
    try {
      trainerDiagnostics.requested='Requested simulation grade '+(grade*100).toFixed(2)+'%';
      logTerrainControl(rawGrade(),terrainGrade,roadGrade,grade,virtualGears ? 'Virtual gears / SIM' : 'Road grade / SIM');
      await trainer.setGrade(grade);
      lastGrade = grade;
      previousGradeLimitAt=now;
    } catch (error) {
      gradeEnabled = false;
      virtualGears = false;
      neutralRequested = false;
      updateTrainerControls();
      if (trainerInfo) el('trainer-status').textContent = error.message + ' Resistance control stopped.';
    } finally {
      gradeBusy = false;
      paintTrainerDiagnostic();
      if (neutralRequested) void checkTrainerGrade(performance.now(),0);
      else if (virtualGears && performance.now()-lastShiftAt<1500) void checkTrainerGrade(performance.now(),ridePoint().grade);
    }
  }
  window.addEventListener('pagehide', () => {
    pauseWorkout();
    if(ride.active || !ride.finished)saveHistory(performance.now(),true);
    requestNeutralGrade();
  });
  document.addEventListener('visibilitychange', () => {
    void syncScreenWakeLock();
    if (document.hidden) pedalDetected=false;
    if (document.hidden && ride.active) {
      if (benchmarkPage) pauseRide();
      else pauseRide(true);
    }
    if (document.hidden) requestNeutralGrade();
    else showPauseDialog();
  });

  function paintBear(point) {
    const status = el('bear-status');
    if (mapped) { status.hidden = true; return; }
    if (heist) {
      const chasing = ride.active && (heist.stage?.kind === 'sprint' || heist.stage?.kind === 'recover' && heist.gap < 24);
      status.hidden = !settings.bearChallenge || !chasing;
      status.removeAttribute('data-result');
      status.toggleAttribute('data-surge',!status.hidden && heist.gap < 7);
      if (!status.hidden) status.textContent = 'Teddy ' + formatDistance(Math.min(heist.gap,point.distance)) + ' back';
      return;
    }
    const show = ride.crashAge !== null || (settings.bearChallenge && (bearEncounter.state !== 'armed' || bearEncounter.approaching(point)));
    status.hidden = !show;
    if (!show) return;
    const gate = currentRoute().distanceAtStation(bearEncounter.zone.gate);
    status.toggleAttribute('data-result',bearEncounter.state === 'escaped');
    const surging = bearEncounter.active && bearEncounter.surge > .55;
    status.toggleAttribute('data-surge',surging);
    if (bearEncounter.active) {
      status.textContent = (bearEncounter.zone.kind === 'soapbox' ? 'Soapbox teddy · ' : surging ? 'Bear surging · ' : 'Bear ') + formatDistance(Math.max(0,point.distance - bearEncounter.distance))
        + ' back · Gate ' + formatDistance(gate - point.distance);
    } else if (bearEncounter.state === 'escaped') {
      status.textContent = bearEncounter.zone.kind === 'soapbox' ? 'Escaped · Soapbox chase cleared'
        : bearEncounter.zone.kind === 'cave' ? 'Escaped · Cave shortcut cleared' : 'Escaped · Ranger gate reached';
    } else if (bearEncounter.state === 'caught') {
      status.textContent = 'Bear tackled you · Getting back up';
    } else if (bearEncounter.state === 'recovered') {
      status.textContent = 'Back on the bike';
    } else {
      status.textContent = bearEncounter.zone.kind === 'soapbox' ? 'Soapbox teddy ahead · Watch the descent'
        : bearEncounter.zone.kind === 'cave' ? 'Teddy in the cave · Keep your speed up' : 'Bear country ahead · Ride to the ranger gate';
    }
  }

  let displayedStandings;
  function paintStandings(rows) {
    const list=el('sprint-standings');
    list.hidden=!rows;
    if (!rows || displayedStandings===rows) return;
    displayedStandings=rows;
    const places=['1st','2nd','3rd','4th','5th'];
    let previousTime, place;
    list.replaceChildren(...rows.map(({name,elapsed,effort,player,pending},i)=>{
      const row=document.createElement('li');
      row.toggleAttribute('data-player',Boolean(player));
      const time=elapsed===null ? null : sprintClock(elapsed,2);
      if (time!==previousTime) place=places[i];
      previousTime=time;
      for (const text of [time===null ? '—' : place,name,time ?? (pending ? 'Racing' : 'DNF')]) {
        const cell=document.createElement('span');
        cell.textContent=text;
        row.append(cell);
      }
      if (effort!==null) {
        const value=document.createElement('small');
        value.className='sprint-result-effort';
        value.textContent=effort.toFixed(2)+' W/kg'+(player ? ' avg' : '');
        row.children[1].append(value);
      }
      return row;
    }));
  }

  function announceSprint(segment) {
    if (!ride.active || segment===announcedSprint || !settings.rideAudio
      || !window.speechSynthesis || typeof SpeechSynthesisUtterance!=='function') return;
    announcedSprint=segment;
    const length=Number(majorDistance(segment.length));
    const unit=units().distance==='mi' ? 'mile' : 'kilometer';
    const cue=new SpeechSynthesisUtterance(segment.name+' ahead. '+length+' '+unit+(length===1 ? '.' : 's.'));
    cue.lang='en-US';
    try { window.speechSynthesis.speak(cue); } catch {}
  }

  function paintSprint(point) {
    const panel=el('sprint-hud');
    const view=mapped && reverseMap ? sprints.view(point.distance,ride.time,speedGroup ? 'simulator' : sprintSource()) : null;
    panel.hidden=!view;
    panel.dataset.phase=view?.stage ?? '';
    panel.toggleAttribute('data-best',view?.stage==='finished' && view.best);
    if (view?.stage!=='upcoming') announcedSprint=null;
    if (!view) return;
    paintStandings(view.stage==='finished' ? view.standings : null);
    const reference=view.reference, target=reference ? sprintClock(reference.splits.at(-1)) : '';
    if (el('sprint-name').textContent!==view.segment.name) el('sprint-name').textContent=view.segment.name;
    const length=el('sprint-length');
    const lengthText='· '+majorDistance(view.segment.length)+' '+units().distance;
    if (length.textContent!==lengthText) length.textContent=lengthText;
    const upcoming=view.stage==='upcoming';
    if (length.hidden===upcoming) length.hidden=!upcoming;
    el('sprint-live').hidden=view.stage!=='race';
    const gapLabel=el('sprint-gap');
    gapLabel.hidden=view.stage==='race' && !reference;
    const phase=upcoming ? 'Sprint ahead' : view.stage==='race' ? 'Sprint live'
      : view.best ? 'New personal best' : 'Sprint complete';
    if (el('sprint-phase').textContent!==phase) el('sprint-phase').textContent=phase;
    el('sprint-reference').textContent=reference ? reference.label+' · '+target : 'First run sets your personal best';
    panel.removeAttribute('data-gap');
    if (upcoming) {
      if(!speedGroup)announceSprint(view.segment);
      gapLabel.textContent=formatDistance(view.remaining)+' to start';
      const count=sprintRacers.roster.length;
      el('sprint-clock').textContent=count ? count+(count===1 ? ' opponent' : ' opponents') : '';
    } else if (view.stage==='race') {
      const unit=units();
      const remaining=Math.ceil(Math.max(0,view.remaining)*100/unit.majorMetres)/100;
      el('sprint-elapsed').textContent=sprintClock(view.elapsed);
      el('sprint-remaining').textContent=remaining.toFixed(2)+' '+unit.distance;
      const gap=view.secondsGap;
      const onPace=Math.abs(gap)<.05;
      if (reference && !onPace) panel.dataset.gap=gap>0 ? 'ahead' : 'behind';
      gapLabel.textContent=!reference ? ''
        : onPace ? 'On pace' : Math.abs(gap).toFixed(1)+' s '+(gap>0 ? 'ahead' : 'behind');
      el('sprint-clock').textContent=reference ? 'Ghost split '+sprintClock(view.ghostTime) : '';
    } else {
      gapLabel.textContent=sprintClock(view.elapsed);
      const gap=reference ? reference.splits.at(-1)-view.elapsed : 0;
      el('sprint-clock').textContent=reference ? (Math.abs(gap)<.05 ? 'Matched your reference'
        : Math.abs(gap).toFixed(1)+' s '+(gap>0 ? 'faster' : 'slower'))
        : view.stored ? 'Time saved for your next attempt' : 'Personal best for this session';
    }
  }

  function paintRouteCue(point) {
    const cue=el('route-cue');
    let text='';
    if (mapped && reverseMap && el('sprint-hud').hidden) {
      const station=reverseSeminoleDistance(point.distance);
      if (station>22987 && station<=23077) text='Four-way stop · School ahead';
      else if (station>enterpriseMainTurn && station<=enterpriseMainTurn+85) text='Main Street ahead';
    }
    if (cue.textContent!==text) cue.textContent=text;
    cue.hidden=!text;
  }

  function pacelineStatus(plan) {
    if (plan.rolling) return 'Paceline · Rolling to the back';
    if (paceline.rollingOff) return 'Paceline · Rejoining';
    const leader=paceline.order[0];
    if (leader===0 && !paceline.leading) return 'Your turn · Close the gap';
    if (Number.isFinite(plan.gap) && plan.gap>=12 && ride.active) return 'Paceline · '+formatDistance(plan.gap)+' to the wheel';
    const {pull}=paceline;
    if (!pull) return leader ? 'Paceline · Bot '+leader+' moving up' : 'Paceline ready';
    const remaining=Math.max(0,pull.limit-pull.progress);
    const duration=pull.mode==='distance' ? formatDistance(remaining) : Math.ceil(remaining)+' s';
    const position=leader===0 ? 'Your pull' : 'Bot '+leader+' pulling';
    const draft=ride.active && plan.draft>0.01 ? ' · −'+Math.round(plan.draft*100)+'% drag' : '';
    if(!remaining && paceline.rotation)return position+' · Waiting for the last rider'+draft;
    return position+' · '+duration+draft;
  }

  // Watt range that keeps you in your spot in a speed group or rotating pace line.
  function effortTarget(point){
    if(benchmarkPage || ride.finished || structuredRide || race)return null;
    if(speedGroup){
      const s=speedGroup;
      if(!s.member || !s.optimal || s.activeSprint || s.openEffort || s.member.regroup)return null;
      if(s.rolling)return {mode:'easy',low:0,high:Math.max(50,s.optimal.need)};
      return {mode:s.pulling ? 'pull' : 'follow',low:s.optimal.low,high:s.optimal.high};
    }
    if(!pacelineCount())return null;
    if(earth){
      // Granite Pass, Earth and uploaded GPX rides run the pace line through earthRiders.
      const plan=earthRiders?.lineStatus;
      if(!plan)return null;
      const grade=Number.isFinite(point?.grade) ? point.grade : 0;
      return pacelineEffortTarget(paceline,plan,point,{at:()=>({grade})},settings.mass,settings.pacelineEffort,currentWarmup());
    }
    if(sprintAt(point.distance))return null;
    const route=currentRoute(),plan=paceline.riderPlan(point,playerLane,courseLength(route));
    return pacelineEffortTarget(paceline,plan,point,route,settings.mass,settings.pacelineEffort,currentWarmup());
  }

  // Power on screen, like a bike computer or Zwift's Power Display setting: a 3-second rolling
  // average by default (10-second or instant to choose). Only the numbers you read are smoothed:
  // speed, the group and the recorded FIT file all still use every reading as it comes.
  const powerSamples=[];
  function displayPower(watts,now){
    const span=settings.powerDisplay==='instant' ? 0 : settings.powerDisplay==='10' ? 10000 : 3000;
    if(watts===null || !Number.isFinite(watts)){powerSamples.length=0;return watts;}
    if(!span)return watts;
    powerSamples.push([now,watts]);
    while(powerSamples.length && now-powerSamples[0][0]>span)powerSamples.shift();
    let sum=0,time=0;
    for(let i=1;i<powerSamples.length;i++){const dt=powerSamples[i][0]-powerSamples[i-1][0];sum+=powerSamples[i][1]*dt;time+=dt;}
    return time>0 ? sum/time : watts;
  }

  function paint(point, watts, wattsPerKg, rpm, now) {
    try{paintRace();}catch(error){raceFault("race panel",error);}
    if(watts!==null && Number.isFinite(watts)){
      const shown=displayPower(watts,now);
      wattsPerKg=wattsPerKg===null ? null : shown/settings.mass;
      watts=shown;
      raceYouWkg=wattsPerKg;
    }else displayPower(null,now);
    if(!benchmarkPage)groupUI.paint(point,ride.speed,watts,now);
    ridgeSaturdayHud.paint(saturday && speedGroup?.director===saturday && !ride.finished ? saturday : null,{imperial:settings.units==='imperial'});
    effortBar.update(now,watts,settings.effortBarShow ? effortTarget(point) : null);
    if(!el('lap-toast').hidden && now>lapToastUntil)el('lap-toast').hidden=true;
    const warmup=ride.finished ? null : currentWarmup();
    el('pacer-warmup-hud').hidden=!warmup;
    if(warmup){
      el('pacer-warmup-remaining').textContent=(groupSettings.warmupMode==='time' ?
        formatTime(Math.ceil(warmup.remaining)) : formatDistance(warmup.remaining))+' left';
    }
    if(speedGroup && Object.keys(speedGroup.recent).length){
      if(trainerInfo && hasFreshPower(now)){
        groupBests[speedGroup.bestScope]={...speedGroup.best};
        save(groupBestKey,groupBests);
      }
      speedGroup.recent={};
    }
    const travelled = ride.travelled;
    const unit = units();
    el('speed').textContent = (ride.speed * unit.speedFactor).toFixed(1);
    el('average-speed').textContent = (ride.time > 0 ? travelled / ride.time * unit.speedFactor : 0).toFixed(1);
    el('ride-distance').textContent = majorDistance(travelled);
    el('elevation').textContent = earth && point.elevation===null ? '—' : Math.round(point.y * unit.heightFactor);
    el('ascent').textContent = Math.round(ride.ascent * unit.heightFactor);
    el('watts-per-kg').textContent = wattsPerKg === null ? '–' : wattsPerKg.toFixed(2);
    const bpm = sensorReading('heart',now) ?? (trainerInfo && now - heartRateReceivedAt < 5000 ? heartRate : null);
    paintStructured(watts,rpm,bpm);
    if (outbreak) paintOutbreak(point,watts,rpm,bpm,now);
    el('heart-rate').textContent = bpm ?? '—';
    el('watts').textContent = watts === null ? '–' : Math.round(watts);
    el('rpm').textContent = rpm === null ? '–' : Math.round(rpm);
    const grade = `${point.grade >= 0 ? '+' : ''}${(point.grade * 100).toFixed(1)}`;
    el('grade').textContent = grade;
    el('fullscreen-grade').textContent = grade + '%';
    const slope = point.grade * 100;
    el('fullscreen-grade').dataset.steep = slope <= -2 ? 'down' : slope < 1 ? 'flat' : slope < 3 ? 'mild' : slope < 6 ? 'hard' : slope < 9 ? 'steep' : 'wall';
    el('time').textContent = formatTime(ride.time);
    const average = (sum,time) => time ? sum/time : null;
    const panelRoute = currentRoute(), progress=earthGuidance.progress(earth), loops = earth || heist;
    const toGo = progress ? progress.remaining : loops ? null : Math.max(0,courseLength(panelRoute) - point.distance);
    const avgSpeed = average(travelled,ride.time);
    const estimateSpeed=ride.time>=15 && avgSpeed>1 ? avgSpeed : ride.speed>1 ? ride.speed : null;
    const eta=toGo===null ? '—' : toGo===0 ? formatTime(0) : estimateSpeed ? formatTime(toGo/estimateSpeed) : 'Estimating…';
    if(progress)progress.eta=eta;
    if (!ride.time || vamWindow.length && ride.time < vamWindow[vamWindow.length - 1][0]) vamWindow.length = 0;
    if (!vamWindow.length || ride.time - vamWindow[vamWindow.length - 1][0] >= 1) vamWindow.push([ride.time,ride.ascent]);
    while (vamWindow.length > 2 && ride.time - vamWindow[1][0] > 60) vamWindow.shift();
    const vamSpan = vamWindow.length ? ride.time - vamWindow[0][0] : 0;
    const vam = vamSpan >= 10 ? (ride.ascent - vamWindow[0][1]) / vamSpan * 3600 : null;
    dashboard.paint({
      ftp:riderFtp,maxHeartSetting:riderMaxHr,toGo,vam,routeName:earth?.itinerary?.name ?? null,
      metricFallbacks:earth && !progress ? {toGo:'averageSpeed',ascentToGo:'descent',timeToGo:'work'} : null,
      ascentToGo:progress ? progress.ascent : loops ? null : ascentRemaining(panelRoute,point.distance),
      timeToGo:eta,
      time:formatTime(ride.time),distance:travelled,laps:heist ? Math.floor(ride.distance/currentRoute().length) : completedLaps,
      speed:ride.speed,averageSpeed:earth && !progress ? avgSpeed ?? 0 : avgSpeed,
      maxSpeed:rideMetrics.maxSpeed,power:watts,ratio:wattsPerKg,heart:bpm,cadence:rpm,grade:point.grade*100,
      elevation:earth ? point.elevation : point.y,ascent:ride.ascent,descent:ride.descent,gear:selectedGear,
      averagePower:average(rideMetrics.work,rideMetrics.powerTime),maxPower:rideMetrics.powerTime ? rideMetrics.maxPower : null,
      averageRatio:average(rideMetrics.powerKg,rideMetrics.powerTime),averageCadence:average(rideMetrics.cadenceSum,rideMetrics.cadenceTime),
      averageHeart:average(rideMetrics.heartSum,rideMetrics.heartTime),maxHeart:rideMetrics.heartTime ? rideMetrics.maxHeart : null,
      work:rideMetrics.work/1000
    },unit);
    if(earth){
      const draft=el('earth-draft'), reduction=Math.round((earthRiders?.draft ?? 0)*100);
      draft.hidden=(!reduction || !ride.active) && !earthRiders?.lineStatus;
      draft.textContent=earthRiders?.lineStatus ? pacelineStatus(earthRiders.lineStatus) : 'Drafting · −'+reduction+'% air drag';
      el('cave-status').hidden=true;
      el('route-cue').hidden=true;
      el('sprint-hud').hidden=true;
      const formatElevation=inGranite() ? metres=>Math.round(metres*unit.heightFactor)+' '+unit.height : formatDistance;
      earthUI.paint(earth,ride.speed,now,formatDistance,earthRiders,ride.ascent,progress,point.grade,formatElevation,!followMap);
      // Racing: no turn prompts or U-turn button, you just follow the course.
      el('earth-guidance').hidden||=racing();
      el('earth-junction').hidden||=racing();
      el('earth-uturn').hidden=racing();
      if(inGranite()){
        graniteUI.rideMap(earth,now);
        const junction=racing() ? (el('granite-turns').hidden=true,false) : graniteUI.paintNavigation(earth,ride.speed,now,formatDistance,progress);
        if(junction && ride.active && settings.rideAudio){
          playTone('sine',540,620,.085,.13);
          playTone('sine',760,820,.10,.10,.095);
        }
      }
      if(summitTimer)graniteClimbingUI.paint(summitTimer,earth,point,unit,Boolean(trainerInfo));
      const plannedCourse=!earth.graph.uploaded ? earthGuidance.course(earth) : null;
      const view=document.querySelector('.view');
      if(view.dataset.earthRoute!==String(Boolean(plannedCourse)))view.dataset.earthRoute=String(Boolean(plannedCourse));
      if(plannedCourse){
        const length=plannedCourse.length;
        const routeDistance=progress ? length-progress.remaining : Math.min(length,earth.distance);
        const label=majorDistance(routeDistance)+' / '+majorDistance(length)+' '+unit.distance+' · '+Math.round(point.y*unit.heightFactor)+' '+unit.height;
        if(el('elev-progress').textContent!==label)el('elev-progress').textContent=label;
        drawProfiles();
      }else if(earth.graph.uploaded){
        const length=earth.graph.profile.length;
        const routeDistance=progress ? length-progress.remaining : Math.min(length,earth.distance);
        const label=majorDistance(routeDistance)+' / '+el('end-dist').textContent+' · '+Math.round(point.y*unit.heightFactor)+' '+unit.height;
        if(el('elev-progress').textContent!==label)el('elev-progress').textContent=label;
        drawProfiles();
      }
      return;
    }
    const distance = formatDistance(point.distance);
    const lap = heist ? 'Lap ' + (Math.floor(ride.distance / currentRoute().length) + 1) + ' · ' : '';
    el('distance').textContent = lap + distance + ' / ' + el('end-dist').textContent;
    el('position-val').textContent = distance;
    el('fullscreen-position-val').textContent = distance;
    for (const input of positionInputs) input.value = Math.round(point.distance);
    const cave = mapped || onCourierBypass(currentRoute(),point.station) ? null : caveAtStation(point.station);
    const route = currentRoute();
    el('ride-map-distance').textContent = distance + ' / ' + el('end-dist').textContent;
    const progressLabel = distance + ' / ' + el('end-dist').textContent + ' · ' + Math.round(point.y * unit.heightFactor) + ' ' + unit.height;
    if (el('elev-progress').textContent !== progressLabel) el('elev-progress').textContent = progressLabel;
    insetMap.paint(route, point, followMap);
    if (mapped && overviewVisible && !document.fullscreenElement) fullSeminoleMap.paint(route, point, false);
    paintCourier(point);
    paintHeist(watts);
    paintBear(point);
    paintSprint(point);
    paintRouteCue(point);
    const caveStatus = el('cave-status');
    caveStatus.hidden = !cave;
    if (cave) caveStatus.textContent = cave.name + ' · Bike light on';
    const draft = el('draft-status');
    const inSprint=sprintAt(point.distance);
    const inPaceline=!inSprint && Boolean(pacelineCount());
    draft.hidden=!inSprint && !inPaceline && pack.bots.length===0 && helperCount()===0;
    if (inPaceline) {
      const plan=paceline.riderPlan(point,playerLane,courseLength(route));
      draft.toggleAttribute('data-active',ride.active && plan.draft>0.01);
      draft.textContent=pacelineStatus(plan);
    } else if (!draft.hidden) {
      const pacerDistance = inSprint ? null : sharedPacerDistance(point,currentRoute());
      const waiting = courier?.groupWaiting;
      const {gap, benefit} = pacerDistance === null || waiting ? {gap:Infinity,benefit:0} : pack.wake(pacerDistance,playerLane);
      const helperBenefit = inSprint ? 0 : helpers.benefit(point.distance,playerLane);
      const reduction = Math.round((inSprint ? sprintRacers.wake(point,playerLane).benefit
        : Math.max(benefit,helperBenefit)) * 100);
      const drafting = ride.active && ride.speed >= 1 && reduction > 0;
      draft.toggleAttribute('data-active', drafting);
      const regrouping = sprintRegroup() && sprints.result && point.distance<sprints.result.segment.finish+140;
      draft.textContent = inSprint ? (drafting ? 'Drafting · sprint bot · −'+reduction+'% air drag' : 'Sprint draft only')
        : regrouping ? 'Group regrouping'
        : drafting ? 'Drafting · ' + (helperBenefit >= benefit ? 'helpers' : 'pacer') + ' · −' + reduction + '% air drag'
        : waiting ? 'Group waiting · ' + formatDistance(Math.max(0,groupMeetingDistance - ride.distance)) + ' ahead'
        : helperBenefit ? 'Draft helpers ahead'
        : ride.active && passing ? 'Passing pacers'
        : pacerDistance === null ? 'Pacers on the hillside'
        : Number.isFinite(gap) ? 'Pacer ' + formatDistance(gap) + ' ahead' : 'No pacer ahead';
    }
    drawProfiles();
  }



  // Zwift-style workout HUD: interval list on the left, target box under the speed strip, and the
  // workout graph (with your power traced on it) where the route elevation profile normally sits.
  const workoutZones=[[60,'#8a8f96'],[76,'#3b82f6'],[90,'#22c55e'],[105,'#facc15'],[119,'#f97316'],[Infinity,'#ef4444']];
  const workoutZoneColor=percent=>percent===null ? '#5b7770' : workoutZones.find(([limit])=>percent<limit)[1];
  let structuredRows=[], structuredRowsKey='', structuredChartKey='', structuredStepIndex=-1;
  function placeStructuredHud(){
    const target=el('structured-target'), centre=rideView.querySelector('.zw-centre'), strip=rideView.querySelector('#zw-strip');
    if(centre && target.parentElement!==centre)strip ? strip.after(target) : centre.prepend(target);
  }
  function syncStructuredView() {
    placeStructuredHud();
    for(const id of ['structured-hud','structured-target','structured-graph'])el(id).hidden=!structuredRide;
    el('workout-loaded').hidden=!selectedWorkout;
    rideView.dataset.structured=String(Boolean(structuredRide));
    structuredRowsKey=structuredChartKey='';structuredStepIndex=-1;
    if (structuredRide) {
      el('workout-loaded').querySelector('strong').textContent=selectedWorkout.title;
      el('structured-name').textContent=selectedWorkout.title;
      structuredRide.trace=structuredRide.trace ?? [];
    }
    dirty=true;
  }
  function stepDuration(seconds){
    const minutes=Math.floor(seconds/60), rest=Math.round(seconds%60);
    return minutes ? minutes+'min'+(rest ? ' '+rest+'s' : '') : rest+'s';
  }
  function structuredWatts(percent){return Math.round(structuredRide.ftp*percent*structuredRide.intensity/10000);}
  function stepText(step){
    const w=structuredWatts, rpm=step.cadence ? ' · '+step.cadence+' rpm' : '';
    if(step.kind==='free')return stepDuration(step.duration)+' free ride';
    if(step.kind==='repeat')return step.repeat+' × '+stepDuration(step.duration)+' @ '+w(step.start)+'W, '+stepDuration(step.rest)+' @ '+w(step.restPower)+'W'+rpm;
    if(step.start!==step.end)return stepDuration(step.duration)+' '+(step.kind==='ramp' ? 'ramp' : workoutLabels[step.kind].toLowerCase())+' '+w(step.start)+'→'+w(step.end)+'W'+rpm;
    return stepDuration(step.duration)+' @ '+w(step.start)+'W'+rpm;
  }
  function paintStructuredSteps(){
    const session=structuredRide, steps=session.plan.steps, list=el('structured-steps');
    const key=session.intensity+'|'+session.ftp;
    if(key!==structuredRowsKey){
      structuredRowsKey=key;structuredStepIndex=-1;
      structuredRows=steps.map(step=>{
        const row=document.createElement('li'), fill=document.createElement('i'), text=document.createElement('span'), tail=document.createElement('em');
        const percent=step.kind==='free' ? null : step.kind==='repeat' ? step.start : Math.max(step.start,step.end);
        const scale=p=>p===null ? null : p*session.intensity/100;
        row.style.setProperty('--z',workoutZoneColor(scale(percent)));
        if(step.kind!=='repeat' && step.kind!=='free' && step.start!==step.end)row.style.setProperty('--z0',workoutZoneColor(scale(Math.min(step.start,step.end))));
        text.textContent=stepText(step);
        row.append(fill,text,tail);
        return row;
      });
      list.replaceChildren(...structuredRows);
    }
    const block=session.current, now=block.step ?? 0;
    const first=session.blocks.find(item=>item.step===now), last=session.blocks.findLast(item=>item.step===now);
    structuredRows.forEach((row,index)=>{
      const state=index<now || session.done ? 'done' : index===now ? 'now' : '';
      if(row.className!==state)row.className=state;
      const tail=row.lastChild;
      const text=index===now && !session.done ? (block.rep ? block.rep+'/'+steps[index].repeat+' · ' : '')+formatTime(Math.ceil(last.finish-session.elapsed)) : '';
      if(tail.textContent!==text && !(state==='done' && tail.textContent===''))tail.textContent=state==='done' ? '' : text;
      const share=index===now ? Math.min(100,(session.elapsed-first.at)/(last.finish-first.at)*100) : 0;
      const width=share.toFixed(1)+'%';
      if(row.firstChild.style.width!==width)row.firstChild.style.width=width;
    });
    if(now!==structuredStepIndex){
      structuredStepIndex=now;
      const row=structuredRows[now];
      if(row)list.scrollTop=Math.max(0,row.offsetTop-list.offsetTop-row.offsetHeight-6);
    }
  }
  function paintStructuredChart(){
    const canvas=el('structured-chart'), session=structuredRide;
    const width=Math.round(canvas.clientWidth*devicePixelRatio), height=Math.round(canvas.clientHeight*devicePixelRatio);
    if(!width || !height)return;
    const key=width+'x'+height+'|'+Math.floor(session.elapsed)+'|'+session.intensity+'|'+(session.trace?.length ?? 0);
    if(key===structuredChartKey)return;
    structuredChartKey=key;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    const g=canvas.getContext('2d'), total=session.total, dpr=devicePixelRatio;
    const peak=Math.max(130,...session.blocks.map(b=>Math.max(b.start ?? 0,b.end ?? 0)*session.intensity/100))*1.08;
    const x=t=>t/total*width, y=p=>height-Math.min(1,p/peak)*(height-4*dpr);
    g.clearRect(0,0,width,height);
    for(const block of session.blocks){
      const free=block.start===null, a=free ? 60 : block.start*session.intensity/100, b=free ? 60 : block.end*session.intensity/100;
      const steps=free || a===b ? 1 : Math.max(1,Math.ceil((x(block.finish)-x(block.at))/(3*dpr)));
      for(let i=0;i<steps;i++){
        const t0=block.at+block.duration*i/steps, t1=block.at+block.duration*(i+1)/steps, p=a+(b-a)*(i+.5)/steps;
        g.fillStyle=free ? '#5b7770' : workoutZoneColor(p);
        g.globalAlpha=t1<=session.elapsed ? .45 : .88;
        g.fillRect(x(t0),y(p),Math.max(1,x(t1)-x(t0)-(i===steps-1 ? dpr : 0)),height-y(p));
      }
    }
    g.globalAlpha=1;
    const current=session.current;
    g.strokeStyle='#fff';g.lineWidth=1.5*dpr;
    if(current.start!==null)g.strokeRect(x(current.at),y(Math.max(current.start,current.end)*session.intensity/100),x(current.finish)-x(current.at),height);
    // FTP line
    g.setLineDash([4*dpr,4*dpr]);g.strokeStyle='#ffffff66';g.lineWidth=dpr;
    g.beginPath();g.moveTo(0,y(100));g.lineTo(width,y(100));g.stroke();g.setLineDash([]);
    // Your power, as % FTP
    const trace=session.trace ?? [];
    if(trace.length>1){
      g.strokeStyle='#ffffff';g.lineWidth=1.6*dpr;g.lineJoin='round';g.beginPath();
      trace.forEach(([t,watts],i)=>{
        const px=x(t), py=y(watts/session.ftp*100);
        if(i && Math.abs(t-trace[i-1][0])>3)g.moveTo(px,py);else if(i)g.lineTo(px,py);else g.moveTo(px,py);
      });
      g.stroke();
    }
    const now=x(session.elapsed);
    g.fillStyle='#fff';g.fillRect(now-dpr,0,2*dpr,height);
  }
  function structuredGearLock() {
    return Boolean(structuredRide?.enabled && structuredRide.target()!==null && trainerInfo?.targetPower);
  }
  // Simulated pedaling in a speed group rides like a real group rider: it puts out the watts the
  // effort bar asks for (on the wheel or on a pull), so the group holds its set speed.
  let simGroupWatts=null;
  function simulatedRidePower() {
    if(Number.isFinite(window.__ridgePower))return window.__ridgePower; // test hook: fixed watts, like a trainer
    const fixed=(structuredRide?.autoMatch ? structuredRide.target() : null) ?? wattTarget;
    if(fixed!=null)return fixed;
    // On a pull: the middle of the pull target. On the wheel: a touch over the top of the range,
    // which the wheel lock soaks up, so the sim closes any gap and rolls up to speed with the group.
    // Once it's settled on the wheel it sits in the green, like you would.
    const want=speedGroup?.member && speedGroup.optimal && !speedGroup.activeSprint ?
      speedGroup.pulling ? speedGroup.optimal.need*1.08 : speedGroup.settled ? speedGroup.optimal.need+8 : Math.max(speedGroup.optimal.need*1.24+25,
        groupPower(speedGroup.member.speed+.4,earth?.pose().grade ?? 0,settings.mass+8,.3)) : null;
    if(want==null){simGroupWatts=null;return settings.power;}
    simGroupWatts=simGroupWatts==null ? want : simGroupWatts+(want-simGroupWatts)*.15;
    return Math.round(simGroupWatts);
  }
  function structuredDemand(now) {
    if (!structuredRide?.enabled || !structuredRide.cadenceReady || !ride.active || document.hidden || !trainerInfo?.targetPower
      || !trainerInfo.simulation || !hasFreshPower(now) || structuredRide.done) return null;
    const target=structuredRide.target();
    return target===null ? null : fitWattTarget(target,0);
  }
  function paintStructured(watts,cadence,bpm) {
    if (!structuredRide) return;
    const session=structuredRide, interval=session.current, target=session.target();
    const set=(id,value)=>{
      const field=el('structured-'+id);
      if (field.textContent!==value) field.textContent=value;
    };
    const read=value=>Number.isFinite(value) ? String(Math.round(value)) : '—';
    const left=session.total-session.elapsed;
    set('finish',session.done ? 'Workout complete' : 'Finish in '+formatTime(Math.ceil(left)));
    const bar=(id,share)=>{const node=el('structured-'+id), width=Math.min(100,Math.max(0,share*100)).toFixed(1)+'%';if(node.style.width!==width)node.style.width=width;};
    bar('finish-bar',session.elapsed/session.total);
    bar('interval-bar',(session.elapsed-interval.at)/interval.duration);
    const repeat=interval.rep ? ' · '+interval.rep+'/'+session.plan.steps[interval.step].repeat : '';
    set('interval',(interval.kind==='steady' && interval.rep ? 'Interval' : workoutLabels[interval.kind])+repeat);
    set('goal',target===null ? 'Free' : String(target));
    set('left',formatTime(Math.ceil(session.remaining)));
    set('rpm-goal',interval.cadence ? 'Cadence '+interval.cadence+' rpm' : '');
    set('power',read(watts));
    set('wkg',Number.isFinite(watts) ? (watts/settings.mass).toFixed(1) : '—');
    set('rpm',read(cadence));
    set('hr',read(bpm));
    const now=el('structured-power').closest('.wo-now');
    const band=target===null || !Number.isFinite(watts) ? '' : watts<target-Math.max(8,target*.05) ? 'low' : watts>target+Math.max(8,target*.05) ? 'high' : 'ok';
    if(now.dataset.band!==band)now.dataset.band=band;
    const following=session.next;
    set('next',following ? 'Next · '+stepDuration(following.duration)+' '+(session.target(following)===null ? 'free ride' : '@ '+session.target(following)+'W') : 'Last interval');
    if(selectedWorkout?.test){
      const key=Math.floor(session.elapsed)+'|'+(session.trace?.length ?? 0);
      if(key!==testEstimateKey){testEstimateKey=key;testEstimate=session.testResult ?? workoutTestResult(selectedWorkout,session.blocks,session.trace ?? [],session.elapsed);}
      const r=testEstimate;
      if(session.testResult && r.ftp)set('next','Test done · FTP '+r.ftp+' W');
      else if(r.kind==='ramp' && r.best1min)set('next','Best 1-min '+r.best1min+' W · FTP ≈ '+r.ftp+' W');
      else if(r.kind!=='ramp'){
        const live=r.efforts.find(e=>!e.complete && e.watts!==null);
        if(live && interval.start===null)set('next','All-out · average '+live.watts+' W');
      }
    }
    el('structured-endtest').hidden=!(testRunning() && inRampSteps());
    set('intensity',session.intensity+'%');
    let status=session.error || (!trainerInfo ? 'Simulator' : !canOfferWattLock() ? 'Trainer has no ERG control'
      : !session.enabled ? 'ERG off · road resistance' : target===null ? 'Free ride · road resistance' : !ride.active ? 'ERG waiting for ride'
      : !session.cadenceReady ? 'Pedal above 45 rpm for ERG' : Number.isFinite(appliedWattTarget) ? 'ERG ✓ '+appliedWattTarget+' W' : 'Acquiring ERG…');
    if (structuredCue && performance.now()-structuredCueAt>6000) structuredCue='';
    if (structuredCue) status=structuredCue+' · '+status;
    set('status',status);
    const toggle=el('structured-erg');
    toggle.disabled=!trainerInfo || !canOfferWattLock() || session.done;
    toggle.setAttribute('aria-pressed',String(session.enabled));
    toggle.textContent=session.enabled ? 'ERG ON' : 'ERG OFF';
    el('structured-match').hidden=Boolean(trainerInfo);
    el('structured-match').setAttribute('aria-pressed',String(Boolean(session.autoMatch)));
    el('structured-match').textContent=session.autoMatch ? 'Auto ✓' : 'Match';
    const grade=earth && ridePoint().elevation===null ? null : ridePoint().grade*100;
    set('grade',grade===null || !Number.isFinite(grade) ? '—' : (grade>0 ? '+' : '')+grade.toFixed(1)+'%');
    paintStructuredSteps();
    paintStructuredChart();
    syncGearDisplay();
  }
  function advanceStructured(seconds,cadence,watts){
    const trace=structuredRide.trace ??= [];
    if(Number.isFinite(watts) && (!trace.length || structuredRide.elapsed-trace.at(-1)[0]>=1 || structuredRide.elapsed<trace.at(-1)[0]))
      trace.push([structuredRide.elapsed,Math.round(watts)]);
    const cue=structuredRide.advance(seconds,cadence,watts);
    if(storyRide){try{storyRide.step(seconds,watts);}catch(error){raceFault('story',error);}}
    if(testRunning())watchTest(seconds,cadence,watts);
    if(cue){
      structuredCue=cue;structuredCueAt=performance.now();
      if(settings.rideAudio)playTone('sine',660,880,.06,.18);
      dirty=true;
    }
    return structuredRide.done;
  }
  function adjustWorkoutIntensity(direction) {
    if (!structuredRide || structuredRide.done) return false;
    structuredRide.intensity=range(structuredRide.intensity+direction*5,50,125);
    dirty=true;
    return true;
  }
  function skipInterval(direction){
    if (!structuredRide || structuredRide.done) return;
    structuredCue=structuredRide.skip(direction) ? (direction>0 ? 'Skipped to ' : 'Back to ')+workoutLabels[structuredRide.current.kind] : '';
    structuredCueAt=performance.now();
    dirty=true;
  }
  el('structured-back').addEventListener('click',()=>skipInterval(-1));
  el('structured-skip').addEventListener('click',()=>skipInterval(1));
  el('structured-down').addEventListener('click',()=>adjustWorkoutIntensity(-1));
  el('structured-up').addEventListener('click',()=>adjustWorkoutIntensity(1));
  el('structured-erg').addEventListener('click',()=>{
    if (!structuredRide || !trainerInfo) return;
    structuredRide.enabled=!structuredRide.enabled;
    structuredRide.error='';
    structuredRide.suspend();
    dirty=true;
    void checkTrainerGrade(performance.now(),ridePoint().grade);
  });
  el('structured-match').addEventListener('click',()=>{
    if (structuredRide && !trainerInfo) {
      structuredRide.autoMatch=!structuredRide.autoMatch;
      dirty=true;
    }
  });
  el('workout-unload').addEventListener('click',()=>{
    selectedWorkout=null;
    warmupRace=null;
    reset();
  });
  window.workoutLibrary?.setFtp(()=>Math.round(riderFtp));
  window.workoutLibrary?.setLaunch(plan=>{
    if (benchmarkPage || document.body.dataset.screen!=='setup') return false;
    if (courier || heist || outbreak) selectMode('ride');
    bucketTraining.clear();
    // ERG owns the trainer during a workout: ride it solo so no paceline or group sets a power of its own.
    if(groupMode && groupMode!=='solo')chooseCompany('solo');
    raceEntry=null;
    warmupRace=null;
    // Fitness tests: older saved copies may lack the test description, so take it from the library.
    const test=plan.test ?? window.workoutLibrary?.findCatalog(plan.id)?.test;
    selectedWorkout=test ? testPlanFor({...plan,test},riderFtp) : plan;
    reset();
    return true;
  });
  function saveRiderFtp(watts){
    if (!Number.isInteger(watts) || watts<Number(ftpInput.min) || watts>Number(ftpInput.max) ||
        !save(profileKey,{name:sprintLineup.name,ftp:watts,...(riderMaxHr ? {maxHr:riderMaxHr} : {})})) return false;
    riderFtp=watts;
    window.workoutLibrary?.setFtp(()=>Math.round(riderFtp));
    return true;
  }
  // ---------- Fitness tests: watch the effort, work out FTP, save it ----------
  let testEstimateKey='', testEstimate=null;
  function testRunning(){return Boolean(structuredRide && selectedWorkout?.test && !structuredRide.testResult);}
  function inRampSteps(){
    const step=structuredRide.current.step;
    return selectedWorkout.test.kind==='ramp' && step>=1 && step<=selectedWorkout.steps.length-2;
  }
  function watchTest(seconds,cadence,watts){
    const session=structuredRide, test=selectedWorkout.test;
    if(test.kind==='ramp'){
      if(!inRampSteps()){
        if(session.current.step>selectedWorkout.steps.length-2)finishTest();
        return;
      }
      if(!ride.active)return;
      const target=session.target(), into=session.elapsed-session.current.at;
      const pedalling=!Number.isFinite(cadence) || cadence>=40;
      const holding=!Number.isFinite(watts) || !target || watts>=target*.75;
      // The trainer needs a few seconds to reach each new step, so a fresh step doesn't count as a fade.
      if(!pedalling || (!holding && into>4))session.testLow=(session.testLow ?? 0)+seconds;
      else if(holding && pedalling)session.testLow=0;
      if(session.testLow>=(pedalling ? 10 : 5))finishTest();
      return;
    }
    const last=Math.max(...test.segments), end=session.blocks.findLast(block=>block.step===last).finish;
    if(session.elapsed>=end)finishTest();
  }
  function finishTest(){
    const session=structuredRide;
    if(!session || session.testResult)return;
    const result=workoutTestResult(selectedWorkout,session.blocks,session.trace ?? [],session.elapsed);
    session.testResult=result;
    if(result.kind==='ramp'){
      // Straight to the cool-down, like Zwift.
      const cool=session.blocks.findIndex(block=>block.step===selectedWorkout.steps.length-1);
      if(cool>0 && session.index<cool){session.index=cool;session.elapsed=session.blocks[cool].at;session.notified=false;}
      structuredCue='Test complete';structuredCueAt=performance.now();
    }
    showTestResult(result);
    dirty=true;
  }
  function showTestResult(result){
    const dialog=el('ftp-test-dialog'), old=riderFtp, real=Boolean(trainerInfo) || hasFreshPower();
    const lines=[];
    if(result.kind==='ramp'){
      if(result.best1min)lines.push(['Best 1-minute power',result.best1min+' W']);
      if(result.lastStepWatts)lines.push(['Last step reached',result.lastStepWatts+' W after '+result.minutes+' min']);
    }else for(const [i,effort] of result.efforts.entries())
      lines.push([(result.efforts.length>1 ? 'Effort '+(i+1)+' · ' : '')+Math.round(effort.seconds/60)+' min',effort.watts===null ? 'no power' : effort.watts+' W'+(effort.complete ? '' : ' (incomplete)')]);
    let headline,detail,applied=false;
    const valid=Number.isInteger(result.ftp) && result.ftp>=Number(ftpInput.min) && result.ftp<=Number(ftpInput.max);
    if(result.kind==='profile'){headline='Power profile recorded';detail='This test shows your power profile. Your FTP stays at '+old+' W.';}
    else if(!valid){headline='No FTP result';detail=result.kind==='ramp' ? 'Not enough power data from the ramp to estimate FTP. Your FTP stays at '+old+' W.' :
      'Ride every all-out effort to the end with power showing to get an FTP. Your FTP stays at '+old+' W.';}
    else if(!real){headline='Estimated FTP '+result.ftp+' W';detail='This used simulated power, so your FTP stays at '+old+' W. Connect your trainer to test for real.';}
    else {
      applied=saveRiderFtp(result.ftp);
      const change=result.ftp-old;
      headline='New FTP '+result.ftp+' W';
      detail=(change===0 ? 'Same as before.' : (change>0 ? '+' : '')+change+' W from '+old+' W.')+' Saved to your profile'+
        (settings.mass ? ' · '+(result.ftp/settings.mass).toFixed(2)+' W/kg' : '')+'.';
    }
    lines.push(['FTP before',old+' W']);
    el('ftp-test-title').textContent=workoutTestKinds[result.kind]+' result';
    el('ftp-test-headline').textContent=headline;
    el('ftp-test-detail').textContent=detail;
    el('ftp-test-lines').replaceChildren(...lines.map(([label,value])=>{
      const row=document.createElement('div'), dt=document.createElement('dt'), dd=document.createElement('dd');
      dt.textContent=label;dd.textContent=value;row.append(dt,dd);return row;
    }));
    el('ftp-test-undo').hidden=!applied || result.ftp===old;
    el('ftp-test-undo').textContent='Undo · keep '+old+' W';
    dialog.dataset.old=String(old);dialog.dataset.ftp=applied ? String(result.ftp) : '';
    if(!dialog.open)dialog.showModal();
  }
  el('ftp-test-undo').addEventListener('click',()=>{
    const dialog=el('ftp-test-dialog');
    saveRiderFtp(Number(dialog.dataset.old));
    dialog.dataset.ftp='';
    dialog.close();
  });
  el('ftp-test-dialog').addEventListener('close',()=>{
    const watts=Number(el('ftp-test-dialog').dataset.ftp);
    if(watts && typeof coachingData!=='undefined')coachingData.recordFtpResult(calendarDay(new Date()),watts,settings.mass ?? null,'test').catch(()=>{});
    else if(el('ftp-test-dialog').dataset.old)window.ridgeCoach?.recordFtp(riderFtp);
  });
  el('structured-endtest').addEventListener('click',()=>{if(testRunning())finishTest();});
  // ---------- Race mode: getting to the start line ----------
  function lapEdges(edges,laps){
    // A loop that starts and ends part-way along the same road continues straight into the next lap.
    if(edges[0]===edges.at(-1)){
      const lap=edges.slice(1);
      return [...edges,...Array.from({length:laps-1},()=>lap).flat()];
    }
    // A loop with a "stem" (out along a road, round the loop, back along the same road) would mean a
    // U-turn at the start of every lap. Ride out the stem once, then go round the loop lap after lap.
    let stem=0;
    while(stem<edges.length/2-1 && (edges[stem].reverse===edges.at(-1-stem) || edges.at(-1-stem).reverse===edges[stem]))stem++;
    if(!stem)return [...edges,...Array.from({length:laps-1},()=>edges).flat()];
    const loop=edges.slice(stem,edges.length-stem);
    return [...edges.slice(0,edges.length-stem),...Array.from({length:laps-1},()=>loop).flat()];
  }
  async function startRace(entry){
    if(userConnecting() || benchmarkPage)return false;
    if(courier || heist || outbreak)selectMode('ride');
    bucketTraining.clear();
    selectedWorkout=null;
    warmupRace=null;
    racePreparing=true;
    try{if(groupMode && groupMode!=='solo')chooseCompany('solo');}finally{racePreparing=false;}
    // Warm up first: ride the course alone with the warm-up in ERG, then roll into the race.
    const warmup=!entry.free && entry.warmup ? window.workoutLibrary?.findCatalog(entry.warmup) : null;
    if(warmup){
      warmupRace={...entry,warmup:null};
      entry={...entry,free:true,autoStart:true};
      selectedWorkout=warmup;
    }
    // "Ride it": the course without the race.
    raceEntry=entry.free ? null : entry;
    if(entry.map==='granite'){
      if(!ensureWorld())return false;
      const world=graniteWorld.get(), route=world.routes.find(item=>item.id===entry.course);
      if(!route)return false;
      const edges=lapEdges(route.edges,entry.laps);
      // A loop with a stem finishes where the loop closes (not back down the stem).
      const last=edges.at(-1), end=last===route.edges.at(-1) ? route.end : last.length;
      const itinerary={...route,edges,end,raceId:entry.id,name:entry.name};
      // The real race length, now that loops with a stem only ride the stem once.
      if(raceEntry){
        raceEntry.distance=edges.reduce((sum,edge)=>sum+edge.length,0)-(route.offset ?? 0)-(last.length-(end ?? last.length));
        raceEntry.lapLength=raceEntry.distance/Math.max(1,entry.laps);
      }
      window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'granite'}));
      clearRoadNetwork();
      earth=new earthGraph.Ride(world.graph,graniteWorld.start(edges[0],route.offset),itinerary);
      mountainPacer=0;
      reset(0,false,false);
      el('open-ride').click();
      return true;
    }
    if(entry.map==='stage'){
      // A pro stage opens like an uploaded GPX route, starting far enough from the line to fit your time.
      if(!ensureWorld())return false;
      const built=uploadedRoutes.world(entry.route), edges=built.itinerary.edges;
      let at=entry.startAt ?? 0,index=0;
      while(index<edges.length-1 && at>edges[index].length){at-=edges[index].length;index++;}
      const legs=edges.slice(index);
      at=Math.min(at,legs[0].length-.01);
      prepareEarthRide(built.graph,{edge:legs[0],at,point:legs[0].at(at),gap:0},
        {...built.itinerary,edges:legs,offset:at,raceId:entry.id,name:entry.name});
      window.dispatchEvent(new Event('ridge-uploaded-route-selected'));
      openRide();
      return true;
    }
    const route={...entry.route,edges:lapEdges(entry.route.edges,entry.laps),distance:entry.distance,
      id:'race-'+entry.id,name:entry.name,raceId:entry.id,drawn:true};
    window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'earth'}));
    await earthUI.show(route);
    // Just riding it: the route opens in the map dialog and you press Start yourself.
    if(entry.free && !entry.autoStart)return true;
    // The map dialog loads the roads; ride as soon as its Start button is ready.
    const button=el('earth-start');
    for(let i=0;i<300 && button.disabled;i++)await new Promise(resolve=>setTimeout(resolve,100));
    if(button.disabled){raceEntry=null;return false;}
    button.click();
    return true;
  }
  // One tap on the home screen (home-simple.js) sets the road, without starting. Returns what went wrong, or ''.
  window.ridgeSetup={
    async pick(route){
      if(benchmarkPage || userConnecting() || document.body.dataset.screen!=='setup')return 'Finish the ride you’re on first.';
      const other=Boolean(route.backwards);              // the same road, the other way round (route-reverse.js)
      if(other)route=route.backwards;
      if(Array.isArray(route.coordinates)){
        const named=await earthRoutes.ensureStreets(route),{graph,start,itinerary}=uploadedRoutes.world(other ? ridgeReverse.gpx(named) : named);
        if(document.body.dataset.screen!=='setup')return '';
        prepareEarthRide(graph,start,itinerary);
      }else if(route.granite){
        const course=other ? ridgeReverse.course(route.granite) : route.granite;
        mountainPacer=0;
        prepareEarthRide(graniteWorld.get().graph,graniteWorld.start(course.edges[0],course.offset),course);
      }else{
        const graph=await earthUI.florida();
        await graph.loadTiles(route.tiles,{roadsOnly:true});
        const planned=earthPlanner.restore(graph,route);
        if(document.body.dataset.screen!=='setup')return '';
        if(other){
          let itinerary;
          try{itinerary=ridgeReverse.road(graph,planned.itinerary);}catch(error){return error.message;}
          const edge=itinerary.edges[0];
          prepareEarthRide(graph,{edge,at:itinerary.offset,point:edge.at(itinerary.offset),gap:0},itinerary);
        }else prepareEarthRide(graph,planned.start,planned.itinerary);
      }
      window.dispatchEvent(new Event('ridge-uploaded-route-selected'));
      return '';
    }
  };
  // ---------- The story ride (story.js) ----------
  function storySetup(){
    return {name:(sprintLineup.name || '').trim().split(/\s+/)[0].replace(/^you$/i,''),
      sound:()=>settings.rideAudio,
      mark:(kind,title,detail,options)=>ridgeReplay.mark(kind,title,detail,options),
      ask:trainerInfo ? prompt=>window.ridgeCoach?.quick?.(prompt) : null};
  }
  // Loads the episode's road and sets off. Returns what to tell the rider if it can't.
  async function startStory(plan,episode){
    if(benchmarkPage || document.body.dataset.screen!=='setup')return 'Finish the ride you’re on first.';
    if(!ensureWorld())return 'The 3D view could not start on this device.';
    const route=featuredRoutes.find(item=>item.id===episode.route) ?? featuredRoutes[0];
    if(courier || heist || outbreak)selectMode('ride');
    bucketTraining.clear();
    if(groupMode && groupMode!=='solo')chooseCompany('solo');
    raceEntry=null;warmupRace=null;
    window.dispatchEvent(new CustomEvent('ridge-choose-map',{detail:'earth'}));
    const graph=await earthUI.florida();
    await graph.loadTiles(route.tiles,{roadsOnly:true});
    const planned=earthPlanner.restore(graph,route);
    if(document.body.dataset.screen!=='setup')return '';
    selectedWorkout=plan;
    prepareEarthRide(graph,planned.start,planned.itinerary);
    window.dispatchEvent(new Event('ridge-uploaded-route-selected'));
    openRide();
    return '';
  }
  ridgeStory.bind({start:startStory,name:()=>(sprintLineup.name || '').split(' ')[0]});
  raceUI.bind({ftp:()=>riderFtp,kg:()=>settings.mass,start:startRace,name:()=>(sprintLineup.name || '').split(' ')[0]});
  ridgeCareer.bind({ftp:()=>riderFtp,kg:()=>settings.mass,name:()=>sprintLineup.name || 'You',
    real:()=>Boolean(trainerInfo) && hasFreshPower()});
  el('mode-career').addEventListener('click',()=>ridgeCareer.open());
  el('warmup-ready').addEventListener('click',()=>void toRace('Ready'));
  ridgeTour.bind({name:()=>sprintLineup.name || 'You'});
  el('race-results').querySelector('.race-tour-summary button').addEventListener('click',()=>ridgeTour.open());
  if(new URLSearchParams(location.search).get('debug-frames')==='1')window.__ridgeStartRace=startRace;
  el('mode-race').addEventListener('click',()=>raceUI.open());
  window.ridgeCoach?.setRiderBridge({
    read:()=>({name:sprintLineup.name,weightKg:settings.mass,ftp:riderFtp}),
    setFtp(watts) {
      if (!saveRiderFtp(watts)) return false;
      if (selectedWorkout && !ride.time) reset();
      return true;
    }
  });
  if(riderProfile?.ftp || savedSettings?.heistFtp)window.ridgeCoach?.recordFtp(riderFtp);

  let lookBehindUntil=0;
  function focusable(root) {
    return [...root.querySelectorAll('button,select,input,a[href],summary')].filter(node=>!node.disabled && node.getClientRects().length);
  }
  function controllerMenu(direction) {
    const dialog=document.querySelector('dialog[open]');
    const group=el('groups-hud');
    const root=dialog || (document.body.dataset.screen==='setup' ? el('setup-screen') : speedGroup && group.open ? group : null);
    if (!root) return false;
    const active=document.activeElement;
    if (active?.tagName==='SELECT' && ['left','right'].includes(direction)) {
      const index=active.selectedIndex+(direction==='left' ? -1 : 1);
      if (index>=0 && index<active.options.length && !active.options[index].disabled) {
        active.selectedIndex=index;
        active.dispatchEvent(new Event('input',{bubbles:true}));
        active.dispatchEvent(new Event('change',{bubbles:true}));
      }
      return true;
    }
    const entries=focusable(root);
    if (!entries.length) return false;
    const position=entries.indexOf(active);
    const step=direction==='left' || direction==='up' ? -1 : 1;
    entries[position<0 ? 0 : (position+step+entries.length)%entries.length].focus();
    return true;
  }
  const controllerActions=new ArcadeActions({
    left:()=>chooseEarth('left') || controllerFork('hill') || controllerMenu('left'),
    right:()=>chooseEarth('right') || controllerFork('cave') || controllerMenu('right'),
    up:()=>chooseEarth('straight') || controllerMenu('up'),
    down:()=>chooseEarth('uturn') || controllerMenu('down'),
    powerUp:()=>outbreakActions.dispatch('powerUp'),
    camera:()=>{
      if (document.body.dataset.screen!=='ride') return false;
      setSetting('camera',settings.camera==='first' ? 'chase' : 'first');
      return true;
    },
    rear:()=>{
      if (!ride.active) return false;
      lookBehindUntil=performance.now()+2500;
      return true;
    },
    watt:()=>clickAvailable(structuredRide ? 'structured-erg' : 'watt-lock'),
    rotate:()=>{
      if(!ride.active || sprintAt(ridePoint().distance))return false;
      if(!speedGroup)return paceline.endRiderPull();
      if(!speedGroup.member || !speedGroup.pulling || speedGroup.activeSprint)return false;
      speedGroup.member.rotationAt=0;
      return true;
    },
    accept:()=>groupUI.action('join') || clickAvailable('sag-accept') || clickAvailable('stage-start'),
    decline:()=>groupUI.action('decline') || clickAvailable('sag-skip'),
    pause:()=>{
      if (pauseDialog.open) { pauseDialog.close('resume'); return true; }
      if (document.body.dataset.screen!=='ride' || document.querySelector('dialog[open]')) return false;
      ridePlay();
      return true;
    },
    confirm:()=>{
      if (pauseDialog.open) { pauseDialog.close('resume'); return true; }
      if(!document.querySelector('dialog[open]') && speedGroup && !el('groups-hud').contains(document.activeElement)){
        if(groupUI.action('join'))return true;
        el('groups-hud').open=!el('groups-hud').open;
        el('groups-summary').focus();
        return true;
      }
      const active=document.activeElement;
      if (!active?.matches('button,a[href],summary') || active.disabled || !active.getClientRects().length) return false;
      // Confirm a game selection without triggering a new Bluetooth chooser.
      if (active===el('trainer') || active.id.startsWith('device-') || active===el('connect-all')) return false;
      active.click();
      return true;
    }
  });
  function clickAvailable(id) {
    const button=el(id);
    if (button.disabled || !button.getClientRects().length) return false;
    button.click();
    return true;
  }
  function controllerShift(direction) {
    if (document.body.dataset.screen!=='ride' || ride.finished) return 'Open a ride to shift';
    if (document.querySelector('dialog[open]')) return 'Close the open dialog to shift';
    if (wattTarget!==null || appliedWattTarget!==null || structuredGearLock()) return 'ERG or Watt Lock is holding resistance';
    if (!shiftGear(direction)) return 'Gear limit reached';
    return 'Gear '+selectedGear;
  }
  function controllerFork(branch) {
    if (!ride.active || document.querySelector('dialog[open]')) return false;
    if (outbreak) return outbreakRoad(branch);
    if (!courier?.canChoose(ridePoint().station)) return false;
    selectRoad(branch);
    return true;
  }
  window.controllerDiagnostics?.setDirectionHandler(direction=>{
    if(benchmarkPage || !earth || document.body.dataset.screen!=='ride' || document.querySelector('dialog[open]'))return false;
    const turn={left:'left',right:'right',up:'straight',down:'uturn'}[direction];
    if(!turn)return false;
    if(speedGroup && el('groups-hud').open && !earth.notice(ride.speed) &&
      (['up','down'].includes(direction) || el('groups-hud').contains(document.activeElement)))return controllerMenu(direction);
    chooseEarth(turn);
    return true;
  });
  window.controllerDiagnostics?.setInputHandler(action=>{
    if (benchmarkPage) return false;
    if (action==='shiftDown' || action==='shiftUp') return controllerShift(action==='shiftDown' ? -1 : 1);
    const dialog=document.querySelector('dialog[open]');
    if (dialog && !['up','down','left','right','confirm','pause'].includes(action)) return false;
    return controllerActions.dispatch(action);
  });
  window.ridgeTrainerDiagnostics=()=>({
    mode:el('trainer-diagnostic-mode').textContent,
    owned:trainer.owned===true, gear:selectedGear, featureBits:trainerInfo?.targets ?? null,
    ...trainerDiagnostics
  });

  if (benchmarkPage) {
    document.body.dataset.benchmark='true';
    el('setup-screen').hidden=true;
    el('benchmark-screen').hidden=false;
    rideView.dataset.benchmark='true';
    benchmark=setupPerformanceBenchmark({
      async open(config) {
        if (!ensureWorld()) return 'WebGL is unavailable. Open Ridge Ride directly in Chrome and try again.';
        const preset=ridgeBenchmarkWorkloads[config.scenario];
        if (!preset || !config.durationMs) return 'Choose a workload and run length.';
        let benchEarth=null;
        if(preset.route==='granite-world' || preset.route==='granite-summit'){
          const {graph}=graniteWorld.get();
          const climbing=preset.route==='granite-summit';
          const edge=graph.granite.segments.get(climbing ? graniteSummit.ascentId : 'original-pass').forward;
          benchEarth=new earthGraph.Ride(graph,graniteWorld.start(edge,climbing ? 9200 : 280));
        }
        if(preset.route==='earth'){
          el('ride-screen').hidden=false;
          el('benchmark-overlay').hidden=false;
          el('benchmark-progress').textContent='Loading the DeBary road network…';
          if(!document.fullscreenElement)void rideView.requestFullscreen?.().catch(()=>{});
          try{
            const graph=await earthUI.region();
            await graph.elevation.prepare(0,0,true);
            benchEarth=new earthGraph.Ride(graph,graph.nearest([0,0],0));
          }catch(error){
            el('ride-screen').hidden=true;
            el('benchmark-overlay').hidden=true;
            if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
            return error.message;
          }
        }
        earth=benchEarth;
        earthRiders=null;
        groupMode=preset.saturday ? 'saturday' : null;
        benchmarkConfig=config;
        detailSetting=undefined;
        mapped=preset.route==='seminole';
        reverseMap=true;
        Object.assign(settings,defaults,{
          quality:config.quality,adaptive:config.adaptive,frameTarget:config.limit,
          ghost:false,rideAudio:false,bearChallenge:false,power:preset.outbreak ? 230 : 220,
          botCount:String(preset.bots),helperCount:String(preset.helpers),pacelineCount:String(preset.line)
        });
        outbreak=preset.outbreak ? newOutbreak() : null;
        el('benchmark-screen').hidden=true;
        el('benchmark-overlay').hidden=false;
        document.body.dataset.screen='ride';
        el('ride-screen').hidden=false;
        reset();
        beginRide(performance.now());
        if (preset.route!=='earth' && !document.fullscreenElement) void rideView.requestFullscreen?.().catch(()=>{});
        void syncScreenWakeLock();
        return '';
      },
      close() {
        pauseRide();
        el('benchmark-overlay').hidden=true;
        el('ride-screen').hidden=true;
        document.body.dataset.screen='setup';
        el('benchmark-screen').hidden=false;
        if (document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
        void syncScreenWakeLock();
      },
      environment() {
        const canvas=el('scene').querySelector('canvas');
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
          canvasWidth:canvas?.width ?? null,canvasHeight:canvas?.height ?? null,
          userAgent:navigator.userAgent,renderer:world?.performanceRenderer?.() ?? null};
      },
      resources() {
        const used=performance.memory?.usedJSHeapSize;
        return {jsHeapMiB:Number.isFinite(used) ? Number((used/1048576).toFixed(2)) : null,
          drawScale:Number(el('scene').dataset.renderRatio) || null,...world?.performanceResources?.()};
      }
    });
  }

  let last = performance.now(), lastHud = -Infinity;
  function frame(now) {
    if(ridgeReplay.playing){last=now;ridgeReplay.frame(now);requestAnimationFrame(frame);return;}
    const interval = now-last;
    let dt = Math.min(.25, Math.max(0, interval/1000));
    last = now;
    if (deliveryUntil && now >= deliveryUntil) {
      el('delivery-feedback').hidden = true;
      deliveryUntil = 0;
    }
    if (bellUntil && now >= bellUntil) {
      el('bell-notice').hidden = true;
      bellUntil = 0;
    }
    const braking = brakeKey || brakePointer;
    brakeButton.toggleAttribute('data-active', braking);
    const falling = ride.crashAge !== null;
    if (rideArmed && trainerInfo && pedalDetected && hasFreshPower(now) && !document.hidden) {
      beginRide(now);
      dt=0;
    }
    if (sag === 'stopped' && sagResumeRequested && hasFreshPower(now) && livePower >= 20 && !document.hidden) resumeSag();
    const watts = trainerInfo ? hasFreshPower(now) ? livePower : null : simulatedRidePower();
    const wattsPerKg = watts === null ? null : watts / settings.mass;
    const rpm = rideCadence(now);
    if(trainerInfo && !benchmarkPage && (ride.active || autoPaused)){
      const motion=pedaling.update(watts,rpm,now,settings.autoPauseDelay*1000);
      const signalLost=now-powerReceivedAt>=9000;
      if(ride.active && signalLost && !settings.autoPause){
        pauseRide(true);el('trainer-status').textContent='Power signal stopped. Pedal briefly, then resume.';
      }else if(ride.active && settings.autoPause && (motion.stop || signalLost)){
        pauseRide(false,true);
      }else if(autoPaused && motion.resume && !document.hidden && !document.querySelector('dialog[open]')){
        beginRide(now);dt=0;
      }
    }
    if (wattTarget!==null && !wattLockAvailable(now) && !autoPaused) clearWattLock();
    pollArcadeInputs();
    if (ride.finished && trainerInfo && Number.isFinite(nextLapAt)) {
      const pedaling = watts >= 20 && (rpm === null || rpm >= 20);
      if (!pedaling) finishSpeed = 0;
      else if (now >= nextLapAt) startNextLap(true);
    }
    if (ride.active && falling) {
      ride.crashAge += dt;
      if (heist?.outcome!=='caught') ride.time += dt;
      if (courier && !courier.result) {
        courier.advance(currentRoute().at(ride.distance).station,dt);
        if (courier.result) { ride.crashAge = null; bearEncounter.recover(); settleCourier(); }
      }
      if (ride.crashAge !== null && ride.crashAge >= crashDuration) {
        ride.crashAge = null;
        bearEncounter.recover();
        if (heist?.outcome==='caught') complete(now);
        else updateState();
      }
    } else if (ride.active && earth) {
      const duration=dt*(trainerInfo ? 1 : Number(settings.rate));
      const steps=Math.max(1,Math.ceil(duration/.025)),tick=duration/steps;
      const lineConfig=pacelineCount() ? {effort:settings.pacelineEffort,mode:settings.pacelineMode,...pullValues,random:Math.random} : null;
      const climbTelemetry=summitTimer ? {real:Boolean(trainerInfo || workout),power:trainerInfo || workout ? hasFreshPower(now) ? livePower : null : watts,
        heart:sensorReading('heart',now) ?? (now-heartRateReceivedAt<5000 ? heartRate : null),
        height:()=>earth.pose().elevation,moved:0} : null;
      for(let i=0;i<steps && !earth.arrived;i++){
        if(!tick)break;
        const warmup=currentWarmup();
        if(lineConfig)lineConfig.warmup=warmup;
        if(speedGroup)speedGroup.warmup=warmup;
        const groupPoint=speedGroup ? earth.pose() : null;
        const mass=settings.mass+8;
        // Your steering (once you've steered): group rides and pacelines keep placing you themselves.
        const steerPose=earth.pose();
        const steered=!speedGroup && !pacelineCount() ? ridgeSteering.lane(playerLane,tick,Math.max(0,(steerPose.width-1.65)*.5-.15)) : null;
        earthRiders.steerLane=steered;
        if(race)race.manualSteer=steered!==null;
        const groupPlan=speedGroup?.plan(groupPoint,ride.speed,playerLane,watts,mass,tick) ??
          (race && race.playerFinish===null ? race.plan(earth.pose(),ride.speed,playerLane) : null);
        const progression=earthRiders.step(tick,wattsPerKg ?? 0,braking,ride.speed,playerLane,lineConfig,
          groupPlan,watts,mass,warmup);
        ride.speed=progression.speed;
        playerLane=progression.lane;
        if(speedGroup){
          groupPlan.draft=earthRiders.draft;
          speedGroup.advance(tick,groupPoint,earth.pose(),ride.speed,watts,mass,playerLane,groupPlan);
          saturdayCoach?.update(tick,watts,groupPoint);
        }
        // A race or coach error must never stop the ride: report it once and carry on without the coach.
        try{race?.step(tick,null,ride.speed,playerLane);}catch(error){raceFault('race',error);}
        try{raceCoach?.update(tick,watts);}catch(error){raceFault('coach',error);raceCoach=null;}
        // Over the line: the race is done for you (the others keep coming in behind).
        if(race && race.playerFinish!==null && !ride.finished && !coolDown)startCoolDown(now);
        ride.travelled+=progression.distance;
        ride.distance=earth.distance;
        ride.time+=tick;ride.phase+=(rpm ?? 0)*Math.PI*2/60*tick;
        if(climbTelemetry){climbTelemetry.moved=progression.distance;summitTimer.observe(earth,tick,climbTelemetry);}
        if(earth.completedCourse){
          if(inGranite())graniteUI.award(earth.completedCourse,Boolean(historyCapture && trainerInfo && hasFreshPower(now)));
          if(!routeFinished(earth.completedCourse))showLapToast('Route complete',(earth.completedCourse.name ?? 'Your route')+' · Free ride continues',now);
          earth.completedCourse=null;
          workout?.markLap(now,trainerSample(now));
          dirty=true;
        }
        if(!benchmarkPage)bucketTraining.advance(tick,watts);
        accumulateRideMetrics(tick,watts,wattsPerKg,rpm,now);
        if(structuredRide && advanceStructured(tick,rpm,watts))break;
      }
      const height=earth.pose().elevation,version=earth.graph.elevation?.version;
      if(height===null || earthClimbAnchor===null ||
        earthElevationVersion!==version && earthPreviousHeight!==null && Math.abs(height-earthPreviousHeight)>1.4){
        earthClimbAnchor=height;
      }else if(Math.abs(height-earthClimbAnchor)>=.65){
        const gain=height-earthClimbAnchor;
        ride.ascent+=Math.max(0,gain);
        ride.descent+=Math.max(0,-gain);
        earthClimbAnchor=height;
      }
      earthPreviousHeight=height;
      earthElevationVersion=version;
      if(earth.arrived && structuredRide && !structuredRide.done){
        earth.explore();
        earthRiders.regroup(ride.speed);
      }else if(warmupRace && structuredRide?.done)void toRace('Warm-up done');
      else if(race && !coolDown && earth.arrived && !ride.finished)startCoolDown(now);
      else if(coolDown && !ride.finished && ride.time-coolDown.from>=COOL_DOWN)complete(now);
      else if(coolDown && earth.arrived)earth.explore();
      else if(earth.arrived || structuredRide?.done || ride.raceDone)complete(now);
    } else if (ride.active) {
      const count = helperCount();
      const lineCount=pacelineCount();
      const lineConfig=lineCount ? {effort:settings.pacelineEffort,mode:settings.pacelineMode,...pullValues,random:Math.random} : null;
      const rate = trainerInfo ? 1 : Number(settings.rate);
      const steps = Math.max(1, Math.ceil(dt * rate / .02));
      const tick = dt * rate / steps;
      const botEffort = pacerEffort(), individualEfforts = targetEfforts();
      const regroup=sprintRegroup();
      for (let i = 0; i < steps && ride.active; i++) {
        const route = currentRoute();
        const point = ridePoint(route);
        const warmup=currentWarmup();
        if(lineConfig)lineConfig.warmup=warmup;
        if(speedGroup)speedGroup.warmup=warmup;
        const sprint=sprintAt(point.distance);
        if (lineCount) {
          if (sprint && paceline.bots.length) paceline.clear();
          if (!sprint && !paceline.bots.length) paceline.place(lineCount,point.distance,ride.speed);
        }
        const finish=courseLength(route);
        const linePlan=lineCount && !sprint ? paceline.riderPlan(point,playerLane,finish,tick,ride.speed) : null;
        const groupMass=settings.mass+8;
        const openEffort=heist?.stage?.kind==='sprint' || outbreak?.phase==='pursuit';
        const groupPlan=speedGroup?.plan(point,ride.speed,playerLane,watts,groupMass,tick,openEffort);
        const toSag = !benchmarkPage && !structuredRide && mapped && sag !== 'passed' ? sagDistance() - point.distance : Infinity;
        if (toSag > 0 && toSag <= elCheapoApproach && sag === 'idle') setSag('offered');
        const pacerDistance = sprint || linePlan || courier?.groupWaiting ? null : sharedPacerDistance(point,route);
        const wake = pacerDistance === null ? {gap:Infinity,bot:null} : pack.wake(pacerDistance,playerLane);
        const closing = wake.bot ? Math.max(0, ride.speed - wake.bot.speed) : 0;
        const reach = Math.min(5.4, 2.35 + closing * .31);
        passing = pacerDistance !== null && pack.beside(pacerDistance,passing ? 5.3 : reach);
        const sprintWheel=sprint ? sprintRacers.wake(point,playerLane) : null;
        playerLane += ((groupPlan?.lane ?? sprintWheel?.lane ?? linePlan?.lane ?? rideLane()) - playerLane) * (1 - Math.exp(-tick * 4.2));
        helpers.follow(sprint ? 0 : count,point,finish,playerLane,ride.speed);
        const pacerDraft = wake.bot ? draftingBenefit(wake.gap, playerLane - wake.bot.lane) : 0;
        const draft = Math.max(groupPlan?.draft ?? 0,sprintWheel?.benefit ?? linePlan?.draft ?? Math.max(pacerDraft,helpers.benefit(point.distance,playerLane)));
        const previousSpeed = ride.speed;
        // The bundled GPX elevations jump a few percent between samples; ride the grade of the road
        // over ~200 m so the bike and the group respond to the same, realistic slope.
        const rideGrade = mapped ? smoothedGrade(route,point.distance) : point.grade;
        ride.speed = groupPlan ? groupRoll(previousSpeed,braking ? 0 : watts ?? 0,rideGrade,groupMass,tick,draft) :
          rollBike(previousSpeed, braking ? 0 : wattsPerKg ?? 0, rideGrade, tick, draft);
        if (braking) ride.speed = Math.max(0,ride.speed - 3 * tick);
        const bendSpeed=cornerSpeedLimit(route,point.distance);
        ride.speed=groupPlan?.lock!=null ? Math.min(groupPlan.lock,bendSpeed) :
          Math.min(ride.speed,groupPlan?.limit ?? linePlan?.speedLimit ?? Infinity,bendSpeed);
        if (courier?.package?.fragile) {
          courier.stressCargo(ride.speed,(ride.speed - previousSpeed) / Math.max(.001,tick),point,route.at(point.distance + 6),tick);
        }
        if (outbreak) outbreak.virtualSpeed=Math.min(bendSpeed,ride.speed*outbreak.speedMultiplier*(1+(outbreak.effects.draft ? draft*.65 : 0)));
        const step = (outbreak?.virtualSpeed ?? ride.speed) * tick;
        const racing = courier && !courier.result;
        const timeFraction = racing && tick > 0 ? Math.min(1,courier.clock / tick) : 1;
        const stopAtSag = sag === 'accepted' && step >= toSag;
        const fraction = stopAtSag ? toSag / step
          : heist ? Math.min(1,(heist.duration - heist.elapsed)/Math.max(tick,1e-9),
            Math.max(1e-8,heist.timeToCatch(watts,settings.bearChallenge))/Math.max(tick,1e-9))
          : step ? Math.min(timeFraction,(finish - ride.distance) / step) : timeFraction;
        const travelled = step * fraction;
        ride.distance = stopAtSag ? sagDistance() : heist ? ride.distance + travelled : Math.min(finish,ride.distance + travelled);
        ride.travelled += travelled;
        // Once round the Saturday loop counts, wherever on it you started.
        if(mapped && !ride.turned && !ride.preview && freeRide() && ride.travelled-loopFrom.travelled>=currentRoute().length-3)routeFinished({badge:reverseMap ? 'seminole' : 'seminole'+ridgeReverse.suffix});
        const nextPoint = ridePoint(route);
        if(speedGroup){
          groupPlan.draft=draft;
          speedGroup.advance(tick*fraction,point,nextPoint,ride.speed,watts,groupMass,playerLane,groupPlan);
          saturdayCoach?.update(tick*fraction,watts,nextPoint);
        }
        if (linePlan) paceline.advance(route,tick*fraction,nextPoint,ride.speed,braking ? 0 : wattsPerKg,lineConfig,linePlan.draft,playerLane);
        if (heist && nextPoint.distance < point.distance) {
          world?.snap();
          pack.reset(pacerCount(),nextPoint.distance,ride.speed);
          paceline.clear();
          if(speedGroup)prepareSpeedGroups(nextPoint.distance,speedGroup.stats);
        }
        if (!speedGroup && !mapped && !heist && !outbreak && !structuredRide && settings.bearChallenge && bearEncounter.advance(nextPoint,tick * fraction,courier?.difficulty,
          courier?.branch === 'hill' && nextPoint.station >= courierFork.start)) dirty = true;
        const climb = heist && nextPoint.distance < point.distance
          ? route.at(route.length).y - point.y + nextPoint.y - route.at(0).y : nextPoint.y - point.y;
        ride.ascent += Math.max(0,climb);
        ride.descent += Math.max(0,-climb);
        if (courier?.groupWaiting && ride.distance >= groupMeetingDistance - 7) {
          courier.groupWaiting = false;
          courier.notice = 'Group rolling · Draft behind the last rider';
          for (const bot of pack.bots) bot.speed = ride.speed;
          el('regroup').disabled = false;
        }
        if (regroup) {
          const packTick=tick*fraction;
          if (!sprint) pack.rideTogether(packTick,nextPoint,ride.speed);
          else if (nextPoint.distance>=sprint.finish) {
            const count=pacerCount();
            pack.reset(count,nextPoint.distance-PacerPack.spacing*(count-1)-15,ride.speed*.75);
          }
        } else if (!courier?.groupWaiting) {
          const position=warmup && sharedPacerDistance(nextPoint,route);
          const rollout=Number.isFinite(position) ? {...warmup,riderSpeed:ride.speed,riderDistance:position} : null;
          pack.advance(tick*fraction,botEffort,individualEfforts,null,rollout);
        }
        helpers.follow(sprintAt(nextPoint.distance) ? 0 : count,nextPoint,finish,playerLane,ride.speed,tick*fraction);
        if (!benchmarkPage && !structuredRide && mapped && reverseMap) {
          const prior=sprints.result;
          const endTime=ride.time+tick*fraction;
          sprints.advance(point.distance,nextPoint.distance,ride.time,tick*fraction,speedGroup ? 'simulator' : sprintSource(),wattsPerKg);
          if (!speedGroup && sprints.run && sprintRacers.started===null) {
            const run=sprints.run;
            const across=range((run.started-ride.time)/(endTime-ride.time),0,1);
            const startSpeed=previousSpeed+(ride.speed-previousSpeed)*across;
            sprintRacers.prepare(run.segment,sprintLineup);
            sprintRacers.start(run,route.at(run.segment.start).width,startSpeed,playerLane);
          }
          const botFinished=!speedGroup && sprintRacers.advance(route,endTime);
          if (sprints.result && sprints.result!==prior) {
            if(!speedGroup)sprints.result.standings=sprintRacers.finish(sprints.result.elapsed,sprints.result.averageEffort);
            syncSprintBest();
            dirty=true;
          } else if (botFinished && sprints.result?.segment===sprintRacers.segment) {
            sprints.result.standings=sprintRacers.standings();
            sprints.result.until=endTime+9;
            dirty=true;
          }
        }
        ride.time += tick * fraction;
        if(!benchmarkPage)bucketTraining.advance(tick*fraction,watts);
        ride.phase += (rpm ?? 0) * Math.PI * 2 / 60 * tick * fraction;
        accumulateRideMetrics(tick * fraction,watts,wattsPerKg,rpm,now);
        if (freeRide()) {
          if (!ride.preview && !ride.turned && lapTime() - ride.recorded.at(-1).t >= .25) {
            ride.recorded.push({t:lapTime(),d:ride.distance,phase:ride.phase});
          }
        }
        if (stopAtSag) {
          ride.speed = 0;
          ride.active = false;
          sagPedalReady = (watts !== null && watts <= 10) || rpm === 0;
          sagResumeRequested = false;
          setSag('stopped');
          pauseWorkout(now);
          updateState();
        } else if (toSag >= 0 && travelled >= toSag) {
          setSag('passed');
        }
        if (structuredRide) {
          if (advanceStructured(tick*fraction,rpm,watts)) { complete(now); break; }
          if (ride.distance>=finish) {
            ride.distance=0;
            pack.reset(pacerCount(),0);
            paceline.clear();
            if(speedGroup)prepareSpeedGroups(0,speedGroup.stats);
            world?.snap();
          }
        } else if (outbreak) {
          outbreak.trainingDistance+=ride.speed*tick*fraction;
          // Let the session clock continue while coasting or spinning at a route boundary.
          outbreak.advance(tick,nextPoint,watts,rpm);
          if (outbreak.outcome) { complete(now); break; }
          if (ride.distance>=finish) {
            outbreak.nextLap();
            setOutbreakRoute(0);
            world?.snap();
          }
        } else if (heist) {
          const stage = heist.stage;
          heist.advance(tick * fraction,watts,settings.bearChallenge);
          ride.time = heist.elapsed;
          if (heist.stage !== stage) {
            dirty = true;
            playTone('sine',heist.stage?.kind === 'sprint' ? 840 : 540,420,.06,.22);
          }
          if (heist.outcome==='caught') {
            pauseWorkout(now);
            crash();
            break;
          } else if (heist.outcome==='escaped') complete(now);
        } else if (racing) {
          courier.advanceRival(nextPoint.station,tick * fraction);
          const previousDelivery = courier.delivery;
          courier.advance(ride.distance >= finish ? finalStop : nextPoint.station,tick * fraction);
          if (courier.delivery !== previousDelivery) announceDelivery(courier.delivery,now);
          if (courier.result) settleCourier();
        } else if (ride.distance >= finish) {
          // Like Zwift: crossing the line on a free ride starts the next lap without stopping.
          if (freeRide() && !ride.preview && !benchmark?.active && !benchmarkPage) { rollLap(now); break; }
          complete(now);
        }
        if (ride.active && bearEncounter.state === 'caught') {
          crash();
          break;
        }
      }
    }
    if (ride.active && courier?.package?.growls && ride.speed > 8.5 && now >= nextGrowl) {
      playTone('sawtooth',81,45,.042,.40);
      nextGrowl = now + 4000;
    }
    if (ride.active && workout?.activeSince != null) {
      const sample = trainerSample(now);
      workout.record(now,sample);
      if (workout.recordCount >= 2 && now-lastFitBackup >= 30000) {
        lastFitBackup = now;
        saveWorkout(workout.snapshot(now,sample),true);
        saveHistory(now,true);
        syncExport();
      }
    }
    if (ride.active && historyCapture && ride.time>=historyCapture.nextSample) captureHistory(now);
    if (outbreak?.events.length) {
      if (benchmarkPage) outbreak.drain();
      else outbreakEvents(now);
      dirty=true;
    }
    if (outbreak) el('outbreak-end').hidden=!ride.time || ride.finished;
    const route = currentRoute();
    const point = ridePoint(route);
    const terrainGrade=point.grade;
    const displayedGrade=gradeFilter.update(terrainGrade,now);
    playBridgeJoints(point,route);
    let sprintBikes=[];
    if (!benchmarkPage && !structuredRide && mapped && reverseMap) {
      const staging=seminoleSprints.find(segment=>point.distance>=segment.start-sprintNoticeDistance && point.distance<=segment.start);
      if (staging) sprintRacers.prepare(staging,sprintLineup);
      sprintBikes=sprintRacers.riders(point,ride.time,ride.phase,playerLane);
    }
    let benchmarkDraw=false;
    const renderInterval=document.body.dataset.screen==='ride' && (ride.active || dirty || falling)
      ? framePacer.next(now,(compatibilityGraphics || settings.frameTarget==='30') && ride.active) : null;
    if (renderInterval!==null) {
      stormStep(now);
      saturdaySky(now);
      tuneDetail(now,renderInterval);
      const chaser = outbreak ? (ride.active ? outbreak.chaser(point) : null)
        : mapped || earth ? null : heist ? (ride.active ? heist.chaser(point) : null) : bearEncounter;
      if (ride.active && !outbreak) soundTeddyEntrance(chaser);
      const lookBehind=ride.active && now<lookBehindUntil && point.distance>3;
      el('bear-mirror').toggleAttribute('data-manual',lookBehind);
      el('bear-mirror').hidden = !lookBehind && ((!settings.bearChallenge && !outbreak) || !chaser?.active);
      const unit = units();
      const crashed = ride.crashAge !== null;
      const sprint=sprintAt(point.distance);
      const lineCount=pacelineCount();
      if (!earth && lineCount && !sprint && !paceline.bots.length && !ride.finished) paceline.place(lineCount,point.distance,ride.speed);
      if(!earth)helpers.follow(sprint ? 0 : helperCount(),point,courseLength(route),playerLane,ride.speed);
      const groupBots=speedGroup?.riders(point) ?? race?.riders(point) ?? [];
      let drawnBots=earthRiders ? [...pack.bots,...earthRiders.traffic,...paceline.bots,...groupBots] :
        speedGroup ? groupBots : sprint ? [] : lineCount ? paceline.bots : pack.bots;
      // Live ride (Ride with friends): send where you are, draw where your friends are.
      if(typeof ridgeLive!=='undefined' && ridgeLive.room){
        const liveMap=earth ? 'earth:'+earth.graph.id : mapped ? 'seminole'+(reverseMap ? '-r' : '') : 'classic';
        if(document.body.dataset.screen==='ride'){
          const pose=earth ? {x:point.x,y:point.y,z:point.z,yaw:point.yaw,width:point.width,grade:point.grade} : null;
          const where=el('setup-route-region').dataset.routeName || document.querySelector('.route-title h1')?.textContent || 'a ride';
          ridgeLive.publish({map:liveMap,distance:point.distance,lane:playerLane,speed:ride.speed,phase:ride.phase,
            wkg:Number.isFinite(watts) ? watts/settings.mass : 0,pose},
            (ride.active ? 'Riding ' : 'Paused on ')+where+' · '+formatDistance(ride.travelled));
        }
        const friends=ridgeLive.riders(liveMap);
        drawnBots=[...drawnBots,...friends];
        const gaps=friends.map(friend=>{
          let gap;
          if(earth && friend.path){const p=friend.path.pose(),dx=p.x-point.x,dz=p.z-point.z;gap=Math.hypot(dx,dz)*Math.sign(-dx*Math.sin(point.yaw)-dz*Math.cos(point.yaw) || 1);}
          else gap=friend.distance-point.distance;
          return {friend,gap};
        }).sort((a,b)=>Math.abs(a.gap)-Math.abs(b.gap)).slice(0,2);
        ridgeLive.chip('👥 '+(gaps.length ? gaps.map(({friend,gap})=>friend.name+' '+(Math.abs(gap)<6 ? 'with you' : formatDistance(Math.abs(gap))+(gap>0 ? ' ahead' : ' behind'))).join(' · ') :
          ridgeLive.peers.size ? ridgeLive.peers.size+' in the ride, not on this map' : 'Live · waiting for friends'));
      }
      if(ride.active && !benchmarkPage && !outbreak && !heist && !courier){
        if(race)raceFilm();
        ridgeReplay.record({t:ride.time,point,lane:playerLane,phase:ride.phase,speed:ride.speed,watts,bots:drawnBots,route,saturday:window.ridgeSaturday?.director,tale:storyRide?.scene && storyRide.era!=='now' ? storyRide.cast : null});
        if(storyRide)ridgeStory.frame();
      }
      world?.draw(point, ride.phase, settings, Math.min(.25,renderInterval/1000), crashed ? null : ghostAt(lapTime()), (outbreak?.virtualSpeed ?? ride.speed) * unit.speedFactor, unit.speed,
        drawnBots, playerLane, ride.time, route, courier, pack.route, outbreak || settings.bearChallenge || crashed ? chaser : null,
        crashed ? (reducedMotion.matches ? .44 : ride.crashAge / crashDuration) : null, helpers.bots,
        mapped && (previewStation || sag === 'stopped'),sprintBikes,outbreak,lookBehind);
      if(!ride.active && !ride.time && el('stage-start').disabled!==sceneryPreparing())updateState();
      if (benchmark?.active) {
        benchmarkDraw=Boolean(world);
        benchmarkLoad.ai=earth ? (world?.performanceResources?.().earthRiders ?? earthRiders.nearby(point).length) :
          drawnBots.filter(bot=>bot.visible!==false).length+helpers.bots.length+sprintBikes.length;
        benchmarkLoad.zombies=chaser?.count ?? 0;
      }
    }
    if (dirty || now - lastHud > 120 && (ride.active || trainerInfo)) {
      paint({...point,grade:displayedGrade}, watts, wattsPerKg, rpm, now);
      syncWattLock(now);
      if (trainerInfo && el('controller-dialog').open) paintTrainerDiagnostic();
      lastHud = now;
    }
    if (trainerInfo) void checkTrainerGrade(now,displayedGrade,terrainGrade);
    if (benchmark?.active) benchmark.tick(now,benchmarkDraw,benchmarkLoad.ai,benchmarkLoad.zombies);
    dirty = false;
    requestAnimationFrame(frame);
  }
  const benchmarkLoad={ai:0,zombies:0};
  updateMode();
  requestAnimationFrame(frame);
})();







