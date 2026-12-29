'use strict';

function setupRideNavigation(root,saved,persist,refresh) {
  const minimized=new Set(Array.isArray(saved) ? saved : []);
  const restoreGroup=root.querySelector('#nav-restore');
  const phoneMap=root.querySelector('#phone-map');
  const panels=[...root.querySelectorAll('[data-minimize]')].map(button=>{
    const key=button.dataset.minimize;
    return {key,button,panel:root.querySelector('#nav-'+key),dot:root.querySelector('[data-restore="'+key+'"]')};
  });
  function paint() {
    for (const {key,panel,dot} of panels) {
      panel.hidden=minimized.has(key);
      dot.hidden=!panel.hidden;
    }
    restoreGroup.hidden=panels.every(({dot})=>dot.hidden);
  }
  for (const {key,button,dot} of panels) {
    button.addEventListener('click',()=>{
      minimized.add(key);
      paint();
      dot.focus();
      persist([...minimized]);
      refresh();
    });
    dot.addEventListener('click',()=>{
      minimized.delete(key);
      paint();
      button.focus();
      persist([...minimized]);
      refresh();
    });
  }
  phoneMap.addEventListener('click',()=>{
    const open=root.toggleAttribute('data-phone-open');
    phoneMap.setAttribute('aria-expanded',String(open));
    phoneMap.textContent=open ? 'Smaller map' : 'Expand map';
    if (open && minimized.delete('map')) {
      paint();
      persist([...minimized]);
    }
    refresh();
  });
  root.querySelector('#ride-map').addEventListener('click',()=>{
    if (phoneMap.getClientRects().length && !root.hasAttribute('data-phone-open')) phoneMap.click();
  });
  paint();
}

const powerZones = [
  {max:.55,name:'Recovery',color:'#9aa5ad'},{max:.75,name:'Endurance',color:'#3f9bff'},
  {max:.90,name:'Tempo',color:'#45c46a'},{max:1.05,name:'Threshold',color:'#f2cf3a'},
  {max:1.20,name:'VO2 max',color:'#ff8a2b'},{max:1.50,name:'Anaerobic',color:'#ff4a4a'},
  {max:Infinity,name:'Neuromuscular',color:'#b470ff'}
];
const heartZones = [
  {max:.6,name:'Z1'},{max:.7,name:'Z2'},{max:.8,name:'Z3'},{max:.9,name:'Z4'},{max:Infinity,name:'Z5'}
];
function powerZone(watts,ftp) {
  if (!Number.isFinite(watts) || !(ftp>0)) return null;
  const share=watts/ftp, index=powerZones.findIndex(zone=>share<=zone.max);
  return {...powerZones[index],number:index+1,share};
}
function heartZone(bpm,max) {
  if (!Number.isFinite(bpm) || !(max>0)) return null;
  return heartZones.find(zone=>bpm/max<=zone.max).name;
}

