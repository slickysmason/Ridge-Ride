'use strict';

/* Kennedy Space Center and Cape Canaveral, on the Space Coast horizon.
   Real places at their real coordinates:
   - the Vehicle Assembly Building (160 m tall, with its flag) and the Launch Control Center,
   - Launch Complex 39A with a rocket on the pad, its service tower and water tower,
   - Launch Complex 39B with its three 180 m lightning towers and catenary wires,
   - Space Launch Complexes 40 and 41 on the Cape,
   - the Visitor Complex: the rocket garden and the Atlantis building's full-size tank and boosters.
   Every few minutes a rocket launches from 39A: countdown, ignition, a pad cloud, a climb that
   pitches east over the Atlantic and a smoke trail that hangs in the sky. The rumble arrives as
   late as sound really would (about a minute from Titusville).

   Each site is drawn the way the Orlando skyline is: when it's further than a couple of kilometres
   away it is shrunk toward the camera by exactly the ratio of distances, so it looks the same size
   and in the same place but never falls outside the view distance. Far away it's drawn a little
   larger than life so it reads on the horizon, and faded into the haze. */
function createSpaceCenter(T) {
  const M_PER_DEG = 111195.08;
  const VIRTUAL = 2300;            // sites further than this are drawn at this distance, scaled
  const SHOW_WITHIN = 62000;       // metres from the rider
  const LAUNCH_WITHIN = 16000;     // launches start once you're within this of Pad 39A
  const box = new T.BoxGeometry(1, 1, 1), cylinder = new T.CylinderGeometry(1, 1, 1, 20), cone = new T.ConeGeometry(1, 1, 20);
  const sphere = new T.SphereGeometry(1, 18, 12);
  const mats = [];
  const mat = (color, props = {}) => {
    const m = new T.MeshLambertMaterial({ color, fog: false, ...props });
    m.userData.base = new T.Color(color);
    mats.push(m);
    return m;
  };
  const basic = (color, props = {}) => {
    const m = new T.MeshBasicMaterial({ color, fog: false, ...props });
    m.userData.glow = true;
    return m;
  };
  const concrete = mat(0xc9c6bd), white = mat(0xeef0ee), grey = mat(0x9aa1a6), dark = mat(0x2a2f35),
    steel = mat(0x6f777e), rust = mat(0x8c5a3c), orange = mat(0xc8692c), black = mat(0x15181b), pad = mat(0xb8b3a6),
    glassMat = mat(0x5f7d93);
  const beacon = basic(0xff2a1a);

  function canvasTexture(w, h, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    paint(canvas.getContext('2d'), w, h);
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  function flag(ctx, x, y, w, h) {
    for (let i = 0; i < 13; i++) { ctx.fillStyle = i % 2 ? '#f4f4f2' : '#b22234'; ctx.fillRect(x, y + i * h / 13, w, h / 13 + .5); }
    ctx.fillStyle = '#3c3b6e'; ctx.fillRect(x, y, w * .4, h * 7 / 13);
    ctx.fillStyle = '#f4f4f2';
    for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++)
      ctx.fillRect(x + w * .4 * ((c + (r % 2 ? 1 : .5)) / 6.2), y + h * 7 / 13 * ((r + .6) / 9.6), w * .012, h * .016);
  }
  // VAB sides: white-grey panels, the tall high-bay doors, and the flag on the south face.
  const vabSide = (withFlag, doors) => canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d9dbd8'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { ctx.fillStyle = y % 16 ? '#d2d4d1' : '#dfe1de'; ctx.fillRect(0, y, w, 4); }
    ctx.fillStyle = '#c4c7c5';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 2, h);
    if (doors) for (const x of [.22, .62]) {
      ctx.fillStyle = '#7d8489'; ctx.fillRect(w * x, h * .02, w * .16, h * .98);
      ctx.fillStyle = '#6c7378';
      for (let y = h * .02; y < h; y += h / 14) ctx.fillRect(w * x, y, w * .16, 2);
    }
    if (withFlag) flag(ctx, w * .08, h * .12, w * .34, h * .21);
    ctx.fillStyle = '#2b3138'; ctx.fillRect(0, h - 10, w, 10);
  });
  const lccTexture = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e4e4e0'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4a5866';
    for (let row = 0; row < 4; row++) for (let x = 6; x < w - 6; x += 9) ctx.fillRect(x, 8 + row * 14, 6, 7);
  });

  // ---------- Building blocks ----------
  function add(group, geometry, material, x, y, z, sx, sy, sz, ry = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.rotation.y = ry;
    group.add(mesh);
    return mesh;
  }
  // Lattice towers as one instanced mesh per site: legs, rings and X-bracing.
  function latticeBuilder() {
    const struts = [];
    // Struts are drawn a little heavier than life so towers still read from kilometres away.
    const strut = (a, b, thick) => struts.push([a, b, thick * 2.2]);
    return {
      tower(x, z, height, base, top, thick = .9) {
        const half = y => (base + (top - base) * (y / height)) / 2;
        const corner = (i, y) => { const s = half(y), a = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i]; return new T.Vector3(x + a[0] * s, y, z + a[1] * s); };
        const step = Math.max(6, base * .9);
        for (let i = 0; i < 4; i++) strut(corner(i, 0), corner(i, height), thick * 1.6);
        for (let y = 0; y < height - .1; y += step) {
          const y2 = Math.min(height, y + step);
          for (let i = 0; i < 4; i++) {
            strut(corner(i, y2), corner((i + 1) % 4, y2), thick);
            strut(corner(i, y), corner((i + 1) % 4, y2), thick * .7);
          }
        }
      },
      line(a, b, thick) { strut(a, b, thick); },
      build(group, material) {
        const mesh = new T.InstancedMesh(box, material, struts.length);
        const m = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), dir = new T.Vector3(), mid = new T.Vector3(), s = new T.Vector3();
        struts.forEach(([a, b, thick], i) => {
          dir.subVectors(b, a); const len = dir.length(); dir.normalize();
          q.setFromUnitVectors(up, dir); mid.addVectors(a, b).multiplyScalar(.5); s.set(thick, len, thick);
          m.compose(mid, q, s); mesh.setMatrixAt(i, m);
        });
        mesh.frustumCulled = false;
        group.add(mesh);
        return mesh;
      }
    };
  }
  // A generic launcher: white core, black interstage, white upper stage and fairing.
  function rocket(height = 70, radius = 1.85, booster = false) {
    const g = new T.Group();
    const core = height * .62;
    add(g, cylinder, white, 0, core / 2, 0, radius, core, radius);
    add(g, cylinder, black, 0, core + 2.5, 0, radius, 5, radius);
    add(g, cylinder, white, 0, core + 5 + height * .1, 0, radius, height * .2, radius);
    add(g, cylinder, white, 0, core + 5 + height * .2 + height * .06, 0, radius * 1.4, height * .12, radius * 1.4);
    add(g, cone, white, 0, height + 2, 0, radius * 1.4, height * .1, radius * 1.4);
    add(g, cylinder, dark, 0, -1, 0, radius * .9, 2, radius * .9);
    if (booster) for (const side of [-1, 1]) {
      add(g, cylinder, white, side * radius * 1.9, height * .25, 0, radius * .55, height * .5, radius * .55);
      add(g, cone, white, side * radius * 1.9, height * .5 + 2, 0, radius * .55, 4, radius * .55);
    }
    return g;
  }

  // ---------- The sites ----------
  const sites = [];
  function site(name, lat, lon, build) {
    const group = new T.Group();
    group.name = name;
    const beacons = [];
    build(group, beacons);
    sites.push({ name, lat, lon, group, beacons });
    return sites.at(-1);
  }

  // Vehicle Assembly Building and Launch Control Center.
  site('Vehicle Assembly Building', 28.5862, -80.6513, (g, beacons) => {
    const flagSide = new T.MeshLambertMaterial({ map: vabSide(true, false), fog: false });
    const doorSide = new T.MeshLambertMaterial({ map: vabSide(false, true), fog: false });
    const plain = new T.MeshLambertMaterial({ map: vabSide(false, false), fog: false });
    const roof = mat(0xb9bcbb);
    for (const m of [flagSide, doorSide, plain]) { m.userData.base = new T.Color(0xffffff); mats.push(m); }
    // Box faces: +x east (doors), -x west (doors), +y roof, -y floor, +z south (flag), -z north.
    const high = new T.Mesh(box, [doorSide, doorSide, roof, roof, flagSide, plain]);
    high.scale.set(158, 160, 218); high.position.set(0, 80, 0);
    g.add(high);
    // Low bay on the south side.
    add(g, box, white, -10, 32, 150, 135, 64, 90);
    add(g, box, roof, -10, 64.5, 150, 135, 1, 90);
    // Launch Control Center, south-east of the VAB, with its window band.
    const lcc = new T.Mesh(box, new T.MeshLambertMaterial({ map: lccTexture, fog: false }));
    lcc.material.userData.base = new T.Color(0xffffff); mats.push(lcc.material);
    lcc.scale.set(115, 24, 55); lcc.position.set(140, 12, 230); g.add(lcc);
    for (const [x, z] of [[-79, -109], [79, -109], [79, 109], [-79, 109]]) beacons.push(add(g, sphere, beacon, x, 162, z, 1.6, 1.6, 1.6));
  });

  // Launch Complex 39A: pad, service tower with lightning mast, water tower, rocket.
  let launchRocket = null, padSite = null;
  padSite = site('Launch Complex 39A', 28.6082, -80.6041, (g, beacons) => {
    add(g, cylinder, pad, 0, 6, 0, 120, 12, 120);
    add(g, box, dark, 0, 7, 40, 18, 12.2, 60);            // flame trench opening
    const lattice = latticeBuilder();
    lattice.tower(-24, 0, 106, 12, 9, 1.1);
    add(g, box, rust, -24, 53, 0, 7, 106, 7);          // the tower's enclosed core
    lattice.line(new T.Vector3(-24, 118, 0), new T.Vector3(-24, 150, 0), 1.2);   // lightning mast
    for (const y of [40, 62, 84]) lattice.line(new T.Vector3(-18, y + 12, 0), new T.Vector3(-3, y + 12, 0), 1.6);  // access arms
    lattice.build(g, steel);
    add(g, box, rust, -24, 119, 0, 10, 2, 10);
    beacons.push(add(g, sphere, beacon, -24, 151, 0, 1.4, 1.4, 1.4));
    // Water tower: the big sphere on legs beside the pad.
    add(g, sphere, white, 180, 88, -120, 14, 12, 14);
    const legs = latticeBuilder();
    for (const [dx, dz] of [[-9, -9], [9, -9], [9, 9], [-9, 9]]) legs.line(new T.Vector3(180 + dx, 0, -120 + dz), new T.Vector3(180 + dx * .4, 80, -120 + dz * .4), 1.4);
    legs.build(g, steel);
    launchRocket = rocket(70, 1.85, false);
    launchRocket.position.set(0, 12, 0);
    g.add(launchRocket);
  });

  // Launch Complex 39B: three lightning towers with wires, and the mobile launcher tower.
  site('Launch Complex 39B', 28.6272, -80.6209, (g, beacons) => {
    add(g, cylinder, pad, 0, 6, 0, 110, 12, 110);
    const lattice = latticeBuilder();
    const towers = [[0, -170], [148, 85], [-148, 85]];
    for (const [x, z] of towers) {
      lattice.tower(x, z, 180, 7, 4, .8);
      beacons.push(add(g, sphere, beacon, x, 182, z, 1.5, 1.5, 1.5));
    }
    // Catenary wires: each tower top to the next, sagging toward the pad.
    for (let i = 0; i < 3; i++) {
      const [ax, az] = towers[i], [bx, bz] = towers[(i + 1) % 3];
      let prev = new T.Vector3(ax, 178, az);
      for (let k = 1; k <= 10; k++) {
        const t = k / 10, sag = Math.sin(t * Math.PI) * 38;
        const next = new T.Vector3(ax + (bx - ax) * t, 178 - sag, az + (bz - az) * t);
        lattice.line(prev, next, .35); prev = next;
      }
    }
    lattice.tower(-30, 0, 110, 12, 10, 1);
    lattice.build(g, steel);
    add(g, box, grey, -30, 55, 0, 8, 110, 8);
    add(g, box, grey, 0, 14, 0, 50, 8, 40);   // mobile launcher platform
  });

  // Space Launch Complex 41 (the tall white integration building) and 40 on the Cape.
  site('Space Launch Complex 41', 28.5834, -80.5829, (g, beacons) => {
    add(g, cylinder, pad, 0, 3, 0, 70, 6, 70);
    add(g, box, white, -40, 45, -260, 50, 90, 40);
    add(g, box, grey, -40, 90.5, -260, 50, 1, 40);
    const lattice = latticeBuilder();
    for (const [x, z] of [[-60, -60], [60, -60], [60, 60], [-60, 60]]) {
      lattice.tower(x, z, 100, 4, 2.5, .6);
      beacons.push(add(g, sphere, beacon, x, 101, z, 1.2, 1.2, 1.2));
    }
    lattice.build(g, steel);
  });
  site('Space Launch Complex 40', 28.5620, -80.5772, (g, beacons) => {
    add(g, cylinder, pad, 0, 3, 0, 70, 6, 70);
    const lattice = latticeBuilder();
    lattice.tower(-20, 0, 85, 10, 8, .9);
    for (const [x, z] of [[-70, -70], [70, -70], [70, 70], [-70, 70]]) {
      lattice.tower(x, z, 110, 4, 2.5, .6);
      beacons.push(add(g, sphere, beacon, x, 111, z, 1.2, 1.2, 1.2));
    }
    lattice.build(g, steel);
    const r = rocket(68, 1.85, false); r.position.set(0, 6, 0); g.add(r);
  });

  // Visitor Complex: the rocket garden and Atlantis with its tank and boosters standing at the door.
  site('Kennedy Space Center Visitor Complex', 28.5236, -80.6820, g => {
    const heights = [21, 25, 28, 30, 34, 26, 22, 36];
    heights.forEach((h, i) => {
      const r = rocket(h, .9 + (i % 3) * .3, i === 7);
      r.position.set(-60 + (i % 4) * 16, 0, -40 + Math.floor(i / 4) * 18);
      g.add(r);
    });
    // Atlantis building: tilted, layered and orange-red, with the external tank and two boosters.
    add(g, box, mat(0xb4452e), 90, 14, 40, 95, 28, 55, .25);
    add(g, box, mat(0x2d3b4a), 90, 30, 40, 70, 6, 40, .25);
    add(g, cylinder, orange, 40, 23.5, 82, 4.2, 47, 4.2);
    add(g, cone, orange, 40, 49, 82, 4.2, 6, 4.2);
    for (const side of [-1, 1]) {
      add(g, cylinder, white, 40 + side * 7.5, 22.5, 82, 1.9, 45, 1.9);
      add(g, cone, white, 40 + side * 7.5, 47, 82, 1.9, 4, 1.9);
      add(g, cone, dark, 40 + side * 7.5, -1, 82, 2.4, 3, 2.4);
    }
    // Entrance buildings.
    add(g, box, white, 10, 6, -10, 70, 12, 30);
    add(g, box, glassMat, 10, 6, 5.2, 66, 9, .6);
  });

  // ---------- Launch: plume, glow, smoke ----------
  const flame = new T.Mesh(cone, basic(0xffd08a, { transparent: true, opacity: .92, blending: T.AdditiveBlending, depthWrite: false }));
  flame.rotation.x = Math.PI;
  const glow = new T.Sprite(new T.SpriteMaterial({ map: radial('rgba(255,235,180,1)', 'rgba(255,140,40,.55)', 'rgba(255,120,40,0)'), color: 0xffffff,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  launchRocket.add(flame); launchRocket.add(glow);
  flame.visible = glow.visible = false;
  const smokeMap = radial('rgba(255,255,255,.95)', 'rgba(235,236,238,.55)', 'rgba(230,232,235,0)');
  const smoke = [];
  for (let i = 0; i < 170; i++) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: smokeMap, color: 0xf2f2f0, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    s.visible = false; s.userData = { born: 0, size: 1, grow: 1, life: 1 };
    padSite.group.add(s); smoke.push(s);
  }
  let smokeIndex = 0;
  function puff(x, y, z, size, grow, life, now) {
    const s = smoke[smokeIndex++ % smoke.length];
    s.position.set(x, y, z); s.visible = true;
    s.userData = { born: now, size, grow, life };
  }
  function radial(a, b, c) {
    return canvasTexture(128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, a); g.addColorStop(.35, b); g.addColorStop(1, c);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    });
  }

  // Launch schedule in ride seconds: first about 90 s after you come within range, then every 8 min.
  const CYCLE = 480, FIRST = 40;
  let clockStart = null, lastPuff = 0, audio = null, rumbleAt = null, lastToast = '';
  function toast(text) {
    let el = document.getElementById('launch-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'launch-toast'; el.className = 'launch-toast'; el.setAttribute('role', 'status');
      (document.querySelector('#ride-screen .view') ?? document.body).append(el);
    }
    if (text !== lastToast) { el.textContent = text; lastToast = text; }
    el.hidden = !text;
  }
  function rumble(volume) {
    try {
      let settings = {};
      try { settings = JSON.parse(localStorage.getItem('ridge-ride-settings-v2')) ?? {}; } catch {}
      if (settings.rideAudio === false) return;
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const seconds = 14, rate = audio.sampleRate, buffer = audio.createBuffer(1, rate * seconds, rate), data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.2; }
      const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
      source.buffer = buffer; filter.type = 'lowpass'; filter.frequency.value = 160;
      const t = audio.currentTime;
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(volume, t + 2.5);
      gain.gain.setValueAtTime(volume, t + 7); gain.gain.linearRampToValueAtTime(0, t + seconds);
      source.connect(filter).connect(gain).connect(audio.destination); source.start();
    } catch {}
  }

  function launchState(clock) {
    const t = clock - FIRST;
    if (t < -12) return { phase: 'idle' };
    const cycleT = ((t % CYCLE) + CYCLE) % CYCLE;
    const index = Math.floor(t / CYCLE);
    if (t < 0) return { phase: 'count', left: Math.ceil(-t), index: 0 };
    if (cycleT > CYCLE - 12) return { phase: 'count', left: Math.ceil(CYCLE - cycleT), index: index + 1 };
    return { phase: cycleT < 170 ? 'flight' : 'after', t: cycleT, index };
  }

  const tmp = new T.Vector3(), focusPoint = new T.Vector3(), padPoint = new T.Vector3(), camPoint = new T.Vector3();
  let focus = null;
  function liveFrame(text) {
    let el = document.getElementById('launch-cam');
    if (!el) {
      el = document.createElement('div');
      el.id = 'launch-cam'; el.className = 'launch-cam'; el.hidden = true;
      el.innerHTML = '<span class="launch-cam-live">● LIVE</span><span class="launch-cam-label"></span>';
      (document.querySelector('#ride-screen .view') ?? document.body).append(el);
    }
    el.querySelector('.launch-cam-label').textContent = text;
  }
  return {
    sites,
    /* While a rocket is in the air: where to point the live launch camera and how far to zoom. */
    launchFocus() { return focus; },
    /* camera: the live camera; root: the rider's position; latlon(x,z) gives real coordinates;
       ground(x,z) the terrain height there (or null); clock: seconds since the ride started. */
    update(scene, camera, root, latlon, night, fogColor, ground, clock) {
      const here = latlon ? latlon(camera.position.x, camera.position.z) : null;
      const cosLat = Math.cos((here?.latitude ?? 28.6) * Math.PI / 180);
      let nearest = Infinity;
      for (const s of sites) {
        if (!here) { s.group.visible = false; continue; }
        const east = (s.lon - here.longitude) * M_PER_DEG * cosLat, north = (s.lat - here.latitude) * M_PER_DEG;
        const real = Math.hypot(east, north);
        s.real = real;
        if (real > SHOW_WITHIN) { s.group.visible = false; continue; }
        nearest = Math.min(nearest, real);
        if (s.group.parent !== scene) scene.add(s.group);
        s.group.visible = true;
        const shrink = Math.min(1, VIRTUAL / real);
        const enlarge = 1 + 2.5 * Math.min(1, Math.max(0, (real - 1500) / 8000));
        const baseY = shrink === 1 && ground ? ground(camera.position.x + east, camera.position.z - north) ?? root.y : root.y - 1.2;
        tmp.set(camera.position.x + east, baseY, camera.position.z - north);
        s.group.position.copy(camera.position).addScaledVector(tmp.sub(camera.position), shrink);
        s.group.scale.setScalar(shrink * enlarge);
        // Haze: further sites fade toward the sky colour; lights glow at night.
        s.haze = Math.min(.68, real / 40000) * (night ? .55 : 1);
        for (const b of s.beacons) b.visible = night || (clock % 2) < 1;
      }
      for (const m of mats) {
        if (!m.userData.base) continue;
        const haze = .25 + Math.min(.4, (nearest === Infinity ? 0 : nearest) / 60000);
        m.color.copy(m.userData.base);
        if (fogColor) m.color.lerp(fogColor, night ? haze * .5 : haze);
        if (night) m.color.multiplyScalar(.35);
      }
      // ---------- Launch ----------
      if (!here || nearest > SHOW_WITHIN) { toast(''); clockStart = null; focus = null; return; }
      // Launches only happen once you're getting close to the Space Center (about 10 miles from the
      // pad), so you see the rocket go up over the trees ahead rather than as a far-off speck.
      const padRange = padSite.real ?? Infinity;
      if (padRange < LAUNCH_WITHIN) clockStart ??= clock;
      else if (padRange > LAUNCH_WITHIN * 1.4) clockStart = null;
      const state = clockStart === null ? { phase: 'idle' } : launchState(clock - clockStart);
      const now = clock;
      const padReal = padSite.real ?? 30000;
      if (state.phase === 'count') toast('🚀 Launch from Pad 39A in ' + state.left + '…');
      else if (state.phase === 'flight' && state.t < 9) toast('🚀 Liftoff from Pad 39A!');
      else if (state.phase === 'flight' && rumbleAt !== null && now < rumbleAt + 6 && now >= rumbleAt) toast('🔊 Here comes the rumble…');
      else toast('');
      if (state.phase === 'flight') {
        const t = state.t;
        if (state.index !== launchRocket.userData.flight) {
          launchRocket.userData.flight = state.index;
          rumbleAt = now + padReal / 343;      // sound travels about 343 m a second
          launchRocket.userData.rumbled = false;
        }
        if (!launchRocket.userData.rumbled && now >= rumbleAt) {
          launchRocket.userData.rumbled = true;
          rumble(Math.max(.05, Math.min(.9, 9000 / padReal)));
        }
        const climb = t < 2 ? 0 : .5 * 5.5 * (t - 2) ** 2;
        const downrange = t < 18 ? 0 : 1.6 * (t - 18) ** 2;
        const pitch = Math.min(1.1, Math.max(0, (t - 18) / 80));
        launchRocket.visible = t < 165;
        launchRocket.position.set(downrange, 12 + climb, 0);
        launchRocket.rotation.z = -pitch;
        flame.visible = glow.visible = true;
        // Live camera: hold on the pad at first, then follow the rocket up, zooming out as the
        // trail grows. Field of view in degrees, from where you are.
        if (t < 150) {
          // The broadcast camera: on a tower a couple of kilometres west of the pad, looking at the
          // rocket and widening as it climbs. It sits in the pad's own (scaled) space, so it sees
          // the pad exactly as it would from there.
          launchRocket.getWorldPosition(focusPoint);
          camPoint.set(-2100, 140, 900);
          padSite.group.localToWorld(camPoint);
          const fov = Math.min(34, 4.2 + t * .42);
          if (t < 4) { padSite.group.getWorldPosition(padPoint); padPoint.y = focusPoint.y; focusPoint.lerp(padPoint, .2); }
          // No picture-in-picture camera: you watch the launch from the road, as you would for real.
          focus = null;
        } else focus = null;
        const power = Math.min(1, t / 1.5);
        flame.scale.set(3.2, 18 + 30 * power + Math.sin(now * 40) * 2, 3.2);
        flame.position.set(0, -9 - 15 * power, 0);
        const glowSize = (22 + 40 * power) * (night ? 1.8 : 1);
        glow.scale.set(glowSize, glowSize, 1); glow.position.set(0, -14, 0);
        // Smoke: a billowing pad cloud first, then a trail left along the climb.
        if (now - lastPuff > .12) {
          lastPuff = now;
          if (t < 16) {
            for (let k = 0; k < 2; k++) {
              const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 60 * Math.min(1, t / 6);
              puff(Math.cos(a) * r * 2, 20 + Math.random() * 30, Math.sin(a) * r * 2, 120, 22, 170, now);
            }
          }
          if (t > 1.5 && t < 165) {
            const lift = launchRocket.position;
            puff(lift.x - Math.sin(pitch) * 40, lift.y - Math.cos(pitch) * 40, 0, 70 + t * 2.2, 3 + t * .12, 280, now);
          }
        }
      } else {
        focus = null;
        flame.visible = glow.visible = false;
        launchRocket.visible = true;
        launchRocket.position.set(0, 12, 0); launchRocket.rotation.z = 0;
      }
      for (const s of smoke) {
        if (!s.visible) continue;
        const age = now - s.userData.born;
        if (age > s.userData.life || age < 0) { s.visible = false; continue; }
        const size = s.userData.size + s.userData.grow * age;
        s.scale.set(size, size, 1);
        s.material.opacity = Math.min(.9, age * 2) * (1 - age / s.userData.life) * (night ? .6 : .95);
        s.position.y += .02 * s.userData.grow;
      }
    }
  };
}
