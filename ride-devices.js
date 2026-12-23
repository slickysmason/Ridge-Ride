'use strict';

class RideDeviceRegistry {
  constructor() {
    this.key='ridge-ride-ble-devices-v1';
    try {
      const saved=JSON.parse(localStorage.getItem(this.key));
      this.entries=Array.isArray(saved) ? saved.filter(item=>typeof item?.id==='string').slice(0,12) : [];
    } catch { this.entries=[]; }
    this.cache=new Map();
  }
  persist() {
    try { localStorage.setItem(this.key,JSON.stringify(this.entries)); } catch {}
  }
  remember(role,device) {
    if (!device?.id) return;
    this.cache.set(device.id,device);
    this.entries=this.entries.filter(item=>item.id!==device.id && (role==='controller' || item.role!==role));
    this.entries.unshift({id:device.id,role,name:device.name || role,auto:true});
    this.entries.length=Math.min(this.entries.length,12);
    this.persist();
  }
  disable(role,id) {
    const entry=this.entries.find(item=>item.role===role && (!id || item.id===id));
    if (entry) { entry.auto=false; this.persist(); }
  }
  names(role) {
    return this.entries.filter(item=>item.role===role).map(item=>item.name);
  }
  forRole(role,automatic=false) {
    return this.entries.filter(item=>item.role===role && (!automatic || item.auto)).map(item=>this.cache.get(item.id)).filter(Boolean);
  }
  async retrieve() {
    const devices=await navigator.bluetooth?.getDevices?.() ?? [];
    for (const device of devices) this.cache.set(device.id,device);
    return [...this.cache.values()];
  }
}

const rideDevices=new RideDeviceRegistry();

function decodeHeartRate(data) {
  if (data.byteLength<2) return null;
  if (!(data.getUint8(0)&1)) return data.getUint8(1);
  return data.byteLength>=3 ? data.getUint16(1,true) : null;
}

function decodeCrank(data) {
  if (!data.byteLength) return null;
  const flags=data.getUint8(0), offset=flags&1 ? 7 : 1;
  if (!(flags&2) || data.byteLength<offset+4) return null;
  return {rev:data.getUint16(offset,true),tick:data.getUint16(offset+2,true)};
}

class RideSensor {
  constructor(role,onData,onStatus) {
    this.role=role;
    this.onData=onData;
    this.onStatus=onStatus;
    [this.service,this.characteristic]=role==='heart' ? [0x180d,0x2a37] : [0x1816,0x2a5b];
    this.previous=null;
    this.retries=0;
    this.device=null;
    this.link=null;
    this.timer=null;
    this.busy=false;
  }
  async connect(device) {
    if (this.busy || this.device?.gatt.connected) return false;
    this.busy=true;
    clearTimeout(this.timer);
    this.timer=null;
    try {
      device??=await navigator.bluetooth.requestDevice({filters:[{services:[this.service]}]});
      if (rideDevices.entries.some(item=>item.id===device.id && item.role!==this.role)) {
        this.onStatus('Device already assigned to another role.');
        return false;
      }
      this.clearLink();
      this.device=device;
      const link=this.link=new AbortController();
      device.addEventListener('gattserverdisconnected',()=>this.dropped(),{signal:link.signal});
      this.onStatus('Connecting '+(device.name || 'sensor')+'…');
      const server=await device.gatt.connect();
      const service=await server.getPrimaryService(this.service);
      const characteristic=await service.getCharacteristic(this.characteristic);
      characteristic.addEventListener('characteristicvaluechanged',event=>this.read(event.target.value),{signal:link.signal});
      await characteristic.startNotifications();
      if (!device.gatt.connected) throw new Error('Sensor disconnected during setup.');
      this.retries=0;
      rideDevices.remember(this.role,device);
      this.onStatus((device.name || 'Sensor')+' connected');
      return true;
    } catch (error) {
      this.clearLink();
      if (device?.gatt.connected) device.gatt.disconnect();
      this.onStatus(error.name==='NotFoundError' ? 'No sensor selected' : error.message);
      return false;
    } finally { this.busy=false; }
  }
  disconnect() {
    clearTimeout(this.timer);
    this.timer=null;
    const device=this.device;
    this.clearLink();
    this.device=null;
    if (device?.gatt.connected) device.gatt.disconnect();
    rideDevices.disable(this.role,device?.id);
    this.onStatus('Disconnected');
    this.onData(null);
  }
  clearLink() {
    this.link?.abort();
    this.link=null;
    this.previous=null;
  }
  dropped() {
    this.clearLink();
    this.onData(null);
    const device=this.device;
    if (!this.busy && device) this.retry(device);
  }
  retry(device) {
    const delay=[1500,4000,9000][this.retries++];
    if (!delay) { this.onStatus('Disconnected · use Connect All'); return; }
    this.onStatus('Reconnecting…');
    this.timer=setTimeout(async()=>{
      if (this.device===device && !await this.connect(device)) this.retry(device);
    },delay);
  }
  read(data) {
    if (this.role==='heart') {
      const value=decodeHeartRate(data);
      if (value!==null) this.onData(value);
      return;
    }
    const crank=decodeCrank(data);
    if (!crank) return;
    const prior=this.previous;
    const now=performance.now();
    this.previous={...crank,changed:now};
    if (!prior) return;
    const count=(crank.rev-prior.rev)&65535, interval=(crank.tick-prior.tick)&65535;
    if (!count) {
      this.previous.changed=prior.changed;
      if (now-prior.changed>=2600) this.onData(0);
      return;
    }
    const cadence=count*61440/interval;
    if (interval && cadence<=250) this.onData(cadence);
  }
}
