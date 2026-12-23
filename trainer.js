'use strict';

const virtualGearCount = 24;
const middleVirtualGear = 12;

function limitTrainerGrade(grade) {
  return Math.max(-.08,Math.min(.12,grade));
}

const virtualGearStep = 1.075; // each gear is a ~7.5% ratio change, like a road cassette

function virtualGearGrade(roadGrade, gear, speed=9, mass=85) {
  // Turn the gear ratio into the slope that gives the same pedal load at the same cadence.
  // A bigger gear moves you faster per pedal stroke, so you feel the road (rolling + air) at that faster speed.
  const ratio=Math.pow(virtualGearStep,gear-middleVirtualGear);
  const v=Math.max(3,Math.min(18,Number.isFinite(speed) ? speed : 9)), weight=Math.max(40,mass)*9.81;
  const force=(s)=>weight*(roadGrade+.004)+.5*1.2*.32*s*s;
  return limitTrainerGrade(roadGrade+(force(v*ratio)*ratio-force(v))/weight);
}

class TrainerGradeFilter {
  reset(){this.value=null;this.at=0;}
  update(target,now){
    if(!Number.isFinite(target))target=0;
    if(this.value==null){this.value=target;this.at=now;return target;}
    const dt=Math.max(0,Math.min(.25,(now-this.at)/1000));
    this.at=now;
    const change=(target-this.value)*(1-Math.exp(-dt/.65));
    this.value+=Math.max(-.022*dt,Math.min(.022*dt,change));
    return this.value;
  }
}

class TrainerPedaling {
  reset(){this.idle=null;this.moving=null;}
  update(power,cadence,now,delay){
    // Positive power can still be valid during a brief cadence dropout. Silence is not a zero sample.
    const pedaling=power!=null && (power>=18 || cadence!=null && cadence>=12 && power>=5);
    const stopped=power!=null && power<=5 && (cadence==null || cadence<8);
    this.idle=stopped ? this.idle ?? now : null;
    this.moving=pedaling ? this.moving ?? now : null;
    return {stop:this.idle!=null && now-this.idle>=delay, resume:this.moving!=null && now-this.moving>=350};
  }
}

function trainerCrankReading(data,cps){
  if(data.byteLength<(cps ? 4 : 1))return {};
  const flags=cps ? data.getUint16(0,true) : data.getUint8(0);
  const power=cps ? Math.max(0,data.getInt16(2,true)) : undefined;
  const crank=cps ? 1<<5 : 2;
  const offset=cps ? 4+(flags&1 ? 1 : 0)+(flags&4 ? 2 : 0)+(flags&16 ? 6 : 0) : 1+(flags&1 ? 6 : 0);
  if(!(flags&crank) || offset+4>data.byteLength)return {power};
  return {power,revolutions:data.getUint16(offset,true),time:data.getUint16(offset+2,true)};
}

class TrainerCrankCadence {
  update(reading,now){
    if(reading.revolutions===undefined)return undefined;
    const prior=this.last;
    if(!prior || reading.revolutions!==prior.revolutions || reading.time!==prior.time){
      this.last={...reading,at:now};
      if(!prior || now-prior.at>5500){this.rpm=undefined;return undefined;}
      const revolutions=(reading.revolutions-prior.revolutions)&65535,time=(reading.time-prior.time)&65535;
      const rpm=time ? revolutions*61440/time : 0;
      if(rpm>0 && rpm<=240)return this.rpm=rpm;
      this.rpm=undefined;
    }
    return now-this.last.at>=2400 ? 0 : this.rpm;
  }
}

class SmartTrainer {
  constructor(onData, onDisconnect, onDiagnostic=()=>{}) {
    this.onData = onData;
    this.onDisconnect = onDisconnect;
    this.onDiagnostic=onDiagnostic;
    this.pending = null;
    this.device = null;
    this.control = null;
    this.owned=false;
    this.link=null;
  }

