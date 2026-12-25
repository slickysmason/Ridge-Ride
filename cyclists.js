'use strict';

// lift: how far above the route height the road surface is drawn on this map, so tyres sit
// exactly on the asphalt (classic scene .074, Seminole .142, Earth and Granite Pass .027).
function createCyclistFactory(T,scene,buildDrops,mountLight,lift=.074) {
  const Y=new T.Vector3(0,1,0), X=new T.Vector3(1,0,0);
  const p=(x,y,z)=>new T.Vector3(x,y,z);
  const sphere=new T.SphereGeometry(1,12,8);
  const rod=new T.CylinderGeometry(1,1,1,8,1);
  const circle=T.MathUtils.degToRad(360);
  const wheelRadius=.349;
  const framePoints={crank:[0,.284,-.025],top:[0,.825,.142],headTop:[0,.895,-.447],
    headBottom:[0,.737,-.492],front:[0,.349,-.594],rear:[0,.349,.448]};
  const hips=p(0,1.005,.160), shoulder=p(0,1.385,-.264), grip=p(0,.993,-.635);
  function loft(rings,sides=20,backShape=null) {
    const positions=[],uv=[],faces=[];
    for(let j=0;j<rings.length;j++) {
      const [y,x,z,width,depth]=rings[j];
      for(let i=0;i<=sides;i++) {
        const u=i/sides,a=(u-.5)*circle;
        positions.push(x+Math.sin(a)*width,y,z+Math.cos(a)*depth+(backShape ? backShape(y,a) : 0));
        uv.push(u,j/(rings.length-1));
        if(i<sides&&j<rings.length-1) {
          const n=j*(sides+1)+i;
          faces.push(n,n+1,n+sides+1,n+1,n+sides+2,n+sides+1);
        }
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    return geometry;
  }
  const jerseyBody=loft([
    [1.007,0,.135,.117,.104],[1.045,0,.113,.145,.116],[1.10,0,.063,.152,.124],
    [1.166,0,-.004,.144,.132],[1.228,0,-.077,.152,.133],[1.301,0,-.157,.169,.127],
    [1.337,0,-.207,.180,.119],[1.361,0,-.230,.178,.108],[1.384,0,-.247,.167,.103],
    [1.408,0,-.263,.146,.089],[1.426,0,-.272,.105,.077],[1.447,0,-.285,.053,.052]
  ],28,(y,a)=>{
    const back=Math.max(0,Math.cos(a));
    const blades=Math.exp(-(((Math.abs(a)-.65)/.31)**2))*Math.exp(-(((y-1.345)/.067)**2));
    const spine=Math.exp(-((a/.25)**2))*Math.exp(-(((y-1.29)/.14)**2));
    const gathers=Math.sin(a*7+y*61)*.0021*Math.exp(-(((y-1.12)/.091)**2));
    return back*(blades*.018-spine*.008+gathers);
  });
  const pelvis=loft([
    [.923,0,.160,.075,.075],[.95,0,.161,.119,.112],[.995,0,.155,.153,.128],
    [1.04,0,.124,.147,.112],[1.08,0,.103,.125,.101],[1.092,0,.102,.090,.086]
  ],26);
  const limbShapes={
    thigh:loft([[0,0,0,.075,.071],[.16,0,0,.084,.077],[.39,0,.003,.079,.074],
      [.65,0,0,.063,.065],[.88,0,0,.052,.054],[1,0,0,.049,.049]],14),
    knee:loft([[0,0,0,.049,.050],[.24,0,.002,.051,.052],[.54,0,.003,.047,.049],
      [.78,0,-.001,.044,.045],[1,0,0,.043,.043]],14),
    calf:loft([[0,0,0,.050,.047],[.24,0,.007,.054,.051],[.49,0,.010,.047,.047],
      [.73,0,.004,.033,.035],[1,0,0,.025,.027]],16),
    sleeve:loft([[0,0,0,.060,.068],[.22,0,0,.063,.070],[.55,0,0,.056,.060],
      [.82,0,0,.046,.051],[1,0,0,.043,.046]],16),
    upper:loft([[0,0,0,.046,.045],[.44,0,.001,.043,.040],[1,0,0,.035,.035]],14),
    forearm:loft([[0,0,0,.038,.037],[.25,0,.003,.043,.040],[.54,0,0,.038,.034],
      [.82,0,0,.027,.027],[1,0,0,.022,.023]],14),
    sock:loft([[0,0,0,.032,.033],[.13,0,0,.033,.033],[.63,0,0,.026,.027],[1,0,0,.024,.025]],14)
  };
  const shoeShape=loft([
    [-.023,0,-.040,.049,.110],[-.014,0,-.042,.053,.117],[.010,0,-.039,.051,.112],
    [.034,0,-.018,.043,.090],[.053,0,.031,.032,.044],[.064,0,.043,.027,.030]
  ],22);
  const outsoleShape=loft([
    [-.028,0,-.042,.048,.112],[-.020,0,-.042,.053,.118],[-.011,0,-.042,.052,.117]
  ],22);
  const faceShape=loft([
    [-.106,0,-.008,.041,.050],[-.084,0,-.018,.061,.065],[-.050,0,-.015,.075,.081],
    [-.002,0,-.001,.079,.090],[.043,0,.006,.075,.084],[.072,0,.007,.067,.077],[.089,0,.010,.040,.051]
  ],24);
  const lidShape=loft([
    [-.002,0,.035,.068,.138],[.018,0,.028,.087,.149],[.045,0,.020,.102,.148],
    [.077,0,.012,.096,.137],[.107,0,.004,.077,.112],[.124,0,-.007,.048,.070],[.134,0,-.010,.004,.008]
  ],28);
  const tireGeo=new T.TorusGeometry(.335,.014,6,36);
  const sidewallGeo=new T.TorusGeometry(.331,.0022,4,36);
  const rimGeo=new T.LatheGeometry([[.300,-.008],[.309,-.012],[.333,-.011],[.335,0],[.333,.011],[.309,.012],[.300,.008],[.300,-.008]]
    .map(([r,y])=>new T.Vector2(r,y)),36);
  const rotorGeo=new T.RingGeometry(.035,.071,16);
  const hubGeo=new T.CylinderGeometry(.021,.021,.101,13);
  function spokes(count) {
    const verts=[];
    for(let i=0;i<count;i++) {
      const angle=i/count*circle,offset=i%2 ? -.032 : .032;
      verts.push(offset,Math.cos(angle+.46)*.021,Math.sin(angle+.46)*.021,
        i%2 ? -.003 : .003,Math.cos(angle)*.305,Math.sin(angle)*.305);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    return geometry;
  }
  const spokeGeometries=[spokes(20),spokes(16)];
  const fabricMaps=new Map();
  // Club kits: eight designs, each in its own pair of colours, with a club name across the back,
  // so a group looks like a real Saturday ride instead of one team. Design 0 is the Ridge kit.
  // On the jersey's texture x runs around the body (192 is the middle of the back) and y runs
  // from the shoulders (top) to the waistband (bottom).
  const kitSeconds=[0xf4f1e6,0x14181d,0xf2c230,0xd8322f,0x2a62c9,0x2fb09a,0xf08a24,0x9b59d0];
  const clubs=['DEBARY CC','SEMINOLE','LAKE MONROE','SANFORD RC','VOLUSIA','OVIEDO VELO','WEKIVA','ST JOHNS'];
  function jerseyTexture(color,number,design=0) {
    const key=color+'-'+number+'-'+design;
    if(fabricMaps.has(key))return fabricMaps.get(key);
    const canvas=document.createElement('canvas');
    canvas.width=384;canvas.height=384;
    const ctx=canvas.getContext('2d');
    const tone=new T.Color(color);
    const base=tone.getStyle(),dark=tone.clone().multiplyScalar(.46).getStyle(),accent=tone.clone().lerp(new T.Color(0xe9f0bd),.49).getStyle();
    let second=new T.Color(kitSeconds[(design*3+number+7)%kitSeconds.length]);
    if(Math.abs(second.getHSL({}).l-tone.getHSL({}).l)<.12 && Math.abs(second.getHSL({}).h-tone.getHSL({}).h)<.08)second=new T.Color(0xf4f1e6);
    const two=second.getStyle();
    ctx.fillStyle=base;ctx.fillRect(0,0,384,384);
    if(design===0){
      ctx.fillStyle=dark;
      ctx.fillRect(0,0,63,384);ctx.fillRect(322,0,62,384);
      ctx.fillStyle=accent;
      ctx.beginPath();ctx.moveTo(0,130);ctx.lineTo(384,78);ctx.lineTo(384,96);ctx.lineTo(0,157);ctx.fill();
    }else if(design===1){            // hoops
      ctx.fillStyle=two;
      for(const y of [70,150,230])ctx.fillRect(0,y,384,34);
    }else if(design===2){            // big chevron on the back
      ctx.fillStyle=two;
      ctx.beginPath();ctx.moveTo(40,40);ctx.lineTo(192,170);ctx.lineTo(344,40);ctx.lineTo(344,110);ctx.lineTo(192,240);ctx.lineTo(40,110);ctx.fill();
    }else if(design===3){            // sash, shoulder to hip
      ctx.fillStyle=two;
      ctx.beginPath();ctx.moveTo(90,0);ctx.lineTo(170,0);ctx.lineTo(320,350);ctx.lineTo(240,350);ctx.fill();
      ctx.fillStyle=dark;ctx.beginPath();ctx.moveTo(170,0);ctx.lineTo(186,0);ctx.lineTo(336,350);ctx.lineTo(320,350);ctx.fill();
    }else if(design===4){            // pinstripes
      ctx.fillStyle=two;
      for(let x=8;x<384;x+=34)ctx.fillRect(x,0,9,350);
    }else if(design===5){            // fade to a second colour with dots
      const fade=ctx.createLinearGradient(0,0,0,350);
      fade.addColorStop(0,base);fade.addColorStop(1,two);
      ctx.fillStyle=fade;ctx.fillRect(0,0,384,350);
      ctx.fillStyle=dark;
      for(let y=12;y<200;y+=22)for(let x=(y/22%2)*11;x<384;x+=22){ctx.beginPath();ctx.arc(x,y,3.4*(1-y/230),0,7);ctx.fill();}
    }else if(design===6){            // split: one colour each side
      ctx.fillStyle=two;ctx.fillRect(192,0,192,350);
      ctx.fillStyle=dark;ctx.fillRect(186,0,12,350);
    }else if(design===8){            // Santa's suit: white fur down the front and round the hem, belt and buckle
      ctx.fillStyle='#f6f4ee';
      ctx.fillRect(0,0,24,350);ctx.fillRect(360,0,24,350);ctx.fillRect(0,0,384,30);ctx.fillRect(0,316,384,34);
      ctx.fillStyle='#17191c';ctx.fillRect(0,232,384,36);
      ctx.fillStyle='#e2b23a';
      for(const x of [192,0,384]){ctx.fillRect(x-24,226,48,48);}
      ctx.fillStyle='#17191c';for(const x of [192,0,384])ctx.fillRect(x-13,237,26,26);
    }else{                           // shoulder yoke and side panels
      ctx.fillStyle=two;ctx.fillRect(0,0,384,92);
      ctx.fillStyle=dark;ctx.fillRect(0,92,384,10);ctx.fillRect(0,0,48,384);ctx.fillRect(336,0,48,384);
    }
    ctx.fillStyle='#1e2327';
    ctx.fillRect(0,350,384,34);
    ctx.strokeStyle='#e0ebd059';ctx.lineWidth=1.4;
    for(const x of [65,320,192]) {
      ctx.beginPath();ctx.moveTo(x,0);ctx.quadraticCurveTo(x+(x===192?0:10),175,x,350);ctx.stroke();
    }
    const lowBack=ctx.createLinearGradient(0,170,0,350);
    lowBack.addColorStop(0,'#11170e00');
    lowBack.addColorStop(1,'#11170e3e');
    ctx.fillStyle=lowBack;
    ctx.fillRect(66,170,253,180);
    // Back pockets.
    ctx.fillStyle='#10192331';
    ctx.fillRect(124,268,136,83);
    ctx.strokeStyle='#e0ebd073';ctx.lineWidth=2;
    ctx.strokeRect(124,268,136,83);
    for(const x of [168,216]){ctx.beginPath();ctx.moveTo(x,269);ctx.lineTo(x,350);ctx.stroke();}
    // Club name across the shoulders (the Ridge kit keeps its number).
    ctx.textAlign='center';
    if(design===0){
      ctx.fillStyle='#edf1dc';ctx.font='700 31px Segoe UI,sans-serif';
      if (number!==null) ctx.fillText(number===0?'RIDGE':String(number),192,241);
    }else{
      const light=new T.Color(design===2||design===7 ? second : tone).getHSL({}).l>.55;
      ctx.font='800 34px Segoe UI,Arial,sans-serif';
      ctx.lineWidth=5;ctx.strokeStyle=light ? '#ffffffaa' : '#000000aa';ctx.fillStyle=light ? '#15191d' : '#f4f6ef';
      const name=clubs[design] ?? 'NICE LIST';
      ctx.strokeText(name,192,design===7 ? 66 : 128);ctx.fillText(name,192,design===7 ? 66 : 128);
      if(number){ctx.font='700 24px Segoe UI,sans-serif';ctx.fillText(String(number),192,258);}
    }
    const pixels=ctx.getImageData(0,0,384,384);
    for(let y=0;y<384;y++)for(let x=0;x<384;x++) {
      const i=(y*384+x)*4,thread=(x%3===0?3:-1)+(y%4===0?4:-1);
      for(let channel=0;channel<3;channel++)pixels.data[i+channel]+=thread;
    }
    ctx.putImageData(pixels,0,0);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    fabricMaps.set(key,texture);
    return texture;
  }

  return function createCyclist(ghost,color,index=-1,numbered=true) {
    const group=new T.Group(), torso=new T.Bone();
    const pacer=color!==undefined;
    const castsShadow=!ghost&&!pacer;
    const matte=(tint,props={})=>new T.MeshStandardMaterial({
      color:ghost ? 0x8ad9c4 : tint,roughness:.79,transparent:ghost,opacity:ghost ? .38 : 1,depthWrite:!ghost,...props
    });
    const kit=color??0x769346;
    const skinTones=[0xae7858,0x8d5940,0xc79672,0x956149];
    const skin=matte(skinTones[(index+1)%skinTones.length]);
    const lips=matte(0x603b32);
    const cloth=matte(kit), piped=matte(0xc8d8ae), bib=matte(0x21272c);
    const design=pacer && index>=0 ? 1+index%7 : 0;
    const jersey=matte(0xffffff,ghost?{}:{map:jerseyTexture(kit,numbered ? (pacer ? index+1 : 0) : null,design)});
    const sockMat=matte(pacer?0xd3d5cd:0xdde3d8), shoeMat=matte(0x292d31,{roughness:.56});
    const carbon=matte(0x202729,{roughness:.51}), tire=matte(0x151919);
    const gum=matte(0x645342), paint=matte(kit,{roughness:.34,metalness:.19});
    const metal=matte(0x92a09e,{roughness:.34,metalness:.57});
    const helmetTones=[0xe0e6d8,0x1b1f24,0xd23a33,0x2b63c4,0xf1c232,0xe0e6d8,0x3c4d58,0x2fa35f];
    const helmet=matte(pacer ? helmetTones[(index+design)%helmetTones.length] : 0xe0e6d8,{roughness:.39});
    const glasses=matte(pacer&&index%2?0x7b4630:0x365666,{roughness:.25,metalness:.29});
    function add(parent,geometry,material,position=null) {
      const mesh=new T.Mesh(geometry,material);
      if(position)mesh.position.copy(position);
      mesh.castShadow=castsShadow;
      parent.add(mesh);
      return mesh;
    }
    // Vertex ranges of the merged rig painted in the kit colour (sleeves, frame), so the
    // rider's colours can be changed later without rebuilding the model.
    const kitRanges=[];
    let rigColors=null;
    function combineRig(jerseyMesh) {
      const root=new T.Bone();
      group.add(root);
      const bones=[root], parts=[];
      const positions=[], normals=[], colors=[], indices=[], weights=[], faces=[];
      const point=new T.Vector3(), normal=new T.Vector3(), normalMatrix=new T.Matrix3();
      function collect(parent,bone,transform) {
        for(const part of parent.children) {
          if(part===root) continue;
          if(part.isBone) {
            bones.push(part);
            collect(part,bones.length-1,new T.Matrix4());
            continue;
          }
          if(part.isLineSegments||part===jerseyMesh) continue;
          part.updateMatrix();
          const matrix=new T.Matrix4().multiplyMatrices(transform,part.matrix);
          if(part.isGroup) {
            collect(part,bone,matrix);
            continue;
          }
          // The lamp and its emissive lens keep their own materials.
          if(!part.isMesh||part.children.length) continue;
          parts.push(part);
          const {position:points,normal:directions}=part.geometry.attributes;
          const offset=positions.length/3;
          const tint=part.material.color;
          if(part.material===cloth||part.material===paint)kitRanges.push({start:offset,count:points.count});
          normalMatrix.getNormalMatrix(matrix);
          for(let i=0;i<points.count;i++) {
            point.fromBufferAttribute(points,i).applyMatrix4(matrix);
            normal.fromBufferAttribute(directions,i).applyNormalMatrix(normalMatrix);
            positions.push(point.x,point.y,point.z);
            normals.push(normal.x,normal.y,normal.z);
            colors.push(tint.r,tint.g,tint.b);
            indices.push(bone,0,0,0);
            weights.push(1,0,0,0);
          }
          const index=part.geometry.index;
          for(let i=0;i<(index?.count??points.count);i++) faces.push(offset+(index?index.getX(i):i));
          if(part.material.side===T.DoubleSide) {
            const end=faces.length, start=end-index.count;
            for(let i=start;i<end;i+=3) faces.push(faces[i],faces[i+2],faces[i+1]);
          }
        }
      }
      collect(group,0,new T.Matrix4());
      for(const part of parts) part.removeFromParent();
      drops.removeFromParent();
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      rigColors=geo.attributes.color;
      geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
      geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
      geo.setIndex(faces);
      const material=matte(0xffffff,{color:0xffffff,vertexColors:true});
      const mesh=new T.SkinnedMesh(geo,material);
      mesh.castShadow=castsShadow;
      mesh.boundingSphere=new T.Sphere(p(0,.79,0),1.28);
      group.add(mesh);
      // Vertices are authored in their owning bone's local space.
      mesh.bind(new T.Skeleton(bones,bones.map(()=>new T.Matrix4())),new T.Matrix4());
    }

    function ball(parent,material,xyz,scale) {
      const mesh=add(parent,sphere,material,p(...xyz));
      mesh.scale.set(...scale);
      return mesh;
    }
    function pipe(parent,path,radius,material,detail=12) {
      const spline=new T.CatmullRomCurve3(path.map(coords=>p(...coords)));
      return add(parent,new T.TubeGeometry(spline,detail,radius,6,false),material);
    }
    function between(mesh,a,b,radius) {
      const axis=b.clone().sub(a);
      const length=Math.max(.0001,axis.length());
      mesh.position.copy(a);
      mesh.quaternion.setFromUnitVectors(Y,axis.multiplyScalar(1/length));
      mesh.scale.set(radius,length,radius);
    }
    function bar(a,b,radius,material,parent=group) {
      const mesh=add(parent,rod,material);
      const start=p(...a),end=p(...b);
      between(mesh,start,end,radius);
      mesh.position.lerp(end,.5);
      return mesh;
    }
    const {crank,top,headTop,headBottom,front,rear}=framePoints;
    bar(crank,headBottom,.026,paint).scale.z=.035;
    bar(top,headTop,.019,paint);
    bar(crank,top,.020,paint);
    bar(headBottom,headTop,.026,carbon);
    bar(top,[0,.933,.184],.018,carbon);
    bar(headTop,[0,.993,-.548],.018,carbon);
    ball(group,carbon,[0,.937,.148],[.079,.018,.129]);
    ball(group,carbon,[0,.942,.065],[.041,.014,.108]);
    for(const side of [-1,1]){
      pipe(group,[[side*.045,.35,front[2]],[side*.031,.597,-.532],[side*.019,.75,-.489]],.014,paint);
      bar([side*.053,.35,rear[2]],[side*.044,.282,-.025],.011,paint);
      bar([side*.051,.35,rear[2]],[side*.017,.774,.147],.010,paint);
    }
    const drops=buildDrops(group,carbon,carbon,tire);
    drops.scale.x=1.09;
    drops.position.set(0,.970,-.554);
    if(castsShadow)mountLight(group,[.064,.987,-.604]);
    const wheels=[];
    for(const axle of [front,rear]){
      const wheel=new T.Bone();
      wheel.position.set(...axle);
      add(wheel,tireGeo,tire).rotation.y=Math.PI/2;
      add(wheel,rimGeo,carbon).rotation.z=Math.PI/2;
      add(wheel,sidewallGeo,gum,p(-.009,0,0)).rotation.y=Math.PI/2;
      add(wheel,sidewallGeo,gum,p(.009,0,0)).rotation.y=Math.PI/2;
      add(wheel,hubGeo,metal).rotation.z=Math.PI/2;
      const spoke=new T.LineSegments(spokeGeometries[pacer?1:0],new T.LineBasicMaterial({
        color:ghost ? 0x8ad9c4 : 0x626e72,transparent:true,opacity:ghost ? .26 : .77
      }));
      wheel.add(spoke);
      add(wheel,rotorGeo,matte(0x7d8788,{side:T.DoubleSide,roughness:.36}),p(-.042,0,0)).rotation.y=Math.PI/2;
      group.add(wheel);
      wheels.push(wheel);
    }
    add(group,new T.TorusGeometry(.083,.007,7,28),metal,p(.045,...crank.slice(1))).rotation.y=Math.PI/2;
    add(group,new T.TorusGeometry(.044,.006,6,22),metal,p(.043,.349,rear[2])).rotation.y=Math.PI/2;
    bar([.050,.365,-.028],[.046,.394,rear[2]],.0033,metal);
    bar([.050,.205,-.028],[.046,.301,rear[2]],.0033,metal);

    add(torso,pelvis,bib);
    const jerseyMesh=add(torso,jerseyBody,jersey);
    ball(torso,skin,[0,1.438,-.309],[.061,.086,.074]).rotation.x=-.47;
    const head=new T.Bone();
    head.position.set(0,1.485,-.352);
    add(head,faceShape,skin);
    ball(head,skin,[0,-.029,-.091],[.026,.031,.025]);
    ball(head,lips,[0,-.075,-.079],[.031,.010,.013]);
    for(const side of [-1,1]){
      ball(head,skin,[side*.077,-.025,.007],[.019,.032,.023]);
      ball(head,glasses,[side*.039,.009,-.077],[.045,.027,.019]).rotation.y=-side*.30;
      bar([side*.072,.014,-.066],[side*.082,.014,.019],.004,carbon,head);
      bar([side*.068,.026,.029],[side*.062,-.071,-.041],.005,carbon,head);
    }
    bar([-.017,.017,-.091],[.017,.017,-.091],.004,carbon,head);
    add(head,lidShape,helmet,p(0,.033,.014));
    for (let i=-2;i<=2;i++) {
      const x=i*.029;
      const y=.151-Math.abs(i)*.007;
      pipe(head,[[x,y-.008,-.070],[x,y-.004,-.030],[x,y,.025],[x,y-.008,.066]],.0067,carbon,9);
    }
    pipe(head,[[-.068,.076,.123],[-.04,.096,.141],[0,.100,.152],[.04,.096,.141],[.068,.076,.123]],.008,carbon);
    for (const side of [-1,1]) {
      for (let i=0;i<2;i++) {
        const x=.032+i*.025;
        const slot=ball(head,carbon,[side*x,.091+i*.013,.170-i*.014],[.012,.023,.006]);
        slot.rotation.z=side*.55;
        slot.rotation.y=side*.35;
      }
    }
    ball(head,carbon,[0,.076,.17],[.026,.011,.006]);
    // A Santa hat over the helmet for the December Saturday rides; made the first time it's worn.
    let santaHat=null;
    function setHat(on){
      if(!on && !santaHat)return;
      if(!santaHat){
        santaHat=new T.Group();
        const red=matte(0xc4161c,{roughness:.9}),fur=matte(0xf6f4ee,{roughness:1});
        const piece=(geometry,material,x,y,z,rx=0,rz=0)=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.set(rx,0,rz);mesh.castShadow=true;santaHat.add(mesh);return mesh;};
        const band=piece(new T.TorusGeometry(.104,.027,10,24),fur,0,.098,.026,Math.PI/2-.14);band.scale.set(1,1.22,1);
        piece(new T.ConeGeometry(.106,.17,18),red,0,.175,.05,.34).scale.set(1,1,1.16);
        piece(new T.ConeGeometry(.052,.15,14),red,.028,.232,.125,1.25,-.3);
        piece(new T.SphereGeometry(.034,14,12),fur,.05,.236,.198);
        head.add(santaHat);
      }
      santaHat.visible=Boolean(on);
    }
    torso.add(head);
    group.add(torso);

    function movingPart(geometry,material) {
      const bone=new T.Bone();
      group.add(bone);
      add(bone,geometry,material);
      return bone;
    }
    const legs=[], arms=[];
    for(const side of [-1,1]){
      // Arms are two rigid pieces each (upper arm with sleeve, forearm with glove) on their own
      // bones, so pose() can bend the elbows, move the hands between hoods and drops and give
      // hand signals. Pieces are built in their rest position relative to the joint they hang from.
      const a=p(side*.154,shoulder.y-.023,shoulder.z+.014),b=p(side*.218,1.166,-.439);
      const c=p(side*.214,grip.y+.019,grip.z);
      const sleeveTip=a.clone().lerp(b,.59);
      const upper=new T.Bone(), fore=new T.Bone();
      group.add(upper,fore);
      const local=(point,origin)=>point.clone().sub(origin);
      between(add(upper,limbShapes.sleeve,cloth),p(0,0,0),local(sleeveTip,a),1);
      ball(upper,piped,local(sleeveTip,a).toArray(),[.046,.023,.043]);
      between(add(upper,limbShapes.upper,skin),local(sleeveTip,a),local(b,a),1);
      ball(upper,skin,local(b,a).toArray(),[.035,.036,.037]);
      between(add(fore,limbShapes.forearm,skin),p(0,0,0),local(c,b),1);
      ball(fore,carbon,[c.x-b.x,c.y-.005-b.y,c.z-.023-b.z],[.032,.024,.053]).rotation.y=side*.13;
      ball(fore,carbon,[c.x-side*.023-b.x,c.y-.019-b.y,c.z-.023-b.z],[.022,.017,.042]);
      bar([c.x-b.x,c.y+.016-b.y,c.z+.012-b.z],[c.x-b.x,c.y+.020-b.y,c.z-.011-b.z],.007,piped,fore);
      const reach=c.clone().sub(a), along=reach.length(), lengthUpper=b.distanceTo(a), lengthFore=c.distanceTo(b);
      const foot=a.clone().addScaledVector(reach.clone().normalize(),(lengthUpper**2-lengthFore**2+along**2)/(2*along));
      arms.push({side,upper,fore,shoulder:a,elbow:b,hand:c,lengthUpper,lengthFore,
        restUpper:b.clone().sub(a).normalize(),restFore:c.clone().sub(b).normalize(),
        pole:b.clone().sub(foot).normalize()});
      const shoe=new T.Bone();
      add(shoe,shoeShape,shoeMat);
      add(shoe,outsoleShape,carbon);
      for(const z of [-.067,-.052]){
        bar([-.038,.037,z],[.038,.037,z],.0042,piped,shoe);
        ball(shoe,carbon,[.034,.042,z],[.011,.009,.012]);
      }
      add(shoe,new T.BoxGeometry(.063,.014,.052),metal,p(0,-.035,-.050));
      group.add(shoe);
      legs.push({side,shoe,thigh:movingPart(limbShapes.thigh,bib),knee:movingPart(limbShapes.knee,skin),
        calf:movingPart(limbShapes.calf,skin),sock:movingPart(limbShapes.sock,sockMat),crank:movingPart(rod,carbon)});
    }
    combineRig(jerseyMesh);
    scene.add(group);
    function locate(point,lane) {
      group.position.set(point.x+Math.cos(point.yaw)*lane,point.y+lift,point.z-Math.sin(point.yaw)*lane);
    }
    const jerseyNumber=numbered ? (pacer ? index+1 : 0) : null;
    let kitColor=kit;
    // Recolour the jersey, sleeves and frame (custom kit colour for your own rider).
    function setKit(color,special=null) {
      const tone=new T.Color(color);
      if(ghost || tone.getHex()===new T.Color(kitColor).getHex())return;
      kitColor=tone.getHex();
      cloth.color.copy(tone);paint.color.copy(tone);
      if(rigColors){
        for(const {start,count} of kitRanges)for(let i=start;i<start+count;i++)rigColors.setXYZ(i,tone.r,tone.g,tone.b);
        rigColors.needsUpdate=true;
      }
      jersey.map=jerseyTexture(kitColor,jerseyNumber,special==='santa' ? 8 : design);
    }
    /* ---------------- Rider animation ----------------
     * Each model works out its own riding style from what it's given every frame (where it is,
     * how far it has travelled, the road's grade) plus optional cues from the ride (pulling off
     * the front, a turn ahead, leading the group). Models are pooled, so the state resets itself
     * when a model jumps to a different rider. */
    const temper=Math.random();               // personality: how often this rider stands, looks around, signals
    const anim={time:0,travelled:null,speed:0,slowFrom:0,stand:0,standUntil:0,sitUntil:0,drops:0,
      coast:0,phaseOffset:0,frozen:null,look:0,lookTarget:0,lookUntil:0,nextGlance:0,
      signal:null,cooldown:{},peel:false,peelLane:null,peelAt:0,turn:0,turnSeen:0,nextPoint:0};
    const ease=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
    function startSignal(type,side,duration,now){
      if(anim.signal && now<anim.signal.end)return false;
      if(now<(anim.cooldown[type]??0))return false;
      anim.signal={type,side,start:now,end:now+duration};
      globalThis.__ridgeSignalLog?.push([type,side,Math.round(now)]);   // test hook (?debug-frames=1)
      anim.cooldown[type]=now+duration+({flick:4,turn:6,slow:10,point:25,wave:30}[type]??8);
      return true;
    }
    // How strongly the current signal is "on" (eases in and out), and how far through it is.
    function signalWeight(now){
      const sig=anim.signal;
      if(!sig || now>=sig.end){anim.signal=null;return 0;}
      const length=sig.end-sig.start, t=now-sig.start;
      return Math.min(ease(t/.32),ease((length-t)/.32));
    }
    function think(point,phase,travelled,lane,cue,now){
      const dt=Math.min(.1,Math.max(0,now-anim.time));
      const moved=anim.travelled===null ? 0 : travelled-anim.travelled;
      if(anim.travelled===null || dt===0 || Math.abs(moved)>25 || now-anim.time>1.5){
        // New rider on this model (or first frame): start fresh.
        Object.assign(anim,{speed:0,slowFrom:0,stand:0,drops:0,coast:0,frozen:null,signal:null,peel:false,peelLane:null,turn:0,look:0,lookTarget:0});
        anim.time=now;anim.travelled=travelled;
        return 0;
      }
      anim.time=now;anim.travelled=travelled;
      const speed=Math.max(0,moved/dt);
      const accel=(speed-anim.speed)/Math.max(dt,1e-3);
      anim.speed+=(speed-anim.speed)*(1-Math.exp(-dt*3));
      const grade=point.grade ?? 0;
      // Out of the saddle: in bouts on climbs (more on steep ones), and to jump or sprint.
      const climbing=grade>.055 && anim.speed<9.5;
      const steep=grade>.095;
      const sprinting=accel>1.1 && anim.speed>7.5;
      if(now>anim.standUntil && now>anim.sitUntil){
        if(sprinting || climbing && Math.random()<dt*(steep ? .55 : .12+.18*temper)){
          anim.standUntil=now+(sprinting ? 3+2*Math.random() : 4+7*Math.random()*(steep ? 1.6 : 1));
        }
      }
      const standing=now<anim.standUntil && (climbing || sprinting || anim.speed>6);
      if(!standing && anim.stand>.5 && now>=anim.standUntil)anim.sitUntil=now+5+10*Math.random();
      anim.stand+=((standing ? 1 : 0)-anim.stand)*(1-Math.exp(-dt*3.2));
      // Hands in the drops when going fast or descending, on the hoods otherwise.
      const fast=anim.speed>11.3 || grade<-.035 && anim.speed>9.5 || sprinting;
      anim.drops+=((fast && anim.stand<.5 ? 1 : 0)-anim.drops)*(1-Math.exp(-dt*1.6));
      // Freewheel on fast descents: cranks come level and stay there.
      // (Your own rider's pedals follow your real cadence, so it never coasts on its own.)
      const coasting=!cue.player && grade<-.045 && anim.speed>11 && !sprinting;
      anim.coast+=((coasting ? 1 : 0)-anim.coast)*(1-Math.exp(-dt*2));
      if(coasting && anim.frozen===null){
        const level=Math.round((phase+anim.phaseOffset-Math.PI/2)/Math.PI)*Math.PI+Math.PI/2;
        anim.frozen=level;
      }
      if(!coasting && anim.frozen!==null && anim.coast<.05){
        anim.phaseOffset=anim.frozen-phase;   // pedal on from where the cranks stopped
        anim.frozen=null;
      }
      // Slowing: the rider calls it with an open hand by the hip (lead riders, sharper braking).
      const braking=accel<-.9 && anim.speed>3;
      if(braking && !anim.slowFrom)anim.slowFrom=now;
      if(!braking)anim.slowFrom=0;
      if(cue.front && anim.slowFrom && now-anim.slowFrom>.45)startSignal('slow',-1,2.1,now);
      // Turn ahead: arm out on that side, then look into the turn.
      if(cue.turn && cue.turn!==anim.turn && (cue.front || temper>.55)){
        if(startSignal('turn',cue.turn,2.2,now)){anim.lookTarget=-cue.turn*.55;anim.lookUntil=now+3;}
      }
      anim.turn=cue.turn ?? 0;
      // Pulling off the front: look back, start moving over, flick the elbow on the other side
      // ("come through on this side").
      if(cue.peel && !anim.peel){anim.peelLane=lane;anim.peelAt=now;}
      anim.peel=Boolean(cue.peel);
      if(anim.peelLane!==null){
        const drift=lane-anim.peelLane;
        if(Math.abs(drift)>.05 || now-anim.peelAt>.7){
          const towards=Math.abs(drift)>.05 ? Math.sign(drift) : -1;
          startSignal('flick',-towards,1.05,now);
          anim.lookTarget=-towards*1.05;anim.lookUntil=now+1.1;
          anim.peelLane=null;
        }
      }
      // A rider on the front now and then points out something in the road.
      if(cue.front && anim.speed>4 && now>anim.nextPoint){
        if(anim.nextPoint && Math.random()<.5+.3*temper)startSignal('point',Math.random()<.5 ? -1 : 1,1.5,now);
        anim.nextPoint=now+45+90*Math.random();
      }
      // Glances around now and then (more when sitting up, never mid-sprint).
      if(now>anim.nextGlance){
        if(anim.nextGlance && !sprinting && now>anim.lookUntil){anim.lookTarget=(Math.random()<.5 ? -1 : 1)*(.35+.5*Math.random());anim.lookUntil=now+.7+.8*Math.random();}
        anim.nextGlance=now+6+14*Math.random()+10*temper;
      }
      if(now>anim.lookUntil)anim.lookTarget=0;
      anim.look+=(anim.lookTarget-anim.look)*(1-Math.exp(-dt*5));
      return dt;
    }

    const torsoMatrix=new T.Matrix4(), shoulderNow=new T.Vector3(), handNow=new T.Vector3(), poleNow=new T.Vector3();
    const tmp=new T.Vector3(), dir=new T.Vector3(), elbowNow=new T.Vector3(), q=new T.Quaternion();
    function placeArm(arm,target,pole){
      dir.copy(target).sub(shoulderNow);
      const reach=T.MathUtils.clamp(dir.length(),Math.abs(arm.lengthUpper-arm.lengthFore)+.01,arm.lengthUpper+arm.lengthFore-.002);
      dir.normalize();
      const along=(arm.lengthUpper**2-arm.lengthFore**2+reach**2)/(2*reach);
      const height=Math.sqrt(Math.max(0,arm.lengthUpper**2-along**2));
      poleNow.copy(pole).addScaledVector(dir,-pole.dot(dir)).normalize();
      elbowNow.copy(shoulderNow).addScaledVector(dir,along).addScaledVector(poleNow,height);
      handNow.copy(shoulderNow).addScaledVector(dir,reach);
      arm.upper.position.copy(shoulderNow);
      arm.upper.quaternion.setFromUnitVectors(arm.restUpper,tmp.copy(elbowNow).sub(shoulderNow).normalize());
      arm.fore.position.copy(elbowNow);
      arm.fore.quaternion.setFromUnitVectors(arm.restFore,tmp.copy(handNow).sub(elbowNow).normalize());
    }

    return {group,locate,setKit,setHat,pose(point,phase,lean,travelled,lane=PacerPack.lane,cue={}){
      const now=performance.now()/1000;
      think(point,phase,travelled,lane,cue,now);
      const stand=anim.stand, drops=anim.drops*(1-stand);
      // Cranks: the rider's own phase, or held level while freewheeling.
      const pedalPhase=anim.frozen!==null ? phase+anim.phaseOffset+(anim.frozen-(phase+anim.phaseOffset))*anim.coast : phase+anim.phaseOffset;
      const effort=1-anim.coast;
      locate(point,lane);
      // Standing, the bike rocks side to side under the rider with each pedal stroke.
      const rock=Math.sin(pedalPhase)*.115*stand*effort;
      group.rotation.set(Math.atan(point.grade),point.yaw,lean+rock,'YXZ');
      torso.rotation.set(0,0,-rock*.88);
      torso.position.set(
        Math.sin(pedalPhase)*(.0048+.011*stand)*effort,
        Math.sin(pedalPhase*2)*(.0027+.009*stand)*effort+stand*.062-drops*.085,
        -stand*.105-drops*.03);
      torso.updateMatrix();
      torsoMatrix.copy(torso.matrix);
      head.rotation.y=lean*.46+anim.look;
      head.rotation.x=-.046+Math.sin(pedalPhase*2)*.022*effort+drops*.14-stand*.05;
      head.rotation.z=anim.look*-.12;
      for(const wheel of wheels)wheel.rotation.x=-travelled/wheelRadius;

      // Arms: hands on the hoods or drops, elbows bending as the body moves; signals take one hand off.
      const weight=signalWeight(now), sig=anim.signal;
      const t=sig ? now-sig.start : 0;
      for(const arm of arms){
        shoulderNow.copy(arm.shoulder).applyMatrix4(torsoMatrix);
        const target=arm.hand.clone().add(p(0,-.112*drops,.035*drops));
        const pole=arm.pole.clone();
        // Elbows relax and give a little with each stroke.
        pole.y-=.15*stand;
        if(sig && sig.side===arm.side && weight>0){
          const out=arm.side;
          let signalTarget=null;
          if(sig.type==='flick'){
            // Hand stays at the bar; the elbow pops out sideways twice.
            const pop=Math.max(0,Math.sin(t*Math.PI*2/.52));
            target.x+=out*.05*weight;target.y+=.025*weight;
            pole.lerp(p(out*2.6,.9,.05).normalize(),weight*(.45+.55*pop));
          }else if(sig.type==='turn'){
            signalTarget=shoulderNow.clone().add(p(out*.6,-.11,-.04));
            pole.set(0,-.25,1);
          }else if(sig.type==='slow'){
            // Open hand out by the hip, patting down.
            signalTarget=shoulderNow.clone().add(p(out*.36,-.47+Math.sin(t*Math.PI*2*1.55)*.055,.10));
            pole.set(out*.4,0,1);
          }else if(sig.type==='point'){
            // Arm straight, angled down and out at the road surface.
            signalTarget=shoulderNow.clone().add(p(out*.43,-.43+Math.sin(t*Math.PI*2*1.2)*.02,-.17));
            pole.set(0,.4,1);
          }else if(sig.type==='wave'){
            signalTarget=shoulderNow.clone().add(p(out*.2+Math.sin(t*Math.PI*2*2)*.045,.02,-.26));
            pole.set(out*.6,-.6,.4);
          }
          if(signalTarget)target.lerp(signalTarget,weight);
        }
        placeArm(arm,target,pole.normalize());
      }

      for(const leg of legs) {
        const angle=pedalPhase+(leg.side===1?Math.PI:0);
        const x=leg.side*.093;
        // Local −Z is forward; the pedal at the top moves toward the front wheel.
        const pedal=p(x,crank[1]+Math.cos(angle)*.170,crank[2]-Math.sin(angle)*.170);
        const footPitch=.10 + .19*Math.sin(angle+.70)*(1-.4*stand);
        const ankle=pedal.clone().add(p(0,.078,.089).applyAxisAngle(X,footPitch));
        const hip=p(leg.side*.098,hips.y,hips.z).applyMatrix4(torsoMatrix);
        const delta=ankle.clone().sub(hip);
        const dist=Math.max(.03,delta.length());
        const femur=.437,tibia=.429;
        const along=T.MathUtils.clamp((femur*femur-tibia*tibia+dist*dist)/(2*dist),0,femur);
        const bend=Math.sqrt(Math.max(0,femur*femur-along*along));
        const knee=hip.clone().addScaledVector(delta,along/dist).addScaledVector(p(0,-delta.z,delta.y).normalize(),bend);
        const hem=hip.clone().lerp(knee,.79), kneeBottom=knee.clone().lerp(ankle,.16);
        const cuff=knee.clone().lerp(ankle,.71);
        between(leg.thigh,hip,hem,1);
        between(leg.knee,hem,kneeBottom,1);
        between(leg.calf,knee,knee.clone().lerp(ankle,.78),1);
        between(leg.sock,cuff,ankle,1);
        const mount=p(x,crank[1],crank[2]);
        between(leg.crank,mount,pedal,.0095);
        leg.crank.position.lerp(pedal,.5);
        leg.shoe.position.copy(pedal).add(p(0,.039,.051).applyAxisAngle(X,footPitch));
        leg.shoe.rotation.x=footPitch;
      }
    },
    // Trigger a hand signal directly: 'flick' | 'turn' | 'slow' | 'point' | 'wave'; side −1 left, 1 right.
    signal(type,side=1){
      const now=performance.now()/1000;
      anim.cooldown[type]=0;
      return startSignal(type,side,{flick:1.05,turn:2.2,slow:2.1,point:1.5,wave:1.4}[type]??1.5,now);
    }};
  };
}

