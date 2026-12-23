'use strict';

function createRideRoute(extent,lateral,elevation) {
  const samples = [];
  let length = 0;
  for (let s = 0; s <= extent; s++) {
    const x = lateral(s), y = elevation(s);
    if (s) length += Math.hypot(1, x - samples[s - 1].x, y - samples[s - 1].y);
    samples.push({ x, y, s, distance: length });
  }
  function at(distance) {
    const d = Math.max(0, Math.min(length, distance));
    let lo = 0, hi = extent;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].distance > d) hi = mid;
      else lo = mid;
    }
    const before = samples[lo], after = samples[hi];
    const s = lo + (d - before.distance) / (after.distance - before.distance);
    const dx = (lateral(s + 0.5) - lateral(s - 0.5));
    const dy = (elevation(s + 0.5) - elevation(s - 0.5));
    return { x: lateral(s), y: elevation(s), z: -s, yaw: -Math.atan(dx),
      grade: dy / Math.hypot(dx, 1), distance: d, station: s };
  }
  function distanceAtStation(station) {
    const s = Math.max(0,Math.min(extent,station));
    const before = Math.floor(s);
    const after = Math.min(extent,before + 1);
    return samples[before].distance + (s - before) * (samples[after].distance - samples[before].distance);
  }
  return { extent, length, lateral, elevation, at, distanceAtStation };
}

const Route = createRideRoute(2810,
  s => {
    const pass = 33 * Math.sin(s / 115) + 22 * Math.sin(s / 53) * (.55 + .45 * Math.sin(s / 290) ** 2);
    const tail = Math.max(0,s - 1320);
    const envelope = 1 - Math.exp(-((tail / 165) ** 2));
    return pass + envelope * (31 * Math.sin(tail / 170) + 14 * Math.sin(tail / 81));
  },
  s => 25 + 1.45 * Math.sin(s / 56 - .83) + .52 * Math.sin(s / 43 + .68) + .35 * Math.sin(s / 120 - .32));

const chaseZone = {start:1660, gate:1855, warning:70};

const routeCaves = [
  { id:'fern', name:'Fern Cavern', start:345, end:437, width:5.5, height:5.6 },
  { id:'bear', name:'Bear Hollow', start:807, end:952, width:5.9, height:6.3, alcove:875 },
  { id:'pine', name:'Pine Tunnel', start:2214, end:2322, width:5.6, height:6.0 }
];

function caveAtStation(station) {
  return routeCaves.find(cave => station >= cave.start && station < cave.end) ?? null;
}

const bikeDrivetrainEfficiency = .97;

function bikeAirDrag(speed) {
  // Fixed drag per unit mass gives riders at equal W/kg the same virtual pace.
  const referenceMass = 83;
  // CdA 0.30 m² ≈ road bike, hands on the hoods/drops with a tucked posture.
  return .5 * 1.19 * .30 * speed ** 2 / referenceMass;
}

function bikeDraftSavings(speed, draft) {
  return bikeAirDrag(speed) * draft * Math.max(speed,1) / bikeDrivetrainEfficiency;
}

function rollBike(speed, wattsPerKg, grade, dt, draft = 0) {
  const gravity = 9.81;
  const slopeAngle = Math.atan(grade);
  // Cap launch force at a low gearing speed so steep grades are rideable at a crawl.
  const drive = bikeDrivetrainEfficiency * wattsPerKg / Math.max(speed, 1);
  const climbing = gravity * Math.sin(slopeAngle);
  const rolling = gravity * 0.004 * Math.cos(slopeAngle);
  const drag = bikeAirDrag(speed) * (1 - draft);
  return Math.max(0, speed + dt * (drive - climbing - rolling - drag));
}

const cornerProfiles = new WeakMap();
const cornerStep = 4;
const cornerBraking = 2.8; // Twice the planned deceleration (v² = v₀² + 2ad).
const cornerGrip = 5.0; // Lateral acceleration in m/s² (about 0.5 g), typical for a confident group on dry roads.
// GPX corners are sampled too coarsely to give a true radius, so even a square intersection is
// taken at roughly 16 mph, the way a group rolls through a residential turn.
const cornerMinimumSpeed = 7.2;

function curveCoordinates(route, distance) {
  const point = route.at(distance);
  return Array.isArray(point) ? point : [point.x, point.z];
}

function cornerSpeedSquared(route, distance) {
  const arm = 6;
  if (distance < arm || distance + arm > route.length) return Infinity;
  const [ax, az] = curveCoordinates(route, distance - arm);
  const [bx, bz] = curveCoordinates(route, distance);
  const [cx, cz] = curveCoordinates(route, distance + arm);
  const ux = bx - ax, uz = bz - az, vx = cx - bx, vz = cz - bz;
  const a = Math.hypot(ux, uz), b = Math.hypot(vx, vz), chord = Math.hypot(cx - ax, cz - az);
  if (!(a > 1 && b > 1)) return Infinity;
  const angle = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
  if (angle < .12) return Infinity;
  // Use the circumradius of the three samples. For a hairpin the chord can approach zero.
  const radius = Math.max(chord, .1) / Math.max(.05, 2 * Math.sin(angle));
  return Math.max(cornerMinimumSpeed ** 2, cornerGrip * radius);
}

