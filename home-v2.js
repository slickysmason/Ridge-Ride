'use strict';

/* Home screen: sidebar menu, route cards, ride-mode tiles, greeting and weekly totals.
   Everything here drives the existing controls (same element ids), so ride.js is unchanged. */
(() => {
  const $ = id => document.getElementById(id);
  const routeSelect = $('route-map');
  const routeInfo = {
    granite: { image: 'home-img/granite.webp', region: 'Alpine · Fictional', blurb: 'Rolling mountain road with caves and a village.' },
    seminole: { image: 'home-img/seminole.webp', region: 'Central Florida · Real roads', blurb: 'The Seminole Cyclists Saturday loop by Lake Monroe.' }
  };
  const modeInfo = {
    'mode-ride': ['ride', 'Any route at your own pace. Add pacers if you like.'],
    'mode-traditional': ['ride', 'A paceline ridden to power: set the pull W/kg, the draft follows.'],
    'mode-group': ['ride', 'A club ride at a set speed. Sit in or take pulls.'],
    'mode-granite': ['globe', 'Explore Granite Village, Crystal Lake and Timber Valley.'],
    'mode-earth': ['globe', 'Real roads across Central Florida.'],
    'mode-buckets': ['bucket', 'Fill buckets by riding in target zones.'],
    'workout-open': ['workout', 'Structured workouts in ERG mode.'],
    'mode-courier': ['package', 'Deliver packages against the clock.'],
    'mode-heist': ['bear', 'Sprint away with the teddy loot.'],
    'mode-outbreak': ['zombie', 'Outrun the horde for as long as you can.']
  };


  /* ---- Ride mode tiles ---- */
  for (const [id, [icon, text]] of Object.entries(modeInfo)) {
    const button = $(id);
    if (!button) continue;
    button.dataset.icon = icon;
    const label = button.textContent.trim();
    button.textContent = '';
    const title = document.createElement('span');
    title.className = 'mode-title';
    title.textContent = label;
    const desc = document.createElement('span');
    desc.className = 'mode-desc';
    desc.textContent = text;
    button.append(title, desc);
  }

  /* ---- Home flow: 1 map → 2 ride type → 3 options ----
     The original mode buttons, route cards and company menu stay in the page (hidden) and are still
     what we press, so ride.js keeps working exactly as before. */
  const mapKey = 'ridge-home-map-v1';
  // Central Florida is home: your real roads. Seminole Saturday is one of its featured rides.
  const maps = [
    ['earth', 'Central Florida', 'home-img/clermont-hills.webp', 'Your real roads. Tap for featured local rides, Seminole Saturday, your saved routes, or plan your own.'],
    ['granite', 'Granite Pass World', 'home-img/granite.webp', 'Tap for mountain climbs, lakes, Granite City and North Pole Village courses.'],
    ['gpx', 'My GPX routes', 'home-img/cocoa-beach.webp', 'Routes you’ve uploaded from Strava, Garmin and others. Add a new one here.']
  ];
  const company = value => () => {
    if (['mode-courier', 'mode-heist', 'mode-outbreak', 'workout-open', 'mode-buckets', 'mode-race'].some(pressed)) $('mode-ride').click();
    const select = $('pace-mode');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const press = id => () => $(id).click();
  const pressed = id => $(id)?.getAttribute('aria-pressed') === 'true';
  const gameActive = () => ['mode-courier', 'mode-heist', 'mode-outbreak'].some(pressed);
  const trainingActive = () => pressed('workout-open') || pressed('mode-buckets') || pressed('mode-race');
  const types = [
    ['club', 'ride', 'The Saturday Ride', 'The regulars, their habits, and today’s real weather. Calls, cars, surges and sprints.', () => {
      // Nothing picked yet: it belongs on the Seminole Saturday loop.
      if (!inEarth() && !inGraniteWorld() && !inUploaded()) chooseMap('seminole');
      company('club')();
    }, () => !gameActive() && !trainingActive() && $('pace-mode').value === 'club'],
    ['story', 'story', 'Story Ride', 'New! Six episodes through old Florida. Your legs make the choices.', () => window.ridgeStory?.open(), () => false],
    ['solo', 'ride', 'Solo ride', 'Just you and the road.', company('solo'), () => !gameActive() && !trainingActive() && $('pace-mode').value === 'solo'],
    ['pacers', 'ride', 'Ride with pacers', 'Bots at a target power to chase or draft behind.', company('pacers'), () => !gameActive() && !trainingActive() && ['pacers', ''].includes($('pace-mode').value)],
    ['traditional', 'ride', 'Traditional Paceline', 'Ridden to power: set the pull W/kg, the draft follows. Speed comes from the effort.', company('traditional'), () => !gameActive() && !trainingActive() && $('pace-mode').value === 'traditional'],
    ['group', 'ride', 'Group Ride', 'A club ride at a set speed. Sit in or take pulls.', company('group'), () => !gameActive() && !trainingActive() && $('pace-mode').value === 'group'],
    ['career', 'trophy', 'Career', 'Start as a Cat 5 amateur and race your way to the pros.', () => $('mode-career').click(), () => false],
    ['race', 'race', 'Race', 'Crits and road races against an AI peloton. Draft, attack, sprint.', press('mode-race'), () => pressed('mode-race')],
    ['workout', 'workout', 'ERG workout', 'Structured intervals. The trainer sets the power.', press('workout-open'), () => pressed('workout-open')],
    ['buckets', 'bucket', 'Power Buckets', 'Fill buckets by riding in target zones.', press('mode-buckets'), () => pressed('mode-buckets')],
    ['courier', 'package', 'Courier run', 'Deliver packages against the clock.', press('mode-courier'), () => pressed('mode-courier'), 'granite'],
    ['heist', 'bear', 'Teddy Heist', 'Sprint away with the teddy loot.', press('mode-heist'), () => pressed('mode-heist'), 'granite'],
    ['outbreak', 'zombie', 'Zombie Outbreak', 'Outrun the horde for as long as you can.', press('mode-outbreak'), () => pressed('mode-outbreak'), 'granite']
  ];
  let homeMap = localStorage.getItem(mapKey) || 'earth';
  const region = () => $('setup-route-region').textContent;
  const inGraniteWorld = () => region() === 'Granite Pass World';
  const inEarth = () => /Earth/.test(region());
  const inUploaded = () => document.querySelector('.view').dataset.uploaded === 'true';
  // What the ride is actually set up on right now, if that settles the map.
  function liveMap() {
    if (inGraniteWorld()) return 'granite';
    if (inEarth()) return 'earth';
    if (routeSelect.value === 'seminole') return 'seminole';
    return null;
  }
  function chooseMap(key) {
    homeMap = key;
    try { localStorage.setItem(mapKey, key); } catch {}
    if (key === 'seminole') {
      routeSelect.value = 'seminole';
      routeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (key === 'granite') {
      if (!inGraniteWorld() && (routeSelect.value === 'seminole' || inEarth())) {
        routeSelect.value = 'granite';
        routeSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } else {
      if (gameActive()) $('mode-ride').click();
      if (!inEarth() && routeSelect.value === 'seminole') {
        routeSelect.value = 'granite';
        routeSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    syncFlow(true);
  }
  window.addEventListener('ridge-choose-map', event => chooseMap(event.detail));
  const mapCards = $('map-cards'), mapButton = new Map();
  for (const [key, name, image, blurb] of maps) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'map-card';
    card.setAttribute('role', 'radio');
    card.innerHTML = '<img alt="" loading="lazy"><span class="map-card-body"><strong></strong><span></span></span>';
    card.querySelector('img').src = image;
    card.querySelector('strong').textContent = name;
    card.querySelector('.map-card-body > span').textContent = blurb;
    // Tapping a map opens its routes; the ride is set up from the route you pick in there.
    card.addEventListener('click', () => {
      if (key !== 'gpx') chooseMap(key);
      earthRoutes.browse(key === 'gpx' ? 'uploaded' : key === 'granite' ? 'granite-world' : 'earth');
    });
    mapCards.append(card);
    mapButton.set(key, card);
  }
  /* ---- Featured local rides (under the Central Florida card) ---- */
  const featuredBox = document.createElement('div');
  featuredBox.className = 'featured-local';
  featuredBox.innerHTML = '<p class="featured-local-title">Featured local rides</p><div class="featured-local-list"></div>';
  mapCards.after(featuredBox);
  const featuredList = featuredBox.querySelector('.featured-local-list');
  const miles = metres => {
    let imperial = false;
    try { imperial = JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units === 'imperial'; } catch {}
    return (metres / (imperial ? 1609.344 : 1000)).toFixed(1) + (imperial ? ' mi' : ' km');
  };
  const featuredItems = () => [
    { id: 'seminole', name: 'Seminole Saturday', place: 'Lake Monroe · group ride loop', distance: typeof SeminoleRoute !== 'undefined' ? SeminoleRoute.length : 0,
      blurb: 'The real Seminole Cyclists Saturday loop, with its own detailed scenery, sprints and rest stops.',
      open: () => chooseMap('seminole'), on: () => homeMap === 'seminole' },
    ...(typeof featuredRoutes !== 'undefined' ? featuredRoutes : []).map(route => ({
      id: route.id, name: route.name, place: route.place, distance: route.distance, blurb: route.blurb,
      open: () => { chooseMap('earth'); void earthUI.show(route); }, on: () => false
    }))
  ];
  let featuredSignature = '';
  function renderFeatured() {
    featuredBox.hidden = true; // Featured rides now live inside the Central Florida map's route list.
    const items = featuredItems(), signature = items.map(item => item.id + item.on()).join('|') + miles(1000);
    if (signature === featuredSignature) return;
    featuredSignature = signature;
    featuredList.replaceChildren(...items.map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'featured-ride';
      button.setAttribute('aria-pressed', String(item.on()));
      button.innerHTML = '<strong></strong><small></small><span></span>';
      button.querySelector('strong').textContent = item.name;
      button.querySelector('small').textContent = [item.place, item.distance ? miles(item.distance) : ''].filter(Boolean).join(' · ');
      button.querySelector('span').textContent = item.blurb;
      button.addEventListener('click', item.open);
      return button;
    }));
  }
  const tiles = $('ride-tiles'), tileButton = new Map();
  const gamesLabel = document.createElement('p');
  gamesLabel.className = 'ride-tiles-label';
  gamesLabel.textContent = 'Games';
  for (const [key, icon, title, text, action] of types) {
    if (key === 'courier') tiles.append(gamesLabel);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'ride-tile';
    tile.dataset.icon = icon;
    tile.setAttribute('role', 'radio');
    tile.innerHTML = '<span class="mode-title"></span><span class="mode-desc"></span>';
    tile.querySelector('.mode-title').textContent = title;
    tile.querySelector('.mode-desc').textContent = text;
    tile.addEventListener('click', () => { action(); setTimeout(() => syncFlow(true), 60); });
    tiles.append(tile);
    tileButton.set(key, tile);
  }
  // Granite Pass World and Ridge Rider Earth are chosen on their own map screens. If one of those
  // maps is picked but no course or start has been chosen yet, Ride opens that screen first.
  $('open-ride').addEventListener('click', event => {
    if (gameActive()) return;
    const needs = homeMap === 'granite' ? !inGraniteWorld() : homeMap === 'earth' ? !inEarth() : false;
    if (!needs) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    $(homeMap === 'granite' ? 'mode-granite' : 'mode-earth').click();
  }, true);
  $('earth-route-reopen').addEventListener('click', event => {
    event.stopImmediatePropagation();
    if(inUploaded()){$('uploaded-route-open').click();return;}
    $(homeMap === 'granite' ? 'mode-granite' : 'mode-earth').click();
  }, true);
  let lastFlow = '';
  function syncFlow(force = false) {
    const live = liveMap();
    if (live && !(live === 'granite' && homeMap === 'earth' && !inGraniteWorld())) homeMap = live;
    if (gameActive()) homeMap = 'granite';
    const game = gameActive(), training = trainingActive();
    const state = [homeMap, region(), routeSelect.value, $('pace-mode').value, game, training,
      ...types.map(([, , , , , isOn]) => isOn())].join('|');
    if (!force && state === lastFlow) return;
    lastFlow = state;
    sync();
    for (const [key, card] of mapButton) card.setAttribute('aria-checked', String(inUploaded() ? key === 'gpx' : key === homeMap || key === 'earth' && homeMap === 'seminole'));
    renderFeatured();
    for (const [key, , , , , isOn, only] of types) {
      const tile = tileButton.get(key);
      tile.hidden = Boolean(only) && only !== homeMap;
      tile.setAttribute('aria-checked', String(!tile.hidden && isOn()));
    }
    gamesLabel.hidden = homeMap !== 'granite';
    // Options for this map and ride type.
    const network = (homeMap === 'granite' || homeMap === 'earth') && !game;
    $('earth-start-card').hidden = !network;
    $('earth-route-reopen').hidden = !network;
    $('earth-route-reopen').textContent = inUploaded() ? 'Change uploaded route' :
      homeMap === 'granite' ? (inGraniteWorld() ? 'Change course' : 'Choose a course') : (inEarth() ? 'Change start or route' : 'Choose start on map');
    $('network-start-title').textContent = homeMap === 'granite' ? (inGraniteWorld() ? $('setup-route-region').dataset.routeName || 'Granite Pass World' : 'Pick a Granite Pass course') : (inEarth() ? $('setup-route-region').dataset.routeName || 'Central Florida' : 'Start anywhere in Central Florida');
    $('network-start-hint').textContent = inUploaded() ? 'Set up your ride, then press Ride when you’re ready.' :
      homeMap === 'granite' ? 'Follow a course, like Santa’s Sleigh Ride, or explore freely.' : 'Pick a start on the map, or generate a loop or out-and-back of any length.';
    $('home-my-routes-block').dataset.map = homeMap;
    const companyHost = $('pace-home-host');
    companyHost.hidden = game || pressed('mode-buckets');
    const empty = $('home-options-empty');
    const visible = [...$('home-company-step').children].some(child => !child.hidden && !child.matches('.step-head,.legacy-routes,.home-options-empty') && child.offsetParent !== null);
    empty.hidden = visible;
  }
  /* ---- Route cards ---- */
  const cards = $('route-cards');
  const cardFor = new Map();
  for (const option of routeSelect.options) {
    const info = routeInfo[option.value] ?? { image: 'home-img/granite.webp', region: '', blurb: '' };
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'route-card';
    card.setAttribute('role', 'radio');
    card.innerHTML = '<img alt="" loading="lazy"><span class="route-card-body"><strong></strong><small></small><span></span></span>';
    card.querySelector('img').src = info.image;
    card.querySelector('strong').textContent = option.textContent.replace('Seminole Cyclists Signature Saturday', 'Seminole Saturday');
    card.querySelector('small').textContent = info.region;
    card.querySelector('.route-card-body > span').textContent = info.blurb;
    card.addEventListener('click', () => {
      if (routeSelect.disabled || routeSelect.value === option.value) return;
      routeSelect.value = option.value;
      routeSelect.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    });
    cards.append(card);
    cardFor.set(option.value, card);
  }

  /* ---- Saved Earth routes on the home screen ---- */
  const savedKey = 'ridge-earth-routes-v1';
  function savedRoutes() {
    try {
      const value = JSON.parse(localStorage.getItem(savedKey));
      return { routes: Array.isArray(value?.routes) ? value.routes : [], favorites: Array.isArray(value?.favorites) ? value.favorites : [] };
    } catch { return { routes: [], favorites: [] }; }
  }
  function routeDistance(metres) {
    let imperial = false;
    try { imperial = JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units === 'imperial'; } catch {}
    return (metres / (imperial ? 1609.344 : 1000)).toFixed(1) + (imperial ? ' mi' : ' km');
  }
  let savedSignature = '';
  function renderSaved() {
    const { routes, favorites } = savedRoutes();
    const arcade = ['mode-courier', 'mode-heist', 'mode-outbreak'].includes(document.querySelector('.game-modes [aria-pressed="true"]')?.id);
    const list = [...routes]
      .sort((a, b) => (favorites.includes(b.id) - favorites.includes(a.id)) || ((b.savedAt ?? 0) - (a.savedAt ?? 0)))
      .slice(0, 6);
    const signature = JSON.stringify([list.map(r => [r.id, r.name, r.distance]), favorites, arcade, homeMap]);
    if (signature === savedSignature) return;
    savedSignature = signature;
    // Saved rides stay reachable from every map card, not just the Earth one.
    $('home-my-routes-block').hidden = !list.length || arcade;
    $('home-my-routes').replaceChildren(...list.map(route => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'my-route';
      const shape = route.kind === 'loop' ? 'Loop' : route.kind === 'outback' ? 'Out and back' : 'Route';
      const place = route.uploaded || Array.isArray(route.coordinates) ? 'Uploaded route' : route.place ?? (route.scope === 'debary' ? 'DeBary' : 'Central Florida');
      button.innerHTML = '<span class="my-route-icon" aria-hidden="true"></span><span class="my-route-text"><strong></strong><small></small></span><span class="my-route-go" aria-hidden="true">Open</span>';
      button.querySelector('strong').textContent = (favorites.includes(route.id) ? '★ ' : '') + route.name;
      button.querySelector('small').textContent = [routeDistance(route.distance), shape, place].join(' · ');
      button.dataset.kind = route.kind ?? 'course';
      button.addEventListener('click', () => {
        if (route.uploaded || Array.isArray(route.coordinates)) earthRoutes.openUploaded(route);
        else void earthUI.show(route);
      });
      item.append(button);
      return item;
    }));
  }
  window.addEventListener('storage', event => { if (event.key === savedKey) renderSaved(); });

  /* ---- Sidebar shortcuts ---- */
  $('nav-devices').addEventListener('click', () => $('open-controllers').click());
  $('nav-settings').addEventListener('click', () => $('open-setup-options').click());
  $('nav-home').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  /* ---- Live sync of hero, cards and greeting ---- */
  function greeting() {
    const hour = new Date().getHours();
    const part = hour < 5 ? 'Late ride' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const name = ($('profile-short-name')?.textContent || '').trim();
    return name && name !== 'Rider profile' ? `${part}, ${name.split(' ')[0]}` : part;
  }
  let last = '';
  function sync() {
    const image = $('setup-route-image'), picture = { granite: 'home-img/granite.webp', seminole: 'home-img/seminole.webp', earth: 'home-img/clermont-hills.webp' }[homeMap];
    if (!gameActive() && picture && image.getAttribute('src') !== picture) image.src = picture;
    const active = document.querySelector('.game-modes [aria-pressed="true"] .mode-title');
    const modeName = active?.textContent ?? 'Free ride';
    const granite = $('setup-route-region').textContent === 'Granite Pass World';
    const earth = /Earth/.test($('setup-route-region').textContent);
    const option = routeSelect.selectedOptions[0];
    const routeName = earth || granite ? $('setup-route-region').dataset.routeName || 'Central Florida' : (option?.textContent ?? '').replace('Seminole Cyclists Signature Saturday', 'Seminole Saturday');
    const state = [modeName, routeName, routeSelect.value, routeSelect.disabled, greeting(), $('setup-route-image').getAttribute('src'),
      homeMap, document.querySelector('#ride-tiles .ride-tile[aria-checked="true"]')?.textContent].join('|');
    if (state === last) return;
    last = state;
    // The ride card follows the map and ride type picked above.
    const tile = document.querySelector('#ride-tiles .ride-tile[aria-checked="true"] .mode-title');
    $('home-mode-label').textContent = tile?.textContent ?? modeName;
    const pending = homeMap === 'granite' && !granite && !gameActive() ? 'Granite Pass World' :
      homeMap === 'earth' && !earth ? 'Central Florida' : null;
    $('home-route-name').textContent = pending ?? routeName;
    $('home-route-pending').hidden = !pending;
    for (const id of ['setup-route-region', 'setup-route-stats']) $(id).parentElement.hidden = Boolean(pending);
    document.querySelector('.home-aside').dataset.earth = String(earth || granite);

    $('home-greeting').textContent = greeting();
    for (const [value, card] of cardFor) {
      const selected = !earth && !granite && value === routeSelect.value;
      card.setAttribute('aria-checked', String(selected));
      card.hidden = routeSelect.disabled && !selected;
      card.disabled = routeSelect.disabled && !selected;
    }
    cards.dataset.locked = String(routeSelect.disabled);
  }
  setInterval(() => { if (document.body.dataset.screen === 'setup') { sync(); syncFlow(); renderSaved(); } }, 400);
  window.addEventListener('ridge-uploaded-route-selected',()=>syncFlow(true));
  syncFlow(true);
  routeSelect.addEventListener('change', sync);
  sync();
  renderSaved();

  /* ---- Quick ride options: mirrors the real settings controls, so changing one here
     persists and applies exactly as it does in the Ride settings dialog. ---- */
  const quickSelects = { quality: $('quick-quality'), lighting: $('quick-lighting'), sharpness: $('quick-sharpness'), units: $('quick-units') };
  const realSelects = { quality: $('quality'), lighting: $('lighting'), sharpness: $('sharpness'), units: $('units') };
  function paintQuick() {
    for (const [key, select] of Object.entries(quickSelects)) {
      if (!select) continue;
      const real = realSelects[key];
      if (real && select.value !== real.value) select.value = real.value;
    }
  }
  for (const [key, select] of Object.entries(quickSelects)) {
    if (!select) continue;
    select.addEventListener('change', () => {
      const real = realSelects[key];
      if (!real || real.value === select.value) return;
      real.value = select.value;
      real.dispatchEvent(new Event('input', { bubbles: true }));
      paintQuick();
    });
  }
  for (const real of Object.values(realSelects)) real?.addEventListener('input', paintQuick);
  $('quick-options-all').addEventListener('click', () => $('open-setup-options').click());
  paintQuick();

  /* ---- Ride summary: feedback button mirrors the saved-ride one ---- */
  const feedback = $('saved-ride-feedback'), summaryFeedback = $('ride-summary-feedback');
  const mirror = () => { summaryFeedback.hidden = feedback.hidden; };
  new MutationObserver(mirror).observe(feedback, { attributes: true, attributeFilter: ['hidden'] });
  mirror();
  $('ride-summary').addEventListener('close', () => { refreshWeek(); window.scrollTo({ top: 0 }); });

  /* ---- Last 7 days ---- */
  function units() {
    try { return JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units === 'imperial'; } catch { return false; }
  }
  function clock(seconds) {
    const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  }
  async function refreshWeek() {
    if (typeof rideCalendarStore === 'undefined') return;
    try {
      const since = Date.now() - 7 * 86400e3;
      const rides = (await rideCalendarStore.list('rides')).filter(r => r.kind !== 'plan' && (r.startedAt ?? 0) >= since);
      const imperial = units();
      const total = key => rides.reduce((sum, r) => sum + (Number.isFinite(r[key]) ? r[key] : 0), 0);
      $('week-rides').textContent = rides.length === 1 ? '1 ride' : `${rides.length} rides`;
      $('week-time').textContent = clock(total('seconds'));
      $('week-distance').textContent = (total('distance') / (imperial ? 1609.344 : 1000)).toFixed(1) + (imperial ? ' mi' : ' km');
      $('week-climb').textContent = Math.round(total('ascent') * (imperial ? 3.28084 : 1)) + (imperial ? ' ft' : ' m');
    } catch {
      // Calendar storage unavailable: leave the dashes.
    }
  }
  refreshWeek();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshWeek(); });
})();