function createRideDashboard(view, saved, persist, refresh) {
  const defaults = ['speed','distance','time','toGo','heart','cadence','ascent','ascentToGo','timeToGo','vam','heartPercent','gear'];
  const metrics = {
    power:{ label:'Power', unit:'W' },
    ratio:{ label:'Power / kg', short:'W/kg', unit:'W/kg', digits:2 },
    averageRatio:{ label:'Average W/kg', short:'Avg W/kg', unit:'W/kg', digits:2 },
    ftpPercent:{ label:'% of FTP', short:'% FTP', unit:'%' },
    heart:{ label:'Heart rate', unit:'bpm' },
    heartPercent:{ label:'Heart rate % max', short:'HR % max', unit:'%' },
    heartZone:{ label:'Heart-rate zone', short:'HR zone' },
    cadence:{ label:'Cadence', unit:'rpm' },
    averageCadence:{ label:'Average cadence', short:'Avg cadence', unit:'rpm' },
    averageHeart:{ label:'Average heart rate', short:'Avg HR', unit:'bpm' },
    maxHeart:{ label:'Peak heart rate', short:'Peak HR', unit:'bpm' },
    speed:{ label:'Speed', unit:'speed', digits:1 },
    averageSpeed:{ label:'Average speed', short:'Avg speed', unit:'speed', digits:1 },
    maxSpeed:{ label:'Top speed', unit:'speed', digits:1 },
    grade:{ label:'Grade', unit:'%', digits:1, signed:true },
    elevation:{ label:'Elevation', unit:'height' },
    ascent:{ label:'Climbed', unit:'height' },
    descent:{ label:'Descended', unit:'height' },
    ascentToGo:{ label:'Ascent to go', unit:'height' },
    vam:{ label:'VAM (climb rate)', short:'VAM', unit:'vam' },
    distance:{ label:'Distance', unit:'distance', digits:2 },
    toGo:{ label:'Distance to go', short:'To go', unit:'distance', digits:2 },
    time:{ label:'Ride time', short:'Time' },
    timeToGo:{ label:'Time to go (estimate)', short:'Time to go' },
    laps:{ label:'Laps completed', short:'Laps' },
    gear:{ label:'Virtual gear', short:'Gear' },
    averagePower:{ label:'Average power', short:'Avg power', unit:'W' },
    maxPower:{ label:'Peak power', unit:'W' },
    work:{ label:'Mechanical work', short:'Work', unit:'kJ' }
  };
  const get = id => view.querySelector('#'+id);
  const editor = get('dashboard-editor'), layout = get('dashboard-layout'), fields = get('gauge-fields');
  const opener = get('open-dashboard'), rack = get('ride-readings');
  const stored = Array.isArray(saved?.panel) ? saved.panel : [];
  const selection = defaults.map((key,i) => Object.hasOwn(metrics,stored[i]) ? stored[i] : key);
  // Clean (Biketerra-style) is the default; a rider who picked another layout keeps it.
  layout.value = saved?.layout === 'compact' ? 'compact' : saved?.layout === 'readings' && saved?.v === 2 ? 'readings' : 'clean';

  // Clean layout (Zwift-style): a power tile top left, a speed / distance / climb / time strip top
  // centre with the paceline effort bar under it, map and group list on the right.
  const clean = document.createElement('section');
  clean.id = 'clean-stats';
  clean.className = 'clean-stats zw-tile';
  clean.setAttribute('aria-label','Ride readings');
  clean.innerHTML = '<div class="zw-power"><strong>—</strong><small>W</small></div>'
    + '<div class="zw-zones"><i></i><i></i><i></i><i></i><i></i><i></i><b class="zw-zone-mark"></b></div>'
    + '<div class="zw-grid">'
    + '<div><strong class="zw-ratio">—</strong><small>W/KG</small></div>'
    + '<div><strong class="zw-heart">—</strong><small class="zw-heart-label">BPM</small></div>'
    + '<div><strong class="zw-cadence">—</strong><small>RPM</small></div>'
    + '<div><strong class="zw-avg">—</strong><small>AVG W</small></div>'
    + '</div><div class="zw-gear"></div>';
  const stack = view.querySelector('.ride-readings-stack');
  if (stack) stack.prepend(clean); else view.append(clean);
  const strip = document.createElement('section');
  strip.id = 'zw-strip';
  strip.className = 'zw-strip';
  strip.setAttribute('aria-label','Speed, distance, climb and time');
  strip.innerHTML = '<div class="zw-strip-row">'
    + '<span class="zw-speed"><strong>—</strong><small></small></span>'
    + '<span><strong class="zw-dist">—</strong><small class="zw-dist-unit"></small></span>'
    + '<span><strong class="zw-climb">—</strong><small class="zw-climb-unit"></small></span>'
    + '<span><strong class="zw-time">—</strong></span></div>'
    + '<div class="zw-progress"><b></b></div>'
    + '<div class="zw-strip-foot"><span class="zw-route"></span><span class="zw-togo"></span></div>';
  const centre = document.createElement('div');
  centre.className = 'zw-centre';
  centre.append(strip);
  view.append(centre);
  // The paceline effort bar (watts to hold) sits right under the strip.
  const effort = view.querySelector('#effort-bar');
  if (effort) centre.append(effort);
  const q = sel => view.querySelector(sel);

  // Hero: live power with W/kg, % FTP and training zone.
  const hero = document.createElement('div');
  hero.className = 'ride-hero';
  hero.innerHTML = '<dt>Power</dt><dd><span class="hero-value"><strong>–</strong><small>W</small></span>'
    + '<span class="hero-ratio"><strong>–</strong><small>W/kg</small></span>'
    + '<span class="hero-zone"><i></i><span></span></span></dd>';
  rack.append(hero);
  const heroWatts = hero.querySelector('.hero-value strong'), heroRatio = hero.querySelector('.hero-ratio strong');
  const heroZone = hero.querySelector('.hero-zone span');
  const grid = document.createElement('div');
  grid.className = 'ride-grid';
  rack.append(grid);

  const slots = selection.map((key,i) => {
    const input = document.createElement('select');
    input.id = 'gauge-slot-'+(i+1);
    const label = document.createElement('label');
    label.htmlFor = input.id;
    label.textContent = 'Reading '+(i+1);
    for (const [id,data] of Object.entries(metrics)) input.add(new Option(data.label,id));
    input.value = key;
    const field = document.createElement('div');
    field.append(label,input);
    fields.append(field);
    const cell = document.createElement('div');
    const name = document.createElement('dt'), value = document.createElement('dd');
    const number = document.createElement('strong'), unit = document.createElement('small');
    value.append(number,unit);
    cell.append(name,value);
    grid.append(cell);
    return {input,name,number,unit};
  });

  // In the clean layout everything that pops up top centre stacks under the speed strip, so no two
  // boxes can ever cover each other. Other layouts keep these panels in their own places.
  const docked = ['#sprint-hud','.courier-hud','.heist-hud','#groups-pull-alert','#lap-toast','#saturday-chase','#sag-panel','#saturday-wind'].map(sel=>view.querySelector(sel)).filter(Boolean)
    .map(panel=>{ const home = document.createComment('panel'); panel.before(home); return {panel,home}; });

  function apply() {
    for (const {panel,home} of docked) layout.value === 'clean' ? centre.append(panel) : home.after(panel);
    // Clean builds on the Ride panel layout (same map, elevation strip and controls), restyled.
    view.dataset.dashboard = layout.value === 'clean' ? 'readings' : layout.value;
    view.dataset.look = layout.value === 'clean' ? 'clean' : 'classic';
    fields.hidden = layout.value !== 'readings';
    for (const {input,name} of slots) name.textContent = metrics[input.value].short ?? metrics[input.value].label;
  }
  function changed() {
    apply();
    const ok = persist({v:2,layout:layout.value,panel:slots.map(({input})=>input.value)});
    opener.title = ok ? 'Customize the ride dashboard' : 'Browser storage is unavailable';
    refresh();
  }
  fields.addEventListener('change',changed);
  layout.addEventListener('change',changed);
  opener.addEventListener('click',()=>editor.showModal());
  get('dashboard-defaults').addEventListener('click',()=>{
    layout.value = 'clean';
    slots.forEach(({input},i)=>{input.value=defaults[i];});
    changed();
  });
  apply();

  const play = get('dashboard-play');
  function syncPlay(disabled, text, label) {
    play.disabled = disabled;
    play.textContent = text;
    play.setAttribute('aria-label',label);
  }
  const set = (node,text) => { if (node.textContent !== text) node.textContent = text; };

  function paintClean(values, units) {
    const fix = (value, digits=0) => Number.isFinite(value) ? value.toFixed(digits) : '—';
    const distance = 1/units.majorMetres;
    set(clean.querySelector('.zw-power strong'), fix(values.power));
    set(clean.querySelector('.zw-ratio'), fix(values.ratio,1));
    set(clean.querySelector('.zw-heart'), fix(values.heart));
    set(clean.querySelector('.zw-heart-label'), Number.isFinite(values.heart) ? ['BPM',heartZone(values.heart,values.maxHeartSetting)].filter(Boolean).join(' · ') : 'NO HR STRAP');
    set(clean.querySelector('.zw-cadence'), fix(values.cadence));
    set(clean.querySelector('.zw-avg'), fix(values.averagePower));
    set(clean.querySelector('.zw-gear'), Number.isFinite(values.gear) ? 'GEAR '+values.gear+' / 24' : '');
    const zone = powerZone(values.power,values.ftp);
    const mark = clean.querySelector('.zw-zone-mark');
    const left = zone ? Math.min(99,Math.max(1,zone.share/1.5*100))+'%' : '0%';
    if (mark.style.left !== left) mark.style.left = left;
    mark.hidden = !zone;
    set(q('.zw-speed strong'), fix(values.speed*units.speedFactor,1));
    set(q('.zw-speed small'), ' '+units.speed.toUpperCase());
    set(q('.zw-dist'), fix(values.distance*distance,1));
    set(q('.zw-dist-unit'), ' '+units.distance.toUpperCase());
    set(q('.zw-climb'), fix(values.ascent*units.heightFactor));
    set(q('.zw-climb-unit'), ' '+units.height.toUpperCase());
    set(q('.zw-time'), values.time ?? '—');
    const total = values.distance + (values.toGo ?? NaN);
    const share = Number.isFinite(total) && total>0 ? Math.min(100,values.distance/total*100) : null;
    const bar = q('.zw-progress');
    bar.hidden = share===null;
    if (share!==null && bar.firstChild.style.width !== share.toFixed(1)+'%') bar.firstChild.style.width = share.toFixed(1)+'%';
    set(q('.zw-route'), values.routeName ?? (Number.isFinite(values.averageSpeed) ? fix(values.averageSpeed*units.speedFactor,1)+' '+units.speed+' avg' : ''));
    set(q('.zw-togo'), Number.isFinite(values.toGo) ? fix(values.toGo*distance,1)+' '+units.distance+' to finish' : '');
  }

  function paint(values, units) {
    if (layout.value === 'clean') { paintClean(values, units); return; }
    if (layout.value === 'compact') return;
    const zone = powerZone(values.power,values.ftp);
    set(heroWatts, Number.isFinite(values.power) ? String(Math.round(values.power)) : '–');
    set(heroRatio, Number.isFinite(values.ratio) ? values.ratio.toFixed(1) : '–');
    set(heroZone, zone ? Math.round(zone.share*100)+'% FTP · Z'+zone.number+' '+zone.name : 'Set FTP in your profile');
    const color = zone?.color ?? '#9aa5ad';
    if (rack.style.getPropertyValue('--zone') !== color) rack.style.setProperty('--zone',color);
    const derived = {
      ...values,
      ftpPercent: zone ? zone.share*100 : null,
      heartPercent: values.heart && values.maxHeartSetting ? values.heart/values.maxHeartSetting*100 : null,
      heartZone: heartZone(values.heart,values.maxHeartSetting) ?? '—'
    };
    const multipliers = {speed:units.speedFactor,height:units.heightFactor,vam:units.heightFactor,distance:1/units.majorMetres};
    const unitLabels = {...units, vam:(units.height ?? 'm')+'/h'};
    for (const {input,name,number,unit} of slots) {
      const key=values.metricFallbacks?.[input.value] ?? input.value;
      const metric = metrics[key], raw = derived[key];
      set(name,metric.short ?? metric.label);
      let reading;
      const pendingEta=key==='timeToGo' && raw==='Estimating…';
      if(pendingEta)reading='—';
      else if (typeof raw === 'string') reading = raw;
      else if (!Number.isFinite(raw)) reading = '—';
      else {
        const converted = raw*(multipliers[metric.unit] ?? 1);
        reading = (metric.signed && converted>0 ? '+' : '')+converted.toFixed(metric.digits ?? 0);
      }
      set(number,reading);
      const title=pendingEta ? raw : '';
      if(number.title!==title)number.title=title;
      set(unit,metric.unit && Number.isFinite(raw) ? (unitLabels[metric.unit] ?? metric.unit) : '');
    }
  }
  return {paint,syncPlay,play};
}
