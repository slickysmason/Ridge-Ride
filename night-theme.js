'use strict';

/* Night ride theme for every mapped ride (Seminole, Ridge Rider Earth, Granite Pass, uploaded GPX).

   What it adds on top of the dark sky, stars and your own bike lights:
   - Street lamps: warm sodium lamps on arms over the road, every 35 m, alternating sides. Each
     throws a soft pool of light on the road, and the three nearest lamps ahead are real lights,
     so the road, riders and roadside light up as you pass under them.
   - Road reflectors: amber cat's eyes down the middle, white ones on the edges, glinting.
   - A big moon with a halo, and cool moonlight.
   - The Milky Way: a faint band of dense stars across the sky.
   - Fireflies drifting and blinking along the roadside.
   - Every other rider gets a blinking red tail light and a white front light.

   Lamps and reflectors are built in 100 m stretches just ahead of you and dropped behind you,
   merged into a few meshes each. */
function createNightDecor(T) {
  const decor = new T.Group();
  decor.name = 'Night theme';

  /* ---------------- Materials ---------------- */
  const poleMat = new T.MeshLambertMaterial({ color: 0x3a3f45 });
  const lampMat = new T.MeshBasicMaterial({ color: 0xffd9a0 });
  const amberMat = new T.MeshBasicMaterial({ color: 0xffa21f });
  const whiteMat = new T.MeshBasicMaterial({ color: 0xe8eef8 });
  const glow = (inner, outer) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner); g.addColorStop(.35, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    return texture;
  };
  const poolMat = new T.MeshBasicMaterial({ map: glow('rgba(255,200,130,.85)', 'rgba(255,170,90,.38)'), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true });
  const haloMat = new T.SpriteMaterial({ map: glow('rgba(255,225,170,1)', 'rgba(255,190,110,.35)'), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false });
  for (const material of [poleMat, lampMat, amberMat, whiteMat, poolMat]) material.userData.noSnow = true;

  const box = new T.BoxGeometry(1, 1, 1), cylinder = new T.CylinderGeometry(1, 1, 1, 8), plane = new T.PlaneGeometry(1, 1);
  const sharedGeometry = new Set([box, cylinder, plane]);
  const part = (group, geometry, material, x, y, z, sx, sy, sz, yaw = 0, tilt = 0) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(tilt, yaw, 0, 'YXZ');
    group.add(mesh);
    return mesh;
  };
  function merge(container) {
    const byMaterial = new Map();
    container.updateMatrixWorld(true);
    for (const child of container.children) {
      if (!child.isMesh) continue;
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      g.applyMatrix4(child.matrix);
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push(g);
    }
    const meshes = [];
    for (const [material, list] of byMaterial) {
      const out = new T.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const total = list.reduce((sum, g) => sum + g.attributes.position.count * size, 0), array = new Float32Array(total);
        let offset = 0;
        for (const g of list) {
          const attribute = g.attributes[name], count = g.attributes.position.count * size;
          if (attribute) array.set(attribute.array.subarray(0, count), offset);
          offset += count;
        }
        out.setAttribute(name, new T.BufferAttribute(array, size));
      }
      out.computeBoundingSphere();
      for (const g of list) g.dispose();
      meshes.push(new T.Mesh(out, material));
    }
    return meshes;
  }

  /* ---------------- Real lamp light (three nearest lamps ahead) ---------------- */
  const lampLights = [0, 1, 2].map(() => {
    const light = new T.PointLight(0xffc584, 0, 30, 1.4);
    decor.add(light);
    return light;
  });
  const lampHeads = [];   // world positions of every lamp head currently built

  /* ---------------- Moon ---------------- */
  const moonTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 60, 128, 128, 128);
    g.addColorStop(0, 'rgba(210,220,255,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    const face = ctx.createRadialGradient(112, 112, 10, 128, 128, 62);
    face.addColorStop(0, '#fbfbf4'); face.addColorStop(1, '#d9dccf');
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(128, 128, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(150,156,150,.35)';
    for (const [x, y, r] of [[105, 110, 14], [146, 100, 9], [138, 145, 17], [108, 152, 8], [160, 128, 6], [122, 92, 5]]) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    return texture;
  })();
  const moon = new T.Sprite(new T.SpriteMaterial({ map: moonTexture, transparent: true, depthWrite: false, fog: false }));
  moon.scale.setScalar(190);
  moon.renderOrder = -1;
  const moonDirection = new T.Vector3();
  decor.add(moon);

  /* ---------------- Milky Way ---------------- */
  const milkyWay = (() => {
    const count = 3200, positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
    const axis = new T.Vector3(.3, .55, .78).normalize(), a = new T.Vector3(1, 0, 0).cross(axis).normalize(), b = axis.clone().cross(a);
    for (let i = 0; i < count; i++) {
      const t = Math.random() * Math.PI * 2, spread = (Math.random() + Math.random() + Math.random() - 1.5) * .16;
      const v = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)).addScaledVector(axis, spread).normalize();
      if (v.y < .02) v.y = Math.abs(v.y) + .02;
      v.normalize().multiplyScalar(1400);
      positions.set([v.x, v.y, v.z], i * 3);
      const k = .45 + Math.random() * .5;
      colors.set([k * .92, k * .95, k], i * 3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    const points = new T.Points(geometry, new T.PointsMaterial({ size: 1.1, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity: .55, depthWrite: false, fog: false }));
    points.frustumCulled = false;
    return points;
  })();
  decor.add(milkyWay);
  const milkyShine = milkyWay.material.opacity;

  /* ---------------- Fireflies ---------------- */
  const FLIES = 90;
  const flySeed = Array.from({ length: FLIES }, () => [Math.random() * 60 - 30, Math.random() * 60 - 30, .4 + Math.random() * 2, Math.random() * 10]);
  const flyGeometry = new T.BufferGeometry();
  flyGeometry.setAttribute('position', new T.BufferAttribute(new Float32Array(FLIES * 3), 3));
  const flyMat = new T.PointsMaterial({ map: glow('rgba(230,255,140,1)', 'rgba(200,255,90,.4)'), size: .35, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, color: 0xd8ff7a });
  const fireflies = new T.Points(flyGeometry, flyMat);
  fireflies.frustumCulled = false;
  decor.add(fireflies);

  /* ---------------- Rider lights ---------------- */
  const tailMat = new T.MeshBasicMaterial({ color: 0xff2414 });
  const frontMat = new T.MeshBasicMaterial({ color: 0xffffff });
  const tailHalo = new T.SpriteMaterial({ map: glow('rgba(255,60,40,1)', 'rgba(255,30,20,.35)'), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false });
  const lit = new WeakSet(), litGroups = [];
  function lightRider(model) {
    if (!model?.group || lit.has(model)) return;
    lit.add(model);
    const lights = new T.Group();
    lights.name = 'Night rider lights';
    const tail = new T.Mesh(box, tailMat);
    tail.scale.set(.05, .035, .02);
    tail.position.set(0, .86, .5);
    const halo = new T.Sprite(tailHalo);
    halo.scale.setScalar(.55);
    halo.position.copy(tail.position);
    const front = new T.Mesh(box, frontMat);
    front.scale.set(.05, .035, .03);
    front.position.set(0, 1.0, -.62);
    lights.add(tail, halo, front);
    model.group.add(lights);
    litGroups.push(lights);
  }

  /* ---------------- Lamps and reflectors along the road ---------------- */
  const STRETCH = 100, LAMP_GAP = 35;
  const stretches = new Map();
  let routeRef = null;
  function place(route, distance, lateral, ground) {
    const marker = route.at(distance);
    const x = marker.x + Math.cos(marker.yaw) * lateral, z = marker.z - Math.sin(marker.yaw) * lateral;
    const y = ground ? ground(x, z) : marker.y;
    return { x, z, y: Number.isFinite(y) ? y : marker.y, roadY: marker.y, yaw: marker.yaw, half: Math.max(3, (marker.width || 7) / 2) };
  }
  function buildStretch(route, index, ground, length) {
    const temp = new T.Group(), pools = new T.Group(), group = new T.Group(), heads = [];
    const start = index * STRETCH, end = Math.min(length, start + STRETCH);
    // Lamps: first lamp index in this stretch keeps the 35 m rhythm across stretches.
    for (let k = Math.ceil(start / LAMP_GAP); k * LAMP_GAP < end; k++) {
      const d = k * LAMP_GAP, side = k % 2 ? 1 : -1;
      const centre = place(route, d, 0, ground), base = place(route, d, side * (centre.half + 1.3), ground);
      const reach = 2.2, height = 7;
      part(temp, cylinder, poleMat, base.x, base.y + height / 2, base.z, .09, height, .09);
      // Arm reaching out over the road, and the lamp head under its tip.
      const tip = place(route, d, side * (centre.half + 1.3 - reach), ground);
      const mx = (base.x + tip.x) / 2, mz = (base.z + tip.z) / 2;
      part(temp, box, poleMat, mx, base.y + height - .1, mz, .08, .08, reach + .2, Math.atan2(tip.x - base.x, tip.z - base.z));
      part(temp, box, lampMat, tip.x, base.y + height - .28, tip.z, .5, .12, .3, centre.yaw);
      heads.push(new T.Vector3(tip.x, base.y + height - .4, tip.z));
      // Pool of light on the road below.
      const pool = new T.Mesh(plane, poolMat);
      pool.scale.set(17, 17, 1);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(tip.x, centre.roadY + .06, tip.z);
      pools.add(pool);
    }
    // Reflectors: amber down the middle every 12 m, white on both edges every 24 m.
    for (let d = Math.ceil(start / 12) * 12; d < end; d += 12) {
      const c = place(route, d, 0, null);
      part(temp, box, amberMat, c.x, c.roadY + .035, c.z, .18, .05, .12, c.yaw);
      if (d % 24 === 0) for (const side of [-1, 1]) {
        const e = place(route, d, side * (c.half - .35), null);
        part(temp, box, whiteMat, e.x, e.roadY + .03, e.z, .11, .04, .08, c.yaw);
      }
    }
    for (const mesh of merge(temp)) group.add(mesh);
    for (const mesh of merge(pools)) { mesh.renderOrder = 1; group.add(mesh); }
    // A real glowing halo around each lamp head.
    for (const head of heads) {
      const halo = new T.Sprite(haloMat);
      halo.scale.setScalar(2.6);
      halo.position.copy(head).add(new T.Vector3(0, .1, 0));
      group.add(halo);
    }
    group.userData.heads = heads;
    return group;
  }
  function drop(index) {
    const group = stretches.get(index);
    decor.remove(group);
    group.traverse(child => { if (child.isMesh && !sharedGeometry.has(child.geometry)) child.geometry.dispose(); });
    stretches.delete(index);
  }

  return {
    hide() {
      decor.parent?.remove(decor);
      for (const lights of litGroups) lights.visible = false;
    },
    winter: false,
    update(scene3d, route, point, ground, camera, now, map) {
      if (!route?.at || !point) return;
      if (decor.parent !== scene3d) scene3d.add(decor);
      fireflies.visible = !this.winter;
      for (const lights of litGroups) lights.visible = true;

      // Moonlight: soft and blue, from the moon's direction.
      // The moon hangs ahead and to the left of wherever you're riding, so it's always in view.
      const heading = point.yaw + .55;
      moonDirection.set(-Math.sin(heading) * .9, .3, -Math.cos(heading) * .9).normalize();
      moon.material.opacity = 1 - .88 * (this.clouds ?? 0);   // behind the rain clouds
      milkyWay.material.opacity = milkyShine * (1 - .97 * (this.clouds ?? 0));
      moon.position.copy(camera.position).addScaledVector(moonDirection, 1300);
      milkyWay.position.copy(camera.position);
      if (map?.direct) {
        map.direct.color.setHex(0x9db4ff);
        map.direct.intensity = .32;
        map.direct.position.copy(moonDirection).multiplyScalar(100);
      }
      if (map?.ambient) map.ambient.intensity = Math.max(map.ambient.intensity, .17);

      // Stretches from 70 m behind to 500 m ahead, one new stretch per frame at most.
      const length = route.length ?? route.courseLength ?? Infinity;
      if (routeRef !== route) { for (const index of [...stretches.keys()]) drop(index); routeRef = route; }
      const first = Math.max(0, Math.floor((point.distance - 70) / STRETCH)), last = Math.floor((point.distance + 500) / STRETCH);
      for (const index of [...stretches.keys()]) if (index < first || index > last) drop(index);
      for (let index = first; index <= last; index++) {
        if (stretches.has(index) || index * STRETCH >= length) continue;
        const group = buildStretch(route, index, ground, length);
        stretches.set(index, group);
        decor.add(group);
        break;
      }

      // The three nearest lamps (mostly ahead of you) become real lights.
      lampHeads.length = 0;
      for (const group of stretches.values()) lampHeads.push(...group.userData.heads);
      const fx = -Math.sin(point.yaw), fz = -Math.cos(point.yaw);
      lampHeads.sort((a, b) => {
        const score = v => Math.hypot(v.x - point.x, v.z - point.z) - .4 * ((v.x - point.x) * fx + (v.z - point.z) * fz);
        return score(a) - score(b);
      });
      lampLights.forEach((light, i) => {
        const head = lampHeads[i];
        light.intensity = head ? 160 : 0;
        if (head) light.position.copy(head);
      });

      // Fireflies wander around you and blink.
      const positions = flyGeometry.attributes.position.array;
      for (let i = 0; i < FLIES; i++) {
        const [ox, oz, h, phase] = flySeed[i];
        let x = ox + Math.sin(now * .4 + phase) * 1.5, z = oz + Math.cos(now * .33 + phase * 1.3) * 1.5;
        // Keep them off the road itself: push them out to the verges.
        const side = x * Math.cos(point.yaw) - z * Math.sin(point.yaw);
        if (Math.abs(side) < 5) { const push = (5 - Math.abs(side)) * Math.sign(side || 1); x += Math.cos(point.yaw) * push; z -= Math.sin(point.yaw) * push; }
        const blink = Math.sin(now * 2.2 + phase * 3) > .35;
        positions[i * 3] = point.x + x;
        positions[i * 3 + 1] = (ground ? ground(point.x + x, point.z + z) : point.y) + h + (blink ? 0 : -500);
        positions[i * 3 + 2] = point.z + z;
      }
      flyGeometry.attributes.position.needsUpdate = true;

      // Rider lights: every rider on screen gets them; tail lights flash.
      if (map?.riders) for (const model of map.riders.values()) if (model.group?.visible) lightRider(model);
      const flash = (now * 3) % 1 < .55;
      tailMat.color.setHex(flash ? 0xff2414 : 0x5a0c06);
      tailHalo.opacity = flash ? 1 : .15;
    }
  };
}
