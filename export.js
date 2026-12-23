'use strict';

// FIT activity messages. Values are encoded in FIT wire units.
const fitBase = { enum: [1, 0x00], u8: [1, 0x02], u16: [2, 0x84], u32: [4, 0x86], s32: [4, 0x85] };
const fitMessages = {
  file: { id: 0, fields: [[0,'enum'],[1,'u16'],[2,'u16'],[4,'u32']] },
  event: { id: 21, fields: [[253,'u32'],[0,'enum'],[1,'enum'],[4,'u8']] },
  record: { id: 20, fields: [[253,'u32'],[0,'s32'],[1,'s32'],[2,'u16'],[3,'u8'],[4,'u8'],[5,'u32'],[6,'u16'],[7,'u16']] },
  lap: { id: 19, fields: [[254,'u16'],[253,'u32'],[0,'enum'],[1,'enum'],[2,'u32'],[3,'s32'],[4,'s32'],[5,'s32'],[6,'s32'],[7,'u32'],[8,'u32'],[9,'u32'],
    [13,'u16'],[14,'u16'],[21,'u16'],[22,'u16'],[23,'enum'],[24,'enum'],[25,'enum'],[39,'enum'],
    [15,'u8'],[16,'u8'],[17,'u8'],[18,'u8'],[19,'u16'],[20,'u16'],[41,'u32'],[52,'u32']] },
  session: { id: 18, fields: [[254,'u16'],[253,'u32'],[0,'enum'],[1,'enum'],[2,'u32'],[3,'s32'],[4,'s32'],[7,'u32'],[8,'u32'],[9,'u32'],
    [14,'u16'],[15,'u16'],[22,'u16'],[23,'u16'],[5,'enum'],[6,'enum'],[25,'u16'],[26,'u16'],[28,'enum'],
    [16,'u8'],[17,'u8'],[18,'u8'],[19,'u8'],[20,'u16'],[21,'u16'],[48,'u32'],[59,'u32']] },
  activity: { id: 34, fields: [[253,'u32'],[0,'u32'],[1,'u16'],[2,'enum'],[3,'enum'],[4,'enum']] }
};

function fitRecordedStats(entries,from,to,timerMs){
  const signals=['heartRate','cadence','power'];
  const sums=[0,0,0], times=[0,0,0], peaks=[null,null,null];
  let speedTime=0,movingTime=0,low=0,high=entries.length;
  while(low<high){
    const middle=(low+high)>>1;
    if(entries[middle].offset<from)low=middle+1;
    else high=middle;
  }
  for(let index=Math.max(0,low-1);index<entries.length;index++){
    const entry=entries[index];
    if(entry.offset>to)break;
    if(entry.type!=='record')continue;
    const end=Math.min(entries[index+1]?.offset ?? to,to,entry.offset+5000);
    const span=Math.max(0,end-Math.max(entry.offset,from));
    for(const [i,key] of signals.entries()){
      const value=entry[key];
      if(!Number.isFinite(value) || (key==='heartRate' ? value<=0 : value<0))continue;
      if(entry.offset>=from)peaks[i]=Math.max(peaks[i] ?? value,value);
      sums[i]+=value*span;
      times[i]+=span;
    }
    if(Number.isFinite(entry.speed) && entry.speed>=0){
      speedTime+=span;
      if(entry.speed>.5)movingTime+=span;
    }
  }
  return [...signals.flatMap((_,i)=>[times[i] ? sums[i]/times[i] : null,peaks[i]]),
    times[2] ? sums[2]/1000 : null,timerMs>0 && speedTime/timerMs>=.8 ? movingTime : null];
}

function fitChecksum(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xa001 : 0);
    }
  }
  return crc;
}

