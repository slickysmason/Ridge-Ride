'use strict';

const graniteSummit=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const smooth=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const gain=3330/3.280839895;
  const start=[-550,-4540], radius=40, width=538, bends=21;
  const finish=[start[0],start[1]-2*radius*bends];
  const ascentId='granite-ascent';
  function ascentGeometry(){
    const points=[start],switchbacks=[];
    for(let row=0;row<=bends;row++){
      const dir=row%2 ? -1 : 1, z=start[1]-row*2*radius;
      const from=dir>0 ? start[0] : start[0]+width, to=from+width*dir;
      for(let i=1;i<=28;i++)points.push([mix(from,to,i/28),z]);
      if(row===bends)break;
      switchbacks.push(points.length-1);
      for(let i=1;i<=24;i++){
        const angle=Math.PI*i/24;
        points.push([to+dir*radius*Math.sin(angle),z-radius+radius*Math.cos(angle)]);
      }
    }
    points[points.length-1]=finish;
    return {points,switchbacks};
  }

  const elevations={summitGate:118,summit:118+gain,foothillCross:81,
    eagleRidge:755,eagleTurn:300,fallsBridgeIn:353,fallsBridgeOut:358,fallsTunnelIn:633,fallsTunnelOut:649};
  const courses=[
    ['foothill-flyer','Foothill Flyer','original-pass foothills-east foothills-west -timber-ne -timber-pass -original-pass'],
    ['thunder-falls-loop','Thunder Falls Loop','summit-approach granite-ascent -thunder-upper -thunder-tunnel -thunder-middle -thunder-bridge -thunder-lower'],
    ['road-to-summit','Road to the Summit','original-pass summit-approach granite-ascent'],
    ['eagles-loop',"Eagle’s Loop",'summit-approach granite-ascent eagle-upper eagle-middle eagle-lower -timber-ne -timber-pass'],
    ['king-of-granite','King of Granite','granite-ascent'],
    ['double-summit','The Double Summit','granite-ascent eagle-upper eagle-middle eagle-lower -timber-ne -timber-pass summit-approach granite-ascent']
  ];
  function addRoads({place,add,landmarks,water}){
    const {points,switchbacks}=ascentGeometry();
    Object.assign(place,{summitGate:start,summit:finish,foothillCross:[-1980,-4360],
      eagleRidge:[-2170,-6980],eagleTurn:[-4720,-5520],
      fallsBridgeIn:[2510,-4040],fallsBridgeOut:[2615,-4080],
      fallsTunnelIn:[3220,-5740],fallsTunnelOut:[3080,-5810]});
    add('summit-approach','Summit Approach','pass','summitGate','foothills',[[315,-3420],[240,-3840],[-380,-4100],[-880,-4410],[-780,-4540]]);
    add(ascentId,'Granite Ascent','summitGate','summit','summit',points.slice(1,-1),{sampled:true});
    add('foothills-east','Foothill Parkway','pass','foothillCross','foothills',[[-495,-3410],[-1170,-3370],[-1650,-3620],[-1640,-4020]]);
    add('foothills-west','Meadow Ridge','foothillCross','forestNorth','foothills',[[-2310,-4530],[-2750,-4580],[-3050,-4360],[-3220,-4200]]);
    add('eagle-upper','Eagle’s Descent','summit','eagleRidge','eagle',[[-760,-6260],[-1170,-6020],[-1550,-5710],[-1830,-5920],[-1370,-6400],[-1780,-6840]]);
    add('eagle-middle','Eagle’s Descent','eagleRidge','eagleTurn','eagle',[[-2890,-7060],[-2570,-6490],[-3000,-6060],[-3600,-6410],[-4050,-6720],[-4550,-6460],[-4020,-5920]]);
    add('eagle-lower','Eagle’s Descent','eagleTurn','forestNorth','eagle',[[-5410,-5390],[-5760,-4910],[-5270,-4550],[-4680,-4960],[-4140,-4650],[-3670,-4540],[-3460,-4380],[-3420,-4250]]);
    add('thunder-lower','Thunder Falls Road','pass','fallsBridgeIn','falls',[[425,-3140],[850,-3690],[1350,-3700],[1760,-3890],[2230,-4380],[2460,-4290]]);
    add('thunder-bridge','Thunder Falls Bridge','fallsBridgeIn','fallsBridgeOut','falls',[],{bridge:true});
    add('thunder-middle','Thunder Falls Road','fallsBridgeOut','fallsTunnelIn','falls',[[2890,-4530],[3450,-4225],[3910,-4430],[3900,-4860],[3470,-4880],[2840,-4810],[2630,-5250],[3180,-5440]]);
    add('thunder-tunnel','Thunder Falls Tunnel','fallsTunnelIn','fallsTunnelOut','falls');
    add('thunder-upper','Thunder Falls Road','fallsTunnelOut','summit','falls',[[2450,-5930],[2030,-5580],[1530,-5350],[985,-5680],[1310,-6140],[930,-6580],[310,-6640],[-390,-6450]]);
    landmarks.push(['Granite Summit Observatory',...finish,'summit'],['Granite Ascent',...start,'summit'],
      ['Thunder Falls',...place.fallsBridgeIn,'falls'],['Eagle’s Overlook',...place.eagleRidge,'eagle'],
      ['The Foothills',...place.foothillCross,'foothills']);
    water.push(['Thunder Creek',[[2520,-3970],[2563,-4060],[2600,-4160],[2680,-4230]],false]);
    return switchbacks;
  }

  function elevation({graph,base,segments,switchbacks}){
    const roads=new Map();
    const known={...elevations,pass:base(...graph.granite.place.pass),forestNorth:base(...graph.granite.place.forestNorth)};
    for(const road of segments.values()){
      if(!(road.from in known) || !(road.to in known) || !['summit','foothills','eagle','falls'].includes(road.region))continue;
      const {forward:edge}=road,H0=known[road.from],H1=known[road.to],n=Math.ceil(edge.length/10),dx=edge.length/n;
      const values=[0];
      const seamLength=Math.min(85,edge.length*.17);
      for(let i=1;i<=n;i++){
        const s=(i-.5)*dx,t=s/edge.length;
        const seam=smooth(s/seamLength)*smooth((edge.length-s)/seamLength);
        const interval=road.id===ascentId ? .071+.021*Math.sin(s/286)+.011*Math.sin(s/106)-
          .022*Math.max(0,Math.cos(s/685))**14 : 1+.14*Math.sin(t*Math.PI*4);
        values.push(values[i-1]+dx*seam*interval);
      }
      const scale=(H1-H0)/values[n];
      for(let i=0;i<=n;i++){
        const t=i/n;
        const hills=road.id.startsWith('foothills-') ? 12*Math.sin(t*Math.PI)**2*Math.sin(t*Math.PI*5) : 0;
        values[i]=H0+scale*values[i]+hills;
      }
      const height=at=>{
        const index=clamp(at/dx,0,n),i=Math.min(n-1,Math.floor(index));
        return mix(values[i],values[i+1],index-i);
      };
      roads.set(road.id,{edge,height});
    }
    // Use authored station for riders and the nearest authored segment for scenery.
    const size=160,grid=new Map();
    for(const item of graph.segments){
      if(!roads.has(item.road.way))continue;
      const {a,b}=item;
      for(let x=Math.floor(Math.min(a[0],b[0])/size);x<=Math.floor(Math.max(a[0],b[0])/size);x++)
        for(let z=Math.floor(Math.min(a[1],b[1])/size);z<=Math.floor(Math.max(a[1],b[1])/size);z++){
          const key=x+','+z,cell=grid.get(key);
          if(cell)cell.push(item);else grid.set(key,[item]);
        }
    }
    function nearest(x,z){
      if(z>-2600 || z<-7400 || x<-6050 || x>4280)return null;
      const tx=Math.floor(x/size),tz=Math.floor(z/size);
      let best=180*180,hit=null,u=0;
      for(let i=tx-1;i<=tx+1;i++)for(let j=tz-1;j<=tz+1;j++){
        const cell=grid.get(i+','+j);
        if(!cell)continue;
        for(const item of cell){
          const [a,b]=[item.a,item.b],dx=b[0]-a[0],dz=b[1]-a[1];
          const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(item.length**2),0,1);
          const d=(x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2;
          if(d<best){best=d;hit=item;u=t;}
        }
      }
      if(!hit)return null;
      return {distance:Math.sqrt(best),height:roads.get(hit.road.way).height(hit.offset+u*hit.length)};
    }
    const along=(edge,at)=>{
      const road=roads.get(edge.road.way);
      return road ? road.height(edge===road.edge ? at : edge.length-at) : base(...edge.at(at));
    };
    const mountain=(x,z)=>{
      const mass=smooth((-z-4280)/2260)*Math.exp(-((Math.max(0,Math.abs(x+450)-400)/2450)**2));
      const ridges=1+.13*Math.sin(x/230+z/285)+.105*Math.cos(x/94-z/192);
      return base(x,z)+mass*1080*ridges;
    };
    function terrain(x,z){
      const match=nearest(x,z),ground=mountain(x,z);
      if(!match)return ground;
      return mix(match.height,ground,smooth((match.distance-10)/138));
    }
    function road(x,z){
      const match=nearest(x,z);
      return match && match.distance<=12 ? match.height : base(x,z);
    }
    const climb=roads.get(ascentId);
    const profile=Array.from({length:Math.ceil(climb.edge.length/35)+1},(_,i)=>{
      const distance=Math.min(climb.edge.length,i*35);
      return {distance,height:climb.height(distance),grade:(climb.height(distance+18)-climb.height(distance-18))/
        Math.max(18,Math.min(climb.edge.length,distance+18)-Math.max(0,distance-18))};
    });
    return {roads,along,terrain,road,climb:{id:ascentId,name:'Granite Ascent',edge:climb.edge,length:climb.edge.length,
      gain,base:elevations.summitGate,summit:elevations.summit,profile,
      bends:switchbacks.map(i=>climb.edge.lengthAt[i+12])}};
  }
  return {addRoads,elevation,courses,ascentId};
})();
