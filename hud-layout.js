'use strict';

/* HUD layout for the ride screen.
   Auto picks the mobile HUD on phone-sized viewports (short landscape phones and narrow
   portrait ones) and leaves every larger screen on the existing desktop layout. The
   controller only sets attributes, CSS variables and one small toggle button; it never
   touches riding physics, trainer control or the 3D scene. */
const hudLayout = (() => {
  const key = 'ridge-ride-hud-v1';
  const view = document.querySelector('.view');
  const phone = window.matchMedia('(max-width: 700px), (max-height: 520px)');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) ?? {}; } catch {}
  const state = {
    layout: ['auto', 'desktop', 'mobile'].includes(saved.layout) ? saved.layout : 'auto',
    scale: Math.min(120, Math.max(85, Number(saved.scale) || 100))
  };
  let more = saved.more === true;

  function persist() {
    try { localStorage.setItem(key, JSON.stringify({ ...state, more })); } catch {}
  }

  function mode() {
    return state.layout === 'auto' ? (phone.matches ? 'mobile' : 'desktop') : state.layout;
  }

  function box(id) {
    const node = document.getElementById(id);
    if (!node || node.hidden || !node.getClientRects().length) return null;
    return node.getBoundingClientRect();
  }

  /* Panels are absolutely positioned, so each column's second row is placed from the
     measured bottom of the first. Recomputed on resize, rotation, fullscreen and when a
     panel's own size changes, which is what keeps the gear block under the map. */
  function measure() {
    if (!view || view.dataset.hud !== 'mobile') {
      view?.style.removeProperty('--m-hud-top');
      view?.style.removeProperty('--m-session-top');
      return;
    }
    const root = view.getBoundingClientRect();
    // HUD scale is applied with zoom, which scales inset lengths too, so page-pixel
    // measurements are divided back out before they are written as offsets.
    const z = state.scale / 100;
    const stack = document.querySelector('.ride-readings-stack');
    const map = box('earth-hud') ?? box('nav-map');
    if (map) {
      const top = Math.round((map.bottom - root.top + 5) / z);
      view.style.setProperty('--m-hud-top', top + 'px');
    } else {
      view.style.removeProperty('--m-hud-top');
    }
    const actions = document.querySelector('.ride-session-actions');
    if (stack && actions) {
      const rect = stack.getBoundingClientRect();
      let top = Math.round((rect.height > 0 ? rect.bottom - root.top + 5 : root.height * 0.45) / z);
      view.style.setProperty('--m-session-top', top + 'px');
      // At a larger HUD scale the Watt Lock block grows; keep it above the bottom
      // controls instead of letting it run into them.
      const controls = box('open-dashboard');
      if (controls) {
        const height = actions.getBoundingClientRect().height / z;
        const limit = (controls.top - root.top - 5) / z;
        if (top + height > limit) top = Math.max(0, Math.round(limit - height));
        view.style.setProperty('--m-session-top', top + 'px');
      }
    }
  }

  function setMore(value) {
    more = value;
    if (more) view.setAttribute('data-hud-more', '1');
    else view.removeAttribute('data-hud-more');
    moreButton.textContent = more ? 'Fewer metrics' : 'More metrics';
  }

  let cueHome = null;

  // The turn cue docks inside the map column on mobile, above the mini-map, so the
  // distance and street name read as turn-by-turn navigation and can never overlap.
  function dockCue() {
    const cue = document.getElementById('route-cue');
    const nav = document.getElementById('route-nav');
    if (!cue || !nav) return;
    if (view.dataset.hud === 'mobile') {
      if (cue.parentElement !== nav) {
        cueHome = { parent: cue.parentElement, next: cue.nextSibling };
        nav.insertBefore(cue, nav.firstElementChild);
      }
    } else if (cueHome) {
      cueHome.parent.insertBefore(cue, cueHome.next);
      cueHome = null;
    }
  }

  function apply() {
    if (!view) return;
    view.dataset.hud = mode();
    view.style.setProperty('--hud-scale', String(state.scale / 100));
    setMore(more);
    dockCue();
    measure();
    syncControls();
  }

  /* Secondary metrics toggle inside the metrics panel. */
  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.id = 'hud-more';
  moreButton.textContent = 'More metrics';
  moreButton.addEventListener('click', () => {
    setMore(!more);
    persist();
    measure();
  });

  function mountMore() {
    const strip = document.getElementById('ride-readings');
    const stack = document.querySelector('.ride-readings-stack');
    if (!strip || !stack || moreButton.isConnected) return;
    // Lives in the column, directly under the metrics panel, so the panel's own scroll
    // area can never push it over the Watt Lock block.
    stack.insertBefore(moreButton, stack.querySelector('.ride-group-dock') ?? null);
    moreButton.textContent = more ? 'Fewer metrics' : 'More metrics';
  }

  /* Tap the mini-map to switch between following the rider and the whole route. */
  function bindMapTap() {
    const bind = (canvasId, overviewId) => {
      const canvas = document.getElementById(canvasId);
      const button = document.getElementById(overviewId);
      if (!canvas || !button) return;
      canvas.addEventListener('click', () => {
        if (view.dataset.hud !== 'mobile') return;
        button.click();
      });
    };
    bind('ride-map', 'ride-map-mode');
    bind('earth-mini', 'earth-mini-overview');
  }

  const layoutSelect = document.getElementById('hud-layout');
  const scaleInput = document.getElementById('hud-scale');
  const scaleValue = document.getElementById('hud-scale-value');

  function syncControls() {
    if (layoutSelect) layoutSelect.value = state.layout;
    if (scaleInput) scaleInput.value = String(state.scale);
    if (scaleValue) scaleValue.textContent = state.scale + '%';
    const note = document.getElementById('hud-layout-note');
    if (note) {
      const modeName = mode() === 'mobile' ? 'Mobile' : 'Desktop';
      note.textContent = state.layout === 'auto'
        ? 'Auto is using the ' + modeName + ' HUD for this screen.'
        : 'Forced ' + modeName + ' HUD.';
    }
  }

  layoutSelect?.addEventListener('change', () => {
    state.layout = layoutSelect.value;
    persist();
    apply();
  });

  scaleInput?.addEventListener('input', () => {
    state.scale = Math.min(120, Math.max(85, Number(scaleInput.value) || 100));
    persist();
    apply();
  });

  phone.addEventListener('change', apply);
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => setTimeout(apply, 120));
  document.addEventListener('fullscreenchange', () => setTimeout(apply, 60));
  window.addEventListener('load', apply);

  // Panel visibility changes with the ride mode; keep the stack measurement current.
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  for (const selector of ['#earth-hud', '#nav-map', '.ride-readings-stack', '#ride-group-dock', '.groups-hud', '#earth-guidance']) {
    const node = document.querySelector(selector);
    if (node && observer) observer.observe(node);
  }
  // Rotation on mobile Safari can change the viewport without a resize event, so the mode
  // is re-checked on a slow timer as well.
  setInterval(() => {
    if (!view) return;
    if (view.dataset.hud !== mode()) apply();
    else if (view.dataset.hud === 'mobile') measure();
  }, 600);

  mountMore();
  bindMapTap();
  apply();

  return { apply, state, mode };
})();
