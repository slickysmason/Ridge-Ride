'use strict';

const seminoleStops = [
  {name:'Lake Monroe bridge',distance:seminoleData.bridges[1][0]+263},
  {name:'St. Johns River · SR 415',distance:seminoleData.bridges.at(-1)[0]+315},
  {name:'Enterprise oak canopy',distance:28450},
  {name:'Lake Monroe shoreline',distance:25255},
  {name:'Enterprise Elementary',distance:23036},
  {name:'Back to start',distance:null}
];

function createSeminoleScenery(T,scene,roadTexture,invalidate=()=>{}) {
  const {chunks,track,stride,bridges} = seminoleData;
  const [tx0,tz0,tx1,tz1,cols,rows,packed] = seminoleData.terrain;
  const bytes=atob(packed);
  const dem=new Int16Array(cols*rows);
  for(let i=0;i<dem.length;i++) dem[i]=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
  const cell = 52, routeCells = new Map();
  const key = (i,j) => i+','+j;
  for (let i=0; i<track.length-1; i++) {
    const a=track[i], b=track[i+1];
    const segment={a,b,station:i*stride,dx:b[0]-a[0],dz:b[1]-a[1]};
    segment.span=segment.dx**2+segment.dz**2;
    for (let z=Math.floor(Math.min(a[1],b[1])/cell); z<=Math.floor(Math.max(a[1],b[1])/cell); z++) {
      for (let x=Math.floor(Math.min(a[0],b[0])/cell); x<=Math.floor(Math.max(a[0],b[0])/cell); x++) {
        const k=key(x,z);
        if (!routeCells.has(k)) routeCells.set(k,[]);
        routeCells.get(k).push(segment);
      }
    }
  }
  function nearest(x,z,max=32) {
    let best=null, fraction=0, bestSq=max*max;
    for (let j=Math.floor((z-max)/cell); j<=Math.floor((z+max)/cell); j++) {
      for (let i=Math.floor((x-max)/cell); i<=Math.floor((x+max)/cell); i++) {
        const candidates=routeCells.get(key(i,j));
        if (!candidates) continue;
        for (const segment of candidates) {
          const {a,dx,dz,span}=segment;
          const t=span ? T.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/span,0,1) : 0;
          const d=(a[0]+t*dx-x)**2+(a[1]+t*dz-z)**2;
          if (d<bestSq) { best=segment; fraction=t; bestSq=d; }
        }
      }
    }
    if (!best) return [null,max];
    const {a,b,dx,dz,station}=best;
    return [[a[0]+fraction*dx,a[1]+fraction*dz,T.MathUtils.lerp(a[2],b[2],fraction),a[3],a[4],station+fraction*stride],Math.sqrt(bestSq)];
  }
  function elevation(x,z) {
    const gx=T.MathUtils.clamp((x-tx0)/(tx1-tx0)*cols-.5,0,cols-1.001);
    const gz=T.MathUtils.clamp((z-tz0)/(tz1-tz0)*rows-.5,0,rows-1.001);
    const i=Math.floor(gx), j=Math.floor(gz), a=j*cols+i, fx=gx-i, fz=gz-j;
    return T.MathUtils.lerp(T.MathUtils.lerp(dem[a],dem[a+1],fx),
      T.MathUtils.lerp(dem[a+cols],dem[a+cols+1],fx),fz)*.1;
  }
  function ground(x,z) {
    const bare=elevation(x,z);
    const [p,d]=nearest(x,z,28);
    if (!p) return bare;
    // Keep the triangulated ground below the road well past its edges.
    const bed=T.MathUtils.lerp(p[2]-.42,bare,T.MathUtils.smoothstep(d,p[3]/2+5,28));
    return p[4] ? Math.min(bare,bed) : bed;
  }
  function surfaceTexture(shadow=false) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'), pixels=ctx.createImageData(128,128);
    function noise(x,z,frequency) {
      const gx=x*frequency/128,gz=z*frequency/128;
      const i=Math.floor(gx),j=Math.floor(gz);
      const u=T.MathUtils.smoothstep(gx-i,0,1),v=T.MathUtils.smoothstep(gz-j,0,1);
      const value=(a,b)=>{
        const hash=Math.sin((a%frequency)*19.24+(b%frequency)*51.89+frequency)*41413.7;
        return hash-Math.floor(hash);
      };
      return T.MathUtils.lerp(T.MathUtils.lerp(value(i,j),value(i+1,j),u),
        T.MathUtils.lerp(value(i,j+1),value(i+1,j+1),u),v);
    }
    for(let z=0;z<128;z++) for(let x=0;x<128;x++) {
      const cluster=.46*noise(x,z,7)+.31*noise(x,z,19)+.23*noise(x,z,47);
      const speck=Math.sin(x*32.527+z*27.618)*54131.74;
      const grain=speck-Math.floor(speck);
      const radius=Math.hypot((x-63.5)/66,(z-63.5)/66);
      const falloff=1-T.MathUtils.smoothstep(radius,.12,1);
      const dapple=T.MathUtils.smoothstep(cluster,.26,.71);
      const tone=shadow ? (46+159*dapple+19*grain)*falloff : 192+52*cluster+17*grain;
      pixels.data.set([tone,tone,tone,255],(z*128+x)*4);
    }
    ctx.putImageData(pixels,0,0);
    const map=new T.CanvasTexture(canvas);
    if(!shadow) {
      map.colorSpace=T.SRGBColorSpace;
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.anisotropy=4;
    }
    return map;
  }
  const worldMaterials = {
    ground:RidgeGraphics.enhanceGround(new T.MeshStandardMaterial({vertexColors:true,map:surfaceTexture(),roughness:1,side:T.DoubleSide}),1,'seminole-lawn'),
    treeShade:new T.MeshBasicMaterial({color:0x262c22,alphaMap:surfaceTexture(true),transparent:true,
      opacity:.73,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}),
    road:new T.MeshStandardMaterial({vertexColors:true,map:roadTexture,roughness:.96,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}),
    // The road surface is pulled slightly toward the eye so it never flickers against the ground. The paint
    // has to be pulled further still, or the asphalt covers its own lines from about 30 m out.
    lines:new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),
    wear:createGpxWear(T),
    moss:createGpxMoss(T),
    solid:new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide}),
    water:new T.ShaderMaterial({
      side:T.DoubleSide, fog:true,
      uniforms:T.UniformsUtils.merge([T.UniformsLib.fog,{time:{value:0}}]),
      vertexShader:`
        varying vec3 loc;
        #include <fog_pars_vertex>
        void main() {
          loc = (modelMatrix*vec4(position,1.)).xyz;
          vec4 mvPosition = modelViewMatrix*vec4(position,1.);
          gl_Position = projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader:`
        uniform float time;
        varying vec3 loc;
        #include <fog_pars_fragment>
        void main() {
          vec2 p=loc.xz;
          float flux=sin(p.x*.20+p.y*.61+time*1.7)*.52
             +sin(p.x*.69-p.y*.16-time*1.04)*.27
             +sin(p.x*1.22+p.y*.23+time*.71)*.20;
          vec3 sight=normalize(cameraPosition-loc);
          float reflectivity=pow(1.-abs(sight.y),3.);
          vec3 c=mix(vec3(.035,.145,.146),vec3(.20,.36,.43),reflectivity);
          float gust=.5+.5*sin(p.x*.065+p.y*.12+time*.54);
          float current=sin(p.x*.027+p.y*.019+sin(p.y*.045))*.027 + flux*(.012+gust*.022);
          float sparkle=smoothstep(.57,.99,flux)*(.20+.8*reflectivity)*(.4+gust*.6);
          gl_FragColor=vec4(c+current+vec3(.22,.27,.29)*sparkle,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    })
  };
  const grass=new T.Color(0x798e56), dry=new T.Color(0x9d9b69), asphalt=new T.Color(0xa9a599);
  const concrete=new T.Color(0xc8c7b6), rail=new T.Color(0xb4c3c1);
  const paleLine=new T.Color(0xe8e3d0), yellowLine=new T.Color(0xebc964);
  const shade = n => {
    const h=Math.sin(n*12.9898+.451)*43758.5453;
    return h-Math.floor(h);
  };
  function batch() {
    const v=[],c=[],uv=[];
    function vertex(p,color,tex) {
      v.push(...p); c.push(color.r,color.g,color.b);
      if(tex) uv.push(tex[0],tex[1]);
      else uv.push(p[0]*.22,p[2]*.22);
    }
    function tri(a,b,d,color) { vertex(a,color); vertex(b,color); vertex(d,color); }
    function quad(a,b,c,d,color,tex) {
      if(!tex) { tri(a,b,c,color); tri(a,c,d,color); return; }
      vertex(a,color,tex[0]); vertex(b,color,tex[1]); vertex(c,color,tex[2]);
      vertex(a,color,tex[0]); vertex(c,color,tex[2]); vertex(d,color,tex[3]);
    }
    function mesh(parent,material) {
      if(!v.length)return;
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(v,3));
      geometry.setAttribute('color',new T.Float32BufferAttribute(c,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geometry.computeVertexNormals();
      const model=new T.Mesh(geometry,material);
      parent.add(model);
    }
    return {tri,quad,mesh};
  }
  function asRing(flat) {
    const coords=[];
    for(let i=0;i<flat.length;i+=2) coords.push(new T.Vector2(flat[i],flat[i+1]));
    return coords;
  }
  function polygon(out,rings,height,color) {
    const [outer,...holes]=rings.map(asRing);
    const faces=T.ShapeUtils.triangulateShape(outer,holes);
    const verts=[...outer,...holes.flat()].map(p=>[p.x,height(p.x,p.y),p.y]);
    for(const f of faces) out.tri(verts[f[0]],verts[f[2]],verts[f[1]],color);
  }
  function segment(out,a,b,width,color,shift=0) {
    const dx=b[0]-a[0],dz=b[2]-a[2], len=Math.hypot(dx,dz);
    if(len<.03)return;
    const x=-dz/len,z=dx/len,lo=shift-width/2,hi=shift+width/2;
    out.quad([a[0]+x*lo,a[1],a[2]+z*lo],[b[0]+x*lo,b[1],b[2]+z*lo],
      [b[0]+x*hi,b[1],b[2]+z*hi],[a[0]+x*hi,a[1],a[2]+z*hi],color);
  }
  function slat(out,a,b,height,color) {
    out.quad(a,b,[b[0],b[1]+height,b[2]],[a[0],a[1]+height,a[2]],color);
  }
  function box(out,x,z,base,height,w,d,color) {
    const p=[[x-w/2,base,z-d/2],[x+w/2,base,z-d/2],[x+w/2,base,z+d/2],[x-w/2,base,z+d/2]];
    for(let i=0;i<4;i++) slat(out,p[i],p[(i+1)%4],height,color);
    out.quad(...p.map(([a,b,c])=>[a,b+height,c]),color);
  }
  function bridge(out,a,b,w) {
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    if(len<.1)return;
    const nx=-dz/len,nz=dx/len;
    for(const edge of [-w/2,w/2]) {
      const A=[a[0]+nx*edge,a[1]-.44,a[2]+nz*edge];
      const B=[b[0]+nx*edge,b[1]-.44,b[2]+nz*edge];
      slat(out,A,B,1.04,concrete);
      const topA=[A[0],A[1]+1.63,A[2]],topB=[B[0],B[1]+1.63,B[2]];
      segment(out,topA,topB,.135,rail);
      slat(out,[topA[0],topA[1]-.09,topA[2]],[topB[0],topB[1]-.09,topB[2]],.09,rail);
      const columns=Math.ceil(len/2.35);
      for(let i=0;i<columns;i++) {
        const t=i/columns,x=T.MathUtils.lerp(A[0],B[0],t),z=T.MathUtils.lerp(A[2],B[2],t);
        box(out,x,z,T.MathUtils.lerp(A[1],B[1],t)+1.04,.57,.083,.083,rail);
      }
    }
  }
  const routeParts=[];
  for(let i=0;i<track.length-1;i+=160) {
    const path=track.slice(i,i+161);
    const xs=path.map(p=>p[0]),zs=path.map(p=>p[1]);
    routeParts.push({start:i,path,bounds:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)]});
  }
  function terrain(tile,out) {
    const [x0,z0,x1,z1]=tile.bounds;
    const n=Math.ceil((x1-x0)/28), m=Math.ceil((z1-z0)/28);
    const dx=(x1-x0)/n, dz=(z1-z0)/m, fine=8;
    const stride=n*fine, heights=new Map(), detailed=new Map();
    const vertex=(i,j)=>{
      const k=j*(stride+1)+i;
      if (!heights.has(k)) {
        const x=T.MathUtils.lerp(x0,x1,i/stride), z=T.MathUtils.lerp(z0,z1,j/(m*fine));
        heights.set(k,[x,ground(x,z),z]);
      }
      return heights.get(k);
    };
    const nearRoad=(i,j)=>{
      const k=(j+1)*(n+2)+i+1;
      if (!detailed.has(k)) {
        const x=x0+(i+.5)*dx, z=z0+(j+.5)*dz;
        detailed.set(k,Boolean(nearest(x,z,28+Math.hypot(dx,dz)/2)[0]));
      }
      return detailed.get(k);
    };
    for (let j=0; j<m; j++) for (let i=0; i<n; i++) {
      const a=i*fine,b=j*fine,p=vertex(a,b);
      const random=shade(Math.floor(p[0]/25)*31+Math.floor(p[2]/25));
      const color=grass.clone().lerp(dry,random*.33).multiplyScalar(.94+random*.13);
      if (nearRoad(i,j)) {
        for (let v=0; v<fine; v++) for (let u=0; u<fine; u++) {
          out.quad(vertex(a+u,b+v),vertex(a+u,b+v+1),vertex(a+u+1,b+v+1),vertex(a+u+1,b+v),color);
        }
        continue;
      }
      // Stitch coarse patches to the subdivision on neighboring patches.
      const edges=[
        [a,b,0,1,nearRoad(i-1,j)], [a,b+fine,1,0,nearRoad(i,j+1)],
        [a+fine,b+fine,0,-1,nearRoad(i+1,j)], [a+fine,b,-1,0,nearRoad(i,j-1)]
      ];
      if (!edges.some(edge=>edge[4])) {
        out.quad(p,vertex(a,b+fine),vertex(a+fine,b+fine),vertex(a+fine,b),color);
        continue;
      }
      const ring=[];
      for (const [x,z,sx,sz,split] of edges) {
        for (let k=0; k<fine; k+=split ? 1 : fine) ring.push(vertex(x+sx*k,z+sz*k));
      }
      const center=vertex(a+fine/2,b+fine/2);
      for (let k=0; k<ring.length; k++) out.tri(center,ring[k],ring[(k+1)%ring.length],color);
    }
  }
  function inRing(x,z,ring) {
    let inside=false;
    for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2) {
      if ((ring[i+1]>z)!==(ring[j+1]>z) && x<(ring[j]-ring[i])*(z-ring[i+1])/(ring[j+1]-ring[i+1])+ring[i]) inside=!inside;
    }
    return inside;
  }
  const architecture=createSeminoleBuildings(T,{ground,shade,nearest,batch,asRing,polygon,box,inRing});
  const vegetation=createSeminoleTrees(T);
  function plant(tile,parent) {
    const [x0,z0,x1,z1]=tile.bounds;
    const trees=[];
    const reeds=batch(), moss=batch();
    const reedColors=[new T.Color(0x93914a),new T.Color(0x748547),new T.Color(0x566437)];
    const mossTone=new T.Color(0xffffff);
    const water=tile.water.map(row=>row[2]);
    const blocked=tile.buildings.map(row=>{
      const flat=row[2]; let loX=Infinity,loZ=Infinity,hiX=-Infinity,hiZ=-Infinity;
      for(let i=0;i<flat.length;i+=2){loX=Math.min(loX,flat[i]);hiX=Math.max(hiX,flat[i]);loZ=Math.min(loZ,flat[i+1]);hiZ=Math.max(hiZ,flat[i+1]);}
      return [loX,loZ,hiX,hiZ];
    });
    const openGround = (x,z) => !water.some(r=>inRing(x,z,r)) && !onElCheapoLot(x,z,4)
      && !blocked.some(([a,b,c,d])=>x>a-4&&x<c+4&&z>b-4&&z<d+4);
    function opensOntoLake(x,z) {
      if (x<8550 || x>10550 || z<-12550 || z>-11500) return false;
      const [near]=nearest(x,z,75);
      if (!near || !lakeMonroeOpening(near[5])) return false;
      const p=SeminoleRoute.at(near[5]);
      return (x-p.x)*Math.cos(p.yaw)-(z-p.z)*Math.sin(p.yaw)>0;
    }
    track.forEach(([cx,cz],i)=>{
      const station=i*stride;
      const canopy=seminoleCanopy(station);
      if ((canopy ? i%3 : i%9) || cx<x0 || cx>=x1 || cz<z0 || cz>=z1) return;
      const p=SeminoleRoute.at(station);
      if(p.bridge)return;
      const nx=Math.cos(p.yaw), nz=-Math.sin(p.yaw);
      for(let k=0;k<(canopy ? (i%6===0 ? 4 : 2) : 6);k++) {
        const side=k%2 ? -1 : 1, seed=i*71+k*17;
        if (canopy && side===1 && lakeMonroeOpening(station)) continue;
        const canopyOak=canopy && k<2;
        const off=side*(canopyOak ? p.width/2+3.25+shade(seed)*1.9
          : canopy ? 17+shade(seed)*35 : 8+shade(seed)*55);
        const along=canopyOak ? (shade(seed+1)-.5)*20 : 0;
        const x=cx+nx*off-nz*along, z=cz+nz*off+nx*along;
        const [near,d]=nearest(x,z,13);
        if ((near && d<near[3]/2+2.65) || !openGround(x,z) || opensOntoLake(x,z)) continue;
        const form=shade(seed+29), kind=canopyOak ? 0 : form>.84 ? 1 : form>.60 ? 2 : 0;
        const h=canopyOak ? 14+shade(seed+3)*5.5 : (4.8+shade(seed+3)*10.1)*(kind===0 ? .78 : 1);
        trees.push({x,y:ground(x,z),z,h,seed:shade(seed+12),kind,variant:seed%2,canopyOak});
        if (canopyOak && shade(seed+7)>.52) {
          const hangingX=x-nx*side*h*.26, hangingZ=z-nz*side*h*.26;
          const top=ground(x,z)+h*.62, drop=1.2+shade(seed+31)*1.8;
          for(const [dx,dz] of [[.55,.19],[-.11,.64]]) {
            moss.quad([hangingX-dx,top,hangingZ-dz],[hangingX-dx,top-drop,hangingZ-dz],
              [hangingX+dx,top-drop,hangingZ+dz],[hangingX+dx,top,hangingZ+dz],mossTone,
              [[0,1],[0,0],[1,0],[1,1]]);
          }
        }
        if (canopy && k>=2 && shade(seed+23)>.52) {
          const scrubX=x-nx*side*5, scrubZ=z-nz*side*5;
          if (openGround(scrubX,scrubZ) && !opensOntoLake(scrubX,scrubZ) && !nearest(scrubX,scrubZ,10)[0]) {
            trees.push({x:scrubX,y:ground(scrubX,scrubZ),z:scrubZ,h:1.6+shade(seed+30),seed:shade(seed+10),kind:1,variant:seed%2});
          }
        }
      }
    });
    for(const [level,kind,ring] of tile.water) {
      if(ring.length<135 || kind==='swimming_pool') continue;
      for(let i=0;i<ring.length;i+=4) {
        const x=ring[i], z=ring[i+1];
        if(!opensOntoLake(x,z) || shade(i+Math.floor(z))<.18) continue;
        for(let j=0;j<10;j++) {
          const seed=i*59+j*31, rx=x+(shade(seed)-.5)*7, rz=z+(shade(seed+1)-.5)*4;
          const y=Math.max(level-.12,ground(rx,rz));
          if(y>level+1.5) continue;
          const h=.25+shade(seed+3)*.72, lean=(shade(seed+7)-.5)*.5;
          reeds.tri([rx-.12,y,rz],[rx+.09,y,rz],[rx+lean,y+h,rz+.10],reedColors[j%3]);
          reeds.tri([rx,y,rz-.12],[rx,y,rz+.09],[rx+.1,y+h,rz+lean],reedColors[(j+1)%3]);
        }
      }
      for(let i=0;i<ring.length;i+=8) {
        const seed=i*691+Math.round(ring[0]);
        const j=(i+2)%ring.length;
        const dx=ring[j]-ring[i],dz=ring[j+1]-ring[i+1],span=Math.hypot(dx,dz);
        if(span<9||shade(seed)<.20) continue;
        const off=11+shade(seed+2)*18;
        const cx=(ring[i]+ring[j])/2,cz=(ring[i+1]+ring[j+1])/2;
        for(const side of [-1,1]) {
          const x=cx+side*dz/span*off,z=cz-side*dx/span*off;
          if(x<x0+8||x>x1-8||z<z0+8||z>z1-8||water.some(r=>inRing(x,z,r)) || nearest(x,z,15)[0]) continue;
          const y=ground(x,z);
          if(y<level-.12||y>level+8||!openGround(x,z)||opensOntoLake(x,z))continue;
          const form=shade(seed+12), kind=form>.91 ? 1 : form>.41 ? 2 : 0;
          trees.push({x,y,z,h:4.5+shade(seed+7)*7.9,seed:shade(seed+10),kind,variant:Math.abs(seed%2)});
          break;
        }
      }
    }
    const shadeBatch=batch(), shadowTone=new T.Color(0xffffff);
    for(const {x,y,z,h,kind,canopyOak} of trees) {
      if(!nearest(x,z,41)[0]) continue;
      const radius=h*(canopyOak ? .69 : kind===0 ? .51 : .26);
      const drift=h*.17, level=y+.04, grid=[];
      for(let j=0;j<=3;j++) for(let i=0;i<=3;i++) {
        const sx=x+drift+(i*2/3-1)*radius, sz=z+drift+(j*2/3-1)*radius*.77;
        const [road,offset]=canopyOak ? nearest(sx,sz,7) : [null,Infinity];
        const sy=road && offset<road[3]/2+.45 ? road[2]+.19 : ground(sx,sz)+.11;
        grid.push([sx,canopyOak ? sy : Math.min(sy,level+radius*.24),sz]);
      }
      for(let j=0;j<3;j++) for(let i=0;i<3;i++) {
        const k=j*4+i;
        shadeBatch.quad(grid[k],grid[k+4],grid[k+5],grid[k+1],shadowTone,
          [[i/3,j/3],[i/3,(j+1)/3],[(i+1)/3,(j+1)/3],[(i+1)/3,j/3]]);
      }
    }
    shadeBatch.mesh(parent,worldMaterials.treeShade);
    moss.mesh(parent,worldMaterials.moss);
    reeds.mesh(parent,worldMaterials.solid);
    return vegetation.plant(parent,trees);
  }
  const waterTone=new T.Color(0xffffff);
  const landTints={wood:new T.Color(0x63784c),grass:new T.Color(0x88965e),
    wetland:new T.Color(0x818c5e),scrub:new T.Color(0x8d885b),farmland:new T.Color(0xa4a274)};
  function buildTile(tile) {
    const group=new T.Group(), groundBatch=batch(), overlays=batch(), water=batch(), objects=batch(), roads=batch();
    terrain(tile,groundBatch);
    for(const [level,,...rings] of tile.water) polygon(water,rings,()=>level,waterTone);
    for(const [kind,...rings] of tile.land) {
      // Drape a lightly tessellated ground cover through the terrain.
      const [outer,...holes]=rings.map(asRing);
      const verts=[...outer,...holes.flat()];
      const yAt=p=>[p.x,ground(p.x,p.y)+.07,p.y];
      for(const [ia,ib,ic] of T.ShapeUtils.triangulateShape(outer,holes)) {
        const a=verts[ia],b=verts[ib],c=verts[ic];
        if (Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))>=140) continue;
        const x=(a.x+b.x+c.x)/3,z=(a.y+b.y+c.y)/3;
        const radius=Math.max(Math.hypot(a.x-x,a.y-z),Math.hypot(b.x-x,b.y-z),Math.hypot(c.x-x,c.y-z));
        // Large, lightly tessellated landcover faces can cut through the road on a dip.
        if (!nearest(x,z,radius+8)[0]) overlays.tri(yAt(a),yAt(c),yAt(b),landTints[kind]);
      }
    }
    const buildings=architecture.materialsBatch();
    const hasStationLot = distanceToBounds(elCheapoStation.x,elCheapoStation.z,tile.bounds)<45;
    for(const footprint of tile.buildings) {
      const overlapsLot = hasStationLot && footprint[2].some((x,i,outline)=>i%2===0 && onElCheapoLot(x,outline[i+1]));
      const [x,z]=footprint[2];
      const school=x>=8690 && x<=8830 && z>=-12980 && z<=-12847;
      if (!overlapsLot) architecture.build(buildings.parts,footprint,school);
    }
    buildings.attach(group);
    for(const [width,kind,elevated,line] of tile.roads) {
      const color=kind==='rail'||kind==='transit' ? concrete : kind==='path' ? new T.Color(0xbcb5a6) : asphalt;
      let a=null;
      for(let i=0;i<line.length;i+=2) {
        const x=line[i],z=line[i+1];
        const b=[x,ground(x,z)+(elevated?3.2:.14),z];
        if(a) {
          if(!elevated) {
            segment(roads,a,b,width,color);
          } else {
            const count=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/8);
            const at=t=>a.map((v,j)=>T.MathUtils.lerp(v,b[j],t));
            for(let j=0;j<count;j++) {
              // The ridden bridge is drawn from its own GPX deck. Trim neighboring
              // map ribbons only where they would physically intersect that deck.
              const mid=at((j+.5)/count);
              const [p,gap]=nearest(mid[0],mid[2],22);
              if(p?.[4] && gap < (p[3]+width)/2 + 2.3) continue;
              const from=at(j/count), to=at((j+1)/count);
              segment(roads,from,to,width,color);
              bridge(objects,from,to,width);
            }
          }
        }
        a=b;
      }
    }
    groundBatch.mesh(group,worldMaterials.ground);
    overlays.mesh(group,worldMaterials.ground);
    water.mesh(group,worldMaterials.water);
    objects.mesh(group,worldMaterials.solid);
    roads.mesh(group,worldMaterials.road);
    group.userData.updateTrees=plant(tile,group);
    scene.add(group);
    return group;
  }
  const darker=new T.Color(0xaab0b6), pathTone=new T.Color(0xb9ae97);
  const highwayTone=new T.Color(0x919ba8), townTone=new T.Color(0xbab2a8), deckTone=new T.Color(0xb8b6ad);
  const shadedTone=new T.Color(0x788184), deckEdge=new T.Color(0xbebcb3);
  const surfaceTones={deck:deckTone,trail:pathTone,shaded:shadedTone,highway:highwayTone,town:townTone,asphalt:darker};
  const shoulders=new T.Color(0x918574), curbTone=new T.Color(0xc9c2af), wornYellow=new T.Color(0xe7bf62);
  const tireWear=new T.Color(0xffffff), paintFaded=new T.Color(0xbab8ad);
  const grooves=new T.Color(0x43474b);
  function buildPath(part) {
    const group=new T.Group(), road=batch(), deck=batch(), marks=batch(), wear=batch();
    const points=part.path;
    const bearings=points.map((_,i)=>SeminoleRoute.at((part.start+i)*stride).yaw);
    function edge(i,offset,lift) {
      const [x,z,y]=points[i], yaw=bearings[i];
      return [x+Math.cos(yaw)*offset,y+lift,z-Math.sin(yaw)*offset];
    }
    for(let i=1;i<points.length;i++) {
      const index=part.start+i-1, distance=index*stride, seed=index*11;
      const w=points[i-1][3],tag=points[i-1][5],trail=tag==='path'||tag==='track';
      const highway=tag==='primary'||tag==='trunk';
      const town=distance<enterpriseMainTurn && distance>22630;
      const onBridge=points[i-1][4] || bridges.some(([a,b])=>distance>=a && distance<b);
      const tone=surfaceTones[seminoleRoadSurface(distance,tag,onBridge)];
      road.quad(edge(i-1,-w/2,.142),edge(i,-w/2,.142),edge(i,w/2,.142),edge(i-1,w/2,.142),tone);
      if(!trail&&w>5) {
        for(const side of [-1,1]) {
          const inset=side*(w/2-.25);
          if (!town) segment(marks,edge(i-1,inset,.174),edge(i,inset,.174),.075,shade(seed)>.81 ? paintFaded : paleLine);
          if (!onBridge && (highway || town)) {
            const inside=side*(w/2), outside=side*(w/2+(town ? .21 : .68));
            const lift=town ? .23 : .125;
            road.quad(edge(i-1,inside,lift),edge(i,inside,lift),edge(i,outside,lift),edge(i-1,outside,lift),town ? curbTone : shoulders);
          }
          if (highway && !onBridge && distance>14334 && distance<16200) {
            const a=edge(i-1,side*(w/2-.56),.175), b=edge(i,side*(w/2-.56),.175);
            const bearing=bearings[i], dx=Math.cos(bearing)*.19, dz=-Math.sin(bearing)*.19;
            for (const progress of [.14,.31,.48,.65,.82]) {
              const x=T.MathUtils.lerp(a[0],b[0],progress), y=T.MathUtils.lerp(a[1],b[1],progress);
              const z=T.MathUtils.lerp(a[2],b[2],progress);
              segment(marks,[x-dx,y,z-dz],[x+dx,y,z+dz],.11,grooves);
            }
          }
        }
        if(highway && !onBridge) {
          for(const center of [-.12,.12]) segment(marks,edge(i-1,center,.178),edge(i,center,.178),.085,wornYellow);
        } else if(index%3===1) segment(marks,edge(i-1,0,.178),edge(i,0,.178),.098,yellowLine);
      }
      if (!trail && !onBridge && index%(highway ? 4 : 3)===2) {
        const center=(shade(seed+2)-.5)*w*.47, radius=w*(.16+shade(seed+4)*.18);
        const lo=center-radius, hi=center+radius;
        wear.quad(edge(i-1,lo,.161),edge(i,lo,.161),edge(i,hi,.161),edge(i-1,hi,.161),
          tireWear,gpxWearUV(Math.floor(shade(seed+9)*4)));
      }
      if(onBridge) {
        bridge(deck,edge(i-1,0,.142),edge(i,0,.142),w);
        const jointDistance=(part.start+i)*stride;
        if (jointDistance%bridgeJointInterval===0) {
          const from=edge(i,-w*.49,.19), to=edge(i,w*.49,.19);
          segment(marks,from,to,.19,deckEdge);
          segment(marks,[from[0],from[1]+.004,from[2]],[to[0],to[1]+.004,to[2]],.065,grooves);
        }
        if((part.start+i)%5===0) {
          for(const side of [-1,1]) {
            const [x,y,z]=edge(i,side*w*.31,.03), base=Math.min(ground(x,z),y-.5);
            box(deck,x,z,base,y-base,.66,.92,concrete);
          }
        }
      }
    }
    road.mesh(group,worldMaterials.road);
    wear.mesh(group,worldMaterials.wear);
    marks.mesh(group,worldMaterials.lines);
    deck.mesh(group,worldMaterials.solid);
    scene.add(group);
    return group;
  }
  function distanceToBounds(x,z,[a,b,c,d]) {
    return Math.hypot(Math.max(0,a-x,x-c),Math.max(0,b-z,z-d));
  }
  let station, school, anchor;
  const sprintGates=seminoleSprints.flatMap(segment=>[
    {segment,warning:true,distance:segment.start-sprintNoticeDistance},
    {segment,finish:false,distance:segment.start},
    {segment,finish:true,distance:segment.finish}
  ]);
  let nearbyTiles=[], tileQueue=[], queuedBuild=false;
  const whenIdle = typeof requestIdleCallback === 'function'
    ? callback=>requestIdleCallback(callback,{timeout:180})
    : callback=>setTimeout(callback,80);
  function queueTerrain() {
    if (queuedBuild || !tileQueue.length) return;
    queuedBuild=true;
    whenIdle(()=>{
      queuedBuild=false;
      const job=tileQueue.shift();
      if (!job) return;
      const {tile}=job;
      if (!tile.model) {
        tile.model=buildTile(tile);
        tile.model.visible=tile.sceneShown;
        if (tile.sceneShown) invalidate();
      }
      queueTerrain();
    });
  }
  function retire(tile) {
    tile.model.traverse(o=>{
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.userData.sharedGeometry) o.geometry.dispose();
    });
    scene.remove(tile.model);
    tile.model=null;
  }
  function streamNearby(point,ahead) {
    anchor={x:point.x,z:point.z};
    const horizon=2160;
    tileQueue=[];
    nearbyTiles=[];
    for (const tile of chunks) {
      const gap=distanceToBounds(point.x,point.z,tile.bounds);
      const forward=distanceToBounds(ahead.x,ahead.z,tile.bounds);
      tile.sceneShown=gap<horizon;
      // Only the ground under and immediately around the rider is needed this frame.
      if (!tile.model && gap<115) tile.model=buildTile(tile);
      if (tile.model) {
        tile.model.visible=tile.sceneShown;
        if (gap>horizon*2.5) retire(tile);
      } else if (gap<horizon+400 || forward<horizon){
        tileQueue.push({tile,gap:Math.min(gap,forward+600)});
      }
      if (tile.sceneShown) nearbyTiles.push(tile);
    }
    for (const part of routeParts) {
      const gap=distanceToBounds(point.x,point.z,part.bounds);
      const visible=gap<horizon+240;
      if (visible && !part.model) part.model=buildPath(part);
      if (part.model) {
        part.model.visible=visible;
        if (gap>(horizon+240)*2.5) retire(part);
      }
    }
    tileQueue.sort((a,b)=>a.gap-b.gap);
    queueTerrain();
  }
  function suspend() {
    if (!anchor) return;
    anchor=null;
    tileQueue=[];
  }
  /* ---------------- Wildlife ----------------
     Deer graze on the verge and a few birds circle overhead. They live beside the ridden route,
     so they stay on land without needing the tile water polygons, and they respawn quietly when
     the rider leaves them behind. */
  // Lake crossings and Lake Monroe shoreline, in ride (reverse) distances.
  const rideWater=[
    ...(Array.isArray(seminoleData?.bridges) ? seminoleData.bridges.filter(b=>b[1]-b[0]>200) : []).map(b=>[b[0],b[1]]),
    ...lakeMonroeViews
  ].map(([from,to])=>[reverseSeminoleDistance(to),reverseSeminoleDistance(from)]);
  function onBridge(station) {
    const bridges=seminoleData?.bridges;
    if(!Array.isArray(bridges)) return false;
    return bridges.some(([from,to])=>{
      const a=reverseSeminoleDistance(to),b=reverseSeminoleDistance(from);
      return station>=a-25 && station<=b+25;
    });
  }
  // Deer, sandhill cranes, turkeys, vultures, herons, egrets, ibis and a gator, with real
  // behaviour (see florida-wildlife.js).
  const floridaWildlife=typeof createFloridaWildlife==='function' ? createFloridaWildlife(T,{
    at:d=>ReverseSeminoleRoute.at(d), ground, length:ReverseSeminoleRoute.length, water:rideWater, skip:onBridge
  }) : null;
  if(floridaWildlife) scene.add(floridaWildlife.group);
  function updateWildlife(point,time) { floridaWildlife?.update(point,time); }

  function update(point,quality,time,saturday=false,ahead=point) {
    for (const gate of sprintGates) {
      const visible=saturday && Math.abs(point.distance-gate.distance)<525;
      if (visible && !gate.model) {
        const marker=ReverseSeminoleRoute.at(gate.distance);
        gate.model=gate.warning ? createSprintWarning(T,marker,gate.segment,ground)
          : createSprintGate(T,marker,gate.segment,gate.finish);
        scene.add(gate.model);
      }
      if (gate.model) gate.model.visible=visible;
    }
    if (!station) {
      station = createElCheapo(T,ground);
      scene.add(station);
    }
    if (!school) {
      school=createEnterpriseStreet(T,ground);
      scene.add(school);
    }
    if (!anchor || (point.x-anchor.x)**2+(point.z-anchor.z)**2>35**2) {
      streamNearby(point,ahead);
    }
    for (const tile of nearbyTiles) tile.model?.userData.updateTrees?.(point,quality);
    worldMaterials.water.uniforms.time.value=time;
    worldMaterials.treeShade.alphaMap.offset.set(.025*Math.sin(time*.73),.018*Math.cos(time*.54));
    vegetation.update(time);
    updateWildlife(point,time);
  }
  return {ground,update,suspend,
    ready:point=>Boolean(anchor) && chunks.every(tile=>tile.model || distanceToBounds(point.x,point.z,tile.bounds)>=420)};
}
