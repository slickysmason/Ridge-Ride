'use strict';

/* Ride with friends — test version.
   A live ride is a "room" with a short code. Everyone in the room sends a small update about 15
   times a second (where they are, speed, power, lane) and draws everyone else as a rider in their
   own world. The game itself does the physics; the room only relays messages.

   This test version relays through BroadcastChannel, so it works between windows of the same
   browser on one computer. The transport is the only part that changes for real online rides
   (a hosted real-time service): join(), send() and the message format stay the same. */
const ridgeLive = (() => {
  const $ = id => document.getElementById(id);
  const tabId = (() => {
    try {
      let id = sessionStorage.getItem('ridge-live-id');
      if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('ridge-live-id', id); }
      return id;
    } catch { return Math.random().toString(36).slice(2, 10); }
  })();
  const palette = [0xff7a1a, 0x3fb6ff, 0xe8d24a, 0xb07cff, 0x5fe08a, 0xff5d7a, 0x45e0d0, 0xf2a3ff];
  const myColor = palette[[...tabId].reduce((sum, c) => sum + c.charCodeAt(0), 0) % palette.length];
  let room = null, channel = null, lastSend = 0, lastPaint = 0, mine = null;
  const peers = new Map();

  function profileName() {
    try { const custom = sessionStorage.getItem('ridge-live-name'); if (custom) return custom; } catch {}
    try { const p = JSON.parse(localStorage.getItem('ridge-ride-profile-v1')); if (p?.name) return p.name; } catch {}
    try { const l = JSON.parse(localStorage.getItem('ridge-ride-sprint-lineup-v1')); if (l?.name) return l.name; } catch {}
    return 'Rider';
  }
  const code = () => 'RIDGE-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const invite = () => location.origin + location.pathname + '?live=' + room;

  function send(message) {
    if (!channel) return;
    try { channel.postMessage({ ...message, id: tabId, name: profileName(), color: myColor, sent: Date.now() }); } catch {}
  }
  function receive({ data }) {
    if (!data || data.id === tabId) return;
    if (data.type === 'bye') { peers.delete(data.id); paint(); return; }
    const peer = peers.get(data.id) ?? { id: data.id };
    peer.name = String(data.name ?? 'Rider').slice(0, 32);
    peer.color = data.color;
    peer.seen = performance.now();
    if (data.type === 'hello') { send({ type: 'here', ...(mine ?? { status: 'home' }) }); peer.status ??= 'home'; }
    if (data.type === 'state' || data.type === 'here' || data.type === 'hello') {
      if (data.state) {
        peer.prev = peer.cur && peer.cur.state.map === data.state.map ? peer.cur : null;
        peer.cur = { state: data.state, at: performance.now() };
      } else { peer.prev = peer.cur = null; }
      peer.status = data.status ?? peer.status;
    }
    peers.set(data.id, peer);
    if (performance.now() - lastPaint > 500) paint();
  }

  function join(value) {
    const wanted = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
    if (!wanted) return false;
    leave(true);
    room = wanted.startsWith('RIDGE-') ? wanted : 'RIDGE-' + wanted;
    if (typeof BroadcastChannel === 'undefined') { room = null; paint('This browser can’t run the test version.'); return false; }
    channel = new BroadcastChannel('ridge-live-' + room);
    channel.onmessage = receive;
    send({ type: 'hello', status: 'home' });
    try { history.replaceState(null, '', '?live=' + room); } catch {}
    paint();
    return true;
  }
  function leave(quiet = false) {
    if (channel) { send({ type: 'bye' }); channel.close(); }
    channel = null; room = null; peers.clear(); mine = null;
    if (!quiet) { try { history.replaceState(null, '', location.pathname); } catch {} }
    paint();
  }
  addEventListener('pagehide', () => { if (channel) send({ type: 'bye' }); });

  /* Called every frame by the ride with this rider's state. */
  function publish(state, status) {
    if (!channel) return;
    const now = performance.now();
    mine = { state, status };
    if (now - lastSend < 66) return;
    lastSend = now;
    send({ type: 'state', state, status });
  }
  function idle() {
    if (!channel || !mine?.state) return;
    mine = { state: null, status: 'home' };
    send({ type: 'state', state: null, status: 'home' });
  }

  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  // Each friend is drawn about 70 ms behind their last update, sliding between updates.
  function sample(peer, now) {
    const cur = peer.cur, prev = peer.prev;
    if (!cur) return null;
    if (!prev) return cur.state;
    const span = Math.max(16, cur.at - prev.at), t = Math.min(1.6, (now - 70 - prev.at) / span);
    const a = prev.state, b = cur.state, pose = a.pose && b.pose ? {
      ...b.pose, x: lerp(a.pose.x, b.pose.x, t), y: lerp(a.pose.y, b.pose.y, t), z: lerp(a.pose.z, b.pose.z, t), yaw: lerpAngle(a.pose.yaw, b.pose.yaw, t)
    } : b.pose;
    return { ...b, pose, distance: lerp(a.distance, b.distance, t), lane: lerp(a.lane, b.lane, t) };
  }

  /* Friends on the same map, shaped like the game's bots so the world draws them. */
  function riders(map) {
    if (!channel) return [];
    const now = performance.now(), list = [];
    let index = 0;
    for (const peer of peers.values()) {
      if (now - peer.seen > 8000) { peers.delete(peer.id); continue; }
      const state = sample(peer, now);
      if (!state || state.map !== map) continue;
      const elapsed = (now - peer.cur.at) / 1000;
      const bot = peer.bot ??= { friend: true, number: 60 + index, phase: 0, visible: true };
      Object.assign(bot, {
        name: peer.name, groupColor: peer.color, effort: state.wkg ?? 0, speed: state.speed,
        distance: state.distance, lane: state.lane, phase: state.phase + elapsed * Math.min(1, state.speed / 2.8) * Math.PI * 2 * 88 / 60
      });
      if (state.pose) { const pose = state.pose; bot.path = { pose: () => pose, ahead: () => pose }; } else delete bot.path;
      bot.number = 60 + index++;
      list.push(bot);
    }
    return list;
  }

  /* ---------- Panel on the home screen ---------- */
  function paint(message = '') {
    lastPaint = performance.now();
    const box = $('live-card');
    if (!box) return;
    box.dataset.state = room ? 'room' : 'off';
    $('live-code').textContent = room ?? '';
    $('live-name').value = profileName();
    const others = [...peers.values()];
    $('live-riders').replaceChildren(...[{ name: profileName() + ' (you)', color: myColor, status: mine?.status ?? 'home' }, ...others].map(peer => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="live-dot"></span><strong></strong><small></small>';
      li.querySelector('.live-dot').style.background = '#' + (peer.color ?? 0xffffff).toString(16).padStart(6, '0');
      li.querySelector('strong').textContent = peer.name;
      li.querySelector('small').textContent = peer.status === 'home' || !peer.status ? 'On the home screen' : peer.status;
      return li;
    }));
    $('live-message').textContent = message || (room ? (others.length ? '' : 'Waiting for friends to join…') : '');
    const chip = $('live-chip');
    if (chip) chip.hidden = !room;
  }

  function build() {
    const aside = document.querySelector('.home-aside');
    if (!aside || $('live-card')) return;
    const card = document.createElement('section');
    card.id = 'live-card';
    card.className = 'dash-card live-card';
    card.innerHTML = `
      <div class="dash-head"><h2>Ride with friends</h2><small class="live-badge">Test</small></div>
      <div class="live-off">
        <p class="live-help">Start a live ride and share the code, or join a friend’s.</p>
        <button type="button" class="dash-start live-start" id="live-create">Start a live ride</button>
        <form class="live-join" id="live-join-form"><input id="live-join-code" placeholder="Code, e.g. RIDGE-4K7Q" autocomplete="off" maxlength="12" aria-label="Ride code"><button type="submit">Join</button></form>
      </div>
      <div class="live-on">
        <p class="live-code-line">Ride code <strong id="live-code"></strong></p>
        <div class="live-actions"><button type="button" id="live-copy">Copy invite link</button><button type="button" id="live-leave">Leave</button></div>
        <label class="live-name-label">Your name in this ride<input id="live-name" maxlength="32"></label>
        <ul id="live-riders" class="live-riders"></ul>
      </div>
      <p id="live-message" class="live-message" role="status"></p>
      <p class="live-note">Test version: works between windows of this browser on one computer. Put two windows side by side.</p>`;
    const ride = aside.querySelector('.ride-card') ?? aside.children[1];
    ride ? ride.after(card) : aside.append(card);
    $('live-create').addEventListener('click', () => join(code()));
    $('live-join-form').addEventListener('submit', event => { event.preventDefault(); join($('live-join-code').value); });
    $('live-leave').addEventListener('click', () => leave());
    $('live-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(invite()); paint('Invite link copied. Open it in a second window.'); }
      catch { paint('Invite link: ' + invite()); }
    });
    $('live-name').addEventListener('change', event => {
      const value = event.target.value.trim().slice(0, 32);
      try { value ? sessionStorage.setItem('ridge-live-name', value) : sessionStorage.removeItem('ridge-live-name'); } catch {}
      send({ type: 'here', ...(mine ?? { status: 'home' }) });
      paint();
    });
    // Small "live" chip during rides with the nearest friends.
    const view = document.querySelector('#ride-screen .view');
    if (view && !$('live-chip')) {
      const chip = document.createElement('div');
      chip.id = 'live-chip';
      chip.className = 'live-chip';
      chip.hidden = true;
      view.append(chip);
    }
    const wanted = new URLSearchParams(location.search).get('live');
    if (wanted) join(wanted);
    paint();
    // Heartbeat: keep friends seeing you while you're paused or on the home screen.
    setInterval(() => {
      if (!room) return;
      if (document.body.dataset.screen !== 'ride') idle();
      else if (mine && performance.now() - lastSend > 900) { lastSend = performance.now(); send({ type: 'state', state: mine.state, status: mine.status }); }
      if (document.body.dataset.screen !== 'ride' || !mine?.state) send({ type: 'here', ...(mine ?? { status: 'home' }) });
      paint();
    }, 1000);
  }

  // Nearest friends with their gap, for the ride chip.
  function chip(text) {
    const node = $('live-chip');
    if (!node) return;
    node.hidden = !room;
    if (room && node.textContent !== text) node.textContent = text;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  return { join, leave, publish, idle, riders, chip, get room() { return room; }, get peers() { return peers; } };
})();
