'use strict';

function createWorld(container, invalidate = () => {}, compatibility = false) {
  const T = THREE;
  const debugFrames = new URLSearchParams(location.search).get('debug-frames') === '1';
  const renderer = new T.WebGLRenderer({ antialias: !compatibility, preserveDrawingBuffer: debugFrames, powerPreference: compatibility ? 'low-power' : 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);
  const fx = RidgeGraphics.createPostFX(renderer);
  // Renderer upgrade: cascaded shadows, sky lighting (IBL) and PBR scenery (render-pro.js).
  const pro = typeof RidgePro === 'undefined' ? null : RidgePro;
  if (pro) container.dataset.renderApi = pro.detect(renderer).api;
  const skyLight = pro?.createSkyEnvironment(renderer);
  const riderTags=document.createElement('div');
  riderTags.className='rider-tags';
  riderTags.setAttribute('aria-hidden','true');
  container.appendChild(riderTags);
  const scene = new T.Scene();
  let classicDistant=null;
  const camera = new T.PerspectiveCamera(64, 1, 0.16, 6000);
  // Debug-only frame hook (?debug-frames=1): lets a tool render and read the canvas.
  if (debugFrames) { window.__ridgeWorld = { renderer, scene, camera, mapped: () => earthWorld ?? mappedWorld }; window.__ridgeSignalLog = []; }
  const rearCamera = new T.PerspectiveCamera(49,1,.16,1600);
  const mirror = document.getElementById('bear-mirror');
  const cockpitScene = new T.Scene();
  const cockpitCamera = new T.PerspectiveCamera(54, 1, .06, 6);
  const cockpitFill = new T.HemisphereLight(0xe4ebff, 0x5f5a43, 1.85);
  const cockpitSun = new T.DirectionalLight(0xffe8cc, 2.05);
  cockpitSun.position.set(-3, 6, -5);
  cockpitScene.add(cockpitFill, cockpitSun);

  const sky = new T.Mesh(new T.SphereGeometry(3500, 48, 28), RidgeGraphics.skyMaterial());
  scene.add(sky);
  scene.fog = new T.FogExp2(0xa9c3d0, 0.00082);
  const hemi = new T.HemisphereLight(0xc8e5ff, 0x645045, 1.8);
  const sun = new T.DirectionalLight(0xffe4ba, 2.45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 260 });
  sun.shadow.normalBias = 0.18;
  sun.shadow.bias = -0.00015;
  scene.add(hemi, sun, sun.target);
  const classicCascades = pro?.createCascades(renderer, scene, sun, { keepSunShadow: true });
  const bikeLight = new T.SpotLight(0xffedcf,0,65,.46,.68,2);
  const lightSpill = new T.PointLight(0xe1dffa,0,8,2);
  scene.add(bikeLight,bikeLight.target,lightSpill);
  const lampLens = new T.MeshStandardMaterial({color:0x505e61,emissive:0xffe1ab,emissiveIntensity:0});
  const sunDirection = new T.Vector3();
  const fract = (value) => value - Math.floor(value);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { const u = T.MathUtils.clamp(t, 0, 1); return u * u * (3 - 2 * u); };
  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const dx = smooth(x - ix), dz = smooth(z - iz);
    const hash = (a, b) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
    return mix(mix(hash(ix, iz), hash(ix + 1, iz), dx), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), dx), dz);
  }
  function ground(x, s) {
    const off = x - Route.lateral(s);
    const distance = Math.abs(off);
    const hills = (noise(x / 148, s / 192) - 0.39) * 85 + (noise(x / 38, s / 42) - 0.46) * 15;
    const ridge = Math.exp(-(((off - 104) / 125) ** 2)) * (12 + noise(x / 323, s / 223) * 78);
    const valley = -36 * smooth((-off - 8) / 100);
    const shoulderRock = smooth((distance - 12) / 34);
    const seam = Math.sin((s + x * .41) / 3.8 + noise(x / 21,s / 14) * 2.8);
    const detail = (noise(x / 7, s / 9) - 0.5) * 3 + shoulderRock * seam * noise(x / 17,s / 21) * 2.3;
    const base = Route.elevation(s) - .3;
    const natural = base + smooth((distance - 4) / 25) * (hills + ridge + valley + detail);
    const cave = routeCaves.find(entry => s >= entry.start - 7 && s <= entry.end + 7);
    const interior = cave ? smooth((s - cave.start + 7) / 7) * smooth((cave.end + 7 - s) / 7) : 0;
    const clearance = 1 - smooth((distance - 9.5) / 5.2);
    const hillside = mix(natural,base - .10,interior * clearance);
    if (s <= courierFork.start || s >= courierFork.end) return hillside;
    const bypassOff = Math.abs(x - HillsideRoute.lateral(s));
    const flatten = (1 - smooth((bypassOff - 4.8) / 8)) * smooth((distance - 3.7) / 5.8);
    return mix(hillside,HillsideRoute.elevation(s) - .36,flatten);
  }
  const green = new T.Color(0x62744a), loam = new T.Color(0x999175), stone = new T.Color(0x787d71);
  const positions = [], colors = [], indices = [], terrainUV = [];
  const across = 138, along = Math.ceil((Route.extent + 540) / 5.15);
  for (let j = 0; j <= along; j++) {
    const s = mix(-200, Route.extent + 340, j / along);
    for (let i = 0; i <= across; i++) {
      const x = (i - across / 2) * 4.4 + Route.lateral(s);
      const h = ground(x, s);
      positions.push(x, h, -s);
      terrainUV.push(x / 23, s / 23);
      const variation = noise(x / 15, s / 17);
      const incline = Math.abs(ground(x + 2, s) - ground(x - 2, s)) / 4;
      const roadEdge = 1 - smooth((Math.abs(x - Route.lateral(s)) - 4.6) / 13);
      const color = green.clone().lerp(loam, Math.max(variation * .46, roadEdge))
        .lerp(stone, smooth((incline - .35) * 1.7)).multiplyScalar(.73 + noise(x / 4, s / 4) * .48);
      colors.push(color.r, color.g, color.b);
      if (j < along && i < across) {
        const a = j * (across + 1) + i;
        indices.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
      }
    }
  }
  function meshGeometry(vertices, faces, vertexColors, textureCoords) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    if (vertexColors) geo.setAttribute('color', new T.Float32BufferAttribute(vertexColors, 3));
    if (textureCoords) geo.setAttribute('uv', new T.Float32BufferAttribute(textureCoords, 2));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    return geo;
  }
  function groundTexture() {
    // Fine meadow detail: soft mid-scale variation plus blade-scale speckle.
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(size, size);
    let grainSeed = 7177;
    const rnd = () => ((grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const wrap = (fn, x, y, p) => { // tileable noise
      const u = x / size, v = y / size;
      return mix(mix(fn(x, y), fn(x - size, y), u), mix(fn(x, y - size), fn(x - size, y - size), u), v);
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const mid = wrap((a, b) => noise(a / 40, b / 40), x, y) * 22 + wrap((a, b) => noise(a / 13, b / 13), x, y) * 16;
        const fine = noise(x / 2.2, y / 3.6) * 26 + noise(x / 1.1, y / 1.6) * 14;
        const speck = rnd();
        let shade = 142 + mid * 1.55 + fine * 2.25 + (speck > .93 ? 30 : speck < .06 ? -34 : 0);
        const r = shade * (speck > .965 ? 1.08 : .98), g = shade, b = shade * (speck < .03 ? .86 : .93);
        pixels.data.set([r, g, b, 255], (y * size + x) * 4);
      }
    }
    context.putImageData(pixels, 0, 0);
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    texture.repeat.set(5.5, 5.5);
    return texture;
  }
  // Height of the rendered (triangulated) near terrain, so props sit on the visible surface.
  function terrainHeight(x, s) {
    const fj = (s + 200) / (Route.extent + 540) * along;
    const j0 = Math.max(0, Math.min(along - 1, Math.floor(fj)));
    const fv = T.MathUtils.clamp(fj - j0, 0, 1);
    const s0 = mix(-200, Route.extent + 340, j0 / along), s1 = mix(-200, Route.extent + 340, (j0 + 1) / along);
    const lateral = mix(Route.lateral(s0), Route.lateral(s1), fv);
    const fi = (x - lateral) / 4.4 + across / 2;
    const i0 = Math.max(0, Math.min(across - 1, Math.floor(fi)));
    const fu = T.MathUtils.clamp(fi - i0, 0, 1);
    const at = (i, j) => positions[(j * (across + 1) + i) * 3 + 1];
    const h00 = at(i0, j0), h10 = at(i0 + 1, j0), h01 = at(i0, j0 + 1), h11 = at(i0 + 1, j0 + 1);
    return fu + fv <= 1 ? h00 + (h10 - h00) * fu + (h01 - h00) * fv
      : h11 + (h01 - h11) * (1 - fu) + (h10 - h11) * (1 - fv);
  }
  const summitSurface = createSummitMaterial(T,renderer);
  const floor = new T.Mesh(meshGeometry(positions, indices, colors, terrainUV),RidgeGraphics.enhanceGround(summitSurface.material(groundTexture()),.7,'alpine-meadow'));
  floor.receiveShadow = true;
  scene.add(floor);

  function addMountainRange() {
    // Broad overlapping ridges support narrow summits and lateral spurs.
    const peaks = [
      [-910,260,380,620,350,.25],[-670,-440,450,420,320,-.48],
      [-924,-784,662,475,345,.62],[-610,-980,543,375,318,.32],
      [-1174,-1420,864,490,432,.36],[-805,-1590,716,528,375,.35],
      [-405,-1880,574,438,450,-.20],[-223,-2320,882,508,416,-.68],
      [80,-2080,675,428,431,-.55],[360,-2490,915,495,405,.38],
      [680,-2030,735,420,365,.42],[340,-1680,445,442,325,.42],
      [520,-1850,802,580,460,.96],[456,-2625,1048,565,452,.31],
      [-216,-2760,992,530,388,-.22],[908,-2520,924,572,464,-.41],
      [559,-1155,786,438,356,.75],[767,-1435,895,468,414,.81],
      [690,-1115,588,544,348,.82],[589,-1056,495,405,313,-.46],[856,-1278,675,405,335,.13],
      [1050,-1205,792,504,353,-.42],[1300,-1610,932,475,491,-.35],
      [1220,-750,688,534,311,.76],[830,-600,378,378,280,-.42],
      [940,-225,520,433,324,.50],[1280,105,661,525,366,.44],
      [-705,-3020,743,536,429,.37],[540,-3000,824,455,436,.77],
      [991,-3190,805,595,418,-.33],[-596,-3545,1008,550,487,.25],
      [546,-3600,1031,511,449,.91],[140,-3925,930,604,490,-.42],
      [-313,-4245,835,562,511,.43],[1070,-4050,882,510,419,.72]
    ].map(([x,z,h,rx,rz,angle]) => ({x,z,h,rx,rz,cos:Math.cos(angle),sin:Math.sin(angle)}));
    const extentX = 3400, extentZ = 5065, columns = 310, rows = 451;
    const stride = columns + 1;
    const dx = extentX / columns, dz = extentZ / rows;
    const vertices = [], uv = [], faces = [], heights = [];
    function mountainHeight(x,z) {
      const warpX = (noise(x / 215,z / 245) - .5) * 105;
      const warpZ = (noise(z / 233 + 16,x / 204) - .5) * 99;
      const largeCrags = noise(x / 72,z / 53);
      const fissures = 1 - Math.abs(2 * noise((x + z * .56) / 32,z / 82) - 1);
      const scree = noise(x / 17 + 11,z / 19);
      let rangeHeight = 0;
      for (const {x:px,z:pz,h,rx,rz,cos,sin} of peaks) {
        const ax = x - px + warpX, az = z - pz + warpZ;
        if (Math.abs(ax) + Math.abs(az) > 1.8 * (rx + rz)) continue;
        const u = (ax * cos - az * sin) / rx, v = (ax * sin + az * cos) / rz;
        const radius = Math.hypot(u,v);
        if (radius > 1.15) continue;
        const angle = Math.atan2(v,u);
        const ribs = Math.abs(Math.sin(angle * 3 + radius * 4.4 + (largeCrags - .5) * 1.3));
        const minor = Math.abs(Math.sin(angle * 7 - radius * 3.2 + fissures * 1.6));
        const ravine = (.78 * smooth((ribs - .54) / .46) + .24 * smooth((minor - .66) / .34))
          * Math.sin(Math.PI * Math.min(1,radius));
        const profile = Math.max(0,1 - radius + .12 * Math.sin(angle * 4 - 1.3) * radius);
        const local = h * (profile ** 1.21 - .20 * ravine * profile ** .44);
        if (local > 0) {
          const gap = Math.abs(local - rangeHeight);
          rangeHeight = Math.max(local,rangeHeight) + Math.max(0,38 - gap) ** 2 / 155;
        }
      }
      const seams = Math.sin((x + z * .61) / 36 + largeCrags * 6.1);
      const ledges = Math.sin((x * .12 - z * .21 - rangeHeight) / 9.3 + fissures * 2);
      const split = 1 - Math.abs(noise((x + z * .52) / 21,z / 33) * 2 - 1);
      const detail = (largeCrags - .48) * 134 + (fissures - .55) * 45 + (scree - .5) * 29
        + seams * (fissures - .35) * 31 + ledges * 8 - smooth((split - .64) / .36) * 11;
      const corridor = Math.abs(x - Route.lateral(-z));
      const edge = smooth((corridor - 305) / 195);
      const cover = z > -(Route.extent + 110) ? edge : mix(edge,1,smooth((-z - Route.extent - 110) / 225));
      return -47 + (rangeHeight + detail * smooth(rangeHeight / 145)) * cover;
    }
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const x = -1580 + i * dx, z = 425 - j * dz;
        const h = mountainHeight(x,z);
        heights.push(h);
        vertices.push(x,h,z);
        uv.push((x + z * .23) / 105, (z + h * .85) / 118);
        if (j < rows && i < columns) {
          const a = j * stride + i;
          faces.push(a,a+1,a+stride,a+1,a+stride+1,a+stride);
        }
      }
    }
    const geometry = meshGeometry(vertices,faces,null,uv);
    const normals = geometry.attributes.normal;
    const colors = [];
    const darker = new T.Color(0x4b515d), limestone = new T.Color(0xb2ada0);
    const meadow = new T.Color(0x626f54), snowShade = new T.Color(0xb5cbd5), snowLight = new T.Color(0xf5f9f4);
    const color = new T.Color(), ice = new T.Color();
    for (let i = 0; i < heights.length; i++) {
      const x = vertices[i * 3], y = heights[i], z = vertices[i * 3 + 2];
      const normalY = normals.getY(i), north = normals.getZ(i);
      const strata = .5 + .5 * Math.sin((y + x * .24 - z * .12) / 12 + noise(x / 78,z / 66) * 3.6);
      const mineral = noise(x / 57,z / 49);
      const row = Math.floor(i / stride), col=i%stride;
      const surround = row && row < rows && col && col < columns
        ? (heights[i-1]+heights[i+1]+heights[i-stride]+heights[i+stride])*.25 : y;
      const carved = smooth((surround - y + 1.0) / 14);
      const grass = (1 - smooth((y - 105) / 235)) * smooth((normalY - .49) / .42);
      const snowline = 352 + (mineral - .45) * 177 + north * 53;
      const chute = noise((x - z * .36) / 29,z / 102);
      const onSlopes = smooth((normalY - .28 + (chute - .50) * .27) / .47);
      const snowCover = smooth((y - snowline + (chute - .5) * 114) / 134) * mix(.11,1,onSlopes);
      color.copy(darker).lerp(limestone,.18 + strata * .35 + mineral * .28).lerp(meadow,grass * .82);
      ice.copy(snowShade).lerp(snowLight,.42 + mineral * .45);
      color.lerp(ice,snowCover).multiplyScalar(1 - carved * .27);
      colors.push(color.r,color.g,color.b);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    scene.add(new T.Mesh(geometry,summitSurface.material()));
  }
  addMountainRange();

  function asphaltTexture() {
    const canvas = document.createElement('canvas');
    const size=512;
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(size,size);
    let seed=36991;
    for (let i=0;i<size*size;i++) {
      const x=i%size, y=Math.floor(i/size);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const pebble=seed/4294967296;
      const aggregate=13*noise(x/4,y/4), patch=14*noise(x/38,y/44);
      const shade=62+aggregate+patch+pebble*23+(pebble>.975 ? 36 : 0);
      pixels.data.set([shade*1.045,shade*1.015,shade*1.04,255],i*4);
    }
    context.putImageData(pixels, 0, 0);
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return texture;
  }
  function strip(segments, offset, width, material, lift, route = Route, parent = scene) {
    const v = [], uv = [], f = [], colors = [];
    for (const [start,end] of segments) {
      const steps = Math.ceil((end - start) / 2);
      for (let i = 0; i <= steps; i++) {
        const s = mix(start, end, i / steps);
        const x = route.lateral(s), y = route.elevation(s);
        const tangent = route.lateral(s + .5) - route.lateral(s - .5);
        const scale = 1 / Math.hypot(1, tangent);
        const a = v.length / 3;
        for (const side of [-1, 1]) {
          const edge = (offset + width * .5 * side) * scale;
          v.push(x + edge, y + lift - Math.abs(edge) * .011, -s + edge * tangent);
          uv.push((side + 1) * width / 7, s / 3.5);
          if (material.vertexColors) {
            const cave = onCourierBypass(route,s) ? null : caveAtStation(s);
            const depth = cave ? smooth(Math.min(s - cave.start,cave.end - s) / 9) : 0;
            const shade = 1 - .44 * depth;
            colors.push(shade,shade,shade);
          }
        }
        if (i < steps) f.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const mesh = new T.Mesh(meshGeometry(v, f, colors.length ? colors : null, uv), material);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  const runout = Route.extent + 80;
  const shoulder = new T.MeshStandardMaterial({ color: 0xd2c6ae, map: RidgeGraphics.gravelTexture(renderer), roughness: .97 });
  strip([[-55, runout]], 0, 8.65, shoulder, .025);
  const asphalt = new T.MeshStandardMaterial({ map: asphaltTexture(), roughness: .96, vertexColors: true });
  // Wear: darker polished wheel paths, lighter dusty edges and occasional patch repairs.
  asphalt.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vRoadWorld;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 vRoadWorld;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float roadAcross = clamp(vMapUv.x / 2.043, 0., 1.);
      float wheel = 0.;
      for (int k = 0; k < 4; k++) {
        float c = float[4](.17, .33, .67, .83)[k];
        wheel += exp(-pow((roadAcross - c) / .045, 2.));
      }
      float edge = smoothstep(.1, .0, roadAcross) + smoothstep(.9, 1., roadAcross);
      vec2 rp = vRoadWorld.xz;
      float patchN = fract(sin(dot(floor(rp / vec2(5.5, 9.)), vec2(12.99, 78.23))) * 43758.5);
      vec2 cellUv = fract(rp / vec2(5.5, 9.));
      float patchMask = step(.93, patchN) * step(.12, cellUv.x) * step(cellUv.x, .88) * step(.1, cellUv.y) * step(cellUv.y, .8);
      diffuseColor.rgb *= 1. - wheel * .1;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.14, 1.06), edge * .55);
      diffuseColor.rgb *= mix(1., .88, patchMask);
      float roadWear = wheel;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - roadWear * .16 - patchMask * .05, .55, 1.);
    `);
  };
  asphalt.customProgramCacheKey = () => 'ridge-asphalt-wear';
  strip([[-55, runout]], 0, 7.15, asphalt, .072);
  const white = new T.MeshStandardMaterial({ color: 0xc4c2ae, roughness: .92 });
  const stripe = new T.MeshStandardMaterial({ color: 0xe8d186, roughness: .92 });
  strip([[-55, runout]], -3.23, .105, white, .089);
  strip([[-55, runout]], 3.23, .105, white, .089);
  const dashes = [];
  for (let s = -54; s < runout; s += 13) dashes.push([s,s + 4]);
  strip(dashes, 0, .125, stripe, .095);
  const village = createCourierVillage(T,scene,ground);
  const gravel = new T.MeshStandardMaterial({color:0xbaa18b,map:asphalt.map,roughness:1});
  for (const lane of [-1.70,1.70]) {
    strip(roughRoads,lane,2.65,gravel,.081,Route,village.village);
  }
  strip(roughRoads.filter(([start,end])=>start>courierFork.start && end<courierFork.end),
        1.15,4.4,gravel,.092,HillsideRoute,village.village);
  const branch = [[courierFork.start + 2,courierFork.end - 2]];
  strip(branch,0,8.05,shoulder,.041,HillsideRoute,village.village);
  strip(branch,0,6.62,asphalt,.083,HillsideRoute,village.village);
  strip(branch,-2.97,.11,white,.103,HillsideRoute,village.village);
  strip(branch,2.97,.11,white,.103,HillsideRoute,village.village);
  strip(dashes.filter(([s]) => s > courierFork.start + 5 && s < courierFork.end - 8),0,.11,stripe,.107,HillsideRoute,village.village);

  function nearBypass(x,s,clearance) {
    return hillsideLift(s) > .015 && Math.abs(x - HillsideRoute.lateral(s)) < clearance;
  }

  let seed = 34058;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const trees = [], rocks = [];
  for (let i = 0; i < 10300; i++) {
    const s = i < 5500 ? mix(-90,1590,random()) : mix(1590,Route.extent+270,random());
    const offset = (random() < .52 ? 1 : -1) * (9 + random() ** 1.58 * 274);
    const x = Route.lateral(s) + offset;
    if ((caveAtStation(s) && Math.abs(offset) < 25) || nearBypass(x,s,6.2)) continue;
    const cluster = noise(x / 52, s / 80);
    if (cluster < (.33 + .15 * Math.exp(-(((s - 810) / 205) ** 2))) || random() < .09) continue;
    trees.push({ x, y: ground(x, s), z: -s, h: 3 + random() ** .7 * 12, angle: random() * Math.PI * 2, shade: random() });
  }
  for (const [s,offset,h,angle,shade] of [
    [9,-8.7,10.6,1.65,.83],[19,-10.3,13.6,3.8,.5],[32,9.7,11.8,.2,.63],
    [43,-8.5,8.1,4.6,.76],[76,10.3,13.0,1.15,.37],[113,-9.8,11.7,3.0,.61],
    [170,9.6,12.4,1.4,.94],[209,-9.0,12.8,1.9,.48],[527,9.3,9.3,1.8,.94],
    [607,-10.5,11.7,.8,.46],[978,8.8,12.8,2.2,.63],[1102,-8.6,10.9,5.2,.92],
    [1392,9.8,12.1,.4,.89],[1630,-10.4,11.6,4.1,.54],[1767,11.3,13.4,2.2,.75],
    [1882,-9.7,10.9,1.03,.76],[2058,8.9,12.6,3.4,.91],[2377,-10.6,13.4,5.3,.61]
  ]) {
    const x = Route.lateral(s) + offset;
    if (!caveAtStation(s) && !nearBypass(x,s,7.8)) trees.push({x,y:ground(x,s),z:-s,h,angle,shade});
  }
  for (let i = 0; i < 1810; i++) {
    const s = i < 900 ? mix(-45,1395,random()) : mix(1395,Route.extent+75,random());
    const side = random() < .49 ? -1 : 1;
    const size = .16 + random() ** 3.3 * 1.72;
    const tangent = Route.lateral(s + .5) - Route.lateral(s - .5);
    const offset = side * ((4.4 + size * 1.22) * Math.hypot(1,tangent) + random() ** 2 * 34);
    const x = Route.lateral(s) + offset;
    if ((caveAtStation(s) && Math.abs(offset) < 13) || nearBypass(x,s,5.3)) continue;
    const angle = random() * 6.28;
    rocks.push({ x, y: ground(x, s), z: -s, h: size, angle, shade: random() });
    if (size > .84) {
      for (let chip = 0; chip < 4; chip++) {
        const chipX = x + side * random() * 1.9;
        const chipS = s + (random() - .5) * 3.4;
        rocks.push({ x: chipX, y: ground(chipX, chipS), z: -chipS,
          h: .065 + random() ** 2 * .24, angle: random() * 6.28, shade: random() });
      }
    }
  }
  for (const [s,offset,h,angle,shade] of [[19,7.9,1.68,2.6,.88],[21,8.5,.67,.4,.72],
    [20.5,7.45,.26,1.7,.63],[58,-7.8,1.61,.8,.81],[60,-8.2,.83,1.8,.69]]) {
    const x = Route.lateral(s) + offset;
    rocks.unshift({ x, y: ground(x,s), z: -s, h, angle, shade });
  }
  const dummy = new T.Object3D();
  function instance(objects, geometry, palette, settings, material = new T.MeshStandardMaterial({ roughness: 1, flatShading: true })) {
    const mesh = new T.InstancedMesh(geometry, material, objects.length);
    const low = new T.Color(palette[0]), high = new T.Color(palette[1]);
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      dummy.position.set(o.x, o.y + o.h * settings[0], o.z);
      dummy.rotation.set(0, o.angle, 0);
      dummy.scale.set(o.h * settings[1], o.h * settings[2], o.h * settings[3]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, low.clone().lerp(high, o.shade));
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const forest = createForest(T,scene,renderer,trees,noise);
  const grassGreen = new T.Color(0x6a8a3a), grassDry = new T.Color(0x9a9352);
  const grass = RidgeGraphics.createGrass(scene, {
    heightAt: (x,z) => terrainHeight(x,-z),
    allow(x,z) {
      const s = -z, off = Math.abs(x - Route.lateral(s));
      if (off < 4.9 || s < -190 || s > Route.extent + 330) return 0;
      if (caveAtStation(s) && off < 26) return 0;
      if (nearBypass(x,s,5.6)) return 0;
      if (s > courierFork.start - 30 && s < courierFork.end + 30 && Math.abs(x - HillsideRoute.lateral(s)) < 5.4) return 0;
      const slope = Math.hypot(terrainHeight(x + 2,s) - terrainHeight(x - 2,s), terrainHeight(x,s + 2) - terrainHeight(x,s - 2)) / 4;
      const patch = noise(x / 9, s / 11);
      return smooth((off - 4.9) / 1.6) * (1 - smooth((slope - .62) / .45)) * (.45 + .7 * patch);
    },
    colorAt(x,z,color) {
      const s = -z;
      color.copy(grassGreen).lerp(grassDry, smooth(noise(x / 15, s / 17) * 1.2 - .15) * .7);
    }
  });
  function graniteTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const grain = noise(x / 1.9, y / 2.1) * 47 + noise(x / 6, y / 7) * 36;
        const seam = Math.abs(Math.sin(y / 13 + noise(x / 28, y / 13) * 2.8));
        const mineral = noise(x / 12, y / 12) ** 3 * 36;
        const shade = Math.min(255, 125 + grain + mineral + (seam < .15 ? 47 : 0));
        pixels.data.set([shade * 1.035, shade * 1.018, shade, 255], (y * 256 + x) * 4);
      }
    }
    context.putImageData(pixels, 0, 0);
    const map = new T.CanvasTexture(canvas);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(2, 1);
    map.colorSpace = T.SRGBColorSpace;
    const bump = map.clone();
    bump.colorSpace = T.NoColorSpace;
    return { map, bump };
  }
  function fracturedGranite(variant) {
    const source = new T.IcosahedronGeometry(1, 3);
    const coords = source.attributes.position;
    const texcoords = source.attributes.uv;
    const vertices = [], colors = [], uv = [], faces = [];
    const shared = new Map();
    const tone = new T.Color();
    for (let i = 0; i < coords.count; i++) {
      const x = coords.getX(i), y = coords.getY(i), z = coords.getZ(i);
      const u = texcoords.getX(i), v = texcoords.getY(i);
      const key = [x,y,z,u,v].map(n => Math.round(n * 10000)).join('/');
      if (!shared.has(key)) {
        const rough = .90 + noise(x * 3.4 + variant * 7, z * 3.2 + y * 2.9) * .22;
        const px = x * rough + y * (.13 - variant * .12);
        const py = Math.min(y * rough, .76 - x * (.21 - variant * .12) + z * .12);
        const pz = Math.min(z * rough, .76 - x * (.27 + variant * .10) + y * .25);
        shared.set(key, vertices.length / 3);
        vertices.push(px,py,pz);
        uv.push(u,v);
        tone.set(0xffffff).multiplyScalar(.64 + .37 * noise(px * 3 + variant, pz * 2 + py * 4));
        colors.push(tone.r,tone.g * .98,tone.b * .94);
      }
      faces.push(shared.get(key));
    }
    source.dispose();
    return meshGeometry(vertices,faces,colors,uv);
  }
  const { map: graniteMap, bump: graniteBump } = graniteTexture();
  const granite = new T.MeshStandardMaterial({ map: graniteMap, bumpMap: graniteBump,
    bumpScale: .13, roughness: .97, vertexColors: true });
  const rockClusters = Array.from({ length: 3 }, (_, variant) => instance(
    rocks.filter((_, i) => i % 3 === variant), fracturedGranite(variant),
    [0x7e817e, 0xd1cabc], [.03,1.06,.74,.83], granite
  ));
  const alpine = createAlpineScenery(T,scene,noise,ground,meshGeometry,{map:graniteMap,bump:graniteBump});
  const posts = [], caps = [];
  for (let s = 20; s < runout - 20; s += 24) {
    if (caveAtStation(s)) continue;
    for (const side of [-1, 1]) {
      const x = Route.lateral(s) + side * 4.85;
      const y = ground(x, s);
      posts.push({ x, y, z: -s, h: 1, angle: 0, shade: random() });
      caps.push({ x, y: y + .74, z: -s, h: 1, angle: 0, shade: random() });
    }
  }
  instance(posts, new T.BoxGeometry(1,1,1), [0x9a9e95, 0xc7c7b5], [.48,.11,.96,.14]);
  instance(caps, new T.BoxGeometry(1,1,1), [0x191e1a, 0x262d26], [.09,.119,.16,.15]);

  const up = new T.Vector3(0, 1, 0);
  function mountLight(parent, position) {
    const shell = new T.Mesh(new T.BoxGeometry(.048,.034,.065),new T.MeshStandardMaterial({color:0x202629,roughness:.85}));
    shell.position.set(...position);
    const lens = new T.Mesh(new T.BoxGeometry(.036,.023,.004),lampLens);
    lens.position.set(0,0,-.034);
    shell.add(lens);
    parent.add(shell);
  }
  function dropBar(parent, tape, alloy, rubber) {
    const handle = new T.Group();
    function pipe(coordinates, radius, material, resolution = 24) {
      const curve = new T.CatmullRomCurve3(coordinates.map(p => new T.Vector3(...p)));
      const mesh = new T.Mesh(new T.TubeGeometry(curve,resolution,radius,9,false),material);
      handle.add(mesh);
      return mesh;
    }
    pipe([[-.10,0,0],[0,0,.025],[.10,0,0]],.015,alloy,12);
    pipe([[0,-.01,.125],[0,0,.026]],.022,alloy,8);
    for (const side of [-1,1]) {
      const mirror = (points) => points.map(([x,y,z]) => [x * side,y,z]);
      pipe(mirror([[.063,0,.011],[.14,0,-.013],[.188,.002,-.041],[.200,-.013,-.092],
        [.205,-.067,-.123],[.211,-.122,-.089],[.215,-.133,-.016],[.218,-.126,.076]]),.016,tape);
      pipe(mirror([[.180,.004,-.041],[.191,.027,-.080],[.196,.028,-.106],[.197,.015,-.127]]),.025,rubber,16);
      pipe(mirror([[.199,.010,-.123],[.204,-.042,-.149],[.209,-.087,-.133]]),.008,alloy,12);
      const endCap = new T.Mesh(new T.SphereGeometry(.016,10,8),rubber);
      endCap.position.set(side * .218,-.126,.076);
      handle.add(endCap);
    }
    parent.add(handle);
    return handle;
  }

  function addBikeComputer(parent, mountMaterial) {
    const unit = new T.Group();
    // Real dimensions in metres, shared with the handlebars.
    const width = .045, height = .071, radius = .006;
    const outline = new T.Shape();
    const x = width / 2, y = height / 2;
    outline.moveTo(-x + radius,-y);
    outline.lineTo(x - radius,-y);
    outline.quadraticCurveTo(x,-y,x,-y + radius);
    outline.lineTo(x,y - radius);
    outline.quadraticCurveTo(x,y,x - radius,y);
    outline.lineTo(-x + radius,y);
    outline.quadraticCurveTo(-x,y,-x,y - radius);
    outline.lineTo(-x,-y + radius);
    outline.quadraticCurveTo(-x,-y,-x + radius,-y);
    const body = new T.Mesh(new T.ExtrudeGeometry(outline,{
      depth:.008, bevelEnabled:true, bevelSegments:2, bevelThickness:.002, bevelSize:.002, curveSegments:5
    }), mountMaterial);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 352;
    const context = canvas.getContext('2d');
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    // The screen sits just proud of the case and always wins the depth test against it, so the
    // case can't flash through it on phone and tablet GPUs.
    const screen = new T.Mesh(new T.PlaneGeometry(.036,.051),
      new T.MeshBasicMaterial({ map:texture, toneMapped:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-4 }));
    screen.position.set(0,.004,.0108);
    screen.renderOrder = 1;
    unit.add(body,screen);
    unit.rotation.x = -.86;
    // A big-screen computer, drawn larger than life so the speed is easy to read while riding.
    unit.scale.setScalar(1.75);
    unit.position.set(0,.05,-.085);
    const bracket = new T.Mesh(new T.BoxGeometry(.017,.013,.109),mountMaterial);
    bracket.position.set(0,.012,-.03);
    parent.add(bracket,unit);
    let lastText = '', lastUnit = '', shown = null, nextDraw = 0, lastCall = 0;
    // Like a real bike computer: a smoothed reading that refreshes a few times a second, instead
    // of redrawing whenever the last digit flips (which looked like the screen blinking).
    return (speed, speedUnit) => {
      const now = performance.now();
      const dt = Math.min(.5, Math.max(0, (now - lastCall) / 1000));
      lastCall = now;
      shown = shown === null || Math.abs(speed - shown) > 15 ? speed : shown + (speed - shown) * (1 - Math.exp(-dt * 3.5));
      if (now < nextDraw && speedUnit === lastUnit) return;
      nextDraw = now + 250;
      const text = (speed < .05 ? 0 : Math.max(0, shown)).toFixed(1);
      if (text === lastText && speedUnit === lastUnit) return;
      lastText = text;
      lastUnit = speedUnit;
      context.fillStyle = '#d3ddce';
      context.fillRect(0,0,256,352);
      context.fillStyle = '#2f4a38';
      context.fillRect(0,0,256,60);
      context.fillStyle = '#f2f6ee';
      context.textAlign = 'center';
      context.font = '700 40px Segoe UI,Arial,sans-serif';
      context.fillText('SPEED',128,45);
      context.fillStyle = '#0c1a12';
      context.font = '800 112px Segoe UI,Arial,sans-serif';
      context.fillText(text,128,210);
      context.font = '700 52px Segoe UI,Arial,sans-serif';
      context.fillText(speedUnit,128,295);
      texture.needsUpdate = true;
    };
  }

  function addCockpit() {
    const group = new T.Group();
    const bars = new T.Group();
    group.add(bars);
    const tapeSize = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = tapeSize;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(tapeSize,tapeSize);
    for (let y = 0; y < tapeSize; y++) {
      for (let x = 0; x < tapeSize; x++) {
        const shade = 61 + noise(x * 1.9,y * 1.7) * 29 - ((y + x) % 14 < 2 ? 20 : 0);
        pixels.data.set([shade,shade,shade,255],(y * tapeSize + x) * 4);
      }
    }
    context.putImageData(pixels,0,0);
    const grip = new T.CanvasTexture(canvas);
    grip.wrapS = grip.wrapT = T.RepeatWrapping;
    grip.repeat.set(4,1);
    grip.colorSpace = T.SRGBColorSpace;
    const tape = new T.MeshStandardMaterial({ color: 0xaebcc1, map: grip, roughness: .87 });
    const alloy = new T.MeshStandardMaterial({ color: 0x414e54, roughness: .32, metalness: .48 });
    const rubber = new T.MeshStandardMaterial({ color: 0x252c31, roughness: .89 });
    const gloves = new T.MeshStandardMaterial({ color: 0x32383a, roughness: .82 });
    dropBar(bars,tape,alloy,rubber);
    function between(a,b,top,bottom,material) {
      const start = new T.Vector3(...a), end = new T.Vector3(...b);
      const direction = end.clone().sub(start);
      const mesh = new T.Mesh(new T.CylinderGeometry(top,bottom,direction.length(),16),material);
      mesh.position.copy(start).lerp(end,.5);
      mesh.quaternion.setFromUnitVectors(up,direction.normalize());
      bars.add(mesh);
    }
    function hand(x,y,z,sx,sy,sz,material) {
      const mesh = new T.Mesh(new T.SphereGeometry(1,16,12),material);
      mesh.position.set(x,y,z);
      mesh.scale.set(sx,sy,sz);
      bars.add(mesh);
      return mesh;
    }
    for (const side of [-1,1]) {
      const palm = hand(side * .201,.042,-.075,.035,.029,.043,gloves);
      palm.rotation.z = -side * .21;
      palm.rotation.y = side * .13;
      hand(side * .175,.018,-.092,.017,.031,.036,gloves);
      for (let finger = 0; finger < 3; finger++) {
        hand(side * (.211 + finger * .009),.014 - finger * .008,-.109 + finger * .007,.013,.023,.024,gloves);
      }
    }
    between([0,-.115,.132],[0,-.012,.104],.031,.038,alloy);
    const updateComputer = addBikeComputer(group,rubber);
    mountLight(group,[.058,.013,-.028]);
    group.position.set(0,-.282,-.665);
    cockpitScene.add(group);
    return {group,bars,updateComputer};
  }

  const createCyclist = createCyclistFactory(T,scene,dropBar,mountLight);
  // Your own rider's kit colour (Scene tuning → Jersey colour). Applies on every map.
  let jerseyColor = null, jerseySuit = null, themeHats = false;   // themeHats: a Christmas theme is on
  const kittedRiders = new Set();
  function withKit(rider) {
    kittedRiders.add(rider);
    if (jerseySuit || jerseyColor) dressRider(rider);
    else rider.setHat?.(themeHats);
    return rider;
  }
  function dressRider(rider) {
    rider.setKit?.(jerseySuit === 'santa' ? '#c4161c' : jerseySuit === 'leader' ? '#ffd21f' : jerseyColor ?? '#769346',jerseySuit);
    rider.setHat?.(themeHats || jerseySuit === 'santa');
  }
  // The Santa suit you win by catching the sleigh; null goes back to your own jersey colour.
  function setJerseySuit(suit) {
    if ((suit || null) === jerseySuit) return;
    jerseySuit = suit || null;
    for (const rider of kittedRiders) dressRider(rider);
    invalidate();
  }
  function setJerseyColor(color) {
    if (!/^#[0-9a-f]{6}$/i.test(color ?? '') || color === jerseyColor) return;
    jerseyColor = color;
    for (const rider of kittedRiders) dressRider(rider);
    invalidate();
  }
  const player = withKit(createCyclist(false)), ghostRider = createCyclist(true);
  const pacerRiders = new Map();
  let rivalRider;
  const helperJersey = 0xb5dc35;
  const clubKits=[0x1f8a4c,0xd23a33,0x1d3f8f,0x14181d,0xf2c230,0xe86a1c,0x7a2f8f,0xf4f1e6,0x2a9bd6,0x8a1f2e,0x3c4d58,0x6bbf3a];
  const pacerJerseys = [0x319cdd,0x427bcb,0x26a7cb,0x378cd6];
  const cockpit = addCockpit();
  let cameraReady = false;
  let previousCamera = '';
  const aim = new T.Vector3(), desired = new T.Vector3(), look = new T.Vector3();
  const lightingPresets = {
    day: [0x2f8cdb,0xc4ddeb,.29,0xffebce,2.68,1.63,[-71,76,-53],0xaabed0],
    gold: [0x526b98,0xffd4a5,.24,0xffb56f,2.82,1.20,[-80,30,-43],0xc7a98e],
    cloud: [0x9caebd,0xd9e2e6,.86,0xe3edff,.68,2.06,[-35,100,-55],0xb6c3c8]
  };
  let outdoorSun, outdoorAmbient;
  let liveSky = null;
  // Live sky (Saturday Ride): the sun where it really is and today's clouds, worked out by
  // saturday-extras.js and refreshed as you ride. A theme (Christmas, night, ...) keeps its own sky.
  // Lightning: a blink of white over everything, decided by the storm in saturday-extras.js.
  function flashSky(amount) { flash = amount; }
  let flash = 0;
  function setLiveSky(look) {
    if (!look && !liveSky) return false;
    if (!look || themeLook) {
      const was = liveSky; liveSky = null;
      if (was) applyLight(lightingKey);
      return false;
    }
    liveSky = look;
    lightingPresets.live = [look.high,look.low,look.cloud,look.light,look.strength,look.ambient,look.direction,look.fog];
    gradePresets.live = look.gloom > .02 ? {...gradePresets.cloud, exposure:1.08-.2*look.gloom, vignette:.26+.14*look.gloom} : look.gold ? gradePresets.gold : look.cloud > .7 ? gradePresets.cloud : gradePresets.day;
    applyLight('live');
    return true;
  }
  let lightingKey = 'day', nightLight = false, themesReady = false;
  // 'night' is a light like any other, but it dresses the world too: moon, stars and street lamps,
  // on their own or over a theme (see resolveTheme).
  function setLighting(key) {
    if (key !== 'live') {
      nightLight = key === 'night';
      lightingKey = lightingPresets[key] ? key : 'day';
      key = liveSky ? 'live' : lightingKey;
    }
    applyLight(key);
  }
  function applyLight(key) {
    const [high,low,cloud,light,strength,ambient,direction,fog] = lightingPresets[key];
    sky.material.uniforms.high.value.setHex(high);
    sky.material.uniforms.low.value.setHex(low);
    sky.material.uniforms.cloud.value = cloud;
    sun.color.setHex(light);
    // Stronger key light and softer fill give the HDR pipeline real contrast to work with.
    outdoorSun = strength * (key === 'cloud' ? 1.05 : 1.22);
    outdoorAmbient = ambient * (key === 'cloud' ? .92 : .8);
    sunDirection.set(...direction);
    scene.fog.color.setHex(fog);
    scene.fog.density = key === 'cloud' ? .00082 : .00051;
    cockpitSun.color.setHex(light);
    cockpitSun.intensity = strength * .77;
    cockpitFill.intensity = Math.max(1.25, ambient);
    renderer.shadowMap.needsUpdate = true;
    RidgeGraphics.setSun(sunDirection, sun.color, key === 'live' ? liveSky.glow : key === 'cloud' ? .3 : key === 'gold' ? 1.25 : 1);
    fx.grade(gradePresets[key]);
    if (themesReady) refreshTheme();
  }
  const gradePresets = {
    day: {exposure:1.02, saturation:1.12, vignette:.30, bloomStrength:.5,
      shadowTint:new T.Vector3(.96,1.0,1.06), highlightTint:new T.Vector3(1.05,1.0,.94)},
    gold: {exposure:1.0, saturation:1.16, vignette:.38, bloomStrength:.7,
      shadowTint:new T.Vector3(.92,.97,1.08), highlightTint:new T.Vector3(1.1,.99,.86)},
    cloud: {exposure:1.08, saturation:1.04, vignette:.26, bloomStrength:.35,
      shadowTint:new T.Vector3(.98,1.0,1.03), highlightTint:new T.Vector3(1.01,1.0,.98)}
  };
  setLighting('day');
  let quality = '', renderScale = 1, lastShadow = -Infinity, sharpImage=false;
  const touchRenderer=matchMedia('(pointer:coarse)');
  function resize() {
    const width = Math.max(1,container.clientWidth), height = Math.max(1,container.clientHeight);
    const pixelCap=touchRenderer.matches
      ? quality==='ultra' ? 2 : quality==='high' ? 1.75 : quality==='medium' ? 1.5 : 1.15
      : quality==='ultra' ? 2 : quality==='high' ? 1.6 : quality==='medium' ? 1.32 : 1;
    // Tablets have phone-class graphics chips but three times the screen area, so on touch
    // screens the resolution is also capped by a total pixel budget for each detail level.
    const budget=(quality==='ultra' ? 3.6 : quality==='high' ? 2.4 : quality==='medium' ? 1.6 : 1)*1e6;
    const areaCap=touchRenderer.matches ? Math.max(1,Math.sqrt(budget/(width*height))) : Infinity;
    // Sharp: the screen's full resolution (up to 2.5×). Tablets and phones render crisp, at the cost
    // of some smoothness on older graphics chips.
    const ratio=sharpImage ? Math.min(devicePixelRatio,2.5) : Math.min(devicePixelRatio,pixelCap,areaCap)*renderScale;
    renderer.setPixelRatio(ratio);
    container.dataset.renderRatio=ratio.toFixed(2);
    renderer.setSize(width,height,false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    cockpitCamera.aspect = camera.aspect;
    cockpit.bars.scale.x = Math.min(1.18, Math.max(.82, 1.53 * cockpitCamera.aspect));
    cockpitCamera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  touchRenderer.addEventListener('change',resize);
  function setQuality(level,scale=1,sharp=false) {
    if (quality === level && renderScale === scale && sharpImage===sharp) return;
    renderScale = scale;
    sharpImage = sharp;
    if (quality !== level) {
      quality = level;
      const standard=level==='ultra' ? 'high' : level;
      const ratio = standard === 'high' ? 1 : standard === 'medium' ? .67 : .39;
      for (const mesh of rockClusters) mesh.count = Math.floor(mesh.instanceMatrix.count * ratio);
      forest.quality(standard);
      summitSurface.setQuality(standard);
      for (const rock of rockClusters) rock.castShadow = standard === 'high';
      renderer.shadowMap.enabled = level !== 'low';
      const shadowSize = level === 'ultra' ? 4096 : level === 'high' ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== shadowSize) {
        sun.shadow.mapSize.set(shadowSize, shadowSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      fx.configure(level);
      grass.quality(level);
      classicCascades?.configure(level);
      earthWorld?.cascades?.configure(level);
      mappedWorld?.cascades?.configure(level);
      renderer.shadowMap.needsUpdate = true;
    }
    resize();
  }

  let outbreakModels=null;
  function drawOutbreak(point,route,run,chaser,time) {
    if (!run && !outbreakModels) return;
    if (!outbreakModels) {
      const box=new T.BoxGeometry(1,1,1), head=new T.IcosahedronGeometry(.25,0);
      const material=color=>new T.MeshLambertMaterial({color});
      const skin=material(0x798077), shadow=material(0x343c39), socket=material(0x221e26);
      const eyes=new T.MeshBasicMaterial({color:0xef633d}), teeth=material(0xb4aa89), pants=material(0x3b4149);
      function shape(group,geometry,surface,x,y,z,sx=1,sy=1,sz=1) {
        const mesh=new T.Mesh(geometry,surface);
        mesh.position.set(x,y,z);
        mesh.scale.set(sx,sy,sz);
        group.add(mesh);
        return mesh;
      }
      const zombies=[0x545f67,0x795540,0x5a5268].map((color,index)=>{
        const group=new T.Group(), fabric=material(color), arms=[], legs=[], face=new T.Group();
        shape(group,box,fabric,0,1.18,-.032,.44,.57,.25).rotation.x=.16;
        shape(group,head,shadow,0,1.35,-.143,.74,.38,.24);
        face.position.set(index===1 ? .037 : -.012,1.57,-.12);
        shape(face,head,skin,0,.033,0,1,1.08,.8);
        shape(face,head,shadow,0,-.125,-.082,.61,.55,.57);
        shape(face,box,socket,0,-.095,-.172,.192,.073,.061).rotation.z=.10;
        shape(face,box,teeth,-.012,-.080,-.205,.103,.025,.017).rotation.z=.14;
        for (const side of [-1,1]) {
          shape(face,box,socket,side*.079,.048,-.160,.108,.073,.054).rotation.z=-side*.23;
          shape(face,box,eyes,side*.078,.047,-.190,.055,.022,.012).rotation.z=-side*.30;
          shape(face,head,skin,side*.125,-.024,-.095,.35,.43,.36);
          const arm=new T.Group(), leg=new T.Group();
          arm.position.set(side*.285,1.37,0);
          leg.position.set(side*.13,.93,0);
          shape(arm,box,fabric,0,-.12,0,.15,.28,.14).rotation.z=-side*.10;
          shape(arm,box,skin,side*.018,-.38,-.039,.09,.36,.10).rotation.x=.22;
          shape(arm,box,skin,side*.025,-.585,-.07,.122,.174,.081).rotation.z=side*.18;
          shape(leg,box,pants,0,-.41,0,.18,.86,.17);
          shape(leg,box,shadow,0,-.83,-.055,.19,.13,.26);
          group.add(arm,leg);
          arms.push(arm);
          legs.push(leg);
        }
        group.add(face);scene.add(group);
        return {group,arms,legs,face};
      });
      const jewels=[new T.OctahedronGeometry(.39,0),new T.BoxGeometry(.53,.53,.53),new T.DodecahedronGeometry(.34,0)];
      const halo=new T.TorusGeometry(.49,.035,5,12);
      const pickups=new Map(Object.entries(arcadePowerUps).map(([key,power],index)=>{
        const group=new T.Group();
        const surface=new T.MeshBasicMaterial({color:power.color});
        shape(group,jewels[index%3],surface,0,.89,0);
        shape(group,halo,surface,0,.43,0).rotation.x=Math.PI/2;
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=64;
        const context=canvas.getContext('2d');
        context.fillStyle='#102020';
        context.fillRect(4,4,56,56);
        context.font='bold 35px system-ui';
        context.textAlign='center';
        context.textBaseline='middle';
        context.fillStyle='#ffffff';
        context.fillText(power.glyph,32,33);
        const label=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),transparent:true}));
        label.position.y=1.49;
        label.scale.set(.55,.55,1);
        group.add(label);
        scene.add(group);
        return [key,group];
      }));
      const safe=new T.Group(), mint=new T.MeshBasicMaterial({color:0x91ffb9});
      for (const side of [-1,1]) shape(safe,box,mint,side*3.5,1.65,0,.12,3.3,.12);
      shape(safe,box,mint,0,3.3,0,7.12,.12,.12);
      scene.add(safe);
      outbreakModels={zombies,pickups,safe};
    }
    const {zombies,pickups,safe}=outbreakModels;
    const place=(group,where,lane)=>{
      group.position.set(where.x+Math.cos(where.yaw)*lane,where.y,where.z-Math.sin(where.yaw)*lane);
      group.rotation.y=where.yaw;
    };
    for (const [index,zombie] of zombies.entries()) {
      zombie.group.visible=Boolean(chaser && chaser.zone.kind==='outbreak' && index<chaser.count);
      if (!zombie.group.visible) continue;
      const where=route.at(Math.max(0,chaser.distance-index*1.55));
      place(zombie.group,where, index ? index===1 ? -1.2 : 1.25 : .15);
      const phase=chaser.elapsed*(chaser.variant ? 12.5 : 8)+index*2;
      zombie.group.position.y+=.055*Math.abs(Math.sin(phase));
      zombie.group.rotation.x=chaser.variant===1 ? -.18 : -.07;
      zombie.group.rotation.z=(index===1 ? .10 : -.08)+.09*Math.sin(phase);
      zombie.face.rotation.y=.20*Math.sin(phase*.28+index);
      zombie.face.rotation.z=(index===1 ? -.18 : .13)+.09*Math.sin(phase*.35);
      for (const [side,arm] of zombie.arms.entries()) {
        const stride=Math.sin(phase+side*Math.PI);
        arm.rotation.x=(side ? .89 : 1.30)+.34*stride;
        arm.rotation.z=(side ? .09 : -.19)+.07*stride;
        zombie.legs[side].rotation.x=(chaser.variant===1 ? .79 : .57)*stride;
      }
    }
    for (const group of pickups.values()) group.visible=false;
    for (const pickup of run?.activePickups(point.station) ?? []) {
      const group=pickups.get(pickup.key);
      const where=route.at(route.distanceAtStation(pickup.station));
      group.visible=true;
      place(group,where,1);
      group.rotation.y+=time*.7;
      group.position.y+=.10*Math.sin(time*2);
    }
    const next=run?.nextSafe(point.station);
    safe.visible=Boolean(next && !next.wrap && next.station-point.station<145);
    if (safe.visible) place(safe,route.at(route.distanceAtStation(next.station)),0);
  }

  function drawRearView(route,point,root,encounter,viewScene=scene,viewRider=player.group) {
    const width=mirror.clientWidth, height=mirror.clientHeight;
    if (!width || !height) return;
    const x=mirror.offsetLeft+mirror.clientLeft;
    const y=container.clientHeight-mirror.offsetTop-mirror.clientHeight-mirror.clientTop;
    const target=route.at(encounter.distance);
    const gap=point.distance-encounter.distance;
    rearCamera.position.set(root.x,root.y+1.52,root.z);
    const zombie=encounter.zone.kind==='outbreak';
    const look=encounter.zone.kind==='look';
    const teddy=!zombie && !look && encounter.zone.kind!=='soapbox', distant=T.MathUtils.smoothstep(gap,2,18);
    const focusHeight=zombie ? 1.28 : teddy ? T.MathUtils.lerp(2.38,1.78,distant) : 1.12;
    rearCamera.lookAt(target.x+Math.cos(target.yaw)*1.05,target.y+focusHeight,target.z-Math.sin(target.yaw)*1.05);
    const frameHeight=zombie ? encounter.count>1 ? 2.32 : 1.7 : teddy ? T.MathUtils.lerp(1.08,2.28,distant) : 2.0;
    rearCamera.fov=look ? 54 : T.MathUtils.clamp(T.MathUtils.radToDeg(2*Math.atan2(frameHeight,gap)),10,68);
    rearCamera.aspect=width/height;
    rearCamera.updateProjectionMatrix();
    const shadowUpdates=renderer.shadowMap.autoUpdate;
    const riderVisible=viewRider.visible;
    renderer.shadowMap.autoUpdate=false;
    viewRider.visible=false;
    try {
      renderer.setViewport(x,y,width,height);
      renderer.setScissor(x,y,width,height);
      renderer.setScissorTest(true);
      renderer.clear(true,true,false);
      renderer.render(viewScene,rearCamera);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,container.clientWidth,container.clientHeight);
      renderer.shadowMap.autoUpdate=shadowUpdates;
      viewRider.visible=riderVisible;
    }
  }

  const impact = new T.Group();
  impact.visible = false;
  scene.add(impact);
  const bloodColor = new T.MeshBasicMaterial({color:0x8f0c20});
  const drops = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),bloodColor,20);
  drops.frustumCulled = false;
  impact.add(drops);
  const particle = new T.Object3D();
  function splat(x,y,radius,phase) {
    const shape = new T.Shape();
    for(let i=0;i<18;i++) {
      const angle = i / 18 * Math.PI * 2;
      const edge = radius * (1 + .17 * Math.sin(angle*5+phase) + .11 * Math.cos(angle*7));
      const point = [x+Math.cos(angle)*edge,y+Math.sin(angle)*edge*.64];
      if(i===0) shape.moveTo(...point);
      else shape.lineTo(...point);
    }
    shape.closePath();
    return shape;
  }
  const stainGeo = new T.ShapeGeometry([
    splat(-.69,.52,.35,1),splat(-.92,.21,.11,3),splat(-1.13,.39,.056,2),
    splat(-.43,.90,.077,4),splat(-1.08,.69,.049,1),splat(-.27,.63,.060,2)
  ]);
  const stain = new T.Mesh(stainGeo,new T.MeshBasicMaterial({color:0x610c19,transparent:true,opacity:.88,depthWrite:false}));
  stain.rotation.x = -Math.PI/2;
  impact.add(stain);
  function drawImpact(point,lane,progress) {
    impact.visible = progress !== null && progress >= .28;
    if(!impact.visible) return;
    impact.rotation.set(Math.atan(point.grade),point.yaw,0,'YXZ');
    impact.position.set(point.x + Math.cos(point.yaw)*lane,point.y+.103,point.z-Math.sin(point.yaw)*lane);
    stain.visible = progress >= .58;
    const spread = .85 * (progress - .28);
    drops.visible = progress < .91;
    if(!drops.visible) return;
    for(let i=0;i<drops.count;i++) {
      const direction = i * 2.39996;
      const velocity = 1.25 + (i % 7) * .42;
      const size = (.023 + (i % 4)*.010) * Math.sin(Math.PI * Math.min(1,(progress-.28)/.63));
      particle.position.set(-.69 + spread*(Math.cos(direction)*velocity-.8),
        Math.max(.018,1.0 + spread*(.7+i%5*.49)-8.4*spread*spread),
        -.52 + spread*Math.sin(direction)*velocity);
      particle.scale.set(size,size*(1.45+i%3*.24),size);
      particle.updateMatrix();
      drops.setMatrixAt(i,particle.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  const projectedTag=new T.Vector3();
  let previousTagModels;
  function positionRiderTags(models,stack=false) {
    if (previousTagModels && previousTagModels!==models) {
      for (const {label} of previousTagModels.values()) if (label) label.hidden=true;
    }
    previousTagModels=models;
    const {clientWidth:width,clientHeight:height}=container;
    const occupied=[];
    for (const {group,tag,label} of models.values()) {
      if (!label) continue;
      if (!group.visible || !tag.visible) {
        label.hidden=true;
        continue;
      }
      const {x,y,z}=tag.getWorldPosition(projectedTag).project(camera);
      label.hidden=z<=-1 || z>=1 || Math.abs(x)>1 || Math.abs(y)>1;
      if (label.hidden) continue;
      const left=Math.round((x+1)*width/2);
      let top=Math.round((1-y)*height/2);
      if(stack){
        const halfWidth=7+label.textContent.length*3.3;
        for(let row=0;row<3 && occupied.some(item=>Math.abs(item.top-top)<16 && Math.abs(item.left-left)<item.halfWidth+halfWidth);row++)top-=16;
        if(top<17){label.hidden=true;continue;}
        occupied.push({top,left,halfWidth});
      }
      label.style.left=left+'px';
      label.style.top=top+'px';
    }
  }

  const riderDetail=new WeakMap();
  let drawnLast=new WeakSet(), detailSwaps=0;
  if(new URLSearchParams(location.search).get('debug-frames')==='1')window.__detailSwaps=()=>detailSwaps;
  let bunchSize=0;
  function wantsDetailedRider(bot,gap){
    // In a big bunch only the riders near you are drawn in full, so phones keep up.
    const threshold=bunchSize>13 ? (quality==='low' ? 13 : quality==='medium' ? 22 : 36) : quality==='low' ? 33 : quality==='medium' ? 50 : 64;
    const buffer=riderDetail.get(bot)===true ? 8 : riderDetail.has(bot) ? -4 : 0;
    return gap<=threshold+buffer;
  }

  // Riders sitting between the chase camera and you would fill the screen with the back of a head:
  // hide just those (directly behind you, closer than the camera).
  function clearCameraLine(models,root,yaw,back){
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    for(const model of models.values()){
      if(!model.group.visible)continue;
      const dx=model.group.position.x-root.x,dz=model.group.position.z-root.z;
      const along=-(dx*sin+dz*cos),across=dx*cos-dz*sin;
      if(along<-.5 && along>-(back+.9) && Math.abs(across)<1.05)model.group.visible=false;
    }
  }
  // Rivals get a thin outline: a slightly inflated back-face shell around each part of the rider.
  let rivalOutline;
  function outlineRider(model){
    if(!rivalOutline){
      rivalOutline=new T.MeshBasicMaterial({color:0xffc14d,side:T.BackSide,transparent:true,opacity:.9,depthWrite:false});
      rivalOutline.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n  transformed += normalize(normal) * 0.03;');
      };
      rivalOutline.customProgramCacheKey=()=>'rival-outline';
    }
    const shells=[];
    model.group.traverse(mesh=>{
      if(!mesh.isMesh || mesh.isInstancedMesh || mesh.userData.outline || !mesh.geometry?.attributes.normal)return;
      let shell;
      if(mesh.isSkinnedMesh){
        shell=new T.SkinnedMesh(mesh.geometry,rivalOutline);
        shell.bind(mesh.skeleton,mesh.bindMatrix);
        shell.boundingSphere=mesh.boundingSphere;
      }else shell=new T.Mesh(mesh.geometry,rivalOutline);
      shell.userData.outline=true;
      shell.castShadow=false;shell.frustumCulled=mesh.frustumCulled;
      shell.renderOrder=-1;
      shells.push([mesh,shell]);
    });
    for(const [mesh,shell] of shells)mesh.add(shell);
    model.outline=shells.map(([,shell])=>shell);
  }
  // What a rider is doing in the ride, for its animation and hand signals: pulling off the front,
  // leading its group, or coming up to a turn (checked a few times a second, not every frame).
  function riderCues(bots){
    const fronts=new Map();
    for(const bot of bots){
      const team=bot.traffic || bot.helper ? null : bot.groupId ?? (bot.line ? 'line' : bot.race ? 'race' : 'pacer');
      if(team && !(fronts.get(team)?.distance>=bot.distance))fronts.set(team,bot);
    }
    return new Set(fronts.values());
  }
  function turnAhead(bot,at){
    const now=performance.now();
    if(now<(bot.turnCheckAt ?? 0))return bot.turnSide ?? 0;
    bot.turnCheckAt=now+280+Math.random()*120;
    let side=0;
    try{
      const near=at(12),far=at(42);
      const bend=Math.atan2(Math.sin(far.yaw-near.yaw),Math.cos(far.yaw-near.yaw));
      if(Math.abs(bend)>.85 && bot.speed>2)side=bend>0 ? -1 : 1;
    }catch{side=0;}
    return bot.turnSide=side;
  }
  // Santa hats (everyone in a Christmas theme, or the December Saturday Ride), and a rider pointing out what they've just called.
  function saturdayTouches(model,bot){
    model.setHat?.(themeHats || Boolean(bot.hat));
    // The season leader's yellow jersey (saturday-season.js).
    if(model.setKit && Boolean(bot.leader)!==Boolean(model.wearsYellow)){
      model.wearsYellow=Boolean(bot.leader);
      model.setKit(bot.leader ? '#ffd21f' : '#'+clubKits[(bot.number+2)%clubKits.length].toString(16).padStart(6,'0'));
    }
    if(bot.signalAsk && model.signal){model.signal?.(bot.signalAsk.type,bot.signalAsk.side);bot.signalAsk=null;}
  }
  function drawRideBots(models,makeRider,bots,helpers,route,botRoute,point,mapped=false,sprinters=[],makeDistant=null) {
    for (const model of models.values()) model.group.visible=false;
    bunchSize=bots.length;
    const leaders=riderCues([...bots,...sprinters]);
    const earth=route.earth;
    if(earth){
      const roster=[];
      const maxDistance=quality==='low' ? 115 : quality==='medium' ? 170 : 220;
      for(const bot of [...bots,...helpers]){
        if(!bot.path || bot.visible===false)continue;
        const forecast=bot.groupPreview ?? (bot.traffic ? Math.min(.2,earth.trafficPreview ?? 0) : bot.line ? Math.min(.07,earth.linePreview ?? 0) : 0);
        const location=forecast ? bot.path.ahead(bot.speed*forecast) : bot.path.pose();
        const dx=location.x-point.x,dz=location.z-point.z,gap=Math.hypot(dx,dz);
        if(gap>maxDistance || (gap>16 && -dx*Math.sin(point.yaw)-dz*Math.cos(point.yaw)<-6))continue;
        roster.push({bot,location,gap,forecast});
      }
      // Riders already on screen keep their place a little longer, so nobody blinks in and out at the edge.
      roster.sort((a,b)=>(a.gap-(drawnLast.has(a.bot) ? 14 : 0))-(b.gap-(drawnLast.has(b.bot) ? 14 : 0)));
      // Rivals are always drawn when they're on screen, even deep in a big bunch.
      for(let i=0;i<roster.length;i++)if(roster[i].bot.rival)roster.unshift(...roster.splice(i,1));
      // A race draws a real bunch: most riders as light distant models, the nearest in full.
      const racing=roster.some(item=>item.bot.race) || roster.reduce((sum,item)=>sum+(item.bot.groupId ? 1 : 0),0)>10;
      const limit=racing ? (quality==='low' ? 24 : quality==='medium' ? 36 : 50) : quality==='low' ? 10 : quality==='medium' ? 16 : 22;
      const shown=roster.slice(0,limit);
      drawnLast=new WeakSet(shown.map(item=>item.bot));
      // Which riders get the detailed model: the nearest few, but a rider who has it keeps it unless someone
      // is clearly closer. Without that, riders in a bunch kept swapping between the two models.
      const nearLimit=quality==='low' ? 7 : quality==='medium' ? 11 : quality==='high' ? 16 : 22;
      const wanting=shown.filter(item=>wantsDetailedRider(item.bot,item.gap))
        .sort((a,b)=>(a.gap-(riderDetail.get(a.bot)===true ? 9 : 0))-(b.gap-(riderDetail.get(b.bot)===true ? 9 : 0)));
      // Anyone within a few bike lengths always gets the full rider: the simple far-away model looks
      // round and silly up close.
      const close=wanting.filter(item=>item.gap<9).slice(0,nearLimit+8);
      const detailed=new Set([...close,...wanting.slice(0,nearLimit)].map(item=>item.bot));
      let traffic=0;
      for(const {bot,location,gap,forecast} of shown){
        const distant=!detailed.has(bot);
        if(riderDetail.has(bot) && riderDetail.get(bot)===distant)detailSwaps++;
        riderDetail.set(bot,!distant);
        const slot=bot.traffic ? traffic++ : bot.number-1, index=bot.traffic ? slot%4 : slot;
        const key=(distant ? 'far-' : 'near-')+(bot.race ? 'race-' : bot.groupId ? 'speed-group-'+bot.groupColor+'-'+(typeof ridgeCareer!=='undefined' && ridgeCareer.team() ? 'team-' : '') : bot.traffic ? 'traffic-' : bot.helper ? 'assist-' : bot.line ? 'line-' : 'pacer-')+slot;
        // Group riders wear their own club kits (the group's colour is in the group panel), like a real bunch.
        const careerTeam=bot.groupId && typeof ridgeCareer!=='undefined' ? ridgeCareer.team() : null;
        const color=bot.friend || bot.race ? bot.groupColor : careerTeam ? careerTeam.color : bot.groupId ? clubKits[(slot+3)%clubKits.length] : (bot.helper ? helperJersey : bot.traffic ? [0xe88752,0xcb6594,0xe8bd5c,0x9b82d7][index] : pacerJerseys[index%pacerJerseys.length]);
        let model=models.get(key);
        if(!model){
          model=distant ? makeDistant(color,index) : makeRider(false,color,index,false);
          if(!distant && !bot.helper){
            model.tag=new T.Object3D();
            model.tag.position.set(-.33,1.95,0);
            model.group.add(model.tag);
            model.label=document.createElement('span');
            model.label.className='rider-tag';
            model.label.dataset.kind=bot.traffic ? 'local' : bot.line ? 'paceline' : 'pacer';
            riderTags.append(model.label);
          }
          models.set(key,model);
        }
        if(bot.rival && !model.outline && !bot.traffic)outlineRider(model);
        if(model.outline){
          const show=Boolean(bot.rival);
          if(model.outline[0]?.visible!==show)for(const shell of model.outline)shell.visible=show;
        }
        if(model.tag){
          if(model.label.dataset.kind!=='rival' && bot.rival)model.label.dataset.kind='rival';
          else if(model.label.dataset.kind==='rival' && !bot.rival)model.label.dataset.kind='pacer';
          // Speed group riders carry no tag: the group's speed is in the group panel.
          // Racers carry a name tag only when right beside you.
          const talking=bot.talkUntil>performance.now();   // a Saturday rider calling something out
          model.tag.visible=talking ? gap<45 : bot.race ? gap<(bot.rival ? 45 : 6.5) : gap<34 && !bot.groupId;
          model.label.classList.toggle('talking',talking);
          const name=talking ? bot.name.replace(/ \S+$/,'')+': '+bot.talk : bot.race || bot.groupId ? bot.name : bot.line ? bot.name+' · Paceline' : bot.traffic ? bot.name : bot.name+' · '+bot.effort.toFixed(1)+' W/kg';
          if(model.label.textContent!==name)model.label.textContent=name;
        }
        const bend=bot.path.ahead(5).yaw-location.yaw;
        const lean=T.MathUtils.clamp(Math.atan2(Math.sin(bend),Math.cos(bend))*.8,-.16,.16);
        const width=Math.max(0,(location.width-1.65)*.5);
        model.group.visible=true;
        // Draft helpers already have a live pedal phase and do not carry an independent speed.
        const phase=forecast ? bot.phase+forecast*Math.min(1,bot.speed/2.8)*(2*Math.PI*88/60) : bot.phase;
        saturdayTouches(model,bot);
        const cue=distant ? undefined : {peel:Boolean(bot.peeling || bot.rollingOff),front:leaders.has(bot),
          turn:bot.traffic ? 0 : turnAhead(bot,d=>bot.path.ahead(d))};
        model.pose(location,phase,lean,bot.distance,T.MathUtils.clamp(bot.lane+(bot.race ? (bot.laneRate ?? 0)*forecast : 0),-width,width),cue);
      }
      return Math.min(roster.length,limit);
    }
    for (const [riders,road] of [[bots,botRoute],[helpers,route],[sprinters,route]]) {
      for (const bot of riders) {
        if (bot.visible===false || bot.distance>=road.length) continue;
        const preview=bot.groupPreview ?? 0;
        const location=road.at(preview ? bot.distance+preview*bot.speed : bot.distance);
        const gap=mapped ? location.distance-point.distance : location.station-point.station;
        if (gap < (mapped ? -175 : -95) || gap > (mapped ? 175 : 240)) continue;
        const index=bot.number-1;
        const simple=Boolean(bot.groupId && makeDistant && !wantsDetailedRider(bot,Math.abs(gap)));
        if(bot.groupId)riderDetail.set(bot,!simple);
        const key=bot.groupId ? (simple ? 'distant-' : 'group-')+bot.groupColor+'-'+index : (bot.sprint ? 12 : bot.helper ? 8 : 0)+index;
        let model=models.get(key);
        if (!model) {
          const colors=bot.sprint ? sprintJerseys : pacerJerseys;
          model=simple && makeDistant ? makeDistant(bot.groupColor,index) :
            makeRider(false,bot.groupId ? clubKits[(index+3)%clubKits.length] : bot.groupColor ?? (bot.helper ? helperJersey : colors[index%colors.length]),bot.groupId ? index : key,!bot.helper && !bot.groupId);
          if (!bot.helper && !simple) {
            model.tag=new T.Object3D();
            model.tag.position.set(-.56,1.94,0);
            model.label=document.createElement('span');
            model.label.className='rider-tag';
            model.label.dataset.kind=bot.sprint ? 'sprint' : 'pacer';
            model.label.textContent=bot.sprint || bot.groupId || bot.friend ? bot.name : 'PACER '+bot.number;
            model.label.hidden=true;
            riderTags.append(model.label);
            model.group.add(model.tag);
          }
          models.set(key,model);
        }
        model.group.visible=true;
        if (model.tag) {
          const talking=bot.talkUntil>performance.now(),name=talking ? bot.name.replace(/ \S+$/,'')+': '+bot.talk : bot.name;
          model.tag.visible=gap>-7 && gap<(talking ? 45 : 34) && (talking || !bot.groupId);
          model.label.classList.toggle('talking',talking);
          if((bot.groupId || bot.friend) && model.label.textContent!==name)model.label.textContent=name;
        }
        const next=road.at(bot.distance+8);
        const turn=Math.atan2(Math.sin(next.yaw-location.yaw),Math.cos(next.yaw-location.yaw));
        const lean=T.MathUtils.clamp(turn*.8,-.16,.16);
        const limit=mapped ? Math.max(0,(location.width-1.65)*.5) : Infinity;
        const phase=bot.phase+preview*Math.min(1,bot.speed/2.8)*Math.PI*2*88/60;
        saturdayTouches(model,bot);
        const cue=simple ? undefined : {peel:Boolean(bot.peeling || bot.rollingOff),front:leaders.has(bot),
          turn:turnAhead(bot,d=>road.at(bot.distance+d))};
        model.pose(location,preview ? phase : bot.phase,lean,bot.distance,T.MathUtils.clamp(bot.lane,-limit,limit),cue);
      }
    }
  }
  const sprintJerseys=sprintRiderProfiles.map(({jersey})=>jersey);

  let mappedWorld,earthWorld,earthVisible=false;
  function makeMappedWorld(earth=null) {
    const mappedScene = new T.Scene();
    const mappedSky = sky.clone();
    if(earth){
      mappedScene.background=new T.Color(0xb9d4df);
      mappedSky.material=sky.material.clone();
      mappedSky.material.uniforms=sky.material.uniforms;
      mappedSky.material.depthTest=false;
      mappedSky.frustumCulled=false;
      mappedSky.renderOrder=-1000;
      mappedSky.scale.setScalar(.41);
    }
    const ambient = hemi.clone();
    const direct = sun.clone();
    direct.castShadow = false;
    mappedScene.fog = new T.FogExp2(0xb9d4df,.0009);
    mappedScene.add(mappedSky,ambient,direct);
    const scenery = earth ? createEarthScenery(T,mappedScene,earth.graph,asphalt.map,invalidate) :
      createSeminoleScenery(T,mappedScene,asphalt.map,invalidate);
    // Tyres on the asphalt: Seminole roads are drawn .142 above the route, Earth roads .027.
    const makeRider = createCyclistFactory(T,mappedScene,dropBar,()=>{},earth ? .028 : .143);
    const cascades = pro?.createCascades(renderer, mappedScene, direct);
    cascades?.configure(quality);
    return {scene:mappedScene, sky:mappedSky, ambient, direct, scenery, graph:earth?.graph, cascades, player:withKit(makeRider(false)),
      ghost:earth ? null : makeRider(true), riders:new Map(), makeRider,
      makeDistant:createEarthDistantCyclists(T,mappedScene,earth ? .028 : .143)};
  }

  function drawMapped(route,point,phase,settings,delta,ghost,speed,speedUnit,bots,playerLane,time,helpers,stationView,sprinters,lookBehind) {
    const earth=route.earth;
    const map=earth ? (earthWorld ??= makeMappedWorld(earth)) : (mappedWorld ??= makeMappedWorld());
    if(earth){
      if(map.graph!==earth.graph){
        map.scenery.dispose();
        if(!earth.graph.granite && map.graniteLamp){
          map.scene.remove(map.graniteLamp,map.graniteLamp.target);
          map.graniteLamp.dispose();
          map.graniteLamp=null;
        }
        map.graph=earth.graph;
        map.scenery=createEarthScenery(T,map.scene,map.graph,asphalt.map,invalidate);
      }
      map.scenery.update(point,quality,earth,time);
      map.scene.fog.density=earth.graph.granite ? .00056 : .00255;
      map.scene.fog.color.copy(scene.fog.color);
    }
    else map.scenery.update(point,quality,time,route.reverse,route.at(point.distance+1020));
    const first = settings.camera === 'first';
    const view = settings.shot ? 'replay-'+settings.shot.id : stationView ? 'el-cheapo' : (earth ? 'earth-' : route.reverse ? 'seminole-reverse-' : 'seminole-') + settings.camera;
    const ahead = route.at(point.distance+7);
    const curve = Math.atan2(Math.sin(ahead.yaw-point.yaw),Math.cos(ahead.yaw-point.yaw));
    const limit = Math.max(0,(point.width-1.65)*.5);
    const lane = T.MathUtils.clamp(playerLane,-limit,limit);
    map.player.group.visible=!first;
    if (first) map.player.locate(point,lane);
    else map.player.pose(point,phase,T.MathUtils.clamp(curve*.65,-.2,.2),point.distance,lane,{player:true});
    if(!earth){
      map.ghost.group.visible=Boolean(ghost);
      if (ghost) map.ghost.pose(route.at(ghost.d),ghost.phase,0,ghost.d,lane);
    }
    if(typeof createSaturdayScene==='function' && (saturdayScene || window.ridgeSaturday?.director || window.ridgeWeather)){
      saturdayScene??=createSaturdayScene(T);
      saturdayScene.update(map.scene,camera,route,point,window.ridgeSaturday,time,{snow:themeLook?.snow,night:themeLook?.night,
        inside:Boolean(earth?.graph.granite?.cave(camera.position.x,camera.position.z))});
    }
    if(earth && typeof createRoadWildlife==='function' && !settings.shot){
      roadWildlife??=createRoadWildlife(T,(x,z)=>map.scenery.ground(x,z) ?? 0);
      roadWildlife.update(map.scene,earth,route,point,performance.now()/1000);
    }
    // The story ride: another year along the same road (story-world.js).
    const tale=storyNow(settings);
    if(earth && typeof createStoryScene==='function' && (storyScene || tale)){
      storyScene??=createStoryScene(T);
      map.scenery.era?.(tale?.era ?? null);
      storyScene.update(map.scene,camera,route,point,tale,{ground:(x,z)=>map.scenery.ground(x,z),lane,time:tale?.time ?? time,dt:delta});
    }
    map.renderedRiders=drawRideBots(map.riders,map.makeRider,bots,helpers,route,route,point,true,sprinters,map.makeDistant);
    const root=map.player.group.position;
    const sin=Math.sin(point.yaw),cos=Math.cos(point.yaw);
    // Chase sits low and close, just over your shoulders, so the riders around you fill the
    // picture; "High chase" is the older, further-back view.
    const far=settings.camera==='high';
    const back=first ? -.23 : far ? 5.7 : 3.7, height=first ? 1.69 : far ? 2.75 : 2.12;
    desired.set(root.x+sin*back,root.y+height,root.z+cos*back);
    const focus=first ? 12 : far ? 11 : 19;
    look.set(root.x-sin*focus,root.y+(first ? 1.58 : far ? 1.07 : 1.12)+point.grade*focus*.64,root.z-cos*focus);
    const shot=settings.shot;                    // the broadcast replay brings its own cameras (replay.js)
    if(shot)shot.set(root,desired,look);
    else if(!first)clearCameraLine(map.riders,root,point.yaw,back);
    if (stationView) {
      const {x,z} = elCheapoStation;
      const y = map.scenery.ground(x,z);
      desired.set(x+27,y+8.8,z+35);
      look.set(x+3,y+2.45,z+6);
    }
    const snap=Boolean(settings.shot)||!cameraReady||previousCamera!==view||camera.position.distanceTo(desired)>30;
    const blend=snap ? 1 : 1-Math.exp(-Math.max(delta,.012)*10);
    camera.position.lerp(desired,blend);
    aim.lerp(look,blend);
    camera.lookAt(aim);
    cameraReady=true;
    previousCamera=view;
    if(camera.fov!==settings.fov){camera.fov=settings.fov;camera.updateProjectionMatrix();}
    map.sky.position.copy(camera.position);
    map.ambient.intensity=outdoorAmbient*(earth ? 1.08 : 1.20)*(1+flash*1.6);
    map.direct.intensity=outdoorSun*(earth ? 1.04 : .89);
    if(earth){
      if(earth.graph.granite && !map.graniteLamp){
        map.graniteLamp=bikeLight.clone();
        map.graniteLamp.target=new T.Object3D();
        map.scene.add(map.graniteLamp,map.graniteLamp.target);
      }
      if(map.graniteLamp){
        const cave=earth.graph.granite?.cave(point.x,point.z);
        const cameraCave=earth.graph.granite?.cave(camera.position.x,camera.position.z);
        const shelter=cameraCave ? cameraCave.shelter ?? smooth(Math.min(-camera.position.z-cameraCave.start,cameraCave.end+camera.position.z)/7) : 0;
        map.ambient.intensity*=1-.62*shelter;
        map.direct.intensity*=1-.9*shelter;
        map.graniteLamp.intensity=cave ? 360 : 0;
        if(cave){
          map.graniteLamp.position.set(root.x-sin*.55,root.y+1.03,root.z-cos*.55);
          const beam=route.at(point.distance+15);
          map.graniteLamp.target.position.set(beam.x,beam.y+.47,beam.z);
        }
      }
    }
    map.direct.color.copy(sun.color);
    map.direct.position.copy(sunDirection);
    RidgeGraphics.setTime(time);
    applyThemeToMapped(map,route,point,delta);
    // Downtown Orlando on the southern horizon (Seminole and Ridge Rider Earth, not Granite Pass).
    if(typeof createOrlandoSkyline==='function'){
      orlandoSkyline??=createOrlandoSkyline(T);
      const seminole=route===SeminoleRoute || route===ReverseSeminoleRoute;
      // The Seminole map's local grid: x east and z south of about 28.753 N, 81.347 W.
      const latlon=earth ? (earth.graph.granite ? null : (x,z)=>earth.graph.coordinates(x,z))
        : seminole ? (x,z)=>({latitude:28.753-z/111195.08,longitude:-81.347+x/(111195.08*Math.cos(28.753*Math.PI/180))}) : null;
      orlandoSkyline.update(map.scene,camera,root,latlon,Boolean(themeLook?.night),map.scene.fog?.color);
      // Kennedy Space Center and the Cape on the Space Coast horizon, with launches from Pad 39A.
      if(typeof createSpaceCenter==='function'){
        spaceCenter??=createSpaceCenter(T);
        spaceCenter.update(map.scene,camera,root,latlon,Boolean(themeLook?.night),map.scene.fog?.color,
          map.scenery.ground ? (x,z)=>map.scenery.ground(x,z) : null,performance.now()/1000);
      }
    }
    for(const kit of globalThis.ridgeTowerKits ?? [])kit.blink(time);
    if (pro) {
      const shelter = map.graniteLamp ? 1 - map.direct.intensity / Math.max(1e-3, outdoorSun * 1.04) : 0;
      const fill = pro.prepareScene(map.scene, renderer, { level: quality, environment: skyLight.update(map.sky.material),
        cascades: map.cascades, center: root, sunDirection, shelter: T.MathUtils.clamp(shelter, 0, 1) });
      map.ambient.intensity *= fill;
    }
    fx.begin();
    renderer.render(map.scene,camera);
    positionRiderTags(map.riders,Boolean(earth));
    if(first && !stationView) {
      cockpit.group.rotation.z=T.MathUtils.clamp(curve*.66,-.085,.085);
      cockpit.group.rotation.y=T.MathUtils.clamp(curve*.38,-.055,.055);
      cockpit.group.position.y=-.282+Math.sin(phase*2)*.002;
      cockpit.updateComputer(speed,speedUnit);
      renderer.clearDepth();
      renderer.render(cockpitScene,cockpitCamera);
    }
    fx.end(camera,time);
    if (!earth && lookBehind && point.distance>3) drawRearView(route,point,root,{zone:{kind:'look'},distance:Math.max(0,point.distance-16)},map.scene,map.player.group);
    drawLaunchCam(map.scene);
  }

  // Space Coast launches: a live, zoomed-in picture of the rocket from where you are, like
  // watching through binoculars, so you see it even when the pad is off to the side.
  const launchCamera = new T.PerspectiveCamera(4, 16/9, 1, 9000);
  function drawLaunchCam(viewScene){
    const frame=document.getElementById('launch-cam');
    const focus=spaceCenter?.launchFocus();
    if(frame)frame.hidden=!focus;
    if(!focus || !frame)return;
    const box=frame.getBoundingClientRect(), area=renderer.domElement.getBoundingClientRect();
    const width=box.width-4, height=box.height-4;
    if(width<20 || height<20)return;
    const x=box.left-area.left+2, y=area.bottom-box.bottom+2;
    launchCamera.position.copy(focus.position);
    launchCamera.lookAt(focus.target);
    launchCamera.fov=focus.fov;
    launchCamera.aspect=width/height;
    launchCamera.updateProjectionMatrix();
    const shadowUpdates=renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate=false;
    const hidden=(focus.hide ?? []).filter(group=>group.visible);
    for(const group of hidden)group.visible=false;
    try{
      renderer.setViewport(x,y,width,height);
      renderer.setScissor(x,y,width,height);
      renderer.setScissorTest(true);
      renderer.clear(true,true,false);
      renderer.render(viewScene,launchCamera);
    }finally{
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,container.clientWidth,container.clientHeight);
      renderer.shadowMap.autoUpdate=shadowUpdates;
      for(const group of hidden)group.visible=true;
    }
  }

  function draw(point, phase, settings, delta, ghost, speed, speedUnit, bots, playerLane, rideTime, route = Route, courier = null, botRoute = Route, encounter = null, crashProgress = null, helpers = [], stationView = false, sprinters = [], outbreak = null, lookBehind = false) {
    storySky(route.earth ? storyNow(settings) : null);
    if(!route.earth && earthVisible){earthWorld.scenery.suspend();earthVisible=false;}
    if(route.earth || route===SeminoleRoute || route===ReverseSeminoleRoute) {
      if(route.earth && !earthVisible){mappedWorld?.scenery.suspend();earthVisible=true;}
      drawMapped(route,point,phase,settings,delta,ghost,speed,speedUnit,bots,playerLane,rideTime,helpers,stationView,sprinters,lookBehind);
      return;
    }
    mappedWorld?.scenery.suspend();
    const ahead = route.at(point.distance + 8);
    const curve = Math.atan2(Math.sin(ahead.yaw - point.yaw), Math.cos(ahead.yaw - point.yaw));
    const crashed = crashProgress !== null;
    const filmed = crashed ? null : settings.shot;      // broadcast replay cameras (replay.js)
    const view = crashed ? 'crash' : filmed ? 'replay-'+filmed.id : settings.camera;
    const first = view === 'first';
    const impactProgress = crashed ? Math.min(1,crashProgress * 2.9) : null;
    const rise = crashed ? smooth((crashProgress - .47) / .53) : 0;
    const fall = crashed ? smooth((impactProgress - .18) / .82) * (1 - rise) : 0;
    const lean = crashed ? fall * 1.45 : T.MathUtils.clamp(curve * .8, -.16, .16);
    player.group.visible = !first;
    if (first) player.locate(point,playerLane);
    else {
      player.pose(point,phase,lean,point.distance,playerLane - fall * .63,{player:true});
      player.group.position.y += fall * .22;
    }
    ghostRider.group.visible = Boolean(ghost);
    if (ghost) ghostRider.pose(Route.at(ghost.d), ghost.phase, 0, ghost.d);
    if(bots.some(bot=>bot.groupId) && !classicDistant)classicDistant=createEarthDistantCyclists(T,scene);
    drawRideBots(pacerRiders,createCyclist,bots,helpers,route,botRoute,point,false,[],classicDistant);
    const rival = courier?.rival;
    const rivalPoint = rival?.route.at(rival.distance);
    const rivalVisible = Boolean(rivalPoint && point.station >= courierFork.start - 12
      && point.station < courierStops[1].station + 18 && Math.abs(rivalPoint.station - point.station) < 145);
    if (rivalVisible && !rivalRider) rivalRider = createCyclist(false,0xb45fc3,8);
    if (rivalRider) {
      rivalRider.group.visible = rivalVisible;
      if (rivalVisible) rivalRider.pose(rivalPoint,rival.phase,.03,rival.distance,-.95);
    }
    const root = player.group.position;
    const sin = Math.sin(point.yaw), cos = Math.cos(point.yaw);
    const far = settings.camera === 'high';
    const back = crashed ? 1.85 : first ? -.28 : far ? 6.6 : 3.9;
    const height = crashed ? 2.18 : first ? 1.68 : far ? 2.77 : 2.15;
    const side = crashed ? -(caveAtStation(point.station) ? 2.8 : 4.95) : 0;
    if (!first && !crashed) clearCameraLine(pacerRiders,root,point.yaw,back);
    desired.set(root.x + sin * back + cos * side, root.y + height, root.z + cos * back - sin * side);
    if (!filmed) desired.y = Math.max(desired.y, ground(desired.x, -desired.z) + .9);
    const focus = crashed ? -.83 : first ? 18 : far ? 14 : 20;
    look.set(root.x - sin * focus, root.y + (crashed ? .87 : first ? 1.62 : far ? 1.28 : 1.3) + point.grade * focus * .54, root.z - cos * focus);
    if (filmed) {
      filmed.set(root,desired,look);
      desired.y = Math.max(desired.y, ground(desired.x, -desired.z) + .9);
    }
    const snap = Boolean(filmed) || !cameraReady || previousCamera !== view || camera.position.distanceTo(desired) > 14;
    const blend = snap ? 1 : 1 - Math.exp(-Math.max(delta, .012) * 9);
    camera.position.lerp(desired, blend);
    aim.lerp(look, blend);
    camera.lookAt(aim);
    previousCamera = view;
    cameraReady = true;
    const fov = crashed ? 57 : settings.fov;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    sun.target.position.set(root.x,root.y,root.z-12);
    sun.position.copy(sun.target.position).add(sunDirection);
    sky.position.copy(camera.position);
    const cave = onCourierBypass(route,point.station) ? null : caveAtStation(point.station);
    const cameraStation = -camera.position.z;
    const cameraCave = Math.abs(camera.position.x - Route.lateral(cameraStation)) < 7.5 ? caveAtStation(cameraStation) : null;
    const enclosure = cameraCave
      ? smooth(Math.min(cameraStation - cameraCave.start,cameraCave.end - cameraStation) / 7) : 0;
    sun.intensity = outdoorSun * (1 - .955 * enclosure);
    hemi.intensity = outdoorAmbient * (1 - .67 * enclosure);
    const lampOn = Boolean(cave);
    bikeLight.intensity = lampOn ? 440 : 0;
    lightSpill.intensity = lampOn ? 7.8 : 0;
    lampLens.emissiveIntensity = lampOn ? 2.4 : 0;
    if (lampOn) {
      bikeLight.position.set(root.x - sin * .55,root.y + 1.03,root.z - cos * .55);
      const beam = route.at(point.distance + 15);
      bikeLight.target.position.set(beam.x + Math.cos(beam.yaw) * playerLane,beam.y + .47,
        beam.z - Math.sin(beam.yaw) * playerLane);
      lightSpill.position.copy(bikeLight.position);
    }
    forest.update(camera.position,rideTime);
    alpine.animateWildlife(point.station,rideTime,outbreak ? null : encounter,route,crashProgress,playerLane-.63);
    drawOutbreak(point,route,outbreak,encounter,rideTime);
    drawImpact(point,playerLane-.63,impactProgress);
    village.update(courier,rideTime);
    updateThemeProps(point, route);

    const renderNow = performance.now();
    if (renderer.shadowMap.enabled && renderNow-lastShadow >= (quality === 'high' ? 55 : 90)) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = renderNow;
    }
    RidgeGraphics.setTime(rideTime);
    grass.update(camera.position,rideTime,!cameraCave);
    applyThemeToClassic(delta);
    if (typeof createSaturdayScene === 'function' && (saturdayScene || window.ridgeWeather)) {
      saturdayScene ??= createSaturdayScene(T);
      saturdayScene.update(scene,camera,route,point,null,rideTime,{snow:themeLook?.snow,night:themeLook?.night,inside:Boolean(cameraCave)});
    }
    if (pro) {
      const fill = pro.prepareScene(scene, renderer, { level: quality, environment: skyLight.update(sky.material),
        cascades: classicCascades, center: root, sunDirection, shelter: enclosure });
      hemi.intensity *= fill;
    }
    fx.begin();
    renderer.render(scene,camera);
    positionRiderTags(pacerRiders);
    if (first) {
      cockpit.group.rotation.z = T.MathUtils.clamp(curve * .60, -.085, .085);
      cockpit.group.rotation.y = T.MathUtils.clamp(curve * .38, -.055, .055);
      cockpit.group.position.y = -.282 + Math.sin(phase * 2) * .002;
      cockpit.updateComputer(speed,speedUnit);
      renderer.clearDepth();
      renderer.render(cockpitScene,cockpitCamera);
    }
    fx.end(camera,rideTime);
    if (encounter?.active) drawRearView(route,point,root,encounter);
    else if (lookBehind && point.distance>3) drawRearView(route,point,root,{zone:{kind:'look'},distance:Math.max(0,point.distance-16)});
  }
  /* ---------------- Themed rides ----------------
     One atmosphere + prop layer that any route can wear (Seminole, Earth, uploaded GPX).
     Themes only change fog, sky, exposure, falling particles and roadside props, so they
     layer over whatever world is loaded instead of fighting it. */
  const themePalette = {
    // Christmas: a snowy late afternoon, a little dim so the lights glow. The decorations, snow
    // cover and snowfall come from christmas-theme.js on mapped rides.
    christmas: { fog:0xc4d0df, density:.0019, high:0x6f8cb8, low:0xdfe7f1, cloud:.78, exposure:.97,
                 particle:'snow', prop:'christmas', night:false, snow:true, decor:'christmas', sun:.62, ambient:.92 },
    // Halloween and Autumn: scenery, lighting extras and props come from season-theme.js.
    halloween: { fog:0x22112b, density:.0024, high:0x0c0616, low:0x4b2240, cloud:.32, exposure:1.18,
                 particle:'none', prop:null, night:true, stars:true, decor:'halloween' },
    autumn:    { fog:0xdcb88c, density:.0012, high:0x8eaed2, low:0xf0cd9c, cloud:.36, exposure:1.04,
                 particle:'leaf', prop:'bale', night:false, decor:'autumn', sun:1.05, ambient:1 },
    // Night ride: moonlit, star-filled sky; street lamps, reflectors, fireflies and rider lights
    // come from night-theme.js on mapped rides.
    neon:      { fog:0x070b18, density:.0021, high:0x02040c, low:0x111a33, cloud:.18, exposure:1.2,
                 particle:'none', prop:null, night:true, stars:true, decor:'night' },
    // Christmas night: the Christmas dressing (snow cover, twinkling lights, trees, Santa) under the
    // night ride's moon, stars and street lamps, with snow falling through the lamplight.
    xmasnight: { fog:0x0c1526, density:.0019, high:0x03060f, low:0x1b2c4d, cloud:.22, exposure:1.24,
                 particle:'snow', prop:'christmas', night:true, stars:true, snow:true, decor:'christmas', lamps:true },
    autumnnight: { fog:0x0d0f17, density:.0018, high:0x03050d, low:0x23233a, cloud:.2, exposure:1.22,
                 particle:'leaf', prop:'bale', night:true, stars:true, decor:'autumn', lamps:true },
    snownight: { fog:0x101a2c, density:.0021, high:0x040812, low:0x22345a, cloud:.3, exposure:1.24,
                 particle:'snow', prop:'snowpine', night:true, stars:true, snow:true, decor:'snowday', lamps:true },
    snowday:   { fog:0xe2ebf4, density:.0024, high:0xc9dbee, low:0xf5f8fb, cloud:.82, exposure:1.08,
                 particle:'snow', prop:'snowpine', night:false, snow:true, decor:'snowday', sun:.8, ambient:1.05 }
  };
  /* Props are anchored to fixed stations on the route, so they stay where they are and the
     rider moves past them. SPACING is the distance between them, COUNT the pool size. */
  const PROP_SPACING = 21, PROP_COUNT = 14;
  const themeDecor = typeof createRideThemeDecor === 'function' && typeof graniteChristmas !== 'undefined' ? createRideThemeDecor(T) : null;
  const nightDecor = typeof createNightDecor === 'function' ? createNightDecor(T) : null;
  const seasonDecor = typeof createSeasonDecor === 'function' && typeof graniteChristmas !== 'undefined' ? createSeasonDecor(T) : null;
  const themeProps = new T.Group();
  themeProps.name = 'Theme props';
  scene.add(themeProps);
  const themePropGroups = [];
  let themeParticles = null, themeKey = 'none', themeFall = 0;
  let themeWanted = 'none', themeLook = null, themeWeather = null;
  let themeStars = null, headlight = null, taillight = null, lightTarget = null;
  const themeForward = new T.Vector3();
  // Which year to show: live from the story, or the one a replay clip was filmed in.
  let storyScene = null, storyEra = null, storyDark = 0;
  const storyNow = settings => settings.shot ? (settings.era ? {era:settings.era.name, time:performance.now()/1000, film:settings.era.cast ?? {}} : null) : window.ridgeStory?.scene ?? null;
  function storySky(tale) {
    const era = tale?.era && typeof storyLooks !== 'undefined' && storyLooks[tale.era] ? tale.era : null;
    const dark = Math.round((tale?.storm ?? 0) * 10) / 10;
    if (era === storyEra && dark === storyDark) return;
    // A Christmas, night or autumn theme belongs to today: it waits while you're away.
    storyEra = era; storyDark = dark;
    refreshTheme();
    if (era) {
      const look = storyLooks[era];
      setLiveSky(dark ? {...look, gloom:dark*.8, strength:look.strength*(1-.45*dark), ambient:look.ambient*(1-.25*dark), density:look.density*(1+.7*dark)} : look);
    } else {
      setLiveSky(null);
    }
  }
  let orlandoSkyline = null, spaceCenter = null, saturdayScene = null, roadWildlife = null;
  function buildThemeProp(kind) {
    const group = new T.Group();
    const add = (geometry, material, x, y, z) => {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    if (kind === 'christmas') {
      const needle = new T.MeshStandardMaterial({ color:0x1f4a2e, roughness:.9 });
      add(new T.CylinderGeometry(.09,.13,.95,8), new T.MeshStandardMaterial({ color:0x4a3524, roughness:.96 }), 0, .47, 0);
      add(new T.ConeGeometry(1.12,1.85,12), needle, 0, 1.6, 0);
      add(new T.ConeGeometry(.88,1.55,12), needle, 0, 2.4, 0);
      add(new T.ConeGeometry(.6,1.25,12), needle, 0, 3.08, 0);
      // Bulbs ride as one points cloud so a decorated tree still costs a single draw call.
      const bulbPositions = [], bulbColors = [];
      const bulbPalette = [[1,.28,.22],[1,.8,.25],[.35,.7,1],[1,.45,.78],[.5,1,.6]];
      for (let i = 0; i < 24; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = .3 + Math.random() * .74;
        const height = .9 + Math.random() * 2.3;
        bulbPositions.push(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
        const c = bulbPalette[i % bulbPalette.length];
        bulbColors.push(c[0], c[1], c[2]);
      }
      const bulbGeometry = new T.BufferGeometry();
      bulbGeometry.setAttribute('position', new T.BufferAttribute(new Float32Array(bulbPositions), 3));
      bulbGeometry.setAttribute('color', new T.BufferAttribute(new Float32Array(bulbColors), 3));
      group.add(new T.Points(bulbGeometry, new T.PointsMaterial({ size:.2, vertexColors:true, sizeAttenuation:true, transparent:true, opacity:.96, depthWrite:false })));
    } else if (kind === 'snowman') {
      const snow = new T.MeshStandardMaterial({ color:0xf4f8ff, roughness:.92 });
      add(new T.SphereGeometry(.42,12,10), snow, 0, .42, 0);
      add(new T.SphereGeometry(.30,12,10), snow, 0, .96, 0);
      add(new T.SphereGeometry(.22,12,10), snow, 0, 1.34, 0);
      const hat = new T.MeshStandardMaterial({ color:0x2b2b33, roughness:.7 });
      add(new T.CylinderGeometry(.26,.26,.05,12), hat, 0, 1.55, 0);
      add(new T.CylinderGeometry(.16,.16,.24,12), hat, 0, 1.68, 0);
    } else if (kind === 'pumpkin') {
      const orange = new T.MeshStandardMaterial({ color:0xe8791f, roughness:.78, emissive:0x3a1a00, emissiveIntensity:.4 });
      const body = add(new T.SphereGeometry(.46,14,10), orange, 0, .42, 0);
      body.scale.set(1.16,.86,1.16);
      add(new T.CylinderGeometry(.05,.06,.22,8), new T.MeshStandardMaterial({ color:0x4a5a2a }), 0, .8, 0);
    } else if (kind === 'bale') {
      const bale = add(new T.CylinderGeometry(.55,.55,.9,12), new T.MeshStandardMaterial({ color:0xc9a24a, roughness:.95 }), 0, .55, 0);
      bale.rotation.z = Math.PI / 2;
    } else if (kind === 'pillar') {
      add(new T.BoxGeometry(.16,3.2,.16), new T.MeshStandardMaterial({ color:0x101a33, emissive:0x39d7ff, emissiveIntensity:2.2, roughness:.35 }), 0, 1.6, 0);
      add(new T.BoxGeometry(.5,.1,.5), new T.MeshStandardMaterial({ color:0x0a1020, emissive:0x39d7ff, emissiveIntensity:1.1 }), 0, .05, 0);
    } else if (kind === 'snowpine') {
      add(new T.ConeGeometry(.58,1.7,10), new T.MeshStandardMaterial({ color:0x1d3a2a, roughness:.9 }), 0, .85, 0);
      add(new T.ConeGeometry(.36,1.05,10), new T.MeshStandardMaterial({ color:0xeef4fb, roughness:.9 }), 0, 1.55, 0);
    }
    return group;
  }

  function rebuildThemeProps(kind) {
    themeProps.clear();
    themePropGroups.length = 0;
    if (!kind) return;
    for (let i = 0; i < PROP_COUNT; i++) {
      const group = buildThemeProp(kind);
      group.visible = false;
      themeProps.add(group);
      themePropGroups.push(group);
    }
  }

  function updateThemeProps(point, activeRoute = typeof Route === 'undefined' ? null : Route) {
    if (!themePropGroups.length || !activeRoute?.lateral) return;
    if (themeProps.parent !== scene) scene.add(themeProps);
    const travelled = point?.station ?? point?.distance ?? 0;
    const base = Math.floor((travelled - 30) / PROP_SPACING) - 1;
    for (let i = 0; i < themePropGroups.length; i++) {
      const group = themePropGroups[i];
      const slot = base + i;
      const at = slot * PROP_SPACING;
      const side = slot % 2 ? 1 : -1;
      const lateral = side * (7.4 + (slot % 3) * .6);
      group.position.set(activeRoute.lateral(at) + lateral, activeRoute.elevation(at) - .05, -at);
      group.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      group.scale.setScalar(.86 + (slot % 3) * .16);
      group.visible = true;
    }
  }

  function rebuildThemeParticles(kind) {
    if (themeParticles) {
      scene.remove(themeParticles);
      themeParticles.geometry.dispose();
      themeParticles.material.dispose();
      themeParticles = null;
    }
    if (!kind || kind === 'none') return;
    const count = 900, spread = 95, positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i*3] = (Math.random() - .5) * spread;
      positions[i*3+1] = Math.random() * 34;
      positions[i*3+2] = (Math.random() - .5) * spread;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    const color = kind === 'snow' ? 0xffffff : kind === 'leaf' ? 0xd9852f : 0xff7a3c;
    const material = new T.PointsMaterial({ color, size: kind === 'snow' ? .17 : kind === 'leaf' ? .21 : .13,
      transparent: true, opacity: .85, depthWrite: false });
    themeParticles = new T.Points(geometry, material);
    themeParticles.frustumCulled = false;
    themeParticles.name = 'Theme particles';
    scene.add(themeParticles);
  }

  /* Keeps the falling snow/leaves around the rider instead of parked at the world origin. */
  function followThemeParticles(delta) {
    if (themeStars) {
      themeStars.position.copy(camera.position);
      themeStars.material.opacity = .9 * (1 - .92 * (themeLook?.clouds ?? 0));
    }
    if (!themeParticles || themeKey === 'none') return;
    themeFall = (themeFall + delta * 2.4) % 34;
    themeParticles.position.set(camera.position.x, camera.position.y - 13 - themeFall, camera.position.z);
  }

  /* Night rides: a starfield held around the camera, plus the bike's own lamps. */
  function rebuildThemeStars(on) {
    if (themeStars) {
      (themeStars.parent || scene).remove(themeStars);
      themeStars.geometry.dispose();
      themeStars.material.dispose();
      themeStars = null;
    }
    if (!on) return;
    const count = 950, positions = new Float32Array(count * 3), colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const lift = Math.random() * .78 + .06;
      const radius = Math.sqrt(1 - lift * lift) * 900;
      positions[i*3] = Math.cos(angle) * radius;
      positions[i*3+1] = lift * 900;
      positions[i*3+2] = Math.sin(angle) * radius;
      const tint = .68 + Math.random() * .32;
      colors[i*3] = tint;
      colors[i*3+1] = tint;
      colors[i*3+2] = Math.min(1, tint + .1);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    themeStars = new T.Points(geometry, new T.PointsMaterial({ size:1.7, sizeAttenuation:false,
      vertexColors:true, transparent:true, opacity:.9, depthWrite:false, fog:false }));
    themeStars.frustumCulled = false;
    themeStars.name = 'Theme stars';
    scene.add(themeStars);
  }

  function ensureBikeLights(on) {
    if (!on) {
      for (const lamp of [headlight, taillight, lightTarget]) {
        if (lamp) (lamp.parent || scene).remove(lamp);
      }
      if (headlight) headlight.target = null;
      headlight = taillight = lightTarget = null;
      return;
    }
    if (headlight) return;
    // Soft enough that the wheel you're sitting on keeps its colors; the street lamps do the rest.
    headlight = new T.SpotLight(0xfff2d2, 32, 95, .42, .7, .72);
    headlight.name = 'Theme headlight';
    taillight = new T.PointLight(0xff2a18, 6, 18, 1.5);
    taillight.name = 'Theme taillight';
    lightTarget = new T.Object3D();
    headlight.target = lightTarget;
    scene.add(headlight, taillight, lightTarget);
  }

  /* Runs after the frame sets sun/hemi, so the night dimming cannot compound frame to frame. */
  function applyThemeToClassic(delta) {
    followThemeParticles(delta);
    const look = themeLook;
    if (!look) return;
    if (look.night) {
      sun.intensity *= .07;
      hemi.intensity = hemi.intensity * .13 + flash * .9;
      renderer.toneMappingExposure = look.exposure;
      scene.fog.color.setHex(look.fog);
      scene.fog.density = look.density;
      placeBikeLights(scene);
      if (themeStars && themeStars.parent !== scene) scene.add(themeStars);
    }
  }

  // The lamps sit on your bike: just ahead of the camera in first person, or on the rider you're following.
  function placeBikeLights(targetScene, rider = null) {
    if (!headlight) return;
    if (headlight.parent !== targetScene) targetScene.add(headlight, taillight, lightTarget);
    camera.getWorldDirection(themeForward);
    headlight.position.set(camera.position.x + themeForward.x * .4,
      camera.position.y - .42, camera.position.z + themeForward.z * .4);
    lightTarget.position.set(headlight.position.x + themeForward.x * 26,
      headlight.position.y + themeForward.y * 26, headlight.position.z + themeForward.z * 26);
    taillight.position.set(camera.position.x - themeForward.x * 1.7,
      camera.position.y - .55, camera.position.z - themeForward.z * 1.7);
    if (rider) {
      const flat = Math.hypot(themeForward.x, themeForward.z) || 1, fx = themeForward.x / flat, fz = themeForward.z / flat;
      headlight.position.set(rider.x + fx * .8, rider.y + 1.05, rider.z + fz * .8);
      lightTarget.position.set(rider.x + fx * 18, rider.y + .2, rider.z + fz * 18);
      taillight.position.set(rider.x - fx * .8, rider.y + .75, rider.z - fz * .8);
    }
  }

  /* Seminole and Earth ride on a mapped scene with its own fog and real map coordinates,
     so the classic prop placement does not apply. Dress that scene instead. */
  function applyThemeToMapped(map, activeRoute, point, delta) {
    const look = themeLook;
    if (look?.decor !== 'christmas' && look?.decor !== 'snowday') themeDecor?.hide();
    if (look?.decor !== 'night' && !look?.lamps) nightDecor?.hide();
    if (themeDecor) themeDecor.heavy = look?.snow ? look.wet ?? 0 : 0;
    if (nightDecor) nightDecor.clouds = look?.clouds ?? 0;
    if (look?.decor !== 'autumn' && look?.decor !== 'halloween') seasonDecor?.hide();
    if (!look) {
      if (liveSky) {
        map.scene.fog.color.setHex(liveSky.fog);
        if (map.graph) map.scene.fog.density *= liveSky.density;
        else map.scene.fog.density = .0009 * liveSky.density;
        map.liveFog = true;
      } else if (map.liveFog) {
        map.liveFog = false;
        if (!map.graph) { map.scene.fog.color.setHex(0xb9d4df); map.scene.fog.density = .0009; }
      }
      if (themeProps.parent !== scene) scene.add(themeProps);
      if (themeParticles && themeParticles.parent !== scene) scene.add(themeParticles);
      if (themeStars && themeStars.parent !== scene) scene.add(themeStars);
      return;
    }
    if (themeProps.parent !== map.scene) map.scene.add(themeProps);
    if (themeParticles && themeParticles.parent !== map.scene) map.scene.add(themeParticles);
    if (themeStars && themeStars.parent !== map.scene) map.scene.add(themeStars);
    map.scene.fog.color.setHex(look.fog);
    map.scene.fog.density = look.density;
    if (look.night) {
      map.direct.intensity *= .07;
      map.ambient.intensity = map.ambient.intensity * .13 + outdoorAmbient * flash * .7;   // lightning lights the night
      renderer.toneMappingExposure = look.exposure;
      placeBikeLights(map.scene, map.player.group.visible ? map.player.group.position : null);
    }
    if (look.lamps && nightDecor) {   // a theme after dark: street lamps, moon and stars under its own dressing
      nightDecor.winter = Boolean(look.snow);   // no fireflies in the snow
      nightDecor.update(map.scene, activeRoute, point, map.scenery.ground?.bind(map.scenery), camera, performance.now() / 1000, map);
    }
    if (look.decor === 'night' && nightDecor) {
      nightDecor.winter = false;
      nightDecor.update(map.scene, activeRoute, point, map.scenery.ground?.bind(map.scenery), camera, performance.now() / 1000, map);
      for (const group of themePropGroups) group.visible = false;
      followThemeParticles(delta);   // keeps the starfield centred on you
      return;
    }
    if ((look.decor === 'autumn' || look.decor === 'halloween') && seasonDecor) {
      if (!look.night) {
        map.direct.intensity *= look.sun ?? 1;
        map.ambient.intensity *= look.ambient ?? 1;
        renderer.toneMappingExposure = look.exposure;
      }
      seasonDecor.setKind(look.decor);
      seasonDecor.update(map.scene, activeRoute, point, map.scenery.ground?.bind(map.scenery), camera, performance.now() / 1000, map);
      for (const group of themePropGroups) group.visible = false;
      if (themeParticles) themeParticles.visible = false;
      followThemeParticles(delta);
      return;
    }
    if (look.decor && themeDecor) {
      // Full themed dressing: snow cover, snowfall, roadside decorations, Santa overhead.
      if (!look.night) { map.direct.intensity *= look.sun ?? 1; map.ambient.intensity *= look.ambient ?? 1; }
      renderer.toneMappingExposure = look.exposure;
      themeDecor.setKind(look.decor);
      themeDecor.update(map.scene, activeRoute, point, map.scenery.ground?.bind(map.scenery), camera, performance.now() / 1000);
      for (const group of themePropGroups) group.visible = false;
      if (themeParticles) themeParticles.visible = false;
      followThemeParticles(delta);
      return;
    }
    if (themeParticles) themeParticles.visible = true;
    const travelled = point?.distance ?? 0;
    const base = Math.floor((travelled - 30) / PROP_SPACING) - 1;
    for (let i = 0; i < themePropGroups.length; i++) {
      const group = themePropGroups[i];
      const slot = base + i;
      const at = slot * PROP_SPACING;
      const marker = activeRoute.at(at);
      const side = slot % 2 ? 1 : -1;
      const lateral = side * (7.4 + (slot % 3) * .6);
      const x = marker.x + Math.cos(marker.yaw) * lateral;
      const z = marker.z - Math.sin(marker.yaw) * lateral;
      const y = map.scenery.ground ? map.scenery.ground(x, z) : marker.y;
      group.position.set(x, y - .05, z);
      group.rotation.y = -marker.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
      group.scale.setScalar(.86 + (slot % 3) * .16);
      group.visible = true;
    }
    followThemeParticles(delta);
  }

  let themeApplied = null;
  // The rider picks a theme and a light separately; together they name the dressing.
  function resolveTheme() {
    if (storyEra) return 'none';                   // another year brings its own sky and scenery
    if (!nightLight || themeWanted === 'halloween') return themeWanted;   // Halloween is always after dark
    return {none:'neon', christmas:'xmasnight', autumn:'autumnnight', snowday:'snownight'}[themeWanted] ?? themeWanted;
  }
  const blend = (() => { const a = new T.Color(), b = new T.Color(); return (from, to, t) => a.setHex(from).lerp(b.setHex(to), t).getHex(); })();
  // A theme's sky, shifted for golden hour or overcast, and by rain and storm clouds.
  function dressTheme(key) {
    const base = themePalette[key];
    if (!base) return null;
    const look = {...base, wet:0, clouds:0};
    if (!look.night && lightingKey !== 'day') {
      const [high,low,cloud,,,,,fog] = lightingPresets[lightingKey], share = lightingKey === 'gold' ? .6 : .4;
      look.high = blend(look.high, high, share); look.low = blend(look.low, low, share); look.fog = blend(look.fog, fog, share);
      look.cloud = lightingKey === 'gold' ? Math.min(look.cloud, .4) : Math.max(look.cloud, cloud);
      if (lightingKey === 'gold') look.sun = (look.sun ?? 1) * 1.25;
    }
    const {rain = 0, gloom = 0, cloud = 0} = themeWeather ?? {};
    const grey = Math.min(1, Math.max(0, (cloud - .35) / .65)), dark = Math.min(1, gloom + rain * .3);
    if (grey > 0 || dark > 0) {
      look.wet = rain; look.clouds = Math.max(grey, dark);
      look.cloud = Math.max(look.cloud, look.night ? .75 * grey : cloud);
      look.density *= 1 + rain * (look.snow ? 1.3 : .9);
      if (look.night) { look.low = blend(look.low, 0x10151f, .5 * grey); look.fog = blend(look.fog, 0x10151d, .4 * grey); }
      else {
        look.high = blend(look.high, 0x5b6873, .55 * look.clouds); look.low = blend(look.low, look.snow ? 0xb4bec8 : 0x8b959b, .5 * look.clouds);
        look.fog = blend(look.fog, look.snow ? 0xb6c0cb : 0x838d93, .5 * look.clouds);
        look.sun = (look.sun ?? 1) * (1 - .6 * look.clouds); look.ambient = (look.ambient ?? 1) * (1 - .22 * dark);
      }
    }
    return look;
  }
  // Rain and clouds for the themed skies; ride.js paints the plain ones and hands them to setLiveSky.
  function setWeather(weather) { themeWeather = weather; if (themeLook) refreshTheme(); }
  function setTheme(key) { themeWanted = themePalette[key] ? key : 'none'; return refreshTheme(); }
  function refreshTheme() {
    const next = resolveTheme();
    const look = themeLook = dressTheme(next);
    if (look && liveSky) { setLiveSky(null); return themeKey; }   // a theme has its own sky; this comes back here
    const changed = next !== themeApplied;
    themeApplied = next;
    themeKey = next;
    if (changed) {
      themeHats = look?.decor === 'christmas';
      for (const rider of kittedRiders) rider.setHat?.(themeHats || jerseySuit === 'santa');
      rebuildThemeProps(look ? look.prop : null);
      rebuildThemeParticles(look ? look.particle : null);
      rebuildThemeStars(Boolean(look && look.stars));
      ensureBikeLights(Boolean(look && look.night));
    }
    globalThis.ridgeSetSnow?.(look && look.snow ? 1 : 0);
    globalThis.ridgeSetCityNight?.(look && look.night ? 1 : 0);
    if (!look) {
      if (sky.material?.uniforms?.night) sky.material.uniforms.night.value = 0;
      renderer.toneMappingExposure = 1;
      if (changed) applyLight(liveSky ? 'live' : lightingKey);   // put the plain sky back
      if (!liveSky) { scene.fog.density = .00082; scene.fog.color.setHex(0xa9c3d0); }
      return themeKey;
    }
    scene.fog.color.setHex(look.fog);
    scene.fog.density = look.density;
    renderer.toneMappingExposure = look.exposure;
    const uniforms = sky.material?.uniforms;
    if (uniforms?.high) uniforms.high.value.setHex(look.high);
    if (uniforms?.low) uniforms.low.value.setHex(look.low);
    if (uniforms?.cloud) uniforms.cloud.value = look.cloud;
    if (uniforms?.night) uniforms.night.value = look.night ? 1 : 0;
    return themeKey;
  }

  themesReady = true;
  // Daylight, Golden hour or Overcast in the terms the weather paints over.
  function lightBase(key) {
    const [high,low,cloud,light,strength,ambient,direction,fog] = lightingPresets[key] ?? lightingPresets.day;
    return {high, low, light, strength, ambient, fog, direction, cloud, height:key === 'gold' ? 8 : 40};
  }
  if (debugFrames) Object.assign(window.__ridgeWorld, { look: () => ({theme:themeKey, light:lightingKey, live:Boolean(liveSky), night:nightLight, weather:themeWeather}), story: () => storyScene, forest, grass, mapped: () => (earthVisible ? earthWorld : mappedWorld), theme: { set: setTheme, update: updateThemeProps } });
  const api = {
    draw, setLighting, setLiveSky, flashSky, setQuality,
    setTheme, setWeather, lightBase, setJerseyColor, setJerseySuit,
    sceneryReady(route,point) {
      if(route.earth)return earthWorld?.graph===route.earth.graph && earthWorld.scenery.ready(point);
      if(route===SeminoleRoute || route===ReverseSeminoleRoute)return mappedWorld?.scenery.ready(point) ?? false;
      return true;
    },
    snap() { cameraReady = false; lastShadow = -Infinity; },
    performanceRenderer() {
      const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
      return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    },
    performanceResources() {
      const {geometries,textures}=renderer.info.memory;
      return {geometries,textures,...(earthVisible ? {earthRiders:earthWorld.renderedRiders,earthTiles:earthWorld.scenery.diagnostics()} : {})};
    }
  };
  // Published so the theme picker can dress the world without reaching into the ride closure.
  window.ridgeWorld = api;
  return api;
}





