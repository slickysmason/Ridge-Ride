'use strict';

function createSeminoleBuildings(T,{ground,shade,nearest,batch,asRing,polygon,box,inRing}) {
  const col=hex=>new T.Color(hex);
  const stucco=[0xcdb695,0xd0c8b2,0xb7c0b9,0xe2d4bd,0xb8aa8f,0xc8b79d].map(col);
  const siding=[0xbab9aa,0x9aada9,0xbcaa8a,0xa1a6a7].map(col);
  const bricks=[0xa8795f,0x976453,0xac8870,0xb2967d].map(col);
  const roofTones=[0x665c50,0x554d46,0x534d4a,0x70584a,0x50595a].map(col);
  const frame=col(0xd0ccba), concrete=col(0x9b9587), recess=col(0x4e514d);
  const trimDark=col(0x6e7267), windowClear=col(0xe4edf2);
  const doors=[0x596869,0x67513d,0x5f463b,0x6b7568].map(col);

  function texture(size, draw) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    draw(canvas.getContext('2d'),size);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  function masonry(kind) {
    const map=texture(256,(ctx,n)=>{
      const pixels=ctx.createImageData(n,n);
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        let tint=225, row=Math.floor(y/12);
        const grit=(shade(x*19+y*977)-.5)*26;
        if(kind==='brick') {
          const column=Math.floor((x+(row%2)*16)/32);
          tint=y%12<2 || (x+(row%2)*16)%32<2 ? 142 : 191+shade(row*79+column)*53;
        } else if(kind==='siding') {
          tint=251-54*Math.exp(-(y%27)*.48)-14*Math.exp(-((y%27-25)**2)*.20);
        } else if(kind==='roof') {
          const course=Math.floor(y/18), seam=(x+(course%2)*13)%26;
          tint=202+shade(course*19+Math.floor(x/26))*42-(y%18<2 || seam<1 ? 42 : 0);
        } else {
          tint+=6*Math.sin(x*.065+y*.07)+5*Math.sin(y*.17-x*.05);
        }
        const p=(y*n+x)*4;
        pixels.data.set([tint+grit,tint+grit,tint+grit,255],p);
      }
      ctx.putImageData(pixels,0,0);
    });
    map.wrapS=map.wrapT=T.RepeatWrapping;
    return map;
  }
  const windowMap=texture(128,(ctx,n)=>{
    const reflection=ctx.createLinearGradient(0,0,n*.15,n);
    reflection.addColorStop(0,'#9aaab0');
    reflection.addColorStop(.33,'#6b8891');
    reflection.addColorStop(.61,'#52666a');
    reflection.addColorStop(1,'#273936');
    ctx.fillStyle=reflection;
    ctx.fillRect(0,0,n,n);
    ctx.fillStyle='#c8d7d625';
    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(n*.62,0); ctx.lineTo(0,n*.78); ctx.fill();
    ctx.fillStyle='#27322850'; ctx.fillRect(0,n*.84,n,n*.16);
  });

  const makeMat=(map,roughness=.88)=>new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness,map
  });
  const materials={
    brick:makeMat(masonry('brick')), siding:makeMat(masonry('siding')),
    stucco:makeMat(masonry('stucco')), roof:makeMat(masonry('roof')),
    glazing:makeMat(windowMap,.43), trim:makeMat(null,.83)
  };
  function materialsBatch() {
    const parts=Object.fromEntries(Object.keys(materials).map(key=>[key,batch()]));
    return {parts,attach:(parent)=>Object.keys(parts).forEach(key=>parts[key].mesh(parent,materials[key]))};
  }

  function build(parts,[height,id,...rings],school=false) {
    const outline=asRing(rings[0]);
    if (outline.length<3) return;
    const area=Math.abs(T.ShapeUtils.area(outline));
    const center=outline.reduce((v,p)=>v.add(p),new T.Vector2()).multiplyScalar(1/outline.length);
    let mainAxis=outline[1].clone().sub(outline[0]);
    for(let i=1;i<outline.length;i++) {
      const span=outline[(i+1)%outline.length].clone().sub(outline[i]);
      if (span.lengthSq()>mainAxis.lengthSq()) mainAxis=span;
    }
    mainAxis.normalize();
    const across=new T.Vector2(-mainAxis.y,mainAxis.x);
    const long=outline.map(p=>p.dot(mainAxis)), short=outline.map(p=>p.dot(across));
    const loX=Math.min(...long), hiX=Math.max(...long), loZ=Math.min(...short), hiZ=Math.max(...short);
    const length=hiX-loX, width=hiZ-loZ;
    const footprintRectangular=width>0 && area/(length*width)>.90 && rings.length===1;
    const residential=!school && height<6.5 && area<360 && width<19;
    const roofPitch=residential && footprintRectangular;
    const kind=school ? 'brick' : residential ? (shade(id+6)>.39 ? 'siding' : 'stucco')
      : (shade(id+6)>.46 ? 'brick' : 'stucco');
    const tones={siding,stucco,brick:bricks}[kind];
    const wallTint=school ? new T.Color(0xece9e0) : tones[Math.floor(shade(id)*tones.length)];
    const roofTint=school ? new T.Color(0x777e82) : roofTones[Math.floor(shade(id+841)*roofTones.length)];
    const accent=school ? new T.Color(0x2c527d) : doors[Math.floor(shade(id+79)*doors.length)];
    const base=ground(center.x,center.y)+.14;
    const walls=Math.max(2.5,height-(roofPitch ? .8 : 0));
    const wallTop=base+walls;
    const floors=school || residential ? 1 : Math.max(1,Math.min(8,Math.round(walls/3.15)));
    const floorHeight=walls/floors;

    for(let ringIndex=0;ringIndex<rings.length;ringIndex++) {
      const ring=asRing(rings[ringIndex]);
      const orientation=(T.ShapeUtils.isClockWise(ring) ? -1 : 1)*(ringIndex ? -1 : 1);
      for(let side=0;side<ring.length;side++) {
        const a=ring[side], b=ring[(side+1)%ring.length];
        const dx=b.x-a.x, dz=b.y-a.y, span=Math.hypot(dx,dz);
        if(span<.16) continue;
        const nx=dz/span*orientation, nz=-dx/span*orientation;
        const at=(x,y,d)=>[a.x+dx*x/span+nx*d,base+y,a.y+dz*x/span+nz*d];
        function panel(out,start,finish,low,high,offset,color,repeat=0) {
          const uv=repeat ? [[0,0],[(finish-start)/repeat,0],[(finish-start)/repeat,(high-low)/repeat],[0,(high-low)/repeat]]
            : [[0,0],[1,0],[1,1],[0,1]];
          out.quad(at(start,low,offset),at(finish,low,offset),at(finish,high,offset),at(start,high,offset),color,uv);
        }
        const wall=wallTint.clone().multiplyScalar(.91+shade(id+side*379)*.13);
        panel(parts[kind],0,span,0,walls,0,wall,2.1);
        const lowA=Math.min(base-.45,ground(a.x,a.y)-.22);
        const lowB=Math.min(base-.45,ground(b.x,b.y)-.22);
        const footingA=at(0,.30,.023), footingB=at(span,.30,.023);
        parts.trim.quad([footingA[0],lowA,footingA[2]],[footingB[0],lowB,footingB[2]],
          footingB,footingA,concrete);
        panel(parts.trim,0,span,walls-.23,walls-.08,.053,trimDark);
        if(!roofPitch) panel(parts.trim,0,span,walls-.08,walls+.20,.08,wall);
        if(span<2.6) continue;

        const centerX=(a.x+b.x)/2, centerZ=(a.y+b.y)/2;
        const near=Boolean(nearest(centerX,centerZ,96)[0]);
        const commercial=!residential && span>11 && shade(id+side+38)>.38;
        const bayCount=Math.max(1,Math.min(25,Math.floor(span/(commercial?3.15:3.35))));
        const doorBay=ringIndex===0 && span>5 && (side===0 || shade(id+side*6)>.84) ? Math.floor(bayCount*.5) : -1;
        const bay=span/bayCount;
        for(let floor=0;floor<floors;floor++) {
          const sill=floor*floorHeight+(commercial && floor===0 ? .49 : floorHeight*.30);
          const head=Math.min(walls-.34,sill+Math.min(floorHeight*.49,1.63));
          if(head<=sill+.4) continue;
          for(let i=0;i<bayCount;i++) {
            const mid=(i+.5)*bay;
            const opening=Math.min(bay*.58,commercial ? 2.15 : 1.5);
            const isDoor=floor===0 && i===doorBay;
            const width=isDoor ? Math.min(1.24,bay*.54) : opening;
            const l=mid-width/2,r=mid+width/2;
            const bottom=isDoor ? .04 : sill, top=isDoor ? Math.min(walls-.3,2.35) : head;
            if(near) {
              panel(parts.trim,l-.10,r+.10,bottom-.075,top+.105,.036,residential ? frame : trimDark);
              panel(parts.trim,l-.028,r+.028,bottom,top,.046,recess);
            }
            panel(isDoor ? parts.trim : parts.glazing,l+.021,r-.021,bottom+.025,top-.025,.055,
              isDoor ? accent : windowClear.clone().multiplyScalar(.72+shade(id+i*23+side*33+floor)*.24));
            if (!near) continue;
            if(!isDoor) {
              panel(parts.trim,mid-.028,mid+.028,bottom,top,.071,frame);
              const transom=bottom+(top-bottom)*.57;
              panel(parts.trim,l,r,transom-.018,transom+.023,.072,frame);
              panel(parts.trim,l-.12,r+.12,bottom-.09,bottom-.025,.11,concrete);
              if (residential && bay>2.7 && shade(id+197)>.66) {
                panel(parts.trim,l-.39,l-.14,bottom,top,.065,accent);
                panel(parts.trim,r+.14,r+.39,bottom,top,.065,accent);
              }
            } else {
              panel(parts.glazing,l+.15,r-.15,top-.75,top-.17,.071,windowClear);
              const handle=r-.18;
              panel(parts.trim,handle-.023,handle+.023,bottom+.84,bottom+1.05,.084,frame);
              parts.trim.quad(at(l-.24,-.035,0),at(r+.24,-.035,0),
                at(r+.24,-.035,.62),at(l-.24,-.035,.62),concrete);
              if(commercial || shade(id+53)>.55) {
                parts.trim.quad(at(l-.27,top+.33,0),at(r+.27,top+.33,0),
                  at(r+.27,top+.13,.88),at(l-.27,top+.13,.88),accent);
                panel(parts.trim,l-.27,r+.27,top+.04,top+.13,.88,trimDark);
              }
            }
          }
        }
      }
    }

    if(roofPitch) {
      const overhang=.24, depth=width*.50+overhang;
      const mid=(loZ+hiZ)/2;
      const rise=Math.min(2.8,Math.max(.62,width*(.18+shade(id+621)*.10)));
      const outset=(x,z,y)=>[mainAxis.x*x+across.x*z,y,mainAxis.y*x+across.y*z];
      const hip=shade(id+389)>.35 && length>width*1.25 ? Math.min(length*.21,width*.38) : 0;
      const ridgeA=outset(loX+hip,mid,wallTop+rise), ridgeB=outset(hiX-hip,mid,wallTop+rise);
      const corners=[outset(loX-overhang,mid-depth,wallTop),outset(hiX+overhang,mid-depth,wallTop),
        outset(hiX+overhang,mid+depth,wallTop),outset(loX-overhang,mid+depth,wallTop)];
      parts.roof.quad(corners[0],corners[1],ridgeB,ridgeA,roofTint);
      parts.roof.quad(ridgeA,ridgeB,corners[2],corners[3],roofTint.clone().multiplyScalar(.86));
      parts[hip ? 'roof' : kind].tri(corners[3],corners[0],ridgeA,hip ? roofTint : wallTint);
      parts[hip ? 'roof' : kind].tri(corners[1],corners[2],ridgeB,hip ? roofTint : wallTint);
      for(let i=0;i<4;i++) {
        const a=corners[i], b=corners[(i+1)%4];
        parts.trim.quad([a[0],a[1]-.10,a[2]],[b[0],b[1]-.10,b[2]],b,a,frame);
      }
    } else {
      polygon(parts.roof,rings,()=>wallTop,roofTint.clone().multiplyScalar(1.13));
      if(area>170 && inRing(center.x,center.y,rings[0]) &&
        !rings.slice(1).some(ring=>inRing(center.x,center.y,ring))) {
        box(parts.trim,center.x,center.y,wallTop,.44,1.25,.84,concrete);
        box(parts.trim,center.x,center.y,wallTop+.44,.08,1.29,.88,trimDark);
      }
    }
  }
  return {build,materialsBatch};
}
