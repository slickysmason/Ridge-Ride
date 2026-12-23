'use strict';

function createForest(T,scene,renderer,trees,noise) {
  const mix=(a,b,t)=>a+(b-a)*t;
  function seeded(seed) {
    return () => {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed / 4294967296;
    };
  }
  function textureFrom(canvas) {
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
    return texture;
  }
  function textureCanvas(width,height) {
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    return canvas;
  }
  // crown shapes the distant sprite: taper/power decide how fast the canopy narrows upward,
  // spread scales its width. Four different profiles stop the hillsides reading as one cone.
  const variants=[
    {seed:9532, width:.202, branches:5, layers:14, root:.015, color:[43,73,52], tip:[146,171,104],
      crown:{taper:.94, power:.62, spread:.86, rows:52}},
    {seed:1141, width:.239, branches:6, layers:12, root:.017, color:[49,80,64], tip:[128,158,110],
      crown:{taper:.78, power:1.18, spread:1.14, rows:38}},
    {seed:6732, width:.171, branches:5, layers:16, root:.014, color:[59,88,77], tip:[133,160,115],
      crown:{taper:.97, power:.50, spread:.74, rows:58}},
    {seed:3215, width:.247, branches:6, layers:11, root:.016, color:[68,89,51], tip:[164,171,99],
      crown:{taper:.86, power:.92, spread:1.05, rows:44}}
  ];
  function foliageAtlas(variant) {
    const canvas=textureCanvas(512,512);
    const ctx=canvas.getContext('2d');
    const random=seeded(variant.seed);
    const length=462, baseY=488;
    ctx.lineCap='round';
    function stroke(x,y,xx,yy,r,color) {
      ctx.strokeStyle=color;
      ctx.lineWidth=r;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.quadraticCurveTo((x+xx)*.5,(y+yy)*.5+2.1,xx,yy);
      ctx.stroke();
    }
    function tint(y,lit) {
      const t=Math.max(0,Math.min(1,lit + (1-y/512)*.21));
      const gray=(random()-.5)*21;
      return 'rgb('+variant.color.map((c,i)=>Math.round(mix(c,variant.tip[i],t)+gray)).join(',')+')';
    }
    function twig(x,y,xx,yy,crowding) {
      const dx=xx-x,dy=yy-y,az=Math.atan2(dy,dx);
      const n=Math.max(11,Math.ceil(Math.hypot(dx,dy)*crowding));
      stroke(x,y,xx,yy,1.05,'#75634b');
      for (let i=0;i<n;i++) {
        const u=(i+random()*.85)/n;
        const px=x+u*dx, py=y+u*dy;
        for (const side of [-1,1]) {
          const theta=az+side*mix(.35,1.15,random());
          const spread=(4+random()*11)*(1-u*.48);
          const endX=px+Math.cos(theta)*spread,endY=py+Math.sin(theta)*spread;
          const sun=random()*.54-.16+u*.23;
          stroke(px,py,endX,endY,.85+random()*1.10,tint(py,sun));
          if((i+Number(side>0))%4===0)
            stroke(px+(endX-px)*.42,py+(endY-py)*.42,endX,endY,.76,tint(py,sun+.23));
        }
      }
    }
    const skeleton=[];
    for (let i=0;i<27;i++) {
      const t=(i+1)/29;
      const middle=256+13*Math.sin(t*5.2);
      const y=baseY - t*length;
      const fullness=Math.sin(Math.PI*(t*.91+.038))**.72 * (1-t*.29);
      for (const side of [-1,1]) {
        const travel=side*(74+random()*137)*fullness;
        const tipX=middle+travel;
        const tipY=y-(17+random()*37)*Math.sqrt(fullness)+(random()-.52)*18;
        skeleton.push({middle,y,tipX,tipY,side});
      }
    }
    for (const {middle,y,tipX,tipY,side} of skeleton) {
      stroke(middle,y,tipX,tipY,1.85,'#625544');
      for (let j=0;j<11;j++) {
        const u=(j+.3+random()*.4)/11;
        const px=mix(middle,tipX,u),py=mix(y,tipY,u);
        const reach=(1-u*.67)*(15+random()*35);
        for (const tilt of [-1,1]) {
          twig(px,py,px+side*reach*.71,py+tilt*reach*.58,.45);
        }
      }
      twig(middle,y,tipX,tipY,.25);
    }
    twig(256,baseY,245,23,.32);
    return canvas;
  }

  // Textures, materials and tree meshes are built once per renderer and shared by every forest
  // (Granite Pass World creates one small forest per map tile).
  const cached=createForest.cache.get(renderer);
  const {barkMaterial,wind}=cached ?? (()=>{
  const barkCanvas=textureCanvas(256,512);
  const barkCtx=barkCanvas.getContext('2d');
  const bark=barkCtx.createImageData(256,512);
  for(let y=0;y<512;y++){
    for(let x=0;x<256;x++){
      const flakes=noise(x/12 + noise(x/22,y/32)*.61,y/32);
      const rift=Math.abs(Math.sin(x*.19+noise(x/24,y/43)*3.8+noise(x/5,y/95)));
      const grit=noise(x/2.9,y/5.5);
      const lichen=Math.max(0,noise(x/12+.61,y/11)-.58)*60;
      const gray=37+flakes*36+Math.min(1,rift*2.9)*28+grit*19;
      bark.data.set([gray*1.05+lichen*.7,gray*.83+lichen,gray*.69+lichen*.73,255],(y*256+x)*4);
    }
  }
  barkCtx.putImageData(bark,0,0);
  const barkMap=textureFrom(barkCanvas);
  barkMap.wrapS=barkMap.wrapT=T.RepeatWrapping;
  const barkBump=barkMap.clone();
  barkBump.colorSpace=T.NoColorSpace;
  const barkMaterial=new T.MeshStandardMaterial({map:barkMap,bumpMap:barkBump,bumpScale:.12,roughness:.95});
  const wind = {value:0};
    return {barkMaterial,wind};
  })();
  function leafMaterial(map, moving = false) {
    const leaf = new T.MeshStandardMaterial({map, roughness:.91, side:T.DoubleSide, alphaTest:.33, alphaToCoverage:true});
    if (moving) leaf.onBeforeCompile = shader => {
      shader.uniforms.forestWind = wind;
      shader.vertexShader = 'uniform float forestWind;\n' + shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 location = instanceMatrix[3].xz;
          float sway = sin(forestWind * 1.34 + dot(location,vec2(.046,.072)));
          float breeze = sin(forestWind * 2.65 + position.y * 5.7 + location.x * .094);
          transformed.x += (sway * .0041 + breeze * .0013) * position.y * position.y;
          transformed.z += sway * .0027 * position.y * position.y;
        #endif
      `);
    };
    return leaf;
  }

  function builder() {
    const positions=[],uv=[],faces=[];
    return {
      point(x,y,z,u,v) {positions.push(x,y,z);uv.push(u,v);return positions.length/3-1;},
      quad(a,b,c,d) {faces.push(a,b,c,b,d,c);},
      geometry(){
        const data=new T.BufferGeometry();
        data.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        data.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        data.setIndex(faces);
        data.computeVertexNormals();
        return data;
      }
    };
  }
  function tube(parts,points,radii,sides, repeats) {
    const first=points[0],last=points.at(-1);
    const tangent=last.clone().sub(first).normalize();
    const a=new T.Vector3(0,1,0).cross(tangent);
    if(a.lengthSq()<.001) a.set(1,0,0);
    else a.normalize();
    const b=new T.Vector3().crossVectors(tangent,a).normalize();
    let prior=null;
    for (let j=0;j<points.length;j++) {
      const p=points[j], ring=[];
      for(let i=0;i<=sides;i++){
        const angle=i/sides*Math.PI*2;
        const radius=radii[j]*(.91+.12*Math.cos(angle*3+j*.41));
        ring.push(parts.point(p.x+radius*(a.x*Math.cos(angle)+b.x*Math.sin(angle)),
          p.y+radius*(a.y*Math.cos(angle)+b.y*Math.sin(angle)),
          p.z+radius*(a.z*Math.cos(angle)+b.z*Math.sin(angle)),i/sides,j/(points.length-1)*repeats));
      }
      if(prior) for(let i=0;i<sides;i++) parts.quad(prior[i],prior[i+1],ring[i],ring[i+1]);
      prior=ring;
    }
  }
  function buildTree(variant,detailed) {
    const leaves=builder(), wood=builder();
    const random=seeded(variant.seed+4924);
    const bend=(random()-.5)*.071, lean=(random()-.5)*.10;
    const trunkAt=y=>new T.Vector3(bend*y*y,y,lean*y*y*.69);
    const trunkLevels=[-.014,.04,.18,.34,.50,.66,.79,.89,.96,1.005];
    tube(wood,trunkLevels.map(trunkAt),trunkLevels.map(y=>variant.root*Math.max(0,1-Math.max(0,y))**.68+.0003),9,5);
    if(detailed) {
      for(let i=0;i<5;i++){
        const az=random()*Math.PI*2;
        const length=.024+random()*.042;
        tube(wood,[trunkAt(.024),new T.Vector3(Math.cos(az)*length*.48,.009,Math.sin(az)*length*.48),
          new T.Vector3(Math.cos(az)*length,-.012,Math.sin(az)*length)],
          [variant.root*.68,variant.root*.37,.0012],5,1);
      }
    }
    const layers=detailed ? variant.layers : 10;
    function spray(origin,az,length,drop,width,rotate,main = false) {
      const cards=detailed && main ? 2 : 1;
      const dx=Math.cos(az),dz=Math.sin(az);
      for(let k=0;k<cards;k++){
        const tilt=rotate + k*.99;
        const across=new T.Vector3(-dz*Math.cos(tilt),Math.sin(tilt),dx*Math.cos(tilt));
        let previous=null;
        const bands=detailed && main ? 4 : 2;
        for(let j=0;j<=bands;j++){
          const t=j/bands;
          const center=new T.Vector3(origin.x+length*t*dx,origin.y+drop*t - length*.19*Math.sin(t*Math.PI),
            origin.z+length*t*dz);
          const span=width*(1-.20*t);
          const left=center.clone().addScaledVector(across,-span);
          const right=center.clone().addScaledVector(across,span);
          const row=[leaves.point(left.x,left.y,left.z,0,t),leaves.point(right.x,right.y,right.z,1,t)];
          if(previous) leaves.quad(previous[0],previous[1],row[0],row[1]);
          previous=row;
        }
      }
    }
    for(let layer=0;layer<layers;layer++){
      const t=layer/(layers-1);
      const y=.16+t*.79+(random()-.5)*.022;
      const start=trunkAt(y);
      const arms=detailed ? variant.branches+(layer%3===1?1:0) : 5;
      const turn=layer*2.39+random()*.87;
      for(let i=0;i<arms;i++){
        if(detailed && random()<.054) continue;
        const az=turn+i/arms*Math.PI*2+(random()-.5)*.29;
        const length=variant.width*(1-t*.91)**.83*(.78+random()*.45);
        const droop=length*mix(-.31,.56,t)+length*(random()-.48)*.32;
        const tip=new T.Vector3(start.x+Math.cos(az)*length*.78,start.y+droop*.72-length*.07,start.z+Math.sin(az)*length*.78);
        if(detailed && t<.82) tube(wood,[start,start.clone().lerp(tip,.49).add(new T.Vector3(0,-length*.07,0)),tip],
          [length*.033,length*.016,.0009],5,1.8);
        spray(start,az,length,droop,length*(.24+random()*.08),(random()-.45)*1.43,true);
        const offshoots=detailed ? 4 : 2;
        for(let twig=0;twig<offshoots;twig++){
          const split=.24+twig/(offshoots+1)*.73+(random()-.5)*.10;
          const side=twig%2 ? -1 : 1;
          const root=new T.Vector3(start.x+Math.cos(az)*length*split,
            start.y+droop*split-length*.18*Math.sin(split*Math.PI),
            start.z+Math.sin(az)*length*split);
          const shoot=length*(.35+random()*.29)*(1-split*.32);
          const pitch=(random()-.35)*shoot*.49+droop*.24;
          spray(root,az+side*(.50+random()*.71),shoot,pitch,shoot*(.39+random()*.13),
            (random()-.5)*1.72+side*.23);
        }
      }
    }
    const top=trunkAt(.904);
    for(let i=0;i<7;i++) spray(top,i*2.399,.078,.114,.029,.74);
    return {bark:wood.geometry(), leaves:leaves.geometry()};
  }
  function makeDistantTexture(variant,atlas) {
    const random=seeded(variant.seed ^ 0xb397);
    const canvas=textureCanvas(384,640);
    const ctx=canvas.getContext('2d');
    ctx.strokeStyle='#695447';
    ctx.lineWidth=7;
    ctx.beginPath();
    ctx.moveTo(184,627);
    ctx.quadraticCurveTo(200,350,184,25);
    ctx.stroke();
    const crown=variant.crown ?? {taper:.91, power:.87, spread:1, rows:46};
    for(let i=0;i<crown.rows;i++){
      const t=i/crown.rows,y=554-t*510;
      const length=(1-t*crown.taper)**crown.power*(131+random()*50)*variant.width/.22*crown.spread;
      for(const side of [-1,1]){
        ctx.save();
        ctx.translate(192+Math.sin(t*5)*8,y+random()*17);
        ctx.rotate(side*mix(-1.85,-.56,t)+(random()-.5)*.42);
        ctx.drawImage(atlas,-length*.27,-length,length*.54,length);
        ctx.restore();
      }
    }
    ctx.drawImage(atlas,174,7,36,101);
    return textureFrom(canvas);
  }
  function impostor(widthRatio,height) {
    const mesh=builder(), halfWidth=widthRatio*.5;
    mesh.quad(mesh.point(-halfWidth,0,0,0,0),mesh.point(halfWidth,0,0,1,0),
      mesh.point(-halfWidth,height,0,0,1),mesh.point(halfWidth,height,0,1,1));
    return mesh.geometry();
  }
  function distantLeaves(texture) {
    const leaves=leafMaterial(texture);
    leaves.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
        vec4 mvPosition = modelViewMatrix * instanceMatrix[3];
        mvPosition += modelViewMatrix * vec4(0., position.y * length(instanceMatrix[1].xyz), 0., 0.);
        mvPosition.x += position.x * length(instanceMatrix[0].xyz);
        gl_Position = projectionMatrix * mvPosition;
      `);
    };
    return leaves;
  }
  const shared=cached?.variants ?? variants.map(variant=>{
    const atlas=foliageAtlas(variant);
    const canopy=leafMaterial(textureFrom(atlas),true);
    const detail=buildTree(variant,true),middle=buildTree(variant,false);
    detail.leaves.computeBoundingBox();
    detail.bark.computeBoundingBox();
    const height=Math.max(detail.leaves.boundingBox.max.y,detail.bark.boundingBox.max.y);
    return {detail,middle,canopy,impostor:impostor(.41*variant.width/.22,height),
      distantMaterial:distantLeaves(makeDistantTexture(variant,atlas))};
  });
  if(!cached)createForest.cache.set(renderer,{barkMaterial,wind,variants:shared});
  const groups=shared.map(assets=>({...assets,trees:[],shown:new Map()}));
  trees.forEach((tree,i)=>groups[(i+Math.floor(tree.shade*7))%groups.length].trees.push(tree));
  const dummy=new T.Object3D();
  const hidden=new T.Matrix4().makeTranslation(0,-10000,0);
  const color=new T.Color();
  // Per-tree tint multiplies the shared foliage atlas, so a wider palette gives the canopy
  // tonal depth (blue-green → olive → sunlit) instead of one flat green mass.
  const colors=[new T.Color(0x93ac8c),new T.Color(0xc2cda2),new T.Color(0xe2ecd2)];
  const highCapacity=64, midCapacity=156;
  // Soft ground-contact blobs: without them the near trees read as stickers on the terrain,
  // because the sun shadow map only covers a small area around the rider.
  const blobTexture=(()=>{
    const canvas=textureCanvas(64,64), ctx=canvas.getContext('2d');
    const gradient=ctx.createRadialGradient(32,32,2,32,32,31);
    gradient.addColorStop(0,'rgba(0,0,0,.66)');
    gradient.addColorStop(.5,'rgba(0,0,0,.30)');
    gradient.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,64,64);
    return new T.CanvasTexture(canvas);
  })();
  const blobMaterial=new T.MeshBasicMaterial({map:blobTexture,transparent:true,opacity:.4,depthWrite:false,
    color:0x0b1409,polygonOffset:true,polygonOffsetFactor:-2});
  const blobMesh=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),blobMaterial,highCapacity+midCapacity);
  blobMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  blobMesh.count=0;
  blobMesh.frustumCulled=false;
  blobMesh.renderOrder=1;
  scene.add(blobMesh);
  const blobDummy=new T.Object3D();
  function applyTree(tree) {
    const wide=.83+.35*tree.shade;
    dummy.position.set(tree.x,tree.y-.14,tree.z);
    dummy.rotation.set(.017*Math.sin(tree.angle),tree.angle,.022*Math.cos(tree.angle));
    dummy.scale.set(tree.h*wide,tree.h,tree.h*wide);
    dummy.updateMatrix();
    const shade=Math.min(1,Math.max(0,tree.shade));
    color.copy(colors[0]).lerp(colors[1],Math.min(1,shade*2));
    if(shade>.5) color.lerp(colors[2],(shade-.5)*1.15);
  }
  function batch(geometry,material,capacity,dynamic) {
    const group=new T.InstancedMesh(geometry,material,Math.max(1,capacity));
    group.userData.sharedGeometry=true;
    group.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if(dynamic) {group.count=0;group.frustumCulled=false;}
    group.receiveShadow=true;
    scene.add(group);
    return group;
  }
  for(const group of groups) {
    group.far=batch(group.impostor,group.distantMaterial,group.trees.length,false);
    group.far.count=group.trees.length;
    group.far.receiveShadow=false;
    group.nearLeaves=batch(group.detail.leaves,group.canopy,highCapacity,true);
    group.nearWood=batch(group.detail.bark,barkMaterial,highCapacity,true);
    group.midLeaves=batch(group.middle.leaves,group.canopy,midCapacity,true);
    group.midWood=batch(group.middle.bark,barkMaterial,midCapacity,true);
    group.nearLeaves.receiveShadow=false;
    group.midLeaves.receiveShadow=false;
    group.trees.forEach((tree,i)=> {
      applyTree(tree);
      group.far.setMatrixAt(i,dummy.matrix);
      group.far.setColorAt(i,color);
    });
    group.far.computeBoundingSphere();
  }
  const levels={
    high:{cap:62,middle:150,near:115,mid:230,shadow:true},
    medium:{cap:34,middle:78,near:76,mid:150,shadow:false},
    low:{cap:12,middle:28,near:44,mid:88,shadow:false}
  };
  let detail=levels.high;
  const last=new T.Vector3(Infinity,Infinity,Infinity);
  function quality(level) {
    detail=levels[level];
    last.set(Infinity,Infinity,Infinity);
    for(const group of groups) {
      group.far.castShadow=false;
      group.nearLeaves.castShadow=detail.shadow;
      group.nearWood.castShadow=detail.shadow;
    }
  }
  function update(camera,time) {
    wind.value=time;
    if(last.distanceToSquared(camera)<16) return;
    last.copy(camera);
    const candidates=[];
    for(const group of groups){
      group.trees.forEach((tree,i)=>{
        const d=(camera.x-tree.x)**2+(camera.z-tree.z)**2;
        if(d<=detail.mid**2) candidates.push({group,tree,i,d});
      });
    }
    candidates.sort((a,b)=>a.d-b.d);
    const near=candidates.filter(entry=>entry.d<=detail.near**2).slice(0,detail.cap);
    const former=new Set(near);
    const mid=candidates.filter(entry=>!former.has(entry)).slice(0,detail.middle);
    for(const group of groups){
      for(const [i,tree] of group.shown){
        applyTree(tree);
        group.far.setMatrixAt(i,dummy.matrix);
      }
      group.shown.clear();
      group.nearLeaves.count=group.nearWood.count=0;
      group.midLeaves.count=group.midWood.count=0;
      blobMesh.count=0;
    }
    function populate(list,nearby){
      for(const {group,tree,i} of list){
        const foliage=nearby?group.nearLeaves:group.midLeaves;
        const timber=nearby?group.nearWood:group.midWood;
        const index=foliage.count++;
        timber.count++;
        applyTree(tree);
        foliage.setMatrixAt(index,dummy.matrix);
        foliage.setColorAt(index,color);
        timber.setMatrixAt(index,dummy.matrix);
        timber.setColorAt(index,color);
        group.far.setMatrixAt(i,hidden);
        group.shown.set(i,tree);
        const blob=blobMesh.count++;
        blobDummy.position.set(tree.x,tree.y-.11,tree.z);
        blobDummy.scale.setScalar(tree.h*(nearby ? .6 : .48));
        blobDummy.updateMatrix();
        blobMesh.setMatrixAt(blob,blobDummy.matrix);
      }
    }
    populate(near,true);
    populate(mid,false);
    for(const group of groups){
      for(const mesh of [group.far,group.nearLeaves,group.nearWood,group.midLeaves,group.midWood]){
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
      }
    }
  }
  return {quality,update};
}


createForest.cache=new WeakMap();
