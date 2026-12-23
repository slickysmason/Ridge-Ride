'use strict';

/* Skyscrapers.
   - createTowerKit(T): glass towers (straight, set-back, round, pyramid-topped, spired) with a
     window-grid texture, lit windows at night, merged into a handful of meshes.
   - graniteCity: Granite City, a downtown district in Granite Pass World, east of Granite Village.
     Granite City Boulevard leads in from the Town Square; Main Street, Broadway, Harbor Street,
     Park Avenue and Center Street run between the towers. Courses: Downtown Loop and City
     Criterium.
   - createOrlandoSkyline(T): downtown Orlando's towers on the southern horizon from the Seminole
     ride and Ridge Rider Earth, placed in the real direction of downtown Orlando. */

function createTowerKit(T) {
  if (createTowerKit.cache?.has(T)) return createTowerKit.cache.get(T);
  createTowerKit.cache ??= new WeakMap();

  // One 12 m x 32 m panel of curtain wall: 4 bays x 8 floors, with mullions and spandrels.
  function windowCanvas(lit) {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = lit ? '#000' : '#4a5d70';
    ctx.fillRect(0, 0, 128, 256);
    for (let row = 0; row < 8; row++) for (let col = 0; col < 4; col++) {
      const x = col * 32 + 3, y = row * 32 + 3;
      if (lit) {
        const on = Math.random() < .42;
        if (!on) continue;
        ctx.fillStyle = ['#ffe3a8', '#fff2cf', '#cfe4ff', '#ffd27e'][Math.floor(Math.random() * 4)];
        ctx.fillRect(x, y, 26, 21);
      } else {
        const g = ctx.createLinearGradient(x, y, x + 26, y + 22);
        g.addColorStop(0, '#9fbad1'); g.addColorStop(.55, '#6f8ba6'); g.addColorStop(1, '#526a83');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, 26, 22);
      }
    }
    if (!lit) {
      ctx.fillStyle = '#2f3b48';
      for (let row = 0; row < 8; row++) ctx.fillRect(0, row * 32 + 25, 128, 7);
    }
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 4;
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    return texture;
  }
  const wall = windowCanvas(false), lights = windowCanvas(true);
  const glass = [0xd6e6f5, 0xbfe0e0, 0xe6d3b8, 0xc9d3e6, 0xf0f2f5].map(color => new T.MeshPhongMaterial({
    color, map: wall, specular: 0x8899aa, shininess: 70, emissive: 0xffe9bd, emissiveMap: lights, emissiveIntensity: .0 }));
  const concrete = new T.MeshLambertMaterial({ color: 0xb9b6ae });
  const dark = new T.MeshLambertMaterial({ color: 0x3a3f46 });
  const beacon = new T.MeshBasicMaterial({ color: 0xff3a2a });
  const all = [...glass, concrete, dark];
  for (const m of [...all, beacon]) { m.userData.noSnow = true; m.userData.noSeason = true; }

  const geometryCache = new Map();
  function scaledBox(w, h, d, glassy) {
    // A box whose window texture tiles at real scale (12 m x 32 m per panel).
    const key = [w, h, d, glassy].map(v => typeof v === 'number' ? v.toFixed(1) : v).join();
    if (geometryCache.has(key)) return geometryCache.get(key);
    const g = new T.BoxGeometry(w, h, d);
    if (glassy) {
      const uv = g.attributes.uv, normal = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
        if (ny > .5) { uv.setXY(i, 0, 0); continue; }
        const width = nx > .5 ? d : w;
        uv.setXY(i, uv.getX(i) * width / 12, uv.getY(i) * h / 32);
      }
    }
    geometryCache.set(key, g);
    return g;
  }
  function part(group, geometry, material, x, y, z, yaw = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  }
  /* tower(group, x, groundY, z, {w, d, h, style, glass, yaw})
     styles: 'box', 'setback', 'round', 'pyramid', 'spire', 'slab' */
  function tower(group, x, y, z, spec) {
    const { w, d, h, yaw = 0 } = spec, style = spec.style ?? 'box', skin = glass[(spec.glass ?? 0) % glass.length];
    const local = (u, v) => [x + Math.cos(yaw) * u + Math.sin(yaw) * v, z - Math.sin(yaw) * u + Math.cos(yaw) * v];
    // Podium: a few storeys of darker glass at street level.
    const podium = Math.min(14, h * .12);
    part(group, scaledBox(w + 6, podium, d + 6, true), glass[3], x, y + podium / 2, z, yaw);
    let top = podium, cw = w, cd = d;
    if (style === 'round') {
      const radius = Math.min(w, d) / 2, g = new T.CylinderGeometry(radius, radius, h - podium, 24, 1, true);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * radius * 2 / 12, uv.getY(i) * (h - podium) / 32);
      part(group, g, skin, x, y + podium + (h - podium) / 2, z);
      part(group, new T.CylinderGeometry(radius * .97, radius * .97, 2, 24), concrete, x, y + h + 1, z);
      top = h + 2;
    } else if (style === 'setback') {
      const tiers = [[1, .55], [.78, .28], [.56, .17]];
      for (const [scale, share] of tiers) {
        const height = (h - podium) * share, tw = w * scale, td = d * scale;
        part(group, scaledBox(tw, height, td, true), skin, x, y + top + height / 2, z, yaw);
        part(group, scaledBox(tw + .6, 1.2, td + .6, false), concrete, x, y + top + height, z, yaw);
        top += height; cw = tw; cd = td;
      }
    } else {
      const shaft = h - podium;
      part(group, scaledBox(w, shaft, d, true), skin, x, y + podium + shaft / 2, z, yaw);
      // Vertical fins on the corners give the shaft some edge definition.
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const [fx, fz] = local(u * w / 2, v * d / 2);
        part(group, scaledBox(.8, shaft, .8, false), concrete, fx, y + podium + shaft / 2, fz, yaw);
      }
      top = h;
    }
    if (style === 'pyramid') {
      const cap = new T.ConeGeometry(Math.hypot(cw, cd) / 2, Math.max(cw, cd) * .9, 4, 1);
      const capMesh = part(group, cap, skin, x, y + top + Math.max(cw, cd) * .45, z, yaw + Math.PI / 4);
      capMesh.scale.set(1, 1, cd / cw);
      top += Math.max(cw, cd) * .9;
    } else if (style !== 'round') {
      part(group, scaledBox(cw + .5, 2.2, cd + .5, false), concrete, x, y + top + 1.1, z, yaw);
      part(group, scaledBox(cw * .45, 5, cd * .45, false), dark, x, y + top + 4.5, z, yaw);
      top += 7;
    }
    if (style === 'spire' || spec.spire) {
      const height = spec.spire ?? h * .22;
      part(group, new T.CylinderGeometry(.25, 1.2, height, 8), concrete, x, y + top + height / 2, z);
      const light = part(group, new T.SphereGeometry(.8, 8, 6), beacon, x, y + top + height + .4, z);
      light.userData.beacon = true;
    } else if (h > 120) {
      part(group, new T.CylinderGeometry(.15, .25, 14, 6), dark, x + cw * .2, y + top + 7, z);
      part(group, new T.SphereGeometry(.5, 6, 5), beacon, x + cw * .2, y + top + 14.3, z);
    }
  }
  // Merge every mesh of a group into one mesh per material (towers never move).
  function merge(container) {
    const byMaterial = new Map(), out = new T.Group();
    container.updateMatrixWorld(true);
    for (const child of container.children) {
      if (!child.isMesh) continue;
      let g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      g.applyMatrix4(child.matrix);
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push(g);
    }
    for (const [material, list] of byMaterial) {
      const merged = new T.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const total = list.reduce((sum, g) => sum + g.attributes.position.count * size, 0), array = new Float32Array(total);
        let offset = 0;
        for (const g of list) {
          const attribute = g.attributes[name], count = g.attributes.position.count * size;
          if (attribute) array.set(attribute.array.subarray(0, count), offset);
          offset += count;
        }
        merged.setAttribute(name, new T.BufferAttribute(array, size));
      }
      merged.computeBoundingSphere();
      for (const g of list) g.dispose();
      const mesh = new T.Mesh(merged, material);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      out.add(mesh);
    }
    return out;
  }
  const kit = {
    tower, merge, materials: all,
    // 0 = day, 1 = night: windows light up, beacons blink.
    setNight(level) {
      for (const m of glass) m.emissiveIntensity = level ? 1.25 : .04;
    },
    blink(time) { beacon.color.setHex(Math.sin(time * 3.4) > .2 ? 0xff3a2a : 0x3a0a08); }
  };
  createTowerKit.cache.set(T, kit);
  globalThis.ridgeTowerKits ??= new Set();
  globalThis.ridgeTowerKits.add(kit);
  return kit;
}
globalThis.ridgeSetCityNight = level => { for (const kit of globalThis.ridgeTowerKits ?? []) kit.setNight(level); };

