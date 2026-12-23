'use strict';

function onElCheapoLot(x,z,padding=0) {
  return x > elCheapoStation.x-24-padding && x < elCheapoStation.x+21+padding
    && z > elCheapoStation.z-14-padding && z < elCheapoStation.z+32+padding;
}

function createElCheapo(T,ground) {
  const station = new T.Group();
  station.name = 'El Cheapo, Osteen';
  const {x,z} = elCheapoStation;
  const lotY = ground(x,z)+.16;
  station.position.set(x,lotY,z);
  const solid = color => new T.MeshStandardMaterial({color,roughness:.83});
  const red = solid(0xb3202c), trim = solid(0xe04743), cream = solid(0xe1d0b1);
  const steel = solid(0xaeb6b2), dark = solid(0x34393b), concrete = solid(0x99928a);
  const white = solid(0xf0e7cc), yellow = solid(0xe5b13a), rubber = solid(0x17191a);
  const parts = new Map(), signTextures = new Map();

  function box(material,w,h,d,dx,y,dz) {
    const piece = {w,h,d,dx,y,dz};
    if (!parts.has(material)) parts.set(material,[]);
    parts.get(material).push(piece);
  }

  function sign(title, subtitle, w, h, dx, y, dz, yaw=0) {
    const key = title+'\n'+subtitle;
    if (!signTextures.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 160;
      const ctx = canvas.getContext('2d');
      const enamel = ctx.createLinearGradient(0,0,0,160);
      enamel.addColorStop(0,'#ca2632'); enamel.addColorStop(1,'#971924');
      ctx.fillStyle = enamel; ctx.fillRect(0,0,512,160);
      ctx.strokeStyle = '#fae4ac'; ctx.lineWidth = 3; ctx.strokeRect(8,8,496,144);
      ctx.fillStyle = '#fff3cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'italic 900 72px Arial, sans-serif';
      ctx.fillText(title,256,subtitle ? 64 : 84,450);
      if (subtitle) {
        ctx.font = 'bold 26px Arial, sans-serif';
        ctx.fillText(subtitle,256,121,450);
      }
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      signTextures.set(key,new T.MeshBasicMaterial({map}));
    }
    const face = new T.Mesh(new T.PlaneGeometry(w,h),signTextures.get(key));
    face.rotation.y = yaw;
    face.position.set(dx,y,dz);
    station.add(face);
  }

  // Drape the pavement through the lot so the apron follows the terrain.
  const paving = new T.PlaneGeometry(44,45,12,12);
  paving.rotateX(-Math.PI/2);
  paving.translate(-1.5,0,9);
  const vertices = paving.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    vertices.setY(i,ground(x+vertices.getX(i),z+vertices.getZ(i))-lotY+.17);
  }
  paving.computeVertexNormals();
  const apron=document.createElement('canvas');
  apron.width=apron.height=512;
  const apronPaint=apron.getContext('2d');
  apronPaint.fillStyle='#a09a90';
  apronPaint.fillRect(0,0,512,512);
  let salt=71;
  const grain=()=>(salt=(Math.imul(salt,1664525)+1013904223)>>>0)/4294967296;
  for(let i=0;i<9000;i++) {
    apronPaint.fillStyle=i%3===0 ? '#ded2bd70' : '#554d493d';
    apronPaint.fillRect(grain()*512,grain()*512,1+grain()*2,1+grain()*2);
  }
  for (let i=64;i<512;i+=64) {
    apronPaint.fillStyle='#665f58a0';
    apronPaint.fillRect(i,0,1.5,512);
    apronPaint.fillRect(0,i,512,1.5);
  }
  for(let i=0;i<27;i++) {
    const u=grain()*512,v=grain()*512, radius=5+grain()*17;
    const oil=apronPaint.createRadialGradient(u,v,1,u,v,radius);
    oil.addColorStop(0,'#4036358c');
    oil.addColorStop(1,'#40363500');
    apronPaint.fillStyle=oil;
    apronPaint.fillRect(u-radius,v-radius,radius*2,radius*2);
  }
  const apronMap=new T.CanvasTexture(apron);
  apronMap.colorSpace=T.SRGBColorSpace;
  apronMap.anisotropy=4;
  station.add(new T.Mesh(paving,new T.MeshStandardMaterial({map:apronMap,roughness:.94})));

  // Single-story shop, fascia, glazing, and the covered fuel islands.
  box(cream,25,4.3,13,-4,2.15,-4);
  box(concrete,27,.32,3,-4,.24,3.4);
  box(dark,25.8,.24,13.7,-4,4.45,-4);
  box(red,25.7,1.38,.28,-4,3.94,2.61);
  box(trim,25.7,.11,.34,-4,3.26,2.63);
  box(steel,3.7,.93,2,-9,4.98,-6);
  box(dark,3.1,.05,1.65,-9,5.47,-6);
  const glass = new T.MeshStandardMaterial({color:0x365053,emissive:0x20383a,emissiveIntensity:.4,roughness:.29});
  for (const dx of [-14,-11,-8,-1,2,5]) {
    box(steel,2.41,1.93,.14,dx,1.9,2.55);
    box(glass,2.23,1.74,.08,dx,1.9,2.65);
    box(steel,.052,1.75,.10,dx,1.9,2.69);
  }
  box(steel,2.2,2.77,.15,-4.5,1.46,2.56);
  box(glass,1.96,2.55,.09,-4.5,1.46,2.66);
  box(steel,.07,2.58,.12,-4.5,1.46,2.71);
  box(steel,.9,.06,.11,-4.5,1.25,2.75);
  for (const dx of [-15.8,7.1]) box(red,.45,3.36,.24,dx,1.87,2.65);
  sign('EL CHEAPO','FOOD  •  FUEL',9.5,1.26,-4.2,3.96,2.77);

  box(white,26,.32,12,-4,4.71,16);
  box(red,26.3,.79,.33,-4,4.65,22.12);
  box(red,26.3,.79,.33,-4,4.65,9.88);
  for (const dx of [-17.05,9.05]) box(red,.34,.79,12.2,dx,4.65,16);
  for (const dx of [-13,5]) {
    const y = ground(x+dx,z+16)-lotY;
    box(concrete,3.6,.24,6,dx,y+.13,16);
    box(white,.48,4.5,.48,dx,y+2.47,16);
    for (const dz of [14,18]) {
      box(red,.94,1.52,.60,dx,y+1.03,dz);
      box(dark,.75,.53,.64,dx,y+1.35,dz);
      box(glass,.41,.16,.66,dx,y+1.37,dz);
      box(rubber,.11,.61,.16,dx+.53,y+.87,dz);
      box(yellow,.15,.77,.15,dx+.88,y+.53,dz);
    }
    box(white,1.6,.04,.4,dx,4.51,18.8);
  }
  sign('EL CHEAPO','',7.6,.66,-4,4.66,22.31);
  sign('EL CHEAPO','',7.6,.66,-4,4.66,9.69,Math.PI);

  // Curb markings, rider gathering spot, and two-sided roadside sign.
  for (const dx of [-15,-12,-9,-6,1,4,7]) {
    const dz=6.6;
    box(white,.09,.035,3.2,dx,ground(x+dx,z+dz)-lotY+.2,dz);
  }
  for (const dx of [10,10.7,11.4,12.1]) {
    const y = ground(x+dx,z+5.7)-lotY;
    box(steel,.07,.82,.07,dx,y+.53,5.1);
    box(steel,.07,.82,.07,dx,y+.53,6.3);
    box(steel,.07,.07,1.27,dx,y+.96,5.7);
  }
  const pylonX = 12, pylonZ = 25;
  const pylonY = ground(x+pylonX,z+pylonZ)-lotY;
  box(dark,.39,4.45,.47,pylonX,pylonY+2.22,pylonZ);
  box(red,4.5,1.65,.3,pylonX,pylonY+4.9,pylonZ);
  box(dark,4.2,.88,.32,pylonX,pylonY+3.6,pylonZ);
  sign('EL CHEAPO','CYCLIST SAG',4.4,1.54,pylonX,pylonY+4.9,pylonZ+.17);
  sign('EL CHEAPO','CYCLIST SAG',4.4,1.54,pylonX,pylonY+4.9,pylonZ-.17,Math.PI);

  for (const [offset,yaw] of [[-12,-Math.PI/2],[14,Math.PI/2]]) {
    const point = SeminoleRoute.at(elCheapoSagDistance+offset);
    const dx = point.x-x, dz = point.z-z-5.8, y = ground(x+dx,z+dz)-lotY;
    box(dark,.11,2.75,.11,dx,y+1.38,dz);
    box(red,.16,1.28,3,dx,y+2.84,dz);
    sign('EL CHEAPO','SAG STOP',2.95,1.2,dx+Math.sin(yaw)*.09,y+2.84,dz,yaw);
  }

  // Batch the static details by material to keep the landmark cheap to draw.
  const cube = new T.BoxGeometry(1,1,1), transform = new T.Object3D();
  for (const [material,items] of parts) {
    const group = new T.InstancedMesh(cube,material,items.length);
    items.forEach(({w,h,d,dx,y,dz},i) => {
      transform.position.set(dx,y,dz);
      transform.scale.set(w,h,d);
      transform.updateMatrix();
      group.setMatrixAt(i,transform.matrix);
    });
    station.add(group);
  }
  return station;
}
