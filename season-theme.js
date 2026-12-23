'use strict';

/* Autumn and Halloween ride themes for every mapped ride (Seminole, Ridge Rider Earth, Granite
   Pass and uploaded GPX routes).

   Autumn
   - Foliage turns: every green surface in the scenery shifts to fall colour. Trees go red,
     orange and gold in patches; lawns and fields turn a dry golden-brown.
   - Golden late-afternoon light, falling leaves tumbling around you.
   - Leaf piles along both road edges, bright maples, and a roadside scene every 100 m: hay bales
     with pumpkins, scarecrows, apple cider stands, pumpkin patches, corn stalk bundles.
   - Wooden harvest arches over the road (HARVEST FESTIVAL, PUMPKIN PATCH, ...).

   Halloween
   - A purple night with a big orange moon and low drifting mist; greenery goes dead and brown.
   - Glowing jack-o'-lanterns lining the road (the nearest ones really light the road).
   - Bare black dead trees, graveyards with iron fences, haunted houses with glowing windows,
     floating ghosts, creepy scarecrows, bats circling overhead, a witch flying across the moon.
   - Spooky arches: TRICK OR TREAT, HAUNTED HOLLOW, TURN BACK NOW...

   Built in 100 m stretches just ahead of you and dropped behind you, merged per material. */
