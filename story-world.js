'use strict';

/* The past, along whatever real road you're on. Each era has its own sky, road surface and roadside:
   things are placed every 24 m ahead of you and cleared behind. Every object is one merged mesh with
   painted-on colors, so a whole era costs about as many draw calls as a street of houses. */
const storyLooks={
  river:{high:0x3f86c4,low:0xffd89a,cloud:.12,light:0xffdca0,strength:2.7,ambient:1.55,direction:[-80,46,-40],fog:0xd6cba9,density:1.1,glow:1.15,gold:true,gloom:0},
  freeze:{high:0x0a1330,low:0x2a3d68,cloud:.1,light:0xa9c2ff,strength:.95,ambient:1.3,direction:[50,80,-60],fog:0x1d2b4c,density:1.25,glow:.25,gold:false,gloom:0,night:true},
  boom:{high:0x2391d8,low:0xd2eef2,cloud:.22,light:0xfff0d0,strength:2.95,ambient:1.7,direction:[-50,96,-40],fog:0xc3dde2,density:.9,glow:1,gold:false,gloom:0},
  ice:{high:0x5a9bcc,low:0xf6e6bd,cloud:.26,light:0xfff0d2,strength:2.5,ambient:1.6,direction:[70,52,-44],fog:0xd3cfba,density:1.15,glow:.9,gold:false,gloom:0},
  apollo:{high:0x4f86c6,low:0xffdcab,cloud:.2,light:0xffd09a,strength:2.7,ambient:1.5,direction:[95,30,-30],fog:0xd6c6ad,density:1,glow:1.2,gold:true,gloom:0},
  between:{high:0x160a34,low:0x8a4ab0,cloud:.6,light:0xe2b8ff,strength:1.3,ambient:1.5,direction:[-30,90,-50],fog:0x54307c,density:1.7,glow:.7,gold:false,gloom:0}
};