function cornerApproachSpeed(distance, apexSpeed) {
  return Math.sqrt(apexSpeed ** 2 + Math.max(0, distance) * cornerBraking);
}

function cornerProfileLimit(route, profile, bin) {
  if (profile.limits[bin]) return profile.limits[bin];
  let limit = Infinity;
  const end = Math.min(profile.turns.length - 1, bin + 24);
  for (let i = bin; i <= end; i++) {
    const turn = profile.turns[i] || (profile.turns[i] = cornerSpeedSquared(route, i * cornerStep));
    limit = Math.min(limit, turn + (i - bin) * cornerStep * cornerBraking);
  }
  profile.limits[bin] = limit;
  return limit;
}

function cornerSpeedLimit(route, distance) {
  if (!Number.isFinite(route.length) || route.length < 12) return Infinity;
  let profile = cornerProfiles.get(route);
  if (!profile) {
    const count = Math.floor(route.length / cornerStep) + 1;
    profile = { turns: new Float32Array(count), limits: new Float32Array(count) };
    cornerProfiles.set(route, profile);
  }
  const position = Math.max(0, Math.min(profile.turns.length - 1, distance / cornerStep));
  const bin = Math.floor(position);
  const first = cornerProfileLimit(route, profile, bin);
  const second = cornerProfileLimit(route, profile, Math.min(bin + 1, profile.turns.length - 1));
  if (!Number.isFinite(first) || !Number.isFinite(second)) return Math.sqrt(Math.min(first, second));
  return Math.sqrt(first + (second - first) * (position - bin));
}

// Grade over about 200 m. Mapped elevations swing several percent between samples on flat roads,
// which would make a watt target jump around every second.
function smoothedGrade(route,distance) {
  if(!route || !Number.isFinite(route.length) || route.length<60)return route?.at(distance).grade ?? 0;
  const ahead=route.at(Math.min(route.length,distance+100)).y, behind=route.at(Math.max(0,distance-100)).y;
  return Math.max(-.15,Math.min(.15,(ahead-behind)/200));
}

function draftingBenefit(gap, lateralDifference) {
  const maxDraft = .34;
  const close = Math.max(0, Math.min(1, (gap - 1.75) / 1.65));
  const reach = Math.max(0, Math.min(1, (12 - gap) / 8));
  const alignment = Math.max(0, 1 - Math.abs(lateralDifference) / 1.2);
  return maxDraft * close * reach * alignment;
}

const pacerWarmupFloor = 5.4; // About 12 mph: an easy roll-out pace the group holds once moving.

function pacerWarmupProgress(progress,goal,rolling=progress>0){
  if(goal<=0 || progress>=goal)return null;
  const t=Math.max(0,progress/goal);
  const smooth=value=>value*value*(3-2*value);
  return {remaining:goal-progress,pace:.60+.40*smooth(t),rolling,
    release:smooth(Math.max(0,(t-.70)/.30))};
}

function pacerWarmupSpeed(warmup,riderSpeed,gap,targetGap,pace){
  if(!warmup)return pace;
  const correction=Number.isFinite(gap) ? Math.max(-1.8,Math.min(.30,(targetGap-gap)*.45)) : 0;
  let rollout=Math.max(0,riderSpeed+.15+correction);
  // The rider follows the group and the group follows the rider during the warm-up. Without a
  // floor, braking for a corner fed back through both until everyone stopped at the apex.
  if(warmup.rolling)rollout=Math.max(rollout,Math.min(pace,pacerWarmupFloor));
  return Math.min(pace,rollout+(pace-rollout)*warmup.release);
}

class PacerPack {
  static riderMass = 75;
  static lane = 1.25;
  static spacing = 3.6;
  static firstGap = 4.2;
  static laneOffsets = [0,-.25,.20,-.15];

  constructor() {
    this.route = Route;
    this.bots = [];
  }

  reset(count, playerDistance, playerSpeed = 0) {
    this.bots.length = 0;
    this.resize(count, playerDistance, playerSpeed);
  }

  resize(count, playerDistance, playerSpeed) {
    this.bots.length = Math.min(count, this.bots.length);
    while (this.bots.length < count) {
      const previous = this.bots.at(-1);
      const distance = previous ? previous.distance + PacerPack.spacing : playerDistance + PacerPack.firstGap;
      const lane = PacerPack.lane + PacerPack.laneOffsets[this.bots.length % 4];
      this.bots.push({ distance, speed: playerSpeed, phase: 0, lane, number: this.bots.length+1 });
    }
  }

