'use strict';

function createMappedRoute(data) {
  const {length,stride,track} = data;
  const last = track.length - 1;
  // Terrain-derived GPX elevations sometimes follow the water under long crossings.
  for (const [start,end] of data.bridges) {
    if (end-start < 180) continue;
    for(let i=Math.max(0,Math.floor((start-36)/stride));i<=Math.min(last,Math.ceil((end+36)/stride));i++) {
      const s=i*stride, t=Math.max(0,Math.min(1,(s-start+36)/(end-start+72)));
      const deck=5.7*Math.sin(Math.PI*t)**2;
      track[i][2]=Math.round((track[i][2]+deck)*100)/100;
    }
  }
  const clamp = d => Math.max(0,Math.min(length,d));
  function sample(d) {
    const distance = clamp(d);
    const i = Math.min(last - 1,Math.floor(distance / stride));
    const a = track[i], b = track[i+1];
    const t = (distance - i * stride) / (Math.min((i+1)*stride,length) - i*stride);
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,a[3],Boolean(a[4]),a[5]];
  }
  function at(d) {
    const distance = clamp(d);
    const [x,z,y,width,bridge,road] = sample(distance);
    const ahead = sample(distance+5), behind = sample(distance-5);
    const dx = ahead[0]-behind[0], dz = ahead[1]-behind[1];
    return {x,y,z,width,bridge,road,distance,station:distance,
      yaw:Math.atan2(-dx,-dz),grade:(ahead[2]-behind[2])/Math.max(.01,Math.hypot(dx,dz))};
  }
  return {extent:length,length,at,sample,distanceAtStation:clamp,elevation:d=>sample(d)[2]};
}

const SeminoleRoute = createMappedRoute(seminoleData);
// Closest point on the GPX to El Cheapo at 140 N State Road 415, Osteen.
const elCheapoSagDistance = 34545;
const elCheapoApproach = 220;
// Station coordinates projected onto the same local grid as the route.
const elCheapoStation = {x:18681.6,z:-10074.2};
const enterpriseMainTurn = 23380;
const enterpriseSchoolDistance = 22962;
const enterpriseSchool = {x:8680,z:-12886};
// In the supplied GPX direction the near shore of Lake Monroe is on the positive-normal side.
const lakeMonroeViews = [[23500,23765],[23945,24100],[24625,24770],[25206,25296]];
function lakeMonroeOpening(station) {
  return lakeMonroeViews.some(([start,end])=>station>=start && station<=end);
}
function seminoleCanopy(station) {
  return station>enterpriseMainTurn && station<elCheapoSagDistance-30;
}
function seminoleRoadSurface(station,road,onBridge) {
  if (onBridge) return 'deck';
  if (road==='path' || road==='track') return 'trail';
  if (seminoleCanopy(station) && !lakeMonroeOpening(station)) return 'shaded';
  if (road==='primary' || road==='trunk') return 'highway';
  return station<enterpriseMainTurn && station>22630 ? 'town' : 'asphalt';
}
const bridgeJointInterval=seminoleData.stride*4;
const reverseSeminoleDistance = d => SeminoleRoute.length - SeminoleRoute.distanceAtStation(d);
const ReverseSeminoleRoute = {
  ...SeminoleRoute,
  reverse:true,
  sample:d=>SeminoleRoute.sample(reverseSeminoleDistance(d)),
  elevation:d=>SeminoleRoute.elevation(reverseSeminoleDistance(d)),
  at(d) {
    const distance=SeminoleRoute.distanceAtStation(d);
    const point=SeminoleRoute.at(reverseSeminoleDistance(distance));
    const yaw=Math.atan2(-Math.sin(point.yaw),-Math.cos(point.yaw));
    return {...point,distance,station:distance,yaw,grade:-point.grade};
  }
};
const sprintMile = 1609.344;
const seminoleSprints = [
  {id:'el-cheapo',name:'El Cheapo Sprint',finish:reverseSeminoleDistance(34590),length:sprintMile/2},
  {id:'dirksen-hill',name:'Dirksen Hill Sprint',finish:reverseSeminoleDistance(18244),length:366},
  {id:'river',name:'St. Johns River Sprint',finish:reverseSeminoleDistance(seminoleData.bridges[1][1]+25),length:sprintMile}
].map(sprint=>({...sprint,start:sprint.finish-sprint.length}));

// Geographic origin and scale used to build the bundled Seminole GPX route.
function seminoleCoordinates(point) {
  const originLat=28.75524, originLon=-81.35516, metresPerDegree=111195.08;
  return {
    latitude:originLat-point.z/metresPerDegree,
    longitude:originLon+point.x/(metresPerDegree*Math.cos(originLat*Math.PI/180))
  };
}
