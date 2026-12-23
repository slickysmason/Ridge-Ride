'use strict';

function createCourierVillage(T,scene,ground) {
  const village = new T.Group();
  scene.add(village);
  village.visible = false;
  function surfaceTexture(kind) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d'), tile=ctx.createImageData(256,256);
    const hash=(a,b)=>{
      const n=Math.sin(a*17.813+b*34.177)*17491.216;
      return n-Math.floor(n);
    };
    for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
      let tone=223, row;
      if(kind==='slate') {
        row=Math.floor(y/29);
        const column=Math.floor((x+(row%2)*22)/44);
        tone=192+hash(column,row)*52-(y%29<2 || (x+row%2*22)%44<2 ? 52 : 0);
      } else if(kind==='stone') {
        row=Math.floor(y/47);
        const column=Math.floor((x+row%2*29)/58);
        tone=175+hash(column,row)*65-(y%47<3 || (x+row%2*29)%58<3 ? 48 : 0);
      } else {
        const board=Math.floor(y/33);
        tone=203+hash(board,4)*45+10*Math.sin(y*.57+1.25*Math.sin(x*.035))-(y%33<2?65:0);
      }
      tone+=(hash(x,y)-.5)*19;
      tile.data.set([tone,tone,tone,255],(y*256+x)*4);
    }
    ctx.putImageData(tile,0,0);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  const boards=surfaceTexture('boards'), slate=surfaceTexture('slate'), splitStone=surfaceTexture('stone');
  const mat=(color,map=null,roughness=.91)=>new T.MeshStandardMaterial({color,roughness,map});
  const timber=mat(0x4d3325,boards), trim=mat(0xd6bc92,boards), stone=mat(0x7c7669,splitStone);
  const roof=mat(0x4a5860,slate), teal=mat(0x386c68,boards), panes=mat(0xb7ae86,null,.36);
  const fascia=mat(0x3c3630,boards), stepStone=mat(0x8a8477,splitStone);
  const wallMaterials=[0x7d926d,0x986342,0x66888c,0x8a7568].map(color=>mat(color,boards));
  function box(parent,material,size,x,y,z) {
    const mesh = new T.Mesh(new T.BoxGeometry(...size),material);
    mesh.position.set(x,y,z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function sign(parent,text,color,width,height,x,y,z) {
    const canvas=document.createElement('canvas');
    canvas.width=384;
    canvas.height=96;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=color;
    ctx.fillRect(0,0,384,96);
    ctx.strokeStyle='#eadbbb';
    ctx.lineWidth=4;
    ctx.strokeRect(6,6,372,84);
    ctx.fillStyle='#fff0d4';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='700 32px Segoe UI,sans-serif';
    ctx.fillText(text,192,49,346);
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
    mesh.position.set(x,y,z);
    parent.add(mesh);
  }
  function place(station,lateral) {
    const p=Route.at(Route.distanceAtStation(station));
    const x=p.x+Math.cos(p.yaw)*lateral,z=p.z-Math.sin(p.yaw)*lateral;
    const group=new T.Group();
    group.position.set(x,Math.max(ground(x,-z),p.y-.65),z);
    group.rotation.y=p.yaw+(lateral>0?-.72:.72);
    village.add(group);
    return group;
  }
  function chalet(stop,index,extra=0) {
    const group=place(stop.station+extra,stop.side*(8.7+Math.abs(extra)*.17));
    const wall=wallMaterials[index % wallMaterials.length];
    box(group,stone,[6.5,2.8,4.5],0,-.80,0);
    box(group,wall,[6,2.85,4.2],0,1.68,0).castShadow=true;
    for (const direction of [-1,1]) {
      const panel=box(group,roof,[3.9,.19,5],direction*1.58,3.61,0);
      panel.rotation.z=-direction*.49;
      panel.castShadow=true;
      for(const end of [-2.40,2.40]) {
        const rake=box(group,fascia,[3.9,.22,.075],direction*1.58,3.56,end);
        rake.rotation.z=panel.rotation.z;
      }
    }
    const gables=new T.BufferGeometry();
    gables.setAttribute('position',new T.Float32BufferAttribute([-3,3,2.09,3,3,2.09,0,4.64,2.09,
      3,3,-2.09,-3,3,-2.09,0,4.64,-2.09],3));
    gables.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,.5,.58,1,0,0,0,.5,.58],2));
    gables.computeVertexNormals();
    const gable=new T.Mesh(gables,wall); group.add(gable);
    box(group,trim,[1.07,2.00,.18],0,1.15,2.155);
    box(group,timber,[.87,1.82,.16],0,1.13,2.23);
    box(group,panes,[.39,.53,.035],0,1.58,2.328);
    box(group,fascia,[.048,.052,.065],.28,1.07,2.344);
    box(group,stepStone,[1.42,.16,.69],0,.10,2.47);
    box(group,stepStone,[1.46,.1,.84],0,.011,2.55);
    for(const x of [-2.91,2.91]) {
      box(group,fascia,[.125,2.87,.13],x,1.68,2.10);
    }
    for(const x of [-1.86,1.86]) {
      box(group,trim,[1.26,1.22,.14],x,1.77,2.17);
      box(group,panes,[1.05,1.02,.03],x,1.77,2.25);
      box(group,timber,[.06,1.03,.035],x,1.77,2.28);
      box(group,timber,[1.06,.06,.035],x,1.77,2.28);
      box(group,trim,[1.43,.11,.23],x,1.18,2.22);
      for(const side of [-1,1]) box(group,teal,[.25,1.17,.085],x+side*.78,1.77,2.18);
    }
    box(group,stone,[.67,1.45,.62],1.75,4.05,-.65);
    box(group,fascia,[.81,.105,.74],1.75,4.81,-.65);
    if (!extra) sign(group,stop.name,'#384c40',3.43,.72,0,2.67,2.22);
  }
  const checkpoints=[courierDepot,...courierStops];
  for(let i=0;i<checkpoints.length;i++) {
    const stop=checkpoints[i];
    if (stop.landmark) continue;
    chalet(stop,i);
    if (i < 4) chalet(stop,i,i%2 ? 14 : -14);
  }
  const fork=place(courierFork.prompt+15,5.2);
  box(fork,timber,[.14,2.7,.14],0,1.35,0);
  sign(fork,'HILLSIDE  /  CAVE','#3b5552',3.0,.64,0,2.4,.08);
  const marker=new T.Group();
  const glow=new T.MeshBasicMaterial({color:0xcfff59,transparent:true,opacity:.72});
  const pillar=new T.Mesh(new T.CylinderGeometry(.06,.17,3.4,8),glow);
  pillar.position.y=1.7;
  const diamond=new T.Mesh(new T.OctahedronGeometry(.58),glow);
  diamond.position.y=3.45;
  marker.add(pillar,diamond);
  village.add(marker);
  function update(run,time) {
    village.visible=Boolean(run);
    if (!run) return;
    const stop=run.destination;
    marker.visible=Boolean(stop);
    if (stop) {
      const p=Route.at(Route.distanceAtStation(stop.station));
      const x=p.x+Math.cos(p.yaw)*stop.side*3.9;
      const z=p.z-Math.sin(p.yaw)*stop.side*3.9;
      marker.position.set(x,p.y,z);
      diamond.rotation.y=time*1.55;
      diamond.position.y=3.45+Math.sin(time*2.8)*.18;
    }
  }
  return {village,update};
}