/* ---------------- Granite City ---------------- */
const graniteCity = (() => {
  const corners = { cityNW: [1350, 700], cityMN: [1905, 700], cityNE: [2450, 700], citySE: [2450, 1300], cityMS: [1905, 1300], citySW: [1350, 1300] };
  const box = [1250, 610, 2550, 1390];
  const courses = [
    ['downtown-loop', 'Downtown Loop', 'city-boulevard city-main-west city-main-east city-broadway city-harbor-east city-harbor-west city-park -city-boulevard'],
    ['city-criterium', 'City Criterium (3 laps)', Array(3).fill('city-main-west city-main-east city-broadway city-harbor-east city-harbor-west city-park').join(' ')],
    ['center-street-eights', 'Center Street Figure 8', 'city-main-west city-center -city-harbor-east -city-broadway -city-main-east city-center city-harbor-west city-park']
  ];
  const straight = (a, b, n = 8) => Array.from({ length: n - 1 }, (_, i) => [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n]);
  function addRoads({ place, add, landmarks }) {
    Object.assign(place, corners);
    const city = { width: 13, lanes: 4, flags: 63, sampled: true };
    add('city-boulevard', 'Granite City Boulevard', 'squareEast', 'cityNW', 'city', [[420, 330], [700, 470], [980, 590], [1200, 660]], { width: 13, lanes: 4, flags: 63 });
    add('city-main-west', 'Main Street', 'cityNW', 'cityMN', 'city', straight(corners.cityNW, corners.cityMN), city);
    add('city-main-east', 'Main Street', 'cityMN', 'cityNE', 'city', straight(corners.cityMN, corners.cityNE), city);
    add('city-broadway', 'Broadway', 'cityNE', 'citySE', 'city', straight(corners.cityNE, corners.citySE), city);
    add('city-harbor-east', 'Harbor Street', 'citySE', 'cityMS', 'city', straight(corners.citySE, corners.cityMS), city);
    add('city-harbor-west', 'Harbor Street', 'cityMS', 'citySW', 'city', straight(corners.cityMS, corners.citySW), city);
    add('city-park', 'Park Avenue', 'citySW', 'cityNW', 'city', straight(corners.citySW, corners.cityNW), city);
    add('city-center', 'Center Street', 'cityMN', 'cityMS', 'city', straight(corners.cityMN, corners.cityMS), city);
    landmarks.push(['Granite City', 1905, 1000, 'city'], ['Granite Tower', 1990, 930, 'city']);
  }
  const inside = (x, z) => x > box[0] && x < box[2] && z > box[1] && z < box[3];
  // 0 outside, 1 inside, smooth over 180 m: used to level the ground under the city.
  function flat(x, z) {
    const dx = Math.max(box[0] - x, 0, x - box[2]), dz = Math.max(box[1] - z, 0, z - box[3]);
    const t = Math.max(0, Math.min(1, 1 - Math.hypot(dx, dz) / 180));
    return t * t * (3 - 2 * t);
  }
  // Everything that's a road: keep towers clear of them.
  const streets = [
    [corners.cityNW, corners.cityNE], [corners.cityNE, corners.citySE], [corners.citySE, corners.citySW], [corners.citySW, corners.cityNW],
    [corners.cityMN, corners.cityMS]
  ];
  function clearOfStreets(x, z, half) {
    for (const [[ax, az], [bx, bz]] of streets) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < half + 15) return false;
    }
    return true;
  }
  function build(T, ground) {
    const kit = createTowerKit(T), temp = new T.Group();
    let seed = 4411;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const styles = ['box', 'box', 'setback', 'round', 'pyramid', 'box', 'slab'];
    const centre = [1960, 980];
    // A grid of lots through and around the district; taller toward the centre.
    for (let x = box[0] - 60; x <= box[2] + 60; x += 58) for (let z = box[1] - 60; z <= box[3] + 60; z += 58) {
      const jx = x + (rand() - .5) * 10, jz = z + (rand() - .5) * 10;
      const w = 26 + rand() * 18, d = 24 + rand() * 18;
      if (!clearOfStreets(jx, jz, Math.max(w, d) / 2 + 3)) continue;
      if (rand() < .14) continue;                            // plazas and parks between towers
      const distance = Math.hypot(jx - centre[0], jz - centre[1]);
      const core = Math.max(0, 1 - distance / 900);
      const h = 40 + core * core * 210 + rand() * (60 + core * 90);
      const style = styles[Math.floor(rand() * styles.length)];
      kit.tower(temp, jx, ground(jx, jz) - .3, jz, { w: style === 'slab' ? w * 1.5 : w, d: style === 'slab' ? d * .6 : d, h,
        style: style === 'slab' ? 'box' : style, glass: Math.floor(rand() * 5), yaw: rand() < .25 ? .3 : 0 });
    }
    // Granite Tower: the tallest, with a spire, on the corner of Main and Center.
    kit.tower(temp, 1990, ground(1990, 760) - .3, 760, { w: 44, d: 44, h: 330, style: 'setback', glass: 4, spire: 70 });
    kit.tower(temp, 2140, ground(2140, 1220) - .3, 1220, { w: 40, d: 40, h: 270, style: 'round', glass: 1 });
    const group = kit.merge(temp);
    group.name = 'Granite City';
    return { group, kit };
  }
  return { addRoads, courses, inside, flat, build, region: ['city', 'Granite City'] };
})();