function createStoryScene(T){
  const root=new T.Group();root.name='Story world';
  const paint=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),glow=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const SLOT=24,AHEAD=13,BEHIND=1;
  const hash=(a,b=0)=>{const v=Math.sin(a*127.1+b*311.7+17.3)*43758.5453;return v-Math.floor(v);};

  // ---------- A small workshop: shapes in, one mesh out ----------
  const unit={box:new T.BoxGeometry(1,1,1),ball:new T.IcosahedronGeometry(.5,1),tube:new T.CylinderGeometry(.5,.5,1,9),cone:new T.ConeGeometry(.5,1,9),ring:new T.TorusGeometry(.5,.028,5,26),taper:new T.CylinderGeometry(.32,.5,1,8)};
  const flat=Object.fromEntries(Object.entries(unit).map(([name,shape])=>[name,shape.index ? shape.toNonIndexed() : shape]));
  class Kit{
    constructor(){this.p=[];this.n=[];this.c=[];this.m=new T.Matrix4();this.q=new T.Quaternion();this.e=new T.Euler();this.v=new T.Vector3();this.color=new T.Color();}
    add(shape,color,x,y,z,w=1,h=w,d=w,rx=0,ry=0,rz=0){
      const g=flat[shape],pos=g.attributes.position,nor=g.attributes.normal;
      this.m.compose(new T.Vector3(x,y,z),this.q.setFromEuler(this.e.set(rx,ry,rz)),new T.Vector3(w,h,d));
      const turn=new T.Matrix3().getNormalMatrix(this.m);this.color.set(color);
      for(let i=0;i<pos.count;i++){
        this.v.fromBufferAttribute(pos,i).applyMatrix4(this.m);this.p.push(this.v.x,this.v.y,this.v.z);
        this.v.fromBufferAttribute(nor,i).applyMatrix3(turn).normalize();this.n.push(this.v.x,this.v.y,this.v.z);
        this.c.push(this.color.r,this.color.g,this.color.b);
      }
      return this;
    }
    // A pole between two points.
    bar(color,a,b,r){
      const from=new T.Vector3(...a),to=new T.Vector3(...b),mid=from.clone().add(to).multiplyScalar(.5),dir=to.clone().sub(from),len=dir.length();
      const e=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()));
      return this.add('tube',color,mid.x,mid.y,mid.z,r*2,len,r*2,e.x,e.y,e.z);
    }
    mesh(material=paint){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
      const mesh=new T.Mesh(g,material);mesh.castShadow=true;return mesh;
    }
  }
  const make=(build,material)=>{const kit=new Kit();build(kit);return kit.mesh(material);};
  function board(lines,{w=5,h=2.4,back='#f4e7c4',ink='#8a2b1c',size=74}={}){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=Math.round(512*h/w);
    const pen=canvas.getContext('2d');pen.fillStyle=back;pen.fillRect(0,0,512,canvas.height);
    pen.strokeStyle=ink;pen.lineWidth=9;pen.strokeRect(12,12,488,canvas.height-24);pen.fillStyle=ink;pen.textAlign='center';pen.textBaseline='middle';
    lines.forEach((text,i)=>{let px=i ? size*.62 : size;pen.font='900 '+px+'px Georgia,serif';while(pen.measureText(text).width>455 && px>14){px-=3;pen.font='900 '+px+'px Georgia,serif';}pen.fillText(text,256,canvas.height*(i+1)/(lines.length+1));});
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map,side:T.DoubleSide}));
  }
  function person(kit,x,z,{coat='#3d4f6b',legs='#2b2b30',skin='#d9a37c',hat=null,sit=false,turn=0}={}){
    const y=sit ? -.38 : 0;
    if(sit)kit.add('box',legs,x+Math.sin(turn)*.22,.5,z+Math.cos(turn)*.22,.34,.16,.5,0,turn);else kit.add('taper',legs,x,.45,z,.34,.9,.26);
    kit.add('taper',coat,x,1.18+y,z,.46,.68,.32).add('ball',skin,x,1.68+y,z,.25,.29,.25);
    for(const s of [-1,1]){const a=turn+s*.42;kit.add('ball','#22170f',x-Math.sin(turn ? -a : a)*.115,1.71+y,z-Math.cos(a)*.115,.035);}
    for(const side of [-1,1])kit.add('tube',coat,x+side*.27*Math.cos(turn),1.12+y,z-side*.27*Math.sin(turn),.11,.6,.11,0,0,side*.18);
    if(hat)kit.add('tube',hat,x,1.79+y,z,.5,.03,.5).add('tube',hat,x,1.87+y,z,.27,.16,.27);
  }
  const wheel=(kit,color,x,y,z,r,spokes=8)=>{
    kit.add('ring',color,x,y,z,r*2,r*2,r*2.4,0,Math.PI/2);
    for(let i=0;i<spokes/2;i++)kit.add('box',color,x,y,z,.025,r*1.94,.03,i*Math.PI*2/spokes);
  };
  const wood='#7a5a3a',darkwood='#4f3a28',tin='#8f979b',leaf='#3f6b32';

  // ---------- Things that stand by the road. Front faces the road (+x is toward it) ----------
  const things={
    fence:kit=>{for(let i=0;i<4;i++){const z=-6+i*4;for(let r=0;r<3;r++)kit.bar(r%2 ? '#8a7356' : '#9a8465',[(i%2 ? .2 : -.2),.3+r*.33,z-2.2],[(i%2 ? -.2 : .2),.3+r*.33,z+2.2],.07);}},
    cabin:kit=>{kit.add('box','#8d7657',-3,1.9,0,5,2.7,6.4).add('box',tin,-3.9,3.75,0,3.7,.1,7.4,0,0,.42).add('box',tin,-.95,3.6,0,4.2,.1,7.4,0,0,-.36)
      .add('box','#6f5a40',.3,.45,0,1.9,.12,6.2).add('box','#2c2119',-.47,1.6,0,.06,2,.95).add('box','#b9c9cf',-.47,1.95,2,.06,.85,.8).add('box','#b9c9cf',-.47,1.95,-2,.06,.85,.8).add('box','#7d4e3c',-5.2,2.6,2.2,.9,5,.9);
      for(const z of [-2.9,-1,1,2.9])kit.bar(wood,[1.1,.4,z],[1.1,2.8,z],.06);person(kit,.4,1.5,{coat:'#8c6b4a',sit:true,hat:'#c9b27c',turn:Math.PI/2});},
    oxcart:kit=>{kit.add('box',wood,0,1.05,1.6,1.4,.16,2.6).add('box',wood,-.7,1.35,1.6,.07,.5,2.6).add('box',wood,.7,1.35,1.6,.07,.5,2.6).add('ball','#c9b27c',0,1.5,1.6,1.3,.8,2.3);
      wheel(kit,darkwood,-.85,.75,1.8,.75,10);wheel(kit,darkwood,.85,.75,1.8,.75,10);kit.bar(wood,[0,.95,.4],[0,1.05,-2.6],.06);cow(kit,'#7b4a2c',0,-2.4);},
    cattle:kit=>{cow(kit,'#8a5a36',-1.5,-1.6,.5);cow(kit,'#c7a884',-3.6,1.2,-.7);cow(kit,'#4b3224',-5,-2.4,1.9);},
    barrels:kit=>{for(const [x,z,y] of [[0,0,.45],[.8,.3,.45],[.35,-.75,.45],[.4,-.1,1.3]])kit.add('tube','#8a653f',x,y,z,.62,.86,.62).add('tube','#3b3b3b',x,y+.22,z,.65,.05,.65).add('tube','#3b3b3b',x,y-.22,z,.65,.05,.65);
      for(let i=0;i<4;i++)kit.add('box','#a98a5c',-1.2-(i%2)*.9,.35+Math.floor(i/2)*.7,-.3,.8,.65,.8,0,i);},
    grove:kit=>{for(const x of [0,-6])for(const z of [-9,-3,3,9]){const s=.9+hash(x,z)*.25;kit.add('tube',darkwood,x,.6,z,.24,1.2,.24).add('ball','#4c6a45',x,2.3*s,z,3.2*s,2.9*s,3.2*s).add('ball','#8ea6a6',x,3*s,z,2.5*s,1.7*s,2.5*s);
      for(let i=0;i<7;i++){const a=i*2.4+x,b=1.7+hash(i,z)*1.5;kit.add('ball','#e08a24',x+Math.cos(a)*1.45*s,b*s,z+Math.sin(a)*1.45*s,.2);}}},
    woodpile:kit=>{for(let i=0;i<9;i++)kit.bar(i%2 ? '#6b4a30' : '#7d5a3b',[-.55+(i%3)*.5,.16+Math.floor(i/3)*.26,-.8],[-.5+(i%3)*.5,.2+Math.floor(i/3)*.26,.8],.13);},
    frostcabin:kit=>{things.cabin(kit);kit.add('box','#dfe9f2',-3.9,3.86,0,3.6,.07,7.3,0,0,.42).add('box','#dfe9f2',-.95,3.71,0,4.1,.07,7.3,0,0,-.36);},
    modelt:kit=>{modelT(kit,'#1d1f22');person(kit,1.7,1.4,{coat:'#d8cba6',hat:'#efe5c8'});},
    tincan:kit=>{modelT(kit,'#2d3a2c');kit.add('box','#d9cfae',-2.1,1.35,.3,2.6,.06,3.2,0,0,.42);for(const z of [-1.2,1.8])kit.bar(wood,[-3.2,0,z],[-3.2,.9,z],.04);
      kit.add('box',wood,-2.6,.5,3,1.2,.06,.8);person(kit,-2.2,2.1,{coat:'#b5533c',sit:true,hat:'#e8dcb8'});person(kit,-3.4,3.5,{coat:'#4d7a8c',hat:'#c2a35c'});kit.add('tube',tin,-2.6,.64,3,.18,.22,.18).add('tube','#b03a2e',-2.3,.64,3.1,.14,.2,.14).add('tube',tin,0,1.52,-1.72,.12,.17,.12);},
    booth:kit=>{kit.add('box','#f2d8a0',-1.6,1.1,0,2,2.2,3).add('box','#c9553f',-1.4,2.5,0,3,.12,3.8,0,0,-.1).add('box','#fff6df',-.55,1.05,0,.12,.1,2.6);person(kit,.4,.4,{coat:'#f0ead6',hat:'#f0ead6',legs:'#e6dfc9'});for(let i=0;i<5;i++)kit.bar('#d9c18c',[1.2,0,-5+i*2.5],[1.2,1.1,-5+i*2.5],.03).add('box',['#d8433b','#f1c64b','#3f82b5'][i%3],1.2,1,-4.8+i*2.5,.03,.24,.4);},
    arch:kit=>{for(const z of [-3,3])kit.add('box','#efc9a4',-1,2,z,1.1,4,1.1).add('box','#d98c62',-1,4.1,z,1.4,.25,1.4).add('ball','#efc9a4',-1,4.5,z,.7);kit.add('box','#efc9a4',-1,3.7,0,.7,.6,5).add('box','#b9ab92',-4,.3,0,4,.5,5).add('box','#b9ab92',-5.5,1.3,-1.5,.3,2.4,2.2);kit.bar(wood,[-3,0,2],[-3.6,3.2,2.2],.05).bar(wood,[-3,0,2.7],[-3.6,3.2,2.9],.05);},
    glyptodont:kit=>{kit.add('ball','#8b7a5c',0,.95,0,1.7,1.55,2.5).add('ball','#a08d6b',0,1.25,0,1.4,1.05,2);for(let i=0;i<26;i++){const a=i*2.4,r=.3+(i%5)*.12;kit.add('ball','#6d5f46',Math.cos(a)*r*1.35,1.05+.62*Math.sqrt(Math.max(0,1-r*r*1.15)),Math.sin(a)*r*1.9,.2,.1,.2);}
      kit.add('ball','#7a6a52',0,.75,-1.5,.6,.6,.8).add('cone','#6d5f46',0,.6,1.8,.42,1.5,.42,-1.85);for(const x of [-.5,.5])for(const z of [-.7,.7])kit.add('tube','#6a5b45',x,.25,z,.34,.5,.34);},
    sloth:kit=>{kit.add('ball','#6b4a30',-1,1.9,0,2.1,3.2,2.2).add('ball','#76533a',-.5,3.7,0,1.3,1.6,1.3).add('ball','#8a6749',0,4.7,0,.85,.75,.75).add('ball','#4b3423',.42,4.6,0,.3,.26,.3).bar('#6b4a30',[-.2,3.8,.5],[1.3,4.5,.35],.2).bar('#6b4a30',[-.2,3.8,-.5],[1.3,4.9,-.35],.2).add('taper','#5d3f29',-2,.6,0,1,2.2,1,0,0,1.2);
      for(const z of [-.7,.7])kit.add('ball','#5d3f29',-.5,.45,z,1.3,.9,.8);kit.add('tube',darkwood,1.7,3,0,.5,6,.5).add('ball',leaf,1.7,6.6,0,4,3,4).add('ball','#527a3a',2.4,5.6,.8,2.4,1.7,2.4);},
    grass:kit=>{for(let i=0;i<34;i++){const a=hash(i,4)*7-5,b=hash(i,9)*18-9,h=.7+hash(i,2)*.9;kit.add('cone',i%3 ? '#c4ad66' : '#a99a55',a,h/2,b,.16,h,.05,(hash(i)-.5)*.4,i,(hash(i,1)-.5)*.5);}},
    boulders:kit=>{kit.add('ball','#9a958a',0,.5,0,1.9,1.3,1.6,0,.4).add('ball','#86827a',-1.6,.35,1.1,1.2,.9,1.3).add('ball','#a8a294',-.7,.25,-1.6,.9,.6,1);},
    bones:kit=>{for(let i=0;i<6;i++)for(const s of [-1,1])kit.bar('#e8e0cb',[0,.25,-1.2+i*.45],[s*.75,.75,-1.2+i*.45],.045).bar('#e8e0cb',[s*.75,.75,-1.2+i*.45],[s*.45,1.25,-1.15+i*.45],.04);kit.bar('#ddd3ba',[0,.2,-1.6],[0,.25,1.6],.09).add('ball','#e8e0cb',0,.4,-2.2,.7,.6,.9);},
    sedan:kit=>{car(kit,'#7fb2b5');person(kit,1.9,-.6,{coat:'#d6603f'});person(kit,1.8,.5,{coat:'#f0e7d0',legs:'#46618a'});},
    wagon:kit=>{car(kit,'#c9b037',true);person(kit,-.2,1.2,{coat:'#5f8f5a'});for(const [x,z,c] of [[2,1.5,'#c94f4f'],[2,2.5,'#4f77c9']]){kit.add('box','#e8e8e8',x,.45,z,.5,.05,.5).add('box',c,x-.25,.75,z,.05,.55,.5);person(kit,x,z,{coat:c,sit:true,turn:Math.PI/2});}},
    tent:kit=>{for(const s of [-1,1])kit.add('box',s>0 ? '#c97f3a' : '#b56f30',-1.8+s*.62,.95,0,.06,2.2,3.2,0,0,s*.62);kit.bar(tin,[-1.8,0,1.65],[-1.8,1.95,1.65],.03);person(kit,.6,-.8,{coat:'#6a4f8f'});kit.add('tube','#333333',.7,.7,1.2,.6,.18,.6);for(let i=0;i<3;i++)kit.bar('#333333',[.7,.65,1.2],[.7+Math.cos(i*2.1)*.35,0,1.2+Math.sin(i*2.1)*.35],.02);},
    crowd:kit=>{for(let i=0;i<9;i++)person(kit,-1+hash(i,3)*2.6,-4+i*.95,{coat:['#d6603f','#f0e7d0','#4f77c9','#5f8f5a','#e0b13e','#9a4f7d'][i%6],legs:['#46618a','#3a3a40','#a88b5f'][i%3],skin:['#d9a37c','#8a5a3c','#e8bd98'][i%3],hat:i%4===1 ? '#f2ead2' : null,sit:i%3===2,turn:Math.PI/2});},
    clock:kit=>{kit.add('tube','#e9dfc4',0,3.6,0,2.6,.2,2.6,0,0,Math.PI/2).add('ring','#b98d3e',.12,3.6,0,2.75,2.75,3,0,Math.PI/2);for(let i=0;i<12;i++)kit.add('box','#3a2a1c',.13,3.6+Math.cos(i*Math.PI/6)*1.05,Math.sin(i*Math.PI/6)*1.05,.05,i%3 ? .12 : .26,.06,-i*Math.PI/6+0);kit.add('box','#1c1410',.16,4,0,.05,.85,.1).add('box','#1c1410',.16,3.7,.32,.05,.1,.65);}
  };
  function cow(kit,color,x,z,turn=0){
    const c=Math.cos(turn),s=Math.sin(turn),at=(a,b)=>[x+a*c+b*s,z-a*s+b*c];
    const put=(shape,col,a,y,b,w,h,d)=>{const [px,pz]=at(a,b);kit.add(shape,col,px,y,pz,w,h,d,0,turn);};
    put('ball',color,0,1.05,0,.8,.85,1.7);put('ball',color,0,1.3,-1,.42,.5,.65);for(const a of [-.25,.25]){for(const b of [-.55,.55])put('tube',color,a,.4,b,.16,.8,.16);put('cone','#e6dcc4',a*1.2,1.68,-1,.09,.4,.09);}
  }
  function modelT(kit,color){
    kit.add('box',color,0,1.05,.5,1.45,.6,2).add('box',color,0,.98,-1.05,.95,.55,1.1).add('box','#b9bcc0',0,.98,-1.62,.9,.62,.08).add('box','#2a2723',0,2.02,.55,1.6,.09,2.2).add('box','#15171a',0,.62,0,1.3,.12,3.4);
    for(const x of [-.7,.7]){for(const z of [-.4,1.45])kit.bar('#15171a',[x,1.3,z],[x,2,z],.03);wheel(kit,'#c9b98e',x*1.12,.42,-1.1,.42,10);wheel(kit,'#c9b98e',x*1.12,.42,1.15,.42,10);kit.add('box',color,x*1.12,.88,-1.1,.26,.05,1).add('box',color,x*1.12,.88,1.15,.26,.05,1).add('ball','#ffedb0',x*.55,1.05,-1.7,.2);}
  }
  function car(kit,color,wagon=false){
    kit.add('box',color,0,.62,0,1.9,.5,5).add('box',color,0,1.12,wagon ? .75 : .35,1.6,.55,wagon ? 3.2 : 2.1).add('box','#22303a',0,1.14,wagon ? .75 : .35,1.64,.36,wagon ? 3 : 1.85).add('box','#e4e6e8',0,.5,-2.52,1.85,.14,.1).add('box','#e4e6e8',0,.5,2.52,1.85,.14,.1);
    for(const x of [-.85,.85]){for(const z of [-1.6,1.6])kit.add('tube','#17181a',x,.34,z,.68,.22,.68,0,0,Math.PI/2).add('tube','#d9dcdf',x*1.04,.34,z,.34,.24,.34,0,0,Math.PI/2);kit.add('ball','#fff3cf',x*.72,.68,-2.5,.24).add('box','#c33',x*.72,.7,2.52,.3,.18,.05);if(!wagon)kit.add('cone',color,x*.95,.98,2,.18,1.1,.2,1.45);}
    if(wagon)kit.add('box','#8a653f',0,1.46,.8,1.2,.12,1.9).add('box','#a33',.2,1.65,.8,.8,.26,1.1);
  }
  const signs={
    river:[['ENTERPRISE','4 miles · mind the cows'],['STEAMER LANDING','Mail · Freight · Hats']],
    boom:[['OCEAN LOTS!','slightly damp'],['CITY OF TOMORROW','opening yesterday'],['BUY NOW','ask what later'],['DELANCEY DREAM ESTATES','Bring a boat'],['EASY TERMS','Hard sand']],
    apollo:[['GO APOLLO 11!'],['MOON OR BUST'],['ROOMS','No vacancy until August'],['GODSPEED','Neil, Buzz and Mike'],['COLD DRINKS','Hot rocket']]
  };
  const eras={
    river:[['fence',.3],['cattle',.15],['oxcart',.1],['cabin',.15],['barrels',.12],['sign',.1]],
    freeze:[['grove',.48],['smudge',.46],['frostcabin',.03]],
    boom:[['tincan',.17],['modelt',.15],['sign',.24],['booth',.08],['arch',.08]],
    ice:[['grass',.36],['boulders',.12],['glyptodont',.09],['sloth',.08],['bones',.05]],
    apollo:[['sedan',.2],['wagon',.18],['tent',.14],['crowd',.2],['sign',.12]],
    between:[['clock',.36],['cabin',.05],['modelt',.08],['glyptodont',.08],['crowd',.06],['grove',.08],['sign',.08],['sloth',.05]]
  };
  const setback={smudge:2.6,cabin:8,frostcabin:9,grove:5,grass:2,sloth:8,arch:7,booth:6,clock:5,cattle:6,glyptodont:3.2,tent:5.5};
  const shapes=new Map(),pools=new Map();
  // Fire: a pile of logs, two flickering cones and a column of smoke.
  const flameMat=new T.MeshBasicMaterial({color:0xffa23a,transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false,fog:false});
  const puffMap=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,2,32,32,31);r.addColorStop(0,'rgba(255,255,255,.9)');r.addColorStop(.5,'rgba(255,255,255,.35)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new T.CanvasTexture(c);})();
  const smokeMat=new T.SpriteMaterial({map:puffMap,color:0x7d7f8c,transparent:true,opacity:.28,depthWrite:false}),warmMat=new T.SpriteMaterial({map:puffMap,color:0xff8a2b,transparent:true,opacity:.6,blending:T.AdditiveBlending,depthWrite:false,fog:false});
  function smudge(){
    const group=new T.Group(),pile=new T.Mesh(shapeOf('woodpile',''),paint),a=new T.Mesh(unit.cone,flameMat),b=new T.Mesh(unit.cone,flameMat),halo=new T.Sprite(warmMat),smoke=[0,1,2].map(()=>new T.Sprite(smokeMat));
    halo.scale.setScalar(6);halo.position.y=1.2;group.add(pile,a,b,halo,...smoke);
    group.userData.tick=(time,lit)=>{
      for(const item of [a,b,halo,...smoke])item.visible=lit;
      if(!lit)return;
      const k=time*9+group.id;
      a.scale.set(1.1,1.7+Math.sin(k)*.3,1.1);a.position.set(0,1.3,0);b.scale.set(.7,1.25+Math.sin(k*1.7)*.3,.7);b.position.set(.25,1.1,.2);halo.scale.setScalar(6+Math.sin(k*1.3)*.6);
      smoke.forEach((puff,i)=>{const u=(time*.16+i/3+group.id*.17)%1;puff.position.set(u*2.4,1.8+u*7,0);puff.scale.setScalar(1.4+u*4);});
    };
    return group;
  }
  function shapeOf(name,era){const key=name+era;if(!shapes.has(key))shapes.set(key,make(things[name]).geometry);return shapes.get(key);}
  function take(name,era,seed){
    const key=name==='sign' ? 'sign-'+era+'-'+Math.floor(seed*(signs[era] ?? signs.boom).length) : name,pool=pools.get(key) ?? [];
    pools.set(key,pool);
    let item=pool.pop();
    if(!item){
      if(name==='smudge')item=smudge();
      else if(name==='sign'){
        const list=signs[era] ?? signs.boom;item=new T.Group();
        const face=board(list[Math.floor(seed*list.length)],era==='apollo' ? {back:'#f7f3ea',ink:'#1f3f7a',w:4.4,h:1.9} : era==='boom' ? {back:'#ffe9a8',ink:'#c2342b',w:6,h:2.8} : {w:3,h:1.2,back:'#c9b58a',ink:'#3a2a1a'}),tall=era==='river' ? 1.7 : 2.7;
        face.position.set(0,tall,0);face.rotation.y=Math.PI/2;item.add(face,make(kit=>{for(const z of [-1.1,1.1])kit.bar(wood,[-.08,0,z*(era==='river' ? .6 : 1.4)],[-.08,tall+.4,z*(era==='river' ? .6 : 1.4)],.07);}));
        face.userData.turn=true;
      }else{item=new T.Mesh(shapeOf(name,''),paint);item.castShadow=true;}
      item.userData.key=key;
    }
    return item;
  }
  const give=item=>{root.remove(item);pools.get(item.userData.key)?.push(item);};

  // ---------- Where the road and water are ----------
  const near=(bounds,x,z,pad)=>x>bounds[0]-pad && x<bounds[2]+pad && z>bounds[1]-pad && z<bounds[3]+pad;
  const tileAt=(graph,x,z)=>graph.tile(Math.floor(x/graph.cells),Math.floor(z/graph.cells)) ?? {roads:[],water:[]};
  const wet=(graph,x,z)=>(tileAt(graph,x,z).water ?? []).some(item=>item.polygon && near(item.bounds,x,z,0) && earthGraph.inside(x,z,item));
  const onRoad=(graph,x,z,pad)=>tileAt(graph,x,z).roads.some(item=>{const [a,b]=item.a,[c,d]=item.b,t=Math.max(0,Math.min(1,((x-a)*(c-a)+(z-b)*(d-b))/item.length**2));return Math.hypot(x-(a+(c-a)*t),z-(b+(d-b)*t))<item.road.width/2+pad;});
  const place=(item,pose,along,side,ground)=>{                       // along the road and out to the right of it
    const x=pose.x+Math.cos(pose.yaw)*side-Math.sin(pose.yaw)*along,z=pose.z-Math.sin(pose.yaw)*side-Math.cos(pose.yaw)*along;
    item.position.set(x,ground?.(x,z) ?? pose.y,z);return item;
  };

  // ---------- The roadside ----------
  const slots=new Map();
  let era=null,next=0,anchor=0;
  function clear(){for(const list of slots.values())for(const item of list)give(item);slots.clear();}
  function fill(index,route,graph,ground){
    const pose=route.at(index*SLOT),list=[];
    for(const side of [-1,1]){
      const seed=hash(index,side*7+era.length);
      let roll=hash(index*3+side,era.charCodeAt(0)),name=null;
      for(const [option,chance] of eras[era]){if(roll<chance){name=option;break;}roll-=chance;}
      if(!name)continue;
      // A side road, a trail or water in the way: try further back before giving up on it.
      let x=0,z=0,clear=false;
      for(const back of [0,6,13,22,32]){
        const out=pose.width/2+(setback[name] ?? 4)+seed*(name==='grass' ? 3 : 2.5)+back;
        x=pose.x+Math.cos(pose.yaw)*out*side;z=pose.z-Math.sin(pose.yaw)*out*side;
        if(!wet(graph,x,z) && !onRoad(graph,x,z,name==='grove' || /cabin/.test(name) ? 4.5 : 2.2)){clear=true;break;}
      }
      if(!clear)continue;
      const item=take(name,era,seed);
      item.position.set(x,(ground(x,z) ?? pose.y)-(name==='clock' ? 0 : .04),z);
      item.rotation.y=pose.yaw+(side>0 ? Math.PI : 0);               // fronts face the road
      item.userData.at=index*SLOT;item.userData.name=name;item.userData.lit=false;
      root.add(item);list.push(item);
    }
    slots.set(index,list);
  }

  // ---------- Dot and her high wheeler ----------
  let dot=null;
  function dotFor(){
    if(dot)return dot;
    dot=new T.Group();
    const big=make(kit=>wheel(kit,'#23262b',0,0,0,.72,18)),small=make(kit=>wheel(kit,'#23262b',0,0,0,.22,8));
    big.position.set(0,.74,-.12);small.position.set(0,.24,.98);
    const body=make(kit=>{
      kit.bar('#23262b',[0,1.55,-.12],[0,1.42,.42],.028).bar('#23262b',[0,1.42,.42],[0,.95,.86],.026).bar('#23262b',[0,.95,.86],[0,.26,.98],.022).bar('#23262b',[0,.74,-.12],[0,1.62,-.12],.02).bar('#23262b',[-.32,1.6,-.12],[.32,1.6,-.12],.018).add('box','#5a3a22',0,1.6,.2,.2,.07,.32);
      kit.add('taper','#7d9c6b',0,1.98,.14,.36,.62,.28,-.22).add('ball','#c98f68',0,2.5,.02,.23,.28,.24).add('ball','#8a4a24',0,2.56,.1,.27,.27,.25).add('ball','#8a4a24',.02,2.36,.26,.13,.34,.13,.4).add('tube','#d8c28e',0,2.66,.02,.46,.025,.46).add('tube','#d8c28e',0,2.73,.02,.25,.13,.25).add('tube','#a33d2e',0,2.69,.02,.26,.04,.26);
      for(const s of [-1,1])kit.add('ball','#22170f',s*.052,2.525,-.092,.032,.042,.025).add('ball','#b8694f',s*.075,2.455,-.075,.05,.035,.03);kit.add('ball','#c08058',0,2.485,-.112,.035,.045,.04).add('box','#7a2f26',0,2.42,-.093,.07,.014,.02);
      for(const s of [-1,1])kit.bar('#7d9c6b',[s*.18,2.18,.06],[s*.3,1.86,-.02],.05).bar('#c98f68',[s*.3,1.86,-.02],[s*.29,1.62,-.12],.04);
      kit.add('box','#b08a55',.02,1.92,.42,.42,.36,.2,.1).add('box','#8a653f',.02,2.02,.53,.43,.16,.03,.1);
    });
    const limb=(color,r)=>{const mesh=make(kit=>kit.add('tube',color,0,.5,0,r*2,1,r*2));mesh.geometry.computeBoundingSphere();return mesh;};
    const legs=[-1,1].map(side=>({side,thigh:limb('#5b4a63',.075),shin:limb('#5b4a63',.055),shoe:make(kit=>kit.add('box','#3a2618',0,0,-.05,.09,.08,.25))}));
    dot.add(big,small,body,...legs.flatMap(leg=>[leg.thigh,leg.shin,leg.shoe]));
    dot.userData={big,small,legs,roll:0};root.add(dot);
    return dot;
  }
  const up=new T.Vector3(0,1,0),va=new T.Vector3(),vb=new T.Vector3(),vk=new T.Vector3();
  function stretch(mesh,a,b){mesh.position.copy(a);vk.copy(b).sub(a);mesh.scale.set(1,vk.length(),1);mesh.quaternion.setFromUnitVectors(up,vk.normalize());}
  function rideDot(pose,lane,along,moved,time,ground){
    const group=dotFor(),data=group.userData;
    group.visible=true;data.roll+=moved/.72;
    place(group,pose,along,Math.max(-pose.width/2+.75,lane-2.05),null);group.position.y=pose.y+.03;
    group.rotation.set(0,pose.yaw,Math.sin(time*1.7)*.025);
    data.big.rotation.x=-data.roll;data.small.rotation.x=-data.roll*3.2;
    for(const leg of data.legs){
      const a=-data.roll+(leg.side>0 ? 0 : Math.PI),hip=va.set(leg.side*.11,1.68,.16).clone(),pedal=vb.set(leg.side*.13,.74+Math.cos(a)*.15,-.12+Math.sin(a)*.15).clone();
      const knee=hip.clone().add(pedal).multiplyScalar(.5);knee.z-=.24;knee.y+=.05;
      stretch(leg.thigh,hip,knee);stretch(leg.shin,knee,pedal);leg.shoe.position.copy(pedal);
    }
  }

  // ---------- Walking animals ----------
  function walker(bodyBuild,legSpots,legBuild,extra){
    const group=new T.Group(),body=make(bodyBuild),shape=make(legBuild).geometry;
    const legs=legSpots.map(([x,y,z,phase])=>{const leg=new T.Mesh(shape,paint);leg.castShadow=true;leg.position.set(x,y,z);leg.userData.phase=phase;return leg;});
    group.add(body,...legs);group.userData={body,legs};extra?.(group);
    group.userData.walk=(phase,swing)=>{for(const leg of legs)leg.rotation.x=Math.sin(phase+leg.userData.phase)*swing;body.position.y=Math.abs(Math.sin(phase))*.05;};
    return group;
  }
  let herd=null,cat=null,chaserCar=null,surveyor=null,boat=null,saturn=null;
  function mammoth(){
    return walker(kit=>{kit.add('ball','#5b3a22',0,2.6,.2,2,2.3,3.4).add('ball','#6a4529',0,3.35,-.7,1.7,1.6,1.7).add('ball','#5b3a22',0,3.5,-1.95,1.3,1.5,1.3).add('ball','#7a5232',0,4.1,-1.9,.9,.7,.8);
      kit.bar('#5b3a22',[0,3.1,-2.5],[0,2,-2.95],.2).bar('#5b3a22',[0,2,-2.95],[0,1,-2.85],.15).bar('#5b3a22',[0,1,-2.85],[0,.55,-3.15],.1);
      for(const s of [-1,1])kit.bar('#eee4cc',[s*.35,2.9,-2.4],[s*.6,1.9,-3.1],.11).bar('#eee4cc',[s*.6,1.9,-3.1],[s*.5,1.65,-3.8],.09).bar('#eee4cc',[s*.5,1.65,-3.8],[s*.18,2.1,-4.2],.06).add('ball','#4b2f1c',s*.72,3.55,-1.75,.18,.8,.6).add('ball','#4a2f1d',s*.7,1.75,.2,.7,.9,2.6).add('ball','#120c08',s*.5,3.6,-2.4,.09);
      kit.bar('#4a2f1d',[0,2.9,1.8],[0,1.7,2.05],.07);},
      [[-.6,2,-.95,0],[.6,2,-.95,Math.PI],[-.6,2,1.2,Math.PI*1.5],[.6,2,1.2,Math.PI*.5]],kit=>kit.add('taper','#4f3320',0,-.95,0,.85,2.05,.8,Math.PI).add('tube','#3b2617',0,-1.88,-.03,.7,.22,.75));
  }
  function herdFor(){
    if(herd)return herd;
    herd=[[15,17,1],[27,25,1.12],[34,14,.92],[22,34,1.05],[19,12,.46],[45,21,1]].map(([along,side,size],i)=>{const beast=mammoth();beast.scale.setScalar(size);Object.assign(beast.userData,{along,side,size,phase:i*1.3});root.add(beast);return beast;});
    return herd;
  }
  function catFor(){
    if(cat)return cat;
    cat=walker(kit=>{kit.add('ball','#c08a4c',0,.95,.1,.62,.7,1.75).add('ball','#c9945a',0,1.05,-.6,.66,.78,.85).add('ball','#c08a4c',0,1.25,-1.2,.46,.46,.55).add('box','#d8ab76',0,1.13,-1.5,.26,.22,.28).add('ball','#3a2417',0,1.21,-1.65,.11,.08,.08);
      for(const s of [-1,1])kit.add('cone','#f6efdc',s*.09,.93,-1.56,.055,.34,.055,Math.PI).add('cone','#a8743b',s*.17,1.5,-1.1,.15,.17,.08).add('ball','#ffd23f',s*.13,1.33,-1.45,.07);
      kit.bar('#a8743b',[0,1.05,.95],[0,.95,1.35],.05);for(let i=0;i<14;i++)kit.add('ball','#8a5a2c',(i%2 ? .27 : -.27),1+hash(i)*.25,-.6+i*.11,.09,.11,.13);},
      [[-.2,.85,-.65,0],[.2,.85,-.65,.7],[-.2,.85,.7,Math.PI],[.2,.85,.7,Math.PI+.7]],kit=>kit.add('taper','#b07c40',0,-.38,0,.24,.82,.26,Math.PI).add('ball','#c9945a',0,-.78,-.06,.2,.13,.3));
    root.add(cat);return cat;
  }
  function carFor(){
    if(chaserCar)return chaserCar;
    chaserCar=make(kit=>{modelT(kit,'#22262b');person(kit,-.35,.3,{coat:'#26355a',hat:'#26355a',sit:false});person(kit,.5,.3,{coat:'#26355a',hat:'#26355a'});kit.bar('#e9e4d8',[.55,1.5,.1],[1.15,2.3,-.1],.05);});
    root.add(chaserCar);return chaserCar;
  }
  function surveyorFor(){
    if(surveyor)return surveyor;
    surveyor=make(kit=>{person(kit,0,0,{coat:'#f4f3ee',legs:'#f4f3ee',hat:'#e9e4d4'});kit.add('taper','#f4f3ee',0,.75,0,.55,.7,.42);for(let i=0;i<3;i++)kit.bar('#b08a55',[.9,1.4,0],[.9+Math.cos(i*2.1)*.5,0,Math.sin(i*2.1)*.5],.025);kit.add('box','#b98d3e',.9,1.5,0,.2,.18,.32).bar('#d9b26a',[1.6,0,.5],[1.6,.9,.5],.035).add('box','#d8433b',1.6,.95,.5,.07,.14,.07);});
    root.add(surveyor);return surveyor;
  }
  function boatFor(){
    if(boat)return boat;
    boat=new T.Group();
    boat.add(make(kit=>{kit.add('box','#f4f0e4',0,1,0,8,1.6,30).add('box','#7a2f22',0,.25,0,8.1,.5,30.1).add('cone','#f4f0e4',0,1,-17,8,4,1.6,-Math.PI/2).add('box','#f4f0e4',0,3.3,1,6.4,2.8,23).add('box','#d9cfb8',0,4.8,0,8,.2,27).add('box','#f4f0e4',0,6.1,-1,5.2,2.4,17).add('box','#d9cfb8',0,7.4,-1,6.6,.2,20).add('box','#f4f0e4',0,8.5,-7,2.8,2,3).add('box','#33424c',0,8.7,-8.55,2.2,1,.06);
      for(let z=-9;z<=11;z+=2)for(const x of [-3.24,3.24])kit.add('box','#33424c',x,3.4,z,.06,1.1,.9);for(let z=-8;z<=6;z+=2)for(const x of [-2.64,2.64])kit.add('box','#33424c',x,6.2,z,.06,1,.9);
      for(const x of [-3.9,3.9])for(let z=-13;z<=13;z+=2)kit.bar('#ffffff',[x,1.8,z],[x,4.8,z],.06);for(const x of [-1.6,1.6])kit.add('tube','#20242a',x,11,-3,1,7,1).add('tube','#c2342b',x,13.2,-3,1.06,.5,1.06);kit.add('box','#c2342b',0,3.2,16.4,6.6,.5,3.4);}));
    const paddle=make(kit=>{for(let i=0;i<8;i++)kit.add('box','#c2342b',0,Math.cos(i*Math.PI/4)*2,Math.sin(i*Math.PI/4)*2,6.2,1.1,.14,i*Math.PI/4+Math.PI/2);});
    paddle.position.set(0,1.7,16.6);const smoke=Array.from({length:7},()=>new T.Sprite(new T.SpriteMaterial({map:puffMap,color:0x4c4a4a,transparent:true,opacity:.5,depthWrite:false})));
    boat.add(paddle,...smoke);boat.userData={paddle,smoke};root.add(boat);
    return boat;
  }
  function saturnFor(){
    if(saturn)return saturn;
    saturn=new T.Group();
    const bright=(map,color,opacity)=>new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,opacity,depthWrite:false,fog:false,blending:T.AdditiveBlending}));
    const body=make(kit=>{const w='#ffffff',k='#25282c';kit.add('tube',w,0,21,0,10,42,10).add('tube',k,0,24,0,10.1,3,10.1).add('tube',k,0,6,0,10.1,3,10.1).add('tube',w,0,54.5,0,10,25,10).add('tube',k,0,43.5,0,10.1,3,10.1).add('taper',w,0,70,0,10,6,10).add('tube',w,0,80,0,6.6,18,6.6).add('taper',w,0,92,0,6.6,7,6.6).add('cone',w,0,98.5,0,3.9,6,3.9).bar(w,[0,100,0],[0,110,0],.35);for(let i=0;i<4;i++)kit.add('box',i%2 ? k : w,Math.cos(i*Math.PI/2)*6.5,3,Math.sin(i*Math.PI/2)*6.5,3,6,3);},new T.MeshBasicMaterial({vertexColors:true,fog:false}));
    const fire=bright(puffMap,0xff9e2c,1),halo=bright(puffMap,0xffb45c,.7),tail=new T.Mesh(new T.ConeGeometry(5.5,70,12),new T.MeshBasicMaterial({color:0xff8a1e,transparent:true,opacity:.95,fog:false,depthWrite:false}));fire.material.blending=T.NormalBlending;
    tail.rotation.x=Math.PI;tail.position.y=-34;fire.scale.setScalar(46);halo.scale.setScalar(240);fire.position.y=halo.position.y=-14;
    const ship=new T.Group();ship.add(body,tail,fire,halo);
    const puffs=Array.from({length:34},()=>{const puff=new T.Sprite(new T.SpriteMaterial({map:puffMap,color:0xa3948c,transparent:true,opacity:0,depthWrite:false,fog:false}));saturn.add(puff);return puff;});
    saturn.add(ship);saturn.userData={ship,puffs,tail};root.add(saturn);
    return saturn;
  }
  /* No open water in sight of this road? In 1884 the river spread wherever it liked: a broad backwater
     beside the road, deep enough for a steamer, with the trees standing in it. */
  let pond=null;
  function floodplain(route,point,ground){
    for(const ahead of [170,230,130])for(const side of [-1,1]){
      const pose=route.at(point.distance+ahead),out=86,x=pose.x+Math.cos(pose.yaw)*out*side,z=pose.z-Math.sin(pose.yaw)*out*side,heights=[];
      for(let i=0;i<13;i++){const r=i ? (i%2 ? 34 : 64) : 0,h=ground(x+Math.cos(i)*r,z+Math.sin(i)*r);if(h!==null)heights.push(h);}
      const top=Math.max(...heights),low=Math.min(...heights);
      if(heights.length<9 || top-low>4.5 || top>pose.y+3)continue;
      if(!pond){pond=new T.Mesh(new T.CircleGeometry(1,48).rotateX(-Math.PI/2),new T.MeshPhongMaterial({color:0x3f6f86,shininess:60,specular:0xffe2b0}));root.add(pond);}
      pond.visible=true;pond.scale.set(74,1,74);pond.position.set(x,top+.12,z);
      const ship=boatFor();ship.visible=true;ship.position.set(x-Math.sin(pose.yaw)*-26,top+.1,z-Math.cos(pose.yaw)*-26);ship.rotation.y=pose.yaw;
      return {yaw:pose.yaw};
    }
    return null;
  }
  // The road bends; nobody should miss the Moon rocket because of a left turn. It slides back into view.
  function follow(point,dt){
    if(!sightPose || sightPose.bearing===undefined)return 0;
    if(sightPose.film)return sightPose.bearing;
    const ahead=Math.atan2(-Math.sin(point.yaw),Math.cos(point.yaw)),off=Math.atan2(Math.sin(sightPose.bearing-ahead),Math.cos(sightPose.bearing-ahead)),want=Math.max(-.47,Math.min(-.4,off));       // the open sky left of the numbers
    sightPose.bearing+=(want-off)*(1-Math.exp(-dt*1.6));
    return sightPose.bearing;
  }
