'use strict';

/* Devices screen (top menu → Devices). One simple place to pair everything, like Zwift's pairing
   screen: a tile per device type with its status, a live reading and one button. The tiles drive
   the same connect buttons the rest of the app uses, so nothing is connected twice. */
(() => {
  const $ = id => document.getElementById(id);
  if (!$('nav-devices') || !$('trainer')) return;

  const dialog = document.createElement('dialog');
  dialog.id = 'pair-dialog';
  dialog.className = 'pair-dialog';
  dialog.setAttribute('aria-labelledby', 'pair-title');
  dialog.innerHTML = `
    <div class="pair-head"><h2 id="pair-title">Devices</h2><form method="dialog"><button class="pair-close" aria-label="Close">×</button></form></div>
    <p class="pair-warning" id="pair-warning" hidden></p>
    <button type="button" class="pair-all" id="pair-all" hidden>Reconnect my saved devices</button>
    <div class="pair-grid">
      <article class="pair-tile" data-kind="trainer">
        <span class="pair-icon">🚲</span><h3>Smart trainer</h3><p class="pair-what">Power, cadence and resistance</p>
        <strong class="pair-value" data-value="power"></strong><p class="pair-status" data-status></p>
        <button type="button" class="pair-button" data-proxy="trainer"></button>
      </article>
      <article class="pair-tile" data-kind="heart">
        <span class="pair-icon">❤️</span><h3>Heart rate</h3><p class="pair-what">Chest strap or watch broadcasting heart rate</p>
        <strong class="pair-value" data-value="heart"></strong><p class="pair-status" data-status></p>
        <button type="button" class="pair-button" data-proxy="device-heart"></button>
      </article>
      <article class="pair-tile" data-kind="cadence">
        <span class="pair-icon">🔄</span><h3>Cadence</h3><p class="pair-what">Only needed if your trainer doesn’t send cadence</p>
        <strong class="pair-value" data-value="cadence"></strong><p class="pair-status" data-status></p>
        <button type="button" class="pair-button" data-proxy="device-cadence"></button>
      </article>
      <article class="pair-tile" data-kind="controls">
        <span class="pair-icon">🎮</span><h3>Controls</h3><p class="pair-what">Zwift Ride, Click or Play shifters</p>
        <strong class="pair-value"></strong><p class="pair-status" data-status></p>
        <button type="button" class="pair-button" data-proxy="controller-connect">Connect controls</button>
        <div class="pair-play"><button type="button" data-proxy="zwift-play-left">Play · left</button><button type="button" data-proxy="zwift-play-right">Play · right</button></div>
      </article>
    </div>
    <div class="pair-foot">
      <button type="button" class="pair-advanced" id="pair-advanced">Advanced &amp; button setup</button>
      <form method="dialog"><button class="pair-done">Done</button></form>
    </div>`;
  document.body.append(dialog);

  // Each tile's button presses the app's own connect button (same Bluetooth picker, same saving).
  dialog.addEventListener('click', event => {
    const proxy = event.target.closest('[data-proxy]')?.dataset.proxy;
    if (proxy) { $(proxy)?.click(); setTimeout(paint, 300); }
  });
  $('pair-all').addEventListener('click', () => { $('connect-all')?.click(); setTimeout(paint, 300); });
  $('pair-advanced').addEventListener('click', () => { dialog.close(); $('open-controllers')?.click(); });

  const connected = id => /^Disconnect/.test($(id)?.textContent ?? '');
  const text = id => ($(id)?.textContent ?? '').trim();
  function tile(kind, on, status, value, button) {
    const node = dialog.querySelector(`[data-kind="${kind}"]`);
    node.dataset.on = String(on);
    node.querySelector('[data-status]').textContent = status;
    const reading = node.querySelector('.pair-value');
    reading.textContent = value ?? '';
    reading.hidden = !value;
    if (button) node.querySelector('.pair-button').textContent = button;
  }
  function paint() {
    if (!dialog.open) return;
    const live = window.ridgeReadings?.() ?? {};
    const trainerOn = connected('trainer');
    tile('trainer', trainerOn, trainerOn ? text('trainer-status') || 'Connected' : 'Not connected · you’ll ride on the simulator',
      trainerOn && Number.isFinite(live.power) ? Math.round(live.power) + ' W' : '', trainerOn ? 'Disconnect' : 'Connect trainer');
    for (const [kind, id, unit] of [['heart', 'device-heart', ' bpm'], ['cadence', 'device-cadence', ' rpm']]) {
      const on = connected(id), status = text(id + '-status');
      tile(kind, on, on ? status || 'Connected' : status && !/Disconnected/.test(status) ? status : 'Not connected',
        on && Number.isFinite(live[kind]) ? Math.round(live[kind]) + unit : '', on ? 'Disconnect' : 'Connect');
    }
    const count = $('controller-devices')?.childElementCount ?? 0, play = text('zwift-play-status'), halves = /^(Left|Right) half/.test(play);
    const controlsOn = count > 0 || halves;
    tile('controls', controlsOn, controlsOn ? [count ? count + (count === 1 ? ' controller' : ' controllers') + ' paired' : '', halves ? play : ''].filter(Boolean).join(' · ') : 'Not connected', '');
    for (const [mine, theirs] of [['left', 'zwift-play-left'], ['right', 'zwift-play-right']]) {
      const button = dialog.querySelector(`[data-proxy="${theirs}"]`);
      button.textContent = (/^Disconnect/.test(text(theirs)) ? 'Disconnect' : 'Play') + ' · ' + mine;
    }
    // Saved devices: one tap to bring them all back.
    const all = $('connect-all');
    $('pair-all').hidden = !all || all.hidden;
    $('pair-all').disabled = Boolean(all?.disabled);
    const bluetooth = window.isSecureContext && Boolean(navigator.bluetooth?.requestDevice);
    $('pair-warning').hidden = bluetooth;
    $('pair-warning').textContent = /iPhone|iPad/.test(navigator.userAgent)
      ? 'iPhone and iPad browsers can’t connect to Bluetooth devices. Use the Ridge Ride app on Android, or Chrome on a computer.'
      : 'This browser can’t connect to Bluetooth devices. Use Chrome or Edge.';
    for (const button of dialog.querySelectorAll('[data-proxy]')) button.disabled = !bluetooth || Boolean($(button.dataset.proxy)?.disabled);
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    paint();
  }
  setInterval(paint, 500);
  // Top menu Devices (and the other Devices shortcuts) open this screen.
  $('nav-devices').addEventListener('click', event => { event.stopImmediatePropagation(); open(); }, true);
  // One line per device for the home screen: [name, connected, live reading].
  function state() {
    const live = window.ridgeReadings?.() ?? {}, read = (value, unit) => Number.isFinite(value) ? Math.round(value) + unit : '';
    const controls = ($('controller-devices')?.childElementCount ?? 0) > 0 || /^(Left|Right) half/.test(text('zwift-play-status'));
    return [['trainer', connected('trainer'), read(live.power, ' W')], ['heart', connected('device-heart'), read(live.heart, ' bpm')],
      ['cadence', connected('device-cadence'), read(live.cadence, ' rpm')], ['controls', controls, '']];
  }
  window.ridgeDevices = { open, state };
})();