  async connect(savedDevice) {
    if (!navigator.bluetooth) throw new Error('Open Ridge Ride over HTTPS in Chrome to connect Bluetooth hardware.');
    const device = savedDevice ?? await navigator.bluetooth.requestDevice({filters:[{services:[0x1826]}],optionalServices:[0x1818,0x1816]});
    this.device = device;
    this.link=new AbortController();
    const options={signal:this.link.signal};
    device.addEventListener('gattserverdisconnected', () => {
      if (this.device !== device) return;
      this.clear();
      this.onDisconnect(device);
    },options);
    try {
      const server = await device.gatt.connect();
      let service;
      try {
        service = await server.getPrimaryService(0x1826);
      } catch (error) {
        if (error.name === 'NotFoundError') throw new Error('This device does not provide Bluetooth FTMS. Select your smart trainer in the Bluetooth list.');
        throw error;
      }
      const data = await service.getCharacteristic(0x2ad2);
      let ftmsPower=-Infinity,ftmsCadence=-Infinity,ftmsRpm=null,power=null,alternative=null;
      data.addEventListener('characteristicvaluechanged', (event) => {
        if (this.device !== device) return;
        const sample=parseIndoorBikeData(event.target.value), now=performance.now();
        if(sample.power!==undefined){ftmsPower=now;power=sample.power;}
        if(sample.cadence!==undefined){
          ftmsCadence=now;ftmsRpm=sample.cadence;sample.cadenceSource='FTMS';
          if(!ftmsRpm && power>15 && alternative?.rpm>0 && now-alternative.at<2200){
            sample.cadence=alternative.rpm;sample.cadenceSource=alternative.source;
          }
        }
        this.onData(sample);
      },options);
      await data.startNotifications();
      let simulation=false, targetPower=null, targets=0;
      try {
        const features = await service.getCharacteristic(0x2acc);
        const bits = await features.readValue();
        targets = bits.byteLength >= 8 ? bits.getUint32(4, true) : 0;
      } catch (error) { this.onDiagnostic('features',error.message); }
      try {
          const control = await service.getCharacteristic(0x2ad9);
          control.addEventListener('characteristicvaluechanged', (event) => this.response(event.target.value),options);
          await control.startNotifications();
          this.control = control;
          simulation=Boolean(targets & (1 << 13));
          if (targets & (1 << 3)) {
            const characteristic = await service.getCharacteristic(0x2ad8);
            const limits = await characteristic.readValue();
            const min = limits.getInt16(0,true), max = limits.getInt16(2,true), step = limits.getUint16(4,true);
            if (max>=min && step>0 && min+Math.floor((max-min)/step)*step>=50) targetPower={min,max,step};
          }
      } catch (error) { this.onDiagnostic('discovery',error.message); }
      try {
        const status=await service.getCharacteristic(0x2ada);
        status.addEventListener('characteristicvaluechanged',event=>{
          const data=event.target.value;
          if (!data.byteLength) return;
          const opcode=data.getUint8(0);
          if (opcode===0xff) this.owned=false;
          this.onDiagnostic('status','0x'+opcode.toString(16).padStart(2,'0'));
        },options);
        await status.startNotifications();
      } catch { /* Machine status is optional. */ }
      if (!device.gatt.connected) throw new Error('Trainer disconnected during setup.');
      const subscribeCrank=async (sid,cid,cps)=>{
        try{
          const source=await server.getPrimaryService(sid);
          const characteristic=await source.getCharacteristic(cid),cadence=new TrainerCrankCadence();
          characteristic.addEventListener('characteristicvaluechanged',event=>{
            if(this.device!==device)return;
            const reading=trainerCrankReading(event.target.value,cps),now=performance.now(),rpm=cadence.update(reading,now);
            const sample={};
            if(now-ftmsPower>2800 && reading.power!==undefined)sample.power=power=reading.power;
            if(rpm!==undefined){
              const source=cps ? 'Cycling Power' : 'Speed and Cadence';
              if(rpm>0)alternative={rpm,at:now,source};
              if(now-ftmsCadence>2200 || !ftmsRpm && power>15 && rpm>0){sample.cadence=rpm;sample.cadenceSource=source;}
            }
            if(Object.keys(sample).length)this.onData(sample);
          },options);
          await characteristic.startNotifications();
        }catch{ /* Some trainers or previous Bluetooth grants only expose FTMS. */ }
      };
      await subscribeCrank(0x1818,0x2a63,true);
      if(this.device===device)await subscribeCrank(0x1816,0x2a5b,false);
      if(!device.gatt.connected || this.device!==device)throw new Error('Trainer disconnected during setup.');
      return { name: device.name || 'FTMS trainer', simulation, controlPoint:Boolean(this.control), targetPower, targets };
    } catch (error) {
      this.disconnect();
      throw error;
    }
  }

  clear() {
    this.link?.abort();
    this.link=null;
    this.device = null;
    this.control = null;
    this.owned=false;
    this.pending?.reject(new Error('Trainer disconnected.'));
  }

  disconnect() {
    const device = this.device;
    this.clear();
    if (device?.gatt.connected) device.gatt.disconnect();
  }

  response(data) {
    if (data.byteLength < 3 || data.getUint8(0) !== 0x80) return;
    const request = this.pending;
    if (!request || data.getUint8(1) !== request.opcode) return;
    const result=data.getUint8(2);
    const detail={1:'Success',2:'Opcode not supported',3:'Invalid parameter',4:'Operation failed',5:'Control not permitted'}[result] ?? 'Unknown result';
    if (result===5) this.owned=false;
    this.onDiagnostic('ack',detail+' (0x'+result.toString(16).padStart(2,'0')+')',request.opcode);
    if (result===1) request.resolve();
    else request.reject(Object.assign(new Error(detail+' for FTMS command 0x'+request.opcode.toString(16).padStart(2,'0')),{ftmsResult:result}));
  }

  async command(bytes) {
    const control = this.control;
    if (!control || this.pending) throw new Error('Trainer control is unavailable.');
    let timeout,request;
    const response = new Promise((resolve, reject) => {
      request=this.pending = { opcode: bytes[0], resolve, reject };
      timeout = setTimeout(() => reject(new Error('Trainer control response timed out.')), 2600);
    });
    try {
      this.onDiagnostic('command',Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join(' '),bytes[0]);
      await Promise.all([response, control.writeValueWithResponse(bytes)]);
    } catch (error) {
      this.onDiagnostic('error',error.message,bytes[0]);
      throw error;
    } finally {
      clearTimeout(timeout);
      if (this.pending===request) this.pending = null;
    }
  }

  async requestControl() {
    await this.command(Uint8Array.of(0));
    this.owned=true;
  }

  async startOrResume() {
    try { await this.command(Uint8Array.of(0x07)); }
    catch (error) {
      if (![2,4].includes(error.ftmsResult)) throw error;
      this.onDiagnostic('start','Trainer may already be running. The load command still requires its own acknowledgement.');
    }
  }

  setTargetPower(watts) {
    const packet = new Uint8Array([0x05, 0, 0]);
    new DataView(packet.buffer).setInt16(1, watts, true);
    return this.command(packet);
  }

  setGrade(grade) {
    const packet = new Uint8Array([0x11, 0, 0, 0, 0, 45, 33]);
    new DataView(packet.buffer).setInt16(3, Math.round(limitTrainerGrade(grade) * 10000), true);
    return this.command(packet);
  }
}


