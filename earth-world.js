'use strict';

function createEarthDistantCyclists(T,scene,lift=.028){
  const wheel=new T.TorusGeometry(.334,.015,4,16).rotateY(Math.PI/2);
  const sphere=new T.SphereGeometry(1,8,6);
  const rod=new T.CylinderGeometry(1,1,1,5,1);
  const bodyMaterial=new T.MeshLambertMaterial({vertexColors:true});
  const legMaterial=new T.MeshLambertMaterial();
  const models=new Map(),up=new T.Vector3(0,1,0),point=new T.Vector3(),normal=new T.Vector3();
  const a=new T.Vector3(),b=new T.Vector3(),direction=new T.Vector3(),middle=new T.Vector3(),scale=new T.Vector3();
  const rotation=new T.Quaternion(),matrix=new T.Matrix4(),normalsMatrix=new T.Matrix3();
  const skinTones=[0xae7858,0x8d5940,0xc79672,0x956149];
  const rear=[0,.349,.448],front=[0,.349,-.594],crank=[0,.284,-.025],seat=[0,.825,.142];
  const dark=0x21272c,carbon=0x202729;
  function segment(radius){
    direction.subVectors(b,a);
    const length=direction.length();
    middle.copy(a).lerp(b,.5);
    rotation.setFromUnitVectors(up,direction.divideScalar(length));
    scale.set(radius,length,radius);
    return matrix.compose(middle,rotation,scale);
  }
  function bake(color,index){
    const skin=skinTones[(index+1)%skinTones.length];
    const positions=[],normals=[],colors=[],indices=[],tint=new T.Color();
    function add(geometry,transform,hex){
      const {position,normal:sourceNormals}=geometry.attributes,offset=positions.length/3;
      normalsMatrix.getNormalMatrix(transform);
      tint.setHex(hex);
      for(let i=0;i<position.count;i++){
        point.fromBufferAttribute(position,i).applyMatrix4(transform);
        normal.fromBufferAttribute(sourceNormals,i).applyNormalMatrix(normalsMatrix);
        positions.push(point.x,point.y,point.z);
        normals.push(normal.x,normal.y,normal.z);
        colors.push(tint.r,tint.g,tint.b);
      }
      for(let i=0;i<geometry.index.count;i++)indices.push(offset+geometry.index.getX(i));
    }
    function bar(start,end,radius,tint){
      a.fromArray(start);b.fromArray(end);
      add(rod,segment(radius),tint);
    }
    const xAxis=new T.Vector3(1,0,0);
    function ball(origin,size,tint,tilt=0){
      matrix.compose(middle.fromArray(origin),rotation.setFromAxisAngle(xAxis,tilt),scale.fromArray(size));
      add(sphere,matrix,tint);
    }
    for(const axle of [rear,front]){
      add(wheel,matrix.makeTranslation(...axle),0x151919);
      bar(axle,[0,.349,axle[2]+.315],.006,carbon);
      bar(axle,[0,.349,axle[2]-.315],.006,carbon);
    }
    const headTop=[0,.895,-.447],headBottom=[0,.737,-.492];
    bar(crank,headBottom,.026,color);bar(seat,headTop,.019,color);
    bar(crank,seat,.020,color);bar(crank,rear,.015,color);bar(seat,rear,.015,color);
    bar(front,headTop,.021,carbon);bar(seat,[0,.93,.16],.018,carbon);
    ball([0,.935,.168],[.072,.025,.12],carbon);
    bar([0,.9,-.45],[0,.99,-.59],.02,carbon);
    bar([-.215,.99,-.635],[.215,.99,-.635],.016,carbon);
    ball([0,1.027,.141],[.151,.113,.149],dark);
    ball([0,1.233,-.067],[.179,.277,.099],color,-.80);
    ball([0,1.469,-.348],[.075,.102,.091],skin);
    ball([0,1.57,-.338],[.092,.073,.135],index%2 ? 0x3c4d58 : 0xe0e6d8,-.18);
    for(const side of [-1,1]){
      const shoulder=[side*.145,1.362,-.25],sleeve=[side*.190,1.245,-.367];
      const elbow=[side*.212,1.166,-.439],grip=[side*.214,1.012,-.635];
      bar(shoulder,sleeve,.062,color);bar(sleeve,elbow,.043,skin);
      bar(elbow,grip,.033,skin);ball(grip,[.03,.026,.045],carbon);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    return geometry;
  }
  // A simple Santa hat for riders up the road, so it doesn't pop on when they come close.
  let hatParts=null;
  function makeHat(){
    if(!hatParts){
      hatParts=new T.Group();
      const red=new T.MeshLambertMaterial({color:0xc4161c}),fur=new T.MeshLambertMaterial({color:0xf6f4ee});
      const part=(geometry,material,x,y,z,tilt=0)=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.x=tilt;hatParts.add(mesh);return mesh;};
      part(sphere,fur,0,1.6,-.33).scale.set(.118,.034,.142);
      part(new T.ConeGeometry(.104,.2,8),red,0,1.7,-.3,.42);
      part(sphere,fur,0,1.765,-.215).scale.setScalar(.04);
    }
    return hatParts.clone();
  }
  return (color,index=0)=>{
    const key=color+':'+index%4;
    if(!models.has(key))models.set(key,bake(color,index));
    const group=new T.Group();
    group.add(new T.Mesh(models.get(key),bodyMaterial));
    const limbs=new T.InstancedMesh(rod,legMaterial,6);
    limbs.instanceMatrix.setUsage(T.DynamicDrawUsage);
    limbs.boundingSphere=new T.Sphere(new T.Vector3(0,.6,0),.75);
    const skin=skinTones[(index+1)%skinTones.length];
    for(let leg=0;leg<2;leg++){
      limbs.setColorAt(3*leg,new T.Color(dark));
      limbs.setColorAt(3*leg+1,new T.Color(skin));
      limbs.setColorAt(3*leg+2,new T.Color(carbon));
    }
    group.add(limbs);
    scene.add(group);
    let hat=null;
    return {group,setHat(on){
      if(on && !hat)group.add(hat=makeHat());
      if(hat)hat.visible=Boolean(on);
    },pose(point,phase,lean,_distance,lane){
      group.position.set(point.x+Math.cos(point.yaw)*lane,point.y+lift,point.z-Math.sin(point.yaw)*lane);
      group.rotation.set(Math.atan(point.grade),point.yaw,lean,'YXZ');
      for(let leg=0;leg<2;leg++){
        const angle=phase+leg*Math.PI,x=leg===0 ? -.093 : .093;
        const py=crank[1]+Math.cos(angle)*.17,pz=crank[2]-Math.sin(angle)*.17;
        a.set(x,1.005,.160);
        b.set(x,py+.078,pz+.089);
        direction.subVectors(b,a);
        const length=Math.min(.865,direction.length()),along=(.437**2-.429**2+length**2)/(2*length);
        const bend=Math.sqrt(Math.max(0,.437**2-along**2)),uy=direction.y/length,uz=direction.z/length;
        const ky=a.y+uy*along-uz*bend,kz=a.z+uz*along+uy*bend;
        b.set(x,ky,kz);
        limbs.setMatrixAt(3*leg,segment(.053));
        a.set(x,ky,kz);b.set(x,py+.078,pz+.089);
        limbs.setMatrixAt(3*leg+1,segment(.034));
        a.set(x,py+.024,pz+.063);b.set(x,py+.037,pz-.111);
        limbs.setMatrixAt(3*leg+2,segment(.028));
      }
      limbs.instanceMatrix.needsUpdate=true;
    }};
  };
}

