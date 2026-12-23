'use strict';

/*
 * Ridge Ride graphics upgrade
 * ---------------------------------------------------------------
 *  - Aerial-perspective fog (height falloff + sun in-scatter) patched
 *    into every built-in Three.js material.
 *  - Sun-lit sky with sun disc, Mie halo and shaded, drifting clouds.
 *  - HDR post pipeline: MSAA scene buffer -> bloom -> light shafts ->
 *    ACES tone map -> colour grade, vignette, dither.
 *  - Instanced, wind-animated grass tufts streamed around the camera.
 *
 * Everything degrades by quality level; 'low' bypasses post-processing
 * entirely so slow phones render exactly as before.
 */
const RidgeGraphics = (() => {
  const T = THREE;

  // Shared uniform values. They are plain objects (not THREE.Vector3) on
  // purpose: UniformsUtils.clone copies plain objects by reference, so every
  // material compiled from ShaderLib reads these same values.
  const atmo = {
    sunDir: { x: -.6, y: .64, z: -.45 },
    sunTint: { x: 1, y: .92, z: .78 },
    // x: height falloff (1/m), y: sun glow strength, z: distance blue shift, w: time
    params: { x: .0042, y: .55, z: .35, w: 0 }
  };

  /* ---------------- Fog with aerial perspective ---------------- */
  const chunk = T.ShaderChunk;
  chunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
  chunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
  chunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform vec3 atmoSunDir;
  uniform vec3 atmoSunTint;
  uniform vec4 atmoParams;
  varying float vFogDepth;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  chunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogOptical = fogDensity * fogDensity * vFogDepth * vFogDepth;
  #else
    float fogOptical = -log( max( 1e-4, 1.0 - smoothstep( fogNear, fogFar, vFogDepth ) ) );
  #endif
  float fogRise = max( vFogRay.y, 0.0 ) * 0.5;
  fogOptical *= mix( 1.0, exp( - fogRise * atmoParams.x ), step( 1e-6, atmoParams.x ) );
  float fogFactor = 1.0 - exp( - fogOptical );
  vec3 fogView = normalize( vFogRay + vec3( 0.0, 1e-4, 0.0 ) );
  float fogSun = max( dot( fogView, atmoSunDir ), 0.0 );
  vec3 fogTint = fogColor;
  fogTint = mix( fogTint, fogTint * vec3( .82, .93, 1.12 ), atmoParams.z * fogFactor );
  fogTint += atmoSunTint * atmoParams.y * ( pow( fogSun, 7.0 ) * .55 + pow( fogSun, 48.0 ) * .7 ) * fogFactor;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif`;
  for (const key of Object.keys(T.ShaderLib)) {
    const uniforms = T.ShaderLib[key].uniforms;
    if (!uniforms || !uniforms.fogColor) continue;
    uniforms.atmoSunDir = { value: atmo.sunDir };
    uniforms.atmoSunTint = { value: atmo.sunTint };
    uniforms.atmoParams = { value: atmo.params };
  }

  if (T.UniformsLib.fog) {
    T.UniformsLib.fog.atmoSunDir = { value: atmo.sunDir };
    T.UniformsLib.fog.atmoSunTint = { value: atmo.sunTint };
    T.UniformsLib.fog.atmoParams = { value: atmo.params };
  }

  /* World-space macro variation for large ground surfaces (lawns, meadows). */
  function enhanceGround(material, strength = 1, key = 'ground') {
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, r) => {
      previous?.call(material, shader, r);
      shader.vertexShader = 'varying vec3 vGroundWorld;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = `varying vec3 vGroundWorld;
        float gHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + 1.), f.x), f.y); }
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        {
          vec2 gp = vGroundWorld.xz;
          float big = gNoise(gp / 61.) * .6 + gNoise(gp / 23.) * .4;
          float mid = gNoise(gp / 6.3) * .6 + gNoise(gp / 2.1) * .4;
          vec3 lush = vec3(.86, 1.02, .82), dry = vec3(1.12, 1.05, .82);
          vec3 tint = mix(lush, dry, smoothstep(.35, .78, big));
          diffuseColor.rgb *= mix(vec3(1.), tint * (.86 + .26 * mid), ${strength.toFixed(2)});
        }
      `);
    };
    material.customProgramCacheKey = () => (previousKey ? previousKey.call(material) : '') + '|' + key;
    material.needsUpdate = true;
    return material;
  }

  const sunVector = new T.Vector3();
  function setSun(direction, color, strength = 1) {
    sunVector.copy(direction).normalize();
    atmo.sunDir.x = sunVector.x; atmo.sunDir.y = sunVector.y; atmo.sunDir.z = sunVector.z;
    atmo.sunTint.x = color.r * strength; atmo.sunTint.y = color.g * strength; atmo.sunTint.z = color.b * strength;
  }
  function setTime(t) { atmo.params.w = t; }

  /* ---------------- Sky ---------------- */
  const skies = [];
  function skyMaterial() {
    const m = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false,
      uniforms: {
        high: { value: new T.Color() }, low: { value: new T.Color() }, cloud: { value: .35 }, night: { value: 0 },
        atmoSunDir: { value: atmo.sunDir }, atmoSunTint: { value: atmo.sunTint }, atmoParams: { value: atmo.params }
      },
      vertexShader: 'varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
        varying vec3 direction;
        uniform vec3 high, low, atmoSunDir, atmoSunTint;
        uniform vec4 atmoParams;
        uniform float cloud, night;
        float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
        float fbm(vec2 p){ float a=.5, s=0.; mat2 r=mat2(.8,-.6,.6,.8);
          for(int i=0;i<6;i++){ s+=a*noise(p); p=r*p*2.03+11.7; a*=.5; } return s; }
        void main(){
          vec3 d = normalize(direction);
          float h = d.y;
          float mu = dot(d, normalize(atmoSunDir));
          float up = clamp(h, 0., 1.);
          // Rayleigh-ish gradient: deeper overhead, bright milky horizon.
          vec3 c = mix(low, high, pow(up, .48));
          c += low * .32 * exp(-max(h, 0.) * 9.);
          c = mix(c, low * .78, smoothstep(.0, -.18, h));
          // Mie halo and sun disc.
          float m = max(mu, 0.);
          vec3 tint = atmoSunTint;
          float day = 1. - night;
          c += tint * (pow(m, 8.) * .12 + pow(m, 60.) * .35 + pow(m, 900.) * 1.6) * day;
          float disc = smoothstep(.99988, .99994, mu);
          c += tint * disc * 30. * day;
          // Clouds on a curved plane, drifting slowly, lit from the sun side.
          vec2 drift = vec2(atmoParams.w * .0035, atmoParams.w * .0011);
          vec2 p = d.xz / (h + .18) * .95 + drift;
          // Cumulus: coverage field with high-frequency erosion for crisp, puffy edges.
          float n = fbm(p * 1.1);
          n += (noise(p * 9.0) - .5) * .05 + (noise(p * 19.0) - .5) * .025;
          float cover = .56 - cloud * .3;
          float density = smoothstep(cover, cover + .045 + cloud * .22, n) * smoothstep(.0, .12, h);
          float core = smoothstep(cover, cover + .22, n);
          float ahead = fbm((p + normalize(atmoSunDir.xz + 1e-4) * .05) * 1.1);
          float lit = clamp(.6 + (n - ahead) * 7. - core * .35, 0., 1.);
          vec3 shade = mix(low * .62 + vec3(.05), vec3(.86, .89, .94), .35 + .45 * cloud);
          vec3 cloudColor = mix(shade * .8, vec3(1.1) * mix(vec3(1.), tint, .4), lit);
          cloudColor += tint * pow(m, 5.) * (1. - density) * .9; // silver lining
          cloudColor = mix(cloudColor, c, smoothstep(.22, .0, h) * .6);
          // At night clouds are dark shapes against the stars, faintly moonlit on top.
          cloudColor = mix(cloudColor, low * .55 + vec3(.035, .04, .06) * lit, night);
          c = mix(c, cloudColor, density * .93);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    skies.push(m);
    return m;
  }

  /* ---------------- Post-processing ---------------- */
  const fullscreen = new T.BufferGeometry();
  fullscreen.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quadVertex = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
  function pass(fragmentShader, uniforms) {
    const material = new T.ShaderMaterial({
      vertexShader: quadVertex, fragmentShader, uniforms,
      depthTest: false, depthWrite: false, toneMapped: false
    });
    const mesh = new T.Mesh(fullscreen, material);
    mesh.frustumCulled = false;
    const scene = new T.Scene();
    scene.add(mesh);
    return { material, scene, uniforms };
  }

  function createPostFX(renderer) {
    const ext = renderer.extensions;
    const hdr = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const size = new T.Vector2();
    const rtOptions = { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    let main = null, bloom = [], shafts = null, levels = 5, samples = 4, enabled = hdr, useShafts = true;
    // FXAA: the graded image goes to an 8-bit buffer (luma in alpha), then is anti-aliased to screen.
    let ldr = null, useFxaa = true;
    const sunScreen = new T.Vector3(), sunWorld = new T.Vector3();

    const bright = pass(`
      varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float threshold;
      void main(){
        vec3 c = texture2D(map, vUv + texel * vec2(-1,-1)).rgb + texture2D(map, vUv + texel * vec2(1,-1)).rgb
               + texture2D(map, vUv + texel * vec2(-1,1)).rgb + texture2D(map, vUv + texel * vec2(1,1)).rgb;
        c *= .25;
        c = min(c, vec3(60.));
        float l = max(c.r, max(c.g, c.b));
        float knee = threshold * .5;
        float soft = clamp(l - threshold + knee, 0., 2. * knee);
        soft = soft * soft / (4. * knee + 1e-4);
        float w = max(soft, l - threshold) / max(l, 1e-4);
        gl_FragColor = vec4(c * w, 1.);
      }`, { map: { value: null }, texel: { value: new T.Vector2() }, threshold: { value: 1.45 } });
    const down = pass(`
      varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
      void main(){
        vec3 c = texture2D(map, vUv).rgb * 4.;
        c += texture2D(map, vUv + texel * vec2(-1,-1)).rgb + texture2D(map, vUv + texel * vec2(1,-1)).rgb;
        c += texture2D(map, vUv + texel * vec2(-1,1)).rgb + texture2D(map, vUv + texel * vec2(1,1)).rgb;
        gl_FragColor = vec4(c / 8., 1.);
      }`, { map: { value: null }, texel: { value: new T.Vector2() } });
    const up = pass(`
      varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
      void main(){
        vec3 c = texture2D(map, vUv + texel * vec2(-2,0)).rgb + texture2D(map, vUv + texel * vec2(2,0)).rgb
               + texture2D(map, vUv + texel * vec2(0,-2)).rgb + texture2D(map, vUv + texel * vec2(0,2)).rgb;
        c += (texture2D(map, vUv + texel * vec2(-1,1)).rgb + texture2D(map, vUv + texel * vec2(1,1)).rgb
            + texture2D(map, vUv + texel * vec2(-1,-1)).rgb + texture2D(map, vUv + texel * vec2(1,-1)).rgb) * 2.;
        gl_FragColor = vec4(c / 12., 1.);
      }`, { map: { value: null }, texel: { value: new T.Vector2() } });
    up.material.blending = T.AdditiveBlending;
    up.material.transparent = true;
    const rays = pass(`
      varying vec2 vUv; uniform sampler2D map; uniform vec2 sun; uniform float strength;
      void main(){
        vec2 delta = (vUv - sun) * (1. / 40.) * .92;
        vec2 uv = vUv; vec3 sum = vec3(0.); float decay = 1.;
        for (int i = 0; i < 40; i++) { uv -= delta; sum += texture2D(map, uv).rgb * decay; decay *= .955; }
        gl_FragColor = vec4(sum * strength / 40., 1.);
      }`, { map: { value: null }, sun: { value: new T.Vector2() }, strength: { value: 0 } });
    const composite = pass(`
      varying vec2 vUv;
      uniform sampler2D scene, glow, shafts;
      uniform float exposure, bloomStrength, shaftStrength, vignette, saturation, time, lumaAlpha;
      uniform vec3 shadowTint, highlightTint;
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + .0245786) - .000090537; vec3 b = v * (.983729 * v + .4329510) + .238081; return a / b; }
      vec3 aces(vec3 color){
        const mat3 inM = mat3(vec3(.59719,.07600,.02840), vec3(.35458,.90834,.13383), vec3(.04823,.01566,.83777));
        const mat3 outM = mat3(vec3(1.60475,-.10208,-.00327), vec3(-.53108,1.10813,-.07276), vec3(-.07367,-.00605,1.07602));
        color = inM * (color / .6); color = RRTAndODTFit(color); return clamp(outM * color, 0., 1.);
      }
      vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      void main(){
        vec3 c = texture2D(scene, vUv).rgb;
        c += texture2D(glow, vUv).rgb * bloomStrength;
        c += texture2D(shafts, vUv).rgb * shaftStrength;
        c *= exposure;
        float luma = dot(c, vec3(.2126, .7152, .0722));
        // Split-tone: cool shadows, warm highlights, before tone mapping.
        float hi = smoothstep(.05, 1.2, luma);
        c *= mix(shadowTint, highlightTint, hi);
        c = aces(c);
        float l2 = dot(c, vec3(.2126, .7152, .0722));
        c = max(mix(vec3(l2), c, saturation), 0.);
        vec2 q = vUv - .5;
        c *= mix(1., smoothstep(.95, .25, length(q * vec2(1.15, 1.))), vignette);
        c = toSRGB(c);
        c += (hash(vUv * 731.) - .5) / 255.;
        gl_FragColor = vec4(c, lumaAlpha > .5 ? dot(c, vec3(.299, .587, .114)) : 1.);
      }`, {
      lumaAlpha: { value: 0 },
      scene: { value: null }, glow: { value: null }, shafts: { value: null },
      exposure: { value: 1.0 }, bloomStrength: { value: .55 }, shaftStrength: { value: 0 },
      vignette: { value: .32 }, saturation: { value: 1.1 }, time: { value: 0 },
      shadowTint: { value: new T.Vector3(.97, 1.0, 1.05) }, highlightTint: { value: new T.Vector3(1.04, 1.0, .95) }
    });
    const fxaa = pass(`
      varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
      void main(){
        vec4 m = texture2D(map, vUv);
        float lNW = texture2D(map, vUv + vec2(-1., -1.) * texel).a, lNE = texture2D(map, vUv + vec2(1., -1.) * texel).a;
        float lSW = texture2D(map, vUv + vec2(-1., 1.) * texel).a, lSE = texture2D(map, vUv + vec2(1., 1.) * texel).a;
        float lMin = min(m.a, min(min(lNW, lNE), min(lSW, lSE)));
        float lMax = max(m.a, max(max(lNW, lNE), max(lSW, lSE)));
        if (lMax - lMin < max(.0312, lMax * .125)) { gl_FragColor = vec4(m.rgb, 1.); return; }
        vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
        float reduce = max((lNW + lNE + lSW + lSE) * (.25 / 8.), 1. / 128.);
        dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), vec2(-8.), vec2(8.)) * texel;
        vec3 a = .5 * (texture2D(map, vUv + dir * (1. / 3. - .5)).rgb + texture2D(map, vUv + dir * (2. / 3. - .5)).rgb);
        vec3 b = a * .5 + .25 * (texture2D(map, vUv - dir * .5).rgb + texture2D(map, vUv + dir * .5).rgb);
        float lB = dot(b, vec3(.299, .587, .114));
        gl_FragColor = vec4((lB < lMin || lB > lMax) ? a : b, 1.);
      }`, { map: { value: null }, texel: { value: new T.Vector2() } });
    const black = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    black.needsUpdate = true;

    function dispose() {
      main?.dispose(); main = null;
      for (const rt of bloom) rt.dispose();
      bloom = [];
      shafts?.dispose(); shafts = null;
      ldr?.dispose(); ldr = null;
    }
    function ensure() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(1, size.x | 0), h = Math.max(1, size.y | 0);
      if (main && main.width === w && main.height === h && main.samples === samples && bloom.length === levels) return;
      dispose();
      main = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false });
      main.texture.minFilter = main.texture.magFilter = T.LinearFilter;
      let bw = w, bh = h;
      for (let i = 0; i < levels; i++) {
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
        bloom.push(new T.WebGLRenderTarget(bw, bh, rtOptions));
      }
      shafts = new T.WebGLRenderTarget(Math.max(1, w >> 2), Math.max(1, h >> 2), rtOptions);
      ldr = new T.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    }
    function blit(p, target) {
      renderer.setRenderTarget(target);
      renderer.render(p.scene, camera);
    }
    let active = false;
    return {
      get enabled() { return enabled; },
      configure(level) {
        enabled = hdr && level !== 'low';
        levels = level === 'medium' ? 4 : 5;
        // Medium: FXAA instead of 4x MSAA on the HDR buffer (much less memory bandwidth on
        // tablet GPUs). High and Ultra keep true MSAA, which keeps leaf textures crisper.
        samples = level === 'medium' ? 0 : 4;
        useFxaa = level === 'medium';
        useShafts = level === 'high' || level === 'ultra';
        if (!enabled) dispose();
      },
      grade(options) { for (const [k, v] of Object.entries(options)) composite.uniforms[k].value = v; },
      begin() {
        active = enabled;
        if (!active) { renderer.setRenderTarget(null); renderer.clear(); return; }
        ensure();
        renderer.setRenderTarget(main);
        renderer.clear();
      },
      end(viewCamera, time = 0) {
        if (!active) return;
        active = false;
        const autoClear = renderer.autoClear;
        renderer.autoClear = true;
        // Bright pass + bloom chain.
        bright.uniforms.map.value = main.texture;
        bright.uniforms.texel.value.set(1 / main.width, 1 / main.height);
        blit(bright, bloom[0]);
        for (let i = 1; i < bloom.length; i++) {
          down.uniforms.map.value = bloom[i - 1].texture;
          down.uniforms.texel.value.set(1 / bloom[i - 1].width, 1 / bloom[i - 1].height);
          blit(down, bloom[i]);
        }
        renderer.autoClear = false;
        for (let i = bloom.length - 1; i > 0; i--) {
          up.uniforms.map.value = bloom[i].texture;
          up.uniforms.texel.value.set(1 / bloom[i].width, 1 / bloom[i].height);
          blit(up, bloom[i - 1]);
        }
        renderer.autoClear = true;
        // Light shafts from the sun's screen position.
        let shaftStrength = 0;
        if (useShafts && viewCamera) {
          sunWorld.set(atmo.sunDir.x, atmo.sunDir.y, atmo.sunDir.z).multiplyScalar(1000).add(viewCamera.position);
          sunScreen.copy(sunWorld).project(viewCamera);
          const facing = sunScreen.z < 1;
          const edge = Math.max(Math.abs(sunScreen.x), Math.abs(sunScreen.y));
          shaftStrength = facing ? T.MathUtils.clamp(1.6 - edge, 0, 1) * .45 : 0;
          if (shaftStrength > .01) {
            rays.uniforms.map.value = bloom[1].texture;
            rays.uniforms.sun.value.set(sunScreen.x * .5 + .5, sunScreen.y * .5 + .5);
            rays.uniforms.strength.value = 1.0;
            blit(rays, shafts);
          }
        }
        composite.uniforms.scene.value = main.texture;
        composite.uniforms.glow.value = bloom[0].texture;
        composite.uniforms.shafts.value = shaftStrength > .01 ? shafts.texture : black;
        composite.uniforms.shaftStrength.value = shaftStrength;
        composite.uniforms.time.value = time % 100;
        composite.uniforms.lumaAlpha.value = useFxaa ? 1 : 0;
        if (useFxaa) {
          blit(composite, ldr);
          fxaa.uniforms.map.value = ldr.texture;
          fxaa.uniforms.texel.value.set(1 / ldr.width, 1 / ldr.height);
          blit(fxaa, null);
        } else blit(composite, null);
        renderer.autoClear = autoClear;
      }
    };
  }

  /* ---------------- Grass ---------------- */
  function bladeTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    let seed = 913;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 150; i++) {
      const x = 14 + rnd() * (size - 28);
      const lean = (rnd() - .5) * 90;
      const height = size * (.18 + rnd() ** 1.3 * .8);
      const width = 2 + rnd() * 3.5;
      const g = ctx.createLinearGradient(0, size, 0, size - height);
      const tone = 150 + rnd() * 105;
      g.addColorStop(0, `rgb(${tone * .28},${tone * .33},${tone * .24})`);
      g.addColorStop(.55, `rgb(${tone * .78},${tone * .82},${tone * .66})`);
      g.addColorStop(1, `rgb(${tone},${tone * .98},${tone * .8})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - width, size);
      ctx.quadraticCurveTo(x + lean * .3, size - height * .55, x + lean, size - height);
      ctx.quadraticCurveTo(x + lean * .3 + width * .4, size - height * .55, x + width, size);
      ctx.closePath();
      ctx.fill();
    }
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = T.LinearMipmapLinearFilter;
    return texture;
  }

  function tuftGeometry() {
    const positions = [], uvs = [], normals = [], index = [];
    const w = .7, h = .5;
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI / 3, c = Math.cos(a) * w * .5, s = Math.sin(a) * w * .5;
      const base = positions.length / 3;
      positions.push(-c, 0, -s, c, 0, s, c, h, s, -c, h, -s);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let n = 0; n < 4; n++) normals.push(0, 1, 0);
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    g.setIndex(index);
    return g;
  }

  /**
   * options: heightAt(x,z), allow(x,z) -> 0..1 density, colorAt(x,z,color)
   */
  function createGrass(scene, options) {
    const cell = 4;
    const presets = { medium: [16, 14], high: [24, 24], ultra: [30, 32] };
    const time = { value: 0 }, fadeRadius = { value: 40 };
    const material = new T.MeshStandardMaterial({
      map: bladeTexture(), side: T.DoubleSide, roughness: .92,
      alphaToCoverage: true
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.grassTime = time;
      shader.uniforms.grassRadius = fadeRadius;
      shader.vertexShader = 'uniform float grassTime; uniform float grassRadius;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 grassRoot = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
        float grassFade = 1. - smoothstep(grassRadius * .6, grassRadius, distance(grassRoot.xz, cameraPosition.xz));
        transformed *= grassFade;
        float sway = sin(grassTime * 1.7 + grassRoot.x * .35 + grassRoot.z * .27) * .6
                   + sin(grassTime * 3.1 + grassRoot.x * 1.3) * .25;
        transformed.xz += vec2(.08, .05) * sway * uv.y * uv.y;
      `);
    };
    material.customProgramCacheKey = () => 'ridge-grass';
    const sharpen = `
      vec2 grassDx = dFdx(vMapUv * 256.), grassDy = dFdy(vMapUv * 256.);
      float grassMip = max(0., .5 * log2(max(dot(grassDx, grassDx), dot(grassDy, grassDy))));
      diffuseColor.a *= 1. + grassMip * .3;
      diffuseColor.a = (diffuseColor.a - .4) / max(fwidth(diffuseColor.a), 1e-4) + .5;
      if (diffuseColor.a < .01) discard;
      diffuseColor.a = clamp(diffuseColor.a, 0., 1.);`;
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
      compile(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', sharpen);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);');
    };
    let mesh = null, grid = 0, perCell = 0, keys = [], camCell = [NaN, NaN];
    const dummy = new T.Object3D(), color = new T.Color();
    function seeded(i, j) {
      let s = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0;
      return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    }
    function fill(slot, ci, cj) {
      const rnd = seeded(ci, cj);
      for (let k = 0; k < perCell; k++) {
        const x = (ci + rnd()) * cell, z = (cj + rnd()) * cell;
        const roll = rnd(), scale = .55 + rnd() * .7, angle = rnd() * 6.283, shade = rnd(), tall = .6 + rnd() * .8;
        const density = options.allow(x, z);
        const index = slot * perCell + k;
        if (roll > density) {
          dummy.scale.setScalar(0);
          dummy.position.set(x, -1e4, z);
        } else {
          dummy.position.set(x, options.heightAt(x, z) - .03, z);
          dummy.rotation.set((rnd() - .5) * .25, angle, (rnd() - .5) * .25);
          dummy.scale.set(scale, scale * tall * (.7 + density * .5), scale);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        options.colorAt(x, z, color);
        color.multiplyScalar(.75 + shade * .45);
        mesh.setColorAt(index, color);
      }
    }
    return {
      quality(level) {
        if (mesh) { scene.remove(mesh); mesh.dispose(); mesh = null; }
        const preset = presets[level];
        if (!preset) return;
        [grid, perCell] = preset;
        fadeRadius.value = grid * cell * .5 - cell;
        mesh = new T.InstancedMesh(tuftGeometry(), material, grid * grid * perCell);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        keys = new Array(grid * grid).fill('');
        camCell = [NaN, NaN];
        scene.add(mesh);
      },
      update(cameraPosition, t, visible = true) {
        time.value = t;
        if (!mesh) return;
        mesh.visible = visible;
        if (!visible) return;
        const cx = Math.floor(cameraPosition.x / cell), cz = Math.floor(cameraPosition.z / cell);
        if (cx === camCell[0] && cz === camCell[1]) return;
        camCell = [cx, cz];
        const half = grid >> 1;
        let changed = false;
        for (let dj = -half; dj < grid - half; dj++) {
          for (let di = -half; di < grid - half; di++) {
            const ci = cx + di, cj = cz + dj;
            const slot = (((cj % grid) + grid) % grid) * grid + (((ci % grid) + grid) % grid);
            const key = ci + ',' + cj;
            if (keys[slot] === key) continue;
            keys[slot] = key;
            fill(slot, ci, cj);
            changed = true;
          }
        }
        if (changed) {
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
      }
    };
  }

  /* ---------------- Procedural surface textures ---------------- */
  function gravelTexture(renderer) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#8b7d63';
    ctx.fillRect(0, 0, size, size);
    let seed = 4411;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * size, y = rnd() * size, r = .6 + rnd() ** 2 * 3.2;
      const t = 95 + rnd() * 110;
      ctx.fillStyle = `rgba(${t * 1.04 | 0},${t * .96 | 0},${t * .82 | 0},${.45 + rnd() * .5})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (.6 + rnd() * .4), rnd() * 3, 0, 6.283);
      ctx.fill();
    }
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(70,62,46,${.05 + rnd() * .08})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * size, rnd() * size, 8 + rnd() * 30, 5 + rnd() * 16, rnd() * 3, 0, 6.283);
      ctx.fill();
    }
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return texture;
  }

  return { skies, atmo, enhanceGround, setSun, setTime, skyMaterial, createPostFX, createGrass, gravelTexture };
})();