// She went up slowly, then away: higher in the sky and smaller, never out of the top of it.
  const rocketHeight=t=>t<=0 ? 0 : 400*(1-Math.exp(-((t/27)**1.7)));

  let lookAgain=0,sightId=null,sightAt=0,sightPose=null,herdLeft=0,lastDistance=0;
  function hideActors(keep){
    if(dot && !keep.dot)dot.visible=false;
    if(cat && !keep.cat)cat.visible=false;
    if(chaserCar && !keep.car)chaserCar.visible=false;
  }
  function update(scene,camera,route,point,story,{ground,lane=0,time=0,dt=.016}={}){
    const graph=route.earth.graph;
    // A replay: put the same cast back where they were.
    if(story?.film && !('dot' in story)){
      const cast=story.film;
      story={...story,dot:cast.dot,chase:cast.gap>=0 ? {cat:cast.cat,car:cast.car,ahead:cast.ahead,gap:cast.gap} : null,sight:cast.herd ? {kind:'herd',id:-1,seen:true} : null,fire:cast.fire};
      if(cast.herd){herdFor();herdLeft=1;}
      if(cast.saturn>=0){const ahead=Math.atan2(-Math.sin(point.yaw),Math.cos(point.yaw));saturnFor().visible=true;sightAt=time-cast.saturn;sightPose={bearing:ahead+.12,film:true};}
      else if(saturn)saturn.visible=false;
    }
    if(root.parent!==scene)scene.add(root);
    const now=story?.era && story.era!=='now' ? story.era : null;
    if(!now){if(boat)boat.visible=false;if(pond)pond.visible=false;if(saturn)saturn.visible=false;if(surveyor && story?.sight?.kind!=='surveyor')surveyor.visible=false;}
    root.visible=Boolean(story);
    if(now!==era || Math.abs(point.distance-anchor)>120){clear();era=now;next=Math.max(1,Math.ceil((point.distance+(slots.size ? 30 : 6))/SLOT));if(!now){for(const beast of herd ?? [])beast.visible=false;}}
    const moved=Math.max(0,Math.min(3,point.distance-lastDistance));lastDistance=point.distance;anchor=point.distance;
    if(!story)return;
    if(era){
      const from=Math.floor(point.distance/SLOT)-BEHIND,to=from+AHEAD+BEHIND;
      for(const [index,list] of slots)if(index<from || index>to+1){for(const item of list)give(item);slots.delete(index);}
      next=Math.max(next,from+BEHIND);
      for(let n=0;n<2 && next<=to;n++,next++)if(!slots.has(next))fill(next,route,graph,ground);
      for(const list of slots.values())for(const item of list){
        const away=item.userData.at-point.distance;
        if(item.userData.name==='smudge'){
          // Your torch: the pile ahead catches as you come up to it.
          if(!item.userData.lit && (story.fire || story.film) && away<34)item.userData.lit=true;
          item.userData.tick(time,item.userData.lit);
        }else if(item.userData.name==='clock')item.position.y+=Math.sin(time*.9+item.id)*.004;
      }
    }
    const chase=story.chase,racing=chase?.ahead;
    hideActors({dot:story.dot,cat:chase?.cat,car:chase?.car});
    if(story.dot){
      const along=racing ? Math.max(1.1,Math.min(12,2.4-(chase.gap-.42)*18)) : 1.5+Math.sin(time*.23)*.7;
      rideDot(along>4 ? route.at(point.distance+along) : point,lane,along>4 ? 0 : along,moved,time,ground);
    }
    if(chase?.cat || chase?.car){
      // Level with you when it's close, out of the picture behind when it isn't.
      const beast=chase.cat ? catFor() : carFor(),along=(chase.cat ? 1.7 : 3.4)-chase.gap*(chase.cat ? 7 : 11);
      beast.visible=true;place(beast,point,along,Math.max(-point.width/2-1,lane-(chase.cat ? 2.1 : 2.9)),null);beast.position.y=point.y+.03;beast.rotation.y=point.yaw;
      if(chase.cat){beast.userData.walk(time*13,.85);beast.rotation.x=Math.sin(time*13)*.05;}else beast.rotation.z=Math.sin(time*17)*.012;
    }
    sights(story,route,point,graph,ground,time,dt,camera);
  }
  function sights(story,route,point,graph,ground,time,dt,camera){
    const sight=story.sight;
    if(sight && sight.id!==sightId && sight.seen===null && sight.ready && time>=lookAgain){
      sightId=sight.id;sightAt=time;sightPose=null;
      if(sight.kind==='surveyor'){
        for(const [ahead,back] of [[125,3.4],[150,3.4],[100,3.4],[125,8],[150,8],[125,14],[100,20],[150,-3.4],[125,-8],[125,-16]]){
          const pose=route.at(point.distance+ahead),out=(pose.width/2)*Math.sign(back)+back,x=pose.x+Math.cos(pose.yaw)*out,z=pose.z-Math.sin(pose.yaw)*out;
          if(wet(graph,x,z) || onRoad(graph,x,z,1.2))continue;
          const who=surveyorFor();who.visible=true;who.scale.setScalar(1.12);who.position.set(x,ground(x,z) ?? pose.y,z);who.rotation.y=pose.yaw+Math.PI;
          sightPose={at:point.distance+ahead};break;
        }
        sight.seen=Boolean(sightPose);
      }
      if(sight.kind==='steamboat'){
        // Open water within sight of the road. None yet? Keep looking as you ride.
        search:for(const ahead of [150,220,300,90])for(const side of [-1,1])for(const out of [45,70,100,140,190,250]){
          const pose=route.at(point.distance+ahead),x=pose.x+Math.cos(pose.yaw)*out*side,z=pose.z-Math.sin(pose.yaw)*out*side;
          if([[0,0],[24,0],[-24,0],[0,24],[0,-24]].every(([a,b])=>wet(graph,x+a,z+b))){
            const ship=boatFor();ship.visible=true;ship.position.set(x,(ground(x,z) ?? pose.y-.5)-.1,z);ship.rotation.y=pose.yaw;sightPose={yaw:pose.yaw};break search;
          }
        }
        if(!sightPose && story.time-sight.from>9)sightPose=floodplain(route,point,ground);
        if(sightPose)sight.seen=true;else{sightId=null;lookAgain=time+1.5;}
      }
      if(sight.kind==='herd'){herdFor();sight.seen=true;}
      if(sight.kind==='saturn'){
        const here=graph.coordinates(point.x,point.z),k=Math.PI/180,east=(-80.6041-here.longitude)*Math.cos(here.latitude*k),north=28.6083-here.latitude;
        const ahead=Math.atan2(-Math.sin(point.yaw),Math.cos(point.yaw));
        let off=Math.atan2(east,north)-ahead;off=Math.atan2(Math.sin(off),Math.cos(off));
        // The real direction of Pad 39A, eased round far enough to see it from the saddle, clear of the map.
        const bearing=ahead+Math.max(-.47,Math.min(-.4,Number.isFinite(off) ? off : -.4));
        saturnFor().visible=true;sightPose={bearing};sight.seen=true;
      }
    }
    if(surveyor?.visible){
      const left=sightPose?.at ? sightPose.at-point.distance : -1;
      if(left<20)surveyor.scale.multiplyScalar(Math.exp(-dt*7));                // and he's gone
      if(surveyor.scale.x<.06 || left<-10)surveyor.visible=false;
    }
    if(boat?.visible){
      const knots=pond?.visible ? 1.5 : 5.2;                             // full ahead, unless it's a backwater
      boat.position.x-=Math.sin(boat.rotation.y)*knots*dt;boat.position.z-=Math.cos(boat.rotation.y)*knots*dt;
      const data=boat.userData;data.paddle.rotation.x-=dt*2.4;data.smoke.forEach((puff,i)=>{const u=(time*.12+i/7)%1;puff.position.set(1.6,15+u*13,-3+u*20);puff.scale.setScalar(2+u*9);puff.material.opacity=.5*(1-u);});
      if(story.era!=='river' || time-sightAt>75){boat.visible=false;if(pond)pond.visible=false;}
    }
    if(herd){
      const on=story.era==='ice' && sight?.kind==='herd';
      herdLeft=on ? Math.min(1,herdLeft+dt*.3) : Math.max(0,herdLeft-dt*.12);
      for(const beast of herd){
        const data=beast.userData;
        beast.visible=story.era==='ice' && herdLeft>.01;
        if(!beast.visible)continue;
        const along=data.along+Math.sin(time*.13+data.phase)*3-(1-herdLeft)*70,pose=along>2 ? route.at(point.distance+along) : point;
        data.phase+=dt*3.1/Math.sqrt(data.size);
        place(beast,pose,along>2 ? 0 : along,-(pose.width/2+data.side*.62),ground);beast.rotation.y=pose.yaw;data.walk(data.phase,.36);
      }
    }
    if(saturn?.visible){
      const t=time-sightAt-11,h=rocketHeight(t),far=820,b=follow(point,dt),x=camera.position.x+Math.sin(b)*far,z=camera.position.z-Math.cos(b)*far,base=point.y+6;
      const size=1.7/(1+(Math.max(0,t-11)/24)**1.5),{ship,puffs,tail}=saturn.userData,climb=h;
      // Liftoff is on the word "liftoff". It leans out over the ocean as it goes.
      saturn.position.set(x,base,z);ship.scale.setScalar(size);ship.position.set(climb*.12,climb,0);ship.rotation.z=-Math.min(.34,Math.max(0,t-18)*.012);
      const burning=t>-7;tail.visible=burning;tail.scale.set(1,burning ? .35+Math.min(1,Math.max(0,t+7)/9)*(.75+Math.sin(time*40)*.05) : .01,1);ship.children[2].visible=ship.children[3].visible=burning;
      puffs.forEach((puff,i)=>{
        if(i<14){const u=Math.min(1,Math.max(0,(t+6-i*.35)/20)),a=i*2.4;puff.position.set(Math.cos(a)*u*150,8+u*26*(.5+hash(i)),Math.sin(a)*u*60);puff.scale.setScalar(30+u*120);puff.material.opacity=t>-6 ? .75*(1-Math.max(0,t-45)/40)*Math.min(1,u*8) : 0;}
        else{const u=(i-13)/21,y=climb*u;puff.position.set(climb*.12*u*u,y-20,0);puff.scale.setScalar(12+(1-u)*52+Math.min(16,t*.4));puff.material.opacity=t>2 && climb>60 ? .62*(1-Math.max(0,t-70)/45) : 0;}
      });
      if(story.era!=='apollo' || t>130)saturn.visible=false;
    }
  }
  return {update,root,get slots(){return slots;},get boat(){return boat;},get saturn(){return saturn;}};
}
