import {base64,unbase64,nonce,same} from '../ridge-intervals/_store.mjs';

const cookieName='__Host-ridge_account', lifetime=30*86400;
const encoder=new TextEncoder(), maxSize=4*1024*1024;
const revisionPattern=/^(?:[a-f0-9]{64}|deleted)$/;
const keyPattern=/^(?:rides|details|plans|workouts|coach|bucketSessions|settings):[^\u0000-\u001f\u007f]{1,150}$/u;
const emailPattern=/^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,}$/;
const tables=new WeakMap();
const hash=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const reply=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const cookie=(value,age)=>({'Set-Cookie':cookieName+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict'});
const route=request=>new URL(request.url).pathname.split('/').at(-1);
const key43=value=>/^[A-Za-z0-9_-]{43}$/.test(value ?? '');
// Each rider has their own account; RIDGE_ACCOUNT_STORAGE_KEY encrypts everything at rest.
const configured=env=>env.DB && key43(env.RIDGE_ACCOUNT_STORAGE_KEY);
const digestToken=async(env,token)=>base64(await hash('ridge-account-session:'+token+':'+env.RIDGE_ACCOUNT_STORAGE_KEY));
const query=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const cleanEmail=value=>typeof value==='string' ? value.trim().toLowerCase() : '';
// The site owner: the original single-account email. Their old synced data moves into their account.
const ownerEmail=env=>cleanEmail(env.RIDGE_ACCOUNT_EMAIL ?? '');
const inviteCode=env=>String(env.RIDGE_INVITE_CODE ?? '').trim();
const passwordProblem=password=>typeof password!=='string' || password.length<8 ? 'Use a password of at least 8 characters.' :
  password.length>128 ? 'Use a password of 128 characters or fewer.' : '';

function createTables(env){
  if(!tables.has(env.DB))tables.set(env.DB,(async()=>{
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_users (id VARCHAR(43) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, salt VARCHAR(43) NOT NULL, secret VARCHAR(43) NOT NULL, created BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_sessions (id VARCHAR(43) PRIMARY KEY, account VARCHAR(43) NOT NULL, expires BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_records (account VARCHAR(43) NOT NULL, id VARBINARY(650) NOT NULL, revision VARCHAR(64) NOT NULL, payload MEDIUMTEXT NOT NULL, PRIMARY KEY (account,id))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_public (account VARCHAR(43) PRIMARY KEY, pid VARCHAR(22) NOT NULL UNIQUE, shared INT NOT NULL, card TEXT NOT NULL, updated BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_feed (account VARCHAR(43) NOT NULL, id VARCHAR(160) NOT NULL, started BIGINT NOT NULL, summary TEXT NOT NULL, PRIMARY KEY (account,id))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_kudos (account VARCHAR(43) NOT NULL, ride VARCHAR(160) NOT NULL, giver VARCHAR(43) NOT NULL, PRIMARY KEY (account,ride,giver))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_parts (account VARCHAR(43) NOT NULL, id VARBINARY(650) NOT NULL, part INT NOT NULL, revision VARCHAR(64) NOT NULL, payload MEDIUMTEXT NOT NULL, PRIMARY KEY (account,id,part))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_failures (email VARCHAR(254) PRIMARY KEY, count INT NOT NULL, since BIGINT NOT NULL)');
  })().catch(error=>{tables.delete(env.DB);throw error;}));
  return tables.get(env.DB);
}

// Passwords are stored only as a salted PBKDF2 hash.
async function passwordHash(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:unbase64(salt),iterations:100000},material,256);
  return base64(new Uint8Array(bits));
}
async function setPassword(env,account,password){
  const salt=nonce();
  await query(env,'UPDATE ridge_users SET salt=?,secret=? WHERE id=?',salt,await passwordHash(password,salt),account).run();
  await query(env,'DELETE FROM ridge_user_sessions WHERE account=?',account).run();
}
async function createUser(env,email,password){
  const id=nonce(),salt=nonce();
  await query(env,'INSERT INTO ridge_users (id,email,salt,secret,created) VALUES (?,?,?,?,?)',id,email,salt,await passwordHash(password,salt),Date.now()).run();
  // The owner's data from the single-account days comes along.
  if(email===ownerEmail(env)){
    try{await query(env,'INSERT IGNORE INTO ridge_user_records (account,id,revision,payload) SELECT ?,id,revision,payload FROM ridge_account_records',id).run();}
    catch{/* no old data */}
  }
  return id;
}
async function startSession(env,user){
  const token=nonce(),now=Date.now();
  await query(env,'DELETE FROM ridge_user_sessions WHERE expires<=?',now).run();
  await query(env,'INSERT INTO ridge_user_sessions (id,account,expires) VALUES (?,?,?)',await digestToken(env,token),user.id,now+lifetime*1000).run();
  return reply({email:user.email,owner:user.email===ownerEmail(env)},200,cookie(token,lifetime));
}
// Slow down guessing: 8 wrong passwords for an email locks it for 15 minutes.
async function locked(env,email){
  const row=await query(env,'SELECT count,since FROM ridge_user_failures WHERE email=?',email).first();
  return row && row.count>=8 && Date.now()-row.since<15*60000;
}
async function failed(env,email){
  const now=Date.now(),row=await query(env,'SELECT count,since FROM ridge_user_failures WHERE email=?',email).first();
  if(!row)await query(env,'INSERT INTO ridge_user_failures (email,count,since) VALUES (?,?,?)',email,1,now).run();
  else if(now-row.since>15*60000)await query(env,'UPDATE ridge_user_failures SET count=1,since=? WHERE email=?',now,email).run();
  else await query(env,'UPDATE ridge_user_failures SET count=count+1 WHERE email=?',email).run();
}
const findUser=(env,email)=>query(env,'SELECT id,email,salt,secret FROM ridge_users WHERE email=?',email).first();

// ---- Sharing: riders who opt in show their ride summaries (never raw files, heart rate or chats). ----
const text=(value,max)=>typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max) : null;
const num=(value,min,max)=>typeof value==='number' && Number.isFinite(value) && value>=min && value<=max ? Math.round(value*100)/100 : null;
function cleanRide(ride){
  const id=text(ride?.id,150), started=num(ride?.startedAt,1e12,4e12);
  if(!id || !started)return null;
  const race=ride.race && typeof ride.race==='object' ? {name:text(ride.race.name,80),place:num(ride.race.place,1,500),field:num(ride.race.field,1,500)} : null;
  return {id,startedAt:started,title:text(ride.title,80),mode:text(ride.mode,40),seconds:num(ride.seconds,0,86400*2),
    distance:num(ride.distance,0,1e6),ascent:num(ride.ascent,0,2e4),avgPower:num(ride.avgPower,0,2500),np:num(ride.np,0,2500),
    wkg:num(ride.wkg,0,30),race:race?.name ? race : null};
}
function cleanCard(card){
  const bests={};
  for(const duration of ['5','60','300','1200','3600']){
    const watts=num(card?.bests?.[duration]?.watts,0,3000);
    if(watts)bests[duration]={watts,wkg:num(card.bests[duration].wkg,0,40)};
  }
  const career=card?.career && typeof card.career==='object' ? {level:text(card.career.level,30),team:text(card.career.team,50),
    color:/^#[0-9a-f]{3,8}$/i.test(card.career.color ?? '') ? card.career.color : null,points:num(card.career.points,0,1e6)} : null;
  return {name:text(card?.name,40) || 'Rider',career:career?.level ? career : null,bests};
}
async function publicRow(env,account){
  let row=await query(env,'SELECT pid,shared,card FROM ridge_user_public WHERE account=?',account).first();
  if(!row){
    const pid=nonce().slice(0,22);
    await query(env,'INSERT IGNORE INTO ridge_user_public (account,pid,shared,card,updated) VALUES (?,?,?,?,?)',account,pid,0,'{}',Date.now()).run();
    row=await query(env,'SELECT pid,shared,card FROM ridge_user_public WHERE account=?',account).first();
  }
  return row;
}
async function feed(env,me,{pid=null,limit=60}={}){
  const {results}=pid ?
    await query(env,'SELECT p.pid,p.card,f.account,f.id,f.summary FROM ridge_user_feed f JOIN ridge_user_public p ON p.account=f.account WHERE p.shared=1 AND p.pid=? ORDER BY f.started DESC LIMIT '+Math.floor(limit),pid).all() :
    await query(env,'SELECT p.pid,p.card,f.account,f.id,f.summary FROM ridge_user_feed f JOIN ridge_user_public p ON p.account=f.account WHERE p.shared=1 ORDER BY f.started DESC LIMIT '+Math.floor(limit)).all();
  const out=[];
  for(const row of results){
    const counted=await query(env,'SELECT COUNT(*) AS n FROM ridge_user_kudos WHERE account=? AND ride=?',row.account,row.id).first();
    const mine=await query(env,'SELECT giver FROM ridge_user_kudos WHERE account=? AND ride=? AND giver=?',row.account,row.id,me).first();
    out.push({rider:row.pid,name:JSON.parse(row.card).name ?? 'Rider',you:row.account===me,ride:JSON.parse(row.summary),kudos:Number(counted?.n ?? 0),gave:Boolean(mine)});
  }
  return out;
}

async function session(request,env){
  const match=(request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)__Host-ridge_account=([A-Za-z0-9_-]{43})(?=;|$)/);
  if(!match)return null;
  await createTables(env);
  return query(env,'SELECT u.id,u.email FROM ridge_user_sessions s JOIN ridge_users u ON u.id=s.account WHERE s.id=? AND s.expires>?',
    await digestToken(env,match[1]),Date.now()).first();
}

async function unpack(request,limit){
  const reader=request.body?.getReader();
  if(!reader)return {};
  const decoder=new TextDecoder(),chunks=[];
  let size=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>limit){
      await reader.cancel();
      throw new RangeError('Request too large');
    }
    chunks.push(decoder.decode(value,{stream:true}));
  }
  chunks.push(decoder.decode());
  return JSON.parse(chunks.join('')) ?? {};
}

