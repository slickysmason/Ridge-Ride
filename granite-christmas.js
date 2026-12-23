'use strict';

/* North Pole Village: a snowy Christmas corner of Granite Pass World, south of Granite Village.
   Candy Cane Lane runs from the Town Square down to a loop around Santa's Village:
   Reindeer Run, Sleigh Bell Hill, Gingerbread Row and Elf Alley. */
const graniteChristmas=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const center=[0,2150],radiusX=540,radiusZ=420;
  const loop=t=>[center[0]+radiusX*Math.cos(t),center[1]+radiusZ*Math.sin(t)];
  const arc=(a,b)=>{
    const count=Math.ceil(Math.abs(b-a)*64);
    return Array.from({length:count-1},(_,i)=>loop(mix(a,b,(i+1)/count)));
  };
  const courses=[
    ['santas-sleigh-ride','Santa’s Sleigh Ride','candy-cane-lane reindeer-run sleigh-bell-hill gingerbread-row elf-alley -candy-cane-lane'],
    ['jingle-bell-loop','Jingle Bell Loop','reindeer-run sleigh-bell-hill gingerbread-row elf-alley'],
    ['naughty-or-nice','Naughty or Nice (2 laps)','reindeer-run sleigh-bell-hill gingerbread-row elf-alley reindeer-run sleigh-bell-hill gingerbread-row elf-alley']
  ];
  const roads=['candy-cane-lane','reindeer-run','sleigh-bell-hill','gingerbread-row','elf-alley'];

  function addRoads({place,add,landmarks}){
    Object.assign(place,{poleGate:loop(-Math.PI/2),poleEast:loop(0),poleFar:loop(Math.PI/2),poleWest:loop(Math.PI)});
    add('candy-cane-lane','Candy Cane Lane','squareSouth','poleGate','northpole',[[25,800],[-40,1100],[30,1420],[0,1640]]);
    add('reindeer-run','Reindeer Run','poleGate','poleEast','northpole',arc(-Math.PI/2,0),{sampled:true});
    add('sleigh-bell-hill','Sleigh Bell Hill','poleEast','poleFar','northpole',arc(0,Math.PI/2),{sampled:true});
    add('gingerbread-row','Gingerbread Row','poleFar','poleWest','northpole',arc(Math.PI/2,Math.PI),{sampled:true});
    add('elf-alley','Elf Alley','poleWest','poleGate','northpole',arc(Math.PI,Math.PI*1.5),{sampled:true});
    // Few labels: the loop is small on the world map and more would pile on top of each other.
    landmarks.push(['North Pole Village',...center,'northpole'],['Candy Cane Lane',0,1100,'northpole']);
  }
  // Snow cover: starts partway down Candy Cane Lane and blankets the whole village.
  function snow(x,z){
    // No snow in Granite City, east of the village.
    const city=typeof graniteCity!=='undefined' ? graniteCity.flat(x,z) : 0;
    return smooth((z-480)/140)*(1-smooth((Math.abs(x-center[0])-2600)/600))*(1-city);
  }
  // Sleigh Bell Hill: a gentle rise peaking where Reindeer Run meets Sleigh Bell Hill.
  function hill(x,z){
    return 12*Math.exp(-(((x-center[0]-radiusX)/340)**2+((z-center[1])/380)**2));
  }

  /* ---------------- Scenery ---------------- */
  /* The Christmas building kit: materials plus builders for trees, candy canes, presents,
     snowmen, elves, reindeer, Santa, his sleigh and team, houses and arches. Shared by the North
     Pole village here and by the Christmas ride theme, which places them along any route. */
  const kits=new WeakMap();
  function kit(T){
    if(kits.has(T))return kits.get(T);
    const lambert=(color,more={})=>new T.MeshLambertMaterial({color,...more});
    const glow=color=>new T.MeshLambertMaterial({color,emissive:color,emissiveIntensity:.9});
    const mats={
      red:lambert(0xc0262d),darkRed:lambert(0x8e1b20),green:lambert(0x1f6b3a),pine:lambert(0x1c5a35),pineDark:lambert(0x154a2b),
      white:lambert(0xf4f8fb),snow:lambert(0xeef4f8),gold:lambert(0xd9a92e,{emissive:0x5a3c05}),brown:lambert(0x7a4a26),
      deer:lambert(0x8a5a32),deerLight:lambert(0xd8c3a0),antler:lambert(0xcbb48b),skin:lambert(0xf0c7a2),black:lambert(0x1c1c1f),
      ginger:lambert(0xa8642e),icing:lambert(0xfbf7f0),wood:lambert(0x6b4226),orange:lambert(0xee7d22),ice:new T.MeshPhongMaterial({color:0xcfe9f5,shininess:90,specular:0xffffff}),
      window:glow(0xffcc66),star:glow(0xffe15a),nose:glow(0xff2a1a),
      bulbs:[glow(0xff3b3b),glow(0x3dd65a),glow(0x3b8bff),glow(0xffd23b),glow(0xff6be0)],
      smoke:[0,1,2,3,4].map(k=>new T.MeshLambertMaterial({color:0xdde3e6,transparent:true,opacity:.55-k*.08,depthWrite:false})),
      gifts:[lambert(0xd2333b),lambert(0x2c8a4b),lambert(0x2f6fd0),lambert(0xe0b12f),lambert(0x8b3fc0),lambert(0xf2f2f2)]
    };
    const stripes=(()=>{
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fbfbfb';ctx.fillRect(0,0,64,64);
      ctx.fillStyle='#d01f2a';
      for(let i=-64;i<128;i+=21){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+10,0);ctx.lineTo(i+10-64,64);ctx.lineTo(i-64,64);ctx.fill();}
      const map=new T.CanvasTexture(canvas);map.wrapS=map.wrapT=T.RepeatWrapping;
      if(T.SRGBColorSpace)map.colorSpace=T.SRGBColorSpace;
      return new T.MeshLambertMaterial({map});
    })();
    const plates=new Map();
    function plaque(text,background='#a3121c',accent='#ffe27a'){
      const key=text+background;
      if(plates.has(key))return plates.get(key);
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle=background;ctx.fillRect(0,0,512,96);
      ctx.strokeStyle=accent;ctx.lineWidth=8;ctx.strokeRect(5,5,502,86);
      ctx.fillStyle='#ffffff';ctx.font='bold 46px Georgia, serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(text,256,50,480);
      const map=new T.CanvasTexture(canvas);
      if(T.SRGBColorSpace)map.colorSpace=T.SRGBColorSpace;
      const material=new T.MeshBasicMaterial({map});
      plates.set(key,material);return material;
    }
    const geo={
      box:new T.BoxGeometry(),sphere:new T.SphereGeometry(1,12,8),cone:new T.ConeGeometry(1,1,10),
      cylinder:new T.CylinderGeometry(1,1,1,10),star:new T.OctahedronGeometry(1),
      hook:new T.TorusGeometry(1,.16,6,12,Math.PI),ring:new T.TorusGeometry(1,.22,6,16),
      panel:new T.PlaneGeometry(),disc:new T.CircleGeometry(1,28),bulb:new T.SphereGeometry(1,6,4)
    };
    const part=(group,g,mat,x,y,z,sx,sy,sz,yaw=0,tilt=0,roll=0)=>{
      const mesh=new T.Mesh(g,mat);
      mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.rotation.set(tilt,yaw,roll,'YXZ');group.add(mesh);
      return mesh;
    };
    // A sign readable from both sides (a single double-sided panel would show mirrored text from behind).
    const board=(group,mat,x,y,z,w,h,yaw)=>{
      part(group,geo.panel,mat,x,y,z,w,h,1,yaw);
      part(group,geo.panel,mat,x-Math.sin(yaw)*.02,y,z-Math.cos(yaw)*.02,w,h,1,yaw+Math.PI);
    };
    // Local frame helper: build at (x,y,z) facing yaw; (u,v) are right/forward offsets.
    const frame=(x,y,z,yaw)=>{
      const c=Math.cos(yaw),s=Math.sin(yaw);
      return (u,h,v)=>[x+u*c+v*s,y+h,z-u*s+v*c];
    };
    let seed=1;
    const setSeed=value=>{seed=value;};
    const rand=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};

    /* ---- Builders ---- */
    function christmasTree(group,x,y,z,h,lit=true){
      part(group,geo.cylinder,mats.brown,x,y+h*.06,z,h*.04,h*.12,h*.04);
      const tiers=[[.18,.42,.30],[.40,.34,.24],[.60,.26,.17]];
      for(const [at,height,width] of tiers)part(group,geo.cone,at>.5 ? mats.pine : mats.pineDark,x,y+h*(at+height*.35),z,h*width,h*height,h*width);
      part(group,geo.star,mats.star,x,y+h*.93,z,h*.045,h*.06,h*.02,0,0,Math.PI/4);
      if(!lit)return;
      const count=Math.round(10+h*1.4);
      for(let i=0;i<count;i++){
        const t=rand(),angle=rand()*Math.PI*2,level=.2+t*.62,r=h*(.29-t*.24)*.93;
        part(group,geo.bulb,mats.bulbs[i%mats.bulbs.length],x+Math.cos(angle)*r,y+h*level,z+Math.sin(angle)*r,h*.016+.06,h*.016+.06,h*.016+.06);
      }
    }
    function candyCane(group,x,y,z,h,yaw=0){
      part(group,geo.cylinder,stripes,x,y+h/2,z,h*.06,h,h*.06,yaw);
      const r=h*.16;
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const hook=part(group,geo.hook,stripes,x+c*r,y+h,z-s*r,r,r,r*1.3);
      hook.rotation.set(0,yaw,0);
    }
    function present(group,x,y,z,size,i,yaw=0){
      const w=size*(.8+(i%3)*.2),h=size*(.6+(i%4)*.15);
      part(group,geo.box,mats.gifts[i%mats.gifts.length],x,y+h/2,z,w,h,w,yaw);
      const ribbon=mats.gifts[(i+3)%mats.gifts.length];
      part(group,geo.box,ribbon,x,y+h/2,z,w*1.02,h*1.02,w*.16,yaw);
      part(group,geo.box,ribbon,x,y+h/2,z,w*.16,h*1.02,w*1.02,yaw);
      part(group,geo.ring,ribbon,x,y+h+size*.08,z,size*.14,size*.14,size*.14,yaw);
    }
    function giftPile(group,x,y,z,count,size=.9){
      for(let i=0;i<count;i++){
        const angle=i*2.4,r=size*(.4+.5*Math.sqrt(i));
        present(group,x+Math.cos(angle)*r,y,z+Math.sin(angle)*r,size*(.7+rand()*.6),i+Math.floor(x),angle);
      }
    }
    function snowman(group,x,y,z,yaw=0){
      const at=frame(x,y,z,yaw);
      part(group,geo.sphere,mats.white,...at(0,.75,0),.85,.8,.85);
      part(group,geo.sphere,mats.white,...at(0,1.85,0),.6,.58,.6);
      part(group,geo.sphere,mats.white,...at(0,2.7,0),.42,.42,.42);
      part(group,geo.cone,mats.orange,...at(0,2.72,.5),.07,.4,.07,yaw,Math.PI/2);
      for(const u of [-.14,.14])part(group,geo.sphere,mats.black,...at(u,2.82,.37),.05,.05,.05);
      for(const h of [1.7,1.95,2.2])part(group,geo.sphere,mats.black,...at(0,h,.58),.06,.06,.06);
      part(group,geo.cylinder,mats.black,...at(0,3.15,0),.32,.42,.32,yaw);
      part(group,geo.cylinder,mats.black,...at(0,2.97,0),.46,.05,.46,yaw);
      part(group,geo.ring,mats.red,...at(0,2.35,0),.42,.42,.42,yaw,Math.PI/2);
      for(const side of [-1,1])part(group,geo.cylinder,mats.brown,...at(side*.85,2.0,0),.04,.9,.04,yaw,0,side*.9);
    }
    function elf(group,x,y,z,yaw,i=0,cheering=false){
      const at=frame(x,y,z,yaw),suit=i%2 ? mats.green : mats.red,trim=i%2 ? mats.red : mats.green;
      for(const u of [-.09,.09])part(group,geo.cylinder,trim,...at(u,.22,0),.06,.44,.06,yaw);
      for(const u of [-.09,.09])part(group,geo.cone,mats.black,...at(u,.05,.1),.07,.22,.07,yaw,Math.PI/2);
      part(group,geo.cylinder,suit,...at(0,.62,0),.2,.42,.16,yaw);
      part(group,geo.box,mats.black,...at(0,.48,0),.42,.06,.34,yaw);
      part(group,geo.box,mats.gold,...at(0,.48,.17),.09,.07,.02,yaw);
      part(group,geo.sphere,mats.skin,...at(0,1.0,0),.17,.18,.17);
      for(const u of [-1,1])part(group,geo.cone,mats.skin,...at(u*.17,1.02,0),.04,.14,.04,yaw,0,-u*1.2);
      part(group,geo.cone,suit,...at(0,1.27,-.04),.17,.42,.17,yaw,-.3);
      part(group,geo.sphere,mats.white,...at(0,1.44,-.13),.05,.05,.05);
      for(const u of [-1,1])part(group,geo.cylinder,suit,...at(u*.25,cheering ? .98 : .62,0),.05,.36,.05,yaw,0,u*(cheering ? -2.6 : -.35));
    }
    function reindeer(group,x,y,z,yaw,rudolph=false,flying=false){
      const at=frame(x,y,z,yaw);
      part(group,geo.sphere,mats.deer,...at(0,1.25,0),.42,.4,.85);
      part(group,geo.sphere,mats.deerLight,...at(0,1.12,0),.3,.28,.7);
      part(group,geo.cylinder,mats.deer,...at(0,1.62,.62),.13,.62,.13,yaw,.55);
      part(group,geo.sphere,mats.deer,...at(0,1.98,.86),.17,.17,.3);
      part(group,geo.sphere,rudolph ? mats.nose : mats.black,...at(0,1.96,1.15),rudolph ? .085 : .05,rudolph ? .085 : .05,rudolph ? .085 : .05);
      for(const u of [-1,1]){
        part(group,geo.cone,mats.deer,...at(u*.14,2.08,.78),.05,.16,.03,yaw,0,-u*1.2);
        part(group,geo.cylinder,mats.antler,...at(u*.12,2.28,.78),.025,.42,.025,yaw,0,-u*.45);
        part(group,geo.cylinder,mats.antler,...at(u*.24,2.43,.83),.02,.24,.02,yaw,.5,-u*.2);
        part(group,geo.cylinder,mats.antler,...at(u*.2,2.4,.7),.02,.22,.02,yaw,-.6,-u*.3);
      }
      const legLean=flying ? .9 : 0;
      for(const [u,v] of [[-.2,.5],[.2,.5],[-.2,-.5],[.2,-.5]])
        part(group,geo.cylinder,mats.deer,...at(u,flying ? 1.0 : .48,v),.06,.95,.06,yaw,v>0 ? -legLean : legLean);
      part(group,geo.sphere,mats.white,...at(0,1.38,-.85),.1,.12,.08);
    }
    function santa(group,x,y,z,yaw,seated=false){
      const at=frame(x,y,z,yaw),base=seated ? .35 : 0;
      if(!seated)for(const u of [-.17,.17]){
        part(group,geo.cylinder,mats.red,...at(u,.45,0),.12,.8,.12,yaw);
        part(group,geo.box,mats.black,...at(u,.08,.06),.2,.16,.34,yaw);
      }
      part(group,geo.sphere,mats.red,...at(0,base+1.15,0),.48,.55,.42);
      part(group,geo.box,mats.black,...at(0,base+1.0,0),.97,.13,.86,yaw);
      part(group,geo.box,mats.gold,...at(0,base+1.0,.43),.18,.15,.03,yaw);
      part(group,geo.sphere,mats.white,...at(0,base+1.18,.36),.12,.4,.1);
      part(group,geo.sphere,mats.skin,...at(0,base+1.82,0),.25,.26,.25);
      part(group,geo.cone,mats.white,...at(0,base+1.62,.13),.27,.42,.17,yaw,Math.PI);
      part(group,geo.sphere,mats.white,...at(0,base+1.88,.22),.14,.05,.06);
      part(group,geo.cylinder,mats.white,...at(0,base+2.03,0),.27,.09,.27,yaw);
      part(group,geo.cone,mats.red,...at(0,base+2.3,-.06),.24,.5,.24,yaw,-.35);
      part(group,geo.sphere,mats.white,...at(0,base+2.48,-.19),.08,.08,.08);
      for(const u of [-1,1]){
        part(group,geo.cylinder,mats.red,...at(u*.5,base+1.45,.05),.1,.55,.1,yaw,0,u*(seated ? -1.0 : -2.5));
        part(group,geo.sphere,mats.black,...at(u*(seated ? .72 : .66),base+(seated ? 1.25 : 1.85),.05),.1,.1,.1);
      }
    }
    function sleigh(group,x,y,z,yaw,withSanta=true){
      const at=frame(x,y,z,yaw);
      part(group,geo.box,mats.red,...at(0,.95,0),1.7,.9,2.8,yaw);
      part(group,geo.box,mats.red,...at(0,1.55,-1.05),1.7,1.1,.7,yaw,-.15);
      part(group,geo.box,mats.gold,...at(0,1.42,.02),1.76,.08,2.86,yaw);
      part(group,geo.box,mats.darkRed,...at(0,1.5,1.3),1.6,.5,.25,yaw,.6);
      for(const u of [-.75,.75]){
        part(group,geo.box,mats.gold,...at(u,.12,.1),.1,.08,3.4,yaw);
        part(group,geo.hook,mats.gold,...at(u,.55,1.8),.42,.42,.42,yaw+Math.PI/2,0,0);
        for(const v of [-1,0,1])part(group,geo.box,mats.gold,...at(u,.38,v),.07,.5,.07,yaw);
      }
      part(group,geo.sphere,mats.brown,...at(0,1.95,-.75),.7,.75,.65);
      present(group,...at(.45,1.4,-.2),.55,2,yaw);present(group,...at(-.45,1.4,-.35),.48,4,yaw);
      if(withSanta)santa(group,...at(0,.55,.35),yaw,true);
    }
    function team(group,x,y,z,yaw,flying=false){
      const at=frame(x,y,z,yaw);
      sleigh(group,x,y,z,yaw);
      for(let row=0;row<4;row++)for(const u of [-.75,.75])reindeer(group,...at(u,0,4+row*2.4),yaw,false,flying);
      reindeer(group,...at(0,0,4+4*2.4),yaw,true,flying);
      for(const u of [-.75,.75])part(group,geo.box,mats.gold,...at(u,1.2,2+(4*2.4+4)/2),.05,.05,4*2.4+4,yaw);
    }
    function gingerbreadHouse(group,x,y,z,yaw,i=0){
      const at=frame(x,y,z,yaw),w=7+(i%3),d=6+(i%2),h=3.6;
      part(group,geo.box,mats.ginger,...at(0,h/2,0),w,h,d,yaw);
      for(const side of [-1,1]){
        part(group,geo.box,mats.icing,...at(0,h+1.15,side*d*.27),w+.8,.35,d*.62,yaw,side*.62);
        for(let k=0;k<5;k++)part(group,geo.sphere,mats.gifts[(k+i)%mats.gifts.length],...at(-w/2+.8+k*(w-1.6)/4,h+.55,side*(d/2+.05)),.22,.22,.22);
      }
      part(group,geo.box,mats.icing,...at(0,h+.02,0),w+.25,.18,d+.25,yaw);
      part(group,geo.box,mats.brown,...at(0,1.05,d/2+.02),1.2,2.1,.1,yaw);
      part(group,geo.box,mats.icing,...at(0,2.22,d/2+.03),1.45,.18,.1,yaw);
      for(const u of [-w*.3,w*.3]){
        part(group,geo.box,mats.window,...at(u,2.1,d/2+.03),1.1,1,.08,yaw);
        part(group,geo.box,mats.icing,...at(u,2.1,d/2+.06),1.3,.12,.06,yaw);
        part(group,geo.box,mats.icing,...at(u,2.1,d/2+.06),.12,1.2,.06,yaw);
      }
      for(const u of [-w/2-.4,w/2+.4])candyCane(group,...at(u,0,d/2+.4),2.2,yaw);
      part(group,geo.box,mats.ginger,...at(w*.28,h+1.9,-d*.1),.8,1.6,.8,yaw);
      part(group,geo.box,mats.icing,...at(w*.28,h+2.75,-d*.1),.95,.22,.95,yaw);
    }
    function cottage(group,x,y,z,yaw,i=0){
      const at=frame(x,y,z,yaw),colors=[mats.red,mats.green,mats.gifts[2],mats.gifts[3]],w=5,d=4.5;
      part(group,geo.box,colors[i%colors.length],...at(0,1.4,0),w,2.8,d,yaw);
      part(group,geo.cone,mats.snow,...at(0,3.9,0),w*.82,2.6,d*.82,yaw+Math.PI/4);
      part(group,geo.box,mats.wood,...at(0,.85,d/2+.02),.9,1.7,.1,yaw);
      part(group,geo.box,mats.window,...at(1.4,1.7,d/2+.02),.8,.7,.08,yaw);
      part(group,geo.ring,mats.pine,...at(0,2.15,d/2+.08),.32,.32,.32,yaw);
      part(group,geo.sphere,mats.red,...at(0,1.85,d/2+.1),.08,.08,.08);
    }
    function workshop(group,x,y,z,yaw){
      const at=frame(x,y,z,yaw),w=30,d=16,h=9;
      part(group,geo.box,mats.darkRed,...at(0,h/2,0),w,h,d,yaw);
      for(const side of [-1,1]){
        part(group,geo.box,mats.snow,...at(0,h+2.4,side*d*.26),w+1.6,.6,d*.6,yaw,side*.55);
        part(group,geo.box,mats.wood,...at(0,h+2.1,side*d*.26),w+1.2,.4,d*.58,yaw,side*.55);
      }
      part(group,geo.box,mats.icing,...at(0,.25,d/2+.1),w+.4,.5,.2,yaw);
      part(group,geo.box,mats.wood,...at(0,2.6,d/2+.06),5,5.2,.2,yaw);
      part(group,geo.box,mats.gold,...at(0,5.4,d/2+.1),5.4,.3,.15,yaw);
      for(let k=-2;k<=2;k++)if(k)for(const level of [2.6,6.4])part(group,geo.box,mats.window,...at(k*5.4,level,d/2+.05),2.3,1.8,.1,yaw);
      part(group,geo.panel,plaque('SANTA’S WORKSHOP'),...at(0,h+.3,d/2+.4),16,3,1,yaw);
      part(group,geo.ring,mats.pine,...at(0,h-1.6,d/2+.3),1.3,1.3,1.3,yaw);
      part(group,geo.box,mats.red,...at(0,h-2.6,d/2+.4),.5,.6,.1,yaw);
      part(group,geo.box,mats.brown,...at(w*.3,h+4.8,-2),2,4.5,2,yaw);
      part(group,geo.box,mats.snow,...at(w*.3,h+7.1,-2),2.3,.4,2.3,yaw);
      for(let k=0;k<5;k++)part(group,geo.sphere,mats.smoke[k],
        ...at(w*.3+k*.6,h+8+k*1.6,-2-k*.4),.9+k*.35,.8+k*.3,.9+k*.35);
      for(const side of [-1,1])christmasTree(group,...at(side*(w/2+4),0,d/2+2),8);
      giftPile(group,...at(-8,0,d/2+6),9,1.1);giftPile(group,...at(9,0,d/2+5),7,1);
      for(let k=0;k<7;k++)elf(group,...at(-11+k*3.6,0,d/2+3+(k%2)*1.6),yaw+(k%3-1)*.3,k,k%2===0);
    }
    function stables(group,x,y,z,yaw){
      const at=frame(x,y,z,yaw),w=18,d=10;
      part(group,geo.box,mats.darkRed,...at(0,2.6,-6),w,5.2,d,yaw);
      for(const side of [-1,1])part(group,geo.box,mats.snow,...at(0,6.3,-6+side*d*.27),w+1,.5,d*.62,yaw,side*.6);
      part(group,geo.panel,plaque('REINDEER STABLES','#5b3317'),...at(0,7.6,-6+d/2+.3),10,1.9,1,yaw);
      for(let k=-3;k<=3;k++)part(group,geo.box,mats.wood,...at(k*3.2,.6,6),.18,1.2,.18,yaw);
      for(const h of [.5,1.0])part(group,geo.box,mats.wood,...at(0,h,6),19.5,.1,.08,yaw);
      const names=[[-6,2],[-3,4],[0,1.5],[3,3.6],[6,2.2],[-4.5,-.5],[4.5,0]];
      names.forEach(([u,v],k)=>reindeer(group,...at(u,0,v),yaw+(k%3-1)*.9,k===2));
      for(const u of [-7.5,7.5])part(group,geo.box,mats.wood,...at(u,.5,-.5),2.2,.9,1,yaw);
    }
    function arch(group,x,y,z,yaw,text,width=13){
      const at=frame(x,y,z,yaw);
      for(const side of [-1,1]){
        candyCane(group,...at(side*width/2,0,0),7.5,yaw+(side>0 ? Math.PI : 0));
        part(group,geo.cone,mats.pine,...at(side*(width/2+1.6),2.2,0),1.4,4.4,1.4,yaw);
      }
      board(group,plaque(text),...at(0,6.4,0),width-1.5,2.4,yaw);
      for(let k=0;k<9;k++)part(group,geo.bulb,mats.bulbs[k%mats.bulbs.length],...at(-width/2+.8+k*(width-1.6)/8,5.05,.05),.16,.16,.16);
    }
    function pond(group,x,y,z){
      const ice=part(group,geo.disc,mats.ice,x,y+.04,z,16,14,1,0,-Math.PI/2);
      ice.renderOrder=1;
      for(let k=0;k<12;k++){
        const a=k/12*Math.PI*2;
        part(group,geo.sphere,mats.snow,x+Math.cos(a)*16.5,y+.15,z+Math.sin(a)*14.5,1.6,.5,1.3);
      }
      for(let k=0;k<4;k++){const a=k*1.7;elf(group,x+Math.cos(a)*7,y+.04,z+Math.sin(a)*6,a+Math.PI/2,k,k===1);}
      snowman(group,x+19,y,z+3,-.8);
    }

    // Hundreds of little parts per tile would be hundreds of draw calls on a tablet, so each tile's
    // static parts are baked into one mesh per material.
    function merged(container){
      container.updateMatrix();
      const byMaterial=new Map();
      for(const child of [...container.children]){
        if(!child.isMesh || child.isInstancedMesh || child.userData.keep)continue;
        child.updateMatrix();
        const g=child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        g.applyMatrix4(child.matrix);
        if(!byMaterial.has(child.material))byMaterial.set(child.material,[]);
        byMaterial.get(child.material).push(g);
        container.remove(child);
      }
      const meshes=[];
      for(const [material,list] of byMaterial){
        const out=new T.BufferGeometry();
        for(const name of ['position','normal','uv']){
          const size=name==='uv' ? 2 : 3;
          const total=list.reduce((sum,g)=>sum+(g.attributes.position.count*size),0),array=new Float32Array(total);
          let offset=0;
          for(const g of list){
            const attribute=g.attributes[name],count=g.attributes.position.count*size;
            if(attribute)array.set(attribute.array.subarray(0,count),offset);
            offset+=count;
          }
          out.setAttribute(name,new T.BufferAttribute(array,size));
        }
        out.computeBoundingSphere();
        for(const g of list)g.dispose();
        meshes.push(new T.Mesh(out,material));
      }
      return meshes;
    }
    const result={lambert,glow,mats,stripes,plaques:plates,plaque,geo,part,board,frame,rand,setSeed,christmasTree,candyCane,present,giftPile,
      snowman,elf,reindeer,santa,sleigh,team,gingerbreadHouse,cottage,workshop,stables,arch,pond,merged};
    kits.set(T,result);
    return result;
  }
  function scenery(T,graph){
    const segments=graph.granite.segments,ground=graph.elevation.road;
    const owned=(x,z,b)=>x>=b[0] && x<b[2] && z>=b[1] && z<b[3];
    const {mats,stripes,plaques:plates,plaque,geo,part,board,frame,rand,setSeed,christmasTree,candyCane,present,giftPile,
      snowman,elf,reindeer,santa,sleigh,team,gingerbreadHouse,cottage,workshop,stables,arch,pond,merged}=kit(T);

    /* ---- Placement along the roads ---- */
    const sites=[],posts=[],bulbs=[];
    function along(id,fraction,offset=0){
      const edge=segments.get(id).forward,at=clamp(edge.length*fraction,0,edge.length);
      const [x,z]=edge.at(at),a=edge.at(Math.max(0,at-2)),b=edge.at(Math.min(edge.length,at+2));
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;
      const nx=-dz/len,nz=dx/len,px=x+nx*offset,pz=z+nz*offset;
      // yaw so a builder's +v (front) points back toward the road.
      const face=Math.atan2(-nx*Math.sign(offset||1),-nz*Math.sign(offset||1));
      return {x:px,z:pz,y:ground(px,pz)-(Math.abs(offset)<9 ? .35 : 0),road:Math.atan2(dx,dz),face};
    }
    const site=(id,fraction,offset,build)=>{const p=along(id,fraction,offset);sites.push([p.x,p.z,group=>build(group,p)]);};
    // Lane into the village.
    site('candy-cane-lane',.035,0,(g,p)=>arch(g,p.x,p.y,p.z,p.road,'WELCOME TO THE NORTH POLE',14));
    for(const [f,o] of [[.12,12],[.16,-12]])site('candy-cane-lane',f,o,(g,p)=>{snowman(g,p.x,p.y,p.z,p.face);giftPile(g,p.x+2,p.y,p.z+2,5,.8);});
    site('candy-cane-lane',.985,0,(g,p)=>arch(g,p.x,p.y,p.z,p.road,'SANTA’S VILLAGE',14));
    for(const [f,o] of [[.24,-14],[.5,13],[.77,-15],[.9,16]])site('candy-cane-lane',f,o,(g,p)=>snowman(g,p.x,p.y,p.z,p.face));
    for(const [f,o] of [[.4,11],[.86,-11]])site('candy-cane-lane',f,o,(g,p)=>{for(let k=0;k<5;k++)elf(g,p.x+(k-2)*1.2*Math.cos(p.face),p.y,p.z-(k-2)*1.2*Math.sin(p.face),p.face,k,k%2===0);});
    site('candy-cane-lane',.62,-12,(g,p)=>{
      part(g,geo.cylinder,mats.wood,p.x,p.y+1.4,p.z,.08,2.8,.08);
      board(g,plaque('REINDEER CROSSING','#c9a227','#5b3317'),p.x,p.y+2.9,p.z,4.4,.9,p.face);
    });
    site('candy-cane-lane',.66,-30,(g,p)=>{for(let k=0;k<3;k++)reindeer(g,p.x+k*3.5,p.y,p.z+k*2,p.face+k);});
    // The big tree at the village gate, with Santa flying laps around it.
    {
      const [gx,gz]=loop(-Math.PI/2),x=gx,z=gz+48,y=ground(x,z);
      sites.push([x,z,group=>{
        christmasTree(group,x,y,z,26);
        giftPile(group,x,y,z+8,14,1.4);giftPile(group,x-8,y,z-2,10,1.2);giftPile(group,x+8,y,z-1,10,1.2);
        snowman(group,x+13,y,z+6,Math.PI*.8);snowman(group,x-13,y,z+6,-Math.PI*.8);
        // Santa's sleigh team flying laps around the tree.
        const flyer=new T.Group();team(flyer,0,0,0,0,true);
        for(const mesh of merged(flyer)){
          mesh.frustumCulled=false;mesh.userData.keep=true;
          mesh.onBeforeRender=()=>{
            const t=performance.now()/1000,angle=t*.18;
            mesh.position.set(x+70*Math.cos(angle),y+42+3*Math.sin(t*.9),z-70*Math.sin(angle));
            mesh.rotation.y=angle+Math.PI;
          };
          mesh.position.set(x+70,y+42,z);mesh.rotation.y=Math.PI;
          group.add(mesh);
        }
      }]);
    }
    // Reindeer Run: the stables.
    site('reindeer-run',.42,-34,(g,p)=>stables(g,p.x,p.y,p.z,p.face));
    site('reindeer-run',.9,13,(g,p)=>{board(g,plaque('SLEIGH BELL HILL'),p.x,p.y+3.2,p.z,7,1.4,p.face);
      part(g,geo.cylinder,mats.gold,p.x,p.y+1.3,p.z,.1,2.6,.1);});
    // Sleigh Bell Hill: Santa's Workshop with the sleigh parked and ready.
    site('sleigh-bell-hill',.5,42,(g,p)=>workshop(g,p.x,p.y,p.z,p.face));
    site('sleigh-bell-hill',.24,22,(g,p)=>team(g,p.x,p.y,p.z,p.road+Math.PI));
    site('sleigh-bell-hill',.78,-14,(g,p)=>{santa(g,p.x,p.y,p.z,p.face);elf(g,p.x+1.6,p.y,p.z,p.face,1,true);elf(g,p.x-1.6,p.y,p.z,p.face,2,true);giftPile(g,p.x,p.y,p.z-2.5,6,.8);});
    // Gingerbread Row.
    for(let k=0;k<8;k++)site('gingerbread-row',.08+k*.115,k%2 ? 17 : -17,(g,p)=>gingerbreadHouse(g,p.x,p.y,p.z,p.face,k));
    // Elf Alley: cottages, cheering elves and a skating pond.
    for(let k=0;k<6;k++)site('elf-alley',.1+k*.16,k%2 ? 15 : -15,(g,p)=>cottage(g,p.x,p.y,p.z,p.face,k));
    for(const [f,o] of [[.3,9.5],[.55,-9.5],[.82,9.5]])site('elf-alley',f,o,(g,p)=>{for(let k=0;k<4;k++)elf(g,p.x+(k-1.5)*1.1*Math.cos(p.face),p.y,p.z-(k-1.5)*1.1*Math.sin(p.face),p.face,k+1,true);});
    site('elf-alley',.5,-48,(g,p)=>pond(g,p.x,p.y,p.z));
    // Decorated trees and snowmen sprinkled around the loop.
    // A forest of decorated trees close to the road, so there's always something lit up in view.
    for(const id of roads)for(let k=0,n=id==='candy-cane-lane' ? 34 : 16;k<n;k++){
      const f=id==='candy-cane-lane' ? .05+.93*(k+.5)/n : (k+.5)/n,o=(k%2 ? 1 : -1)*(12+rand()*14);
      site(id,f,o,(g,p)=>christmasTree(g,p.x,p.y,p.z,6+rand()*6));
      if(k%3===1)site(id,f+.02,-o*1.8,(g,p)=>giftPile(g,p.x,p.y,p.z,4,.8));
    }
    for(const [id,f,o] of [['reindeer-run',.7,-16],['gingerbread-row',.5,28],['elf-alley',.05,22]])site(id,f,o,(g,p)=>snowman(g,p.x,p.y,p.z,p.face));
    // Candy-cane posts with coloured lights on both sides of every Christmas road.
    for(const id of roads){
      const edge=segments.get(id).forward;
      const start=id==='candy-cane-lane' ? 30 : 0;
      for(let d=start+6,k=0;d<edge.length-4;d+=16,k++)for(const side of [-1,1]){
        const p=along(id,d/edge.length,side*6.4);
        posts.push([p.x,p.y,p.z]);
        bulbs.push([p.x,p.y+1.55,p.z,(k+(side>0 ? 2 : 0))%mats.bulbs.length]);
      }
    }
    const postGeometry=new T.CylinderGeometry(.07,.07,1.45,8);
    const matrix=new T.Matrix4();
    function instancedPosts(group,bounds){
      const mine=posts.filter(([x,,z])=>owned(x,z,bounds));
      if(mine.length){
        const mesh=new T.InstancedMesh(postGeometry,stripes,mine.length);
        mine.forEach(([x,y,z],i)=>mesh.setMatrixAt(i,matrix.makeTranslation(x,y+.72,z)));
        group.add(mesh);
      }
      const lit=bulbs.filter(([x,,z])=>owned(x,z,bounds));
      for(let c=0;c<mats.bulbs.length;c++){
        const some=lit.filter(item=>item[3]===c);
        if(!some.length)continue;
        const mesh=new T.InstancedMesh(geo.bulb,mats.bulbs[c],some.length);
        some.forEach(([x,y,z],i)=>mesh.setMatrixAt(i,matrix.makeScale(.17,.17,.17).setPosition(x,y,z)));
        group.add(mesh);
      }
    }
    // Gentle snowfall over the village: a sheet of flakes per tile that drifts down and repeats.
    const flakeTexture=(()=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
      const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(16,16,1,16,16,15);
      gradient.addColorStop(0,'#ffffffff');gradient.addColorStop(.5,'#ffffffaa');gradient.addColorStop(1,'#ffffff00');
      ctx.fillStyle=gradient;ctx.fillRect(0,0,32,32);
      return new T.CanvasTexture(canvas);
    })();
    const flakeMat=new T.PointsMaterial({size:.55,map:flakeTexture,transparent:true,depthWrite:false,color:0xffffff});
    const fall=60;
    function snowfall(group,bounds){
      const [x0,z0,x1,z1]=bounds,cx=(x0+x1)/2,cz=(z0+z1)/2;
      if(snow(cx,cz)<.35)return;
      const count=1100,positions=new Float32Array(count*3*2);
      let s=Math.floor(Math.abs(cx*7+cz*13))+11;
      const r=()=>{s=(s*16807)%2147483647;return s/2147483647;};
      const base=ground(cx,cz);
      for(let i=0;i<count*2;i++){
        positions[i*3]=x0+r()*(x1-x0);
        positions[i*3+1]=base-6+r()*fall+(i>=count ? fall : 0);
        positions[i*3+2]=z0+r()*(z1-z0);
      }
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(positions,3));
      const points=new T.Points(geometry,flakeMat);
      points.frustumCulled=false;
      points.onBeforeRender=()=>{
        const t=performance.now()/1000;
        points.position.y=-((t*1.6)%fall);
        points.position.x=Math.sin(t*.35)*2.5;
      };
      group.add(points);
    }

    return {
      add(group,bounds){
        if(bounds[3]<700)return;
        setSeed(Math.abs(Math.floor(bounds[0]*31+bounds[1]*17))+1);
        const temp=new T.Group();
        for(const [x,z,build] of sites)if(owned(x,z,bounds))build(temp);
        for(const mesh of merged(temp))group.add(mesh);
        for(const child of [...temp.children])group.add(child);
        instancedPosts(group,bounds);
        snowfall(group,bounds);
      },
      geometries:[...Object.values(geo),postGeometry],
      dispose(){
        // Kit materials are shared with the Christmas theme and live as long as the page.
        flakeMat.dispose();flakeTexture.dispose();
      }
    };
  }
  return {addRoads,courses,snow,hill,scenery,roads,center,kit};
})();
