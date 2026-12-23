'use strict';

function graniteMountainScenery(T,graph){
  const {mountain,place}=graph.granite,{climb}=mountain;
  const box=new T.BoxGeometry(),dome=new T.SphereGeometry(1,14,7,0,Math.PI*2,0,Math.PI/2);
  const cone=new T.ConeGeometry(1,1,7),panel=new T.PlaneGeometry(),crag=new T.DodecahedronGeometry(1);
  const material=(color,more={})=>new T.MeshLambertMaterial({color,...more});
  const snow=material(0xeaf4f7),stone=material(0x6b6560),granite=material(0x817a74),steel=material(0x243f52),
    lodge=material(0x604638),trim=material(0xb7d2d5);
  const shell=material(0x72665c,{side:T.DoubleSide,vertexColors:true});
  const owned=(x,z,b)=>x>=b[0] && x<b[2] && z>=b[1] && z<b[3];
  const signs=[],plates=new Map(),sites=[];
  function shape(group,geometry,mat,x,y,z,w,h,d,yaw=0){
    const mesh=new T.Mesh(geometry,mat);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.y=yaw;group.add(mesh);
    return mesh;
  }
  function plaque(text,accent){
    if(plates.has(text))return plates.get(text);
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#132b38';ctx.fillRect(0,0,256,64);
    ctx.strokeStyle=accent;ctx.lineWidth=5;ctx.strokeRect(3,3,250,58);
    ctx.fillStyle='#f6faeb';ctx.font='bold 28px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,128,32,237);
    const map=new T.CanvasTexture(canvas),board=new T.MeshBasicMaterial({map,side:T.DoubleSide});
    if(T.SRGBColorSpace)map.colorSpace=T.SRGBColorSpace;
    plates.set(text,board);return board;
  }
  function sign(edge,at,text,banner=false){
    const [x,z]=edge.at(at),a=edge.at(at<=2 ? at : at-2),b=edge.at(at>=edge.length-2 ? at : at+2);
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    const nx=-dz/len,nz=dx/len,side=banner ? 0 : 5.15;
    signs.push({x:x+nx*side,z:z+nz*side,y:mountain.along(edge,at),nx,nz,angle:Math.atan2(-nz,nx),text,banner});
  }
  sign(climb.edge,12,'GRANITE ASCENT · START',true);
  sign(climb.edge,climb.length,'GRANITE SUMMIT · KOM',true);
  climb.bends.forEach((at,i)=>sign(climb.edge,at,'SWITCHBACK '+(i+1)+' / 21'));
  sign(mountain.roads.get('eagle-upper').edge,100,'EAGLE’S DESCENT');
  sign(mountain.roads.get('thunder-bridge').edge,22,'THUNDER FALLS');
  const summitY=climb.summit,maxHeightFeet=Math.round(summitY*3.280839895);
  sites.push([place.summit[0]+24,place.summit[1]-22,(group,x,z)=>{
    shape(group,box,stone,x,summitY+1.5,z,29,3,24);
    shape(group,box,steel,x,summitY+4.5,z,21,4,17);
    shape(group,dome,snow,x,summitY+6.5,z,8.6,6.9,8.6);
    shape(group,box,steel,x,summitY+10.5,z+4.69,1.25,5.7,1.1);
    shape(group,panel,plaque('SUMMIT '+maxHeightFeet.toLocaleString('en-US')+' FT','#8bdbe3'),x+10.55,summitY+4,z,9,2.25,1,Math.PI/2);
  }]);
  sites.push([place.summit[0]+10,place.summit[1]+18,(group,x,z)=>{
    shape(group,box,lodge,x,summitY+2,z,18,4,12);
    for(const side of [-1,1]){
      const roof=shape(group,box,snow,x,summitY+4.4,z+side*3.2,19,.45,7.4);
      roof.rotation.x=side*.25;
      shape(group,box,trim,x+side*4,summitY+2.2,z+6.1,2.7,1.5,.18);
    }
    shape(group,box,stone,x-5,summitY+5.3,z,1.5,3,1.35);
  }]);
  for(const [key,offset] of [['eagleRidge',-9],['eagleTurn',10],['summit',-29]]){
    const [a,z]=place[key],x=a+offset,y=mountain.terrain(x,z);
    sites.push([x,z,(group,u,v)=>{
      shape(group,box,granite,u,y-.12,v,12,.55,8);
      shape(group,box,steel,u,y+.85,v-3.8,12,.15,.2);
      for(const dx of [-5,0,5])shape(group,box,steel,u+dx,y+.36,v-3.8,.18,1.05,.18);
    }]);
  }

  const [fallX,fallZ]=[2584,-4027];
  const fall=new T.CanvasTexture((()=>{
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#a4d3dd';ctx.fillRect(0,0,32,128);
    for(let i=0;i<32;i++){
      ctx.fillStyle=i%3 ? '#ecf9f9b3' : '#679eaf';
      ctx.fillRect(i,(i*31)%94,1,14+(i*13)%81);
    }
    return canvas;
  })());
  fall.wrapT=T.RepeatWrapping;fall.repeat.y=2.4;
  const water=new T.MeshBasicMaterial({map:fall,side:T.DoubleSide,transparent:true,opacity:.85,depthWrite:false});
  sites.push([fallX,fallZ,(group,x,z)=>{
    const bridge=mountain.roads.get('thunder-bridge').edge;
    const base=mountain.along(bridge,bridge.length/2);
    for(let i=0;i<6;i++){
      const u=x-18+i*7,v=z+5+i*.8,top=base+48+(i%3)*4;
      const floor=Math.min(base-22,mountain.terrain(u,v)-15);
      const cliff=shape(group,crag,i%2 ? stone : granite,u,(top+floor)/2,v,10,(top-floor)*.58,11,.26+i*.22);
      cliff.rotation.z=(i%3-1)*.09;
    }
    const pool=Math.min(base-6,mountain.terrain(x,z-7)),top=base+39;
    shape(group,panel,water,x,(top+pool)/2,z-7,11,top-pool,1,.60);
    shape(group,panel,water,x+3,(top+pool-4)/2,z-8.1,5,top-pool-4,1,.70);
  }]);
  const peaks=[[-6970,-5000,315,560],[-5770,-7420,450,680],[-4140,-7580,510,760],
    [-2670,-7800,650,840],[-995,-7610,810,850],[670,-7940,720,800],[2300,-7650,540,670],[4030,-6910,420,560]];
  function skyline(group){
    for(const [x,z,h,w] of peaks){
      const distance=mountain.terrain(x,z), y=distance-100;
      shape(group,cone,granite,x,y+h*.24,z,w,h*1.52,w,.22);
      shape(group,cone,snow,x,y+h*.76,z,w*.46,h*.51,w*.46,.22);
    }
  }
  const tunnel=mountain.roads.get('thunder-tunnel').edge;
  const [tunnelX,tunnelZ]=tunnel.at(tunnel.length/2);
  function cave(group){
    const vertices=[],colors=[];
    const [a,b]=[tunnel.at(0),tunnel.at(tunnel.length)],dx=(b[0]-a[0])/tunnel.length,dz=(b[1]-a[1])/tunnel.length;
    function point(at,j,outer){
      const [x,z]=tunnel.at(at),theta=j*Math.PI/12,h=mountain.along(tunnel,at);
      const bulge=outer ? 2.9+.22*Math.sin(j*5+at*.07) : 0, width=(5.15+bulge)*Math.cos(theta);
      return [x-dz*width,h+(5.7+bulge)*Math.sin(theta)-.2,z+dx*width];
    }
    function quad(a,b,c,d,shade){
      vertices.push(...a,...b,...c,...a,...c,...d);
      for(let i=0;i<6;i++)colors.push(shade,shade*.94,shade*.89);
    }
    for(let i=0;i<29;i++)for(let j=0;j<12;j++)for(const outer of [0,1]){
      const a=i*tunnel.length/29,b=(i+1)*tunnel.length/29;
      quad(point(a,j,outer),point(a,j+1,outer),point(b,j+1,outer),point(b,j,outer),
        (outer ? .7 : .43)+.10*Math.sin(i*4+j*5));
    }
    for(const end of [0,tunnel.length])for(let j=0;j<12;j++)
      quad(point(end,j,0),point(end,j+1,0),point(end,j+1,1),point(end,j,1),.74);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    group.add(new T.Mesh(geometry,shell));
  }
  return {
    geometries:[box,dome,cone,panel,crag],skyline,
    add(group,bounds){
      if(bounds[1]>-2850)return;
      for(const data of signs){
        const {x,y,z,nx,nz,text,banner,angle}=data;
        if(!owned(x,z,bounds))continue;
        const height=banner ? 5.4 : 1.85;
        for(const offset of banner ? [-5.3,5.3] : [0]){
          shape(group,box,steel,x+nx*offset,y+height/2,z+nz*offset,.16,height,.16);
        }
        shape(group,panel,plaque(text,banner ? '#d3f372' : '#74cfd9'),x,y+height-.18,z,banner ? 10.55 : 2.9,banner ? 1.29 : .72,1,angle);
      }
      for(const [x,z,build] of sites)if(owned(x,z,bounds))build(group,x,z);
      if(owned(tunnelX,tunnelZ,bounds))cave(group);
    },
    update(time,quality){if(quality!=='low')fall.offset.y=-(time*.34)%1;},
    dispose(){
      for(const mat of [snow,stone,granite,steel,lodge,trim,shell,water])mat.dispose();
      fall.dispose();
      for(const plate of plates.values()){plate.map.dispose();plate.dispose();}
    }
  };
}
