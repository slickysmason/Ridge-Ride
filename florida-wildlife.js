'use strict';

/* Central Florida wildlife along a ridden route, with natural behaviour instead of animals that
   follow the rider around.

   Encounters are fixed places along the route (the same on every ride), spaced a few hundred
   metres to a kilometre apart, and only built while you are near them:
   - White-tailed deer, 1-3, out in the field 22-55 m from the road. They graze, lift their heads
     and watch you as you come close, and some bound away with their white tails up.
   - Sandhill cranes in pairs on the lawns 9-20 m from the road, walking slowly and pecking.
   - Wild turkeys, a small flock at the field edge; sometimes a tom with his tail fanned.
   - Turkey vultures soaring in a thermal 50-110 m up, wings in a shallow V, barely flapping.
   - At lakes: a great blue heron standing motionless at the shore, an egret, a few white ibis
     probing the mud, and an alligator basking on the bank.
   - Fly-overs: an egret or heron crossing the road ahead with slow wingbeats, or a few crows.

   env: { at(distance) -> {x,y,z,yaw}, ground(x,z), length, water: [[from,to],...] (lake crossings),
          skip(distance) -> true where nothing should stand (bridges) } */
function createFloridaWildlife(T, env) {
  const W = globalThis.RidgeWildlife;
  const root = new T.Group();
  root.name = 'Seminole wildlife';
  if (!W) return { group: root, update() {} };

  /* ---------------- Deterministic random ---------------- */
  let seed = 9187;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = list => list[Math.floor(rand() * list.length)];

  /* ---------------- Encounter plan along the route ---------------- */
  const length = env.length ?? 60000;
  const sites = [];
  for (let d = 260; d < length - 100; d += 380 + rand() * 520) {
    if (env.skip?.(d)) continue;
    const roll = rand();
    const type = roll < .27 ? 'deer' : roll < .47 ? 'cranes' : roll < .62 ? 'turkeys' : roll < .8 ? 'flyover' : 'crows';
    sites.push({ type, d, side: rand() < .5 ? -1 : 1, seed: Math.floor(rand() * 1e6), live: null });
  }
  for (let d = 900; d < length; d += 1800 + rand() * 1600) sites.push({ type: 'vultures', d, side: rand() < .5 ? -1 : 1, seed: Math.floor(rand() * 1e6), live: null });
  for (const [from, to] of env.water ?? []) {
    // Shoreline views get one group in the middle; long crossings get one at each shore.
    const spots = to - from < 400 ? [(from + to) / 2] : [from - 30, to + 30];
    for (const d of spots) if (d > 0 && d < length) sites.push({ type: 'lake', d, side: 0, seed: Math.floor(rand() * 1e6), live: null });
  }
  sites.sort((a, b) => a.d - b.d);

  /* ---------------- Helpers ---------------- */
  function place(d, lateral) {
    const m = env.at(Math.max(0, Math.min(length, d)));
    const x = m.x + Math.cos(m.yaw) * lateral, z = m.z - Math.sin(m.yaw) * lateral;
    return { x, z, y: env.ground(x, z), yaw: m.yaw };
  }
  // On the shore, not in the lake: step in toward the road until the ground is near road level.
  function shore(d, lateral) {
    const road = env.at(Math.max(0, Math.min(length, d))).y;
    let p = place(d, lateral);
    for (let k = 0; k < 12 && Number.isFinite(road) && p.y < road - .7 && Math.abs(lateral) > 4; k++) {
      lateral -= Math.sign(lateral) * 1.2;
      p = place(d, lateral);
    }
    return p;
  }
  const angleTo = (from, x, z) => Math.atan2(x - from.position.x, z - from.position.z);
  const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const lean = (current, target, rate, dt) => current + Math.max(-rate * dt, Math.min(rate * dt, wrap(target - current)));
  function standOn(animal) { animal.position.y = env.ground(animal.position.x, animal.position.z); }

  /* ---------------- Building an encounter ---------------- */
  function animal(model, x, z, yaw, extra = {}) {
    model.position.set(x, env.ground(x, z), z);
    model.rotation.y = yaw;
    root.add(model);
    return { model, mode: 'feed', timer: 1 + rand() * 4, phase: rand() * 10, walk: 0, tx: x, tz: z, ...extra };
  }
  function build(site) {
    seed = site.seed;
    const live = { animals: [], fliers: [], started: false };
    // In town: use the other side of the road if this one is built up, or skip the spot.
    const reach = { deer: 26, cranes: 11, turkeys: 14 }[site.type];
    if (reach && env.blocked) {
      const open = s => { const p = place(site.d, s * reach); return !env.blocked(p.x, p.z, site.type); };
      if (!open(site.side)) { if (open(-site.side)) site.side = -site.side; else return live; }
    }
    const { d, side } = site;
    if (site.type === 'deer') {
      const count = 1 + Math.floor(rand() * 3), base = place(d, side * (16 + rand() * 18));
      for (let k = 0; k < count; k++) {
        const x = base.x + (rand() - .5) * 8, z = base.z + (rand() - .5) * 8;
        live.animals.push(animal(W.deer({ antlers: k === 0 && rand() < .6 }), x, z, rand() * Math.PI * 2, { species: 'deer', spooked: rand() < .55 }));
      }
    } else if (site.type === 'cranes') {
      const base = place(d, side * (7 + rand() * 7));
      for (let k = 0; k < 2; k++)
        live.animals.push(animal(W.crane(), base.x + k * 1.6, base.z + (rand() - .5) * 1.5, rand() * Math.PI * 2, { species: 'crane' }));
    } else if (site.type === 'turkeys') {
      const base = place(d, side * (9 + rand() * 9)), count = 3 + Math.floor(rand() * 4);
      for (let k = 0; k < count; k++)
        live.animals.push(animal(W.turkey({ tom: k === 0 && rand() < .5 }), base.x + (rand() - .5) * 7, base.z + (rand() - .5) * 7, rand() * Math.PI * 2, { species: 'turkey' }));
    } else if (site.type === 'lake') {
      // The water is on whichever side the ground drops away.
      if (!site.side) {
        const left = place(d, -24), right = place(d, 24);
        site.side = right.y < left.y ? 1 : -1;
      }
      const side2 = site.side;
      // Where the water is known (site.lateral), stand at its edge; otherwise near the road and step in.
      const reach = site.lateral ? () => site.lateral : extra => extra + rand() * 4;
      const shoreSpot = shore(d, side2 * reach(9));
      live.animals.push(animal(W.heron(), shoreSpot.x, shoreSpot.z, shoreSpot.yaw + side2 * Math.PI / 2 + (rand() - .5), { species: 'heron', mode: 'still', timer: 6 + rand() * 8 }));
      const egretSpot = shore(d + 9, side2 * reach(11));
      live.animals.push(animal(W.egretStanding(), egretSpot.x, egretSpot.z, rand() * Math.PI * 2, { species: 'egret', mode: 'still', timer: 4 + rand() * 6 }));
      const ibisSpot = shore(d - 10, side2 * reach(8));
      for (let k = 0; k < 3 + Math.floor(rand() * 3); k++)
        live.animals.push(animal(W.ibis(), ibisSpot.x + (rand() - .5) * 4, ibisSpot.z + (rand() - .5) * 4, rand() * Math.PI * 2, { species: 'ibis' }));
      const gatorSpot = shore(d + 22, side2 * reach(9));
      const gator = W.alligator();
      gator.position.set(gatorSpot.x, env.ground(gatorSpot.x, gatorSpot.z) - .04, gatorSpot.z);
      gator.rotation.y = gatorSpot.yaw + side2 * (Math.PI / 2 + .4);
      root.add(gator);
      live.animals.push({ model: gator, species: 'gator', mode: 'bask' });
    } else if (site.type === 'vultures') {
      const centre = place(d, side * (90 + rand() * 120)), count = 3 + Math.floor(rand() * 4);
      for (let k = 0; k < count; k++) {
        const model = W.vulture();
        model.scale.setScalar(1.25);
        root.add(model);
        live.fliers.push({ model, kind: 'soar', cx: centre.x, cz: centre.z, base: centre.y, radius: 22 + rand() * 26, height: 50 + rand() * 60,
          speed: (.13 + rand() * .07) * (rand() < .5 ? 1 : -1), angle: rand() * Math.PI * 2, phase: rand() * 10 });
      }
    } else if (site.type === 'flyover' || site.type === 'crows') {
      const big = site.type === 'flyover';
      const count = big ? 1 + Math.floor(rand() * 2) : 3 + Math.floor(rand() * 4);
      const heron = big && rand() < .4;
      for (let k = 0; k < count; k++) {
        const model = big ? (heron ? W.heronFlying() : W.egret()) : W.bird();
        model.scale.setScalar(big ? 1.5 : 1.2);
        model.visible = false;
        root.add(model);
        live.fliers.push({ model, kind: big ? 'glide' : 'crow', offset: k, lag: k * (big ? 1.4 : .35) + rand() * .3,
          height: big ? 5 + rand() * 4 : 7 + rand() * 5, speed: big ? 6 : 10, spread: (rand() - .5) * 6, t: -1 });
      }
    }
    return live;
  }
  function release(site) {
    for (const a of site.live.animals) root.remove(a.model);
    for (const f of site.live.fliers) root.remove(f.model);
    site.live = null;
  }

  /* ---------------- Behaviour ---------------- */
  function legsWalk(a, rate, swing) {
    const legs = a.model.userData.legs;
    if (!legs) return;
    for (let i = 0; i < legs.length; i++) {
      const phase = legs.length === 4 ? ((i === 0 || i === 3) ? a.walk : a.walk + Math.PI) : (i ? a.walk + Math.PI : a.walk);
      legs[i].rotation.x = rate ? Math.sin(phase) * swing : legs[i].rotation.x * .85;
    }
  }
  function lookAt(a, x, z, dt) {
    // Turn the head (and neck for birds) toward the rider, within what a neck can do.
    const head = a.model.userData.neck ?? a.model.userData.head;
    if (!head) return;
    const want = Math.max(-1.2, Math.min(1.2, wrap(angleTo(a.model, x, z) - a.model.rotation.y)));
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 3);
  }
  function headDown(a, target, dt) {
    const neck = a.model.userData.neck;
    if (neck) neck.rotation.x += (target - neck.rotation.x) * Math.min(1, dt * 2.5);
  }
  function wander(a, radius, keepOut, rider) {
    // Pick a nearby spot, never closer to the road than keepOut metres.
    for (let tries = 0; tries < 4; tries++) {
      const angle = rand() * Math.PI * 2, step = 1 + rand() * radius;
      const x = a.model.position.x + Math.sin(angle) * step, z = a.model.position.z + Math.cos(angle) * step;
      if (Math.hypot(x - rider.x, z - rider.z) < keepOut * .5) continue;
      a.tx = x; a.tz = z;
      a.mode = 'walk';
      a.timer = 3 + rand() * 4;
      return;
    }
    a.timer = 2;
  }
  function move(a, speed, turnRate, dt) {
    const dx = a.tx - a.model.position.x, dz = a.tz - a.model.position.z, gap = Math.hypot(dx, dz);
    if (gap < .3) return true;
    a.model.rotation.y = lean(a.model.rotation.y, Math.atan2(dx, dz), turnRate, dt);
    const facing = Math.cos(wrap(Math.atan2(dx, dz) - a.model.rotation.y));
    const step = Math.min(gap, speed * dt * Math.max(.2, facing));
    a.model.position.x += Math.sin(a.model.rotation.y) * step;
    a.model.position.z += Math.cos(a.model.rotation.y) * step;
    standOn(a.model);
    return false;
  }

  function updateGrazer(a, rider, dt, time) {
    const near = Math.hypot(a.model.position.x - rider.x, a.model.position.z - rider.z);
    const deer = a.species === 'deer', turkey = a.species === 'turkey', crane = a.species === 'crane';
    const watchAt = deer ? 55 : turkey ? 26 : 20, fleeAt = deer ? 24 : turkey ? 11 : 0;
    if (a.mode === 'flee') {
      // Bounding away from the road, tail flagged up.
      a.timer -= dt;
      a.walk += dt * 9;
      const done = move(a, 8.5, 4, dt);
      const legs = a.model.userData.legs;
      if (legs) legs.forEach((leg, i) => { leg.rotation.x = Math.sin(a.walk + (i < 2 ? 0 : Math.PI * .8)) * .9; });
      a.model.position.y += Math.max(0, Math.sin(a.walk)) * .45;
      a.model.rotation.x = Math.sin(a.walk) * .12;
      if (a.model.userData.tail) a.model.userData.tail.rotation.x = -1.3;
      headDown(a, -.25, dt);
      if (done || a.timer <= 0) { a.mode = 'alert'; a.timer = 4 + rand() * 4; a.model.rotation.x = 0; }
      return;
    }
    if (a.model.userData.tail) a.model.userData.tail.rotation.x *= .9;
    if (fleeAt && near < fleeAt && (a.spooked || turkey) && a.mode !== 'alert') {
      // Run (deer) or hurry (turkeys) directly away from the rider.
      const away = Math.atan2(a.model.position.x - rider.x, a.model.position.z - rider.z);
      const dist = deer ? 30 + rand() * 15 : 8 + rand() * 5;
      a.tx = a.model.position.x + Math.sin(away) * dist; a.tz = a.model.position.z + Math.cos(away) * dist;
      if (deer) { a.mode = 'flee'; a.timer = 5; return; }
      a.mode = 'walk'; a.timer = 4; a.hurry = true;
    }
    if (near < watchAt && a.mode !== 'walk') a.mode = 'alert';
    if (a.mode === 'alert') {
      headDown(a, crane ? -.1 : -.15, dt);
      lookAt(a, rider.x, rider.z, dt);
      legsWalk(a, 0, 0);
      a.timer -= dt;
      if (near > watchAt + 10 && a.timer <= 0) { a.mode = 'feed'; a.timer = 3 + rand() * 5; }
      return;
    }
    const head = a.model.userData.neck ?? a.model.userData.head;
    if (head) head.rotation.y *= .95;
    if (a.mode === 'walk') {
      a.timer -= dt;
      const speed = deer ? .9 : crane ? .45 : a.hurry ? 2.2 : .6;
      a.walk += dt * (deer ? 6 : crane ? 5 : a.hurry ? 12 : 8);
      legsWalk(a, 1, deer ? .4 : .5);
      // Birds bob their heads as they walk.
      if (!deer && a.model.userData.neck) a.model.userData.neck.rotation.x = .15 + Math.sin(a.walk * 2) * .12;
      if (move(a, speed, 2.5, dt) || a.timer <= 0) { a.mode = 'feed'; a.hurry = false; a.timer = 3 + rand() * 6; }
      return;
    }
    // Feeding: head down, the occasional look up, then a few steps.
    legsWalk(a, 0, 0);
    const peck = deer ? 2.25 + Math.sin(time * .8 + a.phase) * .06 : crane ? 1.9 + Math.max(0, Math.sin(time * 3 + a.phase)) * .3 : 1.6 + Math.max(0, Math.sin(time * 5 + a.phase)) * .35;
    const lookUp = Math.sin(time * .35 + a.phase) > .82;
    headDown(a, lookUp ? 0 : peck, dt);
    // A grazing deer keeps its muzzle pointing at the grass.
    if (deer && a.model.userData.head) a.model.userData.head.rotation.x = -(a.model.userData.neck?.rotation.x ?? 0) * .3;
    // Long-legged birds tip their whole body forward to reach the ground.
    if (crane || turkey) a.model.rotation.x += ((lookUp ? 0 : crane ? .32 : .2) - a.model.rotation.x) * Math.min(1, dt * 2);
    a.timer -= dt;
    if (a.timer <= 0) { a.model.rotation.x = 0; wander(a, deer ? 6 : 3, deer ? 20 : 8, rider); }
  }

  function updateWader(a, rider, dt, time) {
    if (a.species === 'gator') return;
    const near = Math.hypot(a.model.position.x - rider.x, a.model.position.z - rider.z);
    if (a.species === 'ibis') { updateGrazer(a, rider, dt, time); return; }
    // Herons and egrets stand motionless, now and then slowly turning or stabbing at the water.
    a.timer -= dt;
    const neck = a.model.userData.neck;
    if (a.mode === 'strike') {
      if (neck) neck.rotation.x += (1.5 - neck.rotation.x) * Math.min(1, dt * 9);
      if (a.timer <= 0) { a.mode = 'still'; a.timer = 6 + rand() * 9; }
    } else {
      if (neck) neck.rotation.x += ((near < 30 ? -.1 : .25) - neck.rotation.x) * Math.min(1, dt * 1.5);
      if (near < 30) lookAt(a, rider.x, rider.z, dt * .5);
      if (a.timer <= 0) { a.mode = 'strike'; a.timer = .8; }
    }
  }

  function updateFlier(f, site, rider, dt, time, travelled) {
    if (f.kind === 'soar') {
      // Circling in a thermal, rocking a little, slowly drifting up and down.
      f.angle += f.speed * dt;
      const x = f.cx + Math.cos(f.angle) * f.radius, z = f.cz + Math.sin(f.angle) * f.radius;
      f.model.position.set(x, f.base + f.height + Math.sin(time * .12 + f.phase) * 6, z);
      f.model.rotation.set(0, -f.angle + (f.speed > 0 ? 0 : Math.PI), Math.sign(f.speed) * (.32 + Math.sin(time * 1.3 + f.phase) * .08));
      // A lazy flap every so often.
      const flap = Math.sin(time * .5 + f.phase) > .94 ? Math.sin(time * 9) * .25 : 0;
      f.model.userData.wings[0].rotation.z = -.22 + flap;
      f.model.userData.wings[1].rotation.z = .22 - flap;
      return;
    }
    // Fly-overs: start when you're about 70 m from the spot, cross the road ahead once.
    if (f.t < 0 && travelled > site.d - 55) f.t = 0;
    if (f.t < 0) { f.model.visible = false; return; }
    f.t += dt;
    const t = f.t - f.lag;
    if (t < 0 || t > 12) { f.model.visible = false; return; }
    f.model.visible = true;
    const along = site.d + 10 + f.spread, lateral = site.side * (32 - t * f.speed);
    const p = place(along, lateral), ahead = place(along, lateral - site.side * 2);
    const undulate = f.kind === 'crow' ? Math.sin(t * 3) * .6 : Math.sin(t * .8) * .4;
    f.model.position.set(p.x, rider.y + f.height + undulate + (f.offset % 2) * 1.2, p.z);
    f.model.rotation.set(0, Math.atan2(ahead.x - p.x, ahead.z - p.z), 0);
    const rate = f.kind === 'crow' ? 6 : 2.3, depth = f.kind === 'crow' ? .6 : .75;
    const flap = Math.sin(time * rate * Math.PI * 2 / 3 + f.offset) * depth;
    f.model.userData.wings[0].rotation.z = flap;
    f.model.userData.wings[1].rotation.z = -flap;
  }

  let clock = -1;
  root.userData.sites = sites;
  return {
    group: root,
    // A lake found along the way (Ridge Rider Earth loads its map as you ride).
    addLake(d, side, lateral) {
      if (sites.some(site => site.type === 'lake' && Math.abs(site.d - d) < 500)) return false;
      sites.push({ type: 'lake', d, side, lateral, seed: Math.floor(Math.abs(Math.sin(d) * 1e6)), live: null });
      return true;
    },
    dispose() { for (const site of sites) if (site.live) release(site); root.removeFromParent(); },
    update(point, time) {
      const dt = clock < 0 ? .016 : Math.min(.05, Math.max(0, time - clock));
      clock = time;
      const travelled = point.distance ?? 0;
      const rider = { x: point.x, y: point.y ?? env.ground(point.x, point.z), z: point.z };
      for (const site of sites) {
        const range = site.type === 'vultures' ? [-500, 1400] : [-180, 520];
        const inRange = site.d - travelled > range[0] && site.d - travelled < range[1];
        if (inRange && !site.live) site.live = build(site);
        else if (!inRange && site.live) release(site);
        if (!site.live) continue;
        for (const a of site.live.animals) {
          if (site.type === 'lake') updateWader(a, rider, dt, time);
          else updateGrazer(a, rider, dt, time);
        }
        for (const f of site.live.fliers) updateFlier(f, site, rider, dt, time, travelled);
      }
    }
  };
}
