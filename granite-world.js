'use strict';

const graniteWorld=(()=>{
  const TAU=Math.PI*2, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const wave=(x,z)=>1.25*Math.sin(x/315+z/422)+.9*Math.sin(z/233-x/570);
  function oval(x,z,a,b,t,warp=0){
    const r=1+warp*(.57*Math.sin(t*3)+.31*Math.cos(t*5));
    return [x+a*r*Math.cos(t),z+b*r*Math.sin(t)];
  }
  const lake=t=>oval(5220,-610,2330,1690,t,.115);
  const forest=t=>oval(-3370,-2120,2410,1810,t,.16);
  const place={
    village:[Route.lateral(0),0],pass:[Route.lateral(Route.extent),-Route.extent],
    lakeWest:lake(Math.PI),lakeNorth:lake(Math.PI*1.5),lakeEast:lake(0),lakeSouth:lake(Math.PI*.5),
    forestEast:forest(0),forestNorth:forest(Math.PI*1.5),forestWest:forest(Math.PI),forestSouth:forest(Math.PI*.5),
    causewayStart:lake(-.89),causewayEnd:lake(-.80),cedarStart:forest(.74),cedarEnd:forest(.66),
    squareEast:[185,245],squareWest:[-194,249],squareSouth:[-15,520]
  };
  function arcBetween(fn,a,b){
    const count=Math.ceil(Math.abs(b-a)*64);
    return Array.from({length:count-1},(_,i)=>fn(mix(a,b,(i+1)/count)));
  }
  function roadCurve(points){
    const samples=[points[0]];
    for(let i=0;i<points.length-1;i++){
      const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
      const count=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/24);
      for(let k=1;k<=count;k++){
        const t=k/count;
        samples.push(k===count ? c : b.map((v,j)=>v+.5*t*((c[j]-a[j])+t*
          (2*a[j]-5*v+4*c[j]-d[j]+t*(3*v-3*c[j]+d[j]-a[j])))));
      }
    }
    return samples;
  }
  const regions={
    village:'Granite Village',lake:'Crystal Lake',timber:'Timber Valley',pass:'Granite Pass',
    summit:'Granite Summit',foothills:'The Foothills',falls:'Thunder Falls',eagle:'Eagle’s Descent',
    northpole:'North Pole Village',city:'Granite City'
  };
  let world;
  function get(){
    if(world)return world;
    const ids=new Map(),nodes=[],roads=[],segments=new Map();
    const node=point=>{nodes.push(point);return nodes.length-1;};
    for(const [id,point] of Object.entries(place))ids.set(id,node(point));
    const endpoint=id=>{
      if(!ids.has(id))ids.set(id,node(place[id]));
      return ids.get(id);
    };
    function add(id,name,from,to,region,points=[],options={}){
      const path=[place[from],...points,place[to]];
      const geometry=options.sampled ? path : roadCurve(path);
      const pathIds=[endpoint(from),...geometry.slice(1,-1).map(node),endpoint(to)];
      const width=options.width ?? (region==='village' ? 8.8 : 7.4);
      const flags=options.flags ?? (region==='village' ? 63 : 96);
      segments.set(id,{id,name,from,to,region,surface:options.surface ?? 'asphalt',
        direction:'both',bridge:Boolean(options.bridge),landmarks:[],efforts:[]});
      roads.push([id,name,'main',width,0,pathIds,Boolean(options.bridge),flags,options.lanes ?? 2,0]);
    }
    add('original-pass','Original Granite Pass','village','pass','pass',
      Array.from({length:140},(_,i)=>{const s=(i+1)*20;return [Route.lateral(s),-s];}),{sampled:true});
    add('village-east','Village Boulevard','village','squareEast','village',[[72,111],[181,150]],{lanes:4});
    add('village-market','Market Street','squareEast','squareSouth','village',[[199,368],[123,482]]);
    add('village-square','Town Square','squareSouth','squareWest','village',[[-148,467],[-224,380]]);
    add('village-west','West Gate','squareWest','village','village',[[-184,136],[-105,73]]);
    add('lake-approach','Crystal Lake Road','squareEast','lakeWest','lake',[[520,158],[1040,-110],[1750,-84],[2300,-378]]);
    add('ridge-transfer','Highland Road','pass','lakeNorth','pass',[[630,-3140],[1520,-3240],[2540,-2970],[3390,-3130],[4310,-2840]]);
    add('lake-nw','North Shore Road','lakeWest','lakeNorth','lake',arcBetween(lake,Math.PI,Math.PI*1.5),{sampled:true});
    add('lake-ne','Crystal Causeway','lakeNorth','causewayStart','lake',arcBetween(lake,-Math.PI/2,-.89),{sampled:true});
    add('crystal-bridge','Crystal Causeway','causewayStart','causewayEnd','lake',arcBetween(lake,-.89,-.80),{sampled:true,bridge:true});
    add('causeway-east','Crystal Causeway','causewayEnd','lakeEast','lake',arcBetween(lake,-.80,0),{sampled:true});
    add('lake-se','Cabin Shore Road','lakeEast','lakeSouth','lake',arcBetween(lake,0,Math.PI/2),{sampled:true});
    add('lake-sw','South Shore Road','lakeSouth','lakeWest','lake',arcBetween(lake,Math.PI/2,Math.PI),{sampled:true});
    add('timber-entry','Timber Gate Road','squareWest','forestSouth','timber',[[-760,420],[-1490,346],[-2230,238],[-2790,91]]);
    add('timber-pass','Pine Ridge Road','pass','forestEast','timber',[[-384,-2855],[-780,-2655],[-1120,-2330]]);
    add('timber-ne','Timber Ridge','forestEast','forestNorth','timber',arcBetween(forest,0,-Math.PI/2),{sampled:true});
    add('timber-nw','The Timber Rollers','forestNorth','forestWest','timber',arcBetween(forest,-Math.PI/2,-Math.PI),{sampled:true});
    add('timber-sw','West Woods Trail','forestWest','forestSouth','timber',arcBetween(forest,Math.PI,Math.PI/2),{sampled:true});
    add('timber-se','Cedar Creek Road','forestSouth','cedarStart','timber',arcBetween(forest,Math.PI/2,.74),{sampled:true});
    add('cedar-bridge','Cedar Creek Road','cedarStart','cedarEnd','timber',arcBetween(forest,.74,.66),{sampled:true,bridge:true,surface:'timber deck'});
    add('cedar-east','Cedar Creek Road','cedarEnd','forestEast','timber',arcBetween(forest,.66,0),{sampled:true});
    const landmarks=[
      ['Granite Village',...place.village,'village'],['Town Square',-9,376,'village'],
      ['Crystal Lake',5220,-610,'lake'],['Lakeside Cabins',7421,62,'lake'],['Crystal Overlook',...lake(2.31),'lake'],
      ['Timber Valley',-3480,-2030,'timber'],['Cedar Creek Bridge',...forest(.71),'timber'],
      ...routeCaves.map(cave=>[cave.name,Route.lateral(cave.start),-cave.start,'pass'])
    ];
    const water=[
      ['Crystal Lake',Array.from({length:100},(_,i)=>oval(5220,-610,2080,1460,i*TAU/100,.108)),true],
      ['Crystal Inlet',[oval(5220,-610,1810,1390,-.99),lake(-.844),oval(5220,-610,2480,1890,-.70)],false],
      ['Cedar Creek',[[-3280,-1730],[-2910,-1320],[-2320,-815],forest(.70),[-1130,-390],[-820,220]],false]
    ];
    const buildings=[],buildingMeta=[];
    const house=(x,z,w,d,h,type=2)=>{
      buildings.push([[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]);
      buildingMeta.push([type,h]);
    };
    for(let i=0;i<8;i++){
      house(-94+i*27,293,14+(i%3)*2,16,5+(i%4),i%3 ? 2 : 1);
      house(-95+i*28,438,17,16,5+(i%3));
    }
    house(-9,340,30,21,11,1);
    house(-160,227,19,21,6);house(149,229,22,17,7);
    for(let i=0;i<7;i++){
      const [x,z]=lake(.09+i*.105);
      house(x-36,z-22,12,9,3.4+i%3*.6);
    }
    house(-4080,-878,17,12,5);house(-4933,-3184,18,13,5.5);
    const switchbacks=graniteSummit.addRoads({place,add,landmarks,water});
    graniteChristmas.addRoads({place,add,landmarks});
    if(typeof graniteCity!=='undefined')graniteCity.addRoads({place,add,landmarks});
    const graph=earthGraph.make({id:'granite-world-1',nodes,roads,buildings,buildingMeta,water,places:landmarks});
    const profile=(x,z)=>{
      const s=clamp(-z,0,Route.extent), off=Math.abs(x-Route.lateral(s));
      const pass=(1-smooth((off-22)/550))*(1-smooth(Math.max(z,-z-Route.extent,0)/350));
      const timber=smooth((-x-400)/1700);
      const foothill=Math.exp(-(((x-1870)/1580)**2+((z+3090)/835)**2));
      const rolls=13*Math.sin(x/575+z/680)**2+19*Math.sin(z/810-x/549)**2+8*Math.sin((z+x)/290);
      const land=mix(25+wave(x,z)+timber*(15+rolls)+47*foothill+graniteChristmas.hill(x,z),Route.elevation(s),pass);
      // Granite City sits on level ground.
      return typeof graniteCity!=='undefined' ? mix(land,26,graniteCity.flat(x,z)) : land;
    };
    const lakeDepth=(x,z)=>8*(1-smooth((Math.hypot((x-5220)/2100,(z+610)/1510)-.70)/.22));
    graph.coordinates=()=>null;
    graph.granite={
      segments,landmarks,place,regions,
      city:typeof graniteCity!=='undefined' ? graniteCity.inside : null,
      cave(x,z){
        if(Math.abs(x-Route.lateral(-z))<7.5){
          const original=caveAtStation(-z);
          if(original)return original;
        }
        if(x<3069 || x>3231 || z>-5725 || z<-5825)return null;
        const [a,b]=[place.fallsTunnelIn,place.fallsTunnelOut],dx=b[0]-a[0],dz=b[1]-a[1];
        const span=(dx*dx+dz*dz),t=((x-a[0])*dx+(z-a[1])*dz)/span;
        if(t<0 || t>1 || Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)>6)return null;
        return {name:'Thunder Falls Tunnel',shelter:smooth(Math.min(t,1-t)*Math.sqrt(span)/12)};
      },
      // Far-side relief rises outside the road corridor.
      relief(x,z){
        const s=-z,offset=x-Route.lateral(clamp(s,0,Route.extent));
        const ridge=(1-smooth((Math.abs(offset)-302)/1470))*smooth((Math.abs(offset)-55)/250);
        return ridge*smooth(s/430)*smooth((Route.extent-s)/430)*
          (105+85*Math.sin(s/205+Math.sign(offset)*.91)**2+32*Math.sin(s/79)**2);
      },
      snow:graniteChristmas.snow,
      expansion:{'Copper Canyon':'forestWest','Shipwreck Coast':'lakeEast'}
    };
    for(const edge of graph.edges){
      const road=segments.get(edge.road.way);
      edge.road.region=road.region;
      if(road.forward)continue;
      edge.road.visualSeed=edge.id;
      road.forward=edge;road.distance=edge.length;
    }
    const mountain=graniteSummit.elevation({graph,base:profile,segments,switchbacks});
    graph.granite.mountain=mountain;
    graph.elevation={version:2,road:mountain.road,rideRoad:profile,along:mountain.along,hasProfile:edge=>mountain.roads.has(edge.road.way),
      sample:(x,z)=>profile(x,z)-lakeDepth(x,z),prepare(){}};
    for(const road of segments.values())road.samples=elevationProfile([road.forward],mountain.along);
    segments.get('original-pass').landmarks.push(...routeCaves.map(cave=>cave.id));
    for(const [road,landmark] of [
      ['village-east','Granite Village'],['village-square','Town Square'],
      ['lake-se','Lakeside Cabins'],['lake-sw','Crystal Overlook'],
      ['cedar-bridge','Cedar Creek Bridge']
    ])segments.get(road).landmarks.push(landmark);
    for(const [id,road,kind,from,to] of [
      ['crystal-sprint','lake-se','sprint',.24,.48],['highland-climb','ridge-transfer','climb',.12,.47]
    ]){
      const segment=segments.get(road);
      segment.efforts.push({id,kind,from:segment.distance*from,to:segment.distance*to});
    }
    const courses=[
      ['original','Original Granite Pass','original-pass'],
      ['village','Village Express','village-east village-market village-square village-west'],
      ['crystal','Crystal Lake Loop','lake-nw lake-ne crystal-bridge causeway-east lake-se lake-sw'],
      ['timber','Timber Trouble','timber-entry timber-se cedar-bridge cedar-east timber-ne timber-nw timber-sw -timber-entry'],
      ['figure8','Granite Figure 8','village-east lake-approach lake-nw lake-ne crystal-bridge causeway-east lake-se lake-sw -lake-approach -village-east original-pass timber-pass timber-ne timber-nw timber-sw -timber-entry village-west'],
      ['tour','Tour de Granite','original-pass ridge-transfer lake-ne crystal-bridge causeway-east lake-se lake-sw -lake-approach village-market village-square timber-entry timber-se cedar-bridge cedar-east timber-ne timber-nw timber-sw -timber-entry village-west'],
      ...graniteSummit.courses,
      ...graniteChristmas.courses,
      ...(typeof graniteCity!=='undefined' ? graniteCity.courses : [])
    ];
    const routes=courses.map(([id,name,spec])=>{
      const edges=spec.split(' ').map(key=>key[0]==='-' ? segments.get(key.slice(1)).forward.reverse : segments.get(key).forward);
      if(edges.some((edge,i)=>i && edge.from!==edges[i-1].to))throw new Error('Disconnected Granite route '+id);
      const samples=elevationProfile(edges,mountain.along),distance=samples.at(-1).distance;
      const ascent=samples.slice(1).reduce((sum,row,i)=>sum+Math.max(0,row.height-samples[i].height),0);
      const maxGrade=Math.max(...samples.map(row=>Math.abs(row.grade)));
      const difficulty=ascent>370 || distance>35000 ? 'Hard' : ascent>170 || maxGrade>.055 || distance>15000 ? 'Moderate' : 'Easy';
      return {id,name,edges,offset:0,end:edges.at(-1).length,distance,ascent,maxGrade,difficulty,samples,
        points:edges.flatMap((edge,i)=>i ? edge.points.slice(1) : edge.points)};
    });
    world={graph,routes,distance:[...segments.values()].reduce((sum,road)=>sum+road.distance,0)};
    return world;
  }
  function elevationProfile(edges,profile){
    let total=0;
    const samples=[];
    for(const edge of edges){
      const n=Math.ceil(edge.length/20);
      for(let i=samples.length ? 1 : 0;i<=n;i++){
        const offset=edge.length*i/n,distance=total+offset,height=profile(edge,offset);
        const previous=samples.at(-1);
        samples.push({distance,height,grade:previous ? (height-previous.height)/(distance-previous.distance) : 0});
      }
      total+=edge.length;
    }
    return samples;
  }
  function start(edge,at=0){return {edge,at,point:edge.at(at),gap:0};}
  function spawn(key){
    const {graph}=get();
    const id={village:'village-east',lakeWest:'lake-nw',forestSouth:'timber-se',pass:'original-pass',
      summitGate:'granite-ascent',summit:'eagle-upper',foothillCross:'foothills-west',falls:'thunder-lower',
      northPole:'reindeer-run'}[key];
    const edge=graph.granite.segments.get(id).forward;
    return key==='pass' ? start(edge.reverse) : start(edge);
  }
  return {get,start,spawn,regions};
})();
