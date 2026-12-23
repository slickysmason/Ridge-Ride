'use strict';

/* Home dashboard.
   Turns the home screen into an app-style dashboard without replacing any of the controls the
   rest of the app relies on (they're moved or restyled, never duplicated):
   - Top navigation bar (on tablets and computers).
   - Rider card: name, FTP, W/kg, quick links.
   - Today's recommended ride: today's calendar workout if there is one, otherwise a featured local
     ride (Seminole Saturday on Saturdays), with a real in-game picture and a Start ride button.
   - Map cards and featured rides with real in-game pictures.
   - Panels: your last 28 days, upcoming calendar workouts, and device connections. */
(() => {
  const $ = id => document.getElementById(id);
  if (!$('setup-screen') || !$('map-cards')) return;
  document.body.classList.add('dash');

  const imperial = () => { try { return JSON.parse(localStorage.getItem('ridge-ride-settings-v2'))?.units === 'imperial'; } catch { return false; } };
  const km = m => imperial() ? (m / 1609.344).toFixed(m < 16093 ? 1 : 0) + ' mi' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`; };
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html !== undefined) n.innerHTML = html; return n; };
  const image = id => 'home-img/' + id.replace('featured-', '') + '.webp';

  /* ---------- Rider card (top of the right column) ---------- */
  const aside = document.querySelector('.home-aside');
  const rider = el('section', 'dash-card dash-rider', `
    <div class="dash-rider-head"><span class="dash-avatar" id="dash-avatar"></span>
      <div><strong id="dash-name">Rider</strong><small id="dash-ftp"></small></div></div>
    <div class="dash-rider-links">
      <button type="button" data-go="profile-open"><span>🚴</span>Rider profile</button>
      <button type="button" data-go="nav-devices"><span>📡</span>Devices</button>
      <button type="button" data-go="performance-open"><span>📈</span>Performance</button>
      <button type="button" data-go="nav-settings"><span>⚙️</span>Settings</button>
    </div>`);
  aside.prepend(rider);
  rider.addEventListener('click', event => { const go = event.target.closest('[data-go]')?.dataset.go; if (go) $(go)?.click(); });
  function paintRider() {
    let profile = {}, settings = {};
    try { profile = JSON.parse(localStorage.getItem('ridge-ride-profile-v1')) ?? {}; } catch {}
    try { settings = JSON.parse(localStorage.getItem('ridge-ride-settings-v2')) ?? {}; } catch {}
    const name = profile.name || 'Rider';
    $('dash-name').textContent = name;
    $('dash-avatar').textContent = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const ftp = Number(profile.ftp), mass = Number(settings.mass ?? profile.mass);
    $('dash-ftp').textContent = Number.isFinite(ftp) && ftp > 0
      ? `FTP ${Math.round(ftp)} W` + (Number.isFinite(mass) && mass > 0 ? ` · ${(ftp / mass).toFixed(2)} W/kg` : '')
      : 'Set your FTP in Rider profile';
  }

  /* ---------- Today's recommended ride (top of the main column) ---------- */
  const main = document.querySelector('.home-main');
  const hero = el('section', 'dash-hero', `
    <img alt="" id="dash-hero-image">
    <div class="dash-hero-body">
      <p class="dash-hero-eyebrow">📅 <span id="dash-hero-kicker">Today’s recommended ride</span></p>
      <h2 id="dash-hero-title"></h2>
      <p class="dash-hero-stats" id="dash-hero-stats"></p>
      <p class="dash-hero-blurb" id="dash-hero-blurb"></p>
      <div class="dash-hero-actions"><button type="button" class="dash-start" id="dash-hero-start">Start ride ▶</button>
        <button type="button" class="dash-more" id="dash-hero-more">More local rides</button></div>
    </div>`);
  main.prepend(hero);
  $('dash-hero-more').addEventListener('click', () => earthRoutes.browse('earth'));
  const dayKey = date => date.toISOString().slice(0, 10);
  let heroAction = () => {};
  $('dash-hero-start').addEventListener('click', () => heroAction());
  async function paintHero() {
    const today = new Date();
    // A workout planned on the calendar for today comes first.
    let plan = null;
    try {
      if (typeof rideCalendarStore !== 'undefined') {
        const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000);
        plan = (await rideCalendarStore.list('plans')).find(p => p.kind === 'plan' && p.day === dayKey(local) && !p.done);
      }
    } catch {}
    if (plan) {
      $('dash-hero-kicker').textContent = 'Today’s planned workout';
      $('dash-hero-title').textContent = plan.title || 'Planned workout';
      $('dash-hero-stats').textContent = [plan.minutes ? plan.minutes + ' min' : '', plan.type ?? '', plan.tss ? plan.tss + ' TSS' : ''].filter(Boolean).join('  ·  ');
      $('dash-hero-blurb').textContent = plan.notes || 'Open it from your calendar to load the workout and ride.';
      $('dash-hero-image').src = image('granite');
      $('dash-hero-start').textContent = 'Open workout ▶';
      heroAction = () => $('calendar-open')?.click();
      return;
    }
    const routes = typeof featuredRoutes !== 'undefined' ? featuredRoutes : [];
    const saturday = today.getDay() === 6;
    const day = Math.floor(today.getTime() / 86400e3);
    const pick = saturday || !routes.length ? null : routes[day % routes.length];
    $('dash-hero-kicker').textContent = saturday ? 'It’s Saturday — group ride day' : 'Today’s recommended ride';
    if (!pick) {
      $('dash-hero-title').textContent = 'Seminole Saturday';
      $('dash-hero-stats').textContent = [typeof SeminoleRoute !== 'undefined' ? km(SeminoleRoute.length) : '', 'Lake Monroe', 'Group ride loop'].filter(Boolean).join('  ·  ');
      $('dash-hero-blurb').textContent = 'The real Seminole Cyclists Saturday loop, with sprints, rest stops and the group.';
      $('dash-hero-image').src = image('seminole');
      $('dash-hero-start').textContent = 'Start ride ▶';
      heroAction = () => { [...document.querySelectorAll('.featured-ride')].find(b => b.textContent.includes('Seminole Saturday'))?.click(); $('open-ride')?.click(); };
      return;
    }
    $('dash-hero-title').textContent = pick.name;
    $('dash-hero-stats').textContent = [km(pick.distance), pick.place, pick.kind === 'loop' ? 'Loop' : 'Course'].filter(Boolean).join('  ·  ');
    $('dash-hero-blurb').textContent = pick.blurb ?? '';
    $('dash-hero-image').src = image(pick.id);
    $('dash-hero-start').textContent = 'Start ride ▶';
    heroAction = () => [...document.querySelectorAll('.featured-ride')].find(b => b.textContent.includes(pick.name))?.click();
  }

  /* ---------- Pictures on the map cards and featured rides ---------- */
  function pictures() {
    for (const card of document.querySelectorAll('#map-cards .map-card')) {
      const img = card.querySelector('img'), text = card.textContent;
      const src = image(/Central Florida/.test(text) ? 'st-johns' : /GPX/.test(text) ? 'cocoa-beach' : 'granite-city');
      if (img && !img.src.endsWith(src)) img.src = src;
    }
    for (const button of document.querySelectorAll('.featured-ride')) {
      if (button.querySelector('img')) continue;
      const route = (typeof featuredRoutes !== 'undefined' ? featuredRoutes : []).find(r => button.textContent.includes(r.name));
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = image(route ? route.id : 'seminole');
      button.prepend(img);
    }
  }

  /* ---------- Panels: performance, calendar, devices ---------- */
  const panels = el('section', 'dash-panels');
  panels.innerHTML = `
    <article class="dash-card dash-performance"><div class="dash-head"><h2>Your performance</h2><small>Last 28 days</small></div>
      <dl class="dash-stats"><div><dt>Rides</dt><dd id="dash-rides">—</dd></div><div><dt>Distance</dt><dd id="dash-distance">—</dd></div>
        <div><dt>Ride time</dt><dd id="dash-time">—</dd></div><div><dt>Climbing</dt><dd id="dash-climb">—</dd></div></dl>
      <div class="dash-weeks" id="dash-weeks" aria-label="Distance per week"></div></article>
    <article class="dash-card dash-calendar"><div class="dash-head"><h2>Training calendar</h2><button type="button" class="dash-link" data-go="calendar-open">View calendar ›</button></div>
      <ol id="dash-plans"></ol></article>
    <article class="dash-card dash-devices"><div class="dash-head"><h2>Device connections</h2></div><div id="dash-device-slot"></div></article>`;
  document.querySelector('.home-layout').after(panels);
  panels.addEventListener('click', event => { const go = event.target.closest('[data-go]')?.dataset.go; if (go) $(go)?.click(); });
  // The real trainer card moves into the devices panel (same buttons, same status).
  const device = document.querySelector('.setup-device');
  if (device) $('dash-device-slot').append(device);

  async function paintPanels() {
    if (typeof rideCalendarStore === 'undefined') return;
    try {
      const now = Date.now(), since = now - 28 * 86400e3;
      const rides = (await rideCalendarStore.list('rides')).filter(r => r.kind !== 'plan' && (r.startedAt ?? 0) >= since);
      const sum = key => rides.reduce((total, r) => total + (Number.isFinite(r[key]) ? r[key] : 0), 0);
      $('dash-rides').textContent = rides.length;
      $('dash-distance').textContent = km(sum('distance'));
      $('dash-time').textContent = clock(sum('seconds'));
      $('dash-climb').textContent = Math.round(sum('ascent') * (imperial() ? 3.28084 : 1)) + (imperial() ? ' ft' : ' m');
      // Four weekly bars, oldest first.
      const weeks = [0, 0, 0, 0];
      for (const r of rides) weeks[Math.min(3, Math.floor((now - r.startedAt) / (7 * 86400e3)))] += r.distance ?? 0;
      const top = Math.max(1, ...weeks);
      $('dash-weeks').replaceChildren(...weeks.reverse().map((m, i) => {
        const bar = el('span');
        bar.style.setProperty('--h', Math.max(4, m / top * 100) + '%');
        bar.title = (i === 3 ? 'This week' : 3 - i + ' weeks ago') + ': ' + km(m);
        bar.dataset.label = i === 3 ? 'This wk' : '-' + (3 - i) + 'w';
        return bar;
      }));
      const today = new Date(now - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const plans = (await rideCalendarStore.list('plans')).filter(p => p.kind === 'plan' && p.day >= today)
        .sort((a, b) => a.day.localeCompare(b.day)).slice(0, 3);
      const label = day => {
        if (day === today) return 'Today';
        const date = new Date(day + 'T12:00:00');
        return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      };
      $('dash-plans').replaceChildren(...(plans.length ? plans.map(p => el('li', p.day === today ? 'today' : '',
        `<span class="dash-dot"></span><strong></strong><span class="dash-plan-title"></span>`)) : [el('li', 'empty', 'No workouts planned. Add one from the calendar.')]));
      plans.forEach((p, i) => {
        const row = $('dash-plans').children[i];
        row.querySelector('strong').textContent = label(p.day);
        row.querySelector('.dash-plan-title').textContent = (p.title || 'Workout') + (p.minutes ? ' – ' + p.minutes + ' min' : '');
      });
    } catch {}
  }

  /* ---------- Top menu taps ----------
     Some Android browsers swallow the click on a bar button after a touch. If a finger lifts on a
     menu button and no click follows, press the button ourselves. */
  const bar = document.querySelector('header .header-actions');
  let clicked = 0;
  bar?.addEventListener('click', () => { clicked = performance.now(); }, true);
  bar?.addEventListener('pointerup', event => {
    if (event.pointerType === 'mouse') return;
    const target = event.target.closest('.header-actions > :is(button,a)');
    if (!target || target.disabled) return;
    const at = performance.now();
    setTimeout(() => { if (clicked < at - 20 && document.body.dataset.screen === 'setup') target.click(); }, 380);
  });

  function paint() { paintRider(); void paintHero(); pictures(); void paintPanels(); }
  paint();
  // Keep pictures on cards the home flow re-renders, and refresh after rides and profile edits.
  new MutationObserver(pictures).observe(document.querySelector('.home-main'), { childList: true, subtree: true });
  for (const id of ['ride-summary', 'rider-profile', 'calendar-dialog']) $(id)?.addEventListener('close', paint);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
})();