async function recordCipher(env,id,revision,value,decrypt=false){
  const key=await crypto.subtle.importKey('raw',await hash('ridge-account-storage:'+env.RIDGE_ACCOUNT_STORAGE_KEY),
    'AES-GCM',false,[decrypt ? 'decrypt' : 'encrypt']);
  const additionalData=encoder.encode(JSON.stringify([id,revision]));
  if(decrypt){
    const [iv,ciphertext]=value.split('.');
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv),additionalData},key,unbase64(ciphertext)));
  }
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,encoder.encode(value));
  return base64(iv)+'.'+base64(new Uint8Array(bytes));
}

async function handle(request,{env}){
  const url=new URL(request.url),action=route(request),read=request.method==='GET';
  if(!configured(env))return reply({error:'Account sync is not set up on this Spacefast site.'},503);
  if(!read && request.headers.get('Origin')!==url.origin)return reply({error:'Open Ridge Ride on its own site to sign in.'},403);
  if(read && action==='config')return reply({signup:Boolean(inviteCode(env))});
  if(!read && (action==='login' || action==='signup')){
    await createTables(env);
    const body=await unpack(request,2048), email=cleanEmail(body.email), password=body.password;
    if(!emailPattern.test(email) || email.length>254)return reply({error:'Enter a valid email address.'},400);
    if(await locked(env,email))return reply({error:'Too many wrong passwords. Try again in 15 minutes.'},429);
    let user=await findUser(env,email);
    if(action==='signup'){
      const code=inviteCode(env);
      if(!code)return reply({error:'New accounts are turned off on this site.'},403);
      if(!await same(String(body.invite ?? '').trim(),code)){await failed(env,email);return reply({error:'That invite code is not right.'},403);}
      if(user)return reply({error:'There is already an account for that email. Sign in instead.'},409);
      const problem=passwordProblem(password);
      if(problem)return reply({error:problem},400);
      try{await createUser(env,email,password);}
      catch{return reply({error:'There is already an account for that email. Sign in instead.'},409);}
      return startSession(env,await findUser(env,email));
    }
    // The owner's first sign-in with the original Ridge Ride password creates their account.
    if(!user && email===ownerEmail(env) && key43(env.RIDGE_ACCOUNT_PASSWORD) &&
       await same(String(password ?? '').trim().replace(/^RIDGE_ACCOUNT_PASSWORD=/,'').trim(),env.RIDGE_ACCOUNT_PASSWORD)){
      try{await createUser(env,email,env.RIDGE_ACCOUNT_PASSWORD);}catch{/* created meanwhile */}
      user=await findUser(env,email);
    }
    if(!user || typeof password!=='string' || !await same(await passwordHash(password,user.salt),user.secret)){
      await failed(env,email);
      return reply({error:'Email or password did not match.'},401);
    }
    await query(env,'DELETE FROM ridge_user_failures WHERE email=?',email).run();
    return startSession(env,user);
  }
  const active=await session(request,env);
  if(!read && action==='logout'){
    const match=(request.headers.get('Cookie') ?? '').match(/__Host-ridge_account=([A-Za-z0-9_-]{43})/);
    if(match)await query(env,'DELETE FROM ridge_user_sessions WHERE id=?',await digestToken(env,match[1])).run();
    return reply({},200,cookie('',0));
  }
  if(!active)return reply({error:'Sign in to sync your rider data.'},401);
  const owner=active.email===ownerEmail(env);
  if(read && action==='session')return reply({email:active.email,owner});
  if(!read && action==='password'){
    const {current,password}=await unpack(request,2048);
    const user=await findUser(env,active.email);
    if(typeof current!=='string' || !await same(await passwordHash(current,user.salt),user.secret))return reply({error:'Your current password is not right.'},401);
    const problem=passwordProblem(password);
    if(problem)return reply({error:problem},400);
    await setPassword(env,user.id,password);
    return startSession(env,user);
  }
  // The site owner can see who has an account and set a new password for a rider who forgot theirs.
  if(owner && read && action==='riders'){
    const {results}=await query(env,'SELECT email,created FROM ridge_users ORDER BY created').all();
    return reply({riders:results});
  }
  if(owner && !read && action==='reset'){
    const {email,password}=await unpack(request,2048);
    const user=await findUser(env,cleanEmail(email));
    if(!user)return reply({error:'No account for that email.'},404);
    const problem=passwordProblem(password);
    if(problem)return reply({error:problem},400);
    await setPassword(env,user.id,password);
    await query(env,'DELETE FROM ridge_user_failures WHERE email=?',user.email).run();
    return reply({email:user.email});
  }
  if(read && action==='social'){
    const row=await publicRow(env,active.id);
    return reply({shared:Boolean(row.shared),pid:row.pid});
  }
  if(!read && action==='social'){
    const {shared,card}=await unpack(request,16384);
    await publicRow(env,active.id);
    await query(env,'UPDATE ridge_user_public SET shared=?,card=?,updated=? WHERE account=?',shared ? 1 : 0,JSON.stringify(cleanCard(card)),Date.now(),active.id).run();
    // Stop sharing: your rides leave the shared feed (they stay in your own account).
    if(!shared)await query(env,'DELETE FROM ridge_user_feed WHERE account=?',active.id).run();
    return reply({shared:Boolean(shared)});
  }
  if(!read && action==='activity'){
    const row=await publicRow(env,active.id);
    if(!row.shared)return reply({error:'Turn on sharing first.'},409);
    const {since,rides}=await unpack(request,512*1024);
    const from=num(since,0,4e12) ?? 0, list=(Array.isArray(rides) ? rides : []).slice(0,400).map(cleanRide).filter(Boolean);
    // The list replaces everything since "since", so a ride you delete disappears from the feed too.
    await query(env,'DELETE FROM ridge_user_feed WHERE account=? AND started>=?',active.id,from).run();
    for(const ride of list)await query(env,'INSERT IGNORE INTO ridge_user_feed (account,id,started,summary) VALUES (?,?,?,?)',active.id,ride.id,ride.startedAt,JSON.stringify(ride)).run();
    return reply({count:list.length});
  }
  if(read && action==='people'){
    const {results}=await query(env,'SELECT account,pid,card FROM ridge_user_public WHERE shared=1 ORDER BY updated DESC').all();
    const weekAgo=Date.now()-7*86400000, people=[];
    for(const row of results){
      const {results:week}=await query(env,'SELECT summary FROM ridge_user_feed WHERE account=? AND started>=?',row.account,weekAgo).all();
      const totals={rides:week.length,seconds:0,distance:0,ascent:0};
      for(const item of week){const ride=JSON.parse(item.summary);totals.seconds+=ride.seconds ?? 0;totals.distance+=ride.distance ?? 0;totals.ascent+=ride.ascent ?? 0;}
      people.push({rider:row.pid,you:row.account===active.id,...JSON.parse(row.card),week:totals});
    }
    return reply({people});
  }
  if(read && action==='feed'){
    const pid=url.searchParams.get('rider');
    return reply({rides:await feed(env,active.id,{pid:pid && /^[A-Za-z0-9_-]{22}$/.test(pid) ? pid : null})});
  }
  if(!read && action==='kudos'){
    const {rider,ride}=await unpack(request,2048);
    const owner=typeof rider==='string' ? await query(env,'SELECT account FROM ridge_user_public WHERE pid=? AND shared=1',rider).first() : null;
    const id=text(ride,150);
    if(!owner || !id || !await query(env,'SELECT id FROM ridge_user_feed WHERE account=? AND id=?',owner.account,id).first())return reply({error:'Ride not found.'},404);
    if(owner.account===active.id)return reply({error:'You can’t give yourself kudos.'},400);
    const given=await query(env,'SELECT giver FROM ridge_user_kudos WHERE account=? AND ride=? AND giver=?',owner.account,id,active.id).first();
    if(given)await query(env,'DELETE FROM ridge_user_kudos WHERE account=? AND ride=? AND giver=?',owner.account,id,active.id).run();
    else await query(env,'INSERT IGNORE INTO ridge_user_kudos (account,ride,giver) VALUES (?,?,?)',owner.account,id,active.id).run();
    const counted=await query(env,'SELECT COUNT(*) AS n FROM ridge_user_kudos WHERE account=? AND ride=?',owner.account,id).first();
    return reply({gave:!given,kudos:Number(counted?.n ?? 0)});
  }
  if(read && action==='index'){
    const after=url.searchParams.get('after') ?? '';
    if(after && !keyPattern.test(after))return reply({error:'Invalid sync cursor.'},400);
    const {results}=await query(env,'SELECT CONVERT(id USING utf8mb4) AS id,revision FROM ridge_user_records WHERE account=? AND id>? ORDER BY id LIMIT 256',active.id,after).all();
    return reply({records:results});
  }
  // Big records (a long ride with its FIT file) travel in pieces of up to 512 KB, so no upload is too large.
  if(action==='part'){
    const id=url.searchParams.get('id') ?? '', n=Number(url.searchParams.get('n'));
    if(!keyPattern.test(id) || !Number.isInteger(n) || n<0 || n>200)return reply({error:'Invalid sync part.'},400);
    if(read){
      const row=await query(env,'SELECT revision,payload FROM ridge_user_parts WHERE account=? AND id=? AND part=?',active.id,id,n).first();
      if(!row)return reply({error:'Part not found.'},404);
      return reply({revision:row.revision,data:await recordCipher(env,id+'#'+n,row.revision,row.payload,true)});
    }
    const {revision,data}=await unpack(request,600*1024);
    if(typeof revision!=='string' || !/^[a-f0-9]{64}$/.test(revision) || typeof data!=='string' || data.length>512*1024 || !/^[a-zA-Z0-9_-]+$/.test(data))
      return reply({error:'Invalid sync part payload.'},400);
    await query(env,'DELETE FROM ridge_user_parts WHERE account=? AND id=? AND part=?',active.id,id,n).run();
    await query(env,'INSERT INTO ridge_user_parts (account,id,part,revision,payload) VALUES (?,?,?,?,?)',active.id,id,n,revision,await recordCipher(env,id+'#'+n,revision,data)).run();
    return reply({ok:true});
  }
  if(action!=='record')return reply({error:'Account endpoint not found.'},404);
  const id=url.searchParams.get('id') ?? '';
  if(!keyPattern.test(id))return reply({error:'Invalid sync record.'},400);
  const row=()=>query(env,'SELECT revision,payload FROM ridge_user_records WHERE account=? AND id=?',active.id,id).first();
  if(read){
    const record=await row();
    if(!record)return reply({error:'Record not found.'},404);
    if(record.payload.startsWith('parts:'))return reply({revision:record.revision,parts:Number(record.payload.slice(6))});
    return reply({revision:record.revision,data:record.revision==='deleted' ? null :
      await recordCipher(env,id,record.revision,record.payload,true)});
  }
  const {base,revision,data,parts}=await unpack(request,maxSize+1024);
  const deleted=revision==='deleted', pieces=Number.isInteger(parts) && parts>0 && parts<=200 ? parts : 0;
  if(typeof revision!=='string' || !revisionPattern.test(revision) || (base!==null && (typeof base!=='string' || !revisionPattern.test(base))) ||
     (deleted || pieces ? data!==null : typeof data!=='string' || data.length>maxSize || !/^[a-zA-Z0-9_-]+$/.test(data))){
    return reply({error:'Invalid sync record payload.'},400);
  }
  if(pieces){
    const counted=await query(env,'SELECT COUNT(*) AS n FROM ridge_user_parts WHERE account=? AND id=? AND revision=? AND part<?',active.id,id,revision,pieces).first();
    if(Number(counted?.n ?? 0)!==pieces)return reply({error:'Some pieces of this record did not arrive. It will retry.'},400);
  }
  const payload=deleted ? '' : pieces ? 'parts:'+pieces : await recordCipher(env,id,revision,data);
  if(base===null){
    await query(env,'INSERT IGNORE INTO ridge_user_records (account,id,revision,payload) VALUES (?,?,?,?)',active.id,id,revision,payload).run();
  }else{
    await query(env,'UPDATE ridge_user_records SET revision=?,payload=? WHERE account=? AND id=? AND revision=?',revision,payload,active.id,id,base).run();
  }
  const saved=await row();
  if(saved?.revision!==revision)return reply({error:'This record changed on another device.'},409);
  await query(env,'DELETE FROM ridge_user_parts WHERE account=? AND id=? AND (revision<>? OR part>=?)',active.id,id,revision,pieces).run();
  return reply({revision});
}

async function respond(request,context){
  try{return await handle(request,context);}
  catch(error){
    if(error instanceof RangeError)return reply({error:'This record is too large to sync.'},413);
    if(error instanceof SyntaxError)return reply({error:'Invalid request body.'},400);
    return reply({error:'Ridge Ride cloud storage is temporarily unavailable.'},503);
  }
}

export const GET=respond;
export const POST=respond;
