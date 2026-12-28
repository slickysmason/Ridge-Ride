'use strict';

/* Christmas and Snow day ride themes for every mapped ride (Seminole, Ridge Rider Earth,
   Granite Pass and uploaded GPX routes).

   What it adds:
   - Snow cover. Every scenery material gets a snow layer on its upward-facing surfaces, so
     lawns, fields, roofs, sidewalks and tree tops go white. Dark asphalt is left clear so the
     road still reads as a ploughed road. Riders and animals are never snowed on.
   - Snowfall: two layers of soft flakes, drifting, around the camera.
   - Christmas (not Snow day): the roadside is decorated in 100 m stretches built just ahead of you
     and dropped behind you:
       candy-cane posts on both sides strung with twinkling coloured lights,
       snow banks along the road edges,
       lit Christmas trees with stars,
       a scene every stretch (Santa waving beside his sleigh and team, reindeer, elves, snowmen,
       piles of presents, gingerbread houses, cottages),
       an arch over the road every fourth stretch (MERRY CHRISTMAS, HO HO HO!, ...),
     and Santa's sleigh with Rudolph flies across the sky every minute or so.
   - Snow day: snow, snow banks, snowmen and snow-laden pines, no Christmas decorations.

   Built from the Christmas kit in granite-christmas.js. Each stretch is merged into a few meshes
   per material, so the whole thing costs a few dozen draw calls. */