  advance(tick, wattsPerKg, overrides = [], regroupAt = null, warmup = null) {
    if (tick <= 0) return;
    const independent = this.bots.some((_,i) => (overrides[i] ?? wattsPerKg) !== (overrides[0] ?? wattsPerKg));
    let leader = null;
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i];
      if (bot.distance >= this.route.length) continue;
      const { grade } = this.route.at(bot.distance);
      const effort=(overrides[i] ?? wattsPerKg)*(warmup ? warmup.pace**2.35 : 1);
      const pace=Math.min(rollBike(bot.speed,effort,grade,tick),cornerSpeedLimit(this.route,bot.distance));
      const speed=pacerWarmupSpeed(warmup,warmup?.riderSpeed,bot.distance-(warmup?.riderDistance ?? 0),
        PacerPack.firstGap+i*PacerPack.spacing,pace);
      bot.lane = independent ? (i%2 ? .54 : 1.48) : PacerPack.lane + PacerPack.laneOffsets[i%4];
      const cap=regroupAt===null ? this.route.length : regroupAt-(this.bots.length-1-i)*PacerPack.spacing;
      const limit=Math.min(cap,!independent && leader ? leader.distance-PacerPack.spacing*.81 : this.route.length);
      const next = Math.max(bot.distance, Math.min(limit, bot.distance + speed * tick));
      bot.speed = (next - bot.distance) / tick;
      bot.distance = next;
      bot.phase += tick * Math.min(1, bot.speed / 2.8) * (2 * Math.PI * 88 / 60);
      if (bot.distance < this.route.length) leader = bot;
    }
  }

  rideTogether(tick, point, speed) {
    if (tick<=0) return;
    this.bots.forEach((bot,i)=>{
      const target=Math.min(this.route.length,point.distance+PacerPack.firstGap+i*PacerPack.spacing);
      const wanted=Math.max(0,Math.min(24,speed+(target-bot.distance)*.42));
      const change=Math.max(-4*tick,Math.min(2.5*tick,wanted-bot.speed));
      const speedInBend=Math.min(bot.speed+change,cornerSpeedLimit(this.route,bot.distance));
      const next=Math.max(bot.distance,Math.min(this.route.length,bot.distance+speedInBend*tick));
      bot.speed=(next-bot.distance)/tick;
      bot.lane=PacerPack.lane+PacerPack.laneOffsets[i%4];
      bot.distance=next;
      bot.phase+=tick*Math.min(1,bot.speed/2.8)*(2*Math.PI*88/60);
    });
  }

  wake(playerDistance, playerLane) {
    let closest = null, gap = Infinity;
    for (const bot of this.bots) {
      const spacing = bot.distance - playerDistance;
      if (bot.distance >= this.route.length || spacing <= 0 || spacing >= gap) continue;
      gap = spacing;
      closest = bot;
    }
    return {
      gap, bot: closest,
      benefit: closest ? draftingBenefit(gap, playerLane - closest.lane) : 0
    };
  }

  beside(playerDistance, reach) {
    return this.bots.some(bot => bot.distance < this.route.length
      && bot.distance - playerDistance > -3.2 && bot.distance - playerDistance < reach);
  }
}

class DraftHelpers {
  static offsets = [0,.19,-.16,.26];

  constructor() {
    this.bots = [];
    this.ahead = 0;
  }

  follow(count, point, finish, lane, speed, seconds = 0) {
    count = Math.min(count,DraftHelpers.offsets.length);
    this.ahead = 0;
    this.bots.length = Math.min(this.bots.length,count);
    for (let i=0; i<count; i++) {
      this.bots[i] ??= {helper:true,number:i+1,phase:0};
      const bot = this.bots[i];
      bot.distance = point.distance + 3.7 + i*3.45;
      bot.lane = lane + DraftHelpers.offsets[i];
      bot.phase += seconds * Math.min(1,speed / 2.8) * (2 * Math.PI * 88 / 60);
      bot.visible = bot.distance < finish;
      if (bot.visible) this.ahead++;
    }
  }

  benefit(distance, lane) {
    const leader = this.bots[0];
    if (!leader?.visible) return 0;
    return draftingBenefit(leader.distance-distance,lane-leader.lane) * (1 + (this.ahead-1)*.085);
  }
}

function parseIndoorBikeData(data) {
  if (data.byteLength < 2) return {};
  const flags = data.getUint16(0, true);
  const present = (bit) => Boolean(flags & (1 << bit));
  let offset = 2;
  if (!present(0)) offset += 2;
  if (present(1)) offset += 2;
  const result = {};
  if (present(2)) {
    if (offset + 2 > data.byteLength) return result;
    const cadence=data.getUint16(offset,true)/2;
    if(cadence<=240)result.cadence=cadence;
    offset += 2;
  }
  if (present(3)) offset += 2;
  if (present(4)) offset += 3;
  if (present(5)) {
    if (offset+2>data.byteLength) return result;
    result.resistance=data.getInt16(offset,true);
    offset+=2;
  }
  if (present(6)) {
    if (offset + 2 > data.byteLength) return result;
    result.power = Math.max(0, data.getInt16(offset, true));
    offset += 2;
  }
  if (present(7)) offset += 2;
  if (present(8)) offset += 5;
  if (present(9) && offset < data.byteLength) {
    result.heartRate = data.getUint8(offset);
  }
  return result;
}



