'use strict';

function createEnterpriseStreet(T, ground) {
  const group = new T.Group();
  group.name = 'Main Street and Enterprise Elementary';
  const materials = {
    brick:new T.MeshStandardMaterial({color:0x93735d,roughness:.9}),
    concrete:new T.MeshStandardMaterial({color:0xcac7b8,roughness:.85}),
    roof:new T.MeshStandardMaterial({color:0x8d979a,roughness:.8}),
    post:new T.MeshStandardMaterial({color:0x8f9a94,roughness:.6}),
    paint:new T.MeshStandardMaterial({color:0xece7d7,roughness:.9})
  };
  const cube = new T.BoxGeometry(1,1,1);
  function box(mat,x,y,z,w,h,d) {
    const mesh = new T.Mesh(cube,materials[mat]);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    group.add(mesh);
    return mesh;
  }
  function sign(w,h,draw) {
    const surface = document.createElement('canvas');
    surface.width = 512;
    surface.height = Math.round(512*h/w);
    const ctx = surface.getContext('2d');
    draw(ctx,surface.width,surface.height);
    const map = new T.CanvasTexture(surface);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return new T.MeshBasicMaterial({map,transparent:true,alphaTest:.5,side:T.FrontSide});
  }
  function face(material,x,y,z,w,h,yaw) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w,h),material);
    mesh.position.set(x,y,z);
    mesh.rotation.y = yaw;
    group.add(mesh);
  }

  const schoolSign = sign(5.8,1.65,(ctx,w,h)=>{
    ctx.fillStyle='#224475'; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#f2f5e8'; ctx.lineWidth=4; ctx.strokeRect(9,9,w-18,h-18);
    ctx.fillStyle='#f2f5e8'; ctx.textAlign='center';
    ctx.font='bold 40px Georgia, serif';
    ctx.fillText('ENTERPRISE',w/2,55);
    ctx.font='bold 28px Arial, sans-serif';
    ctx.fillText('ELEMENTARY SCHOOL',w/2,96);
    ctx.font='bold 15px Arial, sans-serif';
    ctx.fillText('EST. 1888',w/2,123);
  });
  const {x,z}=enterpriseSchool;
  const base=ground(x,z);
  box('brick',x,base+.27,z,.65,.54,6.2);
  face(schoolSign,x-.34,base+1.36,z,5.8,1.65,-Math.PI/2);

  // White covered walkway at the low school buildings on the east side of Main Street.
  const walkX=8692, walkZ=-12864, walkY=ground(walkX,walkZ);
  box('concrete',walkX,walkY+.05,walkZ,4,.16,23);
  const apronX=8677.6, apronZ=-12855;
  box('concrete',apronX,ground(apronX,apronZ)+.14,apronZ,15,.12,5.4);
  box('roof',walkX,walkY+3.05,walkZ,4.25,.24,23);
  for(let i=-2;i<=2;i++) {
    const postZ=walkZ+i*5.2;
    for(const side of [-1,1]) box('concrete',walkX+side*1.64,walkY+1.51,postZ,.20,2.98,.20);
  }

  const stopSign = sign(1,1,(ctx,w)=>{
    ctx.beginPath();
    for(let i=0;i<8;i++) {
      const angle=Math.PI/8+i*Math.PI/4;
      ctx.lineTo(w*.5+Math.cos(angle)*w*.49,w*.5+Math.sin(angle)*w*.49);
    }
    ctx.closePath();
    ctx.fillStyle='#b6282d'; ctx.fill();
    ctx.strokeStyle='#f4ede2'; ctx.lineWidth=13; ctx.stroke();
    ctx.fillStyle='#fff'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.font='900 124px Arial, sans-serif'; ctx.fillText('STOP',w*.5,w*.52,w*.88);
  });
  const allWay = sign(1,.34,(ctx,w,h)=>{
    ctx.fillStyle='#b6282d'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#fff'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.font='bold 98px Arial, sans-serif'; ctx.fillText('ALL WAY',w/2,h/2,w*.91);
  });
  const streetSign = sign(1.65,.36,(ctx,w,h)=>{
    ctx.fillStyle='#305e54'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#fff'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.font='bold 77px Arial, sans-serif'; ctx.fillText('MAIN ST',w/2,h/2);
  });
  const junctionX=8665.7, junctionZ=-12837.2;
  for(const [dx,dz,yaw] of [[5,7,0],[-5,-7,Math.PI],[7,-4,Math.PI/2],[-7,4,-Math.PI/2]]) {
    const px=junctionX+dx, pz=junctionZ+dz, floor=ground(px,pz);
    box('post',px,floor+1.38,pz,.072,2.8,.072);
    const boardX=px+Math.sin(yaw)*.06, boardZ=pz+Math.cos(yaw)*.06;
    face(stopSign,boardX,floor+2.44,boardZ,1,1,yaw);
    face(allWay,boardX,floor+1.77,boardZ,.81,.275,yaw);
    if (yaw===0) face(streetSign,boardX,floor+3.06,boardZ,1.65,.36,yaw);
  }
  for(const [station,side] of [[23021,-1],[23000,1]]) {
    const p=SeminoleRoute.at(station);
    box('paint',p.x+Math.cos(p.yaw)*side*p.width*.25,p.y+.182,p.z-Math.sin(p.yaw)*side*p.width*.25,
      p.width*.48,.018,.32).rotation.y=p.yaw;
  }
  const curb=SeminoleRoute.at(22987);
  for(let lane=-4;lane<=4;lane++) {
    const offset=lane*.71;
    box('paint',curb.x+Math.cos(curb.yaw)*offset,curb.y+.186,
      curb.z-Math.sin(curb.yaw)*offset,.37,.017,2.1).rotation.y=curb.yaw;
  }
  const schoolZone=sign(1.16,1.27,(ctx,w,h)=>{
    ctx.fillStyle='#d8ed68';
    ctx.fillRect(11,11,w-22,h-22);
    ctx.strokeStyle='#273023'; ctx.lineWidth=13; ctx.strokeRect(25,25,w-50,h-50);
    ctx.fillStyle='#273023'; ctx.textAlign='center';
    ctx.font='900 95px Arial, sans-serif'; ctx.fillText('SCHOOL',w/2,h*.37,w*.8);
    ctx.font='bold 56px Arial, sans-serif'; ctx.fillText('CROSSING',w/2,h*.66,w*.79);
  });
  const approach=ReverseSeminoleRoute.at(reverseSeminoleDistance(23056));
  const shoulder=approach.width/2+1.2;
  const signX=approach.x+Math.cos(approach.yaw)*shoulder, signZ=approach.z-Math.sin(approach.yaw)*shoulder;
  const signY=ground(signX,signZ);
  box('post',signX,signY+1.19,signZ,.08,2.52,.08);
  face(schoolZone,signX+Math.sin(approach.yaw)*.06,signY+2.32,
    signZ+Math.cos(approach.yaw)*.06,1.16,1.27,approach.yaw);
  return group;
}
