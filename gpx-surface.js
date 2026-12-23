'use strict';

// Alpha decals let cracks and repairs vary along the route without another material per patch.
function createGpxWear(T) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d');
  let seed=19371;
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  function joint(points,width) {
    ctx.beginPath();
    points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.strokeStyle='#938f8669';
    ctx.lineWidth=width+2;
    ctx.stroke();
    ctx.strokeStyle='#0d1015f5';
    ctx.lineWidth=width;
    ctx.stroke();
  }
  for (let tile=0;tile<4;tile++) {
    ctx.save();
    ctx.translate(tile%2*256,Math.floor(tile/2)*256);
    if (tile===1 || tile===3) {
      ctx.beginPath();
      [[21,68],[52,33],[125,37],[169,52],[206,102],[240,141],[211,204],[156,228],[74,207],[39,161]]
        .forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath();
      const fill=ctx.createLinearGradient(31,42,213,220);
      fill.addColorStop(0,'#62616735');
      fill.addColorStop(.52,'#27262e95');
      fill.addColorStop(1,'#312e3350');
      ctx.fillStyle=fill;
      ctx.fill();
      ctx.strokeStyle='#2323297c';
      ctx.lineWidth=2.5;
      ctx.stroke();
    }
    const cracks=tile===3 ? 6 : 3;
    for (let c=0;c<cracks;c++) {
      let x=18+random()*35, y=38+random()*180;
      const line=[[x,y]];
      while(x<226) {
        x+=12+random()*22;
        y=Math.max(17,Math.min(237,y+(random()-.5)*32));
        line.push([x,y]);
      }
      joint(line,1.5+random()*2.4);
      for (let j=2;j<line.length-2;j+=3) {
        const [sx,sy]=line[j], sign=random()<.5 ? -1 : 1;
        joint([[sx,sy],[sx-10,sy+13*sign],[sx-22-random()*18,sy+26*sign]],.8+random()*.7);
      }
    }
    ctx.fillStyle=tile===0 ? '#a48c5b80' : '#a39b8d54';
    for (let i=0;i<190;i++) {
      const x=25+random()*205,y=22+random()*212;
      ctx.fillRect(x,y,1+random()*2,1+random());
    }
    ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return new T.MeshStandardMaterial({map:texture,vertexColors:true,roughness:1,transparent:true,
    alphaTest:.055,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
}

function gpxWearUV(variant) {
  const x=variant%2*.5, y=(variant<2 ? .5 : 0), inset=3/512;
  return [[x+inset,y+inset],[x+inset,y+.5-inset],[x+.5-inset,y+.5-inset],[x+.5-inset,y+inset]];
}

function createGpxMoss(T) {
  const canvas=document.createElement('canvas');
  canvas.width=128;
  canvas.height=256;
  const ctx=canvas.getContext('2d');
  const palette=['#817f65','#a5a787','#646b53','#929c81'];
  for (let i=0;i<55;i++) {
    const x=17+(i*43)%96, length=45+(i*31)%202;
    ctx.beginPath();
    ctx.moveTo(x,1);
    for(let y=7;y<=length;y+=8) ctx.lineTo(x+Math.sin(y*.085+i)*3+Math.sin(y*.026+i)*5,y);
    ctx.strokeStyle=palette[i%palette.length];
    ctx.lineWidth=1.1+(i%5)*.40;
    ctx.stroke();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:.22,roughness:.91});
}
