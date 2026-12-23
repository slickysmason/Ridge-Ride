'use strict';

/*
 * Ridge Ride renderer upgrade ("pro")
 * ---------------------------------------------------------------
 * Loaded right after graphics.js. Everything here layers onto the existing
 * worlds without touching gameplay, routes or the HUD:
 *
 *  - Cascaded sun shadows: a sharp near cascade around the rider plus a wide,
 *    slowly refreshed far cascade, blended per pixel. Patched into the shared
 *    lighting chunk, so every built-in material gets it.
 *  - Image-based lighting: the sky shader is captured into a prefiltered
 *    environment map (PMREM), so PBR surfaces pick up real sky light and
 *    reflections. Rebuilt only when the sky changes (lighting preset, theme).
 *  - PBR material upgrade: Lambert/Phong scenery materials get physically based
 *    twins (MeshStandardMaterial) that share colours, textures and shader patches
 *    with the original, so code that changes the original still works.
 *  - Slope-blended terrain: grass, dirt and rock blended by the real slope of the
 *    elevation mesh, with triplanar rock on steep faces.
 *  - Shadow casters/receivers flagged on the mapped worlds, which previously
 *    rendered with no sun shadows at all.
 *
 * Quality: low = untouched original path. medium = PBR + IBL + two 1024
 * cascades. high = 2048 near cascade. ultra = 4096 near / 2048 far.
 */
