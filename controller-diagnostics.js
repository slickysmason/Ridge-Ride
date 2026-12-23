'use strict';

window.controllerDiagnostics = (() => {
  const el = id => document.getElementById(id);
  const dialog = el('controller-dialog');
  const connectButton = el('controller-connect');
  const retryButton = el('controller-reconnect');
  const status = el('controller-status');
  const list = el('controller-devices');
  const activity = el('controller-events');
  const rawOutput=el('controller-raw'), raw=[];
  const devices = new Map();
  const events = [];
  const retryDelays = [1500, 4000, 10000];
  let queue = Promise.resolve(), choosing = false, redraw = null;
  let nextLabel = 1;
  let handleInput=()=>false, handleDirection=()=>false;
  const physicalDirections={'L · Left':'left','L · Right':'right','L · Up':'up','L · Down':'down'};
  const defaults={
    'L · LS1':'shiftDown','L · LS2':'shiftDown','L · Shift':'shiftDown',
    'R · RS1':'shiftUp','R · RS2':'shiftUp','R · Shift':'shiftUp',
    'L · Left':'left','L · Right':'right','L · Up':'up','L · Down':'down',
    'R · A':'confirm','R · B':'pause','R · Y':'powerUp','R · Z':'rear'
  };
  const actionLabels={
    '':'Unassigned',shiftDown:'Shift down',shiftUp:'Shift up',left:'Choose left / navigate',right:'Choose right / navigate',
    up:'Menu up',down:'Menu down',confirm:'Confirm',pause:'Pause / resume',powerUp:'Use power-up',rear:'Look behind',
    camera:'Change camera',watt:'Toggle Watt Lock',rotate:'End my paceline pull',accept:'Accept',decline:'Decline'
  };
  const settingsKey='ridge-ride-controller-actions-v1';
  let assignments={...defaults}, actionsEnabled=false;
  try {
    const saved=JSON.parse(localStorage.getItem(settingsKey));
    actionsEnabled=saved?.enabled===true;
    for (const [button,action] of Object.entries(saved?.assignments ?? {})) {
      if (zwiftControllers.buttons.includes(button) && Object.hasOwn(actionLabels,action)) assignments[button]=action;
    }
  } catch {}
  const actionSwitch=el('controller-enable-actions');
  function saveAssignments() {
    try { localStorage.setItem(settingsKey,JSON.stringify({enabled:actionsEnabled,assignments})); } catch {}
  }
  function renderAssignments() {
    const controls=zwiftControllers.buttons.map(button=>{
      const row=document.createElement('label'), select=document.createElement('select');
      row.textContent=button;
      const shifter=/ · (?:[LR]S[12]|Shift)$/.test(button);
      for (const [id,label] of Object.entries(actionLabels)) {
        if (shifter && id && !['shiftUp','shiftDown'].includes(id)) continue;
        select.add(new Option(label,id));
      }
      select.value=assignments[button] ?? '';
      select.addEventListener('change',()=>{assignments[button]=select.value;saveAssignments();});
      row.append(select);
      return row;
    });
    el('controller-mapping-list').replaceChildren(...controls);
    renderPlayActions();
  }
  actionSwitch.checked=actionsEnabled;
  actionSwitch.addEventListener('change',()=>{actionsEnabled=actionSwitch.checked;saveAssignments();});
  el('controller-mapping-defaults').addEventListener('click',()=>{assignments={...defaults};saveAssignments();renderAssignments();});
  el('controller-mapping').addEventListener('toggle',()=>{
    if (el('controller-mapping').open && !el('controller-mapping-list').childElementCount) renderAssignments();
  });
  function actionFor(button) { return assignments[button] || ''; }
  const recentShifts=new Map();
  function publishButton(session,button,now) {
    if(document.hidden)return;
    const direction=physicalDirections[button];
    if(direction && !dialog.open && handleDirection(direction))return;
    const action=actionFor(button);
    if (!action) return;
    if (action==='shiftUp' || action==='shiftDown') {
      const previous=recentShifts.get(button);
      if (previous && previous.label!==session.label && now-previous.at<85) return;
      recentShifts.set(button,{label:session.label,at:now});
      const result=dialog.open ? 'Diagnostic test · close this screen to shift' : handleInput(action);
      if (result) logs('Shift result',session,{message:button+' → '+result,button,action,outcome:result});
    } else if (actionsEnabled && !dialog.open) handleInput(action);
  }
  const telemetry = {packets:0,powerPackets:0,cadencePackets:0,lastPowerAt:null,longestPowerGapMs:0};
  const browserReady = () => window.isSecureContext && Boolean(navigator.bluetooth?.requestDevice);
  const trainerStatus = () => el('source').textContent + ' · ' + el('trainer-status').textContent;
  const displaySide = side => ({L:'Left',R:'Right'})[side];
  const logs = (event, session, detail={}) => {
    events.push({at:new Date().toISOString(),event,controller:session?.label ?? null,...detail});
    if (events.length>320) events.shift();
    scheduleRender();
  };

  function scheduleRender() {
    if (!dialog.open || redraw!==null) return;
    redraw=setTimeout(()=>{redraw=null;render();},85);
  }

  function render() {
    connectButton.disabled=!browserReady() || choosing || devices.size>=2;
    retryButton.disabled=choosing;
    retryButton.hidden=!navigator.bluetooth?.getDevices || devices.size>=2;
    el('controller-trainer').textContent=trainerStatus() + (telemetry.powerPackets ? ' · '+telemetry.powerPackets+' power samples' : '');
    if (!browserReady()) status.textContent='Open the HTTPS Spacefast site directly in Android Chrome to pair controllers.';
    for (const session of devices.values()) {
      const {card, heading, info, active, hardware, haptic, remove, retryInput}=session.ui;
      if (!card.isConnected) list.append(card);
      const sides = session.side ? displaySide(session.side)
        : [...session.observedSides].map(displaySide).join(' / ');
      heading.textContent=[session.name, sides && sides+' inputs'].filter(Boolean).join(' · ');
      info.textContent=[session.status, session.firmware && 'Firmware '+session.firmware,
        session.battery!==null && 'Battery '+session.battery+'%'].filter(Boolean).join(' · ');
      const paddleText=Object.entries(session.paddles).map(([side,value])=>side+' paddle '+value).join(' · ');
      active.textContent=[session.pressed.size ? [...session.pressed.keys()].join(', ') : 'No buttons held',paddleText].filter(Boolean).join(' · ');
      hardware.textContent=session.services.map(service=>service.uuid+'\n  '+service.characteristics.join('\n  ')).join('\n') || 'No services discovered yet.';
      haptic.disabled=!session.writer || !session.streaming || session.hapticBusy;
      retryInput.hidden=!session.writer || session.verified;
      retryInput.disabled=session.connecting || session.retryInputBusy;
      remove.disabled=session.connecting;
    }
    renderPlay();
    const recent=events.slice(-28).reverse().map(entry=>{
      const prefix=entry.at.slice(11,23)+'  '+(entry.controller ?? 'Browser');
      const detail=entry.message ?? (entry.button ? entry.button+(entry.action ? ' → '+actionLabels[entry.action] : '')+
        (entry.durationMs!==undefined ? ' ('+entry.durationMs+' ms)' : '')
        : (entry.paddles ? JSON.stringify(entry.paddles) : ''));
      return prefix+'  '+entry.event+(detail ? '  '+detail : '');
    });
    activity.textContent=recent.join('\n') || 'Button events will appear here.';
    rawOutput.textContent=raw.slice(-28).reverse().map(event=>
      event.at.slice(11,23)+'  '+event.controller+'  '+event.channel+'  '+event.hex).join('\n') || 'Raw packets will appear here.';
  }

  function cardFor(session) {
    const make = (tag,text,parent) => {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      parent?.append(node);
      return node;
    };
    const card=make('article'), heading=make('h3','',card), info=make('p','',card), active=make('p','',card);
    const controls=make('div','',card), haptic=make('button','Test vibration',controls), remove=make('button','Disconnect',controls);
    const retryInput=make('button','Retry button stream',controls);
    haptic.type=remove.type=retryInput.type='button';
    const details=make('details','',card);
    make('summary','Bluetooth services and characteristics',details);
    const hardware=make('pre','',details);
    haptic.addEventListener('click',async()=>{
      if (!session.writer || !session.streaming || session.hapticBusy) return;
      session.hapticBusy=true;
      scheduleRender();
      try {
        await send(session.writer,zwiftControllers.vibration);
        logs('Haptic command sent',session);
      } catch (error) { logs('Haptic error',session,{message:error.message}); }
      finally { session.hapticBusy=false; scheduleRender(); }
    });
    remove.addEventListener('click',()=>{ if (!session.connecting) forget(session); });
    retryInput.addEventListener('click',async()=>{
      if (!session.writer || session.retryInputBusy) return;
      session.retryInputBusy=true;
      scheduleRender();
      try { await startInput(session); }
      catch (error) { logs('Handshake error',session,{message:error.message}); }
      finally { session.retryInputBusy=false; scheduleRender(); }
    });
    return {card,heading,info,active,hardware,haptic,remove,retryInput};
  }

  function addDevice(device) {
    if (devices.has(device.id) || devices.size>=2) return false;
    const session={
      device, label:'Controller '+nextLabel++, name:device.name || 'Zwift controller',
      status:'Waiting to connect', firmware:null, side:null, observedSides:new Set(), battery:null,
      pressed:new Map(), paddles:{}, listeners:[], services:[], unknown:new Set(), lastRaw:new Map(), verified:false,
      writer:null, connecting:false, streaming:false, acknowledged:false, hapticBusy:false, retries:0, retryTimer:null, probeTimer:null
    };
    session.ui=cardFor(session);
    session.disconnect=()=>{
      cleanup(session);
      session.status='Disconnected';
      logs('Disconnected',session);
      if (!session.connecting) retry(session);
    };
    device.addEventListener('gattserverdisconnected',session.disconnect);
    devices.set(device.id,session);
    logs('Selected',session);
    enqueue(session);
    return true;
  }

  function forget(session) {
    devices.delete(session.device.id);
    rideDevices.disable('controller',session.device.id);
    session.device.removeEventListener('gattserverdisconnected',session.disconnect);
    clearTimeout(session.retryTimer);
    cleanup(session);
    if (session.device.gatt?.connected) session.device.gatt.disconnect();
    session.ui.card.remove();
    logs('Disconnected manually',session);
    render();
  }

  function cleanup(session) {
    clearTimeout(session.probeTimer);
    session.writer=null;
    session.streaming=false;
    session.verified=false;
    session.acknowledged=false;
    for (const [characteristic,listener] of session.listeners) characteristic.removeEventListener('characteristicvaluechanged',listener);
    session.listeners=[];
    for (const [button, data] of session.pressed) {
      clearTimeout(data.timer);
      logs('Released on disconnect',session,{button,durationMs:Math.round(performance.now()-data.at)});
    }
    session.pressed.clear();
    session.paddles={};
  }

  function retry(session) {
    if (session.retryTimer!==null || !devices.has(session.device.id)) return;
    if (session.retries>=retryDelays.length) {
      session.status='Disconnected · choose Disconnect, then connect again';
      logs('Reconnect attempts exhausted',session);
      return;
    }
    const delay=retryDelays[session.retries++];
    session.status='Reconnecting in '+(delay/1000)+' s';
    logs('Reconnect scheduled',session,{message:session.status,attempt:session.retries});
    session.retryTimer=setTimeout(()=>{
      session.retryTimer=null;
      logs('Reconnect attempt',session,{attempt:session.retries});
      enqueue(session,true);
    },delay);
  }

  function enqueue(session,reconnecting=false) {
    queue=queue.then(()=>devices.has(session.device.id) && open(session,reconnecting))
      .catch(error=>logs('Controller setup error',session,{message:error.message}));
  }

  const send = (characteristic, value) => characteristic.properties.writeWithoutResponse
    ? characteristic.writeValueWithoutResponse(value)
    : characteristic.writeValueWithResponse(value);

  async function startInput(session) {
    await send(session.writer,zwiftControllers.handshake);
    logs('Handshake sent',session);
    clearTimeout(session.probeTimer);
    if (!session.verified) session.probeTimer=setTimeout(()=>{
      if (session.verified || !session.device.gatt?.connected) return;
      session.status=session.streaming ? 'Receiving packets · no button press decoded' : 'Bluetooth connected · no supported input received';
      logs('No button input yet',session,{message:'Press a shifter. If it stays silent, export the log.'});
    },8000);
  }

  async function subscribe(session,characteristic,handler) {
    const listener=event=>handler(event.target.value);
    characteristic.addEventListener('characteristicvaluechanged',listener);
    session.listeners.push([characteristic,listener]);
    await characteristic.startNotifications();
  }

  async function open(session, reconnecting) {
    session.connecting=true;
    session.status='Connecting…';
    session.services=[];
    session.unknown.clear();
    logs('Connecting',session);
    let transient=false;
    try {
      const gatt=await session.device.gatt.connect();
      const services=await gatt.getPrimaryServices();
      if (!services.some(service=>zwiftControllers.services.includes(service.uuid)) && gatt.getPrimaryService) {
        for (const uuid of zwiftControllers.services) {
          try { services.push(await gatt.getPrimaryService(uuid)); }
          catch (error) { logs('Service lookup',session,{service:uuid,message:error.name}); }
        }
      }
      const inventory=new Map();
      for (const service of services) {
        let characteristics=[];
        try { characteristics=await service.getCharacteristics(); }
        catch (error) { logs('Characteristic discovery error',session,{message:error.message,service:service.uuid}); }
        inventory.set(service.uuid,characteristics);
        session.services.push({uuid:service.uuid,characteristics:characteristics.map(item=>item.uuid)});
      }
      logs('Services discovered',session,{count:services.length});
      const optional=async(service,characteristic)=>{
        const item=inventory.get(service)?.find(item=>item.uuid===characteristic);
        if (!item) return null;
        try { return await item.readValue(); }
        catch (error) { logs('Metadata read error',session,{message:error.message,characteristic}); return null; }
      };
      const batteryService=BluetoothUUID.getService('battery_service');
      const batteryUUID=BluetoothUUID.getCharacteristic('battery_level');
      const firmware=await optional(BluetoothUUID.getService('device_information'),BluetoothUUID.getCharacteristic('firmware_revision_string'));
      if (firmware) session.firmware=new TextDecoder().decode(firmware).replace(/\0/g,'').trim().slice(0,60);
      const battery=await optional(batteryService,batteryUUID);
      const readBattery=value=>{
        if (value?.byteLength && value.getUint8(0)<=100 && session.battery!==value.getUint8(0)) {
          session.battery=value.getUint8(0);
          logs('Battery',session,{message:session.battery+'%'});
        }
      };
      readBattery(battery);
      const batteryCharacteristic=inventory.get(batteryService)?.find(item=>item.uuid===batteryUUID);
      if (batteryCharacteristic?.properties.notify) {
        try { await subscribe(session,batteryCharacteristic,readBattery); }
        catch (error) { logs('Battery notification error',session,{message:error.message}); }
      }
      const vendor=zwiftControllers.services.flatMap(uuid=>inventory.get(uuid) ?? []);
      const characteristic=uuid=>vendor.find(item=>item.uuid===uuid);
      const rx=characteristic(zwiftControllers.receive), tx=characteristic(zwiftControllers.indicate);
      const writer=characteristic(zwiftControllers.write);
      if (!rx || !writer) {
        session.status='Bluetooth connected · Zwift input service unavailable';
        logs('Controller service unavailable',session,{message:'Firmware may hide its input service. Check firmware and the services below.'});
        return;
      }
      session.writer=writer;
      await subscribe(session,rx,value=>receive(session,value,'notifications'));
      if (tx) {
        try { await subscribe(session,tx,value=>receive(session,value,'indications')); }
        catch (error) { logs('Indications unavailable',session,{message:error.message}); }
      }
      if (!session.streaming) session.status='Bluetooth connected · press a button';
      await startInput(session);
    } catch (error) {
      session.status='Connection error · '+error.message;
      transient=reconnecting || error.name==='NetworkError';
      logs('Connection error',session,{message:error.name+': '+error.message});
      cleanup(session);
    } finally {
      session.connecting=false;
      if (transient) {
        if (session.device.gatt?.connected) session.device.gatt.disconnect();
        retry(session);
      }
      scheduleRender();
    }
  }

  function receive(session,value,channel) {
    const started=performance.now();
    if (dialog.open && value?.byteLength) {
      const bytes=new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
      const auth=bytes[0]===0xff || bytes[0]===0x52;
      const captured=auth ? bytes.subarray(0,Math.min(2,bytes.length)) : bytes.subarray(0,64);
      const hex=Array.from(captured,byte=>byte.toString(16).padStart(2,'0')).join(' ')+(captured.length<bytes.length ? ' …' : '');
      const last=session.lastRaw.get(channel);
      if (last?.hex!==hex || started-last.at>=1000) {
        session.lastRaw.set(channel,{hex,at:started});
        raw.push({at:new Date().toISOString(),controller:session.label,channel,hex,bytes:bytes.length});
        if (raw.length>180) raw.shift();
        scheduleRender();
      }
    }
    let data;
    try { data=zwiftControllers.decode(value); }
    catch (error) {
      const opcode=value.byteLength ? value.getUint8(0) : 0;
      const key=channel+':invalid:'+opcode;
      if (!session.unknown.has(key)) {
        session.unknown.add(key);
        logs('Undecoded packet',session,{message:error.message,opcode,bytes:value.byteLength,channel});
      }
      return;
    }
    if (data.idle) return;
    if (data.handshake) {
      if (!session.acknowledged) logs('Handshake acknowledgement',session,{channel});
      session.acknowledged=true;
      return;
    }
    if (data.battery!==undefined) {
      if (data.battery!==session.battery) {
        session.battery=data.battery;
        logs('Battery',session,{message:data.battery+'%'});
      }
      return;
    }
    if (!data.pressed) {
      const key=channel+':'+data.opcode;
      if (!session.unknown.has(key)) {
        session.unknown.add(key);
        logs('Unrecognized opcode',session,{message:'0x'+data.opcode.toString(16),bytes:value.byteLength,channel});
      }
      return;
    }
    if (!session.streaming) {
      session.streaming=true;
      session.retries=0;
      session.side=data.side ?? null;
      session.status='Input channel active · press a button';
      logs('First input frame',session,{protocol:data.model,channel,mask:data.mask});
    }
    const report={channel,mask:data.mask,decodeMs:Number((performance.now()-started).toFixed(3))};
    const current=new Set(data.pressed);
    if (data.side) {
      for (const button of session.pressed.keys()) if (!button.startsWith(data.side+' · ')) current.add(button);
    }
    for (const [side,value] of Object.entries(data.paddles)) {
      const button=side+' · Paddle';
      if (Math.abs(value)>=(session.pressed.has(button) ? 45 : 70)) current.add(button);
    }
    for (const [button, previous] of session.pressed) {
      if (current.has(button)) continue;
      clearTimeout(previous.timer);
      session.pressed.delete(button);
      logs('Released',session,{button,action:actionFor(button),durationMs:Math.round(started-previous.at),...report});
    }
    for (const button of current) {
      if (session.pressed.has(button)) continue;
      session.observedSides.add(button[0]);
      session.verified=true;
      clearTimeout(session.probeTimer);
      session.status='Button input verified · '+data.model;
      const timer=setTimeout(()=>logs('Held',session,{button,durationMs:Math.round(performance.now()-started)}),600);
      session.pressed.set(button,{at:started,timer});
      const action=actionFor(button);
      logs('Pressed',session,{button,action,...report});
      publishButton(session,button,started);
    }
    // Paddles steer the rider (a Ride/Play v2 frame without a paddle means it's back at rest).
    if (window.ridgeSteering && !dialog.open) {
      if (data.model==='Zwift Ride') for (const side of ['L','R']) ridgeSteering.paddle(side,data.paddles[side] ?? 0);
      else for (const [side,value] of Object.entries(data.paddles)) ridgeSteering.paddle(side,value);
    }
    for (const [side,value] of Object.entries(data.paddles)) {
      const previous=session.paddles[side] ?? 0;
      if (value!==0) session.observedSides.add(side);
      if (value===previous) continue;
      session.paddles[side]=value;
      logs('Paddle',session,{paddles:{[side]:value},...report});
    }
  }

  async function choose(picker=zwiftControllers.chooser, hint='Choose one handlebar controller in Chrome.'){
    if (!browserReady() || choosing || devices.size>=2) return;
    choosing=true;
    status.textContent=hint;
    render();
    try {
      const device=await navigator.bluetooth.requestDevice(picker);
      const added=addDevice(device);
      if (added) remember(device);
      status.textContent=added ? 'Press and release the buttons to test them.' : 'That controller is already listed.';
    } catch (error) {
      status.textContent=error.name==='NotFoundError' ? 'No controller selected. Wake the controller and try again.' : error.message;
      logs('Chooser ended',null,{message:status.textContent});
    } finally { choosing=false; render(); }
  }
  // Zwift Play halves are named menu items of their own: each one pairs separately, so the
  // chooser is narrowed to Play and the section reports which halves are actually up.
  const playChooser={filters:[{namePrefix:'Zwift Play'}],optionalServices:zwiftControllers.chooser.optionalServices};
  const PLAY_BUTTONS=['L · Up','L · Left','L · Right','L · Down','L · Shift','L · Power',
    'R · A','R · B','R · Y','R · Z','R · Shift','R · Power'];
  function renderPlayActions(){
    const list=el('zwift-play-actions');
    if (!list) return;
    list.replaceChildren(...PLAY_BUTTONS.map(button=>{
      const row=document.createElement('li');
      row.textContent=button+' — '+(actionLabels[assignments[button]] ?? 'Unassigned');
      return row;
    }));
  }
  function renderPlay(){
    const line=el('zwift-play-status');
    if (!line) return;
    const halves={L:[...devices.values()].find(session=>session.side==='L'),R:[...devices.values()].find(session=>session.side==='R')};
    const parts=Object.entries(halves).filter(([,session])=>session).map(([side,session])=>
      (side==='L' ? 'Left' : 'Right')+' half '+(session.device.gatt?.connected ? 'connected' : 'connecting'));
    line.textContent=parts.length ? parts.join(' · ') : 'No Zwift Play half connected yet. Wake a half with a button press, then connect it.';
    for (const [id,side] of [['zwift-play-left','L'],['zwift-play-right','R']]) {
      const button=el(id);
      button.textContent=halves[side] ? `Disconnect ${{L:'left',R:'right'}[side]} half` : `Connect ${{L:'left',R:'right'}[side]} half`;
      button.disabled=!browserReady() || (!halves[side] && (choosing || devices.size>=2));
    }
    if (!el('zwift-play-actions')?.childElementCount) renderPlayActions();
  }
  connectButton.addEventListener('click',()=>choose());
  for (const [id,side] of [['zwift-play-left','L'],['zwift-play-right','R']]) {
    el(id).addEventListener('click',()=>{
      const existing=[...devices.values()].find(session=>session.side===side);
      if (existing) { forget(existing); return; }
      choose(playChooser,'Choose the '+(side==='L' ? 'left' : 'right')+' Zwift Play half in Chrome.');
    });
  }
  retryButton.addEventListener('click',async()=>{
    if (choosing || !navigator.bluetooth?.getDevices) return;
    choosing=true;
    render();
    try {
      const known=await navigator.bluetooth.getDevices();
      // getDevices includes the trainer. Match only controllers granted by this screen on this origin.
      const ids=savedControllerIds();
      const count=known.filter(device=>ids.includes(device.id)).filter(addDevice).length;
      status.textContent=count ? 'Reconnecting saved controllers…' : 'No saved controllers available. Use Connect controller.';
    } catch (error) { status.textContent=error.message; logs('Saved reconnect error',null,{message:error.message}); }
    finally { choosing=false; render(); }
  });

  function savedControllerIds() {
    try {
      const ids=JSON.parse(localStorage.getItem('ridge-ride-known-controllers-v1'));
      return Array.isArray(ids) ? ids.filter(id=>typeof id==='string') : [];
    } catch { return []; }
  }
  function remember(device) {
    rideDevices.remember('controller',device);
    try {
      const ids=savedControllerIds().filter(id=>id!==device.id);
      localStorage.setItem('ridge-ride-known-controllers-v1',JSON.stringify([device.id,...ids].slice(0,8)));
    } catch { /* Pairing works without storage. */ }
  }

  new MutationObserver(scheduleRender).observe(el('trainer-status'),{childList:true,subtree:true,characterData:true});
  el('controller-export').addEventListener('click',()=>{
    const report={
      format:'Ridge Ride controller diagnostics v1', generatedAt:new Date().toISOString(),
      browser:navigator.userAgent, trainer:trainerStatus(),
      telemetry:{...telemetry,lastPowerAt:undefined},
      devices:[...devices.values()].map(({label,status,side,firmware,battery,services,observedSides,verified})=>
        ({label,status,side,firmware,battery,services,verified,observedSides:[...observedSides]})), events,raw,
      trainerControl:window.ridgeTrainerDiagnostics?.()
    };
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='ridge-ride-controller-log.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  });

  for (const id of ['open-controllers','open-ride-controllers']) el(id).addEventListener('click',()=>{
    const placement=document.fullscreenElement || document.body;
    if (dialog.parentElement!==placement) placement.append(dialog);
    dialog.showModal();
    render();
  });
  dialog.addEventListener('close',()=>{telemetry.lastPowerAt=null;});
  return {
    setInputHandler(handler){ handleInput=handler; },
    setDirectionHandler(handler){ handleDirection=handler; },
    restore(known,automatic=false){
      const disabled=new Set(rideDevices.entries.filter(item=>item.role==='controller' && !item.auto).map(item=>item.id));
      const ids=new Set([...savedControllerIds(),...rideDevices.forRole('controller',automatic).map(device=>device.id)]);
      for (const device of known) {
        if (!ids.has(device.id) || automatic && disabled.has(device.id)) continue;
        if (addDevice(device)) remember(device);
        else {
          const session=devices.get(device.id);
          if (session && !session.device.gatt?.connected && !session.connecting && !session.retryTimer) {
            session.retries=0;
            enqueue(session,true);
          }
        }
      }
      return queue;
    },
    sampleTrainer(sample,now){
      if (!dialog.open) return;
      telemetry.packets++;
      if (sample.cadence!==undefined) telemetry.cadencePackets++;
      if (sample.power!==undefined) {
        if (telemetry.lastPowerAt!==null) telemetry.longestPowerGapMs=Math.max(telemetry.longestPowerGapMs,Math.round(now-telemetry.lastPowerAt));
        telemetry.lastPowerAt=now;
        telemetry.powerPackets++;
      }
      scheduleRender();
    }
  };
})();

