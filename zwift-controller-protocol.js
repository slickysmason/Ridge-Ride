'use strict';

// Packet layouts are cross-checked against QZ's recorded Ride frames and BikeControl's Zwift protocol definitions.
const zwiftControllers = (() => {
  const uuid = number => '0000000' + number + '-19ca-4651-86e5-fa29dcdd09d1';
  const services = ['0000fc82-0000-1000-8000-00805f9b34fb', uuid(1)];
  const receive = uuid(2), write = uuid(3), indicate = uuid(4);
  const handshake = Uint8Array.of(0x52,0x69,0x64,0x65,0x4f,0x6e);
  const vibration = Uint8Array.of(0x12,0x12,0x08,0x0a,0x06,0x08,0x02,0x10,0x00,0x18,0x20);
  const rideButtons = [
    'L · Left', 'L · Up', 'L · Right', 'L · Down', 'R · A', 'R · B', 'R · Y', 'R · Z',
    'L · LS1', 'L · LS2', 'L · LB', 'L · Power', 'R · RS1', 'R · RS2', 'R · RB', 'R · Power'
  ];
  const playButtons = {
    L:['L · Up', 'L · Left', 'L · Right', 'L · Down', 'L · Shift', 'L · Power'],
    R:['R · Y', 'R · Z', 'R · A', 'R · B', 'R · Shift', 'R · Power']
  };
  const buttons=[...new Set([...rideButtons,...playButtons.L,...playButtons.R,'R · Aux (bit 17)','L · Paddle','R · Paddle'])];
  const byteView = view => new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const signed = value => (value >>> 1) ^ -(value & 1);

  function protobuf(bytes, each) {
    let offset = 0;
    function integer() {
      let value = 0;
      for (let shift=0; shift<=28 && offset<bytes.length; shift+=7) {
        const byte = bytes[offset++];
        if (shift===28 && byte>15) break;
        value += (byte & 127) * 2 ** shift;
        if (byte<128) return value;
      }
      throw new Error('Incomplete or invalid 32-bit field');
    }
    while (offset<bytes.length) {
      const tag=integer(), wire=tag & 7;
      const field=tag >>> 3;
      if (!field) throw new Error('Invalid field number');
      if (wire===0) { each(field,integer()); continue; }
      const size=wire===2 ? integer() : wire===5 ? 4 : wire===1 ? 8 : -1;
      if (size<0 || size>bytes.length-offset) throw new Error('Invalid field length');
      if (wire===2) each(field,bytes.subarray(offset,offset+size));
      offset+=size;
    }
  }

  function fields(bytes) {
    const values=new Map();
    protobuf(bytes,(field,value)=>{ if (typeof value==='number') values.set(field,value); });
    return values;
  }

  function decode(view) {
    const bytes=byteView(view), opcode=bytes[0], payload=bytes.subarray(1);
    if (opcode===0x23) {
      let mask=null;
      const paddles={};
      protobuf(payload,(field,value)=>{
        if (field===1 && typeof value==='number') mask=value;
        if (![2,3].includes(field) || typeof value==='number') return;
        const values=fields(value), side=['L','R'][values.get(1) ?? 0];
        if (side) paddles[side]=signed(values.get(2) ?? 0);
      });
      if (mask===null) throw new Error('Ride button mask missing');
      const pressed=rideButtons.filter((button,bit)=>(mask & (1<<bit))===0);
      if ((mask & 0x20000)===0) pressed.push('R · Aux (bit 17)');
      return {model:'Zwift Ride',pressed,paddles,mask:mask.toString(16).padStart(8,'0')};
    }
    if (opcode===0x07) {
      const values=fields(payload);
      if (values.size<3 || values.get(1)>1 || [...values].some(([field,value])=>field<=7 && value>1)) {
        throw new Error('Unrecognized Play button frame');
      }
      const side=values.get(1)===1 ? 'L' : 'R';
      const pressed=playButtons[side].filter((button,index)=>values.get(index+2)===0);
      return {model:'Zwift Play', side, pressed, paddles:{[side]:signed(values.get(8) ?? 0)}};
    }
    if (opcode===0x19) {
      const value=fields(payload).get(1);
      if (value>=0 && value<=100) return {battery:value};
    }
    if (opcode===0x15 || opcode===undefined) return {idle:true};
    if (bytes.length>=handshake.length && handshake.every((byte,index)=>bytes[index]===byte)) return {handshake:true};
    return {opcode};
  }

  // Optional services allow metadata reads even when firmware hides the controller service.
  const chooser = {
    filters:[
      {namePrefix:'Zwift Ride'},
      {namePrefix:'Zwift Play'},
      {namePrefix:'Zwift RC1'},
      ...services.map(service=>({services:[service]})),
      ...[2,3,7,8,14].map(type=>({manufacturerData:[{companyIdentifier:0x094a,dataPrefix:Uint8Array.of(type)}]}))
    ],
    optionalServices:[...services,'battery_service','device_information']
  };
  return {services,receive,write,indicate,handshake,vibration,decode,chooser,buttons};
})();

