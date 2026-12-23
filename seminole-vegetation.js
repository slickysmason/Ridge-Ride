'use strict';

// Shared Florida tree meshes. Each scenery tile instances the same bark and foliage geometry.
function createSeminoleTrees(T) {
  function seeded(seed) {
    return () => {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      return seed / 4294967296;
    };
  }

  function texture(size, paint) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    paint(canvas.getContext('2d'),size);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }

  function barkTexture(palm) {
    const map=texture(256,(ctx,size)=>{
      const random=seeded(palm ? 187 : 72281);
      const pixels=ctx.createImageData(size,size);
      for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
        const rib=palm ? Math.sin(y*.33+Math.sin(x*.25)*.9) : Math.sin(x*.51+Math.sin(y*.07+x*.025)*1.8);
        const coarse=Math.sin(x*.115+Math.sin(y*.033)*1.1) * Math.sin(y*.08+x*.013);
        const gray=105+rib*15+coarse*16+(random()-.5)*23;
        const moss=!palm && Math.sin(x*.021-y*.031)+Math.cos(y*.054)>1.34 ? 11 : 0;
        pixels.data.set([gray*(palm?1.10:1.04),gray*.94+moss,gray*.81+moss*.43,255],(y*size+x)*4);
      }
      ctx.putImageData(pixels,0,0);
    });
    map.wrapS=map.wrapT=T.RepeatWrapping;
    return map;
  }

  function leafTexture(kind) {
    return texture(512,(ctx,size)=>{
      const random=seeded([821,2191,651][kind]);
      const center=size/2;
      function leaf(x,y,len,width,angle,color) {
        ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
        ctx.fillStyle=color;
        ctx.beginPath();
        ctx.moveTo(-len*.5,0);
        ctx.quadraticCurveTo(-len*.08,-width,len*.5,0);
        ctx.quadraticCurveTo(len*.06,width,-len*.5,0);
        ctx.fill();
        ctx.restore();
      }
      if (kind===1) {
        const widthAt=t=>Math.sin(t*Math.PI)**.86*center*.95;
        for(let i=0;i<48;i++) {
          const t=(i+4)/53;
          const y=size*(1-t), span=widthAt(t);
          for(const sign of [-1,1]) {
            const reach=span*(.77+random()*.23);
            const tail=y-(27+32*t);
            ctx.lineWidth=3.1+random()*3;
            ctx.strokeStyle=['#517738','#638348','#799d57','#426d3a','#8ca65b'][i%5];
            ctx.beginPath();
            ctx.moveTo(center,y);
            ctx.quadraticCurveTo(center+sign*reach*.56,y-26,center+sign*reach,tail);
            ctx.stroke();
          }
        }
        ctx.strokeStyle='#b0ab75';
        ctx.lineWidth=3.8;
        ctx.beginPath(); ctx.moveTo(center,500); ctx.lineTo(center,15); ctx.stroke();
        return;
      }
      const palette=kind===0 ? ['#344d2b','#466237','#59733b','#6f8549','#7b9456','#8a9c62']
        : ['#304d34','#426043','#597148','#6a8252','#7a9161'];
      const centers=[];
      for(let i=0;i<22;i++) {
        const a=random()*Math.PI*2, r=Math.sqrt(random())*.83, lump=.13+random()*.11;
        centers.push([center+Math.cos(a)*r*center,center+Math.sin(a)*r*center,lump*center]);
      }
      for(let pass=0;pass<3;pass++) {
        for(const [x,y,gap] of centers) {
          for(let j=0;j<58;j++) {
            const angle=random()*Math.PI*2, r=Math.sqrt(random())*gap;
            const px=x+Math.cos(angle)*r, py=y+Math.sin(angle)*r;
            if(Math.hypot(px-center,py-center)>center*.94) continue;
            const light=Math.min(palette.length-1,Math.floor(random()*3+pass*.9));
            const length=kind===2 ? 10+random()*20 : 9+random()*16;
            leaf(px,py,length,kind===2 ? 1.5+random()*2.7 : 4+random()*6,angle,palette[light]);
          }
        }
      }
      ctx.globalAlpha=.40;
      ctx.strokeStyle='#776344';
      ctx.lineWidth=3;
      for(const [x,y] of centers) {
        ctx.beginPath(); ctx.moveTo(center,center); ctx.quadraticCurveTo(x*.7+center*.3,y*.3+center*.7,x,y); ctx.stroke();
      }
    });
  }

  function geometryBuilder() {
    const positions=[], uv=[], indices=[];
    function vertex(p,u,v) {
      positions.push(p.x,p.y,p.z); uv.push(u,v);
      return positions.length/3-1;
    }
    function quad(a,b,c,d) { indices.push(a,b,c,b,d,c); }
    function geometry() {
      const geo=new T.BufferGeometry();
      geo.setIndex(indices);
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.computeVertexNormals();
      return geo;
    }
    return {vertex,quad,geometry};
  }

  const v=(x,y,z)=>new T.Vector3(x,y,z);
  function tube(out,points,radii,n=8) {
    let prior;
    for(let j=0;j<points.length;j++) {
      const center=points[j];
      const up=points[Math.min(j+1,points.length-1)].clone().sub(points[Math.max(0,j-1)]).normalize();
      const tangent=v(0,0,1).cross(up).normalize();
      if(tangent.lengthSq()<.01) tangent.set(1,0,0);
      const across=up.clone().cross(tangent).normalize();
      const ring=[];
      for(let i=0;i<=n;i++) {
        const a=i/n*Math.PI*2, radius=radii[j]*(1+.072*Math.sin(a*3+j));
        ring.push(out.vertex(center.clone().addScaledVector(tangent,Math.cos(a)*radius)
          .addScaledVector(across,Math.sin(a)*radius),i/n,j/(points.length-1)*3));
      }
      if(prior) for(let i=0;i<n;i++) out.quad(prior[i],ring[i],prior[i+1],ring[i+1]);
      prior=ring;
    }
  }

  function cluster(out, center, width, height, angle, tilt) {
    const right=v(Math.cos(angle),0,Math.sin(angle));
    const up=v(-Math.sin(angle)*Math.sin(tilt),Math.cos(tilt),Math.cos(angle)*Math.sin(tilt));
    const point=(x,y)=>out.vertex(center.clone().addScaledVector(right,x*width)
      .addScaledVector(up,y*height),x+.5,y+.5);
    out.quad(point(-.5,-.5),point(.5,-.5),point(-.5,.5),point(.5,.5));
  }

  function palmFrond(out, crown, angle, length, width, drop) {
    const axis=v(Math.cos(angle),0,Math.sin(angle)), side=v(-axis.z,.12,axis.x);
    let prior;
    for(let j=0;j<=5;j++) {
      const t=j/5;
      const center=crown.clone().addScaledVector(axis,t*length);
      center.y+=Math.sin(t*Math.PI*.89)*length*.24-t*t*drop;
      const row=[out.vertex(center.clone().addScaledVector(side,-width/2),0,t),
                 out.vertex(center.clone().addScaledVector(side,width/2),1,t)];
      if(prior) out.quad(prior[0],prior[1],row[0],row[1]);
      prior=row;
    }
  }

  function shape(kind,variant) {
    const random=seeded(1743+kind*4711+variant*13729);
    const wood=geometryBuilder(), leaves=geometryBuilder();
    const bend=(random()-.5)*.11, drift=(random()-.5)*.10;
    const stem=y=>v(bend*y*y,y,drift*y*y);
    if(kind===1) {
      tube(wood,[-.018,.03,.22,.48,.7,.89,.96].map(stem),[.023,.016,.013,.012,.011,.012,.013]);
      for(let i=0;i<12;i++) {
        const angle=i*2.4+random()*.36;
        palmFrond(leaves,stem(.88+i%3*.026),angle,.18+random()*.15,.12+random()*.07,.07+random()*.17);
      }
    } else if(kind===0) {
      tube(wood,[-.026,.035,.17,.33,.52,.68,.83].map(stem),[.056,.033,.026,.024,.019,.012,.003]);
      for(let i=0;i<8;i++) {
        const angle=i*2.39996+random()*.46, h=.34+random()*.33;
        const arm=.16+random()*.28;
        const tip=v(Math.cos(angle)*arm,.71+random()*.21,Math.sin(angle)*arm);
        const fork=stem(h).lerp(tip,.48);
        fork.y-=.06;
        tube(wood,[stem(h),fork,tip],[.016,.009,.0018],6);
        for(let j=0;j<2;j++) {
          const sign=j ? -1 : 1, offset=angle+sign*.7;
          const plume=tip.clone().add(v(Math.cos(offset)*.08,.03+(j===1?.045:0),Math.sin(offset)*.08));
          tube(wood,[fork,tip,plume],[.008,.003,.0012],5);
          const size=.35+random()*.24;
          cluster(leaves,plume,size,.25+random()*.15,offset,.19);
          cluster(leaves,plume,size,.27+random()*.14,offset+Math.PI/2,.43);
          cluster(leaves,plume,size,.35,offset+.45,1.06);
        }
      }
      for(let i=0;i<4;i++) {
        const a=i*Math.PI*.5+variant;
        tube(wood,[stem(.075),v(Math.cos(a)*.052,.015,Math.sin(a)*.052),v(Math.cos(a)*.105,-.01,Math.sin(a)*.105)],
          [.023,.012,.002],5);
      }
    } else {
      tube(wood,[-.019,.035,.24,.47,.69,.88,1].map(stem),[.029,.017,.014,.011,.008,.004,.0008]);
      for(let i=0;i<25;i++) {
        const t=i/24, az=i*2.4+random()*.42, h=.39+t*.58;
        const arm=(.078+.19*Math.sin(Math.PI*(t*.86+.08)))*(1-t*.58);
        const tip=stem(h).add(v(Math.cos(az)*arm,.07,Math.sin(az)*arm));
        tube(wood,[stem(h),stem(h).lerp(tip,.54),tip],[.007,.003,.001],5);
        cluster(leaves,tip,.24*(1-t*.48),.18,az,.52);
        cluster(leaves,tip,.29*(1-t*.48),.225,az+Math.PI/2,.82);
      }
    }
    return {wood:wood.geometry(),leaves:leaves.geometry()};
  }

  const bark=barkTexture(false), palmBark=barkTexture(true);
  const trunk=[bark,palmBark,bark].map(map=>new T.MeshStandardMaterial({map,roughness:1,side:T.DoubleSide}));
  const breeze={value:0};
  const leafMaps=[0,1,2].map(leafTexture);
  const leafMaterial=(map)=>new T.MeshStandardMaterial({
    map,side:T.DoubleSide,roughness:.87,alphaTest:.38,alphaToCoverage:true
  });
  const foliage=leafMaps.map(map=>{
    const material=leafMaterial(map);
    material.onBeforeCompile=shader=>{
      shader.uniforms.treeBreeze=breeze;
      shader.vertexShader='uniform float treeBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec2 location=instanceMatrix[3].xz;
        float phase=dot(location,vec2(.034,.061));
        transformed.x += sin(treeBreeze*1.43+phase+position.y*4.5)*.008*position.y;
        transformed.z += cos(treeBreeze*1.07+phase)*.004*position.y;
      `);
    };
    return material;
  });
  function distantMap(kind) {
    return texture(384,(ctx,size)=>{
      const random=seeded(24115+kind*34);
      const atlas=leafMaps[kind].image;
      const trunkEnd=kind===1 ? size*.20 : size*.32;
      ctx.lineCap='round';
      ctx.strokeStyle=kind===1 ? '#887960' : '#61513d';
      ctx.lineWidth=kind===0 ? 21 : 10;
      ctx.beginPath(); ctx.moveTo(size*.49,size*.975);
      ctx.quadraticCurveTo(size*.53,size*.69,size*.52,trunkEnd);
      ctx.stroke();
      if (kind===1) {
        for(let i=0;i<9;i++){
          const az=-Math.PI*.83+i*Math.PI*.21;
          ctx.save();
          ctx.translate(size*.52,trunkEnd+27);
          ctx.rotate(az);
          ctx.drawImage(atlas,-40,-(83+random()*24),80,102);
          ctx.restore();
        }
        return;
      }
      const count=kind===0 ? 14 : 20;
      for(let i=0;i<count;i++){
        const t=i/(count-1);
        const y=kind===0 ? (size*.49-t*size*.35) : (size*.64-t*size*.58);
        const spread=kind===0 ? Math.sin(t*Math.PI*.85+.35)*size*.28
          : Math.sin(Math.PI*(t*.8+.13))*size*.21*(1-t*.39);
        const x=size*.51+(i%2 ? -1 : 1)*spread*(.48+random()*.52);
        const width=(kind===0 ? 108 : 94)*(1-t*.22)*(1+random()*.41);
        ctx.strokeStyle='#655840';
        ctx.lineWidth=kind===0 ? 9-t*4 : 5-t*2;
        ctx.beginPath(); ctx.moveTo(size*.51,y+size*.19); ctx.lineTo(x,y); ctx.stroke();
        ctx.drawImage(atlas,x-width/2,y-width*.37,width,width*.75);
      }
    });
  }
  const distantMaterials=[0,1,2].map(kind=>leafMaterial(distantMap(kind)));
  const shapes=trunk.map((_,kind)=>[shape(kind,0),shape(kind,1)]);
  const distantGeo=[.96,.72,.59].map((width,kind)=>{
    const height=Math.max(...shapes[kind].map(({wood,leaves})=>{
      wood.computeBoundingBox();leaves.computeBoundingBox();
      return Math.max(wood.boundingBox.max.y,leaves.boundingBox.max.y);
    }));
    const builder=geometryBuilder();
    cluster(builder,v(0,height*.5,0),width,height,0,0);
    cluster(builder,v(0,height*.5,0),width,height,Math.PI/2,0);
    return builder.geometry();
  });
  // Middle level of detail: four crossed cards instead of two, so trees between the detailed
  // zone and the horizon keep their volume from every angle (three LOD levels in total).
  const middleGeo=[.96,.72,.59].map((width,kind)=>{
    distantGeo[kind].computeBoundingBox();
    const height=distantGeo[kind].boundingBox.max.y;
    const builder=geometryBuilder();
    for(let k=0;k<4;k++)cluster(builder,v(0,height*.5,0),width,height,k*Math.PI/4,0);
    return builder.geometry();
  });
  const transform=new T.Object3D(), tint=new T.Color();

  function plant(parent,trees) {
    const groups=[];
    for(let kind=0;kind<shapes.length;kind++) {
      const family=trees.filter(tree=>tree.kind===kind);
      if(!family.length) continue;
      const bounds=new T.Box3();
      for(const {x,y,z,h} of family) {
        bounds.expandByPoint(v(x-h,y-h*.08,z-h));
        bounds.expandByPoint(v(x+h,y+h*1.3,z+h));
      }
      const sphere=bounds.getBoundingSphere(new T.Sphere());
      const far=new T.InstancedMesh(distantGeo[kind],distantMaterials[kind],family.length);
      far.name='Tree billboards (distant)';
      far.userData.sharedGeometry=true;
      far.boundingSphere=sphere;
      parent.add(far);
      const mid=new T.InstancedMesh(middleGeo[kind],distantMaterials[kind],family.length);
      mid.name='Tree crowns (middle detail)';
      mid.userData.sharedGeometry=true;
      mid.boundingSphere=sphere;
      parent.add(mid);
      const detail=shapes[kind].map((form,variant)=>{
        const capacity=family.filter(tree=>tree.variant===variant).length;
        if(!capacity) return null;
        const stem=new T.InstancedMesh(form.wood,trunk[kind],capacity);
        const crown=new T.InstancedMesh(form.leaves,foliage[kind],capacity);
        stem.name='Tree stems';crown.name='Tree crowns';
        for(const mesh of [stem,crown]) {
          mesh.userData.sharedGeometry=true;
          mesh.boundingSphere=sphere;
          parent.add(mesh);
        }
        return {stem,crown};
      });
      groups.push({family,far,mid,detail,near:new Set()});
    }
    let previousKey;
    return (point,quality)=>{
      const x=Math.round(point.x/8)*8,z=Math.round(point.z/8)*8;
      const key=x+','+z+','+quality;
      if(key===previousKey) return;
      previousKey=key;
      const radius=quality==='low' ? 78 : quality==='medium' ? 123 : 178;
      const middle=radius*(quality==='low' ? 1.6 : 2.2);
      for(const {family,far,mid,detail,near} of groups) {
        const sizes=[0,0,0,0];
        for(const tree of family) {
          const width=tree.h*(tree.canopyOak ? 1.12+tree.seed*.28 : .86+tree.seed*.28);
          transform.position.set(tree.x,tree.y,tree.z);
          transform.rotation.set(0,tree.seed*Math.PI*2,0);
          transform.scale.set(width,tree.h,width);
          transform.updateMatrix();
          tint.setScalar(.78+tree.seed*.22);
          const threshold=radius+(near.has(tree) ? 12 : -6);
          if((tree.x-x)**2+(tree.z-z)**2<threshold**2) {
            near.add(tree);
            const {stem,crown}=detail[tree.variant], index=sizes[tree.variant]++;
            stem.setMatrixAt(index,transform.matrix);
            crown.setMatrixAt(index,transform.matrix);
            crown.setColorAt(index,tint);
          } else if((tree.x-x)**2+(tree.z-z)**2<middle**2) {
            near.delete(tree);
            const index=sizes[3]++;
            mid.setMatrixAt(index,transform.matrix);
            mid.setColorAt(index,tint);
          } else {
            near.delete(tree);
            const index=sizes[2]++;
            far.setMatrixAt(index,transform.matrix);
            far.setColorAt(index,tint);
          }
        }
        function refresh(mesh,count) {
          mesh.count=count;
          mesh.visible=Boolean(count);
          mesh.instanceMatrix.needsUpdate=true;
          if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
        }
        refresh(far,sizes[2]);
        refresh(mid,sizes[3]);
        detail.forEach((meshes,variant)=>{
          if(!meshes) return;
          refresh(meshes.stem,sizes[variant]);
          refresh(meshes.crown,sizes[variant]);
        });
      }
    };
  }
  return {plant,update:time=>{breeze.value=time;}};
}
