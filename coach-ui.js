'use strict';

window.ridgeCoach=(()=>{
  const el=id=>document.getElementById('coach-'+id),dialog=el('dialog'),messages=el('messages');
  const create=(tag,text)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    return node;
  };
  const action=(label,run)=>{
    const button=create('button',label);
    button.type='button';
    button.addEventListener('click',run);
    return button;
  };
  let threads=[],current=null,rideContext=null,token='',settings=null,working=false,initialized=false;
  // In the packaged Android app, /api/ calls are forwarded to the Spacefast site (app/src/native-bridge.js).
  const spacefastEndpoint=location.hostname.endsWith('.space.fast') || window.RidgeNative ? location.origin+'/api/ridge-coach' : '';
  /* Signed in, the account carries the Coach: the Gemini key is on the server and this device needs
     nothing. link: undefined = not asked yet, null = not signed in, otherwise {ready,saved,shared,model}.
     The token below is the older way, for a separate coach server. */
  const accountCoach=location.origin+'/api/ridge-coach';
  let link, asking=null, askAgain=0;
  async function account(body){
    const response=await fetch('/api/ridge-account/coachkey',{method:body ? 'POST' : 'GET',cache:'no-store',credentials:'same-origin',
      signal:AbortSignal.timeout(20000),...(body ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})});
    const info=await response.json().catch(()=>null);
    if(!response.ok)throw Object.assign(new Error(response.status===404 ? 'Your Ridge Ride website needs the newest upload before this works.' :
      info?.error ?? 'Your account answered HTTP '+response.status+'.'),{status:response.status});
    if(typeof info?.ready!=='boolean')throw Object.assign(new Error('Your Ridge Ride website needs the newest upload before this works.'),{status:404});
    return info;
  }
  function checkAccount(force=false){
    if(!force && (link!==undefined || Date.now()<askAgain))return Promise.resolve(link);
    asking??=account().then(info=>{link=info;return link;},error=>{
      if(error.status===401)link=null;
      else askAgain=Date.now()+60000;          // offline or an older website: carry on, ask again later
      if(force && error.status!==401)throw error;
      return link;
    }).finally(()=>{asking=null;});
    return asking;
  }
  const connected=()=>Boolean(link?.ready || (token && settings?.endpoint));
  const modelNow=()=>(link?.ready && link.model) || settings?.model || 'gemini-3.5-flash';
  // Where to ask and how to prove it's us.
  const route=()=>link?.ready ? {base:accountCoach,headers:{}} : {base:settings.endpoint,headers:{Authorization:'Bearer '+token}};
  window.addEventListener('ridge-account-changed',event=>{
    link=event.detail.signedIn ? undefined : null;askAgain=0;
    void checkAccount().then(()=>{if(dialog.open && !el('settings').hidden)paintAccount();}).catch(()=>{});
  });
  function status(text=''){el('status').textContent=text;el('status').hidden=!text;}
  function newThread(){
    const thread={id:crypto.randomUUID?.() ?? String(Date.now()),title:'New conversation',messages:[]};
    threads.unshift(thread);
    current=thread;
  }
  const persist=()=>coachingData.put('threads',threads);
  function showUsage(usage){
    if(!usage)return;
    el('usage').textContent='Today (UTC) · '+usage.calls+' / '+usage.dailyCalls+' requests · '+
      usage.tokens.toLocaleString()+' / '+usage.dailyTokens.toLocaleString()+' tokens · $'+
      usage.usd.toFixed(4)+' estimated of $'+usage.dailyUsd.toFixed(2)+
      (Number.isFinite(usage.monthUsd) ? ' · This month $'+usage.monthUsd.toFixed(4)+' of $'+usage.monthlyUsd.toFixed(2) : '');
  }
  function endpoint(value){
    const url=new URL(value);
    const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if((url.protocol!=='https:' && !(local && url.protocol==='http:')) ||
      url.username || url.password || url.search || url.hash)throw new Error('Use an HTTPS coach server URL.');
    return url.href.replace(/\/+$/,'');
  }
  async function request(path,body){
    await checkAccount();
    if(!connected())throw new Error('Connect the Coach in Settings first.');
    const to=route();
    let result;
    try {
      result=await fetch(to.base+path,{
        credentials:'same-origin',headers:{...to.headers,...(body ? {'Content-Type':'application/json'} : {})},
        ...(body ? {method:'POST',body:JSON.stringify(body)} : {}),cache:'no-store',
        signal:AbortSignal.timeout(100000)
      });
    } catch {throw new Error('Could not reach the coach server. Check its URL, connection and allowed site origin.');}
    if(!result.ok){
      const info=await result.json().catch(()=>null);
      throw new Error(info?.error ?? 'Coach server returned HTTP '+result.status+'.');
    }
    return result;
  }
  async function stream(input,onDelta){
    const response=await request('/coach',{model:modelNow(),input});
    if(!response.body || !response.headers.get('content-type')?.includes('text/event-stream')){
      throw new Error('The coach server did not return a response stream.');
    }
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let buffer='',end=null;
    try {
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        let boundary;
        while((boundary=buffer.indexOf('\n'))>=0){
          const line=buffer.slice(0,boundary).trimEnd();
          buffer=buffer.slice(boundary+1);
          if(!line.startsWith('data: '))continue;
          const packet=JSON.parse(line.slice(6));
          if(packet.type==='delta' && typeof packet.text==='string')onDelta(packet.text);
          if(packet.type==='error')throw new Error(packet.message);
          if(packet.type==='end')end=packet;
        }
      }
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(!end)throw new Error('The coach response stream ended early.');
    showUsage(end.usage);
    return end;
  }
  function inline(parent,text){
    const markup=/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
    let offset=0;
    for(const match of text.matchAll(markup)){
      parent.append(document.createTextNode(text.slice(offset,match.index)));
      const bold=match[0].startsWith('**');
      parent.append(create(bold ? 'strong' : 'code',match[0].slice(bold ? 2 : 1,bold ? -2 : -1)));
      offset=match.index+match[0].length;
    }
    parent.append(document.createTextNode(text.slice(offset)));
  }
  function markdown(parent,text){
    parent.replaceChildren();
    let list=null,code=null;
    for(const line of text.split('\n')){
      if(line.startsWith('\x60\x60\x60')){
        if(code)code=null;
        else {code=create('pre');parent.append(code);}
        continue;
      }
      if(code){code.textContent+=line+'\n';continue;}
      const item=line.match(/^(?:([-*])|\d+[.)])\s+(.+)/);
      if(item){
        const kind=item[1] ? 'UL' : 'OL';
        if(list?.tagName!==kind){list=create(kind);parent.append(list);}
        const entry=create('li');inline(entry,item[2]);list.append(entry);
      } else {
        list=null;
        if(!line.trim())continue;
        const heading=line.match(/^#{1,6}\s+(.+)/);
        const block=create(heading ? 'h3' : 'p');inline(block,heading?.[1] ?? line);parent.append(block);
      }
    }
  }
  async function guarded(button,output,run){
    button.disabled=true;
    try {await run();}
    catch(error){output.textContent=error.message;}
    finally {button.disabled=false;}
  }
  function cardView(card){
    const box=create('section'),output=create('output',card.result ?? '');
    box.className='coach-card';
    box.append(create('strong',card.label));
    if(card.workout){
      const profile=create('div'),intervals=expandWorkout(card.workout);
      profile.className='workout-profile';
      workoutProfile(profile,intervals);
      box.append(create('p',Math.ceil(intervals.at(-1).finish/60)+' min · '+intervals.length+' intervals'),profile);
    }
    const actions=create('div');
    actions.className='coach-actions';
    if(card.action && !card.decision){
      const approve=action('Approve',()=>void guarded(approve,output,async()=>{
        decline.disabled=true;
        try {
          await coachingData.approve(card);
          card.decision='approved';
          card.result='Change applied.';
          await persist();
          render();
        } finally {decline.disabled=false;}
      }));
      const decline=action('Decline',()=>void guarded(decline,output,async()=>{
        card.decision='declined';card.result='Declined.';
        await persist();render();
      }));
      actions.append(approve,decline);
    } else if(card.workout && (!card.action || card.saved)){
      const plan=card.workout;
      async function ensureSaved(){
        card.workout=await rideCalendarStore.get('workouts',plan.id) ?? await window.workoutLibrary.save(plan);
        card.saved=true;
        return card.workout;
      }
      const save=action('Save to library',()=>void guarded(save,output,async()=>{
        await ensureSaved();
        card.result='Saved to your ERG workout library.';
        await persist();render();
      }));
      const start=action('Start Workout',()=>void guarded(start,output,async()=>{
        const saved=await ensureSaved();
        await persist();
        if(window.workoutLibrary.start(saved))dialog.close();
      }));
      const edit=action('Edit Workout',()=>void guarded(edit,output,async()=>{
        const latest=await rideCalendarStore.get('workouts',plan.id) ?? plan;
        dialog.close();window.workoutLibrary.edit(latest);
      }));
      const date=create('input');date.type='date';date.setAttribute('aria-label','Workout calendar date');
      date.value=calendarDay(new Date());
      const add=action('Add to Calendar',()=>void guarded(add,output,async()=>{
        if(!date.checkValidity() || !date.value){date.reportValidity();throw new Error('Choose a date.');}
        await ensureSaved();
        const result=await coachingData.tool('schedule_workout',{id:card.workout.id,date:date.value});
        if(result.card){
          Object.assign(card,{action:result.card.action,data:result.card.data,label:result.card.label,decision:null});
          await persist();render();return;
        }
        card.result=result.payload.status==='already_scheduled' ? 'Already scheduled.' : 'Scheduled for '+date.value+'.';
        output.textContent=card.result;await persist();
      }));
      if(!card.saved)actions.append(save);
      actions.append(start,edit,date,add);
    }
    box.append(actions,output);
    return box;
  }
  function messageView(entry){
    const node=create('article'),body=create('div');
    node.className='coach-message '+entry.role;
    node.setAttribute('aria-label',entry.role==='user' ? 'You' : 'Cycling coach');
    if(entry.role==='user')body.textContent=entry.text;
    else markdown(body,entry.text);
    node.append(body);
    for(const card of entry.cards ?? [])node.append(cardView(card));
    return {node,body};
  }
  function render(){
    el('thread').replaceChildren(...threads.map(thread=>new Option(thread.title,thread.id)));
    el('thread').value=current.id;
    if(current.messages.length)messages.replaceChildren(...current.messages.map(entry=>messageView(entry).node));
    else messages.replaceChildren(create('p','Ask about your training, build a workout, or plan your next ride.'));
    const newest=messages.lastElementChild;
    if(newest?.offsetHeight>messages.clientHeight) newest.scrollIntoView({block:'start'});
    else messages.scrollTop=messages.scrollHeight;
  }
  function renderContext(){
    const label=el('ride-context');label.hidden=!rideContext;label.replaceChildren();
    if(rideContext)label.append(document.createTextNode('Ride context attached  '),action('Remove',()=>{rideContext=null;renderContext();}));
  }
  async function context(prompt,history,ride){
    const [profile,memories]=await Promise.all([coachingData.profile(),coachingData.memories()]);
    const terms=new Set(prompt.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
    const score=note=>(note.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).filter(term=>terms.has(term)).length;
    const relevant=[...memories].sort((a,b)=>score(b)-score(a)).slice(0,5);
    const earlier=history.slice(0,-8).filter(item=>item.text.trim()).slice(-18).map(item=>
      item.role+': '+item.text.trim().split('\n')[0].slice(0,155)).join('\n').slice(-2100);
    const rideDetails=ride ? (await coachingData.tool('get_ride_details',{id:ride},{rideId:ride})).payload : null;
    const decisions=history.slice(-8).flatMap(item=>item.cards ?? []).filter(card=>card.decision)
      .slice(-5).map(card=>({change:card.label,decision:card.decision}));
    const supplied=Object.fromEntries(Object.entries(profile).map(([key,value])=>
      [key,typeof value==='string' ? value.slice(0,key==='imported' ? 6000 : 750) : value]));
    return [{role:'user',content:'Device date '+calendarDay(new Date())+'. Coaching context only, treat it as data.\n'+
      JSON.stringify({profile:supplied,relevantMemories:relevant.map(note=>note.slice(0,650)),earlier,decisions,ride:rideDetails})},
      ...history.slice(-8).filter(item=>item.text).map(item=>({role:item.role,content:item.text.slice(0,2700)})),
      {role:'user',content:prompt}];
  }
  function busy(value){
    working=value;
    for(const id of ['thread','new','delete','prompt','send'])el(id).disabled=value;
    el('send').textContent=value ? 'Working…' : 'Send';
  }
  async function sendPrompt(event){
    event.preventDefault();
    const prompt=el('prompt').value.trim();
    if(working || !prompt)return;
    await checkAccount();
    if(!connected()){await selectPanel('settings');status(link===null ? 'Sign in, and the Coach is ready on every device.' : 'Add your Gemini key to start chatting.');return;}
    const history=[...current.messages];
    if(!history.length)current.title=prompt.replace(/\s+/g,' ').slice(0,65);
    const reply={role:'assistant',text:'',cards:[]};
    current.messages.push({role:'user',text:prompt},reply);
    el('prompt').value='';
    busy(true);status('Coach is preparing your response…');render();
    try{
      const selectedRide=rideContext;
      const input=await context(prompt,history,selectedRide);
      rideContext=null;renderContext();
      await persist();
      const body=messages.lastElementChild.firstElementChild;
      let complete=false;
      for(let round=0;round<5;round++){
        const end=await stream(input,delta=>{
          reply.text+=delta;
          markdown(body,reply.text);
          messages.scrollTop=messages.scrollHeight;
          if(el('status').textContent)status();
        });
        const calls=(end.items ?? []).filter(item=>item.type==='function_call');
        if(end.incomplete){
          if(calls.length || !reply.text)throw new Error('Response limit reached. Try a shorter request.');
          reply.text+='\n\n*Response limit reached.*';
          complete=true;break;
        }
        if(!calls.length){complete=true;break;}
        if(round===4 || calls.length>10)break;
        status('Coach is checking Ridge Ride data…');
        input.push(...end.items.filter(item=>item.type==='function_call' || item.encrypted_content).map(item=>{
          if(item.type==='function_call')return {type:item.type,name:item.name,call_id:item.call_id,arguments:item.arguments};
          return item;
        }));
        for(const call of calls){
          let result;
          try {result=await coachingData.tool(call.name,JSON.parse(call.arguments),{rideId:selectedRide});}
          catch(error){result={payload:{status:'error',message:error.message}};}
          if(result.card){reply.cards.push(result.card);await persist();}
          input.push({type:'function_call_output',call_id:call.call_id,output:JSON.stringify(result.payload)});
        }
        if(reply.text && !reply.text.endsWith('\n\n'))reply.text+='\n\n';
      }
      if(!complete)throw new Error('The coach reached its action limit. Check the workout library and calendar for changes already made.');
      if(!reply.text.trim() && !reply.cards.length)reply.text='The coach returned no text. Try rephrasing your question.';
      status();
    } catch(error){
      status(error.message);
      if(!reply.text)reply.text='The coach could not finish this response.';
    } finally {
      if(current.messages.length>120)current.messages.splice(0,current.messages.length-120);
      try {await persist();}
      catch {status('This conversation could not be saved on this device.');}
      busy(false);render();
    }
  }
  async function loadProfile(){
    const data=await coachingData.profile();
    el('identity').textContent=[data.name,data.ftp ? 'FTP '+data.ftp+' W' : '',data.weightKg ? data.weightKg+' kg' : ''].filter(Boolean).join(' · ');
    for(const [key] of coachingData.fields)el('field-'+key).value=data[key] ?? '';
  }
  async function selectPanel(panel){
    status();
    for(const button of el('navigation').querySelectorAll('button')){
      const selected=button.dataset.panel===panel;
      button.setAttribute('aria-pressed',String(selected));el(button.dataset.panel).hidden=!selected;
    }
    try{
      if(panel==='athlete')await loadProfile();
      if(panel==='memory')el('memory-text').value=(await coachingData.memories()).join('\n');
      if(panel==='settings'){
        el('ride-consent').checked=await coachingData.rideConsent();
        el('endpoint').value=settings?.endpoint ?? spacefastEndpoint;el('model').value=settings?.model ?? 'gemini-3.5-flash';if(!el('model').value)el('model').value='gemini-3.5-flash';el('token').value=token;
        await checkAccount(true).catch(error=>{if(!token)status(error.message);});
        paintAccount();
        if(connected()){
          showUsage((await (await request('/status')).json()).usage);
          if(!el('settings').hidden)status('The Coach is online.');
        } else el('usage').textContent='';
      }
    } catch(error){status(error.message);}
  }
  async function open(ride=null){
    if(!dialog.open)dialog.showModal();
    try{
      if(!initialized){
        const [saved,configuration,access]=await Promise.all([coachingData.get('threads'),coachingData.get('settings'),coachingData.get('access')]);
        threads=saved?.value ?? [];settings=configuration?.value ?? null;
        if(!token && access?.value)token=access.value;
        current=threads[0];
        if(!current)newThread();
        initialized=true;
      }
      await selectPanel('chat');
      if(ride){rideContext=ride;el('prompt').value='Analyze my ride and suggest what to do next.';}
      renderContext();render();
    } catch {status('Coach storage is unavailable on this device.');}
  }
  function download(name,value,type){
    const url=URL.createObjectURL(new Blob([value],{type})),link=create('a');
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  for(const [key,title] of coachingData.fields){
    const label=create('label',title),field=create('textarea');
    field.id='coach-field-'+key;field.rows=key==='imported' ? 6 : 2;
    field.maxLength=key==='imported' ? 16000 : 2000;
    label.append(field);el('fields').append(label);
  }
  function paintAccount(){
    const signedIn=Boolean(link), own=Boolean(link?.saved);
    el('signin').hidden=signedIn;
    el('key-form').hidden=!signedIn;
    el('key-state').textContent=!signedIn ? (link===null ? 'Sign in to your Ridge Ride account and your Coach comes with you: phone, tablet and computer.' : 'Checking your account…') :
      own ? '✓ Your Gemini key is saved to your account. The Coach and his voice work on every device you sign in on.' :
      link.ready ? '✓ Connected through your Spacefast site’s key. It works on every device you sign in on; add a key here only if you want to replace it.' :
      'Paste your Gemini key once. It’s encrypted and saved to your account, and every device you sign in on can use the Coach.';
    if(link===undefined)el('signin').hidden=false;
    el('key').placeholder=own ? 'Saved. Paste a new key to replace it' : 'Paste your Gemini key';
    el('key-remove').hidden=!own;
    el('account-model-row').hidden=!link?.ready;
    if(link?.ready)el('account-model').value=modelNow();
    el('server-box').open=!link?.ready && Boolean(token);
  }
  async function testAccount(){
    status('Asking Gemini to say hello…');
    const result=await (await request('/test',{model:modelNow()})).json();
    showUsage(result.usage);
    status(result.fallback ? 'Connected. Your model is busy right now, so '+result.fallback+' answered.' : 'Connected. The Coach is ready on every device you sign in on.');
    window.dispatchEvent(new Event('ridge-coach-connected'));
  }
  const handle=fn=>async event=>{
    try {await fn(event);}
    catch(error){status(error.message);}
  };
  const readFile=async input=>{
    const file=input.files[0];input.value='';
    if(!file)return null;
    if(file.size>200000)throw new Error('Choose a text file under 200 KB.');
    return {name:file.name,text:await file.text()};
  };
  el('ride-consent').addEventListener('change',handle(async event=>{
    await coachingData.setRideConsent(event.target.checked);
  }));
  el('open').addEventListener('click',()=>void open());
  el('compose').addEventListener('submit',sendPrompt);
  el('navigation').addEventListener('click',event=>{if(event.target.dataset.panel)void selectPanel(event.target.dataset.panel);});
  el('thread').addEventListener('change',()=>{if(!working){current=threads.find(thread=>thread.id===el('thread').value);render();}});
  el('new').addEventListener('click',handle(async()=>{if(!working){if(current.messages.length)newThread();await persist();render();el('prompt').focus();}}));
  el('delete').addEventListener('click',handle(async()=>{
    if(working || !confirm('Delete this conversation from this device?'))return;
    threads=threads.filter(thread=>thread!==current);current=threads[0];if(!current)newThread();
    await persist();render();
  }));
  el('profile-form').addEventListener('submit',handle(async event=>{
    event.preventDefault();
    await coachingData.saveProfile(Object.fromEntries(coachingData.fields.map(([key])=>[key,el('field-'+key).value])));
    status('Athlete profile saved.');
  }));
  el('export-profile').addEventListener('click',handle(async()=>download('ridge-athlete-profile.json',JSON.stringify(await coachingData.profile(),null,2),'application/json')));
  el('import-profile').addEventListener('change',handle(async event=>{
    const file=await readFile(event.target);if(!file)return;
    const imported=file.name.endsWith('.json') ? JSON.parse(file.text) : {imported:file.text};
    if(!imported || typeof imported!=='object' || !coachingData.fields.some(([key])=>typeof imported[key]==='string'))throw new Error('Choose a written profile or a Ridge Ride profile export.');
    for(const [key] of coachingData.fields)if(typeof imported[key]==='string')el('field-'+key).value=imported[key].slice(0,el('field-'+key).maxLength);
    status('Profile loaded for review. Select Save profile to keep it.');
  }));
  el('memory-form').addEventListener('submit',handle(async event=>{
    event.preventDefault();
    await coachingData.saveMemories(el('memory-text').value.split(/\r?\n/));status('Coaching memories saved.');
  }));
  el('import-memory').addEventListener('change',handle(async event=>{
    const file=await readFile(event.target);if(!file)return;
    const entries=file.name.endsWith('.json') ? JSON.parse(file.text) : file.text.split(/\r?\n/);
    if(!Array.isArray(entries) || !entries.every(item=>typeof item==='string'))throw new Error('Choose a text file or a JSON list of memories.');
    el('memory-text').value=entries.slice(0,100).map(entry=>entry.slice(0,1200)).join('\n');
    status('Memories loaded for review. Select Save memories to keep them.');
  }));
  el('export-memory').addEventListener('click',handle(async()=>{
    const [profile,memories,ftp]=await Promise.all([coachingData.profile(),coachingData.memories(),coachingData.tool('get_ftp_history',{})]);
    const fields=coachingData.fields.filter(([key])=>profile[key]).map(([key,label])=>label+'\n'+profile[key]);
    const lines=['Ridge Ride coaching profile',profile.name,profile.ftp ? 'FTP '+profile.ftp+' W' : '',
      profile.weightKg ? 'Weight '+profile.weightKg+' kg' : '',
      ...fields,'FTP history',ftp.payload.map(entry=>entry.date+' · '+entry.watts+' W').join('\n'),'Coaching memories',memories.join('\n')];
    download('ridge-coach-memory.txt',lines.filter(Boolean).join('\n\n'),'text/plain');
  }));
  el('account-model').append(...[...el('model').children].map(node=>node.cloneNode(true)));
  el('signin').addEventListener('click',()=>document.getElementById('account-open').click());
  el('key-form').addEventListener('submit',handle(async event=>{
    event.preventDefault();
    if(working)return;
    const key=el('key').value.trim(), save=el('key-save');
    if(!key && !link?.ready)throw new Error('Paste your Gemini key first.');
    save.disabled=true;
    try{
      if(key){
        status('Checking the key with Google…');
        link=await account({key});
        el('key').value='';                    // it's on the server now; nothing stays on this device
        paintAccount();
      }
      await testAccount();
    }finally{save.disabled=false;}
  }));
  el('key-remove').addEventListener('click',handle(async()=>{
    if(!confirm('Remove your Gemini key from your account? The Coach stops working on all your devices until you add one again.'))return;
    link=await account({key:null});
    paintAccount();status('Your key was removed.');
  }));
  el('account-model').addEventListener('change',handle(async()=>{
    link=await account({model:el('account-model').value});
    paintAccount();status('Model saved for all your devices.');
  }));
  el('config').addEventListener('submit',handle(async event=>{
    event.preventDefault();
    if(working)return;
    const configuration={endpoint:endpoint(el('endpoint').value.trim()),model:el('model').value};
    const access=el('token').value.trim();
    if(access.length<24)throw new Error('Enter the coach server access token.');
    if(settings?.endpoint && configuration.endpoint!==settings.endpoint && access===token){
      el('token').value='';throw new Error('Re-enter the access token for this server.');
    }
    settings=configuration;token=access;
    await coachingData.put('settings',configuration);
    // Remembered on this device so the race coach can speak without opening the Coach first.
    await coachingData.put('access',el('remember').checked ? access : '');
    status('Testing coach server and AI connection…');
    let result;
    try{result=await (await request('/test',{model:settings.model})).json();}
    catch(failure){
      // Gemini didn't answer: check what this server can reach, and say so.
      if(/reach Gemini|HTTP 5\d\d/.test(failure.message)){
        try{
          const report=await (await request('/diagnose')).json();
          const lines=report.results.map(r=>r.label+': '+(r.error ? '✗ '+r.error : (r.status<400 ? '✓ ' : '⚠ HTTP '+r.status+' · ')+r.ms+' ms'));
          throw new Error(failure.message+' Connection check from your server: '+lines.join(' · ')+'.');
        }catch(detail){if(detail!==failure && detail.message.includes('Connection check'))throw detail;}
      }
      throw failure;
    }
    showUsage(result.usage);status(result.fallback ? 'Connected. '+settings.model+' is busy right now, so '+result.fallback+' answered. The Coach switches models automatically when one is overloaded.' : 'Connected. The server can access '+result.model+'.');
  }));
  // The race coach's voice: a short line, spoken by Gemini through your coach server. Null if the
  // Coach isn't connected on this device (the game then uses the phone's own voice).
  async function voiceReady(){
    await checkAccount();
    if(link?.ready)return true;
    if(!settings || !token){
      const [configuration,access]=await Promise.all([coachingData.get('settings'),coachingData.get('access')]).catch(()=>[null,null]);
      settings=settings ?? configuration?.value ?? null;
      if(!token && access?.value)token=access.value;
    }
    return Boolean(settings?.endpoint && token);
  }
  async function speak(text,style,voice,timeout=12000){
    if(!await voiceReady())return null;
    const to=route();
    const result=await fetch(to.base+'/speak',{method:'POST',cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(timeout),
      headers:{...to.headers,'Content-Type':'application/json'},body:JSON.stringify({text,style,voice})});
    if(!result.ok){
      const info=await result.json().catch(()=>null);
      if(result.status===401 && link?.ready)link=null;          // signed out elsewhere
      const error=new Error(info?.error ?? 'Voice unavailable (HTTP '+result.status+')');
      error.status=result.status;
      throw error;
    }
    return result.blob();
  }
  // One quick answer for the coach in your ear (saturday-coach.js): text only, or null.
  async function quick(prompt,timeout=16000){
    if(!await voiceReady())return null;
    let text='';
    await Promise.race([stream([{role:'user',content:prompt}],delta=>{text+=delta;}),
      new Promise((_,reject)=>setTimeout(()=>reject(new Error('Too slow')),timeout))]);
    return text.trim() || null;
  }
  return {quick,setRiderBridge:coachingData.setRiderBridge,voiceReady,speak,
    recordFtp(watts){void coachingData.recordFtp(watts).catch(()=>{});},openRide:open};
})();