const RidgePro = (() => {
  const T = THREE;

  /* ---------------- Capabilities ---------------- */
  const backend = { api: 'unknown', webgpuAvailable: typeof navigator !== 'undefined' && Boolean(navigator.gpu) };
  function detect(renderer) {
    backend.api = renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1';
    return backend;
  }

  /* ---------------- Cascaded shadow chunk ----------------
   * Scenes that hold exactly two shadow-casting directional lights are treated as
   * a cascade pair: light 0 is the sun (near cascade), light 1 is a zero-intensity
   * far cascade. The pair only exists in scenes set up by createCascades(), so the
   * check is a compile-time define and costs nothing elsewhere. */
  const chunk = T.ShaderChunk;
  const loopStart = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const shadowLine = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;/;
  let cascadeChunk = false;
  {
    const source = chunk.lights_fragment_begin;
    const at = source.indexOf(loopStart);
    const match = source.match(shadowLine);
    if (at >= 0 && match) {
      const sample = n => `getShadow( directionalShadowMap[ ${n} ], directionalLightShadows[ ${n} ].shadowMapSize, directionalLightShadows[ ${n} ].shadowBias, directionalLightShadows[ ${n} ].shadowRadius, vDirectionalShadowCoord[ ${n} ] )`;
      const pre = `
#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS == 2 ) && ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  float ridgeSunShadow = 1.0;
  if ( receiveShadow ) {
    vec3 ridgeNear = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
    vec2 ridgeEdge = abs( ridgeNear.xy * 2.0 - 1.0 );
    float ridgeNearWeight = ( 1.0 - smoothstep( .80, .96, max( ridgeEdge.x, ridgeEdge.y ) ) ) * step( ridgeNear.z, 1.0 );
    float ridgeA = 1.0, ridgeB = 1.0;
    if ( ridgeNearWeight > 0.0 ) ridgeA = ${sample(0)};
    if ( ridgeNearWeight < 1.0 ) ridgeB = ${sample(1)};
    ridgeSunShadow = mix( ridgeB, ridgeA, ridgeNearWeight );
  }
#endif
`;
      const inner = `
#if ( NUM_DIR_LIGHT_SHADOWS == 2 ) && ( UNROLLED_LOOP_INDEX == 0 )
		directLight.color *= directLight.visible ? ridgeSunShadow : 1.0;
#elif ( NUM_DIR_LIGHT_SHADOWS == 2 ) && ( UNROLLED_LOOP_INDEX == 1 )
		directLight.color = vec3( 0.0 );
#else
		${match[0]}
#endif`;
      chunk.lights_fragment_begin = source.slice(0, at) + pre + source.slice(at).replace(shadowLine, inner);
      cascadeChunk = true;
    } else {
      console.warn('Ridge Ride: shadow cascade patch skipped (unexpected Three.js lighting chunk).');
    }
  }

  const cascadePresets = {
    medium: { near: 34, nearMap: 1024, far: 175, farMap: 1024, nearEvery: 70, farEvery: 520 },
    high:   { near: 40, nearMap: 2048, far: 220, farMap: 1024, nearEvery: 50, farEvery: 420 },
    ultra:  { near: 46, nearMap: 4096, far: 260, farMap: 2048, nearEvery: 34, farEvery: 320 }
  };

  /* Two-cascade sun shadows for one scene. `sun` keeps lighting the scene; a
   * zero-intensity companion light renders the far cascade. */
  function createCascades(renderer, scene, sun, { keepSunShadow = false } = {}) {
    const far = new T.DirectionalLight(0xffffff, 0);
    far.name = 'Sun far shadow cascade';
    far.castShadow = false;
    far.shadow.autoUpdate = false;
    scene.add(far, far.target);
    let preset = null, nearAt = -Infinity, farAt = -Infinity;
    const dir = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3(), snapped = new T.Vector3();
    const worldUp = new T.Vector3(0, 1, 0);

    function frame(light, size, mapSize, depth, bias, normalBias) {
      const camera = light.shadow.camera;
      if (camera.right !== size || camera.far !== depth) {
        Object.assign(camera, { left: -size, right: size, top: size, bottom: -size, near: .5, far: depth });
        camera.updateProjectionMatrix();
      }
      if (light.shadow.mapSize.x !== mapSize) {
        light.shadow.mapSize.set(mapSize, mapSize);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
      light.shadow.bias = bias;
      light.shadow.normalBias = normalBias;
    }
    // Keep each cascade on whole shadow-map texels so shadows don't shimmer as you ride.
    function place(light, center, size, mapSize, depth) {
      const texel = size * 2 / mapSize;
      right.crossVectors(worldUp, dir);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      up.crossVectors(dir, right).normalize();
      const r = Math.round(center.dot(right) / texel) * texel;
      const u = Math.round(center.dot(up) / texel) * texel;
      const f = center.dot(dir);
      snapped.copy(right).multiplyScalar(r).addScaledVector(up, u).addScaledVector(dir, f);
      light.target.position.copy(snapped);
      light.position.copy(snapped).addScaledVector(dir, depth * .55);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
    }
    return {
      far,
      get active() { return Boolean(preset); },
      configure(level) {
        preset = cascadeChunk && renderer.capabilities.isWebGL2 ? cascadePresets[level] ?? null : null;
        far.castShadow = Boolean(preset);
        if (!preset) {
          sun.castShadow = keepSunShadow;
          // Back to the original fixed-direction setup (target at the origin).
          if (!keepSunShadow) { sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); }
          return;
        }
        sun.castShadow = true;
        frame(sun, preset.near, preset.nearMap, preset.near * 6, -.00022, .045);
        frame(far, preset.far, preset.farMap, preset.far * 3.2, -.0006, .35);
        nearAt = farAt = -Infinity;
      },
      /* center: world point to centre the shadows on (the rider). sunDirection: towards the sun. */
      update(center, sunDirection, now = performance.now()) {
        if (!preset) return;
        dir.copy(sunDirection).normalize();
        if (dir.y < .04) dir.y = .04, dir.normalize();
        if (now - nearAt >= preset.nearEvery) {
          place(sun, center, preset.near, preset.nearMap, preset.near * 6);
          renderer.shadowMap.needsUpdate = true;
          nearAt = now;
        }
        if (now - farAt >= preset.farEvery) {
          place(far, center, preset.far, preset.farMap, preset.far * 3.2);
          far.shadow.needsUpdate = true;
          renderer.shadowMap.needsUpdate = true;
          farAt = now;
        }
      },
      invalidate() { nearAt = farAt = -Infinity; }
    };
  }

  /* ---------------- Image-based lighting from the sky ---------------- */
  function createSkyEnvironment(renderer) {
    let pmrem = null, target = null, key = '', builtAt = -Infinity;
    const envScene = new T.Scene();
    const dome = new T.Mesh(new T.SphereGeometry(40, 32, 16));
    dome.frustumCulled = false;
    envScene.add(dome);
    // A soft, warm ground bounce under the horizon so undersides aren't lit by sky blue.
    const floor = new T.Mesh(new T.CircleGeometry(38, 24).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x4f5638, side: T.DoubleSide, fog: false }));
    floor.position.y = -1.2;
    envScene.add(floor);
    const u = (m, n) => m.uniforms[n]?.value;
    const fmt = v => v === undefined || v === null ? '' : typeof v === 'number' ? v.toFixed(2)
      : 'r' in v ? v.r.toFixed(2) + v.g.toFixed(2) + v.b.toFixed(2) : 'x' in v ? v.x.toFixed(2) + v.y.toFixed(2) + v.z.toFixed(2) : '';
    return {
      get texture() { return target?.texture ?? null; },
      /* Returns the environment texture, rebuilding it when the sky has changed. */
      update(skyMaterial, now = performance.now()) {
        if (!skyMaterial?.uniforms) return target?.texture ?? null;
        const next = ['high', 'low', 'cloud', 'night', 'atmoSunDir', 'atmoSunTint'].map(n => fmt(u(skyMaterial, n))).join('|');
        if (next === key || (target && now - builtAt < 1200)) return target?.texture ?? null;
        pmrem ??= new T.PMREMGenerator(renderer);
        dome.material = skyMaterial;
        const low = u(skyMaterial, 'low');
        if (low) floor.material.color.copy(low).multiplyScalar(.28).lerp(new T.Color(0x3f4a2c), .6);
        const previous = target;
        const autoClear = renderer.autoClear;
        renderer.autoClear = true;
        target = pmrem.fromScene(envScene, 0, .1, 100);
        renderer.autoClear = autoClear;
        previous?.dispose();
        key = next;
        builtAt = now;
        return target.texture;
      },
      dispose() { target?.dispose(); target = null; pmrem?.dispose(); pmrem = null; key = ''; }
    };
  }

  /* ---------------- Procedural surface textures ---------------- */
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // Tileable value noise with `period` cells across the texture.
  function tileNoise(x, y, period, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = v => ((v % period) + period) % period;
    const a = hash(w(ix), w(iy), seed), b = hash(w(ix + 1), w(iy), seed);
    const c = hash(w(ix), w(iy + 1), seed), d = hash(w(ix + 1), w(iy + 1), seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(u, v, base, seed, octaves = 5) {
    let sum = 0, amp = .5, norm = 0;
    for (let o = 0; o < octaves; o++) {
      const p = base << o;
      sum += amp * tileNoise(u * p, v * p, p, seed + o * 17);
      norm += amp; amp *= .5;
    }
    return sum / norm;
  }
  function makeTexture(size, paint) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [r, g, b] = paint(x / size, y / size);
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, r)); data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b)); data[i + 3] = 255;
    }
    const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = T.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  let surfaceMaps = null;
  function surfaces(renderer) {
    if (surfaceMaps) return surfaceMaps;
    const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    // Rock: layered strata, cracks and lichen speckle.
    const rock = makeTexture(256, (u, v) => {
      const n = fbm(u, v, 4, 11), fine = fbm(u, v, 32, 29, 3);
      const strata = .5 + .5 * Math.sin((v * 9 + n * 2.4) * Math.PI * 2);
      const crack = Math.pow(1 - Math.abs(fbm(u, v, 8, 41, 4) * 2 - 1), 14);
      let s = 118 + (n - .5) * 90 + (fine - .5) * 46 + strata * 16 - crack * 70;
      const lichen = fbm(u, v, 16, 53, 3) > .66 ? 1 : 0;
      return [s * 1.02 + lichen * 6, s * .99 + lichen * 10, s * .94 - lichen * 4];
    });
    // Dirt / sandy soil with pebbles.
    const dirt = makeTexture(256, (u, v) => {
      const n = fbm(u, v, 6, 71), fine = fbm(u, v, 48, 83, 2);
      const pebble = hash(Math.floor(u * 96), Math.floor(v * 96), 97) > .93 ? 22 : 0;
      const s = 150 + (n - .5) * 70 + (fine - .5) * 40 + pebble;
      return [s * 1.0, s * .86, s * .66];
    });
    for (const t of [rock, dirt]) t.anisotropy = aniso;
    return surfaceMaps = { rock, dirt };
  }

  /* Slope-based grass/dirt/rock blend, layered on the material's own colour. */
  function terrainPatch(shader, maps) {
    shader.uniforms.proRockMap = { value: maps.rock };
    shader.uniforms.proDirtMap = { value: maps.dirt };
    shader.vertexShader = 'varying vec3 vProWorld;\nvarying vec3 vProNormal;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vProWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vProNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = `varying vec3 vProWorld;
      varying vec3 vProNormal;
      uniform sampler2D proRockMap, proDirtMap;
      float proHash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
      float proNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(proHash(i), proHash(i + vec2(1, 0)), f.x), mix(proHash(i + vec2(0, 1)), proHash(i + 1.), f.x), f.y); }
      float proRockW = 0.;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      {
        vec3 n = normalize(vProNormal);
        float slope = 1. - clamp(n.y, 0., 1.);
        vec2 wp = vProWorld.xz;
        float patchN = proNoise(wp / 17.) * .65 + proNoise(wp / 5.3) * .35;
        // Snow and pale alpine tones come from vertex colours; keep them.
        float snow = smoothstep(.70, .86, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
        proRockW = smoothstep(.36, .58, slope + (patchN - .5) * .16) * (1. - snow);
        float dirtW = (smoothstep(.2, .38, slope + (patchN - .5) * .12) * .85 * (1. - proRockW)
                     + smoothstep(.76, .94, patchN) * .2) * (1. - snow);
        vec3 bw = pow(abs(n), vec3(4.)); bw /= (bw.x + bw.y + bw.z + 1e-4);
        // Triplanar sampling at two scales; the coarse one takes over with distance so the
        // repeat of the fine texture never shows on far hillsides.
        float far = smoothstep(35., 150., distance(cameraPosition, vProWorld));
        #define PRO_TRI(tex, s) (texture2D(tex, vProWorld.zy / s).rgb * bw.x + texture2D(tex, wp / s).rgb * bw.y + texture2D(tex, vProWorld.xy / s).rgb * bw.z)
        vec3 rock = mix(PRO_TRI(proRockMap, 7.), PRO_TRI(proRockMap, 37.), far * .8);
        vec3 dirt = mix(PRO_TRI(proDirtMap, 4.5), PRO_TRI(proDirtMap, 29.), far * .8);
        // Large-scale tone variation breaks up any remaining repetition.
        float macro = proNoise(wp / 41.) * .6 + proNoise(wp / 113.) * .4;
        rock *= .84 + .32 * macro;
        dirt *= .9 + .2 * macro;
        float lum = dot(diffuseColor.rgb, vec3(.299, .587, .114));
        vec3 dirtTone = dirt * mix(.55, 1.05, clamp(lum * 2.2, 0., 1.));
        diffuseColor.rgb = mix(diffuseColor.rgb, dirtTone * vec3(.92, .86, .74), clamp(dirtW, 0., 1.));
        diffuseColor.rgb = mix(diffuseColor.rgb, rock * vec3(.78, .76, .73), proRockW);
      }`).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .78, proRockW);`);
  }

  /* Matte surfaces converted from Lambert had no specular at all; full PBR Fresnel makes
   * grass and stucco look washed out at grazing angles, so tone the sheen down. */
  function mattePatch(shader, amount) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.specularColor *= ${amount.toFixed(2)};
      material.specularF90 *= ${amount.toFixed(2)};`);
  }

  /* ---------------- PBR twins of Lambert/Phong materials ---------------- */
  const forwarded = ['color', 'emissive', 'map', 'emissiveMap', 'emissiveIntensity', 'alphaMap', 'alphaTest', 'alphaHash',
    'opacity', 'transparent', 'visible', 'side', 'shadowSide', 'vertexColors', 'fog', 'depthWrite', 'depthTest', 'depthFunc',
    'colorWrite', 'blending', 'blendSrc', 'blendDst', 'blendEquation', 'polygonOffset', 'polygonOffsetFactor',
    'polygonOffsetUnits', 'wireframe', 'toneMapped', 'flatShading', 'lightMap', 'lightMapIntensity', 'aoMap',
    'aoMapIntensity', 'normalMap', 'normalMapType', 'normalScale', 'bumpMap', 'bumpScale', 'displacementMap',
    'displacementScale', 'displacementBias', 'dithering', 'premultipliedAlpha', 'alphaToCoverage', 'userData', 'clippingPlanes'];
  const twins = new WeakMap();      // base -> {std, terrain}
  const baseOf = new WeakMap();     // twin -> base

  function roughnessFor(base, name) {
    if (base.isMeshPhongMaterial) return Math.max(.08, Math.min(.9, Math.sqrt(2 / ((base.shininess ?? 30) + 2))));
    if (/asphalt|road|street/i.test(name)) return .86;
    if (/water|lake|river/i.test(name)) return .12;
    if (/terrain|ground|grass|meadow|verge/i.test(name)) return .96;
    if (/bridge|deck|concrete|sidewalk|building|house|plaza|tower/i.test(name)) return .82;
    return .88;
  }
  function makeTwin(base, name, terrainMaps) {
    const twin = new T.MeshStandardMaterial();
    twin.name = (base.name || name || 'scenery') + ' (pro)';
    for (const prop of forwarded) {
      if (!(prop in base)) continue;
      Object.defineProperty(twin, prop, {
        configurable: true, enumerable: true,
        get: () => base[prop],
        set: value => { if (base[prop] !== value) base[prop] = value; }
      });
    }
    let own = 0;
    Object.defineProperty(twin, 'version', {
      configurable: true,
      get: () => base.version + own,
      set: value => { own = value - base.version; }
    });
    twin.roughness = roughnessFor(base, name);
    twin.metalness = base.isMeshPhongMaterial && base.specular && base.specular.getHSL({}).l > .6 ? .05 : 0;
    twin.envMapIntensity = base.isMeshPhongMaterial ? 1 : .42;
    const sheen = base.isMeshPhongMaterial ? 1 : /asphalt|road/i.test(name) ? .45 : .3;
    twin.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile?.call(base, shader, renderer);
      if (terrainMaps) terrainPatch(shader, terrainMaps);
      if (sheen < 1) mattePatch(shader, sheen);
    };
    const baseKey = () => base.customProgramCacheKey ? base.customProgramCacheKey() : '';
    twin.customProgramCacheKey = () => 'ridge-pro|' + sheen + '|' + (terrainMaps ? 'terrain|' : '') + baseKey();
    baseOf.set(twin, base);
    return twin;
  }
  function twinFor(base, name, terrain, renderer) {
    let entry = twins.get(base);
    if (!entry) twins.set(base, entry = {});
    const slot = terrain ? 'terrain' : 'std';
    return entry[slot] ??= makeTwin(base, name, terrain ? surfaces(renderer) : null);
  }

  const terrainNames = /^(Earth terrain|Granite Summit distant terrain|Earth distant ground|Seminole ground|Seminole terrain)/i;
  // Things that should not throw sun shadows: flat ground cover, paint, water, glass, sky,
  // fake blob shadows, grass and particles.
  const noCast = /terrain|ground|asphalt|road|lane|marking|verge|sidewalk|water|lake|river|sky|shadow|grass|tuft|cloud|snowfall|particle|rain|glow|beam|distant|horizon|skyline|tag|label|plaque|sign|decal|paint/i;
  const casterHint = /tree|oak|pine|palm|crown|stem|trunk|house|plaza|building|tower|bridge|pier|pole|post|guardrail|rail|rider|bike|cyclist|wall|barn|fence|shed|church|station|lamp|conifer|forest|rock|boulder/i;

  function isConvertible(material) {
    return material && (material.isMeshLambertMaterial || material.isMeshPhongMaterial) && !material.userData?.keepMaterial;
  }

  /* Upgrade (or restore) every mesh in a scene. Cheap to call repeatedly: already
   * handled objects are skipped until their material changes. */
  function upgradeScene(scene, renderer, { pbr, shadows }) {
    const stamp = (pbr ? 1 : 0) + (shadows ? 2 : 0);
    scene.traverse(object => {
      if (!object.isMesh) return;
      const mat = object.material;
      if (object.userData.proStamp === stamp && object.userData.proMaterial === mat) return;
      const name = object.name || '';
      const swap = m => {
        if (!m) return m;
        if (pbr) {
          if (!isConvertible(m)) return m;
          return twinFor(m, name, terrainNames.test(name), renderer);
        }
        return baseOf.get(m) ?? m;
      };
      const next = Array.isArray(mat) ? mat.map(swap) : swap(mat);
      if (next !== mat) object.material = next;
      const first = Array.isArray(next) ? next[0] : next;
      if (shadows && first && !first.isMeshBasicMaterial && !first.isShaderMaterial && !first.isPointsMaterial) {
        object.receiveShadow = true;
        if (object.userData.proCast === undefined) {
          object.userData.proCast = !first.transparent && !noCast.test(name) && (casterHint.test(name) || object.isInstancedMesh || object.isSkinnedMesh);
        }
        if (object.userData.proCast) object.castShadow = true;
      }
      object.userData.proStamp = stamp;
      object.userData.proMaterial = object.material;
    });
  }

  /* Scale sky lighting on every PBR material in a scene (dimmed inside caves and tunnels).
   * Only walks the scene when the strength actually changes. */
  function setEnvironmentStrength(scene, strength) {
    const q = Math.round(strength * 20) / 20;
    if (scene.userData.proEnvStrength === q) return;
    scene.userData.proEnvStrength = q;
    const seen = new Set();
    scene.traverse(object => {
      const list = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      for (const m of list) {
        if (!m.isMeshStandardMaterial || seen.has(m)) continue;
        seen.add(m);
        // Materials authored before image lighting existed (riders, foliage, classic scenery)
        // were tuned for flat ambient light; give them a gentler share of the sky.
        m.userData.proEnvBase ??= baseOf.has(m) ? m.envMapIntensity : Math.min(m.envMapIntensity, .36);
        m.envMapIntensity = m.userData.proEnvBase * q;
      }
    });
  }

  /* One call per frame per scene: keeps materials, shadows and sky lighting in step
   * with the quality level. Returns the ambient-light multiplier to apply, because
   * the sky's image lighting now provides part of the fill. */
  const frameCounters = new WeakMap();
  const debug = {};   // test switches: debug.env / debug.pbr / debug.shadows = false
  function prepareScene(scene, renderer, { level, environment, cascades, center, sunDirection, shelter = 0 }) {
    const pro = level && level !== 'low';
    if (debug.env === false) environment = null;
    if (debug.shadows === false) cascades = null;
    const n = (frameCounters.get(scene) ?? 0) + 1;
    frameCounters.set(scene, n);
    // New scenery tiles stream in constantly; check for them a few times a second.
    if (n % 8 === 1 || scene.userData.proLevel !== level) {
      upgradeScene(scene, renderer, { pbr: pro && debug.pbr !== false, shadows: pro && Boolean(cascades?.active) });
      if (scene.userData.proLevel !== level) scene.userData.proEnvStrength = undefined;
      scene.userData.proLevel = level;
    }
    scene.environment = pro ? environment : null;
    if (pro) setEnvironmentStrength(scene, 1 - shelter);
    if (pro && cascades?.active && center) cascades.update(center, sunDirection);
    return pro && environment ? .82 + .18 * shelter : 1;
  }

  return { debug, backend, detect, createCascades, createSkyEnvironment, upgradeScene, prepareScene, setEnvironmentStrength,
    get cascadesSupported() { return cascadeChunk; } };
})();