function encodeIndoorFit(workout) {
  const start = Math.floor(workout.startedAt / 1000) - 631065600;
  const second = (offset) => start + Math.floor(offset / 1000);
  const scale=(value,multiplier)=>Number.isFinite(value) ? value*multiplier : null;
  const positions = sample => [scale(sample?.latitude,2**31/180),scale(sample?.longitude,2**31/180)];
  const firstGps = workout.entries.find(entry => Number.isFinite(entry.latitude) && Number.isFinite(entry.longitude));
  const bytes = [];
  const locals = new Map();
  function number(value, base) {
    const length = fitBase[base][0];
    const signed = base === 's32';
    const invalid = 2 ** (8 * length - Number(signed)) - 1;
    const min = signed ? -(2**31) : 0;
    const n = Number.isFinite(value) ? Math.min(invalid - 1, Math.max(min, Math.round(value))) : invalid;
    for (let i = 0; i < length; i++) bytes.push((n >>> (8 * i)) & 0xff);
  }
  function write(type, values) {
    const { id, fields } = fitMessages[type];
    if (values.length !== fields.length) throw new Error('Invalid FIT message fields.');
    if (!locals.has(type)) {
      const local = locals.size;
      locals.set(type, local);
      bytes.push(0x40 | local, 0, 0, id & 0xff, id >>> 8, fields.length);
      for (const [field, base] of fields) bytes.push(field, ...fitBase[base]);
    }
    bytes.push(locals.get(type));
    fields.forEach(([,base], i) => number(values[i], base));
  }
  write('file', [4, 255, 1, start]);
  for (const entry of workout.entries) {
    if (entry.type === 'record') {
      const { offset, elevation, heartRate, cadence, distance, speed, power } = entry;
      write('record', [second(offset), ...positions(entry), Number.isFinite(elevation) ? (elevation+500)*5 : null,
        heartRate, cadence, scale(distance,100), scale(speed,1000), power]);
    } else {
      write('event', [second(entry.offset), 0, entry.type === 'start' ? 0 : 4, 0]);
    }
  }
  const last = workout.summarySample;
  const end = second(workout.elapsedMs);
  const common = [workout.elapsedMs,workout.timerMs,last.distance * 100,
    last.distance * 1000000 / workout.timerMs,workout.maxSpeed * 1000,last.ascent,last.descent];
  const cycling = 2, subSport = firstGps ? 58 : 6, stop = 1;
  const completed=(workout.lapEnds ?? []).filter(lap=>lap.timer>0 && lap.timer<=workout.timerMs);
  const tail={timer:workout.timerMs,offset:workout.elapsedMs,sample:last};
  const laps=completed.at(-1)?.timer===tail.timer ? completed : [...completed,tail];
  let lapStart={timer:0,offset:0,sample:{...firstGps,distance:0,ascent:0,descent:0}}, entryIndex=0;
  for(const [index,lap] of laps.entries()){
    const duration=lap.timer-lapStart.timer, distance=lap.sample.distance-lapStart.sample.distance;
    let topSpeed=0;
    while(entryIndex<workout.entries.length && workout.entries[entryIndex].offset<=lap.offset){
      topSpeed=Math.max(topSpeed,workout.entries[entryIndex++].speed ?? 0);
    }
    const fields=[lap.offset-lapStart.offset,duration,distance*100,distance*1000000/duration,topSpeed*1000,
      lap.sample.ascent-lapStart.sample.ascent,lap.sample.descent-lapStart.sample.descent];
    write('lap',[index,second(lap.offset),9,stop,second(lapStart.offset),...positions(lapStart.sample),
      ...positions(lap.sample),...fields,0,0,cycling,subSport,...fitRecordedStats(workout.entries,lapStart.offset,lap.offset,duration)]);
    lapStart=lap;
  }
  write('session', [0,end,8,stop,start,...positions(firstGps),...common,cycling,subSport,0,laps.length,1,
    ...fitRecordedStats(workout.entries,0,workout.elapsedMs,workout.timerMs)]);
  write('activity', [end,workout.timerMs,1,0,26,stop]);

  const headerLength = 14;
  const file = new Uint8Array(headerLength + bytes.length + 2);
  const view = new DataView(file.buffer);
  file.set([headerLength,0x10,0,0,0,0,0,0,0x2e,0x46,0x49,0x54]);
  view.setUint16(2, 2100, true);
  view.setUint32(4, bytes.length, true);
  view.setUint16(12, fitChecksum(file.subarray(0,12)), true);
  file.set(bytes, headerLength);
  view.setUint16(file.length - 2, fitChecksum(file.subarray(0,file.length - 2)), true);
  return file;
}

class TrainerWorkout {
  constructor(startedAt, tick) {
    this.startedAt = startedAt;
    this.startTick = tick;
    this.activeSince = null;
    this.timerMs = 0;
    this.elapsedMs = 0;
    this.maxSpeed = 0;
    this.lastSample = null;
    this.recordCount = 0;
    this.entries = [];
    this.lapEnds = [];
  }

  start(tick, sample) {
    if (this.activeSince !== null) return;
    const offset = Math.max(0,tick - this.startTick);
    this.activeSince = offset;
    this.entries.push({ type: 'start', offset });
    this.record(tick, sample);
  }

  record(tick, sample, final = false) {
    if (this.activeSince === null) return;
    const offset = Math.max(this.activeSince,tick - this.startTick);
    this.maxSpeed = Math.max(this.maxSpeed, sample.speed);
    if (this.lastSample && Math.floor(offset / 1000) <= Math.floor(this.lastSample.offset / 1000)) {
      if (final && this.entries.at(-1) === this.lastSample) {
        this.lastSample.distance = sample.distance;
        this.lastSample.speed = sample.speed;
        this.lastSample.elevation = sample.elevation;
        this.lastSample.latitude = sample.latitude;
        this.lastSample.longitude = sample.longitude;
      }
      return;
    }
    this.lastSample = { type: 'record', offset, ...sample };
    this.entries.push(this.lastSample);
    this.recordCount++;
  }

  pause(tick, sample) {
    if (this.activeSince === null) return false;
    this.record(tick, sample, true);
    this.summarySample = sample;
    this.elapsedMs = Math.max(this.activeSince, tick - this.startTick);
    this.timerMs += this.elapsedMs - this.activeSince;
    this.activeSince = null;
    this.entries.push({type:'stop',offset:this.elapsedMs});
    return true;
  }

  markLap(tick,sample){
    if(this.activeSince===null)return;
    const offset=Math.max(this.activeSince,tick-this.startTick);
    const timer=this.timerMs+offset-this.activeSince;
    if(timer>(this.lapEnds.at(-1)?.timer ?? 0))this.lapEnds.push({timer,offset,sample:{...sample}});
  }

  snapshot(tick, sample) {
    const copy = Object.assign(new TrainerWorkout(this.startedAt,this.startTick),this,{entries:this.entries.slice()});
    if (this.lastSample && this.entries.at(-1) === this.lastSample) {
      copy.lastSample = {...this.lastSample};
      copy.entries[copy.entries.length-1] = copy.lastSample;
    }
    copy.pause(tick,sample);
    return copy;
  }

  get exportable() {
    return this.recordCount >= 2 && this.timerMs >= 1000;
  }
}

function saveFitDownload(filename, data) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