/* ---------------- Orlando skyline on the horizon ---------------- */
function createOrlandoSkyline(T) {
  const kit = createTowerKit(T), temp = new T.Group();
  // Downtown Orlando, roughly: a dense cluster of mid-rise and high-rise towers about 700 m wide,
  // the tallest near the middle. Heights are real-ish (60-135 m), shown at about four times the
  // size they'd really appear from 25-35 km so they read as a skyline instead of a speck.
  let seed = 707;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const towers = [];
  for (let k = 0; k < 34; k++) {
    const u = (rand() - .5) * 700, v = (rand() - .5) * 320, core = 1 - Math.min(1, Math.abs(u) / 380);
    towers.push([u, v, 22 + rand() * 18, 20 + rand() * 14, 45 + core * 80 + rand() * 30, ['box', 'setback', 'pyramid', 'box', 'round'][k % 5]]);
  }
  towers.push([0, 20, 40, 34, 135, 'setback'], [-120, -40, 36, 30, 125, 'pyramid'], [140, 30, 34, 34, 118, 'round']);
  for (const [u, v, w, d, h, style] of towers) kit.tower(temp, u, 0, v, { w, d, h, style, glass: Math.floor(rand() * 5) });
  const skyline = kit.merge(temp);
  skyline.name = 'Orlando skyline';
  const haze = new T.Color(0xb9c9d6);
  // Its own fog-free copies of the materials, faded toward the horizon haze like a distant city.
  skyline.traverse(child => {
    if (!child.isMesh) return;
    const m = child.material.clone();
    m.fog = false;
    if (m.color) m.color.lerp(haze, .45);
    child.material = m;
    child.userData.distantMaterial = true;
  });
  // Drawn 2.6 km out at real size, so the towers look about ten times taller than they would
  // from 25-35 km: enough to read as a skyline on the horizon without dominating the view.
  const DISTANCE = 2600;
  skyline.scale.setScalar(1.15);
  const orlando = { latitude: 28.5418, longitude: -81.3790 };
  return {
    group: skyline,
    /* latlon(x,z) gives the rider's real position; returns false (hidden) when unknown. */
    update(scene, camera, point, latlon, night, fogColor) {
      const here = latlon ? latlon(point.x, point.z) : null;
      if (!here) { skyline.visible = false; return; }
      if (skyline.parent !== scene) scene.add(skyline);
      const north = (orlando.latitude - here.latitude) * 111195;
      const east = (orlando.longitude - here.longitude) * 111195 * Math.cos(here.latitude * Math.PI / 180);
      const real = Math.hypot(north, east);
      // Close to downtown the real buildings take over; fade the horizon version out.
      skyline.visible = real > 6000;
      if (!skyline.visible) return;
      const dx = east / real, dz = -north / real;
      skyline.position.set(camera.position.x + dx * DISTANCE, camera.position.y - 14, camera.position.z + dz * DISTANCE);
      skyline.rotation.y = Math.atan2(dx, dz);
      for (const child of skyline.children) {
        const m = child.material;
        if (m.emissiveIntensity !== undefined) m.emissiveIntensity = night ? 1.1 : 0;
        if (m.color && fogColor && !m.userData.baseColor) m.userData.baseColor = m.color.clone();
        if (m.color && fogColor) m.color.copy(m.userData.baseColor).lerp(fogColor, night ? .35 : .5);
      }
    }
  };
}
