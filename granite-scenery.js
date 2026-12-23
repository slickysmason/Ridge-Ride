'use strict';

function graniteWorldScenery(T,graph){
  const material=color=>new T.MeshLambertMaterial({color});
  const stone=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true});
  const timber=material(0x775133),slate=material(0x4c5960),cream=material(0xd1c296),red=material(0xa85232);
  const boxGeometry=new T.BoxGeometry(),rockGeometry=new T.DodecahedronGeometry(1);
  const owned=(x,z,b)=>x>=b[0] && x<b[2] && z>=b[1] && z<b[3];
  const elevation=graph.elevation.road;
  const box=(group,x,y,z,w,h,d,mat,yaw=0)=>{
    const mesh=new T.Mesh(boxGeometry,mat);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.y=yaw;group.add(mesh);
  };
  const rocks=[];
  for(let i=0;i<42;i++){
    const z=-410-i*52,x=Route.lateral(-z)+(i%2 ? -1 : 1)*(13+((i*91)%53));
    if(!routeCaves.some(cave=>-z>=cave.start-16 && -z<=cave.end+16 && Math.abs(x-Route.lateral(-z))<20))
      rocks.push([x,z,1.2+(i%7)*.25]);
  }
  for(let i=0;i<130;i++){
    const edge=graph.granite.segments.get(['timber-nw','timber-ne','timber-sw','timber-entry'][i%4]).forward;
    const d=edge.length*((i*97)%251)/251, [x,z]=edge.at(d), [u,v]=edge.at(d+2);
    const yaw=Math.atan2(v-z,u-x),offset=(i%2 ? 1 : -1)*(11+i%15);
    rocks.push([x+Math.sin(yaw)*offset,z-Math.cos(yaw)*offset,.6+(i%9)*.19]);
  }
  function tunnel(group,cave,from,to){
    const count=Math.ceil((to-from)/3),sides=12,position=[],colors=[];
    const dark=new T.Color(0x514844),gray=new T.Color(0x8e8071);
    const point=(s,j,outer)=>{
      const angle=j*Math.PI/sides,dx=Route.lateral(s+.5)-Route.lateral(s-.5),normal=1/Math.hypot(1,dx);
      const ends=Math.max(0,1-Math.min(s-cave.start,cave.end-s)/11);
      const wobble=Math.sin(s*1.45+j*2.41)*(.13+outer*.24);
      const cross=(cave.width+.35+outer*(2.1+ends*2.6)+wobble)*Math.cos(angle);
      const height=(cave.height+outer*(3.4+ends*3)+wobble)*Math.sin(angle);
      return [Route.lateral(s)+cross*normal,Route.elevation(s)+height-.21,-s+cross*dx*normal];
    };
    const quad=(a,b,c,d,tone)=>{
      position.push(...a,...b,...c,...a,...c,...d);
      for(let i=0;i<6;i++)colors.push(tone.r,tone.g,tone.b);
    };
    for(let i=0;i<count;i++){
      const a=from+(to-from)*i/count,b=from+(to-from)*(i+1)/count;
      for(let j=0;j<sides;j++){
        const shade=.64+.37*Math.sin(i*6.1+j*1.34)**2;
        for(const outer of [0,1]){
          const p=point(a,j,outer),q=point(a,j+1,outer),r=point(b,j+1,outer),s=point(b,j,outer);
          quad(p,q,r,s,(outer ? gray : dark).clone().multiplyScalar(shade));
        }
      }
    }
    for(const s of [from,to])if(s===cave.start || s===cave.end){
      for(let j=0;j<sides;j++)quad(point(s,j,0),point(s,j,1),point(s,j+1,1),point(s,j+1,0),gray);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    group.add(new T.Mesh(geometry,stone));
  }
  const landmarks=[
    [-9,375,(group,x,y,z)=>{
      box(group,x,y-.13,z,110,.17,71,cream);
      box(group,x,y+.6,z,5,1.4,5,slate);
      box(group,x,y+1.8,z,2.4,1.2,2.4,cream);
      for(const side of [-1,1])for(const k of [-1,1]){
        box(group,x+side*23,y+.4,z+k*14,5,.2,1.45,timber);
        box(group,x+side*23,y+.19,z+k*14,4,.42,.63,slate);
      }
    }],
    [63,114,(group,x,y,z)=>{
      for(const side of [-1,1])box(group,x+side*8,y+2.9,z,.22,5.8,.22,slate);
      box(group,x,y+5.15,z,16.2,1.0,.12,red);
      for(let i=-3;i<=3;i++)box(group,x+i*2,y+5.15,z,.48,.67,.16,i%2 ? cream : slate);
    }]
  ];
  for(const [angle,lookout] of [[2.31,true],[.35,false],[.73,false]]){
    const x=5220+2330*Math.cos(angle),z=-610+1690*Math.sin(angle),yaw=-angle+Math.PI/2;
    landmarks.push([x-38*Math.cos(angle),z-38*Math.sin(angle),(group,u,y,v)=>{
      box(group,u,y+.32,v,lookout ? 15 : 5,.3,lookout ? 7 : 36,timber,yaw);
      for(const side of [-1,1]){
        const dx=Math.cos(yaw)*side*2,dz=-Math.sin(yaw)*side*2;
        box(group,u+dx,y+.76,v+dz,.16,1.1,lookout ? 6.4 : 34,timber,yaw);
      }
    }]);
  }
  const rockMat=material(0x7b7467);
  return {
    add(group,bounds){
      for(const [x,z,build] of landmarks)if(owned(x,z,bounds))build(group,x,elevation(x,z),z);
      for(const [x,z,size] of rocks)if(owned(x,z,bounds)){
        const rock=new T.Mesh(rockGeometry,rockMat);
        rock.position.set(x,elevation(x,z)+size*.25,z);
        rock.scale.set(size*1.55,size,size*.80);rock.rotation.set(.16,x*.18,.32);
        group.add(rock);
      }
      if(bounds[0]>90 || bounds[2]<=-90)return;
      for(const cave of routeCaves){
        const from=Math.max(-bounds[3],cave.start),to=Math.min(-bounds[1],cave.end);
        if(to-from<.1)continue;
        const z=-(from+to)*.5,x=Route.lateral(-z);
        if(owned(x,z,bounds))tunnel(group,cave,from,to);
      }
    },
    geometries:[boxGeometry,rockGeometry],
    dispose(){for(const mat of [stone,timber,slate,cream,red,rockMat])mat.dispose();}
  };
}
