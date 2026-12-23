'use strict';

function createAlpineScenery(T, scene, noise, ground, meshGeometry, rockMaps) {
  const rock = new T.MeshStandardMaterial({
    color: 0xffffff, map: rockMaps.map, bumpMap: rockMaps.bump, bumpScale: .27,
    vertexColors: true, roughness: .94, side: T.DoubleSide
  });
  const coldStone = new T.Color(0x373c43);
  const limestone = new T.Color(0x9e9384);
  const moss = new T.Color(0x555943);
  const mineral = new T.Color(0xc9b8a3);
  const tint = new T.Color();
  function section(station, offset, height) {
    const tangent = Route.lateral(station + .5) - Route.lateral(station - .5);
    const lateral = offset / Math.hypot(1,tangent);
    return new T.Vector3(Route.lateral(station) + lateral, Route.elevation(station) + height, -station + lateral * tangent);
  }

  function addCave(cave) {
    const vertices = [], faces = [], colors = [], uv = [];
    const along = Math.ceil((cave.end - cave.start) / 1.35), around = 37;
    const row = around + 1, layer = (along + 1) * row;
    for (const outer of [false,true]) {
      for (let j = 0; j <= along; j++) {
        const progress = j / along;
        const s = cave.start + (cave.end - cave.start) * progress;
        const depth = Math.min(s - cave.start,cave.end - s);
        const bulge = Math.sin(progress * Math.PI) ** .7;
        for (let i = 0; i <= around; i++) {
          const angle = i / around * Math.PI;
          const arc = Math.sin(angle);
          const n = noise(s / 3.3,i / 3.6), chip = noise(s / 1.6,i / 1.5);
          const side = -Math.cos(angle);
          const recess = cave.alcove ? 2.8 * Math.exp(-(((s - cave.alcove) / 6.7) ** 2)) * Math.max(0,side) ** .7 : 0;
          const width = outer ? cave.width + 3.1 + bulge * 12 + n * 2.1
            : cave.width + recess + (n - .47) * .7;
          const ceiling = outer ? cave.height + 3.2 + bulge * 15 + n * 3.1
            : cave.height + (n - .5) * 1.1 + (chip - .5) * .42;
          const height = arc ** (outer ? .76 : .61) * ceiling - (outer ? 1.45 : .45);
          const lip = outer ? (s < (cave.start + cave.end) / 2 ? -1 : 1)
            * Math.max(0,1 - depth / 9) * (2.1 + n * 2.9 + Math.sin(i * .81) * .8) : 0;
          const p = section(s + lip,side * width,height);
          vertices.push(p.x,p.y,p.z);
          const strata = .5 + .5 * Math.cos(p.y * 2.6 + s * .091 + side * 2.2 + (n - .5) * 2.4);
          tint.copy(coldStone).lerp(limestone,.20 + .38 * n + .36 * strata);
          tint.lerp(mineral,Math.max(0,strata - .83) * 1.22);
          if (outer) tint.lerp(moss,Math.max(0,.54 - arc) * noise(s / 8,i / 4));
          else tint.multiplyScalar(.88 + .12 * Math.exp(-depth / 5.0));
          colors.push(tint.r,tint.g,tint.b);
          uv.push((s + lip + (outer ? 2.8 : 0) + n * .85) / 13, (height + side * 2.7) / 8);
          if (j < along && i < around) {
            const a = (outer ? layer : 0) + j * row + i;
            faces.push(a,a + 1,a + row,a + 1,a + row + 1,a + row);
          }
        }
      }
    }
    for (const j of [0,along]) {
      for (let i = 0; i < around; i++) {
        const a = j * row + i;
        faces.push(a,a + layer,a + 1,a + 1,a + layer,a + layer + 1);
      }
    }
    const shell = new T.Mesh(meshGeometry(vertices,faces,colors,uv),rock);
    shell.castShadow = true;
    shell.receiveShadow = true;
    scene.add(shell);
  }
  routeCaves.forEach(addCave);

  const birds = [];
  const birdMaterial = new T.MeshStandardMaterial({color:0x343124,roughness:.95,side:T.DoubleSide});
  const birdFeathers = new T.MeshStandardMaterial({color:0x211f1b,roughness:.95,side:T.DoubleSide});
  const animalMaterials = {
    chestnut: new T.MeshStandardMaterial({color:0x8d5530,roughness:.94}),
    deerDark: new T.MeshStandardMaterial({color:0x503529,roughness:.93}),
    cream: new T.MeshStandardMaterial({color:0xd8bd92,roughness:1}),
    antler: new T.MeshStandardMaterial({color:0x706151,roughness:1}),
    fur: new T.MeshStandardMaterial({color:0x5b3d30,roughness:.98}),
    shoulder: new T.MeshStandardMaterial({color:0x6e5040,roughness:.98}),
    snout: new T.MeshStandardMaterial({color:0x9c7453,roughness:.96}),
    black: new T.MeshStandardMaterial({color:0x1c1512,roughness:.79})
  };
  const sphere = new T.SphereGeometry(1,15,10);
  const yAxis = new T.Vector3(0,1,0);
  function body(group, material, position, size) {
    const mesh = new T.Mesh(sphere,material);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function bone(group, material, from, to, bottom, top) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to);
    const span = b.clone().sub(a);
    const mesh = new T.Mesh(new T.CylinderGeometry(top,bottom,span.length(),7),material);
    mesh.position.copy(a).lerp(b,.5);
    mesh.quaternion.setFromUnitVectors(yAxis,span.normalize());
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const [anchor,side,count] of [[94,-1,5],[544,-1,5],[1070,1,5],[1470,-1,6],[2020,1,5],[2560,-1,5]]) {
    for (let index = 0; index < count; index++) {
      const model = new T.Group();
      body(model,birdMaterial,[0,0,0],[.115,.095,.30]);
      body(model,birdMaterial,[0,.011,-.26],[.078,.067,.144]);
      const tail = new T.Mesh(meshGeometry([-.1,-.02,.16,.1,-.02,.16,.21,-.016,.49,-.19,-.018,.48],
        [0,1,2,0,2,3]),birdFeathers);
      model.add(tail);
      const wings = [-1,1].map(dir => {
        const group = new T.Group();
        group.position.x = .07 * dir;
        const vertices = [0,0,-.18,.38*dir,.05,-.26,.65*dir,.04,-.235,.97*dir,-.005,-.12,
          .83*dir,-.025,.058,.53*dir,-.033,.17,.20*dir,0,.22,0,0,.16];
        group.add(new T.Mesh(meshGeometry(vertices,[0,1,7,1,6,7,1,2,6,2,5,6,2,3,4,2,4,5]),birdFeathers));
        model.add(group);
        return { group,dir };
      });
      model.scale.setScalar(1.04 - index * .048);
      scene.add(model);
      birds.push({model,wings,anchor,side,index});
    }
  }

  function addDripstone(cave) {
    const calcite = new T.MeshStandardMaterial({
      color:0x918477,map:rockMaps.map,bumpMap:rockMaps.bump,bumpScale:.11,roughness:.95
    });
    for (let i = 0,s = cave.start + 13; s < cave.end - 6; i++,s += 3.6) {
      if (noise(s / 3,81) < .29) continue;
      const side = i % 2 ? -1 : 1;
      const n = noise(s / 7,63);
      const offset = side * (1.7 + n * 2.4);
      const above = (1 - (offset / cave.width) ** 2) ** .305 * cave.height - .33;
      const length = .38 + noise(s / 4,12) * .92;
      const p = section(s,offset,above - length * .28);
      const tip = new T.Mesh(new T.CylinderGeometry(.09 + n * .19,.013,length,7,2),calcite);
      tip.position.copy(p);
      tip.rotation.z = side * .16;
      tip.receiveShadow = true;
      scene.add(tip);
    }
  }
  routeCaves.forEach(addDripstone);

  function addDeer(station,lateral,yaw,buck) {
    const model = new T.Group(), head = new T.Group(), tail = new T.Group();
    const { chestnut, deerDark, cream, antler, black } = animalMaterials;
    body(model,chestnut,[0,.86,.0],[.245,.228,.53]);
    body(model,cream,[0,.77,.07],[.166,.18,.40]);
    body(model,chestnut,[0,.84,-.365],[.20,.237,.245]);
    body(model,cream,[0,.87,.41],[.168,.164,.13]);
    body(model,chestnut,[0,1.02,-.36],[.13,.28,.17]).rotation.x = -.44;
    tail.position.set(0,.94,.46);
    body(tail,cream,[0,0,.078],[.059,.056,.15]);
    head.position.set(0,1.24,-.51);
    body(head,chestnut,[0,0,-.075],[.101,.13,.20]).rotation.x = -.22;
    body(head,deerDark,[0,-.06,-.213],[.075,.07,.105]);
    body(head,black,[0,-.046,-.297],[.058,.054,.03]);
    for (const side of [-1,1]) {
      body(head,chestnut,[side * .104,.10,.039],[.046,.126,.053]).rotation.z = side * -.74;
      body(head,black,[side * .085,.038,-.15],[.018,.019,.020]);
      if (buck) {
        const points = [[side*.065,.08,-.05],[side*.123,.23,-.035],[side*.186,.38,.065],[side*.254,.54,.087]];
        points.slice(1).forEach((p,i) => bone(head,antler,points[i],p,.031 - i*.007,.023 - i*.007));
        bone(head,antler,points[1],[side*.160,.37,-.11],.016,.005);
        bone(head,antler,points[2],[side*.117,.50,.04],.014,.004);
      }
      for (const z of [-.32,.35]) {
        bone(model,chestnut,[side*.145,.76,z],[side*.14,.41,z+.025],.075,.044);
        bone(model,deerDark,[side*.14,.41,z+.025],[side*.16,.095,z-.016],.043,.027);
        body(model,black,[side*.16,.057,z-.05],[.049,.059,.068]);
      }
    }
    model.add(head,tail);
    const p = section(station,lateral,0);
    p.y = ground(p.x,-p.z) + .022;
    model.position.copy(p);
    model.rotation.y = yaw;
    scene.add(model);
    return {model,head,tail,station};
  }
  const deer = [
    addDeer(57,9.4,1.05,true), addDeer(61,11.0,1.13,false),
    addDeer(589,-9.7,-1.1,true), addDeer(596,-13.0,-.8,false),
    addDeer(1014,9.0,1.6,false), addDeer(1020,11.7,1.22,true),
    addDeer(1440,-9.4,-.9,false), addDeer(1446,-11.5,-1.0,true),
    addDeer(2438,9.9,1.13,true), addDeer(2443,12.4,1.35,false)
  ];

  const woolCanvas = document.createElement('canvas');
  woolCanvas.width = woolCanvas.height = 160;
  const woolContext = woolCanvas.getContext('2d');
  const woolPixels = woolContext.createImageData(160,160);
  for (let y = 0; y < 160; y++) {
    for (let x = 0; x < 160; x++) {
      const clumps = noise((x + 2.0 * Math.sin(y / 9)) / 1.8,y / 12);
      const flecks = noise(x / .96,y / 2.1);
      const shade = 162 + clumps * 60 + flecks * 29;
      woolPixels.data.set([shade,shade,shade,255],(y * 160 + x) * 4);
    }
  }
  woolContext.putImageData(woolPixels,0,0);
  const coat = new T.CanvasTexture(woolCanvas);
  coat.colorSpace = T.SRGBColorSpace;
  animalMaterials.fur.map = coat;
  animalMaterials.shoulder.map = coat;

  function buildBear() {
    const bear = new T.Group(), bearHead = new T.Group();
    const {fur,shoulder,snout,black} = animalMaterials;
    body(bear,fur,[0,.72,.17],[.56,.50,.87]);
    body(bear,shoulder,[0,.83,-.38],[.53,.56,.65]);
    body(bear,fur,[0,.61,.55],[.58,.43,.56]);
    const legs=[];
    for(const side of [-1,1]) {
      for (const z of [-.45,.59]) {
        const leg=new T.Group();
        leg.position.set(side*.34,.72,z);
        body(leg,fur,[0,-.28,0],[.22,.40,.24]);
        body(leg,black,[side*.02,-.625,-.108],[.21,.115,.27]);
        bear.add(leg);
        legs.push({leg,offset:(side * z > 0 ? Math.PI : 0)});
      }
    }
    bearHead.position.set(0,.96,-.84);
    body(bearHead,shoulder,[0,0,0],[.331,.335,.365]);
    body(bearHead,snout,[0,-.109,-.305],[.219,.17,.245]);
    body(bearHead,black,[0,-.071,-.537],[.132,.077,.067]);
    for(const side of [-1,1]) {
      body(bearHead,fur,[side*.243,.233,-.012],[.109,.125,.085]);
      body(bearHead,black,[side*.163,.084,-.283],[.034,.027,.023]);
    }
    bear.add(bearHead);
    return {bear,bearHead,legs};
  }
  const {bear,bearHead}=buildBear();
  function buildTeddy() {
    const bear = new T.Group(), head = new T.Group();
    const plush = new T.MeshStandardMaterial({color:0xc78a52,bumpMap:coat,bumpScale:.013,roughness:1});
    const fleece = new T.MeshStandardMaterial({color:0xf5ca8b,bumpMap:coat,bumpScale:.009,roughness:1});
    const innerEar = new T.MeshStandardMaterial({color:0xd9896d,roughness:.97});
    const thread = new T.MeshStandardMaterial({color:0x70432e,roughness:.98});
    const dark = new T.MeshStandardMaterial({color:0x311c21,roughness:.52});
    const eyeWhite = new T.MeshStandardMaterial({color:0xffeccf,roughness:.55});
    const iris = new T.MeshStandardMaterial({color:0x623922,roughness:.48});
    const glint = new T.MeshBasicMaterial({color:0xfff6d5});
    const ribbon = new T.MeshStandardMaterial({color:0x247b75,roughness:.56});
    function stitch(parent,material,points,thickness) {
      const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
      parent.add(new T.Mesh(new T.TubeGeometry(curve,14,thickness,5,false),material));
    }
    body(bear,plush,[0,1.47,.04],[.73,.79,.51]);
    body(bear,fleece,[0,1.42,-.36],[.51,.58,.17]).rotation.x = .09;
    body(bear,plush,[0,.98,.47],[.24,.22,.20]);

    // Big head and short limbs give the chaser the proportions of a stuffed toy.
    head.position.set(0,2.35,-.055);
    body(head,plush,[0,0,0],[.70,.60,.56]);
    const eyes=[], brows=[];
    for (const side of [-1,1]) {
      body(head,plush,[side*.535,.453,.014],[.265,.253,.173]).rotation.z = -side*.31;
      body(head,innerEar,[side*.569,.463,-.102],[.160,.158,.064]).rotation.z = -side*.31;
      body(head,plush,[side*.352,-.117,-.322],[.282,.228,.201]);
      const eye = new T.Group();
      eye.position.set(side*.215,.096,-.48);
      eye.rotation.y = -side*.22;
      body(eye,eyeWhite,[0,0,0],[.151,.179,.093]);
      body(eye,iris,[-side*.015,-.012,-.075],[.088,.111,.035]);
      body(eye,dark,[-side*.015,-.014,-.104],[.052,.078,.016]);
      body(eye,glint,[-.029,.032,-.119],[.027,.027,.009]);
      body(eye,glint,[.022,-.041,-.116],[.011,.011,.007]);
      head.add(eye);
      eyes.push(eye);
      const brow = new T.Group();
      brow.position.set(side*.212,.303,-.49);
      stitch(brow,thread,[[side*-.125,-.023,-.011],[side*-.035,.015,-.019],
        [side*.053,.009,.013],[side*.126,-.024,.045]],.024);
      head.add(brow);
      brows.push({brow,side});
      const bow = body(bear,ribbon,[side*.177,2.00,-.50],[.186,.097,.056]);
      bow.rotation.z = side*.36;
    }
    body(head,fleece,[0,-.173,-.452],[.427,.229,.222]);
    body(head,dark,[0,-.083,-.643],[.141,.085,.086]);
    body(head,iris,[0,-.142,-.662],[.077,.048,.061]);
    stitch(head,dark,[[0,-.148,-.701],[0,-.208,-.674],[0,-.272,-.650]],.014);
    stitch(head,dark,[[-.309,-.208,-.605],[-.215,-.278,-.610],[-.105,-.318,-.611],
      [0,-.326,-.614],[.105,-.318,-.611],[.215,-.278,-.610],[.309,-.208,-.605]],.023);
    const snarl = new T.Group();
    body(snarl,dark,[0,-.309,-.617],[.228,.113,.062]);
    for (const side of [-1,1]) body(snarl,eyeWhite,[side*.100,-.258,-.669],[.035,.037,.020]);
    head.add(snarl);
    snarl.visible = false;
    for (const side of [-1,1]) body(head,innerEar,[side*.345,-.152,-.574],[.072,.031,.024]);
    body(bear,ribbon,[0,1.988,-.547],[.095,.085,.065]);
    bear.add(head);
    const limbs = [-1,1].map(side => {
      const arm = new T.Group(), leg = new T.Group();
      arm.position.set(side*.58,1.89,.025);
      arm.rotation.z = side*.25;
      body(arm,plush,[side*.065,-.31,0],[.229,.439,.247]);
      body(arm,fleece,[side*.101,-.612,-.092],[.169,.154,.152]);
      leg.position.set(side*.327,.94,.035);
      body(leg,plush,[0,-.32,0],[.254,.444,.263]);
      body(leg,plush,[0,-.717,-.123],[.284,.22,.392]);
      body(leg,fleece,[0,-.747,-.422],[.184,.13,.087]);
      bear.add(arm,leg);
      return {arm,leg,side};
    });
    bear.name = 'Teddy chaser';
    bear.visible = false;
    scene.add(bear);
    const cart = new T.Group(), wheels = [];
    const cherry = new T.MeshStandardMaterial({color:0xd94828,roughness:.55});
    const rubber = new T.MeshStandardMaterial({color:0x25252b,roughness:.94});
    const chrome = new T.MeshStandardMaterial({color:0xc8b795,metalness:.55,roughness:.44});
    block(cart,cherry,[1.10,.37,1.64],[0,.41,.01]);
    block(cart,cherry,[.82,.32,.75],[0,.59,-.42]);
    block(cart,cherry,[1.05,.48,.16],[0,.71,.76]);
    block(cart,chrome,[1.24,.085,.13],[0,.35,-.87]);
    block(cart,chrome,[.08,.34,.08],[0,.80,-.68]);
    block(cart,rubber,[.46,.09,.09],[0,.98,-.68]);
    const sign=board('TEDDY','#b73527',.62,.19);
    sign.position.set(0,.60,-.835);
    cart.add(sign);
    const tire = new T.CylinderGeometry(.247,.247,.16,14);
    tire.rotateZ(Math.PI/2);
    for (const side of [-1,1]) {
      for (const z of [-.58,.57]) {
        const wheel = new T.Group();
        wheel.position.set(side*.63,.265,z);
        wheel.add(new T.Mesh(tire,rubber));
        body(wheel,chrome,[side*.086,0,0],[.035,.135,.135]);
        body(wheel,cherry,[side*.117,.053,0],[.019,.039,.039]);
        cart.add(wheel);
        wheels.push(wheel);
      }
    }
    cart.visible=false;
    scene.add(cart);
    return {bear,head,eyes,brows,snarl,limbs,cart,wheels};
  }
  const running=buildTeddy();
  const cave = routeCaves.find(entry => entry.alcove);
  const bearPosition = section(cave.alcove,5.55,-.08);
  bear.position.copy(bearPosition);
  bear.rotation.y = 1.18;
  scene.add(bear);

  const wood = new T.MeshStandardMaterial({color:0x64452f,roughness:.94});
  const iron = new T.MeshStandardMaterial({color:0x28342e,roughness:.83});
  function board(text,background,width,height) {
    const canvas=document.createElement('canvas');
    canvas.width=480;canvas.height=112;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=background;
    ctx.fillRect(0,0,480,112);
    ctx.strokeStyle='#ffe6ad';ctx.lineWidth=5;ctx.strokeRect(6,6,468,100);
    ctx.fillStyle='#ffeec9';ctx.font='bold 38px Segoe UI,sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,240,57,440);
    const stamp=new T.CanvasTexture(canvas);
    stamp.colorSpace=T.SRGBColorSpace;
    return new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:stamp,side:T.DoubleSide}));
  }
  function frameAt(station,side=0) {
    const group=new T.Group();
    group.position.copy(section(station,side,0));
    group.rotation.y=Route.at(Route.distanceAtStation(station)).yaw;
    scene.add(group);
    return group;
  }
  function block(parent,material,size,position) {
    const mesh=new T.Mesh(new T.BoxGeometry(...size),material);
    mesh.position.set(...position);
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    parent.add(mesh);
  }
  const gate=frameAt(chaseZone.gate);
  for(const side of [-1,1]) {
    block(gate,wood,[.29,6.1,.32],[side*4.8,1.8,0]);
    block(gate,iron,[.42,.37,.43],[side*4.8,4.4,0]);
  }
  block(gate,wood,[10.1,.38,.35],[0,4.35,0]);
  const rangerSign=board('RANGER GATE','#314f42',4.75,.78);
  gate.add(rangerSign);
  rangerSign.position.set(0,4.35,.19);
  const warning=frameAt(chaseZone.start-26,4.9);
  block(warning,wood,[.15,3.1,.18],[0,1.17,0]);
  const warningSign=board('BEAR COUNTRY','#705132',2.2,.62);
  warning.add(warningSign);
  warningSign.position.set(0,2.45,.11);
  warning.rotation.y-=.25;
  const finish=frameAt(Route.extent-4,4.9);
  block(finish,wood,[.17,3.1,.18],[0,1.14,0]);
  const finishSign=board('GRANITE RIDGE','#314f42',2.8,.66);
  finish.add(finishSign);
  finishSign.position.set(0,2.45,.12);
  finish.rotation.y-=.25;

  function animateWildlife(station,time,encounter,route,crashProgress,targetLane) {
    const caught = crashProgress !== null;
    running.bear.visible=Boolean(encounter?.active || caught);
    const soapbox = encounter?.zone.kind === 'soapbox';
    running.cart.visible = running.bear.visible && soapbox;
    if(running.bear.visible) {
      const rush = caught ? 1 : encounter.surge;
      const lunge = caught ? Math.sin(Math.min(1,crashProgress / .75)*Math.PI) : 0;
      const approach = caught ? 1 - (1 - Math.min(1,crashProgress / .64)) ** 2 : 0;
      const retreat = caught ? T.MathUtils.smoothstep(crashProgress,.54,1) : 0;
      const location=route.at(encounter.distance + approach * 1.95 - retreat * 3.1);
      const gait=encounter.elapsed * 6.5 + (encounter.distance - encounter.zone.start) * .60;
      const sway=caught ? 0 : Math.sin(gait);
      const offset=T.MathUtils.lerp(1.05 + .17*sway,targetLane,approach);
      const stride=caught || soapbox ? 0 : Math.abs(Math.cos(gait));
      running.bear.position.set(location.x+Math.cos(location.yaw)*offset,
        location.y+.05+.17*stride + .30*lunge,location.z-Math.sin(location.yaw)*offset);
      running.bear.rotation.set(Math.atan(location.grade)-.11-.22*rush-.34*lunge,location.yaw,sway*.075,'YXZ');
      running.bear.scale.setScalar(soapbox ? .77 : 1);
      if (soapbox) {
        running.cart.position.copy(running.bear.position);
        running.cart.position.y = location.y + .08;
        running.cart.rotation.set(Math.atan(location.grade),location.yaw,0,'YXZ');
        for (const wheel of running.wheels) wheel.rotation.x = -encounter.distance / .247;
        running.bear.position.y -= .28;
        running.bear.position.z += .19 * Math.cos(location.yaw);
        running.bear.position.x += .19 * Math.sin(location.yaw);
        running.bear.rotation.x = Math.atan(location.grade) - .09;
      }
      running.head.rotation.set(.13 + .07*stride + .16*lunge,-sway*.08,-sway*.07);
      for (const eye of running.eyes) eye.scale.y=.86 - .24*rush;
      for (const {brow,side} of running.brows) {
        brow.rotation.z=side*(.32+.28*rush);
        brow.position.y=.290-.035*rush;
      }
      running.snarl.visible = rush > .55;
      for (const {arm,leg,side} of running.limbs) {
        arm.rotation.x=soapbox ? 1.11+lunge*.3 : .54-sway*side*(.63+.22*rush)+approach*.53+lunge*.82;
        arm.rotation.z=side*(.31+.09*stride-.08*lunge);
        leg.rotation.x=soapbox ? 1.36 : sway*side*(.66+.17*rush)+side*lunge*.29;
      }
    }
    for (const {anchor,side,index,model,wings} of birds) {
      model.visible = Math.abs(station - anchor) < 217 && !caveAtStation(station);
      if (!model.visible) continue;
      const turn = time * .24 + index * .19 + anchor * .018;
      const s = anchor + Math.cos(turn) * 39 + index * 1.4;
      const x = Route.lateral(anchor) + side * 38 + Math.sin(turn) * 59 + index * 1.75;
      const y = Route.elevation(anchor) + 26 + index * 2.2 + Math.sin(turn * 1.6 + index) * 3.4;
      model.position.set(x,y,-s);
      model.rotation.set(.04 * Math.sin(turn * 2),Math.atan2(-Math.cos(turn) * 59,-Math.sin(turn) * 39),-.18,'YXZ');
      const flap = .12 + .47 * Math.sin(time * 7.1 + index * .69) * (.53 + .41 * Math.sin(turn * 1.7));
      for (const wing of wings) wing.group.rotation.z = wing.dir * flap;
    }
    for (const animal of deer) {
      animal.model.visible = Math.abs(station - animal.station) < 145;
      if (!animal.model.visible) continue;
      animal.head.rotation.y = .42 * Math.sin(time * .48 + animal.station);
      animal.head.rotation.x = .14 * Math.sin(time * .78 + animal.station);
      animal.tail.rotation.y = .53 * Math.sin(time * 1.3 + animal.station);
    }
    bear.visible = Math.abs(station - cave.alcove) < 65;
    bearHead.rotation.y = -.18 + Math.sin(time * .64) * .13;
    bearHead.rotation.x = -.08 + Math.sin(time * .81) * .082;
  }
  return { animateWildlife };
}