function createRideThemeDecor(T) {
  const K = graniteChristmas.kit(T);
  const { geo, mats, part, frame, rand, setSeed } = K;

  /* ---------------- Snow cover (shader patch) ---------------- */
  const snowCover = { value: 0 };
  const patched = new WeakSet();
  const patchable = material => material && (material.isMeshStandardMaterial || material.isMeshLambertMaterial ||
    material.isMeshPhongMaterial) && !material.userData?.noSnow;
  function patch(material) {
    if (patched.has(material)) return;
    patched.add(material);
    const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
    material.onBeforeCompile = function (shader, renderer) {
      previous?.call(this, shader, renderer);
      if (!shader.vertexShader.includes('#include <defaultnormal_vertex>') ||
        !shader.fragmentShader.includes('#include <color_fragment>')) return;
      shader.uniforms.ridgeSnowCover = snowCover;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying float vRidgeSnowUp;\nvoid main() {')
        .replace('#include <defaultnormal_vertex>',
          '#include <defaultnormal_vertex>\n  vRidgeSnowUp = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz ).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float ridgeSnowCover;\nvarying float vRidgeSnowUp;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 c = diffuseColor.rgb;
    float hi = max( max( c.r, c.g ), c.b ), lo = min( min( c.r, c.g ), c.b );
    float luma = dot( c, vec3( .299, .587, .114 ) );
    // Grey and dark (asphalt) stays clear; everything else facing up gets snow.
    float asphalt = ( 1.0 - smoothstep( .06, .13, hi - lo ) ) * ( 1.0 - smoothstep( .32, .5, luma ) );
    float cover = ridgeSnowCover * smoothstep( .38, .78, vRidgeSnowUp ) * ( 1.0 - asphalt );
    diffuseColor.rgb = mix( c, vec3( .92, .95, .99 ), cover * .93 );
  }`);
    };
    material.customProgramCacheKey = function () {
      return (previousKey ? previousKey.call(this) : '') + '|ridge-snow';
    };
    material.needsUpdate = true;
  }
  function isCreature(object) {
    // Riders are skinned; animals sit in the wildlife group. Never snow on them.
    if (object.name === 'Seminole wildlife') return true;
    for (const child of object.children) if (child.isSkinnedMesh || child.isBone) return true;
    return false;
  }
  function snowify(root) {
    const walk = object => {
      if (object === decor || isCreature(object)) return;
      if (object.isMesh && !object.isSkinnedMesh) {
        for (const material of [object.material].flat()) if (patchable(material)) patch(material);
      }
      for (const child of object.children) walk(child);
    };
    walk(root);
  }

  /* ---------------- Lights that twinkle ---------------- */
  const bulbColors = [0xff3030, 0x30e060, 0x3a86ff, 0xffd030, 0xff5ce0, 0xffffff];
  const bulbs = bulbColors.map(hex => new T.MeshBasicMaterial({ color: new T.Color(hex) }));
  const bulbBase = bulbColors.map(hex => new T.Color(hex));
  const bulbDim = bulbColors.map(hex => new T.Color(hex).multiplyScalar(.35));
  for (const material of [...bulbs]) material.userData.noSnow = true;
  const windowGlow = new T.MeshBasicMaterial({ color: 0xffd27a });
  const wreath = new T.MeshLambertMaterial({ color: 0x1d5e34 });

  /* ---------------- Snowfall ---------------- */
  const flake = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
    return new T.CanvasTexture(canvas);
  })();
  const FALL_H = 30;
  function flakes(count, spread, size, opacity) {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - .5) * spread;
      positions[i * 3 + 1] = Math.random() * FALL_H;
      positions[i * 3 + 2] = (Math.random() - .5) * spread;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    const points = new T.Points(geometry, new T.PointsMaterial({ map: flake, size, transparent: true, opacity,
      depthWrite: false, sizeAttenuation: true, color: 0xffffff }));
    points.frustumCulled = false;
    return points;
  }
  const snowNear = flakes(2200, 40, .2, .95), snowFar = flakes(2400, 120, .42, .85);
  const snowfall = new T.Group();
  snowfall.add(snowNear, snowFar);

  /* ---------------- Santa flying over ---------------- */
  const sky = new T.Group();
  {
    const team = new T.Group();
    setSeed(4242);
    K.team(team, 0, 0, 0, 0, true);
    for (const mesh of K.merged(team)) team.add(mesh);
    team.scale.setScalar(1.4);
    sky.add(team);
  }

  /* ---------------- Roadside stretches ---------------- */
  const decor = new T.Group();
  decor.name = 'Christmas theme';
  decor.add(snowfall, sky);
  const stretches = new Map();
  const STRETCH = 100;
  let routeRef = null, kind = 'christmas';
  const signs = ['MERRY CHRISTMAS', 'HO HO HO!', 'SEASON’S GREETINGS', 'NORTH POLE ➜', 'JINGLE ALL THE WAY', 'HAPPY HOLIDAYS'];

  function place(route, distance, lateral, ground) {
    const marker = route.at(distance);
    const x = marker.x + Math.cos(marker.yaw) * lateral, z = marker.z - Math.sin(marker.yaw) * lateral;
    const y = ground ? ground(x, z) : marker.y;
    return { x, y: Number.isFinite(y) ? y : marker.y, z, yaw: marker.yaw, half: Math.max(3.2, (marker.width || 7) / 2),
      // facing yaw for a builder (+v front) standing on this side, looking at the road
      face: Math.atan2(-Math.sign(lateral || 1) * Math.cos(marker.yaw), Math.sign(lateral || 1) * Math.sin(marker.yaw)) };
  }
  function lightString(group, a, b) {
    // Catenary between two post tops, bulbs every 0.75 m.
    const span = Math.hypot(b.x - a.x, b.z - a.z), count = Math.max(4, Math.round(span / .75));
    for (let k = 1; k < count; k++) {
      const t = k / count, sag = Math.sin(t * Math.PI) * .55;
      part(group, geo.bulb, bulbs[k % bulbs.length], a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag, a.z + (b.z - a.z) * t, .085, .11, .085);
    }
  }
  function litTree(group, x, y, z, h) {
    K.christmasTree(group, x, y, z, h, false);
    // Spiral of lights round the tree, then snow on the tiers.
    const turns = 4, count = Math.round(22 + h * 6);
    for (let i = 0; i < count; i++) {
      const t = i / count, angle = t * turns * Math.PI * 2, level = .2 + t * .68, r = h * (.29 - t * .25);
      part(group, geo.bulb, bulbs[i % bulbs.length], x + Math.cos(angle) * r, y + h * level, z + Math.sin(angle) * r, h * .007 + .045, h * .007 + .055, h * .007 + .045);
    }
    for (const [at, width] of [[.36, .25], [.56, .19], [.74, .13]])
      part(group, geo.cone, mats.snow, x, y + h * at, z, h * width, h * .08, h * width);
  }
  function snowPine(group, x, y, z, h) {
    part(group, geo.cylinder, mats.brown, x, y + h * .08, z, h * .05, h * .16, h * .05);
    for (const [at, height, width] of [[.18, .4, .32], [.42, .34, .25], [.64, .3, .17]]) {
      part(group, geo.cone, mats.pineDark, x, y + h * (at + height * .35), z, h * width, h * height, h * width);
      part(group, geo.cone, mats.snow, x, y + h * (at + height * .55), z, h * width * .8, h * height * .45, h * width * .8);
    }
  }
  function litCottage(group, x, y, z, face, i) {
    K.cottage(group, x, y, z, face, i);
    const at = frame(x, y, z, face);
    // Roof-line lights and a glowing window.
    for (let k = 0; k <= 12; k++) part(group, geo.bulb, bulbs[k % bulbs.length], ...at(-2.5 + k * 5 / 12, 2.86, 2.3), .09, .11, .09);
    part(group, geo.box, windowGlow, ...at(-1.4, 1.7, 2.27), .8, .7, .05, face);
    part(group, geo.ring, wreath, ...at(0, 2.15, 2.32), .32, .32, .32, face);
  }

  function scene(group, route, d, side, index, ground) {
    const choice = index % 8;
    if (choice === 0) {
      // Santa waving beside his sleigh and team, parked along the road.
      const p = place(route, d, side * (place(route, d, 0).half + 7.5), ground);
      K.team(group, p.x, p.y, p.z, p.yaw + Math.PI);
      const s = place(route, d - 6, side * (p.half + 3.2), ground);
      K.santa(group, s.x, s.y, s.z, s.face);
      K.giftPile(group, s.x + Math.cos(s.yaw) * side * 1.6, s.y, s.z - Math.sin(s.yaw) * side * 1.6, 6, .7);
    } else if (choice === 1) {
      const p = place(route, d, side * (place(route, d, 0).half + 6), ground);
      for (let k = 0; k < 3; k++) K.reindeer(group, p.x + k * 2.2 * Math.cos(p.yaw + .6), p.y, p.z - k * 2.2 * Math.sin(p.yaw + .6), p.face + (k - 1) * .7, k === 1);
    } else if (choice === 2) {
      const p = place(route, d, side * (place(route, d, 0).half + 3.4), ground);
      for (let k = 0; k < 5; k++) {
        const q = place(route, d + (k - 2) * 1.3, side * (p.half + 3.4 + (k % 2) * .6), ground);
        K.elf(group, q.x, q.y, q.z, q.face, k, k % 2 === 0);
      }
    } else if (choice === 3) {
      const p = place(route, d, side * (place(route, d, 0).half + 5), ground);
      K.snowman(group, p.x, p.y, p.z, p.face);
      K.giftPile(group, p.x + Math.sin(p.yaw) * 2, p.y, p.z + Math.cos(p.yaw) * 2, 7, .8);
    } else if (choice === 4) {
      const p = place(route, d, side * (place(route, d, 0).half + 14), ground);
      K.gingerbreadHouse(group, p.x, p.y, p.z, p.face, index);
    } else if (choice === 5) {
      const p = place(route, d, side * (place(route, d, 0).half + 11), ground);
      litCottage(group, p.x, p.y, p.z, p.face, index);
    } else if (choice === 6) {
      const p = place(route, d, side * (place(route, d, 0).half + 4.5), ground);
      for (let k = 0; k < 4; k++) {
        const q = place(route, d + k * 1.6, side * (p.half + 4.5), ground);
        K.candyCane(group, q.x, q.y, q.z, 2.4 + (k % 2) * .6, q.face);
      }
      K.giftPile(group, p.x, p.y, p.z, 5, .7);
    } else {
      const p = place(route, d, side * (place(route, d, 0).half + 6), ground);
      K.snowman(group, p.x, p.y, p.z, p.face);
      const q = place(route, d + 4, side * (p.half + 7.5), ground);
      K.reindeer(group, q.x, q.y, q.z, q.face, true);
    }
  }

  function buildStretch(route, index, ground, length) {
    const group = new T.Group(), temp = new T.Group();
    setSeed(index * 7919 + 101);
    const start = index * STRETCH, end = Math.min(length, start + STRETCH);
    if (end <= start) return group;
    const christmas = kind === 'christmas';
    // Snow banks on both road edges.
    for (let d = start; d < end; d += 5.5) for (const side of [-1, 1]) {
      const edge = place(route, d, 0).half + 1.1 + rand() * .6;
      const p = place(route, d + rand() * 3, side * edge, ground);
      part(temp, geo.sphere, mats.snow, p.x, p.y - .12, p.z, 1.1 + rand() * .8, .45 + rand() * .3, .9 + rand() * .6, p.yaw);
    }
    if (christmas) {
      // Candy-cane posts strung with lights, every 20 m on both sides.
      for (const side of [-1, 1]) {
        let previous = null;
        for (let d = start; d <= end; d += 20) {
          const p = place(route, d, side * (place(route, d, 0).half + 1.4), ground);
          part(temp, geo.cylinder, K.stripes, p.x, p.y + 1.6, p.z, .09, 3.2, .09);
          part(temp, geo.sphere, bulbs[5], p.x, p.y + 3.25, p.z, .14, .14, .14);
          const top = { x: p.x, y: p.y + 3.15, z: p.z };
          if (previous && Math.hypot(top.x - previous.x, top.z - previous.z) < 28) lightString(temp, previous, top);
          previous = top;
        }
      }
      // Lit trees on both sides.
      for (let k = 0; k < 3; k++) {
        const d = start + 15 + k * 30 + rand() * 10, side = (k + index) % 2 ? 1 : -1;
        const p = place(route, d, side * (place(route, d, 0).half + 7 + rand() * 6), ground);
        litTree(temp, p.x, p.y, p.z, 4.5 + rand() * 3);
      }
      scene(temp, route, start + 55, index % 2 ? 1 : -1, index, ground);
      if (index % 4 === 2) {
        const p = place(route, start + 30, 0, ground);
        K.arch(temp, p.x, p.y, p.z, p.yaw, signs[(index / 4 | 0) % signs.length], Math.max(14, p.half * 2 + 6));
      }
    } else {
      for (let k = 0; k < 4; k++) {
        const d = start + 10 + k * 25 + rand() * 8, side = (k + index) % 2 ? 1 : -1;
        const p = place(route, d, side * (place(route, d, 0).half + 6 + rand() * 9), ground);
        snowPine(temp, p.x, p.y, p.z, 3.5 + rand() * 3.5);
      }
      if (index % 2 === 0) {
        const side = index % 4 ? 1 : -1, p = place(route, start + 50, side * (place(route, start + 50, 0).half + 5), ground);
        K.snowman(temp, p.x, p.y, p.z, p.face);
      }
    }
    for (const mesh of K.merged(temp)) group.add(mesh);
    for (const child of [...temp.children]) group.add(child);
    return group;
  }

  function clear() {
    for (const group of stretches.values()) {
      decor.remove(group);
      group.traverse(child => { if (child.isMesh && child.geometry && !Object.values(geo).includes(child.geometry)) child.geometry.dispose(); });
    }
    stretches.clear();
  }

  let lastSnowify = -Infinity, flyStart = 0;
  return {
    get group() { return decor; },
    setKind(next) {
      if (next === kind) return;
      kind = next;
      clear();
    },
    hide() {
      snowCover.value = 0;
      decor.parent?.remove(decor);
    },
    update(scene3d, route, point, ground, camera, now) {
      if (!route?.at || !point) return;
      if (decor.parent !== scene3d) scene3d.add(decor);
      snowCover.value = 1;
      if (now - lastSnowify > 1.5) { snowify(scene3d); lastSnowify = now; }
      // Twinkle: each colour breathes on its own beat.
      for (let k = 0; k < bulbs.length - 1; k++) {
        const t = .5 + .5 * Math.sin(now * (1.6 + k * .37) + k * 1.9);
        bulbs[k].color.copy(bulbDim[k]).lerp(bulbBase[k], .35 + .65 * t);
      }
      // Snowfall around the camera; `heavy` (0 to 1) when the weather would have been rain.
      const thick = 1 + .9 * (this.heavy ?? 0);
      snowNear.material.size = .2 * thick; snowFar.material.size = .42 * thick;
      const fall = now * 1.1;
      snowNear.position.set(camera.position.x + Math.sin(now * .5) * .8, camera.position.y - 12 - (fall * 1.4 % FALL_H), camera.position.z);
      snowFar.position.set(camera.position.x + Math.sin(now * .3) * 2, camera.position.y - 14 - (fall % FALL_H), camera.position.z);
      // Santa's flypast: crosses the sky ahead of you about once a minute.
      sky.visible = kind === 'christmas';
      if (sky.visible) {
        const cycle = 62, t = ((now - flyStart) % cycle) / 16;
        const team = sky.children[0];
        team.visible = t < 1;
        if (team.visible) {
          const ahead = route.at(Math.min((route.length ?? Infinity) - 1, point.distance + 140));
          const across = (t - .5) * 260;
          const fx = Math.cos(point.yaw), fz = -Math.sin(point.yaw);
          team.position.set(ahead.x + fx * across, (ahead.y ?? point.y ?? 0) + 42 + Math.sin(t * Math.PI) * 12, ahead.z + fz * across);
          // Team runs along +v; point it across the road, left to right.
          team.rotation.set(0, Math.atan2(fx, fz), Math.sin(now * 3) * .05);
        }
      }
      // Stretches from 80 m behind to 600 m ahead, one new stretch per frame at most.
      const length = route.length ?? route.courseLength ?? Infinity;
      if (routeRef !== route) { clear(); routeRef = route; }
      const first = Math.max(0, Math.floor((point.distance - 80) / STRETCH)), last = Math.floor((point.distance + 600) / STRETCH);
      for (const [index, group] of stretches) if (index < first || index > last) {
        decor.remove(group);
        group.traverse(child => { if (child.isMesh && !Object.values(geo).includes(child.geometry)) child.geometry.dispose(); });
        stretches.delete(index);
      }
      for (let index = first; index <= last; index++) {
        if (stretches.has(index) || index * STRETCH >= length) continue;
        const group = buildStretch(route, index, ground, length);
        stretches.set(index, group);
        decor.add(group);
        break;
      }
    }
  };
}
