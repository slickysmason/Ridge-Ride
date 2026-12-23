'use strict';

/* Themed rides.
   A theme is atmosphere plus roadside props: fog, sky, exposure, falling particles and small
   props streamed along the current route. It layers over Seminole, Earth and uploaded GPX rides
   without touching their geometry, and Granite Pass keeps its own Christmas work.

   The picker is mounted twice: first in the home "Ride options" panel, and again in the
   Scene tuning settings panel that both the home screen and the in-ride Settings button open. */
(() => {
  const KEY = 'ridge-ride-theme-v1';
  const THEMES = [
    ['none', 'No theme'],
    ['christmas', 'Christmas'],
    ['xmasnight', 'Christmas night'],
    ['halloween', 'Halloween'],
    ['autumn', 'Autumn'],
    ['neon', 'Night ride'],
    ['snowday', 'Snow day']
  ];
  const selects = [];
  let current = 'none';
  try { current = localStorage.getItem(KEY) || 'none'; } catch {}
  if (!THEMES.some(([value]) => value === current)) current = 'none';

  function apply() {
    const world = window.ridgeWorld;
    if (!world || typeof world.setTheme !== 'function') return false;
    world.setTheme(current);
    return true;
  }

  function setTheme(value) {
    current = THEMES.some(([known]) => known === value) ? value : 'none';
    for (const select of selects) if (select.value !== current) select.value = current;
    try { localStorage.setItem(KEY, current); } catch {}
    apply();
  }

  function makeSelect(id) {
    const select = document.createElement('select');
    select.id = id;
    for (const [value, text] of THEMES) select.add(new Option(text, value));
    select.value = current;
    select.addEventListener('change', () => setTheme(select.value));
    selects.push(select);
    return select;
  }

  /* ---- 1. Home: first row of Ride options, directly under the heading ---- */
  const panel = document.getElementById('home-quick-options');
  if (panel && !document.getElementById('quick-theme')) {
    const label = document.createElement('label');
    label.textContent = 'Theme';
    label.append(makeSelect('quick-theme'));
    const head = panel.querySelector('.quick-options-head');
    if (head) head.after(label); else panel.prepend(label);
  }

  /* ---- 2. Scene tuning (Ride settings / in-ride Settings), just under Lighting ---- */
  const lighting = document.getElementById('lighting');
  if (lighting && !document.getElementById('theme-select')) {
    const label = document.createElement('label');
    label.textContent = 'Theme';
    label.append(makeSelect('theme-select'));
    const fields = lighting.closest('.fields');
    if (fields && fields.parentNode) {
      const row = document.createElement('div');
      row.className = 'fields';
      row.append(label);
      fields.after(row);
    } else if (lighting.parentNode) {
      lighting.parentNode.insertBefore(label, lighting.nextSibling);
    }
  }

  /* ---- The world is built when a ride opens; keep trying until it exists ---- */
  let attempts = 0;
  const waitForWorld = setInterval(() => {
    if (document.body.dataset.screen === 'ride' && apply()) {
      clearInterval(waitForWorld);
      return;
    }
    if (++attempts > 80) clearInterval(waitForWorld);
  }, 250);

  /* ---- Lighting changes reset fog, so re-assert the theme cheaply while riding ---- */
  setInterval(() => {
    if (document.body.dataset.screen === 'ride') apply();
  }, 2000);

  window.ridgeThemes = { get current() { return current; }, set: setTheme, apply, list: THEMES };
})();