function createEarthScenery(T,scene,graph,asphalt,invalidate=()=>{}){
  const root=new T.Group(),waterLayer=new T.Group();
  root.name='Earth scenery chunks';waterLayer.name='Earth water features';
  scene.add(root,waterLayer);
  const cell=graph.cells, clamp=T.MathUtils.clamp;
  const groundLevel=(x,z)=>graph.elevation?.road(x,z) ?? 0;
  const granite=graph.granite,landmarks=granite ? graniteWorldScenery(T,graph) : null;
  const mountain=granite?.mountain, mountainKit=mountain ? graniteMountainScenery(T,graph) : null;
  const christmasKit=granite?.snow ? graniteChristmas.scenery(T,graph) : null, snowAt=granite?.snow ?? (()=>0);
  // Granite City's towers: built once as a few merged meshes and always shown, so they never pop in.
  const city=granite && typeof graniteCity!=='undefined' ? graniteCity.build(T,(x,z)=>groundLevel(x,z)) : null;
  if(city)scene.add(city.group);
  const cityClear=granite?.city ?? (()=>false);
  const skyline=mountainKit ? new T.Group() : null;
  if(skyline){mountainKit.skyline(skyline);skyline.visible=false;scene.add(skyline);}
  let vista=null,vistaKey='';
  const roadLevel=(x,z,bridge=false)=>bridge ? Math.max(1.4,groundLevel(x,z)) : groundLevel(x,z);
  const radius=granite ? 6 : 5,prefetchRadius=radius+2,patches=10,treesPerCell=24;
  const hash=(a,b=0)=>((Math.imul(a|0,1664525)^Math.imul(b|0,1597334677))>>>0);
  const random=(a,b=0)=>((Math.imul(hash(a,b)^0x6e819bab,2654435761)>>>0)/4294967296);
  function noise(x,z){
    const ix=Math.floor(x),iz=Math.floor(z),u=x-ix,v=z-iz;
    const a=u*u*(3-2*u),b=v*v*(3-2*v);
    return T.MathUtils.lerp(T.MathUtils.lerp(random(ix,iz),random(ix+1,iz),a),
      T.MathUtils.lerp(random(ix,iz+1),random(ix+1,iz+1),a),b);
  }
  function texture(size,paint){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    paint(canvas.getContext('2d'),size);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=asphalt.anisotropy;
    return map;
  }
  const roadMap=texture(512,(ctx,s)=>{
    ctx.drawImage(asphalt.image,0,0,s,s);
    for(let i=0;i<18;i++){
      let x=27+random(i,91)*(s-54),y=22+random(i,66)*(s-44);
      const heading=random(i,56)*Math.PI*2;
      const steps=3+Math.floor(random(i,114)*8);
      ctx.beginPath();ctx.moveTo(x,y);
      for(let j=0;j<steps;j++){
        const angle=heading+(random(i,j+4)-.5)*1.6;
        x+=Math.cos(angle)*(7+random(j,i)*7);
        y+=Math.sin(angle)*(7+random(j,i+10)*6);
        ctx.lineTo(x,y);
      }
      ctx.strokeStyle=i%3 ? '#242124c9' : '#343136cc';ctx.lineWidth=1+random(i,86)*1.4;ctx.stroke();
    }
  });
  // Field grass: green with patches of dry straw and short blade streaks, like Florida roadsides.
  const grassMap=texture(512,(ctx,s)=>{
    const img=ctx.createImageData(s,s);
    for(let z=0;z<s;z++)for(let x=0;x<s;x++){
      const grain=random(x+91,z+12),patch=noise(x/41,z/37),dry=Math.max(0,noise(x/23+40,z/29+11)-.48)*2.2,
        blade=random(x>>1,z+(x%7))>.86 ? 16 : 0,v=grain*18+patch*24+blade,at=(z*s+x)*4;
      const r=72+v+dry*58,g=84+v+dry*34,b=42+v*.6+dry*8;
      img.data.set([Math.min(255,r),Math.min(255,g),Math.min(255,b),255],at);
    }
    ctx.putImageData(img,0,0);
  });
  const rippleMap=texture(128,(ctx,s)=>{
    const img=ctx.createImageData(s,s);
    for(let z=0;z<s;z++)for(let x=0;x<s;x++){
      const wave=Math.sin(z*Math.PI*.125+Math.sin(x*Math.PI/16)*.58)*7+random(x,z)*6;
      img.data.set([53+wave,103+wave,121+wave,255],(z*s+x)*4);
    }
    ctx.putImageData(img,0,0);
  });
  const shadowMap=texture(64,(ctx,s)=>{
    const gradient=ctx.createRadialGradient(s/2,s/2,1,s/2,s/2,s/2);
    gradient.addColorStop(0,'#18221aa0');
    gradient.addColorStop(.5,'#18221a69');gradient.addColorStop(1,'#18221a00');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,s,s);
  });
  const roadMat=new T.MeshLambertMaterial({map:roadMap,vertexColors:true});
  const snowColor=new T.Color(0xf3f7fa);
  const groundMat=new T.MeshLambertMaterial({map:grassMap,vertexColors:true});
  const trimMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const paintMat=new T.MeshBasicMaterial({vertexColors:true});
  const buildingMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  // Houses and shops get their own material so the story ride can take you back to before them.
  const houseMat=buildingMat.clone();
  const waterMat=new T.MeshPhongMaterial({map:rippleMap,color:0x6f97aa,shininess:46,specular:0x9fc6d8,side:T.DoubleSide});
  // Fresnel lift: water brightens and cools toward grazing angles, which is what makes a flat
  // polygon read as a surface rather than paint. The ripple map already scrolls, so no new uniform.
  waterMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vWaterWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader='varying vec3 vWaterWorld;\n'+shader.fragmentShader.replace('#include <dithering_fragment>',`
      {
        vec3 sight = normalize(cameraPosition - vWaterWorld);
        float fresnel = pow(1.0 - clamp(abs(sight.y), 0.0, 1.0), 3.5);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.36,.57,.67), fresnel * .5);
        gl_FragColor.rgb += vec3(.10,.14,.16) * fresnel * .35;
      }
      #include <dithering_fragment>
    `);
  };
  waterMat.customProgramCacheKey=()=>'earth-water-fresnel';
  const terrainBacking=new T.Mesh(new T.PlaneGeometry(2380,2380),
    new T.MeshLambertMaterial({color:0x7a884d}));
  terrainBacking.rotation.x=-Math.PI/2;terrainBacking.position.y=-.66;
  terrainBacking.name='Earth distant ground';
  scene.add(terrainBacking);

  const trunkGeometry=new T.CylinderGeometry(.11,.18,1,6);
  const liveOak=new T.IcosahedronGeometry(1,1);
  const pineGeometry=new T.ConeGeometry(1,1.1,7);
  const palmGeometry=new T.BufferGeometry();
  const fronds=[];
  for(let i=0;i<7;i++){
    const t=i*Math.PI*2/7,u=Math.cos(t),v=Math.sin(t),n=.23;
    fronds.push(0,0,0,u*.58-v*n,.12,v*.58+u*n,u*1.09,-.33,v*1.09,
      0,0,0,u*1.09,-.33,v*1.09,u*.58+v*n,.12,v*.58-u*n);
  }
  palmGeometry.setAttribute('position',new T.Float32BufferAttribute(fronds,3));palmGeometry.computeVertexNormals();
  const grassBlades=new T.BufferGeometry();
  grassBlades.setAttribute('position',new T.Float32BufferAttribute([
    -.12,0,0,.1,0,.05,-.35,1,.04,-.08,0,.14,.12,0,.1,.22,.91,-.02,
    -.05,0,-.08,.09,0,-.17,.1,.78,.26],3));
  grassBlades.computeVertexNormals();
  const shadowGeometry=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const lightPost=new T.CylinderGeometry(.04,.09,1,6);
  const lightArm=new T.BoxGeometry(1,1,1);
  const shared=new Set([trunkGeometry,liveOak,pineGeometry,palmGeometry,grassBlades,shadowGeometry,lightPost,lightArm]);
  for(const geometry of landmarks?.geometries ?? [])shared.add(geometry);
  for(const geometry of mountainKit?.geometries ?? [])shared.add(geometry);
  for(const geometry of christmasKit?.geometries ?? [])shared.add(geometry);
  const plantMat=new T.MeshLambertMaterial({color:0xffffff,side:T.DoubleSide});
  // Detailed, textured, wind-blown trees (the same ones the Seminole map uses) with cheap
  // billboard versions in the distance. Falls back to the simple shapes if unavailable.
  const flora=typeof createSeminoleTrees==='function' ? createSeminoleTrees(T) : null;
  // Granite Pass World's pines use the detailed alpine conifers from the original Granite route.
  const conifersReady=granite && typeof createForest==='function';
  const forestKey={capabilities:{getMaxAnisotropy:()=>4}}, forestCamera=new T.Vector3();
  const shadeMat=new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const poleMat=new T.MeshLambertMaterial({color:0x596866});
  const lampMat=new T.MeshLambertMaterial({color:0xcbd4bc});
  const transform=new T.Object3D(),tmpColor=new T.Color();

  const plaqueCanvas=document.createElement('canvas');
  plaqueCanvas.width=384;plaqueCanvas.height=64;
  const pen=plaqueCanvas.getContext('2d'),plaqueTexture=new T.CanvasTexture(plaqueCanvas);
  plaqueTexture.colorSpace=T.SRGBColorSpace;
  const sign=new T.Group();
  sign.name='Earth street name';
  const pole=new T.Mesh(new T.CylinderGeometry(.045,.06,2.78,7),poleMat);
  pole.position.y=1.39;sign.add(pole);
  const plaque=new T.Mesh(new T.PlaneGeometry(2.9,.48),new T.MeshBasicMaterial({map:plaqueTexture,side:T.DoubleSide}));
  plaque.position.y=2.58;sign.add(plaque);scene.add(sign);

  /* The story ride's past (story-world.js): sand and brick roads, no houses, lamps, lane paint or street
     signs. Pass null for today. */
  const oldRoads={};
  const surfaces={
    sand:()=>texture(256,(ctx,s)=>{const img=ctx.createImageData(s,s);for(let z=0;z<s;z++)for(let x=0;x<s;x++){const v=random(x+3,z+8)*20+noise(x/21,z/33)*34+(Math.abs((x%128)-64)<13 ? -16 : 0);img.data.set([188+v,166+v,126+v*.9,255],(z*s+x)*4);}ctx.putImageData(img,0,0);}),
    brick:()=>texture(256,(ctx,s)=>{ctx.fillStyle='#6d5a50';ctx.fillRect(0,0,s,s);for(let row=0;row<16;row++)for(let i=-1;i<6;i++){const v=random(row+4,i+9),x=i*48+(row%2)*24;ctx.fillStyle='rgb('+Math.round(150+v*44)+','+Math.round(76+v*34)+','+Math.round(60+v*24)+')';ctx.fillRect(x+2,row*16+2,44,12);}}),
    trail:()=>texture(256,(ctx,s)=>{const img=ctx.createImageData(s,s);for(let z=0;z<s;z++)for(let x=0;x<s;x++){const v=random(x+31,z+5)*26+noise(x/17,z/25)*44;img.data.set([134+v,118+v,80+v*.8,255],(z*s+x)*4);}ctx.putImageData(img,0,0);})};
  const oldEras={river:['sand',0xffffff,0xe8e2b8],freeze:['sand',0x9aa6bd,0xa9b9d6],boom:['brick',0xffffff,0xf3edc4],ice:['trail',0xffffff,0xf4dc92],apollo:[null,0xd8d4cc,0xffffff],between:['brick',0xb49ad8,0xb79ae0]};
  let eraNow=null;
  const plainColors={road:roadMat.color.getHex(),ground:groundMat.color.getHex(),back:terrainBacking.material.color.getHex()};
  function era(name){
    name=oldEras[name] ? name : null;
    if(name===eraNow)return;
    eraNow=name;
    const [surface,road,ground]=oldEras[name] ?? [null,plainColors.road,plainColors.ground];
    const map=surface ? oldRoads[surface]??=surfaces[surface]() : roadMap;
    if(surface==='brick')map.repeat.set(3,3);
    roadMat.map=map;roadMat.color.setHex(road);
    // Those textures are already the color of the road, so the dark asphalt tint baked into it is ignored.
    if(roadMat.vertexColors===Boolean(surface)){roadMat.vertexColors=!surface;roadMat.needsUpdate=true;}
    groundMat.color.setHex(ground);
    terrainBacking.material.color.setHex(plainColors.back);if(name)terrainBacking.material.color.multiply(tmpColor.setHex(ground));
    const old=Boolean(name),town=!old;
    houseMat.visible=town;
    for(const material of [paintMat,poleMat,lampMat,plaque.material])material.visible=town || name==='apollo' && material!==lampMat;
    trimMat.visible=town || name==='apollo';
    invalidate();
  }

  const cache=new Map(),waterCache=new Map();
  let active=new Set(),waterActive=new Set(),queue=[],key='',signKey='',lastRipple=-Infinity,builds=0,evictions=0;
  const tint=(into,color,count)=>{for(let i=0;i<count;i++)into.push(color.r,color.g,color.b);};
  const quad=(position,p,q,r,s)=>position.push(...p,...q,...r,...q,...s,...r);
  function mesh(parent,label,positions,material,colors,uvScale=0){
    if(!positions.length)return;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    if(colors)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(uvScale){
      const uv=[];
      for(let i=0;i<positions.length;i+=3)uv.push(positions[i]/uvScale,positions[i+2]/uvScale);
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    }
    if(!material.isMeshBasicMaterial)geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const model=new T.Mesh(geo,material);model.name=label;parent.add(model);
  }
  function strip(array,a,b,halfWidth,y,offset=0,height=null){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.001 || halfWidth<=0)return;
    const x=-dz/length,z=dx/length;
    const edge=(p,n)=>[p[0]+x*(n+offset),y+(height?.(...p) ?? 0),p[1]+z*(n+offset)];
    const steps=height ? Math.ceil(length/11) : 1;
    const at=t=>[a[0]+dx*t,a[1]+dz*t];
    for(let i=0;i<steps;i++){
      const first=at(i/steps),last=at((i+1)/steps);
      quad(array,edge(first,-halfWidth),edge(first,halfWidth),edge(last,-halfWidth),edge(last,halfWidth));
    }
  }
  const section=(seg,d)=>[seg.a[0]+(seg.b[0]-seg.a[0])*d/seg.length,seg.a[1]+(seg.b[1]-seg.a[1])*d/seg.length];
  function clipped({a,b,length},bounds){
    let lo=0,hi=1;
    for(let n=0;n<2;n++){
      const d=b[n]-a[n];
      if(Math.abs(d)<1e-7){
        if(a[n]<bounds[n] || a[n]>=bounds[n+2])return null;
        continue;
      }
      const u=(bounds[n]-a[n])/d,v=(bounds[n+2]-a[n])/d;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    }
    return hi-lo>.0001 ? [lo*length,hi*length] : null;
  }
  const owned=(a,bounds)=>a[0]>=bounds[0] && a[0]<bounds[2] && a[1]>=bounds[1] && a[1]<bounds[3];
  function instances(group,name,geometry,material,items,color=false){
    if(!items.length)return;
    const model=new T.InstancedMesh(geometry,material,items.length);model.name=name;
    for(let i=0;i<items.length;i++){
      const [x,y,z,sx,sy,sz,angle,tone]=items[i];
      transform.position.set(x,y,z);transform.scale.set(sx,sy,sz);
      transform.rotation.set(0,angle,0);transform.updateMatrix();
      model.setMatrixAt(i,transform.matrix);
      if(color)model.setColorAt(i,tmpColor.set(tone));
    }
    model.computeBoundingSphere();
    group.add(model);
  }

  function surface(group,roads,bounds,detail){
    const roadPos=[],roadColors=[],edges=[],edgesColors=[],marks=[],marksColors=[],posts=[],arms=[];
    const spans=[],spanColors=[];   // bridge decks, parapets and piers (Central Florida)
    const guardPosts=[];
    const joins=new Map();
    const concrete=new T.Color(0xb7b3a3), curb=new T.Color(0xa7a591), dirt=new T.Color(0x797255), gravel=new T.Color(0xa99d78);
    const metal=new T.Color(0x868c89);
    const yellow=new T.Color(0xf7c34f), white=new T.Color(0xe8e7d8), laneGreen=new T.Color(0x628d63);
    let bridge=false, segmentHeight=null;
    const height=(x,z)=>segmentHeight ? segmentHeight(x,z) : roadLevel(x,z,bridge);
    function mark(a,b,width,offset,tone,y=.043){
      const start=marks.length;strip(marks,a,b,width,y,offset,height);tint(marksColors,tone,(marks.length-start)/3);
    }
    function verge(a,b,width,offset,tone,y){
      const start=edges.length;strip(edges,a,b,width,y,offset,height);tint(edgesColors,tone,(edges.length-start)/3);
    }
    for(const seg of roads){
      const {a,b,road,edge,offset,length}=seg, half=road.width*.5;
      const seed=road.visualSeed ?? road.way;
      bridge=road.bridge;
      if(granite || graph.uploaded){
        const dx=b[0]-a[0],dz=b[1]-a[1];
        segmentHeight=(x,z)=>graph.elevation.along(edge,offset+((x-a[0])*dx+(z-a[1])*dz)/length);
      }
      const cut=clipped(seg,bounds);
      if(!cut)continue;
      const [from,to]=cut, first=section(seg,from),last=section(seg,to);
      const tone=new T.Color(road.way==='cedar-bridge' ? 0xb28e67 :
        [0xcbcbc8,0xf7f2e6,0xd9c8bd,0xe2ddd5][road.surface] ?? 0xcbcbc8);
      tone.multiplyScalar(.83+random(seed,81)*.21);
      const start=roadPos.length;strip(roadPos,first,last,half,.027,0,height);tint(roadColors,tone,(roadPos.length-start)/3);
      for(const point of [a,b]){
        if(!owned(point,bounds))continue;
        const id=point.join(','), found=joins.get(id);
        if(found){found.size=Math.max(found.size,half);found.count++;}
        else joins.set(id,{point,size:half,count:1,tone,bridge});
      }

      const major=road.kind==='main',path=road.kind==='path';
      const walkFlags=road.flags&32 ? road.flags&3 : detail && !path && !road.bridge && (major || random(seed,5)>.73) ? 3 : 0;
      if(road.bridge && !granite && !graph.uploaded && road.way!=='cedar-bridge'){
        // A real bridge: concrete deck with visible thickness, solid parapet walls, and pier
        // columns with cap beams standing in the water every 24 m.
        const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length,nx=-dz,nz=dx;
        const box=(cx,cy,cz,w,h,d,ux,uz,tone)=>{
          const vx=-uz,vz=ux,c=(u,v,y)=>[cx+ux*u+vx*v,cy+y,cz+uz*u+vz*v];
          const faces=[[[-w,-d],[w,-d]],[[w,-d],[w,d]],[[w,d],[-w,d]],[[-w,d],[-w,-d]]];
          for(const [[u1,v1],[u2,v2]] of faces){quad(spans,c(u1,v1,0),c(u2,v2,0),c(u1,v1,h),c(u2,v2,h));tint(spanColors,tone,6);}
          quad(spans,c(-w,-d,h),c(w,-d,h),c(-w,d,h),c(w,d,h));tint(spanColors,tone.clone().multiplyScalar(1.06),6);
        };
        const deckTone=new T.Color(0xb9b5a8),shadow=new T.Color(0x8d8a80),pier=new T.Color(0xa29f94);
        const [fx,fz]=first,[lx,lz]=last,top1=height(fx,fz)+.02,top2=height(lx,lz)+.02,edge=half+.45;
        for(const side of [-1,1]){
          // Fascia: the side face of the deck, 1 m deep.
          const p=[fx+nx*edge*side,fz+nz*edge*side],q=[lx+nx*edge*side,lz+nz*edge*side];
          quad(spans,[p[0],top1-1.05,p[1]],[q[0],top2-1.05,q[1]],[p[0],top1+.02,p[1]],[q[0],top2+.02,q[1]]);tint(spanColors,deckTone,6);
          // Parapet: a solid concrete wall 0.85 m high and 0.3 m thick.
          const i1=[fx+nx*(edge-.3)*side,fz+nz*(edge-.3)*side],i2=[lx+nx*(edge-.3)*side,lz+nz*(edge-.3)*side];
          quad(spans,[i1[0],top1,i1[1]],[i2[0],top2,i2[1]],[i1[0],top1+.85,i1[1]],[i2[0],top2+.85,i2[1]]);tint(spanColors,deckTone,6);
          quad(spans,[p[0],top1+.02,p[1]],[q[0],top2+.02,q[1]],[p[0],top1+.85,p[1]],[q[0],top2+.85,q[1]]);tint(spanColors,deckTone.clone().multiplyScalar(.92),6);
          quad(spans,[i1[0],top1+.85,i1[1]],[i2[0],top2+.85,i2[1]],[p[0],top1+.85,p[1]],[q[0],top2+.85,q[1]]);tint(spanColors,deckTone.clone().multiplyScalar(1.08),6);
        }
        // Underside of the deck.
        const u1=[fx-nx*edge,fz-nz*edge],u2=[lx-nx*edge,lz-nz*edge],u3=[fx+nx*edge,fz+nz*edge],u4=[lx+nx*edge,lz+nz*edge];
        quad(spans,[u1[0],top1-1.05,u1[1]],[u2[0],top2-1.05,u2[1]],[u3[0],top1-1.05,u3[1]],[u4[0],top2-1.05,u4[1]]);tint(spanColors,shadow,6);
        // Piers at fixed 24 m stations along the road, so neighbouring tiles agree.
        for(let d=Math.ceil((offset+from)/24)*24-offset;d<to;d+=24){
          const [x,z]=section(seg,d),deck=height(x,z)-1.05,bed=groundLevel(x,z)-2.5;
          if(deck-bed<.8)continue;
          for(const side of [-1,1])box(x+nx*side*(half-1.1),bed,z+nz*side*(half-1.1),.45,deck-bed,.45,dx,dz,pier);
          box(x,deck-.7,z,half+.3,.7,.6,nx,nz,pier.clone().multiplyScalar(.94));
        }
      }
      if(detail && road.bridge){
        for(const side of [-1,1]){
          verge(first,last,.12,side*(half-.08),concrete,.085);
          verge(first,last,road.way==='cedar-bridge' ? .09 : .051,side*(half+.05),
            road.way==='cedar-bridge' ? dirt : metal,.69);
          for(let d=Math.ceil((offset+from+.3)/4)*4-offset;d<to-.3;d+=4){
            const [x,z]=section(seg,d),shift=side*(half+.05);
            posts.push([x-(b[1]-a[1])*shift/length,height(x,z)+.36,z+(b[0]-a[0])*shift/length,.75,.68,.75,0]);
          }
        }
      }
      if(detail && !road.bridge){
        verge(first,last,half+.58,0,path ? gravel : dirt,.005);
        for(const side of [-1,1]){
          const hasWalk=walkFlags & (side===1 ? 1 : 2);
          if(hasWalk){
            verge(first,last,.73,side*(half+.94),concrete,.057);
            verge(first,last,.085,side*(half+.22),curb,.069);
          }
        }
      }
      const safeStart=Math.max(from,offset<4 ? 4-offset : 0);
      const safeEnd=Math.min(to,length-Math.max(0,4-(edge.length-offset-length)));
      if(safeEnd>safeStart && !path){
        const v=section(seg,safeStart),w=section(seg,safeEnd);
        if((major || road.lanes>=2) && road.kind!=='roundabout' && edge.reverse){
          if(major && road.lanes>=3){
            mark(v,w,.058,-.11,yellow);mark(v,w,.058,.11,yellow);
          }else{
            for(let d=Math.floor((offset+safeStart)/11)*11-offset;d<safeEnd;d+=11){
              const start=Math.max(d,safeStart),end=Math.min(d+4.6,safeEnd);
              if(end>start)mark(section(seg,start),section(seg,end),.071,0,yellow);
            }
          }
        }
        for(const side of [-1,1]){
          const cycle=road.flags & (side===1 ? 4 : 8);
          if(cycle){
            const line=side*Math.max(.5,half-1.47);
            mark(v,w,.067,line,white);
            if(detail){
              for(let d=Math.ceil((offset+safeStart+1)/37)*37-offset;d+2<safeEnd;d+=37){
                mark(section(seg,d),section(seg,d+2),.48,side*(half-.73),laneGreen,.038);
                mark(section(seg,d+.35),section(seg,d+1.65),.048,side*(half-.73),white);
              }
            }
          }else if(major && half>3.4)mark(v,w,.049,side*(half-.26),white);
        }
        if(major && road.lanes>=4){
          for(const side of [-1,1]){
            const line=side*Math.min(3.1,half*.53);
            for(let d=Math.floor((offset+safeStart)/12)*12-offset;d<safeEnd;d+=12){
              const start=Math.max(d,safeStart),end=Math.min(d+4.2,safeEnd);
              if(end>start)mark(section(seg,start),section(seg,end),.06,line,white);
            }
          }
        }
      }
      // Guardrails on the outside of real curves: rural main roads in Florida, every road on
      // Granite Pass. Curvature is measured over ~25 m of the road's shape, so small wiggles
      // in the map data don't sprout rails.
      if(detail && !road.bridge && !path && road.kind!=='roundabout' && (granite ? !cityClear(...first) && !walkFlags : major && !walkFlags)){
        const shape=edge,along=d=>seg.forward===false ? shape.length-(offset+d) : offset+d;
        const headingAt=d=>{const p=shape.at(d-6),q=shape.at(d+6);return Math.atan2(q[1]-p[1],q[0]-p[0]);};
        const turnAt=d=>{
          const e=along(d),h=Math.atan2(Math.sin(headingAt(e+12)-headingAt(e-12)),Math.cos(headingAt(e+12)-headingAt(e-12)));
          return seg.forward===false ? -h : h;
        };
        const railTone=new T.Color(0xa7adab),groove=new T.Color(0x7e8584),cap=new T.Color(0xc3c8c5);
        let run=null;
        const flush=()=>{
          if(!run || run.points.length<2){run=null;return;}
          const off=run.side*(half+.78);
          for(let k=1;k<run.points.length;k++){
            const p=run.points[k-1],q=run.points[k];
            const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz)||1,nx=-dz/len,nz=dx/len;
            const P=[p[0]+nx*off,p[1]+nz*off],Q=[q[0]+nx*off,q[1]+nz*off];
            const hp=height(...p),hq=height(...q);
            for(const [lo,hi,tone] of [[.47,.57,railTone],[.57,.66,groove],[.66,.77,railTone]]){
              quad(spans,[P[0],hp+lo,P[1]],[Q[0],hq+lo,Q[1]],[P[0],hp+hi,P[1]],[Q[0],hq+hi,Q[1]]);tint(spanColors,tone,6);
            }
            // Top lip of the W-beam, facing up.
            const inX=-nx*run.side*.09,inZ=-nz*run.side*.09;
            quad(spans,[P[0],hp+.77,P[1]],[Q[0],hq+.77,Q[1]],[P[0]+inX,hp+.77,P[1]+inZ],[Q[0]+inX,hq+.77,Q[1]+inZ]);tint(spanColors,cap,6);
            if(k%2===1){
              const angle=Math.atan2(dx,dz),px=P[0]+nx*run.side*.12,pz=P[1]+nz*run.side*.12;
              guardPosts.push([px,height(...p)+.33,pz,.11,.92,.16,angle]);
            }
          }
          run=null;
        };
        for(let d=Math.ceil((offset+from)/2)*2-offset;d<=to;d+=2){
          const turn=turnAt(d),side=turn>0 ? -1 : 1;
          if(Math.abs(turn)>.3){
            if(run && run.side!==side)flush();
            (run??={side,points:[]}).points.push(section(seg,d));
          }else flush();
        }
        flush();
      }
      if(detail && !road.bridge && (road.flags&16 || !(road.flags&64) && walkFlags && (major || random(seed,7)>.94))){
        for(let d=Math.ceil((offset+from+.3)/49)*49-offset;d<to-.3;d+=49){
          if(d+offset<9 || edge.length-offset-d<9)continue;
          const angle=Math.atan2(b[0]-a[0],b[1]-a[1]),sign=hash(seed,Math.floor((d+offset)/49))%2 ? 1 : -1;
          const [x,z]=section(seg,d),sx=Math.cos(angle)*sign,sz=-Math.sin(angle)*sign;
          const px=x+sx*(half+1.96),pz=z+sz*(half+1.96);
          const base=groundLevel(px,pz);
          posts.push([px,base+2.83,pz,1,5.66,1,0]);
          arms.push([px-sx*.42,base+5.66,pz-sz*.42,1.05,.13,.17,angle]);
        }
      }
    }
    for(const {point:[x,z],size,count,tone,bridge} of joins.values()){
      if(count<2)continue;
      const radius=size*(count>2 ? 1.101 : 1.018);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
        const y=roadLevel(x,z,bridge)+.027;
        roadPos.push(x,y,z,x+Math.cos(b)*radius,y,z+Math.sin(b)*radius,x+Math.cos(a)*radius,y,z+Math.sin(a)*radius);
        tint(roadColors,tone,3);
      }
    }
    mesh(group,'Earth verge and sidewalks',edges,trimMat,edgesColors);
    mesh(group,'Bridge decks and piers',spans,buildingMat,spanColors);
    mesh(group,'Earth asphalt',roadPos,roadMat,roadColors,5.1);
    mesh(group,'Earth lane markings',marks,paintMat,marksColors);
    instances(group,'Streetlight poles',lightPost,poleMat,posts);
    instances(group,'Streetlight heads',lightArm,lampMat,arms);
    instances(group,'Guardrail posts',lightArm,poleMat,guardPosts);
  }

  function structures(group,buildings,bounds,detail){
    const pos=[],colors=[];
    const facade=[0xd9caac,0xbc9b81,0xe2d3bb,0xa9b4a1,0xc2b2a4,0xe1d9c5,0xc2ac85,0xb4bcb1];
    const roof=[0x6c5752,0x665f56,0x596065,0x8b6957,0x727369];
    const finish=(p,q,r,s,shade)=>{quad(pos,p,q,r,s);tint(colors,shade,6);};
    for(const {id,footprint,meta} of buildings){
      if(!owned(footprint[0],bounds))continue;
      const pts=footprint.length>72 ? footprint.filter((_,i)=>i%Math.ceil(footprint.length/72)===0) : footprint;
      if(pts.length<3)continue;
      const signed=pts.reduce((sum,[x,z],i)=>sum+x*pts[(i+1)%pts.length][1]-z*pts[(i+1)%pts.length][0],0);
      const area=Math.abs(signed)*.5;
      if(area<4)continue;
      const from=pos.length,base=groundLevel(...pts[0]);
      const commercial=meta?.[0]===1 || meta?.[0]!==2 && area>410;
      const height=meta?.[1] || (meta?.[2] ? meta[2]*3.05+.22 : commercial ? 5.2+random(id,9)*5 : 2.72+random(id,11)*1.45);
      const color=new T.Color(facade[hash(id,173)%facade.length]);
      const trim=new T.Color(commercial ? 0x8c8978 : 0xe7dbc2),glass=new T.Color(commercial ? 0x3a6572 : 0x465b5b);
      for(let i=0;i<pts.length;i++){
        const a=pts[i],b=pts[(i+1)%pts.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(length<.06)continue;
        const facing=signed<0 ? -1 : 1;
        const point=(t,y,o=0)=>[a[0]+(b[0]-a[0])*t+o*facing*(b[1]-a[1])/length,y,
          a[1]+(b[1]-a[1])*t-o*facing*(b[0]-a[0])/length];
        const shaded=color.clone().multiplyScalar(.84+random(i,id+9)*.18);
        finish(point(0,-.17),point(1,-.17),point(0,height),point(1,height),shaded);
        if(!detail || length<3.25)continue;
        finish(point(0,height-.16,.035),point(1,height-.16,.035),point(0,height,.035),point(1,height,.035),trim);
        if(commercial){
          finish(point(0,2.53,.04),point(1,2.53,.04),point(0,2.91,.04),point(1,2.91,.04),trim);
        }
        const count=Math.min(commercial ? 12 : 6,Math.max(1,Math.floor(length/(commercial ? 3.2 : 3.7))));
        for(let j=0;j<count;j++){
          const t=(j+.5)/count,step=Math.min((commercial ? 1.13 : .65)/length,.31/count);
          const door=!commercial && i===id%pts.length && j===0 && length>4;
          for(let y=1.45;y<height-.60;y+=2.82){
            const lo=door && y<2 ? .04 : y-(commercial ? .84 : .53);
            const hi=y+(commercial ? .84 : .54);
            finish(point(t-step-.085/length,lo-.10,.04),point(t+step+.085/length,lo-.10,.04),
              point(t-step-.085/length,hi+.10,.04),point(t+step+.085/length,hi+.10,.04),trim);
            finish(point(t-step,lo,.065),point(t+step,lo,.065),point(t-step,hi,.065),point(t+step,hi,.065),glass);
          }
        }
      }
      const roofing=new T.Color(roof[hash(id,13)%roof.length]);
      if(pts.length===4 && !commercial){
        const long=Math.hypot(pts[0][0]-pts[1][0],pts[0][1]-pts[1][1])>=Math.hypot(pts[1][0]-pts[2][0],pts[1][1]-pts[2][1]);
        const ordered=long ? pts : [...pts.slice(1),pts[0]];
        const eaves=ordered.map(([x,z])=>[x,height,z]);
        const crest=height+clamp(Math.sqrt(area)*.17,.50,2.65);
        const ridge=(a,b)=>[(a[0]+b[0])*.5,crest,(a[2]+b[2])*.5];
        const p=ridge(eaves[0],eaves[3]),q=ridge(eaves[1],eaves[2]);
        finish(eaves[0],eaves[1],p,q,roofing);finish(q,p,eaves[2],eaves[3],roofing.clone().multiplyScalar(.82));
        pos.push(...eaves[0],...eaves[3],...p,...eaves[1],...q,...eaves[2]);tint(colors,color,6);
      }else{
        for(const tri of T.ShapeUtils.triangulateShape(pts.map(([x,z])=>new T.Vector2(x,z)),[])){
          for(const i of tri)pos.push(pts[i][0],height,pts[i][1]);
          tint(colors,roofing,3);
        }
      }
      for(let k=from+1;k<pos.length;k+=3)pos[k]+=base;
    }
    mesh(group,'Mapped building footprints and facades',pos,houseMat,colors);
  }

  /* ---------------- Neighbourhoods ----------------
     The map has every real road but only a few thousand real building footprints, so most
     streets would stand empty. Real neighbourhood streets get a row of Florida ranch homes on
     each side (stucco walls, hip roofs of shingle or barrel tile, garage, driveway, front door,
     windows, mailbox); main roads near towns get shopping plazas with parking lots and signs.
     Lots never sit in water, on another road, or over a real building, and they're the same on
     every ride. Returns a test so trees aren't planted inside them. */
  const towns=(graph.index?.places ?? []).filter(([, , ,kind])=>['city','town','village','suburb','neighbourhood','hamlet'].includes(kind));
  const nearTown=(x,z)=>!graph.index || towns.some(([,px,pz,kind])=>Math.hypot(px-x,pz-z)<(kind==='city' ? 4200 : kind==='town' ? 2600 : 1500));
  const stucco=[0xefe6d2,0xf4f1ea,0xdccfb6,0xcdd6c6,0xebdfb1,0xd2dce2,0xe8d3c4,0xc4bdb2,0xe2d6c6];
  const shingle=[0x5c5e61,0x6f6a64,0x50555b,0x7b6f63,0x6a5d55];
  const plazaColors=[0xc8102e,0x1c4f9c,0x00843d,0xf2a900,0x6d2077,0xe35205,0x0b6e75];
  function neighbourhood(group,tile,bounds,terrain,detail){
    if(granite || graph.uploaded || !tile)return ()=>false;
    const pos=[],colors=[],lots=[];
    const finish=(p,q,r,s,shade)=>{quad(pos,p,q,r,s);tint(colors,shade,6);};
    const busy=Math.min(1,tile.roads.length/34);
    const clearAt=(x,z,pad)=>owned([x,z],bounds) && !terrain.occupied(x,z) && !terrain.proximity(x,z,pad);
    const taken=(x,z,r)=>lots.some(l=>Math.hypot(l.x-x,l.z-z)<l.r+r);
    // A box (walls only) with its front facing direction (fx,fz).
    function walls(cx,cz,fx,fz,w,d,base,h,color){
      const rx=-fz,rz=fx,corner=(u,v)=>[cx+rx*u+fx*v,cz+rz*u+fz*v];
      const c=[corner(-w/2,d/2),corner(w/2,d/2),corner(w/2,-d/2),corner(-w/2,-d/2)];
      for(let i=0;i<4;i++){
        const a=c[i],b=c[(i+1)%4],shade=color.clone().multiplyScalar(i===0 ? 1 : i===2 ? .8 : .9);
        finish([a[0],base,a[1]],[b[0],base,b[1]],[a[0],base+h,a[1]],[b[0],base+h,b[1]],shade);
      }
      return corner;
    }
    function house(cx,cz,fx,fz,seed){
      const w=12+random(seed,3)*5,d=10+random(seed,5)*3,h=2.9+random(seed,7)*.3;
      const r=Math.hypot(w,d)/2;
      const corners=[[-w/2,d/2],[w/2,d/2],[w/2,-d/2],[-w/2,-d/2]].map(([u,v])=>[cx-fz*u+fx*v,cz+fx*u+fz*v]);
      if(taken(cx,cz,r))return false;
      // Check the whole footprint, not just its corners: a road or trail can cut straight through
      // the middle of a 15 m house and miss all four corners.
      for(let i=0;i<=4;i++)for(let j=0;j<=4;j++){
        const u=-w/2+w*i/4,v=-d/2+d*j/4;
        if(!clearAt(cx-fz*u+fx*v,cz+fx*u+fz*v,3))return false;
      }
      const base=Math.min(...corners.map(([x,z])=>groundLevel(x,z)))-.15;
      const wall=new T.Color(stucco[hash(seed,17)%stucco.length]);
      const corner=walls(cx,cz,fx,fz,w,d,base,h+.15,wall);
      // Hip roof with a little overhang: tile (terracotta) on some, shingle on most.
      const tile=random(seed,19)<.22,roofColor=new T.Color(tile ? 0xb0603c : shingle[hash(seed,23)%shingle.length]);
      const o=.55,top=base+h+.15,rise=Math.min(d,w)*.22,ridge=Math.max(0,w/2-d/2);
      const e=[corner(-w/2-o,d/2+o),corner(w/2+o,d/2+o),corner(w/2+o,-d/2-o),corner(-w/2-o,-d/2-o)].map(([x,z])=>[x,top,z]);
      const r1=[...corner(-ridge,0)],r2=[...corner(ridge,0)];
      const p=[r1[0],top+rise,r1[1]],q=[r2[0],top+rise,r2[1]];
      finish(e[0],e[1],p,q,roofColor);
      finish(e[2],e[3],q,p,roofColor.clone().multiplyScalar(.8));
      pos.push(...e[1],...e[2],...q,...e[3],...e[0],...p);tint(colors,roofColor.clone().multiplyScalar(.9),6);
      if(detail){
        // Front: garage door, front door, windows with white trim.
        const at=(u,y,v=d/2+.05)=>{const [x,z]=corner(u,v);return [x,base+y,z];};
        const garage=random(seed,29)<.5 ? 1 : -1,white=new T.Color(0xf2f0ea),glass=new T.Color(0x3b4a52);
        const gu=garage*(w/2-3.3);
        finish(at(gu-2.6,.15),at(gu+2.6,.15),at(gu-2.6,2.45),at(gu+2.6,2.45),white);
        for(let k=1;k<4;k++)finish(at(gu-2.6,.15+k*.57,d/2+.07),at(gu+2.6,.15+k*.57,d/2+.07),at(gu-2.6,.19+k*.57,d/2+.07),at(gu+2.6,.19+k*.57,d/2+.07),new T.Color(0xd8d5cc));
        const du=-garage*.6,doorColor=new T.Color([0x2f4f6f,0x7a2e2e,0x3d5a3d,0x2b2b2b,0xf2f0ea][hash(seed,31)%5]);
        finish(at(du-.5,.15),at(du+.5,.15),at(du-.5,2.25),at(du+.5,2.25),doorColor);
        for(const u of [-garage*2.4,-garage*(w/2-1.6)]){
          finish(at(u-.85,.95),at(u+.85,.95),at(u-.85,2.25),at(u+.85,2.25),white);
          finish(at(u-.7,1.05,d/2+.08),at(u+.7,1.05,d/2+.08),at(u-.7,2.15,d/2+.08),at(u+.7,2.15,d/2+.08),glass);
        }
        // Concrete driveway from the garage to the road, and a mailbox at the curb.
        const [gx,gz]=corner(gu,d/2);
        const reach=lotSetback-1.2;
        const drive=(u,v)=>{const x=gx-fz*u+fx*v,z=gz+fx*u+fz*v;return [x,groundLevel(x,z)+.04,z];};
        finish(drive(-2.7,0),drive(2.7,0),drive(-2.7,reach),drive(2.7,reach),new T.Color(0xc9c6bd));
        const box=drive(garage*-3.6,reach-.3);
        finish([box[0]-.05,box[1],box[2]],[box[0]+.05,box[1],box[2]],[box[0]-.05,box[1]+1,box[2]],[box[0]+.05,box[1]+1,box[2]],new T.Color(0x4a4a4a));
        finish([box[0]-.12,box[1]+.95,box[2]-.25],[box[0]-.12,box[1]+.95,box[2]+.25],[box[0]-.12,box[1]+1.2,box[2]-.25],[box[0]-.12,box[1]+1.2,box[2]+.25],new T.Color(0x222222));
      }
      lots.push({x:cx,z:cz,r});
      return true;
    }
    function plaza(cx,cz,fx,fz,seed,depthToRoad){
      const w=42+random(seed,3)*34,d=18+random(seed,5)*6,h=5.6+random(seed,7)*1.4;
      const corners=[[-w/2,d/2],[w/2,d/2],[w/2,-d/2],[-w/2,-d/2]].map(([u,v])=>[cx-fz*u+fx*v,cz+fx*u+fz*v]);
      if(!corners.every(([x,z])=>clearAt(x,z,3)) || taken(cx,cz,Math.hypot(w,d)/2+depthToRoad*.5))return false;
      for(let i=0;i<=6;i++)for(let j=0;j<=3;j++){
        const u=-w/2+w*i/6,v=-d/2+d*j/3;
        if(!clearAt(cx-fz*u+fx*v,cz+fx*u+fz*v,3))return false;
      }
      // The parking lot in front must be clear of every road too (divided highways have a second
      // carriageway on the far side of the median).
      for(const u of [-w/2,-w/4,0,w/4,w/2])for(const v of [d/2+4,d/2+depthToRoad*.5,d/2+depthToRoad-4]){
        const x=cx-fz*u+fx*v,z=cz+fx*u+fz*v;
        if(terrain.proximity(x,z,.8) || terrain.occupied(x,z))return false;
      }
      const base=Math.min(...corners.map(([x,z])=>groundLevel(x,z)))-.15;
      const corner=walls(cx,cz,fx,fz,w,d,base,h,new T.Color([0xd9cbb0,0xc9b79c,0xe4dccb,0xb9aa94][hash(seed,9)%4]));
      const top=corner(0,0),roof=[corner(-w/2,d/2),corner(w/2,d/2),corner(w/2,-d/2),corner(-w/2,-d/2)].map(([x,z])=>[x,base+h,z]);
      finish(roof[3],roof[2],roof[0],roof[1],new T.Color(0x9a9a96));
      if(detail){
        const at=(u,y,v=d/2+.06)=>{const [x,z]=corner(u,v);return [x,base+y,z];};
        const glass=new T.Color(0x2c3b44),sign=new T.Color(plazaColors[hash(seed,11)%plazaColors.length]);
        finish(at(-w/2+1,.2),at(w/2-1,.2),at(-w/2+1,3),at(w/2-1,3),glass);
        for(let u=-w/2+1;u<=w/2-1;u+=6)finish(at(u-.12,.2,d/2+.08),at(u+.12,.2,d/2+.08),at(u-.12,3,d/2+.08),at(u+.12,3,d/2+.08),new T.Color(0xd9d6cf));
        // Store sign band and an awning line.
        for(let u=-w/2+3;u<w/2-6;u+=12+random(seed+u,13)*6)
          finish(at(u,3.6,d/2+.1),at(u+7,3.6,d/2+.1),at(u,4.6,d/2+.1),at(u+7,4.6,d/2+.1),new T.Color(plazaColors[hash(seed+Math.round(u),15)%plazaColors.length]));
        // Parking lot between the stores and the road, with painted bays.
        const lot=(u,v)=>{const [x,z]=corner(u,v);return [x,groundLevel(x,z)+.035,z];};
        const front=d/2,back=d/2+depthToRoad-3;
        finish(lot(-w/2,front),lot(w/2,front),lot(-w/2,back),lot(w/2,back),new T.Color(0x45474a));
        for(const row of [front+2.5,front+11])for(let u=-w/2+1;u<w/2-1;u+=2.8){
          const a=lot(u,row),b=lot(u+.1,row),c=lot(u,row+5),e=lot(u+.1,row+5);
          for(const p of [a,b,c,e])p[1]+=.01;
          finish(a,b,c,e,new T.Color(0xe8e8e2));
        }
        // Pylon sign at the road.
        const s=lot(w/2-2,back-.5);
        finish([s[0]-.2,s[1],s[2]],[s[0]+.2,s[1],s[2]],[s[0]-.2,s[1]+4.5,s[2]],[s[0]+.2,s[1]+4.5,s[2]],new T.Color(0x6b6b6b));
        const sx=-fz*1.4,sz=fx*1.4;
        finish([s[0]-sx,s[1]+4.2,s[2]-sz],[s[0]+sx,s[1]+4.2,s[2]+sz],[s[0]-sx,s[1]+6.2,s[2]-sz],[s[0]+sx,s[1]+6.2,s[2]+sz],sign);
      }
      lots.push({x:cx,z:cz,r:Math.hypot(w,d)/2});
      return true;
    }
    const lotSetback=9.5;
    for(const seg of tile.roads){
      const road=seg.road;
      if(road.bridge || road.kind==='path' || road.kind==='roundabout' || seg.length<14)continue;
      const dx=(seg.b[0]-seg.a[0])/seg.length,dz=(seg.b[1]-seg.a[1])/seg.length;
      const half=road.width*.5;
      const segSeed=roadTreeSeed(seg);
      if(road.kind==='local'){
        if(random(segSeed,41)>.6+busy*.4)continue;          // some streets are rural or wooded
        if(road.oneWay)continue;                              // ramps and one-way carriageways
        // Stay clear of intersections, where riders cut the corner on a turn.
        for(let t=20;t<seg.length-18;t+=23+random(segSeed+Math.round(t),43)*4)for(const side of [-1,1]){
          const seed=hash(segSeed,Math.round(t)*7+side+9);
          if(random(seed,47)<.14)continue;                    // the odd empty lot
          const nx=dz*side,nz=-dx*side,depth=10+random(seed,5)*3;
          const off=half+lotSetback+depth/2;
          const x=seg.a[0]+dx*t+nx*off,z=seg.a[1]+dz*t+nz*off;
          house(x,z,-nx,-nz,seed);
        }
      }else if(road.kind==='main' && seg.length>60){
        const town=nearTown((seg.a[0]+seg.b[0])/2,(seg.a[1]+seg.b[1])/2);
        for(let t=35;t<seg.length-30;t+=95+random(segSeed+Math.round(t),51)*60)for(const side of [-1,1]){
          const seed=hash(segSeed,Math.round(t)*5+side+3);
          const nx=dz*side,nz=-dx*side;
          if(town && random(seed,53)<.45){
            const depthToRoad=24,d=21,off=half+depthToRoad+d/2;
            plaza(seg.a[0]+dx*t+nx*off,seg.a[1]+dz*t+nz*off,-nx,-nz,seed,depthToRoad);
          }else if(random(seed,55)<.5){
            const off=half+16+6;
            house(seg.a[0]+dx*t+nx*off,seg.a[1]+dz*t+nz*off,-nx,-nz,seed);
          }
        }
      }
    }
    mesh(group,'Neighbourhood houses and plazas',pos,houseMat,colors);
    return (x,z)=>lots.some(l=>Math.abs(l.x-x)<l.r+2 && Math.abs(l.z-z)<l.r+2 && Math.hypot(l.x-x,l.z-z)<l.r+1.5);
  }

  const inBounds=(x,z,[a,b,c,d],pad=0)=>x>=a-pad && x<=c+pad && z>=b-pad && z<=d+pad;
  const inside=earthGraph.inside;
  function distanceToRoad(x,z,item){
    const [a,b]=item.a,[c,d]=item.b;
    const along=clamp(((x-a)*(c-a)+(z-b)*(d-b))/(item.length**2),0,1);
    return Math.hypot(x-(a+(c-a)*along),z-(b+(d-b)*along))-item.road.width*.5;
  }
  function makeTerrain(group,bounds,near,resolution){
    const wet=near.water.filter(feature=>feature.polygon);
    const rivers=near.water.filter(feature=>!feature.polygon && !wet.some(poly=>poly.name===feature.name));
    const waterAt=(x,z)=>wet.some(feature=>inside(x,z,feature)) || rivers.some(feature=>{
      if(!inBounds(x,z,feature.bounds,15))return false;
      for(let i=1;i<feature.points.length;i++){
        const a=feature.points[i-1],b=feature.points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(length>.01 && distanceToRoad(x,z,{a,b,length,road:{width:feature.name==='St. Johns River' ? 28 : 9.5}})<.5)return true;
      }
      return false;
    });
    const occupied=(x,z)=>waterAt(x,z) || near.buildings.some(feature=>inside(x,z,feature));
    const proximity=(x,z,threshold)=>near.roads.some(seg=>Math.min(seg.a[0],seg.b[0])-seg.road.width*.5-threshold<=x &&
      Math.max(seg.a[0],seg.b[0])+seg.road.width*.5+threshold>=x &&
      Math.min(seg.a[1],seg.b[1])-seg.road.width*.5-threshold<=z && Math.max(seg.a[1],seg.b[1])+seg.road.width*.5+threshold>=z &&
      distanceToRoad(x,z,seg)<threshold);
    const height=(x,z)=>{
      const base=groundLevel(x,z);
      if(waterAt(x,z)){
        if(granite && wet.some(feature=>inside(x,z,feature)))return Math.min(22.4,graph.elevation.sample(x,z)-.5);
        return base-(granite ? 1.35 : .44);
      }
      if(proximity(x,z,9) || near.buildings.some(feature=>inBounds(x,z,feature.bounds,3)))return base-.42;
      if(mountain && z<-3900 && x>-6400 && x<4500)return mountain.terrain(x,z)-.55;
      return base+(granite?.relief(x,z) ?? 0)+Math.min(-.045,-.20+(noise(x/26,z/26)-.43)*.58+(noise(x/9.1,z/8.7)-.5)*.14);
    };
    const points=[],tones=[];
    const spacing=cell/resolution;
    for(let j=0;j<=resolution;j++)for(let i=0;i<=resolution;i++){
      const x=bounds[0]+i*spacing,z=bounds[1]+j*spacing;
      const y=!granite && (i===0 || j===0 || i===resolution || j===resolution) ? groundLevel(x,z)-.42 : height(x,z);
      points.push([x,y,z]);
      const hue=.25+noise(x/43,z/41)*.10;
      const tintColor=new T.Color().setRGB(.73+hue*.64,.76+hue*.56,.60+hue*.8);
      if(mountain && y>360){
        const alpine=new T.Color(y>=900 ? 0xecf0f2 : y>=740 ? 0xa8ac8d : 0x90817b);
        tintColor.lerp(alpine,Math.min(1,(y-360)/190));
        if(y>900)tintColor.multiplyScalar(1.19);
      }
      const snowy=snowAt(x,z);
      if(snowy>0)tintColor.lerp(snowColor,snowy*.94);
      tones.push(tintColor.multiplyScalar(.86+.16*noise(x/18,z/23)));
    }
    const positions=[],colors=[],row=resolution+1;
    for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){
      const a=j*row+i,b=a+1,c=a+row,d=c+1;
      for(const k of [a,c,b,b,c,d]){positions.push(...points[k]);tint(colors,tones[k],1);}
    }
    const snowTile=snowAt((bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2)>.3;
    mesh(group,'Earth terrain',positions,snowTile || mountain && points.some(([,y])=>y>370) ? trimMat : groundMat,colors,11);
    return {height,occupied,proximity};
  }

  // Low-detail terrain out to the horizon, so mountains are always on the skyline instead of
  // popping up as the detailed tiles load. Samples are cached so moving only adds a new edge.
  // Cells currently covered by a visible detailed tile. The distant terrain fills every other cell,
  // so there is never a gap while a tile is still being built.
  let vistaHoles=new Set(),vistaHolesVersion=0,vistaBuiltAt=-Infinity;
  function prepareVista(){
    if(vistaKey===vistaHolesVersion)return;
    const extent=50,startX=-extent,startZ=-extent-26,width=extent*2+1;
    const surfaceIndex=vista?.geometry.index.array ?? new Uint16Array((width-1)**2*6);
    let count=0;
    for(let j=0;j<width-1;j++)for(let i=0;i<width-1;i++){
      if(vista && vistaHoles.has((startX+i)+','+(startZ+j)))continue;
      const a=j*width+i,b=a+1,c=a+width,d=c+1;
      surfaceIndex[count++]=a;surfaceIndex[count++]=c;surfaceIndex[count++]=b;
      surfaceIndex[count++]=b;surfaceIndex[count++]=c;surfaceIndex[count++]=d;
    }
    if(!vista){
      const vertices=[],colors=[],uv=[];
      for(let j=0;j<width;j++)for(let i=0;i<width;i++){
        const u=(startX+i)*cell,v=(startZ+j)*cell,y=mountain.terrain(u,v)-9;
        const tone=new T.Color(y>905 ? 0xbfcdd2 : y>695 ? 0x9e9d8d : y>385 ? 0x777268 : 0x788553);
        if(snowAt(u,v)>.4)tone.setHex(0xe6ecef);
        tone.multiplyScalar(.88+.15*noise(u/230,v/245));
        vertices.push(u,y,v);tint(colors,tone,1);uv.push(u/11,v/11);
      }
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geometry.setIndex(new T.BufferAttribute(surfaceIndex,1).setUsage(T.DynamicDrawUsage));
      geometry.computeVertexNormals();
      vista=new T.Mesh(geometry,trimMat);
      vista.name='Granite Summit distant terrain';scene.add(vista);
      // The initial pass uses the full surface to calculate normals.
      prepareVista();
      return;
    }
    vistaKey=vistaHolesVersion;
    vista.geometry.index.needsUpdate=true;
    vista.geometry.setDrawRange(0,count);
  }

  function vegetation(group,roads,bounds,terrain,maxTrees,maxGrass,detail){
    const trunks=[],oaks=[],pines=[],palms=[],grass=[],shadows=[],trees=[],conifers=[];
    const tx=bounds[0],tz=bounds[1],seed=hash(tx,tz),timber=granite && tx<-660;
    const colors=[0x788d4e,0x628745,0x496f3a,0x5e7940,0x7a9950,0x799651,0x3f653b];
    function plant(x,z,i){
      if(trunks.length>=maxTrees || !owned([x,z],bounds) || cityClear(x,z) || terrain.occupied(x,z) || terrain.proximity(x,z,3.3))return;
      const ground=terrain.height(x,z),mountainPines=mountain && ground>110;
      if(mountain && (ground>=895 || ground>670 && hash(i,seed)%4!==0))return;
      const snowy=snowAt(x,z)>.4;
      const type=mountainPines || snowy ? 1 : timber ? (hash(seed,i)%8 ? 1 : 6) : granite ? 1+hash(seed,i)%8 : hash(seed,i)%9;
      const height=(3.1+random(i,seed)*7.3)*(mountain && ground>660 ? .56 : 1),heading=random(seed+3,i)*Math.PI*2;
      const shade=snowy ? [0x2c5a3e,0x234f36,0x3a6a4b][hash(i,seed)%3] : colors[hash(i,seed)%colors.length],dx=random(i,192)*.65-.32,dz=random(94,i)*.53-.25;
      trunks.push([x,ground+height*.32,z,1+height*.1,height*.64,1+height*.1,heading,type===0 ? 0x8a7860 : 0x645741]);
      if(conifersReady && type>0 && type<3)
        conifers.push({x,y:ground,z,h:height*1.35,shade:random(seed+17,i),angle:heading});
      else if(flora)trees.push({x,y:ground-.05,z,seed:random(seed+17,i),variant:hash(seed,i+5)%2,
        kind:type===0 ? 1 : type<3 ? 2 : 0,h:height*(type===0 ? 1.15 : type<3 ? 1.1 : 1.05)});
      if(type===0)palms.push([x,ground+height*.66,z,height*.29,height*.21,height*.29,heading,shade]);
      else if(type<3){
        pines.push([x,ground+height*.60,z,height*.263,height*.62,height*.263,heading,shade]);
        if(detail)pines.push([x,ground+height*.81,z,height*.185,height*.43,height*.185,heading,shade]);
      }else{
        oaks.push([x,ground+height*.68,z,height*.28,height*.24,height*.26,heading,shade]);
        if(detail){
          oaks.push([x+dx+height*.14,ground+height*.65,z+dz,height*.20,height*.185,height*.215,heading,shade]);
          oaks.push([x-dx-height*.14,ground+height*.62,z-dz,height*.23,height*.181,height*.18,heading,shade]);
        }
      }
      if(detail && !terrain.proximity(x,z,2))shadows.push([x+height*.28,ground+.022,z+height*.17,height*.41,1,height*.33,.39]);
    }
    for(const seg of roads){
      if(seg.road.bridge || seg.length<10)continue;
      const seed=roadTreeSeed(seg);
      const [x,z]=section(seg,seg.length*(.27+random(seed,19)*.56));
      const side=seed%2 ? 1 : -1,s=side*(seg.road.width*.5+5.2+random(seed,81)*9);
      plant(x-(seg.b[1]-seg.a[1])*s/seg.length,z+(seg.b[0]-seg.a[0])*s/seg.length,seed);
    }
    for(let i=0;i<maxTrees*5 && trunks.length<maxTrees;i++){
      const x=tx+random(seed,i*2)*cell,z=tz+random(seed,i*2+1)*cell;
      if(noise(x/28,z/32)>.39)plant(x,z,i+1013);
    }
    for(let i=0;i<maxGrass;i++){
      const x=tx+random(i,seed^2135)*cell,z=tz+random(seed^89,i)*cell;
      if(terrain.occupied(x,z)||terrain.proximity(x,z,1.1)||cityClear(x,z))continue;
      if(mountain && terrain.height(x,z)>900)continue;
      if(snowAt(x,z)>.4)continue;
      const size=.26+random(i,185)*.52;
      grass.push([x,terrain.height(x,z),z,size*2,size,size*2,random(i,7)*Math.PI,colors[i%colors.length]]);
    }
    if(flora || conifersReady){
      if(flora && trees.length)group.userData.updateTrees=flora.plant(group,trees);
      if(conifers.length)group.userData.forest=createForest(T,group,forestKey,conifers,noise);
    }else{
      instances(group,'Tree trunk instances',trunkGeometry,plantMat,trunks,true);
      instances(group,'Oak canopy instances',liveOak,plantMat,oaks,true);
      instances(group,'Pine canopy instances',pineGeometry,plantMat,pines,true);
      instances(group,'Palm instances',palmGeometry,plantMat,palms,true);
    }
    instances(group,'Roadside plant instances',grassBlades,plantMat,grass,true);
    instances(group,'Vegetation contact shadows',shadowGeometry,shadeMat,shadows);
  }

  function waterModel(feature){
    const group=new T.Group(),pos=[],edge=[],shores=[];
    const {points,polygon}=feature, bank=new T.Color(0x79875c);
    const heights=points.filter((_,i)=>i%Math.max(1,Math.floor(points.length/18))===0)
      .map(([x,z])=>graph.elevation?.sample(x,z)).filter(Number.isFinite).sort((a,b)=>a-b);
    const level=granite && polygon ? 23.5 : Math.max(0,heights[Math.floor(heights.length*.18)] ?? 0);
    if(polygon){
      for(const tri of T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[]))
        for(const i of tri)pos.push(points[i][0],level-.079,points[i][1]);
      for(let i=0;i<points.length;i++){
        const start=edge.length;strip(edge,points[i],points[(i+1)%points.length],.29,level-.071);
        tint(shores,bank,(edge.length-start)/3);
      }
    }else{
      const radius=feature.name==='St. Johns River' ? 14 : 4.75;
      for(let i=1;i<points.length;i++)strip(pos,points[i-1],points[i],radius,granite ? -.65 : level-.082,0,
        granite ? groundLevel : null);
    }
    mesh(group,'Mapped river or lake',pos,waterMat,null,21);
    mesh(group,'Mapped shore',edge,trimMat,shores);
    waterLayer.add(group);
    return group;
  }

  function around(x,z){
    const features={roads:new Set(),buildings:new Set(),water:new Set()};
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const neighbor=graph.tile(x+i,z+j);
      if(!neighbor)continue;
      for(const type of Object.keys(features))for(const item of neighbor[type])features[type].add(item);
    }
    return Object.fromEntries(Object.entries(features).map(([type,items])=>[type,[...items]]));
  }
  const roadTreeSeed=seg=>hash(hash(Math.round(seg.a[0]*10),Math.round(seg.a[1]*10)),
    hash(Math.round(seg.b[0]*10),Math.round(seg.b[1]*10)));
  function elevationRevision(x,z){
    const revision=graph.elevation?.revisionAt;
    if(!revision)return '';
    return [-24,cell+24].flatMap(i=>[-24,cell+24].map(j=>revision(x*cell+i,z*cell+j))).join(',');
  }
  function revision(x,z){
    const fields=[elevationRevision(x,z)];
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const tile=graph.tile(x+i,z+j);
      fields.push(tile ? tile.roads.length+':'+tile.buildings.length+':'+tile.water.length : '');
    }
    return fields.join('|');
  }
  function build(item){
    const {x,z}=item,tile=graph.tile(x,z);
    const bounds=[x*cell,z*cell,(x+1)*cell,(z+1)*cell];
    const group=new T.Group();group.name='Earth tile '+x+','+z;
    const terrain=makeTerrain(group,bounds,around(x,z),patches);
    if(tile){
      const streetDetail=tile.roads.length<72 && tile.buildings.length<44;
      surface(group,tile.roads,bounds,streetDetail);
      structures(group,tile.buildings,bounds,streetDetail);
      // Houses and plazas along the streets; trees then keep out of those lots.
      const lotAt=neighbourhood(group,tile,bounds,terrain,streetDetail || viewQuality!=='low');
      const occupied=terrain.occupied;
      terrain.occupied=(x,z)=>occupied(x,z) || lotAt(x,z);
    }
    // Denser woods on higher settings: Florida roads run through tree lines, not open lawns.
    const perCell=granite ? treesPerCell : viewQuality==='ultra' ? 64 : viewQuality==='high' ? 44 : viewQuality==='medium' ? 30 : treesPerCell;
    const trees=granite && bounds[0]<-660 ? Math.ceil(treesPerCell*1.5) : perCell;
    const roadside=(tile?.roads ?? []).slice().sort((a,b)=>roadTreeSeed(a)-roadTreeSeed(b));
    vegetation(group,roadside,bounds,terrain,trees,12,true);
    landmarks?.add(group,bounds);
    mountainKit?.add(group,bounds);
    christmasKit?.add(group,bounds);
    group.visible=item.dist<=radius;
    group.userData.revision=item.revision;
    // Initialize instanced foliage before the new cell can replace the old one.
    if(viewPoint){
      group.userData.updateTrees?.(viewPoint,viewQuality);
      if(group.userData.forest){
        group.userData.forestLevel=viewQuality==='ultra' ? 'high' : viewQuality;
        group.userData.forest.quality(group.userData.forestLevel);
        group.userData.forest.update(forestCamera,viewTime);
      }
    }
    const previous=cache.get(item.key);
    if(previous)dispose(previous,root);
    root.add(group);cache.set(item.key,group);builds++;
    showTiles();
    for(const [id,old] of cache){
      if(cache.size<=active.size+40)break;
      if(!active.has(id) && !old.visible){dispose(old,root);cache.delete(id);evictions++;}
    }
  }
  function dispose(group,parent){
    for(const child of group.children){
      if(child.geometry && !shared.has(child.geometry) && !child.userData.sharedGeometry)child.geometry.dispose();
      if(child.isInstancedMesh)child.dispose();
    }
    parent.remove(group);
  }
  let wantedTiles=[],viewPoint=null,viewQuality='medium',viewTime=0;
  function showTiles(){
    const shown=new Set(),cells=new Set();
    for(const item of wantedTiles){
      const group=cache.get(item.key);
      if(group){shown.add(group);cells.add(item.x+','+item.z);}
    }
    for(const group of cache.values())group.visible=shown.has(group);
    const signature=[...cells].sort().join(';');
    if(signature!==showTiles.signature){showTiles.signature=signature;vistaHoles=cells;vistaHolesVersion++;}
  }
  function prepare(x,z){
    const features=new Map(),wanted=[],ahead=[];
    for(let i=-prefetchRadius;i<=prefetchRadius;i++)for(let j=-prefetchRadius;j<=prefetchRadius;j++){
      const dx=x+i,dz=z+j,dist=Math.max(Math.abs(i),Math.abs(j));
      const key=dx+','+dz,item={x:dx,z:dz,dist,key,revision:revision(dx,dz)};
      if(dist>radius){ahead.push(item);continue;}
      wanted.push(item);
      for(const feature of graph.tile(dx,dz)?.water ?? [])features.set(feature.id,feature);
    }
    wantedTiles=wanted;
    active=new Set([...wanted,...ahead].map(item=>item.key));
    waterActive=new Set(features.keys());
    showTiles();
    for(const [id,group] of waterCache)group.visible=waterActive.has(id);
    for(const [id,feature] of features){
      const [x,z]=feature.points[0];
      const stamp=graph.elevation?.revisionAt?.(x,z) ?? '';
      const previous=waterCache.get(id);
      if(previous && (!stamp || stamp===previous.userData.revision))continue;
      const group=waterModel(feature);
      group.userData.revision=stamp;
      waterCache.set(id,group);
      if(previous)dispose(previous,waterLayer);
    }
    queue=[...wanted,...ahead].filter(item=>cache.get(item.key)?.userData.revision!==item.revision).sort((a,b)=>a.dist-b.dist ||
      (a.x-x)**2+(a.z-z)**2-(b.x-x)**2-(b.z-z)**2);
    if(queue[0]?.dist===0)build(queue.shift());
    for(const [id,group] of waterCache){
      if(waterCache.size<=waterActive.size+14)break;
      if(!waterActive.has(id)){dispose(group,waterLayer);waterCache.delete(id);}
    }
  }

  function update(point,quality,ride,time){
    viewPoint=point;viewQuality=quality;viewTime=time;
    forestCamera.set(point.x,point.y,point.z);
    // The big backdrop peaks stay up all the time (they used to switch on at one line on the map).
    if(skyline)skyline.visible=true;
    mountainKit?.update(time,quality);
    const x=Math.floor(point.x/cell),z=Math.floor(point.z/cell);
    // Granite Pass World always draws the distant terrain (it used to appear only high on the summit).
    // Rebuild at most a few times a second while tiles are streaming in.
    const now=performance.now();
    if(mountain && (now-vistaBuiltAt>160 || !vista)){
      const before=vistaKey;
      // A fixed horizon keeps distant ridges in place when graphics settings change.
      prepareVista();
      if(vistaKey!==before)vistaBuiltAt=now;
    }
    if(vista)vista.visible=Boolean(mountain);
    terrainBacking.position.x=point.x;terrainBacking.position.z=point.z;
    // Far ground matches the snow around North Pole Village.
    terrainBacking.material.color.setHex(snowAt(point.x,point.z)>.5 ? 0xe9eef1 : 0x7a884d);
    terrainBacking.visible=!mountain;
    terrainBacking.position.y=point.y-5;
    const version=graph.version+','+(graph.elevation?.version ?? 0);
    const nextKey=x+','+z+','+version;
    if(nextKey!==key){key=nextKey;prepare(x,z);}
    if(flora || conifersReady){
      flora?.update(time);
      const level=quality==='ultra' ? 'high' : quality;
      for(const group of root.children){
        if(!group.visible)continue;
        group.userData.updateTrees?.(point,quality);
        const forest=group.userData.forest;
        if(forest){
          if(group.userData.forestLevel!==level){forest.quality(level);group.userData.forestLevel=level;}
          forest.update(forestCamera,time);
        }
      }
    }
    if(queue.length){
      build(queue.shift());
      if(quality!=='low' && queue[0]?.dist===1)build(queue.shift());
      if(queue.length)queueMicrotask(invalidate);
    }
    if(time-lastRipple>.12 || time<lastRipple){
      rippleMap.offset.set((time*.008)%1,(time*.004)%1);lastRipple=time;
    }
    const edge=ride.edge;
    const next=ride.selected?.edge ?? ride.options.find(option=>option.edge.road.name && option.edge.road.name!==edge.road.name)?.edge;
    const street=next?.road.name;
    const junction=edge.at(edge.length),distance=Math.hypot(junction[0]-point.x,junction[1]-point.z);
    sign.visible=Boolean(street && next.road.name!==edge.road.name && distance<95);
    if(sign.visible){
      const angle=point.yaw;
      sign.position.set(junction[0]+Math.cos(angle)*(point.width/2+1),roadLevel(...junction)+.02,junction[1]-Math.sin(angle)*(point.width/2+1));
      sign.rotation.y=angle;
      if(street!==signKey){
        signKey=street;pen.fillStyle='#216348';pen.fillRect(0,0,384,64);pen.strokeStyle='#f0f1de';pen.lineWidth=4;pen.strokeRect(4,4,376,56);
        pen.fillStyle='#fff';pen.font='bold 29px sans-serif';pen.textAlign='center';pen.textBaseline='middle';pen.fillText(street,192,33,356);
        plaqueTexture.needsUpdate=true;
      }
    }
  }
  function suspend(){
      for(const group of cache.values())dispose(group,root);
      for(const group of waterCache.values())dispose(group,waterLayer);
      cache.clear();waterCache.clear();active.clear();waterActive.clear();queue=[];key='';
      wantedTiles=[];showTiles.signature='';vistaHoles=new Set();vistaHolesVersion++;
  }
  return {
    update,ground:groundLevel,suspend,
    ready(point){
      const x=Math.floor(point.x/cell),z=Math.floor(point.z/cell);
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)if(!cache.has((x+i)+','+(z+j)))return false;
      return true;
    },
    dispose(){
      suspend();scene.remove(root,waterLayer,sign,terrainBacking);
      landmarks?.dispose();
      if(skyline)scene.remove(skyline);
      if(city){scene.remove(city.group);city.group.traverse(child=>child.geometry?.dispose());}
      if(vista){vista.geometry.dispose();scene.remove(vista);}
      mountainKit?.dispose();
      christmasKit?.dispose();
      for(const texture of Object.values(oldRoads))texture.dispose();
      for(const material of [roadMat,groundMat,trimMat,paintMat,buildingMat,houseMat,waterMat,plantMat,shadeMat,poleMat,lampMat,terrainBacking.material,plaque.material])material.dispose();
      for(const geometry of [...shared,terrainBacking.geometry,plaque.geometry,pole.geometry])geometry.dispose();
      for(const map of [roadMap,grassMap,rippleMap,shadowMap,plaqueTexture])map.dispose();
    },
    era,
    diagnostics:()=>({cachedTiles:cache.size,activeTiles:active.size,pendingTiles:queue.length,builds,evictions})
  };
}