function createSeasonDecor(T) {
  const K = graniteChristmas.kit(T);
  const { geo, part, frame, rand, setSeed } = K;
  const decor = new T.Group();
  decor.name = 'Season theme';
  let kind = 'autumn';

  /* ---------------- Recolour the scenery (shader patch) ---------------- */
  const season = { value: 0 };     // 0 off, 1 autumn, 2 halloween
  const patched = new WeakSet();
  const patchable = m => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.userData?.noSeason;
  function patch(material) {
    if (patched.has(material)) return;
    patched.add(material);
    const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
    material.onBeforeCompile = function (shader, renderer) {
      previous?.call(this, shader, renderer);
      if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.vertexShader.includes('#include <defaultnormal_vertex>') ||
        !shader.fragmentShader.includes('#include <color_fragment>')) return;
      shader.uniforms.ridgeSeason = season;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vRidgeWorld;\nvarying float vRidgeUp;\nvoid main() {')
        .replace('#include <defaultnormal_vertex>',
          '#include <defaultnormal_vertex>\n  vRidgeUp = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz ).y;')
        .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec4 ridgeLocal = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      ridgeLocal = instanceMatrix * ridgeLocal;
    #endif
    vRidgeWorld = ( modelMatrix * ridgeLocal ).xyz;
  }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float ridgeSeason;\nvarying vec3 vRidgeWorld;\nvarying float vRidgeUp;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  if ( ridgeSeason > 0.5 ) {
    vec3 c = diffuseColor.rgb;
    float green = smoothstep( 0.0, .07, c.g - max( c.r, c.b ) );
    if ( green > 0.0 ) {
      float luma = dot( c, vec3( .3, .59, .11 ) );
      float n = fract( sin( dot( floor( vRidgeWorld.xz / 7.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
      float ground = smoothstep( .6, .92, vRidgeUp );
      vec3 target;
      if ( ridgeSeason < 1.5 ) {
        vec3 leaf = n < .3 ? vec3( .78, .2, .07 ) : n < .62 ? vec3( .93, .5, .1 ) : n < .9 ? vec3( .95, .74, .17 ) : vec3( .45, .5, .16 );
        vec3 grass = mix( vec3( .55, .46, .2 ), vec3( .66, .56, .27 ), n );
        target = mix( leaf, grass, ground ) * ( .5 + luma * 1.5 );
      } else {
        target = mix( vec3( .22, .18, .11 ), vec3( .3, .28, .15 ), n ) * ( .45 + luma * 1.1 );
      }
      diffuseColor.rgb = mix( c, target, green * mix( .92, .72, ground ) );
    }
  }`);
    };
    material.customProgramCacheKey = function () { return (previousKey ? previousKey.call(this) : '') + '|ridge-season'; };
    material.needsUpdate = true;
  }
  function isCreature(object) {
    if (object.name === 'Seminole wildlife' || object === decor) return true;
    for (const child of object.children) if (child.isSkinnedMesh || child.isBone) return true;
    return false;
  }
  function recolour(root) {
    const walk = object => {
      if (isCreature(object)) return;
      if (object.isMesh && !object.isSkinnedMesh) for (const m of [object.material].flat()) if (patchable(m)) patch(m);
      for (const child of object.children) walk(child);
    };
    walk(root);
  }

  /* ---------------- Materials ---------------- */
  const lambert = (color, more = {}) => {
    const m = new T.MeshLambertMaterial({ color, ...more });
    m.userData.noSeason = true;
    return m;
  };
  const basic = color => { const m = new T.MeshBasicMaterial({ color }); m.userData.noSeason = true; return m; };
  const M = {
    pumpkin: lambert(0xe2761c), pumpkinDark: lambert(0xc45d12), stem: lambert(0x4f5a22), straw: lambert(0xd6b35a), strawDark: lambert(0xb08f3c),
    twine: lambert(0x7a5a2a), wood: lambert(0x6b4628), woodDark: lambert(0x3d2817), burlap: lambert(0xc9a878), plaid: lambert(0xa3282a),
    denim: lambert(0x3d5675), corn: lambert(0xc9b26b), cornTop: lambert(0xa68b46), apple: lambert(0xb5161b), appleGreen: lambert(0x8fb339),
    leaves: [lambert(0xc0391b), lambert(0xe07a1f), lambert(0xe8b230), lambert(0x9c2a17)],
    stone: lambert(0x8b8d8f), stoneDark: lambert(0x5d6063), iron: lambert(0x1b1b1f), bark: lambert(0x231a14), house: lambert(0x3b3540),
    roof: lambert(0x1f1a24), ghost: new T.MeshLambertMaterial({ color: 0xf2f4ff, transparent: true, opacity: .78, emissive: 0x404a66, depthWrite: false }),
    black: lambert(0x0d0d10), face: basic(0xffb63a), windowOrange: basic(0xffa23c), windowGreen: basic(0x9dff6a), eye: basic(0x111111)
  };
  M.ghost.userData.noSeason = true;
  const glowTexture = (inner, outer) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner); g.addColorStop(.35, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    return texture;
  };
  const lanternGlow = new T.SpriteMaterial({ map: glowTexture('rgba(255,170,60,.9)', 'rgba(255,120,20,.3)'), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false });

  /* ---------------- Builders ---------------- */
  function pumpkin(group, x, y, z, size, face, lit = false) {
    const at = frame(x, y, z, face);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      part(group, geo.sphere, k % 2 ? M.pumpkin : M.pumpkinDark, ...at(Math.cos(a) * size * .22, size * .42, Math.sin(a) * size * .22),
        size * .3, size * .4, size * .3, a);
    }
    part(group, geo.sphere, M.pumpkin, ...at(0, size * .42, 0), size * .42, size * .41, size * .42);
    part(group, geo.cylinder, M.stem, ...at(0, size * .86, 0), size * .05, size * .16, size * .05, face, .25);
    if (lit) {
      // Carved face on the side facing the road: two triangle-ish eyes, a nose and a jagged grin.
      for (const u of [-1, 1]) part(group, geo.box, M.face, ...at(u * size * .16, size * .52, size * .41), size * .12, size * .1, size * .04, face, 0, 0);
      part(group, geo.box, M.face, ...at(0, size * .42, size * .43), size * .06, size * .06, size * .04, face);
      part(group, geo.box, M.face, ...at(0, size * .28, size * .41), size * .34, size * .07, size * .04, face);
      for (const u of [-.1, .1]) part(group, geo.box, M.face, ...at(u * size, size * .33, size * .42), size * .06, size * .06, size * .04, face);
    }
  }
  function hayBale(group, x, y, z, yaw) {
    const at = frame(x, y, z, yaw);
    part(group, geo.box, M.straw, ...at(0, .33, 0), 1.25, .62, .62, yaw);
    for (const u of [-.3, .3]) part(group, geo.box, M.twine, ...at(u, .33, 0), .04, .64, .64, yaw);
  }
  function cornStalks(group, x, y, z, yaw) {
    const at = frame(x, y, z, yaw);
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2, r = .18 + (k % 2) * .08;
      part(group, geo.cylinder, M.corn, ...at(Math.cos(a) * r, 1.1, Math.sin(a) * r), .03, 2.2, .03, a, Math.cos(a) * .12, Math.sin(a) * .12);
      part(group, geo.cone, M.cornTop, ...at(Math.cos(a) * r * 1.6, 2.35, Math.sin(a) * r * 1.6), .14, .6, .05, a);
    }
    part(group, geo.cylinder, M.twine, ...at(0, .9, 0), .3, .1, .3);
  }
  function scarecrow(group, x, y, z, face, creepy = false) {
    const at = frame(x, y, z, face);
    part(group, geo.cylinder, M.wood, ...at(0, 1.1, -.1), .05, 2.2, .05);
    part(group, geo.box, M.wood, ...at(0, 1.75, -.1), 1.6, .07, .07, face);
    part(group, geo.box, creepy ? M.black : M.plaid, ...at(0, 1.55, 0), .55, .65, .28, face);
    part(group, geo.box, creepy ? M.house : M.denim, ...at(0, 1.05, 0), .45, .4, .26, face);
    for (const u of [-1, 1]) {
      part(group, geo.box, creepy ? M.black : M.plaid, ...at(u * .55, 1.75, 0), .6, .16, .16, face);
      part(group, geo.cone, M.straw, ...at(u * .9, 1.75, 0), .09, .22, .09, face, 0, u * Math.PI / 2);
      part(group, geo.box, creepy ? M.house : M.denim, ...at(u * .12, .7, 0), .16, .5, .16, face);
    }
    part(group, geo.sphere, M.burlap, ...at(0, 2.1, 0), .24, .27, .24);
    part(group, geo.cylinder, M.strawDark, ...at(0, 2.33, 0), .42, .04, .42);
    part(group, geo.cone, M.strawDark, ...at(0, 2.47, 0), .2, .3, .2, face);
    if (creepy) for (const u of [-1, 1]) part(group, geo.sphere, M.windowOrange, ...at(u * .08, 2.14, .2), .035, .035, .02);
    else for (const u of [-1, 1]) part(group, geo.sphere, M.eye, ...at(u * .08, 2.14, .21), .03, .03, .02);
  }
  function ciderStand(group, x, y, z, face) {
    const at = frame(x, y, z, face);
    part(group, geo.box, M.wood, ...at(0, .5, 0), 2.6, 1, .9, face);
    for (const u of [-1.2, 1.2]) part(group, geo.box, M.woodDark, ...at(u, 1.3, -.35), .1, 2.6, .1, face);
    part(group, geo.box, M.plaid, ...at(0, 2.6, -.1), 3, .1, 1.4, face, -.2);
    K.board(group, K.plaque('APPLE CIDER', '#7a3b12', '#f2b33d'), ...at(0, 1.9, -.3), 2.3, .45, face);
    for (let k = 0; k < 10; k++) part(group, geo.sphere, k % 3 ? M.apple : M.appleGreen, ...at(-1 + k * .22, 1.08, .1 + (k % 2) * .15), .09, .09, .09);
    for (const u of [-1.7, 1.7]) hayBale(group, ...at(u, 0, .3), face);
    pumpkin(group, ...at(1.7, .62, .3), .55, face);
  }
  function maple(group, x, y, z, h) {
    part(group, geo.cylinder, M.bark, x, y + h * .28, z, h * .05, h * .56, h * .05);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.9 + rand(), r = h * (.12 + rand() * .14);
      part(group, geo.sphere, M.leaves[(k + Math.floor(rand() * 4)) % 4], x + Math.cos(a) * r, y + h * (.6 + rand() * .25), z + Math.sin(a) * r,
        h * .2, h * .17, h * .2);
    }
  }
  function leafPile(group, x, y, z, yaw) {
    for (let k = 0; k < 2; k++)
      part(group, geo.sphere, M.leaves[Math.floor(rand() * 4)], x + (rand() - .5) * .6, y - .02, z + (rand() - .5) * .6,
        .75 + rand() * .45, .38 + rand() * .2, .6 + rand() * .35, yaw);
  }
  function deadTree(group, x, y, z, h) {
    const branch = (bx, by, bz, length, radius, yaw, tilt, depth) => {
      const dx = Math.sin(tilt) * Math.sin(yaw), dy = Math.cos(tilt), dz = Math.sin(tilt) * Math.cos(yaw);
      part(group, geo.cylinder, M.bark, bx + dx * length / 2, by + dy * length / 2, bz + dz * length / 2, radius, length, radius, yaw, tilt);
      if (depth === 0) return;
      const ex = bx + dx * length, ey = by + dy * length, ez = bz + dz * length;
      for (let k = 0; k < 2 + (depth > 1 ? 1 : 0); k++)
        branch(ex, ey, ez, length * (.55 + rand() * .2), radius * .6, yaw + (k - 1) * 1.6 + rand() * .8, .5 + rand() * .6, depth - 1);
    };
    branch(x, y, z, h * .45, h * .045, rand() * 6, .05, 3);
  }
  function gravestone(group, x, y, z, face, i) {
    const at = frame(x, y, z, face), tilt = (rand() - .5) * .25;
    if (i % 3 === 0) {
      part(group, geo.box, M.stone, ...at(0, .6, 0), .14, 1.2, .14, face, 0, tilt);
      part(group, geo.box, M.stone, ...at(0, .85, 0), .62, .14, .14, face, 0, tilt);
    } else {
      part(group, geo.box, i % 2 ? M.stone : M.stoneDark, ...at(0, .45, 0), .7, .9, .16, face, 0, tilt);
      part(group, geo.cylinder, i % 2 ? M.stone : M.stoneDark, ...at(0, .9, 0), .35, .16, .35, face, Math.PI / 2, 0);
    }
  }
  function graveyard(group, x, y, z, face, count) {
    const at = frame(x, y, z, face);
    for (let k = 0; k < count; k++) gravestone(group, ...at(-4 + (k % 4) * 2.6 + (rand() - .5), 0, -1 - Math.floor(k / 4) * 2.4), face, k);
    // Iron fence along the road side, with spiked posts.
    for (let u = -5.5; u <= 5.5; u += .5) {
      part(group, geo.box, M.iron, ...at(u, .65, 1.2), .04, 1.3, .04, face);
      part(group, geo.cone, M.iron, ...at(u, 1.36, 1.2), .05, .14, .05, face);
    }
    for (const h of [.25, 1.1]) part(group, geo.box, M.iron, ...at(0, h, 1.2), 11.2, .05, .04, face);
  }
  function hauntedHouse(group, x, y, z, face) {
    const at = frame(x, y, z, face);
    part(group, geo.box, M.house, ...at(0, 3.2, 0), 9, 6.4, 7, face, 0, .02);
    part(group, geo.cone, M.roof, ...at(0, 8.1, 0), 6.8, 3.4, 5.4, face + Math.PI / 4);
    part(group, geo.cylinder, M.house, ...at(3.6, 5, 2.4), 1.3, 10, 1.3);
    part(group, geo.cone, M.roof, ...at(3.6, 11.4, 2.4), 1.8, 3, 1.8);
    for (const [u, v, glowMat] of [[-2.5, 1.8, M.windowOrange], [0, 1.8, M.windowGreen], [-2.5, 4.6, M.windowGreen], [0, 4.6, M.windowOrange], [3.6, 7.2, M.windowOrange]])
      part(group, geo.box, glowMat, ...at(u, v, u === 3.6 ? 3.05 : 3.52), .9, 1.2, .06, face);
    part(group, geo.box, M.woodDark, ...at(2.2, 1.1, 3.52), 1.2, 2.2, .08, face);
    for (const u of [-3.1, -1.9, -.6, .6]) part(group, geo.box, M.woodDark, ...at(u, 4.6, 3.56), .3, 1.3, .05, face, 0, (rand() - .5) * .4);
    deadTree(group, ...at(-6.5, 0, 2), 9);
  }
  function ghost(x, y, z) {
    const g = new T.Group();
    part(g, geo.sphere, M.ghost, 0, 1.6, 0, .42, .45, .42);
    part(g, geo.cone, M.ghost, 0, .95, 0, .55, 1.3, .55, 0, Math.PI);
    for (const u of [-1, 1]) part(g, geo.sphere, M.black, u * .14, 1.68, .37, .07, .1, .04);
    part(g, geo.sphere, M.black, 0, 1.45, .4, .09, .12, .04);
    for (const u of [-1, 1]) part(g, geo.cone, M.ghost, u * .5, 1.35, 0, .12, .6, .12, 0, 0, u * 1.9);
    g.position.set(x, y, z);
    g.userData.ghost = { base: y, phase: rand() * 6 };
    return g;
  }
  function arch(group, route, d, text, background, accent, ground) {
    const p = place(route, d, 0, ground), width = Math.max(13, p.half * 2 + 5);
    const at = frame(p.x, p.y, p.z, p.yaw);
    for (const u of [-1, 1]) {
      part(group, geo.box, M.woodDark, ...at(u * width / 2, 3.4, 0), .32, 6.8, .32, p.yaw);
      if (kind === 'autumn') { hayBale(group, ...at(u * (width / 2 + 1.2), 0, 0), p.yaw); pumpkin(group, ...at(u * (width / 2 + 1.2), .62, 0), .6, p.yaw); }
      else pumpkin(group, ...at(u * (width / 2 + 1), 0, .6), .8, p.yaw + Math.PI, true);
    }
    part(group, geo.box, M.woodDark, ...at(0, 6.6, 0), width + .6, .3, .3, p.yaw);
    K.board(group, K.plaque(text, background, accent), ...at(0, 5.6, 0), width - 2, 1.9, p.yaw);
  }

  /* ---------------- Falling leaves (autumn) ---------------- */
  const LEAVES = 320;
  const leafGeometry = new T.PlaneGeometry(.16, .12);
  const leafMat = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: false });
  leafMat.userData.noSeason = true;
  const fallingLeaves = new T.InstancedMesh(leafGeometry, leafMat, LEAVES);
  fallingLeaves.frustumCulled = false;
  const leafSeed = [], leafColors = [0xc0391b, 0xe07a1f, 0xe8b230, 0x9c2a17, 0xd9581f];
  for (let i = 0; i < LEAVES; i++) {
    leafSeed.push([Math.random() * 50 - 25, Math.random() * 14, Math.random() * 50 - 25, Math.random() * 10, .6 + Math.random() * .7]);
    fallingLeaves.setColorAt(i, new T.Color(leafColors[i % leafColors.length]));
  }
  const dummy = new T.Object3D();

  /* ---------------- Halloween sky: orange moon, bats, witch, mist ---------------- */
  const moon = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const halo = ctx.createRadialGradient(128, 128, 56, 128, 128, 128);
    halo.addColorStop(0, 'rgba(255,150,60,.45)'); halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, 256, 256);
    const face = ctx.createRadialGradient(115, 112, 8, 128, 128, 60);
    face.addColorStop(0, '#ffe2a8'); face.addColorStop(1, '#f08c2c');
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(128, 128, 58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(170,80,20,.3)';
    for (const [x, y, r] of [[108, 112, 13], [148, 104, 8], [138, 146, 15], [110, 150, 7]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
    sprite.scale.setScalar(260);
    return sprite;
  })();
  const moonDirection = new T.Vector3();
  const bats = [];
  const batGroup = new T.Group();
  for (let i = 0; i < 14; i++) {
    const bat = new T.Group();
    part(bat, geo.sphere, M.black, 0, 0, 0, .08, .07, .12);
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new T.Group();
      part(pivot, geo.box, M.black, side * .2, 0, 0, .4, .01, .2);
      part(pivot, geo.box, M.black, side * .42, -.02, -.05, .1, .01, .12);
      bat.add(pivot);
      wings.push(pivot);
    }
    bat.userData = { wings, phase: Math.random() * 10, radius: 4 + Math.random() * 9, height: 5 + Math.random() * 8, speed: .5 + Math.random() * .5 };
    batGroup.add(bat);
    bats.push(bat);
  }
  const witch = new T.Group();
  {
    part(witch, geo.cylinder, M.woodDark, 0, 0, 0, .05, 2.2, .05, 0, Math.PI / 2);
    part(witch, geo.cone, M.strawDark, 0, 0, -1.25, .22, .5, .22, 0, -Math.PI / 2);
    part(witch, geo.cone, M.black, 0, .5, -.2, .4, 1.1, .35);
    part(witch, geo.sphere, M.appleGreen, 0, 1.15, -.15, .17, .18, .17);
    part(witch, geo.cylinder, M.black, 0, 1.3, -.15, .35, .04, .35);
    part(witch, geo.cone, M.black, 0, 1.62, -.2, .2, .65, .2, 0, -.3);
    part(witch, geo.cone, M.black, 0, .35, -.85, .35, .9, .1, 0, -Math.PI / 2);
    witch.scale.setScalar(2.4);
  }
  const mist = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    for (let k = 0; k < 40; k++) {
      const x = Math.random() * 128, y = Math.random() * 128, r = 12 + Math.random() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(120,100,150,.22)'); g.addColorStop(1, 'rgba(120,100,150,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    }
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(3, 3);
    const group = new T.Group();
    for (let k = 0; k < 3; k++) {
      const layer = new T.Mesh(new T.PlaneGeometry(140, 140), new T.MeshBasicMaterial({ map: texture, transparent: true, opacity: .3,
        depthWrite: false, fog: true }));
      layer.rotation.x = -Math.PI / 2;
      layer.position.y = .35 + k * .45;
      layer.material.userData.noSeason = true;
      group.add(layer);
    }
    group.userData.texture = texture;
    return group;
  })();
  const lanternLights = [0, 1].map(() => { const l = new T.PointLight(0xff8a2a, 0, 14, 1.4); return l; });
  const sky = new T.Group();
  sky.add(moon, batGroup, witch, mist, ...lanternLights);

  /* ---------------- Stretches ---------------- */
  const STRETCH = 100;
  const stretches = new Map();
  let routeRef = null;
  function place(route, distance, lateral, ground) {
    const marker = route.at(distance);
    const x = marker.x + Math.cos(marker.yaw) * lateral, z = marker.z - Math.sin(marker.yaw) * lateral;
    const y = ground ? ground(x, z) : marker.y;
    return { x, z, y: Number.isFinite(y) ? y : marker.y, yaw: marker.yaw, half: Math.max(3.2, (marker.width || 7) / 2),
      face: Math.atan2(-Math.sign(lateral || 1) * Math.cos(marker.yaw), Math.sign(lateral || 1) * Math.sin(marker.yaw)) };
  }
  const edge = (route, d) => place(route, d, 0).half;

  function autumnStretch(temp, route, index, start, end, ground) {
    for (let d = start; d < end; d += 9) for (const side of [-1, 1]) {
      const p = place(route, d + rand() * 4, side * (edge(route, d) + 1 + rand() * .8), ground);
      leafPile(temp, p.x, p.y, p.z, p.yaw);
    }
    for (let k = 0; k < 2; k++) {
      const d = start + 20 + k * 45 + rand() * 10, side = (k + index) % 2 ? 1 : -1;
      const p = place(route, d, side * (edge(route, d) + 6 + rand() * 6), ground);
      maple(temp, p.x, p.y, p.z, 5 + rand() * 3);
    }
    const d = start + 55, side = index % 2 ? 1 : -1, choice = index % 6;
    const p = place(route, d, side * (edge(route, d) + 4.5), ground), at = frame(p.x, p.y, p.z, p.face);
    if (choice === 0) {
      hayBale(temp, ...at(0, 0, 0), p.face); hayBale(temp, ...at(1.3, 0, 0), p.face); hayBale(temp, ...at(.65, .62, 0), p.face);
      for (const [u, s] of [[-1.2, .7], [2.3, .55], [.65, .5]]) pumpkin(temp, ...at(u, u === .65 ? 1.24 : 0, .6), s, p.face);
      cornStalks(temp, ...at(-2.6, 0, -.4), p.face);
    } else if (choice === 1) {
      scarecrow(temp, ...at(0, 0, 0), p.face);
      for (let k = 0; k < 4; k++) pumpkin(temp, ...at(-1.5 + k, 0, 1 + (k % 2) * .5), .45 + rand() * .3, p.face);
    } else if (choice === 2) {
      ciderStand(temp, ...at(0, 0, 0), p.face);
    } else if (choice === 3) {
      for (let k = 0; k < 10; k++) pumpkin(temp, ...at(-4 + rand() * 8, 0, -2 + rand() * 3.5), .4 + rand() * .45, p.face + rand());
      K.board(temp, K.plaque('PUMPKIN PATCH', '#7a3b12', '#f2b33d'), ...at(0, 1.6, 1.6), 2.6, .5, p.face);
      for (const u of [-1.1, 1.1]) part(temp, geo.box, M.woodDark, ...at(u, .7, 1.6), .08, 1.4, .08, p.face);
    } else if (choice === 4) {
      for (const u of [-3, 0, 3]) cornStalks(temp, ...at(u, 0, 0), p.face);
      hayBale(temp, ...at(1.5, 0, .9), p.face); pumpkin(temp, ...at(1.5, .62, .9), .5, p.face);
    } else {
      scarecrow(temp, ...at(0, 0, -.5), p.face);
      hayBale(temp, ...at(-1.6, 0, .4), p.face); pumpkin(temp, ...at(-1.6, .62, .4), .55, p.face);
      cornStalks(temp, ...at(1.6, 0, 0), p.face);
    }
    if (index % 4 === 2) {
      const signs = ['HARVEST FESTIVAL', 'PUMPKIN PATCH ➜', 'APPLE ORCHARD', 'HAPPY FALL Y’ALL'];
      arch(temp, route, start + 30, signs[(index / 4 | 0) % signs.length], '#7a3b12', '#f2b33d', ground);
    }
  }

  function halloweenStretch(temp, extras, heads, route, index, start, end, ground) {
    for (let k = Math.ceil(start / 22); k * 22 < end; k++) {
      const d = k * 22, side = k % 2 ? 1 : -1;
      const p = place(route, d, side * (edge(route, d) + 1.3), ground);
      pumpkin(temp, p.x, p.y, p.z, .55 + (k % 3) * .1, p.face, true);
      heads.push(new T.Vector3(p.x, p.y + .4, p.z));
      const halo = new T.Sprite(lanternGlow);
      halo.scale.setScalar(1.6);
      halo.position.set(p.x, p.y + .35, p.z);
      extras.push(halo);
    }
    for (let k = 0; k < 3; k++) {
      const d = start + 10 + k * 32 + rand() * 10, side = (k + index) % 2 ? -1 : 1;
      const p = place(route, d, side * (edge(route, d) + 5 + rand() * 9), ground);
      deadTree(temp, p.x, p.y, p.z, 6 + rand() * 4);
    }
    const d = start + 55, side = index % 2 ? 1 : -1, choice = index % 6;
    const p = place(route, d, side * (edge(route, d) + 5), ground), at = frame(p.x, p.y, p.z, p.face);
    if (choice === 0 || choice === 4) {
      graveyard(temp, ...at(0, 0, -1), p.face, choice === 0 ? 8 : 5);
      if (choice === 4) extras.push(ghost(...at(2, 0, -3)));
    } else if (choice === 1) {
      const q = place(route, d, side * (edge(route, d) + 17), ground);
      hauntedHouse(temp, q.x, q.y, q.z, q.face);
    } else if (choice === 2) {
      for (let k = 0; k < 3; k++) extras.push(ghost(...at(-3 + k * 3, .4 + rand() * .6, -1 - rand() * 2)));
      deadTree(temp, ...at(0, 0, -4), 7);
    } else if (choice === 3) {
      scarecrow(temp, ...at(0, 0, 0), p.face, true);
      for (let k = 0; k < 3; k++) pumpkin(temp, ...at(-1.2 + k * 1.2, 0, 1), .5, p.face, true);
    } else {
      hayBale(temp, ...at(0, 0, 0), p.face); hayBale(temp, ...at(1.3, 0, 0), p.face);
      pumpkin(temp, ...at(0, .62, .1), .6, p.face, true); pumpkin(temp, ...at(1.3, .62, .1), .5, p.face, true);
      deadTree(temp, ...at(-2.5, 0, -1), 6);
    }
    if (index % 4 === 2) {
      const signs = ['TRICK OR TREAT', 'HAUNTED HOLLOW', 'TURN BACK NOW', 'BEWARE'];
      arch(temp, route, start + 30, signs[(index / 4 | 0) % signs.length], '#2a0f33', '#ff8a1f', ground);
    }
  }

  function buildStretch(route, index, ground, length) {
    const group = new T.Group(), temp = new T.Group(), extras = [], heads = [];
    setSeed(index * 6151 + (kind === 'autumn' ? 3 : 7));
    const start = index * STRETCH, end = Math.min(length, start + STRETCH);
    if (kind === 'autumn') autumnStretch(temp, route, index, start, end, ground);
    else halloweenStretch(temp, extras, heads, route, index, start, end, ground);
    for (const mesh of K.merged(temp)) group.add(mesh);
    for (const child of [...temp.children]) group.add(child);
    for (const extra of extras) group.add(extra);
    group.userData.heads = heads;
    return group;
  }
  function drop(index) {
    const group = stretches.get(index);
    decor.remove(group);
    group.traverse(child => { if (child.isMesh && !Object.values(geo).includes(child.geometry)) child.geometry.dispose(); });
    stretches.delete(index);
  }
  function clear() { for (const index of [...stretches.keys()]) drop(index); }

  let lastRecolour = -Infinity;
  return {
    setKind(next) {
      if (next === kind) return;
      kind = next;
      clear();
    },
    hide() {
      season.value = 0;
      decor.parent?.remove(decor);
    },
    update(scene3d, route, point, ground, camera, now, map) {
      if (!route?.at || !point) return;
      if (decor.parent !== scene3d) scene3d.add(decor);
      season.value = kind === 'autumn' ? 1 : 2;
      if (now - lastRecolour > 1.5) { recolour(scene3d); lastRecolour = now; }
      const halloween = kind === 'halloween';

      // Light: golden afternoon for autumn, orange moonlight and purple dark for Halloween.
      if (map?.direct) {
        if (halloween) {
          map.direct.color.setHex(0xff9a55);
          map.direct.intensity = .38;
        } else {
          map.direct.color.setHex(0xffc489);
        }
      }
      if (halloween && map?.ambient) map.ambient.intensity = Math.max(map.ambient.intensity, .26);

      // Falling leaves around you (autumn).
      if (!halloween) {
        if (fallingLeaves.parent !== decor) decor.add(fallingLeaves);
        for (let i = 0; i < LEAVES; i++) {
          const [ox, oh, oz, phase, speed] = leafSeed[i];
          const h = ((oh - now * speed) % 14 + 14) % 14;
          dummy.position.set(camera.position.x + ox + Math.sin(now * .7 + phase) * 1.2, camera.position.y - 3 + h, camera.position.z + oz + Math.cos(now * .5 + phase) * .8);
          dummy.rotation.set(now * 2 * speed + phase, now * 1.3 + phase, now * 1.7 * speed);
          dummy.updateMatrix();
          fallingLeaves.setMatrixAt(i, dummy.matrix);
        }
        fallingLeaves.instanceMatrix.needsUpdate = true;
      } else if (fallingLeaves.parent) decor.remove(fallingLeaves);

      // Halloween sky.
      if (halloween) {
        if (sky.parent !== decor) decor.add(sky);
        const heading = point.yaw + .4;
        moonDirection.set(-Math.sin(heading) * .9, .28, -Math.cos(heading) * .9).normalize();
        moon.position.copy(camera.position).addScaledVector(moonDirection, 1300);
        if (map?.direct) map.direct.position.copy(moonDirection).multiplyScalar(100);
        // Witch crosses in front of the moon every 45 s or so.
        const t = (now % 45) / 12;
        witch.visible = t < 1;
        if (witch.visible) {
          const across = new T.Vector3(Math.cos(heading), 0, -Math.sin(heading));
          witch.position.copy(camera.position).addScaledVector(moonDirection, 420).addScaledVector(across, (t - .5) * 520);
          witch.position.y += Math.sin(t * Math.PI * 4) * 6 - 20;
          witch.rotation.set(0, Math.atan2(across.x, across.z) + Math.PI / 2, Math.sin(now * 2) * .1);
          witch.scale.setScalar(9);
        }
        // Bats circle above the road ahead.
        const ahead = route.at(point.distance + 18);
        for (const bat of bats) {
          const u = bat.userData, a = now * u.speed + u.phase;
          bat.position.set(ahead.x + Math.cos(a) * u.radius, (ahead.y ?? point.y) + u.height + Math.sin(a * 2.3) * .8, ahead.z + Math.sin(a) * u.radius);
          bat.rotation.y = -a;
          const flap = Math.sin(now * 16 + u.phase) * .9;
          u.wings[0].rotation.z = flap; u.wings[1].rotation.z = -flap;
        }
        // Mist hugs the ground around you, slowly drifting.
        mist.position.set(camera.position.x, (ground ? ground(camera.position.x, camera.position.z) : point.y), camera.position.z);
        mist.userData.texture.offset.set(now * .006, now * .004);
      } else if (sky.parent) decor.remove(sky);

      // Stretches from 70 m behind to 550 m ahead, one new stretch per frame at most.
      const length = route.length ?? route.courseLength ?? Infinity;
      if (routeRef !== route) { clear(); routeRef = route; }
      const first = Math.max(0, Math.floor((point.distance - 70) / STRETCH)), last = Math.floor((point.distance + 550) / STRETCH);
      for (const index of [...stretches.keys()]) if (index < first || index > last) drop(index);
      for (let index = first; index <= last; index++) {
        if (stretches.has(index) || index * STRETCH >= length) continue;
        const group = buildStretch(route, index, ground, length);
        stretches.set(index, group);
        decor.add(group);
        break;
      }

      if (halloween) {
        // Ghosts bob; the two nearest jack-o'-lanterns really light the road.
        const heads = [];
        for (const group of stretches.values()) {
          heads.push(...group.userData.heads);
          for (const child of group.children) if (child.userData.ghost) {
            const g = child.userData.ghost;
            child.position.y = g.base + Math.sin(now * 1.3 + g.phase) * .35;
            child.rotation.y = Math.sin(now * .6 + g.phase) * .6;
          }
        }
        heads.sort((a, b) => Math.hypot(a.x - point.x, a.z - point.z) - Math.hypot(b.x - point.x, b.z - point.z));
        const flicker = .85 + Math.sin(now * 13) * .08 + Math.sin(now * 23) * .07;
        lanternLights.forEach((light, i) => {
          const head = heads[i];
          light.intensity = head ? 26 * flicker : 0;
          if (head) light.position.copy(head);
        });
      }
    }
  };
}
